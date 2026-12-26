// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Sheet's Merged Cells as the user reaches them (ADR-0877). What the engine merges, keeps and
// refuses is the shared cases' (tests/cases/sheet/merged-cells.json), and how the grid selects and paints one the core's
// (selection/merged-cells.json, grid-merged-cells.test.ts); here, what every part of one shows, the Merge & Centre item, the
// menu, the question before values are discarded, and what editing, pasting, clearing and Ctrl+arrow do over one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    BorderChange, BorderLine, CellAddress, CellColour, CellFill, CellFormatChange, CellRange, Culture, HiddenPositions, NumberFormat, SheetEdit, Workbook, type CellNote, type MergeOptions, type WorkbookDocument,
} from '@ex-grid/sheet-engine';
import type { GridSelection } from '@ex-grid/core';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';
import { SheetEdges } from '../src/sheet-edges';
import { SheetMarks } from '../src/sheet-annotations';
import { SheetFonts } from '../src/sheet-fonts';
import { SheetIcons } from '../src/sheet-icons';
import { SheetRow } from '../src/sheet-row';
import { sheetWords } from '../src/sheet-words';
import { fontsLikeABrowser } from './fonts-like-a-browser';

const mounted: SheetHandle[] = [];
let browser: ReturnType<typeof fontsLikeABrowser>;
beforeEach(() => {
    browser = fontsLikeABrowser((text, sizePx) => Array.from(text).length * sizePx * 0.5);
});
afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
    browser.restore();
});

const at = (address: string): CellAddress => CellAddress.parse(address);
const note = (text: string): CellNote => ({ kind: 'note', author: '', text });
const merge = (range: string, options?: MergeOptions): SheetEdit => SheetEdit.mergeCells([CellRange.parse(range)], options);
function documentOf(entries: Readonly<Record<string, string>>, also: (workbook: Workbook) => void = () => undefined): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'));
    for (const [address, text] of Object.entries(entries)) workbook.do('Sheet1', SheetEdit.enter(at(address), text));
    also(workbook);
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
    const sheet = createSheet(element, { locale: 'en-US', viewportWidth: 700, viewportHeight: 400, onSelectionChanged: selection => { last = selection; }, ...options });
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
function cellAt(element: HTMLElement, address: string): HTMLElement {
    const { row, column } = at(address);
    const found = rowsDrawn(element)[row]?.querySelector<HTMLElement>(`[aria-colindex="${String(column + 1)}"]`);
    if (found === null || found === undefined) throw new Error(`${address} is not drawn.`);
    return found;
}
/** What the cell shows of a merge's text: its own text in the first, and the text the stylesheet paints in any other. */
const shown = (element: HTMLElement, address: string): string | undefined => {
    const box = cellAt(element, address).querySelector<HTMLElement>('.ex-merged-text');
    return box === null ? undefined : box.dataset['exText'] ?? box.textContent;
};
const texts = (element: HTMLElement, ...addresses: readonly string[]): (string | undefined)[] => addresses.map(address => shown(element, address));
const noticeOf = (element: HTMLElement): string | undefined => element.querySelector('.ex-sheet-notice')?.textContent ?? undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- no notice reads as missing, which the expectation names
const mergedIn = (sheet: SheetHandle): string => sheet.workbook.shown.mergedCells.ranges.map(range => range.toString()).join(' ');
const nameBox = (element: HTMLElement): string | undefined => element.querySelector<HTMLInputElement>('.ex-name-box, .ex-name-box input')?.value;

function rowHeadingWidthPx(element: HTMLElement): number {
    const width = /width: ([\d.]+)px/u.exec(String(element.querySelector('.ex-row-heading')?.getAttribute('style')));
    if (width?.[1] === undefined) throw new Error('A Row Heading carries no width.');
    return Number(width[1]);
}

/** A press on the cell `address`, with nothing scrolled and the rows one height. */
function press(element: HTMLElement, address: string, init: MouseEventInit = {}): void {
    const { row, column } = at(address);
    const viewport = element.querySelector<HTMLElement>('.ex-viewport');
    if (viewport === null) throw new Error('The grid has no viewport.');
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0, ...init });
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

/** What the browser's copy command put on the clipboard. */
function copied(): Record<string, string> {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const data: Record<string, string> = {};
    const event = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { setData: (type: string, value: string) => { data[type] = value; } } });
    target.dispatchEvent(event);
    return data;
}

