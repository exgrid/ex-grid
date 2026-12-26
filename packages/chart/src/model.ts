// What a chart is of, in the data's own terms (ADR-0251): the vocabulary the layout reads. The C# engine's
// records are plain data here; the definition that checks them is `ChartDefinition`.

/**
 * A series' value: a number, or a whole number held exactly as a bigint, so the tooltip and the files
 * write the digits the cell holds (ADR-0251). It becomes a number only where a position is computed.
 */
export type ChartValue = number | bigint;

/** What a series' numbers are, which decides how it is drawn (ADR-0253). Declared, never defaulted. */
export type SeriesKind =
    /** A quantity at an instant: points, joined only to their neighbours in the data. */
    | 'level'
    /** A rate constant over an interval: a step with a filled end where it takes the value and an open end where it does not. */
    | 'rateOverInterval'
    /** A total over its interval: a step whose height is the amount per year, from zero. */
    | 'amountPerPeriod'
    /** One thing measured on two quantities: a marker, never joined, its points neither ordered nor unique in x (ADR-0290). */
    | 'observation'
    /** One period's open, high, low and close, and optionally its volume: a candle (ADR-0300). */
    | 'priceRange'
    /** A quantity that belongs whole to one position, a desk's P&L or a cash flow on its date: a bar from zero (ADR-0750). */
    | 'amount'
    /** What a position adds to the ones before it: a bar from where they had come to, between the totals (ADR-0751). */
    | 'change'
    /** Many values at one position, said by their quartiles, their median and how far they reach: a box with whiskers (ADR-0907). */
    | 'distribution'
    /** Two values at one position and what lies between them: a bar from the lower to the higher, or two marks where its ends have names (ADR-0908). */
    | 'span'
    /** One thing measured on several quantities, a value for each name of the axis: a line across their scales, or a dot in the plot of every two of them (ADR-0949). */
    | 'profile'
    /** A quantity that adds up, and its place in a tree of names: a rectangle or an arc as large as its value (ADR-0950). */
    | 'part'
    /** A quantity that adds up and goes from one place to another: a band as wide as its value (ADR-0951). */
    | 'flow'
    /** How much of something got as far as its position, of what was at the one before: a bar as wide as its value, in a funnel or a pyramid (ADR-0952). */
    | 'stage'
    /** One thing by its name, which Edges join to others: a box in a tree or a dot in a network, where the chart places it (ADR-0954). */
    | 'node'
    /** Something that goes on from one position to another, in a row of its own name: a bar as long as it takes (ADR-0962). */
    | 'task';

/** What a point of a Change is in its walk (ADR-0751): a change; a total handed in, such as an opening or a closing value;
 * or a sum the chart adds up, whose point has no value. */
export type WalkPart = 'change' | 'total' | 'sum';

/** The circle a chart draws its Stack of shares as (ADR-0902): whole, or with a hole in the middle. */
export type RoundShape = 'pie' | 'donut';

/** How a chart of Profiles is drawn (ADR-0949): a line a row across a scale for each column, or a plot for every two columns. */
export type ProfileShape = 'lines' | 'matrix';

/** A column of a chart of Profiles: how its values are written, and which way its scale runs (ADR-0949). */
export interface ProfileColumn {
    /** The Excel format code its values and its ticks are written with; as they are by default. */
    readonly formatCode?: string;
    /** What the column holds where it holds no quantity but one of these, in this order, such as a rating's grades: a value is then a place among them, from 0. */
    readonly names?: readonly string[];
    /** Whether its scale runs the other way, its least value at the top and at the right: for a column of which less is better. Not by default. */
    readonly reversed?: boolean;
}

/** How the Profiles of a chart are drawn, and what is said of their columns (ADR-0949). */
export interface ProfileDrawing {
    /** The form; `lines` by default. */
    readonly as?: ProfileShape;
    /** What is said of each column, one for each name of the axis, in their order; nothing by default. */
    readonly columns?: readonly ProfileColumn[];
}

/** A row of a Profile series: a value for each name of the chart's axis (ADR-0949). */
export interface ChartProfile {
    /** Its values, one for each column in the axis' order; `null` where it has none. */
    readonly values: readonly (ChartValue | null)[];
    /** What it is called in the tooltip and the files; its Row Key, or its place among the rows, by default. */
    readonly name?: string;
    /** Its Row Key, which a click and a selection carry; absent for a row known by its place alone. */
    readonly row?: unknown;
}

/** How a chart of Parts is drawn (ADR-0950): rectangles within rectangles, or a ring for each level. */
export type PartShape = 'treemap' | 'sunburst';

/** How the Parts of a chart are drawn, and what their values are (ADR-0950). */
export interface PartDrawing {
    /** The form; `treemap` by default. */
    readonly as?: PartShape;
    /** What the values are, which the tooltip, the files and the summary say: `Market value (USD)`. `Value` by default. */
    readonly title?: string;
}

/** A Part: a value, and its names at the levels after the first, which its series is (ADR-0950). */
export interface ChartPart {
    /** Its names at the levels after the first, outermost first; fewer than there are for one that ends early, none for a series that is one part itself. */
    readonly path: readonly string[];
    /** Its value; `null` where it has none. */
    readonly value: ChartValue | null;
    /** Its Row Key, which a click and a selection carry; absent for one known by its place among the series' parts alone. */
    readonly row?: unknown;
}

/** The form Flows are drawn in: bands from column to column (ADR-0951), or ribbons across a ring of names, for flows both ways (ADR-0953). */
export type FlowShape = 'sankey' | 'chord';

/** How the Flows of a chart are drawn, and what their values are (ADR-0951). */
export interface FlowDrawing {
    /** The form; a Sankey diagram by default. */
    readonly as?: FlowShape;
    /** What the values are, which the tooltip, the files and the summary say: `Notional (USD m)`. `Value` by default. */
    readonly title?: string;
}

