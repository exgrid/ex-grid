// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Sheet's Frozen Panes as ExSheet shows them (ADR-0730). What the engine records, how
// an insertion moves the split and what a document says are the shared cases' (tests/cases/sheet/frozen-panes.json);
// here, that the Sheet shown draws its panes as Pinned Rows and Pinned Columns, that another Sheet brings its own, that
// the Consumer's counts win, and that the Freeze Panes menu and the handle set them.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CellAddress, Culture, SheetEdit, SheetRefusedError, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';

const mounted: SheetHandle[] = [];

afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
});

/** A Workbook whose Sheets hold a number in each of their first cells, each frozen as `frozen` names it. */
function workbookOf(frozen: Readonly<Record<string, readonly [number, number]>>): WorkbookDocument {
    const names = Object.keys(frozen);
    const workbook = new Workbook(Culture.of('en-US'), names);
    for (const [name, [rows, columns]] of Object.entries(frozen)) {
        for (let row = 0; row < 20; row++) workbook.do(name, SheetEdit.enter(new CellAddress(row, 0), String(row + 1)));
        workbook.freezePanes(name, rows, columns);
    }
    return workbook.toDocument();
}

async function sheetOf(options: SheetOptions): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle }> {
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, { locale: 'en-US', viewportWidth: 600, viewportHeight: 400, ...options });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    return { element, sheet };
}

/** The Sheet's panes as the grid draws them: its leading Pinned Rows, and the column headings it pins. */
const panesShown = (element: HTMLElement): readonly [number, number] => [
    element.querySelectorAll('.ex-pinned-rows-top .ex-row').length,
    element.querySelectorAll('.ex-header-cell.ex-pinned').length,
];
const noticeOf = (element: HTMLElement): string | undefined => element.querySelector('.ex-sheet-notice')?.textContent ?? undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- no notice reads as missing, which the expectation names

function toolbarItem(element: HTMLElement, name: string): HTMLButtonElement {
    const found = [...element.querySelectorAll<HTMLButtonElement>('.ex-sheet-toolbar-item')].find(button => button.getAttribute('aria-label') === name);
    if (found === undefined) throw new Error(`No Toolbar Item is named ${name}.`);
    return found;
}

/** The names of the choices the list a Toolbar Item opened offers. */
function choiceNames(element: HTMLElement): string[] {
    const list = element.querySelector<HTMLElement>('.ex-popover .ex-sheet-choices');
    if (list === null) throw new Error("No Toolbar Item's list stands.");
    return [...list.querySelectorAll<HTMLButtonElement>('button')].map(button => button.getAttribute('aria-label') ?? button.querySelector('.ex-sheet-choice-label')?.textContent ?? ''); // oxlint-disable-line ex-grid/no-stand-in-default -- a choice with no name reads as empty, which the expectation names
}

function choose(element: HTMLElement, name: string): void {
    const found = [...element.querySelectorAll<HTMLButtonElement>('.ex-popover .ex-sheet-choices button')]
        .find(button => (button.getAttribute('aria-label') ?? button.querySelector('.ex-sheet-choice-label')?.textContent) === name);
    if (found === undefined) throw new Error(`The list offers no choice named ${name}.`);
    found.click();
}

function rowHeadingWidthPx(element: HTMLElement): number {
    const style = element.querySelector('.ex-row-heading')?.getAttribute('style');
    if (style === null || style === undefined) return 0;
    const width = /width: ([\d.]+)px/u.exec(style);
    if (width?.[1] === undefined) throw new Error(`A Row Heading carries no width: ${style}`);
    return Number(width[1]);
}

/** A press on the cell at `row`, `column` of the Sheet's scrolling rows, which stand below its pinned ones. */
function press(element: HTMLElement, row: number, column: number): void {
    const viewport = element.querySelector<HTMLElement>('.ex-viewport');
    if (viewport === null) throw new Error('The grid has no viewport.');
    const headingPx = rowHeadingWidthPx(element);
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
        Object.defineProperty(event, 'offsetX', { value: headingPx + (column * 99) + 20 });
        Object.defineProperty(event, 'offsetY', { value: row * 28 + 5 });
        viewport.dispatchEvent(event);
        if (type === 'mousedown' && !event.defaultPrevented) element.querySelector<HTMLElement>('.ex-scroller')?.focus();
    }
}

