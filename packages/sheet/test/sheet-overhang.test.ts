// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): in a Sheet a text runs over the empty cells beside it, and is centred across a selection
// (ADR-0874). Where the text's box stands is the core's (its grid-overhang.test.ts); here, which cells the Sheet says hold
// something, and that a change to a cell beside a text moves it.
// Every glyph is half the em wide, 7px at the Sheet's 14: a default column of 99px holds eleven characters.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CellAddress, CellColour, CellFill, CellFormatChange, CellRange, Culture, NumberFormat, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';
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
const format = (range: string, change: ConstructorParameters<typeof CellFormatChange>[0]): SheetEdit => SheetEdit.setCellFormat([CellRange.parse(range)], new CellFormatChange(change));
/** 31 characters: a text over three default columns. */
const title = 'Quarterly revenue by desk, 2026';

function documentOf(entries: Readonly<Record<string, string>>, also: (workbook: Workbook) => void = () => undefined): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'));
    for (const [address, text] of Object.entries(entries)) workbook.do('Sheet1', SheetEdit.enter(at(address), text));
    also(workbook);
    return workbook.toDocument();
}

async function sheetOf(options: SheetOptions): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle }> {
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, { locale: 'en-US', viewportWidth: 900, viewportHeight: 300, ...options });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    return { element, sheet };
}

/** The columns a text runs over in row `row`, its own first where it stands first, as the grid's column headings name them. */
function reach(element: HTMLElement, row = 1): string {
    const names = [...element.querySelectorAll('.ex-header-cell')].map(cell => cell.textContent);
    const painted = [...element.querySelectorAll<HTMLElement>('.ex-viewport > .ex-rows > .ex-row')][row - 1];
    if (painted === undefined) throw new Error(`Row ${String(row)} is not painted.`);
    return [...painted.querySelectorAll<HTMLElement>('.ex-cell')].flatMap((cell, place) => (cell.querySelector('.ex-overhang') === null ? [] : [names[place]])).join('');
}
const boxAt = (element: HTMLElement, column: number): string[] => {
    const style = element.querySelector<HTMLElement>(`.ex-row [aria-colindex="${String(column + 1)}"] > .ex-overhang`)?.style;
    return style === undefined ? [] : [style.left, style.width, style.textAlign];
};

describe('A text over the empty cells beside it in a Sheet (ADR-0874)', () => {
    it('ADR-0874 §1 (SH-219): it runs on over cells that hold nothing, a Fill and Borders aside, and stops at an entry, moving as one is written and cleared', async () => {
        const { element, sheet } = await sheetOf({ document: documentOf({ A1: title }, workbook => { workbook.do('Sheet1', format('B1', { fill: CellFill.solid(CellColour.fromRgb(0xff_ff_00)), bold: true })); }) });
        expect(reach(element)).toBe('ABC');
        sheet.do(SheetEdit.enter(at('C1'), '7'));
        await vi.waitFor(() => { expect(reach(element)).toBe('AB'); });
        sheet.do(SheetEdit.enter(at('B1'), 'x'));
        await vi.waitFor(() => { expect(reach(element)).toBe(''); });
        sheet.do(SheetEdit.clear([CellRange.parse('B1:C1')]));
        await vi.waitFor(() => { expect(reach(element)).toBe('ABC'); });
    });

    it('ADR-0874 §1 (SH-219): a Formula that gives an empty text holds something, and an array\'s spill does', async () => {
        const { element } = await sheetOf({ document: documentOf({ A1: title, C1: '=""', A2: title, B2: '=SEQUENCE(1,2)', A3: title, D3: 'x' }) });
        expect([1, 2, 3].map(row => reach(element, row))).toEqual(['AB', '', 'ABC']);
    });

    it('ADR-0874 §1 (SH-219): an Error Value and a boolean stay in their cells', async () => {
        const { element } = await sheetOf({ document: documentOf({ A1: '=XLOOKUP(1,B9:B9,C9:C9)', A2: 'TRUE' }, workbook => { workbook.do('Sheet1', SheetEdit.setColumnWidth(CellRange.parse('A1'), 2)); }) });
        expect([1, 2].map(row => reach(element, row))).toEqual(['', '']);
    });

    it('ADR-0874 §1 (SH-219): a number never runs on, a wrapped text never does, and a cell with a filter button stops one', async () => {
        const { element } = await sheetOf({ document: documentOf({ A1: '=1/3*1E+300', A2: title, A3: title, D3: 'Desk', D4: 'FX', D5: 'Rates' }, workbook => {
            workbook.do('Sheet1', format('A1', { numberFormat: NumberFormat.parse('0.00') }));
            workbook.do('Sheet1', format('A2', { wrap: true }));
            workbook.setAutoFilter('Sheet1', CellRange.parse('B3:D5'));
        }) });
        expect([1, 2, 3].map(row => reach(element, row))).toEqual(['', '', '']);
    });

    it('ADR-0874 §1 (SH-219): a hidden column is passed over, whatever it holds', async () => {
        const { element, sheet } = await sheetOf({ document: documentOf({ A1: title, B1: 'hidden' }) });
        expect(reach(element)).toBe('');
        sheet.hideColumns(1, 1);
        await vi.waitFor(() => { expect(reach(element)).toBe('ACD'); });
    });

    it('ADR-0874 §4: a Sheet none of whose texts is too long for its cell reads no font', async () => {
        // A grid that has read its font hears it load (ADR-0630); the reading itself is the document's, once.
        const { sheet, element } = await sheetOf({ document: documentOf({ A1: 'short', B1: '12' }) });
        expect(browser.listeners()).toBe(0);
        sheet.do(SheetEdit.enter(at('A2'), title));
        await vi.waitFor(() => { expect(reach(element, 2)).toBe('ABC'); });
        expect(browser.listeners()).toBeGreaterThan(0);
    });
});

describe('Center Across Selection in a Sheet (ADR-0874)', () => {
    it('ADR-0874 §2 (SH-221): a cell is centred over itself and the empty cells after it aligned so, at the cell\'s, the row\'s or the column\'s word', async () => {
        const { element, sheet } = await sheetOf({ document: documentOf({ A1: 'Total', A2: '12', A3: 'Total' }, workbook => {
            workbook.do('Sheet1', format('A1:D1', { alignment: 'centerAcross' }));
            workbook.do('Sheet1', format('A2:C2', { alignment: 'centerAcross' }));
            workbook.do('Sheet1', format('A3', { alignment: 'centerAcross' }));
        }) });
        expect([1, 2, 3].map(row => reach(element, row))).toEqual(['ABCD', 'ABC', '']);
        // Four columns of 99px, 8px kept clear at each end.
        expect(boxAt(element, 0)).toEqual(['8px', '380px', 'center']);
        sheet.do(SheetEdit.enter(at('C1'), 'x'));
        // C1 is aligned so itself, and is centred over D1 after it, which is empty.
        await vi.waitFor(() => { expect([0, 2].map(column => boxAt(element, column))).toEqual([['8px', '182px', 'center'], ['8px', '182px', 'center']]); });
    });
});
