// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Sheet's Data Bars and Icon Sets as the user reaches them (ADR-0772 sections 4 and 5). Where
// a bar lies and which icon a number takes is the shared cases' (tests/cases/sheet/data-bar-icon-set.json); here, the drawing
// the cell is given, a number shown by its icon alone, the two lists, and the dialog over every part.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CellAddress, CellColour, CellRange, ConditionalFormat, Culture, DataBar, IconSet, iconSetNames, SheetEdit, Workbook, type FormatCondition, type WorkbookDocument,
} from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';
import { everyIcon, iconName, iconSetGroups, iconsOf } from '../src/sheet-icons';
import { SheetRuleDraft } from '../src/sheet-rules';
import { SheetWords, sheetWords } from '../src/sheet-words';

const mounted: SheetHandle[] = [];

afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
});

const rgb = (value: number): CellColour => CellColour.fromRgb(value);
const over = (condition: FormatCondition): ConditionalFormat => ConditionalFormat.of([CellRange.parse('A1:A5')], condition);

/** Sheet1: the numbers in A1:A5, and `rules`. */
function workbookOf(numbers: readonly number[], ...rules: readonly ConditionalFormat[]): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'));
    numbers.forEach((number, row) => { workbook.do('Sheet1', SheetEdit.enter(new CellAddress(row, 0), String(number))); });
    if (rules.length > 0) workbook.do('Sheet1', SheetEdit.setConditionalFormats(rules));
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

const cellAt = (element: HTMLElement, row: number): HTMLElement => {
    const found = element.querySelectorAll('.ex-viewport > .ex-rows > .ex-row').item(row).querySelector<HTMLElement>('[aria-colindex="1"]');
    if (found === null) throw new Error(`No cell is drawn in row ${String(row)}.`);
    return found;
};
/** The bar of A1 to A5 as drawn: its two ends in hundredths of the cell and the class of its fade; `''` for none. */
const barsOf = (element: HTMLElement): string[] => [0, 1, 2, 3, 4].map(row => {
    const bar = cellAt(element, row).querySelector<HTMLElement>('.ex-cell-bar');
    const share = (name: string): string => String(Math.round(100 * Number(bar?.style.getPropertyValue(name))));
    return bar === null ? '' : `${share('--ex-cell-bar-from')}-${share('--ex-cell-bar-to')} ${String(bar.getAttribute('data-ex-fade'))}`;
});
/** What a reader is told of A1 to A5. */
const told = (element: HTMLElement): (string | null)[] => [0, 1, 2, 3, 4].map(row => cellAt(element, row).getAttribute('aria-label'));

const key = (name: string, init: KeyboardEventInit = {}): void => { document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })); };

/** Selects A1:A5 with the keys, from A1. */
function select(sheet: SheetHandle): void {
    sheet.focus();
    key('Home', { ctrlKey: true });
    for (let i = 0; i < 4; i++) key('ArrowDown', { shiftKey: true });
}

const choices = (element: HTMLElement): HTMLButtonElement[] => [...element.querySelectorAll<HTMLButtonElement>('.ex-popover .ex-sheet-choice')];

/** Opens the item's list and makes the choices named, one list after another; the `nth` of its name in the last. */
function choose(element: HTMLElement, path: readonly string[], nth = 0): void {
    const item = [...element.querySelectorAll<HTMLElement>('.ex-sheet-toolbar button')].find(each => each.textContent.includes('Conditional Formatting'));
    if (item === undefined) throw new Error('The toolbar has no Conditional Formatting item.');
    item.click();
    path.forEach((name, at) => {
        const found = choices(element).filter(each => each.textContent === name)[at === path.length - 1 ? nth : 0];
        if (found === undefined) throw new Error(`The list has no ${name}.`);
        found.click();
    });
}

