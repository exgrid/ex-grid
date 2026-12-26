// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Sheet's hidden rows and columns as ExSheet shows them (ADR-0731). What the engine
// records, how an insertion moves a hidden row and what SUBTOTAL passes over are the shared cases'
// (tests/cases/sheet/hidden-rows-and-columns.json); here, that the grid is shown the rest with the Sheet's numbers and
// letters and the gaps marked, that the keys, the Context Menu and the handle hide and show, that the Selection is
// mapped across, and what is refused and said.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CellAddress, CellRange, Culture, SheetEdit, SheetRefusedError, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { GridSelection } from '@ex-grid/core';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';
import { sheetFindStep } from '../src/sheet-find';
import { SheetPlaces } from '../src/sheet-places';

const mounted: SheetHandle[] = [];

afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
});

/** A Workbook whose Sheet1 holds its row's number in A and ten times it in C, rows 1 to 12, with `hide` done to it. */
function workbookOf(hide: (workbook: Workbook) => void = () => undefined, protect = false): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'));
    for (let row = 0; row < 12; row++) {
        workbook.do('Sheet1', SheetEdit.enter(new CellAddress(row, 0), String(row + 1)));
        workbook.do('Sheet1', SheetEdit.enter(new CellAddress(row, 2), String((row + 1) * 10)));
    }
    hide(workbook);
    if (protect) workbook.protect('Sheet1');
    return workbook.toDocument();
}

async function sheetOf(options: SheetOptions): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle; readonly selected: () => string }> {
    const element = document.createElement('div');
    document.body.append(element);
    let last: GridSelection | undefined;
    const sheet = createSheet(element, { locale: 'en-US', viewportWidth: 600, viewportHeight: 400, onSelectionChanged: selection => { last = selection; }, ...options });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    // The Selection the grid holds, in its positions: each range as top,left rows x columns.
    const selected = (): string => (last === undefined ? 'none' : last.ranges
        .map(range => `${String(range.topRow)},${String(range.leftColumn)} ${String(range.rowCount)}x${String(range.columnCount)}`).join(' '));
    return { element, sheet, selected };
}

const scrolling = (element: HTMLElement): HTMLElement[] => [...element.querySelectorAll<HTMLElement>('.ex-viewport > .ex-rows > .ex-row')];
/** The first `count` Row Headings as drawn: each label, and the gap its classes mark. */
const headings = (element: HTMLElement, count: number): string[] => scrolling(element).slice(0, count).map(row => {
    const heading = row.querySelector('.ex-row-heading');
    if (heading === null) throw new Error('A row carries no Row Heading.');
    const before = heading.classList.contains('ex-heading-gap-before') ? '^' : '';
    const after = heading.classList.contains('ex-heading-gap-after') ? 'v' : '';
    return `${before}${heading.textContent}${after}`;
});
/** The first `count` Column Headings as drawn, each with the gap its classes mark. */
const letters = (element: HTMLElement, count: number): string[] => [...element.querySelectorAll('.ex-header [role="columnheader"]')].slice(0, count).map(cell => {
    const before = cell.classList.contains('ex-heading-gap-before') ? '<' : '';
    const after = cell.classList.contains('ex-heading-gap-after') ? '>' : '';
    return `${before}${cell.textContent.trim()}${after}`;
});
const noticeOf = (element: HTMLElement): string | undefined => element.querySelector('.ex-sheet-notice')?.textContent ?? undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- no notice reads as missing, which the expectation names
const nameBox = (element: HTMLElement): HTMLInputElement => {
    const box = element.querySelector<HTMLInputElement>('input.ex-name-box');
    if (box === null) throw new Error('The Sheet shows no Name Box.');
    return box;
};

function rowHeadingWidthPx(element: HTMLElement): number {
    const style = element.querySelector('.ex-row-heading')?.getAttribute('style');
    if (style === null || style === undefined) return 0;
    const width = /width: ([\d.]+)px/u.exec(style);
    if (width?.[1] === undefined) throw new Error(`A Row Heading carries no width: ${style}`);
    return Number(width[1]);
}

/** A press on the grid's cell at `row`, `column`: its positions, which leave the hidden rows and columns out. */
function press(element: HTMLElement, row: number, column: number, init: MouseEventInit = {}): void {
    const viewport = element.querySelector<HTMLElement>('.ex-viewport');
    if (viewport === null) throw new Error('The grid has no viewport.');
    const headingPx = rowHeadingWidthPx(element);
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0, ...init });
        Object.defineProperty(event, 'offsetX', { value: headingPx + (column * 99) + 20 });
        Object.defineProperty(event, 'offsetY', { value: row * 28 + 5 });
        viewport.dispatchEvent(event);
        if (type === 'mousedown' && !event.defaultPrevented) element.querySelector<HTMLElement>('.ex-scroller')?.focus();
    }
}

