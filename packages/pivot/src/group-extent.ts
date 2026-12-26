// What Group… starts from (ADR-0783): the smallest and the largest value the data holds of a field, asked of the Pivot
// Source as the panel opens, and the width of ranges they make. No Item is listed for it: a price may have a million.

import { pivotNumberValue, pivotQuery, type PivotAnswer, type PivotField, type PivotNumber, type PivotSource, type PivotSourceRefusal } from '@ex-grid/pivot-engine';
import { defined, elementAt } from './must';

/** The smallest and the largest value of a field: none where the data holds no number or date of it, or the source does
 * not answer one, and why where the source refused. */
export interface GroupExtent {
    /** The smallest and the largest number, each at most 15 digits long and never inside the numbers it bounds. */
    readonly numbers?: { readonly start: number; readonly end: number };
    /** The first and the last day, `2026-01-31`. */
    readonly days?: { readonly start: string; readonly end: string };
    /** Why the source did not say. */
    readonly refusal?: PivotSourceRefusal;
}

const none: GroupExtent = Object.freeze({});

/** The extent of `field`, a field of numbers or dates, asked of `source`. */
export function groupExtent(source: PivotSource, field: PivotField, signal: AbortSignal): Promise<GroupExtent> {
    return field.type === 'date' ? dayExtent(source, field.name, signal) : numberExtent(source, field.name, signal);
}

async function numberExtent(source: PivotSource, field: string, signal: AbortSignal): Promise<GroupExtent> {
    // A source that offers neither Min nor Max is not asked for them: the boxes are left to the user.
    if (!source.features.offers('min') && !source.features.offers('max')) return none;
    const answer = await source.aggregate(pivotQuery({ values: [{ field, parts: ['extremes'] }] }), signal);
    if (answer.refusal !== undefined) return Object.freeze({ refusal: answer.refusal });
    const values = elementAt(answer.values, 0);
    const held = leavesOf(answer).filter(leaf => values.numbersAt(leaf) > 0);
    if (held.length === 0) return none;
    const start = Math.min(...held.map(leaf => bounding(values.minAt(leaf), -1)));
    const end = Math.max(...held.map(leaf => bounding(values.maxAt(leaf), 1)));
    return Number.isFinite(start) && Number.isFinite(end) ? Object.freeze({ numbers: Object.freeze({ start, end }) }) : none;
}

// The days the data holds, each year's, as its groups by year and by day: at most 366 a year.
async function dayExtent(source: PivotSource, field: string, signal: AbortSignal): Promise<GroupExtent> {
    let years = `${field} (year)`;
    while (source.fields.some(each => each.name === years)) years += '*';
    const answer = await source.aggregate(pivotQuery({
        rows: [{ field: years }, { field }],
        groups: [{ kind: 'date', name: years, field, unit: 'year' }, { kind: 'date', field, unit: 'day' }],
    }), signal);
    if (answer.refusal !== undefined) return Object.freeze({ refusal: answer.refusal });
    const [year, day] = [elementAt(answer.rows, 0), elementAt(answer.rows, 1)];
    const days = leavesOf(answer).flatMap(leaf => {
        const [ofYear, ofDay] = [elementAt(year.items, year.itemAt(leaf)), elementAt(day.items, day.itemAt(leaf))];
        // A record with no date is Blank in both.
        return ofYear.kind === 'number' ? [dayText(defined(ofYear.value, 'the year'), Number(defined(ofDay.value, 'the day')))] : [];
    }).toSorted();
    const start = days[0];
    return start === undefined ? none : Object.freeze({ days: Object.freeze({ start, end: defined(days.at(-1), 'the last day') }) });
}

function leavesOf(answer: PivotAnswer): readonly number[] {
    return Array.from({ length: answer.leafCount }, (_, leaf) => leaf);
}

// A day of the year is counted as in a leap year, which 2000 is (ADR-0783).
function dayText(year: string, dayOfLeapYear: number): string {
    const day = new Date(Date.UTC(2000, 0, dayOfLeapYear));
    return [year.padStart(4, '0'), String(day.getUTCMonth() + 1).padStart(2, '0'), String(day.getUTCDate()).padStart(2, '0')].join('-');
}

// A number as a box shows it, in 15 digits: rounded away from the data, so that no value is outside the first or the
// last range by the digits a box leaves out.
function bounding(number: PivotNumber, side: -1 | 1): number {
    const value = pivotNumberValue(number);
    const shown = Number(value.toPrecision(15));
    if (!Number.isFinite(value) || (side < 0 ? shown <= value : shown >= value)) return shown;
    const [digits, exponent] = value.toExponential(14).split('e');
    return Number(`${BigInt(defined(digits, 'the digits').replace('.', '')) + BigInt(side)}e${Number(defined(exponent, 'the exponent')) - 14}`);
}

/** The width that makes the most ranges, at most ten or so, of a power of ten between two numbers (ADR-0783); 1 for one
 * number alone. */
export function widthFor(start: number, end: number): number {
    // Divided first, so that no two numbers are too far apart to subtract.
    const tenth = end / 10 - start / 10;
    if (tenth <= 0) return 1;
    const [digits, exponent] = tenth.toExponential().split('e');
    return Number(`1e${Number(exponent) + (digits === '1' ? 0 : 1)}`);
}
