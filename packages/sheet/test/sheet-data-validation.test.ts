// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Sheet's Data Validations as the user reaches them (ADR-0773 sections 3 to 7). What an entry breaks,
// what a list offers and how an edit carries a validation is the shared cases' (tests/cases/sheet/data-validation.json); here,
// what the Error Alert does with an entry, the list under a cell, the Input Message, the marks of invalid data, and the dialog.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CellAddress, CellFormatChange, CellRange, Culture, DataValidation, Entry, NumberFormat, SheetEdit, Value, Workbook,
    type DataValidationOptions, type ValidationRule, type WorkbookDocument,
} from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';
import { SheetValidationDraft, validationsOver } from '../src/sheet-validation';
import { sheetWords } from '../src/sheet-words';

const mounted: SheetHandle[] = [];

afterEach(() => {
    vi.useRealTimers();
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
});

const at = (address: string): CellAddress => CellRange.parse(address).first;
const over = (ranges: string, rule: ValidationRule, options: DataValidationOptions = {}): DataValidation =>
    DataValidation.of(ranges.split(' ').map(range => CellRange.parse(range)), rule, options);
const upToTen: ValidationRule = { kind: 'whole', operator: 'between', first: '=1', second: '=10' };
const states: ValidationRule = { kind: 'list', items: ['open', 'held', 'closed'] };

/** Sheet1 with `entries` and `validations`. */
function workbookOf(validations: readonly DataValidation[], entries: Readonly<Record<string, string>> = {}, protect = false): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'));
    for (const [address, typed] of Object.entries(entries)) workbook.do('Sheet1', SheetEdit.enter(at(address), typed));
    if (validations.length > 0) workbook.do('Sheet1', SheetEdit.setDataValidations(validations));
    if (protect) workbook.protect('Sheet1');
    return workbook.toDocument();
}

async function sheetOf(opened: WorkbookDocument, options: SheetOptions = {}): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle }> {
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, {
        locale: 'en-US', viewportWidth: 600, viewportHeight: 400, showToolbar: true, toolbar: [{ label: 'Data', items: ['dataValidation'] }], document: opened, ...options,
    });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    sheet.focus();
    key('Home', { ctrlKey: true });
    return { element, sheet };
}

/** A key as the browser types it where the keyboard is. */
function key(name: string, init: KeyboardEventInit = {}): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    if (!event.defaultPrevented && name.length === 1 && target instanceof HTMLInputElement && !target.readOnly) {
        const { selectionStart: from, selectionEnd: to } = target;
        if (from === null || to === null) throw new Error('A text field has a caret.');
        target.setRangeText(name, from, to, 'end');
        target.dispatchEvent(new InputEvent('input', { bubbles: true, data: name, inputType: 'insertText' }));
    }
}
function enter(text: string): void {
    for (const character of text) key(character);
    key('Enter');
}

/** Long enough for a message to be asked for and shown. */
const wait = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, 400); });
const settled = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, 60); });
const shown = (sheet: SheetHandle, address: string): string => sheet.workbook.shown.getDisplay(at(address)).text;
const editor = (element: HTMLElement): HTMLInputElement | null => element.querySelector<HTMLInputElement>('.ex-viewport input.ex-editor');
const alertBox = (element: HTMLElement): HTMLElement | null => element.querySelector<HTMLElement>('[role="alertdialog"]');
const noticeOf = (element: HTMLElement): string | null | undefined => element.querySelector('.ex-sheet-notice')?.textContent;
const messageOf = (element: HTMLElement): string | null | undefined => element.querySelector<HTMLElement>('.ex-message')?.textContent;

const lines = (element: HTMLElement): string[] => [...element.querySelectorAll('.ex-sheet-list-line')].map(line => line.textContent);
const only = (sheet: SheetHandle): DataValidation | undefined => sheet.workbook.shown.dataValidations[0];