/** The form Stages are drawn in (ADR-0952): the first at the beginning of the way they run, or at its end, a pyramid's foot. */
export type StageShape = 'funnel' | 'pyramid';

/** How the Stages of a chart are drawn, and what their values are (ADR-0952). They run down the page where the axis does, and across it otherwise. */
export interface StageDrawing {
    /** The form; a funnel by default. */
    readonly as?: StageShape;
    /** What the values are, which the tooltip and the summary say: `Requests`. `Value` by default. */
    readonly title?: string;
}

/** How the names of a chart of dials stand (ADR-0959): each on a dial of its own, or each a ring of one dial, the first the outermost. */
export type GaugeShape = 'dials' | 'rings';

/** How a series' values are read on dials (ADR-0959), and the least their scale holds; it goes on past either end for a value that lies beyond. */
export interface GaugeDrawing {
    /** The form; a dial a name by default. */
    readonly as?: GaugeShape;
    /** Where the scale begins; a Level's alone, and required of it. An Amount's begins at zero. */
    readonly from?: number;
    /** Where it ends, required of a Level; for an Amount with a target a share, as 1.2 is 120%. A round number past the values by default, and 100% of a target. */
    readonly to?: number;
}

/** How a chart's names stand around a middle (ADR-0960), its Levels as shapes and its Amounts as bars, and the least their one scale holds; it goes on past either end for a value that lies beyond. */
export interface PolarDrawing {
    /** Whether each shape is filled, faintly; not by default, its area being no figure. For Levels alone. */
    readonly fill?: boolean;
    /** What the middle is; zero by default, or a round number below the values where some are below zero. For Levels alone. */
    readonly from?: number;
    /** What the outermost ring is, as 5 for ratings out of five; a round number past the values by default. */
    readonly to?: number;
}

/** The borders of a region (ADR-0961), under the name that a name of the axis is to be exactly. */
export interface MapOutline {
    /** Its name, or an empty text for one no name can be: it is ground on every map. */
    readonly name: string;
    /** Every ring of its every polygon, a hole being a ring within another: the longitude and the latitude of a position, then of the next, in degrees. */
    readonly rings: readonly (readonly number[])[];
}

/** A place on a map (ADR-0961), under the name that a name of the axis is to be exactly. */
export interface MapPlace {
    /** Its name. */
    readonly name: string;
    /** Its longitude in degrees, east above zero. */
    readonly longitude: number;
    /** Its latitude in degrees, north above zero. */
    readonly latitude: number;
}

/** What a map shows, in degrees (ADR-0961); over the 180th meridian where its west is more than its east. */
export interface MapExtent {
    /** The longitude it begins at. */
    readonly west: number;
    /** The latitude it begins at. */
    readonly south: number;
    /** The longitude it ends at. */
    readonly east: number;
    /** The latitude it ends at. */
    readonly north: number;
}

/** How a chart's names stand on a map (ADR-0961): a Level as the colour of its region, an Amount as a disc whose area is its value. It has outlines or places, or both. */
export interface MapDrawing {
    /** The regions there are: those a name of the axis is are read, and the others are ground. */
    readonly outlines?: readonly MapOutline[];
    /** The places there are; those no name of the axis is are not drawn. */
    readonly places?: readonly MapPlace[];
    /** The value a Level's colours diverge from. */
    readonly centre?: number;
    /** What a Level's colours are, over their bar; the series' name by default. */
    readonly title?: string;
    /** What the map shows; by default the regions and the places the axis has names for. */
    readonly extent?: MapExtent;
}

/** The form Nodes are drawn in (ADR-0954): each under the one above it, or each about as far from every other as there are Edges on the way between them. */
export type NodeShape = 'tree' | 'network';

/** An Edge between two Nodes of a chart, of one series or of two (ADR-0954). In a tree it runs from the one above to the one under it. */
export interface NodeEdge {
    /** The Node it starts at: its Row Key, or its name where it has none. */
    readonly from: unknown;
    /** The Node it ends at. */
    readonly to: unknown;
    /** What is written beside it where there is room, such as the share owned: `60%`. */
    readonly text?: string;
}

/** How the Nodes of a chart are drawn, and what joins them (ADR-0954). */
export interface NodeDrawing {
    /** The form; a tree by default. */
    readonly as?: NodeShape;
    /** What the Nodes' values are, which the tooltip, the files and the summary say: `Exposure (USD m)`. `Value` by default. */
    readonly title?: string;
    /** What joins the Nodes; in a tree those under one stand in this order. None by default. */
    readonly edges?: readonly NodeEdge[];
    /** Whether an Edge of a network has a direction, and so ends in an arrow. Not by default; a tree says it by its places. */
    readonly directed?: boolean;
    /** Whether a tree runs across the page, from left to right, or down it; `null`, the default, takes the first in which every word is whole. */
    readonly across?: boolean | null;
}

/** What a task waits for (ADR-0962): `to` begins when `from` has ended. */
export interface TaskLink {
    /** The task waited for: its Row Key, or its name where it has none. */
    readonly from: unknown;
    /** The task that waits. */
    readonly to: unknown;
}

/** What joins the tasks of a chart (ADR-0962). */
export interface TaskDrawing {
    /** What waits for what, drawn as lines, those that do not hold apart. None by default. */
    readonly links?: readonly TaskLink[];
    /**
     * The series the links are among, by their ids: every one by default. A key is one task's among them, so what was planned and what became of it may stand in one chart under the same
     * keys, and the links be those of one of the two.
     */
    readonly among?: readonly string[];
}