function paste(data: Readonly<Record<string, string>>): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => data[type] ?? '' } }); // oxlint-disable-line ex-grid/no-stand-in-default -- a flavour the copy did not write reads as the browser's empty one
    target.dispatchEvent(event);
}

function secondary(element: HTMLElement, address: string): void {
    const { row, column } = at(address);
    const viewport = element.querySelector<HTMLElement>('.ex-viewport');
    if (viewport === null) throw new Error('The grid has no viewport.');
    for (const type of ['mousedown', 'contextmenu']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 2 });
        Object.defineProperty(event, 'offsetX', { value: rowHeadingWidthPx(element) + (column * 99) + 20 });
        Object.defineProperty(event, 'offsetY', { value: row * 28 + 5 });
        viewport.dispatchEvent(event);
    }
}
const menuEntries = (element: HTMLElement): HTMLElement[] => [...element.querySelectorAll<HTMLElement>('.ex-popover button[role="menuitem"]')];
const menuItems = (element: HTMLElement): string[] => menuEntries(element).map(each => each.textContent.trim());
function pick(element: HTMLElement, words: string): void {
    const found = menuEntries(element).find(each => each.textContent.trim() === words);
    if (found === undefined) throw new Error(`The menu has no ${words}.`);
    found.click();
}
/** Format Cells opened by its key, on its Alignment tab. */
async function alignmentOf(element: HTMLElement): Promise<{ readonly box: HTMLInputElement; readonly wrap: HTMLInputElement; readonly ok: () => void }> {
    key('1', { ctrlKey: true });
    const form = await vi.waitFor(() => {
        const found = element.querySelector<HTMLFormElement>('.ex-popover-consumer form.ex-format-cells');
        if (found === null) throw new Error('Format Cells is not open.');
        return found;
    });
    [...form.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(tab => tab.textContent === 'Alignment')?.click();
    const box = form.querySelector<HTMLInputElement>('.ex-format-cells-merge');
    const wrap = form.querySelector<HTMLInputElement>('.ex-format-cells-wrap');
    if (box === null || wrap === null) throw new Error('The Alignment tab draws no box for a merge.');
    return { box, wrap, ok: () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); } };
}

const mergeRow: SheetOptions['toolbar'] = [{ label: 'Cells', items: ['mergeCells'] }];
function toolbarPart(element: HTMLElement, part: 'face' | 'arrow'): HTMLButtonElement {
    const split = element.querySelector<HTMLElement>('.ex-sheet-toolbar-split[aria-label="Merge & Centre"]');
    const found = part === 'face' ? split?.querySelector<HTMLButtonElement>('.ex-sheet-toolbar-face') : [...(split?.querySelectorAll('button') ?? [])].at(-1); // oxlint-disable-line ex-grid/no-stand-in-default -- an item not drawn is thrown for below
    if (found === null || found === undefined) throw new Error('No Merge & Centre item is drawn.');
    return found;
}
const choices = (element: HTMLElement): HTMLElement[] => [...element.querySelectorAll<HTMLElement>('.ex-popover-consumer [role="menuitem"], .ex-popover-consumer [role="menuitemradio"], .ex-popover-consumer [role="option"]')];
function choose(element: HTMLElement, words: string): void {
    const found = choices(element).find(each => each.textContent.trim() === words);
    if (found === undefined) throw new Error(`No choice reads '${words}', but: ${choices(element).map(each => each.textContent.trim()).join(', ')}.`);
    found.click();
}

const merged = (entries: Readonly<Record<string, string>>, ...ranges: readonly string[]): WorkbookDocument =>
    documentOf(entries, workbook => { for (const range of ranges) workbook.do('Sheet1', merge(range)); });

