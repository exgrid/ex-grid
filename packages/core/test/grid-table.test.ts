// Layer 1: the Export Table of a grid (ADR-1004 §1): what of its columns, Header Groups and Row Kinds a file takes, and a
// source's whole result read for it, or refused by name. What a file then holds is the shared cases' (tests/cases/export).
import { describe, expect, it } from 'vitest';
import { ExportError, exportCsv } from '@ex-grid/data';
import { gridTable, readGridTable } from '../src/source/grid-table';
import { actionColumn, markColumn, type GridColumn } from '../src/dom/grid-column';
import { elementAt } from '../src/must';
import type { GridPage, GridQuery } from '../src/source/fetching-source';
import { GridSource } from '../src/source/grid-source';

interface Trade {
    readonly book: string;
    readonly notional: number | null;
}

const columns: readonly GridColumn<Trade>[] = [
    markColumn<Trade>(),
    { name: 'Book', type: 'text', value: trade => trade.book },
    { name: 'Notional', type: 'number', header: 'Notional (EUR)', value: trade => trade.notional, format: value => `€${String(value)}` },
    actionColumn<Trade>('Open', [{ name: 'open', label: 'Open' }]),
];

const trades: readonly Trade[] = [{ book: 'Rates', notional: 30 }, { book: 'Credit', notional: null }, { book: 'Rates', notional: 10 }];

const csv = async (table: Parameters<typeof exportCsv<Trade>>[0], values: 'value' | 'text' = 'value'): Promise<readonly string[]> =>
    (await (await exportCsv(table, { values, byteOrderMark: false })).text()).split('\r\n').slice(0, -1);

interface Call {
    readonly query: GridQuery;
    readonly signal: AbortSignal;
    readonly resolve: (page: GridPage<Trade>) => void;
    readonly reject: (error: unknown) => void;
}

function server(): { readonly source: GridSource<Trade>; readonly calls: Call[] } {
    const calls: Call[] = [];
    const source = GridSource.fetch<Trade>(
        (query, signal) => new Promise((resolve, reject) => { calls.push({ query, signal, resolve, reject }); }), { readAheadRows: 0, onFetchFailed: () => { /* read from the source's state */ } });
    source.setColumns(columns);
    return { source, calls };
}

const settle = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, 0); });

describe('ADR-1004 §1: a grid\'s table', () => {
    it('ADR-1004 §1: the columns in their order under the grid\'s headers, without the Mark Column and an Action Column', async () => {
        const table = gridTable(trades, columns);
        expect(table.columns.map(({ name, header }) => [name, header])).toEqual([['Book', 'Book'], ['Notional', 'Notional (EUR)']]);
        expect(await csv(table)).toEqual(['Book,Notional (EUR)', 'Rates,30', 'Credit,', 'Rates,10']);
        expect(await csv(table, 'text')).toEqual(['Book,Notional (EUR)', 'Rates,€30', 'Credit,', 'Rates,€10']);
        expect(await csv(gridTable(trades.slice(0, 1), columns.toReversed()))).toEqual(['Notional (EUR),Book', '30,Rates']);
    });

    it('ADR-1004 §1: Header Groups are lines above the headers, the highest first, each over those of its columns the file holds', () => {
        const table = gridTable(trades, columns, {
            headerGroups: [
                { label: 'Trade', columns: ['Book', 'Notional', 'Open'], tier: 2 },
                { label: 'Figures', columns: ['Notional'] }, { label: 'Actions', columns: ['Open'] }, { label: '', columns: ['Book'] },
            ],
        });
        expect(table.headerTiers).toEqual([[{ label: 'Trade', firstColumn: 0, columnCount: 2 }], [{ label: 'Figures', firstColumn: 1, columnCount: 1 }]]);
        expect(gridTable(trades, columns).headerTiers).toBeUndefined();
    });

    it('ADR-1004 §1: what the grid would refuse is refused: a Header Group over columns apart, and two columns of one name', () => {
        const apart = [{ label: 'Apart', columns: ['Mark', 'Notional'] }];
        expect(() => gridTable(trades, columns, { headerGroups: apart })).toThrow('Header Group \'Apart\'');
        expect(() => gridTable(trades, [...columns, elementAt(columns, 1)])).toThrow('Book');
    });

    it('ADR-1004 §1: columns the grid would refuse are refused before a source is asked for a row', async () => {
        const { source, calls } = server();
        elementAt(calls, 0).resolve({ rows: trades.slice(0, 1), start: 0, totalCount: 3 });
        await settle();
        await expect(readGridTable(source, [...columns, elementAt(columns, 1)])).rejects.toThrow('Book');
        expect(calls).toHaveLength(1);
    });

    it('ADR-1004 §1: a group\'s and a total\'s row stand out, a detail\'s does not', () => {
        const table = gridTable(trades, columns, { rowKind: trade => (trade.notional === null ? 'total' : trade.notional > 20 ? 'group' : 'detail') });
        expect(trades.map(trade => table.emphasised?.(trade))).toEqual([true, true, false]);
        expect(gridTable(trades, columns).emphasised).toBeUndefined();
    });
});

