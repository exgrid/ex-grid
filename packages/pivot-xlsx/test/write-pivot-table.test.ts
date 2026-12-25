// Layer 1: what the shared cases cannot hold of a PivotTable's write (ADR-0889): records a source does not answer whole,
// or answers under another version, a date part answered as its whole date, and values Excel's calendar or its Items do not
// hold. dotnet/tests/ExPivot.Xlsx.Tests/PivotTableXlsxWriterTests.cs holds the same of ExPivot.Xlsx.
import { openXlsx } from '@ex-grid/data-xlsx';
import {
    createPivotLayout, LocalPivotReportSource, PivotDetailPage, pivotRecordField, RecordPivotSource, type PivotDetailsQuery, type PivotReportSource,
} from '@ex-grid/pivot-engine';
import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import { writePivotTableXlsx } from '../src/index';

interface Sale { readonly region: string; readonly date: Temporal.PlainDate; readonly amount: number }

const sale = (region: string, date: string, amount: number): Sale => ({ region, date: Temporal.PlainDate.from(date), amount });

function sourceOf(sales: readonly Sale[]): LocalPivotReportSource {
    return new LocalPivotReportSource(new RecordPivotSource(sales, [
        pivotRecordField<Sale>({ name: 'Region', type: 'text', value: s => s.region }),
        pivotRecordField<Sale>({ name: 'Date', type: 'date', value: s => s.date }),
        pivotRecordField<Sale>({ name: 'Month', type: 'date', datePart: 'month', value: s => s.date }),
        pivotRecordField<Sale>({ name: 'Amount', type: 'number', value: s => s.amount }),
    ]));
}

const layout = createPivotLayout({ rows: ['Region'], values: [{ field: 'Amount', aggregation: 'sum' }] });
const options = { settings: { locale: 'en-US' } } as const;
const two = [sale('East', '2026-01-10', 1), sale('West', '2026-02-03', 2)];

// The source, its records answered by `details`.
function answering(inner: LocalPivotReportSource, details: (query: PivotDetailsQuery) => Promise<PivotDetailPage>): PivotReportSource {
    return {
        fields: inner.fields, features: inner.features, updateMode: inner.updateMode, details,
        window: (request, signal) => inner.window(request, signal),
        items: (query, signal) => inner.items(query, signal),
        rawItems: (query, signal) => inner.rawItems(query, signal),
        copy: (query, signal) => inner.copy(query, signal),
        summary: (query, signal) => inner.summary(query, signal),
        subscribe: listener => inner.subscribe(listener),
        dispose: () => { inner.dispose(); },
    };
}

// A write over `sales` refused as a PivotTable, saying `message`.
async function refusedOf(sales: readonly Sale[], message: string): Promise<void> {
    const source = sourceOf(sales);
    await expect(writePivotTableXlsx(source, layout, options)).rejects.toMatchObject({ name: 'PivotXlsxError', reason: 'pivotTable', message });
    source.dispose();
}

describe('a report that is not written as a PivotTable', () => {
    it('ADR-0889 §4 (PV-107): no records, a date before March 1900 and an Item of more than 255 characters are refused by name', async () => {
        await refusedOf([], 'The source holds no records, and a PivotTable is not made of none.');
        await refusedOf([sale('East', '1900-02-28', 1)], "The value of Date in record 1 is a date before March 1900, which Excel's calendar does not hold.");
        await refusedOf([sale('x'.repeat(256), '2026-01-10', 1)], 'Region has an Item of 256 characters, and a PivotTable tells Items apart by their first 255.');
    });

    it('ADR-0889 §1 (PV-108): a source that answers fewer records than it counts, or whose data moved on, refuses the write', async () => {
        const inner = sourceOf(two);
        const short = answering(inner, async query => {
            const page = await inner.details(query);
            return PivotDetailPage.of(page.sourceVersion, page.fields, page.start, page.total, query.start === 0 ? page.records.slice(0, 1) : []);
        });
        await expect(writePivotTableXlsx(short, layout, options)).rejects.toMatchObject({
            reason: 'source', message: 'The source answered 1 of its 2 records, and a file holds all of them or none.',
        });
        const asked: string[] = [];
        const moved = answering(inner, query => {
            asked.push(query.sourceVersion);
            return Promise.resolve(PivotDetailPage.refused({ kind: 'sourceVersionNotHeld', message: 'The data moved on.' }));
        });
        await expect(writePivotTableXlsx(moved, layout, options)).rejects.toMatchObject({ reason: 'source', message: 'The data moved on.' });
        const { sourceVersion } = await writePivotTableXlsx(inner, layout, options);
        expect(asked).toEqual([sourceVersion]);
        inner.dispose();
    });
});

it('ADR-0889 §1, §2 (PV-108): every record is written, those a filter leaves out included, and a date part a source answers as its whole date as its label', async () => {
    const source = sourceOf(two);
    const written = await writePivotTableXlsx(source, createPivotLayout({
        filters: [{ field: 'Region', hiddenItems: [{ kind: 'text', value: 'West' }] }], rows: ['Month'], values: [{ field: 'Amount', aggregation: 'sum' }],
    }), options);
    expect(written.recordCount).toBe(2);
    const reader = await openXlsx(new Uint8Array(await written.file.arrayBuffer()));
    const sheet = await reader.readSheet(1);
    expect(sheet.cells.map(cell => cell.text ?? cell.value)).toEqual(['Region', 'Date', 'Month', 'Amount', 'East', '46032', 'Jan', '1', 'West', '46056', 'Feb', '2']);
    source.dispose();
});