describe('What a Merged Cell shows (ADR-0877 section 5)', () => {
    it('SH-251: every painted cell of it answers with its first cell\'s, a value changed there included', async () => {
        const { element, sheet } = await sheetOf({ document: documentOf({ B2: 'Desk total' }, workbook => { workbook.do('Sheet1', merge('B2:C4')); }) });
        expect(texts(element, 'B2', 'C2', 'B4', 'C4', 'D2')).toEqual(['Desk total', 'Desk total', 'Desk total', 'Desk total', undefined]);
        expect(cellAt(element, 'B2').getAttribute('aria-colspan')).toBe('2');
        sheet.do(SheetEdit.enter(at('B2'), '=6*7'));
        await vi.waitFor(() => { expect(texts(element, 'B2', 'C4')).toEqual(['42', '42']); });
    });

    it('SH-251: its Fill and Font are the first cell\'s, and its Borders those of its outer edge alone', () => {
        const workbook = new Workbook(Culture.of('en-US'));
        const line = new BorderLine('thin');
        workbook.do('Sheet1', SheetEdit.setCellFormat([CellRange.parse('A1:B2')], new CellFormatChange({ fill: CellFill.solid(CellColour.fromRgb(0xff_ff_00)), borders: new BorderChange({ top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line }) })));
        workbook.do('Sheet1', merge('A1:B2'));
        workbook.do('Sheet1', SheetEdit.setCellFormat([CellRange.parse('A1')], new CellFormatChange({ bold: true })));
        const painted = (address: string): readonly unknown[] => {
            const appearance = new SheetRow(workbook.shown, at(address).row).appearanceAt(at(address).column, 0, new SheetIcons(sheetWords()), new SheetMarks(sheetWords()), new SheetFonts({}));
            return [appearance.bold, appearance.fill, (['top', 'right', 'bottom', 'left'] as const).filter(side => appearance[side] !== undefined).join(' ')];
        };
        expect(['A1', 'B1', 'A2', 'B2'].map(address => painted(address))).toEqual([
            [true, 0xff_ff_00, 'top left'], [true, 0xff_ff_00, 'top right'], [true, 0xff_ff_00, 'bottom left'], [true, 0xff_ff_00, 'right bottom'],
        ]);
    });

    it('SH-251: with its first row and column hidden, the part shown holds the Entry, and is one cell to the Name Box and the Selection', async () => {
        const { element, sheet, selected } = await sheetOf({ document: documentOf({ A1: 'Desk total' }, workbook => { workbook.do('Sheet1', merge('A1:C3')); }) });
        sheet.hideRows(0, 1);
        sheet.hideColumns(0, 1);
        await vi.waitFor(() => { expect(cellAt(element, 'A1').getAttribute('aria-colspan')).toBe('2'); });
        // The grid's first cell is the Sheet's B2.
        expect(texts(element, 'A1', 'B2')).toEqual(['Desk total', 'Desk total']);
        press(element, 'B2');
        await selected('0,0 2x2');
        await vi.waitFor(() => { expect(nameBox(element)).toBe('A1'); });
        key('Delete');
        await vi.waitFor(() => { expect(sheet.workbook.shown.getEntryText(at('A1'))).toBe(''); });
    });

    it('SH-251: a merge at the last columns of a Sheet of a given size stays whole while a column before it is hidden and shown again', async () => {
        const { element, sheet } = await sheetOf({ document: documentOf({ C2: 'x' }, workbook => { workbook.do('Sheet1', merge('C2:D3')); }), sheetSize: { rows: 20, columns: 4 } });
        const span = (address: string): string | null => cellAt(element, address).getAttribute('aria-colspan');
        expect(span('C2')).toBe('2');
        sheet.hideColumns(0, 1);
        await vi.waitFor(() => { expect(span('B2')).toBe('2'); });
        sheet.unhideColumns(0, 1);
        await vi.waitFor(() => { expect(span('C2')).toBe('2'); });
        sheet.do(SheetEdit.deleteRows(2, 1));
        await vi.waitFor(() => { expect(cellAt(element, 'C2').getAttribute('aria-rowspan')).toBeNull(); });
        sheet.undo();
        await vi.waitFor(() => { expect(cellAt(element, 'C2').getAttribute('aria-rowspan')).toBe('2'); });
    });

    it('SH-251: one beside a long text stops it, whether or not it holds anything', () => {
        const workbook = new Workbook(Culture.of('en-US'));
        workbook.do('Sheet1', SheetEdit.enter(at('A1'), 'x'));
        workbook.do('Sheet1', merge('C1:D1'));
        const row = new SheetRow(workbook.shown, 0);
        expect([row.heldAt(1, 'right'), row.heldAt(8, 'left')]).toEqual([2, 3]);
    });
});