function choose(element: HTMLElement, choice: string): void {
    const item = [...element.querySelectorAll<HTMLElement>('.ex-sheet-toolbar button')].find(each => each.textContent.includes('Data Validation'));
    if (item === undefined) throw new Error('The toolbar has no Data Validation item.');
    item.click();
    const found = [...element.querySelectorAll<HTMLButtonElement>('.ex-popover .ex-sheet-choice')].find(each => each.textContent === choice);
    if (found === undefined) throw new Error(`The list has no ${choice}.`);
    found.click();
}
const labelled = (element: HTMLElement, label: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement => {
    const found = [...element.querySelectorAll<HTMLLabelElement>('.ex-sheet-validation label')].find(each => each.textContent.startsWith(label))
        ?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea');
    if (found === undefined || found === null) throw new Error(`The dialog has no ${label}.`);
    return found;
};
function fill(element: HTMLElement, label: string, text: string): void {
    const field = labelled(element, label);
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
}
function pick(element: HTMLElement, label: string, words: string): void {
    const field = labelled(element, label);
    if (!(field instanceof HTMLSelectElement)) throw new Error(`${label} is no list.`);
    field.selectedIndex = [...field.options].findIndex(option => option.textContent === words);
    field.dispatchEvent(new Event('change', { bubbles: true }));
}
function press(element: HTMLElement, words: string): void {
    const found = [...element.querySelectorAll<HTMLButtonElement>('.ex-popover button')].find(each => each.textContent === words);
    if (found === undefined) throw new Error(`The popover has no ${words} button.`);
    found.click();
}

describe('an Error Alert', () => {
    it('SH-165, ADR-0773: Stop holds the editor with the alert\'s title and text, and with Excel\'s own words where it has none', async () => {
        const { element, sheet } = await sheetOf(workbookOf([
            over('A1', upToTen, { errorAlert: { style: 'stop', title: 'Nights', text: '1 to 10.' } }), over('A2', upToTen),
        ]));
        enter('12');
        await settled();
        expect([editor(element)?.value, messageOf(element), alertBox(element), shown(sheet, 'A1')]).toEqual(['12', 'Nights\n1 to 10.', null, '']);
        key('Escape');
        enter('7');
        enter('0');
        await settled();
        expect([shown(sheet, 'A1'), messageOf(element)]).toEqual(['7', sheetWords().validation('default')]);
    });

    it('SH-165, ADR-0773: Warning asks with the keyboard on No before the key that committed returns, and Yes, No and Cancel do as they say', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1:A9', upToTen, { errorAlert: { style: 'warning', title: '', text: 'Long.' } })]));
        enter('12');
        const box = alertBox(element);
        expect([box?.getAttribute('aria-modal'), box?.getAttribute('aria-label'), box?.querySelector('.ex-sheet-alert-text')?.textContent]).toEqual(['true', 'Data Validation', 'Long.\n\nContinue?']);
        expect(document.activeElement?.textContent).toBe('No');
        key('y');
        await settled();
        expect([shown(sheet, 'A1'), alertBox(element)]).toEqual(['12', null]);
        // The gesture went on: Enter moved down, where the keyboard types again.
        enter('13');
        key('Enter');
        await settled();
        // Enter pressed No? The button's own click is the browser's; the letter is the question's.
        key('n');
        await settled();
        expect([editor(element)?.value, messageOf(element), document.activeElement]).toEqual(['13', 'Long.', editor(element)]);
        key('Enter');
        key('Escape');
        await settled();
        expect([editor(element), shown(sheet, 'A2')]).toEqual([null, '']);
        enter('14');
        key('y');
        await settled();
        expect(shown(sheet, 'A2')).toBe('14');
    });

    it('SH-165, ADR-0773: Information holds the keyboard on OK, which enters it; Tab and the arrows go round its buttons, and a held key answers nothing', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1', upToTen, { errorAlert: { style: 'information', title: 'T', text: '' } })]));
        enter('12');
        expect([document.activeElement?.textContent, alertBox(element)?.getAttribute('aria-label')]).toEqual(['OK', 'T']);
        key('Tab');
        expect(document.activeElement?.textContent).toBe('Cancel');
        key('ArrowRight');
        expect(document.activeElement?.textContent).toBe('OK');
        key('o', { repeat: true });
        expect(alertBox(element)).not.toBe(null);
        key('o');
        await settled();
        expect(shown(sheet, 'A1')).toBe('12');
    });

    it('SH-165, ADR-0773: a validation that raises no alert, a paste, Delete and a Replace are not judged', async () => {
        const { element, sheet } = await sheetOf(workbookOf([
            over('A1', upToTen, { raisesErrorAlert: false }), over('A2:A3', upToTen, { ignoreBlank: false }),
        ], { A2: '5', A3: '5' }));
        enter('12');
        await settled();
        expect(shown(sheet, 'A1')).toBe('12');
        sheet.do(SheetEdit.enter(at('A2'), '99'));
        key('Delete');
        await settled();
        expect([shown(sheet, 'A2'), alertBox(element), editor(element)]).toEqual(['', null, null]);
    });

    it('SH-165, ADR-0773: Ctrl+Enter is judged by the cell the editor stands on, and fills the Selection', async () => {
        const { sheet } = await sheetOf(workbookOf([over('A1', upToTen)]));
        for (let i = 0; i < 2; i++) key('ArrowDown', { shiftKey: true });
        key('7');
        key('Enter', { ctrlKey: true });
        await settled();
        expect(['A1', 'A2', 'A3'].map(each => shown(sheet, each))).toEqual(['7', '7', '7']);
    });

    it('SH-165, ADR-0380: another document opened while the question stands takes it away, and nothing is entered', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1', upToTen, { errorAlert: { style: 'warning', title: '', text: '' } })]));
        enter('12');
        expect(alertBox(element)).not.toBe(null);
        sheet.update({ locale: 'en-US', viewportWidth: 600, viewportHeight: 400, document: workbookOf([], { A1: 'new' }) });
        await settled();
        expect([alertBox(element), shown(sheet, 'A1')]).toEqual([null, 'new']);
    });
});

