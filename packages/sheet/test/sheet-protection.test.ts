// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Sheet's protection as ExSheet shows it (ADR-0650). What a Protected Sheet refuses is
// the engine's, judged by the shared cases (tests/cases/sheet/protection.json); here, that the Cell Editor does not
// open on a Locked cell and the Sheet says why, that a Delete the grid refuses is said in the Sheet's words, that the
// tab's menu and the handle switch protection, and that Format Cells sets Locked and stays shut on a Protected Sheet.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CellAddress, CellFormatChange, CellRange, Culture, SheetEdit, SheetRefusedError, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';

const mounted: SheetHandle[] = [];

afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
});

/** A Workbook whose first Sheet holds 1 in A1 and 2 in B2, B2 unlocked, protected where asked. */
function inputs(protect: boolean, sheets: readonly string[] = ['Sheet1']): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'), [...sheets]);
    const [first] = sheets;
    if (first === undefined) throw new Error('A Workbook holds a Sheet.');
    workbook.do(first, SheetEdit.enter(CellAddress.parse('A1'), '1'));
    workbook.do(first, SheetEdit.enter(CellAddress.parse('B2'), '2'));
    workbook.do(first, SheetEdit.setCellFormat([CellRange.parse('B2')], new CellFormatChange({ locked: false })));
    if (protect) workbook.protect(first);
    return workbook.toDocument();
}

async function sheetOf(options: SheetOptions): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle }> {
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, { viewportWidth: 600, viewportHeight: 400, ...options });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    return { element, sheet };
}

const cellText = (element: HTMLElement, row: number, column: number): string | undefined =>
    element.querySelector(`.ex-viewport > .ex-rows > .ex-row[aria-rowindex="${String(row + 2)}"] > [aria-colindex="${String(column + 1)}"]`)?.textContent ?? undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- a cell not painted reads as missing, which the expectation names
const noticeOf = (element: HTMLElement): string | undefined => element.querySelector('.ex-sheet-notice')?.textContent ?? undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- no notice reads as missing, which the expectation names
const keyField = (element: HTMLElement): HTMLInputElement | null => element.querySelector<HTMLInputElement>('input.ex-key-field');
const tabs = (element: HTMLElement): HTMLElement[] => [...element.querySelectorAll<HTMLElement>('.ex-sheet-tab')];
const commands = (element: HTMLElement): string[] => [...element.querySelectorAll('.ex-sheet-tab-command')].map(item => item.textContent);

function rowHeadingWidthPx(element: HTMLElement): number {
    const style = element.querySelector('.ex-row-heading')?.getAttribute('style');
    if (style === null || style === undefined) return 0;
    const width = /width: ([\d.]+)px/u.exec(style);
    if (width?.[1] === undefined) throw new Error(`A Row Heading carries no width: ${style}`);
    return Number(width[1]);
}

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

function key(name: string, init: KeyboardEventInit = {}): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

function openMenu(element: HTMLElement, at = 0): void {
    const tab = tabs(element)[at];
    if (tab === undefined) throw new Error(`No tab ${String(at)}.`);
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
}

function command(element: HTMLElement, text: string): void {
    const found = [...element.querySelectorAll<HTMLElement>('.ex-sheet-tab-command')].find(item => item.textContent === text);
    if (found === undefined) throw new Error(`The menu offers no ${text}.`);
    found.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    found.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
}

const lockedA1 = 'Nothing was changed: A1 is locked, and Sheet1 is protected.';
const protectedWords = 'Nothing was changed: Sheet1 is protected, so its formats and rules, its notes and comments, its column widths, its row heights and its rows and columns stay as they are.';

describe('the Cell Editor on a Protected Sheet (ADR-0650 section 6)', () => {
    it('SH-78: a key and F2 open nothing on a Locked cell, the Keyboard Field is read-only there, and the notice names the cell and the Sheet', async () => {
        const { element, sheet } = await sheetOf({ document: inputs(true) });
        press(element, 0, 0);
        await vi.waitFor(() => { expect(keyField(element)?.hasAttribute('readonly')).toBe(true); });
        expect(noticeOf(element)).toBe('');
        key('7');
        expect([sheet.isEditing, noticeOf(element)]).toEqual([false, lockedA1]);
        // Moving on clears it, and F2 says it again.
        press(element, 2, 0);
        await vi.waitFor(() => { expect(noticeOf(element)).toBe(''); });
        key('F2');
        expect([sheet.isEditing, noticeOf(element)]).toEqual([false, 'Nothing was changed: A3 is locked, and Sheet1 is protected.']);
        expect(sheet.workbook.shown.getEntryText(CellAddress.parse('A1'))).toBe('1');
    });

    it('SH-78: an unlocked cell of the same Sheet edits as any cell does, and its column is not widened by the entry', async () => {
        const { element, sheet } = await sheetOf({ document: inputs(true) });
        press(element, 1, 1);
        await vi.waitFor(() => { expect(keyField(element)?.hasAttribute('readonly')).toBe(false); });
        key('1');
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(true); });
        const editor = document.activeElement;
        if (!(editor instanceof HTMLInputElement)) throw new Error('The editor holds the keyboard.');
        editor.value = '123456789012';
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        key('Enter');
        await vi.waitFor(() => { expect(sheet.workbook.shown.getEntryText(CellAddress.parse('B2'))).toBe('123456789012'); });
        // A width is a Protected Sheet's to keep (section 4): the entry recorded none.
        expect([sheet.workbook.shown.getColumnWidth(1), noticeOf(element)]).toEqual([undefined, '']);
    });

    it('SH-78: a Sheet that is not protected opens the editor on a Locked cell, and says nothing', async () => {
        const { element, sheet } = await sheetOf({ document: inputs(false) });
        press(element, 0, 0);
        key('7');
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(true); });
        expect(noticeOf(element)).toBe('');
    });
});

