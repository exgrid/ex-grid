// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a cell's typeface and size (ADR-0875) as the Sheet paints them, fits its rows to them and
// offers them: Format Cells' Font tab and the Sheet Toolbar's items. What the engine records, steps and undoes is the shared
// cases' (tests/cases/sheet/cell-fonts.json).
// Every glyph is half the em wide, 7px at the Sheet's 14, which its Normal Font, 11 points, is painted at.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CellAddress, CellFormatChange, CellRange, Culture, NormalFont, NumberFormat, SheetEdit, Workbook, WorkbookDocument,
    type CellFormatChangeParts, type Sheet,
} from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';
import { fontSizeTyped, offeredFontNames } from '../src/font-choices';
import { FormatCellsDraft, SheetWords } from '../src/index';
import { SheetFonts } from '../src/sheet-fonts';
import { widensAsAHomeTabButtonDoes, widensAsAKeyDoes, widensAsFormatCellsOkDoes } from '../src/sheet-widening';
import { fontsLikeABrowser } from './fonts-like-a-browser';

const mounted: SheetHandle[] = [];
let browser: ReturnType<typeof fontsLikeABrowser>;
// What a glyph is laid out at, in ems: half, until a test has a face of another width arrive.
let share: number;

beforeEach(() => {
    share = 0.5;
    browser = fontsLikeABrowser((text, sizePx) => Array.from(text).length * sizePx * share);
});
afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
    browser.restore();
});

const at = (address: string): CellAddress => CellAddress.parse(address);
const font = (range: string, change: CellFormatChangeParts): SheetEdit => SheetEdit.setCellFormat([CellRange.parse(range)], new CellFormatChange(change));
const enter = (address: string, text: string): SheetEdit => SheetEdit.enter(at(address), text);

function workbookOf(edits: readonly SheetEdit[], culture = 'en-US'): Workbook {
    const workbook = new Workbook(Culture.of(culture));
    for (const edit of edits) workbook.do('Sheet1', edit);
    return workbook;
}

async function sheetOf(edits: readonly SheetEdit[], options: SheetOptions = {}): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle }> {
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, { viewportWidth: 600, viewportHeight: 500, document: workbookOf(edits).toDocument(), ...options });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    return { element, sheet };
}

const rowAt = (element: HTMLElement, row: number): HTMLElement => {
    const found = [...element.querySelectorAll<HTMLElement>('.ex-viewport > .ex-rows > .ex-row')][row];
    if (found === undefined) throw new Error(`No row is painted at ${String(row)}.`);
    return found;
};
const heights = (element: HTMLElement, count: number): string[] => Array.from({ length: count }, (_, row) => rowAt(element, row).style.height);
/** The font of its own a cell is painted in, as the rule of its class says it before what its text is read under; '' for one
 * in the Sheet's own. */
function faceAt(element: HTMLElement, row: number, column: number): string {
    const face = [...rowAt(element, row).querySelector(`[aria-colindex="${String(column + 1)}"]`)?.classList ?? []].find(name => name.startsWith('ex-face-')); // oxlint-disable-line ex-grid/no-stand-in-default -- a cell not painted has no class, and reads as one in the Sheet's own font, which the expectation names
    if (face === undefined) return '';
    const rule = document.adoptedStyleSheets.flatMap(sheet => [...sheet.cssRules].map(each => each.cssText)).find(text => text.startsWith(`.ex-cell.${face} `));
    return String(/\{ (.*?;) font-stretch: normal; .*\}/u.exec(String(rule))?.[1]);
}
const sizeOf = (sheet: SheetHandle, address: string): number | undefined => sheet.workbook.shown.getCellFormat(at(address)).font.size;
const nameOf = (sheet: SheetHandle, address: string): string | undefined => sheet.workbook.shown.getCellFormat(at(address)).font.name;
const widthOf = (element: HTMLElement, column: number): string | undefined => element.querySelectorAll<HTMLElement>('.ex-header-cell')[column]?.style.width;

