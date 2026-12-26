// A tree in `GridSource.from` (ADR-0861): rows under the row their parentKey names, what is open held by the source, and a
// parent's figures made of what the Filter left under it. The C# source's counterpart is
// dotnet/tests/ExGrid.Tests/RowTreeTests.cs, which makes the same rows and says the same of them.
import { describe, expect, it } from 'vitest';
import { defined } from '../src/must';
import type { QueryColumn } from '../src/query/columns';
import type { GridFilter } from '../src/query/filter';
import { GridUndoStack } from '../src/history/undo-stack';
import { GridSource } from '../src/source/grid-source';
import type { InMemorySourceOptions, TreeGridSource } from '../src/source/in-memory-source';
import type { GridRowTree } from '../src/source/row-tree';
import { FakeClock } from './fake-clock';

interface Account {
    readonly id: string;
    readonly under: string | null;
    readonly name: string;
    readonly amount: number | undefined;
}

const account = (id: string, under: string | null, name: string, amount?: number): Account => ({ id, under, name, amount });
// Assets (Cash (Yen 30, Dollars 10), Loans 5), Income (Fees 7).
const accounts = (): Account[] => [
    account('A', null, 'Assets'), account('I', null, 'Income'), account('C', 'A', 'Cash'), account('L', 'A', 'Loans', 5),
    account('Y', 'C', 'Yen', 30), account('F', 'I', 'Fees', 7), account('D', 'C', 'Dollars', 10),
];

const name: QueryColumn<Account> = { name: 'Name', type: 'text', value: row => row.name };
const amount: QueryColumn<Account> = { name: 'Amount', type: 'number', value: row => row.amount };

const rolledUp: GridRowTree<Account>['parentRow'] = node => {
    const sum = node.aggregate('sum', row => row.amount);
    return { ...node.row, amount: sum.kind === 'number' ? sum.number : undefined };
};

const withItsOwn: GridRowTree<Account>['parentRow'] = node => {
    const sum = node.aggregate('sum', row => row.amount, 'rows');
    return { ...node.row, amount: sum.kind === 'number' ? sum.number : undefined };
};

type Source = TreeGridSource<Account>;
const sourceOf = (tree: Partial<GridRowTree<Account>> = {}, rows = accounts(), options: InMemorySourceOptions<Account> = {}): Source => {
    const source = GridSource.from(rows, { clock: new FakeClock(), ...options, rowKey: row => row.id, tree: { parentKey: row => row.under, ...tree } });
    source.setColumns([name, amount]);
    source.gatherInterval = 0;
    return source;
};
const ids = (source: Source): string => source.snapshot().window.map(row => row.id).join('');
const version = (source: Source): number => source.snapshot().rowSequenceVersion;
const rowOf = (source: Source, id: string): Account => defined(source.snapshot().window.find(row => row.id === id), `row ${id}`);
const named = (value: string): GridFilter => ({ columns: { Name: { clauses: [{ operator: 'equals', value }] } } });
const heard = (source: Source): (() => number) => {
    let count = 0;
    source.subscribe(() => { count++; });
    return () => count;
};

