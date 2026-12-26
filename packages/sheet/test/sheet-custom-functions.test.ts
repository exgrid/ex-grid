// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): the functions an application declares, as ExSheet takes them (ADR-0843). What a call
// reads and answers is the engine's, tested there; here, that the options declare them and take them away, that they
// outlive a document opened, that a failure is told once the change is over, and that a name nobody can call is refused
// with the Sheet as it was.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CellAddress, CellColour, CellFill, CellRange, ConditionalFormat, ConditionalLook, Culture, SheetEdit, Workbook, type CustomFunction, type CustomFunctionFailure, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';

const mounted: SheetHandle[] = [];

afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
    vi.restoreAllMocks();
});

const twice: CustomFunction = {
    name: 'Desk.Twice', description: 'Returns twice a number.', arguments: [{ name: 'number', takes: 'number' }], calculate: call => call.number(0) * 2,
};
const failing: CustomFunction = {
    name: 'Desk.Fails', description: 'Throws.', arguments: [], calculate: () => { throw new Error('no curve today'); },
};

function documentOf(...typed: readonly string[]): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'));
    for (const [row, text] of typed.entries()) workbook.do('Sheet1', SheetEdit.enter(new CellAddress(row, 0), text));
    return workbook.toDocument();
}

function sheetOf(options: SheetOptions): SheetHandle {
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, { viewportWidth: 600, viewportHeight: 400, locale: 'en-US', ...options });
    mounted.push(sheet);
    return sheet;
}

const shown = (sheet: SheetHandle, address: string): string | undefined => {
    const { shown: on } = sheet.workbook;
    return on.getValue(CellAddress.parse(address))?.toString();
};

const rules = (formula: string): SheetEdit => SheetEdit.setConditionalFormats([ConditionalFormat.of([CellRange.parse('A1:A2')], { kind: 'formula', formula },
    { look: new ConditionalLook({ fill: CellFill.solid(CellColour.fromRgb(0xFF_C7_CE)) }) })]);
const painted = (): number => document.querySelectorAll('.ex-viewport .ex-fill-ffc7ce').length;

describe('ADR-0843: the functions an application declares', () => {
    it('answers a Formula of the document it is made with, and of one opened later', async () => {
        const sheet = sheetOf({ document: documentOf('=DESK.TWICE(21)'), functions: [twice] });
        expect(shown(sheet, 'A1')).toBe('42');
        await sheet.open(() => Promise.resolve(documentOf('=DESK.TWICE(4)')));
        expect(shown(sheet, 'A1')).toBe('8');
    });

    it('takes other functions on an update, and #NAME? is what is left of one gone', () => {
        const document = documentOf('=DESK.TWICE(21)');
        const sheet = sheetOf({ document });
        expect(shown(sheet, 'A1')).toBe('#NAME?');
        sheet.update({ document, locale: 'en-US', functions: [twice] });
        expect(shown(sheet, 'A1')).toBe('42');
        sheet.update({ document, locale: 'en-US' });
        expect(shown(sheet, 'A1')).toBe('#NAME?');
    });

    it('runs nothing again for the same functions in a new list', () => {
        const calculate = vi.fn<() => number>(() => 1);
        const counted: CustomFunction = { ...twice, arguments: [], calculate };
        const document = documentOf('=DESK.TWICE()');
        const sheet = sheetOf({ document, functions: [counted] });
        const calls = calculate.mock.calls.length;
        sheet.update({ document, locale: 'en-US', functions: [counted] });
        expect(calculate).toHaveBeenCalledTimes(calls);
    });

    it('refuses a name Excel has, and keeps the functions it had', () => {
        const document = documentOf('=DESK.TWICE(21)');
        const sheet = sheetOf({ document, functions: [twice] });
        expect(() => { sheet.update({ document, locale: 'en-US', functions: [{ ...twice, name: 'SUM' }] }); }).toThrow(/'SUM' cannot be declared/u);
        expect(shown(sheet, 'A1')).toBe('42');
    });

    it('tells what a function threw once the change is over, the first of each function', async () => {
        const heard: CustomFunctionFailure[] = [];
        const sheet = sheetOf({ document: documentOf('=DESK.FAILS()', '=IFERROR(DESK.FAILS(),0)'), functions: [failing], onFunctionFailed: failure => { heard.push(failure); } });
        expect(heard).toEqual([]);
        await Promise.resolve();
        expect(heard.map(({ name, sheet: on, cell, error }) => [name, on, cell.toString(), String(error)])).toEqual([['DESK.FAILS', 'Sheet1', 'A1', 'Error: no curve today']]);
        expect(shown(sheet, 'A2')).toBe('#VALUE!');
        sheet.do(SheetEdit.enter(CellAddress.parse('C1'), '=DESK.FAILS()'));
        await Promise.resolve();
        expect(heard.map(({ cell }) => cell.toString())).toEqual(['A1', 'C1']);
    });

    it('a Conditional Format calls one: the rows are painted again once it is declared, and what it threw is told (ADR-0770 section 2)', async () => {
        const heard: CustomFunctionFailure[] = [];
        const options: SheetOptions = { document: documentOf('1', '5'), locale: 'en-US', onFunctionFailed: failure => { heard.push(failure); } };
        const sheet = sheetOf(options);
        await vi.waitFor(() => { expect(document.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
        sheet.do(rules('=DESK.TWICE(A1)>4'));
        expect(painted()).toBe(0);
        sheet.update({ ...options, functions: [twice, failing] });
        await vi.waitFor(() => { expect(painted()).toBe(1); });
        sheet.do(rules('=DESK.FAILS()'));
        await vi.waitFor(() => { expect(heard.map(({ name, cell }) => [name, cell.toString()])).toEqual([['DESK.FAILS', 'A1']]); });
        expect(painted()).toBe(0);
    });

    it('reports it to the page where nobody hears it', async () => {
        const reported = vi.fn<(error: unknown) => void>();
        vi.stubGlobal('reportError', reported);
        sheetOf({ document: documentOf('=DESK.FAILS()'), functions: [failing] });
        await Promise.resolve();
        vi.unstubAllGlobals();
        expect(reported.mock.calls.map(([error]) => String(error))).toEqual(['Error: ExSheet: DESK.FAILS failed in Sheet1!A1: no curve today']);
    });

    it('calculates a function named again once its data has come, with no document and no undo step', () => {
        const last: { price?: number } = {};
        const raised = vi.fn<(document: WorkbookDocument) => void>();
        const priced: CustomFunction = {
            name: 'DESK.PRICE', description: 'Returns the last price.', arguments: [], calculate: call => (last.price === undefined ? call.error('#GETTING_DATA') : last.price),
        };
        const sheet = sheetOf({ document: documentOf('=DESK.PRICE()', '=A1*2'), functions: [priced], onWorkbookChanged: raised });
        expect(shown(sheet, 'A2')).toBe('#GETTING_DATA');
        last.price = 99.5;
        sheet.recalculateFunctions('desk.price');
        expect(shown(sheet, 'A2')).toBe('199');
        expect(raised).not.toHaveBeenCalled();
        expect(sheet.canUndo).toBe(false);
        expect(() => { sheet.recalculateFunctions('DESK.OTHER'); }).toThrow(RangeError);
    });
});
