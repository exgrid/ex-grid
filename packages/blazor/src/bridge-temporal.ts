// What a date typed into a filter is made with under Blazor (ADR-0350 section 16, note of 2026-12-25): the bridge's
// own makers of the dates it already makes from .NET's ticks (`wire-values.ts`). A C# Consumer has no JavaScript
// namespace to hand the grid, and the browser's own `Temporal` is not in every browser a Blazor page is opened in:
// Safari has it from 27.3 only, and a grid with a Date column threw as it was drawn in every Safari before it. So the
// browser's is never read, and every browser makes the same date.

import { plainDateOf, plainDateTimeOf, type TemporalLike } from '@ex-grid/core';
import { ticksFromText, ticksOf } from '@ex-grid/data';
import { zonedOf } from './wire-values';

// The one text the core makes an instant from: ISO's, its offset again in the brackets, as `ZonedDateTime.from` needs
// it. A fraction is written in nanoseconds, and the core reads none finer than .NET's tick, its seventh place.
const zonedText = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:(\.\d{7})00)?([+-])(\d{2}):(\d{2})\[\3\4:\5\]$/u;

/**
 * The Temporal namespace Blazor hands the Script Core: `PlainDate`, `PlainDateTime` and `ZonedDateTime`, each making
 * the value the bridge makes of the same date from .NET, read by its tag and members as the browser's is.
 */
export const bridgeTemporal: TemporalLike = Object.freeze({
    PlainDate: maker(({ year, month, day }: { readonly year: number; readonly month: number; readonly day: number }) => plainDateOf(ticksOf(year, month, day))),
    PlainDateTime: maker((fields: Parameters<TemporalLike['PlainDateTime']['from']>[0]) => {
        const { year, month, day, hour, minute, second, millisecond, microsecond, nanosecond } = fields;
        return plainDateTimeOf(ticksOf(year, month, day, hour, minute, second, millisecond * 10_000 + microsecond * 10 + nanosecond / 100));
    }),
    ZonedDateTime: maker((text: string) => {
        const match = zonedText.exec(text);
        if (match === null) throw new RangeError(`'${text}' is not an instant in the form the bridge reads.`);
        const [, clock = '', fraction = '', sign = '', hours = '', minutes = ''] = match; // no fraction is written where there is none
        const offset = Number(hours) * 60 + Number(minutes);
        return zonedOf(ticksFromText(`${clock}${fraction}`), sign === '-' ? 0 - offset : offset);
    }),
});

/** A type of the namespace: a function, as each of Temporal's is, whose `from` is the only way to a value. */
function maker<From>(from: (value: From) => unknown): { from(value: From): unknown } {
    return Object.freeze(Object.assign(() => { throw new TypeError('A date is made with `from`.'); }, { from }));
}
