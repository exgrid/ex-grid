// A day written as its ISO text, which the pivot's dates are compared as.

/** The day by its year, month from 1 and day, any of the last two past its end carried on: day 0 is the month before's last. */
export function dayOf(year: number, month: number, day: number): string {
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    return date.toISOString().slice(0, 10);
}