const dialogOf = (element: HTMLElement): HTMLElement => {
    const found = element.querySelector<HTMLElement>('.ex-popover .ex-sheet-rule');
    if (found === null) throw new Error('No rule dialog stands.');
    return found;
};
/** The control named `name`: by the label around it, or by the name it has itself, the `nth` of them. */
function control(element: HTMLElement, name: string, nth = 0): HTMLInputElement | HTMLSelectElement {
    const all = [...dialogOf(element).querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')];
    const found = all.filter(each => each.getAttribute('aria-label') === name || (!each.hasAttribute('aria-label') && each.closest('label')?.firstChild?.textContent === name)
        || (each instanceof HTMLInputElement && each.type === 'checkbox' && each.closest('label')?.textContent === name))[nth];
    if (found === undefined) throw new Error(`The dialog has no ${name}.`);
    return found;
}
function type(element: HTMLElement, name: string, text: string): void {
    const field = control(element, name);
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
}
function pick(element: HTMLElement, name: string, words: string, nth = 0): void {
    const field = control(element, name, nth);
    if (!(field instanceof HTMLSelectElement)) throw new Error(`${name} is no list.`);
    field.selectedIndex = [...field.options].findIndex(option => option.textContent === words);
    field.dispatchEvent(new Event('change', { bubbles: true }));
}
function tick(element: HTMLElement, name: string, on: boolean): void {
    const field = control(element, name);
    if (!(field instanceof HTMLInputElement)) throw new Error(`${name} is no tick.`);
    field.checked = on;
    field.dispatchEvent(new Event('change', { bubbles: true }));
}
function press(element: HTMLElement, words: string): void {
    const found = [...element.querySelectorAll<HTMLButtonElement>('.ex-popover button')].find(each => each.textContent === words);
    if (found === undefined) throw new Error(`The popover has no ${words} button.`);
    found.click();
}
/** The condition of the Sheet's first rule. */
const firstOf = (sheet: SheetHandle): FormatCondition | undefined => sheet.workbook.shown.conditionalFormats[0]?.condition;

const lights = new IconSet({ set: '3TrafficLights1' });

describe('what a Data Bar and an Icon Set paint (ADR-0772 section 4)', () => {
    it('SH-125: a bar is drawn behind each number from its axis, and every bar of the rule follows an edit of one', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf([-50, 50, 100, 25, 0], over({ kind: 'dataBar', bar: new DataBar({ colour: rgb(0x638EC6) }) })) });
        expect(barsOf(element)).toEqual(['0-33 left', '33-67 right', '33-100 right', '33-50 right', '']);
        expect(cellAt(element, 4).querySelector('.ex-cell-bar-axis')).not.toBeNull();
        sheet.do(SheetEdit.enter(new CellAddress(2, 0), '150'));
        await vi.waitFor(() => { expect(barsOf(element)).toEqual(['0-25 left', '25-50 right', '25-100 right', '25-38 right', '']); });
    });

    it('SH-125: an icon is told with the number in the Sheet\'s words, which a change of language changes', async () => {
        const opened = workbookOf([1, 2, 3, 4, 5], over({ kind: 'iconSet', icons: lights }));
        const { element, sheet } = await sheetOf({ document: opened });
        expect(told(element)).toEqual(['1, red circle', '2, red circle', '3, yellow circle', '4, green circle', '5, green circle']);
        expect(cellAt(element, 0).querySelector('svg.ex-cell-icon')).not.toBeNull();
        sheet.update({ document: opened, japanese: true });
        await vi.waitFor(() => { expect(told(element)[0]).toBe('1, 赤の丸'); });
    });

    it('SH-125: a number shown by its icon alone paints no text, is told as before, and comes back with the number', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf([1, 2, 3, 4, 5], over({ kind: 'iconSet', icons: lights.with({ showsValue: false }) })) });
        expect(cellAt(element, 0).textContent).toBe('');
        expect(told(element)[0]).toBe('1, red circle');
        sheet.do(SheetEdit.clearConditionalFormats());
        await vi.waitFor(() => { expect(cellAt(element, 0).textContent).toBe('1'); });
        expect(sheet.undo()).toBe(true);
        await vi.waitFor(() => { expect(cellAt(element, 0).textContent).toBe(''); });
    });
});