/** Shows the Sheet named, by a press on its tab. */
function showTab(element: HTMLElement, name: string): void {
    const tab = [...element.querySelectorAll<HTMLElement>('.ex-sheet-tab')].find(found => found.textContent === name);
    if (tab === undefined) throw new Error(`No tab '${name}'.`);
    tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    tab.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
}

const viewRow: SheetOptions['toolbar'] = [{ label: 'View', keyTip: 'W', items: ['freezePanes'] }];

describe("a Sheet's Frozen Panes as ExSheet shows them (ADR-0730 section 3)", () => {
    it('SH-85: the Sheet shown draws its panes as Pinned Rows and Pinned Columns, and another Sheet shown brings its own', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf({ Sheet1: [2, 1], Sheet2: [0, 0] }) });
        await vi.waitFor(() => { expect(panesShown(element)).toEqual([2, 1]); });
        showTab(element, 'Sheet2');
        await vi.waitFor(() => { expect(panesShown(element)).toEqual([0, 0]); });
        // A Sheet not shown is frozen in its document; the grid takes its panes when it is shown.
        sheet.freezePanes(3, 0, 'Sheet1');
        expect(panesShown(element)).toEqual([0, 0]);
        showTab(element, 'Sheet1');
        await vi.waitFor(() => { expect(panesShown(element)).toEqual([3, 0]); });
    });

    it('SH-85: the frozen rows stay drawn, with their own Entries, wherever the Sheet is scrolled', async () => {
        const workbook = new Workbook(Culture.of('en-US'));
        for (let row = 0; row < 3; row++) workbook.do('Sheet1', SheetEdit.enter(new CellAddress(row, 0), `top ${String(row + 1)}`));
        workbook.do('Sheet1', SheetEdit.enter(new CellAddress(2999, 0), 'far'));
        workbook.freezePanes('Sheet1', 2, 0);
        const { element } = await sheetOf({ document: workbook.toDocument() });
        press(element, 0, 0);
        const field = element.querySelector<HTMLInputElement>('input.ex-key-field');
        field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true, cancelable: true }));
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true, cancelable: true }));
        await vi.waitFor(() => { expect(element.querySelector('.ex-viewport .ex-row[aria-rowindex="3001"]')).not.toBeNull(); });
        const pinnedTexts = [...element.querySelectorAll('.ex-pinned-rows-top .ex-row')].map(row => row.querySelector('[aria-colindex="1"]')?.textContent);
        expect(pinnedTexts).toEqual(['top 1', 'top 2']);
    });

    it("SH-85: the Consumer's counts win over every Sheet's, an axis not given at 0, and the Sheet's own are still saved", async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf({ Sheet1: [2, 1] }), pinnedColumnCount: 3, showToolbar: true, toolbar: viewRow });
        await vi.waitFor(() => { expect(panesShown(element)).toEqual([0, 3]); });
        expect(sheet.workbook.shown.frozenRows).toBe(2);
        const item = toolbarItem(element, 'Freeze Panes');
        expect(item.disabled || item.getAttribute('aria-disabled') === 'true').toBe(true);
        expect(item.title).toContain('This application sets which rows and columns stay in view');
    });
});