describe('Merging by hand (ADR-0877 section 2)', () => {
    it('SH-250: the Merge & Centre item merges the Selection and centres it, and pressed on the Merged Cell unmerges it, each one step', async () => {
        const { element, sheet, selected } = await sheetOf({ document: documentOf({ A1: 'Title' }), showToolbar: true, toolbar: mergeRow });
        press(element, 'A1');
        press(element, 'C1', { shiftKey: true });
        await selected('0,0 1x3');
        toolbarPart(element, 'face').click();
        await vi.waitFor(() => { expect(texts(element, 'A1', 'C1')).toEqual(['Title', 'Title']); });
        expect([mergedIn(sheet), sheet.cellFormatAt(at('A1')).alignment]).toEqual(['A1:C1', 'center']);
        sheet.undo();
        expect([mergedIn(sheet), sheet.cellFormatAt(at('A1')).alignment]).toEqual(['', 'general']);
        sheet.redo();
        toolbarPart(element, 'face').click();
        await vi.waitFor(() => { expect(mergedIn(sheet)).toBe(''); });
        expect(texts(element, 'A1', 'C1')).toEqual([undefined, undefined]);
    });

    it('SH-250: its list holds Excel\'s four, and Merge Across merges each row by itself', async () => {
        const { element, sheet, selected } = await sheetOf({ document: documentOf({ A1: 'a', A2: 'b' }), showToolbar: true, toolbar: mergeRow });
        press(element, 'A1');
        press(element, 'B2', { shiftKey: true });
        await selected('0,0 2x2');
        toolbarPart(element, 'arrow').click();
        await vi.waitFor(() => { expect(choices(element).map(each => each.textContent.trim())).toEqual(['Merge & Centre', 'Merge Across', 'Merge Cells', 'Unmerge Cells']); });
        choose(element, 'Merge Across');
        await vi.waitFor(() => { expect(mergedIn(sheet)).toBe('A1:B1 A2:B2'); });
    });

    it('SH-250: a merge that would discard values asks first, saying how many; Cancel changes nothing', async () => {
        const { element, sheet, selected } = await sheetOf({ document: documentOf({ A1: '1', B1: '2', A2: '3' }), showToolbar: true, toolbar: mergeRow });
        const ask = async (): Promise<void> => {
            press(element, 'A1');
            press(element, 'B2', { shiftKey: true });
            await selected('0,0 2x2');
            toolbarPart(element, 'face').click();
            await vi.waitFor(() => { expect(noticeOf(element)).toBe('Merging cells only keeps the upper-left value and note and discards the others. Cells that would lose what they hold: 2.'); });
        };
        await ask();
        choose(element, 'Cancel');
        await vi.waitFor(() => { expect(choices(element)).toEqual([]); });
        expect([mergedIn(sheet), sheet.workbook.shown.getEntryText(at('B1'))]).toEqual(['', '2']);
        await ask();
        choose(element, 'Merge and discard the others');
        await vi.waitFor(() => { expect(mergedIn(sheet)).toBe('A1:B2'); });
        expect(['A1', 'B1', 'A2'].map(address => sheet.workbook.shown.getEntryText(at(address)))).toEqual(['1', '', '']);
        sheet.undo();
        expect(['A1', 'B1', 'A2'].map(address => sheet.workbook.shown.getEntryText(at(address)))).toEqual(['1', '2', '3']);
    });

    it('SH-250, ADR-0776: a note that would go is asked about too, a cell that holds both counted once, and the one of the value kept goes with it', async () => {
        const { element, sheet, selected } = await sheetOf({
            document: documentOf({ B1: '2', C1: '3' }, workbook => {
                for (const [address, text] of [['A1', 'first'], ['B1', 'kept'], ['C1', 'third']] as const) workbook.do('Sheet1', SheetEdit.annotate(at(address), note(text)));
            }), showToolbar: true, toolbar: mergeRow,
        });
        press(element, 'A1');
        press(element, 'C1', { shiftKey: true });
        await selected('0,0 1x3');
        toolbarPart(element, 'face').click();
        await vi.waitFor(() => { expect(noticeOf(element)).toBe('Merging cells only keeps the upper-left value and note and discards the others. Cells that would lose what they hold: 2.'); });
        choose(element, 'Merge and discard the others');
        await vi.waitFor(() => { expect(mergedIn(sheet)).toBe('A1:C1'); });
        expect(sheet.workbook.shown.annotations.map(({ address, annotation }) => [address.toString(), annotation.kind === 'note' ? annotation.text : ''])).toEqual([['A1', 'kept']]);
        sheet.undo();
        expect(sheet.workbook.shown.annotations).toHaveLength(3);
    });

    it('SH-228, ADR-0804: revised to a document that writes under a Merged Cell, the Merged Cell goes, and the others stay', async () => {
        const { sheet } = await sheetOf({ document: documentOf({ A1: 'Title', A3: 'x' }) });
        sheet.do(merge('A1:B1'));
        sheet.do(merge('A3:B3'));
        expect(sheet.revise(documentOf({ A1: 'Title', B1: 'Q1', A3: 'y' }))).toBe(true);
        expect([mergedIn(sheet), sheet.workbook.shown.getEntryText(at('B1')), sheet.workbook.shown.getEntryText(at('A3'))]).toEqual(['A3:B3', 'Q1', 'y']);
        sheet.undo();
        expect([mergedIn(sheet), sheet.workbook.shown.getEntryText(at('B1'))]).toEqual(['A1:B1 A3:B3', '']);
    });

    it('SH-250: on a Protected Sheet nothing is merged, and the notice says why', async () => {
        const { element, sheet, selected } = await sheetOf({ document: documentOf({ A1: 'a' }, workbook => { workbook.protect('Sheet1'); }), showToolbar: true, toolbar: mergeRow });
        press(element, 'A1');
        press(element, 'B1', { shiftKey: true });
        await selected('0,0 1x2');
        toolbarPart(element, 'face').click();
        await vi.waitFor(() => { expect(noticeOf(element)).toMatch(/^Nothing was changed: Sheet1 is protected/u); });
        expect(mergedIn(sheet)).toBe('');
    });
});

