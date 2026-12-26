// What the user draws on a chart (ADR-0942): marks in the data's terms, which the page holds and hands back. What they are made of, and what is refused of them,
// is here; where they stand is `sketch-layout`'s, and no event is heard in either.
import { clockOf, momentText } from './day-numbers';
import { roundTrip } from './invariant-text';
import type { AxisSide, ChartAxis, ReferenceTone } from './model';
import { labelName } from './values';

/** What a Sketch is (ADR-0942): a line, an arrow, a line across at a value or through a position, a box, a measured stretch, the levels of a move, or a text at a point. */
export type SketchKind = 'line' | 'arrow' | 'level' | 'upright' | 'area' | 'measure' | 'retracement' | 'note';

/** The kinds, in the order a chart offers them. */
export const sketchKinds: readonly SketchKind[] = Object.freeze(['line', 'arrow', 'level', 'upright', 'area', 'measure', 'retracement', 'note']);

/** An end of a Sketch, in the data's terms: a level's has a value alone and an upright's a position alone. */
export interface SketchEnd {
    /** The position, in the axis' own values: a date's day number with its time, a number, a name's place in the list. */
    readonly at?: number;
    /** On an axis of names, the name it stands at, by which it is found wherever that name goes; the groups' before it, where the names stand in groups. */
    readonly name?: string;
    /** The value, on the Sketch's vertical axis. */
    readonly value?: number;
}

/** A mark the user has drawn on a chart (ADR-0942), in the data's terms: plain JSON, which a page keeps as it is. */
export interface Sketch {
    /** Its identity, unique in its list. */
    readonly id: string;
    /** What it is. */
    readonly kind: SketchKind;
    /** The panel it stands in; the one of no name unless given. */
    readonly panel?: string;
    /** The vertical axis its values are read on; `left` unless given. */
    readonly axis?: AxisSide;
    /** Where it stands, or begins. */
    readonly from: SketchEnd;
    /** Where it ends, for a kind that has two ends. */
    readonly to?: SketchEnd;
    /** What is written on it; required of a note. */
    readonly text?: string;
    /** Its tone, if any, which the theme gives a look. */
    readonly tone?: ReferenceTone;
}

/** Whether a Sketch of `kind` has two ends. */
export const hasTwoEnds = (kind: SketchKind): boolean => kind !== 'level' && kind !== 'upright' && kind !== 'note';

/** Whether the ends of a Sketch of `kind` stand at a position, which a level's does not. */
export const standsAt = (kind: SketchKind): boolean => kind !== 'level';

/** Whether they stand at a value, which an upright's does not. */
export const hasValue = (kind: SketchKind): boolean => kind !== 'upright';

/** The identity of a new Sketch in `list`: the first number none of them has. */
export function nextSketchId(list: readonly Sketch[]): string {
    const taken = new Set(list.map(s => s.id));
    let i = 1;
    while (taken.has(String(i))) {
        i += 1;
    }
    return String(i);
}

/** What an AI is told is drawn on a chart along `axis` (ADR-0966), in the order it was drawn: each Sketch by its kind, its ends as the data writes them, and its text; empty where nothing is. */
export function sketchesSaid(axis: ChartAxis, sketches: readonly Sketch[]): string {
    return sketches.length === 0 ? '' : `Drawn on it: ${sketches.map(sketch => sketchSaid(axis, sketch)).join('; ')}.`;
}

function sketchSaid(axis: ChartAxis, { kind, from, to, text, tone, panel, axis: side }: Sketch): string {
    const end = ({ at, name, value }: SketchEnd): string => {
        const position = name !== undefined ? [name] : at === undefined ? []
            : [axis.values === 'dates' ? momentText(at, clockOf(at)) : axis.values === 'labels' && at in axis.labels ? labelName(axis, at) : roundTrip(at)];
        const said = [...position, ...(value === undefined ? [] : [roundTrip(value)])];
        return said.length === 2 ? `(${said.join(', ')})` : said.join('');
    };
    const stands = to === undefined ? `at ${end(from)}` : `from ${end(from)} to ${end(to)}`;
    return [kind === 'arrow' || kind === 'area' || kind === 'upright' ? `an ${kind}` : `a ${kind}`, stands,
        ...(panel === undefined || panel === '' ? [] : [`in panel "${panel}"`]), ...(side === 'right' ? ['on the right axis'] : []),
        ...(text === undefined || text.trim() === '' ? [] : [`"${text.replaceAll(/\s+/gu, ' ').trim()}"`]), ...(tone === undefined ? [] : [`(${tone})`])].join(' ');
}

/** Refuses an untyped caller's Sketches, by the place in the list of the first that is none (ADR-0942). */
export function checkSketches(value: unknown): asserts value is readonly Sketch[] {
    if (!Array.isArray(value)) {
        throw new TypeError('An ExChart\'s sketches is a list of what is drawn on it (ADR-0942).');
    }
    const ids = new Set<string>();
    for (const [i, sketch] of value.entries()) {
        const refuse = (why: string): never => {
            throw new TypeError(`An ExChart's sketches[${String(i)}] ${why} (ADR-0942).`);
        };
        const { id, kind, panel, axis, from, to, text, tone } = membersOf(sketch);
        if (typeof id !== 'string' || id === '') {
            refuse('has no id, a text no other in the list has');
        } else if (ids.has(id)) {
            refuse(`has the id '${id}', as one before it has`);
        } else {
            ids.add(id);
        }
        const known = sketchKinds.find(k => k === kind);
        if (known === undefined) {
            refuse(`is of a kind that is none of ${sketchKinds.join(', ')}`);
            continue;
        }
        if (panel !== undefined && typeof panel !== 'string') {
            refuse('names its panel by something that is no text');
        }
        if (axis !== undefined && axis !== 'left' && axis !== 'right') {
            refuse('is read on an axis that is neither left nor right');
        }
        if (tone !== undefined && tone !== 'negative' && tone !== 'positive') {
            refuse('has a tone that is neither negative nor positive');
        }
        if (text !== undefined && typeof text !== 'string') {
            refuse('has a text that is none');
        }
        if (known === 'note' && (typeof text !== 'string' || text.trim() === '')) {
            refuse('is a note with no text');
        }
        if (hasTwoEnds(known) !== (to !== undefined)) {
            refuse(hasTwoEnds(known) ? `is a kind with two ends, ${known}, and has no to` : `is a kind with one end, ${known}, and has a to`);
        }
        for (const [name, end] of to === undefined ? [['from', from]] as const : [['from', from], ['to', to]] as const) {
            const why = refusalOfEnd(known, end);
            if (why !== undefined) {
                refuse(`${why}, in its ${name}`);
            }
        }
    }
}

const membersOf = (value: unknown): Readonly<Record<string, unknown>> =>
    typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};

function refusalOfEnd(kind: SketchKind, end: unknown): string | undefined {
    const { at, name, value } = membersOf(end);
    if (name !== undefined && typeof name !== 'string') {
        return 'has a name that is no text';
    }
    if (at !== undefined && !(typeof at === 'number' && Number.isFinite(at))) {
        return 'stands at a position that is no finite number';
    }
    if (value !== undefined && !(typeof value === 'number' && Number.isFinite(value))) {
        return 'has a value that is no finite number';
    }
    if (standsAt(kind) !== (at !== undefined || name !== undefined)) {
        return standsAt(kind) ? 'has no at, the position it stands at' : 'is a level, which stands at no position, and has one';
    }
    if (hasValue(kind) !== (value !== undefined)) {
        return hasValue(kind) ? 'has no value' : 'is an upright, which has no value, and has one';
    }
    return undefined;
}
