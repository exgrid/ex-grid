// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Sheet's AutoFilter as the user and the Consumer reach it (ADR-0733 sections 3 to 6).
// What the engine keeps and leaves out is the shared cases' (tests/cases/sheet/auto-filter.json); here, the Filter
// item and Ctrl+Shift+L, the header cells' buttons and their popover, the rows the grid shows, the notice, what Delete
// and a paste do across rows left out, and the handle's commands.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CellAddress, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, SheetRefusedError, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { GridSelection } from '@ex-grid/core';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';

const mounted: SheetHandle[] = [];

afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
});

/** Sheet1: a header row, Region and Amount, over five rows in A and B, after `edit`. */
function workbookOf(protect = false, edit: (workbook: Workbook) => void = () => undefined): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'));
    const rows: readonly (readonly [string, string])[] = [['Region', 'Amount'], ['North', '10'], ['South', '25'], ['North', '5'], ['East', '40'], ['South', '15']];
    rows.forEach(([region, amount], row) => {
        workbook.do('Sheet1', SheetEdit.enter(new CellAddress(row, 0), region));
        workbook.do('Sheet1', SheetEdit.enter(new CellAddress(row, 1), amount));
    });
    edit(workbook);
    if (protect) workbook.protect('Sheet1');
    return workbook.toDocument();
}

interface Mounted {
    readonly element: HTMLElement;
    readonly sheet: SheetHandle;
    readonly selected: (ranges: string) => Promise<void>;
}

async function sheetOf(options: SheetOptions): Promise<Mounted> {
    const element = document.createElement('div');
    document.body.append(element);
    let last: GridSelection | undefined;
    const sheet = createSheet(element, { locale: 'en-US', viewportWidth: 600, viewportHeight: 400, onSelectionChanged: selection => { last = selection; }, ...options });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    const selected = async (ranges: string): Promise<void> => {
        await vi.waitFor(() => {
            expect(last === undefined ? 'none' : last.ranges
                .map(range => `${String(range.topRow)},${String(range.leftColumn)} ${String(range.rowCount)}x${String(range.columnCount)}`).join(' ')).toBe(ranges);
        });
    };
    return { element, sheet, selected };
}

const rowsDrawn = (element: HTMLElement): HTMLElement[] => [...element.querySelectorAll<HTMLElement>('.ex-viewport > .ex-rows > .ex-row')];

/** The Sheet's column at `column` as drawn, row by row, from the top. */
const columnShown = (element: HTMLElement, column: number, count: number): string[] => rowsDrawn(element)
    .slice(0, count).map(row => row.querySelector(`[aria-colindex="${String(column + 1)}"]`)?.textContent ?? ''); // oxlint-disable-line ex-grid/no-stand-in-default -- a cell not drawn reads as empty, which the expectation names
/** The Row Headings' labels as drawn, from the top. */
const rowLabels = (element: HTMLElement, count: number): string[] => [...element.querySelectorAll('.ex-row-heading')]
    .slice(0, count).map(heading => heading.textContent.trim());
const noticeOf = (element: HTMLElement): string | undefined => element.querySelector('.ex-sheet-notice')?.textContent ?? undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- no notice reads as missing, which the expectation names

function rowHeadingWidthPx(element: HTMLElement): number {
    const style = element.querySelector('.ex-row-heading')?.getAttribute('style');
    if (style === null || style === undefined) return 0;
    const width = /width: ([\d.]+)px/u.exec(style);
    if (width?.[1] === undefined) throw new Error(`A Row Heading carries no width: ${style}`);
    return Number(width[1]);
}

/** A press on the cell at the grid's `row`, `column`. */
function press(element: HTMLElement, row: number, column: number): void {
    const viewport = element.querySelector<HTMLElement>('.ex-viewport');
    if (viewport === null) throw new Error('The grid has no viewport.');
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
        Object.defineProperty(event, 'offsetX', { value: rowHeadingWidthPx(element) + (column * 99) + 20 });
        Object.defineProperty(event, 'offsetY', { value: row * 28 + 5 });
        viewport.dispatchEvent(event);
        if (type === 'mousedown' && !event.defaultPrevented) element.querySelector<HTMLElement>('.ex-scroller')?.focus();
    }
}