/** Something that goes on from one position to another, or a moment (ADR-0962). */
export interface ChartTask {
    /** The row it stands in; tasks of one name share a row. */
    readonly name: string;
    /** Where it begins: on an axis of days, the first day it takes. */
    readonly from: number;
    /** Where it ends: on an axis of days, the last day it takes. `null` where it has no end yet, and for a milestone. */
    readonly to: number | null;
    /** Whether it is a moment, drawn as a diamond at `from`. Not by default. */
    readonly milestone?: boolean;
    /** How much of it is done, from 0 to 1; of a milestone, 1 or 0. `null`, or absent, where nothing says. */
    readonly done?: number | null;
    /** What is written in its bar, or beside it, where there is room. */
    readonly label?: string;
    /** The heading its row stands under; none by default. */
    readonly group?: string;
    /** Its Row Key, by which a link names it and which a click and a selection carry; absent for one known by its name. */
    readonly row?: unknown;
}

/** A Node: one thing by its name (ADR-0954). */
export interface ChartNode {
    /** Its name. */
    readonly name: string;
    /** A second line under it, such as a role or a country. */
    readonly detail?: string;
    /** Its value: written in its box in a tree, and its dot's area in a network; `null`, or absent, where it has none. */
    readonly value?: ChartValue | null;
    /** Its Row Key, by which an Edge names it and which a click and a selection carry; absent for one known by its name. */
    readonly row?: unknown;
}

/** A Flow: a value that goes from one name of the chart's axis to another (ADR-0951). */
export interface ChartFlow {
    /** The name it comes from: a label of the axis, or, where two columns hold the same one, the label with its group, `Region / Japan`. */
    readonly from: string;
    /** The name it goes to. */
    readonly to: string;
    /** Its value; `null` where it has none. */
    readonly value: ChartValue | null;
    /** Its Row Key, which a click and a selection carry; absent for one known by its place among the series' flows alone. */
    readonly row?: unknown;
}

/** How a chart reads its series by colour (ADR-0906): each a row, each of its values a cell. */
export interface HeatMap {
    /** The value the colours diverge from, both sides alike: zero for a P&L or a correlation. Without one they run from low to high. */
    readonly centre?: number;
    /** What the colours are, written over the colour bar: `P&L (USD m)`. */
    readonly title?: string;
}

/** Which interval a step's point stands for: `preceding` is (tᵢ₋₁, tᵢ], `following` is [tᵢ, tᵢ₊₁). */
export type StepSide = 'preceding' | 'following';

/** The vertical axis a series reads on. */
export type AxisSide = 'left' | 'right';

/**
 * How an axis places its positions (ADR-0251): in proportion, evenly as categories, or by their logarithm,
 * all above zero (ADR-0290).
 */
export type AxisScale = 'proportional' | 'categories' | 'logarithmic';

/** What the horizontal positions are: dates as day numbers, the time of a day its fraction (ADR-0816), numbers, or labels by their index. */
export type AxisValues = 'dates' | 'numbers' | 'labels';

/**
 * How finely the positions of a Dates axis are said (ADR-0816): the coarsest that tells no position of the chart's series short. A position is
 * its day's number, and the time of that day is its fraction.
 */
export type AxisClock = 'day' | 'minute' | 'second' | 'millisecond';

/**
 * The period candles merge into past the plot's pixels (ADR-0302): each the market's own. One within the day is counted from the day's open, the
 * earliest time of day of the series' rows, to the quarter of an hour.
 */
export type CandlePeriod = 'row' | 'minute' | 'fiveMinutes' | 'fifteenMinutes' | 'halfHour' | 'hour' | 'fourHours' | 'day' | 'week' | 'month' | 'quarter' | 'year';

/** How a series' Interval is drawn (ADR-0303): whiskers at each point, or a band joining neighbours. */
export type IntervalStyle = 'whiskers' | 'band';

/** A labelled position of a number axis, such as "6M" at 0.5. */
export type NamedPosition = readonly [position: number, label: string];

/** A point of a series: its position across and its value, or `null` where it is missing — a gap, never a zero. */
export interface ChartPoint {
    /** The position: a day number with the time of that day as its fraction, as `datePosition` gives it, a number, or a category's index. */
    readonly x: number;
    /** The value, or `null` where it is missing. */
    readonly y: ChartValue | null;
    /** What the point is, such as a name, which an Observation's tooltip says (ADR-0290). */
    readonly name?: string;
    /** The Row Key of the row the point was read from, raised when it is clicked (ADR-0290). */
    readonly row?: unknown;
    /** What the point of a Change is in its walk; a change by default (ADR-0751). */
    readonly part?: WalkPart;
}

/** A column an Observation's tooltip says beside its values, one value a point (ADR-0321). */
export interface PointDetail {
    /** What the values are. */
    readonly title: string;
    /** One value a point, written; `null` where the point has none. */
    readonly values: readonly (string | null)[];
}

/** A range of an Interpolated series and the method the Consumer used over it (ADR-0257). */
export interface Segment {
    /** Where the range starts. */
    readonly from: number;
    /** Where it ends. */
    readonly to: number;
    /** The method's name, as the tooltip and the Notes say it. */
    readonly method: string;
    /** Whether the range lies beyond the quotes. */
    readonly extrapolated?: boolean;
}

/** A range of a series' positions whose values the Consumer expects rather than measured, and what they are (ADR-0812). */
export interface ForecastPart {
    /** The first position of the part. */
    readonly from: number;
    /** The last, itself in the part; absent for every point from `from` on. */
    readonly to?: number;
    /** What the values are: "Forecast", "Estimate", "Budget"; required. */
    readonly meaning: string;
}

/** Which of a series' points carries a label (ADR-0813): its first or last, the one drawn highest or lowest, or all of them. A Change's highest and
 * lowest are among its changes, and never a total (ADR-0817). */
export type LabelAt = 'first' | 'last' | 'highest' | 'lowest' | 'all';