describe('rows as a tree', () => {
    it('ADR-0861: each row stands under the one its parentKey names, siblings in the source\'s order, and says how deep and whether it is open', () => {
        const source = sourceOf();
        expect(ids(source)).toBe('ACYDLIF');
        const { window } = source.snapshot();
        expect(window.map(source.tree.depthOf)).toEqual([0, 1, 2, 2, 1, 0, 1]);
        expect(window.map(source.tree.isOpen)).toEqual([true, true, undefined, undefined, undefined, true, undefined]);
        expect(source.snapshot().totalCount).toBe(7);
    });

    it('ADR-0861, ADR-0710: a closed row\'s rows are out of the Window, what is open outlives a Sort and a Filter, and the version moves with the rows shown', () => {
        const source = sourceOf();
        const before = version(source);
        source.tree.setOpen(rowOf(source, 'C'), false);
        expect([ids(source), version(source)]).toEqual(['ACLIF', before + 1]);
        source.tree.setOpen(rowOf(source, 'C'), false);
        expect(version(source)).toBe(before + 1);
        source.setSorts([{ column: 'Name', direction: 'descending' }]);
        expect(ids(source)).toBe('IFALC');
        source.setFilter(named('Fees'));
        source.setFilter(undefined);
        expect(ids(source)).toBe('IFALC');
        source.tree.setOpen(rowOf(source, 'C'), true);
        expect(ids(source)).toBe('IFALCYD');
    });

    it('ADR-0861: openLevels opens so many, at first and later, and openTo opens what a row stands under', () => {
        const source = sourceOf({ openLevels: 0 });
        expect(ids(source)).toBe('AI');
        source.tree.openLevels(1);
        expect(ids(source)).toBe('ACLIF');
        source.tree.openLevels(0);
        source.tree.openTo('D');
        expect(ids(source)).toBe('ACYDLI');
        expect(() => { source.tree.openTo('?'); }).toThrow(/no row under the Row Key '\?'/);
        expect(() => { source.tree.openLevels(-1); }).toThrow(/whole number/);
        expect(() => { source.tree.setOpen(account('Z', null, ''), true); }).toThrow(/not one this source holds/);
    });

    it('ADR-0861, ADR-0711: the open rows say how far they reach, and how deep the tree is', () => {
        const spans = sourceOf().snapshot().groupSpans;
        expect(spans).toEqual({ levels: 2, spans: [{ position: 0, through: 4 }, { position: 1, through: 3 }, { position: 5, through: 6 }] });
        expect(sourceOf({ holdParentRows: false }).snapshot().groupSpans).toBeUndefined();
    });
});

describe('a Filter over a tree', () => {
    it('ADR-0861: a row that matches is shown under all its parents, and nothing else is', () => {
        const source = sourceOf();
        source.setFilter(named('Yen'));
        expect(ids(source)).toBe('ACY');
        source.setFilter(named('Cash'));
        expect(ids(source)).toBe('AC');
        // Nothing stands under it now, so it has no toggle.
        expect(source.tree.isOpen(rowOf(source, 'C'))).toBeUndefined();
    });

    it('ADR-0861: filterKeeps \'branches\' keeps every row under a match too', () => {
        const source = sourceOf({ filterKeeps: 'branches', parentRow: rolledUp }, accounts(), { trailingRows: left => [account('T', null, 'Total', left.length)] });
        source.setFilter(named('Cash'));
        expect(ids(source)).toBe('ACYDT');
        expect([rowOf(source, 'A').amount, rowOf(source, 'T').amount]).toEqual([40, 3]);
    });

    it('ADR-0861: a parent\'s figures are of the rows the Filter left, and a parent shown only for its place counts nothing of its own', () => {
        const rows = [account('A', null, 'Assets', 100), account('Y', 'A', 'Yen', 30), account('D', 'A', 'Dollars', 10)];
        const source = sourceOf({ parentRow: withItsOwn }, rows);
        expect(rowOf(source, 'A').amount).toBe(140);
        source.setFilter(named('Yen'));
        expect(rowOf(source, 'A').amount).toBe(30);
    });
});

