// Where the dials of a gauge stand (ADR-0959): a dial for each name, or a ring of one, all of one size and on one scale, with the arc, the needle and the
// texts of each. The port of the C# engine's `GaugeLayout`, held to it by the shared cases under tests/cases/chart/.
import type { BareScale } from './bare-scale';
import { gaugeNotes, gaugeReadings, gaugeScale, gaugeWords, type GaugeAsked, type GaugeReading, type GaugeWords } from './gauges';
import type { Box, ChartMetricsResolved } from './metrics';
import type { ChartAxis, ChartSeries, ChartValue, GaugeShape, ReferenceLine, ReferenceTone } from './model';
import { elementAt } from './must';
import { greatest } from './numbers';
import { onCircle } from './round';
import type { StageCorner } from './stage-layout';
import { labelName } from './values';
import { wholeWords } from './wrapped-text';

/** Where the arc of a form begins and ends, in turns clockwise from the top: three quarters of a turn, open at the foot, or on rings before the top, where their names stand. */
const reach: Readonly<Record<GaugeShape, readonly [begins: number, ends: number]>> = { dials: [-0.375, 0.375], rings: [0, 0.75] };

/** How far below its middle a dial's arc ends, of its radius. */
const foot = Math.SQRT1_2;

/** A dial's hole, of its radius, and what the innermost ring goes round. */
const dialHole = 0.78;
const ringsHole = 0.25;

/** The least of what the innermost ring goes round, of the rings' radius: as near the middle as they come to be wide enough for their names. */
const leastRingsHole = 0.12;

/** How far apart in lines of text two names of rings stand at the least. */
const namesApart = 0.95;

/** The most lines a dial's name is broken in, between its words. */
const mostNameLines = 2;

/** How much of the way from a ring to the next the ring takes. */
const ringShare = 0.7;

/** The least radius of a dial in lines of text, and the least a ring is thick with what parts it from the next, in CSS pixels. */
const leastRadius = 2;
const leastPitch = 4;

/** How much of a dial's size the numbers around it may cost it. */
const bareShare = 0.75;

/** What a band beside the scale takes in lines of text, with what parts it from the arc in CSS pixels. */
const bandLines = 0.3;
const bandGap = 2;

/** The largest a dial's value is written, in lines of the chart's text and of its hole's radius, and the steps it is made smaller by. */
const largest = 4;
const largestShare = 0.55;
const smaller = 0.25;

/** How far a needle's foot lies within its arc's hole, of the arc's radius. */
export const needleFoot = 0.14;

/** The least of an arc drawn for a value that is not zero, in CSS pixels. */
const leastArc = 1;

/** A text of a gauge: a name, its value, what is under that, or a number of the scale (ADR-0959). */
export interface GaugeText {
    /** The text, whole. */
    readonly text: string;
    /** Where it is written across, in CSS pixels: its start, its middle or its end. */
    readonly x: number;
    /** The middle of it down. */
    readonly y: number;
    /** What stands at `x`. */
    readonly anchor: 'start' | 'middle' | 'end';
    /** What it says. */
    readonly says: 'name' | 'value' | 'under' | 'scale';
    /** How many times as large as the chart's other text it is written. */
    readonly size: number;
}

/** Two circles around one middle, in CSS pixels, and what lies between them. */
export interface GaugeRim {
    /** The outer radius. */
    readonly radius: number;
    /** The inner one. */
    readonly hole: number;
}

/** A stretch of a circle, in turns clockwise from the top. */
export interface GaugeArc {
    /** Where it begins. */
    readonly from: number;
    /** Where it ends. */
    readonly to: number;
}

/** A dial of a gauge, with the scale written round it. */
export interface PlacedDial {
    /** Its middle. */
    readonly middle: StageCorner;
    /** The ring its arcs are on, or that all of its rings are within. */
    readonly rim: GaugeRim;
    /** Where the bands of the Reference Lines stand beside it, or `null` where there are none. */
    readonly bands: GaugeRim | null;
    /** The name over it, and the numbers of the scale there is room for. */
    readonly texts: readonly GaugeText[];
}

