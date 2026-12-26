// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Sheet's tab colour and hidden Sheets as ExSheet shows them (ADR-0735). What the
// Workbook keeps — which Sheet is shown, the refusals, the documents — is the engine's, judged by the shared cases
// (tests/cases/sheet/sheet-tabs.json); here, that the tab's menu colours, hides and unhides, that a hidden Sheet's tab is
// not drawn and the keys, the Name Box and Find pass it by, that an undo on it leaves the Sheet shown, and the handle.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CellAddress, CellRange, Culture, SheetEdit, SheetRefusedError, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';

const mounted: SheetHandle[] = [];

afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
});

/** A Workbook of `names`, each holding its own name in A1. */
function workbookOf(names: readonly string[]): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'), [...names]);
    for (const name of names) workbook.do(name, SheetEdit.enter(CellAddress.parse('A1'), name));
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

const noticeOf = (element: HTMLElement): string | undefined => element.querySelector('.ex-sheet-notice')?.textContent ?? undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- no notice reads as missing, which the expectation names
const tabs = (element: HTMLElement): HTMLElement[] => [...element.querySelectorAll<HTMLElement>('.ex-sheet-tab')];
const tabNames = (element: HTMLElement): string[] => tabs(element).map(tab => tab.textContent);
const selectedTab = (element: HTMLElement): string | undefined => tabs(element).find(tab => tab.getAttribute('aria-selected') === 'true')?.textContent;
const commands = (element: HTMLElement): [string, boolean][] =>
    [...element.querySelectorAll('.ex-sheet-tab-command')].map(item => [item.textContent, item.getAttribute('aria-disabled') === 'true']);

function openMenu(element: HTMLElement, name: string): void {
    const tab = tabs(element).find(t => t.textContent === name);
    if (tab === undefined) throw new Error(`No tab ${name}.`);
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
}

function command(element: HTMLElement, text: string): void {
    const found = [...element.querySelectorAll<HTMLElement>('.ex-sheet-tab-command')].find(item => item.textContent === text);
    if (found === undefined) throw new Error(`The menu offers no ${text}.`);
    found.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    found.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
}

const choiceName = (button: HTMLButtonElement): string | undefined => button.getAttribute('aria-label') ?? button.querySelector('.ex-sheet-choice-label')?.textContent ?? undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- a choice with no name reads as missing, which the expectation names
const choiceNames = (element: HTMLElement): (string | undefined)[] =>
    [...element.querySelectorAll<HTMLButtonElement>('.ex-popover .ex-sheet-choices button')].map(choiceName);

function choose(element: HTMLElement, name: string): void {
    const found = [...element.querySelectorAll<HTMLButtonElement>('.ex-popover .ex-sheet-choices button')].find(button => choiceName(button) === name);
    if (found === undefined) throw new Error(`The list offers no choice named ${name}.`);
    found.click();
}

function key(name: string, init: KeyboardEventInit = {}): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