function key(name: string, init: KeyboardEventInit = {}): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

/** The copy the browser's command makes from the keyboard's element: what the grid wrote on it. */
function copied(): Map<string, string> {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const data = new Map<string, string>();
    const event = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { setData: (type: string, value: string) => { data.set(type, value); } } });
    target.dispatchEvent(event);
    return data;
}

/** The paste the browser's command makes on the keyboard's element, carrying `flavours`, or `text/plain` alone. */
function paste(flavours: string | ReadonlyMap<string, string>): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const held = typeof flavours === 'string' ? new Map([['text/plain', flavours]]) : flavours;
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => held.get(type) ?? '' } }); // oxlint-disable-line ex-grid/no-stand-in-default -- a clipboard answers the empty string for a type it does not hold
    target.dispatchEvent(event);
}

/** The Fill Handle dragged to the grid's `row`. */
async function dragHandle(element: HTMLElement, row: number): Promise<void> {
    const viewport = element.querySelector<HTMLElement>('.ex-viewport');
    if (viewport === null) throw new Error('The grid has no viewport.');
    const handle = await vi.waitFor(() => {
        const found = element.querySelector<HTMLElement>('.ex-selection .ex-fill-handle');
        if (found === null) throw new Error('No Fill Handle is painted.');
        return found;
    });
    const centre = (side: 'left' | 'top'): number => Number.parseFloat(handle.style[side]) + (Number.parseFloat(handle.style.width) / 2);
    const x = centre('left');
    for (const [type, left, top] of [['mousedown', x, centre('top')], ['mousemove', x - 20, (row * 28) + 5], ['mouseup', x - 20, (row * 28) + 5]] as const) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1 });
        Object.defineProperty(event, 'offsetX', { value: left });
        Object.defineProperty(event, 'offsetY', { value: top });
        viewport.dispatchEvent(event);
    }
}

/** The Amounts of the Sheet's rows 2 to 6, those left out among them, as the Sheet holds them. */
const amountsHeld = (sheet: SheetHandle): (string | undefined)[] => [1, 2, 3, 4, 5].map(row => sheet.workbook.shown.getValue(new CellAddress(row, 1))?.toString());

/** The Sheet's column `column`, its rows 2 to 6, as each Entry reads. */
const entriesHeld = (sheet: SheetHandle, column: number): (string | undefined)[] =>
    [1, 2, 3, 4, 5].map(row => sheet.workbook.shown.getEntry(new CellAddress(row, column))?.toString());

/** The Sheet filtered to North, its rows 2 and 4, the grid's rows 1 and 2; its first shown row after the range is 7. */
async function filteredToNorth(document: WorkbookDocument = workbookOf()): Promise<Mounted> {
    const mount = await sheetOf({ document });
    mount.sheet.setAutoFilter(CellRange.parse('A1:B6'));
    mount.sheet.filterColumn(0, { kind: 'values', values: ['North'], blanks: false });
    await vi.waitFor(() => { expect(rowLabels(mount.element, 4)).toEqual(['1', '2', '4', '7']); });
    return mount;
}

/** The grid's cell at `row`, `column` selected, and from it `down` rows and `across` columns further. */
async function select(mount: Mounted, row: number, column: number, down = 0, across = 0): Promise<void> {
    press(mount.element, row, column);
    mount.element.querySelector<HTMLElement>('.ex-scroller')?.focus();
    await mount.selected(`${String(row)},${String(column)} 1x1`);
    for (let i = 0; i < down; i++) key('ArrowDown', { shiftKey: true });
    for (let i = 0; i < across; i++) key('ArrowRight', { shiftKey: true });
    await mount.selected(`${String(row)},${String(column)} ${String(down + 1)}x${String(across + 1)}`);
}

/** The Sheet filtered to North, with both the Amounts shown selected across the row left out between them. */
async function selectedAcrossLeftOut(): Promise<Mounted> {
    const mount = await filteredToNorth();
    await select(mount, 1, 1, 1);
    return mount;
}


/** The header cells' buttons, by their names. */
const buttonNames = (element: HTMLElement): (string | null)[] => [...element.querySelectorAll<HTMLElement>('.ex-cell-button')].map(each => each.getAttribute('aria-label'));