/** What a gauge reads at a name, as drawn. */
export interface PlacedGaugeReading {
    /** The series. */
    readonly seriesId: string;
    /** The name, as its place on the axis. */
    readonly position: number;
    /** The place of its point among the series', or `null` where the series has none there. */
    readonly point: number | null;
    /** Its value, or `null` where it is missing. */
    readonly value: ChartValue | null;
    /** What it is of its target, or `null` where there is no share. */
    readonly share: number | null;
    /** The dial it is on, as its place among them. */
    readonly dial: number;
    /** The ring it is on. */
    readonly rim: GaugeRim;
    /** Its arc, or `null` where nothing is drawn, or what is drawn is a needle. */
    readonly arc: GaugeArc | null;
    /** Where a Level's needle points, in turns, or `null`. */
    readonly needle: number | null;
    /** The middle of its arc, where the needle points, or the middle of its dial. */
    readonly middle: StageCorner;
    /** Its value and what it is of, and on a ring its name, where there is room. */
    readonly texts: readonly GaugeText[];
}

/** A Reference Line on the scale of a gauge, in turns clockwise from the top. */
export interface PlacedGaugeLine {
    /** Its name and value. */
    readonly says: string;
    /** Its tone, or `null`. */
    readonly tone: ReferenceTone | null;
    /** Whether it is a band, and not a line. */
    readonly band: boolean;
    /** Where it begins. */
    readonly from: number;
    /** Where it ends; where it begins for a line. */
    readonly to: number;
}

/** A gauge, laid out (ADR-0959). */
export interface PlacedGauge {
    /** The form. */
    readonly as: GaugeShape;
    /** Where every arc's scale begins, in turns clockwise from the top. */
    readonly begins: number;
    /** Where it ends. */
    readonly ends: number;
    /** Where zero is, where it is neither end of the scale, or `null`. */
    readonly zero: number | null;
    /** Where the whole of a target is, or `null` for a series with none. */
    readonly whole: number | null;
    /** The numbers written round each dial, in turns; none where only the ends or nothing has room. */
    readonly ticks: readonly number[];
    /** The Reference Lines. */
    readonly lines: readonly PlacedGaugeLine[];
    /** The dials, one for all the rings; none where they do not fit. */
    readonly dials: readonly PlacedDial[];
    /** What is read at each name, in the axis' order; none where the dials do not fit. */
    readonly readings: readonly PlacedGaugeReading[];
}

/** What a gauge is laid out from. */
export interface GaugeRoom {
    readonly axis: ChartAxis;
    readonly drawing: GaugeAsked;
    /** The series, or `undefined` where it is hidden. */
    readonly series: ChartSeries | undefined;
    readonly lines: readonly ReferenceLine[];
    readonly box: Box;
    readonly metrics: ChartMetricsResolved;
    /** The series on whose scale it is read, where that is not its own: the one it is on its way to (ADR-0963). */
    readonly scaledAs?: ChartSeries | undefined;
}

/** A gauge laid out, with what the Notes say of it. */
export interface LaidGauge {
    readonly gauge: PlacedGauge;
    readonly notes: readonly string[];
}

interface Laying {
    readonly s: ChartSeries;
    readonly axis: ChartAxis;
    readonly readings: readonly GaugeReading[];
    readonly scale: BareScale;
    readonly box: Box;
    readonly lh: number;
    readonly textWidth: (text: string) => number;
    /** Where a value stands, in turns. */
    readonly turnOf: (value: number) => number;
    /** What the bands take beside the arc. */
    readonly beside: number;
}

interface Laid {
    readonly dials: readonly PlacedDial[];
    readonly readings: readonly PlacedGaugeReading[];
    readonly ticks: readonly number[];
    readonly notes: readonly string[];
}

