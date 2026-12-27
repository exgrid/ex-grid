// The parts of a chart's drawing as SVG markup (ADR-0252): a panel's axes, each series, a panel's legend,
// the keys of colours and sizes, the pointer's guide and a drag's band, and the tooltip. Each part is
// written from the immutable piece of the scene it draws, so the element that holds it is rewritten only
// when its markup changed, and a move of the pointer rewrites the tooltip and the guide and nothing else.
// The same writers draw a saved file (ADR-0282), so a file cannot drift from the screen.
import { standsBeside, type BarRole } from '../bars';
import type { AxisReading } from '../crosshair';
import type { Box } from '../metrics';
import { eventRadius, eventTextWidth, ringRadius, type EventStrip } from '../event-marks';
import type { PlacedLabel } from '../point-labels';
import type { ChartReading, ReadingCell } from '../reading';
import type { ColourKey, SizeKey } from '../point-scales';
import type { PlacedGroup } from '../axis-groups';
import { isInkTurned, type HeatKey, type PlacedHeatMap } from '../heat-map';
import type { PlacedProfiles } from '../profiles';
import type { PlacedCircle, PlacedSlice } from '../round';
import { beyondRadius, dotRadius, endRadius, yOf, type ChangeKeyEntry, type ChartScene, type HorizontalTick, type LegendEntry, type PanelScene, type PlacedBrick, type PlacedTotal, type SeriesPiece, type VerticalAxis } from '../scene';
import type { DrawnWhisker } from '../series-drawing';
import type { PlacedTasks } from '../task-layout';
import type { SeriesKind, ReferenceTone, SeriesLook } from '../model';
import { elementAt } from '../must';
import { arcOutline } from './arcs';
import { flowLabelsMarkup, flowNodesMarkup, flowsMarkup } from './flow-drawing';
import { nodeEdgesMarkup, nodeLabelsMarkup, nodesMarkup } from './node-drawing';
import { partLabelsMarkup, partsMarkup } from './part-drawing';
import { linesMarkup, scaleLabelsMarkup, scalesMarkup } from './profile-drawing';
import { gaugeLabelsMarkup, gaugeMarkup, gaugeTracksMarkup } from './gauge-drawing';
import { mapDiscsMarkup, mapGroundMarkup, mapLabelsMarkup, mapRegionsMarkup } from './map-drawing';
import { polarLabelsMarkup, polarMarkup, polarRingsMarkup } from './polar-drawing';
import { stageLabelsMarkup, stagesMarkup } from './stage-drawing';
import { taskGridMarkup, taskGroupsMarkup, taskLabelsMarkup, taskLinksMarkup, taskNamesMarkup, tasksMarkup } from './task-drawing';
import { element, escapeText, lookClasses, markerPath, n } from './svg-markup';

/** One part of the drawing: the key it is kept by between drawings, and its markup. */
export interface DrawingPart {
    readonly key: string;
    readonly markup: string;
}

// Writes a place by its position and its value as a point of a path: down the chart and across it where the positions
// run down (ADR-0753).
type Place = (position: number, value: number) => string;
const across: Place = (position, value) => `${n(position)},${n(value)}`;
const lying: Place = (position, value) => `${n(value)},${n(position)}`;

/** A panel's plot frame, grid lines, zero line, break mark and vertical axes; under the last panel, the horizontal axis. */
export function axesMarkup(panel: PanelScene, xTicks: readonly HorizontalTick[], xGroups: readonly PlacedGroup[], last: boolean, lineHeight: number, angle: number): string {
    const p = panel.plot;
    const right = p.x + p.width;
    const bottom = p.y + p.height;
    let out = element('rect', [['class', 'ex-chart-plot'], ['x', n(p.x)], ['y', n(p.y)], ['width', n(p.width)], ['height', n(p.height)]]);
    // Vertical grid lines at the horizontal axis' ticks, in every panel, so a date can be followed down.
    for (const [, x] of xTicks) {
        out += element('line', [['class', 'ex-chart-grid'], ['x1', n(x)], ['x2', n(x)], ['y1', n(p.y)], ['y2', n(bottom)]]);
    }
    if (panel.left !== null) {
        out += vertical(panel.left, p.x - lineHeight / 4, 'end', p, lineHeight);
    }
    if (panel.right !== null) {
        out += vertical(panel.right, right + lineHeight / 4, 'start', p, lineHeight);
    }
    if (panel.zeroY !== null) {
        out += element('line', [['class', 'ex-chart-zero'], ['x1', n(p.x)], ['x2', n(right)], ['y1', n(panel.zeroY)], ['y2', n(panel.zeroY)]]);
    }
    return element('g', [['class', 'ex-chart-axes']], out + (last ? underMarkup(p, xTicks, xGroups, lineHeight, angle) : ''));
}

// What stands under the plot: the labels of the axis across, and the groups or the days under them.
/** What is written under the plots: the ticks' labels and the groups the names stand in. */
export function underMarkup(p: Box, xTicks: readonly HorizontalTick[], xGroups: readonly PlacedGroup[], lineHeight: number, angle: number): string {
    const bottom = p.y + p.height;
    let out = '';
    // A slanted name ends under its bar, half a line below the plot, and is centred on the line it is turned about.
    const y = bottom + (angle === 0 ? lineHeight : lineHeight / 2);
    for (const [, x, label] of xTicks) {
        if (label === null) {
            continue;
        }
        const attributes: (readonly [string, string])[] = [
            ['class', 'ex-chart-tick ex-chart-tick-x'], ['x', n(x)], ['y', n(y)], ['text-anchor', angle === 0 ? 'middle' : 'end'],
        ];
        if (angle !== 0) {
            attributes.push(['dy', '0.35em'], ['transform', `rotate(${String(-angle)} ${n(x)} ${n(y)})`]);
        }
        out += element('text', attributes, escapeText(label));
    }
    out += groupsMarkup(xGroups, across, bottom, 1, lineHeight,
        ({ start, end, label }, line) => tickLabel('ex-chart-tick ex-chart-tick-group', (start + end) / 2, line + lineHeight, 'middle', label));
    return out;
}

// The groups the names stand in (ADR-0755): a line as long as each group's positions, a little apart from its neighbour's,
// and its name. A line stands `away` from `edge`, the way `outward` goes: down from the foot, or left from the side.
function groupsMarkup(groups: readonly PlacedGroup[], at: Place, edge: number, outward: 1 | -1, lineHeight: number,
    name: (group: PlacedGroup, line: number) => string): string {
    const lines = groups.map(({ start, end, away }) => {
        const apart = Math.min(lineHeight / 4, (end - start) / 4);
        const line = edge + outward * away;
        return `M${at(start + apart, line)}L${at(end - apart, line)}`;
    }).join('');
    return path('ex-chart-group-lines', lines) + groups.map(group => name(group, edge + outward * group.away)).join('');
}

const straight = (cls: string, x1: number, y1: number, x2: number, y2: number): string =>
    element('line', [['class', cls], ['x1', n(x1)], ['x2', n(x2)], ['y1', n(y1)], ['y2', n(y2)]]);

// A label at a tick; a tick with none, or one whose label does not fit, writes nothing.
const tickLabel = (cls: string, x: number, y: number, anchor: string, text: string | null, more: readonly (readonly [string, string])[] = []): string =>
    (text === null || text === '' ? '' : element('text', [['class', cls], ['x', n(x)], ['y', n(y)], ...more, ['text-anchor', anchor]], escapeText(text)));

/**
 * A panel's plot frame, grid lines, zero line and axes where the positions run down (ADR-0753): the values' axes along its
 * foot and its head, and beside the first panel the positions' names.
 */
export function lyingAxesMarkup(panel: PanelScene, ticks: readonly HorizontalTick[], groups: readonly PlacedGroup[], first: boolean, lineHeight: number): string {
    const p = panel.plot;
    const right = p.x + p.width;
    const foot = p.y + p.height;
    let out = element('rect', [['class', 'ex-chart-plot'], ['x', n(p.x)], ['y', n(p.y)], ['width', n(p.width)], ['height', n(p.height)]]);
    for (const [, y] of ticks) {
        out += straight('ex-chart-grid', p.x, y, right, y);
    }
    for (const axis of [panel.left, panel.right]) {
        if (axis === null) {
            continue;
        }
        const atFoot = axis.side === 'left';
        for (const [, x, text] of axis.ticks) {
            out += (atFoot ? straight('ex-chart-grid', x, p.y, x, foot) : '')
                + tickLabel('ex-chart-tick', x, atFoot ? foot + lineHeight : p.y - lineHeight / 2, 'middle', text);
        }
        if (axis.broken) {
            // The axis does not reach zero (ADR-0253): a break mark where it starts says so.
            const edge = atFoot ? foot : p.y;
            const s = lineHeight / 4;
            out += element('path', [['class', 'ex-chart-break'],
                ['d', `M${n(p.x + s * 0.5)},${n(edge + s)}l${n(s)},${n(-2 * s)}M${n(p.x + s * 1.5)},${n(edge + s)}l${n(s)},${n(-2 * s)}`]]);
        }
    }
    if (panel.zeroY !== null) {
        out += straight('ex-chart-zero', panel.zeroY, p.y, panel.zeroY, foot);
    }
    if (first) {
        for (const [, y, text] of ticks) {
            out += tickLabel('ex-chart-tick ex-chart-tick-x', p.x - lineHeight / 2, y, 'end', text, [['dy', '0.35em']]);
        }
        out += groupsMarkup(groups, lying, p.x, -1, lineHeight,
            ({ start, end, label }, x) => tickLabel('ex-chart-tick ex-chart-tick-group', x - lineHeight / 4, (start + end) / 2, 'end', label, [['dy', '0.35em']]));
    }
    return element('g', [['class', 'ex-chart-axes']], out);
}