describe('ADR-1004 §1: a source\'s whole result', () => {
    it('ADR-1004 §1: a source in memory hands over its result, as sorted and filtered', async () => {
        const source = GridSource.from(trades);
        source.setColumns(columns);
        source.setSorts([{ column: 'Notional', direction: 'ascending' }]);
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'equals', value: 'Rates' }], combinator: 'and' } } });
        expect(await csv(await readGridTable(source, columns))).toEqual(['Book,Notional (EUR)', 'Rates,10', 'Rates,30']);
    });

    it('ADR-1004 §1: a fetching source is asked for every row in one request, and one past the last, never for the Window alone', async () => {
        const { source, calls } = server();
        elementAt(calls, 0).resolve({ rows: trades.slice(0, 1), start: 0, totalCount: 3 });
        await settle();
        const reading = readGridTable(source, columns);
        await settle();
        const { query, resolve } = elementAt(calls, 1);
        expect(calls).toHaveLength(2);
        expect(query.range).toEqual({ start: 0, count: 4 });
        resolve({ rows: trades, start: 0, totalCount: 3 });
        expect(await csv(await reading)).toEqual(['Book,Notional (EUR)', 'Rates,30', 'Credit,', 'Rates,10']);
    });

    it('ADR-1004 §1: a Window that holds the whole result is not asked for again', async () => {
        const { source, calls } = server();
        elementAt(calls, 0).resolve({ rows: trades, start: 0, totalCount: 3 });
        await settle();
        expect((await readGridTable(source, columns)).rows).toHaveLength(3);
        expect(calls).toHaveLength(1);
    });

    it('ADR-1004 §1: an answer in flight is waited for, so the Filter just set is the file\'s', async () => {
        const { source, calls } = server();
        elementAt(calls, 0).resolve({ rows: trades, start: 0, totalCount: 3 });
        await settle();
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'equals', value: 'Credit' }], combinator: 'and' } } });
        const reading = readGridTable(source, columns);
        await settle();
        elementAt(calls, 1).resolve({ rows: trades.slice(1, 2), start: 0, totalCount: 1 });
        expect(await csv(await reading)).toEqual(['Book,Notional (EUR)', 'Credit,']);
    });

    it('ADR-1004 §5: a result that grew or shrank under the read is refused, and so is a source whose last answer failed', async () => {
        const answering = async (rows: readonly Trade[], totalCount: number): Promise<unknown> => {
            const { source, calls } = server();
            elementAt(calls, 0).resolve({ rows: trades.slice(0, 1), start: 0, totalCount: 3 });
            await settle();
            const reading = readGridTable(source, columns).catch((error: unknown) => error); // oxlint-disable-line ex-grid/no-catch -- the refusal is held to what it says below
            await settle();
            elementAt(calls, 1).resolve({ rows, start: 0, totalCount });
            return reading;
        };
        expect(await answering([...trades, ...trades].slice(0, 4), 6)).toMatchObject({ refusal: 'source', message: 'The source answered more than the 3 rows its result had when it was asked.' });
        expect(await answering(trades.slice(0, 2), 2)).toMatchObject({ refusal: 'source', message: 'The source answered 2 of the 3 rows its result had when it was asked.' });

        const { source, calls } = server();
        elementAt(calls, 0).reject(new Error('gone'));
        await settle();
        const refused: unknown = await readGridTable(source, columns).catch((error: unknown) => error); // oxlint-disable-line ex-grid/no-catch -- held to what it says below
        expect(refused).toBeInstanceOf(ExportError);
        expect(refused).toMatchObject({ refusal: 'source', message: 'The source\'s last answer failed, so there is no result to write.' });
    });

    it('ADR-1004 §6: a read cancelled while it waits, or while the server answers, rejects with the signal\'s reason', async () => {
        const reason = new Error('closed');
        const { source, calls } = server();
        const waiting = new AbortController();
        const first = readGridTable(source, columns, { signal: waiting.signal });
        waiting.abort(reason);
        await expect(first).rejects.toBe(reason);
        elementAt(calls, 0).resolve({ rows: trades.slice(0, 1), start: 0, totalCount: 3 });
        await settle();
        const asking = new AbortController();
        const second = readGridTable(source, columns, { signal: asking.signal });
        await settle();
        asking.abort(reason);
        elementAt(calls, 1).resolve({ rows: trades, start: 0, totalCount: 3 });
        await expect(second).rejects.toBe(reason);
        await expect(readGridTable(source, columns, { signal: asking.signal })).rejects.toBe(reason);
    });
});
