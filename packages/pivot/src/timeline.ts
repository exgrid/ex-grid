// A timeline (ADR-0883): a slicer of a field of dates, with a tile for each of its years, quarters, months or days, from
// the first day the data holds to the last, pressed while the report's days are in it. A press alone shows that period;
// with Shift, Ctrl (⌘ on a Mac) or Multi-Select on, or dragged over with a mouse, the run from the period pressed last.
// What a press writes is the field's Date Filter, as Date Filters… writes it. A tile stands for its days whatever the
// report shows when it is pressed, so presses faster than the report each mean what they say (spine rule 6).

import {
    dayPassesDateFilter, formatPivotDay, pivotTimeLevels, setDateFilter, type PivotDateFilter, type PivotField, type PivotLayout, type PivotSource, type PivotTimeLevel,
} from '@ex-grid/pivot-engine';
import { groupExtent } from './group-extent';
import { itemsProblemText, type FieldItems } from './items';
import { defined, elementAt } from './must';
import { element } from './panels';
import { clearButton, layOut, moveAlong, multiSelectButton, nameButton, reach, writeText, type TileRow } from './slicer-tiles';
import type { PivotScreenWords } from './words';

/** The most tiles a timeline draws: ten years of days and more. Past it, it says so, and a longer level has fewer. */
export const timelineTileCap = 4_000;

/** The first and the last day a field holds, both included, or `undefined` where it holds none. */
export interface DayExtent {
    readonly from: string;
    readonly to: string;
}

/** What a timeline knows of its field's days: where they run from and to, or in `note` why no tile is drawn. */
export interface TimelineDays {
    readonly extent: DayExtent | undefined;
    readonly note: string | undefined;
    /** Whether the days are being asked for. */
    readonly pending: boolean;
}

/** What one timeline is drawn from. */
export interface TimelineModel {
    readonly kind: 'timeline';
    readonly field: string;
    readonly caption: string;
    readonly level: PivotTimeLevel;
    readonly days: TimelineDays;
    /** The field's Date Filter, which the tiles pressed are read from. */
    readonly filter: PivotDateFilter | undefined;
    /** Whether the field carries another filter too, so that a tile pressed may stand for some of its days only. */
    readonly besides: boolean;
    /** What the field shows, in words. */
    readonly said: string;
    /** Whether the field carries a filter of any kind, which Clear Filter takes away. */
    readonly filtered: boolean;
    /** The day periods such as last month are told from. */
    readonly today: string;
    readonly locale: string;
}

/** Whom a timeline calls back. */
export interface TimelineHandlers {
    /** The days a press or a drag shows. */
    readonly period: (field: string, days: DayExtent) => void;
    readonly level: (field: string, level: PivotTimeLevel) => void;
    readonly clear: (field: string) => void;
}

/** The layout a press on a timeline makes: the field's Date Filter, from the first of the days to the last. */
export function timelinePressed(layout: PivotLayout, field: string, { from, to }: DayExtent): PivotLayout {
    return setDateFilter(layout, field, from === to ? { comparison: 'equals', value: from } : { comparison: 'between', value: from, value2: to });
}

/** One tile's days, and whether it starts a year, or for days a month, which is named above it. */
interface Period extends DayExtent {
    readonly heading: string | undefined;
}

function dayAt(year: number, month: number, day: number): string {
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    return date.toISOString().slice(0, 10);
}

/** The periods from the one that holds the extent's first day to the one that holds its last, or `undefined` where there
 * are more than {@link timelineTileCap}. */
