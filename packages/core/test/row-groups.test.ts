// Row grouping in `GridSource.from` (ADR-0710): group rows and subtotal rows of the Consumer's own making around the
// result's rows, what is open held by the source, and the Row Sequence Version moving with the rows shown and with
// nothing else. The C# source's counterpart is dotnet/tests/ExGrid.Tests/RowGroupsTests.cs.
import { describe, expect, it } from 'vitest';
import { defined, elementAt } from '../src/must';
import type { QueryColumn } from '../src/query/columns';
import { GridSource } from '../src/source/grid-source';
import type { InMemoryGridSource, InMemorySourceOptions } from '../src/source/in-memory-source';
import type { GridRowGroup, GridRowGrouping } from '../src/source/row-groups';
import { FakeClock } from './fake-clock';

interface Line {
    readonly id: string;
    readonly desk: string | null;
    readonly book: string;
    readonly amount: number | undefined;
}

const line = (id: string, desk: string | null, book: string, amount: number): Line => ({ id, desk, book, amount });
const lines = (): Line[] => [
    line('1', 'Rates', 'Swaps', 30),
    line('2', 'Credit', 'Bonds', 10),
    line('3', 'Rates', 'Bonds', 20),
    line('4', 'Credit', 'Bonds', 5),
    line('5', 'Rates', 'Swaps', 1),
];

const desk: QueryColumn<Line> = { name: 'Desk', type: 'text', value: row => row.desk };
const book: QueryColumn<Line> = { name: 'Book', type: 'text', value: row => row.book };
const amount: QueryColumn<Line> = { name: 'Amount', type: 'number', value: row => row.amount };
const columns = [desk, book, amount];

const sumOf = (group: GridRowGroup<Line>): number | undefined => {
    const sum = group.aggregate('sum', row => row.amount);
    return sum.kind === 'number' ? sum.number : undefined;
};
const nameOf = (group: GridRowGroup<Line>): string => group.path.map(String).join('/');
const groupRow = (group: GridRowGroup<Line>): Line => ({ id: `+${nameOf(group)}`, desk: '', book: '', amount: sumOf(group) });
const subtotalRow = (group: GridRowGroup<Line>): Line => ({ id: `=${nameOf(group)}`, desk: '', book: '', amount: sumOf(group) });

const sourceOf = (grouping: Partial<GridRowGrouping<Line>> = {}, options: InMemorySourceOptions<Line> = {}, rows = lines()): InMemoryGridSource<Line> => {
    const source = GridSource.from(rows, { ...options, grouping: { by: [desk], groupRow, ...grouping } });
    source.setColumns(columns);
    return source;
};
const ids = (source: InMemoryGridSource<Line>): string[] => source.snapshot().window.map(row => row.id);
const version = (source: InMemoryGridSource<Line>): number => source.snapshot().rowSequenceVersion;
const rowOf = (source: InMemoryGridSource<Line>, id: string): Line => defined(source.snapshot().window.find(row => row.id === id), `row ${id}`);
const groupsOf = (source: InMemoryGridSource<Line>): NonNullable<InMemoryGridSource<Line>['groups']> => defined(source.groups, 'the groups');
const heard = (source: InMemoryGridSource<Line>): (() => number) => {
    let count = 0;
    source.subscribe(() => { count++; });
    return () => count;
};

const live = (grouping: Partial<GridRowGrouping<Line>> = {}): InMemoryGridSource<Line> => {
    const source = sourceOf(grouping, { rowKey: row => row.id, clock: new FakeClock() });
    source.gatherInterval = 0;
    return source;
};
const write = (row: Line, _: string, text: string): { readonly row: Line } => ({ row: { ...row, amount: Number(text) } });

