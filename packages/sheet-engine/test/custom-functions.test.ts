// The functions an application declares (ADR-0843): how one is declared, called, recalculated and refused. The C# engine's
// CustomFunctionTests ask the same.
import { describe, expect, it } from 'vitest';
import {
    CellAddress, CellRange, ConditionalFormat, ConditionalLook, Culture, DataValidation, SheetEdit, Value, Workbook, writeCustomFunctionResults, type CustomArgument, type CustomFunction, type CustomFunctionCall, type CustomFunctionResult, type WorkbookChange,
} from '../src/index';

const at = (cell: string): CellAddress => CellAddress.parse(cell);

function declare(name: string, args: readonly CustomArgument[], calculate: (call: CustomFunctionCall) => CustomFunctionResult, more: Partial<CustomFunction> = {}): CustomFunction {
    return { name, description: `What ${name} is.`, arguments: args, calculate, ...more };
}

const number = (name: string, optional = false): CustomArgument => ({ name, takes: 'number', optional });

function workbookOf(functions: readonly CustomFunction[], entries: Readonly<Record<string, string>>, sheets: readonly string[] = ['Sheet1']): Workbook {
    const workbook = new Workbook(Culture.of('en-US'), sheets);
    workbook.setCustomFunctions(functions);
    for (const [cell, text] of Object.entries(entries)) type(workbook, cell, text);
    return workbook;
}

function type(workbook: Workbook, cell: string, text: string): void {
    workbook.do('Sheet1', SheetEdit.enter(at(cell), text));
}

function shown(workbook: Workbook, cell: string): string {
    const value = workbook.shown.getValue(at(cell));
    return value === undefined ? '' : value.toString();
}

const pv = declare('Desk.Pv', [number('amount'), number('rate'), number('years', true)],
    call => call.number(0) / (1 + call.number(1)) ** (call.has(2) ? call.number(2) : 1));

const refused = (f: CustomFunction): (() => Workbook) => () => workbookOf([f], {});

// What a Conditional Format over A1:A3 shows, and whether a change says its rows may look another way.
const flagged = (workbook: Workbook): string[] => ['A1', 'A2', 'A3'].filter(cell => workbook.shown.getLook(at(cell)).bold === true);
const moves = (workbook: Workbook, change: WorkbookChange): boolean => change.for(workbook.shown).reformatsUnnamedRows;
const rule = (formula: string): SheetEdit =>
    SheetEdit.setConditionalFormats([ConditionalFormat.of([CellRange.parse('A1:A3')], { kind: 'formula', formula }, { look: new ConditionalLook({ bold: true }) })]);

// A Data Validation over A1:A3 that allows what `formula` holds on, and whether an entry breaks it.
const allows = (formula: string): SheetEdit => SheetEdit.setDataValidations([DataValidation.of([CellRange.parse('A1:A3')], { kind: 'custom', formula })]);
const breaks = (workbook: Workbook, cell: string, typed: string): boolean => workbook.judgeEntry('Sheet1', at(cell), typed) !== undefined;