export function timelinePeriods(level: PivotTimeLevel, extent: DayExtent): readonly Period[] | undefined {
    const [year, month, day] = [Number(extent.from.slice(0, 4)), Number(extent.from.slice(5, 7)), Number(extent.from.slice(8, 10))];
    const span = { years: 12, quarters: 3, months: 1, days: 0 }[level];
    // The first period's first month: January, a quarter's first or the month itself.
    const first = span === 0 ? month : month - ((month - 1) % span);
    const periods: Period[] = [];
    let headed: string | undefined;
    for (let i = 0; ; i++) {
        const from = span === 0 ? dayAt(year, month, day + i) : dayAt(year, first + i * span, 1);
        // The calendar ends with the year 9999, past which a year is written with a sign.
        if (from.startsWith('+') || from > extent.to) return periods;
        if (periods.length === timelineTileCap) return undefined;
        const heading = level === 'years' ? undefined : from.slice(0, level === 'days' ? 7 : 4);
        periods.push(Object.freeze({ from, to: span === 0 ? from : dayAt(year, first + (i + 1) * span, 0), heading: heading === headed ? undefined : heading }));
        headed = heading;
    }
}

// Whether the days of a period pass a Date Filter: all, some or none, as aria-pressed says it.
function shownOf(period: DayExtent, filter: PivotDateFilter | undefined, today: string): 'true' | 'mixed' | 'false' {
    if (filter === undefined) return 'true';
    let passed = false;
    let failed = false;
    const [year, month, first] = [Number(period.from.slice(0, 4)), Number(period.from.slice(5, 7)), Number(period.from.slice(8, 10))];
    for (let i = 0; ; i++) {
        const day = dayAt(year, month, first + i);
        if (dayPassesDateFilter(filter, day, today)) passed = true;
        else failed = true;
        if (passed && failed) return 'mixed';
        if (day === period.to) return passed ? 'true' : 'false';
    }
}

interface Tile {
    readonly period: Period;
    readonly button: HTMLButtonElement;
}

/** One timeline's box. */
export class Timeline implements TileRow {
    readonly box: HTMLElement;
    readonly buttons = new Map<string, HTMLButtonElement>();
    reached: string | undefined;
    readonly #field: string;
    readonly #handlers: TimelineHandlers;
    readonly #caption: HTMLElement;
    readonly #level: HTMLSelectElement;
    readonly #multi: HTMLButtonElement;
    readonly #clear: HTMLButtonElement;
    readonly #said: HTMLElement;
    readonly #note: HTMLElement;
    #list: HTMLElement;
    #counted: { readonly key: string; readonly periods: readonly Period[] | undefined } | undefined;
    #tiles: readonly Tile[] = [];
    // What the tiles were made for: they are made again only for other days or another level.
    #made = '';
    // What they were last painted for.
    #painted: Pick<TimelineModel, 'filter' | 'today' | 'besides'> | undefined;
    #multiSelect = false;
    // The period pressed last, where a run starts.
    #last: DayExtent | undefined;
    // The run a mouse is dragging, from the tile it pressed to the one it is over.
    #drag: { readonly from: DayExtent; over: DayExtent } | undefined;

