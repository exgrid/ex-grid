// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Sheet's rows as tall as they are set or as what they show, and a cell's text placed in
// them (ADR-0873). What the engine records, undoes and moves is the shared cases'
// (tests/cases/sheet/row-heights.json and text-placement.json); here, what the grid is told, and what a drag, the form, Alt+Enter and Ctrl+Enter do.
// Every glyph is half the em wide, 7px at the Sheet's 14: a default column of 99px holds eleven characters a line. A row is
// 28px, and each line past the first 20 more.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CellAddress, CellFormatChange, CellRange, Culture, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { RowHeights } from '@ex-grid/core';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';
import { pastWhatScrolls, pointsOf, sheetRowsOf } from '../src/sheet-heights';
import { SheetPlaces } from '../src/sheet-places';
import { fontsLikeABrowser } from './fonts-like-a-browser';

const mounted: SheetHandle[] = [];
let browser: ReturnType<typeof fontsLikeABrowser>;
let read = 0;

beforeEach(() => {
    read = 0;
    browser = fontsLikeABrowser((text, sizePx) => {
        read++;
        return Array.from(text).length * sizePx * 0.5;
    });
});

afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
    browser.restore();
});

const at = (address: string): CellAddress => CellAddress.parse(address);
const over = (range: string): CellRange => CellRange.parse(range);
const wrap = (range: string): SheetEdit => SheetEdit.setCellFormat([over(range)], new CellFormatChange({ wrap: true }));
const threeLines = 'aaaaaaaa bbbbbbbb cccccccc';

function documentOf(edits: readonly SheetEdit[], also: (workbook: Workbook) => void = () => undefined): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'));
    for (const edit of edits) workbook.do('Sheet1', edit);
    also(workbook);
    return workbook.toDocument();
}

async function sheetOf(options: SheetOptions): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle }> {
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, { locale: 'en-US', viewportWidth: 600, viewportHeight: 500, ...options });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    return { element, sheet };
}

const rowsOf = (element: HTMLElement): HTMLElement[] => [...element.querySelectorAll<HTMLElement>('.ex-viewport > .ex-rows > .ex-row')];
/** The heights of their own the first `count` rows are painted at, '' for one at the Sheet's row height. */
const heights = (element: HTMLElement, count: number): string[] => rowsOf(element).slice(0, count).map(row => row.style.height);
const cellAt = (element: HTMLElement, row: number, column: number): HTMLElement => {
    const cell = rowsOf(element)[row]?.querySelector<HTMLElement>(`[aria-colindex="${String(column + 1)}"]`);
    if (cell === null || cell === undefined) throw new Error(`No cell is painted at ${String(row)}, ${String(column)}.`);
    return cell;
};
const linesAt = (element: HTMLElement, row: number, column: number): string[] => cellAt(element, row, column).textContent.split('\n');
const noticeOf = (element: HTMLElement): string | null | undefined => element.querySelector('.ex-sheet-notice')?.textContent;

function headingWidthPx(element: HTMLElement): number {
    const width = /width: ([\d.]+)px/u.exec(String(element.querySelector('.ex-row-heading')?.getAttribute('style')))?.[1];
    if (width === undefined) throw new Error('A Row Heading carries no width.');
    return Number(width);
}

/** A press `y` down the rows, in `column`, or on the Row Heading without one. */
function press(element: HTMLElement, y: number, column?: number, init: MouseEventInit = {}): void {
    const viewport = element.querySelector<HTMLElement>('.ex-viewport');
    if (viewport === null) throw new Error('The grid has no viewport.');
    for (const name of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mousedown' ? 1 : 0, ...init });
        Object.defineProperty(event, 'offsetX', { value: column === undefined ? 5 : headingWidthPx(element) + (column * 99) + 20 });
        Object.defineProperty(event, 'offsetY', { value: y });
        viewport.dispatchEvent(event);
        if (name === 'mousedown' && !event.defaultPrevented) element.querySelector<HTMLElement>('.ex-scroller')?.focus();
    }
}

