// What a Pivot Chart is asked and answers (ADR-0752), as ExPivot.Chart's PivotChartOptions, PivotChart and
// PivotChartException hold them.

import type { AxisSide, ChartDefinition } from '@ex-grid/chart';
import type {
    PivotAggregation, PivotDisplayColumn, PivotDisplayRow, PivotReportMetadata, PivotReportRefusal, PivotReportSettings, PivotShowValuesAs,
} from '@ex-grid/pivot-engine';

/** What a Value Field's figures are drawn as: an Amount, a bar from zero (ADR-0750), or a Level, a line. */
export type PivotChartKind = 'amount' | 'level';

/** What stands across the chart (ADR-0752 section 6): the names of the report's rows, in the report's order, or the dates
 * or numbers a single row field's Items stand for, each at its own value. */
export type PivotChartAcross = 'names' | 'values';

/** A Value Field of the layout, as {@link PivotChartOptions.valueField} is asked about it. */
export interface PivotChartValueField {
    /** Its place in the layout's Values. */
    readonly index: number;
    /** The Pivot Field's name. */
    readonly field: string;
    /** Its caption in the report. */
    readonly caption: string;
    /** How the records at a cell are summarised. */
    readonly aggregation: PivotAggregation;
    /** How the figures are shown after it. */
    readonly showValuesAs: PivotShowValuesAs;
}

/** How one Value Field is drawn, where it differs from the chart's own choices. */
export interface PivotChartValueOptions {
    /** Whether it is drawn at all; it is when left out. */
    readonly shown?: boolean;
    /** What its figures are drawn as; the chart's `kind` when left out. */
    readonly kind?: PivotChartKind;
    /** Whether its column Items stand on top of one another; the chart's `stack` when left out. */
    readonly stack?: boolean;
    /** The panel it is drawn in, shared with every other Value Field that names it; one of its own when left out. */
    readonly panel?: string;
    /** The side its axis stands on; the left when left out. */
    readonly axis?: AxisSide;
    /** Whether a Level's axis reaches zero; it does when left out. An Amount's always does. */
    readonly fromZero?: boolean;
}

/** How a Pivot Chart is made. A key left out takes the default its comment names. */
export interface PivotChartOptions {
    /** The report's display settings: its locale, its words and its Order Key policies, as the application gives them to
     * its component. The label geometry and the Change Highlight's duration are not used. None when left out. */
    readonly settings?: PivotReportSettings;
    /** The cap on the answer's leaves, as a report's request carries it (ADR-0066); the source's default when left out. */
    readonly maxLeaves?: number;
    /** What the figures are drawn as: `amount`, bars, when left out. */
    readonly kind?: PivotChartKind;
    /** Whether the column Items of each Value Field stand on top of one another, for the figures that add up to the row's
     * (ADR-0752 section 5); side by side when left out. */
    readonly stack?: boolean;
    /** What stands across: the rows' names when left out. */
    readonly across?: PivotChartAcross;
    /** Whether the positions run down the chart's side and the bars lie across it (ADR-0753); upright when left out. */
    readonly down?: boolean;
    /** How each Value Field is drawn where it differs, asked by the Value Field itself, since the user moves them. Nothing
     * answered draws it as the chart's own choices say. */
    readonly valueField?: (valueField: PivotChartValueField) => PivotChartValueOptions | undefined;
}

/** How a Pivot Chart is read once. */
export interface PivotChartReadOptions extends PivotChartOptions {
    /** Cancels the reading; it then rejects with the signal's reason. */
    readonly signal?: AbortSignal;
}

/** The cell of the report a bar or a point was read from. */
export interface PivotChartCell {
    /** Its row. */
    readonly row: PivotDisplayRow;
    /** Its value column's index, as `pivotReportDetailsQuery` takes it. */
    readonly valueColumn: number;
    /** Its value column. */
    readonly column: PivotDisplayColumn;
    /** The Value Field it shows, by its place in the layout's Values. */
    readonly valueField: number;
}

/** The chart of a Pivot Report (ADR-0752). */
export interface PivotChart {
    /** The chart, for `@ex-grid/chart` to draw. */
    readonly definition: ChartDefinition;
    /** The captions of the Value Fields drawn, `Sum of P&L`: what the figures are, for the chart's title. */
    readonly title: string;
    /** The report it was made from: its layout as it was laid out, its Report Version and its Source Version. */
    readonly metadata: PivotReportMetadata;
    /** The cell a click on the chart stands for, by the click's series and position, or `undefined` for a series or a
     * position the report did not give the chart. */
    cellOf(click: { readonly seriesId: string; readonly position: number }): PivotChartCell | undefined;
}

/** Why a chart was not made (ADR-0752). */
export type PivotChartRefusal =
    /** The report source refused the report: its caps, an Order Key that failed, a server that did not answer.
     * `sourceRefusal` holds its own refusal. */
    | 'source'
    /** The report has more rows than a chart is read from, 1,048,576. */
    | 'tooManyRows';

/** A Pivot Chart not made, refused by name. */
export class PivotChartError extends Error {
    /** Why. */
    readonly reason: PivotChartRefusal;
    /** The report source's own refusal, when it refused. */
    readonly sourceRefusal?: PivotReportRefusal;

    /** A refusal for `reason`, saying `message`, with the report source's own refusal where it gave one. */
    constructor(reason: PivotChartRefusal, message: string, sourceRefusal?: PivotReportRefusal) {
        super(message);
        this.name = 'PivotChartError';
        this.reason = reason;
        if (sourceRefusal !== undefined) this.sourceRefusal = sourceRefusal;
    }
}
