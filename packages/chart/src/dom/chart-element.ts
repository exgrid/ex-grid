// A chart in the DOM (ADR-0370 section 1): ExChart's Script Core builds and updates the elements inside
// the instance root itself, to the DOM contract the Razor component writes, so ex-chart.css and layer 3
// read both alike. The drawing is SVG written in parts (ADR-0252): a part whose markup did not change is
// not touched, so a move of the pointer rewrites the tooltip and the guide and nothing else.
//
// It holds no view state of the Consumer's (ADR-0272): what the user changes — a series hidden from the
// legend, the range narrowed by a drag or under Chart Filters, the axis switched — is raised as an event
// and taken back as an option, in the data's terms, so it applies to new data as it is. An option that
// changed replaces what the user last did; one that did not leaves it.
//
// The pointer is heard here, where the Razor component needed a script entry to hear it without a round
// trip per move (ADR-0255): only a move onto another position or mark is read, and nothing is measured —
// a position's pixel is the scene's, and the pointer's is the event's offset on the hit layer it is over,
// whose own offsets the layer carries. A press taken against one drawing is refused when it is released
// against another (spine rule 6).
import { densityText, systemClock, type DensityText, type GridDensity } from '@ex-grid/core';
import { onceRested } from '../../../shared/src/rest';
import { standsBeside } from '../bars';
import { edgesOf } from '../bin-edges';
import { carriedIndex, carriedPlace } from '../carried';
import { crosshairReadings, type CrosshairPlace } from '../crosshair';
import { ChartDefinition } from '../definition';
import { resolveMetrics, type Box, type ChartMetrics, type ChartView } from '../metrics';
import type { AxisScale, AxisSide, AxisValues, ChartAxis, ChartPeriod, ChartPeriodChoice, ChartPeriodUnit, ChartSeries } from '../model';
import { motionRefusal, type ChartMotion } from '../motion';
import { defined, elementAt } from '../must';
import { firstBy, roundHalfToEven, roundToDigits } from '../numbers';
import type { ChartTable } from '../csv';
import { middleOfPiece, pieceAt, pointOfPiece, pointsOfPiece, readingOfPiece } from '../drawn-pieces';
import { eventMarkAt, type EventStrip } from '../event-marks';
import { join, linesAt, linesTaken, readingAt, readingOfCell, readingOfEdge, readingOfEvents, readingOfMark, readingOfSlice, type ChartReading } from '../reading';
import { cellAt, type PlacedHeatMap } from '../heat-map';
import { extentOf, isBeforePeriod, isPeriod, periodsAreWritten, periodStart, readPeriod } from '../periods';
import { firstPlace, heightAt, namePlace, placeAt, placeNamed, placesBeside, readingText, stepFrom, stripPanel, type NamedPlace, type ReadPlace, type ReadStep } from '../places';
import { lineAt, type PlacedProfiles } from '../profiles';
import { pointedAt, pointedSlices, sliceAt } from '../round';
import {
    amongPoints, carriedPoints, carriedRows, chosenIn, hasPoints, noPoints, pointsAt, pointsInBox, pointsOfCell, pointsOfMark, samePoints, selectedOf, withPoints, withoutPoints,
    type ChosenPoints, type SelectedPoint,
} from '../selected-points';
import { isInArea, isOfPieces, layScene, legendKeyOf, legendMembers, plotKindOf, positionAt, standingIn, standsAlongNone, takesSketches, valuesBetween, waitingScene, type ChangeWords, type ChartScene, type LegendPlacement, type PanelScene, type PlotKind, type SceneOptions } from '../scene';
import { seriesAround, seriesUnder } from '../series-under';
import type { ScenePlace } from '../sketch-layout';
import { checkSketches, type Sketch } from '../sketches';
import { chartSummary } from '../summary';
import type { AxisStyle } from '../ticks';
import { countsDays, isMilestone } from '../tasks';
import { labelName, writeValue } from '../values';
import { noneUpdated, updatedPoints, type UpdatedPoints } from '../updates';
import { zoomAxesOf, rangeIn, runOf, sharesAt, windowIn, windowOn, type Stretch, type ZoomAxes, type ZoomShares, type ZoomWindow } from '../zoom';
import { ChartSlot, checkedChartChrome, type ChartChrome, type ChartCommand, type ChartFiltersSlotContext, type ChartMenuSlotContext, type ChartToolbarSlotContext } from './chart-chrome';
import { bandMarkup, boxRefusalMarkup, cellGuideMarkup, crosshairMarkup, drawingParts, guideMarkup, sliceGuideMarkup, tooltipMarkup, type DrawingPart, type GuideDot, type TooltipPlace } from './chart-drawing';
import type { ChartFileFormat, FileDrawing } from './chart-files';
import {
    drawsFrom, fingersAt, framed, goesOn, keyFactor, keyShare, movedAlong, pinched, pinchFrom, steppedBy, wheelRests, wheelTurn, zoomedAbout,
    type AlongDrag, type ChartZoom, type FrameDrag, type Pinch, type Pixel,
} from './chart-gestures';
import { ChartNavigator } from './chart-navigator';
import { chartWord, chartWordIds, type ChartLabel } from './chart-words';
import { ChartSync, groupOf, indexRead, isReadAlong, rangeHere, type SharedRange, type SharedReading, type SyncedChart, type SyncGroup } from './chart-sync';
import { pixelOn, placeLayer, svgNodes, svgNs } from './layers';
import { dropSelection, refuseSelection } from './page-text';
import { readEnd, writeEnd } from './range-text';
import { stylesheetName, stylesheetStamp } from './shipped-stylesheet';
import { reasonOf, type LatePart } from './late-part';
import { ownDrawings, savers, sketchPads } from './late-parts';
import type { DrawnAt, OwnDrawing } from './own-drawing';
import { selectionMarkup } from './selection-drawing';
import { setText } from './set-text';
import type { SketchPad } from './sketch-pad';
import { updateMarkup } from './update-drawing';
import { ChartMover, partsBetween, partsUncovered } from './chart-motion';
import { n } from './svg-markup';
import type { TableContent } from './table-block';
import { observeWidth } from './told-width';

/**
 * The range of the horizontal axis the user narrowed the chart to (ADR-0273), in the axis' own values — a
 * date's day number, a number, a category's index — never in pixels (ADR-0272). An end left out is the
 * data's own.
 */
export interface ChartRange {
    /** The first position shown; absent for the data's first. */
    readonly from?: number;
    /** The last position shown; absent for the data's last. */
    readonly to?: number;
    /** The lowest value the left axis shows, which a rectangle dragged across a scatter narrows (ADR-0290); absent for the data's. */
    readonly yFrom?: number;
    /** The highest; absent for the data's. */
    readonly yTo?: number;
    /**
     * A stretch at the end of the data, such as `3 months` (ADR-0939), on an axis of dates: the chart then shows from where that begins to where the data end,
     * and counts it again as they change. `from` beside it says what it came to when it was raised, and is read again from the period. On any other axis it says nothing.
     */
    readonly period?: ChartPeriod;
}

/** A series the user hid or showed from the legend (ADR-0271, ADR-0272). */
export interface SeriesVisibility {
    /** The legend entry's key: the series' identity, which for quotes and their Interpolated curve is the quotes' and hides both (ADR-0257). */
    readonly key: string;
    /** Whether it is now hidden. */
    readonly hidden: boolean;
}

/** A click on a point of a chart (ADR-0258): the series nearest the pointer, at the position clicked. */
export interface ChartPointClick {
    /** The series' identity, as the Chart Definition gives it. */
    readonly seriesId: string;
    /** The position clicked, in the axis' own values. */
    readonly position: number;
    /** The Row Key of an Observation's point clicked, as its point gives it (ADR-0290); absent otherwise. */
    readonly row?: unknown;
}

/** What a chart is drawn from, and what it tells. */
export interface ChartOptions {
    /** The chart, in the data's terms. */
    readonly definition: ChartDefinition;
    /**
     * The drawing's width in CSS pixels; geometry is an option, never only a stylesheet value (ADR-0027). 800 unless given.
     * `'stretch'` draws it as wide as its parent and again as that changes (ADR-1022): the browser tells the chart that
     * width, and until it first has, the chart keeps its height and draws nothing. A parent as wide as its contents has none to
     * give, which `onParentWithoutWidth` hears.
     */
    readonly width?: number | 'stretch';
    /** The drawing's height in CSS pixels; 400 unless given. */
    readonly height?: number;
    /** The density whose font size and glyph widths lay out the labels, as a grid's (ADR-0016, ADR-0028); `standard` unless given. */
    readonly density?: GridDensity;
    /** The chart's name, which its accessible summary and its table's caption begin with (ADR-0275). */
    readonly title?: string;
    /** A description the Consumer adds after the generated summary. */
    readonly description?: string;
    /** Where the legend sits: top (the default), bottom, left or right, aligned, or none (ADR-0271). */
    readonly legend?: LegendPlacement;
    /** How the horizontal axis places and writes its ticks. */
    readonly axisStyle?: AxisStyle;
    /** The panels whose left and right axes the Consumer declared independent (ADR-0251). */
    readonly independentScales?: ReadonlySet<string> | readonly string[];
    /** How many colour slots the stylesheet defines: ten, unless a theme declares more (ADR-0256). */
    readonly colourSlots?: number;
    /** The keys of the series hidden, taken back from `onSeriesVisibilityChanged`. */
    readonly hiddenSeries?: ReadonlySet<string> | readonly string[];
    /**
     * Hears that a `'stretch'` width has a parent that gives it none (ADR-1022): one as wide as its contents, such as an inline
     * block, in which a chart that was never told a width draws nothing. Heard once each time the width is set to `'stretch'`, until the
     * chart is told one, and never thrown, because a layout can pass through this state; a hidden tab is not this. The chart says nothing
     * itself: the Consumer, or its adapter, names the parent.
     */
    readonly onParentWithoutWidth?: () => void;
    /** Hears the user hide or show a series from the legend. */
    readonly onSeriesVisibilityChanged?: (change: SeriesVisibility) => void;
    /** The range shown, taken back from `onRangeChanged`; absent or `null` for the whole range. */
    readonly range?: ChartRange | null;
    /** Hears the user narrow the range, or return it to the whole (`null`): once a gesture, when it is over, however long it moved the chart (ADR-0933). */
    readonly onRangeChanged?: (range: ChartRange | null) => void;
    /**
     * What zooms it beside its keys (ADR-0933): `withCtrl` unless given, the wheel with Ctrl or Cmd held and two fingers; `wheel`, the plain wheel too, for a
     * chart that is the page, since the page is then not scrolled from it; `none`, neither, which leaves both to the browser.
     */
    readonly zoom?: ChartZoom;
    /** The charts it is read and narrowed together with (ADR-0932): those handed the same one. None unless given. */
    readonly sync?: ChartSync;
    /** The scale the horizontal axis is switched to, taken back from `onScaleChanged`; absent for the declared one. */
    readonly scale?: AxisScale;
    /** Hears the user switch the horizontal axis under Chart Filters. */
    readonly onScaleChanged?: (scale: AxisScale) => void;
    /** The vertical axes' scale: `logarithmic`, or absent for proportional (ADR-0290). A value at or below zero keeps them proportional, with a Note naming it. */
    readonly yScale?: AxisScale;
    /** Hears a click on a point: pressed and released at one position, on the series nearest the pointer that has a value there (ADR-0258). */
    readonly onPointClick?: (click: ChartPointClick) => void;
    /** The points chosen, taken back from `onSelectionChanged` (ADR-0935); none unless given. One the definition does not have is not drawn. */
    readonly selected?: readonly SelectedPoint[];
    /**
     * Hears the user choose points (ADR-0935), and is what makes a chart selectable: a click chooses one, with Ctrl or Cmd held one more or one less, and
     * a drag with Shift held those in a box. It is handed the whole new selection, in the definition's order; empty for none. It is raised too when a new
     * definition's names no longer stand where the selection was made, with what is left of it there.
     */
    readonly onSelectionChanged?: (selected: readonly SelectedPoint[]) => void;
    /** The names of the positions gone into, outermost first (ADR-0937), taken back from `onOpenedChanged`; none unless given. The definition handed beside it is of what is there. */
    readonly opened?: readonly string[];
    /**
     * Hears the user go into a position the definition says opens (`axis.opens`), or back (ADR-0937), and is what makes a chart open: a click, a second tap
     * and Enter go in, Backspace and a name of the Trail back. It is handed the whole new list, and answered with the definition of what is there and the
     * list itself, together. The range and the selection, which name positions of the axis that is left, are returned and let go of first.
     */
    readonly onOpenedChanged?: (opened: readonly string[]) => void;
    /**
     * Whether a series stands out from the others of its panel while the user points at it, at its legend entry, or reads its values with the keys
     * (ADR-0931): so unless `false`.
     */
    readonly followsSeries?: boolean;
    /** The series the page has stand out while the user follows none (ADR-0931), by its identity; none unless given. */
    readonly followedSeries?: string | null;
    /** Hears which series the user follows, by the key of its legend entry as `onSeriesVisibilityChanged` says it, and `null` when it is let go (ADR-0931). */
    readonly onFollowedSeriesChanged?: (series: string | null) => void;
    /**
     * Whether a chart handed a definition its last one was `updated` to marks what came with it (ADR-0938): so unless `false`. The mark stands until the
     * definition changes again, and the tooltip says what a changed value was.
     */
    readonly marksUpdates?: boolean;
    /**
     * Has the chart's marks move from what they said to what they say when its values change (ADR-0963); absent, nothing moves. The axes, and everything written,
     * are those of the new values from the first frame. A reader who asked their system for less motion sees none.
     */
    readonly motion?: ChartMotion;
    /** What the user has drawn on it (ADR-0942), taken back from `onSketchesChanged`; nothing unless given. One that has no place on the chart is counted in the Notes. */
    readonly sketches?: readonly Sketch[];
    /**
     * Hears what the user draws, moves, writes and takes away (ADR-0942), and is what makes a chart drawn on: the whole new list, once a gesture, when it is
     * over. The list is plain JSON, and keeping it, sharing it and undoing a change are the page's.
     */
    readonly onSketchesChanged?: (sketches: readonly Sketch[]) => void;
    /** The name a saved file takes, without its extension; the title's when absent, else `chart` (ADR-0282). */
    readonly fileName?: string;
    /** Whether a saved CSV puts a single quote before a field a spreadsheet would read as a formula, as
     * `chartCsvWide`'s `sanitizeFormulas` does: off unless set, so the file carries the data as it is (ADR-0591). */
    readonly sanitizeFormulas?: boolean;
    /** The words of the built-in markup by id (ADR-0370 section 10): the Consumer's, `japaneseChartWords`, or the English. */
    readonly label?: ChartLabel;
    /** The parts a Wrapper's Chrome draws in place of the built-in markup: the toolbar and the context menu's
     * contents (ADR-0281, ADR-0390). */
    readonly chrome?: ChartChrome;
}

// The parts written over a panel's marks, before the first of which its chosen points are drawn (ADR-0935).
const aboveMarks: ReadonlySet<string> = new Set(['event-rings', 'reference-labels', 'labels', 'legend']);

// The parts written over the pointer's own marks as well: a Node's name stands on the bands that leave it (ADR-0951), and a value close beside the bar of its stage
// (ADR-0952), and what a dial says is across its arc and in the middle of it (ADR-0959), and a ring's number stands on the ring (ADR-0960): an outline would strike any of them through.
const aboveGuide: ReadonlySet<string> = new Set(['names']);
const isAboveGuide = ({ key }: DrawingPart): boolean => aboveGuide.has(elementAt(key.split(':'), 0));

// The parts that say what colours and sizes mean, which are of a series and not drawn of it.
const keyParts: ReadonlySet<string> = new Set(['colour', 'size']);

// How near a line is to be on it, in lines of text (ADR-0750, ADR-0931).
const onLine = 0.6;

// What stands between two names of the Trail where it is written as one text (ADR-0937).
const trailBetween = ' › ';

// The width drawn at where none is given, and laid out at while a Stretch width is not told yet (ADR-1022).
const defaultWidth = 800;

// The lattice, in CSS pixels, a drag across a scatter is followed on (ADR-0290).
const dragCell = 4;

// The value of a series' point as it is written, or `null` for a gap.
const writtenAt = (s: ChartSeries, i: number): string | null => {
    const { y } = elementAt(s.points, i);
    return y === null ? null : writeValue(s, y);
};

// Whether a pointer has gone no further than a slip of the hand; one that went nowhere has not.
const isNear = (from: Pixel, to: Pixel | null): boolean => to === null || (Math.abs(to.x - from.x) <= dragCell && Math.abs(to.y - from.y) <= dragCell);

// Where each key takes the reading (ADR-0930).
const readerSteps: ReadonlyMap<string, ReadStep> = new Map([
    ['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowUp', 'up'], ['ArrowDown', 'down'],
    ['Home', 'first'], ['End', 'last'], ['PageUp', 'back'], ['PageDown', 'on'],
] as const);

// The width, in lines of text, a side of a slice has to have for its tooltip to open there (ADR-0902): a tooltip's own is not known before it is drawn.
const tooltipRoom = 12;

// A summary's id, unique on the page even beside another copy of this package: random, as the Razor
// component's is a GUID.
function uniqueId(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    return `ex-chart-${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}`;
}

interface Taken {
    readonly selected: readonly SelectedPoint[];
    readonly hidden: ReadonlySet<string>;
    readonly range: ChartRange | null;
    readonly scale: AxisScale | undefined;
}

// A press held: the drawing it was made against, what it was on there, and where the pointer was put down.
interface Press {
    readonly version: number;
    readonly index: number;
    readonly down: Pointer;
    /**
     * Once an update has drawn the chart anew under it (ADR-0938): whether it was then a click yet, the pointer standing where it was put down, and the series
     * that click was on. Absent on the drawing it was made against.
     */
    readonly carried?: { readonly isStill: boolean; readonly click: string | undefined };
}

interface ScatterPress extends Press {
    readonly x: number;
    readonly y: number;
    readonly panel: number;
}

interface Pointer {
    readonly x: number;
    readonly y: number;
    readonly panel: number;
}

// A press that draws a box (ADR-0935): where it began, on the lattice, what it began on, and how far it has been drawn; `null` while it is still a click.
interface BoxPress extends ScatterPress {
    readonly at: { readonly x: number; readonly y: number } | null;
}

interface Built {
    readonly definition: ChartDefinition;
    readonly metrics: ChartMetrics;
    readonly lineHeight: number;
    readonly fontSize: number;
    readonly view: ChartView;
    readonly scene: ChartScene;
    readonly summary: string;
    /** What it was laid out by and is drawn by where its plot is its kind's own (ADR-1024); `undefined` for any other chart, and while that has not come. */
    readonly own: OwnDrawing | undefined;
}

// A word of the chart's as the page has it (ADR-0276).
type Word = (id: string, ...args: readonly string[]) => string;

// A chart's summary with how many Sketches are on it (ADR-0942).
const countedIn = (summary: string, sketches: number, word: Word): string =>
    (sketches === 0 ? summary : `${summary} ${sketches === 1 ? word(chartWordIds.oneDrawing) : word(chartWordIds.drawings, String(sketches))}`);

// The Note on the Sketches that have no place on the chart.
const missingSaid = (missing: number, word: Word): readonly string[] =>
    (missing === 0 ? [] : [missing === 1 ? word(chartWordIds.oneDrawingMissing) : word(chartWordIds.drawingsMissing, String(missing))]);

// The legend entry that held the keyboard before a paint: its series, the legend it stood in and its place there.
interface HeldEntry {
    readonly element: Element;
    readonly series: string;
    readonly legend: string;
    readonly index: number;
}

interface Command {
    readonly id: string;
    readonly label: string;
    readonly enabled: boolean;
    readonly run: () => void;
    readonly expanded?: boolean;
    readonly pressed?: boolean;
    readonly title?: string;
}

// Two that say one period are the same range, whatever it came to when each was raised (ADR-0939).
const sameRange = (a: ChartRange | null, b: ChartRange | null): boolean =>
    a === b || (a !== null && b !== null && a.period === b.period && (a.period !== undefined || (a.from === b.from && a.to === b.to)) && a.yFrom === b.yFrom && a.yTo === b.yTo);

// What the id of a period's command begins with, and the word on its button by what it is counted in (ADR-0939).
const periodCommand = 'exchart.period.';
const periodWords: Readonly<Record<ChartPeriodUnit, string>> = {
    minute: chartWordIds.periodMinutes, hour: chartWordIds.periodHours, day: chartWordIds.periodDays, week: chartWordIds.periodWeeks,
    month: chartWordIds.periodMonths, quarter: chartWordIds.periodQuarters, year: chartWordIds.periodYears,
};

const sameSelected = (a: readonly SelectedPoint[], b: readonly SelectedPoint[]): boolean => a === b || (a.length === b.length && a.every((p, i) => {
    const q = b[i];
    return q !== undefined && p.seriesId === q.seriesId && p.position === q.position && Object.is(p.row, q.row);
}));

// Whether an untyped caller's value is a Selected Point.
function isSelectedPoint(value: unknown): boolean {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const { seriesId, position }: { readonly seriesId?: unknown; readonly position?: unknown } = value;
    return typeof seriesId === 'string' && typeof position === 'number' && Number.isFinite(position);
}

// The first and the last position a definition holds, found once for each; the wrong way round where it holds none.
const reaches = new WeakMap<ChartDefinition, Stretch>();
function reachOf(definition: ChartDefinition): Stretch {
    const known = reaches.get(definition);
    if (known !== undefined) {
        return known;
    }
    const reach = { from: Infinity, to: -Infinity, ...extentOf(definition) };
    reaches.set(definition, reach);
    return reach;
}

// Two lists of what was drawn from alike, one by one.
const alikeIn = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((v, i) => alike(v, b[i]));

// Two windows alike, but for what a sum of fractions leaves.
const sameStretch = (a: Stretch, b: Stretch): boolean => Math.abs(a.from - b.from) + Math.abs(a.to - b.to) <= (b.to - b.from) * 1e-9;

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...a].every(k => b.has(k));

/** Two plain values alike: numbers, strings, arrays, sets and objects of them, compared by what they hold. */
function plain(value: unknown): value is object {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return false;
    }
    const prototype: unknown = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function alike(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) {
        return true;
    }
    if (a instanceof Set && b instanceof Set) {
        return a.size === b.size && [...a].every(k => b.has(k));
    }
    if (Array.isArray(a) && Array.isArray(b)) {
        return a.length === b.length && a.every((v, i) => alike(v, b[i]));
    }
    // Only plain objects compare by their entries: an instance, such as a Chart Definition, holds its state where
    // entries do not reach, so it is the same only when it is the same instance.
    if (plain(a) && plain(b)) {
        const ea: [string, unknown][] = Object.entries(a);
        const eb = new Map<string, unknown>(Object.entries(b));
        return ea.length === eb.size && ea.every(([k, v]) => eb.has(k) && alike(v, eb.get(k)));
    }
    return false;
}

const setOf = (keys: ReadonlySet<string> | readonly string[] | undefined): ReadonlySet<string> => new Set(keys);

/** The chart behind {@link createChart}'s handle. */
export class ChartElement {
    readonly #root: HTMLElement;
    readonly #summaryId: string;
    #options: ChartOptions;
    #destroyed = false;

    // What the user changed, as last taken from an option or a gesture, and the options it was taken from.
    #hidden: ReadonlySet<string> = new Set();
    #range: ChartRange | null = null;
    #scale: AxisScale | undefined;
    #selected: readonly SelectedPoint[] = [];
    #taken: Taken | undefined;

    // The scene and what it was built from.
    #text: DensityText | undefined;
    #textDensity: GridDensity | undefined;
    #built: Built;
    #table: ChartTable | null = null;
    #builtFrom: readonly unknown[] = [];

    // The drawing's version (ADR-0272): a press taken against another is refused when it is released.
    #version = 0;

    // The pointer: where it rests over a hit layer, the position or mark it is over, and what is read there.
    #over: Pointer | null = null;
    #pointerIndex: number | null = null;
    #pointerPanel = 0;
    #readingY = 0;
    #reading: ChartReading | null = null;
    #dots: readonly (Omit<GuideDot, 'current'> & { readonly id: string })[] = [];
    // The series the keys or the pointer are on, as last painted: it stands out in the tooltip and on the guide.
    #current: string | null = null;
    // The Followed Series' other ways in (ADR-0931): the legend entry under the pointer, the one the keyboard reached, and the series the last tap was on.
    #entryOver: string | null = null;
    #entryReached: string | null = null;
    #tapped: string | null = null;
    // Whether any series is paled, and what was last raised.
    #pales = false;
    #followedTold: string | null = null;
    #press: Press | null = null;
    #pressAt: ScatterPress | null = null;
    #dragAt: { readonly x: number; readonly y: number } | null = null;
    // Where the pointer that holds the press was last, and what the last update brought or changed (ADR-0938), with what is drawn of it.
    #pressedTo: Pointer | null = null;
    #updated: UpdatedPoints = noneUpdated;
    // What is on its way (ADR-0963), whether the chart has drawn a value yet, and the parts last drawn between two charts.
    readonly #mover: ChartMover;
    #hasDrawn = false;
    #between: { readonly built: Built; readonly share: number; readonly parts: readonly DrawingPart[] } | null = null;
    #updatedDrawn: { readonly built: Built; readonly points: UpdatedPoints; readonly parts: ReadonlyMap<string, DrawingPart> } | null = null;
    #lastCell = '';
    // The selection's gestures (ADR-0935): the box being drawn, whether the press adds to what is chosen, and whether Select points is on.
    #box: BoxPress | null = null;
    // A press beside the slices of a circle or the Parts: a click there lets the selection go (ADR-0935).
    #pressOff: Press | null = null;
    #adds = false;
    #selecting = false;
    // Whether the box being drawn leaves, of the rows chosen, those in it (ADR-0949).
    #narrowsRows = false;
    // Going into a position (ADR-0937): whether the press chooses and so opens nothing, whether it is a tap on what was not read before, which reads it and no
    // more, and whether the last click opened, so that the rest of a double click does nothing. And whether the keyboard pressed a name of the Trail.
    #chooses = false;
    #onlyReads = false;
    #clickOpened = false;
    #trailByKeys = false;
    // What is chosen, as the definition drawn counts it, and what is drawn of it, each kept while what it is made from stands.
    #chosenFrom: { readonly definition: ChartDefinition; readonly selected: readonly SelectedPoint[]; readonly points: ChosenPoints } | null = null;
    #chosenDrawn: { readonly built: Built; readonly points: ChosenPoints; readonly parts: ReadonlyMap<string, DrawingPart> } | null = null;
    // Who holds the reading (ADR-0930): the pointer over a plot, a tap whose finger has left, the keyboard, or another chart of its Chart Sync
    // (ADR-0932); and where the last tap or key left it, in the data's terms too, by which it is found again when the chart is drawn anew.
    #heldBy: 'pointer' | 'tap' | 'keys' | 'sync' = 'pointer';
    #held: { readonly place: ReadPlace; readonly name: NamedPlace } | null = null;
    #stopTap: (() => void) | null = null;
    // The charts it is read and narrowed together with (ADR-0932), and how they reach it.
    #sync: SyncGroup | null = null;
    readonly #synced: SyncedChart = {
        follow: (values, reading) => { this.#follow(values, reading); }, narrowWith: (range, told) => { this.#narrowWith(range, told); }, settle: () => { this.#settle(); },
        lastDate: () => this.#dates.last, recount: () => { this.#recountWith(); },
    };
    // Zoomed and moved (ADR-0933): the range the page last heard or handed, which the one shown is ahead of while a gesture lasts; how far the gesture has
    // come, which the range, with its ends on positions, does not say; the axes it goes along, while what they are made from stands; and how far the chart
    // was seen to reach with nothing narrowed.
    #told: ChartRange | null = null;
    #zoomed: { readonly axes: ZoomAxes; readonly window: ZoomWindow; readonly range: ChartRange | null; readonly isWhole: boolean } | null = null;
    #zoomAxesFrom: { readonly from: readonly unknown[]; readonly axes: ZoomAxes | null } | null = null;
    // The chart of everything there is, of which this one holds a part, as a Navigator draws it (ADR-0934), and what both were laid out from.
    #wholeFrom: { readonly from: readonly unknown[]; readonly built: Built } | null = null;
    #laidWhole: { readonly from: readonly unknown[]; readonly built: Built } | null = null;
    #seen: Stretch | null = null;
    // What it held with nothing narrowed while its drawing was on the way: how far that reaches is known once it has come (ADR-1024).
    #unseen: ChartDefinition | null = null;
    // The first and the last position it held with nothing narrowed, and where each button's period begins, kept while what they are counted from stands (ADR-0939).
    #seenHeld: Stretch | null = null;
    // The period counted last, where it came to begin, between which positions the data stood then, and where it was counted back from.
    #countedFrom: { readonly period: ChartPeriod; readonly from: number; readonly held: Stretch; readonly end: number } | null = null;
    #periodsFrom: { readonly from: readonly unknown[]; readonly starts: ReadonlyMap<ChartPeriodChoice, number | null> } | null = null;
    // A wheel that has not rested yet or a key not let go, and what is heard meanwhile; the fingers down on the plots, and what two of them do; and a drag along the names.
    #stopWheel: (() => void) | null = null;
    readonly #fingers = new Map<number, Pixel>();
    #pinch: Pinch | null = null;
    #isSpent = false;
    #alongDrag: AlongDrag | null = null;
    // The strip under the plots, and a drag on it (ADR-0934).
    #navigator: ChartNavigator | null = null;
    // What the user draws on it (ADR-0942), once there is something to draw and what draws it has come (ADR-1024).
    #pad: SketchPad | null = null;
    // The parts it asked for that have not come yet, those that did not come or could not be drawn with and what is said of that, and whether its plots held the keyboard as it began to wait for one (ADR-1024).
    readonly #asked = new Set<LatePart<unknown>>();
    readonly #failed = new Map<LatePart<unknown>, { readonly said: string; readonly reason: string }>();
    #hadKeyboard = false;
    #frameDrag: FrameDrag | null = null;
    // Where on the screen the pointer last moved to. A browser reports a move under a pointer at rest when the page changes beneath it.
    #movedTo = '';