function enterInNameBox(element: HTMLElement, typed: string): void {
    const box = element.querySelector<HTMLInputElement>('input.ex-name-box');
    if (box === null) throw new Error('The Sheet shows no Name Box.');
    box.focus();
    box.value = typed;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    element.querySelector('form.ex-name-box-form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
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

describe('a tab\'s colour (ADR-0735 sections 3 and 5)', () => {
    it('SH-107: Tab Color offers No Color and the palette; a colour chosen fills the tab, is no step, and raises the document; No Color takes it away', async () => {
        const raised: WorkbookDocument[] = [];
        const { element, sheet } = await sheetOf({ document: workbookOf(['One', 'Two']), onWorkbookChanged: document => { raised.push(document); } });
        sheet.do('One', SheetEdit.enter(CellAddress.parse('B1'), '1'));
        openMenu(element, 'Two');
        command(element, 'Tab Color');
        await vi.waitFor(() => { expect(choiceNames(element).length).toBe(71); });
        expect(choiceNames(element).slice(0, 2)).toEqual(['No Color', 'White, Background 1']);
        choose(element, 'Red');
        const two = tabs(element)[1];
        expect([sheet.workbook.find('Two')?.tabColour, two?.getAttribute('data-ex-tab-coloured'), two?.style.getPropertyValue('--ex-sheet-tab-colour')])
            .toEqual(['#FF0000', 'dark', '#FF0000']);
        expect([sheet.canUndo, JSON.parse(raised.at(-1)?.toJson() ?? '{}')]) // oxlint-disable-line ex-grid/no-stand-in-default -- no document raised reads as an empty one, which the expectation refuses
            .toMatchObject([true, { sheets: [{ name: 'One' }, { name: 'Two', tabColour: '#FF0000' }] }]);
        // A light colour is written over in black.
        expect(sheet.setTabColour('#ffff00', 'One')).toBe(true);
        expect(tabs(element)[0]?.getAttribute('data-ex-tab-coloured')).toBe('light');
        openMenu(element, 'Two');
        command(element, 'Tab Color');
        await vi.waitFor(() => { expect(choiceNames(element)[0]).toBe('No Color'); });
        choose(element, 'No Color');
        expect([sheet.workbook.find('Two')?.tabColour, tabs(element)[1]?.hasAttribute('data-ex-tab-coloured'), tabs(element)[1]?.style.getPropertyValue('--ex-sheet-tab-colour')])
            .toEqual([undefined, false, '']);
    });

    it('SH-107: the handle colours the Sheet named, refuses a colour that is not #RRGGBB, and a call naming none of several Sheets', async () => {
        const { sheet } = await sheetOf({ document: workbookOf(['One', 'Two']) });
        expect([sheet.setTabColour('#00b050', 'Two'), sheet.setTabColour('#00B050', 'Two')]).toEqual([true, false]);
        expect(() => sheet.setTabColour('green', 'Two')).toThrow(RangeError);
        expect(() => sheet.setTabColour('#00B050')).toThrow(SheetRefusedError);
        expect(sheet.workbook.find('Two')?.tabColour).toBe('#00B050');
    });
});

describe('hiding a Sheet (ADR-0735 sections 3 and 4)', () => {
    it('SH-107: Hide takes the tab away and shows the next Sheet; Ctrl+PageDown and Ctrl+PageUp pass it by; Unhide… lists it, and the one chosen is shown again and shown', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf(['One', 'Two', 'Three']) });
        openMenu(element, 'Two');
        expect(commands(element).slice(-3)).toEqual([['Tab Color', false], ['Hide', false], ['Unhide…', true]]);
        command(element, 'Hide');
        expect([tabNames(element), selectedTab(element), sheet.workbook.shown.name, noticeOf(element)])
            .toEqual([['One', 'Three'], 'Three', 'Three', "Sheet 'Two' is hidden. Unhide… on a tab's menu shows it again."]);
        element.querySelector<HTMLElement>('.ex-scroller')?.focus();
        key('PageUp', { ctrlKey: true });
        expect(selectedTab(element)).toBe('One');
        key('PageDown', { ctrlKey: true });
        expect(selectedTab(element)).toBe('Three');
        openMenu(element, 'One');
        command(element, 'Unhide…');
        await vi.waitFor(() => { expect(choiceNames(element)).toEqual(['Two']); });
        choose(element, 'Two');
        expect([tabNames(element), selectedTab(element), noticeOf(element)]).toEqual([['One', 'Two', 'Three'], 'Two', "Sheet 'Two' is shown again."]);
    });

    it('SH-107: Hide and Delete are not offered on the only Sheet shown; Move Left and Move Right pass the hidden Sheets by', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf(['One', 'Two', 'Three']) });
        expect([sheet.hideSheet('One'), sheet.hideSheet('Three')]).toEqual([true, true]);
        openMenu(element, 'Two');
        expect(commands(element)).toEqual([['Rename', false], ['Delete', true], ['Move Left', true], ['Move Right', true], ['Copy', false],
            ['Tab Color', false], ['Hide', true], ['Unhide…', false]]);
        key('Escape');
        expect(sheet.unhideSheet('Three')).toBe(true);
        openMenu(element, 'Two');
        command(element, 'Move Right');
        expect([sheet.workbook.sheets.map(s => s.name), tabNames(element)]).toEqual([['One', 'Three', 'Two'], ['Three', 'Two']]);
    });

    it('SH-107: a place typed on a hidden Sheet is refused and said', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf(['One', 'Two']) });
        sheet.hideSheet('Two');
        enterInNameBox(element, 'Two!B2');
        expect([sheet.workbook.shown.name, noticeOf(element)]).toEqual(['One', "Sheet 'Two' is hidden: unhide it to go there."]);
    });

    it('SH-107: Find and Replace over the Workbook pass over a hidden Sheet: no step stops on it, Find All lists none of it and Replace All writes none', async () => {
        const workbook = new Workbook(Culture.of('en-US'), ['One', 'Two', 'Three']);
        for (const name of ['One', 'Two', 'Three']) workbook.do(name, SheetEdit.enter(CellAddress.parse('B2'), 'rate'));
        const { element, sheet } = await sheetOf({ document: workbook.toDocument() });
        sheet.hideSheet('Two');
        element.querySelector<HTMLElement>('.ex-scroller')?.focus();
        key('h', { ctrlKey: true });
        await vi.waitFor(() => { expect(element.querySelector('.ex-popover-find input.ex-find-replace-field')).not.toBeNull(); });
        typeInFind(element, 'input.ex-find-field', 'rate');
        findPanel(element, 'input.ex-sheet-find-within-workbook').click();
        findPanel(element, 'button.ex-find-all-button').click();
        await vi.waitFor(() => { expect(linesFound(element)).toEqual(['One!B2 = rate', 'Three!B2 = rate']); });
        // From A1 of One: its own B2, then past the hidden Two to Three, then round to One again.
        const next = findPanel(element, 'button.ex-find-next');
        next.click();
        expect(sheet.workbook.shown.name).toBe('One');
        next.click();
        await vi.waitFor(() => { expect(sheet.workbook.shown.name).toBe('Three'); });
        next.click();
        await vi.waitFor(() => { expect(sheet.workbook.shown.name).toBe('One'); });
        typeInFind(element, 'input.ex-find-replace-field', 'price');
        findPanel(element, 'button.ex-find-replace-all').click();
        const entries = (): (string | undefined)[] => ['One', 'Two', 'Three'].map(name => sheet.workbook.find(name)?.getEntryText(CellAddress.parse('B2')));
        await vi.waitFor(() => { expect(entries()).toEqual(['price', 'rate', 'price']); });
    });

    it.each([40, 9])('ADR-0332 §5, ADR-0047: a Replace All over the Workbook widens a column of another Sheet by that Sheet\'s own width, never by the %i characters of the one shown', async shown => {
        const workbook = new Workbook(Culture.of('en-US'), ['One', 'Two', 'Three']);
        for (const name of ['One', 'Two', 'Three']) workbook.do(name, SheetEdit.enter(CellAddress.parse('B2'), '7'));
        workbook.do('One', SheetEdit.setColumnWidth(CellRange.parse('B:B'), shown));
        workbook.do('Three', SheetEdit.setAutomaticColumnWidth(CellRange.parse('B:B'), 50));
        const { element, sheet } = await sheetOf({ document: workbook.toDocument() });
        element.querySelector<HTMLElement>('.ex-scroller')?.focus();
        key('h', { ctrlKey: true });
        await vi.waitFor(() => { expect(element.querySelector('.ex-popover-find input.ex-find-replace-field')).not.toBeNull(); });
        typeInFind(element, 'input.ex-find-field', '7');
        typeInFind(element, 'input.ex-find-replace-field', '12345678901');
        findPanel(element, 'input.ex-sheet-find-within-workbook').click();
        findPanel(element, 'button.ex-find-replace-all').click();
        const widths = (): (number | undefined)[] => ['One', 'Two', 'Three'].map(name => sheet.workbook.find(name)?.getColumnWidth(1)?.width);
        await vi.waitFor(() => { expect(sheet.workbook.find('Three')?.getEntryText(CellAddress.parse('B2'))).toBe('12345678901'); });
        expect(widths()).toEqual([shown, expect.closeTo(11, 0), 50]);
    });

    it('SH-107: an undo of a step on a hidden Sheet is done where it stands, the Sheet shown staying', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf(['One', 'Two']) });
        sheet.do('Two', SheetEdit.enter(CellAddress.parse('B2'), '5'));
        sheet.hideSheet('Two');
        expect(sheet.undo()).toBe(true);
        expect([sheet.workbook.shown.name, selectedTab(element), sheet.workbook.find('Two')?.getEntryText(CellAddress.parse('B2'))]).toEqual(['One', 'One', '']);
    });

    it('SH-107: the handle hides and unhides the Sheet named, says whether anything changed, and refuses the only Sheet shown', async () => {
        const raised: WorkbookDocument[] = [];
        const { element, sheet } = await sheetOf({ document: workbookOf(['One', 'Two']), onWorkbookChanged: document => { raised.push(document); } });
        expect([sheet.hideSheet('One'), sheet.hideSheet('One')]).toEqual([true, false]);
        expect([tabNames(element), sheet.workbook.shown.name]).toEqual([['Two'], 'Two']);
        expect(JSON.parse(raised.at(-1)?.toJson() ?? '{}')).toMatchObject({ shown: 'Two', sheets: [{ name: 'One', sheetHidden: true }, { name: 'Two' }] }); // oxlint-disable-line ex-grid/no-stand-in-default -- no document raised reads as an empty one, which the expectation refuses
        expect(() => sheet.hideSheet('Two')).toThrow(SheetRefusedError);
        expect(() => sheet.hideSheet('Nowhere')).toThrow(RangeError);
        expect([sheet.unhideSheet('One'), sheet.unhideSheet('One'), tabNames(element), sheet.workbook.shown.name]).toEqual([true, false, ['One', 'Two'], 'Two']);
    });
});
