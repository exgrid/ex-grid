// A chart's figures as text and as a table, for a page that asks for them itself. A chart takes them from csv.ts, with what saves it (dom/saving.ts). They are functions of their
// own here, not csv.ts's handed on: esbuild puts a file whose exports index.ts hands on in the script a page loads first, though only a part that comes later uses it (ADR-1024).
import { chartCsvLong as longText, chartCsvWide as wideText, chartTable as tableOf, type ChartCsvOptions, type ChartTable } from './csv';
import type { ChartDefinition } from './definition';
import type { ChartMetrics, ChartView } from './metrics';

/**
 * A row per point, after a byte-order mark: Series, the axis' title, Value, Kind (quoted, interpolated,
 * extrapolated, forecast; a Price Range's columns are "price range", a Distribution's "distribution", a Span's "span", an Interval's bounds "interval", what an Amount is read against "target"; a Change's are change,
 * total and sum, a forecast's too) and Method (the Segment's, or what a forecast is). Its empty Value is only ever a missing one, but in the rows after the points: one per
 * Event Mark in the range (ADR-0815), its name as the Series, of the Kind "event", which has no value.
 */
export function chartCsvLong(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView = {}, options: ChartCsvOptions = {}): string {
    return longText(definition, metrics, view, options);
}

/**
 * A row per position, a column per series, after a byte-order mark — an Interpolated series' column says
 * so, a series with extrapolated points, or forecast ones (ADR-0812), has a column of its own for them, and a Change has two: its
 * changes, and where its walk stands after each position; a chart with Event Marks in the range has one of what happened, last
 * (ADR-0815). An empty cell cannot tell a missing value from a position the series has no point at; the long form can.
 */
export function chartCsvWide(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView = {}, options: ChartCsvOptions = {}): string {
    return wideText(definition, metrics, view, options);
}

/** The wide form's header and rows, unquoted: what "View as table" shows (ADR-0275), the same content as {@link chartCsvWide}. */
export function chartTable(definition: ChartDefinition, metrics: ChartMetrics, view: ChartView = {}): ChartTable {
    return tableOf(definition, metrics, view);
}