describe('GridSource.from with a grouping (ADR-0710): the rows shown', () => {
    it('stands each group row above its rows, the groups by their values, the rows in the source\'s order', () => {
        const source = sourceOf();
        expect(ids(source)).toEqual(['+Credit', '2', '4', '+Rates', '1', '3', '5']);
        expect(source.snapshot().totalCount).toBe(7);
        expect(source.snapshot().window.map(row => row.amount)).toEqual([15, 10, 5, 51, 30, 20, 1]);
    });

    it('stands a subtotal row after an open group\'s rows, and none after a closed one\'s', () => {
        const source = sourceOf({ by: [desk, book], subtotalRow: group => (group.level === 0 ? subtotalRow(group) : undefined) });
        expect(ids(source)).toEqual([
            '+Credit', '+Credit/Bonds', '2', '4', '=Credit',
            '+Rates', '+Rates/Bonds', '3', '+Rates/Swaps', '1', '5', '=Rates',
        ]);
        groupsOf(source).setOpen(rowOf(source, '+Credit'), false);
        expect(ids(source).slice(0, 2)).toEqual(['+Credit', '+Rates']);
    });

    it('puts a Blank\'s group last, and holds two texts that differ in case for one value', () => {
        const source = sourceOf({}, {}, [line('1', null, 'A', 1), line('2', 'rates', 'A', 2), line('3', 'Rates', 'A', 3), line('4', 'null', 'A', 4)]);
        expect(ids(source)).toEqual(['+null', '4', '+rates', '2', '3', '+null', '1']);
        expect(source.snapshot().window.map(row => groupsOf(source).groupOf(row)?.value)).toEqual(['null', undefined, 'rates', undefined, undefined, null, undefined]);
    });

    it('sums money exactly, as the status bar does', () => {
        const source = sourceOf({}, {}, [line('1', 'Rates', 'A', 0.1), line('2', 'Rates', 'A', 0.2)]);
        expect(elementAt(source.snapshot().window, 0).amount).toBe(0.3);
    });

    it('groups by none, and by other columns, forgetting what was open', () => {
        const source = sourceOf({ openLevels: 0 });
        expect(ids(source)).toEqual(['+Credit', '+Rates']);
        groupsOf(source).setOpen(rowOf(source, '+Rates'), true);
        groupsOf(source).setBy([book]);
        expect(ids(source)).toEqual(['+Bonds', '+Swaps']);
        groupsOf(source).setBy([]);
        expect(ids(source)).toEqual(['1', '2', '3', '4', '5']);
        expect(groupsOf(source).by).toEqual([]);
    });

    it('hands trailingRows every row the Filter leaves, a closed group\'s among them', () => {
        const source = sourceOf({ openLevels: 0 }, { trailingRows: result => [line('total', '', '', result.reduce((sum, row) => sum + defined(row.amount, 'an amount'), 0))] });
        expect(source.snapshot().window.map(row => [row.id, row.amount])).toEqual([['+Credit', 15], ['+Rates', 51], ['total', 66]]);
    });
});

