// Layer 1: the shared cases of a Pivot Chart (tests/cases/pivot; ADR-0752, ADR-0370 section 2), kind "pivotChart", run
// against @ex-grid/pivot-chart. They are what holds this package to ExPivot.Chart, whose runner is
// dotnet/tests/ExPivot.Chart.Tests/Cases/PivotChartCaseTests.cs and the one that writes the answers.
// tests/cases/README.md says what a file holds.
import type { ChartSeries } from '@ex-grid/chart';
import { LocalPivotReportSource, pivotWordIdList, type PivotReportSettings } from '@ex-grid/pivot-engine';
import { describe, expect, it } from 'vitest';
import { writeValue } from '../../chart/src/values';
import { caseFiles, inherited, layoutOf, must, object, text, wordsOf, type Json, type JsonObject } from '../../pivot-engine/test/cases';
import { open } from '../../pivot-engine/test/source-cases';
import { PivotChartError, readPivotChart, type PivotChart, type PivotChartOptions, type PivotChartValueOptions } from '../src/index';

// The settings a report is laid out under: the case's locale and named words, as a report source case asks a Window.
function settingsOf(file: JsonObject, entry: JsonObject): PivotReportSettings {
    const label = wordsOf(inherited(file, entry, 'words'));
    const words: Record<string, string> = {};
    if (label !== undefined) {
        for (const id of pivotWordIdList()) {
            const word = label(id);
            if (word !== undefined) words[id] = word;
        }
    }
    return { locale: text(inherited(file, entry, 'locale')), words };
}

// The chart's options are written as the package takes them, and a Value Field's own under its caption.
function optionsOf(file: JsonObject, entry: JsonObject): PivotChartOptions {
    const written = entry['options'];
    const given: JsonObject = written === undefined ? {} : object(written);
    const { valueFields, ...options } = given;
    const own = valueFields === undefined ? undefined : object(valueFields);
    return {
        settings: settingsOf(file, entry),
        ...(options as PivotChartOptions),
        ...(own === undefined ? {} : { valueField: ({ caption }) => own[caption] as PivotChartValueOptions | undefined }),
    };
}

// A point: its position, its figure and that figure as it is written, where the series says how; and the cell it was read
// from, its Items on each side and its value column.
function pointJson(chart: PivotChart, series: ChartSeries, point: ChartSeries['points'][number]): Json {
    const cell = chart.cellOf({ seriesId: series.id, position: point.x });
    if (cell === undefined) throw new Error('The chart has a point it was not given.');
    expect(cell.column).toBe(chart.metadata.valueColumns[cell.valueColumn]);
    const said = series.format !== undefined || series.formatCode !== undefined;
    return [
        point.x,
        point.y === null ? null : Number(point.y),
        point.y !== null && said ? writeValue(series, point.y) : null,
        [...cell.row.rowPath, ...cell.column.columnPath].map(({ field, item }) => `${field}=${item.value === undefined ? '(blank)' : item.value}`).join(', '),
        cell.valueColumn,
    ];
}

function chartJson(chart: PivotChart): Json {
    const { axis, series, notes } = chart.definition;
    return {
        title: chart.title,
        axis: { values: axis.values, title: axis.title, ...(axis.values === 'labels' ? { labels: axis.labels, ...(axis.groups.length === 0 ? {} : { groups: axis.groups }) } : {}), ...(axis.down ? { down: true } : {}) },
        series: series.map(each => ({
            id: each.id, name: each.name, kind: each.kind, panel: each.panel,
            ...(each.stack === undefined ? {} : { stack: each.stack }),
            ...(each.axis === 'right' ? { axis: 'right' } : {}),
            ...(each.fromZero === undefined ? {} : { fromZero: each.fromZero }),
            colour: each.effectiveKeys.colour,
            ...(each.effectiveKeys.lineStyle === undefined ? {} : { lineStyle: each.effectiveKeys.lineStyle }),
            ...(each.formatCode === undefined ? {} : { code: each.formatCode }),
            points: each.points.map(point => pointJson(chart, each, point)),
        })),
        notes,
    };
}

/** What the package answers to a case: the chart and the cell each point was read from, or how it was refused. */
async function answerOf(file: JsonObject, entry: JsonObject): Promise<Json> {
    const reports = new LocalPivotReportSource(open(file, entry).source);
    try {
        return chartJson(await readPivotChart(reports, layoutOf(must(entry, 'layout')), optionsOf(file, entry)));
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refusal is the case's answer, compared below
        if (!(error instanceof PivotChartError)) throw error;
        return { refused: error.reason, saying: error.message, ...(error.sourceRefusal === undefined ? {} : { source: error.sourceRefusal.kind }) };
    } finally {
        reports.dispose();
    }
}

for (const file of caseFiles('pivotChart')) {
    describe(`pivot/${file.file}`, () => {
        for (const entry of file.cases) {
            it(text(must(entry, 'name')), async () => {
                expect(await answerOf(file.document, entry)).toEqual(must(entry, 'expect'));
            });
        }
    });
}