describe('a parent\'s figures', () => {
    it('ADR-0861, ADR-0130: parentRow answers the row shown, over the rows with no children, exact, whether open or not', () => {
        const source = sourceOf({ parentRow: rolledUp });
        expect(source.snapshot().window.map(row => row.amount)).toEqual([45, 40, 30, 10, 5, 7, 7]);
        source.tree.openLevels(0);
        expect(source.snapshot().window.map(row => row.amount)).toEqual([45, 7]);
        const tenths = sourceOf({ parentRow: rolledUp }, [account('A', null, 'A'), account('1', 'A', 'x', 0.1), account('2', 'A', 'y', 0.2)]);
        expect(rowOf(tenths, 'A').amount).toBe(0.3);
    });

    it('ADR-0861: siblings are ordered by the Sort read from the rows as shown, those it calls equal in the source\'s order', () => {
        const source = sourceOf({ parentRow: rolledUp });
        source.setSorts([{ column: 'Amount', direction: 'ascending' }]);
        expect(ids(source)).toBe('IFALCDY');
        const level = sourceOf({}, [account('B', null, 'same'), account('A', null, 'same')]);
        level.setSorts([{ column: 'Name', direction: 'descending' }]);
        expect(ids(level)).toBe('BA');
    });

    it('ADR-0861: nodeOf names the row held under a made one, which is what an edit is built on; an edit built on the made one is refused', () => {
        const source = sourceOf({ parentRow: rolledUp });
        const shown = rowOf(source, 'C');
        const node = defined(source.tree.nodeOf(shown), 'the node');
        expect([node.row.amount, node.depth, node.open, node.rows.map(row => row.id), node.leaves.map(row => row.id)]).toEqual([undefined, 1, true, ['C', 'Y', 'D'], ['Y', 'D']]);
        expect(() => { source.replaceRow(shown, { ...shown, name: 'Money' }); }).toThrow(/tree\.nodeOf\(row\)\.row/);
        source.replaceRow(node.row, { ...node.row, name: 'Money' });
        expect([rowOf(source, 'C').name, rowOf(source, 'C').amount]).toEqual(['Money', 40]);
        expect(source.tree.nodeOf(account('Z', null, ''))).toBeUndefined();
    });

    it('ADR-0858, ADR-0861: a parent shown with its figures stands for the row held, so rows go beside it and it is taken out with the rows under it', () => {
        const rows = accounts();
        const source = sourceOf({ parentRow: rolledUp }, rows);
        const cash = rowOf(source, 'C');
        source.insertRows([account('N', 'A', 'New', 1)], { before: cash });
        expect(ids(source)).toBe('ANCYDLIF');
        const branch = source.ownRowsAt([{ start: 2, count: 3 }], version(source));
        expect(branch).toEqual([rows[2], rows[4], rows[6]]);
        expect(branch[0]).toBe(rows[2]);
        // A parent without the rows under it would leave no tree, and the row held beside the row shown is one row twice.
        expect(() => { source.deleteRows([cash]); }).toThrow(/ADR-0861/u);
        expect(() => { source.deleteRows([cash, ...branch]); }).toThrow(/deleted twice/u);
        expect(ids(source)).toBe('ANCYDLIF');
        source.deleteRows([rowOf(source, 'C'), rowOf(source, 'Y'), rowOf(source, 'D')]);
        expect(ids(source)).toBe('ANLIF');
        expect(rowOf(source, 'A').amount).toBe(6);
    });

    it('ADR-0861: what parentRow answers is a new row under the same key, or is refused by name', () => {
        expect(() => sourceOf({ parentRow: node => ({ ...node.row, id: 'other' }) })).toThrow(/keeps its key/);
        const one = account('A', null, 'once');
        const source = sourceOf({ parentRow: node => (node.row.id === 'A' ? one : node.row) });
        expect(() => { source.tree.setOpen(rowOf(source, 'A'), false); }).toThrow(/an object it had answered before/);
        // And nothing of the refused gesture was taken.
        expect(source.tree.isOpen(rowOf(source, 'A'))).toBe(true);
    });

    it('ADR-0861, ADR-0003: only the parents over a changed row are made again', () => {
        const source = sourceOf({ parentRow: rolledUp });
        const [cash, income] = [rowOf(source, 'C'), rowOf(source, 'I')];
        const before = version(source);
        source.apply({ changed: [account('Y', 'C', 'Yen', 31)] });
        expect([rowOf(source, 'C') === cash, rowOf(source, 'I') === income, rowOf(source, 'A').amount, version(source)]).toEqual([false, true, 46, before]);
    });
});