describe('GridSource.from with a grouping (ADR-0710): Sort and Filter', () => {
    it('sorts sibling groups by their group rows and the rows within them, each by the Sort', () => {
        const source = sourceOf();
        source.setSorts([{ column: 'Amount', direction: 'descending' }]);
        expect(ids(source)).toEqual(['+Rates', '1', '3', '5', '+Credit', '2', '4']);
        source.setSorts([{ column: 'Amount', direction: 'ascending' }]);
        expect(ids(source)).toEqual(['+Credit', '4', '2', '+Rates', '5', '3', '1']);
    });

    it('sorts the groups by their value where the Sort names the column grouped by, whatever their rows show there', () => {
        const source = sourceOf();
        source.setSorts([{ column: 'Desk', direction: 'descending' }]);
        expect(ids(source)).toEqual(['+Rates', '1', '3', '5', '+Credit', '2', '4']);
    });

    it('ADR-0801: asks orderValue once a group and a column the Sort names, and for no Sort not at all', () => {
        const asked: string[] = [];
        const source = sourceOf({ openLevels: 0, orderValue: (group, column) => { asked.push(`${nameOf(group)}.${column}`); return column === 'Book' ? group.rows.length : undefined; } });
        expect(asked).toEqual([]);
        source.setSorts([{ column: 'Desk', direction: 'descending' }, { column: 'Book', direction: 'descending' }, { column: 'Amount', direction: 'ascending' }]);
        expect(asked.toSorted()).toEqual(['Credit.Amount', 'Credit.Book', 'Rates.Amount', 'Rates.Book']);
        expect(ids(source)).toEqual(['+Rates', '+Credit']);
    });

    it('ADR-0801: follows live data by orderValue, and refuses by name an answer that is no number, as it was', () => {
        let answer: (group: GridRowGroup<Line>) => unknown = sumOf;
        const source = live({ openLevels: 0, orderValue: group => answer(group) as number | undefined });
        source.setSorts([{ column: 'Book', direction: 'descending' }]);
        expect(ids(source)).toEqual(['+Rates', '+Credit']);
        source.apply({ changed: [line('2', 'Credit', 'Bonds', 100)] });
        expect(ids(source)).toEqual(['+Credit', '+Rates']);
        const before = source.snapshot();
        answer = () => Number.NaN;
        expect(() => { source.setSorts([{ column: 'Amount', direction: 'descending' }]); }).toThrow(/orderValue answered NaN for the group "(Credit|Rates)" and column 'Amount', which is not a finite number/);
        answer = () => '3';
        expect(() => { source.setSorts([{ column: 'Amount', direction: 'descending' }]); }).toThrow(/orderValue answered string/);
        expect(source.snapshot() === before).toBe(true);
        expect(() => sourceOf({ orderValue: 'Amount' as unknown as () => number })).toThrow(/orderValue is a function/);
    });

    it('filters the rows before it groups them, so a group left with none is gone and the figures are of what is left', () => {
        const source = sourceOf();
        source.setFilter({ columns: { Amount: { clauses: [{ operator: 'greaterThan', value: 10 }] } } });
        expect(source.snapshot().window.map(row => [row.id, row.amount])).toEqual([['+Rates', 50], ['1', 30], ['3', 20]]);
        expect(source.snapshot().totalCount).toBe(3);
    });

    it('keeps what is open through a Sort and a Filter', () => {
        const source = sourceOf();
        groupsOf(source).setOpen(rowOf(source, '+Credit'), false);
        source.setFilter({ columns: { Desk: { clauses: [{ operator: 'equals', value: 'Rates' }] } } });
        source.setFilter(undefined);
        source.setSorts([{ column: 'Amount', direction: 'ascending' }]);
        expect(ids(source)).toEqual(['+Credit', '+Rates', '5', '3', '1']);
    });

    it('offers the value list the rows\' values and no group row\'s', async () => {
        const source = sourceOf({ openLevels: 0 });
        expect(await source.distinctValues('Desk', new AbortController().signal)).toEqual({ kind: 'values', values: ['Rates', 'Credit'] });
    });
});