/** What a label says (ADR-0813): the series' name, the point's own (its name, or its position as the axis writes it), or its value. */
export type LabelText = 'series' | 'name' | 'value';

/** The labels a series writes on the chart beside its points (ADR-0813), at a bar past its end or inside it, or a chart past the end of each Stack
 * (ADR-0817). */
export interface PointLabels {
    /** Which points carry one; at least one. */
    readonly at: readonly LabelAt[];
    /** What each says, always in the order series, name, value; the value alone by default. */
    readonly text?: readonly LabelText[];
}

/** The keys a series' look is chosen by; the same key always takes the same look (ADR-0256). */
export interface AppearanceKeys {
    /** The colour key. */
    readonly colour: string;
    /** The line-style key; absent for a solid line. */
    readonly lineStyle?: string;
    /** The marker key; absent for the first marker. */
    readonly marker?: string;
}

/** A Consumer's curve as a function, asked at about one position per device pixel as it is drawn (ADR-0257). */
export interface SeriesSampler {
    /** The first position the function is asked at. */
    readonly from: number;
    /** The last. */
    readonly to: number;
    /** The Consumer's curve: the value at a position, or `null` where it has none. */
    readonly valueAt: (position: number) => ChartValue | null;
}

/** An edge between two nodes of an Observation, each named by its point's `row` (ADR-0321). */
export interface ChartEdge {
    /** The Row Key of the node it starts at. */
    readonly from: unknown;
    /** The Row Key of the node it ends at. */
    readonly to: unknown;
}

/** One row of a Price Range (ADR-0300): a period's open, high, low and close, and optionally its volume. */
export interface PriceBar {
    /** The period's position: on a Dates axis, its day number, with its time where it has one. */
    readonly x: number;
    /** The first price of the period, or `null`. */
    readonly open: ChartValue | null;
    /** The highest, or `null`. */
    readonly high: ChartValue | null;
    /** The lowest, or `null`. */
    readonly low: ChartValue | null;
    /** The last, or `null`. */
    readonly close: ChartValue | null;
    /** The quantity traded, or `null` (absent is the same). */
    readonly volume?: ChartValue | null;
}

/** The boxes a Price Range is drawn in (ADR-0943): each of its rows is a run of them, all one way. */
export interface PriceBoxes {
    /** How much of the price one box is; above zero. */
    readonly size: ChartValue;
    /** `bricks`, each past the corner of the last (Renko), or `columns` of X for a rise and O for a fall (Point and Figure). */
    readonly as: 'bricks' | 'columns';
}

/** One box of a Distribution (ADR-0907): the many values of a position in five figures, each no smaller than the one before it. One that lacks a figure is not drawn. */
export interface DistributionBox {
    /** The position: a label's index, a number or a day number. */
    readonly x: number;
    /** Where the lower whisker ends, or `null`. */
    readonly low: ChartValue | null;
    /** The value a quarter of them lie below, or `null`. */
    readonly lowerQuartile: ChartValue | null;
    /** The value in their middle, or `null`. */
    readonly median: ChartValue | null;
    /** The value a quarter of them lie above, or `null`. */
    readonly upperQuartile: ChartValue | null;
    /** Where the upper whisker ends, or `null`. */
    readonly high: ChartValue | null;
    /** Their mean, drawn as a cross; none where it is `null` or absent. */
    readonly mean?: ChartValue | null;
    /** The values beyond the whiskers, one by one. */
    readonly beyond?: readonly ChartValue[];
    /** How many values the box stands for, if it says. */
    readonly count?: number | null;
    /** How densely the values lie from one height to the next, drawn as a shape about the box (ADR-0947); its places rise. None where it is absent or empty. */
    readonly outline?: readonly OutlinePlace[];
    /** Every value, each drawn as a dot at its own height (ADR-0947), those beyond the whiskers too; in any order. None is drawn where it is absent or empty. */
    readonly values?: readonly ChartValue[];
}

/** One place of a box's outline (ADR-0947). */
export interface OutlinePlace {
    /** The height, in the values' own units. */
    readonly value: ChartValue;
    /** How densely the values lie there: zero or above, in any unit that is one for the whole outline, and for all of them where they share their widths. */
    readonly density: number;
}

/** The two values of a Span at one position (ADR-0908). */
export interface ChartSpan {
    /** The position: a label's index, a number or a day number. */
    readonly x: number;
    /** Where it begins, or `null`: the lower value, or the first of two whose ends have names. */
    readonly from: ChartValue | null;
    /** Where it ends, or `null`: the higher value, or the second of two whose ends have names. */
    readonly to: ChartValue | null;
}

/** What the two ends of a series' Spans are (ADR-0908), such as "2025" and "2026", or "Budget" and "Actual". */
export interface SpanEnds {
    /** The first, drawn as an open circle. */
    readonly from: string;
    /** The second, drawn as a filled one. */
    readonly to: string;
}

/** What an Amount is read against at one position (ADR-0909). */
export interface TargetValue {
    /** The position, one the series has a point at. */
    readonly x: number;
    /** The target there, or `null` where there is none. */
    readonly value: ChartValue | null;
}

/** What the bars of an Amount are read against (ADR-0909), such as each desk's limit: a line across each bar. */
export interface SeriesTarget {
    /** What its values are, such as `Limit` or `Budget`, which the Notes and the tooltip say. */
    readonly name: string;
    /** Its value at each position, one a position, in any order. */
    readonly values: readonly TargetValue[];
}

/** Whether each outline of a Distribution has a scale of widths of its own, or those of a vertical axis share one (ADR-0947). */
export type OutlineWidths = 'each' | 'shared';

