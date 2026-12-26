// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Sheet's Conditional Formats as the user reaches them (ADR-0770 sections 3 to 5). What a
// rule holds on, what it shows and how an edit carries it is the shared cases' (tests/cases/sheet/conditional-format.json);
// here, the look painted over the cell, the Conditional Formatting item's lists, the rule dialog and its refusals, the Rules
// Manager, and the rows read again when a rule reaches one no change names.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CellAddress, CellColour, CellFill, CellRange, ConditionalFormat, ConditionalLook, Culture, NumberFormat, SheetEdit, Workbook, type FormatCondition,
    type WorkbookDocument,
} from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';
import { operandText, rangesText, ruleDescription, SheetRuleDraft } from '../src/sheet-rules';
import { sheetWords } from '../src/sheet-words';

const mounted: SheetHandle[] = [];

afterEach(() => {
    vi.useRealTimers();
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
});

const red = CellFill.solid(CellColour.fromRgb(0xFF_C7_CE));
const over = (ranges: string, condition: FormatCondition, look = new ConditionalLook({ fill: red })): ConditionalFormat =>
    ConditionalFormat.of(ranges.split(' ').map(range => CellRange.parse(range)), condition, condition.kind === 'colourScale' ? {} : { look });

/** Sheet1: 1 to 5 in A1:A5, and `rules`. */
function workbookOf(rules: readonly ConditionalFormat[] = [], protect = false): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'));
    for (let row = 0; row < 5; row++) workbook.do('Sheet1', SheetEdit.enter(new CellAddress(row, 0), String(row + 1)));
    if (rules.length > 0) workbook.do('Sheet1', SheetEdit.setConditionalFormats(rules));
    if (protect) workbook.protect('Sheet1');
    return workbook.toDocument();
}

async function sheetOf(options: SheetOptions): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle }> {
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, {
        locale: 'en-US', viewportWidth: 600, viewportHeight: 400, showToolbar: true, toolbar: [{ label: 'Format', items: ['conditionalFormat'] }], ...options,
    });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    return { element, sheet };
}

const cellAt = (element: HTMLElement, row: number, column: number): HTMLElement => {
    const found = element.querySelectorAll('.ex-viewport > .ex-rows > .ex-row').item(row).querySelector<HTMLElement>(`[aria-colindex="${String(column + 1)}"]`);
    if (found === null) throw new Error(`No cell is drawn at ${String(row)}, ${String(column)}.`);
    return found;
};
/** The Fill a cell is painted with, by the class the grid gives it, as `#RRGGBB`; `''` for none. */
const groundAt = (element: HTMLElement, row: number, column: number): string => {
    const hex = /ex-fill-([0-9a-f]{6})(?: |$)/u.exec(cellAt(element, row, column).className)?.[1];
    return hex === undefined ? '' : `#${hex.toUpperCase()}`;
};
/** The ground of A1 to A5 as painted. */
const grounds = (element: HTMLElement): string[] => [0, 1, 2, 3, 4].map(row => groundAt(element, row, 0));
const noticeOf = (element: HTMLElement): string | null | undefined => element.querySelector('.ex-sheet-notice')?.textContent;

const key = (name: string, init: KeyboardEventInit = {}): void => { document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })); };

/** What the Rules Manager says of each rule, from the first. */
const listed = (element: HTMLElement): string[] => [...element.querySelectorAll('.ex-sheet-rules-row')].map(row => String(row.querySelector('.ex-sheet-rules-says')?.textContent));

/** Selects A1:A5 with the keys, from A1. */
function select(sheet: SheetHandle): void {
    sheet.focus();
    key('Home', { ctrlKey: true });
    for (let i = 0; i < 4; i++) key('ArrowDown', { shiftKey: true });
}

/** Opens the item's list and makes the choices named, one list after another. */
function choose(element: HTMLElement, ...choices: readonly string[]): void {
    const item = [...element.querySelectorAll<HTMLElement>('.ex-sheet-toolbar button')].find(each => each.textContent.includes('Conditional Formatting'));
    if (item === undefined) throw new Error('The toolbar has no Conditional Formatting item.');
    item.click();
    for (const choice of choices) {
        const found = [...element.querySelectorAll<HTMLButtonElement>('.ex-popover .ex-sheet-choice')].find(each => each.textContent === choice);
        if (found === undefined) throw new Error(`The list has no ${choice}.`);
        found.click();
    }
}