describe('a write on a Protected Sheet, as ExSheet says its refusal (ADR-0650 section 3)', () => {
    it('SH-72: Delete over a range that covers a Locked cell clears nothing and names the first Locked cell; over unlocked cells it clears, as one step', async () => {
        const { element, sheet } = await sheetOf({ document: inputs(true) });
        press(element, 0, 0);
        press(element, 1, 1, { shiftKey: true });
        key('Delete');
        await vi.waitFor(() => { expect(noticeOf(element)).toBe(lockedA1); });
        expect([cellText(element, 0, 0), cellText(element, 1, 1)]).toEqual(['1', '2']);
        press(element, 1, 1);
        key('Delete');
        await vi.waitFor(() => { expect(cellText(element, 1, 1)).toBe(''); });
        expect(sheet.canUndo).toBe(true);
        sheet.undo();
        await vi.waitFor(() => { expect(cellText(element, 1, 1)).toBe('2'); });
    });

    it('SH-72: the refusal is said in Japanese where the Sheet speaks it', async () => {
        const { element } = await sheetOf({ document: inputs(true), japanese: true });
        press(element, 0, 0);
        key('7');
        expect(noticeOf(element)).toBe('何も変更されませんでした: A1 はロックされており、Sheet1 は保護されています。');
    });

    it('SH-74: a formatting key and Ctrl+1 change nothing on a Protected Sheet, Format Cells stays shut, and the notice says the Sheet is protected', async () => {
        const { element, sheet } = await sheetOf({ document: inputs(true) });
        press(element, 1, 1);
        key('b', { ctrlKey: true });
        expect(noticeOf(element)).toBe(protectedWords);
        press(element, 0, 0);
        key('1', { ctrlKey: true });
        expect([element.querySelector('.ex-popover-consumer'), noticeOf(element), sheet.openFormatCells()]).toEqual([null, protectedWords, false]);
        expect(sheet.cellFormatAt(CellAddress.parse('B2')).font.bold).toBe(false);
        // A Consumer's own command is answered by the engine's refusal, thrown.
        expect(() => { sheet.setCellFormat(new CellFormatChange({ bold: true })); }).toThrow(SheetRefusedError);
    });
});