describe('Merging from the menu and Format Cells (ADR-0877 section 2)', () => {
    it('SH-250: the Context Menu merges a Selection of several cells and unmerges a Merged Cell, and offers neither over one cell', async () => {
        const { element, sheet, selected } = await sheetOf({ document: documentOf({ A1: 'a' }) });
        press(element, 'A1');
        await selected('0,0 1x1');
        secondary(element, 'A1');
        await vi.waitFor(() => { expect(menuItems(element)).toContain('Format Cells…'); });
        expect(menuItems(element).filter(each => each.includes('erge'))).toEqual([]);
        key('Escape');
        press(element, 'A1');
        press(element, 'B2', { shiftKey: true });
        await selected('0,0 2x2');
        secondary(element, 'B2');
        await vi.waitFor(() => { expect(menuItems(element)).toContain('Merge cells'); });
        pick(element, 'Merge cells');
        await vi.waitFor(() => { expect(mergedIn(sheet)).toBe('A1:B2'); });
        expect(sheet.cellFormatAt(at('A1')).alignment).toBe('general');
        secondary(element, 'A1');
        await vi.waitFor(() => { expect(menuItems(element)).toContain('Unmerge cells'); });
        pick(element, 'Unmerge cells');
        await vi.waitFor(() => { expect(mergedIn(sheet)).toBe(''); });
    });

    it('SH-250: Format Cells\' box reads merged, mixed and not, and OK merges with the formats it sets, one step', async () => {
        const { element, sheet, selected } = await sheetOf({ document: documentOf({ A1: 'a' }) });
        press(element, 'A1');
        press(element, 'B2', { shiftKey: true });
        await selected('0,0 2x2');
        const { box, ok, wrap } = await alignmentOf(element);
        expect([box.checked, box.indeterminate]).toEqual([false, false]);
        for (const each of [box, wrap]) {
            each.checked = true;
            each.dispatchEvent(new Event('change', { bubbles: true }));
        }
        ok();
        await vi.waitFor(() => { expect(mergedIn(sheet)).toBe('A1:B2'); });
        expect(sheet.workbook.shown.getTextPlacement(at('A1')).wrap).toBe(true);
        const again = await alignmentOf(element);
        expect([again.box.checked, again.box.indeterminate]).toEqual([true, false]);
        key('Escape');
        press(element, 'C3', { shiftKey: true });
        await selected('0,0 3x3');
        const mixed = await alignmentOf(element);
        expect([mixed.box.checked, mixed.box.indeterminate]).toEqual([false, true]);
        key('Escape');
        sheet.undo();
        expect([mergedIn(sheet), sheet.workbook.shown.getTextPlacement(at('A1')).wrap]).toEqual(['', false]);
    });
});