function vertical(axis: VerticalAxis, x: number, anchor: string, p: Box, lineHeight: number): string {
    let out = '';
    for (const [, y, label] of axis.ticks) {
        if (axis.side === 'left') {
            out += element('line', [['class', 'ex-chart-grid'], ['x1', n(p.x)], ['x2', n(p.x + p.width)], ['y1', n(y)], ['y2', n(y)]]);
        }
        out += element('text', [['class', 'ex-chart-tick'], ['x', n(x)], ['y', n(y)], ['dy', '0.35em'], ['text-anchor', anchor]], escapeText(label));
    }
    if (axis.broken) {
        // The axis does not reach zero (ADR-0253): a break mark at its foot says so.
        const edge = axis.side === 'left' ? p.x : p.x + p.width;
        const s = lineHeight / 4;
        const foot = p.y + p.height;
        out += element('path', [['class', 'ex-chart-break'],
            ['d', `M${n(edge - s)},${n(foot - s * 1.5)}l${n(2 * s)},${n(-s)}M${n(edge - s)},${n(foot - s * 0.5)}l${n(2 * s)},${n(-s)}`]]);
    }
    return out;
}

const path = (cls: string, d: string): string => (d === '' ? '' : element('path', [['class', cls], ['d', d]]));

/** A rectangle's outline between two corners. */
export const rect = (x0: number, y0: number, x1: number, y1: number): string =>
    `M${n(x0)},${n(Math.min(y0, y1))}H${n(x1)}V${n(Math.max(y0, y1))}H${n(x0)}Z`;

const vLine = (x: number, y0: number, y1: number): string => `M${n(x)},${n(y0)}V${n(y1)}`;

/**
 * What a panel's axis leaves out, drawn as a band of the background with torn edges over all that passes through it, the plot's own frame included (ADR-0945):
 * across the plot, or down it where the values lie. Its points grow with the plot's width and not with the chart's.
 */
export function breaksMarkup(panel: PanelScene, lineHeight: number): string {
    const p = panel.plot;
    const [bands, edges] = [[] as string[], [] as string[]];
    for (const axis of [panel.left, panel.right]) {
        if (axis === null) {
            continue;
        }
        const past = lineHeight / 5;
        const [start, length] = [(axis.lies ? p.y : p.x) - past, (axis.lies ? p.height : p.width) + 2 * past];
        const teeth = Math.max(2, Math.round(length / (lineHeight * 0.4)));
        const at: Place = axis.lies ? lying : across;
        for (const { from, to } of axis.leftOut) {
            const [near, far] = [yOf(axis, from, p), yOf(axis, to, p)];
            // Both edges inside the gap, one running beside the other, so that no value beside it is covered.
            const depth = (far - near) / 4;
            const edge = (level: number): string[] => Array.from({ length: teeth + 1 }, (_, i) => at(start + length * i / teeth, level + (i % 2 === 0 ? 0 : depth)));
            const [one, other] = [edge(near), edge(far - depth)];
            bands.push(`M${one.join('L')}L${other.toReversed().join('L')}Z`);
            edges.push(`M${one.join('L')}M${other.join('L')}`);
        }
    }
    return path('ex-chart-left-out', bands.join('')) + path('ex-chart-left-out-edge', edges.join(''));
}

// The class each bar is filled by: a rise hollow, a fall half filled, and every other solid (ADR-0751).
const riseClass = 'ex-chart-bars ex-chart-bars-rise';
const fallClass = 'ex-chart-bars ex-chart-bars-fall';
const barFills: readonly (readonly [cls: string, roles: readonly BarRole[]])[] = [
    ['ex-chart-bars', ['amount', 'total', 'unchanged']],
    [riseClass, ['rise']],
    [fallClass, ['fall']],
];

const polylines = (lines: SeriesPiece['lines'], at: Place): string =>
    lines.map(line => line.map((point, i) => `${i === 0 ? 'M' : 'L'}${at(point.x, point.y)}`).join('')).join('');

/** One series: its lines as one path and its forecast's as another, its markers as two (filled and open), its extrapolated ranges. Its node count does not grow with its points (CH-3). */
export function seriesMarkup(piece: SeriesPiece, plot: Box, lineHeight: number, down: boolean): string {
    const at = down ? lying : across;
    let out = '';
    for (const [from, to] of piece.extrapolated) {
        out += down
            ? element('rect', [['class', 'ex-chart-extrapolated'], ['x', n(plot.x)], ['y', n(Math.min(from, to))], ['width', n(plot.width)], ['height', n(Math.abs(to - from))]])
            : element('rect', [['class', 'ex-chart-extrapolated'], ['x', n(from)], ['y', n(plot.y)], ['width', n(Math.max(0, to - from))], ['height', n(plot.height)]]);
    }
    if (piece.edges.length > 0) {
        // A node's edges, under its markers (ADR-0321).
        out += element('path', [['class', 'ex-chart-edges'], ['d', piece.edges.map(e => `M${n(e.x1)},${n(e.y1)}L${n(e.x2)},${n(e.y2)}`).join('')]]);
    }
    if (piece.bars.length > 0) {
        // An Amount's bars, one path for all of them (ADR-0750, CH-3), and a Change's one for each way they are filled; those that
        // are a forecast are another, outlined in a pattern (ADR-0812).
        for (const [cls, roles] of barFills) {
            for (const forecast of [false, true]) {
                out += path(forecast ? `${cls} ex-chart-bars-forecast ex-chart-forecast-${String(piece.forecastLineStyle)}` : cls,
                    piece.bars.filter(b => b.forecast === forecast && roles.includes(b.role)).map(b => (down
                        ? rect(Math.min(b.baseY, b.endY), b.x - b.halfWidth, Math.max(b.baseY, b.endY), b.x + b.halfWidth)
                        : rect(b.x - b.halfWidth, b.baseY, b.x + b.halfWidth, b.endY))).join(''));
            }
        }
    }
    if (piece.boxes.length > 0) {
        out += boxesMarkup(piece, lineHeight, at);
    }
    if (piece.spans.length > 0) {
        out += spansMarkup(piece, lineHeight, at);
    }
    out += element('path', [['class', 'ex-chart-path'], ['d', polylines(piece.lines, at)]]);
    if (piece.forecastLines.length > 0) {
        // Where the values are a forecast, the line's own colour in another pattern (ADR-0812).
        out += element('path', [['class', `ex-chart-path ex-chart-forecast-${String(piece.forecastLineStyle)}`], ['d', polylines(piece.forecastLines, at)]]);
    }

    const r = lineHeight / 5;
    let filled = '';
    let open = '';
    // A marker coloured from a column is filled with its band's Visual Token (ADR-0320).
    const banded = new Map<number, string[]>();
    for (const m of piece.markers) {
        const outline = markerPath(piece.look.shape, down ? m.y : m.x, down ? m.x : m.y, m.radius ?? r);
        if (!m.filled) {
            open += outline;
        } else if (m.band !== undefined) {
            const into = banded.get(m.band);
            if (into === undefined) {
                banded.set(m.band, [outline]);
            } else {
                into.push(outline);
            }
        } else {
            filled += outline;
        }
    }
    out += element('path', [['class', 'ex-chart-markers'], ['d', filled]]);
    out += element('path', [['class', 'ex-chart-markers ex-chart-markers-open'], ['d', open]]);
    for (const [band, outlines] of [...banded].toSorted(([a], [b]) => a - b)) {
        out += element('path', [['class', `ex-chart-markers ex-chart-${piece.colourDiverging ? 'diverge' : 'heat'}-${String(band)}`], ['d', outlines.join('')]]);
    }
    if (piece.bricks.length > 0) {
        out += bricks(piece);
    } else if (piece.candles.length > 0 || piece.volumes.length > 0) {
        out += candles(piece);
    }
    if (piece.whiskers.length > 0 || piece.bands.length > 0) {
        out += intervals(piece, r, at);
    }
    if (piece.markers.some(m => m.yBounds !== undefined || m.xBounds !== undefined)) {
        out += markIntervals(piece, r);
    }
    const classes = `ex-chart-series ${lookClasses(piece.look)}${piece.interpolated ? ' ex-chart-interpolated' : ''}${isByColour(piece) ? ' ex-chart-by-colour' : ''}`;
    return element('g', [['class', classes], ['data-series', piece.id]], out);
}

/** Whether a series' marks take their colour from a column (ADR-0320), so that the colour is a value. */
export const isByColour = (piece: SeriesPiece): boolean => piece.markers.some(m => m.band !== undefined);

// A Span series' Spans (ADR-0908), however many in two or three paths (CH-3): ranges as bars with a line at each end, pairs as an open and a filled circle and
// the line between them.
function spansMarkup(piece: SeriesPiece, lineHeight: number, at: Place): string {
    let [bodies, froms, tos] = ['', '', ''];
    for (const b of piece.spans) {
        const [left, right] = [b.x - b.halfWidth, b.x + b.halfWidth];
        const r = Math.min(endRadius(lineHeight), b.halfWidth);
        const circle = (y: number): string => (at === lying ? markerPath('circle', y, b.x, r) : markerPath('circle', b.x, y, r));
        const end = (y: number): string => `M${at(left, y)}L${at(right, y)}`;
        if (b.body !== null) {
            const [lower, upper] = b.body;
            bodies += b.paired ? `M${at(b.x, lower)}L${at(b.x, upper)}` : `M${at(left, lower)}L${at(right, lower)}L${at(right, upper)}L${at(left, upper)}Z`;
        }
        froms += b.fromY === null ? '' : b.paired ? circle(b.fromY) : end(b.fromY);
        tos += b.toY === null ? '' : b.paired ? circle(b.toY) : end(b.toY);
    }
    return piece.spans.some(b => b.paired) ? path('ex-chart-span-line', bodies) + path('ex-chart-span-from', froms) + path('ex-chart-span-to', tos)
        : path('ex-chart-span', bodies) + path('ex-chart-span-end', froms + tos);
}