/** What the cells at `addresses` hold, as words. */
const held = (sheet: SheetHandle, ...addresses: string[]): (string | undefined)[] => addresses.map(address => sheet.workbook.shown.getValue(CellAddress.parse(address))?.toString());

/** Drags the Fill Handle from where it is painted onto the grid's `row`, in its column. */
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

function key(name: string, init: KeyboardEventInit = {}): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

function go(element: HTMLElement, typed: string): void {
    const box = nameBox(element);
    box.focus();
    box.value = typed;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    element.querySelector('form.ex-name-box-form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

/** The grid's Context Menu opened over the cell at `row`, `column`, and the words of its items. */
function openMenu(element: HTMLElement, row: number, column: number): string[] {
    const viewport = element.querySelector<HTMLElement>('.ex-viewport');
    if (viewport === null) throw new Error('The grid has no viewport.');
    const headingPx = rowHeadingWidthPx(element);
    for (const [type, button] of [['mousedown', 2], ['contextmenu', 2]] as const) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button });
        Object.defineProperty(event, 'offsetX', { value: headingPx + (column * 99) + 20 });
        Object.defineProperty(event, 'offsetY', { value: row * 28 + 5 });
        viewport.dispatchEvent(event);
    }
    return [...element.querySelectorAll<HTMLButtonElement>('.ex-popover button[role=menuitem]')].map(item => item.textContent.trim());
}

function choose(element: HTMLElement, words: string): void {
    const item = [...element.querySelectorAll<HTMLButtonElement>('.ex-popover button[role=menuitem]')].find(found => found.textContent.trim() === words);
    if (item === undefined) throw new Error(`The menu offers no ${words}.`);
    item.click();
}

describe('the grid is shown the rows and columns not hidden (ADR-0731 section 3)', () => {
    it("SH-91: the Row Headings keep the Sheet's numbers and the Column Headings its letters, and each heading beside a hidden run marks it", async () => {
        const { element } = await sheetOf({ document: workbookOf(workbook => {
            workbook.hideRows('Sheet1', 2, 2);
            workbook.hideColumns('Sheet1', 1, 1);
        }) });
        await vi.waitFor(() => { expect(headings(element, 5)).toEqual(['1', '2v', '^5', '6', '7']); });
        expect(letters(element, 3)).toEqual(['A>', '<C', 'D']);
        // Grid row 2 shows the Sheet's row 5, and grid column 1 its column C.
        expect(scrolling(element)[2]?.querySelector('[aria-colindex="2"]')?.textContent).toBe('50');
        press(element, 2, 1);
        await vi.waitFor(() => { expect(nameBox(element).value).toBe('C5'); });
    });

    it('SH-91: the Name Box refuses a place whose first cell is hidden, and says how to go there', async () => {
        const { element, selected } = await sheetOf({ document: workbookOf(workbook => {
            workbook.hideRows('Sheet1', 2, 2);
            workbook.hideColumns('Sheet1', 1, 1);
        }) });
        press(element, 0, 0);
        go(element, 'A4');
        await vi.waitFor(() => { expect(noticeOf(element)).toBe('Row 4 is hidden: unhide it to go there.'); });
        go(element, 'B1');
        await vi.waitFor(() => { expect(noticeOf(element)).toBe('Column B is hidden: unhide it to go there.'); });
        // A range that starts on a shown cell takes the hidden ones between.
        go(element, 'A2:A6');
        await vi.waitFor(() => { expect(selected()).toBe('1,0 3x1'); });
        expect(nameBox(element).value).toBe('A2');
    });
});

/** What the first `count` rows the grid shows hold in A, by their Row Headings. */
const values = (element: HTMLElement, count: number): string[] => scrolling(element).slice(0, count)
    .map(row => `${String(row.querySelector('.ex-row-heading')?.textContent)}=${String(row.querySelector('[aria-colindex="1"]')?.textContent)}`);