const dialog = (element: HTMLElement): HTMLElement => {
    const found = element.querySelector<HTMLElement>('.ex-popover .ex-sheet-rule');
    if (found === null) throw new Error('No rule dialog stands.');
    return found;
};
const labelled = (element: HTMLElement, label: string): HTMLInputElement | HTMLSelectElement => {
    const found = [...dialog(element).querySelectorAll<HTMLLabelElement>('label')].find(each => each.textContent.startsWith(label))?.querySelector<HTMLInputElement | HTMLSelectElement>('input, select');
    if (found === undefined || found === null) throw new Error(`The dialog has no ${label}.`);
    return found;
};
function type(element: HTMLElement, label: string, text: string): void {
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
function button(element: HTMLElement, words: string): HTMLButtonElement {
    const found = [...element.querySelectorAll<HTMLButtonElement>('.ex-popover button')].find(each => each.textContent === words);
    if (found === undefined) throw new Error(`The popover has no ${words} button.`);
    return found;
}
const rulesOf = (sheet: SheetHandle): string[] => sheet.workbook.shown.conditionalFormats.map(rule => `${rangesText(rule.ranges)} ${ruleDescription(rule, sheetWords(), Culture.of('en-US'))}`);

describe('what a rule shows is painted over the cell (ADR-0770 section 3)', () => {
    it('SH-110: a look is painted on the cells the rule holds on, and follows an edit', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf([over('A1:A5', { kind: 'cell', operator: 'greaterThan', first: '=3' })]) });
        expect(grounds(element)).toEqual(['', '', '', '#FFC7CE', '#FFC7CE']);
        sheet.do(SheetEdit.enter(new CellAddress(0, 0), '9'));
        await vi.waitFor(() => { expect(grounds(element)).toEqual(['#FFC7CE', '', '', '#FFC7CE', '#FFC7CE']); });
        expect(sheet.workbook.shown.getCellFormat(new CellAddress(0, 0)).fill.isNone).toBe(true);
    });

    it('SH-110: a rule that reads its range is painted again on rows the edit does not name', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf([over('A1:A5', { kind: 'top', rank: 1, percent: false, bottom: false })]) });
        expect(grounds(element)).toEqual(['', '', '', '', '#FFC7CE']);
        sheet.do(SheetEdit.enter(new CellAddress(0, 0), '9'));
        await vi.waitFor(() => { expect(grounds(element)).toEqual(['#FFC7CE', '', '', '', '']); });
    });

    it('SH-110: a Number Format a rule sets writes the text, and goes from a row the edit does not name', async () => {
        const look = new ConditionalLook({ numberFormat: NumberFormat.parse('0.00') });
        const { element, sheet } = await sheetOf({ document: workbookOf([over('A1:A5', { kind: 'top', rank: 1, percent: false, bottom: false }, look)]) });
        expect(cellAt(element, 4, 0).textContent).toBe('5.00');
        sheet.do(SheetEdit.enter(new CellAddress(0, 0), '9'));
        await vi.waitFor(() => { expect([0, 4].map(row => cellAt(element, row, 0).textContent)).toEqual(['9.00', '5']); });
        sheet.do(SheetEdit.clearConditionalFormats());
        await vi.waitFor(() => { expect(cellAt(element, 0, 0).textContent).toBe('9'); });
    });

    it('SH-131: an accounting format a rule sets fills the cell, and goes from it on a row the edit does not name', async () => {
        const look = new ConditionalLook({ numberFormat: NumberFormat.parse('"$"* 0;"$"* 0') });
        const { element, sheet } = await sheetOf({ document: workbookOf([over('A1:A5', { kind: 'average', below: false, orEqual: false }, look)]) });
        const parts = (row: number): readonly (string | null)[] => [...cellAt(element, row, 0).querySelectorAll('.ex-filled > span')].map(part => part.textContent);
        expect(parts(3)).toEqual(['$', '', '4']);
        expect(parts(1)).toEqual([]);
        sheet.do(SheetEdit.enter(new CellAddress(0, 0), '100'));
        await vi.waitFor(() => { expect(parts(3)).toEqual([]); });
        expect(cellAt(element, 3, 0).textContent).toBe('4');
    });

    it('SH-110: a rule by the day is painted again when the day changes, though no Value moves', async () => {
        const workbook = new Workbook(Culture.of('en-US'));
        workbook.do('Sheet1', SheetEdit.enter(new CellAddress(0, 0), '2026-12-25'));
        workbook.do('Sheet1', SheetEdit.setConditionalFormats([over('A1', { kind: 'date', period: 'today' })]));
        const document = workbook.toDocument();
        const { element, sheet } = await sheetOf({ document, today: { year: 2026, month: 12, day: 24 } });
        expect(groundAt(element, 0, 0)).toBe('');
        sheet.update({ locale: 'en-US', viewportWidth: 600, viewportHeight: 400, document, today: { year: 2026, month: 12, day: 25 } });
        await vi.waitFor(() => { expect(groundAt(element, 0, 0)).toBe('#FFC7CE'); });
    });
});