// A Distribution's boxes (ADR-0907), however many in eight paths (CH-3): the outlines of the values (ADR-0947), the values themselves, the whiskers, the boxes, the medians,
// the means, and the values beyond the whiskers. A box that stands over its own values is open, so that they are seen in it.
function boxesMarkup(piece: SeriesPiece, lineHeight: number, at: Place): string {
    let [bodies, open, whiskers, medians, means, beyond, outlines, dots] = ['', '', '', '', '', '', '', ''];
    const r = beyondRadius(lineHeight);
    const circle = (x: number, y: number, radius: number): string => (at === lying ? markerPath('circle', y, x, radius) : markerPath('circle', x, y, radius));
    for (const b of piece.boxes) {
        const [left, right] = [b.x - b.bodyHalfWidth, b.x + b.bodyHalfWidth];
        outlines += b.outline.length === 0 ? '' : `M${b.outline.map(p => at(p.x, p.y)).join('L')}Z`;
        if (b.body !== null) {
            const [lower, upper] = b.body;
            const body = `M${at(left, lower)}L${at(right, lower)}L${at(right, upper)}L${at(left, upper)}Z`;
            if (b.dots.length > 0 && b.bodyHalfWidth === b.halfWidth) {
                open += body;
            } else {
                bodies += body;
            }
        }
        whiskers += b.whiskers.map(([from, to]) => `M${at(b.x, from)}L${at(b.x, to)}`).join('')
            + b.caps.map(y => `M${at(b.x - b.bodyHalfWidth / 2, y)}L${at(b.x + b.bodyHalfWidth / 2, y)}`).join('');
        medians += b.medianY === null ? '' : `M${at(left, b.medianY)}L${at(right, b.medianY)}`;
        if (b.meanY !== null) {
            const arm = Math.min(r, b.bodyHalfWidth);
            means += `M${at(b.x - arm, b.meanY - arm)}L${at(b.x + arm, b.meanY + arm)}M${at(b.x - arm, b.meanY + arm)}L${at(b.x + arm, b.meanY - arm)}`;
        }
        if (b.dots.length === 0) {
            beyond += b.beyondY.map(y => circle(b.x, y, r)).join('');
        } else {
            dots += b.dots.filter(dot => !dot.beyond).map(dot => circle(dot.x, dot.y, dotRadius(lineHeight))).join('');
            beyond += b.dots.filter(dot => dot.beyond).map(dot => circle(dot.x, dot.y, dotRadius(lineHeight))).join('');
        }
    }
    return path('ex-chart-box-outlines', outlines) + path('ex-chart-box-dots', dots) + path('ex-chart-whiskers', whiskers) + path('ex-chart-boxes', bodies)
        + path('ex-chart-boxes ex-chart-boxes-open', open) + path('ex-chart-box-medians', medians) + path('ex-chart-box-means', means) + path('ex-chart-box-beyond', beyond);
}

// The lines a Change's walk goes along, under the bars of every series beside it (ADR-0751).
function joinsMarkup(piece: SeriesPiece, down: boolean): string {
    const at = down ? lying : across;
    return element('path', [['class', `ex-chart-joins ${lookClasses(piece.look)}`], ['data-series', piece.id],
        ['d', piece.joins.map(j => `M${at(j.from, j.y)}L${at(j.to, j.y)}`).join('')]]);
}

// A candle's wick runs from its high to the body and from the body to its low, never through a hollow
// body; a High-Low-Close bar is its range with the close ticked to the right (ADR-0300).
function candles(piece: SeriesPiece): string {
    let rising = '';
    let falling = '';
    let unchanged = '';
    let hlc = '';
    for (const c of piece.candles) {
        const o = c.openY;
        if (o === null) {
            hlc += `${vLine(c.x, c.highY, c.lowY)}M${n(c.x)},${n(c.closeY)}H${n(c.x + c.halfWidth)}`;
            continue;
        }
        if (c.unchanged) {
            unchanged += `${vLine(c.x, c.highY, c.lowY)}M${n(c.x - c.halfWidth)},${n(o)}H${n(c.x + c.halfWidth)}`;
            continue;
        }
        const top = Math.min(o, c.closeY);
        const bottom = Math.max(o, c.closeY);
        const d = vLine(c.x, c.highY, top) + vLine(c.x, bottom, c.lowY) + rect(c.x - c.halfWidth, top, c.x + c.halfWidth, bottom);
        if (c.rising) {
            rising += d;
        } else {
            falling += d;
        }
    }
    for (const v of piece.volumes) {
        const d = rect(v.x - v.halfWidth, v.topY, v.x + v.halfWidth, v.baseY);
        if (v.unchanged) {
            unchanged += d;
        } else if (v.rising) {
            rising += d;
        } else {
            falling += d;
        }
    }
    return path('ex-chart-candles ex-chart-rising', rising) + path('ex-chart-candles ex-chart-falling', falling)
        + path('ex-chart-candles ex-chart-unchanged', unchanged) + path('ex-chart-candles ex-chart-hlc', hlc);
}

// Prices in boxes (ADR-0943): a brick or a bar told by hollow and filled as a candle's body is, an X and an O across their box, clear of the next.
function bricks(piece: SeriesPiece): string {
    let [rising, falling, crosses, rings] = ['', '', '', ''];
    for (const { shape, x, halfWidth, topY, footY, rising: up } of piece.bricks) {
        if (shape === 'bar') {
            const d = rect(x - halfWidth, topY, x + halfWidth, footY);
            [rising, falling] = up ? [rising + d, falling] : [rising, falling + d];
            continue;
        }
        const [wide, high, middle] = [halfWidth * markShare, (footY - topY) / 2 * markShare, (topY + footY) / 2];
        if (shape === 'x') {
            crosses += `M${n(x - wide)},${n(middle - high)}L${n(x + wide)},${n(middle + high)}M${n(x - wide)},${n(middle + high)}L${n(x + wide)},${n(middle - high)}`;
        } else {
            rings += `M${n(x - wide)},${n(middle)}a${n(wide)},${n(high)} 0 1 0 ${n(2 * wide)},0a${n(wide)},${n(high)} 0 1 0 ${n(-2 * wide)},0Z`;
        }
    }
    return path('ex-chart-candles ex-chart-rising', rising) + path('ex-chart-candles ex-chart-falling', falling)
        + path('ex-chart-columns ex-chart-columns-rise', crosses) + path('ex-chart-columns ex-chart-columns-fall', rings);
}

// How much of its box an X or an O reaches across, the rest parting it from the next.
const markShare = 0.8;

// An Interval: whiskers with a cap at each bound, or a band between the bounds over each run of
// neighbours; a run of one is drawn as a whisker, never dropped (ADR-0303).
function intervals(piece: SeriesPiece, r: number, at: Place): string {
    let whiskers = '';
    let band = '';
    const whisker = (w: DrawnWhisker): void => {
        whiskers += `M${at(w.x, w.lower)}L${at(w.x, w.upper)}M${at(w.x - r, w.lower)}L${at(w.x + r, w.lower)}M${at(w.x - r, w.upper)}L${at(w.x + r, w.upper)}`;
    };
    piece.whiskers.forEach(whisker);
    for (const run of piece.bands) {
        const [only] = run;
        if (run.length === 1 && only !== undefined) {
            whisker(only);
            continue;
        }
        run.forEach((w, i) => { band += `${i === 0 ? 'M' : 'L'}${at(w.x, w.upper)}`; });
        run.toReversed().forEach(w => { band += `L${at(w.x, w.lower)}`; });
        band += 'Z';
    }
    return path('ex-chart-interval-band', band) + path('ex-chart-whiskers', whiskers);
}

// An Observation's intervals: a whisker up and down and one across, each capped, through its mark; a
// merged mark's is the union of its points' (ADR-0304).
function markIntervals(piece: SeriesPiece, r: number): string {
    let d = '';
    for (const m of piece.markers) {
        if (m.yBounds !== undefined) {
            const [lower, upper] = m.yBounds;
            d += `${vLine(m.x, lower, upper)}M${n(m.x - r)},${n(lower)}h${n(2 * r)}M${n(m.x - r)},${n(upper)}h${n(2 * r)}`;
        }
        if (m.xBounds !== undefined) {
            const [lower, upper] = m.xBounds;
            d += `M${n(lower)},${n(m.y)}H${n(upper)}M${n(lower)},${n(m.y - r)}v${n(2 * r)}M${n(upper)},${n(m.y - r)}v${n(2 * r)}`;
        }
    }
    return path('ex-chart-whiskers', d);
}

// A Level's areas in its Stack, as one path and its forecast's as another (ADR-0900, CH-3): under everything else of the panel.
function areasMarkup(piece: SeriesPiece, down: boolean): string {
    const at = down ? lying : across;
    const d = (forecast: boolean): string => piece.areas.filter(a => a.forecast === forecast)
        .map(({ outer, inner }) => `M${[...outer, ...inner.toReversed()].map(p => at(p.x, p.y)).join('L')}Z`).join('');
    return element('g', [['class', `ex-chart-areas ${lookClasses(piece.look)}`], ['data-series', piece.id]],
        path('ex-chart-area', d(false)) + path('ex-chart-area ex-chart-area-forecast', d(true)));
}

