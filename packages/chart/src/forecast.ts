// The parts of a series whose values the Consumer expects rather than measured (ADR-0812): which join of its line, or which
// of its bars, is drawn as forecast, in which pattern, and what the chart says of it. ExChart forecasts nothing. The port of the C#
// engine's `Forecasts`, held to it by the shared cases under tests/cases/chart/.
import { linePatterns } from './appearance';
import type { ChartSeries, ForecastPart, SeriesKind, SeriesLook } from './model';
import { elementAt } from './must';
import type { DrawnPoint } from './series-drawing';
import { walkOf } from './walks';

/** The part a series' point at `x` lies in, or `undefined` where the value is not a forecast. */
export function forecastAt(s: ChartSeries, x: number): ForecastPart | undefined {
    const own = ownPart(s, x);
    return own === undefined ? expectedWalk(s).sums.get(x) : own;
}

/** The part of the last change that is a forecast in where a Change's walk stands at `x`, or `undefined` where every change in it was measured. */
export function standForecastAt(s: ChartSeries, x: number): ForecastPart | undefined {
    return expectedWalk(s).stands.get(x);
}

/** What the sum of `members` at `x` is, or `null` where none of the values in it is a forecast: each meaning once, in the members' order. */
export function sumMeaning(members: readonly ChartSeries[], x: number): string | null {
    const meanings = new Set(members.flatMap(s => {
        const part = forecastAt(s, x);
        return part === undefined ? [] : [part.meaning];
    }));
    return meanings.size === 0 ? null : [...meanings].join(', ');
}

function ownPart(s: ChartSeries, x: number): ForecastPart | undefined {
    return s.forecasts.find(f => f.from <= x && x <= f.to);
}

interface ExpectedWalk {
    readonly stands: ReadonlyMap<number, ForecastPart>;
    readonly sums: ReadonlyMap<number, ForecastPart>;
}

const nothingExpected: ExpectedWalk = { stands: new Map(), sums: new Map() };
const walks = new WeakMap<ChartSeries, ExpectedWalk>();

// Where a walk stands on a change that is a forecast, by position, each with the last such change's part, and the sums among them: what the chart
// makes of a value expected is expected too (ADR-0812). A total is handed in, and is what the Consumer says it is.
function expectedWalk(s: ChartSeries): ExpectedWalk {
    if (s.kind !== 'change' || s.forecasts.length === 0) {
        return nothingExpected;
    }
    const known = walks.get(s);
    if (known !== undefined) {
        return known;
    }
    const stands = new Map<number, ForecastPart>();
    const sums = new Map<number, ForecastPart>();
    let added: ForecastPart | undefined;
    for (const { x, part, value } of walkOf(s)) {
        if (part !== 'sum' && value !== null) {
            const own = ownPart(s, x);
            added = part === 'total' || own !== undefined ? own : added;
        }
        if (added !== undefined) {
            stands.set(x, added);
            if (part === 'sum') {
                sums.set(x, added);
            }
        }
    }
    const found = { stands, sums };
    walks.set(s, found);
    return found;
}

/** Why a series cannot carry its Forecast Parts, or `undefined`. */
export function forecastRefusal(s: ChartSeries, write: (x: number) => string): string | undefined {
    if (s.forecasts.length === 0) {
        return undefined;
    }
    if (s.kind === 'observation' || s.kind === 'priceRange' || s.kind === 'distribution' || s.kind === 'span' || s.kind === 'profile' || s.kind === 'part' || s.kind === 'flow' || s.kind === 'stage' || s.kind === 'node' || s.kind === 'task') {
        return `'${s.name}' has a Forecast Part, which belongs to a series with one value at a position: a Level, a rate over an interval, an amount per period, an Amount or a Change.`;
    }
    if (s.interpolated || s.sampler !== undefined) {
        return `'${s.name}' has a Forecast Part, but its values are a function's or interpolated: a Segment says which of them are extrapolated.`;
    }
    for (const f of s.forecasts) {
        if (f.meaning.trim() === '') {
            return `'${s.name}' has a Forecast Part that does not say what it is: name it ("Forecast", "Estimate", "Budget").`;
        }
        if (!(f.from <= f.to)) {
            return `'${s.name}' has a Forecast Part, '${f.meaning}', that ends before it starts.`;
        }
    }
    const ordered = s.forecasts.toSorted((a, b) => a.from - b.from);
    for (let i = 1; i < ordered.length; i++) {
        const [before, after] = [elementAt(ordered, i - 1), elementAt(ordered, i)];
        if (after.from <= before.to) {
            return `'${s.name}' has two Forecast Parts at ${write(after.from)}, '${before.meaning}' and '${after.meaning}': a value is one or the other.`;
        }
    }
    return undefined;
}

/** A range across, its ends in order. */
export type Reach = readonly [from: number, to: number];

/**
 * Where a series' line is drawn as forecast, in positions: for a Level the joins that touch a forecast value, from the
 * point before the part to the one after it; for a step the intervals of the part's own values.
 */