describe('the Data Bars and Icon Sets lists (ADR-0772 section 5)', () => {
    it('SH-125: Excel\'s twelve bars stand under two headings, and one chosen is set over the Selection as one step', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf([1, 2, 3, 4, 5]) });
        select(sheet);
        choose(element, ['Data Bars']);
        const groups = [...element.querySelectorAll('.ex-popover [role="group"]')];
        expect(groups.map(group => [group.getAttribute('aria-label'), group.querySelectorAll('[role="menuitemradio"]').length])).toEqual([['Gradient Fill', 6], ['Solid Fill', 6]]);
        key('Escape');
        choose(element, ['Data Bars', 'Green Data Bar'], 1);
        const green = new DataBar({ colour: rgb(0x63C384), gradient: false, negativeColour: rgb(0xFF0000) });
        const condition = firstOf(sheet);
        expect(condition?.kind === 'dataBar' && condition.bar.equals(green)).toBe(true);
        expect(sheet.undo()).toBe(true);
        expect(firstOf(sheet)).toBeUndefined();
    });

    it('SH-125: the twenty icon sets stand under Excel\'s four headings, each once, and one chosen has Excel\'s steps', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf([1, 2, 3, 4, 5]) });
        expect(iconSetGroups.flatMap(([, sets]) => sets).toSorted()).toEqual([...iconSetNames].toSorted());
        select(sheet);
        choose(element, ['Icon Sets']);
        expect([...element.querySelectorAll('.ex-popover [role="group"]')].map(group => group.getAttribute('aria-label'))).toEqual(['Directional', 'Shapes', 'Indicators', 'Ratings']);
        expect(choices(element)).toHaveLength(21);
        key('Escape');
        choose(element, ['Icon Sets', '5 Boxes']);
        const condition = firstOf(sheet);
        expect(condition?.kind === 'iconSet' && condition.icons.equals(new IconSet({
            set: '5Boxes', steps: [20, 40, 60, 80].map(value => ({ at: 'percent', value })),
        }))).toBe(true);
    });

    it('SH-125: every icon has a drawing and a name of its own in both languages', () => {
        const names = everyIcon.map(iconName);
        for (const words of [sheetWords(), new SheetWords({ japanese: true })]) expect(new Set(names.map(name => words.iconName(name))).size).toBe(names.length);
        // Every icon of every set is one of those offered in exchange.
        for (const set of iconSetNames) for (const icon of iconsOf(set)) expect(names).toContain(iconName(icon));
    });
});