    constructor(document: Document, field: string, handlers: TimelineHandlers) {
        this.#field = field;
        this.#handlers = handlers;
        this.box = element(document, 'div', 'ex-pivot-slicer ex-pivot-timeline');
        this.box.setAttribute('role', 'group');
        this.#caption = element(document, 'span', 'ex-pivot-slicer-caption');
        this.#said = element(document, 'span', 'ex-pivot-timeline-said');
        this.#note = element(document, 'div', 'ex-pivot-slicer-note');
        this.#note.setAttribute('role', 'status');
        this.#level = element(document, 'select', 'ex-pivot-timeline-level');
        this.#level.setAttribute('data-ex-claims', 'click keydown');
        this.#level.append(...pivotTimeLevels.map(level => {
            const option = element(document, 'option', '');
            option.value = level;
            return option;
        }));
        this.#level.addEventListener('change', () => { handlers.level(field, elementAt(pivotTimeLevels, this.#level.selectedIndex)); });
        this.#multi = multiSelectButton(document, on => { this.#multiSelect = on; });
        this.#clear = clearButton(document, () => { handlers.clear(field); });
        this.#list = this.#newList(document);
        const heading = element(document, 'div', 'ex-pivot-slicer-heading');
        heading.append(this.#caption, this.#said, this.#level, this.#multi, this.#clear);
        this.box.append(heading, this.#list);
    }

    draw(model: TimelineModel, words: PivotScreenWords): void {
        writeText(this.#caption, model.caption);
        this.#caption.title = model.caption;
        this.box.setAttribute('aria-label', model.caption);
        writeText(this.#said, model.said);
        this.#said.title = model.said;
        nameButton(this.#multi, words.word('multi-select'));
        nameButton(this.#clear, words.word('clear-filter'));
        this.#clear.setAttribute('aria-disabled', String(!model.filtered));
        this.#level.setAttribute('aria-label', words.word('time-level'));
        for (const [i, unit] of (['year', 'quarter', 'month', 'day'] as const).entries()) writeText(elementAt([...this.#level.options], i), words.word(`group-unit-${unit}`));
        this.#level.value = model.level;
        const { extent } = model.days;
        const periods = extent === undefined ? [] : this.#periodsOf(model.level, extent);
        const note = model.days.note ?? (periods === undefined ? words.word(model.level === 'years' ? 'timeline-too-many-items' : 'timeline-too-many-periods') : undefined);
        if (note === undefined) this.#note.remove();
        else {
            writeText(this.#note, note);
            this.#list.before(this.#note);
        }
        this.#drawTiles(model, note === undefined ? defined(periods, 'the periods of a timeline') : [], words);
        if (model.days.pending) this.#list.setAttribute('aria-busy', 'true');
        else this.#list.removeAttribute('aria-busy');
    }

    /** Lets go of what a drag still listens to. */
    dispose(): void {
        this.#endDrag();
    }

    // The same periods for the same days, however often the pivot draws.
    #periodsOf(level: PivotTimeLevel, extent: DayExtent): readonly Period[] | undefined {
        const key = `${level} ${extent.from} ${extent.to}`;
        if (this.#counted?.key !== key) this.#counted = { key, periods: timelinePeriods(level, extent) };
        return this.#counted.periods;
    }

    #newList(document: Document): HTMLElement {
        const list = element(document, 'div', 'ex-pivot-slicer-items ex-pivot-timeline-items');
        list.addEventListener('keydown', event => { moveAlong(this, event); });
        return list;
    }

    #drawTiles(model: TimelineModel, periods: readonly Period[], words: PivotScreenWords): void {
        const document = this.box.ownerDocument;
        const last = periods.at(-1);
        const made = last === undefined ? '' : [model.level, elementAt(periods, 0).from, last.to, model.locale, words.word('date-filter-quarter1')].join(' ');
        if (made !== this.#made) {
            const levelled = this.#made.split(' ', 1)[0] !== model.level;
            this.#made = made;
            this.#endDrag();
            if (levelled) {
                // A new box for the tiles, which opens scrolled to the first one pressed, not where the other level was left.
                const list = this.#newList(document);
                this.#list.replaceWith(list);
                this.#list = list;
            }
            this.#painted = undefined;
            this.#makeTiles(model, periods, words);
        }
        const { filter, today, besides } = model;
        if (this.#painted !== undefined && this.#painted.filter === filter && this.#painted.today === today && this.#painted.besides === besides) return;
        this.#painted = { filter, today, besides };
        let first = true;
        for (const { period, button } of this.#tiles) {
            const shown = shownOf(period, filter, today);
            button.setAttribute('aria-pressed', shown === 'true' && besides ? 'mixed' : shown);
            const opens = first && filter !== undefined && shown !== 'false';
            button.classList.toggle('ex-pivot-timeline-first', opens);
            if (opens) first = false;
        }
    }

    #makeTiles(model: TimelineModel, periods: readonly Period[], words: PivotScreenWords): void {
        const document = this.box.ownerDocument;
        const { level, locale } = model;
        const kept = new Map<string, HTMLButtonElement>();
        const tiles: Tile[] = [];
        const groups: HTMLElement[] = [];
        let row: HTMLElement | undefined;
        for (const period of periods) {
            const text = level === 'years' ? formatPivotDay(period.from, locale, 'yyyy')
                : level === 'quarters' ? words.word(`date-filter-quarter${Math.ceil(Number(period.from.slice(5, 7)) / 3)}`)
                : level === 'months' ? formatPivotDay(period.from, locale, 'MMM')
                : String(Number(period.from.slice(8)));
            const heading = formatPivotDay(period.from, locale, level === 'days' ? 'MMM yyyy' : 'yyyy');
            if (row === undefined || period.heading !== undefined) {
                const group = element(document, 'div', 'ex-pivot-timeline-group');
                if (level !== 'years') {
                    const above = element(document, 'span', 'ex-pivot-timeline-heading');
                    above.textContent = heading;
                    group.append(above);
                }
                row = element(document, 'div', 'ex-pivot-timeline-row');
                group.append(row);
                groups.push(group);
            }
            const button = this.buttons.get(period.from) ?? this.#tile(period.from);
            writeText(button, text);
            nameButton(button, level === 'years' ? text : level === 'days' ? formatPivotDay(period.from, locale) : `${text} ${heading}`);
            kept.set(period.from, button);
            tiles.push({ period, button });
            row.append(button);
        }
        this.#tiles = tiles;
        layOut(this, this.#list, kept, groups);
    }

    // A tile is known by its first day; how long it is, is what its level now says.
    #tile(from: string): HTMLButtonElement {
        const button = element(this.box.ownerDocument, 'button', 'ex-pivot-slicer-item ex-pivot-timeline-tile');
        button.type = 'button';
        button.setAttribute('data-ex-claims', 'click keydown');
        button.addEventListener('click', event => {
            const period = this.#periodAt(from);
            const run = event.shiftKey || event.ctrlKey || event.metaKey || this.#multiSelect;
            const start = run && this.#last !== undefined ? this.#last : period;
            this.#show(start, period);
        });
        // A finger scrolls the tiles, and taps them.
        button.addEventListener('pointerdown', event => {
            if (event.pointerType === 'touch' || event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || this.#multiSelect) return;
            const period = this.#periodAt(from);
            this.#drag = { from: period, over: period };
            const { ownerDocument } = this.box;
            ownerDocument.addEventListener('pointerup', this.#dropped);
            ownerDocument.addEventListener('pointercancel', this.#endDrag);
        });
        button.addEventListener('pointerover', () => {
            if (this.#drag === undefined) return;
            this.#drag.over = this.#periodAt(from);
            this.#markRun();
        });
        return button;
    }

    #periodAt(from: string): Period {
        return defined(this.#tiles.find(tile => tile.period.from === from), 'the period of a tile').period;
    }

    // Shows the run between two periods, either way round. A run keeps its start, so that another stretches the same one.
    #show(start: DayExtent, end: DayExtent): void {
        this.#last = start;
        reach(this, end.from);
        this.#handlers.period(this.#field, runOf(start, end));
    }

    // The mouse let go: back over the tile it pressed it was a press, which the click says.
    readonly #dropped = (): void => {
        const drag = this.#drag;
        this.#endDrag();
        if (drag !== undefined && drag.over !== drag.from) this.#show(drag.from, drag.over);
    };

    readonly #endDrag = (): void => {
        const { ownerDocument } = this.box;
        ownerDocument.removeEventListener('pointerup', this.#dropped);
        ownerDocument.removeEventListener('pointercancel', this.#endDrag);
        this.#drag = undefined;
        this.#markRun();
    };

    #markRun(): void {
        const run = this.#drag === undefined || this.#drag.over === this.#drag.from ? undefined : runOf(this.#drag.from, this.#drag.over);
        for (const { period, button } of this.#tiles) {
            button.classList.toggle('ex-pivot-timeline-dragged', run !== undefined && period.from >= run.from && period.to <= run.to);
        }
    }
}

function runOf(a: DayExtent, b: DayExtent): DayExtent {
    return Object.freeze({ from: a.from < b.from ? a.from : b.from, to: a.to > b.to ? a.to : b.to });
}

interface Asked {
    readonly source: PivotSource;
    readonly sourceVersion: string;
    readonly controller: AbortController;
    shown: TimelineDays | undefined;
}

const asking: TimelineDays = Object.freeze({ extent: undefined, note: undefined, pending: true });

/** The days the timelines' fields hold, read from the Items listed, or, of a field with more Items than are listed, asked
 * of the Pivot Source as Group… asks (ADR-0783). */
export class TimelineExtents {
    readonly #landed: () => void;
    readonly #read = new WeakMap<object, TimelineDays>();
    readonly #asked = new Map<string, Asked>();

    /** `landed` is called when the source has answered. */
    constructor(landed: () => void) {
        this.#landed = landed;
    }

    of(field: PivotField, items: FieldItems, source: PivotSource, sourceVersion: string, words: PivotScreenWords): TimelineDays {
        if (items.problem !== undefined) return Object.freeze({ extent: undefined, note: itemsProblemText(items.problem, words), pending: false });
        const page = items.listed;
        if (page === undefined) return Object.freeze({ ...asking, note: words.word('loading') });
        if (page.total <= page.items.length) {
            let read = this.#read.get(page);
            if (read === undefined) {
                let extent: DayExtent | undefined;
                for (const { key } of page.items) {
                    if (key.kind !== 'date' || key.value === undefined) continue;
                    const day = key.value.slice(0, 10);
                    extent = extent === undefined ? { from: day, to: day } : runOf(extent, { from: day, to: day });
                }
                read = Object.freeze({ extent, note: extent === undefined ? words.word('timeline-no-dates') : undefined, pending: false });
                this.#read.set(page, read);
            }
            return items.pending ? Object.freeze({ ...read, pending: true }) : read;
        }
        if (!source.features.groupsFields) return Object.freeze({ extent: undefined, note: words.word('timeline-too-many-items'), pending: false });
        return this.#ask(field, source, sourceVersion, words);
    }

    /** Stops every question on its way. */
    dispose(): void {
        for (const { controller } of this.#asked.values()) controller.abort();
        this.#asked.clear();
    }

    #ask(field: PivotField, source: PivotSource, sourceVersion: string, words: PivotScreenWords): TimelineDays {
        const before = this.#asked.get(field.name);
        if (before !== undefined && before.source === source && before.sourceVersion === sourceVersion) return before.shown ?? Object.freeze({ ...asking, note: words.word('loading') });
        before?.controller.abort();
        const asked: Asked = { source, sourceVersion, controller: new AbortController(), shown: undefined };
        this.#asked.set(field.name, asked);
        void this.#answer(field, asked, words);
        // The days of the version before stay in view until these are known.
        const held = before?.source === source ? before.shown?.extent : undefined;
        if (held !== undefined) asked.shown = Object.freeze({ extent: held, note: undefined, pending: true });
        return asked.shown ?? Object.freeze({ ...asking, note: words.word('loading') });
    }

    async #answer(field: PivotField, asked: Asked, words: PivotScreenWords): Promise<void> {
        const { signal } = asked.controller;
        const show = (extent: DayExtent | undefined, note: string | undefined): void => {
            asked.shown = Object.freeze({ extent, note, pending: false });
            this.#landed();
        };
        let answer;
        try {
            answer = await groupExtent(asked.source, field, signal);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a question asked over is nobody's; the current one's failure is said in the timeline, and rethrown
            if (signal.aborted) return;
            show(undefined, words.failed(error));
            throw error;
        }
        if (signal.aborted) return;
        if (answer.refusal !== undefined) show(undefined, words.sourceRefused(answer.refusal));
        else if (answer.days === undefined) show(undefined, words.word('timeline-no-dates'));
        else show({ from: answer.days.start, to: answer.days.end }, undefined);
    }
}