describe('an insertion or a deletion moves a hidden row (ADR-0731 section 2)', () => {
    it('SH-91: a row inserted above a hidden one moves it down, and the grid still shows every other row and not that one', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf(workbook => { workbook.hideRows('Sheet1', 2, 1); }) });
        press(element, 3, 0);
        await vi.waitFor(() => { expect(nameBox(element).value).toBe('A5'); });
        sheet.do(SheetEdit.insertRows(0));
        await vi.waitFor(() => { expect(values(element, 5)).toEqual(['1=', '2=1', '3=2', '5=4', '6=5']); });
        expect(headings(element, 5)).toEqual(['1', '2', '3v', '^5', '6']);
        // The Selection stays on the Sheet's cell, as it does where nothing is hidden.
        await vi.waitFor(() => { expect([nameBox(element).value, selected()]).toEqual(['A5', '3,0 1x1']); });
        sheet.undo();
        await vi.waitFor(() => { expect(values(element, 4)).toEqual(['1=1', '2=2', '4=4', '5=5']); });
        sheet.redo();
        await vi.waitFor(() => { expect(values(element, 4)).toEqual(['1=', '2=1', '3=2', '5=4']); });
        sheet.do(SheetEdit.deleteRows(0, 2));
        await vi.waitFor(() => { expect(values(element, 3)).toEqual(['1=2', '3=4', '4=5']); });
    });

    it('SH-91: a column inserted before a hidden one moves it too', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf(workbook => { workbook.hideColumns('Sheet1', 1, 1); }) });
        expect(letters(element, 2)).toEqual(['A>', '<C']);
        sheet.do(SheetEdit.insertColumns(0));
        await vi.waitFor(() => { expect(letters(element, 4)).toEqual(['A', 'B>', '<D', 'E']); });
        expect(scrolling(element)[0]?.querySelector('[aria-colindex="3"]')?.textContent).toBe('10');
        sheet.undo();
        await vi.waitFor(() => { expect(letters(element, 3)).toEqual(['A>', '<C', 'D']); });
    });

    it('SH-91, SH-103: a row inserted above an AutoFilter\'s range moves the rows it leaves out', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf() });
        sheet.setAutoFilter(CellRange.parse('A3:C12'));
        sheet.filterColumn(0, { kind: 'values', values: ['4', '8'], blanks: false });
        await vi.waitFor(() => { expect(values(element, 5)).toEqual(['1=1', '2=2', '3=3', '4=4', '8=8']); });
        sheet.do(SheetEdit.insertRows(0));
        await vi.waitFor(() => { expect(values(element, 6)).toEqual(['1=', '2=1', '3=2', '4=3', '5=4', '9=8']); });
    });
});

describe('Hide and Unhide (ADR-0731 section 5)', () => {
    it("SH-92: Ctrl+9 hides the Selection's rows and Ctrl+( shows those inside it; no step, the document raised, and the Selection mapped", async () => {
        let raised = 0;
        const { element, sheet, selected } = await sheetOf({ document: workbookOf(), onWorkbookChanged: () => { raised += 1; } });
        press(element, 2, 0);
        press(element, 3, 0, { shiftKey: true });
        key('9', { ctrlKey: true });
        await vi.waitFor(() => { expect(headings(element, 4)).toEqual(['1', '2v', '^5', '6']); });
        expect([...sheet.workbook.shown.hiddenRows.runs]).toEqual([{ first: 2, last: 3 }]);
        expect([sheet.canUndo, raised]).toEqual([false, 1]);
        // Every row selected was hidden: the Focus lands on the cell the grid now shows in its place.
        await vi.waitFor(() => { expect(nameBox(element).value).toBe('A5'); });
        // Rows 2 to 5 selected span the hidden 3 and 4; Ctrl+( shows them, and the Selection still covers 2 to 5.
        press(element, 1, 0);
        press(element, 2, 0, { shiftKey: true });
        key('(', { ctrlKey: true, shiftKey: true });
        await vi.waitFor(() => { expect(headings(element, 5)).toEqual(['1', '2', '3', '4', '5']); });
        expect([sheet.workbook.shown.hiddenRows.isEmpty, raised]).toEqual([true, 2]);
        await vi.waitFor(() => { expect(selected()).toBe('1,0 4x1'); });
    });

    it('SH-92: Ctrl+0 hides the columns; Hide and Unhide stand on the Context Menu over whole rows or whole columns alone', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf() });
        press(element, 0, 1);
        key('0', { ctrlKey: true });
        await vi.waitFor(() => { expect(letters(element, 3)).toEqual(['A>', '<C', 'D']); });
        expect(openMenu(element, 0, 0)).not.toContain('Hide rows');
        key('Escape');
        go(element, '2:3');
        await vi.waitFor(() => { expect(selected()).toBe('1,0 2x16383'); });
        const offered = openMenu(element, 1, 0);
        expect(offered).toEqual(expect.arrayContaining(['Hide rows', 'Unhide rows']));
        expect(offered).not.toContain('Hide columns');
        choose(element, 'Hide rows');
        await vi.waitFor(() => { expect(headings(element, 3)).toEqual(['1v', '^4', '5']); });
        go(element, 'A:C');
        await vi.waitFor(() => { expect(selected()).toBe('0,0 1048574x2'); });
        expect(openMenu(element, 0, 0)).toEqual(expect.arrayContaining(['Hide columns', 'Unhide columns']));
        choose(element, 'Unhide columns');
        await vi.waitFor(() => { expect(letters(element, 3)).toEqual(['A', 'B', 'C']); });
        expect([...sheet.workbook.shown.hiddenRows.runs]).toEqual([{ first: 1, last: 2 }]);
    });

    it('SH-92: the handle hides and shows on a Sheet named or the only one, and another Sheet opens with its rows hidden', async () => {
        const workbook = new Workbook(Culture.of('en-US'), ['Sheet1', 'Sheet2']);
        for (let row = 0; row < 6; row++) workbook.do('Sheet2', SheetEdit.enter(new CellAddress(row, 0), String(row + 1)));
        const { element, sheet } = await sheetOf({ document: workbook.toDocument() });
        expect(() => sheet.hideRows(0, 1)).toThrow(SheetRefusedError);
        expect(sheet.hideRows(1, 2, 'Sheet2')).toBe(true);
        expect(sheet.hideRows(1, 2, 'Sheet2')).toBe(false);
        expect(sheet.unhideColumns(0, 3, 'Sheet1')).toBe(false);
        const tab = [...element.querySelectorAll<HTMLElement>('.ex-sheet-tab')].find(found => found.textContent === 'Sheet2');
        tab?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
        tab?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
        await vi.waitFor(() => { expect(headings(element, 3)).toEqual(['1v', '^4', '5']); });
        expect(() => sheet.hideColumns(0, 16_384, 'Sheet2')).toThrow(RangeError);
    });

    it("SH-93: what is refused is said: an edit open, a Protected Sheet, and every row at once; the handle throws the engine's refusal", async () => {
        const open = await sheetOf({ document: workbookOf() });
        press(open.element, 0, 0);
        key('7');
        await vi.waitFor(() => { expect(open.sheet.isEditing).toBe(true); });
        key('9', { ctrlKey: true });
        expect(noticeOf(open.element)).toBe('Nothing was hidden or shown: a cell is being edited. Press Enter to commit the edit or Escape to cancel it, then try again.');
        key('Escape');
        go(open.element, '1:1048576');
        await vi.waitFor(() => { expect(open.selected()).toBe('0,0 1048576x16384'); });
        key('9', { ctrlKey: true });
        expect(noticeOf(open.element)).toBe('Nothing was hidden: a Sheet shows at least one row.');
        expect(open.sheet.workbook.shown.hiddenRows.isEmpty).toBe(true);

        const locked = await sheetOf({ document: workbookOf(() => undefined, true) });
        press(locked.element, 0, 0);
        key('9', { ctrlKey: true });
        expect(noticeOf(locked.element)).toBe('Nothing was changed: Sheet1 is protected, so its formats and rules, its notes and comments, its column widths, its row heights and its rows and columns stay as they are.');
        expect(() => locked.sheet.hideRows(0, 1)).toThrow(SheetRefusedError);
        expect(locked.sheet.workbook.shown.hiddenRows.isEmpty).toBe(true);
    });
});