function mouse(target: Element | null | undefined, name: string, clientY: number, init: MouseEventInit = {}): void {
    if (target === null || target === undefined) throw new Error('Nothing to press.');
    const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, clientY, buttons: name === 'mouseup' ? 0 : 1, ...init });
    Object.defineProperty(event, 'offsetX', { value: 10 });
    Object.defineProperty(event, 'offsetY', { value: 2 });
    target.dispatchEvent(event);
}

const grip = (element: HTMLElement, row: number): Element | null | undefined => rowsOf(element)[row]?.querySelector('.ex-row-resize-grip');

/** A drag of `row`'s lower edge by `byPx`. */
function drag(element: HTMLElement, row: number, byPx: number): void {
    mouse(grip(element, row), 'mousedown', 100);
    mouse(element.querySelector('.ex-viewport'), 'mousemove', 100 + byPx);
    mouse(element.querySelector('.ex-viewport'), 'mouseup', 100 + byPx);
}

function key(name: string, init: KeyboardEventInit = {}): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

function type(text: string): void {
    const field = document.activeElement;
    if (!(field instanceof HTMLInputElement) && !(field instanceof HTMLTextAreaElement)) throw new Error('No field holds the keyboard.');
    field.setRangeText(text, field.value.length, field.value.length, 'end');
    field.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
}

/** The Row height… form of `row`, opened from its heading, given `points`. */
async function setInForm(element: HTMLElement, row: number, points: string): Promise<void> {
    mouse(grip(element, row), 'mousedown', 100, { button: 2, buttons: 2 });
    mouse(grip(element, row), 'contextmenu', 100, { button: 2, buttons: 0 });
    const item = await vi.waitFor(() => {
        const found = [...element.querySelectorAll<HTMLElement>('.ex-popover [role="menuitem"]')].find(each => each.textContent === 'Row height…');
        if (found === undefined) throw new Error('Row height… is not offered.');
        return found;
    });
    item.click();
    const field = await vi.waitFor(() => {
        const found = element.querySelector<HTMLInputElement>('.ex-popover form.ex-width-form input');
        if (found === null) throw new Error('The form does not stand.');
        return found;
    });
    field.value = points;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.form?.requestSubmit();
}

describe('the height a row is set to (ADR-0873 section 2)', () => {
    it('ADR-0873: a height set by hand is drawn at four thirds of a pixel a point, whichever rows are hidden, and the least a row is drawn at is a pixel', async () => {
        const { element, sheet } = await sheetOf({ document: documentOf([SheetEdit.setRowHeight(over('2:4'), 30), SheetEdit.setRowHeight(over('6:6'), 0.5)]) });
        expect(heights(element, 6)).toEqual(['', '40px', '40px', '40px', '', '1px']);
        sheet.hideRows(2, 1);
        await vi.waitFor(() => { expect(heights(element, 5)).toEqual(['', '40px', '40px', '', '1px']); });
        sheet.do(SheetEdit.insertRows(0, 2));
        await vi.waitFor(() => { expect(heights(element, 7)).toEqual(['', '', '', '40px', '40px', '', '1px']); });
        expect(read).toBe(0);
    });

    it('ADR-0873: a drag of the edge records points as one step, and a double click makes the row automatic again', async () => {
        const { element, sheet } = await sheetOf({});
        drag(element, 1, 20);
        await vi.waitFor(() => { expect(heights(element, 3)).toEqual(['', '48px', '']); });
        expect(sheet.workbook.shown.rowHeights.runs).toEqual([{ first: 1, last: 1, height: 36 }]);
        sheet.undo();
        await vi.waitFor(() => { expect(heights(element, 3)).toEqual(['', '', '']); });
        sheet.redo();
        await vi.waitFor(() => { expect(heights(element, 3)).toEqual(['', '48px', '']); });
        mouse(grip(element, 1), 'dblclick', 100);
        await vi.waitFor(() => { expect(heights(element, 3)).toEqual(['', '', '']); });
        expect(sheet.workbook.shown.rowHeights.isEmpty).toBe(true);
    });

    it('ADR-0873, ADR-0731: over whole rows selected the height is set on each the grid shows, in one step, and a hidden one keeps its own', async () => {
        const { element, sheet } = await sheetOf({ document: documentOf([], workbook => { workbook.hideRows('Sheet1', 2, 1); }) });
        press(element, 5);
        press(element, 2 * 28 + 5, undefined, { shiftKey: true });
        await setInForm(element, 1, '24.75');
        await vi.waitFor(() => { expect(heights(element, 4)).toEqual(['33px', '33px', '33px', '']); });
        expect(sheet.workbook.shown.rowHeights.runs).toEqual([{ first: 0, last: 1, height: 24.75 }, { first: 3, last: 3, height: 24.75 }]);
        sheet.undo();
        expect(sheet.workbook.shown.rowHeights.isEmpty).toBe(true);
    });

    it('ADR-0873, ADR-0870: a height that would make the Sheet taller than a grid scrolls is refused, and said; one from a document is drawn as tall as the rows can all be', async () => {
        const { element, sheet } = await sheetOf({});
        press(element, 5);
        key('a', { ctrlKey: true });
        await setInForm(element, 1, '100');
        await vi.waitFor(() => { expect(noticeOf(element)).toContain('the Sheet would be taller than it can be scrolled'); });
        expect(sheet.workbook.shown.rowHeights.isEmpty).toBe(true);
        const whole = await sheetOf({ document: documentOf([SheetEdit.setRowHeight(over('1:1048576'), 400)]) });
        const [drawn] = heights(whole.element, 1);
        expect(Number.parseFloat(String(drawn))).toBeGreaterThan(100);
        expect(Number.parseFloat(String(drawn))).toBeLessThan(134_217_712 / 1_048_576);
        expect(whole.sheet.workbook.shown.rowHeights.at(0)).toBe(400);
    });

    it('ADR-0873, ADR-0650: a Protected Sheet\'s rows have no edge to drag, and no command', async () => {
        const { element } = await sheetOf({ document: documentOf([], workbook => { workbook.protect('Sheet1'); }) });
        expect(grip(element, 0)).toBeNull();
    });
});