/** Lays a gauge out as it is asked for. */
export function layGauge({ axis, drawing, series: s, lines, box, metrics: { lineHeight: lh, textWidth }, scaledAs }: GaugeRoom): LaidGauge {
    const { as } = drawing;
    const [begins, ends] = reach[as];
    const none = Object.freeze([]);
    if (s === undefined || axis.labels.length === 0) {
        return { gauge: Object.freeze({ as, begins, ends, zero: null, whole: null, ticks: none, lines: none, dials: none, readings: none }), notes: none };
    }
    const own = gaugeReadings(axis, s);
    const scale = gaugeScale(axis, s, drawing, scaledAs === undefined ? own : gaugeReadings(axis, scaledAs), lines);
    // On its own scale every value has a place, and on another's one beyond it is at its end.
    const readings = scaledAs === undefined ? own : own.map(r => (r.at === null ? r : Object.freeze({ ...r, at: Math.min(Math.max(r.at, scale.from), scale.to) })));
    const turnOf = (value: number): number => begins + (value - scale.from) / (scale.to - scale.from) * (ends - begins);
    const placed = scale.lines.map(({ line: { tone = null, at }, says, from, to }): PlacedGaugeLine => Object.freeze({ says, tone, band: at === undefined, from: turnOf(from), to: turnOf(to) }));
    const beside = placed.some(l => l.band) ? bandGap + bandLines * lh : 0;
    const { dials, readings: read, ticks, notes } = (as === 'rings' ? layRings : layDials)({ s, axis, readings, scale, box, lh, textWidth, turnOf, beside });
    return {
        gauge: Object.freeze({
            as, begins, ends, zero: scale.from < 0 && scale.to > 0 ? turnOf(0) : null, whole: s.target === undefined ? null : turnOf(1),
            ticks: Object.freeze(ticks), lines: Object.freeze(placed), dials: Object.freeze(dials), readings: Object.freeze(read),
        }),
        notes: [...gaugeNotes(axis, s, drawing, readings), ...scale.notes, ...notes],
    };
}

const textOf = (text: string, x: number, y: number, anchor: GaugeText['anchor'], says: GaugeText['says'], size = 1): GaugeText => Object.freeze({ text, x, y, anchor, says, size });

// A number of the scale, beside the place it says on a circle.
function numberAt(text: string, middle: StageCorner, radius: number, turn: number, lh: number): GaugeText {
    const [across, down] = onCircle({ x: 0, y: 0 }, 1, turn);
    const anchor = Math.abs(across) < 0.2 ? 'middle' : across > 0 ? 'start' : 'end';
    return textOf(text, middle.x + across * (radius + lh * 0.3), middle.y + down * (radius + lh * 0.6), anchor, 'scale');
}

// Whether no two texts, each beside the one before, touch.
const areApart = (texts: readonly GaugeText[], lh: number, textWidth: (text: string) => number): boolean => texts.every((own, i) => {
    const before = texts[i - 1];
    if (before === undefined) {
        return true;
    }
    const leftOf = ({ text, x, anchor }: GaugeText): number => x - (anchor === 'start' ? 0 : textWidth(text) / (anchor === 'end' ? 1 : 2));
    const gap = Math.max(leftOf(own), leftOf(before)) - Math.min(leftOf(own) + textWidth(own.text), leftOf(before) + textWidth(before.text));
    return Math.abs(own.y - before.y) >= lh || gap >= lh / 2;
});

const bandsOf = ({ beside, lh }: Laying, radius: number): GaugeRim | null =>
    (beside === 0 ? null : Object.freeze({ radius: radius + bandGap + bandLines * lh, hole: radius + bandGap }));

// What is read at a name, its arc or its needle on `rim`.
function placedReading({ s, turnOf }: Laying, { position, point, value, share, at }: GaugeReading, dial: number, rim: GaugeRim, centre: StageCorner, texts: readonly GaugeText[]): PlacedGaugeReading {
    const isPlace = s.kind === 'level';
    const mid = (rim.radius + rim.hole) / 2;
    const to = at === null ? null : turnOf(at);
    const zero = turnOf(0);
    // What is next to nothing is seen to be there.
    const long = to === null || at === 0 ? 0 : Math.max(Math.abs(to - zero), leastArc / (2 * Math.PI * mid));
    const arc = to === null || isPlace || long === 0 ? null : Object.freeze(to < zero ? { from: zero - long, to: zero } : { from: zero, to: zero + long });
    const stands = arc !== null ? (arc.from + arc.to) / 2 : isPlace ? to : null;
    const [x, y] = stands === null ? [centre.x, centre.y] : onCircle(centre, mid, stands);
    return Object.freeze({
        seriesId: s.id, position, point, value, share, dial, rim, arc, needle: isPlace ? to : null, middle: Object.freeze({ x, y }), texts: Object.freeze(texts),
    });
}

/** A line of what stands in the middle of a dial, by how far under that middle its own is. */
interface MiddleLine {
    readonly text: string;
    readonly down: number;
    readonly size: number;
    readonly says: 'value' | 'under';
}

/** What stands in the middle of a dial, and whether that is all there is to say. */
interface Middle {
    readonly lines: readonly MiddleLine[];
    readonly isWhole: boolean;
}