/** What the Sheet's own copy puts on the clipboard, and that pasted where the keyboard is. */
function copied(): Map<string, string> {
    const data = new Map<string, string>();
    const event = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { setData: (type: string, value: string) => { data.set(type, value); } } });
    document.activeElement?.dispatchEvent(event);
    return data;
}
function paste(data: ReadonlyMap<string, string>): void {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => data.get(type) ?? '' } }); // oxlint-disable-line ex-grid/no-stand-in-default -- a flavour the copy did not write reads as the browser's empty one
    document.activeElement?.dispatchEvent(event);
}

describe('what is not an entry', () => {
    it('SH-162, ADR-0773: a paste of text, a fill, a Replace and an undo are not judged, ask nothing and are marked for what they leave', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1:A5', upToTen, { errorAlert: { style: 'warning', title: '', text: '' } })], { A1: '5', A3: '7' }));
        const marked = (): string[] => ['A1', 'A2', 'A3', 'A4', 'A5'].filter(each => sheet.workbook.shown.breaksValidation(at(each)));
        // Text of another program over A2.
        key('ArrowDown');
        paste(new Map([['text/plain', '99']]));
        await settled();
        expect([shown(sheet, 'A2'), alertBox(element), marked()]).toEqual(['99', null, ['A2']]);
        // Ctrl+D from A2 over A3: 99 again.
        key('ArrowDown', { shiftKey: true });
        key('d', { ctrlKey: true });
        await settled();
        expect([shown(sheet, 'A3'), alertBox(element), marked()]).toEqual(['99', null, ['A2', 'A3']]);
        // Undo and redo.
        key('z', { ctrlKey: true });
        await settled();
        expect([shown(sheet, 'A3'), alertBox(element), marked()]).toEqual(['7', null, ['A2']]);
        key('y', { ctrlKey: true });
        await settled();
        expect([shown(sheet, 'A3'), alertBox(element), marked()]).toEqual(['99', null, ['A2', 'A3']]);
        // Replace All over the Sheet, from one cell: 5 is 50, over the most.
        key('Home', { ctrlKey: true });
        key('h', { ctrlKey: true });
        await vi.waitFor(() => { expect(element.querySelector('.ex-popover-find input.ex-find-replace-field')).not.toBeNull(); });
        for (const [field, text] of [['input.ex-find-field', '5'], ['input.ex-find-replace-field', '50']] as const) {
            const input = element.querySelector<HTMLInputElement>(`.ex-popover-find ${field}`);
            if (input === null) throw new Error('The find panel has no such field.');
            input.value = text;
            input.dispatchEvent(new InputEvent('input', { bubbles: true }));
        }
        element.querySelector<HTMLElement>('.ex-popover-find button.ex-find-replace-all')?.click();
        await vi.waitFor(() => { expect(shown(sheet, 'A1')).toBe('50'); });
        expect([alertBox(element), marked()]).toEqual([null, ['A1', 'A2', 'A3']]);
    });

    it('SH-162, ADR-0773: a paste of the Sheet\'s own copy is not judged, and brings its cells\' validation with it', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1:A5', upToTen)], { A1: '5', C1: '99' }));
        key('ArrowRight');
        key('ArrowRight');
        const data = copied();
        key('Home', { ctrlKey: true });
        paste(data);
        await settled();
        expect([shown(sheet, 'A1'), alertBox(element), sheet.workbook.shown.dataValidationAt(at('A1')) === undefined, only(sheet)?.coversExactly([CellRange.parse('A2:A5')])]).toEqual(['99', null, true, true]);
    });

    it('SH-163, ADR-0773: an unlocked cell of a Protected Sheet is judged as any other', async () => {
        const workbook = new Workbook(Culture.of('en-US'));
        workbook.do('Sheet1', SheetEdit.setDataValidations([over('A1', upToTen)]));
        workbook.do('Sheet1', SheetEdit.setCellFormat([CellRange.parse('A1')], new CellFormatChange({ locked: false })));
        workbook.protect('Sheet1');
        const { element, sheet } = await sheetOf(workbook.toDocument());
        enter('12');
        await settled();
        expect([editor(element)?.value, messageOf(element), shown(sheet, 'A1')]).toEqual(['12', sheetWords().validation('default'), '']);
        key('Escape');
        enter('7');
        await settled();
        expect(shown(sheet, 'A1')).toBe('7');
    });
});

