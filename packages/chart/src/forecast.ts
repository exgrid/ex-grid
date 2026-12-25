// The parts of a series whose values the Consumer expects rather than measured (ADR-0812): which join of its line is
// drawn as forecast, in which pattern, and what the chart says of it. ExChart forecasts nothing. The port of the C#
// engine's `Forecasts`, held to it by the shared cases under tests/cases/chart/.
import { linePatterns } from './appearance';
import type { ChartSeries, ForecastPart, SeriesLook } from './model';
import { elementAt } from './must';
import type { DrawnPoint } from './series-drawing';

/** The part a series' point at `x` lies in, or `undefined` where the value is not a forecast. */
export function forecastAt(s: ChartSeries, x: number): ForecastPart | undefined {
    return s.forecasts.find(f => f.from <= x && x <= f.to);
}

/** Why a series cannot carry its Forecast Parts, or `undefined`. */
export function forecastRefusal(s: ChartSeries, write: (x: number) => string): string | undefined {
    if (s.forecasts.length === 0) {
        return undefined;
    }
    if (s.kind === 'observation' || s.kind === 'priceRange') {
        return `'${s.name}' has a Forecast Part, which belongs to a series whose points a line or a step runs through: a Level, a rate over an interval or an amount per period.`;
    }
    if (s.kind === 'amount' || s.kind === 'change') {
        return `'${s.name}' has a Forecast Part, and is drawn as bars, which are not drawn as a forecast yet: a series whose points a line or a step runs through takes one.`;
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
        return [s.kind === 'level' ? [before, after] : s.step === 'preceding' ? [before, to] : [from, after]];
    });
}

/** Lines parted where they are drawn as forecast: each join goes by where its middle lies, so a join Thinning made goes one way or the other. */
export function partLines(lines: readonly (readonly DrawnPoint[])[], reaches: readonly Reach[]): readonly [measured: (readonly DrawnPoint[])[], forecast: (readonly DrawnPoint[])[]] {
    if (reaches.length === 0) {
        return [[...lines], []];
    }
    const measured: (readonly DrawnPoint[])[] = [];
    const forecast: (readonly DrawnPoint[])[] = [];
    for (const line of lines) {
        let run: DrawnPoint[] = [];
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

/** What the Notes say of the forecasts shown: a line for the series that share a part and its pattern, naming them unless every series of the chart is one. */
export function forecastNotes(visible: readonly ChartSeries[], styleOf: (s: ChartSeries) => number, write: (x: number) => string): string[] {
    const said = new Map<string, string[]>();
    for (const s of visible) {
        const valued = s.points.filter(p => p.y !== null).map(p => p.x);
        for (const f of s.forecasts) {
            const inside = valued.filter(x => f.from <= x && x <= f.to);
            const [from] = inside;
            const to = inside[inside.length - 1];
            if (from === undefined || to === undefined) {
                continue;
            }
            const reach = to === valued[valued.length - 1] ? `from ${write(from)}` : from === to ? `at ${write(from)}` : `from ${write(from)} to ${write(to)}`;
            const line = `${f.meaning} ${reach}, drawn ${elementAt(patternWords, styleOf(s))}`;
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