/** What a Distribution is drawn from (ADR-0907): its boxes, and what they say. `distributionOf` makes it of the values. */
export interface Distribution {
    /** What the whiskers reach — "the lowest and the highest value", "percentiles 5 and 95"; required, and said in the Notes. */
    readonly whiskers: string;
    /** How the quartiles were computed, said beside them: "QUARTILE.INC". */
    readonly quartiles?: string;
    /** How many values had none, which the Notes say; none by default. */
    readonly missing?: number;
    /** How the outlines were estimated — "a Gaussian kernel of bandwidth 5"; required where a box has one, and said in the Notes (ADR-0947). */
    readonly density?: string;
    /**
     * What the outlines' widths compare (ADR-0947). `each`, the default, draws every outline as wide at its densest as there is room, so that widths compare within one;
     * `shared` gives those of a vertical axis one scale, so that a width is one density in all of them, and a narrow one may be a thread.
     */
    readonly widths?: OutlineWidths;
    /** The boxes, one a position, in any order. */
    readonly boxes: readonly DistributionBox[];
}

/** An Interval's bounds at one position of its series (ADR-0303). */
export interface IntervalBound {
    /** The position: one of the series' points. */
    readonly x: number;
    /** The lower bound, or `null`. */
    readonly lower: ChartValue | null;
    /** The upper bound, or `null`. */
    readonly upper: ChartValue | null;
}

/** A series' Interval (ADR-0303): bounds handed in by the Consumer, with what they mean. */
export interface SeriesInterval {
    /** What the interval is — "95% CI", "±1σ", "Bid–Ask"; required. */
    readonly meaning: string;
    /** The bounds at the series' positions. */
    readonly bounds: readonly IntervalBound[];
    /** Whiskers (the default) or a band. */
    readonly style?: IntervalStyle;
}

/** A point's colour read from a column (ADR-0320): one value a point, coloured in nine bands. */
export interface PointColour {
    /** What the values are. */
    readonly title: string;
    /** One value a point; `null` where it has none, drawn as an outline. */
    readonly values: readonly (ChartValue | null)[];
    /** The value the colours diverge from (ADR-0310); absent colours the values low to high. */
    readonly centre?: number;
}

/** A point's size read from a column (ADR-0320): one value a point, never negative. */
export interface PointSize {
    /** What the values are. */
    readonly title: string;
    /** One value a point; `null` where it has none, drawn as an outline. */
    readonly values: readonly (ChartValue | null)[];
}

/** What one thinned device pixel holds, for the tooltip to say (ADR-0254). */
export interface PixelSummary {
    /** The first position in the pixel. */
    readonly from: number;
    /** The last. */
    readonly to: number;
    /** The lowest height. */
    readonly min: number;
    /** The highest. */
    readonly max: number;
    /** How many points the pixel holds. */
    readonly count: number;
}

/** What a {@link ChartPeriod} is counted in: lengths of time to a week, and months of the calendar from there on. */
export type ChartPeriodUnit = 'minute' | 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year';

/**
 * A stretch counted back from the end of the data (ADR-0939): `3 months`, `5 days`, `1 year`, in the plural for any number but 1, or `year to date`, from
 * 1 January of the last position's year.
 */
export type ChartPeriod = `${number} ${ChartPeriodUnit}` | `${number} ${ChartPeriodUnit}s` | 'year to date';

/** What a button over the chart shows (`periods` of a {@link ChartAxisOptions}): a {@link ChartPeriod}, or `all` there is. */
export type ChartPeriodChoice = ChartPeriod | 'all';

/** The horizontal axis as a Consumer declares it (ADR-0251). */
export interface ChartAxisOptions {
    /** What the positions are. */
    readonly values: AxisValues;
    /** The axis' title; empty by default. */
    readonly title?: string;
    /** How positions are placed; absent takes the default for `values`. */
    readonly scale?: AxisScale;
    /** The categories' labels in their order, for `labels`; position i is label i. */
    readonly labels?: readonly string[];
    /**
     * For each label, the names of the groups its position stands in, outermost first (ADR-0755). Neighbours that share a
     * name have it said once under them, or beside them on a Down axis, and a position named alone is named with its
     * groups, `North America / Canada`. A list for every label, empty for one in no group.
     */
    readonly groups?: readonly (readonly string[])[];
    /**
     * Whether each tick of a Dates axis says its own part of its date, `Jan` or `19`, with the year or the month it stands in said once under it
     * (ADR-0946); `false`, the default, writes each in full, `2026-01`. Refused on any other axis and where the positions run down the side.
     */
    readonly grouped?: boolean;
    /** Labels for declared positions, shown in place of the number. */
    readonly named?: readonly NamedPosition[];
    /** How many days a year has when an Amount per period on a Dates axis is drawn per year; 365.25 by default. */
    readonly daysPerYear?: number;
    /** The sessions packed (ADR-0301): each position a Price Range has one evenly spaced slot. */
    readonly packed?: boolean;
    /**
     * Whether the positions run down the chart's left side, so that an Amount's bars lie across and each name stands
     * beside its bar (ADR-0753); across its foot by default. It takes Amounts and Levels.
     */
    readonly down?: boolean;
    /**
     * How wide the bins are that an axis of numbers is divided into, in its own units (ADR-0903); none by default. A position is then the middle of its
     * bin, whose bar covers it from edge to edge, and is said as the bin, `0 – 5,000`. It takes Amounts, and Levels over them.
     */
    readonly binWidth?: number;
    /**
     * The positions that open into what is under them (ADR-0937), each a label's place in `labels`; none by default. A click on a point there hands the page
     * the position's name in `onOpenedChanged`, and the page draws what is in it. Refused beside a heat map and circles, whose points name no one position.
     */
    readonly opens?: readonly number[];
    /**
     * The buttons over a chart of dates that show a stretch at the end of its data (ADR-0939), in the order they stand: `1 month`, `year to date`, `all`; none
     * by default. Refused on an axis of anything but dates, and where one is listed twice.
     */
    readonly periods?: readonly ChartPeriodChoice[];
    /**
     * Whether a Navigator stands under the plots (ADR-0934): the whole drawn small, with a frame round what is shown that is dragged along it. `false` by
     * default. Refused where the positions run down the side, and over circles.
     */
    readonly navigator?: boolean;
    /**
     * Whether the pointer's place is written on the axes (ADR-0818): a level line at its height, with the value there in a box over the ticks of each vertical
     * axis, and its position in one under the guide, as finely as a pixel tells them. `false` by default. Refused over a heat map and circles.
     */
    readonly crosshair?: boolean;
    /** Writes a position, as the column the positions came from writes it (ADR-0250). */
    readonly format?: (position: number) => string;
    /**
     * An Excel number format code in the invariant spelling that writes every position (ADR-0420): a date code
     * on a Dates axis, a number code on a Numbers axis, written invariantly. A code the reader does not read,
     * one beside a `format`, and one on a Labels axis are refused.
     */
    readonly formatCode?: string;
}