    #filtersOpen = false;
    #tableOpen = false;
    #fromText: string | null = null;
    #toText: string | null = null;
    #filterError: string | null = null;
    #menu: { readonly x: number; readonly y: number } | null = null;
    #menuShape: string | null = null;
    #menuOpener: Element | null = null;

    // The elements the chart keeps between paints.
    readonly #toolbar: HTMLDivElement;
    readonly #stage: HTMLDivElement;
    readonly #svg: SVGSVGElement;
    readonly #reader: HTMLDivElement;
    #trail: { readonly element: HTMLElement; readonly shape: string } | null = null;
    readonly #title: SVGTitleElement;
    #filters: HTMLDivElement | null = null;
    readonly #notice: HTMLDivElement;
    // Under a Stretch width (ADR-1022): the width its parent gives it, none until the browser first says it, and what stops hearing it.
    #room: number | undefined;
    #stopRoom: (() => void) | null = null;
    // Whether the root's `contain` is the chart's, which it is only as wide as its parent: another time it is the Consumer's.
    #contains = false;
    // The root's own properties the chart sets, so destroy() takes back only those, and `contain` where it is the chart's.
    static readonly #rootProperties = ['width', 'font-size', '--ex-chart-line-height'] as const;
    // The SVG parts of the scene last drawn, kept while the scene is the same.
    #drawn: { readonly built: Built; readonly parts: readonly DrawingPart[] } | null = null;
    #menuParts: readonly HTMLElement[] = [];
    // The Chrome's parts, while a slot is given for them (ADR-0390).
    #toolbarSlot: ChartSlot<ChartToolbarSlotContext> | null = null;
    #menuSlot: ChartSlot<ChartMenuSlotContext> | null = null;
    #notes: HTMLUListElement | null = null;
    #tableBlock: HTMLElement | null = null;
    #tableShown: ChartTable | 'notice' | null = null;
    #tableCaption = '';
    #tableNotice = '';
    #parts: readonly (DrawingPart & { readonly nodes: readonly ChildNode[] })[] = [];
    #hits: ReadonlyMap<number, HTMLDivElement> = new Map();
    #hitPlots = '';
    #along: HTMLDivElement | null = null;
    #tooltip: Element | null = null;
    #tooltipMarkup = '';
    // The reading Escape dismissed the tooltip at (WCAG 1.4.13, ADR-0583): it stays away until the pointer reads
    // another point or leaves. Escape is heard on the document only while a tooltip stands, and answers only it.
    #tooltipDismissedAt: { readonly index: number; readonly panel: number } | null = null;
    #stopEscape: (() => void) | null = null;
    // The Escape that dismissed the tooltip, which is not heard again as one that clears the selection (ADR-0935).
    #escaped: KeyboardEvent | null = null;
    #notesShown: readonly string[] = [];
    readonly #unlisten: readonly (() => void)[];

