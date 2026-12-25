// The calendar under a date's editor (ADR-0851): the days of a month as its culture lays them out, what an arrow does
// among them, and the box they are painted in. The editor's text is the one copy of the day chosen: the box is painted
// from what the text reads as, and choosing a day writes the text. Pure but for the box; today is handed in.

import { heldCulture, machineLocale } from '@ex-grid/data';
import { invariantLocale } from '../chrome/grid-culture';
import { isA } from './any-window';
import { elementAt } from '../must';
import type { IsoDay } from '../query/dates';

/** A month, January being 1. */
export interface CalendarMonth {
    readonly year: number;
    readonly month: number;
}

/** The days a calendar may choose from, `yyyy-MM-dd` each; open where one is not given. */
export interface DayBounds {
    readonly min?: string;
    readonly max?: string;
}

const isoDayText = /^(\d{4})-(\d{2})-(\d{2})$/u;

/** A day as `yyyy-MM-dd`, whose texts compare as the days do. */
export function dayText({ year, month, day }: IsoDay): string {
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The day a `yyyy-MM-dd` names; `undefined` for any other text, and for a day no calendar has. */
export function dayNamed(text: string): IsoDay | undefined {
    const match = isoDayText.exec(text);
    if (match === null) return undefined;
    const day = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
    return day.year >= 1 && day.month >= 1 && day.month <= 12 && day.day >= 1 && day.day <= daysIn(day) ? day : undefined;
}

function daysIn({ year, month }: CalendarMonth): number {
    return month === 2 ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;
}

// A Date's UTC fields are the proleptic Gregorian calendar's, which is ISO's; setUTCFullYear takes a year below 100 as it is.
function utc({ year, month, day }: IsoDay): Date {
    const at = new Date(0);
    at.setUTCFullYear(year, month - 1, day);
    return at;
}

/** The day `days` after another; `undefined` outside the years 1 to 9999, which are all a date here can hold. */
export function dayAfter(day: IsoDay, days: number): IsoDay | undefined {
    const at = utc({ ...day, day: day.day + days });
    const year = at.getUTCFullYear();
    return year < 1 || year > 9999 ? undefined : { year, month: at.getUTCMonth() + 1, day: at.getUTCDate() };
}

/** The month `months` after another; `undefined` outside the years 1 to 9999. */
export function monthAfter({ year, month }: CalendarMonth, months: number): CalendarMonth | undefined {
    const at = (year * 12) + (month - 1) + months;
    const to = { year: Math.floor(at / 12), month: (((at % 12) + 12) % 12) + 1 };
    return to.year < 1 || to.year > 9999 ? undefined : to;
}

/** The day of the week, Sunday being 0. */
export function weekdayOf(day: IsoDay): number {
    return utc(day).getUTCDay();
}

/** The day held within the bounds. */
export function dayWithin(day: IsoDay, { min, max }: DayBounds): IsoDay {
    const text = dayText(day);
    if (min !== undefined && text < min) return dayNamed(min) ?? day;
    return max !== undefined && text > max ? dayNamed(max) ?? day : day;
}

/** Whether the calendar may choose a day. */
export function dayAllowed(day: IsoDay, { min, max }: DayBounds): boolean {
    const text = dayText(day);
    return (min === undefined || text >= min) && (max === undefined || text <= max);
}

/**
 * The day a key moves the choice to (ADR-0851): an arrow a day or a week, Home and End to the week's ends, PageUp and
 * PageDown a month, and with Shift a year, each to the same day of it or its last. `undefined` for any other key; the
 * day itself where there is none that way.
 */
export function dayByKey(canonical: string, from: IsoDay, weekStart: number, bounds: DayBounds): IsoDay | undefined {
    const inWeek = (weekdayOf(from) - weekStart + 7) % 7;
    const byMonths = (months: number): IsoDay | undefined => {
        const to = monthAfter(from, months);
        return to === undefined ? undefined : { ...to, day: Math.min(from.day, daysIn(to)) };
    };
    let to: IsoDay | undefined;
    switch (canonical) {
        case 'ArrowLeft': to = dayAfter(from, -1); break;
        case 'ArrowRight': to = dayAfter(from, 1); break;
        case 'ArrowUp': to = dayAfter(from, -7); break;
        case 'ArrowDown': to = dayAfter(from, 7); break;
        case 'Home': to = dayAfter(from, -inWeek); break;
        case 'End': to = dayAfter(from, 6 - inWeek); break;
        case 'PageUp': to = byMonths(-1); break;
        case 'PageDown': to = byMonths(1); break;
        case 'Shift+PageUp': to = byMonths(-12); break;
        case 'Shift+PageDown': to = byMonths(12); break;
        default: return undefined;
    }
    return dayWithin(to ?? from, bounds);
}

/** A culture's words and week, as a calendar is laid out. */
export interface CalendarCulture {
    /** The day a week starts on, Sunday being 0. */
    readonly weekStart: number;
    /** Each day's name, Sunday first. */
    readonly days: readonly string[];
    /** Each day's short name, Sunday first. */
    readonly shortDays: readonly string[];
    /** A month as the culture writes a year and a month. */
    readonly monthTitle: (month: CalendarMonth) => string;
}

// The regions whose week does not start on a Monday, from CLDR's supplemental week data (firstDay). The Culture Table
// holds what DateTimeFormatInfo writes a date with, and no first day; the browser's Intl.Locale has it in some browsers only.
const sundayFirst: ReadonlySet<string> = new Set(('AG AS BD BR BS BT BW BZ CA CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP '
    + 'PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW').split(' '));
const saturdayFirst: ReadonlySet<string> = new Set('AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY'.split(' '));

/** The calendar's culture for a grid's locale: the Culture Table's names, and the browser's for a culture it does not hold. */
export function calendarCulture(locale: string): CalendarCulture {
    const invariant = locale.toLowerCase() === invariantLocale;
    const held = heldCulture(locale);
    const tag = invariant ? 'en-US' : machineLocale(locale);
    const region = new Intl.Locale(tag).maximize().region;
    const weekStart = region === undefined ? 1 : sundayFirst.has(region) ? 0 : saturdayFirst.has(region) ? 6 : 1;
    if (held !== undefined) {
        const { days, abbreviatedDays, months, yearMonth } = held.date;
        return { weekStart, days, shortDays: abbreviatedDays, monthTitle: month => titled(yearMonth, month, months) };
    }
    // 2023-01-01 was a Sunday.
    const named = (weekday: 'long' | 'short'): readonly string[] => {
        const format = new Intl.DateTimeFormat(tag, { weekday, timeZone: 'UTC', calendar: 'gregory' });
        return [1, 2, 3, 4, 5, 6, 7].map(day => format.format(utc({ year: 2023, month: 1, day })));
    };
    const title = new Intl.DateTimeFormat(tag, { year: 'numeric', month: 'long', timeZone: 'UTC', calendar: 'gregory' });
    return { weekStart, days: named('long'), shortDays: named('short'), monthTitle: month => title.format(utc({ ...month, day: 1 })) };
}

// A month in a .NET year and month pattern: its quoted runs as they stand, its year and its month, and nothing else.
function titled(pattern: string, { year, month }: CalendarMonth, months: readonly string[]): string {
    return pattern.replaceAll(/'([^']*)'|y+|M+/gu, (run: string, quoted: string | undefined) => {
        if (quoted !== undefined) return quoted;
        if (run.startsWith('y')) return String(year).padStart(4, '0');
        return run.length >= 3 ? elementAt(months, month - 1) : String(month).padStart(run.length, '0');
    });
}