describe('a fill over hidden rows and columns (ADR-0731 section 4)', () => {
    it('SH-91: Ctrl+D writes the hidden rows between the row it copies and the next one shown, as one step', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf(workbook => { workbook.hideRows('Sheet1', 2, 2); }) });
        const before = held(sheet, 'A2', 'A3', 'A4', 'A5', 'A6');
        // The grid's rows 1 and 2 are the Sheet's rows 2 and 5.
        press(element, 1, 0);
        press(element, 2, 0, { shiftKey: true });
        await vi.waitFor(() => { expect(selected()).toBe('1,0 2x1'); });
        key('d', { ctrlKey: true });
        await vi.waitFor(() => { expect(held(sheet, 'A2', 'A3', 'A4', 'A5', 'A6')).toEqual([before[0], before[0], before[0], before[0], before[4]]); });
        expect(sheet.undo()).toBe(true);
        expect(held(sheet, 'A2', 'A3', 'A4', 'A5', 'A6')).toEqual(before);
    });

    it('SH-91: Ctrl+R writes the hidden columns between the column it copies and the next one shown', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf(workbook => { workbook.hideColumns('Sheet1', 1, 1); }) });
        press(element, 1, 0);
        press(element, 1, 1, { shiftKey: true });
        await vi.waitFor(() => { expect(selected()).toBe('1,0 1x2'); });
        key('r', { ctrlKey: true });
        await vi.waitFor(() => { expect(held(sheet, 'A2', 'B2', 'C2', 'D2')).toEqual(['2', '2', '2', undefined]); });
    });

    it('SH-91: the Fill Handle dragged down and up over hidden rows writes them too, a series counted through them', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf(workbook => {
            for (const row of [3, 4, 5, 6]) workbook.do('Sheet1', SheetEdit.clear([CellRange.parse(`A${String(row)}`)]));
            workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse('A1'), '10'));
            workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse('A2'), '20'));
            workbook.hideRows('Sheet1', 2, 2);
        }) });
        // The grid shows the Sheet's rows 1, 2, 5, 6: from A1:A2, dragged two rows down, over the hidden 3 and 4.
        press(element, 0, 0);
        press(element, 1, 0, { shiftKey: true });
        await vi.waitFor(() => { expect(selected()).toBe('0,0 2x1'); });
        await dragHandle(element, 3);
        await vi.waitFor(() => { expect(held(sheet, 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7')).toEqual(['10', '20', '30', '40', '50', '60', '7']); });
        await vi.waitFor(() => { expect(selected()).toBe('0,0 4x1'); });
        // And up from the Sheet's row 5, over the hidden rows, to its row 2: a lone number is copied.
        press(element, 2, 2);
        await vi.waitFor(() => { expect(selected()).toBe('2,2 1x1'); });
        key('Escape');
        press(element, 2, 0);
        await vi.waitFor(() => { expect(selected()).toBe('2,0 1x1'); });
        await dragHandle(element, 1);
        await vi.waitFor(() => { expect(held(sheet, 'A1', 'A2', 'A3', 'A4', 'A5')).toEqual(['10', '50', '50', '50', '50']); });
    });

    it('SH-91: Ctrl+D on one row under hidden ones writes nothing it was not given, and the notice says why', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf(workbook => { workbook.hideRows('Sheet1', 2, 2); }) });
        press(element, 2, 0);
        await vi.waitFor(() => { expect(selected()).toBe('2,0 1x1'); });
        key('d', { ctrlKey: true });
        await vi.waitFor(() => { expect(noticeOf(element)).toBe('Nothing was filled: the row above the selection, or the column to its left, is hidden. Unhide it, or select the cells to fill from as well.'); });
        expect(held(sheet, 'A2', 'A3', 'A4', 'A5')).toEqual(['2', '3', '4', '5']);
        expect(sheet.canUndo).toBe(false);
        // A row whose neighbour above is shown fills as it always has.
        press(element, 3, 0);
        await vi.waitFor(() => { expect(selected()).toBe('3,0 1x1'); });
        key('d', { ctrlKey: true });
        await vi.waitFor(() => { expect(held(sheet, 'A6')).toEqual(['5']); });
    });
});