    constructor(root: HTMLElement, options: ChartOptions) {
        this.#root = root;
        this.#summaryId = uniqueId();
        this.#options = ChartElement.#checked(options);

        root.replaceChildren();
        root.classList.add('ex-chart');
        const notice = document.createElement('div');
        notice.setAttribute('data-ex-notice', 'stylesheet');
        notice.setAttribute('data-ex-stylesheet', stylesheetName);
        notice.setAttribute('data-ex-stamp', stylesheetStamp);
        notice.style.display = 'none';
        root.append(notice);
        this.#notice = notice;
        this.#toolbar = document.createElement('div');
        this.#toolbar.className = 'ex-chart-toolbar';
        this.#toolbar.setAttribute('role', 'toolbar');
        root.append(this.#toolbar);
        this.#stage = document.createElement('div');
        this.#stage.className = 'ex-chart-stage';
        this.#svg = document.createElementNS(svgNs, 'svg');
        this.#svg.setAttribute('class', 'ex-chart-svg');
        this.#svg.setAttribute('role', 'img');
        this.#svg.setAttribute('aria-labelledby', this.#summaryId);
        this.#title = document.createElementNS(svgNs, 'title');
        this.#title.id = this.#summaryId;
        this.#svg.append(this.#title);
        this.#reader = document.createElement('div');
        this.#reader.className = 'ex-chart-reader';
        this.#reader.setAttribute('role', 'slider');
        this.#stage.append(this.#svg, this.#reader);
        root.append(this.#stage);

        const unlisten: (() => void)[] = [];
        const listen = <K extends keyof HTMLElementEventMap>(type: K, handle: (event: HTMLElementEventMap[K]) => void): void => {
            // Which series is followed is told once the event is through, whatever it came to (ADR-0931).
            const heard = (event: HTMLElementEventMap[K]): void => {
                handle(event);
                this.#tellFollowed();
            };
            root.addEventListener(type, heard);
            unlisten.push(() => { root.removeEventListener(type, heard); });
        };
        listen('pointermove', e => { this.#onMove(e); });
        listen('pointerdown', e => { this.#onDown(e); });
        listen('mousedown', e => {
            dropSelection(e);
            this.#onMouseDown(e);
        });
        listen('selectstart', refuseSelection);
        listen('pointerup', e => { this.#onUp(e); });
        listen('pointercancel', e => { this.#onCancel(e); });
        listen('pointerleave', () => { this.#onLeave(); });
        listen('click', e => { this.#onClick(e); });
        listen('dblclick', e => { this.#onDoubleClick(e); });
        listen('keydown', e => { this.#onKey(e); });
        listen('focusin', e => {
            this.#pad?.onFocusIn(e.target);
            if (e.target === this.#reader) {
                this.#onReaderFocus();
            }
            this.#onEntryFocus(e.target);
        });
        listen('focusout', e => {
            this.#pad?.onFocusOut(e.target, e.relatedTarget);
            if (e.target === this.#reader && this.#heldBy === 'keys') {
                this.#letGo();
            }
            this.#onEntryFocus(null);
        });
        listen('contextmenu', e => { this.#onContextMenu(e); });
        listen('input', e => { this.#onInput(e); });
        listen('change', e => { this.#onChange(e); });
        // Heard on the stage alone, and not passively: what the chart takes of the wheel and of two fingers is kept from the page, the rest left to it (ADR-0933).
        const take = <K extends 'wheel' | 'touchstart' | 'touchmove'>(type: K, handle: (event: HTMLElementEventMap[K]) => void): void => {
            const stage = this.#stage;
            stage.addEventListener(type, handle, { passive: false });
            unlisten.push(() => { stage.removeEventListener(type, handle); });
        };
        take('wheel', e => { this.#onWheel(e); });
        for (const type of ['touchstart', 'touchmove'] as const) {
            take(type, e => {
                if (this.#pinch !== null && e.cancelable) {
                    e.preventDefault();
                }
            });
        }
        this.#unlisten = unlisten;
        this.#mover = new ChartMover({ root, draw: () => { this.#paintMoving(); }, rest: () => { this.#paintStage(); } });
        this.#take(this.#options);
        this.#builtFrom = this.#inputs();
        this.#built = this.#layout();
        this.#layPad();
        this.#see();
        this.#version = 1;
        this.#openFirst();
        // A chart its Chrome cannot draw is not made: what it attached is taken back, and the error thrown on.
        try {
            this.#takeSync();
            this.#paint();
        } catch (error) {
            this.destroy();
            throw error;
        }
        this.#askForParts();
        this.#hearRoom();
    }

    // What stays selected when one definition gives way to another: positions by their names, and rows on columns, Parts, Flows and Nodes as what they are (ADR-0949, ADR-0950, ADR-0951, ADR-0954).
    static #carried(before: ChartDefinition, after: ChartDefinition, selected: readonly SelectedPoint[]): readonly SelectedPoint[] {
        if ([before, after].every(d => d.profiles === undefined && d.parts === undefined && d.flows === undefined && d.nodes === undefined)) {
            return carriedPoints(before.axis, after.axis, selected);
        }
        const kept = carriedRows(before, after, selected);
        return kept.length === selected.length ? selected : kept;
    }

    /** Takes the options again, whole: what did not change costs nothing. */
    update(options: ChartOptions): void {
        this.#alive();
        const { definition, opened: left = [] } = this.#options;
        const waited = this.#isWaiting;
        const next = ChartElement.#checked(options);
        const updates = next.definition === definition ? undefined : next.definition.updatesSince(definition);
        const press = updates === undefined ? null : this.#gripped();
        if (next.definition !== definition) {
            this.#updated = updates === undefined ? noneUpdated : updatedPoints(definition.series, next.definition.series, updates);
        }
        // A chart of a declared width keeps it until its parent's is told.
        this.#room = next.width === 'stretch' ? this.#room ?? this.#declaredWidth : undefined;
        this.#options = next;
        this.#hearRoom();
        const handed = this.#take(this.#options);
        this.#standAfter(left);
        // Names move as their values do, and a selection goes with its names (ADR-0935); one handed with the definition is in its terms already.
        const carried = handed ? this.#selected : ChartElement.#carried(definition, this.#options.definition, this.#selected);
        const moved = carried !== this.#selected;
        this.#selected = carried;
        try {
            this.#drawUpdated(definition, press);
        } catch (error) {
            // Its caller hears of it. A chart that waited has no drawing to go on showing: it waits on, and says why.
            const own = this.#ownPartOf(this.#built.definition);
            if (waited && own !== undefined) {
                this.#sayUndrawn(own, error);
            }
            throw error;
        }
        this.#askForParts();
        // The strip went from under the pointer that held it: what it came to is told.
        if (this.#frameDrag !== null && this.#navigator === null) {
            this.#frameDrag = null;
            this.#settle();
        }
        if (definition !== this.#options.definition) {
            this.#sync?.recount(this.#synced);
        }
        if (moved) {
            this.raiseSelection();
        }
        this.#tellFollowed();
    }

    // Draws the options just taken over what was drawn of `before`.
    #drawUpdated(before: ChartDefinition, press: (() => void) | null): void {
        // What came, here or to another chart since, is tried again now.
        this.#forget(part => part.held !== undefined);
        this.#rebuild(press);
        this.#layPad();
        // One that did not come, and that the chart has no use for now, is no longer spoken of.
        this.#forget(part => !this.#partsNeeded.includes(part));
        if (this.#isWaiting) {
            this.#mover.stop();
        } else if (before !== this.#options.definition && this.#hasDrawn) {
            this.#mover.change(before, this.#options.definition, this.#options.motion, this.#scene.panels.some(p => [p.left, p.right].some(axis => axis?.logarithmic === true)));
        }
        this.#openFirst();
        this.#takeSync();
        this.#paint();
    }

    /**
     * Raises `onSelectionChanged` with what is chosen of the definition drawn: for a Framework Adapter whose host refused a selection that was made
     * on data replaced before it learned of it (ADR-0935, spine rule 6).
     */
    raiseSelection(): void {
        this.#alive();
        this.#selected = selectedOf(this.#options.definition, this.#chosen);
        this.#options.onSelectionChanged?.(this.#selected);
    }

    /**
     * Returns the range the user narrowed to the whole without raising `onRangeChanged`: a Framework Adapter's
     * refusal of a narrowing its host learned was taken against data replaced before it ended (ADR-0272, spine rule 6).
     */
    dropRange(): void {
        this.#alive();
        if (this.#range !== null) {
            this.#endGesture();
            this.#told = null;
            this.#showRange(null);
            this.#sync?.narrow(this.#synced, null, true);
        }
    }

    /** Stops the chart: it hears nothing more and empties its element. */
    destroy(): void {
        if (this.#destroyed) {
            return;
        }
        this.#destroyed = true;
        this.#mover.stop();
        // A gesture that was not over is told to nobody here: the page has let the chart go.
        this.#endGesture();
        this.#sync?.leave(this.#synced);
        for (const stop of this.#unlisten) {
            stop();
        }
        this.#stopRoom?.();
        this.#hearEscape(false);
        this.#pad?.destroy();
        this.#setHeldBy('pointer');
        // The Chrome's contents go before the elements they stand in.
        this.#toolbarSlot?.hide();
        this.#menuSlot?.hide();
        this.#root.replaceChildren();
        this.#root.classList.remove('ex-chart');
        for (const property of ChartElement.#rootProperties) {
            this.#root.style.removeProperty(property);
        }
        this.#contain(false);
    }

    /**
     * Saves the chart as a file, as the user sees it: CSV of the visible series in the range shown, the SVG of
     * the drawing, or that SVG painted to PNG at the screen's Device Pixel (ADR-0282). One call is one save.
     * False for a CSV of a chart its Chart Source thinned, which would hold only the points drawn (ADR-0344),
     * and once the chart is destroyed.
     */
    async download(format: ChartFileFormat): Promise<boolean> {
        if (this.#destroyed || (format === 'csv' && this.#thinnedAtSource)) {
            return false;
        }
        // Taken now: the file is of the chart as it stands at the click, whatever it is handed while what draws or saves it is on the way (ADR-1024).
        const write = this.#fileAsItStands(format);
        // What an earlier file was refused for goes, where the chart is drawn without it.
        this.#forget(part => !this.#isWaiting && !this.#partsNeeded.includes(part));
        this.#paintNotes();
        const missing = [savers, ...(format === 'csv' ? [] : this.#partsOfPicture)].filter(({ held }) => held === undefined);
        if (missing.length > 0) {
            // One the chart is drawn with, and that did not come before, it is drawn with as well.
            this.#askForParts();
            if (!await this.#standsOnce(missing)) {
                return false;
            }
        }
        return await write();
    }

    // Whether the chart still stands once the parts have come. Of one that has gone there is nothing to save, whether they came or not.
    async #standsOnce(parts: readonly LatePart<unknown>[]): Promise<boolean> {
        try {
            await Promise.all(parts.map(part => this.#load(part, () => true)));
        // oxlint-disable-next-line ex-grid/no-catch -- a chart that has gone saves nothing, which the answer says (ADR-0282); any other failure is the caller's
        } catch (error) {
            if (!this.#destroyed) {
                throw error;
            }
        }
        return !this.#destroyed;
    }

    // Saves the chart as it stands at the call, once everything it is written with has come.
    #fileAsItStands(format: ChartFileFormat): () => Promise<boolean> {
        const { definition, metrics, view, fontSize, lineHeight } = this.#built;
        const { fileName: named, sanitizeFormulas = false } = this.#options;
        const title = this.#titled(' - ', ' - ');
        const picture = format === 'csv' ? null : this.#pictureAsItStands();
        return async () => {
            const { chartCsvWide, fileName, mediaType, paintPng, save, screenTheme, svgFile } = defined(savers.held, 'what saves a file');
            const name = fileName(named, title, format);
            if (picture === null) {
                save(name, mediaType(format), chartCsvWide(definition, metrics, view, { sanitizeFormulas }));
                return true;
            }
            const { width, height } = metrics;
            const svg = svgFile({ ...picture(), width, height, fontSize, lineHeight, theme: screenTheme(this.#root), textWidth: resolveMetrics(metrics).textWidth });
            save(name, mediaType(format), format === 'svg' ? svg.text : await paintPng(svg.text, width, svg.height));
            return true;
        };
    }

    // The chart's drawing as it stands at the call, with its Sketches and what is said under it: laid out where what lays it out or places them was on the way.
    #pictureAsItStands(): () => Pick<FileDrawing, 'scene' | 'own' | 'notes' | 'summary' | 'over'> {
        const { definition } = this.#options;
        const [built, sketches, word] = [this.#built, this.#sketchesNow, this.#wording];
        const lay = this.#isWaiting ? this.#layingOut() : null;
        const drawn = this.#pad === null || lay !== null ? null : { markup: this.#pad.fileMarkup(), missing: this.#pad.missing };
        const trail = this.#opened.length === 0 ? [] : [word(chartWordIds.trailSaved, this.#opened.join(trailBetween))];
        return () => {
            const { metrics, view, scene, own, summary } = lay === null ? built : lay(this.#ownPartOf(definition)?.held);
            const { markup, missing } = drawn ?? (sketches.length === 0 ? { markup: '', missing: 0 }
                : defined(sketchPads.held, 'what places the Sketches').sketchesOn({ definition, scene, metrics, view }, sketches, word));
            return { scene, own, notes: [...trail, ...scene.notes, ...missingSaid(missing, word)], summary: countedIn(summary, sketches.length, word), over: markup };
        };
    }

    // ---- Options ----

    static #checked(options: ChartOptions): ChartOptions {
        // An untyped caller's options are checked here, at the boundary (CONVENTIONS.md).
        const { definition, width, height, onParentWithoutWidth, onSeriesVisibilityChanged, onRangeChanged, onScaleChanged, onPointClick, onSelectionChanged, onOpenedChanged, selected, opened, label, chrome, sync, zoom, range,
            followsSeries, followedSeries, onFollowedSeriesChanged, marksUpdates, motion, sketches, onSketchesChanged }: {
            readonly definition?: unknown; readonly width?: unknown; readonly height?: unknown; readonly onParentWithoutWidth?: unknown; readonly onSeriesVisibilityChanged?: unknown;
            readonly onRangeChanged?: unknown; readonly onScaleChanged?: unknown; readonly onPointClick?: unknown; readonly onSelectionChanged?: unknown;
            readonly onOpenedChanged?: unknown; readonly selected?: unknown; readonly opened?: unknown; readonly label?: unknown; readonly chrome?: unknown; readonly sync?: unknown;
            readonly zoom?: unknown; readonly range?: unknown; readonly followsSeries?: unknown; readonly followedSeries?: unknown; readonly onFollowedSeriesChanged?: unknown;
            readonly marksUpdates?: unknown; readonly motion?: unknown; readonly sketches?: unknown; readonly onSketchesChanged?: unknown;
        } = options;
        checkedChartChrome(chrome);
        if (!(definition instanceof ChartDefinition)) {
            throw new TypeError('An ExChart is given its definition, a ChartDefinition.');
        }
        for (const [name, value, words] of [['width', width === 'stretch' ? undefined : width, ', or \'stretch\' (ADR-1022)'], ['height', height, '']] as const) {
            if (value !== undefined && !(typeof value === 'number' && Number.isFinite(value) && value > 0)) {
                throw new RangeError(`An ExChart's ${name} is a finite, positive number of CSS pixels${words}. (${name}: ${typeof value === 'number' ? String(value) : `a ${typeof value}`})`);
            }
        }
        for (const [name, value] of [['onParentWithoutWidth', onParentWithoutWidth], ['onSeriesVisibilityChanged', onSeriesVisibilityChanged], ['onRangeChanged', onRangeChanged],
            ['onScaleChanged', onScaleChanged], ['onPointClick', onPointClick], ['onSelectionChanged', onSelectionChanged], ['onOpenedChanged', onOpenedChanged],
            ['onFollowedSeriesChanged', onFollowedSeriesChanged], ['onSketchesChanged', onSketchesChanged], ['label', label]] as const) {
            if (value !== undefined && typeof value !== 'function') {
                throw new TypeError(`An ExChart's ${name} is a function.`);
            }
        }
        if (sync !== undefined && !(sync instanceof ChartSync)) {
            throw new TypeError('An ExChart\'s sync is a ChartSync, the same one as the charts it is read and narrowed with (ADR-0932).');
        }
        if (zoom !== undefined && zoom !== 'withCtrl' && zoom !== 'wheel' && zoom !== 'none') {
            throw new RangeError('An ExChart\'s zoom is \'withCtrl\', \'wheel\' or \'none\' (ADR-0933).');
        }
        if (followsSeries !== undefined && typeof followsSeries !== 'boolean') {
            throw new TypeError('An ExChart\'s followsSeries is true or false (ADR-0931).');
        }
        if (marksUpdates !== undefined && typeof marksUpdates !== 'boolean') {
            throw new TypeError('An ExChart\'s marksUpdates is true or false (ADR-0938).');
        }
        const motionProblem = motion === undefined ? undefined : motionRefusal(motion);
        if (motionProblem !== undefined) {
            throw new RangeError(motionProblem);
        }
        if (followedSeries !== undefined && followedSeries !== null && typeof followedSeries !== 'string') {
            throw new TypeError('An ExChart\'s followedSeries is a series\' identity, or null for none (ADR-0931).');
        }
        if (sketches !== undefined) {
            checkSketches(sketches);
        }
        const { period }: { readonly period?: unknown } = typeof range === 'object' && range !== null ? range : {};
        if (period !== undefined && !(typeof period === 'string' && isPeriod(period))) {
            throw new RangeError(`An ExChart's range says a period as ${periodsAreWritten} (ADR-0939). (period: ${typeof period === 'string' ? `'${period}'` : `a ${typeof period}`})`);
        }
        if (selected !== undefined && !(Array.isArray(selected) && selected.every(isSelectedPoint))) {
            throw new TypeError('An ExChart\'s selected is a list of the points chosen, each its seriesId, a text, and its position, a finite number (ADR-0935).');
        }
        if (opened !== undefined && !(Array.isArray(opened) && opened.every(name => typeof name === 'string'))) {
            throw new TypeError('An ExChart\'s opened is a list of the names gone into, each a text, outermost first (ADR-0937).');
        }
        return options;
    }

    // Taken back as plain options (ADR-0272): an option that changed replaces what the user last did; one
    // that did not leaves it. Compared by what they hold, so a set or a range made again on every render is
    // the same option. True where a selection was taken.
    #take(options: ChartOptions): boolean {
        const { selected = [], sketches = [], onSketchesChanged } = options;
        this.#pad?.take(sketches, onSketchesChanged !== undefined);
        const hidden = setOf(options.hiddenSeries);
        const range = options.range === undefined ? null : options.range;
        const taken = this.#taken;
        if (taken === undefined || !sameSet(taken.hidden, hidden)) {
            this.#hidden = hidden;
        }
        // The range last raised, handed back, is no news, whatever a gesture has done since; one of the page's own ends the gesture and stands (ADR-0933).
        if (taken === undefined || (!sameRange(taken.range, range) && !sameRange(range, this.#told))) {
            this.#endGesture();
            this.#range = range;
            this.#told = range;
        }
        // A period is counted from where the data of the definition handed end (ADR-0939).
        if (this.#range?.period !== undefined) {
            const isTold = sameRange(this.#range, this.#told);
            this.#range = this.#counted(this.#range);
            this.#told = isTold ? this.#range : this.#told;
        }
        if (taken === undefined || taken.scale !== options.scale) {
            this.#scale = options.scale;
        }
        const chosen = taken === undefined || !sameSelected(taken.selected, selected);
        if (chosen) {
            this.#selected = selected;
        }
        // A chart that no longer hears a selection makes none.
        this.#selecting = this.#selecting && options.onSelectionChanged !== undefined;
        this.#taken = { hidden, range, scale: options.scale, selected };
        return chosen;
    }

    get #width(): number {
        return this.#declaredWidth ?? this.#room ?? defaultWidth;
    }

    get #declaredWidth(): number | undefined {
        const { width = defaultWidth } = this.#options;
        return width === 'stretch' ? undefined : width;
    }

    // Whether the browser has yet to say how wide the chart is (ADR-1022): what is laid out until then is drawn nowhere.
    get #isUntold(): boolean {
        return this.#declaredWidth === undefined && this.#room === undefined;
    }

    // Hears its parent's width while it is asked to be as wide, and takes each as an update that says another width.
    #hearRoom(): void {
        if (this.#declaredWidth !== undefined) {
            this.#stopRoom?.();
            this.#stopRoom = null;
        } else {
            this.#stopRoom ??= observeWidth(this.#root, width => {
                this.#room = width;
                this.update(this.#options);
            }, () => { this.#options.onParentWithoutWidth?.(); });
        }
    }

    // As wide as its parent, what is drawn in the root counts for nothing in that width, or a flex or grid track would never narrow again (ADR-1022).
    #contain(contains: boolean): void {
        if (contains) this.#root.style.setProperty('contain', 'inline-size');
        else if (this.#contains) this.#root.style.removeProperty('contain');
        this.#contains = contains;
    }

    get #height(): number {
        const { height = 400 } = this.#options;
        return height;
    }

    #word(id: string, ...args: readonly string[]): string {
        return this.#wording(id, ...args);
    }

    // The page's words as it hands them now.
    get #wording(): Word {
        const { label } = this.#options;
        return (id, ...args) => chartWord(id, label, ...args);
    }

    #alive(): void {
        if (this.#destroyed) {
            throw new Error('This chart was destroyed; create another.');
        }
    }

    // ---- The scene ----

    get #metrics(): ChartMetrics {
        return this.#built.metrics;
    }

    get #lineHeight(): number {
        return this.#built.lineHeight;
    }

    get #fontSize(): number {
        return this.#built.fontSize;
    }

    get #view(): ChartView {
        return this.#built.view;
    }

    get #scene(): ChartScene {
        return this.#built.scene;
    }

    get #summary(): string {
        return this.#built.summary;
    }

    // The summary with how much the user has drawn on it (ADR-0942), and the Notes with how much of that is not shown.
    get #summaryNow(): string {
        return countedIn(this.#summary, this.#sketchesNow.length, this.#wording);
    }

    // The Sketches as the user last left them, or as the page hands them until what draws them has come.
    get #sketchesNow(): readonly Sketch[] {
        const { sketches = [] } = this.#options;
        return this.#pad === null ? sketches : this.#pad.list;
    }

    get #notesNow(): readonly string[] {
        const missing = this.#pad === null ? 0 : this.#pad.missing;
        const { notes } = this.#scene;
        // What saves files and shows the table is used from when it has come, to whichever chart; any other part from the chart's next update, or once another part comes.
        const failed = new Set([...this.#failed].filter(([part, { said }]) => part !== savers || part.held === undefined || said === chartWordIds.notDrawn)
            .map(([, { said, reason }]) => this.#word(said, reason)));
        return missing === 0 && failed.size === 0 ? notes : [...notes, ...missingSaid(missing, this.#wording), ...failed];
    }

    // ---- The parts it is drawn with that come when they are asked for (ADR-1024) ----

    // What lays out and draws a chart whose plot is its kind's own; `undefined` for any other.
    #ownPartOf(definition: ChartDefinition): LatePart<OwnDrawing> | undefined {
        const kind = plotKindOf(definition);
        return kind === undefined ? undefined : ownDrawings[kind];
    }

    // That part, once the chart may be drawn with it: one that failed here is tried again with the next update, whichever chart it came to since.
    #ownHeld(definition: ChartDefinition): OwnDrawing | undefined {
        const part = this.#ownPartOf(definition);
        return part === undefined || this.#failed.has(part) ? undefined : part.held;
    }

    // Whether the chart stands without what lays it out, which has not come or failed here: until it has it, nothing is drawn and nothing is read.
    get #isWaiting(): boolean {
        return this.#built.own === undefined && this.#ownPartOf(this.#built.definition) !== undefined;
    }

    // Whether the user may draw on it, the plots being ones a Sketch has a place on.
    get #takesHand(): boolean {
        return this.#options.onSketchesChanged !== undefined && plotKindOf(this.#options.definition) === undefined && takesSketches(this.#scene);
    }

    // The parts a picture of the chart as it stands is drawn with, whether they have come or not.
    get #partsOfPicture(): readonly LatePart<unknown>[] {
        const own = this.#ownPartOf(this.#options.definition);
        return [...(own === undefined ? [] : [own]), ...(this.#sketchesNow.length > 0 ? [sketchPads] : [])];
    }

    // The parts the chart is drawn and used with as it stands.
    get #partsNeeded(): readonly LatePart<unknown>[] {
        return [...this.#partsOfPicture, ...(this.#takesHand && this.#sketchesNow.length === 0 ? [sketchPads] : []), ...(this.#tableOpen && !this.#thinnedAtSource ? [savers] : [])];
    }

    // Asks for the parts that are needed and have not come. The chart is drawn again with each as it comes.
    #askForParts(): void {
        for (const part of this.#partsNeeded) {
            if (part.held === undefined && !this.#asked.has(part)) {
                void this.#drawWith(part);
            }
        }
    }

    async #drawWith(part: LatePart<unknown>): Promise<void> {
        this.#asked.add(part);
        try {
            // A chart that has come to do without it meanwhile lacks nothing.
            await this.#load(part, () => this.#partsNeeded.includes(part));
        // oxlint-disable-next-line ex-grid/no-catch -- ADR-1024: the user reads it in the Notes, and the page hears of it as of any error nobody caught
        } catch (error) {
            reportError(error);
            return;
        } finally {
            this.#asked.delete(part);
        }
        this.#redraw(part);
    }

    // One part, once it has come. Where it does not and is `missed`, the Notes say why, and the next update asks again.
    async #load<T>(part: LatePart<T>, missed: () => boolean): Promise<T> {
        // Asked for again, it is on its way as it was at first: what was said of it goes.
        if (this.#failed.delete(part)) {
            this.#paint();
        }
        try {
            return await part.take();
        } catch (error) {
            // What was said meanwhile, of another definition that could not be drawn, stands until the next update.
            if (!this.#destroyed && missed() && !this.#failed.has(part)) {
                this.#failed.set(part, { said: chartWordIds.partNotLoaded, reason: reasonOf(error) });
                this.#paint();
            }
            throw error;
        }
    }

    // Lets go of what is said of the parts that failed and are `such`.
    #forget(such: (part: LatePart<unknown>) => boolean): void {
        for (const part of [...this.#failed.keys()].filter(such)) {
            this.#failed.delete(part);
        }
    }

    // Draws the chart with `part`, which has come, everything else as it stood: nothing is taken from its options again, and nobody is told of a change. A drawing
    // that fails, as one with a writer of the page's may, is said here, no caller being there to hear of it (spine rule 1).
    #redraw(part: LatePart<unknown>): void {
        if (this.#destroyed) {
            return;
        }
        this.#failed.delete(part);
        try {
            this.#rebuild();
            this.#layPad();
            this.#openFirst();
            this.#paint();
        // oxlint-disable-next-line ex-grid/no-catch -- ADR-1024: the user reads it in the Notes, and the page hears of it as of any error nobody caught
        } catch (error) {
            this.#sayUndrawn(part, error);
            reportError(error);
        }
        this.#askForParts();
        this.#tellFollowed();
    }

    // Says that the chart could not be drawn with `part`. Where that is what lays it out, it waits on as it did before that came; a chart drawn already stands.
    #sayUndrawn(part: LatePart<unknown>, error: unknown): void {
        this.#failed.set(part, { said: chartWordIds.notDrawn, reason: reasonOf(error) });
        if (part === this.#ownPartOf(this.#options.definition)) {
            this.#rebuild();
            // How far it reached was never seen, and is not worked out from what cannot be drawn.
            this.#unseen = null;
        }
        if (this.#isWaiting) {
            this.#mover.stop();
            this.#paint();
        } else {
            this.#paintNotes();
        }
    }

    // Lays the pad the user's Sketches are on, once there are any or a hand to draw them.
    #layPad(): void {
        const { sketches = [], onSketchesChanged } = this.#options;
        if (this.#pad !== null || sketchPads.held === undefined || (sketches.length === 0 && !this.#takesHand)) {
            return;
        }
        this.#pad = new sketchPads.held.SketchPad({
            stage: this.#stage, lineHeight: () => this.#lineHeight, chart: () => this.#built, word: (id, ...args) => this.#word(id, ...args),
            paint: () => { this.#paint(); }, redraw: () => { this.#redrawSketches(); }, raise: list => { this.#options.onSketchesChanged?.(list); },
            focusPlots: () => { this.#reader.focus({ preventScroll: true }); }, activeElement: () => this.#activeElement(), keyboardDropped: () => this.#keyboardDropped(),
        });
        this.#pad.take(sketches, onSketchesChanged !== undefined);
        this.#failed.delete(sketchPads);
    }

    get #density(): GridDensity {
        const { density = 'standard' } = this.#options;
        return density;
    }

    #inputs(): readonly unknown[] {
        return [...this.#inputsOf(this.#options.definition), this.#range];
    }

    // What `definition` is laid out from, with nothing narrowed.
    #inputsOf(definition: ChartDefinition): readonly unknown[] {
        const o = this.#options;
        return [definition, this.#width, this.#height, this.#density, o.legend, o.axisStyle, o.independentScales, o.colourSlots,
            this.#hidden, this.#scale, o.yScale, o.title, o.description, this.#opened, this.#ownHeld(definition),
            // The words, not the caller's function, which a render may make again: they take room in the drawing (ADR-0751).
            ...Object.values(this.#changeWords)];
    }

    get #changeWords(): ChangeWords {
        return { rise: this.#word(chartWordIds.increase), fall: this.#word(chartWordIds.decrease), total: this.#word(chartWordIds.total) };
    }

    // `press` puts the press an update carries on the new drawing (ADR-0938); without it, one held is of a drawing that is gone.
    #rebuild(press: (() => void) | null = null): void {
        const builtFrom = this.#inputs();
        if (alikeIn(builtFrom, this.#builtFrom)) {
            return;
        }
        const definitionChanged = this.#builtFrom[0] !== this.#options.definition;
        const previous = this.#scene;
        this.#built = this.#layout();
        // Laid out: until a layout succeeds, the next update tries it again.
        this.#builtFrom = builtFrom;
        this.#see();
        this.#table = null;

        const scene = this.#scene;
        if (definitionChanged || !alike(previous.positions, scene.positions) || !alike(previous.marks, scene.marks)
            || !alike(previous.edgeMarks, scene.edgeMarks) || !alike(previous.circles, scene.circles) || !alike(previous.heatMap, scene.heatMap) || !alike(previous.profiles, scene.profiles) || !alike(previous.parts, scene.parts) || !alike(previous.flows, scene.flows) || !alike(previous.stages, scene.stages) || !alike(previous.nodes, scene.nodes) || !alike(previous.gauge, scene.gauge) || !alike(previous.polar, scene.polar) || !alike(previous.map, scene.map) || !alike(previous.tasks, scene.tasks) || !alike(previous.eventStrip, scene.eventStrip) || !alike(previous.panels.map(p => p.plot), scene.panels.map(p => p.plot))) {
            this.#version += 1;
            this.#clearPointer();
            press?.();
        }
        // What a key or a tap holds is found again in the data's terms: at its position, or at the nearest (ADR-0930, ADR-0272).
        const place = this.#held === null ? undefined : placeNamed(this.#options.definition, scene, this.#held.name);
        if ((this.#heldBy === 'tap' || this.#heldBy === 'keys') && place !== undefined) {
            this.#hold(place, this.#heldBy);
            return;
        }
        this.#held = this.#held === null || place === undefined ? null : { ...this.#held, place };
        const shared = this.#heldBy === 'sync' ? this.#readElsewhere : null;
        if (shared !== null) {
            this.#readShared(shared);
            return;
        }
        this.#setHeldBy('pointer');
        if (this.#pointerIndex !== null) {
            this.#read(this.#pointerIndex, this.#pointerPanel, this.#readingY);
        } else if (press !== null && this.#pressed && this.#pressedTo !== null) {
            // The range or the box drawn so far reaches to where the pointer is.
            this.#report(this.#pressedTo);
        } else if (this.#over !== null && !this.#pressed) {
            // A pointer at rest is read against the drawing now shown, as the Razor component's script re-reported it.
            this.#report(this.#over);
        }
    }

    #layout(range: ChartRange | null = this.#range, definition: ChartDefinition = this.#options.definition): Built {
        return this.#layingOut(range, definition)(this.#ownHeld(definition));
    }

    // What lays the chart out as it stands at the call, once it is handed what its kind is laid out by.
    #layingOut(range: ChartRange | null = this.#range, definition: ChartDefinition = this.#options.definition): (own: OwnDrawing | undefined) => Built {
        const o = this.#options;
        const density = this.#density;
        if (this.#text === undefined || this.#textDensity !== density) {
            this.#text = densityText(density);
            this.#textDensity = density;
        }
        const text = this.#text;
        const font = text.fontSizePx;
        const lineHeight = Math.ceil(font * 1.4);
        // Two device pixels a CSS pixel: Thinning keeps every peak at up to twice the resolution the chart is
        // told nothing about, and no more (ADR-0254).
        const metrics: ChartMetrics = {
            width: this.#width, height: this.#height, devicePixelRatio: 2, lineHeight, padding: roundHalfToEven(font * 0.6),
            panelGap: roundHalfToEven(font * 1.2), textWidth: s => text.textWidthPx(s), ...(o.colourSlots === undefined ? {} : { colourSlots: o.colourSlots }),
        };
        const view: ChartView = {
            hidden: this.#hidden,
            ...(range?.from === undefined ? {} : { from: range.from }),
            ...(range?.to === undefined ? {} : { to: range.to }),
            ...(this.#scale === undefined ? {} : { scale: this.#scale }),
            ...(range?.yFrom === undefined ? {} : { yFrom: range.yFrom }),
            ...(range?.yTo === undefined ? {} : { yTo: range.yTo }),
            ...(o.yScale === undefined ? {} : { yScale: o.yScale }),
        };
        const [part, asked, title] = [this.#ownPartOf(definition), this.#askedOf(view), this.#titled(': ')];
        return own => {
            const built = { definition, metrics, lineHeight, fontSize: font, view, own };
            if (part !== undefined && own === undefined) {
                return { ...built, scene: waitingScene(definition, metrics), summary: '' };
            }
            const scene = layScene(definition, metrics, asked, own?.scene);
            return { ...built, scene, summary: chartSummary(definition, scene, title, o.description) };
        };
    }

    // What the options ask of a layout under `view`.
    #askedOf(view: ChartView): SceneOptions {
        const o = this.#options;
        return {
            view,
            ...(o.axisStyle === undefined ? {} : { style: o.axisStyle }),
            ...(o.independentScales === undefined ? {} : { independentScales: o.independentScales }),
            ...(o.legend === undefined ? {} : { legend: o.legend }),
            changeWords: this.#changeWords,
        };
    }

    // ---- On its way (ADR-0963) ----

    // The first time the chart has something to draw, which `motion` may have uncovered.
    #openFirst(): void {
        const { definition, motion } = this.#options;
        if (!this.#hasDrawn && !this.#isUntold && !this.#isWaiting && definition.series.some(s => s.points.length > 0 || s.sampler !== undefined)) {
            this.#hasDrawn = true;
            this.#mover.open(motion);
        }
    }

    // The parts as they are shown now: `parts` where nothing moves.
    #partsNow(parts: readonly DrawingPart[]): readonly DrawingPart[] {
        const { way, share } = this.#mover;
        if (way === null) {
            this.#between = null;
            return parts;
        }
        const built = this.#built;
        const kept = this.#between;
        if (kept !== null && kept.built === built && kept.share === share) {
            return kept.parts;
        }
        const { scene, metrics, view, own } = built;
        const clip = `${this.#summaryId}-clip`;
        const { definition } = this.#options;
        const now = way === 'opening' ? partsUncovered(parts, scene, share, clip, { width: this.#width, height: this.#height })
            : partsBetween(parts, drawingParts(layScene(this.#mover.shown(definition), metrics, { ...this.#askedOf(view), towards: { definition, scene } }, own?.scene), this.#lineHeight, own), scene, clip, this.#lineHeight / 2);
        this.#between = { built, share, parts: now };
        return now;
    }

    // One frame: the parts that moved, and nothing else.
    #paintMoving(): void {
        if (this.#drawn !== null) {
            this.#partsNow(this.#drawn.parts).forEach(part => { this.#swapPart(part); });
        }
    }

    get #thinnedAtSource(): boolean {
        // A chart whose Chart Source thinned it holds only the points drawn (ADR-0344): a CSV or a table of
        // them would look like the data and not be it (spine rule 1), so neither is offered.
        return this.#options.definition.series.some(s => s.thinned.length > 0);
    }

    // ---- The pointer (ADR-0255, ADR-0270) ----

    #clearPointer(): void {
        this.#pointerIndex = null;
        this.#reading = null;
        this.#dots = [];
    }

    // Reads what the pointer, a tap or a key is at: a position of a panel, a mark or an edge, a cell, a slice, or a dot of the strip.
    #read(index: number, panel: number, y: number): void {
        const scene = this.#scene;
        if (index < 0 || index >= placesBeside(scene, panel) || panel >= scene.panels.length) {
            this.#clearPointer();
            return;
        }
        const inStrip = panel === stripPanel;
        const mark = scene.scatter && !inStrip ? this.#markAt(index) : null;
        this.#pointerIndex = index;
        this.#pointerPanel = mark === null ? panel : mark.panel;
        this.#readingY = mark === null ? y : mark.y;
        const reading = this.#withWas(this.#readingOf(index, panel, y), index, panel);
        this.#reading = reading;
        // A bar's end is on the bar, not on the guide through the middle of its group (ADR-0750).
        this.#dots = scene.profiles !== null ? [] : mark !== null ? reading.lines.map(l => ({ y: mark.y, look: l.look, id: l.id }))
            : inStrip || scene.round !== null || scene.heatMap !== null || isOfPieces(scene) ? []
                : reading.lines.flatMap(l => (l.y === null || standsBeside(l) ? [] : [{ y: l.y, look: l.look, id: l.id }]));
    }

    #readingOf(index: number, panel: number, y: number): ChartReading {
        const { definition } = this.#options;
        const scene = this.#scene;
        if (panel === stripPanel) {
            return readingOfEvents(definition, scene, this.#metrics, index);
        }
        if (scene.round !== null) {
            return readingOfSlice(definition, scene, index);
        }
        if (scene.heatMap !== null) {
            return readingOfCell(definition, scene, index);
        }
        if (isOfPieces(scene)) {
            return readingOfPiece(definition, scene, this.#metrics, index);
        }
        if (scene.scatter) {
            return index < scene.marks.length ? readingOfMark(definition, scene, index) : readingOfEdge(definition, scene, index - scene.marks.length);
        }
        return readingAt(definition, scene, this.#metrics, elementAt(scene.positions, index)[0], panel, y, this.#currentNow());
    }

    // ---- What the last update brought (ADR-0938) ----

    // What is marked: nothing where the page wants none.
    get #marked(): UpdatedPoints {
        return this.#options.marksUpdates === false ? noneUpdated : this.#updated;
    }

    // A reading with what each value the last update changed was before it. A candle and an Observation's points say none: the one has four, and the others only came.
    #withWas(reading: ChartReading, index: number, panel: number): ChartReading {
        const { definition } = this.#options;
        const marked = this.#marked;
        const scene = this.#scene;
        if (marked.size === 0 || panel === stripPanel || scene.scatter) {
            return reading;
        }
        const position = namePlace(definition, scene, { panel, index, series: null }).x;
        const lines = reading.lines.map(line => {
            const s = definition.series.find(own => own.id === line.id);
            const points = s === undefined || s.kind === 'priceRange' ? undefined : marked.get(s.id);
            const at = s === undefined || points === undefined ? undefined : [...points.keys()].find(i => elementAt(s.points, i).x === position);
            const was = at === undefined ? undefined : points?.get(at);
            // Where many positions stand in one place, the value read may be of another of them.
            const isRead = s !== undefined && at !== undefined && line.value !== null && line.value === writtenAt(s, at);
            return s === undefined || was === undefined || !isRead ? line
                : { ...line, note: join(line.note, was === null ? this.#word(chartWordIds.wasMissing) : this.#word(chartWordIds.was, writeValue(s, was))) };
        });
        return { ...reading, lines };
    }

    // The marks over each panel's own, by the panel's name.
    #updatedParts(): ReadonlyMap<string, DrawingPart> {
        const points = this.#marked;
        const kept = this.#updatedDrawn;
        if (kept !== null && kept.built === this.#built && kept.points === points) {
            return kept.parts;
        }
        const { devicePixelRatio } = resolveMetrics(this.#metrics);
        const parts = new Map(points.size === 0 ? [] : this.#scene.panels.map((p, i) => [p.name, {
            key: `updated:${p.name}`, markup: updateMarkup(this.#options.definition, this.#scene, i, points, this.#lineHeight, devicePixelRatio),
        }] as const));
        this.#updatedDrawn = { built: this.#built, points, parts };
        return parts;
    }

    // What the press held is on, before an update draws the chart anew: called once it has, it puts the press on the new drawing, or lets go of one whose
    // place is gone. `null` where nothing is pressed, or was against a drawing gone already.
    #gripped(): (() => void) | null {
        const [press, pressAt, box, to] = [this.#press, this.#pressAt, this.#box, this.#pressedTo];
        const held = box ?? pressAt ?? press;
        if (held === null || held.version !== this.#version || to === null) {
            return null;
        }
        const from = { definition: this.#options.definition, scene: this.#scene };
        const isStill = held.carried !== undefined ? this.#isStill(held, to) : box !== null ? box.at === null : pressAt !== null ? isNear(pressAt, this.#dragAt)
            : this.#pointerIndex === null || this.#pointerIndex === held.index;
        const { scene } = from;
        const position = isStill && press !== null && scene.round === null && scene.heatMap === null ? scene.positions[press.index]?.[0] : undefined;
        const click = held.carried !== undefined ? held.carried.click
            : position === undefined || this.#reading === null || this.#pointerIndex !== held.index ? undefined : this.#clicked(this.#reading, position, this.#laid(to));
        return () => {
            const now = { definition: this.#options.definition, scene: this.#scene };
            const isHere = now.scene.scatter === scene.scatter && (now.scene.tasks === null) === (scene.tasks === null) && held.down.panel < now.scene.panels.length;
            const index = isHere ? carriedIndex(from, now, held.down, held.index) : null;
            const next = index === null ? null : { version: this.#version, index, down: held.down, carried: { isStill, click } };
            const [atPress, atBox] = [pressAt, box].map(p => (p === null || next === null ? null : carriedPlace(from, now, { x: p.x, y: p.y, panel: p.panel }, dragCell)));
            this.#press = press === null ? null : next;
            this.#pressAt = next === null || atPress === null || atPress === undefined ? null : { ...next, ...atPress };
            this.#box = box === null || next === null || atBox === null || atBox === undefined ? null : { ...next, ...atBox, at: box.at };
            this.#dragAt = this.#pressAt === null ? null : this.#dragAt;
        };
    }

    // Whether a press an update carried is a click yet: the data moved, and the pointer did not.
    #isStill(press: Press, point: Pointer): boolean {
        return press.carried !== undefined && press.carried.isStill && isNear({ x: press.down.x, y: press.down.y }, point);
    }

    // Whether a press is held that has not been let go.
    get #pressed(): boolean {
        return this.#press !== null || this.#pressAt !== null || this.#box !== null;
    }

    // ---- The Followed Series (ADR-0931) ----

    // The series the keys are on, the one the last tap was on, or the one under the pointer, unless it draws a range or a box.
    #currentNow(): string | null {
        if (this.#heldBy === 'keys') {
            return this.#held === null ? null : this.#held.place.series;
        }
        if (this.#options.followsSeries === false) {
            return null;
        }
        return this.#heldBy === 'tap' ? this.#tapped : this.#heldBy === 'pointer' && this.#over !== null && !this.#pressed ? this.#seriesAt(this.#over) : null;
    }

    // The series drawn where `point` is, or `null` beside all of them.
    #seriesAt(point: Pointer): string | null {
        const scene = this.#scene;
        const panel = scene.panels[point.panel];
        if (scene.polar !== null) {
            const { x, y } = this.#laid(point);
            return seriesAround(scene.polar, x, y, this.#lineHeight * onLine);
        }
        if (panel === undefined || scene.heatMap !== null || isOfPieces(scene)) {
            return null;
        }
        // A slice, a mark or an edge is what is read there. Beside every mark of a scatter there may be a line of it, such as the curve through quotes.
        if ((scene.round !== null || scene.scatter) && this.#pointerIndex !== null) {
            return placeAt(this.#options.definition, scene, point.panel, this.#pointerIndex, this.#readingY).series;
        }
        const { x, y } = this.#laid(point);
        return seriesUnder(panel, x, y, this.#lineHeight * onLine);
    }

    // The legend entry a pointer rests on, which a finger does not.
    #onEntry(event: PointerEvent | null): void {
        const { target = null } = event === null || event.pointerType === 'touch' ? {} : event;
        const entry = target instanceof Element ? target.closest('.ex-chart-legend-entry') : null;
        const key = entry === null ? null : legendKey(entry);
        if (key !== this.#entryOver) {
            this.#entryOver = key;
            this.#paintFollowed();
        }
    }

    // The one the keyboard reached: a press leaves the focus on an entry too, and it is not followed on after the pointer went.
    #onEntryFocus(target: EventTarget | null): void {
        const entry = target instanceof Element && target.matches(':focus-visible') ? target.closest('.ex-chart-legend-entry') : null;
        const key = entry === null ? null : legendKey(entry);
        if (key !== this.#entryReached) {
            this.#entryReached = key;
            this.#paintFollowed();
        }
    }

    // The legend entry `id` stands under, where any of its series is drawn.
    #drawnKeyOf(id: string | null): string | null {
        const { definition } = this.#options;
        const key = id === null ? undefined : legendKeyOf(definition, id);
        return key !== undefined && legendMembers(definition, key).some(m => this.#scene.panels.some(p => p.series.some(s => s.id === m))) ? key : null;
    }

    // What the user follows.
    get #followed(): string | null {
        return this.#options.followsSeries === false ? null : this.#drawnKeyOf(this.#entryOver) ?? this.#drawnKeyOf(this.#current) ?? this.#drawnKeyOf(this.#entryReached);
    }

    // Pales what is drawn of the other series of its panel, by a class on what stands there: nothing is drawn again.
    #paintFollowed(): void {
        const { definition, followedSeries = null } = this.#options;
        const key = this.#followed ?? this.#drawnKeyOf(followedSeries);
        const members = key === null ? [] : legendMembers(definition, key);
        const beside = this.#scene.panels.filter(p => p.series.some(s => members.includes(s.id)) && p.series.some(s => !members.includes(s.id)));
        if (beside.length === 0 && !this.#pales) {
            return;
        }
        this.#pales = beside.length > 0;
        const others = new Set(beside.flatMap(p => p.series.map(s => s.id)).filter(id => !members.includes(id)));
        const panels = new Set(beside.map(p => p.name));
        for (const { key: part, nodes } of this.#parts) {
            const [kind = '', ...names] = part.split(':');
            if (keyParts.has(kind)) {
                continue;
            }
            for (const node of nodes) {
                if (node instanceof Element) {
                    const id = node.getAttribute('data-series');
                    // A Stack's total is of every series in it, and so of the others too.
                    const isTotal = kind === 'totals' || node.hasAttribute('data-stack');
                    node.classList.toggle('ex-chart-paler', id !== null ? others.has(id) : isTotal && panels.has(names.join(':')));
                }
            }
        }
    }

    #tellFollowed(): void {
        if (this.#destroyed) {
            return;
        }
        const followed = this.#followed;
        if (followed !== this.#followedTold) {
            this.#followedTold = followed;
            this.#options.onFollowedSeriesChanged?.(followed);
        }
    }

    // ---- The points chosen (ADR-0935) ----

    // A chart is selectable where someone hears what is chosen.
    get #selectable(): boolean {
        return this.#options.onSelectionChanged !== undefined;
    }

    // The points chosen, as the definition drawn counts them.
    get #chosen(): ChosenPoints {
        const { definition } = this.#options;
        const kept = this.#chosenFrom;
        if (kept !== null && kept.definition === definition && kept.selected === this.#selected) {
            return kept.points;
        }
        const points = chosenIn(definition, this.#selected);
        this.#chosenFrom = { definition, selected: this.#selected, points };
        return points;
    }

    // A click on `points`, or on none: they alone, and none where they were it already; or, added to the others, they as well, or no longer.
    #choose(points: ChosenPoints, adds: boolean): void {
        if (!this.#selectable) {
            return;
        }
        // Two points nothing tells apart are chosen together, whichever was clicked.
        const { definition } = this.#options;
        const all = chosenIn(definition, selectedOf(definition, points));
        const held = this.#chosen;
        this.#select(!adds ? (samePoints(held, all) ? noPoints : all) : all.size > 0 && hasPoints(held, all) ? withoutPoints(held, all) : withPoints(held, all));
    }

    #select(points: ChosenPoints): void {
        const selected = selectedOf(this.#options.definition, points);
        if (sameSelected(selected, this.#selected)) {
            return;
        }
        this.#selected = selected;
        this.#paint();
        this.#options.onSelectionChanged?.(selected);
    }

    // Whether a box over a panel would miss points: its Chart Source sent some of a series' alone (ADR-0344).
    #isThinned(panel: number): boolean {
        const drawn = new Set(elementAt(this.#scene.panels, panel).series.map(p => p.id));
        return this.#options.definition.series.some(s => s.thinned.length > 0 && drawn.has(s.id));
    }

    // A box let go: what it holds, or, over a series that was thinned at its source, nothing changed, as it said while it was drawn.
    #releaseBox(box: BoxPress, to: { readonly x: number; readonly y: number }): void {
        const { panel } = box;
        if (this.#isThinned(panel)) {
            this.#paintPointer();
            return;
        }
        const scene = this.#scene;
        const { left, right, top, foot } = this.#boxOf(box, to);
        const points = pointsInBox(this.#options.definition, scene, panel, scene.down ? { from: top, to: foot, top: left, foot: right } : { from: left, to: right, top, foot });
        this.#paintPointer();
        if (this.#narrowsRows && this.#chosen.size > 0) {
            // Of the rows chosen, those in the box; one that holds none of them would leave nothing chosen, which shows every row again (ADR-0949).
            const among = amongPoints(this.#chosen, points);
            if (among.size > 0) {
                this.#select(among);
            }
            return;
        }
        this.#select(this.#adds ? withPoints(this.#chosen, points) : points);
    }

    // What a box from its press to `to` holds of its panel, as it is drawn: never past the plot, and out to the plot's edge from close by. The greatest and
    // the least values of a scatter stand on that edge, and a press cannot begin outside it. Over lines from scale to scale it reaches half a line to either
    // side, so that one drawn straight down a scale is about that scale (ADR-0949).
    #boxOf({ x, y, panel }: BoxPress, to: { readonly x: number; readonly y: number }): { readonly left: number; readonly right: number; readonly top: number; readonly foot: number } {
        const { plot } = elementAt(this.#scene.panels, panel);
        const reach = this.#lineHeight / 2;
        const held = (a: number, b: number, start: number, end: number): readonly [number, number] => {
            const [least, most] = [Math.min(a, b), Math.max(a, b)];
            return [least < start + reach ? start : least, most > end - reach ? end : most];
        };
        const beside = this.#scene.profiles?.as === 'lines' ? reach : 0;
        const [left, right] = held(Math.min(x, to.x) - beside, Math.max(x, to.x) + beside, plot.x, plot.x + plot.width);
        const [top, foot] = held(y, to.y, plot.y, plot.y + plot.height);
        return { left, right, top, foot };
    }

    // The points chosen drawn over a panel, by the panel's name.
    #chosenParts(): ReadonlyMap<string, DrawingPart> {
        const points = this.#chosen;
        const kept = this.#chosenDrawn;
        if (kept !== null && kept.built === this.#built && kept.points === points) {
            return kept.parts;
        }
        const { devicePixelRatio } = resolveMetrics(this.#metrics);
        const { own, scene } = this.#built;
        // What is chosen of a kind's own plot is drawn as one, over the first of its panels.
        const parts = new Map(points.size === 0 ? [] : own !== undefined ? scene.panels.slice(0, 1).map(({ name }) => [name, {
            key: `selected:${name}`, markup: own.chosen(scene, points, this.#drawnAt),
        }] as const) : this.#scene.panels.map((p, i) => [p.name, {
            key: `selected:${p.name}`, markup: selectionMarkup(this.#options.definition, this.#scene, i, points, this.#lineHeight, devicePixelRatio),
        }] as const));
        this.#chosenDrawn = { built: this.#built, points, parts };
        return parts;
    }

    // What a kind's own drawing is asked for beside its scene.
    get #drawnAt(): DrawnAt {
        return { definition: this.#options.definition, lineHeight: this.#lineHeight, devicePixelRatio: resolveMetrics(this.#metrics).devicePixelRatio };
    }

    // ---- Going into a position (ADR-0937) ----

    // The names gone into, as the page last handed them: the chart draws what is there, never what it has asked for.
    get #opened(): readonly string[] {
        const { opened = [] } = this.#options;
        return opened;
    }

    // Whether the axis' `position` opens: the definition says so, and someone hears it.
    #isOpening(position: number): boolean {
        return this.#options.onOpenedChanged !== undefined && this.#options.definition.axis.opens.includes(position);
    }

    // The position that opens where the pointer, a tap or a key counts `index` in a panel; `null` where none does.
    #openingAt(panel: number, index: number): number | null {
        const scene = this.#scene;
        if (panel === stripPanel || scene.round !== null || scene.heatMap !== null || isOfPieces(scene)) {
            return null;
        }
        const position = scene.scatter ? this.#positionOfMark(index) : scene.positions[index]?.[0];
        return position !== undefined && this.#isOpening(position) ? position : null;
    }

    #positionOfMark(index: number): number | undefined {
        const m = this.#scene.marks[index];
        return m === undefined ? undefined : elementAt(defined(this.#options.definition.series.find(s => s.id === m.seriesId), `the series ${m.seriesId}`).points, m.point).x;
    }

    // The position that opens and whose reading is on screen, by a reader of this chart.
    get #openingRead(): number | null {
        return this.#reading === null || this.#heldBy === 'sync' || this.#pointerIndex === null || this.#tooltipDismissedAt !== null ? null : this.#openingAt(this.#pointerPanel, this.#pointerIndex);
    }

    // A click at `position`: whether it opens, and so chooses nothing. A tap that was the first to read it goes nowhere yet.
    #into(position: number): boolean {
        if (this.#chooses || !this.#isOpening(position)) {
            return false;
        }
        if (!this.#onlyReads) {
            this.#clickOpened = true;
            this.#openTo([...this.#opened, labelName(this.#options.definition.axis, position)]);
        }
        return true;
    }

    // Asks for what stands under `opened`. The range and the selection name positions of the axis that is left, so each goes first, raised as it always is.
    #openTo(opened: readonly string[]): void {
        this.#resetRange();
        if (!this.#destroyed && this.#selectable) {
            this.#select(noPoints);
        }
        if (!this.#destroyed) {
            this.#options.onOpenedChanged?.(opened);
        }
    }

    // The page went into another level than `left`, whose positions are not this one's: what a tap read goes, and the keyboard stands on the name it came
    // back from, or on the first.
    #standAfter(left: readonly string[]): void {
        const opened = this.#opened;
        if (alike(left, opened)) {
            return;
        }
        this.#tooltipDismissedAt = null;
        if (this.#heldBy === 'tap') {
            this.#setHeldBy('pointer');
            this.#clearPointer();
        }
        if (this.#held !== null) {
            const { axis } = this.#options.definition;
            const from = left.length > opened.length && opened.every((name, i) => name === left[i]) ? left[opened.length] : undefined;
            const x = Math.max(0, axis.labels.findIndex((_, i) => labelName(axis, i) === from));
            this.#held = { ...this.#held, name: { ...this.#held.name, x } };
        }
    }

    // What the tooltip says of going in where it stands, for whoever reads there.
    get #hint(): string | null {
        const [press, index] = [this.#press, this.#pointerIndex];
        if (index === null || this.#heldBy === 'sync' || this.#selecting || this.#openingAt(this.#pointerPanel, index) === null || (press !== null && (press.index !== index || this.#onlyReads))) {
            return null;
        }
        return this.#word(this.#heldBy === 'keys' ? chartWordIds.openByKey : this.#heldBy === 'tap' ? chartWordIds.openByTap : chartWordIds.openByClick);
    }

    // The title with what was opened after it, for what is read away from the Trail.
    #titled(before: string, between: string = trailBetween): string | undefined {
        const { title } = this.#options;
        const named = title === undefined || title.trim() === '' ? [] : [title.trim()];
        return this.#opened.length === 0 ? title : [...named, this.#opened.join(between)].join(before);
    }

    // The Trail over the plots: where the reader stands, and the way back. It stands at the top too, where the chart opens, so that the plot does not move.
    // True where a name that held the keyboard was gone back to, and is a button no more.
    #paintTrail(): boolean {
        const opened = this.#opened;
        const { definition, onOpenedChanged } = this.#options;
        const old = this.#trail;
        if (opened.length === 0 && (onOpenedChanged === undefined || definition.axis.opens.length === 0)) {
            old?.element.remove();
            this.#trail = null;
            return false;
        }
        const names = [this.#word(chartWordIds.trailStart), ...opened];
        const label = this.#word(chartWordIds.trail, this.#name);
        const shape = JSON.stringify([label, names, onOpenedChanged !== undefined]);
        if (old !== null && old.shape === shape) {
            if (this.#stage.previousElementSibling !== old.element) {
                this.#stage.before(old.element);
            }
            return false;
        }
        const active = old === null || !this.#holdsKeyboard(old.element) ? null : this.#activeElement();
        const at = active === null ? null : active.getAttribute('data-ex-depth');
        const trail = document.createElement('nav');
        trail.className = 'ex-chart-trail';
        trail.setAttribute('aria-label', label);
        const list = document.createElement('ol');
        for (const [depth, name] of names.entries()) {
            const item = document.createElement('li');
            if (depth === names.length - 1 || onOpenedChanged === undefined) {
                item.textContent = name;
            } else {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'ex-chart-trail-name';
                button.setAttribute('data-ex-depth', String(depth));
                button.textContent = name;
                item.append(button);
            }
            if (depth === names.length - 1) {
                item.setAttribute('aria-current', 'location');
            }
            list.append(item);
        }
        trail.append(list);
        old?.element.remove();
        this.#stage.before(trail);
        this.#trail = { element: trail, shape };
        if (at === null || !this.#keyboardDropped()) {
            return false;
        }
        const same = trail.querySelector<HTMLElement>(`[data-ex-depth="${at}"]`);
        same?.focus({ preventScroll: true });
        return same === null;
    }

    // ---- The keyboard and the finger (ADR-0930) ----

    // Who holds the reading. A tap's is let go by a press anywhere outside the plots, heard on the document only while it stands.
    #setHeldBy(by: 'pointer' | 'tap' | 'keys' | 'sync'): void {
        this.#heldBy = by;
        if ((by === 'tap') === (this.#stopTap !== null)) {
            return;
        }
        if (by !== 'tap') {
            this.#stopTap?.();
            this.#stopTap = null;
            return;
        }
        const handle = (event: PointerEvent): void => {
            const [target = null] = event.composedPath();
            if (!(target instanceof Element && target.closest('.ex-chart-hit') !== null && this.#root.contains(target))) {
                this.#letGo();
                this.#tellFollowed();
            }
        };
        const doc = this.#root.ownerDocument;
        doc.addEventListener('pointerdown', handle, true);
        this.#stopTap = () => { doc.removeEventListener('pointerdown', handle, true); };
    }

    // Reads at `place`, and keeps the reading there whatever the pointer leaves, through the chart being drawn again.
    #hold(place: ReadPlace, by: 'tap' | 'keys'): void {
        const { definition } = this.#options;
        const scene = this.#scene;
        this.#held = { place, name: namePlace(definition, scene, place) };
        this.#setHeldBy(by);
        this.#read(place.index, place.panel, this.#heightOf(place));
    }

    // The height the tooltip's lines are chosen nearest to: the series' own there, or the plot's middle where it has no value.
    #heightOf(place: ReadPlace): number {
        const scene = this.#scene;
        if (place.panel === stripPanel || scene.round !== null || scene.heatMap !== null || isOfPieces(scene) || scene.scatter) {
            return 0;
        }
        const { plot } = elementAt(scene.panels, place.panel);
        return heightAt(this.#options.definition, scene, place) ?? (scene.down ? plot.x + plot.width / 2 : plot.y + plot.height / 2);
    }

    // ---- Read and narrowed with others (ADR-0932) ----

    // Joins the charts of the Chart Sync handed, and leaves those of the one before it. Read already, they are read here too, unless this chart is.
    #takeSync(): void {
        const { sync } = this.#options;
        const group = sync === undefined ? null : groupOf(sync);
        if (group === this.#sync) {
            return;
        }
        this.#sync?.leave(this.#synced);
        this.#sync = group;
        if (this.#heldBy === 'sync') {
            this.#setHeldBy('pointer');
            this.#clearPointer();
        }
        group?.join(this.#synced);
        this.#recount();
        const shared = this.#pointerIndex === null ? this.#readElsewhere : null;
        if (shared !== null) {
            this.#setHeldBy('sync');
            this.#readShared(shared);
        }
    }

    // Whether it is read along its axis: what lays it out may not have come, so the definition says of which kind it is.
    get #isReadAlong(): boolean {
        const kind = this.#kind;
        return (kind === undefined || kind === 'profiles') && isReadAlong(this.#scene);
    }

    // What is read on the others, where it means something here: this chart is read along its axis, which holds the same values.
    get #readElsewhere(): SharedReading | null {
        return this.#sync === null || !this.#isReadAlong ? null : this.#sync.readingOf(this.#options.definition.axis.values);
    }