// A series' swatch, a line and a half of text wide from `x`: its line, with a marker where its points have them, the marker alone where nothing joins them (ADR-0290), a bar's box (ADR-0750), an area under its line (ADR-0900), or a
// total, a rise and a fall beside one another (ADR-0751).
function swatchMarkup({ kind, look, stacked, paired, unjoined, unmarked }: { readonly kind: SeriesKind; readonly look: SeriesLook; readonly stacked: boolean; readonly paired: boolean; readonly unjoined: boolean; readonly unmarked: boolean }, x: number, mid: number, lineHeight: number): string {
    const width = lineHeight * 1.5;
    if (stacked) {
        const half = lineHeight * 0.3;
        return path('ex-chart-area', rect(x, mid - half, x + width, mid + half))
            + element('line', [['class', 'ex-chart-path'], ['x1', n(x)], ['x2', n(x + width)], ['y1', n(mid - half)], ['y2', n(mid - half)]]);
    }
    if (kind === 'flow') {
        const half = lineHeight * 0.3;
        return path('ex-chart-flow', rect(x, mid - half, x + width, mid + half));
    }
    if (kind === 'task') {
        const half = lineHeight * 0.3;
        return path('ex-chart-task-bar', rect(x, mid - half, x + width, mid + half));
    }
    if (kind === 'amount' || kind === 'part' || kind === 'stage' || kind === 'node') {
        const half = lineHeight * 0.3;
        return path(kind === 'part' ? 'ex-chart-part ex-chart-part-tone-3' : kind === 'stage' ? 'ex-chart-stage-bar' : kind === 'node' ? 'ex-chart-node-dot' : 'ex-chart-bars', rect(x + width / 2 - lineHeight / 2, mid - half, x + width / 2 + lineHeight / 2, mid + half));
    }
    if (kind === 'span') {
        // It lies: two circles and the line between them, or a bar with a line at each end.
        const [half, r] = [lineHeight * 0.3, lineHeight * 0.22];
        return paired
            ? path('ex-chart-span-line', `M${n(x + r)},${n(mid)}H${n(x + width - r)}`) + path('ex-chart-span-from', markerPath('circle', x + r, mid, r)) + path('ex-chart-span-to', markerPath('circle', x + width - r, mid, r))
            : path('ex-chart-span', rect(x, mid - half, x + width, mid + half)) + path('ex-chart-span-end', vLine(x, mid - half, mid + half) + vLine(x + width, mid - half, mid + half));
    }
    if (kind === 'distribution') {
        // A box that lies, its whiskers to either side.
        const [half, foot, top] = [lineHeight * 0.3, x + width * 0.25, x + width * 0.75];
        return path('ex-chart-whiskers', `M${n(x)},${n(mid)}H${n(foot)}M${n(top)},${n(mid)}H${n(x + width)}`) + path('ex-chart-boxes', rect(foot, mid - half, top, mid + half))
            + path('ex-chart-box-medians', vLine(x + width / 2, mid - half, mid + half));
    }
    if (kind === 'change') {
        const third = width / 3;
        const bar = (i: number, from: number, to: number): string =>
            rect(x + i * third + third * 0.1, mid + from * lineHeight, x + (i + 1) * third - third * 0.1, mid + to * lineHeight);
        return path('ex-chart-bars', bar(0, 0, 0.35)) + path(riseClass, bar(1, -0.35, 0)) + path(fallClass, bar(2, -0.35, 0.1));
    }
    const line = element('line', [['class', 'ex-chart-path'], ['x1', n(x)], ['x2', n(x + width)], ['y1', n(mid)], ['y2', n(mid)]]);
    // A row's line has a value on each scale and no marker (ADR-0949), and a Level has one only where its points do (ADR-0256).
    return kind === 'profile' || unmarked ? line : (unjoined ? '' : line)
        + element('path', [['class', 'ex-chart-markers'], ['d', markerPath(look.shape, x + width / 2, mid, lineHeight / 5)]]);
}

/** The lines across a panel's Stacks at their totals, over the bars (ADR-0750) and the areas (ADR-0900). */
function totalsMarkup(totals: readonly PlacedTotal[], lines: PanelScene['totalLines'], down: boolean): string {
    const at = down ? lying : across;
    const d = totals.map(t => `M${at(t.x - t.halfWidth, t.y)}L${at(t.x + t.halfWidth, t.y)}`).join('') + polylines(lines, at);
    // The halo keeps the line apart from a bar of its own colour.
    return path('ex-chart-total ex-chart-total-halo', d) + path('ex-chart-total', d);
}

/** The lines across a series' bars at what each is read against (ADR-0909). */
export function targetsMarkup(piece: SeriesPiece, down: boolean): string {
    const at = down ? lying : across;
    const d = piece.targets.map(t => `M${at(t.x - t.halfWidth, t.y)}L${at(t.x + t.halfWidth, t.y)}`).join('');
    return element('g', [['class', 'ex-chart-targets'], ['data-series', piece.id]], path('ex-chart-target ex-chart-target-halo', d) + path('ex-chart-target', d));
}

// What a Change's hollow, half filled and solid bars mean (ADR-0751): a box as it is filled in the plot, and its word. It
// explains the drawing alone, and hides nothing, so it is no button and no part of the accessible content, where each row
// of the table says its part.
function changeKeyMarkup(entries: readonly ChangeKeyEntry[], lh: number): string {
    if (entries.length === 0) {
        return '';
    }
    const classes = { rise: riseClass, fall: fallClass, total: 'ex-chart-bars' } as const;
    return element('g', [['class', 'ex-chart-change-key'], ['aria-hidden', 'true']], entries.map(({ role, name, look, box }) => {
        const mid = box.y + box.height / 2;
        const centre = box.x + lh * 0.75;
        return element('g', [['class', `ex-chart-change-key-entry${look === null ? '' : ` ${lookClasses(look)}`}`], ['data-role', role]],
            path(classes[role], rect(centre - lh / 2, mid - lh * 0.3, centre + lh / 2, mid + lh * 0.3))
            + element('text', [['class', 'ex-chart-legend-name'], ['x', n(box.x + lh * 1.75)], ['y', n(mid)], ['dy', '0.35em']], escapeText(name)));
    }).join(''));
}

/** The boxes of a panel's bands (ADR-0814), under everything its series draw. */
function referenceBandsMarkup(panel: PanelScene): string {
    return panel.referenceLines.map(({ tone, band }) => (band === null ? '' : element('g', [['class', referenceClass(tone)]],
        element('rect', [['class', 'ex-chart-reference-band'], ['x', n(band.x)], ['y', n(band.y)], ['width', n(band.width)], ['height', n(band.height)]])))).join('');
}

/** The Reference Lines of a panel and its bands' ends (ADR-0814), over its bars, which would hide them, and under its lines and marks. */
function referencesMarkup(panel: PanelScene): string {
    return panel.referenceLines.map(({ tone, band, lines }) => (lines.length === 0 ? '' : element('g', [['class', referenceClass(tone)]],
        lines.map(({ x1, y1, x2, y2 }) => element('line', [
            ['class', band === null ? 'ex-chart-reference-line' : 'ex-chart-reference-line ex-chart-reference-end'], ['x1', n(x1)], ['x2', n(x2)], ['y1', n(y1)], ['y2', n(y2)],
        ])).join('')))).join('');
}

const referenceClass = (tone: ReferenceTone | null): string => `ex-chart-reference${tone === null ? '' : ` ex-chart-reference-${tone}`}`;

const eventClass = (tone: ReferenceTone | null): string => `ex-chart-event${tone === null ? '' : ` ex-chart-event-${tone}`}`;

/** The lines a panel's Event Marks draw down through it, under its series (ADR-0815). */
export function eventStemsMarkup(panel: PanelScene): string {
    return panel.eventStems.map(({ x, y1, y2, tone }) => element('g', [['class', eventClass(tone)]],
        element('line', [['class', 'ex-chart-event-stem'], ['x1', n(x)], ['x2', n(x)], ['y1', n(y1)], ['y2', n(y2)]]))).join('');
}

/** The rings and the frames around the points and the bars a panel's Event Marks are about, over its series (ADR-0815). */
export function eventRingsMarkup(panel: PanelScene, lineHeight: number): string {
    return panel.eventFrames.map(({ box: b, tone }) => element('g', [['class', eventClass(tone)]],
        ['ex-chart-event-ring ex-chart-event-halo', 'ex-chart-event-ring'].map(cls => element('rect', [['class', cls], ['x', n(b.x)], ['y', n(b.y)], ['width', n(b.width)], ['height', n(b.height)]])).join(''))).join('')
        + panel.eventRings.map(({ x, y, tone }) => element('g', [['class', eventClass(tone)]],
        element('circle', [['class', 'ex-chart-event-ring'], ['cx', n(x)], ['cy', n(y)], ['r', n(ringRadius(lineHeight))]]))).join('');
}

/** The strip above the plots that names what happened (ADR-0815): a dot each, its name beside it or on a line above, with a line up to it. */
export function eventStripMarkup(strip: EventStrip, lineHeight: number): string {
    return element('g', [['class', 'ex-chart-events']], strip.marks.map(({ x, y, tone, label, pole }) => element('g', [['class', eventClass(tone)]],
        (pole === null ? '' : element('line', [['class', 'ex-chart-event-stem'], ['x1', n(x)], ['x2', n(x)], ['y1', n(pole)], ['y2', n(y)]]))
        + element('circle', [['class', 'ex-chart-event-dot'], ['cx', n(x)], ['cy', n(y)], ['r', n(eventRadius(lineHeight))]])
        + (label === null ? '' : element('text', [
            ['class', 'ex-chart-event-name'], ['x', n(label.x)], ['y', n(label.y)], ['dy', '0.35em'], ['text-anchor', label.anchor],
        ], escapeText(label.text))))).join(''));
}