/** The copy the browser's command makes from the keyboard's element: what the grid wrote on it, by its type. */
function copied(): ReadonlyMap<string, string> {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const data = new Map<string, string>();
    const event = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { setData: (type: string, value: string) => { data.set(type, value); } } });
    target.dispatchEvent(event);
    return data;
}

/** The paste the browser's command makes on the keyboard's element, carrying `flavours`. */
function paste(flavours: ReadonlyMap<string, string>): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => flavours.get(type) ?? '' } }); // oxlint-disable-line ex-grid/no-stand-in-default -- a clipboard answers the empty string for a type it does not hold
    target.dispatchEvent(event);
}

/** The Sheet with its rows 3 and 4 and its column B hidden, `each` typed in B2 and B3, and the grid's rows 1 and 2, the
 * Sheet's rows 2 and 5, selected over `columns` of the grid's columns from A. */
async function selectedAcrossHidden(columns: 1 | 2): Promise<Awaited<ReturnType<typeof sheetOf>>> {
    const mount = await sheetOf({ document: workbookOf(workbook => {
        workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse('B2'), 'b two'));
        workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse('B3'), 'b three'));
        workbook.hideRows('Sheet1', 2, 2);
        workbook.hideColumns('Sheet1', 1, 1);
    }) });
    press(mount.element, 1, 0);
    press(mount.element, 2, columns - 1, { shiftKey: true });
    await vi.waitFor(() => { expect(mount.selected()).toBe(`1,0 2x${String(columns)}`); });
    return mount;
}

function findPanel(element: HTMLElement, selector: string): HTMLElement {
    const found = element.querySelector<HTMLElement>(`.ex-popover-find ${selector}`);
    if (found === null) throw new Error(`The find panel has no ${selector}.`);
    return found;
}

function typeInFind(element: HTMLElement, selector: string, text: string): void {
    const field = findPanel(element, selector);
    if (!(field instanceof HTMLInputElement)) throw new Error(`${selector} is no field.`);
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
}

/** The Find All list as drawn, line by line. */
const linesFound = (element: HTMLElement): string[] => Array.from(element.querySelectorAll('.ex-popover-find .ex-find-all-line'),
    line => Array.from(line.children, part => part.textContent).join(' = '));