/** What the box is painted from. */
export interface CalendarPaint {
    readonly month: CalendarMonth;
    /** The day the editor's text reads as, marked. */
    readonly chosen: IsoDay | undefined;
    readonly today: IsoDay;
    readonly bounds: DayBounds;
    readonly culture: CalendarCulture;
    readonly previousLabel: string;
    readonly nextLabel: string;
}

/**
 * The calendar's box (ADR-0851): a head with the month and a button either way, the days' names, and six weeks of days. It
 * never takes the keyboard, which stays in the editor's field, whose `aria-activedescendant` names the day chosen.
 */
export class CalendarBox {
    readonly element: HTMLElement;
    readonly #gridId: string;
    readonly #dayPrefix: string;
    #painted: string | undefined;

    constructor(doc: Document, idPrefix: string, choose: (day: IsoDay) => void, turn: (months: number) => void) {
        this.#gridId = `${idPrefix}calendar`;
        this.#dayPrefix = `${idPrefix}calendar-`;
        this.element = doc.createElement('div');
        this.element.className = 'ex-completion ex-calendar';
        this.element.setAttribute('role', 'presentation');
        // One listener for the box, and a press in it keeps the keyboard in the editor, as the completion list's does.
        this.element.addEventListener('mousedown', event => {
            event.preventDefault();
            event.stopPropagation();
            if (event.button !== 0 || !isA(event.target, 'Element')) return;
            const turned = event.target.closest('[data-ex-turn]');
            if (turned !== null) {
                turn(Number(turned.getAttribute('data-ex-turn')));
                return;
            }
            const pressed = event.target.closest('[data-ex-day]');
            const named = pressed?.getAttribute('aria-disabled') === 'true' ? undefined : pressed?.getAttribute('data-ex-day');
            const day = typeof named === 'string' ? dayNamed(named) : undefined;
            if (day !== undefined) choose(day);
        });
    }

