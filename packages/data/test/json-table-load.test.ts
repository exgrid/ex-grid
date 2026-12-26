// What the shared cases do not hold of a JSON file of rows (ADR-1007): batches, progress, a cancelled read, and the
// limit on what a packed file unpacks to.
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { elementAt } from '../src/must';
import { decimalFromText, readJsonSnapshot, type JsonTableLayout, type JsonTableSchema, type SnapshotProgress } from '../src/index';

const rows = 5000;
const at = (row: number): { id: number; desk: string | null; notional: number } => ({ id: row, desk: row % 7 === 0 ? null : `Desk ${row % 5}`, notional: row / 4 });
const all = Array.from({ length: rows }, (_, row) => at(row));

function schemaOf(layout: JsonTableLayout): JsonTableSchema {
    return { layout, recordKey: 'id', columns: [{ name: 'id', kind: 'integer' }, { name: 'desk', kind: 'text' }, { name: 'notional', kind: 'decimal' }] };
}

function fileOf(layout: JsonTableLayout): string {
    switch (layout) {
        case 'rows': return JSON.stringify(all);
        case 'lines': return all.map(row => `${JSON.stringify(row)}\n`).join('');
        case 'columns': return JSON.stringify({ id: all.map(row => row.id), desk: all.map(row => row.desk), notional: all.map(row => row.notional) });
        default: throw new Error(`${String(layout satisfies never)} is not a layout.`);
    }
}

const encoded = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('a JSON file of rows (ADR-1007)', () => {
    for (const layout of ['rows', 'lines', 'columns'] as const) {
        it(`ADR-1007: rows past a batch are read in order, laid out by ${layout}, and progress ends at every row`, async () => {
            const told: SnapshotProgress[] = [];
            const file = encoded(fileOf(layout));
            const snapshot = await readJsonSnapshot(schemaOf(layout), new Blob([file.slice()]), { sliceBudgetMs: 0, yield: () => Promise.resolve(), onProgress: progress => told.push(progress) });
            expect(snapshot.rowCount).toBe(rows);
            const [id, desk, notional] = [snapshot.column('id'), snapshot.column('desk'), snapshot.column('notional')];
            for (const row of [0, 1, 7, 1023, 1024, 2047, 2048, rows - 1]) {
                const want = at(row);
                expect(id.valueAt(row)).toBe(BigInt(want.id));
                expect(desk.valueAt(row)).toBe(want.desk);
                expect(notional.valueAt(row)).toEqual(decimalFromText(String(want.notional)));
            }
            expect(told.length).toBeGreaterThan(2);
            expect(told.map(progress => progress.rows)).toEqual(told.map(progress => progress.rows).toSorted((a, b) => a - b));
            expect(told.at(-1)).toEqual({ rows, totalRows: rows, bytes: file.length, totalBytes: file.length });
        });
    }

    it('ADR-1007: what is JSON is what JSON.parse takes, in a member no column reads', async () => {
        // Each text is a valid one with a character or two changed, by a generator that always gives the same ones.
        let seed = 20_261_226;
        const next = (below: number): number => {
            seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9;
            return (seed >>> 1) % below;
        };
        const seeds = ['{"a": [1, -2.5e+3, "x\\u00e9\\n", null, true, false, {}]}', '[0.1, 10E-2, [], {"b": {"c": [""]}}, "\\\\\\""]', ' "é日😀" ', '-0', '[[1,2],[3,4]]'];
        const pieces = ['"', '\\', '{', '}', '[', ']', ',', ':', '0', '1', '.', 'e', '-', '+', ' ', '\n', '\t', 'n', 'true', 'null', 'u', '/', '\u0001', '\u00a0', '\ufeff'];
        const verdicts = { taken: 0, refused: 0 };
        for (let i = 0; i < 4000; i++) {
            let text = elementAt(seeds, i % seeds.length);
            for (let change = next(3); change >= 0; change--) {
                const from = next(text.length + 1);
                text = text.slice(0, from) + (next(3) === 0 ? '' : elementAt(pieces, next(pieces.length))) + text.slice(from + next(2));
            }
            const file = `[{"id": 1, "z": ${text}}]`;
            let valid = true;
            try {
                JSON.parse(file);
            } catch { // oxlint-disable-line ex-grid/no-catch -- JSON.parse says a text is not JSON only by throwing
                valid = false;
            }
            const [read] = await Promise.allSettled([readJsonSnapshot({ columns: [{ name: 'id', kind: 'integer', optional: true }] }, encoded(file))]);
            const malformed = read.status === 'rejected' && String(read.reason).includes('is not JSON that can be read');
            // A change may close the row and write another list, member or row, which is JSON and refused otherwise.
            expect({ text, malformed }).toEqual({ text, malformed: !valid });
            verdicts[valid ? 'taken' : 'refused']++;
        }
        expect(verdicts.taken).toBeGreaterThan(300);
        expect(verdicts.refused).toBeGreaterThan(300);
    });

    it('ADR-1007: a cancelled read rejects with the reason and yields nothing', async () => {
        const stop = new AbortController();
        const reading = readJsonSnapshot(schemaOf('lines'), encoded(fileOf('lines')), {
            signal: stop.signal, sliceBudgetMs: 0, yield: () => Promise.resolve(), onProgress: () => stop.abort(new Error('left the page')),
        });
        await expect(reading).rejects.toThrow('left the page');
    });

    it('ADR-1001: a packed file that unpacks to more than the read allows is refused', async () => {
        const text = encoded(fileOf('lines'));
        const packed = new Uint8Array(gzipSync(text));
        await expect(readJsonSnapshot(schemaOf('lines'), packed, { maxUnpackedBytes: 1000 })).rejects.toThrow('The file is packed with gzip, and unpacks to more than the 1,000 bytes the read allows.');
        expect((await readJsonSnapshot(schemaOf('lines'), packed, { maxUnpackedBytes: text.length })).rowCount).toBe(rows);
    });

    it('ADR-1007: a layout of no name a JSON file is read in is refused before a byte is read', async () => {
        // @ts-expect-error -- what an untyped caller may pass
        await expect(readJsonSnapshot({ ...schemaOf('rows'), layout: 'split' }, encoded(''))).rejects.toThrow('The layout "split" is not one a JSON file is read in');
    });
});