/** The horizontal axis, its defaults applied. */
export interface ChartAxis {
    /** What the positions are. */
    readonly values: AxisValues;
    /** The axis' title. */
    readonly title: string;
    /** The scale declared, or absent for the default. */
    readonly scale?: AxisScale;
    /** The categories' labels. */
    readonly labels: readonly string[];
    /** For each label, the names of the groups its position stands in, outermost first (ADR-0755); empty where none is in any. */
    readonly groups: readonly (readonly string[])[];
    /** Whether a date's ticks say their own part of it, over the year or the month they stand in (ADR-0946). */
    readonly grouped: boolean;
    /** The declared positions' labels. */
    readonly named: readonly NamedPosition[];
    /** Days in a year, for an Amount per period on dates. */
    readonly daysPerYear: number;
    /** Whether the sessions are packed. */
    readonly packed: boolean;
    /** Whether the positions run down the chart's left side (ADR-0753). */
    readonly down: boolean;
    /** How wide the bins are that it is divided into, if it is (ADR-0903). */
    readonly binWidth?: number;
    /** The positions that open into what is under them (ADR-0937). */
    readonly opens: readonly number[];
    /** The buttons that show a stretch at the end of the data (ADR-0939). */
    readonly periods: readonly ChartPeriodChoice[];
    /** Whether a Navigator stands under the plots (ADR-0934). */
    readonly navigator: boolean;
    /** Whether the pointer's place is written on the axes (ADR-0818). */
    readonly crosshair: boolean;
    /** The Consumer's writer of a position, if any. */
    readonly format?: (position: number) => string;
    /** The format code that writes its positions, if any (ADR-0420). */
    readonly formatCode?: string;
    /** The scale, defaults applied. */
    readonly effectiveScale: AxisScale;
    /** How finely a Dates axis' positions are said, found from those of the chart's series (ADR-0816); `day` on any other axis. */
    readonly clock: AxisClock;
    /** Whether a position said alone is written in full, since `formatCode` writes two of the chart's positions alike (ADR-0816). */
    readonly saysInFull: boolean;
}

/** The axis a Reference Line stands on (ADR-0814): a value axis of its panel, or the axis of the positions. */
export type ReferenceAxis = 'left' | 'right' | 'positions';

/** What a Reference Line means, in the grid's own words (ADR-0006), which the theme gives a look (ADR-0814). */
export type ReferenceTone = 'negative' | 'positive';

/**
 * A line a chart's values are read against (ADR-0814): at one value, or a band between two or on one side of one. Its
 * name says what it is, and the chart writes the value after it.
 */
export interface ReferenceLine {
    /** What it is, as its label, the summary and the Notes say it: "Limit", "Target", "Quarter 3"; required. */
    readonly name: string;
    /** The value or the position it stands at; a band gives `from` and `to` in its place. */
    readonly at?: ChartValue;
    /** A band's lower end; absent for every value below `to`. */
    readonly from?: ChartValue;
    /** A band's upper end; absent for every value above `from`. */
    readonly to?: ChartValue;
    /** The axis it stands on; `left` by default. */
    readonly axis?: ReferenceAxis;
    /** Its panel; on a value axis the one of no name by default, and on the positions' every panel. */
    readonly panel?: string;
    /** Its tone, if any. */
    readonly tone?: ReferenceTone;
    /** Whether its value axis reaches it, however far it lies; `true` by default. */
    readonly reach?: boolean;
    /** How a value that was computed was made, which the Notes say. */
    readonly method?: string;
}

/**
 * A stretch a vertical axis leaves out, so that values far from the others leave those readable (ADR-0945). With no ends of its own, the chart leaves out the widest one
 * nothing it shows stands in, and none where that would not at least double the height of the rest.
 */
export interface AxisBreak {
    /** The axis it is on; `left` by default. */
    readonly axis?: AxisSide;
    /** Its panel; the one of no name by default. */
    readonly panel?: string;
    /** The last value before it; given with `to`, or not at all. */
    readonly from?: ChartValue;
    /** The first value after it. */
    readonly to?: ChartValue;
}

/** Something that happened at a position of the chart, named in a strip above its plots (ADR-0815). */
export interface EventMark {
    /** The position it stands at, in the axis' terms: a day number with its time, a number, or a label's index. */
    readonly at: number;
    /** What happened, in a word or a few: "Rate cut", "Limit raised"; required. */
    readonly name: string;
    /** The sentence or two behind the name, read under the pointer. */
    readonly text?: string;
    /** The identity of the series whose point or bar it is about; every panel's, and no point's, by default. */
    readonly series?: string;
    /** Its tone, if any. */
    readonly tone?: ReferenceTone;
}