describe('the Freeze Panes menu and the handle (ADR-0730 section 4)', () => {
    it("SH-86: Excel's three choices; Freeze Panes takes the rows above the Focus and the columns left of it, and then reads Unfreeze Panes", async () => {
        let raised = 0;
        const { element, sheet } = await sheetOf({ document: workbookOf({ Sheet1: [0, 0] }), showToolbar: true, toolbar: viewRow, onWorkbookChanged: () => { raised += 1; } });
        press(element, 3, 2);
        toolbarItem(element, 'Freeze Panes').click();
        expect(choiceNames(element)).toEqual(['Freeze Panes', 'Freeze Top Row', 'Freeze First Column']);
        choose(element, 'Freeze Panes');
        await vi.waitFor(() => { expect(panesShown(element)).toEqual([3, 2]); });
        expect([sheet.workbook.shown.frozenRows, sheet.workbook.shown.frozenColumns]).toEqual([3, 2]);
        expect(raised).toBe(1);
        // Freezing is no step: Undo has nothing to take back.
        expect(sheet.canUndo).toBe(false);
        toolbarItem(element, 'Freeze Panes').click();
        expect(choiceNames(element)).toEqual(['Unfreeze Panes', 'Freeze Top Row', 'Freeze First Column']);
        choose(element, 'Freeze First Column');
        await vi.waitFor(() => { expect(panesShown(element)).toEqual([0, 1]); });
        toolbarItem(element, 'Freeze Panes').click();
        choose(element, 'Unfreeze Panes');
        await vi.waitFor(() => { expect(panesShown(element)).toEqual([0, 0]); });
        toolbarItem(element, 'Freeze Panes').click();
        choose(element, 'Freeze Top Row');
        await vi.waitFor(() => { expect(panesShown(element)).toEqual([1, 0]); });
    });

    it('SH-86: with the Focus at A1, Freeze Panes freezes nothing and the notice says why', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf({ Sheet1: [0, 0] }), showToolbar: true, toolbar: viewRow });
        press(element, 0, 0);
        toolbarItem(element, 'Freeze Panes').click();
        choose(element, 'Freeze Panes');
        expect(noticeOf(element)).toContain('Nothing was frozen');
        expect(sheet.workbook.shown.frozenRows).toBe(0);
    });

    it('SH-86: while an edit is open the item cannot be pressed and says why, and once it is closed it can', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf({ Sheet1: [0, 0] }), showToolbar: true, toolbar: viewRow });
        const pressable = (): boolean => {
            const item = toolbarItem(element, 'Freeze Panes');
            return !item.disabled && item.getAttribute('aria-disabled') !== 'true';
        };
        press(element, 2, 2);
        expect(pressable()).toBe(true);
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }));
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(true); });
        expect(pressable()).toBe(false);
        expect(toolbarItem(element, 'Freeze Panes').title).toContain('A cell is being edited');
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(false); });
        expect(pressable()).toBe(true);
    });

    it('SH-86: in Japanese the item, its choices and the notice are said in Japanese', async () => {
        const { element } = await sheetOf({ document: workbookOf({ Sheet1: [0, 0] }), showToolbar: true, toolbar: viewRow, japanese: true });
        press(element, 0, 0);
        toolbarItem(element, 'ウィンドウ枠の固定').click();
        expect(choiceNames(element)).toEqual(['ウィンドウ枠の固定', '先頭行の固定', '先頭列の固定']);
        choose(element, 'ウィンドウ枠の固定');
        expect(noticeOf(element)).toContain('何も固定されませんでした');
        press(element, 3, 2);
        toolbarItem(element, 'ウィンドウ枠の固定').click();
        choose(element, 'ウィンドウ枠の固定');
        await vi.waitFor(() => { expect(panesShown(element)).toEqual([3, 2]); });
        toolbarItem(element, 'ウィンドウ枠の固定').click();
        expect(choiceNames(element)).toEqual(['ウィンドウ枠固定の解除', '先頭行の固定', '先頭列の固定']);
    });

    it('SH-86: the handle freezes the Sheet named, refuses a count past the edge and refuses while an edit is open', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf({ Sheet1: [0, 0], Sheet2: [0, 0] }) });
        expect(sheet.freezePanes(1, 1, 'Sheet2')).toBe(true);
        expect(sheet.freezePanes(1, 1, 'Sheet2')).toBe(false);
        expect(panesShown(element)).toEqual([0, 0]);
        expect(() => sheet.freezePanes(1, 0)).toThrow(SheetRefusedError);
        expect(() => sheet.freezePanes(1_048_576, 0, 'Sheet1')).toThrow(RangeError);
        showTab(element, 'Sheet2');
        await vi.waitFor(() => { expect(panesShown(element)).toEqual([1, 1]); });
        press(element, 2, 2);
        const field = element.querySelector<HTMLInputElement>('input.ex-key-field');
        field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }));
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(true); });
        expect(() => sheet.freezePanes(0, 0, 'Sheet2')).toThrow(SheetRefusedError);
        expect(sheet.workbook.shown.frozenRows).toBe(1);
    });
});