interface WrittenLabel {
    readonly text: string;
    readonly x: number;
    readonly y: number;
    readonly anchor: 'start' | 'middle' | 'end';
    readonly tag?: PlacedLabel['tag'];
}

// Labels as they are written over lines (ADR-0813): the stylesheet gives the letters a halo of the background, wide enough to close a space
// between two of them, since a line that shows through the space of `FX: $600K` reads as a minus sign. Inside a bar it is written on a tag
// (ADR-0817).
function writtenLabels(labels: readonly WrittenLabel[]): string {
    return labels.map(l => (l.tag === undefined || l.tag === null ? '' : element('rect', [['class', 'ex-chart-label-tag'],
        ['x', n(l.tag.x)], ['y', n(l.tag.y)], ['width', n(l.tag.width)], ['height', n(l.tag.height)], ['rx', '3']])) + element('text', [['class', 'ex-chart-label'], ['x', n(l.x)], ['y', n(l.y)], ['dy', '0.35em'], ['text-anchor', l.anchor]], escapeText(l.text))).join('');
}

/** The labels of a panel's Reference Lines, over its series (ADR-0814). */
export function referenceLabelsMarkup(panel: PanelScene): string {
    return panel.referenceLines.map(({ tone, label }) => (label === null ? '' : element('g', [['class', referenceClass(tone)]], writtenLabels([label])))).join('');
}

/**
 * A panel's labels, over its lines and marks (ADR-0813): each series' in a group of its own, a line of the series' colour to
 * one that stands away from its point, and each Stack's totals in one of theirs (ADR-0817).
 */
export function labelsMarkup(panel: PanelScene): string {
    const totals = [...new Set(panel.labels.flatMap(l => (l.stack === null ? [] : [l.stack])))].map(stack =>
        element('g', [['class', 'ex-chart-labels'], ['data-stack', stack]], writtenLabels(panel.labels.filter(l => l.stack === stack))));
    return totals.join('') + panel.series.map(piece => {
        const own = panel.labels.filter(l => l.seriesId === piece.id);
        const leaders = own.flatMap(({ leader }) => (leader === null ? [] : [`M${n(leader.x1)},${n(leader.y1)}L${n(leader.x2)},${n(leader.y2)}`])).join('');
        return own.length === 0 ? ''
            : element('g', [['class', `ex-chart-labels ${lookClasses(piece.look)}`], ['data-series', piece.id]], path('ex-chart-label-leader', leaders) + writtenLabels(own));
    }).join('');
}

/** A panel's legend (ADR-0271): every series of the panel, a hidden one faded; a click or Enter hides or shows it. After
 * them, where the panel draws a Change, what each way its bars are filled means (ADR-0751). */
export function legendMarkup(entries: readonly LegendEntry[], changeKey: readonly ChangeKeyEntry[], lineHeight: number): string {
    if (entries.length === 0) {
        return '';
    }
    const lh = lineHeight;
    const swatch = lh * 1.5;
    const written = entries.map(e => {
        const box = e.box;
        const mid = box.y + box.height / 2;
        const content = element('rect', [['class', 'ex-chart-legend-hit'], ['x', n(box.x)], ['y', n(box.y)], ['width', n(box.width)], ['height', n(box.height)]])
            + swatchMarkup(e, box.x, mid, lh)
            + element('text', [['class', 'ex-chart-legend-name'], ['x', n(box.x + swatch + lh / 4)], ['y', n(mid)], ['dy', '0.35em']], escapeText(e.name));
        return element('g', [
            ['class', `ex-chart-legend-entry ${lookClasses(e.look)}${e.hidden ? ' ex-chart-hidden' : ''}${e.byColour ? ' ex-chart-by-colour' : ''}`], ['role', 'button'], ['tabindex', '0'],
            ['aria-pressed', e.hidden ? 'false' : 'true'], ['data-series', e.id],
        ], content);
    });
    return element('g', [['class', 'ex-chart-legend']], written.join('') + changeKeyMarkup(changeKey, lh));
}

const keyTitle = (title: string, x: number, y: number, anchor: 'start' | 'end'): string =>
    element('text', [['class', 'ex-chart-key-title'], ['x', n(x)], ['y', n(y)], ...(anchor === 'start' ? [] : [['text-anchor', anchor] as const])], escapeText(title));

/** The key of colours read from a column, beside the plot (ADR-0320): a colour bar of the bands with its ticks, `inked` as lines are that thin (ADR-0949). */
export function colourKeyMarkup(key: ColourKey, lineHeight: number, scale: 'heat' | 'ramp' = 'heat', inked = false): string {
    const lh = lineHeight;
    const box = key.box;
    return element('g', [['class', 'ex-chart-key ex-chart-colour-key'], ['data-series', key.seriesId]],
        keyTitle(key.title, box.x, box.y - lh / 2, 'start') + colourBarMarkup(key, key.diverging ? 'diverge' : scale, lh)
        + (inked ? element('rect', [['class', 'ex-chart-key-ink'], ['x', n(box.x)], ['y', n(box.y)], ['width', n(box.width)], ['height', n(box.height)]]) : ''));
}

// A colour bar: its bands, low at the foot, in the colours of `scale`, and its ticks beside it.
function colourBarMarkup({ box, bands, ticks }: Pick<ColourKey, 'box' | 'bands' | 'ticks'>, scale: 'heat' | 'diverge' | 'ramp', lineHeight: number): string {
    const band = box.height / bands;
    let out = '';
    for (let i = 0; i < bands; i++) {
        out += element('rect', [['class', `ex-chart-key-band ex-chart-${scale}-${String(i)}`],
            ['x', n(box.x)], ['y', n(box.y + box.height - (i + 1) * band)], ['width', n(box.width)], ['height', n(band)]]);
    }
    out += element('rect', [['class', 'ex-chart-key-frame'], ['x', n(box.x)], ['y', n(box.y)], ['width', n(box.width)], ['height', n(box.height)]]);
    for (const t of ticks) {
        out += element('text', [['class', 'ex-chart-tick'], ['x', n(box.x + box.width + lineHeight / 3)], ['y', n(t.y)], ['dy', '0.35em']], escapeText(t.label));
    }
    return out;
}

// A heat map's cells (ADR-0906): one path a band, so the DOM does not grow with the cells (CH-3), and one line through each that has no value. Cells
// with nothing between them are drawn as one as far as their band goes.
function cellsMarkup({ rows, columns, cells, diverging, parted }: PlacedHeatMap): string {
    const gap = parted ? 1 : 0;
    const bands = new Map<number, string[]>();
    let crossed = '';
    rows.forEach((row, r) => {
        const [top, bottom] = [row.y, row.y + row.height - gap];
        let run: { readonly band: number; readonly from: number; to: number } | null = null;
        const end = (): void => {
            if (run !== null) {
                const held = bands.get(run.band);
                const d = rect(run.from, top, run.to - gap, bottom);
                if (held === undefined) {
                    bands.set(run.band, [d]);
                } else {
                    held.push(d);
                }
            }
            run = null;
        };
        columns.forEach(({ x, width }, c) => {
            const { band } = elementAt(cells, r * columns.length + c);
            if (run !== null && !parted && band === run.band && Math.abs(run.to - x) < 0.01) {
                run.to = x + width;
                return;
            }
            end();
            if (band !== null) {
                run = { band, from: x, to: x + width };
            } else if (parted) {
                crossed += `M${n(x)},${n(bottom)}L${n(x + width - gap)},${n(top)}`;
            }
        });
        end();
    });
    const scale = diverging ? 'diverge' : 'ramp';
    return element('g', [['class', 'ex-chart-cells']],
        [...bands].toSorted((a, b) => a[0] - b[0]).map(([band, d]) => path(`ex-chart-cell ex-chart-${scale}-${String(band)}`, d.join(''))).join('') + path('ex-chart-cell-missing', crossed));
}

// The values written in the cells, in ink that is read on their band.
function cellLabelsMarkup({ rows, columns, cells, diverging }: PlacedHeatMap): string {
    const inked = (turned: boolean): string => cells.map(({ band, label }, i) => {
        if (label === null || band === null || isInkTurned(band, diverging) !== turned) {
            return '';
        }
        const { y, height } = elementAt(rows, Math.floor(i / columns.length));
        const { x, width } = elementAt(columns, i % columns.length);
        return element('text', [['x', n(x + width / 2)], ['y', n(y + height / 2)], ['dy', '0.35em'], ['text-anchor', 'middle']], escapeText(label));
    }).join('');
    const ink = diverging ? 'ex-chart-cell-labels ex-chart-cell-labels-diverge' : 'ex-chart-cell-labels';
    return [false, true].map(turned => {
        const labels = inked(turned);
        return labels === '' ? '' : element('g', [['class', turned ? `${ink} ex-chart-cell-labels-turned` : ink]], labels);
    }).join('');
}

// The rows' names beside a chart of tasks, the rules between them, and the axis' names under it (ADR-0962).
const taskAxesMarkup = (tasks: PlacedTasks, { plot }: PanelScene, { xTicks, xGroups, xAngle }: ChartScene, lineHeight: number): string =>
    taskGridMarkup(tasks) + taskNamesMarkup(tasks) + element('g', [['class', 'ex-chart-axes']], underMarkup(plot, xTicks, xGroups, lineHeight, xAngle));

