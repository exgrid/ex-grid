// Layer 1: rows .NET answers a question with, sent a part at a time (ADR-0980), as the bridge reads them. A copy names the
// columns it reads and is sent their values alone; a chart or a write reads whole rows, which may be handed back.
import { describe, expect, it } from 'vitest';
import { DotNetSource, type DotNetHandle } from '../src/dotnet-source';
import { ColumnSet, RowSet, type BlazorRow, type CopiedCells, type WireColumn } from '../src/wire-rows';

const book: WireColumn = {
    name: 'Book', type: 'text', header: 'Book', width: { px: 120, minPx: 40, maxPx: 400 }, editable: true, align: 'auto', headerAlign: 'auto',
    filterUi: 'condition', dateType: 'dateTime', queryable: true, format: null,
};
const notional: WireColumn = { ...book, name: 'Notional', header: 'Notional', type: 'number', format: 'N2 en-GB', editable: false };

type Answer = (method: string, args: readonly unknown[]) => unknown;

function sourceOf(answer: Answer): {
    readonly source: DotNetSource; readonly columns: ColumnSet; readonly calls: { readonly method: string; readonly args: readonly unknown[] }[];
    readonly released: number[]; readonly collect: (object: BlazorRow | CopiedCells) => void; readonly registered: (BlazorRow | CopiedCells)[];
} {
    const calls: { readonly method: string; readonly args: readonly unknown[] }[] = [];
    const dotnet: DotNetHandle = {
        invokeMethodAsync: (method, ...args) => {
            calls.push({ method, args });
            return new Promise(resolve => { resolve(answer(method, args)); });
        },
    };
    const columns = new ColumnSet();
    columns.take([book, notional], 1);
    const released: number[] = [];
    const registered: (BlazorRow | CopiedCells)[] = [];
    let collected: (held: number) => void;
    const rows = new RowSet(given => {
        collected = given;
        return { register: object => { registered.push(object); } };
    }, ids => { released.push(...ids); });
    const source = new DotNetSource(dotnet, rows, columns, { generation: 7, rowKey: false, vouchesDistinctRows: false, finds: false },
        () => { throw new Error('No Find step is asked here.'); });
    return { source, columns, calls, released, registered, collect: object => { collected(registered.indexOf(object) + 1); } };
}

const never = new AbortController().signal;