describe('a cell\'s list', () => {
    it('SH-166, ADR-0773: Home, End, Page Up and Page Down go through the lines', async () => {
        const workbook = new Workbook(Culture.of('en-US'));
        workbook.do('Sheet1', SheetEdit.enterMany(Array.from({ length: 100 }, (_, row) => [new CellAddress(row, 2), `item ${String(row)}`])));
        workbook.do('Sheet1', SheetEdit.setDataValidations([over('A1', { kind: 'listFrom', source: '=$C$1:$C$100' })]));
        const { element } = await sheetOf(workbook.toDocument());
        const active = (): string | null | undefined => element.querySelector('[data-ex-active]')?.textContent;
        key('ArrowDown', { altKey: true });
        key('PageDown');
        const page = Number(active()?.slice('item '.length));
        expect(page).toBeGreaterThan(1);
        key('PageDown');
        expect(active()).toBe(`item ${String(2 * page)}`);
        key('PageUp');
        expect(active()).toBe(`item ${String(page)}`);
        key('End');
        expect(active()).toBe('item 99');
        key('PageDown');
        expect(active()).toBe('item 99');
        key('Home');
        expect(active()).toBe('item 0');
        key('PageUp');
        expect(active()).toBe('item 0');
    });

    it('SH-166, ADR-0773: Alt+Down opens the items with the one held chosen, and choosing one enters it as one step, the keyboard back on the grid', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1:A3', states)], { A1: 'held' }));
        await settled();
        expect(element.querySelectorAll('.ex-cell-button-at-focus')).toHaveLength(1);
        key('ArrowDown', { altKey: true });
        expect(lines(element)).toEqual(['open', 'held', 'closed']);
        expect(element.querySelector('.ex-sheet-list-line[aria-selected="true"]')?.textContent).toBe('held');
        key('ArrowDown');
        key('Enter');
        await settled();
        expect([shown(sheet, 'A1'), element.querySelector('.ex-popover .ex-sheet-list')]).toEqual(['closed', null]);
        sheet.undo();
        expect(shown(sheet, 'A1')).toBe('held');
        // The keyboard is the grid's.
        key('ArrowDown');
        enter('open');
        await settled();
        expect(shown(sheet, 'A2')).toBe('open');
    });

    it('SH-166, ADR-0773: a letter goes to the next line that begins with it, and a press chooses', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1', { kind: 'list', items: ['red', 'green', 'grey', 'blue'] })]));
        key('ArrowDown', { altKey: true });
        key('g');
        key('g');
        expect(element.querySelector('[data-ex-active]')?.textContent).toBe('grey');
        element.querySelectorAll<HTMLElement>('.ex-sheet-list-line').item(3).click();
        await settled();
        expect(shown(sheet, 'A1')).toBe('blue');
    });

    it('SH-166, ADR-0773: a source\'s value is entered as the value it is, with its Number Format where the cell has none', async () => {
        const opened = workbookOf([over('A1:A2', { kind: 'listFrom', source: '=$C$1:$C$2' })], { C1: '1/2/2026', C2: '25%' });
        const { sheet } = await sheetOf(opened);
        sheet.do(SheetEdit.setNumberFormat(CellRange.parse('A2'), NumberFormat.parse('0.0')));
        key('ArrowDown', { altKey: true });
        key('Enter');
        key('ArrowDown');
        key('ArrowDown', { altKey: true });
        key('End');
        key('Enter');
        await settled();
        const value = sheet.workbook.shown.getValue(at('A1'));
        expect([value?.number, shown(sheet, 'A1'), shown(sheet, 'A2')]).toEqual([46024, '1/2/2026', '0.3']);
    });

    it('SH-166, ADR-0773: a value the source has let go of while the list stood open is not entered, and the notice says so', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1', { kind: 'listFrom', source: '=$C$1:$C$2' })], { C1: 'x', C2: 'y' }));
        key('ArrowDown', { altKey: true });
        const list = element.querySelector<HTMLElement>('.ex-sheet-list');
        sheet.workbook.do('Sheet1', SheetEdit.setEntries([[at('C1'), Entry.fromValue(Value.fromText('z'))]]));
        list?.querySelector<HTMLElement>('.ex-sheet-list-line')?.click();
        await settled();
        expect([shown(sheet, 'A1'), noticeOf(element)]).toEqual(['', sheetWords().validation('listMoved')]);
    });

    it('SH-166, ADR-0773: a source with nothing in it says so; and a list with its drop-down off, and a header cell of an AutoFilter, open none', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1', { kind: 'listFrom', source: '=$C$1:$C$2' }), over('B1', states, { dropDown: false })]));
        key('ArrowDown', { altKey: true });
        expect([element.querySelector('.ex-sheet-list'), noticeOf(element)]).toEqual([null, sheetWords().validation('listEmpty')]);
        key('ArrowRight');
        key('ArrowDown', { altKey: true });
        await settled();
        expect([element.querySelector('.ex-popover'), element.querySelector('.ex-cell-button')]).toEqual([null, null]);
        expect(sheet.workbook.shown.dataValidations).toHaveLength(2);
    });

    it('SH-166, ADR-0650: on a Protected Sheet a Locked cell takes no choice, and the notice says why', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1', states)], {}, true));
        key('ArrowDown', { altKey: true });
        key('Enter');
        await settled();
        expect(shown(sheet, 'A1')).toBe('');
        expect(noticeOf(element)).toContain('is protected');
    });

    it('SH-166, P1: a list of thousands holds only the lines in view, and End reaches the last', async () => {
        const workbook = new Workbook(Culture.of('en-US'));
        workbook.do('Sheet1', SheetEdit.enterMany(Array.from({ length: 5000 }, (_, row) => [new CellAddress(row, 2), `item ${String(row)}`])));
        workbook.do('Sheet1', SheetEdit.setDataValidations([over('A1', { kind: 'listFrom', source: '=C:C' })]));
        const { element, sheet } = await sheetOf(workbook.toDocument());
        key('ArrowDown', { altKey: true });
        expect(element.querySelectorAll('.ex-sheet-list-line').length).toBeLessThan(20);
        key('End');
        expect(element.querySelector('.ex-sheet-list')?.getAttribute('aria-activedescendant')).toMatch(/-4999$/u);
        key('Enter');
        await settled();
        expect(shown(sheet, 'A1')).toBe('item 4999');
    });
});

