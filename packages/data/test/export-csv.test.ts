// What the shared cases of an Export Table written as CSV cannot hold (ADR-1004): values only JavaScript has, the file read
// back by this package's own reader, and the write paced, reported and cancelled between slices.
import { describe, expect, it } from 'vitest';
import { Temporal } from 'temporal-polyfill/full';
import { exportCsv, readCsvSnapshot, ticksFromText, type ExportProgress, type ExportTable } from '../src/index';

function one(...values: unknown[]): ExportTable<unknown> {
    return { columns: [{ name: 'V', value: row => row }], rows: values };
}

async function fields(...values: unknown[]): Promise<readonly string[]> {
    const text = await (await exportCsv(one(...values), { headers: false, byteOrderMark: false })).text();
    return text.split('\r\n').slice(0, -1);
}

const many: ExportTable<number> = {
    columns: [{ name: 'Id', value: row => row }, { name: 'Note', value: row => `Note ${String(row)}, of many` }],
    rows: Array.from({ length: 200_000 }, (_, i) => i),
};

describe('ADR-1004 §2: what a value of JavaScript is in a file', () => {
    it('ADR-1004 §2: a Date is its moment in UTC, a Temporal.Instant too, and a Temporal date of another calendar the day it names in ISO\'s', async () => {
        expect(await fields(
            new Date('2026-09-30T01:02:03.004Z'), new Date(-1), Temporal.Instant.from('2026-09-30T01:02:03.000000005Z'),
            Temporal.PlainDate.from('2026-09-30').withCalendar('japanese'),
        )).toEqual(['2026-09-30 01:02:03.004+00:00', '1969-12-31 23:59:59.999+00:00', '2026-09-30 01:02:03.000000005+00:00', '2026-09-30']);
    });

    it('ADR-1004 §2: undefined is a Blank, and any other object its own text', async () => {
        const money = { amount: 5, toString: () => 'EUR 5' };
        expect(await fields(undefined, money, ['a', 'b'])).toEqual(['""', 'EUR 5', '"a,b"']);
    });

    it('ADR-1004 §2: an exact decimal keeps the places it is held with', async () => {
        expect(await fields({ mantissa: 12_300n, scale: 2 }, { mantissa: -5n, scale: 3 }, 123n)).toEqual(['123.00', '-0.005', '123']);
    });

    it.each([
        ['a function', () => 1, 'a function is not a value a file holds.'],
        ['a symbol', Symbol('a'), 'a symbol is not a value a file holds.'],
        ['an invalid Date', new Date(Number.NaN), 'the Date is not a valid date.'],
    ])('ADR-1004 §5: %s is refused, naming its row and column', async (_, value, reason) => {
        await expect(exportCsv(one(1, value))).rejects.toMatchObject({
            name: 'ExportError', refusal: 'value', row: 2, column: 'V', message: `Row 2, column 'V': ${reason}`,
        });
    });

    it('ADR-1004 §3: options JavaScript lets past are refused, and no file is written by a guess', async () => {
        await expect(exportCsv(one(1), { values: 'shown' as 'text' })).rejects.toThrow(TypeError);
        await expect(exportCsv(one(1), { separator: '|' as 'comma' })).rejects.toThrow(TypeError);
    });
});

describe('ADR-1004 §3: the file read back', () => {
    it('ADR-1004 §3: what the CSV reader reads is what the table held', async () => {
        const table: ExportTable<readonly [string, number, Temporal.PlainDateTime | null, boolean]> = {
            columns: [
                { name: 'Note', value: row => row[0] }, { name: 'Price', value: row => row[1] },
                { name: 'At', value: row => row[2] }, { name: 'Done', value: row => row[3] },
            ],
            rows: [['a "b", c\r\nd', 0.1, Temporal.PlainDateTime.from('2026-09-30T13:45:00'), true], ['=A1', -1e-7, null, false]],
        };
        const snapshot = await readCsvSnapshot({
            columns: [{ name: 'Note', kind: 'text' }, { name: 'Price', kind: 'double' }, { name: 'At', kind: 'date' }, { name: 'Done', kind: 'boolean' }],
        }, await exportCsv(table));
        const read = (name: string): readonly unknown[] => {
            const column = snapshot.columns.find(held => held.name === name);
            return [0, 1].map(row => column?.valueAt(row));
        };
        expect(read('Note')).toEqual(['a "b", c\r\nd', '=A1']);
        expect(read('Price')).toEqual([0.1, -1e-7]);
        expect(read('Done')).toEqual([true, false]);
        expect(read('At')).toEqual([ticksFromText('2026-09-30T13:45:00'), null]);
    });
});

describe('ADR-1004 §6: a write in slices', () => {
    it('ADR-1004 §6: other work runs while a large table is written, and every row is reported', async () => {
        const reports: ExportProgress[] = [];
        let turns = 0;
        const beat = setInterval(() => { turns += 1; }, 0);
        const file = await exportCsv(many, { onProgress: progress => { reports.push(progress); } });
        clearInterval(beat);
        expect(turns).toBeGreaterThan(0);
        expect(reports.length).toBeGreaterThan(1);
        expect(reports.map(({ rows }) => rows)).toEqual(reports.map(({ rows }) => rows).toSorted((a, b) => a - b));
        expect(reports.at(-1)).toEqual({ rows: 200_000, totalRows: 200_000 });
        const text = await file.text();
        expect(text.startsWith('Id,Note\r\n0,"Note 0, of many"\r\n')).toBe(true); // Blob.text() drops the byte order mark
        expect(text.endsWith('199999,"Note 199999, of many"\r\n')).toBe(true);
        expect(text.split('\r\n')).toHaveLength(200_002);
    });

    it('ADR-1004 §6: a write cancelled between slices rejects with the signal\'s reason, and one cancelled before it begins reads nothing', async () => {
        const reason = new Error('closed');
        const cancel = new AbortController();
        await expect(exportCsv(many, { signal: cancel.signal, onProgress: () => { cancel.abort(reason); } })).rejects.toBe(reason);
        let read = 0;
        await expect(exportCsv({ columns: [{ name: 'V', value: () => { read += 1; return 1; } }], rows: [1, 2] }, { signal: cancel.signal })).rejects.toBe(reason);
        expect(read).toBe(0);
    });

    it('ADR-1004 §6: a value that throws rejects the write with what it threw', async () => {
        const thrown = new Error('no such field');
        await expect(exportCsv({ columns: [{ name: 'V', value: () => { throw thrown; } }], rows: [1] })).rejects.toBe(thrown);
    });
});
