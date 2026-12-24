// Value Filters and Top 10 (ADR-0641) where the shared cases cannot reach: judged by a report source's session over
// a Live Snapshot and judged again when the data moves, the records behind a cell leaving out the Item paths a
// filter hides, the question for them crossing as JSON, and a source that cannot leave paths out refusing the
// question that needs it. What a filter shows is held by the cases (tests/cases/pivot/value-filters.json).
import { createChangeBatch, createSnapshot, decimalFromText, type Snapshot } from '@ex-grid/data';
import { describe, expect, it } from 'vitest';
import {
    computePivot, computeSnapshotPivot, createPivotLayout, LocalPivotReportSource, pivotRecordField, PivotAnswer, pivotAggregations, PivotJson, pivotReportDetailsQuery, PivotSourceFeatures,
    SnapshotPivotSource, type PivotLayoutInput, type PivotReport, type PivotReportAnswer, type PivotReportRequest, type PivotReportState,
    type PivotReportUpdate, type PivotSource,
} from '../src/index';
import { queryRefusal } from '../src/source/pivot-source';

/** Sales keyed by their Id: a region, a product and an exact amount. */
function sales(rows: readonly (readonly [number, string, string, string])[]): Snapshot {
    return createSnapshot({
        recordKey: 'Id',
        columns: [
            { name: 'Id', kind: 'integer', values: rows.map(r => r[0]) },
            { name: 'Region', kind: 'text', values: rows.map(r => r[1]) },
            { name: 'Product', kind: 'text', values: rows.map(r => r[2]) },
            { name: 'Amount', kind: 'decimal', values: rows.map(r => decimalFromText(r[3])) },
        ],
    });
}

const rows = [
    [1, 'East', 'Apples', '100'], [2, 'East', 'Pears', '50'], [3, 'East', 'Apples', '30'],
    [4, 'West', 'Apples', '70'], [5, 'West', 'Plums', '20'],
] as const;

// Each region's best product by its amount.
const bestProduct: PivotLayoutInput = {
    rows: [{ field: 'Region' }, { field: 'Product', valueFilter: { value: 0, comparison: 'top', operand: 1, basis: 'items' } }],
    values: [{ field: 'Amount', aggregation: 'sum', numberFormat: '0' }],
};

let asked = 0;
function request(layout: PivotLayoutInput, more: Partial<PivotReportRequest> = {}): PivotReportRequest {
    asked++;
    return { requestId: `v${asked}`, layout: createPivotLayout(layout), settings: { locale: 'invariant', words: {} }, window: { start: 0, count: 50 }, ...more };
}

function answered(update: PivotReportUpdate): PivotReportAnswer {
    if (update.refusal !== undefined) throw new Error(`Refused: ${update.refusal.message}`);
    return update;
}

function texts(state: PivotReportState): string[] {
    return state.rows.map(row => `${row.labels.map(label => label.text ?? '').join('/')} ${row.values[0]?.text ?? ''}`); // oxlint-disable-line ex-grid/no-stand-in-default -- an empty cell reads as nothing
}