// A heat map's names: its rows' beside it, and its positions' under it.
function heatAxesMarkup({ rows }: PlacedHeatMap, { plot }: PanelScene, xTicks: readonly HorizontalTick[], xGroups: readonly PlacedGroup[], lineHeight: number, angle: number): string {
    return element('g', [['class', 'ex-chart-axes']], rows.map(({ name, y, height }) =>
        tickLabel('ex-chart-tick ex-chart-tick-row', plot.x - lineHeight / 2, y + height / 2, 'end', name, [['dy', '0.35em']])).join('') + underMarkup(plot, xTicks, xGroups, lineHeight, angle));
}

const heatKeyMarkup = (key: HeatKey, diverging: boolean, lineHeight: number): string => element('g', [['class', 'ex-chart-key ex-chart-colour-key']],
    (key.title === null ? '' : keyTitle(key.title, key.titleX, key.box.y - lineHeight * 0.75, key.titleAnchor)) + colourBarMarkup(key, diverging ? 'diverge' : 'ramp', lineHeight));

// A cell's colour beside its value in the tooltip, or the line through one that has none.
// The swatch of what is coloured by its value: a heat map's cell in the bands of the `ramp`, and a row's line or dot in those of the `heat` that points take
// from a column, a line's `inked` as the line and its key are (ADR-0949).
function cellSwatchMarkup({ band, diverging }: ReadingCell, kind: SeriesKind, lineHeight: number): string {
    const sequential = kind === 'profile' || kind === 'observation' ? 'heat' : 'ramp';
    const [x0, y0, x1, y1] = [lineHeight / 4, lineHeight * 0.2, lineHeight * 1.25, lineHeight * 0.8];
    const box = rect(x0, y0, x1, y1);
    return (band === null ? kind === 'part' ? '' : path('ex-chart-cell-missing', `M${n(x0)},${n(y1)}L${n(x1)},${n(y0)}`) : path(`ex-chart-cell ex-chart-${diverging ? 'diverge' : sequential}-${String(band)}`, box) + (kind === 'profile' ? path('ex-chart-key-ink', box) : ''))
        + path('ex-chart-key-frame', box);
}

/** A cell's outline as a path's data. */
export function cellOutline({ rows, columns, parted }: PlacedHeatMap, index: number): string {
    const { y, height } = elementAt(rows, Math.floor(index / columns.length));
    const { x, width } = elementAt(columns, index % columns.length);
    return rect(x, y, x + width - (parted ? 1 : 0), y + height - (parted ? 1 : 0));
}

/** The outline of the cell the pointer is over (ADR-0906). */
export function cellGuideMarkup(heat: PlacedHeatMap, index: number): string {
    const d = cellOutline(heat, index);
    return path('ex-chart-cell-over ex-chart-cell-over-halo', d) + path('ex-chart-cell-over', d);
}

/** The key of sizes read from a column (ADR-0320): markers at round values. */
export function sizeKeyMarkup(key: SizeKey, lineHeight: number): string {
    const lh = lineHeight;
    const box = key.box;
    let out = keyTitle(key.title, box.x, box.y - lh / 2, 'start');
    let y = box.y;
    const cx = box.x + box.width / 2;
    for (const e of key.entries) {
        const row = Math.max(2 * e.radius, lh);
        const cy = y + row / 2;
        out += element('circle', [['class', 'ex-chart-key-size'], ['cx', n(cx)], ['cy', n(cy)], ['r', n(e.radius)]]);
        out += element('text', [['class', 'ex-chart-tick'], ['x', n(box.x + box.width + lh / 3)], ['y', n(cy)], ['dy', '0.35em']], escapeText(e.label));
        y += row + lh / 4;
    }
    return element('g', [['class', 'ex-chart-key ex-chart-size-key'], ['data-series', key.seriesId]], out);
}

/** A slice's outline: around the hole of a donut, or from the centre. */
export const sliceOutline = (circle: PlacedCircle, { from, to }: Pick<PlacedSlice, 'from' | 'to'>): string => arcOutline(circle, { from, to, inner: circle.hole, outer: circle.radius });

/** The circles of a chart drawn round (ADR-0902): the ring each stands in, which shows where a slice is hidden or there are no shares, and its name. */
function ringsMarkup(circles: readonly PlacedCircle[]): string {
    return element('g', [['class', 'ex-chart-circles']], circles.map(c => element('circle', [['class', 'ex-chart-ring'], ['cx', n(c.x)], ['cy', n(c.y)], ['r', n(c.radius)]])
        + (c.hole === 0 ? '' : element('circle', [['class', 'ex-chart-ring'], ['cx', n(c.x)], ['cy', n(c.y)], ['r', n(c.hole)]]))
        + (c.name === null ? '' : element('text', [['class', 'ex-chart-tick ex-chart-circle-name'], ['x', n(c.x)], ['y', n(c.nameY)], ['dy', '0.35em'], ['text-anchor', 'middle']], escapeText(c.name)))).join(''));
}

/** One series' slices, a slice a circle, as one path and its forecast's as another (ADR-0902, CH-3). */
export function slicesMarkup(piece: SeriesPiece, circles: readonly PlacedCircle[]): string {
    const d = (forecast: boolean): string => circles.flatMap(c => c.slices.filter(s => s.seriesId === piece.id && s.forecast === forecast && s.to > s.from).map(s => sliceOutline(c, s))).join('');
    return element('g', [['class', `ex-chart-series ${lookClasses(piece.look)}`], ['data-series', piece.id]],
        path('ex-chart-bars ex-chart-slices', d(false)) + path(`ex-chart-bars ex-chart-slices ex-chart-bars-forecast ex-chart-forecast-${String(piece.forecastLineStyle)}`, d(true)));
}

/** The outline of the slice the pointer is over (ADR-0902). */
export const sliceGuideMarkup = (circle: PlacedCircle, slice: PlacedSlice): string => path('ex-chart-slice-over', sliceOutline(circle, slice));

/** Whether an axis of the panel leaves a stretch out (ADR-0945). */
export const leavesOut = ({ left, right }: PanelScene): boolean => [left, right].some(axis => axis !== null && axis.leftOut.length > 0);

