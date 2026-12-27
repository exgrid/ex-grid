// Where a polar chart draws its names and its values (ADR-0960): a spoke for each name, clockwise from the top, the rings of the one scale they share, and on them the
// shapes of Levels or the bars of Amounts. The port of the C# engine's `PolarLayout`, held to it by the shared cases under tests/cases/chart/.
import type { BareScale } from './bare-scale';
import { placesOf } from './bars';
import type { Box, ChartMetricsResolved } from './metrics';
import type { ChartAxis, ChartSeries, PolarDrawing, ReferenceLine } from './model';
import { defined, elementAt } from './must';
import { least } from './numbers';
import type { PlacedPolar, PlacedPolarLine, PlacedPolarPiece, PlacedPolarShape, PolarText } from './placed-polar';
import type { StageCorner } from './placed-stages';
import { nameLines, namesAround, radiusWithin } from './names-around';
import { polarNotes, polarReadings, polarScale, readingsOf, type PolarReadings, type PolarShape } from './polars';
import { onCircle } from './round';

/** How far a name stands from the outermost ring, in lines of text. */
const nameGap = 0.55;

/** How far a ring's number stands from the spoke it is written beside, in lines of text. */
const numberGap = 0.35;

/** How far within the ring the bars stand on its number is, in lines of text. */
const withinLines = 0.75;

/** The least between two rings, in lines of text, for each to have its number, and the most steps the scale is read in. */
const ringLines = 1.3;
const mostSteps = 5;

/** The ring the bars stand on, of the outermost one's radius. */
const holeShare = 0.3;

/** What the bars at one name take of the ring they stand on, and one of them of its own place there. */
const nameShare = 0.8;
const barShare = 0.92;

/** The widest a bar is, of the outermost ring's radius, and the narrowest, in CSS pixels. */
const widestShare = 0.14;
const narrowest = 1;

/** What a polar chart is laid out from. */
export interface PolarRoom {
    readonly axis: ChartAxis;
    readonly drawing: PolarDrawing;
    readonly all: readonly ChartSeries[];
    readonly visible: readonly ChartSeries[];
    readonly lines: readonly ReferenceLine[];
    readonly box: Box;
    readonly metrics: Pick<ChartMetricsResolved, 'lineHeight' | 'textWidth'>;
    /** The series on whose scale they are drawn, where that is not their own: those they are on their way to (ADR-0963). */
    readonly scaledAs?: readonly ChartSeries[] | undefined;
}

