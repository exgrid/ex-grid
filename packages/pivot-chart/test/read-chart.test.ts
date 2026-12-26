// Layer 1: what the shared cases cannot hold of a Pivot Chart read once (ADR-0752): the question it asks, a report past
// its rows, a click followed to the records behind it, and a reading cancelled.
// dotnet/tests/ExPivot.Chart.Tests/PivotChartTests.cs holds the same of ExPivot.Chart.
import { createSnapshot } from '@ex-grid/data';
import {
    createPivotLayout, LocalPivotReportSource, pivotReportDetailsQuery, SnapshotPivotSource, type PivotReportRequest, type PivotReportSource,
} from '@ex-grid/pivot-engine';
import { describe, expect, it } from 'vitest';
import { PivotChartError, readPivotChart } from '../src/index';

const layout = createPivotLayout({ rows: [{ field: 'Desk' }], columns: [{ field: 'Side' }], values: [{ field: 'Amount', aggregation: 'sum' }] });

function deskReports(): LocalPivotReportSource {
    return new LocalPivotReportSource(new SnapshotPivotSource(createSnapshot({
        recordKey: 'Id',
        columns: [
            { name: 'Id', kind: 'integer', values: [1, 2, 3, 4] },
            { name: 'Desk', kind: 'text', values: ['Rates', 'Rates', 'Credit', 'Rates'] },
            { name: 'Side', kind: 'text', values: ['Buy', 'Sell', 'Buy', 'Buy'] },
            { name: 'Amount', kind: 'double', values: [10, -4, 7, 2.5] },
        ],
    })));
}

// The source with its Window answered by `answer`, which is given the real one.
function answering(source: PivotReportSource, answer: (request: PivotReportRequest, real: PivotReportSource) => ReturnType<PivotReportSource['window']>): PivotReportSource {
    return new Proxy(source, {
        get: (target, name) => {
            if (name === 'window') return (request: PivotReportRequest) => answer(request, target);
            const member: unknown = Reflect.get(target, name, target);
            return typeof member === 'function' ? member.bind(target) as unknown : member;
        },
    });
}

describe('ADR-0752: a chart read once', () => {
    it('asks for one Window of the whole report, marking no changes, under the caps and settings it is given', async () => {
        const asked: PivotReportRequest[] = [];
        const source = answering(deskReports(), (request, real) => {
            asked.push(request);
            return real.window(request);
        });
        await readPivotChart(source, layout, { settings: { locale: 'de-DE' }, maxLeaves: 50 });
        expect(asked).toHaveLength(1);
        expect(asked[0]).toMatchObject({
            layout, settings: { locale: 'de-DE' }, window: { start: 0, count: 1_048_576 }, markChanges: false, refreshData: false, maxLeaves: 50,
        });
    });

    it('refuses a report with more rows than it is read from, naming both numbers', async () => {
        const source = answering(deskReports(), async (request, real) => {
            const update = await real.window(request);
            if (update.refusal !== undefined) throw new Error('The desks are answered.');
            return { ...update, metadata: { ...update.metadata, rowCount: 1_048_577 } };
        });
        const refused = readPivotChart(source, layout, { settings: { locale: 'en-US' } });
        await expect(refused).rejects.toBeInstanceOf(PivotChartError);
        await expect(refused).rejects.toMatchObject({
            reason: 'tooManyRows', message: 'The report has 1048577 rows, more than the 1048576 a chart is read from.', sourceRefusal: undefined,
        });
    });

    it('leads a click back to the records behind the bar, whose figures add up to it', async () => {
        const source = deskReports();
        const chart = await readPivotChart(source, layout, { settings: { locale: 'en-US' } });
        const series = chart.definition.series.find(({ name }) => name === 'Buy');
        const position = chart.definition.axis.labels.indexOf('Rates');
        expect(series?.points.find(({ x }) => x === position)).toMatchObject({ y: 12.5 });
        const cell = chart.cellOf({ seriesId: String(series?.id), position });
        if (cell === undefined) throw new Error('The bar has its cell.');
        const details = await source.details(pivotReportDetailsQuery(chart.metadata, cell.row, cell.valueColumn));
        expect(details.records.map(({ values }) => values.at(-1))).toEqual([10, 2.5]);
    });

    it('answers no cell for a series the Consumer added, or a position no row stands at', async () => {
        const chart = await readPivotChart(deskReports(), layout, { settings: { locale: 'en-US' } });
        const [first] = chart.definition.series;
        expect(chart.cellOf({ seriesId: 'target', position: 0 })).toBeUndefined();
        expect(chart.cellOf({ seriesId: String(first?.id), position: 0.5 })).toBeUndefined();
    });

    it("rejects with the signal's reason, before asking and once asked", async () => {
        const reason = new Error('left the page');
        await expect(readPivotChart(deskReports(), layout, { signal: AbortSignal.abort(reason) })).rejects.toBe(reason);
        const question = new AbortController();
        const source = answering(deskReports(), async (request, real) => {
            const update = await real.window(request);
            question.abort(reason);
            return update;
        });
        await expect(readPivotChart(source, layout, { settings: { locale: 'en-US' }, signal: question.signal })).rejects.toBe(reason);
    });
});