describe('switching a Sheet\'s protection (ADR-0650 sections 2, 8 and 9)', () => {
    it('SH-79: a Sheet Tab\'s menu offers neither command unless the application allows it', async () => {
        const { element } = await sheetOf({ document: inputs(false) });
        openMenu(element);
        expect(commands(element)).toEqual(['Rename', 'Delete', 'Move Left', 'Move Right', 'Copy', 'Tab Color', 'Hide', 'Unhide…']);
    });

    it('SH-79: Protect Sheet from the tab\'s menu protects it, marks and names its tab, empties the undo stack and raises the document; the menu then offers Unprotect Sheet', async () => {
        const raised: WorkbookDocument[] = [];
        const { element, sheet } = await sheetOf({ document: inputs(false), allowSheetProtection: true, onWorkbookChanged: document => { raised.push(document); } });
        sheet.do(SheetEdit.enter(CellAddress.parse('C3'), '3'));
        expect(sheet.canUndo).toBe(true);
        const [tab] = tabs(element);
        expect([tab?.hasAttribute('data-ex-protected'), tab?.getAttribute('aria-label')]).toEqual([false, null]);
        openMenu(element);
        expect(commands(element)[5]).toBe('Protect Sheet');
        command(element, 'Protect Sheet');
        expect([tab?.getAttribute('data-ex-protected'), tab?.getAttribute('aria-label'), tab?.textContent]).toEqual(['true', 'Sheet1, protected', 'Sheet1']);
        expect([sheet.workbook.shown.isProtected, sheet.canUndo, noticeOf(element)])
            .toEqual([true, false, "Sheet 'Sheet1' is protected: its locked cells cannot be changed. Undo starts again from here."]);
        expect(JSON.parse(raised.at(-1)?.toJson() ?? '{}')).toMatchObject({ sheets: [{ name: 'Sheet1', protected: true }] }); // oxlint-disable-line ex-grid/no-stand-in-default -- no document raised reads as an empty one, which the expectation refuses
        openMenu(element);
        expect(commands(element)[5]).toBe('Unprotect Sheet');
        command(element, 'Unprotect Sheet');
        expect([sheet.workbook.shown.isProtected, tab?.hasAttribute('data-ex-protected'), tab?.getAttribute('aria-label'), noticeOf(element)])
            .toEqual([false, false, null, "Sheet 'Sheet1' is no longer protected. Undo starts again from here."]);
    });

    it('SH-79: the handle protects the Sheet named, shown or not, says whether anything changed, and refuses a call that names none of several Sheets', async () => {
        const { element, sheet } = await sheetOf({ document: inputs(false, ['Sheet1', 'Rates']) });
        expect(() => sheet.protectSheet()).toThrow(SheetRefusedError);
        expect(() => sheet.protectSheet('Nowhere')).toThrow(RangeError);
        expect([sheet.protectSheet('Rates'), sheet.protectSheet('Rates')]).toEqual([true, false]);
        expect(tabs(element).map(tab => [tab.textContent, tab.getAttribute('aria-label')])).toEqual([['Sheet1', null], ['Rates', 'Rates, protected']]);
        expect([sheet.workbook.shown.name, sheet.workbook.find('Rates')?.isProtected]).toEqual(['Sheet1', true]);
        expect([sheet.unprotectSheet('Rates'), sheet.unprotectSheet('Rates')]).toEqual([true, false]);
    });

    it('SH-79: protection switched on the Sheet shown takes effect at once: the Locked cell stops opening, and opens again once it is off', async () => {
        const { element, sheet } = await sheetOf({ document: inputs(false) });
        press(element, 0, 0);
        expect(sheet.protectSheet()).toBe(true);
        key('7');
        expect([sheet.isEditing, noticeOf(element)]).toEqual([false, lockedA1]);
        expect(sheet.unprotectSheet()).toBe(true);
        key('7');
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(true); });
    });

    it('SH-79: switching is refused while a cell is edited', async () => {
        const { element, sheet } = await sheetOf({ document: inputs(false) });
        press(element, 0, 0);
        key('7');
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(true); });
        expect(() => sheet.protectSheet()).toThrow(SheetRefusedError);
        expect(sheet.workbook.shown.isProtected).toBe(false);
    });
});

describe('Format Cells\' Protection tab (ADR-0650 section 9)', () => {
    it('SH-80: the tab shows the cell\'s Locked, and OK sets it on the Selection as one step', async () => {
        const { element, sheet } = await sheetOf({ document: inputs(false) });
        press(element, 0, 0);
        key('1', { ctrlKey: true });
        const panel = element.querySelector<HTMLFormElement>('.ex-popover-consumer form.ex-format-cells');
        if (panel === null) throw new Error('Format Cells is not open.');
        const tab = [...panel.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(each => each.textContent === 'Protection');
        tab?.click();
        const locked = panel.querySelector<HTMLInputElement>('input.ex-format-cells-locked');
        if (locked === null) throw new Error('The Protection tab draws no Locked.');
        expect([locked.checked, locked.getAttribute('aria-describedby') === panel.querySelector('.ex-format-cells-hint')?.id]).toEqual([true, true]);
        locked.checked = false;
        locked.dispatchEvent(new Event('change', { bubbles: true }));
        panel.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        expect([sheet.workbook.shown.getLocked(CellAddress.parse('A1')), sheet.workbook.shown.getLocked(CellAddress.parse('A2'))]).toEqual([false, true]);
        sheet.undo();
        expect(sheet.workbook.shown.getLocked(CellAddress.parse('A1'))).toBe(true);
    });

    it('SH-80: Locked that differs across the Selection shows mixed, OK then changes none of it, and checking the box locks all of it', async () => {
        const { element, sheet } = await sheetOf({ document: inputs(false) });
        const open = (): { panel: HTMLFormElement; locked: HTMLInputElement } => {
            press(element, 0, 0);
            press(element, 1, 1, { shiftKey: true });
            key('1', { ctrlKey: true });
            const panel = element.querySelector<HTMLFormElement>('.ex-popover-consumer form.ex-format-cells');
            if (panel === null) throw new Error('Format Cells is not open.');
            [...panel.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(each => each.textContent === 'Protection')?.click();
            const locked = panel.querySelector<HTMLInputElement>('input.ex-format-cells-locked');
            if (locked === null) throw new Error('The Protection tab draws no Locked.');
            return { panel, locked };
        };
        const lockedAt = (): boolean[] => ['A1', 'B2'].map(at => sheet.workbook.shown.getLocked(CellAddress.parse(at)));

        const first = open();
        expect([first.locked.indeterminate, first.locked.checked]).toEqual([true, false]);
        first.panel.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        expect(lockedAt()).toEqual([true, false]);

        const second = open();
        second.locked.checked = true;
        second.locked.dispatchEvent(new Event('change', { bubbles: true }));
        expect(second.locked.indeterminate).toBe(false);
        second.panel.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        expect(lockedAt()).toEqual([true, true]);
    });
});