describe('what crosses hidden rows and columns (ADR-0731 section 4)', () => {
    it('SH-91: a copy holds the hidden rows and columns between the corners', async () => {
        await selectedAcrossHidden(2);
        expect(copied().get('text/plain')).toBe('2\tb two\t20\r\n3\tb three\t30\r\n4\t\t40\r\n5\t\t50\r\n');
    });

    it('SH-91: a paste over a Selection writes every cell between its corners, the hidden ones among them, as one step', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf(workbook => { workbook.hideRows('Sheet1', 2, 2); }) });
        const column = (): (string | undefined)[] => held(sheet, 'A1', 'A2', 'A3', 'A4', 'A5', 'A6');
        // One cell of the Sheet's own copy, C1's 10, over the Sheet's rows 2 to 5, of which 3 and 4 are hidden.
        press(element, 0, 2);
        await vi.waitFor(() => { expect(selected()).toBe('0,2 1x1'); });
        const ten = copied();
        press(element, 1, 0);
        press(element, 2, 0, { shiftKey: true });
        await vi.waitFor(() => { expect(selected()).toBe('1,0 2x1'); });
        paste(ten);
        await vi.waitFor(() => { expect(column()).toEqual(['1', '10', '10', '10', '10', '6']); });
        expect(sheet.undo()).toBe(true);
        expect(column()).toEqual(['1', '2', '3', '4', '5', '6']);
        // Another program's two rows, which repeat over the four: row 5 takes the second, as the rows counted say.
        paste(new Map([['text/plain', 'p\r\nq\r\n']]));
        await vi.waitFor(() => { expect(column()).toEqual(['1', 'p', 'q', 'p', 'q', '6']); });
        expect(sheet.undo()).toBe(true);
        // Three hidden between make five rows, which two do not repeat over: nothing is written, and the notice says why.
        sheet.hideRows(4, 1);
        await vi.waitFor(() => { expect(headings(element, 3)).toEqual(['1', '2v', '^6']); });
        press(element, 1, 0);
        press(element, 2, 0, { shiftKey: true });
        await vi.waitFor(() => { expect(selected()).toBe('1,0 2x1'); });
        paste(new Map([['text/plain', 'p\r\nq\r\n']]));
        await vi.waitFor(() => { expect(noticeOf(element)).toBe('Nothing was pasted: the selection is not a whole multiple of the copied block. Select one cell, or a range the block repeats over exactly.'); });
        expect(column()).toEqual(['1', '2', '3', '4', '5', '6']);
    });

    it('SH-91: a block pasted onto one cell runs through the hidden rows and columns, and the Selection covers what was pasted', async () => {
        const { element, sheet, selected } = await selectedAcrossHidden(1);
        press(element, 1, 0);
        await vi.waitFor(() => { expect(selected()).toBe('1,0 1x1'); });
        paste(new Map([['text/plain', 'p\tq\tr\r\ns\tt\tu\r\nv\tw\tx\r\ny\tz\t!\r\n']]));
        await vi.waitFor(() => { expect(held(sheet, 'A2', 'B2', 'C2', 'A3', 'B3', 'A5', 'C5', 'A6')).toEqual(['p', 'q', 'r', 's', 't', 'y', '!', '6']); });
        // Four rows by three columns of the Sheet, of which the grid shows rows 2 and 5 and columns A and C.
        await vi.waitFor(() => { expect(selected()).toBe('1,0 2x2'); });
        // Delete clears what was pasted and no row after it.
        key('Delete');
        await vi.waitFor(() => { expect(held(sheet, 'A2', 'A3', 'A5', 'C5', 'A6', 'A7')).toEqual([undefined, undefined, undefined, undefined, '6', '7']); });
    });

    it('SH-91: Delete clears, and Ctrl+Enter writes, the hidden cells inside the Selection, each as one step', async () => {
        const { sheet } = await selectedAcrossHidden(1);
        key('Delete');
        await vi.waitFor(() => { expect(held(sheet, 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'B3')).toEqual(['1', undefined, undefined, undefined, undefined, '6', 'b three']); });
        expect(sheet.undo()).toBe(true);
        expect(held(sheet, 'A2', 'A3', 'A4', 'A5')).toEqual(['2', '3', '4', '5']);
        key('7');
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(true); });
        key('Enter', { ctrlKey: true });
        await vi.waitFor(() => { expect(held(sheet, 'A1', 'A2', 'A3', 'A4', 'A5', 'A6')).toEqual(['1', '7', '7', '7', '7', '6']); });
        expect(sheet.undo()).toBe(true);
        expect(held(sheet, 'A2', 'A3', 'A4', 'A5')).toEqual(['2', '3', '4', '5']);
    });

    it('SH-91: rows inserted and deleted over a Selection that spans hidden ones count them', async () => {
        const { element, sheet, selected } = await sheetOf({ document: workbookOf(workbook => { workbook.hideRows('Sheet1', 2, 2); }) });
        press(element, 0, 0);
        go(element, '2:5');
        await vi.waitFor(() => { expect(selected()).toBe('1,0 2x16384'); });
        openMenu(element, 1, 0);
        choose(element, 'Delete rows');
        await vi.waitFor(() => { expect(held(sheet, 'A1', 'A2', 'A3')).toEqual(['1', '6', '7']); });
        expect(sheet.workbook.shown.hiddenRows.isEmpty).toBe(true);
        expect(sheet.undo()).toBe(true);
        expect([...sheet.workbook.shown.hiddenRows.runs]).toEqual([{ first: 2, last: 3 }]);
        await vi.waitFor(() => { expect(headings(element, 3)).toEqual(['1', '2v', '^5']); });
        go(element, '2:5');
        await vi.waitFor(() => { expect(selected()).toBe('1,0 2x16384'); });
        openMenu(element, 1, 0);
        choose(element, 'Insert rows above');
        // Four rows, as many as the Sheet's rows 2 to 5.
        await vi.waitFor(() => { expect(held(sheet, 'A1', 'A2', 'A5', 'A6', 'A7', 'A9')).toEqual(['1', undefined, undefined, '2', '3', '5']); });
    });

    it('SH-91: the Selection Summary leaves the hidden cells out', async () => {
        const { element } = await selectedAcrossHidden(1);
        // 2 and 5; 3 and 4 between them are hidden.
        await vi.waitFor(() => { expect(element.querySelector('.ex-summary')?.textContent).toContain('Sum: 7'); });
        expect(element.querySelector('.ex-summary')?.textContent).toContain('Count: 2');
    });

    it('SH-91: the Frozen Panes pin the frozen rows and columns that are shown', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf(workbook => {
            workbook.freezePanes('Sheet1', 5, 3);
            workbook.hideRows('Sheet1', 2, 2);
            workbook.hideColumns('Sheet1', 1, 1);
        }) });
        const pinned = (): (string | undefined)[] => [...element.querySelectorAll('.ex-pinned-rows-top .ex-row')].map(row => row.querySelector('.ex-row-heading')?.textContent);
        await vi.waitFor(() => { expect(pinned()).toEqual(['1', '2', '5']); });
        expect(headings(element, 1)).toEqual(['6']);
        const pinnedColumns = (): string[] => [...element.querySelectorAll('.ex-header [role="columnheader"].ex-pinned')].map(cell => cell.textContent.trim());
        expect(pinnedColumns()).toEqual(['A', 'C']);
        sheet.unhideRows(2, 2);
        await vi.waitFor(() => { expect(pinned()).toEqual(['1', '2', '3', '4', '5']); });
        expect([sheet.workbook.shown.frozenRows, sheet.workbook.shown.frozenColumns]).toEqual([5, 3]);
    });

    it('SH-91: Ctrl+arrow reads the blocks over the shown cells alone', async () => {
        // A holds the Sheet's rows 1 to 12 without 3, 4 and 8; 3 and 4 are hidden, blank, and 9 to 12, filled.
        const { element } = await sheetOf({ document: workbookOf(workbook => {
            workbook.do('Sheet1', SheetEdit.clear(['A3:A4', 'A8'].map(range => CellRange.parse(range))));
            workbook.hideRows('Sheet1', 2, 2);
            workbook.hideRows('Sheet1', 8, 4);
        }) });
        press(element, 0, 0);
        key('ArrowDown', { ctrlKey: true });
        // Rows 2 and 5 stand together, so the block runs from 1 to 7.
        await vi.waitFor(() => { expect(nameBox(element).value).toBe('A7'); });
        key('ArrowDown', { ctrlKey: true });
        // Nothing shown is filled past it: the Sheet's last row.
        await vi.waitFor(() => { expect(nameBox(element).value).toBe('A1048576'); });
        key('ArrowUp', { ctrlKey: true });
        await vi.waitFor(() => { expect(nameBox(element).value).toBe('A7'); });
    });

    it('SH-91: the words that name a row say its Row Heading\'s number, not its place in the grid', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf(workbook => {
            workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse('A6'), '=1+2'));
            workbook.hideRows('Sheet1', 2, 2);
        }) });
        // The Sheet's row 6, the grid's fourth.
        press(element, 3, 0);
        key('F2');
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(true); });
        expect(element.querySelector('.ex-editor')?.getAttribute('aria-label')).toBe('A, row 6');
        key('Escape');
        key('h', { ctrlKey: true });
        await vi.waitFor(() => { expect(element.querySelector('.ex-popover-find input.ex-find-replace-field')).not.toBeNull(); });
        typeInFind(element, 'input.ex-find-field', '+');
        typeInFind(element, 'input.ex-find-replace-field', '+)');
        findPanel(element, 'button.ex-find-replace-all').click();
        await vi.waitFor(() => { expect(element.querySelector('.ex-popover-find')?.textContent).toContain('Nothing was replaced. Row 6, A: '); });
    });

    it('SH-91: Find All lists no hidden cell and Replace All writes none, over the Sheet and over the Workbook', async () => {
        const workbook = new Workbook(Culture.of('en-US'), ['Sheet1', 'Sheet2']);
        for (const name of ['Sheet1', 'Sheet2']) {
            for (const address of ['A1', 'A3', 'B5', 'C6']) workbook.do(name, SheetEdit.enter(CellAddress.parse(address), 'rate'));
            workbook.hideRows(name, 2, 1);
            workbook.hideColumns(name, 1, 1);
        }
        const { element, sheet } = await sheetOf({ document: workbook.toDocument() });
        press(element, 8, 0);
        key('h', { ctrlKey: true });
        await vi.waitFor(() => { expect(element.querySelector('.ex-popover-find input.ex-find-replace-field')).not.toBeNull(); });
        typeInFind(element, 'input.ex-find-field', 'rate');
        findPanel(element, 'button.ex-find-all-button').click();
        await vi.waitFor(() => { expect(linesFound(element)).toEqual(['Row 1, A = rate', 'Row 6, C = rate']); });
        findPanel(element, 'input.ex-sheet-find-within-workbook').click();
        findPanel(element, 'button.ex-find-all-button').click();
        await vi.waitFor(() => { expect(linesFound(element)).toEqual(['Sheet1!A1 = rate', 'Sheet1!C6 = rate', 'Sheet2!A1 = rate', 'Sheet2!C6 = rate']); });
        const on = (name: string): (string | undefined)[] => ['A1', 'A3', 'B5', 'C6'].map(address => sheet.workbook.find(name)?.getEntryText(CellAddress.parse(address)));
        typeInFind(element, 'input.ex-find-replace-field', 'price');
        findPanel(element, 'button.ex-find-replace-all').click();
        await vi.waitFor(() => { expect(on('Sheet2')).toEqual(['price', 'rate', 'rate', 'price']); });
        expect(on('Sheet1')).toEqual(['price', 'rate', 'rate', 'price']);
        expect(sheet.undo()).toBe(true);
        expect([...on('Sheet1'), ...on('Sheet2')]).toEqual(['rate', 'rate', 'rate', 'rate', 'rate', 'rate', 'rate', 'rate']);
        press(element, 8, 0);
        key('h', { ctrlKey: true });
        await vi.waitFor(() => { expect(element.querySelector('.ex-popover-find input.ex-find-replace-field')).not.toBeNull(); });
        typeInFind(element, 'input.ex-find-field', 'rate');
        typeInFind(element, 'input.ex-find-replace-field', 'price');
        findPanel(element, 'input.ex-sheet-find-within-sheet').click();
        findPanel(element, 'button.ex-find-replace-all').click();
        await vi.waitFor(() => { expect(on('Sheet1')).toEqual(['price', 'rate', 'rate', 'price']); });
        expect(on('Sheet2')).toEqual(['rate', 'rate', 'rate', 'rate']);
    });
});