/** Lays the names of a chart out around a middle, and what its series are at them. */
export function layPolar({ axis, drawing, all, visible, lines, box, metrics: { lineHeight: lh, textWidth }, scaledAs }: PolarRoom): { readonly polar: PlacedPolar; readonly notes: readonly string[] } {
    const as: PolarShape = all.some(s => s.kind === 'amount') ? 'bars' : 'shapes';
    const count = axis.labels.length;
    const centre: StageCorner = Object.freeze({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    const none = Object.freeze([]);
    const nothing: PlacedPolar = Object.freeze({
        as, centre, radius: 0, hole: 0, spokes: none, straight: as === 'shapes', width: 0, scale: ['', ''] as const, rings: none, lines: none, texts: none, unnamed: 0, pieces: none, shapes: none, fill: false,
    });
    if (visible.length === 0 || count === 0) {
        return { polar: nothing, notes: none };
    }
    const readings = polarReadings(axis, visible, all);
    const scaling = scaledAs === undefined ? readings : polarReadings(axis, scaledAs, all);
    const spokes = axis.labels.map((_, i) => i / count);
    const names = axis.labels.map((name, i) => ({ turn: elementAt(spokes, i), weight: 1, ...nameLines(name, box.width, textWidth) }));
    const radius = radiusWithin(names, box, lh, nameGap * lh);
    const hole = as === 'bars' ? radius * holeShare : 0;
    const lanes = lanesOf(visible, count, radius, hole);
    const awayOn = ({ from, to }: BareScale, value: number): number => hole + (value - from) / (to - from) * (radius - hole);
    // In as many steps as leave room for a number at each ring.
    const scaleIn = (steps: number): BareScale => polarScale(axis, all, scaling, drawing, lines, steps);
    // A ring's number stands beside the first spoke, on which the first of every shape's corners stands, or between the bars of the last name and of the first, that of the ring they stand on
    // clear of their feet; inside the chart.
    const numbersOf = (own: BareScale): readonly PolarText[] => own.ticks.map(({ value, text }, i) => {
        const [x, y] = onCircle(centre, as === 'bars' && i === 0 ? Math.max(0, hole - withinLines * lh) : awayOn(own, value), as === 'bars' ? -0.5 / count : 0);
        const wide = textWidth(text);
        return Object.freeze(as === 'bars' ? { text, x: Math.max(box.x + wide / 2, x), y, anchor: 'middle', says: 'scale' } : { text, x: Math.max(box.x + wide, x - numberGap * lh), y, anchor: 'end', says: 'scale' });
    });
    const isRoomy = (own: BareScale): boolean => numbersOf(own).every(({ text, x, y }, i, numbers) => {
        const before = numbers[i - 1];
        return before === undefined || Math.abs(y - before.y) >= ringLines * lh || (as === 'bars' && Math.abs(x - before.x) >= (textWidth(text) + textWidth(before.text) + lh) / 2);
    });
    let steps = mostSteps;
    while (steps > 1 && !isRoomy(scaleIn(steps))) {
        steps--;
    }
    const scale = scaleIn(steps);
    const { ticks } = scale;
    // On their own scale every value has a place, and on another's one beyond it is at its end.
    const awayAt = (value: number): number => awayOn(scale, scaledAs === undefined ? value : Math.min(Math.max(value, scale.from), scale.to));
    const said = [...polarNotes(axis, visible, as, readings, scale), ...scale.notes];
    const ends = [elementAt(ticks, 0).text, elementAt(ticks, ticks.length - 1).text] as const;
    if (radius < 2 * lh || (as === 'bars' && lanes.width < narrowest)) {
        return { polar: Object.freeze({ ...nothing, scale: ends }), notes: [...said, `${as === 'bars' ? 'The bars do' : 'The chart does'} not fit around a middle; make the chart larger.`] };
    }
    const zero = scale.from < 0 && scale.to > 0 && ticks.every(t => t.value !== 0) ? [{ value: 0, radius: awayAt(0) }] : [];
    const rings = [...ticks.map(({ value }) => ({ value, radius: awayAt(value) })), ...zero].filter(r => r.radius > 0).toSorted((a, b) => a.radius - b.radius);
    const written = numbersOf(scale);
    const taken = written.map(({ text, x, y, anchor }): Box => ({ x: x - textWidth(text) / (anchor === 'middle' ? 2 : 1), y: y - lh / 2, width: textWidth(text), height: lh }));
    const named = namesAround(names, centre, radius, box, lh, nameGap * lh, taken);
    const unnamed = axis.labels.filter((name, i) => name.trim() !== '' && elementAt(named, i).length === 0).length;
    const pieces = piecesOf({ visible, readings, spokes, laneOf: lanes.laneOf, awayAt, centre, resting: (hole + radius) / 2 });
    return {
        polar: Object.freeze({
            as, centre, radius, hole, spokes: Object.freeze(spokes), straight: as === 'shapes' && count > 2, width: lanes.width, scale: ends, rings: Object.freeze(rings.map(r => Object.freeze(r))),
            lines: Object.freeze(scale.lines.map(({ line: { tone = null, at }, says, from, to }): PlacedPolarLine => Object.freeze({ says, tone, band: at === undefined, from: awayAt(from), to: awayAt(to) }))),
            texts: Object.freeze([...written, ...named.flat().map((own): PolarText => Object.freeze({ ...own, says: 'name' }))]),
            unnamed, pieces: Object.freeze(pieces), shapes: Object.freeze(as === 'bars' ? [] : visible.map((s, i) => shapeOf(s.id, pieces.filter((_, at) => at % visible.length === i)))), fill: drawing.fill === true,
        }),
        notes: [...said, ...(unnamed === 0 ? [] : [`${unnamed === 1 ? '1 name has' : `${String(unnamed)} names have`} no room: point at ${unnamed === 1 ? 'its spoke' : 'a spoke'} to read it.`])],
    };
}

interface Lanes {
    /** How wide a bar is; 0 for shapes. */
    readonly width: number;
    /** How far beside its name's spoke a series stands, in turns. */
    readonly laneOf: (s: ChartSeries) => number;
}

// The places the bars of one name have side by side on the ring they stand on, each turned to its own place, so that every one is as long as the rings say.
function lanesOf(visible: readonly ChartSeries[], names: number, radius: number, hole: number): Lanes {
    if (hole === 0) {
        return { width: 0, laneOf: () => 0 };
    }
    const { places, count } = placesOf(visible);
    const around = 2 * Math.PI * hole;
    const lane = least([nameShare / names / count, widestShare * radius / around]);
    return { width: lane * around * (count === 1 ? 1 : barShare), laneOf: ({ id }) => (defined(places.get(id), `the place of '${id}'`) - (count - 1) / 2) * lane };
}

interface PieceRoom {
    readonly visible: readonly ChartSeries[];
    readonly readings: PolarReadings;
    readonly spokes: readonly number[];
    readonly laneOf: Lanes['laneOf'];
    readonly awayAt: (value: number) => number;
    readonly centre: StageCorner;
    /** Where the reading stands of a name that has no value. */
    readonly resting: number;
}

const piecesOf = ({ visible, readings, spokes, laneOf, awayAt, centre, resting }: PieceRoom): readonly PlacedPolarPiece[] => spokes.flatMap((spoke, position) => visible.map((s): PlacedPolarPiece => {
    const { point, value, base, end } = elementAt(readingsOf(readings, s), position);
    const turn = spoke + laneOf(s);
    const [from, to] = [base === null ? null : awayAt(base), end === null ? null : awayAt(end)];
    const [x, y] = onCircle(centre, from === null || to === null ? resting : (from + to) / 2, turn);
    return Object.freeze({ seriesId: s.id, position, point, value, turn, from, to, middle: Object.freeze({ x, y }) });
}));

// A line from each value to the next one around, and from the last to the first; where one is missing, it stops on either side of it.
function shapeOf(seriesId: string, own: readonly PlacedPolarPiece[]): PlacedPolarShape {
    const missing = own.findIndex(p => p.to === null);
    const closed = missing < 0 && own.length > 2;
    if (missing < 0) {
        return Object.freeze({ seriesId, lines: Object.freeze(own.length < 2 ? [] : [Object.freeze(own.map(p => p.middle))]), closed });
    }
    const lines: StageCorner[][] = [[]];
    for (const { to, middle } of [...own.slice(missing), ...own.slice(0, missing)]) {
        if (to === null) {
            lines.push([]);
        } else {
            elementAt(lines, lines.length - 1).push(middle);
        }
    }
    return Object.freeze({ seriesId, lines: Object.freeze(lines.filter(l => l.length > 1).map(l => Object.freeze(l))), closed });
}

/** Where a value `away` from the middle lies along each spoke, one after the other. */
export const cornersAt = ({ centre, spokes }: PlacedPolar, away: number): readonly StageCorner[] => spokes.map(turn => {
    const [x, y] = onCircle(centre, away, turn);
    return { x, y };
});