describe('the Conditional Formatting item (ADR-0770 section 5)', () => {
    it('SH-116: Greater Than opens the rule dialog on the Selection, and OK puts the rule first as one step', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf([over('A1', { kind: 'blank' })]) });
        select(sheet);
        choose(element, 'Highlight Cells Rules', 'Greater Than…');
        expect(labelled(element, 'Applies to').value).toBe('A1:A5');
        expect(document.activeElement).toBe(labelled(element, 'Value'));
        type(element, 'Value', '3');
        button(element, 'OK').click();
        await vi.waitFor(() => { expect(grounds(element)).toEqual(['', '', '', '#FFC7CE', '#FFC7CE']); });
        expect(rulesOf(sheet)).toEqual(['A1:A5 Cell Value > 3', 'A1 Cell contains a blank value']);
        expect(cellAt(element, 3, 0).className).toContain('ex-font-9c0006');
        expect(element.querySelector('.ex-popover')).toBeNull();
        expect(sheet.undo()).toBe(true);
        await vi.waitFor(() => { expect(rulesOf(sheet)).toEqual(['A1 Cell contains a blank value']); });
    });

    it('SH-116: OK refuses what makes no rule, says why at its field, and stays', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf() });
        select(sheet);
        choose(element, 'Highlight Cells Rules', 'Between…');
        const refusal = (): string | null | undefined => { button(element, 'OK').click(); return dialog(element).querySelector('[role="alert"]')?.textContent; };
        expect(refusal()).toBe('Type a value for From.');
        type(element, 'From', '=1+');
        expect(refusal()).toMatch(/^This Formula cannot be read/u);
        type(element, 'From', '=Prices[PV]');
        expect(refusal()).toBe('A rule cannot read a table by name, as Prices[PV] does. Read its cells, or a name defined for them.');
        type(element, 'From', '1');
        expect(refusal()).toBe('Type a value for To.');
        expect(document.activeElement).toBe(labelled(element, 'To'));
        type(element, 'To', '2');
        type(element, 'Applies to', 'A1:A5, nowhere');
        expect(refusal()).toBe('\'nowhere\' is not a range of this Sheet. Type ranges such as A1:B10, D4.');
        expect(rulesOf(sheet)).toEqual([]);
        type(element, 'Applies to', '$A$1:$A$2, B:B');
        button(element, 'OK').click();
        expect(rulesOf(sheet)).toEqual(['A1:A2, B:B Cell Value between 1 and 2']);
    });

    it('SH-116: a Formula is written for the corner of the ranges, which the dialog names, and is given the = it lacks', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf() });
        select(sheet);
        choose(element, 'New Rule…');
        pick(element, 'Rule type', 'Use a formula to determine which cells to format');
        type(element, 'Applies to', 'B2:B5');
        expect(dialog(element).textContent).toContain('Write it for B2, the top-left cell');
        type(element, 'Where this formula is true', 'A2>3');
        button(element, 'OK').click();
        expect(rulesOf(sheet)).toEqual(['B2:B5 Formula: =A2>3']);
        await vi.waitFor(() => { expect([1, 2, 3, 4].map(row => groundAt(element, row, 1))).toEqual(['', '', '#FFC7CE', '#FFC7CE']); });
    });

    it('SH-116 / ADR-0080: Enter is OK in the dialog, and the Enter that confirms an IME\'s conversion is not, told after the composition as Safari tells it', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf() });
        select(sheet);
        choose(element, 'New Rule…');
        const enter = (init: KeyboardEventInit): void => {
            dialog(element).querySelector('input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }));
        };
        pick(element, 'Rule type', 'Use a formula to determine which cells to format');
        type(element, 'Applies to', 'B2:B5');
        type(element, 'Where this formula is true', 'A2>3');
        enter({ isComposing: true, keyCode: 229 });
        enter({ isComposing: false, keyCode: 229 });
        expect(rulesOf(sheet)).toEqual([]);
        enter({ keyCode: 13 });
        expect(rulesOf(sheet)).toEqual(['B2:B5 Formula: =A2>3']);
    });

    it('SH-116: a colour scale is set from its list at once, and Clear Rules takes the Selection out of the rules, or every rule away', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf() });
        select(sheet);
        choose(element, 'Colour Scales', 'Green - Yellow - Red');
        await vi.waitFor(() => { expect(grounds(element)).toEqual(['#F8696B', '#FCAA78', '#FFEB84', '#B1D580', '#63BE7B']); });
        choose(element, 'Clear Rules from Selected Cells');
        expect(rulesOf(sheet)).toEqual([]);
        // Nothing left to clear records no step: the undo puts the scale back.
        choose(element, 'Clear Rules from Entire Sheet');
        expect(sheet.undo()).toBe(true);
        expect(rulesOf(sheet)).toEqual(['A1:A5 Graded Colour Scale']);
    });

    it('SH-116: before a cell is selected the rules are managed and all cleared, and a rule for a Selection says that it needs one', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf([over('A1:A5', { kind: 'cell', operator: 'greaterThan', first: '=3' })]) });
        choose(element, 'Colour Scales', 'Green - Yellow - Red');
        expect(noticeOf(element)).toBe('Select the cells the rule is for, then try again.');
        choose(element, 'New Rule…');
        expect(element.querySelector('.ex-popover')).toBeNull();
        expect(noticeOf(element)).toBe('Select the cells the rule is for, then try again.');
        choose(element, 'Manage Rules…');
        expect(listed(element)).toEqual(['Cell Value > 3']);
        key('Escape');
        await vi.waitFor(() => { expect(element.querySelector('.ex-popover')).toBeNull(); });
        choose(element, 'Clear Rules from Entire Sheet');
        expect(rulesOf(sheet)).toEqual([]);
    });

    it('SH-116: a Protected Sheet opens nothing and says why', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf([], true) });
        select(sheet);
        choose(element, 'Manage Rules…');
        expect(element.querySelector('.ex-popover')).toBeNull();
        expect(noticeOf(element)).toBe(sheetWords().sheetProtected('Sheet1'));
    });
});