function button(element: HTMLElement, name: string): HTMLElement {
    const found = [...element.querySelectorAll<HTMLElement>('.ex-cell-button')].find(each => each.getAttribute('aria-label') === name);
    if (found === undefined) throw new Error(`No cell button is named ${name}.`);
    return found;
}

function popover(element: HTMLElement): HTMLElement {
    const found = element.querySelector<HTMLElement>('.ex-popover .ex-sheet-filter');
    if (found === null) throw new Error('No AutoFilter popover stands.');
    return found;
}

function popoverButton(element: HTMLElement, words: string): HTMLButtonElement {
    const found = [...popover(element).querySelectorAll<HTMLButtonElement>('button')].find(each => each.textContent.trim() === words);
    if (found === undefined) throw new Error(`The popover has no ${words} button.`);
    return found;
}

/** The value list's entries as drawn: each label's text, ticked or not. */
const valuesListed = (element: HTMLElement): string[] => [...popover(element).querySelectorAll<HTMLLabelElement>('.ex-value-list label')]
    .map(label => `${label.querySelector('input')?.checked === true ? '[x]' : '[ ]'} ${label.textContent.trim()}`);

function untick(element: HTMLElement, value: string): void {
    const label = [...popover(element).querySelectorAll<HTMLLabelElement>('.ex-value-list label')].find(each => each.textContent.trim() === value);
    const box = label?.querySelector('input');
    if (box === undefined || box === null) throw new Error(`The value list has no ${value}.`);
    box.checked = false;
    box.dispatchEvent(new Event('change', { bubbles: true }));
}

/** A split Toolbar Item's face, which does what it shows. */
function toolbarFace(element: HTMLElement, name: string): HTMLButtonElement {
    const found = [...element.querySelectorAll<HTMLElement>('.ex-sheet-toolbar-split')].find(each => each.getAttribute('aria-label') === name)
        ?.querySelector<HTMLButtonElement>('.ex-sheet-toolbar-face');
    if (found === undefined || found === null) throw new Error(`No split Toolbar Item is named ${name}.`);
    return found;
}

const filterRow = [{ label: 'Data', items: ['filter'] as const }];

describe('turning the AutoFilter on and off (ADR-0733 section 4)', () => {
    it('SH-103: Filter over one cell takes its current region, and each header cell carries a button named by its header; pressed again, it goes', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf(), showToolbar: true, toolbar: filterRow });
        press(element, 2, 0);
        await selected('2,0 1x1');
        toolbarFace(element, 'Filter').click();
        await vi.waitFor(() => { expect(buttonNames(element)).toEqual(['Region: filter', 'Amount: filter']); });
        expect(sheet.workbook.shown.autoFilter?.range.toString()).toBe('A1:B6');
        toolbarFace(element, 'Filter').click();
        await vi.waitFor(() => { expect(buttonNames(element)).toEqual([]); });
        expect(sheet.workbook.shown.autoFilter).toBeUndefined();
    });

    it('SH-103: Ctrl+Shift+L turns it on and off as the item does', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf() });
        press(element, 1, 1);
        await selected('1,1 1x1');
        key('L', { ctrlKey: true, shiftKey: true });
        await vi.waitFor(() => { expect(buttonNames(element)).toHaveLength(2); });
        key('L', { ctrlKey: true, shiftKey: true });
        await vi.waitFor(() => { expect(sheet.workbook.shown.autoFilter).toBeUndefined(); });
    });

    it('SH-103: an empty cell with nothing round it has nothing to filter, and the notice says so', async () => {
        const { element, selected } = await sheetOf({ document: workbookOf() });
        press(element, 2, 4);
        await selected('2,4 1x1');
        key('L', { ctrlKey: true, shiftKey: true });
        await vi.waitFor(() => { expect(noticeOf(element)).toMatch(/^Nothing was filtered: select a cell in a table/u); });
    });

    it('SH-103: an open edit keeps the filter off, and the notice says why', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf() });
        press(element, 1, 0);
        await selected('1,0 1x1');
        key('7');
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(true); });
        key('L', { ctrlKey: true, shiftKey: true });
        await vi.waitFor(() => { expect(noticeOf(element)).toBe('Nothing was filtered while a cell is being edited. Press Enter to commit the edit or Escape to cancel it, then try again.'); });
        expect(sheet.isEditing).toBe(true);
        expect(buttonNames(element)).toEqual([]);
    });

    it('SH-103: a Protected Sheet refuses the filter and says so; from code it throws', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf(true) });
        press(element, 1, 0);
        await selected('1,0 1x1');
        key('L', { ctrlKey: true, shiftKey: true });
        await vi.waitFor(() => { expect(noticeOf(element)).toBe("Nothing was filtered: 'Sheet1' is protected. Unprotect it to filter."); });
        expect(() => sheet.setAutoFilter(CellRange.parse('A1:B6'))).toThrow(SheetRefusedError);
    });
});