    // Shows what is read on another chart, in the first panel, at its middle: which line the reader is nearest to is known only where they are.
    #readShared(reading: SharedReading): void {
        const scene = this.#scene;
        const [first] = scene.panels;
        const index = indexRead(reading, this.#options.definition.axis, scene);
        this.#read(index, 0, first === undefined ? 0 : scene.down ? first.plot.x + first.plot.width / 2 : first.plot.y + first.plot.height / 2);
    }

    // Another chart reads there now, or none does: then the pointer's reading, if it rests over a plot, is made again, as after a key's.
    #follow(values: AxisValues, reading: SharedReading | null): void {
        if (values !== this.#options.definition.axis.values || !this.#isReadAlong) {
            return;
        }
        if (reading === null) {
            if (this.#heldBy === 'sync') {
                this.#toPointer();
            }
            return;
        }
        this.#setHeldBy('sync');
        this.#tooltipDismissedAt = null;
        this.#readShared(reading);
        this.#paintPointer();
    }

    // Tells the others what is read here, by whoever reads it, or that nothing is.
    #shareReading(): void {
        if (this.#sync !== null && this.#heldBy !== 'sync') {
            this.#sync.read(this.#synced, this.#readHere);
        }
    }

    get #readHere(): SharedReading | null {
        const { definition } = this.#options;
        const [scene, index, strip] = [this.#scene, this.#pointerIndex, this.#pointedStrip];
        if (index === null || !this.#isReadAlong) {
            return null;
        }
        const position = strip === null ? elementAt(scene.positions, index)[0]
            : elementAt(definition.eventMarks, elementAt(elementAt(strip.marks, index).events, 0).event).at;
        return { axis: definition.axis, position };
    }

    // Another chart was narrowed there, or returned to the whole. What a scatter's rectangle narrowed of its axis up is its own. While that chart's gesture
    // lasts this one shows it, and tells its page when that one does (ADR-0933).
    #narrowWith(range: SharedRange | null, told: boolean): void {
        const { axis } = this.#options.definition;
        // A period is each chart's own to count, from the end they have together (ADR-0939).
        const own: ChartRange | null | undefined = range === null ? null
            : range.period !== undefined && axis.values === 'dates' ? this.#counted({ period: range.period }) : rangeHere(range, axis);
        if (own === undefined || this.#scene.round !== null || !(this.#isRanged || this.#kind === 'profiles')) {
            return;
        }
        const held = this.#range;
        const next: ChartRange | null = own === null ? null : {
            ...own, ...(held?.yFrom === undefined ? {} : { yFrom: held.yFrom }), ...(held?.yTo === undefined ? {} : { yTo: held.yTo }),
        };
        if (!sameRange(next, held)) {
            this.#endGesture();
            this.#showRange(next);
        }
        if (told && !sameRange(next, this.#told)) {
            this.#told = next;
            this.#options.onRangeChanged?.(next);
        }
    }

    // The reading held by a tap or a key goes; the pointer's, if it rests over a plot, is read again.
    #letGo(): void {
        if (this.#heldBy === 'tap' || this.#heldBy === 'keys') {
            this.#toPointer();
        }
    }

    #toPointer(): void {
        this.#setHeldBy('pointer');
        this.#clearPointer();
        if (this.#over !== null) {
            this.#report(this.#over);
        }
        this.#paintPointer();
    }

    // Where the next key goes on from: what is shown, whoever reads it, or where the keyboard last was, or the first place there is.
    get #standing(): ReadPlace | undefined {
        const { definition } = this.#options;
        return (this.#heldBy === 'pointer' || this.#heldBy === 'sync') && this.#pointerIndex !== null ? placeAt(definition, this.#scene, this.#pointerPanel, this.#pointerIndex, this.#readingY)
            : this.#held !== null ? this.#held.place : firstPlace(definition, this.#scene);
    }

    #onReaderFocus(): void {
        const place = this.#standing;
        if (place !== undefined) {
            this.#goTo(place);
        }
    }

    #goTo(place: ReadPlace): void {
        this.#tooltipDismissedAt = null;
        this.#hold(place, 'keys');
        this.#paintPointer();
        this.#paintReader();
        const at = this.#pad?.isDrawing === true ? this.#placeRead(place) : undefined;
        if (at !== undefined) {
            this.#pad?.onReading(at);
        }
    }

    // Where a place the keyboard reads is on the scene, in its terms (ADR-0942); nowhere in the strip.
    #placeRead(place: ReadPlace): ScenePlace | undefined {
        const scene = this.#scene;
        if (scene.panels[place.panel] === undefined) {
            return undefined;
        }
        const mark = scene.scatter ? scene.marks[place.index] : undefined;
        if (mark !== undefined) {
            return scene.down ? { x: mark.y, y: mark.x } : { x: mark.x, y: mark.y };
        }
        const position = scene.positions[place.index];
        return position === undefined ? undefined : { x: position[1], y: this.#heightOf(place) };
    }

    #onReaderKey(event: KeyboardEvent): void {
        const step = readerSteps.get(event.key);
        const chosen = event.key === 'Enter' || event.key === ' ';
        const read = chosen && this.#pad?.isDrawing === true && !event.repeat ? this.#standing : undefined;
        const at = read === undefined ? undefined : this.#placeRead(read);
        if (read !== undefined && at !== undefined && this.#pad?.onEnter(read.panel, at) === true) {
            event.preventDefault();
            return;
        }
        if (event.key === 'Escape' && event !== this.#escaped && this.#pad?.answered(event) !== true && this.#chosen.size > 0 && this.#selectable) {
            this.#select(noPoints);
            return;
        }
        if (event.key === 'Backspace' && this.#opened.length > 0 && this.#options.onOpenedChanged !== undefined
            && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
            event.preventDefault();
            if (!event.repeat) {
                this.#openTo(this.#opened.slice(0, -1));
            }
            return;
        }
        if (!event.ctrlKey && !event.metaKey && !event.altKey && this.#onZoomKey(event)) {
            return;
        }
        // With Ctrl or Cmd held, Enter chooses one more point or one less (ADR-0935).
        const adds = chosen && this.#selectable && (event.ctrlKey || event.metaKey);
        if ((step === undefined && !chosen) || (!adds && (event.ctrlKey || event.metaKey)) || event.altKey || event.shiftKey) {
            return;
        }
        event.preventDefault();
        const place = this.#standing;
        if (place === undefined) {
            return;
        }
        if (step !== undefined) {
            this.#goTo(stepFrom(this.#options.definition, this.#scene, place, step));
        } else if (!event.repeat) {
            this.#adds = adds || this.#selecting;
            this.#chooses = this.#adds;
            this.#onlyReads = false;
            this.#clickAt(place);
        }
    }

    // A click where the keyboard is: what a press let go there raises. A series that has no value there names no point.
    #clickAt({ panel, index, series }: ReadPlace): void {
        const scene = this.#scene;
        if (panel === stripPanel) {
            return;
        }
        if (isOfPieces(scene)) {
            this.#clickPiece(index);
        } else if (series === null) {
            this.#intoAt(panel, index);
        } else if (scene.round !== null) {
            this.#clickSlice(index);
        } else if (scene.heatMap !== null) {
            this.#releaseCell(scene.heatMap, index, index);
        } else if (scene.scatter) {
            this.#clickMark(index);
        } else {
            const position = elementAt(scene.positions, index)[0];
            if (linesAt(this.#options.definition, scene, position, panel).some(l => l.id === series && l.value !== null)) {
                this.#clickSeries(series, position, panel);
            } else {
                this.#into(position);
            }
        }
    }

    #intoAt(panel: number, index: number): void {
        const position = this.#openingAt(panel, index);
        if (position !== null) {
            this.#into(position);
        }
    }

    // The tab stop over the plots (ADR-0930), a slider whose value is the place read. It takes no pointer.
    #paintReader(): void {
        const scene = this.#scene;
        const { definition } = this.#options;
        const reader = this.#reader;
        const place = this.#held === null ? firstPlace(definition, scene) : this.#held.place;
        const drawn = [...scene.panels.map(p => p.plot), ...(scene.eventStrip === null ? [] : [scene.eventStrip.box])];
        // A chart that draws no panel is its whole box.
        const boxes = drawn.length > 0 ? drawn : [{ x: 0, y: 0, width: this.#width, height: this.#height }];
        const [left, top] = [Math.min(...boxes.map(b => b.x)), Math.min(...boxes.map(b => b.y))];
        const [right, foot] = [Math.max(...boxes.map(b => b.x + b.width)), Math.max(...boxes.map(b => b.y + b.height))];
        reader.style.cssText = `left:${n(left)}px;top:${n(top)}px;width:${n(right - left)}px;height:${n(foot - top)}px`;
        const titled = this.#titled(': ');
        reader.setAttribute('aria-label', this.#word(chartWordIds.read, titled === undefined || titled.trim() === '' ? this.#name : titled));
        reader.setAttribute('aria-orientation', scene.down ? 'vertical' : 'horizontal');
        // With nothing to read it is no tab stop; a keyboard that is on it stays, and reads what the next data brings.
        reader.tabIndex = place === undefined ? -1 : 0;
        const said = place === undefined ? this.#word(chartWordIds.nothingToRead)
            : readingText(this.#readingOf(place.index, place.panel, this.#heightOf(place)), scene.scatter || scene.round !== null || scene.heatMap !== null || (isOfPieces(scene) && scene.polar === null) ? null : place.series)
                + (this.#isChosen(place) ? `, ${this.#word(chartWordIds.selected)}` : '')
                + (!this.#selecting && this.#openingAt(place.panel, place.index) !== null ? `, ${this.#word(chartWordIds.openByKey)}` : '');
        reader.setAttribute('aria-valuemin', '1');
        reader.setAttribute('aria-valuemax', String(place === undefined ? 1 : placesBeside(scene, place.panel)));
        reader.setAttribute('aria-valuenow', String(place === undefined ? 1 : place.index + 1));
        reader.setAttribute('aria-valuetext', said);
    }

    // Whether the point the keyboard is on is chosen.
    #isChosen({ panel, index, series }: ReadPlace): boolean {
        const points = this.#chosen;
        if (points.size === 0 || panel === stripPanel || (series === null && !isOfPieces(this.#scene))) {
            return false;
        }
        const { definition } = this.#options;
        const scene = this.#scene;
        const own = scene.heatMap !== null ? pointsOfCell(definition, scene, index)
            : isOfPieces(scene) || series === null ? pointsOfPiece(definition, scene, index)
            : scene.scatter ? (index < scene.marks.length ? this.#pointsOfMark(index) : noPoints)
                : pointsAt(definition, scene, panel, series, scene.round !== null ? elementAt(scene.circles, elementAt(pointedSlices(scene.circles), index).circle).position : elementAt(scene.positions, index)[0]);
        return own.size > 0 && hasPoints(points, own);
    }

    #pointsOfMark(index: number): ChosenPoints {
        return pointsOfMark(this.#options.definition, this.#scene, index, resolveMetrics(this.#metrics).devicePixelRatio);
    }

    // The strip the pointer is over, or `null` where it is over a plot or nothing.
    get #pointedStrip(): EventStrip | null {
        return this.#pointerIndex !== null && this.#pointerPanel === stripPanel ? this.#scene.eventStrip : null;
    }

    // Where the pointer's mark stands: a marker's centre, or an edge's middle.
    #markAt(index: number): Pointer {
        const scene = this.#scene;
        if (index < scene.marks.length) {
            const m = elementAt(scene.marks, index);
            return { x: m.x, y: m.y, panel: m.panel };
        }
        const e = elementAt(scene.edgeMarks, index - scene.marks.length);
        return { x: (e.edge.x1 + e.edge.x2) / 2, y: (e.edge.y1 + e.edge.y2) / 2, panel: e.panel };
    }

    // The position nearest an offset: positions are sorted left to right, so the boundary between two is
    // halfway between them. Offsets are a hundredth of a pixel, as the Razor component handed them over.
    #nearest(x: number): number {
        const xs = this.#scene.positions;
        let lo = 0;
        let hi = xs.length - 1;
        if (hi < 0) {
            return -1;
        }
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            const between = (roundToDigits(elementAt(xs, mid)[1], 2) + roundToDigits(elementAt(xs, mid + 1)[1], 2)) / 2;
            if (x < between) {
                hi = mid;
            } else {
                lo = mid + 1;
            }
        }
        return lo;
    }

    // The mark nearest the point, in its panel and within reach; where none is, the nearest edge in reach,
    // counted after the marks (ADR-0321); or -1.
    #nearestMark(point: Pointer): number {
        const scene = this.#scene;
        const reach = roundToDigits(this.#lineHeight * 0.6, 2);
        if (scene.profiles?.as === 'lines') {
            return lineAt(scene.profiles, point.x, point.y, reach);
        }
        let best = -1;
        let bestDistance = reach * reach;
        scene.marks.forEach((m, i) => {
            if (m.panel !== point.panel) {
                return;
            }
            const dx = roundToDigits(m.x, 2) - point.x;
            const dy = roundToDigits(m.y, 2) - point.y;
            const distance = dx * dx + dy * dy;
            if (distance <= bestDistance) {
                best = i;
                bestDistance = distance;
            }
        });
        if (best >= 0) {
            return best;
        }
        scene.edgeMarks.forEach((m, i) => {
            if (m.panel !== point.panel) {
                return;
            }
            const x1 = roundToDigits(m.edge.x1, 2);
            const y1 = roundToDigits(m.edge.y1, 2);
            const x2 = roundToDigits(m.edge.x2, 2);
            const y2 = roundToDigits(m.edge.y2, 2);
            const length = (x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1);
            const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - x1) * (x2 - x1) + (point.y - y1) * (y2 - y1)) / length));
            const dx = x1 + t * (x2 - x1) - point.x;
            const dy = y1 + t * (y2 - y1) - point.y;
            const distance = dx * dx + dy * dy;
            if (distance <= bestDistance) {
                best = scene.marks.length + i;
                bestDistance = distance;
            }
        });
        return best;
    }

    // A pointer as the scene places things, by the position's axis and the value's: turned where the positions run
    // down (ADR-0753).
    #laid(point: Pointer): Pointer {
        return this.#scene.down ? { x: point.y, y: point.x, panel: point.panel } : point;
    }

    #indexAt(point: Pointer): number {
        if (point.panel === stripPanel) {
            const strip = this.#scene.eventStrip;
            return strip === null ? -1 : eventMarkAt(strip, point.x, point.y, this.#lineHeight, resolveMetrics(this.#metrics).textWidth);
        }
        if (this.#scene.round !== null) {
            return sliceAt(this.#scene.circles, point.x, point.y);
        }
        if (this.#scene.heatMap !== null) {
            // A drag reaches over the space between two columns and past the plot's edge.
            return cellAt(this.#scene.heatMap, point.x, point.y, this.#press !== null);
        }
        if (isOfPieces(this.#scene)) {
            return pieceAt(this.#scene, point.x, point.y, this.#lineHeight);
        }
        return this.#scene.scatter ? this.#nearestMark(point) : this.#nearest(this.#laid(point).x);
    }

    // Where on the drawing an event is: the hit layer's own offsets, which the chart wrote on it, plus the
    // event's offsets within it. During a drag the pointer is captured, so the target stays the layer the
    // press was on even when the pointer has left it.
    #locate(event: MouseEvent): Pointer | null {
        const layer = event.target instanceof Element ? event.target.closest('.ex-chart-hit') : null;
        if (layer === null || !this.#root.contains(layer)) {
            return null;
        }
        const panel = Number(layer.getAttribute('data-ex-panel'));
        if (!Number.isInteger(panel)) {
            throw new Error('Internal: a hit layer does not say which plot it is over.');
        }
        return { ...pixelOn(layer, event), panel };
    }

    // Where on the drawing an event over it is, on a plot, the names under them or beside; `null` over what has a use of its own, such as a legend.
    #pixelOf(event: MouseEvent): Pixel | null {
        const { target } = event;
        return target === this.#svg ? { x: event.offsetX, y: event.offsetY } : target === this.#along && this.#along !== null ? pixelOn(this.#along, event) : this.#locate(event);
    }

    readonly #snap = (value: number): number => (Math.floor(value / dragCell) + 0.5) * dragCell;

    // A move onto another position or mark reads it; a move within one reads nothing again, unless there are more series there than the tooltip lists: the
    // pointer's height says which it does (ADR-0270).
    #report(point: Pointer): void {
        if (this.#pressed) {
            this.#pressedTo = point;
        }
        const box = this.#box;
        if (box !== null) {
            const [x, y] = [this.#snap(point.x), this.#snap(point.y)];
            if (box.at !== null || (box.carried === undefined ? Math.abs(x - box.x) > dragCell || Math.abs(y - box.y) > dragCell : !this.#isStill(box, point))) {
                this.#box = { ...box, at: { x, y } };
                this.#clearPointer();
            }
            return;
        }
        if (this.#pressAt !== null) {
            const cell = `${String(Math.floor(point.x / dragCell))},${String(Math.floor(point.y / dragCell))}`;
            if (cell !== this.#lastCell) {
                this.#lastCell = cell;
                if (this.#pressAt.version === this.#version) {
                    this.#dragAt = { x: this.#snap(point.x), y: this.#snap(point.y) };
                }
            }
        }
        const index = this.#indexAt(point);
        if (index === this.#pointerIndex && point.panel === this.#pointerPanel && (this.#reading === null || this.#reading.more === 0)) {
            return;
        }
        if (index < 0) {
            this.#clearPointer();
        } else {
            this.#read(index, point.panel, this.#laid(point).y);
        }
    }

    #onMove(event: PointerEvent): void {
        this.#onEntry(event);
        if (this.#onAlongMove(event) || this.#onFrameMove(event) || this.#onFingerMove(event)) {
            return;
        }
        const point = this.#locate(event);
        if (this.#pad?.onMove(event, point) === true) {
            return;
        }
        const pressed = this.#pressed;
        this.#stage.classList.toggle('ex-chart-on-sketch', !pressed && this.#pad?.isOn(point) === true);
        if (point === null) {
            if (!pressed) {
                this.#leave();
            }
            return;
        }
        const at = `${String(event.clientX)},${String(event.clientY)}`;
        const rests = at === this.#movedTo;
        this.#movedTo = at;
        if (!pressed) {
            this.#over = point;
        }
        if (this.#heldBy !== 'pointer') {
            // The page moved under a pointer at rest, as a tooltip does that a key opened there: the reading is not the pointer's.
            if (rests) {
                return;
            }
            this.#setHeldBy('pointer');
            this.#clearPointer();
        }
        this.#report(point);
        this.#paintPointer();
    }

    #leave(): void {
        this.#over = null;
        if (this.#pointerIndex === null || this.#heldBy !== 'pointer') {
            return;
        }
        this.#clearPointer();
        this.#paintPointer();
    }

    #onLeave(): void {
        this.#onEntry(null);
        if (!this.#pressed) {
            this.#leave();
        }
    }

    #onDown(event: PointerEvent): void {
        if (event.button !== 0 || this.#onAlongDown(event) || this.#onFrameDown(event)) {
            return;
        }
        const at = this.#locate(event);
        if (this.#pad?.onDown(event, at) === true) {
            this.#dropReading();
            return;
        }
        if (event.pointerType === 'touch' && at !== null && this.#onFinger(event, at)) {
            return;
        }
        // What a finger or a pen taps opens where it was read before; until then the tap reads it (ADR-0937). A mouse reads as it moves.
        const taps = event.pointerType === 'touch' || event.pointerType === 'pen';
        const read = taps ? this.#openingRead : undefined;
        // A press begins a reading of its own, so what a tap or a key held goes (ADR-0930). A mouse pressed where it rested reads there.
        if (at !== null && this.#heldBy !== 'pointer') {
            this.#setHeldBy('pointer');
            this.#clearPointer();
            if (!taps) {
                this.#report(at);
            }
            this.#paintPointer();
        }
        // The strip narrows nothing and no point stands in it, so a press there starts nothing.
        if (at === null || at.panel === stripPanel) {
            return;
        }
        if (event.target instanceof Element) {
            event.target.setPointerCapture(event.pointerId);
        }
        this.#lastCell = `${String(Math.floor(at.x / dragCell))},${String(Math.floor(at.y / dragCell))}`;
        this.#pressedTo = at;
        const index = this.#indexAt(at);
        const scene = this.#scene;
        this.#adds = this.#selecting || event.ctrlKey || event.metaKey;
        this.#chooses = this.#selectable && (this.#adds || event.shiftKey);
        this.#onlyReads = read !== undefined && (read === null || read !== this.#openingAt(at.panel, index));
        // The columns of a chart of Profiles are no range to narrow, so there a plain drag draws a box as well, and narrows the rows chosen (ADR-0949).
        const drawsRows = scene.profiles !== null && event.pointerType !== 'touch';
        this.#narrowsRows = scene.profiles !== null && !event.shiftKey && !event.ctrlKey && !event.metaKey;
        // With Shift held, or while Select points is on, a drag draws a box and narrows nothing (ADR-0935). There is none over circles, Parts, Flows, Stages, Nodes, dials or names around a middle.
        if (this.#selectable && scene.round === null && !isOfPieces(scene) && (this.#selecting || event.shiftKey || drawsRows) && at.panel >= 0 && at.panel < scene.panels.length) {
            this.#box = { version: this.#version, index, down: at, x: this.#snap(at.x), y: this.#snap(at.y), panel: at.panel, at: null };
            return;
        }
        // A task is no position a drag could begin on, so a range of them is drawn from where it is pressed, on one or beside it (ADR-0962).
        if (scene.scatter || scene.tasks !== null) {
            if (at.panel < 0 || at.panel >= scene.panels.length) {
                return;
            }
            this.#pressAt = { version: this.#version, index, down: at, x: this.#snap(at.x), y: this.#snap(at.y), panel: at.panel };
            this.#dragAt = null;
            return;
        }
        const isPieces = scene.round !== null || scene.heatMap !== null || isOfPieces(scene);
        if (index < 0 || (!isPieces && index >= scene.positions.length)) {
            this.#pressOff = isPieces ? { version: this.#version, index, down: at } : null;
            return;
        }
        this.#press = { version: this.#version, index, down: at };
    }

    // The later clicks of a double click whose first went in are taken against bars nobody has seen, or against those gone from: they do nothing (ADR-0937).
    #onMouseDown(event: MouseEvent): void {
        // A press on a Sketch has put the keyboard on it, and a layer that takes none would have it from there (ADR-0942).
        if (this.#pad?.keepsKeyboard(event.target, this.#locate(event)) === true) {
            event.preventDefault();
        }
        if (event.detail <= 1) {
            this.#clickOpened = false;
        } else if (this.#clickOpened) {
            [this.#press, this.#pressAt, this.#box] = [null, null, null];
        }
    }

    #onUp(event: PointerEvent): void {
        if (this.#onAlongGone(event) || this.#onFrameUp(event) || this.#onFingerGone(event)) {
            return;
        }
        const point = this.#locate(event);
        if (this.#pad?.onUp(event, point) === true) {
            [this.#press, this.#pressAt, this.#box] = [null, null, null];
            this.#dropReading();
            return;
        }
        // A finger or a pen rests nowhere once it is lifted, and has not moved over what it taps: the tap reads there and stays (ADR-0930).
        const lifted = event.pointerType === 'touch' || event.pointerType === 'pen';
        const [box, off] = [this.#box, this.#pressOff];
        [this.#box, this.#pressOff] = [null, null];
        if (off !== null && off.version === this.#version && point !== null && isNear(off.down, point) && this.#indexAt(point) < 0) {
            this.#choose(noPoints, this.#adds);
        }
        if (box !== null && box.at !== null) {
            this.#over = lifted ? null : point;
            if (box.version === this.#version) {
                if (this.#over !== null) {
                    this.#report(this.#over);
                }
                this.#releaseBox(box, box.at);
            } else {
                this.#paintPointer();
            }
            return;
        }
        if (box !== null) {
            // No box was drawn, so it is the click it would have been, where it was pressed.
            [this.#press, this.#pressAt] = this.#scene.scatter ? [null, box] : [box, null];
        }
        // What a press still a click was on may have gone from under it as the chart was updated (ADR-0938): the click is on that, wherever it is now.
        const held = this.#pressAt ?? this.#press;
        const index = box !== null ? box.index : point === null ? -1 : held !== null && this.#isStill(held, point) ? held.index : this.#indexAt(point);
        if (lifted && point !== null && this.#isTap(point, index)) {
            const { x, y, panel } = point;
            this.#hold(placeAt(this.#options.definition, this.#scene, panel, index, this.#laid({ x, y, panel }).y), 'tap');
            this.#tapped = this.#seriesAt(point);
            if (this.#pointerIndex !== null) {
                // Listed where the tooltip has no room for all.
                this.#read(this.#pointerIndex, this.#pointerPanel, this.#readingY);
            }
        }
        if (this.#press === null && this.#pressAt === null) {
            if (lifted) {
                this.#paintPointer();
            }
            return;
        }
        this.#over = lifted ? null : point;
        if (this.#scene.scatter || this.#pressAt !== null) {
            // A line chart's press that a scatter replaced while it was held ends here too.
            this.#press = null;
            this.#releaseScatter(index, point);
        } else {
            this.#pressAt = null;
            this.#release(index, point === null ? null : this.#laid(point));
        }
    }

    // Whether a finger lifted at `point` taps what is at `index`: it was pressed there, on the drawing now shown, or on the strip, which no press is on.
    #isTap(point: Pointer, index: number): boolean {
        const [press, pressAt] = [this.#press, this.#pressAt];
        return index >= 0 && (pressAt !== null
            ? pressAt.version === this.#version && this.#isClickAt(pressAt, { x: this.#snap(point.x), y: this.#snap(point.y) }, point)
            : press === null ? point.panel === stripPanel : press.version === this.#version && press.index === index);
    }

    // Within one cell of the lattice it was pressed on, a press on a scatter is a click; a slip of a pixel across a cell's edge still is.
    #isClickAt(press: ScatterPress, snapped: Pixel, point: Pointer | null): boolean {
        return press.carried === undefined ? isNear(press, snapped) : point !== null && this.#isStill(press, point);
    }

    // The browser took the gesture (a system gesture, a scroll): the press is dropped, never released, so
    // nothing is narrowed or clicked by a pointer that did not let go here.
    #onCancel(event: PointerEvent): void {
        if (this.#onAlongGone(event) || this.#onFrameGone(event) || this.#onFingerGone(event) || this.#pad?.onCancel(event) === true || !this.#pressed) {
            return;
        }
        this.#box = null;
        this.#press = null;
        this.#pressOff = null;
        this.#pressAt = null;
        this.#dragAt = null;
        this.#paintPointer();
    }

    // A drag ends (ADR-0273): narrowed to the positions it began and ended on, unless the drawing it began
    // against is no longer the one shown (ADR-0272).
    #release(index: number, point: Pointer | null): void {
        const press = this.#press;
        this.#press = null;
        const scene = this.#scene;
        if (press === null) {
            return;
        }
        if (scene.round !== null) {
            this.#paintPointer();
            // A click names the slice it was pressed and let go on; a drag from one to another narrows nothing, there being no axis (ADR-0902).
            if (press.version === this.#version && press.index === index) {
                this.#clickSlice(index);
            }
            return;
        }
        if (isOfPieces(scene)) {
            this.#paintPointer();
            // As over circles, a drag from one part or one flow to another narrows nothing (ADR-0950, ADR-0951).
            if (press.version === this.#version && press.index === index) {
                this.#clickPiece(index);
            }
            return;
        }
        if (scene.heatMap !== null) {
            this.#paintPointer();
            if (press.version === this.#version && index >= 0) {
                this.#releaseCell(scene.heatMap, press.index, index);
            }
            return;
        }
        if (press.version !== this.#version || index < 0 || index >= scene.positions.length) {
            this.#paintPointer();
            return;
        }
        if (index === press.index) {
            this.#paintPointer();
            // A click, read from the reading the pointer's position holds: one taken at another position, or
            // none, names no point, and nothing is raised (spine rule 6).
            const reading = this.#pointerIndex === index ? this.#reading : null;
            const position = elementAt(scene.positions, index)[0];
            const line = press.carried !== undefined ? (press.carried.isStill ? press.carried.click : undefined)
                : reading === null || point === null ? undefined : this.#clicked(reading, position, point);
            if (line !== undefined) {
                this.#clickSeries(line, position, this.#pointerPanel);
            } else if (!this.#into(position)) {
                this.#choose(noPoints, this.#adds);
            }
            return;
        }
        const a = elementAt(scene.positions, Math.min(press.index, index))[0];
        const b = elementAt(scene.positions, Math.max(press.index, index))[0];
        // Numbers rise on a down axis (ADR-0753), so the first in pixels is not always the lesser.
        this.#narrow(Math.min(a, b), Math.max(a, b));
    }

    #clickSlice(index: number): void {
        const at = pointedSlices(this.#scene.circles)[index];
        if (at !== undefined && at.slice !== null) {
            const { position, slices } = elementAt(this.#scene.circles, at.circle);
            const { seriesId } = elementAt(slices, at.slice);
            this.#raiseClick({ seriesId, position }, pointsAt(this.#options.definition, this.#scene, 0, seriesId, position));
        } else {
            this.#choose(noPoints, this.#adds);
        }
    }

    // A click on a Part, a Flow or a Node of a tree or a network, told and chosen; one on a branch, on a Node that Flows meet at or on an Edge is of no one row, and chooses every
    // part in it, every flow that meets it, or the two it joins (ADR-0950, ADR-0951, ADR-0954).
    #clickPiece(index: number): void {
        if (index < 0) {
            this.#choose(noPoints, this.#adds);
            return;
        }
        const { definition } = this.#options;
        const points = pointsOfPiece(definition, this.#scene, index);
        const one = pointOfPiece(this.#scene, index);
        if (one === null) {
            this.#choose(points, this.#adds);
            return;
        }
        const { x, row } = elementAt(defined(definition.series.find(s => s.id === one.seriesId), `the series ${one.seriesId}`).points, one.point);
        this.#raiseClick({ seriesId: one.seriesId, position: x, ...(row === undefined ? {} : { row }) }, points);
    }

    // A click on `points`, told, and then gone into or chosen. Where what heard it drew other data, they are no longer what is shown, and neither is done
    // (spine rule 6).
    #raiseClick(click: ChartPointClick, points: ChosenPoints): void {
        const version = this.#version;
        this.#options.onPointClick?.(click);
        if (!this.#destroyed && this.#version === version && !this.#into(click.position)) {
            this.#choose(points, this.#adds);
        }
    }

    #clickSeries(seriesId: string, position: number, panel: number): void {
        // A merged candle stands for no one row: a click narrows to its period (ADR-0300, ADR-0302).
        const merged = this.#scene.panels.flatMap(p => p.series).find(piece => piece.id === seriesId && piece.period !== 'row');
        const candle = merged?.candles.find(c => c.from <= position && position <= c.to);
        if (candle !== undefined && candle.rows > 0) {
            this.#setRange({ from: candle.from, to: candle.to });
        } else {
            this.#raiseClick({ seriesId, position }, pointsAt(this.#options.definition, this.#scene, panel, seriesId, position));
        }
    }

    // An edge names no point of a series, so a click on one raises nothing.
    #clickMark(index: number): void {
        const m = this.#scene.marks[index];
        if (m === undefined) {
            this.#choose(noPoints, this.#adds);
            return;
        }
        const series = defined(this.#options.definition.series.find(s => s.id === m.seriesId), `the series ${m.seriesId}`);
        const point = elementAt(series.points, m.point);
        this.#raiseClick({ seriesId: m.seriesId, position: point.x, ...(point.row === undefined ? {} : { row: point.row }) }, this.#pointsOfMark(index));
    }

    // A press let go on a heat map (ADR-0906): on its own cell a click, on another column a range, and on another row of its own column nothing.
    #releaseCell({ rows, columns, cells }: PlacedHeatMap, pressed: number, index: number): void {
        const [a, b] = [pressed % columns.length, index % columns.length];
        if (a !== b) {
            this.#narrow(elementAt(columns, Math.min(a, b)).from, elementAt(columns, Math.max(a, b)).to);
            return;
        }
        const { point } = elementAt(cells, index);
        const { from, to } = elementAt(columns, b);
        if (pressed !== index) {
            return;
        }
        if (point < 0) {
            this.#choose(noPoints, this.#adds);
        } else if (from === to) {
            this.#raiseClick({ seriesId: elementAt(rows, Math.floor(index / columns.length)).seriesId, position: from }, pointsOfCell(this.#options.definition, this.#scene, index));
        } else {
            // A cell of several positions stands for no one row: a click narrows to them, as on a merged candle (ADR-0302).
            this.#narrow(from, to);
        }
    }

    // Narrows the chart to the positions from one to another.
    #narrow(from: number, to: number): void {
        const { binWidth } = this.#options.definition.axis;
        // From bin to bin is from the one's lower edge to the other's upper, which is what is shown (ADR-0903).
        this.#setRange(binWidth === undefined ? { from, to } : { from: edgesOf(from, binWidth)[0], to: edgesOf(to, binWidth)[1] });
    }

    // The series a click at `point` names (ADR-0258): the one whose value there stands nearest. A bar is as near as
    // its box is, listed in the tooltip or not, so a click on a bar names it however far its end is, and a click in an
    // area its series, whose edge may be nearer to another's (ADR-0900). A line is drawn over both, and is named within
    // reach of its marker (ADR-0750).
    #clicked(reading: ChartReading, position: number, point: Pointer): string | undefined {
        const { series } = elementAt(this.#scene.panels, this.#pointerPanel);
        const away = (stacked: boolean): { readonly id: string; readonly away: number }[] => reading.lines
            .flatMap(l => (l.y === null || l.value === null || standsBeside(l) || l.stacked !== stacked ? [] : [{ id: l.id, away: Math.abs(l.y - point.y) }]));
        const boxes = series.flatMap(p => [
            ...p.bars.filter(b => b.from <= position && position <= b.to).map(b => ({
                id: p.id,
                away: Math.hypot(Math.max(0, Math.abs(point.x - b.x) - b.halfWidth), Math.max(0, Math.min(b.baseY, b.endY) - point.y, point.y - Math.max(b.baseY, b.endY))),
            })),
            // A box with its whiskers and the values beyond them, as wide as the box (ADR-0907), or a Span (ADR-0908).
            ...standingIn(p).filter(b => b.position === position)
                .map(b => ({ id: p.id, away: Math.hypot(Math.max(0, Math.abs(point.x - b.x) - b.halfWidth), Math.max(0, b.top - point.y, point.y - b.foot)) })),
            ...p.areas.filter(a => isInArea(a, point.x, point.y)).map(() => ({ id: p.id, away: 0 })),
        ]);
        const [line] = away(false).toSorted((a, b) => a.away - b.away);
        const [box] = [...boxes, ...away(true)].toSorted((a, b) => a.away - b.away);
        return box === undefined || (line !== undefined && (line.away <= this.#lineHeight * onLine || line.away < box.away)) ? line?.id : box.id;
    }

    // A scatter's release (ADR-0290): on the mark it was pressed on, a click on that point; elsewhere, the
    // rectangle from the press narrows both axes. Against another drawing, nothing (spine rule 6).
    #releaseScatter(index: number, point: Pointer | null): void {
        const [x, y] = point === null ? [-1, -1] : [this.#snap(point.x), this.#snap(point.y)];
        const press = this.#pressAt;
        this.#pressAt = null;
        this.#dragAt = null;
        if (press === null) {
            return;
        }
        const scene = this.#scene;
        if (press.version !== this.#version || x < 0 || y < 0) {
            this.#paintPointer();
            return;
        }
        const isClick = this.#isClickAt(press, { x, y }, point);
        // What was pressed may have come to where the pointer went, as the chart was updated: there is nothing between the two.
        if (isClick || isNear(press, { x, y })) {
            this.#paintPointer();
            if (isClick && index === press.index) {
                if (scene.scatter) {
                    this.#clickMark(index);
                } else {
                    this.#clickPiece(index);
                }
            }
            return;
        }
        if (scene.tasks !== null) {
            this.#narrowTasks(press.x, x);
            return;
        }
        if (scene.profiles !== null) {
            this.#paintPointer();
            return;
        }
        const panel = elementAt(scene.panels, press.panel);
        const x0 = positionAt(scene, Math.min(press.x, x));
        const x1 = positionAt(scene, Math.max(press.x, x));
        // The left axis is narrowed only where it is the chart's one vertical axis a rectangle can mean: one
        // panel. Elsewhere the rectangle narrows the axis across alone.
        if (panel.left === null || scene.panels.length > 1) {
            this.#setRange({ from: x0, to: x1 });
            return;
        }
        // Down the page is down the axis: the lower edge is the larger pixel.
        const between = valuesBetween(panel.left, press.y, y, panel.plot);
        this.#setRange({ from: x0, to: x1, ...(between === null ? {} : { yFrom: between[0], yTo: between[1] }) });
    }

    // A drag along the tasks narrows to what it went over, the days it began and ended on whole; up and down it means nothing (ADR-0962).
    #narrowTasks(pressed: number, released: number): void {
        const scene = this.#scene;
        if (Math.abs(released - pressed) <= dragCell) {
            this.#paintPointer();
            return;
        }
        const [from, to] = [Math.min(pressed, released), Math.max(pressed, released)].map(x => Math.min(scene.xTo, Math.max(scene.xFrom, positionAt(scene, x))));
        const { axis } = this.#options.definition;
        const at = (x: number | undefined): number => (countsDays(axis) ? Math.round(defined(x, 'where a drag along the tasks began or ended')) : defined(x, 'where a drag along the tasks began or ended'));
        this.#setRange({ from: at(from), to: at(to) });
    }

    // ---- What the user changes ----

    #setRange(range: ChartRange | null): void {
        this.#sync?.lead(this.#synced);
        if (this.#destroyed) {
            return;
        }
        this.#endGesture();
        this.#showRange(range);
        this.#tellRange();
    }

    // Raises the range shown, and then has the others told, once the page has heard this one: what it raises for them is what it raises for this one (ADR-0932).
    #tellRange(): void {
        const [sync, shared, range] = [this.#sync, this.#sharedRange, this.#range];
        this.#told = range;
        this.#options.onRangeChanged?.(range);
        if (shared !== undefined) {
            sync?.narrow(this.#synced, shared, true);
        }
    }

    // The range shown as the others take it; `undefined` for a chart of circles, whose range narrows none.
    get #sharedRange(): SharedRange | null | undefined {
        const range = this.#range;
        return this.#scene.round !== null || !this.#isRanged ? undefined : range === null ? null : {
            axis: this.#options.definition.axis, ...(range.from === undefined ? {} : { from: range.from }), ...(range.to === undefined ? {} : { to: range.to }),
            ...(range.period === undefined ? {} : { period: range.period }),
        };
    }

    // ---- A period at the end of the data (ADR-0939) ----

    // The first and the last position the definition holds; the wrong way round where it holds none.
    get #extent(): Stretch {
        return reachOf(this.#options.definition);
    }

    // Whether what it holds may be the range's positions alone, as what a Chart Source answers for it is (ADR-0344).
    get #isCut(): boolean {
        const [range, { from, to }] = [this.#range, this.#extent];
        return range !== null && (range.from === undefined || from >= range.from) && (range.to === undefined || to <= range.to);
    }

    // The first and the last day or moment there is, `null` where nobody has said: a range open at an end holds the data's own.
    get #dates(): { readonly first: number | null; readonly last: number | null } {
        const [{ axis, whole }, { from, to }, range] = [this.#options.definition, this.#extent, this.#range];
        if (axis.values !== 'dates' || from > to) {
            return { first: null, last: null };
        }
        if (range === null || !this.#isCut) {
            return { first: from, last: to };
        }
        const seen = whole === undefined ? this.#seenHeld : reachOf(whole);
        return {
            first: range.from === undefined ? from : seen === null ? null : Math.min(seen.from, from),
            last: range.to === undefined ? to : seen === null ? null : Math.max(seen.to, to),
        };
    }

    // Where a period ends: with the data, or with the latest of those it is read together with.
    get #lastDate(): number | null {
        const [own, theirs] = [this.#dates.last, this.#sync === null ? null : this.#sync.lastDate];
        return own === null ? theirs : theirs === null ? own : Math.max(own, theirs);
    }

    // The first position in the period that begins at `start`: of a task that runs into it and of a sampled series, the beginning itself.
    #firstFrom(start: number): number {
        let first = Infinity;
        const take = (from: number, to: number): void => { first = to < start ? first : Math.min(first, Math.max(from, start)); };
        for (const { points, tasks, sampler } of this.#options.definition.series) {
            if (tasks === undefined) {
                points.forEach(({ x }) => { take(x, x); });
            } else {
                // One that has no end yet goes on, and a milestone is a moment.
                tasks.forEach(task => { take(task.from, isMilestone(task) ? task.from : task.to === null ? Infinity : task.to); });
            }
            if (sampler !== undefined) {
                take(sampler.from, sampler.to);
            }
        }
        return first === Infinity ? start : first;
    }

    // Where a period begins that is counted back to `start`: at the first position in it where the data say which that is, being all there is or reaching back past
    // it, and else as early as it may. Those a source thinned never say: what they begin with there may be what was left out.
    #begins(start: number, isWhole: boolean): number {
        return !this.#thinnedAtSource && (isWhole || this.#extent.from < start) ? this.#firstFrom(start) : start;
    }

    // A range that says a period, with where that begins now; any other as it is. The `from` it came with is where it began when the data ended no later, so
    // whatever stands before it is outside of it now too.
    #counted(range: ChartRange | null): ChartRange | null {
        if (range === null || range.period === undefined) {
            return range;
        }
        const { to: _, from, ...said } = range;
        const { period } = range;
        const { axis } = this.#options.definition;
        const end = this.#lastDate;
        if (axis.values !== 'dates') {
            return null;
        }
        if (end === null) {
            return { ...said, ...(from === undefined ? {} : { from }) };
        }
        const start = periodStart(period, end, axis.clock);
        const held = this.#extent;
        // One that began as early as it may begins there still, however often the page renders, until its source has answered with other data.
        const isWhole = from === undefined ? !this.#isCut : from !== start || !alike(this.#countedFrom, { period, from, held, end });
        const begun = this.#begins(start, isWhole);
        this.#countedFrom = { period, from: begun, held, end };
        return { ...said, from: begun };
    }

    // The data end elsewhere, here or on a chart it is read together with: a period begins elsewhere too. The user changed nothing, so nothing is raised.
    #recount(): void {
        const counted = this.#counted(this.#range);
        if (!alike(counted, this.#range)) {
            this.#showRange(counted);
        }
    }

    // The data of a chart it is read together with changed, or one came or went: the dates its buttons name are counted from there too.
    #recountWith(): void {
        const range = this.#range;
        this.#recount();
        if (range === this.#range && this.#options.definition.axis.periods.length > 0) {
            this.#paint();
        }
    }

    // Where the period of each button would begin, `null` for one that leaves nothing out; none where it is not known where the data end.
    get #periodStarts(): ReadonlyMap<ChartPeriodChoice, number | null> {
        const { definition } = this.#options;
        const [{ first }, end, isWhole] = [this.#dates, this.#lastDate, !this.#isCut];
        const from = [definition, first, end, isWhole];
        if (this.#periodsFrom === null || !from.every((v, i) => v === this.#periodsFrom?.from[i])) {
            this.#periodsFrom = {
                from,
                starts: new Map(end === null ? [] : definition.axis.periods.flatMap(period => {
                    if (period === 'all') {
                        return [];
                    }
                    const start = periodStart(period, end, definition.axis.clock);
                    return [[period, first !== null && !isBeforePeriod(period, end, first) ? null : this.#begins(start, isWhole)] as const];
                })),
            };
        }
        return this.#periodsFrom.starts;
    }

    #periodCommands(): readonly Command[] {
        const { axis } = this.#options.definition;
        const [starts, end, range] = [this.#periodStarts, this.#lastDate, this.#range];
        return axis.periods.map(period => {
            const id = `${periodCommand}${period.replaceAll(' ', '-')}`;
            if (period === 'all') {
                return { id, label: this.#word(chartWordIds.periodAll), enabled: true, pressed: range === null, run: () => { this.#resetRange(); } };
            }
            const counted = readPeriod(period);
            const start = starts.get(period);
            return {
                id,
                label: counted === undefined || counted === 'year to date' ? this.#word(chartWordIds.periodYearToDate) : this.#word(periodWords[counted.unit], String(counted.count)),
                enabled: start !== null && this.#extent.from <= this.#extent.to,
                pressed: range !== null && range.period === period,
                ...(start === null ? { title: this.#word(chartWordIds.periodTooLong) }
                    : start === undefined || end === null ? {} : { title: this.#word(chartWordIds.periodDates, writeEnd(axis, start), writeEnd(axis, end)) }),
                run: () => { this.#showPeriod(period); },
            };
        });
    }

    #showPeriod(period: ChartPeriod): void {
        if (this.#range?.period !== period) {
            this.#setRange(this.#counted({ period }));
        }
    }

    // ---- Zoomed and moved (ADR-0933) ----

    // What the chart is zoomed along, from what it is with nothing narrowed: kept while that stands. `null` where there is nothing to zoom.
    get #zoomAxes(): ZoomAxes | null {
        if (this.#isWaiting) {
            return null;
        }
        const o = this.#options;
        const seen = this.#seenHere;
        const from = [o.definition, this.#hidden, this.#scale, o.yScale, this.#width, this.#height, this.#density, o.independentScales, seen?.from, seen?.to, this.#built.own];
        const kept = this.#zoomAxesFrom;
        if (kept !== null && alikeIn(from, kept.from)) {
            return kept.axes;
        }
        const { view, scene: whole } = this.#unnarrowed;
        const axes = zoomAxesOf(o.definition, view, whole, seen);
        this.#zoomAxesFrom = { from, axes };
        return axes;
    }

    // What the chart holds, laid out with nothing narrowed: kept while a window moves over it.
    get #unnarrowed(): Built {
        const from = this.#inputsOf(this.#options.definition);
        if (this.#wholeFrom === null || !alikeIn(from, this.#wholeFrom.from)) {
            this.#wholeFrom = { from, built: this.#range === null ? this.#built : this.#layout(null) };
        }
        return this.#wholeFrom.built;
    }

    // Everything there is, laid out the same: what the chart holds, or what its definition says it holds a part of (ADR-0934).
    get #laidOutWhole(): Built {
        const { whole } = this.#options.definition;
        if (whole === undefined) {
            return this.#unnarrowed;
        }
        const from = this.#inputsOf(whole);
        if (this.#laidWhole === null || !alikeIn(from, this.#laidWhole.from)) {
            this.#laidWhole = { from, built: this.#layout(null, whole) };
        }
        return this.#laidWhole.built;
    }

    // How far the chart reaches where the definition holds the range's positions alone, as one read through a Chart Source for it does (ADR-0344): as far as the
    // whole it names, or as it was seen to.
    get #seenHere(): Stretch | null {
        const { axis, whole } = this.#options.definition;
        if (axis.values === 'labels' || !this.#isCut) {
            return null;
        }
        if (whole === undefined) {
            return this.#reached;
        }
        const { xFrom, xTo } = this.#laidOutWhole.scene;
        return { from: xFrom, to: xTo };
    }

    // How far the chart reached with nothing narrowed. Of one narrowed while its drawing was on the way it is worked out once that has come.
    get #reached(): Stretch | null {
        const unseen = this.#unseen;
        if (unseen !== null && this.#ownHeld(unseen) !== undefined) {
            const { xFrom, xTo } = this.#layout(null, unseen).scene;
            this.#seen = { from: xFrom, to: xTo };
            this.#unseen = null;
        }
        return this.#seen;
    }

    // Remembers how far the chart reaches while nothing is narrowed.
    #see(): void {
        if (this.#range === null) {
            const { xFrom, xTo } = this.#scene;
            [this.#seen, this.#unseen] = this.#isWaiting ? [null, this.#options.definition] : [{ from: xFrom, to: xTo }, null];
            const { from, to } = this.#extent;
            this.#seenHeld = from > to ? null : { from, to };
        }
    }

    // The window shown, which a gesture goes on from: how far the last one came, where its range is still the one shown.
    #windowNow(axes: ZoomAxes): ZoomWindow {
        const kept = this.#zoomed;
        return kept !== null && sameRange(kept.range, this.#range) && goesOn(kept.axes, axes) ? windowOn(axes, kept, this.#range) : windowIn(axes, this.#range, this.#scene);
    }

    // Shows `window`, here and on the others, and tells nobody's page yet. False where the range is the one shown already.
    #showWindow(axes: ZoomAxes, window: ZoomWindow): boolean {
        const asked = rangeIn(axes, window, this.#range);
        // Of a chart that holds less than there is, everything is shown as what it will be until its page is asked for it: what it holds alone would fill the plot.
        const range = asked === null ? axes.along.beyond : asked;
        const isNew = !sameRange(range, this.#range);
        this.#zoomed = { axes, window, range, isWhole: asked === null };
        if (isNew) {
            this.#showRange(range);
            const shared = this.#sharedRange;
            if (shared !== undefined) {
                this.#sync?.narrow(this.#synced, shared, false);
            }
        }
        return isNew;
    }

    // A gesture is over: what it came to is told, where that is not what the page heard last.
    #settle(): void {
        this.#stopWheel?.();
        if (this.#destroyed) {
            return;
        }
        if (this.#zoomed !== null && this.#zoomed.isWhole && this.#range !== null && sameRange(this.#range, this.#zoomed.range)) {
            this.#zoomed = null;
            this.#showRange(null);
        }
        if (sameRange(this.#range, this.#told)) {
            this.#sync?.end(this.#synced);
        } else {
            this.#tellRange();
        }
    }

    // Lets go of a gesture and tells nothing: another range stands, or the chart is gone.
    #endGesture(): void {
        this.#stopWheel?.();
        this.#pinch = null;
        this.#alongDrag = null;
        this.#frameDrag = null;
        this.#navigator?.release();
        this.#zoomed = null;
    }

    // Whether the page itself is zoomed by a pinch: then the next one is its own, or nobody could zoom out again over a chart that fills their screen.
    get #isPageZoomed(): boolean {
        const viewport = this.#root.ownerDocument.defaultView?.visualViewport;
        return viewport !== undefined && viewport !== null && viewport.scale > 1;
    }

    get #zoom(): ChartZoom {
        const { zoom = 'withCtrl' } = this.#options;
        return zoom;
    }

    // Whether what is shown of the positions' axis is less than there is of it.
    get #isNarrowedAlong(): boolean {
        const range = this.#range;
        return range !== null && (range.from !== undefined || range.to !== undefined) && this.#scene.round === null && this.#isRanged && this.#scene.panels.length > 0;
    }

    #onWheel(event: WheelEvent): void {
        const turn = event.defaultPrevented ? null : wheelTurn(event, this.#zoom, this.#isNarrowedAlong, this.#height);
        const at = turn === null ? null : this.#pixelOf(event);
        if (turn === null || at === null || (event.ctrlKey && this.#isPageZoomed)) {
            return;
        }
        // The one before it is over where it was on another chart, and its page may answer it with other data.
        this.#sync?.lead(this.#synced);
        const axes = this.#destroyed ? null : this.#zoomAxes;
        if (axes === null) {
            return;
        }
        event.preventDefault();
        if (this.#pressed || this.#pinch !== null || this.#alongDrag !== null || this.#frameDrag !== null) {
            return;
        }
        const scene = this.#scene;
        const window = this.#windowNow(axes);
        if ('factor' in turn) {
            this.#showWindow(axes, zoomedAbout(axes, window, sharesAt(axes, scene, at), turn.factor));
        } else {
            const { length, way } = runOf(axes, scene);
            this.#showWindow(axes, movedAlong(axes, window, way * turn.pixels / length));
        }
        this.#awaitEnd('wheel');
    }

    // No browser says when a wheel is let go. It is over once it has rested, a page too busy to have heard its next turn not taken for one (onceRested), or as soon as
    // anything else is done on the page, which is heard before whoever it is done to: what is told, and in what order, does not depend on how fast it was done (spine rule 6). A key is over when it is let go, however often it
    // repeats until then and however long the keyboard waits before it does, which is longer than a wheel rests; let go in another window it is told to nobody
    // here, so it is over as this window loses the keyboard. Heard on the document and the window only while the range is owed.
    #awaitEnd(of: 'wheel' | 'key'): void {
        this.#stopWheel?.();
        if (sameRange(this.#range, this.#told)) {
            return;
        }
        const doc = this.#root.ownerDocument;
        const done = (event: Event): void => {
            // A key held down says so again and again, the one held to turn the wheel too.
            if (event.type !== 'keydown' || !(event instanceof KeyboardEvent) || !(event.repeat || ['Control', 'Meta', 'Shift', 'Alt'].includes(event.key))) {
                this.#settle();
            }
        };
        const heard = ['pointerdown', 'keydown', 'keyup', 'click'] as const;
        for (const type of heard) {
            doc.addEventListener(type, done, true);
        }
        const over = (): void => { this.#settle(); };
        const stopResting = of === 'wheel' ? onceRested(systemClock, wheelRests, over) : undefined;
        // Not in its capture phase: an element that loses the keyboard to another says nothing of the window.
        const window = of === 'key' ? doc.defaultView : null;
        window?.addEventListener('blur', over);
        this.#stopWheel = () => {
            this.#stopWheel = null;
            stopResting?.();
            window?.removeEventListener('blur', over);
            for (const type of heard) {
                doc.removeEventListener(type, done, true);
            }
        };
    }

    // A finger down on a plot. The second takes the press the first began, and the two zoom and move the chart together; true where they do.
    #onFinger(event: PointerEvent, at: Pointer): boolean {
        if (event.isPrimary) {
            // The first on the screen: one before it that nobody saw lifted is gone.
            this.#fingers.clear();
            this.#isSpent = false;
        }
        this.#fingers.set(event.pointerId, at);
        const [a, b, ...more] = [...this.#fingers.values()];
        if (this.#isSpent) {
            return true;
        }
        if (a === undefined || b === undefined || more.length > 0 || this.#zoom === 'none' || this.#isPageZoomed) {
            return false;
        }
        this.#sync?.lead(this.#synced);
        const axes = this.#destroyed ? null : this.#zoomAxes;
        if (axes === null) {
            return false;
        }
        [this.#press, this.#pressAt, this.#box, this.#dragAt] = [null, null, null, null];
        const { between, apart } = fingersAt(a, b);
        this.#pinch = pinchFrom(axes, this.#windowNow(axes), sharesAt(axes, this.#scene, between), apart);
        this.#isSpent = true;
        this.#over = null;
        this.#setHeldBy('pointer');
        this.#clearPointer();
        this.#paintPointer();
        return true;
    }

    // A finger moved; true where it is one of two, or one left of them, which reads nothing.
    #onFingerMove(event: PointerEvent): boolean {
        if (!this.#fingers.has(event.pointerId)) {
            return false;
        }
        const at = this.#locate(event);
        if (at !== null) {
            this.#fingers.set(event.pointerId, at);
        }
        const [a, b] = [...this.#fingers.values()];
        const [pinch, axes] = [this.#pinch, this.#pinch === null ? null : this.#zoomAxes];
        if (pinch !== null && a !== undefined && b !== undefined) {
            if (axes === null || !goesOn(pinch.axes, axes)) {
                // Other names stand there now: what was between the fingers is gone.
                this.#pinch = null;
                this.#settle();
            } else {
                const { between, apart } = fingersAt(a, b);
                this.#showWindow(axes, pinched(pinch, axes, sharesAt(axes, this.#scene, between), apart));
            }
        }
        return this.#isSpent;
    }

    // A finger lifted, or taken by the browser; true where it was one of two, which tap nothing. The gesture is over with the first of them.
    #onFingerGone(event: PointerEvent): boolean {
        if (!this.#fingers.delete(event.pointerId) || !this.#isSpent) {
            return false;
        }
        this.#isSpent = this.#fingers.size > 0;
        if (this.#pinch !== null) {
            this.#pinch = null;
            this.#settle();
        }
        return true;
    }

    // A press on the names under the plots, which are a handle while there is anywhere to move the chart to.
    #onAlongDown(event: PointerEvent): boolean {
        if (this.#along === null || event.target !== this.#along) {
            return false;
        }
        this.#sync?.lead(this.#synced);
        const axes = this.#destroyed ? null : this.#zoomAxes;
        const pressed = this.#pixelOf(event);
        // A finger up or down the names of a chart whose positions run down scrolls the page, as it does from its plots.
        if (axes !== null && pressed !== null && this.#alongDrag === null && !(this.#scene.down && event.pointerType === 'touch')) {
            this.#along.setPointerCapture(event.pointerId);
            this.#alongDrag = { pointer: event.pointerId, pressed, axes, window: this.#windowNow(axes) };
            this.#along.classList.add('ex-chart-along-held');
        }
        return true;
    }

    #onAlongMove(event: PointerEvent): boolean {
        const drag = this.#alongDrag;
        if (drag === null || drag.pointer !== event.pointerId) {
            return false;
        }
        const [at, axes] = [this.#pixelOf(event), this.#zoomAxes];
        if (axes === null || !goesOn(drag.axes, axes)) {
            this.#onAlongGone(event);
        } else if (at !== null) {
            const { length, way } = runOf(axes, this.#scene);
            const along = this.#scene.down ? at.y - drag.pressed.y : at.x - drag.pressed.x;
            this.#showWindow(axes, movedAlong(axes, drag.window, -way * along / length));
        }
        return true;
    }

    #onAlongGone(event: PointerEvent): boolean {
        if (this.#alongDrag === null || this.#alongDrag.pointer !== event.pointerId) {
            return false;
        }
        this.#alongDrag = null;
        this.#paintAlong();
        this.#settle();
        return true;
    }

    // ---- The Navigator (ADR-0934) ----

    // A press on the strip: on the frame or an end of it, which then moves; beside it, which brings it there; or, while everything is shown, one that draws it.
    #onFrameDown(event: PointerEvent): boolean {
        const part = this.#navigator === null ? null : this.#navigator.partAt(event);
        if (part === null) {
            return false;
        }
        this.#sync?.lead(this.#synced);
        // The chart led before may have told its page, which answers as it likes.
        const [navigator, axes] = [this.#navigator, this.#destroyed ? null : this.#zoomAxes];
        if (navigator === null || axes === null || this.#frameDrag !== null || this.#pressed || this.#alongDrag !== null || this.#pinch !== null) {
            return true;
        }
        const { along } = axes;
        const pressed = navigator.placeAt(event);
        const before = along.shown(this.#windowNow(axes).along);
        const brings = part === 'beside' && !navigator.isWhole;
        const shown = brings ? along.placed(pressed, 0.5, before.to - before.from) : before;
        // A finger that goes on up or down scrolls the page, so what its press brings waits until it goes along the strip, or is lifted.
        const waits = part === 'beside' && (!brings || event.pointerType === 'touch');
        navigator.hold(event.pointerId, brings ? 'frame' : part);
        this.#frameDrag = {
            pointer: event.pointerId, axes, grip: brings ? 'frame' : part === 'beside' ? 'draw' : part, pressed, pressedX: event.clientX, shown, isBegun: !waits,
        };
        if (brings && !waits) {
            this.#showFrame(axes, shown);
        }
        return true;
    }

    #onFrameMove(event: PointerEvent): boolean {
        const drag = this.#frameDrag;
        if (drag === null || drag.pointer !== event.pointerId) {
            return false;
        }
        const [navigator, axes] = [this.#navigator, this.#zoomAxes];
        if (navigator === null || axes === null || !goesOn(drag.axes, axes)) {
            this.#onFrameGone(event);
        } else if (drag.isBegun || Math.abs(event.clientX - drag.pressedX) >= drawsFrom) {
            this.#frameDrag = { ...drag, isBegun: true };
            this.#showFrame(axes, framed(drag, axes.along, navigator.placeAt(event)));
        }
        return true;
    }

    // A finger lifted where it was put down brings the frame there after all.
    #onFrameUp(event: PointerEvent): boolean {
        const drag = this.#frameDrag;
        const axes = drag === null || drag.pointer !== event.pointerId || drag.isBegun || drag.grip === 'draw' ? null : this.#zoomAxes;
        if (drag !== null && axes !== null && goesOn(drag.axes, axes)) {
            this.#showFrame(axes, drag.shown);
        }
        return this.#onFrameGone(event);
    }

    #onFrameGone(event: PointerEvent): boolean {
        if (this.#frameDrag === null || this.#frameDrag.pointer !== event.pointerId) {
            return false;
        }
        this.#frameDrag = null;
        this.#navigator?.release();
        this.#settle();
        return true;
    }

    #onFrameKey(event: KeyboardEvent, end: keyof Stretch): void {
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
            return;
        }
        const axes = this.#zoomAxes;
        if (axes === null || steppedBy(event.key, axes.along, axes.along.whole, end) === null) {
            return;
        }
        event.preventDefault();
        this.#sync?.lead(this.#synced);
        const now = this.#destroyed ? null : this.#zoomAxes;
        const next = now === null ? null : steppedBy(event.key, now.along, this.#windowNow(now).along, end);
        if (now !== null && next !== null) {
            this.#showFrame(now, next);
            this.#awaitEnd('key');
        }
    }

    // The strip narrows the positions alone: an axis up that nobody narrowed stays fitted to what is shown.
    #showFrame(axes: ZoomAxes, along: Stretch): void {
        const isNarrowedUp = this.#range?.yFrom !== undefined || this.#range?.yTo !== undefined;
        this.#showWindow(axes, { along, up: axes.up === null || isNarrowedUp ? this.#windowNow(axes).up : axes.up.whole });
    }

    #paintNavigator(): void {
        const { axis } = this.#options.definition;
        const axes = axis.navigator ? this.#zoomAxes : null;
        if (axes === null) {
            this.#navigator?.element.remove();
            this.#navigator = null;
            return;
        }
        if (this.#navigator === null) {
            this.#navigator = new ChartNavigator();
            this.#stage.after(this.#navigator.element);
        }
        const { along } = axes;
        const shown = along.shown(this.#windowNow(axes).along);
        const { from, to } = along.valuesOf(shown);
        this.#navigator.show({
            scene: this.#laidOutWhole.scene, along, shown, said: { from: writeEnd(axis, from), to: writeEnd(axis, to) },
            words: { strip: this.#word(chartWordIds.navigator), from: this.#word(chartWordIds.navigatorFrom), to: this.#word(chartWordIds.navigatorTo) },
            writes: axis.values !== 'labels' && axis.named.length === 0, width: this.#width, lineHeight: this.#lineHeight,
        });
    }

    // A key that zooms about the position read, or moves the chart along: at least one position on, where there is one, and told when the key is let go.
    #onZoomKey(event: KeyboardEvent): boolean {
        const factor = event.key === '+' || event.key === '=' ? 1 / keyFactor : event.key === '-' || event.key === '_' ? keyFactor : null;
        const { down, rises } = this.#scene;
        const way = !event.shiftKey ? 0 : event.key === (down ? (rises ? 'ArrowUp' : 'ArrowDown') : 'ArrowRight') ? 1 : event.key === (down ? (rises ? 'ArrowDown' : 'ArrowUp') : 'ArrowLeft') ? -1 : 0;
        const axes = factor === null && way === 0 ? null : this.#zoomAxes;
        if (axes === null) {
            return false;
        }
        event.preventDefault();
        this.#sync?.lead(this.#synced);
        if (this.#destroyed) {
            return true;
        }
        const shares = factor === null ? null : this.#sharesRead(axes);
        let window = this.#windowNow(axes);
        for (;;) {
            const next = shares === null || factor === null ? movedAlong(axes, window, way * keyShare) : zoomedAbout(axes, window, shares, factor);
            const isLast = sameStretch(next.along, window.along) && (next.up === null || window.up === null || sameStretch(next.up, window.up));
            window = next;
            if (this.#showWindow(axes, window) || isLast) {
                break;
            }
        }
        this.#awaitEnd('key');
        return true;
    }

    // Where along the axes what is read stands: the middle where nothing is.
    #sharesRead(axes: ZoomAxes): ZoomShares {
        const [scene, i, at] = [this.#scene, this.#pointerIndex, this.#guideAt];
        if (i === null || at === null) {
            return { along: 0.5, up: 0.5 };
        }
        const mark = scene.scatter && this.#pointedStrip === null ? this.#markAt(i) : { x: at, y: 0 };
        return sharesAt(axes, scene, scene.down ? { x: mark.y, y: mark.x } : mark);
    }

    // The names under the plots, or beside them where the positions run down, as a handle to move the chart by: there while it is narrowed, and while it is held.
    #paintAlong(): void {
        const box = this.#isNarrowedAlong || this.#alongDrag !== null ? this.#alongBox : null;
        if (box === null) {
            this.#along?.remove();
            this.#along = null;
            return;
        }
        if (this.#along === null) {
            this.#along = document.createElement('div');
            this.#svg.after(this.#along);
        }
        this.#along.className = `ex-chart-along${this.#scene.down ? ' ex-chart-along-down' : ''}${this.#alongDrag === null ? '' : ' ex-chart-along-held'}`;
        placeLayer(this.#along, box);
    }

    get #alongBox(): Box | null {
        const scene = this.#scene;
        const last = scene.panels.at(-1);
        if (last === undefined) {
            return null;
        }
        const { plot } = last;
        const legends = scene.panels.flatMap(p => [...p.legend.map(e => e.box), ...p.changeKey.map(e => e.box)]);
        if (scene.down) {
            const { x: edge, y, height } = elementAt(scene.panels, 0).plot;
            const x = Math.max(0, ...legends.map(b => b.x + b.width).filter(right => right <= edge));
            return edge - x < 1 ? null : { x, y, width: edge - x, height };
        }
        const y = plot.y + plot.height;
        const foot = Math.min(this.#height, ...legends.map(b => b.y).filter(top => top >= y));
        return foot - y < 1 ? null : { x: plot.x, y, width: plot.width, height: foot - y };
    }

    #showRange(range: ChartRange | null): void {
        this.#range = range;
        this.#filterError = null;
        // Chart Filters shows the range as it now stands, however it was set (ADR-0273).
        this.#writeFilterTexts();
        // One left waiting by an update that could not be drawn is not tried again before the next (ADR-1024).
        if (!this.#isWaiting || this.#built.definition === this.#options.definition) {
            this.#rebuild();
        }
        this.#paint();
    }

    #writeFilterTexts(): void {
        const axis = this.#options.definition.axis;
        this.#fromText = this.#range?.from === undefined ? null : writeEnd(axis, this.#range.from);
        this.#toText = this.#range?.to === undefined ? null : writeEnd(axis, this.#range.to);
        if (this.#filters !== null) {
            found(this.#filters.querySelector<HTMLInputElement>('.ex-chart-from'), 'the From field').value = fieldText(this.#fromText);
            found(this.#filters.querySelector<HTMLInputElement>('.ex-chart-to'), 'the To field').value = fieldText(this.#toText);
        }
    }

    #resetRange(): void {
        if (this.#range !== null) {
            this.#setRange(null);
        }
    }

    #toggle(key: string): void {
        const hidden = new Set(this.#hidden);
        const nowHidden = !hidden.delete(key);
        if (nowHidden) {
            hidden.add(key);
        } else {
            // Shown again, an entry shows every series it stands for, even one hidden by its own key (ADR-0257).
            for (const member of legendMembers(this.#options.definition, key)) {
                hidden.delete(member);
            }
        }
        this.#hidden = hidden;
        this.#rebuild();
        this.#paint();
        this.#options.onSeriesVisibilityChanged?.({ key, hidden: nowHidden });
    }

    #toggleFilters(): void {
        this.#filtersOpen = !this.#filtersOpen;
        if (this.#filtersOpen) {
            this.#writeFilterTexts();
            this.#filterError = null;
        }
        this.#paint();
    }

    #toggleTable(): void {
        this.#tableOpen = !this.#tableOpen;
        this.#paint();
        this.#askForParts();
    }

    // The range typed under Chart Filters (ADR-0273), in the axis' own values. A value that does not read as
    // one is said, never guessed (spine rule 1).
    #applyTypedRange(): void {
        const axis = this.#options.definition.axis;
        const dateless = (this.#isWaiting ? this.#extent.to : this.#scene.xTo) < 1;
        const from = readEnd(axis, this.#fromText, 'from', dateless);
        const to = readEnd(axis, this.#toText, 'to', dateless);
        if (!from.read || !to.read) {
            const bad = !from.read ? this.#fromText : this.#toText;
            const kind = axis.values === 'dates' ? (axis.clock === 'day' ? chartWordIds.aDate : chartWordIds.aMoment) : axis.values === 'labels' ? chartWordIds.aCategory : chartWordIds.aNumber;
            this.#filterError = this.#word(chartWordIds.notOnAxis, found(bad, 'the text not read'), this.#word(kind));
            this.#paint();
            return;
        }
        if (from.position !== null && to.position !== null && from.position > to.position) {
            this.#filterError = this.#word(chartWordIds.fromAfterTo);
            this.#paint();
            return;
        }
        this.#setRange(from.position === null && to.position === null ? null : {
            ...(from.position === null ? {} : { from: from.position }),
            ...(to.position === null ? {} : { to: to.position }),
        });
    }

    #setScale(scale: AxisScale): void {
        if (scale !== 'proportional' && scale !== 'categories') {
            throw new RangeError(`The axis switch switches to 'proportional' or 'categories', not '${scale}' (ADR-0251).`);
        }
        if (!this.#scaleSwitchable) {
            throw new Error('This chart\'s axis cannot be switched: it holds categories or prices in boxes, or a series is sampled (ADR-0251).');
        }
        if (scale === this.#shownScale) {
            return;
        }
        this.#scale = scale;
        this.#rebuild();
        this.#paint();
        this.#options.onScaleChanged?.(scale);
    }

    // The scale the positions stand on: packed sessions stand evenly spaced, as categories do, until the switch says proportional (ADR-0301).
    get #shownScale(): AxisScale {
        const axis = this.#options.definition.axis;
        return this.#scale ?? (axis.packed ? 'categories' : axis.effectiveScale);
    }

    get #scaleSwitchable(): boolean {
        const d = this.#options.definition;
        // Boxes are no stretches of time, so there is no other scale for them to stand on (ADR-0943), and a task is as long as it takes (ADR-0962).
        return d.axis.values !== 'labels' && d.series.every(s => s.sampler === undefined && s.inBoxes === undefined && s.tasks === undefined);
    }

    // ---- The DOM's events ----

    #onClick(event: MouseEvent): void {
        const target = event.target instanceof Element ? event.target : null;
        if (target === null) {
            return;
        }
        const entry = target.closest('.ex-chart-legend-entry');
        if (entry !== null) {
            this.#toggle(legendKey(entry));
            return;
        }
        if (target.closest('.ex-chart-menu-backdrop') !== null) {
            this.#closeMenu();
            return;
        }
        // A Chrome's contents run what they draw through their context, never through the built-in controls' classes.
        if (inSlot(target)) {
            return;
        }
        const button = target.closest('button');
        if (button === null || button.disabled || !this.#root.contains(button)) {
            return;
        }
        const depth = button.getAttribute('data-ex-depth');
        if (depth !== null && button.closest('.ex-chart-trail') !== null) {
            // A click no pointer made has no count of presses.
            this.#trailByKeys = event.detail === 0;
            this.#openTo(this.#opened.slice(0, Number(depth)));
            return;
        }
        const command = button.getAttribute('data-ex-command');
        if (command !== null && button.closest('.ex-chart-menu') !== null) {
            const chosen = this.#menuCommands().find(c => c.id === command);
            if (chosen !== undefined && chosen.enabled) {
                this.#closeMenu();
                chosen.run();
            }
            return;
        }
        const toolbar = this.#toolbarCommands().find(c => button.classList.contains(toolbarClass(c.id)));
        if (toolbar !== undefined) {
            toolbar.run();
            return;
        }
        if (button.classList.contains('ex-chart-apply')) {
            this.#applyTypedRange();
        }
    }

    #onDoubleClick(event: MouseEvent): void {
        if (this.#pad?.onDoubleClick(this.#locate(event)) === true) {
            return;
        }
        const part = this.#navigator === null ? null : this.#navigator.partAt(event);
        if (part === 'frame' || part === 'beside' || (!this.#clickOpened && event.target instanceof Element && event.target.closest('.ex-chart-hit') !== null)) {
            this.#resetRange();
        }
    }

    #onKey(event: KeyboardEvent): void {
        const target = event.target instanceof Element ? event.target : null;
        if (target === null) {
            return;
        }
        if (target === this.#reader) {
            this.#onReaderKey(event);
            return;
        }
        if (this.#pad?.onKey(event) === true) {
            return;
        }
        const end = this.#navigator === null ? null : this.#navigator.partAt(event);
        if (end === 'from' || end === 'to') {
            this.#onFrameKey(event, end);
            return;
        }
        const entry = target.closest('.ex-chart-legend-entry');
        if (entry !== null && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            this.#toggle(legendKey(entry));
            return;
        }
        const menu = target.closest('.ex-chart-menu');
        if (menu !== null && event.key === 'Escape') {
            this.#closeMenu();
            return;
        }
        // The built-in menu's items are walked by the arrows, Home and End, as a menu's are (WAI-ARIA APG's menu
        // pattern): a disabled item is passed over. A Chrome's contents walk their own.
        if (menu !== null && this.#menuSlot === null && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            const items: Element[] = [...menu.querySelectorAll<HTMLButtonElement>('.ex-chart-menu-item:not(:disabled)')];
            if (items.length === 0) {
                return;
            }
            event.preventDefault();
            const at = items.indexOf(target);
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
                : event.key === 'ArrowDown' ? (at + 1) % items.length : at <= 0 ? items.length - 1 : at - 1;
            const chosen = items[next];
            if (chosen instanceof HTMLElement) {
                chosen.focus();
            }
        }
    }

    // Asked for by the right button or by the keyboard (Shift+F10, the menu key), both of which the browser
    // raises as contextmenu on the chart. Its own menu replaces the browser's (ADR-0281).
    #onContextMenu(event: MouseEvent): void {
        const target = event.target instanceof Element ? event.target : null;
        if (target === null) {
            return;
        }
        if (target.closest('.ex-chart-menu-backdrop') !== null) {
            event.preventDefault();
            this.#closeMenu();
            return;
        }
        // The field a Sketch's text is written in has the browser's own menu.
        if (target.closest('.ex-chart-stage') !== null && target.closest('.ex-chart-sketch-field') === null) {
            event.preventDefault();
            this.#pad?.onContextMenu(this.#locate(event), event instanceof PointerEvent && event.pointerType === 'touch');
            this.#menuOpener = this.#activeElement();
            this.#menu = { x: event.clientX, y: event.clientY };
            this.#paint();
            const frame = this.#menuParts[1];
            if (frame !== undefined) {
                frame.focus();
            }
        }
    }

    // Closed, the menu hands the keyboard back to what in the chart had it, never to the page's body (ADR-0930).
    #closeMenu(): void {
        const opener = this.#menuOpener;
        const held = this.#menuParts.some(part => this.#holdsKeyboard(part));
        this.#menuOpener = null;
        this.#menu = null;
        this.#paint();
        if (held && opener !== null && this.#root.contains(opener) && this.#keyboardDropped() && (opener instanceof HTMLElement || opener instanceof SVGElement)) {
            opener.focus({ preventScroll: true });
        }
    }

    #onInput(event: Event): void {
        const target = event.target;
        if (!(target instanceof HTMLInputElement) || inSlot(target)) {
            return;
        }
        if (target.classList.contains('ex-chart-from')) {
            this.#fromText = target.value;
        } else if (target.classList.contains('ex-chart-to')) {
            this.#toText = target.value;
        }
    }

    #onChange(event: Event): void {
        const target = event.target;
        if (target instanceof HTMLSelectElement && target.classList.contains('ex-chart-scale') && !inSlot(target)) {
            const value = target.value;
            if (value !== 'Proportional' && value !== 'Categories') {
                throw new Error(`Internal: the axis switch offered '${value}', which is no scale it switches to.`);
            }
            this.#setScale(value === 'Proportional' ? 'proportional' : 'categories');
        }
    }

    // ---- Commands (ADR-0281) ----

    // Whether there is a range to show less of: the columns of a chart of Profiles are read all together (ADR-0949), and Parts, Flows and Nodes stand along no axis (ADR-0950, ADR-0951, ADR-0954).
    get #isRanged(): boolean {
        const kind = this.#kind;
        return kind === undefined || kind === 'tasks';
    }

    // Whose own its plots are: read from the definition laid out, which says it before what lays the chart out has come (ADR-1024).
    get #kind(): PlotKind | undefined {
        return plotKindOf(this.#built.definition);
    }

    #toolbarCommands(): readonly Command[] {
        return [
            ...this.#periodCommands(),
            ...(!this.#isRanged ? [] : [
                { id: chartWordIds.filters, label: this.#word(chartWordIds.filters), enabled: true, expanded: this.#filtersOpen, run: () => { this.#toggleFilters(); } },
                { id: chartWordIds.resetRange, label: this.#word(chartWordIds.resetRange), enabled: this.#range !== null, run: () => { this.#resetRange(); } },
            ]),
            ...this.#selectionCommands(chartWordIds.select),
            // Its place is kept while what draws has not come, so that no button moves from under a hand.
            ...(this.#pad !== null ? this.#pad.commands() : !this.#takesHand ? []
                : [{ id: chartWordIds.draw, label: this.#word(chartWordIds.draw), enabled: false, expanded: false, run: () => { this.#paint(); } }]),
            { id: chartWordIds.table, label: this.#word(chartWordIds.table), enabled: true, expanded: this.#tableOpen, run: () => { this.#toggleTable(); } },
            {
                id: chartWordIds.downloadCsv, label: this.#word(chartWordIds.downloadCsv), enabled: !this.#thinnedAtSource,
                ...(this.#thinnedAtSource ? { title: this.#word(chartWordIds.thinnedAtSource) } : {}), run: () => { void this.download('csv'); },
            },
            { id: chartWordIds.downloadSvg, label: this.#word(chartWordIds.downloadSvg), enabled: true, run: () => { void this.download('svg'); } },
            { id: chartWordIds.downloadPng, label: this.#word(chartWordIds.downloadPng), enabled: true, run: () => { void this.download('png'); } },
        ];
    }

    // What a selectable chart has beside the others (ADR-0935): Select points, for whoever has no Shift key, there being no box over circles without it too.
    #selectionCommands(select: string): readonly Command[] {
        return !this.#selectable ? [] : [
            { id: chartWordIds.select, label: this.#word(select), enabled: true, pressed: this.#selecting, run: () => { this.#selecting = !this.#selecting; this.#paint(); } },
            { id: chartWordIds.clearSelection, label: this.#word(chartWordIds.clearSelection), enabled: this.#selected.length > 0, run: () => { this.#select(noPoints); } },
        ];
    }

    #menuCommands(): readonly Command[] {
        return [
            ...(this.#pad === null ? [] : this.#pad.menu()),
            ...(!this.#isRanged ? [] : [{ id: chartWordIds.resetRange, label: this.#word(chartWordIds.resetRange), enabled: this.#range !== null, run: () => { this.#resetRange(); } }]),
            ...this.#selectionCommands(this.#selecting ? chartWordIds.stopSelecting : chartWordIds.select),
            { id: chartWordIds.table, label: this.#word(this.#tableOpen ? chartWordIds.hideTable : chartWordIds.table), enabled: true, run: () => { this.#toggleTable(); } },
            { id: chartWordIds.downloadCsv, label: this.#word(chartWordIds.menuDownloadCsv), enabled: !this.#thinnedAtSource, run: () => { void this.download('csv'); } },
            { id: chartWordIds.downloadSvg, label: this.#word(chartWordIds.menuDownloadSvg), enabled: true, run: () => { void this.download('svg'); } },
            { id: chartWordIds.downloadPng, label: this.#word(chartWordIds.menuDownloadPng), enabled: true, run: () => { void this.download('png'); } },
        ];
    }

    // ---- Painting ----

    get #name(): string {
        const title = this.#options.title;
        return title === undefined || title.trim() === '' ? this.#word(chartWordIds.chart) : title;
    }

    #paint(): void {
        const root = this.#root;
        // Only the chart's own properties, so a style the Consumer gave the element stays.
        root.style.setProperty('width', this.#declaredWidth === undefined ? '100%' : `${n(this.#width)}px`);
        this.#contain(this.#declaredWidth === undefined);
        root.style.setProperty('font-size', `${n(this.#fontSize)}px`);
        root.style.setProperty('--ex-chart-line-height', `${n(this.#lineHeight)}px`);
        setText(this.#notice, this.#word(chartWordIds.stylesheetNotice));
        const toolbarMount = this.#options.chrome?.toolbar;
        if (toolbarMount === undefined) {
            this.#paintToolbar();
            this.#paintFilters();
        } else {
            this.#placeToolbarSlot();
        }
        const wentBack = this.#paintTrail();
        this.#paintStage();
        this.#paintNavigator();
        // The plots take the keyboard from a name it went back by, and never the page's body.
        if (wentBack && this.#trailByKeys && this.#keyboardDropped()) {
            this.#reader.focus({ preventScroll: true });
        }
        this.#paintMenu();
        this.#paintNotes();
        this.#paintTable();
        // A Chrome's contents are mounted last: what the chart draws itself stands whatever they do.
        if (toolbarMount !== undefined) {
            this.#showToolbarSlot(toolbarMount);
        }
        this.#showMenuSlot();
        this.#shareReading();
    }

    #paintToolbar(): void {
        const toolbar = this.#toolbar;
        if (this.#toolbarSlot !== null) {
            this.#toolbarSlot.hide();
            this.#toolbarSlot.element.remove();
            this.#toolbarSlot = null;
        }
        if (toolbar.parentElement !== this.#root) {
            this.#stage.before(toolbar);
        }
        toolbar.setAttribute('aria-label', this.#name);
        // The buttons stand while the commands are the same ones: a chart that becomes selectable has two more.
        const ids = this.#toolbarCommands().map(c => c.id).join(' ');
        if (toolbar.getAttribute('data-ex-commands') !== ids) {
            // Draw puts its kinds beside itself (ADR-0942), and keeps the keyboard that pressed it.
            const active = this.#activeElement();
            const held = active !== null && toolbar.contains(active) ? this.#toolbarCommands().find(c => active.classList.contains(toolbarClass(c.id))) : undefined;
            toolbar.replaceChildren();
            toolbar.setAttribute('data-ex-commands', ids);
            // The periods first and the downloads last, each as one group.
            const [periods, downloads] = [toolbarGroup('ex-chart-periods'), toolbarGroup('ex-chart-downloads')];
            for (const command of this.#toolbarCommands()) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = `ex-chart-button ${toolbarClass(command.id)}`;
                (command.id.startsWith('exchart.download.') ? downloads : command.id.startsWith(periodCommand) ? periods : toolbar).append(button);
            }
            toolbar.append(downloads);
            if (periods.hasChildNodes()) {
                toolbar.prepend(periods);
            }
            if (held !== undefined && this.#keyboardDropped()) {
                toolbar.querySelector<HTMLElement>(`.${toolbarClass(held.id)}`)?.focus({ preventScroll: true });
            }
        }
        toolbar.querySelector('.ex-chart-downloads')?.setAttribute('aria-label', this.#word(chartWordIds.downloads));
        toolbar.querySelector('.ex-chart-periods')?.setAttribute('aria-label', this.#word(chartWordIds.periods));
        for (const command of this.#toolbarCommands()) {
            const button = found(toolbar.querySelector<HTMLButtonElement>(`.${toolbarClass(command.id)}`), `the ${command.id} button`);
            setText(button, command.label);
            button.disabled = !command.enabled;
            if (command.expanded !== undefined) {
                button.setAttribute('aria-expanded', command.expanded ? 'true' : 'false');
            } else if (command.pressed !== undefined) {
                button.setAttribute('aria-pressed', command.pressed ? 'true' : 'false');
            }
            if (command.title === undefined) {
                button.removeAttribute('title');
            } else {
                button.title = command.title;
            }
        }
    }

    // The toolbar a Chrome draws (ADR-0281, ADR-0390), in place of the built-in one.
    #placeToolbarSlot(): void {
        this.#toolbar.remove();
        this.#filters?.remove();
        this.#filters = null;
        let slot = this.#toolbarSlot;
        if (slot === null) {
            slot = new ChartSlot<ChartToolbarSlotContext>('toolbar', document.createElement('div'));
            slot.element.className = 'ex-chart-toolbar-slot';
            this.#toolbarSlot = slot;
        }
        if (slot.element.parentElement !== this.#root) {
            this.#stage.before(slot.element);
        }
    }

    // Its contents are mounted again only when what they are handed changed, so a pointer move draws nothing of them
    // (ADR-0252); the context is made only then.
    #showToolbarSlot(mount: NonNullable<ChartChrome['toolbar']>): void {
        const slot = this.#toolbarSlot;
        if (slot === null) {
            throw new Error('Internal: the toolbar slot is shown before it is placed.');
        }
        const commands = this.#toolbarCommands();
        const filters = this.#filtersView();
        const words = [chartWordIds.from, chartWordIds.to, chartWordIds.apply, chartWordIds.axis, chartWordIds.proportional, chartWordIds.categories,
            chartWordIds.downloads, chartWordIds.filters, chartWordIds.periods].map(id => this.#word(id));
        const key = JSON.stringify([this.#name, commandShape(commands), words, filters]);
        slot.show(mount, key, standing => Object.freeze({
            name: this.#name,
            commands: this.#slotCommands(commands, standing, false),
            ...(filters === undefined ? {} : { filters: this.#filtersContext(filters, standing) }),
            label: (id: string) => this.#word(id),
        }));
    }

    // What Chart Filters shows while it is open (ADR-0273): plain values, which tell whether its contents would be drawn
    // the same.
    #filtersView(): Omit<ChartFiltersSlotContext, 'apply' | 'setScale'> | undefined {
        if (!this.#filtersOpen) {
            return undefined;
        }
        const axis = this.#options.definition.axis;
        return {
            values: axis.values,
            labels: axis.values === 'labels' ? Object.freeze(axis.labels.map((_, i) => labelName(axis, i))) : Object.freeze([]),
            from: this.#fromText,
            to: this.#toText,
            hint: this.#rangeHint(axis),
            error: this.#filterError,
            ...(this.#scaleSwitchable ? { scale: this.#shownScale === 'categories' ? 'categories' as const : 'proportional' as const } : {}),
        };
    }

    // How a range's end is typed: a date with its time where the positions have one (ADR-0816).
    #rangeHint(axis: ChartAxis): string {
        return this.#word(axis.values === 'dates' ? (axis.clock === 'day' ? chartWordIds.dateHint : chartWordIds.momentHint)
            : axis.values === 'labels' ? chartWordIds.categoryHint : chartWordIds.numberHint);
    }

    // Chart Filters as a Chrome is handed it: what it shows, and what it answers through while its contents stand.
    #filtersContext(view: Omit<ChartFiltersSlotContext, 'apply' | 'setScale'>, standing: () => boolean): ChartFiltersSlotContext {
        return Object.freeze({
            ...view,
            apply: (from: string | null, to: string | null) => {
                if ((from !== null && typeof from !== 'string') || (to !== null && typeof to !== 'string')) {
                    throw new TypeError('Chart Filters applies the text typed for each end, or null for the axis\' own end.');
                }
                if (!standing()) {
                    return;
                }
                this.#fromText = from;
                this.#toText = to;
                this.#applyTypedRange();
            },
            setScale: (scale: AxisScale) => {
                if (standing()) {
                    this.#setScale(scale);
                }
            },
        });
    }

    // The commands as a Chrome invokes them, as the built-in controls run them: one not enabled runs nothing, and none
    // runs once the contents it was handed to no longer stand (spine rule 6); from the menu, the menu closes first.
    #slotCommands(commands: readonly Command[], standing: () => boolean, closesMenu: boolean): readonly ChartCommand[] {
        return Object.freeze(commands.map(command => Object.freeze({
            id: command.id,
            label: command.label,
            enabled: command.enabled,
            ...(command.expanded === undefined ? {} : { expanded: command.expanded }),
            ...(command.pressed === undefined ? {} : { pressed: command.pressed }),
            ...(command.title === undefined ? {} : { title: command.title }),
            invoke: () => {
                if (!standing() || !command.enabled) {
                    return;
                }
                if (closesMenu) {
                    this.#closeMenu();
                }
                command.run();
            },
        })));
    }

    #paintFilters(): void {
        if (!this.#filtersOpen || !this.#isRanged) {
            this.#filters?.remove();
            this.#filters = null;
            return;
        }
        const axis = this.#options.definition.axis;
        const hint = this.#rangeHint(axis);
        let filters = this.#filters;
        if (filters === null) {
            filters = document.createElement('div');
            filters.className = 'ex-chart-filters';
            filters.setAttribute('role', 'group');
            const field = (cls: string, value: string | null): HTMLLabelElement => {
                const label = document.createElement('label');
                label.className = 'ex-chart-filter';
                const span = document.createElement('span');
                const input = document.createElement('input');
                input.className = cls;
                input.type = 'text';
                input.value = fieldText(value);
                label.append(span, input);
                return label;
            };
            const apply = document.createElement('button');
            apply.type = 'button';
            apply.className = 'ex-chart-button ex-chart-apply';
            filters.append(field('ex-chart-from', this.#fromText), field('ex-chart-to', this.#toText), apply);
            this.#toolbar.after(filters);
            this.#filters = filters;
        }
        filters.setAttribute('aria-label', this.#word(chartWordIds.filters));
        for (const input of filters.querySelectorAll('input')) {
            input.placeholder = hint;
        }
        // The words are written on every paint, so a label changed while the panel is open reaches them.
        for (const [cls, id] of [['ex-chart-from', chartWordIds.from], ['ex-chart-to', chartWordIds.to]] as const) {
            const input = found(filters.querySelector(`.${cls}`), `the ${cls} field`);
            setText(found(input.previousElementSibling, `the ${cls} field's label`), this.#word(id));
        }
        setText(found(filters.querySelector('.ex-chart-apply'), 'the Apply button'), this.#word(chartWordIds.apply));
        const existing = filters.querySelector('.ex-chart-scale');
        let scaleField = existing === null ? null : existing.closest('label');
        if (this.#scaleSwitchable && scaleField === null) {
            scaleField = document.createElement('label');
            scaleField.className = 'ex-chart-filter';
            const span = document.createElement('span');
            const select = document.createElement('select');
            select.className = 'ex-chart-scale';
            for (const value of ['Proportional', 'Categories']) {
                const option = document.createElement('option');
                option.value = value;
                select.append(option);
            }
            scaleField.append(span, select);
            found(filters.querySelector('.ex-chart-apply'), 'the Apply button').after(scaleField);
        } else if (!this.#scaleSwitchable && scaleField !== null) {
            scaleField.remove();
            scaleField = null;
        }
        const select = scaleField === null ? null : scaleField.querySelector('select');
        if (select !== null) {
            setText(found(select.previousElementSibling, 'the Axis label'), this.#word(chartWordIds.axis));
            for (const option of select.options) {
                setText(option, this.#word(option.value === 'Categories' ? chartWordIds.categories : chartWordIds.proportional));
            }
            select.value = this.#shownScale === 'categories' ? 'Categories' : 'Proportional';
        }
        let error = filters.querySelector('.ex-chart-filter-error');
        if (this.#filterError === null) {
            error?.remove();
        } else {
            if (error === null) {
                error = document.createElement('span');
                error.className = 'ex-chart-filter-error';
                error.setAttribute('role', 'alert');
                filters.append(error);
            }
            setText(error, this.#filterError);
        }
    }

    #paintStage(): void {
        const scene = this.#scene;
        const stage = this.#stage;
        const width = this.#width;
        const height = this.#height;
        const isWaiting = this.#isWaiting;
        // Hidden, the plots lose the keyboard, which they are given again with their drawing.
        this.#hadKeyboard ||= isWaiting && this.#holdsKeyboard(stage);
        // Busy while what draws it is on the way, and not once that is known not to come, or an update could not be drawn.
        const lacking = [this.#built.definition, this.#options.definition].map(definition => this.#ownPartOf(definition));
        if (isWaiting && !lacking.some(part => part !== undefined && this.#failed.has(part))) {
            stage.setAttribute('aria-busy', 'true');
        } else {
            stage.removeAttribute('aria-busy');
        }
        if (this.#isUntold || isWaiting) {
            stage.style.cssText = `${this.#isUntold ? '' : `width:${n(width)}px;`}height:${n(height)}px;visibility:hidden`;
            return;
        }
        stage.style.cssText = `width:${n(width)}px;height:${n(height)}px`;
        const svg = this.#svg;
        svg.setAttribute('width', n(width));
        svg.setAttribute('height', n(height));
        setText(this.#title, this.#summaryNow);

        // The parts, each rewritten only when its markup changed, then the band and the guide over them.
        const lh = this.#lineHeight;
        const held = this.#heldEntry();
        const kept = new Map(this.#parts.map(p => [p.key, p]));
        const drawn = this.#drawn !== null && this.#drawn.built === this.#built
            ? this.#drawn : { built: this.#built, parts: drawingParts(scene, lh, this.#built.own) };
        this.#drawn = drawn;
        this.#current = this.#currentNow();
        // Over each panel's marks and under what is written on them, its chosen points (ADR-0935). The others are paler while any is chosen.
        const chosen = new Map(this.#chosenParts());
        const updated = new Map(this.#updatedParts());
        svg.classList.toggle('ex-chart-has-selection', this.#chosen.size > 0);
        // A row's colour gives way to grey where it is not chosen, a paler colour being another value (ADR-0949).
        svg.classList.toggle('ex-chart-of-rows', scene.profiles !== null);
        const over = this.#partsNow(drawn.parts).flatMap(part => {
            const [kind = '', ...names] = part.key.split(':');
            const name = names.join(':');
            const own = aboveMarks.has(kind) ? [chosen.get(name), updated.get(name)].filter(p => p !== undefined) : [];
            if (own.length > 0) {
                chosen.delete(name);
                updated.delete(name);
            }
            return [...own, part];
        });
        const parts = [...over.filter(part => !isAboveGuide(part)), this.#sketchesPart(), this.#bandPart(), this.#guidePart(), ...over.filter(isAboveGuide)].map(part => {
            const old = kept.get(part.key);
            kept.delete(part.key);
            if (old !== undefined && old.markup === part.markup) {
                return old;
            }
            old?.nodes.forEach(node => { node.remove(); });
            return { ...part, nodes: svgNodes(part.markup) };
        });
        for (const gone of kept.values()) {
            gone.nodes.forEach(node => { node.remove(); });
        }
        let cursor: ChildNode = this.#title;
        for (const part of parts) {
            for (const node of part.nodes) {
                if (cursor.nextSibling !== node) {
                    cursor.after(node);
                }
                cursor = node;
            }
        }
        this.#parts = parts;
        if (held !== null) {
            this.#handBack(held);
        }
        this.#paintFollowed();

        // A hit layer over each plot, and one over the strip, carrying its offsets, which the pointer's offsets are added to.
        // Where rows are lines across scales, a drag begins beside the first scale as it does beside another, so their layer covers every scale's text too.
        const beyond = this.#lineHeight / 2;
        const pressed = ({ plot }: PanelScene): Box => (scene.profiles?.as === 'lines' ? { x: 0, y: plot.y - beyond, width: this.#width, height: plot.height + (2 * beyond) } : plot);
        const layers = [...scene.panels.map((p, i) => [i, pressed(p)] as const), ...(scene.eventStrip === null ? [] : [[stripPanel, scene.eventStrip.box] as const])];
        const round = scene.round !== null || standsAlongNone(scene);
        const plots = [String(round), ...layers.map(([i, box]) => `${String(i)},${n(box.x)},${n(box.y)},${n(box.width)},${n(box.height)}`)].join(';');
        if (plots !== this.#hitPlots) {
            // Each stays the element it is wherever its plot goes: two fingers are on it while the plots move under them (ADR-0933).
            const old = this.#hits;
            this.#hits = new Map(layers.map(([i, box]) => {
                const hit = old.get(i) ?? document.createElement('div');
                hit.className = i === stripPanel ? 'ex-chart-hit ex-chart-hit-events' : round ? 'ex-chart-hit ex-chart-hit-round' : 'ex-chart-hit';
                hit.setAttribute('data-ex-panel', String(i));
                placeLayer(hit, box);
                return [i, hit];
            }));
            for (const [i, hit] of old) {
                if (!this.#hits.has(i)) {
                    hit.remove();
                }
            }
            let before: Element = this.#along ?? svg;
            for (const hit of this.#hits.values()) {
                if (before.nextElementSibling !== hit) {
                    before.after(hit);
                }
                before = hit;
            }
            this.#hitPlots = plots;
        }
        this.#paintAlong();
        // A finger draws the box whichever way it goes, so the page does not scroll from a plot while Select points is on.
        this.#hits.forEach(hit => { hit.classList.toggle('ex-chart-hit-selecting', (this.#selecting || this.#pad?.isDrawing === true) && !round && !hit.classList.contains('ex-chart-hit-events')); });
        this.#pad?.layElements();
        this.#paintReader();
        this.#paintTooltip();
        if (this.#hadKeyboard) {
            this.#hadKeyboard = false;
            if (this.#keyboardDropped()) {
                this.#reader.focus({ preventScroll: true });
            }
        }
    }

    // The legend entry that holds the keyboard, read before a paint rewrites any part.
    #heldEntry(): HeldEntry | null {
        const active = this.#activeElement();
        const element = active === null || !this.#svg.contains(active) ? null : active.closest('.ex-chart-legend-entry');
        if (element === null) {
            return null;
        }
        // Everything in the drawing past its title is a part's, and an entry stands in its legend's.
        const legend = defined(this.#parts.find(p => p.nodes.some(node => node.contains(element))), 'the legend an entry is drawn in');
        return { element, series: legendKey(element), legend: legend.key, index: legendEntries([legend]).indexOf(element) };
    }

    // A legend drawn again under the keyboard — its entry toggled, a series hidden by the Consumer, new data — hands
    // the keyboard to the entry for the same series, in whichever legend it now stands, so a keyboard user toggling
    // one series after another stays in the legend (ADR-0271's note of 2026-11-09). An entry gone with its series
    // hands it to the entry drawn in its place, as a closed Chart Dock tab hands it to the tab shown in its place, and
    // never to the page's body, where no key reaches the chart (ADR-0410's note of 2026-10-28). Only a keyboard the
    // paint dropped is handed back: one that a listener moved elsewhere as the entry left stays where it was put.
    #handBack(held: HeldEntry): void {
        if (held.element.isConnected || !this.#keyboardDropped()) {
            return;
        }
        const everywhere = legendEntries(this.#parts);
        const same = everywhere.find(e => legendKey(e) === held.series);
        const own = legendEntries(this.#parts.filter(p => p.key === held.legend));
        const instead = same ?? own[Math.min(held.index, own.length - 1)] ?? everywhere[0];
        // No legend entry is left anywhere in the chart, and nothing else in its drawing takes the keyboard.
        if (instead instanceof SVGElement) {
            instead.focus({ preventScroll: true });
        }
    }

    // One part drawn again where it stands, if it would not be drawn the same. Of a chart whose drawing is on the way none stands.
    #swapPart(fresh: DrawingPart): void {
        if (this.#isWaiting) {
            return;
        }
        const i = this.#parts.findIndex(p => p.key === fresh.key);
        const old = elementAt(this.#parts, i);
        if (old.markup === fresh.markup) {
            return;
        }
        const nodes = svgNodes(fresh.markup);
        const before = this.#parts.slice(0, i).flatMap(p => p.nodes).at(-1);
        old.nodes.forEach(node => { node.remove(); });
        if (before === undefined) {
            this.#title.after(...nodes);
        } else {
            before.after(...nodes);
        }
        this.#parts = this.#parts.with(i, { ...fresh, nodes });
    }

    // The user's Sketches (ADR-0942), over everything the chart draws itself and under the pointer's own marks.
    #sketchesPart(): DrawingPart {
        return { key: 'sketches', markup: this.#pad === null ? '' : this.#pad.markup() };
    }

    // What the user's hand changes of them, and nothing else.
    #redrawSketches(): void {
        this.#swapPart(this.#sketchesPart());
        this.#pad?.layElements();
        this.#paintTooltip();
    }

    // A press that is a Sketch's reads nothing out.
    #dropReading(): void {
        this.#clearPointer();
        this.#paintPointer();
    }

    // What the pointer changes: the band, the guide and the tooltip, and nothing else (ADR-0252).
    #paintPointer(): void {
        this.#current = this.#currentNow();
        this.#swapPart(this.#bandPart());
        this.#swapPart(this.#guidePart());
        this.#paintFollowed();
        this.#paintTooltip();
        this.#shareReading();
    }

    #paintTooltip(): void {
        const dismissed = this.#tooltipDismissedAt;
        if (dismissed !== null && (dismissed.index !== this.#pointerIndex || dismissed.panel !== this.#pointerPanel)) {
            this.#tooltipDismissedAt = null;
        }
        // What the pointer is over is not read out while it draws or moves a Sketch (ADR-0942).
        const reading = this.#tooltipDismissedAt === null && this.#pad?.isBusy !== true ? this.#reading : null;
        const box = this.#box;
        // The pointer is a hand where its click goes in.
        const opens = this.#heldBy === 'pointer' && this.#hint !== null;
        this.#hits.forEach(hit => { hit.classList.toggle('ex-chart-hit-opens', opens); });
        const markup = box !== null && box.at !== null && box.version === this.#version && this.#isThinned(box.panel)
            ? boxRefusalMarkup(this.#word(chartWordIds.boxThinned), box, this.#width, this.#lineHeight) : tooltipMarkup(reading, this.#current, this.#tooltipPlace(), this.#lineHeight,
            count => this.#word(count === 1 ? chartWordIds.oneMoreSeries : chartWordIds.moreSeries, String(count)),
            count => this.#word(count === 1 ? chartWordIds.oneMoreEvent : chartWordIds.moreEvents, String(count)), this.#hint);
        if (markup === this.#tooltipMarkup) {
            return;
        }
        this.#tooltipMarkup = markup;
        this.#tooltip?.remove();
        this.#tooltip = null;
        if (markup !== '') {
            const holder = document.createElement('div');
            holder.innerHTML = markup;
            const tooltip = found(holder.firstElementChild, 'the tooltip');
            this.#stage.append(tooltip);
            this.#tooltip = tooltip;
        }
        this.#hearEscape(this.#tooltip !== null);
    }

    // The tooltip shows under the pointer wherever the keyboard is, so its Escape is heard on the document, and only
    // while it stands (ADR-0583, CLAUDE.md's rule for a listener on the document).
    #hearEscape(on: boolean): void {
        if (on === (this.#stopEscape !== null)) {
            return;
        }
        if (!on) {
            this.#stopEscape?.();
            this.#stopEscape = null;
            return;
        }
        const handle = (event: KeyboardEvent): void => {
            if (event.key !== 'Escape' || this.#tooltip === null || this.#pointerIndex === null) {
                return;
            }
            this.#tooltipDismissedAt = { index: this.#pointerIndex, panel: this.#pointerPanel };
            this.#escaped = event;
            this.#paintTooltip();
        };
        const doc = this.#root.ownerDocument;
        doc.addEventListener('keydown', handle, true);
        this.#stopEscape = () => { doc.removeEventListener('keydown', handle, true); };
    }

    // Where the plots start and end together: down the chart, or across it where they stand side by side (ADR-0753).
    get #plotsStart(): number {
        const first = this.#scene.panels[0];
        return first === undefined ? 0 : this.#scene.down ? first.plot.x : first.plot.y;
    }

    get #plotsEnd(): number {
        const last = this.#scene.panels.at(-1);
        return last === undefined ? 0 : this.#scene.down ? last.plot.x + last.plot.width : last.plot.y + last.plot.height;
    }

    // Where the guide stands along the positions' axis.
    get #guideAt(): number | null {
        const i = this.#pointerIndex;
        if (i === null) {
            return null;
        }
        const strip = this.#pointedStrip;
        if (strip !== null) {
            return elementAt(strip.marks, i).x;
        }
        const circles = this.#scene.circles;
        if (this.#scene.round !== null) {
            return pointedAt(circles, elementAt(pointedSlices(circles), i))[0];
        }
        const { heatMap } = this.#scene;
        if (isOfPieces(this.#scene)) {
            return middleOfPiece(this.#scene, i).x;
        }
        if (heatMap !== null) {
            const { x, width } = elementAt(heatMap.columns, i % heatMap.columns.length);
            return x + width / 2;
        }
        return this.#scene.scatter ? this.#markAt(i).x : elementAt(this.#scene.positions, i)[1];
    }

    #guidePart(): DrawingPart {
        const i = this.#pointerIndex;
        const { round, circles, heatMap } = this.#scene;
        const { own } = this.#built;
        if (own !== undefined && this.#pointedStrip === null) {
            return { key: 'guide', markup: i === null ? '' : own.guide(this.#scene, i, this.#drawnAt) };
        }
        if (heatMap !== null) {
            return { key: 'guide', markup: i === null ? '' : cellGuideMarkup(heatMap, i) };
        }
        if (round !== null) {
            const at = i === null ? undefined : pointedSlices(circles)[i];
            const circle = at === undefined ? undefined : elementAt(circles, at.circle);
            return { key: 'guide', markup: circle === undefined || at === undefined || at.slice === null ? '' : sliceGuideMarkup(circle, elementAt(circle.slices, at.slice)) };
        }
        const scatter = this.#scene.scatter && i !== null && this.#pointedStrip === null;
        const start = scatter ? this.#markAt(i).y : this.#plotsStart;
        const end = scatter ? this.#markAt(i).y : this.#plotsEnd;
        const place = this.#crosshairPlace();
        // Under the guide, whose dots stand over the level line.
        const crosshair = place === null ? '' : crosshairMarkup(elementAt(this.#scene.panels, place.panel).plot, { x: this.#scene.scatter ? place.x : null, y: place.y },
            crosshairReadings(this.#options.definition, this.#scene, this.#metrics, place), this.#scene.down);
        return {
            key: 'guide',
            markup: crosshair + guideMarkup(this.#guideAt, start, end, this.#dots.map(d => ({ ...d, current: d.id === this.#current })), this.#lineHeight, this.#scene.down),
        };
    }

    // Where the Crosshair stands (ADR-0818): at the position read and the pointer's height, through what is read where that is a value, or nowhere.
    #crosshairPlace(): CrosshairPlace | null {
        const { definition } = this.#options;
        const scene = this.#scene;
        const i = this.#pointerIndex;
        if (!definition.axis.crosshair || this.#pointedStrip !== null) {
            return null;
        }
        const over = this.#heldBy === 'pointer' && !this.#pressed && this.#over !== null && this.#over.panel !== stripPanel ? this.#over : null;
        const seriesOf = (id: string): ChartSeries => defined(definition.series.find(s => s.id === id), `series "${id}"`);
        const sideOf = (id: string): AxisSide => seriesOf(id).axis;
        if (scene.scatter) {
            const mark = i === null || i >= scene.marks.length || this.#pressed ? undefined : scene.marks[i];
            if (mark !== undefined) {
                return { panel: mark.panel, x: mark.x, position: elementAt(seriesOf(mark.seriesId).points, mark.point).x, y: mark.y, read: sideOf(mark.seriesId) };
            }
            return over === null ? null : { panel: over.panel, x: over.x, position: null, y: over.y, read: null };
        }
        if (i === null) {
            return null;
        }
        const [position, x] = elementAt(scene.positions, i);
        const at = { panel: this.#pointerPanel, x, position };
        if (this.#held !== null && (this.#heldBy === 'keys' || this.#heldBy === 'tap')) {
            const id = this.#current ?? this.#held.place.series;
            const line = this.#reading?.lines.find(l => l.id === id);
            return line === undefined || line.y === null ? { ...at, y: null, read: null } : { ...at, y: line.y, read: sideOf(line.id) };
        }
        return { ...at, y: over === null ? null : this.#laid(over).y, read: null };
    }

    #bandPart(): DrawingPart {
        const scene = this.#scene;
        const box = this.#box;
        if (box !== null) {
            const held = box.version === this.#version && box.at !== null ? this.#boxOf(box, box.at) : null;
            return { key: 'band', markup: held === null ? '' : bandMarkup([held.left, held.right], held.top, held.foot, false) };
        }
        if (scene.tasks !== null) {
            const [q, d] = [this.#pressAt, this.#dragAt];
            const span = q === null || q.version !== this.#version || d === null || Math.abs(d.x - q.x) <= dragCell ? null : [q.x, d.x] as const;
            return { key: 'band', markup: bandMarkup(span, this.#plotsStart, this.#plotsEnd, false) };
        }
        if (scene.scatter) {
            const q = this.#pressAt;
            const d = this.#dragAt;
            const span = scene.profiles === null && q !== null && q.version === this.#version && d !== null ? [q.x, d.x] as const : null;
            const top = q !== null && d !== null ? Math.min(q.y, d.y) : this.#plotsStart;
            const bottom = q !== null && d !== null ? Math.max(q.y, d.y) : this.#plotsEnd;
            return { key: 'band', markup: bandMarkup(span, top, bottom, false) };
        }
        const p = this.#press;
        const i = p !== null && this.#pressedTo !== null && this.#isStill(p, this.#pressedTo) ? p.index : this.#pointerIndex;
        const { heatMap } = scene;
        if (heatMap !== null) {
            const { columns } = heatMap;
            const held = p === null || p.version !== this.#version || i === null || i % columns.length === p.index % columns.length ? null
                : [p.index, i].map(index => elementAt(columns, index % columns.length));
            const ends = held === null ? null : [Math.min(...held.map(c => c.x)), Math.max(...held.map(c => c.x + c.width))] as const;
            return { key: 'band', markup: bandMarkup(ends, this.#plotsStart, this.#plotsEnd, false) };
        }
        const pressed = scene.round === null && !isOfPieces(scene) && p !== null && p.version === this.#version && i !== null && i !== p.index
            ? [elementAt(scene.positions, p.index)[1], elementAt(scene.positions, i)[1]] as const : null;
        const span = pressed === null ? null : this.#overBins(Math.min(...pressed), Math.max(...pressed));
        return { key: 'band', markup: bandMarkup(span, this.#plotsStart, this.#plotsEnd, scene.down) };
    }

    // A drag from bin to bin covers what it narrows to: the bins whole, as far as the plot shows them (ADR-0903).
    #overBins(from: number, to: number): readonly [from: number, to: number] {
        const scene = this.#scene;
        const { binWidth } = this.#options.definition.axis;
        if (binWidth === undefined) {
            return [from, to];
        }
        const { plot } = elementAt(scene.panels, 0);
        const [start, length] = scene.down ? [plot.y, plot.height] : [plot.x, plot.width];
        const half = binWidth / Math.abs(positionAt(scene, 1) - positionAt(scene, 0)) / 2;
        return [Math.max(start, from - half), Math.min(start + length, to + half)];
    }

    #tooltipPlace(): TooltipPlace {
        const x = this.#guideAt;
        if (this.#scene.down) {
            return this.#tooltipBeside(x);
        }
        const half = this.#lineHeight / 2;
        if (this.#scene.round !== null && x !== null && this.#pointerIndex !== null) {
            // Off the slice and away from its circle, so the others are not covered, where that side has the width of a tooltip; and up or down to where
            // there is more room (ADR-0902).
            const at = elementAt(pointedSlices(this.#scene.circles), this.#pointerIndex);
            const y = pointedAt(this.#scene.circles, at)[1];
            const away = x < elementAt(this.#scene.circles, at.circle).x;
            const flip = (away ? x : this.#width - x) < tooltipRoom * this.#lineHeight ? x > this.#width / 2 : away;
            const above = y > this.#height / 2;
            return { width: this.#width, left: flip ? x - half : x + half, top: above ? y - half : y + half, flip, above };
        }
        const flip = x !== null && x > this.#width / 2;
        const { heatMap, profiles } = this.#scene;
        if (isOfPieces(this.#scene) && this.#pointedStrip === null && this.#pointerIndex !== null) {
            return this.#tooltipOfPiece(this.#pointerIndex);
        }
        if (profiles !== null && this.#pointerIndex !== null) {
            return this.#tooltipOfRow(profiles, this.#pointerIndex);
        }
        if (heatMap !== null && x !== null && this.#pointerIndex !== null) {
            // Under its cell, or over it in the lower half, so that its row stays in view (ADR-0906).
            const { y, height } = elementAt(heatMap.rows, Math.floor(this.#pointerIndex / heatMap.columns.length));
            const above = y + height / 2 > this.#height / 2;
            return { width: this.#width, left: flip ? x - half : x + half, top: above ? y - half / 2 : y + height + half / 2, flip, above };
        }
        return {
            width: this.#width,
            left: x === null ? 0 : flip ? x - half : x + half,
            top: this.#pointerIndex === null ? 0 : this.#pointedStrip !== null ? this.#plotsStart : elementAt(this.#scene.panels, this.#pointerPanel).plot.y,
            flip,
            above: false,
        };
    }

    // Beside the pointer, clear of it, or by the middle of the part or the flow where a key reads it (ADR-0950, ADR-0951): to where there is more room.
    #tooltipOfPiece(index: number): TooltipPlace {
        const half = this.#lineHeight / 2;
        const over = this.#heldBy === 'pointer' ? this.#over : this.#heldBy === 'tap' ? this.#pressedTo : null;
        const { x, y } = over ?? middleOfPiece(this.#scene, index);
        const [flip, above] = [x > this.#width / 2, y > this.#height / 2];
        return { width: this.#width, left: flip ? x - half : x + half, top: above ? y - half : y + half, flip, above };
    }

    // Beside the row where it is read (ADR-0949): at its dot, or on the scale nearest the pointer that it has a value on; up or down to where there is more room.
    #tooltipOfRow(profiles: PlacedProfiles, index: number): TooltipPlace {
        const half = this.#lineHeight / 2;
        const mark = this.#markAt(index);
        const over = this.#heldBy === 'pointer' ? this.#over : this.#heldBy === 'tap' ? this.#pressedTo : null;
        const stands = profiles.as === 'matrix' || over === null ? []
            : elementAt(profiles.lines, index).heights.flatMap((y, i) => (y === null ? [] : [{ x: elementAt(profiles.placed, i).at, y }]));
        const { x, y } = stands.length === 0 || over === null ? mark : firstBy(stands, at => Math.abs(at.x - over.x), (a, b) => a < b);
        const [flip, above] = [x > this.#width / 2, y > this.#height / 2];
        return { width: this.#width, left: flip ? x - half : x + half, top: above ? y - half : y + half, flip, above };
    }

    // Where the bars lie, the tooltip opens under its position's bars, or over them where the lines it holds would pass
    // the plots' foot and there is more room above (ADR-0753). It is never measured: a line of it is a line of text.
    #tooltipBeside(at: number | null): TooltipPlace {
        const index = this.#pointerIndex;
        if (at === null || index === null || this.#reading === null) {
            return { width: this.#width, left: 0, top: 0, flip: false, above: false };
        }
        const scene = this.#scene;
        const { plot, series } = elementAt(scene.panels, this.#pointerPanel);
        const position = elementAt(scene.positions, index)[0];
        const bars = series.flatMap(p => [...p.bars.filter(b => b.from <= position && position <= b.to), ...standingIn(p).filter(b => b.position === position)]);
        const half = this.#lineHeight / 2;
        const reach = Math.max(half, ...bars.map(b => Math.abs(b.x - at) + b.halfWidth)) + half / 2;
        const { lines, more, totals } = this.#reading;
        const height = (2 + lines.reduce((sum, l) => sum + linesTaken(l), 0) + totals.length + (more > 0 ? 1 : 0) + (this.#hint === null ? 0 : 1)) * this.#lineHeight;
        const foot = plot.y + plot.height;
        const above = at + reach + height > foot && at - plot.y > foot - at;
        const flip = plot.x + plot.width / 2 > this.#width * 2 / 3;
        return { width: this.#width, left: flip ? plot.x + plot.width - half : plot.x + half, top: above ? at - reach : at + reach, flip, above };
    }

    #paintMenu(): void {
        const at = this.#menu;
        const commands = this.#menuCommands();
        // An open menu is kept while it would be drawn the same, so a paint behind it never takes its focus. A Chrome's
        // frame is kept while it stands where it was asked for: its contents are mounted again in it (#showMenuSlot).
        const mount = this.#options.chrome?.menu;
        const shape = at === null ? null : JSON.stringify(mount === undefined ? [at, this.#name, commandShape(commands)] : [at, 'slot']);
        if (shape === this.#menuShape) {
            return;
        }
        this.#menuShape = shape;
        this.#menuSlot?.hide();
        this.#menuSlot = null;
        this.#menuParts.forEach(part => { part.remove(); });
        this.#menuParts = [];
        if (at === null) {
            return;
        }
        // The menu's frame is ExChart's (ADR-0281): it opens where it was asked for, and a click anywhere else,
        // Escape or a chosen command closes it.
        const backdrop = document.createElement('div');
        backdrop.className = 'ex-chart-menu-backdrop';
        const menu = document.createElement('div');
        menu.className = 'ex-chart-menu';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', this.#name);
        menu.tabIndex = -1;
        menu.style.cssText = `left:${n(at.x)}px;top:${n(at.y)}px`;
        if (mount !== undefined) {
            // A Chrome draws the items inside ExChart's frame: the frame is the slot.
            this.#stage.after(backdrop, menu);
            this.#menuParts = [backdrop, menu];
            this.#menuSlot = new ChartSlot<ChartMenuSlotContext>('menu', menu);
            return;
        }
        for (const command of commands) {
            const item = document.createElement('button');
            item.type = 'button';
            item.setAttribute('role', 'menuitem');
            item.className = 'ex-chart-menu-item';
            item.setAttribute('data-ex-command', command.id);
            item.disabled = !command.enabled;
            item.textContent = command.label;
            menu.append(item);
        }
        this.#stage.after(backdrop, menu);
        this.#menuParts = [backdrop, menu];
    }

    // The menu's contents a Chrome draws, mounted again in the frame only when what they are handed changed.
    #showMenuSlot(): void {
        const slot = this.#menuSlot;
        const mount = this.#options.chrome?.menu;
        if (slot === null || mount === undefined) {
            return;
        }
        const commands = this.#menuCommands();
        slot.show(mount, JSON.stringify([this.#name, commandShape(commands)]), standing => Object.freeze({
            name: this.#name,
            commands: this.#slotCommands(commands, standing, true),
            close: () => {
                if (standing()) {
                    this.#closeMenu();
                }
            },
        }));
    }

    #paintNotes(): void {
        const notes = this.#notesNow;
        if (alike(notes, this.#notesShown)) {
            return;
        }
        this.#notesShown = notes;
        this.#notes?.remove();
        this.#notes = null;
        if (notes.length === 0) {
            return;
        }
        const list = document.createElement('ul');
        list.className = 'ex-chart-notes';
        for (const note of notes) {
            const item = document.createElement('li');
            item.textContent = note;
            list.append(item);
        }
        (this.#navigator?.element ?? this.#menuParts.at(-1) ?? this.#stage).after(list);
        this.#notes = list;
    }

    #paintTable(): void {
        // Nothing stands for a table until what reads it has come (ADR-1024).
        const tables = !this.#tableOpen || this.#thinnedAtSource || this.#isWaiting ? undefined : savers.held;
        this.#table = tables === undefined ? null : this.#table ?? tables.chartTable(this.#options.definition, this.#metrics, this.#view);
        const shown: ChartTable | 'notice' | null = this.#tableOpen && this.#thinnedAtSource ? 'notice' : this.#table;
        const titled = this.#titled(': ');
        const caption = titled === undefined || titled.trim() === '' ? this.#word(chartWordIds.chartData) : titled;
        // The notice's words matter only while it is shown: a table's cells are not walked for text they never hold.
        const notice = shown === 'notice' ? this.#word(chartWordIds.thinnedAtSource) : '';
        const block = this.#tableBlock;
        if (shown === this.#tableShown && caption === this.#tableCaption && notice === this.#tableNotice) {
            return;
        }
        const wasTable = this.#tableShown !== null && this.#tableShown !== 'notice';
        this.#tableShown = shown;
        this.#tableCaption = caption;
        this.#tableNotice = notice;
        // While the table stays open the block stands, and only the text that changed is rewritten, so the
        // keyboard and the scroll position stay where the reader left them (ADR-0275's note of 2026-11-09).
        if (block !== null && shown === 'notice' && !wasTable) {
            setText(block, notice);
            return;
        }
        if (block !== null && tables !== undefined && shown !== null && shown !== 'notice' && wasTable) {
            tables.drawTable(block, tableContent(shown, caption));
            return;
        }
        const held = block !== null && this.#holdsKeyboard(block);
        block?.remove();
        this.#tableBlock = null;
        // Only the toggle and the menu's command close the table, and each holds the keyboard as it does.
        if (shown === null) {
            return;
        }
        if (shown === 'notice' || tables === undefined) {
            const p = this.#root.ownerDocument.createElement('p');
            p.className = 'ex-chart-table-notice';
            p.setAttribute('role', 'note');
            p.textContent = notice;
            this.#tableBlock = p;
        } else {
            const wrap = tables.tableBlock(this.#root.ownerDocument);
            tables.drawTable(wrap, tableContent(shown, caption));
            this.#tableBlock = wrap;
        }
        this.#root.append(this.#tableBlock);
        if (held) {
            this.#handTableBack(this.#tableBlock);
        }
    }

    // The element that holds the keyboard, read in the root's own document or shadow root.
    #activeElement(): Element | null {
        const doc = this.#root.ownerDocument;
        const scope = this.#root.getRootNode();
        return scope === doc ? doc.activeElement : scope instanceof ShadowRoot ? scope.activeElement : null;
    }

    // Whether the keyboard is inside `element`.
    #holdsKeyboard(element: Element): boolean {
        const active = this.#activeElement();
        return active !== null && element.contains(active);
    }

    // Whether a paint dropped the keyboard: it is on the page's body, nowhere in the root's shadow root, or still on
    // an element that has left the page. One a listener moved elsewhere is not dropped.
    #keyboardDropped(): boolean {
        const active = this.#activeElement();
        return active === null || active === this.#root.ownerDocument.body || !active.isConnected;
    }

    // The table's block replaced under the keyboard — the table turned into the notice that the chart was thinned
    // at its source, or back — hands the keyboard to the block drawn in its place, never to the page's body,
    // where no key reaches the chart (ADR-0275's note of 2026-11-09, as ADR-0271's of the same day does for the
    // legend). Only a keyboard the replacement dropped is handed back.
    #handTableBack(block: HTMLElement): void {
        if (!this.#keyboardDropped()) {
            return;
        }
        // The notice is no control; it takes the keyboard only as the place a reader was reading.
        if (block.classList.contains('ex-chart-table-notice')) {
            block.tabIndex = -1;
        }
        block.focus({ preventScroll: true });
        // A table too short to scroll is no scroller the browser lets the keyboard into: the button that shows it
        // takes the keyboard, where the built-in toolbar draws one.
        if (this.#keyboardDropped()) {
            this.#toolbar.querySelector<HTMLElement>('.ex-chart-table-toggle')?.focus({ preventScroll: true });
        }
    }
}

// What the chart's table shows, as cells: the axis' column and a column per series, a row per position.
function tableContent(table: ChartTable, caption: string): TableContent {
    return {
        caption,
        head: table.header.map(text => ({ tag: 'th', text, scope: 'col' })),
        rows: table.rows.map(row => row.map((text, c) => (c === 0 ? { tag: 'th', text, scope: 'row' } : { tag: 'td', text }))),
    };
}

/** Buttons of the built-in toolbar that belong together. */
function toolbarGroup(kind: string): HTMLSpanElement {
    const group = document.createElement('span');
    group.className = kind;
    group.setAttribute('role', 'group');
    return group;
}

/** The class the built-in toolbar's button for a command carries, which the DOM contract and layer 3 name. */
function toolbarClass(id: string): string {
    if (id.startsWith(periodCommand)) {
        return `ex-chart-period-${id.slice(periodCommand.length)}`;
    }
    if (id === chartWordIds.draw || id.startsWith(`${chartWordIds.draw}.`)) {
        return `ex-chart-${id.slice('exchart.'.length).replaceAll('.', '-')}`;
    }
    switch (id) {
        case chartWordIds.filters: return 'ex-chart-filters-toggle';
        case chartWordIds.resetRange: return 'ex-chart-reset';
        case chartWordIds.select: return 'ex-chart-select';
        case chartWordIds.clearSelection: return 'ex-chart-clear-selection';
        case chartWordIds.table: return 'ex-chart-table-toggle';
        case chartWordIds.downloadCsv: return 'ex-chart-download-csv';
        case chartWordIds.downloadSvg: return 'ex-chart-download-svg';
        case chartWordIds.downloadPng: return 'ex-chart-download-png';
        default: throw new Error(`Internal: the toolbar has no button for ${id}.`);
    }
}

// What a command shows, for telling whether a Chrome's part would be drawn the same (JSON writes an absent one as null).
const commandShape = (commands: readonly Command[]): unknown[] =>
    commands.map(c => [c.id, c.label, c.enabled, c.expanded, c.pressed, c.title]);

// Whether `element` stands in a Chrome's slot, whose contents answer through their context (ADR-0390).
const inSlot = (element: Element): boolean => element.closest('[data-ex-chart-slot]') !== null;

// A legend entry's key (ADR-0257): the series it stands for.
const legendKey = (entry: Element): string => found(entry.getAttribute('data-series'), 'a legend entry\'s key');

// The legend entries drawn in `parts`, in the order Tab reaches them.
const legendEntries = (parts: readonly { readonly nodes: readonly ChildNode[] }[]): Element[] =>
    parts.flatMap(p => p.nodes).flatMap(node => (node instanceof Element ? [...node.querySelectorAll('.ex-chart-legend-entry')] : []));

/** The value, which the chart knows is there: `null` throws, naming what was missing. */
function found<T>(value: T | null, what: string): T {
    if (value === null) {
        throw new Error(`Internal: ${what} is missing.`);
    }
    return value;
}

// A field's text: an end not typed is an empty field.
const fieldText = (text: string | null): string => (text === null ? '' : text);