export function forecastReaches(s: ChartSeries): readonly Reach[] {
    const xs = s.points.map(p => p.x);
    return s.forecasts.flatMap((f): readonly Reach[] => {
        const first = xs.findIndex(x => x >= f.from);
        const last = xs.findLastIndex(x => x <= f.to);
        if (first < 0 || last < first) {
            return [];
        }
        const before = elementAt(xs, Math.max(first - 1, 0));
        const after = elementAt(xs, Math.min(last + 1, xs.length - 1));
        const [from, to] = [elementAt(xs, first), elementAt(xs, last)];
        const side = s.kind === 'level' ? s.held : s.step;
        return [side === undefined ? [before, after] : side === 'preceding' ? [before, to] : [from, after]];
    });
}

/** Lines parted where they are drawn as forecast: each join goes by where its middle lies, so a join Thinning made goes one way or the other. */
export function partLines<T extends DrawnPoint>(lines: readonly (readonly T[])[], reaches: readonly Reach[]): readonly [measured: (readonly T[])[], forecast: (readonly T[])[]] {
    if (reaches.length === 0) {
        return [[...lines], []];
    }
    const measured: (readonly T[])[] = [];
    const forecast: (readonly T[])[] = [];
    for (const line of lines) {
        let run: T[] = [];
        let expected: boolean | undefined;
        const end = (): void => {
            if (run.length > 1) {
                (expected === true ? forecast : measured).push(Object.freeze(run));
            }
        };
        if (line.length === 1) {
            measured.push(line);
        }
        for (let i = 1; i < line.length; i++) {
            const [a, b] = [elementAt(line, i - 1), elementAt(line, i)];
            const middle = (a.x + b.x) / 2;
            const here = reaches.some(([from, to]) => from <= middle && middle <= to);
            if (here !== expected) {
                end();
                run = [a];
                expected = here;
            }
            run.push(b);
        }
        end();
    }
    return [measured, forecast];
}

/**
 * The pattern a series' forecast is drawn in: the first that is not solid, not its own, and not that of another series
 * of its colour in its panel, hidden ones included, so it does not change as series are shown; dotted where each is taken.
 */
export function forecastLineStyle(s: ChartSeries, all: readonly ChartSeries[], lookOf: (s: ChartSeries) => SeriesLook): number {
    const own = lookOf(s);
    const taken = new Set(all.filter(o => o.panel === s.panel && lookOf(o).colour === own.colour).map(o => lookOf(o).lineStyle));
    for (let slot = 1; slot < linePatterns.length; slot++) {
        if (!taken.has(slot)) {
            return slot;
        }
    }
    return own.lineStyle === 2 ? 1 : 2;
}

// A pattern as the Notes say it.
const patternWords = ['solid', 'dashed', 'dotted', 'dash-dotted'];

// How a series' forecast is drawn, as the Notes say it: a Change's bars keep their fill, which says a rise from a fall.
function drawnAs(kind: SeriesKind, stacked: boolean, style: number): string {
    const pattern = elementAt(patternWords, style);
    return kind === 'level' && stacked ? `paler with a ${pattern} edge` : kind === 'amount' ? (style === 0 ? 'paler' : `paler with a ${pattern} outline`) : kind === 'change' ? `with a ${pattern} outline` : pattern;
}

/** The narrowest an Amount's bar is outlined, in pixels: a pattern around a narrower one is a pattern of its own. */
export const narrowestOutlined = 4;

/**
 * What the Notes say of the forecasts shown: a line for the series that share a part and its pattern, naming them unless every series of the
 * chart is one. `styleOf` answers the pattern a series' forecast is drawn in, or `undefined` where the series is not drawn. In a chart drawn
 * `round` every series is slices, filled as bars are, whichever kind it is of (ADR-0902).
 */
export function forecastNotes(visible: readonly ChartSeries[], styleOf: (s: ChartSeries) => number | undefined, write: (x: number) => string, round: boolean): string[] {
    const said = new Map<string, string[]>();
    for (const s of visible) {
        const style = styleOf(s);
        if (style === undefined) {
            continue;
        }
        // A Change's sums have their value from the walk (ADR-0751), and its points any order.
        const valued = (s.kind === 'change' ? walkOf(s).map(step => ({ x: step.x, y: step.value })) : s.points)
            .filter(p => p.y !== null).map(p => p.x).toSorted((a, b) => a - b);
        for (const f of s.forecasts) {
            const inside = valued.filter(x => forecastAt(s, x) === f);
            const [from] = inside;
            const to = inside[inside.length - 1];
            if (from === undefined || to === undefined) {
                continue;
            }
            const reach = to === valued[valued.length - 1] ? `from ${write(from)}` : from === to ? `at ${write(from)}` : `from ${write(from)} to ${write(to)}`;
            const line = `${f.meaning} ${reach}, drawn ${drawnAs(round ? 'amount' : s.kind, s.stack !== undefined, style)}`;
            const names = said.get(line);
            if (names === undefined) {
                said.set(line, [s.name]);
            } else {
                names.push(s.name);
            }
        }
    }
    return [...said].map(([line, names]) => (names.length === visible.length ? `${line}.` : `${line}: ${names.join(', ')}.`));
}
