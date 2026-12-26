// A scale that is drawn along no axis: a dial's (ADR-0959), and the one read outward from a middle (ADR-0960). The ends asked for are the least it holds, and it says
// its ends, the round numbers between them and the Reference Lines on it. The port of the C# engine's `BareScales`, held to it by the shared cases under tests/cases/chart/.
import { listed } from './distributions';
import type { ReferenceLine } from './model';
import { greatest, least, roundToDigits } from './numbers';
import { endsOf, referenceNotes, sayReference, writeReference } from './reference-lines';
import { digitsOfStep, digitsOfTick, writeTick } from './tick-writing';
import { nice } from './ticks';

/** A place on a bare scale that says its value. */
export interface BareTick {
    readonly value: number;
    readonly text: string;
}

/** A Reference Line on a bare scale: at one value, or from one to another as far as the scale goes. */
export interface BareLine {
    readonly line: ReferenceLine;
    readonly says: string;
    readonly from: number;
    readonly to: number;
}

/** A bare scale. */
export interface BareScale {
    readonly from: number;
    readonly to: number;
    /** Its two ends and the round numbers between them, in order. */
    readonly ticks: readonly BareTick[];
    /** The Reference Lines on it. */
    readonly lines: readonly BareLine[];
    /** What the Notes say of it. */
    readonly notes: readonly string[];
}

/** What a bare scale holds. */
export interface BareHeld {
    /** The values read on it, each with the name a Note says it by. */
    readonly values: readonly { readonly at: number; readonly name: string }[];
    /** The ends that were asked for. */
    readonly asked: { readonly from?: number; readonly to?: number };
    /** Where it ends at the least where no end was asked for; it begins at zero. */
    readonly last: number;
    /** The Format Code its numbers are written with. */
    readonly code: string | undefined;
    readonly lines: readonly ReferenceLine[];
}

/** The scale that holds `values`, in about `steps` steps: the ends asked for, and a round number past either where something lies beyond it. */
export function bareScale({ values, asked, last: whole, code, lines }: BareHeld, steps = 5): BareScale {
    const held = [
        ...values,
        ...lines.filter(l => l.reach !== false).flatMap(line => { const { from, to } = endsOf(line); return [from, to].flatMap(at => (at === undefined ? [] : [{ at, name: line.name }])); }),
    ];
    const [first, last] = [asked.from === undefined ? 0 : asked.from, asked.to === undefined ? whole : asked.to];
    const [lowest, highest] = [least([first, ...held.map(h => h.at)]), greatest([last, ...held.map(h => h.at)])];
    const round = lowest === highest ? { min: 0, max: 1 } : nice(lowest, highest, steps);
    const [from, to] = [lowest < first ? round.min : first, highest > last || last === first ? round.max : last];
    const placed = lines.map((line): BareLine => {
        const { from: a, to: b } = endsOf(line);
        const says = sayReference(line, v => writeReference(line, v, to - from, code));
        return Object.freeze({ line, says, from: a === undefined ? from : a, to: b === undefined ? to : b });
    });
    const isSeen = ({ from: a, to: b }: BareLine): boolean => b >= from && a <= to;
    const written = writerOf(from, to, steps, code);
    const beyond = (end: number, own: number | undefined, past: (at: number) => boolean, way: string): readonly string[] => {
        const names = [...new Set(held.filter(h => past(h.at)).map(h => h.name))];
        return own === undefined || names.length === 0 ? [] : [`The scale ${way} ${written(end)}, past the ${written(own)} asked for, to hold ${listed(names)}.`];
    };
    return Object.freeze({
        from, to, ticks: ticksOf(from, to, steps, written),
        lines: Object.freeze(placed.filter(isSeen).map(l => Object.freeze({ ...l, from: Math.max(l.from, from), to: Math.min(l.to, to) }))),
        notes: Object.freeze([
            ...beyond(from, asked.from, at => at < first, 'begins at'), ...beyond(to, asked.to, at => at > last, 'goes on to'),
            ...placed.filter(isSeen).map(l => `${l.says}.`),
            ...referenceNotes(placed.filter(l => !isSeen(l)).map(l => l.says), [], lines),
        ]),
    });
}

// The two ends of a scale and the round numbers between them, about `steps` steps apart.
function ticksOf(from: number, to: number, steps: number, written: (value: number) => string): readonly BareTick[] {
    const { step } = nice(from, to, steps);
    const between: number[] = [];
    for (let i = Math.ceil(from / step + 0.499); i * step < to - step * 0.499; i++) {
        // Never "-0".
        between.push(roundToDigits(i * step, 12) + 0);
    }
    return Object.freeze([from, ...between, to].map(value => Object.freeze({ value, text: written(value) })));
}

// Writes a number of a scale. An end that was asked for need stand on no step, and is written whole all the same.
function writerOf(from: number, to: number, steps: number, code: string | undefined): (value: number) => string {
    const { step } = nice(from, to, steps);
    const digits = digitsOfStep(step, from, to);
    const isStep = (value: number): boolean => Math.abs(value / step - Math.round(value / step)) < 1e-9;
    return value => writeTick(value, isStep(value) ? digits : { ...digits, places: Math.max(digits.places, digitsOfTick(value).places) }, code);
}
