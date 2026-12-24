// A date or a moment of one as the position it has on a Dates axis (ADR-0816), for a Consumer who makes a series by hand.
import { ticksOfTemporal, type TemporalPlainDateLike } from '@ex-grid/data';
import { positionOfTicks, readMoment } from './day-numbers';

/**
 * The position on a Dates axis of a date, or of a moment of one: its day number, the time of that day its fraction (ADR-0816). It takes a Temporal
 * `PlainDate` or `PlainDateTime`, or the text of one, `2026-06-11`, `2026-06-11 09:30` or `2026-06-11T09:30:05.250`. A position has no zone: whose clock
 * it is, the Consumer chooses before. A text that is neither is refused with a `RangeError`, one with a zone or an offset too.
 */
export function datePosition(date: string | TemporalPlainDateLike): number {
    if (typeof date === 'string') {
        const moment = readMoment(date);
        if (moment === undefined) {
            throw new RangeError(`'${date}' is no date and no time of one: write 2026-06-11, or 2026-06-11 09:30 with no zone.`);
        }
        return moment.position;
    }
    const ticks = ticksOfTemporal(date);
    if (ticks === undefined) {
        throw new RangeError('A date is a Temporal PlainDate or PlainDateTime, or the text of one.');
    }
    return positionOfTicks(ticks);
}