    /** The days' id, which the editor's `aria-controls` names. */
    get gridId(): string {
        return this.#gridId;
    }

    /** The id of a day, which the editor's `aria-activedescendant` names while it is chosen. */
    dayId(day: IsoDay): string {
        return `${this.#dayPrefix}${dayText(day)}`;
    }

    /** Paints the month, built again only where something it shows changed. */
    paint(paint: CalendarPaint): void {
        const { month, chosen, today, bounds, culture, previousLabel, nextLabel } = paint;
        const title = culture.monthTitle(month);
        const key = JSON.stringify([month.year, month.month, chosen, today, bounds, culture.weekStart, culture.shortDays, title, previousLabel, nextLabel]);
        if (this.#painted === key) return;
        this.#painted = key;
        const doc = this.element.ownerDocument;
        const make = (tag: string, className: string, role?: string, text?: string): HTMLElement => {
            const made = doc.createElement(tag);
            made.className = className;
            if (role !== undefined) made.setAttribute('role', role);
            if (text !== undefined) made.textContent = text;
            return made;
        };
        const turn = (months: number, label: string, mark: string): HTMLElement => {
            const button = make('button', 'ex-calendar-turn', undefined, mark);
            button.setAttribute('type', 'button');
            button.tabIndex = -1;
            button.setAttribute('aria-label', label);
            button.setAttribute('data-ex-turn', String(months));
            return button;
        };
        const head = make('div', 'ex-calendar-head');
        head.append(turn(-1, previousLabel, '\u2039'), make('span', 'ex-calendar-title', undefined, title), turn(1, nextLabel, '\u203A'));
        const grid = make('div', 'ex-calendar-days', 'grid');
        grid.id = this.#gridId;
        grid.setAttribute('aria-label', title);
        const week = [0, 1, 2, 3, 4, 5, 6].map(at => (culture.weekStart + at) % 7);
        const names = make('div', 'ex-calendar-week', 'row');
        for (const weekday of week) {
            const name = make('span', 'ex-calendar-name', 'columnheader', elementAt(culture.shortDays, weekday));
            name.setAttribute('aria-label', elementAt(culture.days, weekday));
            names.append(name);
        }
        grid.append(names);
        const first = { ...month, day: 1 };
        const before = (weekdayOf(first) - culture.weekStart + 7) % 7;
        const [chosenText, todayText] = [chosen === undefined ? undefined : dayText(chosen), dayText(today)];
        // Six weeks always, so the box keeps its height as the months turn.
        for (let row = 0; row < 6; row++) {
            const line = make('div', 'ex-calendar-week', 'row');
            for (let at = 0; at < 7; at++) {
                const day = dayAfter(first, (row * 7) + at - before);
                const cell = make('span', 'ex-calendar-day', 'gridcell');
                line.append(cell);
                // Before the year 1 and after 9999 there is no day to name.
                if (day === undefined) continue;
                const text = dayText(day);
                cell.textContent = String(day.day);
                cell.id = this.dayId(day);
                cell.setAttribute('data-ex-day', text);
                cell.setAttribute('aria-label', `${elementAt(culture.days, elementAt(week, at))} ${text}`);
                if (day.month !== month.month) cell.classList.add('ex-calendar-other');
                if (!dayAllowed(day, bounds)) cell.setAttribute('aria-disabled', 'true');
                if (text === todayText) cell.setAttribute('aria-current', 'date');
                cell.setAttribute('aria-selected', String(text === chosenText));
            }
            grid.append(line);
        }
        this.element.replaceChildren(head, grid);
    }
}
