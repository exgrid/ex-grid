// What a series is at the names of an axis, said in one line: of names around a middle (ADR-0960) and on a map (ADR-0961).
import type { ChartAxis, ChartSeries, ChartValue } from './model';
import { firstBy } from './numbers';
import { labelName, toNumber, writeValue } from './values';

/** The most names whose values are all said, where more are said by the highest and the lowest. */
const mostSaid = 8;

/** What `s` is at each name of the axis, whose values are `readings` in its order: every one, or of many the highest and the lowest. */
export function valuesSaid(axis: ChartAxis, s: ChartSeries, readings: readonly { readonly value: ChartValue | null }[]): string {
    const all = readings.map(({ value }, position) => ({ position, value }));
    const written = ({ position, value }: { readonly position: number; readonly value: ChartValue | null }): string => `${labelName(axis, position)} ${value === null ? 'no value' : writeValue(s, value)}`.trim();
    if (all.length <= mostSaid) {
        return all.map(written).join('; ');
    }
    const known = all.flatMap(r => (r.value === null ? [] : [{ r, at: toNumber(r.value) }]));
    return known.length === 0 ? 'no value to read'
        : `highest ${written(firstBy(known, k => k.at, (a, b) => a > b).r)}; lowest ${written(firstBy(known, k => k.at, (a, b) => a < b).r)}${known.length === all.length ? '' : `; no value at ${String(all.length - known.length)}`}`;
}