describe('the rule dialog over a Data Bar and an Icon Set (ADR-0772 section 5)', () => {
    it('SH-125: the dialog writes every part of a Data Bar', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf([1, 2, 3, 4, 5]) });
        select(sheet);
        choose(element, ['Data Bars', 'More Rules…']);
        // An automatic end takes no value, and a bar with no outline none on a negative number.
        expect(control(element, 'Minimum Value').disabled).toBe(true);
        expect(control(element, 'Own border colour').disabled).toBe(true);
        pick(element, 'Minimum Type', 'Percent');
        type(element, 'Minimum Value', '10');
        pick(element, 'Maximum Type', 'Formula');
        type(element, 'Maximum Value', '=$C$1*2');
        tick(element, 'Show Bar Only', true);
        pick(element, 'Fill', 'Gradient Fill');
        type(element, 'Fill Colour', '#00ff00');
        type(element, 'Border Colour', '#0000ff');
        tick(element, 'Own fill colour', false);
        tick(element, 'Own border colour', true);
        pick(element, 'Axis', 'Cell midpoint');
        type(element, 'Axis Colour', '#123456');
        pick(element, 'Bar direction', 'Right-to-Left');
        press(element, 'OK');
        const condition = firstOf(sheet);
        expect(condition?.kind === 'dataBar' && condition.bar.equals(new DataBar({
            min: { at: 'percent', value: 10 }, max: { at: 'formula', formula: '=$C$1*2' }, showsValue: false, gradient: true, colour: rgb(0x00FF00), borderColour: rgb(0x0000FF),
            negativeBorderColour: rgb(0xFF0000), axis: 'middle', axisColour: rgb(0x123456), direction: 'rightToLeft',
        }))).toBe(true);
    });

    it('SH-125: the dialog refuses an end and a step that are no number, says which, and stays', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf([1, 2, 3, 4, 5]) });
        select(sheet);
        choose(element, ['Data Bars', 'More Rules…']);
        const refusal = (): string | null | undefined => dialogOf(element).querySelector('.ex-sheet-rule-refusal')?.textContent;
        pick(element, 'Maximum Type', 'Percent');
        type(element, 'Maximum Value', '101');
        press(element, 'OK');
        expect(refusal()).toBe('Maximum takes a number from 0 to 100.');
        expect(document.activeElement).toBe(control(element, 'Maximum Value'));
        pick(element, 'Rule type', 'Format all cells with Icon Sets');
        type(element, 'green circle Value', 'high');
        press(element, 'OK');
        expect(refusal()).toBe('green circle takes a number.');
        expect(document.activeElement).toBe(control(element, 'green circle Value'));
        expect(firstOf(sheet)).toBeUndefined();
    });

    it('SH-125: the dialog reverses an Icon Set, exchanges one icon and takes one away, and a set chosen puts its own back', async () => {
        const { element, sheet } = await sheetOf({ document: workbookOf([1, 2, 3, 4, 5]) });
        select(sheet);
        choose(element, ['Icon Sets', 'More Rules…']);
        press(element, 'Reverse Icon Order');
        expect(control(element, 'Icon style').value).toBe('3TrafficLights1');
        pick(element, 'yellow circle Comparison', '>');
        type(element, 'yellow circle Value', '40');
        press(element, 'OK');
        const steps = [{ at: 'percent', value: 40, orEqual: false }, { at: 'percent', value: 67 }] as const;
        const condition = firstOf(sheet);
        expect(condition?.kind === 'iconSet' && condition.icons.equals(lights.with({ reversed: true, steps }))).toBe(true);

        // Back in the same dialog, from the Rules Manager: the highest numbers' icon exchanged, and the next taken away.
        choose(element, ['Manage Rules…']);
        press(element, 'Edit Rule…');
        pick(element, 'Icon', 'gold star', 0);
        pick(element, 'Icon', 'No Cell Icon', 1);
        expect(control(element, 'Icon style').value).toBe('custom');
        tick(element, 'Show Icon Only', true);
        press(element, 'OK');
        press(element, 'OK');
        const exchanged = firstOf(sheet);
        expect(exchanged?.kind === 'iconSet' && exchanged.icons.equals(new IconSet({
            set: '3TrafficLights1', steps, showsValue: false, icons: [{ set: '3TrafficLights1', index: 2 }, undefined, { set: '3Stars', index: 2 }],
        }))).toBe(true);

        choose(element, ['Manage Rules…']);
        press(element, 'Edit Rule…');
        pick(element, 'Icon style', '3 Flags');
        press(element, 'OK');
        press(element, 'OK');
        const flags = firstOf(sheet);
        expect(flags?.kind === 'iconSet' && flags.icons.equals(new IconSet({ set: '3Flags', steps, showsValue: false }))).toBe(true);
    });

    it('SH-125: every Data Bar and Icon Set opens in the dialog and comes back the same, the lengths a file gave with it', () => {
        const german = Culture.of('de-DE');
        const conditions: FormatCondition[] = [
            { kind: 'dataBar', bar: new DataBar({ colour: rgb(1) }) },
            { kind: 'dataBar', bar: new DataBar({ colour: rgb(1), min: { at: 'min' }, max: { at: 'max' }, axis: 'none', minLength: 10, maxLength: 90 }) },
            { kind: 'dataBar', bar: new DataBar({
                colour: rgb(1), gradient: false, borderColour: rgb(2), negativeColour: rgb(3), negativeBorderColour: rgb(4), min: { at: 'number', value: -1.5 }, max: { at: 'percentile', value: 90 },
                axis: 'middle', axisColour: rgb(5), direction: 'leftToRight', showsValue: false,
            }) },
            { kind: 'iconSet', icons: new IconSet({ set: '4RedToBlack', reversed: true, showsValue: false, steps: [{ at: 'number', value: 1.5 }, { at: 'percentile', value: 50, orEqual: false }, { at: 'formula', formula: '=$B$1' }] }) },
            { kind: 'iconSet', icons: new IconSet({ set: '3Arrows', icons: [undefined, { set: '5Boxes', index: 4 }, { set: '5Arrows', index: 4 }] }) },
        ];
        for (const condition of conditions) {
            const rule = over(condition);
            const taken = SheetRuleDraft.from(rule, german).take(sheetWords());
            expect('rule' in taken && taken.rule.equals(rule), JSON.stringify(condition)).toBe(true);
        }
    });
});