// A value that is missing is said in words, which are no size of the others'.
const sizeOf = (own: GaugeWords, size: number): number => (own.lack === 'no value' ? 1 : size);

// What stands in the middle of the dials, all of one size: the largest at which everything has room, what is small in one line or in two, or else at which every
// value has, or else as large as the other text. What has no room at that size is left out, and a dial that lacks a value or a share says so by itself.
function middlesOf(words: readonly GaugeWords[], within: number, lh: number, textWidth: (text: string) => number): readonly Middle[] {
    const linesOf = ({ large, small, lack }: GaugeWords, size: number, isParted: boolean): readonly MiddleLine[] => {
        const under = small.length === 0 ? [] : isParted ? small : [small.join(' ')];
        const top = -(size + under.length) * lh / 2;
        return [
            { text: large, down: top + size * lh / 2, size, says: lack === 'no value' ? 'under' : 'value' },
            ...under.map((text, i): MiddleLine => ({ text, down: top + (size + i + 0.5) * lh, size: 1, says: 'under' })),
        ];
    };
    const fits = ({ text, down, size }: Omit<MiddleLine, 'says'>): boolean => Math.hypot(size * textWidth(text) / 2, Math.abs(down) + 0.4 * size * lh) <= within;
    const most = Math.max(1, Math.min(largest, Math.floor(within * largestShare / lh / smaller) * smaller));
    for (let size = most; size >= 1; size -= smaller) {
        for (const isParted of [false, true]) {
            const all = words.map(own => linesOf(own, sizeOf(own, size), isParted));
            if (all.every(lines => lines.every(fits))) {
                return all.map(lines => ({ lines, isWhole: true }));
            }
        }
    }
    let bare = most;
    while (bare > 1 && !words.every(({ large }) => fits({ text: large, down: 0, size: bare }))) {
        bare -= smaller;
    }
    return words.map(own => {
        const whole = [false, true].map(isParted => linesOf(own, sizeOf(own, bare), isParted)).find(lines => lines.every(fits));
        if (whole !== undefined) {
            return { lines: whole, isWhole: true };
        }
        const { lack } = own;
        if (lack === null) {
            const lines = linesOf({ ...own, small: [] }, bare, false).filter(fits);
            return { lines, isWhole: own.small.length === 0 && lines.length > 0 };
        }
        const said = [[lack], lack.split(' ')]
            .map(texts => texts.map((text, i): MiddleLine => ({ text, down: (i + 0.5 - texts.length / 2) * lh, size: 1, says: 'under' })))
            .find(lines => lines.every(fits));
        return { lines: said === undefined ? [] : said, isWhole: said !== undefined && lack === 'no value' };
    });
}

const countedNotes = (unnamed: number, unwritten: number, on: string): readonly string[] => [
    ...(unnamed === 0 ? [] : [`${unnamed === 1 ? '1 name has' : `${String(unnamed)} names have`} no room: point at ${unnamed === 1 ? `its ${on}` : 'one'} to read it.`]),
    ...(unwritten === 0 ? [] : [`${unwritten === 1 ? '1 value has' : `${String(unwritten)} values have`} no room to be written whole: point at ${unwritten === 1 ? `its ${on}` : 'one'} to read it.`]),
];

interface Grid {
    readonly columns: number;
    readonly radius: number;
    readonly width: number;
    readonly height: number;
}

/** How the dials stand where a name may have so many lines: their grid, the height over each for its name, and the lines of each name, or `null` where it does not fit. */
interface DialsPlan {
    readonly grid: Grid;
    readonly isNumbered: boolean;
    readonly head: number;
    readonly names: readonly (readonly string[] | null)[];
}

const missing = (plan: DialsPlan): number => plan.names.filter(lines => lines === null).length;