describe('a row as tall as its wrapped text (ADR-0873 section 2)', () => {
    it('ADR-0873: it grows and shrinks with the text, the format and the column, and nothing is recorded', async () => {
        const { element, sheet } = await sheetOf({ document: documentOf([SheetEdit.enter(at('B2'), threeLines), SheetEdit.enter(at('C2'), '12345678901234567890')]) });
        expect(heights(element, 3)).toEqual(['', '', '']);
        sheet.do(wrap('A1:D9'));
        await vi.waitFor(() => { expect(heights(element, 3)).toEqual(['', '68px', '']); });
        expect(linesAt(element, 1, 1)).toEqual(['aaaaaaaa', 'bbbbbbbb', 'cccccccc']);
        // A number never wraps (section 3).
        expect(cellAt(element, 1, 2).classList.contains('ex-wrapped')).toBe(false);
        sheet.do(SheetEdit.setColumnWidth(CellRange.wholeColumns(1, 1), 30));
        await vi.waitFor(() => { expect(heights(element, 3)).toEqual(['', '', '']); });
        sheet.undo();
        await vi.waitFor(() => { expect(heights(element, 3)).toEqual(['', '68px', '']); });
        sheet.do(SheetEdit.enter(at('B2'), 'aaaaaaaa bbbbbbbb'));
        await vi.waitFor(() => { expect(heights(element, 3)).toEqual(['', '48px', '']); });
        sheet.do(SheetEdit.setRowHeight(over('2:2'), 24));
        await vi.waitFor(() => { expect(heights(element, 3)).toEqual(['', '32px', '']); });
        expect(sheet.workbook.shown.rowHeights.runs).toEqual([{ first: 1, last: 1, height: 24 }]);
        sheet.do(SheetEdit.setRowHeight(over('2:2'), undefined));
        await vi.waitFor(() => { expect(heights(element, 3)).toEqual(['', '48px', '']); });
    });

    it('ADR-0873: a row a Formula\'s text is in follows what it is recalculated to, one far below the screen as well', async () => {
        const { element, sheet } = await sheetOf({ document: documentOf([
            SheetEdit.enter(at('A1'), 'short'), SheetEdit.enter(at('B3'), '=A1'), SheetEdit.enter(at('B5000'), '=A1'), wrap('B:B'),
        ]) });
        const content = (): number => Number.parseFloat(String(element.querySelector<HTMLElement>('.ex-spacer')?.style.getPropertyValue('--ex-spacer-height')));
        const before = content();
        sheet.do(SheetEdit.enter(at('A1'), threeLines));
        await vi.waitFor(() => { expect(heights(element, 3)).toEqual(['', '', '68px']); });
        expect(content() - before).toBe(80);
    });

    it('ADR-0873: a row inserted above moves the height with its text, and a hidden row above does too', async () => {
        const { element, sheet } = await sheetOf({ document: documentOf([SheetEdit.enter(at('A3'), threeLines), wrap('A3')]) });
        expect(heights(element, 4)).toEqual(['', '', '68px', '']);
        sheet.do(SheetEdit.insertRows(0));
        await vi.waitFor(() => { expect(heights(element, 5)).toEqual(['', '', '', '68px', '']); });
        sheet.hideRows(0, 2);
        await vi.waitFor(() => { expect(heights(element, 3)).toEqual(['', '68px', '']); });
    });

    it('ADR-0873, ADR-0331: each Sheet\'s rows are its own', async () => {
        const { element, sheet } = await sheetOf({ document: documentOf([SheetEdit.enter(at('A1'), threeLines), wrap('A1')], workbook => {
            workbook.do('Sheet1', SheetEdit.insertSheet('Other'));
            workbook.do('Other', SheetEdit.enter(at('A2'), threeLines));
            workbook.do('Other', wrap('A2'));
            workbook.shown = workbook.sheets[0] ?? workbook.shown;
        }) });
        expect(heights(element, 2)).toEqual(['68px', '']);
        const tab = [...element.querySelectorAll<HTMLElement>('[role="tab"]')].find(each => each.textContent === 'Other');
        tab?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
        tab?.click();
        await vi.waitFor(() => { expect(heights(element, 2)).toEqual(['', '68px']); });
        expect(sheet.workbook.shown.name).toBe('Other');
    });

    it('ADR-0873, ADR-0630: a Sheet reads no font until a cell of it wraps, and hears it from then', async () => {
        // Beside a cell that holds something, where the text does not run on (ADR-0874).
        const { element, sheet } = await sheetOf({ document: documentOf([SheetEdit.enter(at('A1'), threeLines), SheetEdit.enter(at('B1'), 'x')]) });
        expect([read, browser.listeners()]).toEqual([0, 0]);
        sheet.do(wrap('A1'));
        await vi.waitFor(() => { expect(heights(element, 1)).toEqual(['68px']); });
        expect(browser.listeners()).toBeGreaterThan(0);
        sheet.destroy();
        mounted.length = 0;
        expect(browser.listeners()).toBe(0);
    });
});