describe("a header cell's popover (ADR-0733 sections 2 to 5)", () => {
    it('SH-103: the value list lists the shown texts with every one ticked; OK without one filters its rows, says how many are found, and marks the button', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf() });
        sheet.setAutoFilter(CellRange.parse('A1:B6'));
        await vi.waitFor(() => { expect(buttonNames(element)).toHaveLength(2); });
        button(element, 'Region: filter').click();
        await vi.waitFor(() => { expect(valuesListed(element)).toEqual(['[x] East', '[x] North', '[x] South']); });
        untick(element, 'South');
        popoverButton(element, 'OK').click();
        await vi.waitFor(() => { expect(rowLabels(element, 4)).toEqual(['1', '2', '4', '5']); });
        expect(columnShown(element, 0, 4)).toEqual(['Region', 'North', 'North', 'East']);
        expect(noticeOf(element)).toBe('3 of 5 records found');
        expect(button(element, 'Region: filter').hasAttribute('data-ex-filtered')).toBe(true);
        expect(element.querySelector('.ex-popover .ex-sheet-filter')).toBeNull();
    });

    it("SH-103: Number Filters keep the rows a condition keeps; Clear Filter From shows them again", async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf() });
        sheet.setAutoFilter(CellRange.parse('A1:B6'));
        await vi.waitFor(() => { expect(buttonNames(element)).toHaveLength(2); });
        button(element, 'Amount: filter').click();
        await vi.waitFor(() => { popoverButton(element, 'Number Filters…'); });
        popoverButton(element, 'Number Filters…').click();
        const [operator] = [...popover(element).querySelectorAll('select')];
        const [operand] = [...popover(element).querySelectorAll<HTMLInputElement>('.ex-sheet-filter-condition input')];
        if (operator === undefined || operand === undefined) throw new Error('The condition form is not drawn.');
        operator.value = 'greaterThan';
        operand.value = '12';
        popoverButton(element, 'OK').click();
        await vi.waitFor(() => { expect(columnShown(element, 1, 4)).toEqual(['Amount', '25', '40', '15']); });
        button(element, 'Amount: filter').click();
        await vi.waitFor(() => { popoverButton(element, 'Clear Filter From "Amount"'); });
        popoverButton(element, 'Clear Filter From "Amount"').click();
        await vi.waitFor(() => { expect(rowLabels(element, 6)).toEqual(['1', '2', '3', '4', '5', '6']); });
    });

    it('SH-103: Sort A to Z sorts the rows below the header by the column, and Cancel filters nothing', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf() });
        sheet.setAutoFilter(CellRange.parse('A1:B6'));
        await vi.waitFor(() => { expect(buttonNames(element)).toHaveLength(2); });
        button(element, 'Amount: filter').click();
        await vi.waitFor(() => { popoverButton(element, 'Cancel'); });
        popoverButton(element, 'Cancel').click();
        expect(sheet.workbook.shown.filteredRows.isEmpty).toBe(true);
        button(element, 'Amount: filter').click();
        await vi.waitFor(() => { popoverButton(element, 'Sort Smallest to Largest'); });
        popoverButton(element, 'Sort Smallest to Largest').click();
        await vi.waitFor(() => { expect(columnShown(element, 1, 6)).toEqual(['Amount', '5', '10', '15', '25', '40']); });
    });
});

