// Layer 1 (ADR-0858 section 5): what a source made with `trackUnsaved` keeps of the user's own writes, what a save, a discard
// and live data do to it, and which cells it marks. The C# core's counterpart is
// dotnet/tests/ExGrid.Tests/UnsavedChangesTests.cs.
import { Temporal } from 'temporal-polyfill';
import { describe, expect, it, vi } from 'vitest';
import type { GridColumn } from '../src/dom/grid-column';
import { itemAt } from '../src/must';
import { GridSource } from '../src/source/grid-source';
import type { TrackedGridSource } from '../src/source/in-memory-source';
import type { RowKey } from '../src/source/row-key';
import type { UnsavedRows } from '../src/source/unsaved-changes';

interface Order {
    readonly id: string;
    readonly book: string;
    readonly price: number;
    readonly settles?: Temporal.PlainDate;
}

interface Account { readonly id: string; readonly under: string | null; readonly amount: number }
const node = (id: string, parent: string | null, amount = 0): Account => ({ id, under: parent, amount });

const order = (id: string, book = 'Rates', price = 1): Order => ({ id, book, price });
const columns: readonly GridColumn<Order>[] = [
    { name: 'Id', type: 'text', value: row => row.id },
    { name: 'Book', type: 'text', value: row => row.book },
    { name: 'Price', type: 'number', value: row => row.price },
];

function tracked(ids = 'abcd'): TrackedGridSource<Order> {
    const source = GridSource.from(ids.split('').map(id => order(id)), { rowKey: row => row.id, trackUnsaved: true });
    source.setColumns(columns);
    source.gatherInterval = 0;
    return source;
}
const shown = (source: TrackedGridSource<Order>): readonly Order[] => source.snapshot().window;
const ids = (source: TrackedGridSource<Order>): string => shown(source).map(row => row.id).join('');
const under = (source: TrackedGridSource<Order>, id: string): Order => itemAt(shown(source).filter(row => row.id === id), 0);
const edit = (source: TrackedGridSource<Order>, id: string, change: Partial<Order>): void => { source.replaceRow(under(source, id), { ...under(source, id), ...change }); };
const remove = (source: TrackedGridSource<Order>, taken: string): void => { source.deleteRows(taken.split('').map(id => under(source, id))); };
const brief = ({ added, changed, deleted, lost }: UnsavedRows<Order>): string =>
    `+${added.map(row => row.id).join('')} ~${changed.map(({ after }) => after.id).join('')} -${deleted.map(row => row.id).join('')} !${lost.map(row => row.id).join('')}`;
const marks = (source: TrackedGridSource<Order>, id: string): string =>
    columns.filter(column => source.unsaved.cellState(under(source, id), column) === 'modified').map(column => column.name).join(',');