/** Every part of the panels, in drawing order and keyed as the screen keeps them: each panel's axes, series and legend, then the keys. */
export function drawingParts(scene: ChartScene, lineHeight: number): DrawingPart[] {
    const parts: DrawingPart[] = [];
    if (scene.round !== null) {
        return scene.panels.flatMap(panel => [
            { key: `circles:${panel.name}`, markup: ringsMarkup(scene.circles) },
            ...panel.series.map(piece => ({ key: `slices:${piece.id}`, markup: slicesMarkup(piece, scene.circles) })),
            ...(panel.labels.length === 0 ? [] : [{ key: `labels:${panel.name}`, markup: labelsMarkup(panel) }]),
            { key: `legend:${panel.name}`, markup: legendMarkup(panel.legend, panel.changeKey, lineHeight) },
        ]);
    }
    const { heatMap, profiles, parts: tree, flows, stages, nodes, gauge, polar, map, tasks } = scene;
    if (profiles !== null) {
        return rowParts(scene, profiles, lineHeight);
    }
    if (tree !== null) {
        return scene.panels.flatMap(({ name, series, legend }) => [
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: partsMarkup(tree, piece, tree.nodes.filter(node => node.seriesId === piece.id)) })),
            { key: `labels:${name}`, markup: partLabelsMarkup(tree, series) },
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
            ...scene.colourKeys.map(key => ({ key: `colour:${key.seriesId}`, markup: colourKeyMarkup(key, lineHeight, 'ramp') })),
        ]);
    }
    if (flows !== null) {
        return scene.panels.flatMap(({ name, series, legend }) => [
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: flowsMarkup(flows, piece, flows.flows.filter(flow => flow.seriesId === piece.id)) })),
            // Over what is chosen of the bands, as every kind's text is.
            { key: `labels:${name}`, markup: flowNodesMarkup(flows) },
            { key: `names:${name}`, markup: flowLabelsMarkup(flows) },
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
        ]);
    }
    if (stages !== null) {
        return scene.panels.flatMap(({ name, series, legend }) => [
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: stagesMarkup(piece, stages.stages.filter(stage => stage.seriesId === piece.id)) })),
            { key: `names:${name}`, markup: stageLabelsMarkup(stages) },
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
        ]);
    }
    if (gauge !== null) {
        return scene.panels.flatMap(({ name, series, legend }) => [
            { key: `dials:${name}`, markup: gaugeTracksMarkup(gauge) },
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: gaugeMarkup(gauge, piece, gauge.readings) })),
            { key: `names:${name}`, markup: gaugeLabelsMarkup(gauge) },
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
        ]);
    }
    if (tasks !== null) {
        return scene.panels.flatMap(panel => [
            { key: `axes:${panel.name}`, markup: taskAxesMarkup(tasks, panel, scene, lineHeight) },
            ...(panel.eventStems.length === 0 ? [] : [{ key: `event-stems:${panel.name}`, markup: eventStemsMarkup(panel) }]),
            { key: `groups:${panel.name}`, markup: taskGroupsMarkup(tasks) },
            ...panel.series.map(piece => ({ key: `series:${piece.id}`, markup: tasksMarkup(piece, tasks.tasks.filter(task => task.seriesId === piece.id)) })),
            // Over what is chosen of the bars, as every kind's text is.
            { key: `links:${panel.name}`, markup: taskLinksMarkup(tasks) },
            { key: `labels:${panel.name}`, markup: taskLabelsMarkup(tasks) },
            { key: `legend:${panel.name}`, markup: legendMarkup(panel.legend, [], lineHeight) },
            ...(scene.eventStrip === null ? [] : [{ key: 'events', markup: eventStripMarkup(scene.eventStrip, lineHeight) }]),
        ]);
    }
    if (map !== null) {
        return scene.panels.flatMap(({ name, series, legend }) => [
            { key: `ground:${name}`, markup: mapGroundMarkup(map) },
            { key: `regions:${name}`, markup: mapRegionsMarkup(map) },
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: mapDiscsMarkup(map, piece) })),
            { key: `names:${name}`, markup: mapLabelsMarkup(map) },
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
            ...scene.colourKeys.map(key => ({ key: `colour:${key.seriesId}`, markup: colourKeyMarkup(key, lineHeight, 'ramp') })),
            ...scene.sizeKeys.map(key => ({ key: `size:${key.seriesId}`, markup: sizeKeyMarkup(key, lineHeight) })),
        ]);
    }
    if (polar !== null) {
        return scene.panels.flatMap(({ name, series, legend }) => [
            { key: `rings:${name}`, markup: polarRingsMarkup(polar) },
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: polarMarkup(polar, piece, lineHeight) })),
            { key: `names:${name}`, markup: polarLabelsMarkup(polar) },
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
        ]);
    }
    if (nodes !== null) {
        return scene.panels.flatMap(({ name, series, legend }) => [
            { key: `edges:${name}`, markup: nodeEdgesMarkup(nodes) },
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: nodesMarkup(piece, nodes.nodes.filter(node => node.seriesId === piece.id)) })),
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
            { key: `names:${name}`, markup: nodeLabelsMarkup(nodes) },
            ...scene.sizeKeys.map(key => ({ key: `size:${key.seriesId}`, markup: sizeKeyMarkup(key, lineHeight) })),
        ]);
    }
    if (heatMap !== null) {
        return scene.panels.flatMap(panel => [
            { key: `axes:${panel.name}`, markup: heatAxesMarkup(heatMap, panel, scene.xTicks, scene.xGroups, lineHeight, scene.xAngle) },
            { key: `cells:${panel.name}`, markup: cellsMarkup(heatMap) },
            { key: `labels:${panel.name}`, markup: cellLabelsMarkup(heatMap) },
            ...(heatMap.key === null ? [] : [{ key: 'colour', markup: heatKeyMarkup(heatMap.key, heatMap.diverging, lineHeight) }]),
        ]);
    }
    scene.panels.forEach((panel, i) => {
        parts.push({ key: `axes:${panel.name}`, markup: scene.down
            ? lyingAxesMarkup(panel, scene.xTicks, scene.xGroups, i === 0, lineHeight)
            : axesMarkup(panel, scene.xTicks, scene.xGroups, i === scene.panels.length - 1, lineHeight, scene.xAngle) });
        if (panel.referenceLines.some(l => l.band !== null)) {
            parts.push({ key: `reference-bands:${panel.name}`, markup: referenceBandsMarkup(panel) });
        }
        // A line down from an Event Mark says when, and no value is read on it, so it runs behind every bar and line (ADR-0815).
        if (panel.eventStems.length > 0) {
            parts.push({ key: `event-stems:${panel.name}`, markup: eventStemsMarkup(panel) });
        }
        // Areas first and then bars, so that neither covers a line or a mark of its panel (ADR-0750, ADR-0900).
        parts.push(...panel.series.filter(p => p.areas.length > 0).map(p => ({ key: `areas:${p.id}`, markup: areasMarkup(p, scene.down) })));
        const bars = panel.series.filter(standsBeside);
        parts.push(...bars.filter(p => p.joins.length > 0).map(p => ({ key: `joins:${p.id}`, markup: joinsMarkup(p, scene.down) })));
        const drawn = (piece: SeriesPiece): DrawingPart =>
            ({ key: `${panel.volumeOf === null ? 'series:' : 'volume:'}${piece.id}`, markup: seriesMarkup(piece, panel.plot, lineHeight, scene.down) });
        parts.push(...bars.map(drawn));
        // Over the bars of every series, so that none beside it covers one (ADR-0909).
        parts.push(...bars.filter(p => p.targets.length > 0).map(p => ({ key: `targets:${p.id}`, markup: targetsMarkup(p, scene.down) })));
        const totals = panel.totals.length + panel.totalLines.length === 0 ? []
            : [{ key: `totals:${panel.name}`, markup: totalsMarkup(panel.totals, panel.totalLines, scene.down) }];
        if (panel.totalLines.length === 0) {
            parts.push(...totals);
        }
        if (panel.referenceLines.length > 0) {
            parts.push({ key: `references:${panel.name}`, markup: referencesMarkup(panel) });
        }
        // A Stack's total runs over the edges of its areas, which are its series' lines, and under every other line.
        parts.push(...panel.series.filter(p => p.stacked).map(drawn));
        if (panel.totalLines.length > 0) {
            parts.push(...totals);
        }
        parts.push(...panel.series.filter(p => !standsBeside(p) && !p.stacked).map(drawn));
        if (leavesOut(panel)) {
            parts.push({ key: `left-out:${panel.name}`, markup: breaksMarkup(panel, lineHeight) });
        }
        if (panel.eventRings.length > 0 || panel.eventFrames.length > 0) {
            parts.push({ key: `event-rings:${panel.name}`, markup: eventRingsMarkup(panel, lineHeight) });
        }
        if (panel.referenceLines.some(l => l.label !== null)) {
            parts.push({ key: `reference-labels:${panel.name}`, markup: referenceLabelsMarkup(panel) });
        }
        if (panel.labels.length > 0) {
            parts.push({ key: `labels:${panel.name}`, markup: labelsMarkup(panel) });
        }
        parts.push({ key: `legend:${panel.name}`, markup: legendMarkup(panel.legend, panel.changeKey, lineHeight) });
    });
    if (scene.eventStrip !== null) {
        parts.push({ key: 'events', markup: eventStripMarkup(scene.eventStrip, lineHeight) });
    }
    for (const key of scene.colourKeys) {
        parts.push({ key: `colour:${key.seriesId}`, markup: colourKeyMarkup(key, lineHeight) });
    }
    for (const key of scene.sizeKeys) {
        parts.push({ key: `size:${key.seriesId}`, markup: sizeKeyMarkup(key, lineHeight) });
    }
    return parts;
}