/** The first cell takes the Focus, by a press. */
function press(element: HTMLElement): void {
    const width = /width: ([\d.]+)px/u.exec(String(element.querySelector('.ex-row-heading')?.getAttribute('style')))?.[1];
    const viewport = element.querySelector<HTMLElement>('.ex-viewport');
    if (width === undefined || viewport === null) throw new Error('The grid stands with its Row Headings.');
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
        Object.defineProperty(event, 'offsetX', { value: Number(width) + 20 });
        Object.defineProperty(event, 'offsetY', { value: 5 });
        viewport.dispatchEvent(event);
        if (type === 'mousedown' && !event.defaultPrevented) element.querySelector<HTMLElement>('.ex-scroller')?.focus();
    }
}
function key(name: string, init: KeyboardEventInit = {}): void {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

function item(element: HTMLElement, name: string): HTMLButtonElement {
    const found = [...element.querySelectorAll<HTMLButtonElement>('button.ex-sheet-toolbar-item')].find(each => each.getAttribute('aria-label') === name);
    if (found === undefined) throw new Error(`No Toolbar Item is named ${name}.`);
    return found;
}
const choices = (element: HTMLElement): HTMLElement[] => [...element.querySelectorAll<HTMLElement>('.ex-sheet-choice')];
function chooseFrom(element: HTMLElement, menu: string, choice: string): void {
    item(element, menu).click();
    const found = choices(element).find(each => each.textContent === choice);
    if (found === undefined) throw new Error(`${menu} does not list ${choice}.`);
    found.click();
}
const fontItems: SheetOptions = { showToolbar: true, toolbar: [{ label: 'Font', items: ['fontName', 'fontSize', 'increaseFontSize', 'decreaseFontSize'] }] };

function fontTab(element: HTMLElement): { readonly form: HTMLFormElement; readonly name: HTMLInputElement; readonly size: HTMLInputElement } {
    key('1', { ctrlKey: true });
    const form = element.querySelector<HTMLFormElement>('.ex-popover-consumer form.ex-format-cells');
    if (form === null) throw new Error('Format Cells is not open.');
    [...form.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(tab => tab.textContent === 'Font')?.click();
    const [name, size] = ['Font', 'Size'].map(label => form.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`));
    if (name === null || name === undefined || size === null || size === undefined) throw new Error('The Font tab has no Font box or no Size box.');
    return { form, name, size };
}
function typeInto(field: HTMLInputElement, text: string): void {
    field.focus();
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
}
const draftOver = (sheet: Sheet, range: string, names?: readonly string[]): FormatCellsDraft =>
    FormatCellsDraft.open(sheet, CellRange.parse(range).first, [CellRange.parse(range)], names);
const submit = (form: HTMLFormElement): void => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); };

describe('a cell\'s font as the Sheet paints it (ADR-0875 sections 2 and 3)', () => {
    it('ADR-0875: a size is painted in proportion to the Normal Font\'s, a typeface before the Sheet\'s own, and the Normal Font as the Sheet\'s own', async () => {
        const { element } = await sheetOf([
            enter('A1', 'x'), enter('B1', 'x'), enter('C1', 'x'), enter('D1', 'x'),
            font('B1', { fontSize: 22 }), font('C1', { fontName: 'Georgia' }), font('D1', { fontName: 'calibri', fontSize: 11 }),
        ], { font: { sizePx: 14, family: 'Segoe UI, sans-serif' } });
        expect([0, 1, 2, 3].map(column => faceAt(element, 0, column))).toEqual(['', 'font-size: 28px;', 'font-family: Georgia, "Segoe UI", sans-serif;', '']);
    });

    it('ADR-0875: a name CSS cannot hold in quotes is kept, and painted in the Sheet\'s font', () => {
        expect.hasAssertions();
        const workbook = workbookOf([font('A1', { fontName: 'a"; color: red' }), font('B1', { fontName: '游ゴシック' })]);
        const fonts = new SheetFonts({ document, font: { sizePx: 14, family: 'Arial' } });
        const of = (address: string): unknown => fonts.of(workbook.shown.getCellFormat(at(address)).font, workbook.normalFont);
        expect(of('A1')).toBeUndefined();
        expect(of('B1')).toEqual({ family: '"游ゴシック", Arial' });
        expect(of('B1')).toBe(of('B1'));
    });

    it('ADR-0875: a row grows to the largest font it holds, empty cells formatted themselves among them, and shrinks back with an undo', async () => {
        const { element, sheet } = await sheetOf([
            enter('A1', 'x'), font('A1', { fontSize: 22 }), font('B2', { fontSize: 33 }), enter('A3', 'x'), font('A3', { fontSize: 6 }),
            enter('A5', 'x'), font('A5', { fontSize: 44 }), SheetEdit.setRowHeight(CellRange.parse('5:5'), 30),
        ]);
        const [first, second, third, fourth, fifth] = heights(element, 5);
        expect(Number.parseFloat(String(first))).toBeGreaterThan(28);
        expect(Number.parseFloat(String(second))).toBeGreaterThan(Number.parseFloat(String(first)));
        // A smaller font leaves its row as it is, and a height set by hand is kept whatever stands in it.
        expect([third, fourth, fifth]).toEqual(['', '', '40px']);
        sheet.do('Sheet1', font('A1', { fontSize: 11 }));
        await vi.waitFor(() => { expect(heights(element, 1)).toEqual(['']); });
        sheet.undo();
        await vi.waitFor(() => { expect(heights(element, 1)).toEqual([first]); });
    });

    it('ADR-0875: a whole column\'s font grows the rows that hold something in it, and no other', async () => {
        const { element } = await sheetOf([enter('B2', 'x'), enter('A3', 'x'), font('B:B', { fontSize: 22 })]);
        const [first, second, third] = heights(element, 3);
        expect([first, third]).toEqual(['', '']);
        expect(Number.parseFloat(String(second))).toBeGreaterThan(28);
    });

    it('ADR-0875: a workbook in another Normal Font is painted at the Sheet\'s own size, and its sizes in proportion to it', async () => {
        const { sheets } = workbookOf([enter('A1', 'x'), enter('B1', 'x'), font('B1', { fontSize: 20 })]).toDocument();
        const document = WorkbookDocument.of(Culture.of('en-US'), 'Sheet1', sheets, [], new NormalFont('Arial', 10));
        const { element } = await sheetOf([], { document });
        expect([faceAt(element, 0, 0), faceAt(element, 0, 1)]).toEqual(['', 'font-size: 28px;']);
    });
});

describe('a column a larger font no longer fits (ADR-0875 section 5)', () => {
    it('ADR-0875, ADR-0071: a typeface and a size widen where Underline does', () => {
        expect.hasAssertions();
        for (const change of [{ fontName: 'Arial' }, { fontSize: 20 }, { fontSizeBy: 1 }].map(parts => new CellFormatChange(parts))) {
            expect([widensAsAKeyDoes(change), widensAsAHomeTabButtonDoes(change), widensAsFormatCellsOkDoes(change)]).toEqual([true, true, true]);
        }
    });

    it('ADR-0875: a number too wide in its new size widens its column to that size, and a column the user sized is left', async () => {
        const { element, sheet } = await sheetOf([
            enter('A1', '1234567.5'), font('A1', { numberFormat: NumberFormat.parse('0.00') }),
        ], fontItems);
        press(element);
        const before = Number.parseFloat(String(widthOf(element, 0)));
        chooseFrom(element, 'Font Size', '20');
        await vi.waitFor(() => { expect(Number.parseFloat(String(widthOf(element, 0)))).toBeGreaterThan(before); });
        // Ten characters at half of 14 × 20 ÷ 11.
        expect(Number.parseFloat(String(widthOf(element, 0)))).toBeGreaterThan(127);
        sheet.do('Sheet1', SheetEdit.setColumnWidth(CellRange.parse('A:A'), 5));
        await vi.waitFor(() => { expect(Number.parseFloat(String(widthOf(element, 0)))).toBeLessThan(before); });
        const narrow = widthOf(element, 0);
        chooseFrom(element, 'Font Size', '28');
        await vi.waitFor(() => { expect(sizeOf(sheet, 'A1')).toBe(28); });
        expect(widthOf(element, 0)).toBe(narrow);
    });
});

describe('a web font that arrives late (ADR-0875 section 3)', () => {
    // Ten digits in a face not loaded yet, laid out at half the em, 7px each, until it arrives, and at 1.2 ems, 16.8px, from then on.
    // A name of its own for each test: a face read once stays read in the document they share (ADR-0630).
    let face: string;
    let faces = 0;
    beforeEach(() => { face = `Late Face ${String(++faces)}`; });
    const chosen = async (options: SheetOptions = {}): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle; readonly px: () => number }> => {
        const shown = await sheetOf([enter('A1', '1234567890'), font('A1', { numberFormat: NumberFormat.parse('0') })], { ...fontItems, fontNames: [face], ...options });
        browser.late.add(face);
        press(shown.element);
        chooseFrom(shown.element, 'Font', face);
        return { ...shown, px: () => Number.parseFloat(String(widthOf(shown.element, 0))) };
    };
    const arrives = (): void => {
        share = 1.2;
        browser.arrives(face);
    };

    it('ADR-0875 section 3, principle 6: widens the column again for the number, in the one step that set the font, and the document is told', async () => {
        const told: WorkbookDocument[] = [];
        const { sheet, px } = await chosen({ onWorkbookChanged: document => { told.push(document); } });
        const [before, heard] = [px(), told.length];
        expect(before).toBeLessThan(100);

        arrives();

        await vi.waitFor(() => { expect(px()).toBeGreaterThanOrEqual(168); });
        const after = px();
        expect(told).toHaveLength(heard + 1);
        expect(told.at(-1)?.toJson()).toBe(sheet.workbook.toDocument().toJson());
        expect(sheet.undo()).toBe(true);
        await vi.waitFor(() => { expect([nameOf(sheet, 'A1'), px()]).toEqual([undefined, before]); });
        expect(sheet.canUndo).toBe(false);
        expect(sheet.redo()).toBe(true);
        await vi.waitFor(() => { expect([nameOf(sheet, 'A1'), px()]).toEqual([face, after]); });
        // It is judged once: the faces are the grid's own to hear from here.
        browser.arrives(face);
        expect(told).toHaveLength(heard + 3);
    });

    it('ADR-0875 section 3: one undone while the face loads is widened when it is done again', async () => {
        const { sheet, px } = await chosen();
        sheet.undo();
        const standard = px();
        arrives();
        await vi.waitFor(() => { expect(px()).toBe(standard); });
        sheet.redo();
        await vi.waitFor(() => { expect(px()).toBeGreaterThanOrEqual(168); });
        sheet.undo();
        await vi.waitFor(() => { expect(px()).toBe(standard); });
    });

    it('ADR-0875 section 3: an undo of a later operation leaves the column as wide as the one before it needs', async () => {
        const { element, sheet, px } = await chosen();
        sheet.do('Sheet1', enter('A2', '12345678901234'));
        sheet.do('Sheet1', font('A2', { numberFormat: NumberFormat.parse('0') }));
        key('ArrowDown');
        chooseFrom(element, 'Font', face);
        const before = px();
        arrives();
        await vi.waitFor(() => { expect(px()).toBeGreaterThan(before); });
        const both = px();

        sheet.undo();
        await vi.waitFor(() => { expect([nameOf(sheet, 'A2'), px() < both]).toEqual([undefined, true]); });
        expect(px()).toBeGreaterThanOrEqual(168);
        sheet.redo();
        await vi.waitFor(() => { expect(px()).toBe(both); });
        while (sheet.canUndo) sheet.undo();
        expect([nameOf(sheet, 'A1'), sheet.workbook.shown.getColumnWidth(0)]).toEqual([undefined, undefined]);
    });

    it('ADR-0875 section 3: leaves a column the user has sized since, one of a Protected Sheet, and one whose cells have moved', async () => {
        const sized = await chosen();
        sized.sheet.do('Sheet1', SheetEdit.setColumnWidth(CellRange.parse('A:A'), 5));
        const guarded = await chosen();
        guarded.sheet.protectSheet();
        const moved = await chosen();
        moved.sheet.do('Sheet1', SheetEdit.insertColumns(0, 1));
        const all = [sized, guarded, moved];
        await vi.waitFor(() => { expect(sized.px()).toBeLessThan(guarded.px()); });
        const before = all.map(({ px }) => px());

        arrives();

        await vi.waitFor(() => { expect(all.map(({ px }) => px())).toEqual(before); });
        expect(moved.sheet.workbook.shown.getColumnWidth(1)).toBeUndefined();
        // Once the cells are back where they were, it is widened.
        moved.sheet.undo();
        await vi.waitFor(() => { expect(moved.px()).toBeGreaterThanOrEqual(168); });
    });

    it('ADR-0875 section 3, ADR-0800: a Board\'s fitting is done again, no step to undo and nothing told', async () => {
        browser.late.add(face);
        const told: WorkbookDocument[] = [];
        const { sheet } = await sheetOf([enter('A1', 'Rates and credit'), font('A1', { fontName: face })], { onWorkbookChanged: document => { told.push(document); } });
        sheet.fitColumns();
        const width = (): number | undefined => sheet.workbook.shown.getColumnWidth(0)?.width;
        const before = Number(width());
        arrives();
        expect(width()).toBeGreaterThan(before * 2);
        expect([sheet.canUndo, told.length]).toEqual([false, 0]);
    });

    it('ADR-0875 section 3, ADR-0018: hears the face while it is owed, and no longer than the Sheet stands', async () => {
        const settled = await sheetOf([enter('A1', '1')], fontItems);
        const none = browser.listeners();
        const { sheet } = await chosen();
        const waiting = browser.listeners();
        arrives();
        expect(browser.listeners()).toBeLessThan(waiting);
        browser.late.add(face);
        sheet.do('Sheet1', enter('B1', '1'));
        sheet.destroy();
        expect(browser.listeners()).toBe(none);
        settled.sheet.destroy();
        expect(browser.listeners()).toBe(0);
    });
});

describe('Format Cells\' Font and Size (ADR-0875 section 5)', () => {
    const words = SheetWords.english;

    it('ADR-0875: opens on the Focus cell\'s, empty where it differs, and sets neither until one is touched', () => {
        expect.hasAssertions();
        const sheet = workbookOf([font('A2', { fontName: 'Georgia', fontSize: 10.5 })]).shown;
        const shown = (range: string): unknown[] => {
            const draft = draftOver(sheet, range);
            return [draft.fontNameText(words), draft.fontSizeText, draft.fontName, draft.fontSize, draft.isNormalFont, draft.change.isEmpty];
        };
        expect(shown('A1')).toEqual(['Normal (Calibri)', '11', 'Calibri', 11, true, true]);
        expect(shown('A2')).toEqual(['Georgia', '10.5', 'Georgia', 10.5, false, true]);
        expect(shown('A1:A2')).toEqual(['', '', undefined, undefined, false, true]);
        expect(draftOver(workbookOf([font('A1', { fontSize: 10.5 })], 'de-DE').shown, 'A1').fontSizeText).toBe('10,5');
    });

    it('ADR-0875: a size typed is set at the nearest half point, and one that is none, or a name too long, is refused by name', () => {
        expect.hasAssertions();
        const draft = draftOver(workbookOf([]).shown, 'A1');
        const sized = (text: string): unknown[] => {
            draft.setFontSizeText(text);
            return [draft.fontSizeText, draft.change.fontSize, draft.refusal?.kind];
        };
        expect(sized('10.3')).toEqual(['10.3', 10.5, undefined]);
        expect(sized(' １２ ')).toEqual([' １２ ', 12, undefined]);
        for (const none of ['0', '410', 'big', '-3', '1e2', '12pt']) expect(sized(none)).toEqual([none, undefined, 'notAFontSize']);
        expect(words.formatCellsRefusal({ kind: 'notAFontSize', text: ' big ' })).toBe("'big' is not a font size. Type a number of points from 1 to 409.");
        // Emptied, the box sets nothing, as in Excel.
        expect(sized('')).toEqual(['', undefined, undefined]);
        draft.setFontNameText('x'.repeat(32), words);
        expect([draft.refusal?.kind, draft.change.fontName]).toEqual(['notAFontName', undefined]);
        draft.setFontNameText(' Yu Mincho ', words);
        expect([draft.refusal, draft.change.fontName]).toEqual([undefined, 'Yu Mincho']);
        // The Normal Font by the words it is listed under, whatever language they are in.
        draft.setFontNameText('標準 (calibri)', new SheetWords({ japanese: true }));
        expect(draft.change.fontName).toBe('Calibri');
    });

    it('ADR-0875: under a culture that writes a comma before decimals, both it and a full stop are read', () => {
        expect.hasAssertions();
        const german = Culture.of('de-DE');
        expect([fontSizeTyped('10,5', german), fontSizeTyped('10.5', german), fontSizeTyped('10,5', Culture.of('en-US'))]).toEqual([10.5, 10.5, undefined]);
    });

    it('ADR-0875: Normal font sets the typeface and the size back too, over a row\'s own', () => {
        expect.hasAssertions();
        const workbook = workbookOf([font('1:1', { fontName: 'Georgia', fontSize: 20 })]);
        const draft = draftOver(workbook.shown, 'A1');
        draft.setFontSizeText('no size');
        draft.setNormalFont();
        expect([draft.isNormalFont, draft.refusal, draft.fontNameText(words), draft.fontSizeText]).toEqual([true, undefined, 'Normal (Calibri)', '11']);
        workbook.do('Sheet1', SheetEdit.setCellFormat([CellRange.parse('A1')], draft.change));
        const { font: cell } = workbook.shown.getCellFormat(at('A1'));
        expect([cell.name, cell.size]).toEqual([undefined, undefined]);
    });

    it('ADR-0875: lists the Normal Font, the names the Workbook uses on any Sheet and a short list, or the Consumer\'s own', () => {
        expect.hasAssertions();
        const workbook = workbookOf([font('A1', { fontName: 'Futura' }), font('B:B', { fontName: 'arial' })]);
        const names = draftOver(workbook.shown, 'A1').fontNames(words);
        expect(names.slice(0, 4)).toEqual(['Normal (Calibri)', 'arial', 'Futura', 'Cambria']);
        expect(names.filter(name => name.toLowerCase() === 'arial')).toHaveLength(1);
        expect(draftOver(workbook.shown, 'A1', ['Inter', 'Calibri', 'inter']).fontNames(words)).toEqual(['Normal (Calibri)', 'Inter']);
        const japanese = workbookOf([], 'ja-JP');
        expect(offeredFontNames(japanese, japanese.shown.culture, undefined).slice(0, 2)).toEqual(['游ゴシック', '游明朝']);
    });

    it('ADR-0875: the Font tab\'s boxes take what is typed or what their list has, and OK sets both as one step', async () => {
        const { element, sheet } = await sheetOf([enter('A1', 'Title')]);
        press(element);
        const first = fontTab(element);
        expect([first.name.value, first.size.value]).toEqual(['Normal (Calibri)', '11']);
        const lists = [...first.form.querySelectorAll<HTMLSelectElement>('select[aria-label]')];
        expect(lists.map(list => [list.getAttribute('aria-label'), list.value])).toEqual([['Fonts', 'Normal (Calibri)'], ['Sizes', '11']]);
        const sizes = lists[1];
        if (sizes === undefined) throw new Error('The sizes are listed.');
        sizes.value = '24';
        sizes.dispatchEvent(new Event('change', { bubbles: true }));
        expect(first.size.value).toBe('24');
        typeInto(first.name, 'Georgia');
        expect(lists[0]?.value).toBe('Georgia');
        submit(first.form);
        expect([nameOf(sheet, 'A1'), sizeOf(sheet, 'A1')]).toEqual(['Georgia', 24]);
        sheet.undo();
        expect([nameOf(sheet, 'A1'), sizeOf(sheet, 'A1')]).toEqual([undefined, undefined]);

        press(element);
        const second = fontTab(element);
        typeInto(second.size, '500');
        const said = document.getElementById(String(second.size.getAttribute('aria-describedby')));
        expect(said?.textContent).toBe("'500' is not a font size. Type a number of points from 1 to 409.");
        submit(second.form);
        expect(second.form.isConnected).toBe(true);
        typeInto(second.size, '12');
        submit(second.form);
        expect([second.form.isConnected, sizeOf(sheet, 'A1')]).toEqual([false, 12]);
    });
});

describe('the Sheet Toolbar\'s font items (ADR-0875 section 5)', () => {
    it('ADR-0875, ADR-0100: the menus show the Focus cell\'s, mark it in their lists and set what is chosen; the default row has none of them', async () => {
        const { element, sheet } = await sheetOf([enter('A1', 'Title'), font('A2', { fontName: 'Georgia', fontSize: 10.5 })], fontItems);
        press(element);
        const faces = (): (string | null)[] => ['Font', 'Font Size'].map(name => item(element, name).textContent);
        expect(faces()).toEqual(['Normal (Calibri)', '11']);
        item(element, 'Font').click();
        expect(choices(element).slice(0, 3).map(each => [each.textContent, each.getAttribute('aria-checked')]))
            .toEqual([['Normal (Calibri)', 'true'], ['Georgia', 'false'], ['Arial', 'false']]);
        choices(element)[2]?.click();
        chooseFrom(element, 'Font Size', '18');
        expect([nameOf(sheet, 'A1'), sizeOf(sheet, 'A1')]).toEqual(['Arial', 18]);
        expect(faces()).toEqual(['Arial', '18']);
        chooseFrom(element, 'Font', 'Normal (Calibri)');
        expect(nameOf(sheet, 'A1')).toBeUndefined();
        key('ArrowDown');
        await vi.waitFor(() => { expect(faces()).toEqual(['Georgia', '10.5']); });
        sheet.update({ viewportWidth: 600, viewportHeight: 500, showToolbar: true });
        expect(element.querySelector('.ex-sheet-toolbar')?.textContent).not.toContain('Calibri');
    });

    it('ADR-0875: Increase and Decrease Font Size step each cell from its own size, one undo step a press', async () => {
        const { element, sheet } = await sheetOf([enter('A1', 'a'), font('A2', { fontSize: 72 }), font('A3', { fontSize: 1 })], fontItems);
        press(element);
        key('ArrowDown', { shiftKey: true });
        key('ArrowDown', { shiftKey: true });
        const sizes = (): (number | undefined)[] => ['A1', 'A2', 'A3'].map(address => sizeOf(sheet, address));
        item(element, 'Increase Font Size').click();
        expect(sizes()).toEqual([12, 80, 2]);
        sheet.undo();
        expect(sizes()).toEqual([undefined, 72, 1]);
        item(element, 'Decrease Font Size').click();
        expect(sizes()).toEqual([10, 48, 1]);
    });

    it('ADR-0875: fontNames replaces the names listed, and one that is no name is refused before anything changes', async () => {
        const { element, sheet } = await sheetOf([enter('A1', 'a'), font('A2', { fontName: 'Georgia' })], { ...fontItems, fontNames: ['Inter', 'Noto Sans JP'] });
        press(element);
        item(element, 'Font').click();
        expect(choices(element).map(each => each.textContent)).toEqual(['Normal (Calibri)', 'Inter', 'Noto Sans JP']);
        const given = (fontNames: unknown): (() => void) => () => { sheet.update({ ...fontItems, viewportWidth: 600, viewportHeight: 500, fontNames: fontNames as string[] }); };
        expect(given('Inter')).toThrow(TypeError);
        expect(given([12])).toThrow(TypeError);
        expect(given(['x'.repeat(32)])).toThrow(/fontNames/u);
    });
});