describe('what a cell says and wears', () => {
    it('SH-167, ADR-0773: the Input Message shows once the Focus stands on the cell, title above text, and not where it is off', async () => {
        const { element } = await sheetOf(workbookOf([
            over('A1', { kind: 'any' }, { inputMessage: { title: 'Status', text: 'Pick one.' } }),
            over('A2', { kind: 'any' }, { inputMessage: { title: 'Status', text: 'Pick one.' }, showsInputMessage: false }),
        ]));
        await wait();
        expect(messageOf(element)).toBe('Status\nPick one.');
        key('ArrowDown');
        await wait();
        expect(element.querySelector('.ex-message')).toBe(null);
    });

    it('SH-167, ADR-0773: Circle Invalid Data marks what breaks its rule now and follows every change, and Clear Validation Circles takes the marks', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1:A3', { kind: 'decimal', operator: 'lessThanOrEqual', first: '=$C$1' })], { A1: '5', A2: '50', C1: '10' }));
        const marked = (): boolean[] => [0, 1, 2].map(row => element.querySelectorAll('.ex-viewport > .ex-rows > .ex-row').item(row).querySelector('[aria-colindex="1"]')?.classList.contains('ex-state-error') === true);
        expect(marked()).toEqual([false, false, false]);
        choose(element, 'Circle Invalid Data');
        await settled();
        expect([marked(), noticeOf(element)]).toEqual([[false, true, false], sheetWords().validation('circled')]);
        sheet.do(SheetEdit.enter(at('C1'), '3'));
        await settled();
        expect(marked()).toEqual([true, true, false]);
        await wait();
        expect(messageOf(element)).toBe(sheetWords().validation('default'));
        choose(element, 'Clear Validation Circles');
        await settled();
        expect(marked()).toEqual([false, false, false]);
    });

    it('SH-167, ADR-0773: a circled cell says its own alert\'s words', async () => {
        const { element } = await sheetOf(workbookOf([over('A1', upToTen, { errorAlert: { style: 'stop', title: 'Nights', text: '1 to 10.' } })], { A1: '50' }));
        choose(element, 'Circle Invalid Data');
        await wait();
        expect(messageOf(element)).toBe('Nights\n1 to 10.');
    });

    it('SH-167, ADR-0890: a cell a Board marks keeps its mark and message beside a validation, and one that breaks its rule shows as that and says both', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1:A2', upToTen, { inputMessage: { title: 'Lots', text: '1 to 10' } })], { A1: '50', A2: '5', A3: '7' }));
        const cellStates = (): string[][] => [0, 1, 2].map(row => [...element.querySelectorAll('.ex-viewport > .ex-rows > .ex-row').item(row).querySelectorAll('[aria-colindex="1"]')]
            .flatMap(cell => [...cell.classList].filter(name => name.startsWith('ex-state-'))));
        sheet.markCells([{ sheet: 'Sheet1', at: 'A1', message: 'Was 40' }, { sheet: 'Sheet1', at: 'A3', message: 'Was 6' }]);
        await wait();
        expect([cellStates(), messageOf(element)]).toEqual([[['ex-state-modified'], [], ['ex-state-modified']], 'Lots\n1 to 10\n\nWas 40']);
        choose(element, 'Circle Invalid Data');
        await wait();
        expect([cellStates(), messageOf(element)]).toEqual([[['ex-state-error'], [], ['ex-state-modified']], `${sheetWords().validation('default')}\n\nWas 40`]);
        sheet.markCells([]);
        await settled();
        expect(cellStates()).toEqual([['ex-state-error'], [], []]);
    });

    it('SH-167, ADR-0773: a Sheet with no validation gives the grid no marks and no messages', async () => {
        const { element } = await sheetOf(workbookOf([]));
        choose(element, 'Circle Invalid Data');
        await wait();
        expect([element.querySelector('.ex-state-error'), element.querySelector('.ex-message')]).toEqual([null, null]);
    });
});