// A dial for each name, in as many columns as make them the largest.
function layDials(laying: Laying): Laid {
    const { s, axis, readings, scale: { ticks }, box, lh, textWidth, turnOf, beside } = laying;
    const count = readings.length;
    const names = readings.map(r => labelName(axis, r.position));
    const isNameless = names.every(name => name.trim() === '');
    const under = 1.25 * lh;
    const gridOf = (head: number, side: number, pole: number): Grid => {
        let best: Grid = { columns: 1, radius: -Infinity, width: 1, height: 1 };
        // The most columns first, so that dials as large in one row as in two stand in one.
        for (let columns = count; columns > 0; columns--) {
            const rows = Math.ceil(count / columns);
            const width = (box.width - lh * (columns - 1)) / columns;
            const height = (box.height - lh * (rows - 1)) / rows;
            const radius = Math.min(width / 2 - side - beside, (height - head - pole - under - beside) / (1 + foot));
            if (radius > best.radius) {
                best = { columns, radius, width, height };
            }
        }
        return best;
    };
    const inner = ticks.slice(1, -1);
    const around = (middle: StageCorner, radius: number): readonly GaugeText[] => inner.map(({ value, text }) => numberAt(text, middle, radius + beside, turnOf(value), lh));
    const planned = (mostLines: number): DialsPlan => {
        const head = isNameless ? 0 : (mostLines + 0.25) * lh;
        const bare = gridOf(head, 0, 0);
        const numbered = gridOf(head, greatest([0, ...inner.map(t => textWidth(t.text))]) + lh / 2, lh);
        const isNumbered = inner.length > 0 && numbered.radius >= Math.max(leastRadius * lh, bare.radius * bareShare) && areApart(around({ x: 0, y: 0 }, numbered.radius), lh, textWidth);
        const grid = isNumbered ? numbered : bare;
        return {
            grid, isNumbered, head, names: names.map(name => {
                const lines = wholeWords(name, grid.width, textWidth);
                return lines === null || lines.length > mostLines ? null : lines;
            }),
        };
    };
    // Every name in one line, or in two where that writes more of them.
    const [inOne, inTwo] = [planned(1), planned(mostNameLines)];
    const { grid: { columns, radius, width, height }, isNumbered, head, names: written } = inTwo.grid.radius >= leastRadius * lh && missing(inTwo) < missing(inOne) ? inTwo : inOne;
    if (radius < leastRadius * lh) {
        return { dials: [], readings: [], ticks: [], notes: [`${count === 1 ? 'The dial does' : `The ${String(count)} dials do`} not fit; widen the chart or make it taller.`] };
    }
    const rim = Object.freeze({ radius, hole: radius * dialHole });
    const pole = isNumbered ? lh : 0;
    // The two ends of the scale, under the ends of the arc.
    const endAt = (radius + rim.hole) / 2 * foot;
    const [low, high] = [elementAt(ticks, 0).text, elementAt(ticks, ticks.length - 1).text];
    const isEnded = (textWidth(low) + textWidth(high)) / 2 + lh / 2 <= 2 * endAt && endAt + Math.max(textWidth(low), textWidth(high)) / 2 <= width / 2 + lh / 4;
    const words = readings.map(r => gaugeWords(s, r));
    // Within the hole, and clear of the foot of a needle.
    const middles = middlesOf(words, rim.hole - (s.kind === 'level' ? radius * needleFoot : 0) - lh / 4, lh, textWidth);
    let [unnamed, unwritten] = [0, 0];
    const laid = readings.map((reading, i) => {
        const x = box.x + i % columns * (width + lh) + width / 2;
        // Dials that leave height over stand in the middle of it.
        const top = box.y + Math.floor(i / columns) * (height + lh) + Math.max(0, height - head - pole - under - beside - radius * (1 + foot)) / 2;
        const middle = Object.freeze({ x, y: top + head + pole + beside + radius });
        const ends = middle.y + radius * foot + lh * 0.7;
        const name = elementAt(written, i);
        unnamed += name === null ? 1 : 0;
        const { lines, isWhole } = elementAt(middles, i);
        unwritten += isWhole ? 0 : 1;
        const dial: PlacedDial = Object.freeze({
            middle, rim, bands: bandsOf(laying, radius),
            texts: Object.freeze([
                // The last line of each next to its dial.
                ...(name === null ? [] : name.map((line, at) => textOf(line, x, top + head - (name.length - at - 0.25) * lh, 'middle', 'name'))),
                ...(isEnded ? [textOf(low, x - endAt, ends, 'middle', 'scale'), textOf(high, x + endAt, ends, 'middle', 'scale')] : []),
                ...(isNumbered ? around(middle, radius) : []),
            ]),
        });
        return { dial, reading: placedReading(laying, reading, i, rim, middle, lines.map(({ text, down, size, says }) => textOf(text, x, middle.y + down, 'middle', says, size))) };
    });
    return {
        dials: laid.map(l => l.dial), readings: laid.map(l => l.reading), ticks: isNumbered ? inner.map(t => turnOf(t.value)) : [],
        notes: [...(isEnded ? [] : [`The scale of ${count === 1 ? 'the' : 'each'} dial runs from ${low} to ${high}.`]), ...countedNotes(unnamed, unwritten, 'dial')],
    };
}