describe('where a cell\'s text stands (ADR-0873 sections 1 and 4)', () => {
    it('ADR-0873: at the bottom unless its format says otherwise, and an indent moves text aligned left or right only', async () => {
        const place = (range: string, change: ConstructorParameters<typeof CellFormatChange>[0]): SheetEdit => SheetEdit.setCellFormat([over(range)], new CellFormatChange(change));
        const { element } = await sheetOf({ document: documentOf([
            ...['A1', 'B1', 'C1', 'D1', 'E1'].map(each => SheetEdit.enter(at(each), 'x')), SheetEdit.setRowHeight(over('1:1'), 51),
            place('B1', { verticalAlignment: 'center', alignment: 'left', indent: 2 }), place('C1', { verticalAlignment: 'top', alignment: 'right', indent: 1 }),
            place('D1', { alignment: 'center', indent: 3 }), place('E1', { alignment: 'general', indent: 3 }),
        ]) });
        expect(heights(element, 1)).toEqual(['68px']);
        const read4 = (name: string): string[] => [0, 1, 2, 3, 4].map(column => cellAt(element, 0, column).style.getPropertyValue(name));
        expect(read4('--ex-cell-shift')).toEqual(['40px', '20px', '', '40px', '40px']);
        const [, left, , centred, general] = read4('--ex-indent-left');
        const [, , right] = read4('--ex-indent-right');
        expect([centred, general]).toEqual(['', '']);
        expect(Number.parseFloat(String(left))).toBeCloseTo(2 * Number.parseFloat(String(right)), 6);
        expect(Number.parseFloat(String(right))).toBeGreaterThan(5);
    });
});