/** One series as a Consumer declares it, in the data's own terms (ADR-0251). */
export interface ChartSeriesOptions {
    /** The series' identity in the chart: unique, and stable through a sort or a recalculation. */
    readonly id: string;
    /** Its name in the legend and the tooltip. */
    readonly name: string;
    /** What its numbers are; a series that declares none is refused (ADR-0253). */
    readonly kind: SeriesKind;
    /** Which interval a step's point stands for; `preceding` by default. */
    readonly step?: StepSide;
    /**
     * Where a Level stays as it is between its points and changes at once (ADR-0944), a policy rate or an inventory: `following` holds each value until the
     * next point, `preceding` since the one before. It is drawn as stairs, and has its value at every position between. Absent for one known at its points alone.
     */
    readonly held?: StepSide;
    /** The vertical axis it reads on; `left` by default. */
    readonly axis?: AxisSide;
    /** The panel it is drawn in; series naming the same panel share it. Empty by default. */
    readonly panel?: string;
    /**
     * The Stack an Amount (ADR-0750) or a Level (ADR-0900) stands in: the Amounts of a panel that name the same one stand on
     * top of one another as bars, its Levels as areas, in the definition's order, and the name is what their total is called.
     * Absent for a bar beside the others, or a Level's line. To name one says that the values add up to a quantity.
     */
    readonly stack?: string;
    /**
     * Whether it is drawn as its share of what the whole Stack comes to, the hidden series included (ADR-0901), on an axis from
     * 0% to 100%: on every series of the Stack, or on none.
     */
    readonly share?: boolean;
    /**
     * Whether an Amount's bars run the other way from zero, to the left or down (ADR-0955): its panel then stands back to back, its other Amounts on the one side and
     * this on the other, on one scale of lengths. Its values are handed in, and written everywhere, as they are.
     */
    readonly mirrored?: boolean;
    /** The keys its look is chosen by (ADR-0256); by default its colour key is its id. */
    readonly keys?: AppearanceKeys;
    /** Whether its axis reaches zero; absent takes the default for its kind (ADR-0253, ADR-0290). */
    readonly fromZero?: boolean;
    /** Whether it is values the Consumer computed between quotes (ADR-0257). */
    readonly interpolated?: boolean;
    /** The ranges of an Interpolated series and each one's method (ADR-0257). */
    readonly segments?: readonly Segment[];
    /** The parts of a Level, a rate or an amount per period whose values are expected and not measured (ADR-0812). */
    readonly forecasts?: readonly ForecastPart[];
    /** The labels written on the chart beside its points (ADR-0813); none by default. */
    readonly pointLabels?: PointLabels;
    /** Its points, in increasing position (an Observation's, an Amount's and a Change's in any order). */
    readonly points?: readonly ChartPoint[];
    /** An Observation's colour read from a column (ADR-0320). */
    readonly colourBy?: PointColour;
    /** An Observation's size read from a column (ADR-0320). */
    readonly sizeBy?: PointSize;
    /** An Observation's columns its tooltip says (ADR-0321). */
    readonly details?: readonly PointDetail[];
    /** An Observation's edges between its nodes (ADR-0321). */
    readonly edges?: readonly ChartEdge[];
    /** A Price Range's rows (ADR-0300); its points are then each row's close, or a gap. */
    readonly bars?: readonly PriceBar[];
    /** A Price Range's period fixed by the Consumer (ADR-0302). */
    readonly mergeTo?: CandlePeriod;
    /** The boxes a Price Range is drawn in, each of its rows a run of them from its open to its close (ADR-0943); it stands on a packed axis. Candles by default. */
    readonly inBoxes?: PriceBoxes;
    /** A Distribution's boxes and what they say (ADR-0907); its points are then each box's median, or a gap. */
    readonly distribution?: Distribution;
    /** A Span series' two values at each position (ADR-0908), one a position, in any order; its points are then where each ends, or a gap. */
    readonly spans?: readonly ChartSpan[];
    /** What the two ends of its Spans are; without them a Span runs from its lower value to its higher (ADR-0908). */
    readonly ends?: SpanEnds;
    /** A Profile series' rows (ADR-0949); its points then stand at each row's place among them, from 0, and hold no value. */
    readonly profiles?: readonly ChartProfile[];
    /** The Parts of a branch of the first level (ADR-0950); its points then stand at each one's place among them, from 0, and hold its value. */
    readonly parts?: readonly ChartPart[];
    /** A Flow series' flows (ADR-0951); its points then stand at each one's place among them, from 0, and hold its value. */
    readonly flows?: readonly ChartFlow[];
    /** The Nodes of a series of them (ADR-0954); its points then stand at each one's place among them, from 0, and hold its value. */
    readonly nodes?: readonly ChartNode[];
    /** The tasks of a series of them (ADR-0962); its points then stand at each one's place among them, from 0, and hold how much of it is done. */
    readonly tasks?: readonly ChartTask[];
    /** What each bar of an Amount is read against (ADR-0909). */
    readonly target?: SeriesTarget;
    /** The vertical Interval (ADR-0303, ADR-0304). */
    readonly interval?: SeriesInterval;
    /** An Observation's horizontal Interval (ADR-0304). */
    readonly xInterval?: SeriesInterval;
    /** What each pixel its Chart Source thinned held (ADR-0344). */
    readonly thinned?: readonly PixelSummary[];
    /** The function it is sampled from, in place of points. */
    readonly sampler?: SeriesSampler;
    /** Writes one of its values, as its column does (ADR-0250, ADR-0251). */
    readonly format?: (value: ChartValue) => string;
    /**
     * An Excel number format code in the invariant spelling that writes every value, held or computed (ADR-0420),
     * written invariantly. A code the reader does not read, a date code, and one beside a `format` are refused.
     */
    readonly formatCode?: string;
}