describe('ADR-0843: a Custom Function', () => {
    it('is called by its name in any case, and reads its arguments as Excel\'s functions do', () => {
        const workbook = workbookOf([pv], { A1: '125', A2: '25%', A3: '=desk.pv(A1,A2)', A4: '=DESK.PV("156.25",25%,2)+1', A5: '=DESK.PV(A9,1)' });
        expect([shown(workbook, 'A3'), shown(workbook, 'A4'), shown(workbook, 'A5')]).toEqual(['100', '101', '0']);
        expect(workbook.shown.getEntry(at('A3'))?.formula).toBe('=desk.pv(A1,A2)');
    });

    it('is calculated again when a cell it reads changes, and not otherwise', () => {
        let calls = 0;
        const workbook = workbookOf([declare('TWICE', [number('n')], call => { calls++; return call.number(0) * 2; })], { A1: '4', B1: '=TWICE(A1)', C1: '=B1+1' });
        expect(calls).toBe(1);
        type(workbook, 'D1', '9');
        expect(calls).toBe(1);
        type(workbook, 'A1', '5');
        expect([shown(workbook, 'B1'), shown(workbook, 'C1'), calls]).toEqual(['10', '11', 2]);
    });

    it('answers the first Error Value among its arguments without being called', () => {
        const workbook = workbookOf([declare('NEVER', [number('a'), { name: 'cells', takes: 'range' }], () => { throw new Error('called'); })],
            { A1: '=NA()', A2: '1', B1: '=NEVER(1/0,A1:A2)', B2: '=NEVER(1,A1:A2)', B3: '=NEVER("x",A2)', B4: '=IFERROR(NEVER(1,A1:A2),"caught")' });
        expect(['B1', 'B2', 'B3', 'B4'].map(cell => shown(workbook, cell))).toEqual(['#DIV/0!', '#N/A', '#VALUE!', 'caught']);
        expect(workbook.takeFunctionFailures()).toEqual([]);
    });

    it('is handed Error Values where it takes them', () => {
        const errors = declare('ERRORS', [{ name: 'cells', takes: 'range', takesErrors: true }], call => call.range(0).flat().filter(v => v?.isError === true).length);
        const kind = declare('KIND', [{ name: 'value', takes: 'value', takesErrors: true }], call => { const value = call.value(0); return value === undefined ? 'blank' : value.kind; });
        const workbook = workbookOf([errors, kind], { A1: '=NA()', A2: 'x', B1: '=ERRORS(A1:A3)', B2: '=ERRORS(NA())', B3: '=KIND(A1)', B4: '=KIND(A3)', B5: '=KIND(A2)' });
        expect(['B1', 'B2', 'B3', 'B4', 'B5'].map(cell => shown(workbook, cell))).toEqual(['1', '1', 'error', 'blank', 'text']);
    });

    it('reads a range row by row, its blanks undefined, and its numbers as SUM reads them', () => {
        const seen: unknown[] = [];
        const look = declare('LOOK', [{ name: 'cells', takes: 'range' }], call => { seen.push(call.range(0).map(row => row.map(v => v?.toString()))); return call.numbers(0).reduce((a, b) => a + b, 0); });
        const workbook = workbookOf([look], { A1: '1', B1: 'x', B2: 'TRUE', A3: '5', D1: '=LOOK(A1:B3)', D2: '=LOOK(A1:A3*2)', D3: '=LOOK(7)' });
        expect(seen[0]).toEqual([['1', 'x'], [undefined, 'TRUE'], ['5', undefined]]);
        expect(['D1', 'D2', 'D3'].map(cell => shown(workbook, cell))).toEqual(['6', '12', '7']);
    });

    it('takes no other count of arguments: #VALUE!', () => {
        const join = declare('JOINED', [{ name: 'mark', takes: 'text' }, { name: 'text', takes: 'text', optional: true }],
            call => Array.from({ length: call.count - 1 }, (_, i) => call.text(i + 1)).join(call.text(0)), { repeats: true });
        const workbook = workbookOf([pv, join], { A1: '=DESK.PV(1)', A2: '=DESK.PV(1,2,3,4)', A3: '=JOINED("-","a","b","c")', A4: '=JOINED()' });
        expect(['A1', 'A2', 'A3', 'A4'].map(cell => shown(workbook, cell))).toEqual(['#VALUE!', '#VALUE!', 'a-b-c', '#VALUE!']);
    });

    it('answers an array, which spills, and any Value a cell can show', () => {
        const table = declare('TABLE', [], () => [['a', 1], [true, Value.fromError('#N/A')]]);
        const big = declare('BIG', [], () => Number.POSITIVE_INFINITY);
        const none = declare('NONE', [], () => []);
        const workbook = workbookOf([table, big, none], { A1: '=TABLE()', D1: '=BIG()', D2: '=NONE()', D3: '=SUM(TABLE())' });
        expect(['A1', 'B1', 'A2', 'B2', 'D1', 'D2', 'D3'].map(cell => shown(workbook, cell))).toEqual(['a', '1', 'TRUE', '#N/A', '#NUM!', '#CALC!', '#N/A']);
    });

    it('that throws refuses the Formula, is caught by no Formula, and is handed on once', () => {
        const broken = declare('BROKEN', [], () => { throw new Error('no rate'); });
        const wrong = declare('WRONG', [number('n', true)], call => call.number(0));
        const workbook = workbookOf([broken, wrong], { A1: '=BROKEN()', A2: '=IFERROR(BROKEN(),0)', A3: '=A1&""', A4: '=WRONG()' });
        for (const cell of ['A1', 'A2', 'A3', 'A4']) {
            expect(shown(workbook, cell)).toBe('#VALUE!');
            expect(workbook.shown.getValue(at(cell))?.isRefused).toBe(true);
        }
        const failures = workbook.takeFunctionFailures();
        expect(failures.map(f => [f.name, f.sheet, f.cell.toString(), String(f.error)])).toEqual([
            ['BROKEN', 'Sheet1', 'A1', 'Error: no rate'], ['WRONG', 'Sheet1', 'A4', 'RangeError: Argument 0 of WRONG was left out: ask has(0) before reading it.'],
        ]);
        expect(workbook.takeFunctionFailures()).toEqual([]);
    });

    it.each([
        ['nothing', undefined], ['a promise', Promise.resolve(1)], ['rows of different lengths', [[1], [1, 2]]], ['not a list of rows', [1, 2]],
        ['a object that is no Value', {}], ['#CIRC!', Value.fromError('#CIRC!')],
    ])('that answers %s refuses the Formula and says so', (words, answer) => {
        const workbook = workbookOf([declare('STRANGE', [], () => answer as CustomFunctionResult)], { A1: '=STRANGE()' });
        expect(workbook.shown.getValue(at('A1'))?.isRefused).toBe(true);
        expect(String(workbook.takeFunctionFailures()[0]?.error)).toContain(words);
    });

    it('that waits for its data shows #GETTING_DATA, which nothing catches, until it is recalculated', () => {
        const fixings: number[] = [];
        const fixing = declare('FIXING', [], () => fixings.at(-1) ?? Value.fromError('#GETTING_DATA'));
        const workbook = workbookOf([fixing], { A1: '=FIXING()', A2: '=IFERROR(FIXING(),0)', A3: '=A1*2' });
        expect(['A1', 'A2', 'A3'].map(cell => shown(workbook, cell))).toEqual(['#GETTING_DATA', '#GETTING_DATA', '#GETTING_DATA']);
        fixings.push(5);
        const change = workbook.recalculateFunctions(['fixing']);
        expect(['A1', 'A2', 'A3'].map(cell => shown(workbook, cell))).toEqual(['5', '5', '10']);
        expect(change.for(workbook.shown).valueChanges.map(String)).toEqual(['A1', 'A2', 'A3']);
        expect(() => workbook.recalculateFunctions(['OTHER'])).toThrow('No Custom Function named \'OTHER\' is declared');
    });

    it('declared volatile is calculated at every change', () => {
        let calls = 0;
        const workbook = workbookOf([declare('TICK', [], () => ++calls, { volatile: true })], { A1: '=TICK()' });
        const before = calls;
        type(workbook, 'C1', '1');
        expect(calls).toBeGreaterThan(before);
        expect(shown(workbook, 'A1')).toBe(String(calls));
        expect(workbook.hasVolatileFormulas).toBe(true);
    });

    it('declared later answers the Formulas that called it, and taken away leaves #NAME?', () => {
        const workbook = workbookOf([], { A1: '=DESK.PV(125,25%)', A2: '=A1+1' });
        expect(shown(workbook, 'A1')).toBe('#NAME?');
        workbook.setCustomFunctions([pv]);
        expect(shown(workbook, 'A2')).toBe('101');
        expect(workbook.setCustomFunctions([pv]).for(workbook.shown).recalculated).toEqual([]);
        workbook.setCustomFunctions([]);
        expect(shown(workbook, 'A2')).toBe('#NAME?');
        type(workbook, 'A1', '1');
        workbook.setCustomFunctions([pv]);
        expect(shown(workbook, 'A2')).toBe('2');
    });

    describe('called by a Conditional Format (ADR-0770 section 2)', () => {
        it('answers for each cell the rule covers, and says the rows may look another way when it is declared or taken away', () => {
            const over = declare('DESK.OVER', [number('n')], call => call.number(0) > 4);
            const workbook = workbookOf([], { A1: '3', A2: '5', A3: '9' });
            workbook.do('Sheet1', rule('=DESK.OVER(A1)'));
            expect(flagged(workbook)).toEqual([]);
            expect(moves(workbook, workbook.setCustomFunctions([over]))).toBe(true);
            expect(flagged(workbook)).toEqual(['A2', 'A3']);
            expect(moves(workbook, workbook.setCustomFunctions([over]))).toBe(false);
            expect(moves(workbook, workbook.setCustomFunctions([]))).toBe(true);
            expect(flagged(workbook)).toEqual([]);
        });

        it('holds on nothing while it waits for its data, and is judged again when it is named', () => {
            const limit: { value?: number } = {};
            const over = declare('DESK.OVER', [number('n')], call => (limit.value === undefined ? call.error('#GETTING_DATA') : call.number(0) > limit.value));
            const workbook = workbookOf([over], { A1: '3', A2: '5', A3: '9' });
            workbook.do('Sheet1', rule('=NOT(DESK.OVER(A1))'));
            expect(flagged(workbook)).toEqual([]);
            limit.value = 4;
            expect(moves(workbook, workbook.recalculateFunctions(['desk.over']))).toBe(true);
            expect(flagged(workbook)).toEqual(['A1']);
        });

        it('declared volatile is judged at every change, as NOW is', () => {
            let limit = 4;
            const over = declare('DESK.OVER', [number('n')], call => call.number(0) > limit, { volatile: true });
            const workbook = workbookOf([over], { A1: '3', A2: '5', A3: '9' });
            workbook.do('Sheet1', rule('=DESK.OVER(A1)'));
            expect(workbook.hasVolatileFormulas).toBe(true);
            expect(flagged(workbook)).toEqual(['A2', 'A3']);
            limit = 8;
            expect(moves(workbook, workbook.recalculateVolatile())).toBe(true);
            expect(flagged(workbook)).toEqual(['A3']);
        });

        it('that throws holds on nothing, and is handed on with the cell it was judged for', () => {
            const workbook = workbookOf([declare('DESK.FAILS', [], () => { throw new Error('no curve today'); })], { A1: '3' });
            workbook.do('Sheet1', rule('=NOT(IFERROR(DESK.FAILS(),FALSE))'));
            expect(flagged(workbook)).toEqual([]);
            expect(workbook.takeFunctionFailures().map(({ name, sheet, cell, error }) => [name, sheet, cell.toString(), String(error)]))
                .toEqual([['DESK.FAILS', 'Sheet1', 'A1', 'Error: no curve today']]);
        });

        it('may be a LAMBDA\'s, and a RANDARRAY in a rule is drawn again at every change', () => {
            const workbook = workbookOf([declare('DESK.OVER', [number('n')], call => call.number(0) > 4)], { A1: '3', A2: '5', A3: '9' });
            workbook.do('Sheet1', rule('=LAMBDA(x,DESK.OVER(x+1))(A1)'));
            expect(flagged(workbook)).toEqual(['A2', 'A3']);
            workbook.do('Sheet1', rule('=RANDARRAY()>2'));
            expect(moves(workbook, workbook.recalculateVolatile())).toBe(true);
        });
    });

    describe('called by a Data Validation (ADR-0773 section 2)', () => {
        const even = declare('DESK.EVEN', [number('n')], call => call.number(0) % 2 === 0);

        it('judges an entry, and marks a Value that breaks the rule once it is declared', () => {
            const workbook = workbookOf([], { A1: '3' });
            workbook.do('Sheet1', allows('=DESK.EVEN(A1)'));
            workbook.setCustomFunctions([even]);
            expect([breaks(workbook, 'A2', '4'), breaks(workbook, 'A2', '5')]).toEqual([false, true]);
            expect([workbook.shown.breaksValidation(at('A1')), shown(workbook, 'A2')]).toEqual([true, '']);
        });

        it('lets an entry in while it waits for its data, and where it throws, which is handed on with the cell judged', () => {
            const waits = workbookOf([declare('DESK.EVEN', [number('n')], call => call.error('#GETTING_DATA'))], {});
            waits.do('Sheet1', allows('=DESK.EVEN(A1)'));
            expect(breaks(waits, 'A2', '5')).toBe(false);
            const throws = workbookOf([declare('DESK.EVEN', [number('n')], () => { throw new Error('no list today'); })], {});
            throws.do('Sheet1', allows('=DESK.EVEN(A1)'));
            expect(breaks(throws, 'A2', '5')).toBe(false);
            expect(throws.takeFunctionFailures().map(({ name, cell }) => [name, cell.toString()])).toEqual([['DESK.EVEN', 'A2']]);
        });

        it('is not called again for a cell the entry does not reach, volatile or not, while the entry is only tried', () => {
            let calls = 0;
            const tick = declare('DESK.TICK', [], () => { calls++; return calls; }, { volatile: true });
            const workbook = workbookOf([even, tick], { C1: '=DESK.TICK()' });
            workbook.do('Sheet1', allows('=DESK.EVEN(A1)'));
            const before = [shown(workbook, 'C1'), calls];
            expect(breaks(workbook, 'A2', '5')).toBe(true);
            expect([shown(workbook, 'C1'), calls]).toEqual(before);
            type(workbook, 'A2', '4');
            expect(shown(workbook, 'C1')).not.toBe(before[0]);
        });
    });

    it('may not change the Workbook that calls it', () => {
        const workbook: Workbook = workbookOf([declare('MEDDLE', [], () => { type(workbook, 'C1', '1'); return 1; })], {});
        type(workbook, 'A1', '=MEDDLE()');
        expect([shown(workbook, 'A1'), shown(workbook, 'C1')]).toEqual(['#VALUE!', '']);
        expect(String(workbook.takeFunctionFailures()[0]?.error)).toContain('changes the Workbook while a Formula calls it');
    });

    it('is handed no 3D Reference: the Formula is refused', () => {
        const workbook = workbookOf([declare('TOTAL', [{ name: 'cells', takes: 'range' }], call => call.numbers(0).length)], { A1: '=TOTAL(Sheet1:Sheet2!B1)', A2: '=TOTAL(Sheet2!B1:B3)' }, ['Sheet1', 'Sheet2']);
        expect(workbook.shown.getValue(at('A1'))?.isRefused).toBe(true);
        expect(shown(workbook, 'A2')).toBe('0');
    });

    it.each([
        ['SUM', 'Excel has a function of that name'], ['CUBEVALUE', 'Excel has a function of that name'], ['AB12', 'reads as a cell\'s address'], ['R1C1', 'reads as a cell\'s address'],
        ['TRUE', 'Excel has a function of that name'], ['_xlfn.X', 'a name is letters'], ['A B', 'a name is letters'], ['利回り', 'a name is letters'],
    ])('cannot be named %s', (name, why) => {
        expect(() => workbookOf([declare(name, [], () => 1)], {})).toThrow(why);
    });

    it('is refused where its arguments contradict themselves', () => {
        expect(refused(declare('F.X', [number('a', true), number('b')], () => 1))).toThrow('follows one that may be left out');
        expect(refused(declare('F.X', [number('a'), number('A')], () => 1))).toThrow('names two arguments');
        expect(refused(declare('F.X', [], () => 1, { repeats: true }))).toThrow('no last argument to repeat');
        expect(refused(declare('F.X', [{ name: 'a', takes: 'number', takesErrors: true }], () => 1))).toThrow('which is no Error Value');
        expect(() => workbookOf([pv, declare('DESK.PV', [], () => 1)], {})).toThrow('declared twice');
    });

    it('is offered by completion, with its hint and its argument\'s values', () => {
        const spread = declare('DESK.SPREAD', [{ name: 'id', takes: 'text' }, { name: 'side', takes: 'text', values: [{ value: '"bid"', text: '"bid" - What it sells at' }] }], () => 1);
        const { shown: sheet } = workbookOf([spread, pv], {});
        expect(sheet.complete('=des', 4)?.candidates.map(c => [c.name, c.insertText, c.description])).toEqual([
            ['DESK.PV', 'DESK.PV(', 'What Desk.Pv is.'], ['DESK.SPREAD', 'DESK.SPREAD(', 'What DESK.SPREAD is.'],
        ]);
        expect(sheet.hint('=DESK.PV(1,', 11)?.currentArgument).toBe('rate');
        expect(sheet.hint('=DESK.PV(1,', 11)?.function.signature).toBe('DESK.PV(amount, rate, [years])');
        expect(sheet.complete('=DESK.SPREAD("a",', 17)?.candidates.map(c => c.insertText)).toEqual(['"bid"']);
    });

    it('tells the other engine what it answered', () => {
        const workbook = workbookOf([pv, declare('TABLE', [], () => [['a', 1]])], { A1: '=DESK.PV(125,25%)', A2: '=TABLE()', A3: '=NOPE()' });
        expect(JSON.parse(writeCustomFunctionResults(workbook))).toEqual([{ sheet: 'Sheet1', cell: 'A1', rows: [[100]] }, { sheet: 'Sheet1', cell: 'A2', rows: [['a', 1]] }]);
    });
});