describe('a line broken as it is typed (ADR-0873 section 3)', () => {
    it('ADR-0873, ADR-0879: Alt+Enter breaks a line in any cell, the commit wraps the cell, and one undo takes both back', async () => {
        const { element, sheet } = await sheetOf({});
        press(element, 5, 0);
        key('F2');
        type('ab');
        key('Enter', { altKey: true });
        await vi.waitFor(() => { expect(document.activeElement?.tagName).toBe('TEXTAREA'); });
        type('cd');
        key('Enter');
        await vi.waitFor(() => { expect(linesAt(element, 0, 0)).toEqual(['ab', 'cd']); });
        expect(heights(element, 2)).toEqual(['48px', '']);
        expect(sheet.workbook.shown.getTextPlacement(at('A1')).wrap).toBe(true);
        sheet.undo();
        await vi.waitFor(() => { expect(heights(element, 2)).toEqual(['', '']); });
        expect([sheet.workbook.shown.getTextPlacement(at('A1')).wrap, sheet.workbook.shown.getEntryText(at('A1')), sheet.canUndo]).toEqual([false, '', false]);
    });

    it('ADR-0873, ADR-0650: in a Protected Sheet an Unlocked cell takes the text and keeps its format', async () => {
        const { element, sheet } = await sheetOf({ document: documentOf([SheetEdit.setCellFormat([over('A1')], new CellFormatChange({ locked: false }))], workbook => {
            workbook.protect('Sheet1');
        }) });
        press(element, 5, 0);
        key('F2');
        type('ab');
        key('Enter', { altKey: true });
        await vi.waitFor(() => { expect(document.activeElement?.tagName).toBe('TEXTAREA'); });
        type('cd');
        key('Enter');
        await vi.waitFor(() => { expect(sheet.workbook.shown.getEntryText(at('A1'))).toBe('ab\ncd'); });
        expect([sheet.workbook.shown.getTextPlacement(at('A1')).wrap, cellAt(element, 0, 0).textContent, heights(element, 1)]).toEqual([false, 'ab\ncd', ['']]);
    });
});

const rowsNamed = ({ first, last }: CellRange): string => `${String(first.row + 1)}:${String(last.row + 1)}`;

describe('the arithmetic (ADR-0873 section 2)', () => {
    it('ADR-0873: a height in pixels is points to a ten-thousandth, at most Excel\'s', () => {
        expect([28, 33, 100 / 3, 546, 2000].map(pointsOf)).toEqual([21, 24.75, 25, 409.5, 409.5]);
    });

    it('ADR-0873, ADR-0870: rows set in place of heights already told are counted once', () => {
        const rows = 1_000_000;
        const told = RowHeights.of([{ row: 0, count: rows, heightPx: 130 }]);
        expect(pastWhatScrolls(told, [{ start: 0, count: 10 }], 130, rows, 28)).toBe(false);
        expect(pastWhatScrolls(told, [{ start: 0, count: rows }], 135, rows, 28)).toBe(true);
        expect(pastWhatScrolls(RowHeights.none, [{ start: 0, count: rows }], 134, rows, 28)).toBe(false);
    });

    it('ADR-0873, ADR-0731: the grid\'s rows are the Sheet\'s, in a run between each hidden one', () => {
        const workbook = new Workbook(Culture.of('en-US'));
        workbook.hideRows('Sheet1', 2, 2);
        workbook.hideRows('Sheet1', 6, 1);
        const places = SheetPlaces.of(workbook.shown);
        expect(sheetRowsOf(places, [{ start: 0, count: 6 }]).map(rowsNamed)).toEqual(['1:2', '5:6', '8:9']);
        expect(sheetRowsOf(places, [{ start: 2, count: 1 }]).map(rowsNamed)).toEqual(['5:5']);
    });
});