describe('Working over a Merged Cell (ADR-0877 section 6)', () => {
    it('SH-252: with its first row scrolled out of the Window, the Formula Bar shows its Entry, follows a change to it, and typing goes there', async () => {
        const { element, sheet, selected } = await sheetOf({ document: merged({ B2: 'Long' }, 'B2:C400') });
        const bar = (): string | undefined => element.querySelector<HTMLInputElement>('.ex-formula-bar-text')?.value;
        const scroller = element.querySelector<HTMLElement>('.ex-scroller');
        if (scroller === null) throw new Error('No scroller.');
        press(element, 'B2');
        await selected('1,1 399x2');
        scroller.scrollTop = 6000;
        scroller.dispatchEvent(new Event('scroll'));
        // Its lower rows painted, the scroll at rest.
        await vi.waitFor(() => { expect(element.querySelector('[id$="-r220c1"] .ex-merged-text')).not.toBeNull(); });
        await vi.waitFor(() => { expect(bar()).toBe('Long'); });
        sheet.do(SheetEdit.enter(at('B2'), 'Longer'));
        await vi.waitFor(() => { expect(bar()).toBe('Longer'); });
        key('F2');
        const editor = await vi.waitFor(() => {
            const found = element.querySelector<HTMLInputElement>('.ex-editor:not(.ex-formula-bar-text)');
            if (found === null) throw new Error('No editor is open.');
            return found;
        });
        expect(editor.value).toBe('Longer');
        editor.value = '42';
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        key('Enter');
        await vi.waitFor(() => { expect(sheet.workbook.shown.getEntryText(at('B2'))).toBe('42'); });
    });

    it('SH-252: a press on any part of it selects it whole, the Name Box names its first cell, and what is typed goes there', async () => {
        const { element, sheet, selected } = await sheetOf({ document: merged({}, 'B2:D3') });
        press(element, 'C3');
        await selected('1,1 2x3');
        expect(nameBox(element)).toBe('B2');
        key('F2');
        await vi.waitFor(() => { expect(document.activeElement?.matches('input, textarea')).toBe(true); });
        const editor = await vi.waitFor(() => {
            const found = element.querySelector<HTMLTextAreaElement>('.ex-editor');
            if (found === null) throw new Error('No editor is open.');
            return found;
        });
        editor.value = '42';
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        key('Enter');
        await vi.waitFor(() => { expect(sheet.workbook.shown.getEntryText(at('B2'))).toBe('42'); });
    });

    it('SH-252: a number typed into one widens no column, as it does in a cell of its own (ADR-0877 section 6)', async () => {
        const { element, sheet } = await sheetOf({ document: merged({}, 'B2:D3') });
        const widths = (): (number | undefined)[] => [1, 5].map(column => sheet.workbook.shown.getColumnWidth(column)?.width);
        for (const address of ['F2', 'B2']) {
            press(element, address);
            key('F2');
            const editor = await vi.waitFor(() => {
                const found = element.querySelector<HTMLTextAreaElement>('.ex-editor');
                if (found === null) throw new Error('No editor is open.');
                return found;
            });
            editor.value = '12,345,678,901,234.5';
            editor.dispatchEvent(new Event('input', { bubbles: true }));
            key('Enter');
            await vi.waitFor(() => { expect(sheet.workbook.shown.getEntryText(at(address))).toBe('12345678901234.5'); });
        }
        expect(widths()).toEqual([undefined, expect.any(Number)]);
    });

    it('SH-252: a name typed into the Name Box with one selected stands for its first cell, shows while it is selected, and goes to the whole (ADR-0832)', async () => {
        const { element, sheet, selected } = await sheetOf({ document: merged({}, 'B2:D3') });
        const typed = (name: string): void => {
            const box = element.querySelector<HTMLInputElement>('input.ex-name-box');
            if (box === null) throw new Error('The Sheet shows no Name Box.');
            box.focus();
            box.value = name;
            box.dispatchEvent(new Event('input', { bubbles: true }));
            element.querySelector('form.ex-name-box-form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        };
        press(element, 'C3');
        await selected('1,1 2x3');
        typed('Heading');
        await vi.waitFor(() => { expect(nameBox(element)).toBe('Heading'); });
        expect(sheet.workbook.names).toEqual([{ name: 'Heading', sheet: undefined, refersTo: '=Sheet1!$B$2' }]);
        press(element, 'A1');
        await vi.waitFor(() => { expect(nameBox(element)).toBe('A1'); });
        typed('heading');
        await selected('1,1 2x3');
        expect(nameBox(element)).toBe('Heading');
    });

    it('SH-252: a name a file gives the whole of one shows while it is selected', async () => {
        const { element, selected } = await sheetOf({ document: documentOf({}, workbook => {
            workbook.do('Sheet1', merge('B2:D3'));
            workbook.do('Sheet1', SheetEdit.defineName('Whole', '=$B$2:$D$3'));
        }) });
        press(element, 'C3');
        await selected('1,1 2x3');
        await vi.waitFor(() => { expect(nameBox(element)).toBe('Whole'); });
    });

    it('SH-251, ADR-0830: an accounting format\'s symbol and amount stand at the two edges of the whole, in every cell of it', async () => {
        const { element } = await sheetOf({ document: documentOf({ B2: '1234.5' }, workbook => {
            workbook.do('Sheet1', SheetEdit.setNumberFormat(CellRange.parse('B2'), NumberFormat.parse('$* #,##0.00')));
            workbook.do('Sheet1', merge('B2:D2'));
        }) });
        const parts = (address: string, read: (part: HTMLElement) => string | null | undefined): (string | null | undefined)[] =>
            [...cellAt(element, address).querySelectorAll<HTMLElement>('.ex-merged-text > .ex-filled > span')].map(read);
        await vi.waitFor(() => { expect(parts('B2', part => part.textContent)).toEqual(['$', '', '1,234.50']); });
        expect(parts('C2', part => part.dataset['exText'])).toEqual(['$', '', '1,234.50']);
        expect(cellAt(element, 'C2').textContent).toBe('');
    });

    it('SH-253: one value pasted over a range goes into each Merged Cell once, and a table that would land in a covered cell is refused', async () => {
        const { element, sheet, selected } = await sheetOf({ document: merged({}, 'A2:B2') });
        press(element, 'A1');
        press(element, 'B3', { shiftKey: true });
        await selected('0,0 3x2');
        paste({ 'text/plain': '7', 'text/html': '<table><tr><td>7</td></tr></table>' });
        await vi.waitFor(() => { expect(sheet.workbook.shown.entryAddresses.map(String).toSorted()).toEqual(['A1', 'A2', 'A3', 'B1', 'B3']); });
        paste({ 'text/plain': '1\t2\r\n3\t4\r\n5\t6' });
        await vi.waitFor(() => { expect(noticeOf(element)).toBe('B2 is covered by the Merged Cell A2:B2, which holds its Entry in A2.'); });
        expect(sheet.workbook.shown.getEntryText(at('A1'))).toBe('7');
    });

    it('SH-253: a copy holding a Merged Cell pasted back merges the cells it lands on, one step, and is refused over a part of another', async () => {
        const { element, sheet, selected } = await sheetOf({ document: merged({ A1: 'Total', A2: '1', B2: '=A2*2' }, 'A1:B1', 'E5:F5') });
        press(element, 'A1');
        press(element, 'B2', { shiftKey: true });
        await selected('0,0 2x2');
        const data = copied();
        expect(data['text/plain']).toBe('Total\t\r\n1\t2\r\n');
        expect(data['text/html']?.match(/<td/gu)).toHaveLength(3);
        press(element, 'D1');
        paste(data);
        await vi.waitFor(() => { expect(mergedIn(sheet)).toBe('A1:B1 D1:E1 E5:F5'); });
        expect([sheet.workbook.shown.getEntryText(at('D1')), sheet.workbook.shown.getEntryText(at('E2'))]).toEqual(['Total', '=D2*2']);
        sheet.undo();
        expect(mergedIn(sheet)).toBe('A1:B1 E5:F5');
        press(element, 'D4');
        paste(data);
        await vi.waitFor(() => { expect(noticeOf(element)).toMatch(/E5:F5/u); });
        expect(sheet.workbook.shown.getEntryText(at('D4'))).toBe('');
    });

    it('SH-253: a copy over rows an AutoFilter leaves out writes a Merged Cell\'s Value once, at the first row of it shown', async () => {
        const { element, selected } = await sheetOf({ document: documentOf({ A1: 'Desk', A2: 'FX', A3: 'Rates', A4: 'Rates', B2: '12' }, workbook => {
            workbook.do('Sheet1', merge('B2:C4'));
            workbook.setAutoFilter('Sheet1', CellRange.parse('A1:A4'));
            workbook.filterColumn('Sheet1', 0, { kind: 'values', values: ['Rates'], blanks: false });
        }) });
        press(element, 'A1');
        press(element, 'C3', { shiftKey: true });
        await selected('0,0 3x3');
        expect(copied()['text/plain']).toBe('Desk\t\t\r\nRates\t12\t\r\nRates\t\t\r\n');
    });

    it('SH-253: Delete over a Merged Cell whose first row an AutoFilter leaves out clears it', async () => {
        const { element, sheet, selected } = await sheetOf({ document: documentOf({ A1: 'Desk', A2: 'FX', A3: 'Rates', B2: 'both' }, workbook => {
            workbook.do('Sheet1', merge('B2:B3'));
            workbook.setAutoFilter('Sheet1', CellRange.parse('A1:A3'));
            workbook.filterColumn('Sheet1', 0, { kind: 'values', values: ['Rates'], blanks: false });
        }) });
        // Row 3 stands second in the grid.
        press(element, 'B2');
        await selected('1,1 1x1');
        key('Delete');
        await vi.waitFor(() => { expect(sheet.workbook.shown.getEntryText(at('B2'))).toBe(''); });
    });

    it('SH-253: one value pasted, and Ctrl+Enter, go into a Merged Cell whose first row an AutoFilter leaves out', async () => {
        const { element, sheet, selected } = await sheetOf({ document: documentOf({ A1: 'Desk', A2: 'FX', A3: 'Rates', B2: 'both' }, workbook => {
            workbook.do('Sheet1', merge('B2:B3'));
            workbook.setAutoFilter('Sheet1', CellRange.parse('A1:A3'));
            workbook.filterColumn('Sheet1', 0, { kind: 'values', values: ['Rates'], blanks: false });
        }) });
        press(element, 'B1');
        press(element, 'B2', { shiftKey: true });
        await selected('0,1 2x1');
        paste({ 'text/plain': '7', 'text/html': '<table><tr><td>7</td></tr></table>' });
        await vi.waitFor(() => { expect(['B1', 'B2', 'B3'].map(each => sheet.workbook.shown.getEntryText(at(each)))).toEqual(['7', '7', '']); });
        expect(sheet.workbook.shown.mergedCells.ranges.map(String)).toEqual(['B2:B3']);
        // ExSheet's own copy of one cell, over the same.
        press(element, 'A1');
        const data = copied();
        press(element, 'B1');
        press(element, 'B2', { shiftKey: true });
        paste(data);
        await vi.waitFor(() => { expect(['B1', 'B2', 'B3'].map(each => sheet.workbook.shown.getEntryText(at(each)))).toEqual(['Desk', 'Desk', '']); });
    });

    it('SH-254: Ctrl with an arrow counts a Merged Cell that holds something as held in every cell of it, and an empty one as blank', () => {
        const workbook = new Workbook(Culture.of('en-US'));
        for (const [address, text] of [['A2', 'x'], ['B1', 'title'], ['E2', 'x'], ['G2', 'x']] as const) workbook.do('Sheet1', SheetEdit.enter(at(address), text));
        workbook.do('Sheet1', merge('B1:D3'));
        const sheet = workbook.shown;
        const edges = SheetEdges.of(sheet);
        const find = (from: string, direction: 'left' | 'right' | 'up' | 'down'): string => edges.find(at(from), direction, workbook.size, HiddenPositions.none, HiddenPositions.none, sheet.mergedCells).toString();
        // Along row 2, A2, B1:D3 and E2 are one block, and G2 another.
        expect([find('A2', 'right'), find('E2', 'left'), find('E2', 'right'), find('G2', 'left')]).toEqual(['E2', 'A2', 'G2', 'E2']);
        // Down column C, the merge is all there is.
        expect([find('C9', 'up'), find('C1', 'down')]).toEqual(['C3', 'C3']);
        // Over the columns shown, it stops on what is shown of the Merged Cell (ADR-0731 section 4).
        const hiding = (from: string, direction: 'left' | 'right', first: number, last: number): string =>
            edges.find(at(from), direction, workbook.size, HiddenPositions.none, HiddenPositions.of([{ first, last }]), sheet.mergedCells).toString();
        expect([hiding('A2', 'right', 3, 4), hiding('G2', 'left', 3, 4), hiding('A2', 'right', 1, 4), hiding('E2', 'left', 0, 1)]).toEqual(['C2', 'C2', 'G2', 'C2']);
        workbook.do('Sheet1', SheetEdit.clear([CellRange.parse('B1:D3')]));
        const blank = SheetEdges.of(sheet);
        expect(blank.find(at('A2'), 'right', workbook.size, HiddenPositions.none, HiddenPositions.none, sheet.mergedCells).toString()).toBe('E2');
        expect(blank.find(at('C9'), 'up', workbook.size, HiddenPositions.none, HiddenPositions.none, sheet.mergedCells).toString()).toBe('C1');
    });
});