describe('the rows of a copy, sent a part at a time (ADR-0980 CP-45)', () => {
    it('ADR-0980: asks for the copied columns by their places, and for the next part until every row has come, telling how many have', async () => {
        const parts = [
            { cv: 1, of: 5, cells: [1500, '1,500.00', 'Rates', 2500, '2,500.00', 'Credit'] },
            { cv: 1, of: 5, cells: [null, null, 'FX', 1500, '1,500.00', null] },
            { cv: 1, of: 5, cells: [3500, '3,500.00', 'Energy'] },
        ];
        const { source, columns, calls } = sourceOf(() => JSON.stringify(parts.shift()));
        const come: number[] = [];
        const rows = await source.rows({ start: 10, count: 5 }, never, { columns: ['Notional', 'Book'], onProgress: count => { come.push(count); } });
        const [ask, ...more] = calls;
        const id = ask?.args[1];
        expect(ask).toEqual({ method: 'Rows', args: [7, id, 10, 5, [1, 0], 1] });
        expect(more).toEqual([{ method: 'MoreRows', args: [id] }, { method: 'MoreRows', args: [id] }]);
        expect(come).toEqual([2, 4, 5]);
        const [books, notionals] = columns.columns;
        expect(rows.map(row => books?.value(row))).toEqual(['Rates', 'Credit', 'FX', null, 'Energy']);
        expect(rows.map(row => notionals?.value(row))).toEqual([1500, 2500, null, 1500, 3500]);
        expect(notionals?.format?.(3500)).toBe('3,500.00');
    });

    it('ADR-0980: a row read for a copy answers nothing it was not sent: no id, no other column, no state', async () => {
        const { source, columns } = sourceOf(() => JSON.stringify({ cv: 1, of: 1, cells: ['Rates'] }));
        const [row] = await source.rows({ start: 0, count: 1 }, never, { columns: ['Book'] });
        if (row === undefined) throw new Error('The row was read.');
        const [books, notionals] = columns.columns;
        expect(books?.value(row)).toBe('Rates');
        expect(() => notionals?.value(row)).toThrow(/column 1 of a row was read/u);
        for (const member of ['id', 'key', 'cells', 'states', 'withheld', 'table', 'kind', 'marked', 'open', 'depth', 'toggleLabel', 'appearances', 'changedAt', 'notEditable'] as const) {
            expect(() => row[member]).toThrow(/for a copy/u);
        }
    });

    it('ADR-0980: the texts of a copy are kept while a row of it is, as one object, and go with the last; no row is let go in .NET', async () => {
        const { source, columns, registered, collect, released } = sourceOf(() => JSON.stringify({ cv: 1, of: 2, cells: [1500, '1,500.00', 2500, '2,500.00'] }));
        await source.rows({ start: 0, count: 2 }, never, { columns: ['Notional'] });
        expect([registered.length, columns.textCount('Notional')]).toEqual([1, 2]);
        const [copied] = registered;
        if (copied === undefined) throw new Error('The copy was registered.');
        collect(copied);
        await Promise.resolve();
        expect([columns.textCount('Notional'), released]).toEqual([0, []]);
    });

    it('ADR-0980, spine 6: a part read by columns replaced since is given up with the parts before it, called off, and the question asked again', async () => {
        const at = sourceOf(method => {
            if (method === 'Cancel') return null;
            const asked = at.calls.filter(call => call.method === 'Rows').length;
            if (asked === 2) return JSON.stringify({ cv: 2, of: 2, cells: ['Rates', 'Credit'] });
            // The Consumer takes the first column away between the two parts of the first answer.
            if (method === 'MoreRows') at.columns.take([book], 2);
            return JSON.stringify({ cv: 1, of: 2, cells: ['Rates'] });
        });
        const rows = await at.source.rows({ start: 0, count: 2 }, never, { columns: ['Book'] });
        expect(rows.map(row => at.columns.columns[0]?.value(row))).toEqual(['Rates', 'Credit']);
        const [first, , , again] = at.calls;
        expect(at.calls.map(call => call.method)).toEqual(['Rows', 'MoreRows', 'Cancel', 'Rows']);
        expect(at.calls[2]?.args).toEqual([first?.args[1]]);
        expect(again?.args.slice(4)).toEqual([[0], 2]);
    });

    it('ADR-0980 CP-40: a copy given up between two parts is called off in .NET and asks for no more', async () => {
        const copy = new AbortController();
        const { source, calls } = sourceOf(() => JSON.stringify({ cv: 1, of: 3, cells: ['Rates'] }));
        const rows = source.rows({ start: 0, count: 3 }, copy.signal, { columns: ['Book'], onProgress: () => { copy.abort(new Error('Given up.')); } });
        await expect(rows).rejects.toThrow('Given up.');
        expect(calls.map(call => call.method)).toEqual(['Rows', 'Cancel']);
    });

    it('ADR-0980: a reader that names no columns is sent whole rows, in parts too, each a message that carries rows', async () => {
        const parts = [
            { seq: 1, cv: 1, of: 2, rows: [{ i: 1, c: ['Rates', 1500], t: [null, '1,500.00'] }] },
            { seq: 2, cv: 1, of: 2, rows: [{ i: 2, c: ['Credit', 2500], t: [null, '2,500.00'] }] },
        ];
        const { source, calls } = sourceOf(() => JSON.stringify(parts.shift()));
        const rows = await source.rows({ start: 0, count: 2 }, never);
        expect(calls[0]?.args.slice(4)).toEqual([null, 1]);
        expect(rows.map(row => [row.id, row.cells])).toEqual([[1, ['Rates', 1500]], [2, ['Credit', 2500]]]);
    });

    it('ADR-0980: an answer that stops short of what it said it holds is a defect said by name, never a short copy nor a wait without end', async () => {
        const { source } = sourceOf(method => JSON.stringify({ cv: 1, of: 3, cells: method === 'Rows' ? ['Rates'] : [] }));
        await expect(source.rows({ start: 0, count: 3 }, never, { columns: ['Book'] })).rejects.toThrow('sent 1 rows of 3 and then none');
    });
});
