// The groups the positions of a labels axis stand in, whose names are said once under them (ADR-0755).

import { dateOf, isoDate, momentOf } from './day-numbers';
import { elementAt } from './must';
import type { ChartAxis } from './model';
import { cut } from './ticks';

/** Neighbouring positions whose groups have the same names down to `level`; `first` and `last` count the positions shown. */
export interface AxisGroup {
    readonly level: number;
    readonly name: string;
    readonly first: number;
    readonly last: number;
}

/** An axis group, laid out: its line, and its name beside it (ADR-0755). */
export interface PlacedGroup {
    /** How many groups it stands in itself: 0 for an outermost one. */
    readonly level: number;
    /** Its name. */
    readonly name: string;
    /** Its name as written, cut with `…` where there is no room for all of it, or `null` where there is none. */
    readonly label: string | null;
    /** Where its first position starts along the axis, in pixels. */
    readonly start: number;
    /** Where its last position ends. */
    readonly end: number;
    /** How far its line stands from the plot's edge, in pixels: below it, or left of it where the positions run down. */
    readonly away: number;
}

/** The groups of the positions shown, the outermost level first and each level in the axis' order. */
export function groupsOf(axis: ChartAxis, positions: readonly number[]): readonly AxisGroup[] {
    const stands = axis.groups.length === 0 ? [] : positions.map(position => elementAt(axis.groups, position));
    const groups: AxisGroup[] = [];
    const levels = stands.reduce((most, names) => Math.max(most, names.length), 0);
    for (let level = 0; level < levels; level++) {
        let first = 0;
        for (let i = 1; i <= stands.length; i++) {
            const names = elementAt(stands, first);
            const next = stands[i];
            if (next !== undefined && next.length > level && names.length > level && names.slice(0, level + 1).every((name, at) => name === next[at])) {
                continue;
            }
            if (names.length > level) {
                groups.push(Object.freeze({ level, name: elementAt(names, level), first, last: i - 1 }));
            }
            first = i;
        }
    }
    return groups;
}

/** How many levels of groups there are. */
export const levelsOf = (groups: readonly AxisGroup[]): number => groups.reduce((most, group) => Math.max(most, group.level + 1), 0);

/**
 * The days under their times (ADR-0816): each day between `from` and `to` on a line as long as the part of it that is shown, from `map` or, where
 * dates are spaced evenly, over its `sessions`. A day's name that does not fit under its line is left out, since a cut one names no day.
 */
export function placeDays(from: number, to: number, map: (position: number) => number, sessions: readonly number[] | undefined, plot: { readonly start: number; readonly length: number },
    textWidth: (text: string) => number, away: number, gap: number): readonly PlacedGroup[] {
    const slot = sessions === undefined ? 0 : plot.length / Math.max(1, sessions.length);
    const days: { readonly day: number; readonly start: number; readonly end: number }[] = [];
    if (sessions === undefined) {
        const last = momentOf(to);
        // A range that ends at midnight ends with the day before it.
        for (let { day } = momentOf(from); day < last.day || (day === last.day && (last.ms > 0 || days.length === 0)); day++) {
            days.push({ day, start: Math.max(plot.start, map(day)), end: Math.min(plot.start + plot.length, map(day + 1)) });
        }
    } else {
        sessions.forEach((x, i) => {
            const { day } = momentOf(x);
            const start = plot.start + i * slot;
            const before = days.at(-1);
            if (before !== undefined && before.day === day) {
                days[days.length - 1] = { ...before, end: start + slot };
            } else {
                days.push({ day, start, end: start + slot });
            }
        });
    }
    return Object.freeze(days.map(({ day, start, end }): PlacedGroup => {
        const name = isoDate(dateOf(day));
        return Object.freeze({ level: 0, name, label: textWidth(name) + gap <= end - start ? name : null, start, end, away });
    }));
}

/** The widest each of `widths` may be for all of them to come to `room`: the widest give way first, to one another's width. */
export function shareRoom(widths: readonly number[], room: number): readonly number[] {
    let left = room;
    let sharing = widths.length;
    let cap = 0;
    for (const width of widths.toSorted((a, b) => a - b)) {
        cap = Math.max(0, left / sharing);
        if (width > cap) {
            break;
        }
        left -= width;
        sharing--;
        cap = width;
    }
    return widths.map(width => Math.min(width, cap));
}

/** The groups where they stand on an axis whose first position starts at `start` and whose every position is `slot` long;
 * `room` says how far a group's line stands from the plot and how wide its name may be, or `undefined` where it has no room. */
export function placeGroups(groups: readonly AxisGroup[], start: number, slot: number, textWidth: (text: string) => number,
    room: (level: number, length: number) => { readonly away: number; readonly widest: number | undefined }): readonly PlacedGroup[] {
    return Object.freeze(groups.map(({ level, name, first, last }): PlacedGroup => {
        const length = (last + 1 - first) * slot;
        const { away, widest } = room(level, length);
        const written = widest === undefined ? undefined : cut(name, widest, textWidth);
        const label = written === undefined || widest === undefined || textWidth(written) > widest ? null : written;
        return Object.freeze({ level, name, label, start: start + first * slot, end: start + (last + 1) * slot, away });
    }));
}