// A ring of one dial for each name, the first the outermost, its name and its value before where it begins.
function layRings(laying: Laying): Laid {
    const { s, axis, readings, scale: { ticks }, box, lh, textWidth, turnOf, beside } = laying;
    const count = readings.length;
    const radiusWith = (numbers: readonly { readonly text: string }[]): number =>
        Math.min(box.width / 2 - greatest(numbers.map(t => textWidth(t.text))) - lh / 2, box.height / 2 - lh * 1.1) - beside;
    const around = (middle: StageCorner, radius: number, numbers: BareScale['ticks']): readonly GaugeText[] => numbers.map(({ value, text }) => numberAt(text, middle, radius + beside, turnOf(value), lh));
    const ends = [elementAt(ticks, 0), elementAt(ticks, ticks.length - 1)];
    const isNumbered = radiusWith(ticks) >= radiusWith(ends) * bareShare && areApart(around({ x: 0, y: 0 }, radiusWith(ticks), ticks), lh, textWidth);
    const numbers = isNumbered ? ticks : ends;
    const radius = radiusWith(numbers);
    // Rings that leave no room for a name each at their start come nearer the middle, where that gives it to them.
    const named = radius - count * lh * namesApart;
    const hole = named >= radius * leastRingsHole ? Math.min(radius * ringsHole, named) : radius * ringsHole;
    const pitch = (radius - hole) / count;
    if (radius < leastRadius * lh || pitch < leastPitch) {
        return { dials: [], readings: [], ticks: [], notes: [`${count === 1 ? 'The ring does' : `The ${String(count)} rings do`} not fit; widen the chart or make it taller.`] };
    }
    const middle = Object.freeze({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    const words = readings.map(r => { const { large, lack } = gaugeWords(s, r); return lack === null ? large : lack; });
    const isWritten = pitch >= lh * namesApart - 1e-9;
    const valuesWide = greatest(words.map(textWidth));
    const [valueAt, nameAt] = [middle.x - lh * 0.4, middle.x - lh * 0.9 - valuesWide];
    const isValued = isWritten && valueAt - valuesWide >= box.x;
    let unnamed = 0;
    const read = readings.map((reading, i) => {
        const outer = radius - (i + (1 - ringShare) / 2) * pitch;
        const y = middle.y - outer + pitch * ringShare / 2;
        const name = labelName(axis, reading.position);
        const isNamed = isValued && nameAt - textWidth(name) >= box.x;
        unnamed += isNamed ? 0 : 1;
        return placedReading(laying, reading, 0, Object.freeze({ radius: outer, hole: outer - pitch * ringShare }), middle, [
            ...(isNamed && name.trim() !== '' ? [textOf(name, nameAt, y, 'end', 'name')] : []),
            ...(isValued ? [textOf(elementAt(words, i), valueAt, y, 'end', reading.at === null ? 'under' : 'value')] : []),
        ]);
    });
    return {
        dials: [Object.freeze({ middle, rim: Object.freeze({ radius, hole }), bands: bandsOf(laying, radius), texts: Object.freeze(around(middle, radius, numbers)) })],
        readings: read, ticks: isNumbered ? ticks.slice(1, -1).map(t => turnOf(t.value)) : [], notes: countedNotes(unnamed, isValued ? 0 : count, 'ring'),
    };
}

/** What a gauge reads at a place of the plot, as its place among what it reads, or −1: that of the dial there, or of the ring. */
export function gaugeAt({ as, dials, readings }: PlacedGauge, x: number, y: number): number {
    return readings.findIndex(({ dial, rim }) => {
        const { middle, rim: whole } = elementAt(dials, dial);
        const away = Math.hypot(x - middle.x, y - middle.y);
        const between = (rim.radius - rim.hole) * (1 / ringShare - 1) / 2;
        return as === 'dials' ? away <= whole.radius : away > rim.hole - between && away <= rim.radius + between;
    });
}