describe('live data under a tree', () => {
    it('ADR-0861, ADR-0141: a row added or moved goes under its parent, and one that would leave no tree refuses the whole batch', () => {
        const source = sourceOf();
        source.apply({ added: [account('E', 'L', 'Euro', 1)] });
        expect(ids(source)).toBe('ACYDLEIF');
        source.apply({ changed: [account('C', 'I', 'Cash')] });
        expect(ids(source)).toBe('ALEICYDF');
        expect(() => { source.apply({ added: [account('G', '?', 'Lost')] }); }).toThrow(/'G' stands under '\?', and no row has that key/);
        expect(() => { source.apply({ changed: [account('I', 'Y', 'Income')] }); }).toThrow(/stands under itself/);
        expect(() => { source.apply({ removedKeys: ['L'] }); }).toThrow(/'E' stands under 'L'/);
        expect(ids(source)).toBe('ALEICYDF');
        source.apply({ removedKeys: ['L', 'E'] });
        expect(ids(source)).toBe('AICYDF');
        source.replaceAll([account('A', null, 'Assets'), account('Y', 'A', 'Yen', 1)]);
        expect(ids(source)).toBe('AY');
    });

    it('ADR-0861: a closed row whose last child goes, or whose first comes, is heard, since its toggle does', () => {
        const source = sourceOf({ openLevels: 0 });
        const count = heard(source);
        const income = rowOf(source, 'I');
        const before = version(source);
        source.apply({ removedKeys: ['F'] });
        expect([count(), rowOf(source, 'I') === income, source.tree.isOpen(income), version(source)]).toEqual([1, true, undefined, before]);
        source.apply({ added: [account('F', 'I', 'Fees', 7)] });
        expect([count(), source.tree.isOpen(income)]).toEqual([2, false]);
    });

    it('ADR-0861: a change to a parent shown only for its place is shown, and one inside a closed row is not heard', () => {
        const source = sourceOf();
        source.setFilter(named('Yen'));
        source.apply({ changed: [account('A', null, 'Assets, all')] });
        expect(rowOf(source, 'A').name).toBe('Assets, all');
        source.setFilter(undefined);
        source.tree.openLevels(0);
        const count = heard(source);
        source.apply({ changed: [account('Y', 'C', 'Yen', 31)] });
        expect(count()).toBe(0);
    });

    it('ADR-0861: opening a row puts out nothing a live change has gathered', () => {
        const source = sourceOf({ openLevels: 0 });
        source.gatherInterval = 1000;
        source.apply({ added: [account('X', null, 'Extra')] });
        source.apply({ added: [account('Z', 'A', 'Later')] });
        source.tree.setOpen(rowOf(source, 'A'), true);
        expect(ids(source)).toBe('ACLIX');
        source.publishGathered();
        expect(ids(source)).toBe('ACLZIX');
    });

    it('ADR-0861: a row that says it has children draws a closed toggle before they are in hand, and shows them once they are', () => {
        const source = sourceOf({ hasChildren: row => row.id === 'L' });
        const loans = rowOf(source, 'L');
        expect(source.tree.isOpen(loans)).toBe(false);
        source.tree.setOpen(loans, true);
        expect([source.tree.isOpen(loans), ids(source)]).toEqual([true, 'ACYDLIF']);
        source.apply({ added: [account('E', 'L', 'Euro', 1)] });
        expect(ids(source)).toBe('ACYDLEIF');
    });

    it('ADR-0861, ADR-0141: under the Change Highlight the tree answers for the Query committed, not the publication before it', () => {
        const source = sourceOf();
        expect(source.cellChangedAt).toBeDefined();
        source.gatherInterval = 1000;
        source.apply({ changed: [account('Y', 'C', 'Yen', 31)] });
        source.apply({ changed: [account('D', 'C', 'Dollars', 11)] });
        source.setFilter(named('Cash'));
        expect([ids(source), source.tree.isOpen(rowOf(source, 'C'))]).toEqual(['AC', undefined]);
    });
});