describe('the Rules Manager (ADR-0770 section 5)', () => {
    const rules = [
        over('A1:A5', { kind: 'cell', operator: 'between', first: '=1', second: '="late"' }),
        over('A1:A5', { kind: 'average', below: true, orEqual: true }, new ConditionalLook({ bold: true, numberFormat: NumberFormat.parse('0.0') })),
        over('B1:B5', { kind: 'colourScale', points: [{ at: 'min', colour: CellColour.fromRgb(0) }, { at: 'number', value: 1.5, colour: CellColour.fromRgb(0xFF_FF_FF) }] }),
    ];

    it('SH-117: lists the rules in their order, moves and deletes them, and sets nothing until OK', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf(rules) });
        select(sheet);
        choose(element, 'Manage Rules…');
        expect(listed(element)).toEqual(['Cell Value between 1 and late', 'Equal or Below Average', 'Graded Colour Scale']);
        button(element, 'Move Down').click();
        button(element, 'Move Down').click();
        expect(button(element, 'Move Down').disabled).toBe(true);
        button(element, 'Delete Rule').click();
        expect(listed(element)).toEqual(['Equal or Below Average', 'Graded Colour Scale']);
        expect(rulesOf(sheet)).toHaveLength(3);
        button(element, 'OK').click();
        expect(rulesOf(sheet)).toEqual(['A1:A5 Equal or Below Average', 'B1:B5 Graded Colour Scale']);
        expect(sheet.undo()).toBe(true);
        expect(rulesOf(sheet)).toHaveLength(3);
    });

    it('SH-117: edits a rule in its place, keeping the part of its look the dialog has no control for', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf(rules) });
        select(sheet);
        choose(element, 'Manage Rules…');
        button(element, 'Move Down').click();
        button(element, 'Move Up').click();
        element.querySelectorAll<HTMLElement>('.ex-sheet-rules-row').item(1).dispatchEvent(new Event('focus'));
        button(element, 'Edit Rule…').click();
        expect(labelled(element, 'Format').value).toBe('custom');
        const italic = labelled(element, 'Italic');
        if (!(italic instanceof HTMLInputElement)) throw new Error('Italic is no tick.');
        italic.checked = true;
        italic.dispatchEvent(new Event('change', { bubbles: true }));
        button(element, 'OK').click();
        button(element, 'OK').click();
        const edited = sheet.workbook.shown.conditionalFormats[1];
        expect(edited?.look.equals(new ConditionalLook({ bold: true, italic: true, numberFormat: NumberFormat.parse('0.0') }))).toBe(true);
    });

    it('SH-117: a rule written there goes first in the list, and into the Sheet with OK alone, as one step', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf(rules) });
        select(sheet);
        choose(element, 'Manage Rules…');
        button(element, 'New Rule…').click();
        pick(element, 'Rule type', 'Use a formula to determine which cells to format');
        type(element, 'Where this formula is true', '=A1>3');
        button(element, 'OK').click();
        expect(listed(element)).toEqual(['Formula: =A1>3', 'Cell Value between 1 and late', 'Equal or Below Average', 'Graded Colour Scale']);
        expect(rulesOf(sheet)).toHaveLength(3);
        button(element, 'OK').click();
        expect(rulesOf(sheet)[0]).toBe('A1:A5 Formula: =A1>3');
        expect(rulesOf(sheet)).toHaveLength(4);
        expect(sheet.undo()).toBe(true);
        expect(rulesOf(sheet)).toHaveLength(3);
    });

    it('SH-117: Escape while a rule is written goes back to the list, and Cancel sets nothing', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf(rules) });
        select(sheet);
        choose(element, 'Manage Rules…');
        button(element, 'New Rule…').click();
        dialog(element).querySelector('input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        expect(listed(element)).toHaveLength(3);
        button(element, 'Delete Rule').click();
        button(element, 'Cancel').click();
        expect(element.querySelector('.ex-popover')).toBeNull();
        expect(rulesOf(sheet)).toHaveLength(3);
    });
});