describe('GridSource.from with a grouping (ADR-0710): opening, closing and the Row Sequence Version', () => {
    it('moves the version with the rows shown, once, and says nothing when nothing moved', () => {
        const source = sourceOf();
        const count = heard(source);
        const at = version(source);
        const { setOpen, isOpen } = groupsOf(source);
        expect(isOpen(rowOf(source, '+Credit'))).toBe(true);
        setOpen(rowOf(source, '+Credit'), true);
        expect([version(source), count()]).toEqual([at, 0]);
        setOpen(rowOf(source, '+Credit'), false);
        expect([ids(source), version(source), count()]).toEqual([['+Credit', '+Rates', '1', '3', '5'], at + 1, 1]);
        expect(isOpen(rowOf(source, '+Credit'))).toBe(false);
        expect(isOpen(rowOf(source, '1'))).toBeUndefined();
    });

    it('keeps the objects of the groups nothing changed in, so their rows are not painted again', () => {
        const source = sourceOf({ subtotalRow });
        const [rates, subtotal] = [rowOf(source, '+Rates'), rowOf(source, '=Rates')];
        const credit = rowOf(source, '+Credit');
        groupsOf(source).setOpen(credit, false);
        expect([rowOf(source, '+Rates') === rates, rowOf(source, '=Rates') === subtotal, rowOf(source, '+Credit') === credit]).toEqual([true, true, false]);
    });

    it('opens levels as Excel\'s outline buttons do', () => {
        const source = sourceOf({ by: [desk, book] });
        const { openLevels } = groupsOf(source);
        openLevels(1);
        expect(ids(source)).toEqual(['+Credit', '+Credit/Bonds', '+Rates', '+Rates/Bonds', '+Rates/Swaps']);
        openLevels(0);
        expect(ids(source)).toEqual(['+Credit', '+Rates']);
        openLevels(2);
        expect(ids(source)).toHaveLength(10);
    });

    it('ADR-0801: answers the groups opened or closed one by one by their paths, and takes them back', () => {
        const source = sourceOf({ by: [desk, book], openLevels: 1 });
        const groups = groupsOf(source);
        expect(groups.toggled).toEqual([]);
        groups.setOpen(rowOf(source, '+Rates/Swaps'), true);
        groups.setOpen(rowOf(source, '+Credit'), false);
        expect(groups.toggled).toEqual([['Rates', 'Swaps'], ['Credit']]);
        const shown = ids(source);
        // One put back as its level has it is not among them.
        groups.setOpen(rowOf(source, '+Credit'), true);
        expect(groups.toggled).toEqual([['Rates', 'Swaps']]);

        const later = sourceOf({ by: [desk, book], openLevels: 1 });
        const was = version(later);
        groupsOf(later).setToggled([['rates', 'SWAPS'], ['Credit']]);
        expect(ids(later)).toEqual(shown);
        expect(version(later)).toBe(was + 1);
        // Exactly those: a group left out stands as its level does.
        groupsOf(later).setToggled([['Credit']]);
        expect(ids(later)).toEqual(['+Credit', '+Rates', '+Rates/Bonds', '+Rates/Swaps']);
        groupsOf(later).openLevels(1);
        expect(groupsOf(later).toggled).toEqual([]);
    });

    it('ADR-0801: keeps a toggled group no row is under, and opens it when one comes', () => {
        const source = live({ openLevels: 0 });
        groupsOf(source).setToggled([['FX'], [null]]);
        expect(ids(source)).toEqual(['+Credit', '+Rates']);
        expect(groupsOf(source).toggled).toEqual([['FX'], [null]]);
        source.apply({ added: [line('6', 'FX', 'Spot', 7), line('7', null, 'Spot', 8)] });
        expect(ids(source)).toEqual(['+Credit', '+FX', '6', '+Rates', '+null', '7']);
    });

    it('ADR-0801: refuses by name a path that names no group, and stands as it was', () => {
        const source = sourceOf({ openLevels: 0 });
        const groups = groupsOf(source);
        groups.setToggled([['Rates']]);
        expect(() => { groups.setToggled([['Credit'], ['Rates', 'Swaps']]); }).toThrow('one here holds 2 where the rows are grouped by 1');
        expect(() => { groups.setToggled([[]]); }).toThrow(RangeError);
        expect(() => { groups.setToggled([[3]]); }).toThrow("Column 'Desk' (text): the path of a group holds '3' (number) contradicts the declared type.");
        const text: unknown = ['Rates'];
        expect(() => { groups.setToggled(text as readonly (readonly unknown[])[]); }).toThrow('a list from the outermost level down');
        expect(groups.toggled).toEqual([['Rates']]);
        expect(ids(source)).toEqual(['+Credit', '+Rates', '1', '3', '5']);
        groups.setBy([book]);
        expect(groups.toggled).toEqual([]);
    });

    it('keeps the version for an edit that moves no row, and moves it for one that moves a row to another group', () => {
        const source = sourceOf();
        const at = version(source);
        const row = rowOf(source, '3');
        source.replaceRow(row, { ...row, amount: 25 });
        expect([version(source), rowOf(source, '+Rates').amount]).toEqual([at, 56]);
        source.replaceRow(rowOf(source, '3'), { ...row, desk: 'Credit' });
        expect([version(source), ids(source)]).toEqual([at + 1, ['+Credit', '2', '3', '4', '+Rates', '1', '5']]);
    });

    it('refuses a write to a group row, which is not the source\'s', () => {
        const source = sourceOf();
        const row = rowOf(source, '+Rates');
        expect(() => { source.replaceRow(row, { ...row, amount: 1 }); }).toThrow(/not in this source/);
    });
});