describe('what a tree is asked with', () => {
    it('ADR-0861: a chain as deep as the data is a tree too', () => {
        const deep = Array.from({ length: 20_000 }, (_, i) => account(String(i), i === 0 ? null : String(i - 1), 'link', 1));
        const source = sourceOf({ openLevels: 1 }, deep.toReversed());
        expect(source.snapshot().totalCount).toBe(2);
        source.tree.openTo('300');
        expect([source.snapshot().totalCount, source.snapshot().groupSpans?.levels]).toEqual([301, 19_999]);
    });

    it('ADR-0861: no Row Key, a grouping beside it, a missing parent, a ring, and options of another kind are refused by name', () => {
        const tree = { parentKey: (row: Account) => row.under };
        expect(() => GridSource.from(accounts(), { tree })).toThrow(/needs a Row Key/);
        expect(() => GridSource.from(accounts(), { rowKey: row => row.id, tree, grouping: { by: [name], groupRow: () => account('g', null, '') } })).toThrow(/not both/);
        expect(() => sourceOf({}, [account('A', 'B', '')])).toThrow(/'A' stands under 'B', and no row has that key/);
        expect(() => sourceOf({}, [account('A', 'B', ''), account('B', 'A', '')])).toThrow(/stands under itself/);
        expect(() => sourceOf({ filterKeeps: 'all' as unknown as 'parents' })).toThrow(/'parents' or 'branches'/);
    });

    it('ADR-0861, ADR-0332: a Replace All writes a parent\'s own value on the row held, and never a figure of the rows under it', () => {
        const source = sourceOf({ parentRow: rolledUp }, [account('A', null, '40 accounts'), account('Y', 'A', 'Yen', 40)]);
        const answer = source.replace({
            text: '40', replacement: '41', matchCase: false, wholeCell: false, columns: ['Name', 'Amount'], editableColumns: ['Name', 'Amount'], rowSequenceVersion: version(source),
        }, (row, column, text) => ({ row: column === 'Name' ? { ...row, name: text } : { ...row, amount: Number(text) } }));
        expect(answer.changes.map(({ before, after }) => [before.id, before.amount, after.name, after.amount])).toEqual([['A', undefined, '41 accounts', undefined], ['Y', 40, 'Yen', 41]]);
        expect(rowOf(source, 'A').amount).toBe(41);
    });
});

const undoable = (tree: Partial<GridRowTree<Account>> = {}): { readonly source: Source; readonly history: GridUndoStack } => {
    const history = new GridUndoStack();
    return { source: sourceOf(tree, accounts(), { history }), history };
};

describe('undo in a tree (ADR-0790)', () => {
    it('ADR-0790 section 5: a branch taken out comes back whole, each row under its parent and where it stood', () => {
        const { source, history } = undoable({ parentRow: rolledUp });
        const cash = rowOf(source, 'C');
        source.deleteRows([cash, rowOf(source, 'D'), rowOf(source, 'Y')]);
        expect(ids(source)).toBe('ALIF');
        expect(rowOf(source, 'A').amount).toBe(5);
        expect(history.undo()).toEqual({ kind: 'done' });
        expect(ids(source)).toBe('ACYDLIF');
        expect(rowOf(source, 'A').amount).toBe(45);
        // The rows held come back, never the ones parentRow made of them.
        expect(defined(source.tree.nodeOf(rowOf(source, 'C')), 'Cash').row.amount).toBeUndefined();
        expect(history.redo()).toEqual({ kind: 'done' });
        expect(ids(source)).toBe('ALIF');
    });

    it('ADR-0790 section 6: a row that a live change has put another under since is not taken out from over it', () => {
        const { source, history } = undoable();
        source.insertRows([account('P', 'I', 'Pensions')]);
        source.apply({ added: [account('Q', 'P', 'Of the state', 3)] });
        const answer = history.undo();
        expect(answer).toEqual({ kind: 'refused', row: rowOf(source, 'Q') });
        expect(ids(source)).toBe('ACYDLIFPQ');
        expect(history.canUndo).toBe(false);
    });

    it('ADR-0790 section 6: a row whose parent a live change has taken away since does not come back alone', () => {
        const { source, history } = undoable();
        source.deleteRows([rowOf(source, 'F')]);
        source.apply({ removedKeys: ['I'] });
        expect(history.undo()).toEqual({ kind: 'refused' });
        expect(ids(source)).toBe('ACYDL');
    });

    it('ADR-0790 section 6: an edit that moved a row under another is undone, and is refused once its parent has gone', () => {
        const { source, history } = undoable();
        const loans = rowOf(source, 'L');
        source.replaceRow(loans, { ...loans, under: 'I' });
        expect(ids(source)).toBe('ACYDILF');
        expect(history.undo()).toEqual({ kind: 'done' });
        expect(ids(source)).toBe('ACYDLIF');
        expect(history.redo()).toEqual({ kind: 'done' });
        source.apply({ removedKeys: ['A', 'C', 'Y', 'D'] });
        expect(history.undo()).toEqual({ kind: 'refused', row: rowOf(source, 'L') });
        expect(ids(source)).toBe('ILF');
    });
});
