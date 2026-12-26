// What the shared cases of an Export Table written as .xlsx cannot hold (ADR-1004): a table larger than a worksheet, the file
// read back by this package's own reader, and the write paced, reported and cancelled between slices.
import { describe, expect, it } from 'vitest';
import type { ExportProgress, ExportTable } from '@ex-grid/data';
import { exportXlsx, openXlsx } from '../src/index';

const many: ExportTable<number> = {
    columns: [{ name: 'Id', value: row => row }, { name: 'Note', value: row => `Note ${String(row)}` }],
    rows: Array.from({ length: 60_000 }, (_, i) => i),
};

describe('ADR-1004 §5: a table larger than a worksheet', () => {
    it('ADR-1004 §5: more rows than a worksheet has under the headers are refused before one is read, and as many as it has are not', async () => {
        let read = 0;
        const rows = (length: number, columns = 1): ExportTable<number> => ({
            columns: Array.from({ length: columns }, (_, i) => ({ name: `C${String(i)}`, value: () => { read += 1; return null; } })),
            rows: Array.from({ length }, () => 0),
        });
        await expect(exportXlsx(rows(1_048_576))).rejects.toMatchObject({
            name: 'ExportError', refusal: 'tooManyRows', row: undefined, column: undefined,
            message: 'The table has 1048576 rows, which with its headers is more than a worksheet\'s 1048576.',
        });
        await expect(exportXlsx({ ...rows(1_048_575), headerTiers: [[]] })).rejects.toMatchObject({ refusal: 'tooManyRows' });
        await expect(exportXlsx(rows(1, 16_385))).rejects.toMatchObject({
            refusal: 'tooManyColumns', message: 'The table has 16385 columns, which is more than a worksheet\'s 16384.',
        });
        expect(read).toBe(0);
        await expect(exportXlsx(rows(1_048_575))).resolves.toBeInstanceOf(Blob);
        await expect(exportXlsx(rows(1, 16_384))).resolves.toBeInstanceOf(Blob);
    });

    it('ADR-1004 §5: a text of 32,767 characters, the most a cell holds, is written whole', async () => {
        const text = 'x'.repeat(32_767);
        const reader = await openXlsx(await exportXlsx({ columns: [{ name: 'V', value: row => row }], rows: [text] }));
        const sheet = await reader.openSheet(0);
        await sheet.read();
        expect(sheet.cells.map(cell => cell.text)).toEqual(['V', text]);
    });
});

describe('ADR-1004 §6: a write in slices', () => {
    it('ADR-1004 §6: other work runs while a large table is written, every row is reported, and every cell reads back', async () => {
        const reports: ExportProgress[] = [];
        let turns = 0;
        const beat = setInterval(() => { turns += 1; }, 0);
        const file = await exportXlsx(many, { onProgress: progress => { reports.push(progress); } });
        clearInterval(beat);
        expect(turns).toBeGreaterThan(0);
        expect(reports.length).toBeGreaterThan(1);
        expect(reports.map(({ rows }) => rows)).toEqual(reports.map(({ rows }) => rows).toSorted((a, b) => a - b));
        expect(reports.at(-1)).toEqual({ rows: 60_000, totalRows: 60_000 });
        const sheet = await (await openXlsx(file)).openSheet(0);
        let cells = 0;
        while (await sheet.read()) {
            for (const cell of sheet.cells) {
                if (cell.row > 0) expect(cell.column === 0 ? cell.value : cell.text).toBe(cell.column === 0 ? String(cell.row - 1) : `Note ${String(cell.row - 1)}`);
                cells += 1;
            }
        }
        expect(cells).toBe(2 * 60_001);
    });

    it('ADR-1004 §6: a write cancelled between slices rejects with the signal\'s reason, and one cancelled before it begins reads nothing', async () => {
        const reason = new Error('closed');
        const cancel = new AbortController();
        await expect(exportXlsx(many, { signal: cancel.signal, onProgress: () => { cancel.abort(reason); } })).rejects.toBe(reason);
        let read = 0;
        await expect(exportXlsx({ columns: [{ name: 'V', value: () => { read += 1; return 1; } }], rows: [1, 2] }, { signal: cancel.signal })).rejects.toBe(reason);
        expect(read).toBe(0);
    });
});
