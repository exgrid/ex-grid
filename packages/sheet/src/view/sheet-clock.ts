// The day and the minute a Sheet reads (ADR-0121, ADR-0122, ADR-0124): TODAY moves on at midnight in the Sheet's zone,
// and NOW as the minute turns.

import type { SheetDay, WorkbookChange } from '@ex-grid/sheet-engine';
import { browserTimeZone, dayOf, momentIn, untilTheDayIsReadAgainMs, untilTheMinuteTurnsMs } from '../sheet-moment';
import type { SheetHost } from './sheet-host';
import type { SheetOptions } from '../sheet-options';

/** What the clock asks of the Sheet. */
export type SheetClockHost = Pick<SheetHost,
    'changed' | 'destroyed' | 'options' | 'source' | 'workbook'>;

/** Reads the day and the time in the Sheet's zone, and moves TODAY and NOW on as they turn. */
export class SheetClock {
    readonly #sheet: SheetClockHost;
    // The day read again at midnight in the zone, and NOW moved on as the minute turns (ADR-0121, ADR-0124).
    #dayTimer: ReturnType<typeof setTimeout> | undefined;
    #minuteTimer: ReturnType<typeof setTimeout> | undefined;
    // The browser's zone, read once, as the C# Sheet is told it once at attach (ADR-0122).
    readonly #browserZone = browserTimeZone();

    constructor(sheet: SheetClockHost) {
        this.#sheet = sheet;
    }

    /** The zone the options name, else the browser's; none where the browser does not say it (ADR-0121). */
    zoneOf(options: SheetOptions): string | undefined {
        return options.timeZone ?? this.#browserZone;
    }

    /** The fixed day, else the day in the zone now; none while no zone is known, when TODAY() waits. */
    resolveDay(options: SheetOptions): SheetDay | undefined {
        if (options.today !== undefined) return options.today;
        const zone = this.zoneOf(options);
        return zone === undefined ? undefined : dayOf(momentIn(zone, new Date()));
    }

    // Reads the day again when it can have changed: at the next midnight in the zone, and at most an hour after this
    // reading. With a fixed day, nothing is armed.
    #armTheDay(): void {
        clearTimeout(this.#dayTimer);
        this.#dayTimer = undefined;
        const zone = this.zoneOf(this.#sheet.options);
        if (this.#sheet.options.today !== undefined || zone === undefined) return;
        const due = untilTheDayIsReadAgainMs(momentIn(zone, new Date()));
        // oxlint-disable-next-line ex-grid/no-timer-for-rest -- the day's turn, not a rest
        this.#dayTimer = setTimeout(() => {
            this.#dayTimer = undefined;
            if (this.#sheet.destroyed) return;
            const change = this.#sheet.workbook.setToday(this.resolveDay(this.#sheet.options));
            this.#armTheDay();
            this.#changed(change);
        }, due);
    }

    // Moves NOW on as the minute turns: the volatile Formulas are recalculated, and nothing at all where there are none.
    #armTheMinute(): void {
        clearTimeout(this.#minuteTimer);
        // oxlint-disable-next-line ex-grid/no-timer-for-rest -- the minute's turn, not a rest
        this.#minuteTimer = setTimeout(() => {
            this.#minuteTimer = undefined;
            if (this.#sheet.destroyed) return;
            this.#armTheMinute();
            if (this.#sheet.workbook.hasVolatileFormulas) this.#changed(this.#sheet.workbook.recalculateVolatile());
        }, untilTheMinuteTurnsMs(Date.now()));
    }

    /** Reads the day and the minute from now on, by the options that stand. */
    start(): void {
        this.#armTheDay();
        this.#armTheMinute();
    }

    /** The day and the minute are read no more. */
    stop(): void {
        clearTimeout(this.#dayTimer);
        clearTimeout(this.#minuteTimer);
    }

    // What the clock moved, painted only where it reached a row of the Sheet shown, or what a Conditional Format shows on
    // one (ADR-0770): a RAND or an OFFSET recalculated by the minute changes nothing there, and the Sheet is left as it stands.
    #changed(change: WorkbookChange): void {
        const shown = change.for(this.#sheet.source.sheet);
        if (shown.rows.length > 0 || shown.recalculated.length > 0 || shown.reformatsUnnamedRows) this.#sheet.changed([change], false, false);
    }
}