function hidden(): SheetPlaces {
    const workbook = new Workbook(Culture.of('en-US'));
    for (const address of ['A1', 'A3', 'A6']) workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse(address), 'x'));
    workbook.hideRows('Sheet1', 1, 3);
    workbook.hideColumns('Sheet1', 1, 1);
    return SheetPlaces.of(workbook.shown);
}

describe("the grid's positions turned into the Sheet's (ADR-0731 sections 3 and 4)", () => {
    it('SH-91: a grid range covers the hidden rows and columns between its corners, and a Sheet range is shown from its first shown cell to its last', () => {
        const places = hidden();
        expect([places.rowCount, places.columnCount]).toEqual([1_048_576 - 3, 16_384 - 1]);
        expect(places.range({ topRow: 0, leftColumn: 0, rowCount: 2, columnCount: 2 }).toString()).toBe('A1:C5');
        expect(places.selection(CellRange.parse('A2:B4'))).toBeUndefined();
        expect(places.selection(CellRange.parse('A3:C9'))).toEqual({ topRow: 1, leftColumn: 0, rowCount: 5, columnCount: 2 });
        expect([places.rowLabel(1), places.rowGap(0), places.rowGap(1), places.columnGap(0), places.columnGap(2)]).toEqual(['5', 'after', 'before', 'after', 'before']);
        expect(places.position(CellAddress.parse('A3'))).toBeUndefined();
    });

    it('SH-91: a Find step passes over a hidden row, and its answer is a grid row', () => {
        const workbook = new Workbook(Culture.of('en-US'));
        for (const address of ['A1', 'A3', 'A6']) workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse(address), 'x'));
        workbook.hideRows('Sheet1', 1, 3);
        const sheet = workbook.shown;
        const request = { text: 'x', matchCase: false, wholeCell: false, backward: false, columns: ['A', 'C'], rowSequenceVersion: 0, from: { row: 0, column: 0 } };
        expect(sheetFindStep(sheet, request, SheetPlaces.of(sheet))).toEqual({ found: true, row: 2, column: 'A' });
    });
});