describe('what crosses rows the AutoFilter leaves out (ADR-0733 section 5)', () => {
    it('SH-104: Delete clears the shown cells only, and the rows left out between them keep their values', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf() });
        sheet.setAutoFilter(CellRange.parse('A1:B6'));
        sheet.filterColumn(0, { kind: 'values', values: ['North'], blanks: false });
        await vi.waitFor(() => { expect(rowLabels(element, 3)).toEqual(['1', '2', '4']); });
        // Grid rows 1 and 2 are the Sheet's rows 2 and 4; row 3 between them is left out.
        press(element, 1, 1);
        press(element, 2, 1);
        element.querySelector<HTMLElement>('.ex-scroller')?.focus();
        await selected('2,1 1x1');
        key('ArrowUp', { shiftKey: true });
        await selected('1,1 2x1');
        key('Delete');
        await vi.waitFor(() => { expect(columnShown(element, 1, 3)).toEqual(['Amount', '', '']); });
        const on = sheet.workbook.shown;
        expect(on.getValue(new CellAddress(2, 1))?.toString()).toBe('25');
        expect(on.getValue(new CellAddress(4, 1))?.toString()).toBe('40');
    });

    it('SH-104: Ctrl+Enter writes the shown cells only', async () => {
        const { sheet } = await selectedAcrossLeftOut();
        key('7');
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(true); });
        key('Enter', { ctrlKey: true });
        await vi.waitFor(() => { expect(amountsHeld(sheet)).toEqual(['7', '25', '7', '40', '15']); });
        expect(sheet.undo()).toBe(true);
        expect(amountsHeld(sheet)).toEqual(['10', '25', '5', '40', '15']);
    });

    it('SH-104: a copy holds the shown rows only', async () => {
        await selectedAcrossLeftOut();
        expect(copied().get('text/plain')).toBe('10\r\n5\r\n');
    });

    it('SH-104: a copy over rows left out carries the columns hidden inside it, so its paste back puts each value in its own column', async () => {
        const mount = await filteredToNorth(workbookOf(false, workbook => {
            workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse('C2'), 'c two'));
            workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse('C4'), 'c four'));
            workbook.hideColumns('Sheet1', 1, 1);
        }));
        await select(mount, 1, 0, 1, 1);
        const flavours = copied();
        expect(flavours.get('text/plain')).toBe('North\t10\tc two\r\nNorth\t5\tc four\r\n');
        mount.sheet.do(SheetEdit.clear([CellRange.parse('B2:C2')]));
        await select(mount, 1, 0);
        paste(flavours);
        await vi.waitFor(() => { expect(entriesHeld(mount.sheet, 2)).toEqual(['c two', undefined, 'c four', undefined, undefined]); });
        expect(amountsHeld(mount.sheet)).toEqual(['10', '25', '5', '40', '15']);
    });

    it('SH-104: one value pasted over the rows shown is written into each of them and into no row left out, as one step', async () => {
        const { element, sheet, selected } = await selectedAcrossLeftOut();
        // A table of one cell, as a spreadsheet copies one: plain text of one value goes into one cell (ADR-0014).
        paste(new Map([['text/plain', '99'], ['text/html', '<table><tr><td>99</td></tr></table>']]));
        await vi.waitFor(() => { expect(amountsHeld(sheet)).toEqual(['99', '25', '99', '40', '15']); });
        await selected('1,1 2x1');
        expect(noticeOf(element) ?? '').toBe(''); // oxlint-disable-line ex-grid/no-stand-in-default -- no notice and an empty one both say nothing
        expect(sheet.undo()).toBe(true);
        expect(amountsHeld(sheet)).toEqual(['10', '25', '5', '40', '15']);
        expect(sheet.canUndo).toBe(false);
    });

    it('SH-104: a block pasted over the rows shown lays its rows onto them one after another', async () => {
        const { sheet } = await selectedAcrossLeftOut();
        paste('1\r\n2\r\n');
        await vi.waitFor(() => { expect(amountsHeld(sheet)).toEqual(['1', '25', '2', '40', '15']); });
    });

    it('SH-104: a block that does not repeat over the rows shown is refused, changes nothing and says why', async () => {
        const { element, sheet } = await selectedAcrossLeftOut();
        // Over the Sheet's rows 2 to 4, the row left out counted, it would fit.
        paste('1\r\n2\r\n3\r\n');
        await vi.waitFor(() => { expect(noticeOf(element)).toBe('Nothing was pasted: the selection is not a whole multiple of the copied block. Select one cell, or a range the block repeats over exactly.'); });
        expect(amountsHeld(sheet)).toEqual(['10', '25', '5', '40', '15']);
        expect(sheet.canUndo).toBe(false);
    });

    it('SH-104: a block pasted onto one cell runs over the rows shown from it, past the rows left out, and the Selection covers what was pasted', async () => {
        const mount = await filteredToNorth();
        const { sheet, selected } = mount;
        await select(mount, 1, 0);
        paste('p\t1\r\nq\t2\r\nr\t3\r\n');
        await vi.waitFor(() => { expect(amountsHeld(sheet)).toEqual(['1', '25', '2', '40', '15']); });
        expect(entriesHeld(sheet, 0)).toEqual(['p', 'South', 'q', 'East', 'South']);
        expect(sheet.workbook.shown.getValue(CellAddress.parse('B7'))?.toString()).toBe('3');
        await selected('1,0 3x2');
    });

    it("SH-104: the Sheet's own copy pasted over the rows shown carries its Formulas, each shifted to its own row, and its formats", async () => {
        const mount = await filteredToNorth(workbookOf(false, workbook => {
            workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse('C8'), '=B8+1'));
            workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse('C9'), '=B9*2'));
            workbook.do('Sheet1', SheetEdit.setNumberFormat(CellRange.parse('C9'), NumberFormat.parse('0.00')));
        }));
        const { sheet } = mount;
        // The Sheet's rows 8 and 9 are the grid's 4 and 5.
        await select(mount, 4, 2, 1);
        const flavours = copied();
        await select(mount, 1, 2);
        paste(flavours);
        await vi.waitFor(() => { expect(entriesHeld(sheet, 2)).toEqual(['=B2+1', undefined, '=B4*2', undefined, undefined]); });
        expect(sheet.workbook.shown.getDisplay(CellAddress.parse('C4')).text).toBe('10.00');
        expect(sheet.workbook.shown.getNumberFormat(CellAddress.parse('C3')).equals(NumberFormat.general)).toBe(true);
        // One Formula of it, over both rows shown.
        await select(mount, 1, 2);
        const one = copied();
        await select(mount, 1, 3, 1);
        paste(one);
        await vi.waitFor(() => { expect(entriesHeld(sheet, 3)).toEqual(['=C2+1', undefined, '=C4+1', undefined, undefined]); });
        expect(sheet.undo()).toBe(true);
        expect(entriesHeld(sheet, 3)).toEqual([undefined, undefined, undefined, undefined, undefined]);
        expect(sheet.undo()).toBe(true);
        expect(entriesHeld(sheet, 2)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    });

    it('SH-104: over rows left out, a row hidden by hand is not written either: a paste, Ctrl+Enter, Ctrl+D and Delete reach the rows shown', async () => {
        const mount = await sheetOf({ document: workbookOf(false, workbook => { workbook.hideRows('Sheet1', 3, 1); }) });
        const { element, sheet } = mount;
        sheet.setAutoFilter(CellRange.parse('A1:B6'));
        // South's row 3 is left out by the filter and row 4 hidden by hand; 2 and 5 are shown.
        sheet.filterColumn(0, { kind: 'values', values: ['North', 'East'], blanks: false });
        await vi.waitFor(() => { expect(rowLabels(element, 4)).toEqual(['1', '2', '5', '7']); });
        await select(mount, 1, 1, 1);
        paste('1\r\n2\r\n');
        await vi.waitFor(() => { expect(amountsHeld(sheet)).toEqual(['1', '25', '5', '2', '15']); });
        key('8');
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(true); });
        key('Enter', { ctrlKey: true });
        await vi.waitFor(() => { expect(amountsHeld(sheet)).toEqual(['8', '25', '5', '8', '15']); });
        sheet.do(SheetEdit.enter(CellAddress.parse('B2'), '9'));
        key('d', { ctrlKey: true });
        await vi.waitFor(() => { expect(amountsHeld(sheet)).toEqual(['9', '25', '5', '9', '15']); });
        key('Delete');
        await vi.waitFor(() => { expect(amountsHeld(sheet)).toEqual([undefined, '25', '5', undefined, '15']); });
    });

    it('SH-104: on a Protected Sheet a paste over rows left out is judged on the cells it writes', async () => {
        const document = workbookOf(true, workbook => {
            workbook.setAutoFilter('Sheet1', CellRange.parse('A1:B6'));
            workbook.filterColumn('Sheet1', 0, { kind: 'values', values: ['North'], blanks: false });
            workbook.do('Sheet1', SheetEdit.setCellFormat([CellRange.parse('B2'), CellRange.parse('B4')], new CellFormatChange({ locked: false })));
        });
        const mount = await sheetOf({ document });
        await vi.waitFor(() => { expect(rowLabels(mount.element, 3)).toEqual(['1', '2', '4']); });
        await select(mount, 1, 1, 1);
        // B3, left out between them, is Locked.
        paste('1\r\n2\r\n');
        await vi.waitFor(() => { expect(amountsHeld(mount.sheet)).toEqual(['1', '25', '2', '40', '15']); });
        key('d', { ctrlKey: true });
        await vi.waitFor(() => { expect(amountsHeld(mount.sheet)).toEqual(['1', '25', '1', '40', '15']); });
    });

    it('SH-104: Ctrl+D and Ctrl+R write the rows shown only, a Formula shifted to each, as one step', async () => {
        const mount = await filteredToNorth(workbookOf(false, workbook => { workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse('C2'), '=B2*2')); }));
        const { sheet } = mount;
        await select(mount, 1, 2, 1);
        key('d', { ctrlKey: true });
        await vi.waitFor(() => { expect(entriesHeld(sheet, 2)).toEqual(['=B2*2', undefined, '=B4*2', undefined, undefined]); });
        await select(mount, 1, 2, 1, 1);
        key('r', { ctrlKey: true });
        await vi.waitFor(() => { expect(entriesHeld(sheet, 3)).toEqual(['=C2*2', undefined, '=C4*2', undefined, undefined]); });
        expect(sheet.undo()).toBe(true);
        expect(entriesHeld(sheet, 3)).toEqual([undefined, undefined, undefined, undefined, undefined]);
        expect(sheet.undo()).toBe(true);
        expect(entriesHeld(sheet, 2)).toEqual(['=B2*2', undefined, undefined, undefined, undefined]);
        expect(sheet.canUndo).toBe(false);
    });

    it('SH-104: the Fill Handle dragged over rows left out is refused, changes nothing and says why', async () => {
        const mount = await filteredToNorth();
        await select(mount, 1, 1);
        await dragHandle(mount.element, 2);
        await vi.waitFor(() => { expect(noticeOf(mount.element)).toBe('Nothing was filled: the cells filled span rows the filter leaves out. Fill the shown rows a run at a time, or clear the filter first.'); });
        expect(amountsHeld(mount.sheet)).toEqual(['10', '25', '5', '40', '15']);
        expect(mount.sheet.canUndo).toBe(false);
    });

    it('SH-103: the handle filters, clears and filters again by code, and Reapply shows a row whose value stopped matching', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf() });
        expect(sheet.setAutoFilter(CellRange.parse('A1:B6'))).toBe(true);
        expect(sheet.filterColumn(0, { kind: 'values', values: ['North'], blanks: false })).toBe(true);
        await vi.waitFor(() => { expect(rowLabels(element, 3)).toEqual(['1', '2', '4']); });
        sheet.do(SheetEdit.enter(new CellAddress(1, 0), 'West'));
        await vi.waitFor(() => { expect(columnShown(element, 0, 2)).toEqual(['Region', 'West']); });
        expect(sheet.reapplyAutoFilter()).toBe(true);
        await vi.waitFor(() => { expect(rowLabels(element, 2)).toEqual(['1', '4']); });
        expect(sheet.clearAutoFilter()).toBe(true);
        await vi.waitFor(() => { expect(rowLabels(element, 6)).toEqual(['1', '2', '3', '4', '5', '6']); });
        expect(buttonNames(element)).toEqual([]);
    });
});