describe('the Data Validation dialog', () => {
    it('SH-168, ADR-0773: sets what its three tabs say on the Selection, as one step', async () => {
        const { element, sheet } = await sheetOf(workbookOf([]));
        key('ArrowDown', { shiftKey: true });
        choose(element, 'Data Validation…');
        pick(element, 'Allow', 'List');
        fill(element, 'Source', 'open, held ,closed');
        press(element, 'Input Message');
        fill(element, 'Title', 'Status');
        fill(element, 'Input message', 'Pick one.');
        press(element, 'Error Alert');
        pick(element, 'Style', 'Warning');
        fill(element, 'Error message', 'Not a status.');
        press(element, 'OK');
        const made = only(sheet);
        expect(made?.equals(over('A1:A2', states, {
            inputMessage: { title: 'Status', text: 'Pick one.' }, errorAlert: { style: 'warning', title: '', text: 'Not a status.' },
        }))).toBe(true);
        expect(element.querySelector('.ex-popover')).toBe(null);
        sheet.undo();
        expect(only(sheet)).toBe(undefined);
    });

    it('SH-168, ADR-0773: opens on the Focus\'s cell\'s settings, written for the Selection\'s corner, and OK without a change records no step', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1:A9', { kind: 'custom', formula: '=B1>0' }, { ignoreBlank: false })]));
        const before = sheet.workbook.shown.dataValidations;
        key('ArrowDown');
        choose(element, 'Data Validation…');
        expect(labelled(element, 'Formula').value).toBe('=B2>0');
        expect(element.querySelector('.ex-sheet-validation')?.textContent).toContain('A2');
        press(element, 'OK');
        expect(sheet.workbook.shown.dataValidations).toBe(before);
        expect(sheet.canUndo).toBe(false);
    });

    it('SH-168, ADR-0773: says where the Selection holds other settings, and OK gives it all these', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1', upToTen), over('A2', states)]));
        for (let i = 0; i < 2; i++) key('ArrowDown', { shiftKey: true });
        choose(element, 'Data Validation…');
        expect(element.querySelector('.ex-sheet-validation')?.textContent).toContain(sheetWords().validation('mixed'));
        press(element, 'OK');
        expect(sheet.workbook.shown.dataValidations).toHaveLength(1);
        expect(only(sheet)?.coversExactly([CellRange.parse('A1:A3')])).toBe(true);
    });

    it('SH-168, ADR-0773: Apply these changes reaches every cell with the settings it opened on, and Clear All empties the fields', async () => {
        const { element, sheet } = await sheetOf(workbookOf([over('A1:A2 C5', upToTen), over('D1', states)]));
        choose(element, 'Data Validation…');
        const alike = labelled(element, 'Apply these changes');
        if (!(alike instanceof HTMLInputElement)) throw new Error('A checkbox.');
        alike.checked = true;
        alike.dispatchEvent(new Event('change', { bubbles: true }));
        fill(element, 'Maximum', '20');
        press(element, 'OK');
        const { dataValidations } = sheet.workbook.shown;
        expect(dataValidations).toHaveLength(2);
        expect(sheet.workbook.shown.dataValidationAt(at('C5'))?.rule).toEqual({ kind: 'whole', operator: 'between', first: '=1', second: '=20' });
        choose(element, 'Data Validation…');
        press(element, 'Clear All');
        press(element, 'OK');
        expect([sheet.workbook.shown.dataValidationAt(at('A1')), sheet.workbook.shown.dataValidationAt(at('A2')) === undefined]).toEqual([undefined, false]);
    });

    it('SH-168, ADR-0773: a date is typed and shown as the culture writes one, and what makes no validation is said at its field', async () => {
        const { element, sheet } = await sheetOf(workbookOf([]));
        choose(element, 'Data Validation…');
        pick(element, 'Allow', 'Date');
        fill(element, 'Start date', '1/31/2026');
        fill(element, 'End date', 'soon');
        press(element, 'OK');
        const said = (): string | null | undefined => element.querySelector('.ex-sheet-rule-refusal')?.textContent;
        expect([said(), document.activeElement]).toEqual(['End date takes a date.', labelled(element, 'End date')]);
        fill(element, 'End date', '1/1/2026');
        press(element, 'OK');
        expect(said()).toBe('Start date must not be above End date.');
        fill(element, 'End date', '');
        press(element, 'OK');
        expect(said()).toContain('End date');
        fill(element, 'End date', '=B1');
        press(element, 'OK');
        expect(only(sheet)?.rule).toEqual({ kind: 'date', operator: 'between', first: '=46053', second: '=B1' });
        choose(element, 'Data Validation…');
        expect([labelled(element, 'Start date').value, labelled(element, 'End date').value]).toEqual(['1/31/2026', '=B1']);
    });

    it('SH-168, ADR-0773: a list written out holds no comma in an item and up to 255 characters; where a number has a comma its items are parted by semicolons', () => {
        const words = sheetWords();
        const german = new SheetValidationDraft([CellRange.parse('A1')], Culture.of('de-DE'));
        german.kind = 'list';
        german.source = 'a; b;c';
        expect(german.take(words)).toMatchObject({ validation: { rule: { kind: 'list', items: ['a', 'b', 'c'] } } });
        german.source = '1,5;2,5';
        expect(german.take(words)).toEqual({ refused: words.validationRefused('itemComma', '1,5'), at: 'source' });
        german.source = 'x'.repeat(256);
        expect(german.take(words)).toEqual({ refused: words.validationRefused('listTooLong', '255'), at: 'source' });
        // Items a file wrote hold their own separators, and a field left alone keeps them.
        const opened = new SheetValidationDraft([CellRange.parse('A1')], Culture.of('de-DE'), over('A1', { kind: 'list', items: ['a;b', 'c'] }));
        expect(opened.take(words)).toMatchObject({ validation: { rule: { items: ['a;b', 'c'] } } });
    });

    it('ADR-0773: which validations a Selection is under, and whether a cell is under none', () => {
        const workbook = new Workbook(Culture.of('en-US'));
        workbook.do('Sheet1', SheetEdit.setDataValidations([over('A1:B2', upToTen), over('D4', states)]));
        const { shown: sheet } = workbook;
        const of = (range: string): readonly [number, boolean] => {
            const { found, gaps } = validationsOver(sheet, [CellRange.parse(range)]);
            return [found.length, gaps];
        };
        expect([of('A1:B2'), of('B2'), of('A1:C3'), of('A1:D4'), of('E9')]).toEqual([[1, false], [1, false], [1, true], [2, true], [0, true]]);
    });
});
