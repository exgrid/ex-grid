// Layer 1: what the shared cases cannot hold of a report's write (ADR-0640 section 6): a report past a worksheet's rows
// or columns, a label a cell cannot hold, rows the source left unanswered, and a write cancelled. Each needs a source
// or a text no case file writes; dotnet/tests/ExPivot.Xlsx.Tests/PivotReportXlsxWriterTests.cs holds the same of
// ExPivot.Xlsx.
import { createSnapshot } from '@ex-grid/data';
import { createPivotLayout, LocalPivotReportSource, SnapshotPivotSource, textItemKey, type PivotReportAnswer, type PivotReportSource } from '@ex-grid/pivot-engine';
import { describe, expect, it } from 'vitest';
import { partsOf } from '../../data-xlsx/test/xlsx-case-io';
import { writePivotReportXlsx } from '../src/index';

function sourceOf(regions: readonly string[]): LocalPivotReportSource {
    return new LocalPivotReportSource(new SnapshotPivotSource(createSnapshot({
        recordKey: 'Id',
        columns: [
            { name: 'Id', kind: 'integer', values: regions.map((_, index) => index + 1) },
            { name: 'Region', kind: 'text', values: regions },
            { name: 'Amount', kind: 'double', values: regions.map((_, index) => index + 0.5) },
        ],
    })));
}

const layout = createPivotLayout({ rows: [{ field: 'Region' }], values: [{ field: 'Amount', aggregation: 'sum' }] });

// The source, its Windows answered as `alter` makes them.
function altered(inner: LocalPivotReportSource, alter: (answer: PivotReportAnswer) => PivotReportAnswer): PivotReportSource {
    return {
        fields: inner.fields, features: inner.features, updateMode: inner.updateMode,
        window: async (request, signal) => {
            const update = await inner.window(request, signal);
            return update.refusal === undefined ? alter(update) : update;
        },
        items: (query, signal) => inner.items(query, signal),
        rawItems: (query, signal) => inner.rawItems(query, signal),
        copy: (query, signal) => inner.copy(query, signal),
        summary: (query, signal) => inner.summary(query, signal),
        details: (query, signal) => inner.details(query, signal),
        subscribe: listener => inner.subscribe(listener),
        dispose: () => { inner.dispose(); },
    };
}

// What a write refused by name rejects with.
function refused(reason: string, message: string): object {
    return { name: 'PivotXlsxError', reason, message };
}

describe('a report that is not written', () => {
    it('ADR-0640 §6: a report of more rows than a worksheet is refused as tooManyRows', async () => {
        const inner = sourceOf(['East', 'West']);
        const source = altered(inner, answer => ({ ...answer, metadata: { ...answer.metadata, rowCount: 1_048_576 } }));
        await expect(writePivotReportXlsx(source, layout, { settings: { locale: 'en-US' } })).rejects.toMatchObject(refused('tooManyRows',
            "The report has 1048576 rows, which with its 1 rows of filters and headers is more than a worksheet's 1048576."));
        inner.dispose();
    });

    it('ADR-0640 §6: a report of more columns than a worksheet is refused as tooManyColumns', async () => {
        const inner = sourceOf(['East', 'West']);
        const source = altered(inner, answer => {
            const [column] = answer.metadata.valueColumns;
            if (column === undefined) throw new Error('The report has a value column.');
            return { ...answer, metadata: { ...answer.metadata, valueColumns: Array.from({ length: 16_384 }, () => column) } };
        });
        await expect(writePivotReportXlsx(source, layout, { settings: { locale: 'en-US' } })).rejects.toMatchObject(refused('tooManyColumns',
            "The report has 16385 columns, its label columns counted, which is more than a worksheet's 16384."));
        inner.dispose();
    });

    it('ADR-0640 §6: a label longer than a cell holds is refused as text, naming its row', async () => {
        const source = sourceOf(['East', 'x'.repeat(32_768)]);
        await expect(writePivotReportXlsx(source, layout, { settings: { locale: 'en-US' } })).rejects.toMatchObject(refused('text',
            'The label of row 2 is 32768 characters long, and a cell of Excel holds at most 32767.'));
        source.dispose();
    });

    it('ADR-0640 §6: a label holding half of a surrogate pair is refused as text', async () => {
        const source = sourceOf(['East\uD83D']);
        await expect(writePivotReportXlsx(source, layout, { settings: { locale: 'en-US' } })).rejects.toMatchObject(refused('text',
            'The label of row 1 holds half of a surrogate pair, which a file cannot carry.'));
        source.dispose();
    });

    it('ADR-0640 §3: rows the source left unanswered are refused as the source, never written blank', async () => {
        const inner = sourceOf(['East', 'West']);
        const source = altered(inner, answer => ({ ...answer, rows: answer.rows.map((row, index) => (index === 1 ? { ...row, role: 'pending' } : row)) }));
        await expect(writePivotReportXlsx(source, layout, { settings: { locale: 'en-US' } })).rejects.toMatchObject(refused('source',
            'Row 2 of the report was not answered by the source, and a file holds no row it cannot show.'));
        inner.dispose();
    });

    it('ADR-0640 §6: a write whose signal is aborted rejects with the signal\'s reason', async () => {
        const source = sourceOf(['East']);
        const reason = new Error('stopped');
        await expect(writePivotReportXlsx(source, layout, { settings: { locale: 'en-US' }, signal: AbortSignal.abort(reason) })).rejects.toBe(reason);
        source.dispose();
    });
});

describe('a report written', () => {
    it('ADR-0640 §3: the answer names the Source Version, and the file is a zip', async () => {
        const source = sourceOf(['East', 'West']);
        const written = await writePivotReportXlsx(source, layout, { settings: { locale: 'en-US' } });
        expect(written.sourceVersion).not.toBe('');
        expect(written.rowCount).toBe(3);
        expect(written.columnCount).toBe(2);
        const bytes = new Uint8Array(await written.file.arrayBuffer());
        expect([...bytes.subarray(0, 2)]).toEqual([0x50, 0x4B]);
        source.dispose();
    });

    it('ADR-0781 (PV-64): a collapsed column Item\'s column is named by the Item', async () => {
        const source = sourceOf(['East', 'West']);
        const collapsed = createPivotLayout({
            columns: [{ field: 'Region', toggledItems: [textItemKey('East')] }, { field: 'Id' }], values: [{ field: 'Amount', aggregation: 'sum' }],
        });
        const written = await writePivotReportXlsx(source, collapsed, { settings: { locale: 'en-US' } });
        const parts = new Map(await partsOf(written.file) as [string, string][]);
        const part = (name: string): string => {
            const text = parts.get(name);
            if (text === undefined) throw new Error(`The file has no ${name}.`);
            return text;
        };
        const texts = [...part('xl/sharedStrings.xml').matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(match => match[1]);
        const header = [...part('xl/worksheets/sheet1.xml').matchAll(/<c r="([A-Z]2)"[^>]* t="s"><v>(\d+)<\/v>/g)];
        expect(header.map(cell => [cell[1], texts[Number(cell[2])]])).toEqual([['A2', 'East'], ['B2', '2'], ['C2', 'West Total'], ['D2', 'Grand Total']]);
        source.dispose();
    });
});