// A chart whose rows are read on several columns (ADR-0949): what they stand on, each series once whatever plots it is in, and what is written over them.
function rowParts(scene: ChartScene, profiles: PlacedProfiles, lineHeight: number): DrawingPart[] {
    const { name, plot, series, legend } = elementAt(scene.panels, 0);
    const isOfLines = profiles.as === 'lines';
    return [
        { key: `scales:${name}`, markup: scalesMarkup(profiles, lineHeight) },
        ...series.map(piece => ({
            key: `series:${piece.id}`, markup: isOfLines ? linesMarkup(profiles, piece, profiles.lines.filter(l => l.seriesId === piece.id))
                : seriesMarkup({ ...piece, markers: scene.panels.flatMap(p => p.series.filter(s => s.id === piece.id).flatMap(s => s.markers)) }, plot, lineHeight, false),
        })),
        ...(isOfLines ? [{ key: `labels:${name}`, markup: scaleLabelsMarkup(profiles, lineHeight) }] : []),
        { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
        ...scene.colourKeys.map(key => ({ key: `colour:${key.seriesId}`, markup: colourKeyMarkup(key, lineHeight, 'heat', isOfLines) })),
    ];
}

// The room a mark takes in a Navigator: a dot, whatever it stands for there.
const dotsMarkup = ({ markers, colourDiverging }: SeriesPiece): string => {
    const dots = new Map<number | undefined, string>();
    for (const { x, y, band } of markers) {
        // A line of no length with round ends, which stays round however the strip is flattened.
        dots.set(band, `${dots.get(band) ?? ''}M${n(x)},${n(y)}h0`); // oxlint-disable-line ex-grid/no-stand-in-default -- the first dot of its band begins the path
    }
    return [...dots].map(([band, d]) => element('path', [['class', 'ex-chart-navigator-dots'], ['d', d],
        ...(band === undefined ? [] : [['stroke', `var(--_ex-chart-${colourDiverging ? 'diverge' : 'heat'}-${String(band)})`] as const])])).join('');
};

/**
 * What a Navigator draws of a chart laid out whole (ADR-0934), where it lies in the first panel: its areas, bars, boxes, candles, cells and lines, and a dot
 * for each mark. What is read and not seen at a glance is left out, and a column of X or O, which nobody could tell there, is the bar it is in a low plot (ADR-0943).
 */
export function navigatorMarkup(scene: ChartScene, lineHeight: number): string {
    if (scene.heatMap !== null) {
        return cellsMarkup(scene.heatMap);
    }
    const panel = elementAt(scene.panels, 0);
    const { plot, series } = panel;
    const drawn = (piece: SeriesPiece): string => seriesMarkup({
        ...piece, markers: [], extrapolated: [], bricks: columnsAsBars(piece.bricks), boxes: piece.boxes.map(b => ({ ...b, meanY: null, beyondY: [], dots: [] })),
        spans: piece.spans.map(s => (s.paired ? { ...s, fromY: null, toY: null } : s)),
    }, plot, lineHeight, scene.down) + (piece.markers.length === 0 ? '' : element('g', [['class', lookClasses(piece.look)]], dotsMarkup(piece)));
    const [beside, lines] = [series.filter(standsBeside), series.filter(p => !standsBeside(p))];
    return series.filter(p => p.areas.length > 0).map(p => areasMarkup(p, scene.down)).join('') + beside.map(p => joinsMarkup(p, scene.down) + drawn(p)).join('')
        + [...lines.filter(p => p.stacked), ...lines.filter(p => !p.stacked)].map(drawn).join('') + (leavesOut(panel) ? breaksMarkup(panel, lineHeight) : '');
}

// Each column's marks, which follow one another, as one bar over them all; a brick is a bar already.
function columnsAsBars(placed: readonly PlacedBrick[]): readonly PlacedBrick[] {
    const bars: PlacedBrick[] = [];
    for (const b of placed) {
        const last = bars.at(-1);
        if (b.shape === 'bar' || last?.position !== b.position) {
            bars.push({ ...b, shape: 'bar' });
        } else {
            bars[bars.length - 1] = { ...last, topY: Math.min(last.topY, b.topY), footY: Math.max(last.footY, b.footY) };
        }
    }
    return bars;
}

/** A dot on the guide, where a series' value stands at the pointer's position. */
export interface GuideDot {
    readonly y: number;
    readonly look: SeriesLook;
    /** Whether its series is the one the keyboard or the pointer is on (ADR-0930, ADR-0931). */
    readonly current: boolean;
}

/**
 * The guide at the pointer's position, across every panel from `start` to `end`, and the dots of the pointer's panel
 * (ADR-0270): upright, or along the row where the positions run down (ADR-0753).
 */
export function guideMarkup(x: number | null, start: number, end: number, dots: readonly GuideDot[], lineHeight: number, down: boolean): string {
    if (x === null) {
        return '';
    }
    const [x1, x2, y1, y2] = down ? [start, end, x, x] : [x, x, start, end];
    const line = element('line', [['class', 'ex-chart-guide-line'], ['x1', n(x1)], ['x2', n(x2)], ['y1', n(y1)], ['y2', n(y2)]]);
    const circles = dots.map(d => element('circle', [['class', `ex-chart-dot ${lookClasses(d.look)}`],
        ['cx', n(down ? d.y : x)], ['cy', n(down ? x : d.y)], ['r', n(lineHeight / (d.current ? 3 : 5))]]));
    return element('g', [['class', 'ex-chart-guide']], line + circles.join(''));
}

const filledBox = (cls: string, { x, y, width, height }: Box): string =>
    element('rect', [['class', cls], ['x', n(x)], ['y', n(y)], ['width', n(width)], ['height', n(height)], ['rx', '2']]);

/** The Crosshair (ADR-0818): the level through the pointer's panel, the line up through it where no guide stands there, and what the axes say. */
export function crosshairMarkup(plot: Box, { x, y }: { readonly x: number | null; readonly y: number | null }, readings: readonly AxisReading[], down: boolean): string {
    const right = plot.x + plot.width;
    const foot = plot.y + plot.height;
    const upright = (at: number): string => straight('ex-chart-crosshair-line', at, plot.y, at, foot);
    const level = (at: number): string => straight('ex-chart-crosshair-line', plot.x, at, right, at);
    const lines = (x === null ? '' : down ? level(x) : upright(x)) + (y === null ? '' : down ? upright(y) : level(y));
    const boxes = readings.map(({ box, covered, text }) =>
        [...covered, box].map(under => filledBox('ex-chart-crosshair-ground', under)).join('') + filledBox('ex-chart-crosshair-box', box)
        + element('text', [['class', 'ex-chart-crosshair-text'], ['x', n(box.x + box.width / 2)], ['y', n(box.y + box.height / 2)], ['dy', '0.35em'], ['text-anchor', 'middle']], escapeText(text)));
    return element('g', [['class', 'ex-chart-crosshair']], lines + boxes.join(''));
}

/** The band a drag across the plot draws (ADR-0273). */
export function bandMarkup(span: readonly [from: number, to: number] | null, start: number, end: number, down: boolean): string {
    if (span === null) {
        return '';
    }
    const [from, to] = span;
    const least = Math.min(from, to);
    const length = Math.abs(to - from);
    const [x, y, width, height] = down ? [start, least, end - start, length] : [least, start, length, end - start];
    return element('rect', [['class', 'ex-chart-band'], ['x', n(x)], ['y', n(y)], ['width', n(width)], ['height', n(height)]]);
}

/** Where the tooltip stands, whether it opens to the left of there and above it, and how wide the chart is. */
export interface TooltipPlace {
    readonly width: number;
    readonly left: number;
    readonly top: number;
    readonly flip: boolean;
    readonly above: boolean;
}

/** The style that stands a tooltip at `left`, or ends it there where it opens to the left. Held by its right edge there, it
 * is as wide as its words ask and the room to the left allows; held by its left edge and moved, it had only the room to
 * the right, a sliver at the chart's end (ADR-0270). */
export const tooltipAt = (left: number, flip: boolean): string => (flip ? `right:calc(100% - ${n(left)}px)` : `left:${n(left)}px`);

/** Beside a box that would miss points its Chart Source did not send, why it chooses none (ADR-0935, spine rule 1). */
export function boxRefusalMarkup(text: string, { x, y }: { readonly x: number; readonly y: number }, width: number, lineHeight: number): string {
    return element('div', [['class', 'ex-chart-tooltip ex-chart-box-refused'], ['role', 'status'],
        ['style', `${tooltipAt(x, x > width / 2)};top:${n(y)}px;line-height:${n(lineHeight)}px`]], escapeText(text));
}

/**
 * The tooltip (ADR-0270): the position, then a line per series, then "and M more series", and what happened there, each Event Mark
 * with its text wrapped under its name (ADR-0815), as HTML. The line of `current`, the series the keyboard is on, stands out (ADR-0930).
 */
export function tooltipMarkup(reading: ChartReading | null, current: string | null, place: TooltipPlace, lineHeight: number, more: (count: number) => string,
    moreEvents: (count: number) => string, hint: string | null): string {
    if (reading === null) {
        return '';
    }
    const lh = lineHeight;
    let out = element('div', [['class', 'ex-chart-tooltip-position']], escapeText(reading.position));
    for (const line of reading.lines) {
        const swatch = element('svg', [['class', 'ex-chart-swatch'], ['width', n(lh * 1.5)], ['height', n(lh)], ['aria-hidden', 'true']],
            line.cell === null ? swatchMarkup({ ...line, unjoined: line.kind === 'observation' }, 0, lh / 2, lh) : cellSwatchMarkup(line.cell, line.kind, lh));
        const note = line.note === null ? '' : element('span', [['class', 'ex-chart-tooltip-note']], escapeText(line.note));
        out += element('div', [['class', `ex-chart-tooltip-line ${lookClasses(line.look)}${line.id === current && reading.lines.length > 1 ? ' ex-chart-tooltip-current' : ''}`], ['data-series', line.id]],
            swatch
            + element('span', [['class', 'ex-chart-tooltip-name']], escapeText(line.name))
            // oxlint-disable-next-line ex-grid/no-stand-in-default -- ADR-0270: a series with no value at the position shows a dash, its note saying why
            + element('span', [['class', 'ex-chart-tooltip-value']], escapeText(line.value ?? '–'))
            + note);
    }
    for (const column of reading.columns) {
        out += element('div', [['class', `ex-chart-tooltip-line ex-chart-tooltip-column${column.read ? ' ex-chart-tooltip-current' : ''}`]],
            element('span', [['class', 'ex-chart-tooltip-name']], escapeText(column.name))
            // oxlint-disable-next-line ex-grid/no-stand-in-default -- ADR-0949: a row without a value on a column shows a dash there, as a series without one does (ADR-0270)
            + element('span', [['class', 'ex-chart-tooltip-value']], escapeText(column.value ?? '–')));
    }
    if (reading.more > 0) {
        out += element('div', [['class', 'ex-chart-tooltip-more']], escapeText(more(reading.more)));
    }
    for (const total of reading.totals) {
        out += element('div', [['class', 'ex-chart-tooltip-line ex-chart-tooltip-total']],
            element('span', [['class', 'ex-chart-swatch'], ['style', `width:${n(lh * 1.5)}px`]])
            + element('span', [['class', 'ex-chart-tooltip-name']], escapeText(total.name))
            // oxlint-disable-next-line ex-grid/no-stand-in-default -- ADR-0750, ADR-0751: a stack or a walk that lacks a value has no total and shows a dash, its note naming what is missing
            + element('span', [['class', 'ex-chart-tooltip-value']], escapeText(total.value ?? '–'))
            + (total.note === null ? '' : element('span', [['class', 'ex-chart-tooltip-note']], escapeText(total.note))));
    }
    const widest: readonly [string, string] = ['style', `max-width:${n(eventTextWidth(lh, place.width))}px`];
    for (const event of reading.events) {
        const swatch = element('svg', [['class', 'ex-chart-swatch'], ['width', n(lh * 1.5)], ['height', n(lh)], ['aria-hidden', 'true']],
            element('circle', [['class', 'ex-chart-event-dot'], ['cx', n(lh * 0.75)], ['cy', n(lh / 2)], ['r', n(eventRadius(lh))]]));
        out += element('div', [['class', `ex-chart-tooltip-event ${eventClass(event.tone)}`], widest],
            swatch
            + element('span', [['class', 'ex-chart-tooltip-name']], escapeText(event.name))
            + (event.position === null ? '' : element('span', [['class', 'ex-chart-tooltip-note']], escapeText(event.position))));
        if (event.text !== null) {
            out += element('div', [['class', 'ex-chart-tooltip-text'], widest], escapeText(event.text));
        }
    }
    if (reading.moreEvents > 0) {
        out += element('div', [['class', 'ex-chart-tooltip-more']], escapeText(moreEvents(reading.moreEvents)));
    }
    if (hint !== null) {
        out += element('div', [['class', 'ex-chart-tooltip-hint']], escapeText(hint));
    }
    return element('div', [
        ['class', `ex-chart-tooltip${place.above ? ' ex-chart-tooltip-above' : ''}`],
        ['style', `${tooltipAt(place.left, place.flip)};top:${n(place.top)}px;line-height:${n(lh)}px`],
    ], out);
}