describe('a rule as the dialog holds it (ADR-0770 section 5)', () => {
    it('SH-116: every rule opens in the dialog and comes back the same', () => {
        const german = Culture.of('de-DE');
        const conditions: FormatCondition[] = [
            { kind: 'cell', operator: 'notBetween', first: '=-1.5', second: '=$B$1' }, { kind: 'cell', operator: 'equal', first: '="5"' }, { kind: 'cell', operator: 'equal', first: '="say ""hi"""' },
            { kind: 'text', operator: 'endsWith', text: ' x ' }, { kind: 'date', period: 'nextMonth' }, { kind: 'notError' }, { kind: 'unique' }, { kind: 'top', rank: 5, percent: true, bottom: true },
            { kind: 'average', below: false, orEqual: true }, { kind: 'formula', formula: '=AND(A1>1,B1<0.5)' },
            { kind: 'colourScale', points: [{ at: 'percent', value: 2.5, colour: CellColour.fromRgb(1) }, { at: 'percentile', value: 50, colour: CellColour.fromRgb(2) }, { at: 'formula', formula: '=$B$1', colour: CellColour.fromRgb(3) }] },
        ];
        for (const condition of conditions) {
            const rule = over('A1:B2 D:D 7:8', condition);
            const taken = SheetRuleDraft.from(rule, german).take(sheetWords());
            expect('rule' in taken && taken.rule.equals(rule), JSON.stringify(condition)).toBe(true);
        }
        expect(['=-1.5', '="late"', '="5"', '=$B$1', '="=x"'].map(formula => operandText(formula, german))).toEqual(['-1,5', 'late', '="5"', '=$B$1', '="=x"']);
        expect(rangesText([CellRange.parse('A1:B2'), CellRange.wholeColumns(3, 3), CellRange.wholeRows(6, 7)])).toBe('A1:B2, D:D, 7:8');
    });
});