describe('Unsaved Changes (ADR-0858 section 5)', () => {
    it('ED-85: tells the rows added, changed and deleted by the user, each once, with the version loaded', () => {
        const source = tracked();
        edit(source, 'a', { price: 2 });
        edit(source, 'a', { price: 3 });
        source.insertRows([order('n')], { before: under(source, 'b') });
        edit(source, 'n', { book: 'FX' });
        remove(source, 'c');
        const { current } = source.unsaved;
        expect(brief(current)).toBe('+n ~a -c !');
        expect(current.count).toBe(3);
        expect(current.changed).toEqual([{ before: order('a'), after: order('a', 'Rates', 3), overtaken: false }]);
        expect(current.added).toEqual([order('n', 'FX')]);
    });

    it('ED-85: a value typed back, and a row added and deleted, leave nothing unsaved', () => {
        const source = tracked();
        edit(source, 'a', { settles: Temporal.PlainDate.from('2026-12-24') });
        source.unsaved.saved(source.unsaved.current);
        edit(source, 'a', { price: 2 });
        edit(source, 'a', { price: 1, settles: Temporal.PlainDate.from('2026-12-24') });
        source.insertRows([order('n')]);
        remove(source, 'n');
        expect(source.unsaved.current.count).toBe(0);
        expect(marks(source, 'a')).toBe('');
    });

    it('ED-85: a Replace All\'s rows are the user\'s own', () => {
        const source = tracked();
        source.replace({ text: 'Rates', matchCase: false, wholeCell: true, replacement: 'FX', columns: ['Book'], editableColumns: ['Book'], rowSequenceVersion: source.snapshot().rowSequenceVersion },
            (row, _, text) => ({ row: { ...row, book: text } }));
        expect(brief(source.unsaved.current)).toBe('+ ~abcd - !');
    });

    it('ED-86: marks the cells whose value is another, every cell of a row added, and none once saved', () => {
        const source = tracked();
        edit(source, 'a', { price: 2 });
        source.insertRows([order('n')]);
        expect([marks(source, 'a'), marks(source, 'b'), marks(source, 'n')]).toEqual(['Price', '', 'Id,Book,Price']);
        const before = source.unsaved.cellState;
        source.unsaved.saved(source.unsaved.current);
        expect([marks(source, 'a'), marks(source, 'n')]).toEqual(['', '']);
        expect(source.unsaved.cellState, 'another function, so the grid paints the marks again').not.toBe(before);
    });

    it('ED-87: what the user does while a save is under way stays unsaved, against what was saved', () => {
        const source = tracked();
        edit(source, 'a', { price: 2 });
        edit(source, 'b', { price: 2 });
        source.insertRows([order('n'), order('m')]);
        remove(source, 'c');
        const taken = source.unsaved.current;
        edit(source, 'a', { price: 5 });
        edit(source, 'b', { price: 1 });
        edit(source, 'n', { price: 7 });
        remove(source, 'm');
        source.insertRows([order('c', 'FX')]);
        source.unsaved.saved(taken);
        const { current } = source.unsaved;
        expect(brief(current)).toBe('+c ~abn -m !');
        expect(current.changed.map(({ before, after }) => [before.price, after.price])).toEqual([[2, 5], [2, 1], [1, 7]]);
    });

    it('ED-88: discard puts every row back where it stood, as one change', () => {
        const source = tracked('abcdef');
        const loaded = shown(source);
        remove(source, 'b');
        remove(source, 'cf');
        edit(source, 'd', { price: 9 });
        source.insertRows([order('n')], { before: under(source, 'a') });
        remove(source, 'a');
        const heard = vi.fn<() => void>();
        source.subscribe(heard);
        source.unsaved.discard();
        expect(ids(source)).toBe('abcdef');
        expect(shown(source).every((row, i) => row === loaded[i]), 'the rows loaded, by identity').toBe(true);
        expect(heard).toHaveBeenCalledTimes(1);
        expect(source.unsaved.current.count).toBe(0);
    });

    it('ED-89: a live change keeps the user\'s own values on top of the server\'s row, and is not unsaved itself', () => {
        const source = tracked();
        edit(source, 'a', { book: 'FX' });
        source.apply({ changed: [order('a', 'Rates', 50), order('b', 'Rates', 60)] });
        expect(under(source, 'a')).toEqual(order('a', 'FX', 50));
        expect(marks(source, 'a')).toBe('Book');
        expect(source.unsaved.current.changed).toEqual([{ before: order('a', 'Rates', 50), after: order('a', 'FX', 50), overtaken: true }]);
        source.unsaved.discard();
        expect(under(source, 'a')).toEqual(order('a', 'Rates', 50));
    });

    it('ED-89: the save come back over the live connection first, and `saved` after it, leave nothing unsaved', () => {
        const source = tracked();
        edit(source, 'a', { book: 'FX' });
        source.insertRows([order('n')]);
        remove(source, 'b');
        const taken = source.unsaved.current;
        source.apply({ changed: [order('a', 'FX')], added: [order('n')], removedKeys: ['b'] });
        expect(source.unsaved.current.count).toBe(0);
        source.unsaved.saved(taken);
        expect([brief(source.unsaved.current), ids(source), marks(source, 'n')]).toEqual(['+ ~ - !', 'acdn', '']);
    });

    it('ED-89: a live change while the save is under way is kept, with what was saved on top', () => {
        const source = tracked();
        edit(source, 'a', { book: 'FX' });
        const taken = source.unsaved.current;
        source.apply({ changed: [order('a', 'Rates', 50)] });
        source.unsaved.saved(taken);
        expect([source.unsaved.current.count, under(source, 'a'), marks(source, 'a')]).toEqual([0, order('a', 'FX', 50), '']);
    });

    it('ED-89: a row the user deleted stays deleted through a live change, and one the server took out is told as lost', () => {
        const source = tracked();
        remove(source, 'b');
        edit(source, 'c', { price: 2 });
        source.apply({ changed: [order('b', 'Rates', 8)], removedKeys: ['c'] });
        expect([ids(source), brief(source.unsaved.current)]).toEqual(['ad', '+ ~ -b !c']);
        expect(source.unsaved.current.deleted).toEqual([order('b', 'Rates', 8)]);
        source.unsaved.discard();
        expect([ids(source), brief(source.unsaved.current)]).toEqual(['abd', '+ ~ - !']);
    });

    it('ED-89: a whole new list is the server\'s, with the user\'s changes on top of it', () => {
        const source = tracked();
        edit(source, 'a', { book: 'FX' });
        remove(source, 'b');
        source.insertRows([order('n'), order('m')], { after: under(source, 'c') });
        edit(source, 'd', { price: 3 });
        source.replaceAll([order('z'), order('c'), order('b'), order('a', 'Rates', 50)]);
        expect([ids(source), brief(source.unsaved.current)]).toEqual(['zcnma', '+nm ~a -b !d']);
        expect(under(source, 'a')).toEqual(order('a', 'FX', 50));
    });

    it('ED-89: rows of a class are put together by the Consumer\'s own function, or the change is refused and nothing moves', () => {
        class Held {
            readonly id: string;
            readonly mine: number;
            readonly live: number;
            constructor(id: string, mine: number, live: number) {
                this.id = id;
                this.mine = mine;
                this.live = live;
            }
        }
        const rows = [new Held('a', 0, 0)];
        const options = { rowKey: (row: Held): RowKey => row.id } as const;
        const plain = GridSource.from(rows, { ...options, trackUnsaved: true });
        const own = GridSource.from(rows, { ...options, trackUnsaved: { rebase: (mine, _, theirs) => mine.mine === theirs.mine ? theirs : new Held(mine.id, mine.mine, theirs.live) } });
        for (const source of [plain, own]) {
            source.setColumns([{ name: 'Mine', type: 'number', value: row => row.mine }]);
            source.gatherInterval = 0;
            source.replaceRow(itemAt(rows, 0), new Held('a', 7, 0));
        }
        expect(() => { plain.apply({ changed: [new Held('a', 0, 5)] }); }).toThrow(/rebase/);
        expect(plain.unsaved.current.changed).toMatchObject([{ before: { live: 0 }, after: { mine: 7, live: 0 } }]);
        own.apply({ changed: [new Held('a', 0, 5)] });
        expect(own.snapshot().window).toMatchObject([{ mine: 7, live: 5 }]);
        own.apply({ changed: [new Held('a', 7, 6)] });
        expect(own.unsaved.current.count).toBe(0);
    });

    it('ED-85: listeners hear it once a change, a row out of sight included, and `current` is one object between', () => {
        const source = tracked();
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'equals', value: 'Rates' }] } } });
        const heard = vi.fn<() => void>();
        source.unsaved.subscribe(heard);
        source.insertRows([order('n', 'FX')]);
        expect(heard).toHaveBeenCalledTimes(1);
        expect(source.unsaved.current).toBe(source.unsaved.current);
        source.apply({ changed: [order('b', 'Rates', 8)] });
        expect(heard, 'live data of a row the user has not touched').toHaveBeenCalledTimes(1);
    });

    it('ED-85, ADR-0861: in a tree a parent is marked by its own cells, its branch comes back whole, and a live row under a parent deleted is refused with nothing moved', () => {
        const source = GridSource.from([node('A', null), node('B', 'A', 1), node('C', 'A', 2), node('D', null, 5)], {
            rowKey: row => row.id, trackUnsaved: true,
            tree: { parentKey: row => row.under, parentRow: ({ row, leaves }) => ({ ...row, amount: leaves.reduce((sum, leaf) => sum + leaf.amount, 0) }) },
        });
        const id: GridColumn<Account> = { name: 'Id', type: 'text', value: row => row.id };
        const amount: GridColumn<Account> = { name: 'Amount', type: 'number', value: row => row.amount };
        source.setColumns([id, amount]);
        source.gatherInterval = 0;
        const window = (): readonly Account[] => source.snapshot().window;
        const brieflyTold = (): string => { const { added, changed, deleted } = source.unsaved.current; return `+${added.length.toString()} ~${changed.length.toString()} -${deleted.length.toString()}`; };
        source.replaceRow(itemAt(window(), 1), node('B', 'A', 10));
        expect([itemAt(window(), 0).amount, source.unsaved.cellState(itemAt(window(), 0), amount), source.unsaved.cellState(itemAt(window(), 1), amount)]).toEqual([12, 'normal', 'modified']);
        source.deleteRows(window().slice(0, 3));
        expect([window().map(row => row.id).join(''), brieflyTold()]).toEqual(['D', '+0 ~0 -3']);
        expect(() => { source.apply({ added: [node('E', 'A', 3)] }); }).toThrow(/ADR-0861/u);
        expect([window().map(row => row.id).join(''), brieflyTold()]).toEqual(['D', '+0 ~0 -3']);
        source.unsaved.discard();
        expect([window().map(row => row.id).join(''), itemAt(window(), 0).amount, brieflyTold()]).toEqual(['ABCD', 3, '+0 ~0 -0']);
    });

    it('ED-85: a source without a Row Key refuses to track', () => {
        expect(() => GridSource.from([order('a')], { trackUnsaved: true })).toThrow(/Row Key/);
    });
});