/**
 * What came for a chart since it was made (ADR-0938): points and rows by the identity of their series, and where what is held now begins. A point at a
 * position its series has a value at stands in its place, and any other is added to it, as though each had come alone, in the order they are given. An
 * Observation's are all added, its points sharing positions.
 */
export interface ChartUpdate {
    /** The points that came, by series. */
    readonly points?: Readonly<Record<string, readonly ChartPoint[]>>;
    /** The rows that came of a Price Range, by series: the period under way sent again as it moves, and the next as it opens. */
    readonly bars?: Readonly<Record<string, readonly PriceBar[]>>;
    /** The first position held from now on: every point and row before it is let go of, in every series. Absent, nothing is. */
    readonly from?: number;
    /** The lines its values are read against from now on, in place of those it had, such as one at the last price; absent, they stand. */
    readonly referenceLines?: readonly ReferenceLine[];
    /** What happened along the axis, in place of what it had; absent, that stands. */
    readonly eventMarks?: readonly EventMark[];
    /** The Consumer's Notes, in place of those it had; absent, they stand. */
    readonly notes?: readonly string[];
}

/** One series, its defaults applied. */
export interface ChartSeries {
    /** Its identity. */
    readonly id: string;
    /** Its name. */
    readonly name: string;
    /** Its Series Kind. */
    readonly kind: SeriesKind;
    /** Which interval a step's point stands for. */
    readonly step: StepSide;
    /** Until when, or since when, a Level holds the value of each point, if it does (ADR-0944). */
    readonly held?: StepSide;
    /** The vertical axis it reads on. */
    readonly axis: AxisSide;
    /** Its panel. */
    readonly panel: string;
    /** The Stack it stands in, if any (ADR-0750). */
    readonly stack?: string;
    /** Whether it is drawn as its share of the whole Stack (ADR-0901). */
    readonly share: boolean;
    /** Whether its bars run the other way from zero (ADR-0955). */
    readonly mirrored: boolean;
    /** Whether its panel has a mirrored Amount, so that a value below zero has no bar and its axis writes lengths (ADR-0955). */
    readonly backToBack: boolean;
    /** The keys declared, if any. */
    readonly keys?: AppearanceKeys;
    /** Whether it said it reaches zero, if it said. */
    readonly fromZero?: boolean;
    /** Whether it is the Consumer's interpolation. */
    readonly interpolated: boolean;
    /** Its Segments. */
    readonly segments: readonly Segment[];
    /** Its Forecast Parts, each with its end. */
    readonly forecasts: readonly Required<ForecastPart>[];
    /** The labels beside its points, if any. */
    readonly pointLabels?: Required<PointLabels>;
    /** Its points; a Price Range's are its closes, a Distribution's its medians, and a Span's where each ends. */
    readonly points: readonly ChartPoint[];
    /** Its colour scale, if any. */
    readonly colourBy?: PointColour;
    /** Its size scale, if any. */
    readonly sizeBy?: PointSize;
    /** Its tooltip's columns. */
    readonly details: readonly PointDetail[];
    /** Its edges. */
    readonly edges: readonly ChartEdge[];
    /** A Price Range's rows. */
    readonly bars: readonly PriceBar[];
    /** A Price Range's fixed period, if any. */
    readonly mergeTo?: CandlePeriod;
    /** The boxes a Price Range is drawn in, if it is (ADR-0943). */
    readonly inBoxes?: PriceBoxes;
    /** A Distribution's boxes and what they say, if it is one (ADR-0907). */
    readonly distribution?: Distribution;
    /** A Span series' two values at each position, if it is one (ADR-0908). */
    readonly spans?: readonly ChartSpan[];
    /** What the two ends of its Spans are, if they have names (ADR-0908). */
    readonly ends?: SpanEnds;
    /** A Profile series' rows, if it is one (ADR-0949). */
    readonly profiles?: readonly ChartProfile[];
    /** The Parts of a branch of the first level, if it is one (ADR-0950). */
    readonly parts?: readonly ChartPart[];
    /** A Flow series' flows, if it is one (ADR-0951). */
    readonly flows?: readonly ChartFlow[];
    /** The Nodes of a series of them, if it is one (ADR-0954). */
    readonly nodes?: readonly ChartNode[];
    /** The tasks of a series of them, if it is one (ADR-0962). */
    readonly tasks?: readonly ChartTask[];
    /** What each of its bars is read against, if anything (ADR-0909). */
    readonly target?: SeriesTarget;
    /** Its vertical Interval, if any. */
    readonly interval?: SeriesInterval;
    /** Its horizontal Interval, if any. */
    readonly xInterval?: SeriesInterval;
    /** What its source's thinned pixels held. */
    readonly thinned: readonly PixelSummary[];
    /** Its function, if it is sampled. */
    readonly sampler?: SeriesSampler;
    /** Its writer of values, if any. */
    readonly format?: (value: ChartValue) => string;
    /** The format code that writes its values, if any (ADR-0420). */
    readonly formatCode?: string;
    /** The keys its look is chosen by, its id standing for a colour key it does not set. */
    readonly effectiveKeys: AppearanceKeys;
    /** Whether its axis reaches zero, defaults applied. */
    readonly reachesZero: boolean;
}

/** The look a series' Appearance Keys chose (ADR-0256): slot numbers the stylesheet's Visual Tokens say the look of. */
export interface SeriesLook {
    /** The colour slot, from 0. */
    readonly colour: number;
    /** The line-style slot, from 0 (solid). */
    readonly lineStyle: number;
    /** The marker slot, from 0 (a circle). */
    readonly marker: number;
    /** The marker's shape. */
    readonly shape: MarkerShape;
}

/** The shapes a marker key chooses from, in order. */
export type MarkerShape = 'circle' | 'square' | 'diamond' | 'triangle';