describe('GridSource.from with a grouping (ADR-0710): live data', () => {
    it('keeps the version when a row joins or changes in a closed group, whose figures move', () => {
        const source = live({ openLevels: 0 });
        const at = version(source);
        const count = heard(source);
        source.apply({ added: [line('6', 'Rates', 'Swaps', 100)], changed: [line('2', 'Credit', 'Bonds', 11)] });
        expect([version(source), count()]).toEqual([at, 1]);
        expect(source.snapshot().window.map(row => [row.id, row.amount])).toEqual([['+Credit', 16], ['+Rates', 151]]);
    });

    it('moves the version when a row joins an open group, and when a group comes', () => {
        const source = live();
        const at = version(source);
        source.apply({ added: [line('6', 'Rates', 'Swaps', 100)] });
        expect([version(source), ids(source)]).toEqual([at + 1, ['+Credit', '2', '4', '+Rates', '1', '3', '5', '6']]);
        groupsOf(source).openLevels(0);
        const closed = version(source);
        source.apply({ added: [line('7', 'FX', 'Spot', 1)] });
        expect([version(source), ids(source)]).toEqual([closed + 1, ['+Credit', '+FX', '+Rates']]);
    });

    it('moves the version once for a Sort that takes gathered changes with it', () => {
        const clock = new FakeClock();
        const source = sourceOf({}, { rowKey: row => row.id, clock });
        expect(source.cellChangedAt).toBeDefined();
        source.apply({ changed: [line('2', 'Credit', 'Bonds', 11)] });
        const at = version(source);
        source.apply({ added: [line('6', 'Credit', 'Bonds', 1)] });
        source.setSorts([{ column: 'Amount', direction: 'descending' }]);
        expect([version(source), ids(source)]).toEqual([at + 1, ['+Rates', '1', '3', '5', '+Credit', '2', '4', '6']]);
    });

    it('refuses a group row under a Row Key a row of the data has', () => {
        expect(() => live({ groupRow: group => ({ ...groupRow(group), id: '1' }) })).toThrow(/both have the Row Key '1'/);
    });
});

describe('GridSource.from with a grouping (ADR-0710): Replace All', () => {
    const request = { text: '1', replacement: '7', matchCase: false, wholeCell: false, scope: undefined, columns: ['Id', 'Amount'], editableColumns: ['Amount'] } as const;

    it('reaches the rows shown and neither a group row nor a closed group\'s rows', () => {
        const source = sourceOf();
        groupsOf(source).setOpen(rowOf(source, '+Credit'), false);
        const answer = source.replace({ ...request, rowSequenceVersion: version(source) }, write);
        expect(answer.result).toMatchObject({ kind: 'replaced', count: 1 });
        expect(answer.changes.map(change => change.before.id)).toEqual(['5']);
    });

    it('names a cell that could not be written by its place among the rows shown', () => {
        const source = sourceOf();
        const answer = source.replace({ ...request, rowSequenceVersion: version(source) }, () => ({ refusal: 'Closed.' }));
        expect(answer.result).toMatchObject({ kind: 'refused', cells: [{ row: 1 }, { row: 6 }] });
    });
});

describe('GridSource.from with a grouping (ADR-0710): what is refused', () => {
    it('refuses by name a level that groups by nothing, or twice, a count that is none, and a row that is no group\'s', () => {
        expect(() => sourceOf({ by: [desk, desk] })).toThrow(/grouped by column 'Desk' twice/);
        expect(() => sourceOf({ by: [{ ...desk, queryable: false }] })).toThrow(/no value to group by/);
        expect(() => sourceOf({ openLevels: -1 })).toThrow(RangeError);
        const source = sourceOf();
        expect(() => { groupsOf(source).setOpen(rowOf(source, '1'), false); }).toThrow(/no group's/);
    });

    it('refuses a value that contradicts the column\'s type, and a group row answered twice', () => {
        expect(() => sourceOf({ by: [{ name: 'Desk', type: 'number', value: row => row.desk }] })).toThrow(/Column 'Desk' \(number\)/);
        const one = line('one', '', '', 0);
        expect(() => sourceOf({ groupRow: () => one })).toThrow(/an object it had answered before/);
    });

    it('leaves the source as it was when a function of the Consumer\'s throws, or a group row contradicts a sorted column', () => {
        let failing = false;
        const source = sourceOf({
            groupRow: group => {
                if (failing) throw new Error('No name.');
                return { ...groupRow(group), desk: group.value as string };
            },
        });
        const before = source.snapshot();
        failing = true;
        expect(() => { groupsOf(source).setOpen(rowOf(source, '+Credit'), false); }).toThrow('No name.');
        expect(() => { groupsOf(source).setBy([book]); }).toThrow('No name.');
        const row = rowOf(source, '3');
        expect(() => { source.replaceRow(row, { ...row, amount: 25 }); }).toThrow('No name.');
        expect([source.snapshot() === before, groupsOf(source).by[0]?.name]).toEqual([true, 'Desk']);
        failing = false;
        source.replaceRow(row, { ...row, amount: 25 });
        expect([ids(source), rowOf(source, '+Rates').amount]).toEqual([['+Credit', '2', '4', '+Rates', '1', '3', '5'], 56]);
    });

    it('has no groups without a grouping', () => {
        expect(GridSource.from(lines()).groups).toBeUndefined();
    });
});