describe('ExPivot\'s Value Filters through a report source (ADR-0641)', () => {
    it('ADR-0641: a Value Filter below the outermost field is judged by the session, and judged again when the data moves the ranking', async () => {
        const data = new SnapshotPivotSource(sales(rows));
        const source = new LocalPivotReportSource(data);
        const before = answered(await source.window(request(bestProduct)));
        expect(texts(before)).toEqual(['East 130', 'Apples 130', 'West 70', 'Apples 70', 'Grand Total 200']);
        expect(before.metadata.filteredItems).toEqual([{
            field: 'Product', hiddenItems: [],
            hiddenPaths: [[{ kind: 'text', value: 'East' }, { kind: 'text', value: 'Pears' }], [{ kind: 'text', value: 'West' }, { kind: 'text', value: 'Plums' }]],
        }]);

        data.apply(createChangeBatch({ changed: sales([[2, 'East', 'Pears', '500']]) }));
        const after = answered(await source.window(request(bestProduct, { baseline: before.metadata.version })));
        expect(texts(after)).toEqual(['East 500', 'Pears 500', 'West 70', 'Apples 70', 'Grand Total 570']);
    });

    it('ADR-0641: the records behind a group leave out the Item paths its filter hides, and the question crosses as JSON', async () => {
        const data = new SnapshotPivotSource(sales(rows));
        const source = new LocalPivotReportSource(data);
        const state = answered(await source.window(request(bestProduct)));
        const east = state.rows[0];
        if (east === undefined) throw new Error('The report has no row.');
        const query = pivotReportDetailsQuery(state.metadata, east, 0);
        expect(query.hiddenPaths).toEqual([
            [{ field: 'Region', item: { kind: 'text', value: 'East' } }, { field: 'Product', item: { kind: 'text', value: 'Pears' } }],
            [{ field: 'Region', item: { kind: 'text', value: 'West' } }, { field: 'Product', item: { kind: 'text', value: 'Plums' } }],
        ]);
        const crossed = PivotJson.readDetailsQuery(PivotJson.writeDetailsQuery(query));
        expect(crossed).toEqual(query);
        const page = await source.details(crossed);
        expect(page.total).toBe(2);
        const product = page.fields.findIndex(field => field.name === 'Product');
        expect(page.records.map(record => record.values[product])).toEqual(['Apples', 'Apples']);
    });

    it('ADR-0641: a source that cannot leave Item paths out refuses a filter below the outermost field, and answers one on it', async () => {
        const inner = new SnapshotPivotSource(sales(rows));
        const features = new PivotSourceFeatures(pivotAggregations);
        const narrow: PivotSource = {
            fields: inner.fields,
            features,
            aggregate: (query, signal) => {
                const refusal = queryRefusal(inner.fields, features, query);
                return refusal === undefined ? inner.aggregate(query, signal) : Promise.resolve(PivotAnswer.refused(refusal));
            },
            items: (query, signal) => inner.items(query, signal),
            details: (query, signal) => inner.details(query, signal),
        };
        const source = new LocalPivotReportSource(narrow);
        const refused = await source.window(request(bestProduct));
        expect(refused.refusal?.message).toBe("The source cannot leave Item paths out, which the Value Filter of 'Product' needs; filter the outermost field of the axis, or use a source that can.");
        const outer = answered(await source.window(request({
            rows: [{ field: 'Region', valueFilter: { value: 0, comparison: 'greaterThan', operand: 100 } }],
            values: [{ field: 'Amount', aggregation: 'sum', numberFormat: '0' }],
        })));
        expect(texts(outer)).toEqual(['East 180', 'Grand Total 180']);
    });
});

type Sale = (typeof rows)[number];

function read(report: PivotReport): (string | undefined)[][] {
    return report.rows.map(row => [...row.labels.map(label => label.text), report.valueAt(row, 0)?.text]);
}

describe('a whole report of a Snapshot', () => {
    it('is the one computed over the records it was made from, its filters judged (ADR-0641, ADR-0761)', () => {
        const fields = [
            pivotRecordField({ name: 'Region', type: 'text', value: (row: Sale) => row[1] }),
            pivotRecordField({ name: 'Product', type: 'text', value: (row: Sale) => row[2] }),
            pivotRecordField({ name: 'Amount', type: 'number', value: (row: Sale) => decimalFromText(row[3]) }),
        ];
        const layout = createPivotLayout({ ...bestProduct, form: 'tabular' });
        const report = read(computeSnapshotPivot(sales(rows), layout));

        expect(report).toEqual([
            ['East', 'Apples', '130'], ['East Total', undefined, '130'], ['West', 'Apples', '70'], ['West Total', undefined, '70'],
            ['Grand Total', undefined, '200'],
        ]);
        expect(report).toEqual(read(computePivot(rows, fields, layout)));
    });
});
