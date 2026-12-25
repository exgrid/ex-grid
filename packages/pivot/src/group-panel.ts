// ExPivot's Group… (ADR-0783): a row or column field's numbers in ranges, or its dates in years, months and smaller
// units. Its draft is panels.ts's kind of draft: held until OK, and drawn by the built-in markup or a Chrome's slot
// alike (ADR-0390).

import {
    formatPivotNumber, groupingOf, mostGroupDays, pivotDateUnits, pivotGroupingProblem, setGrouping,
    type PivotDateUnit, type PivotField, type PivotGrouping, type PivotGroupingProblem, type PivotLayout, type PivotOptions,
} from '@ex-grid/pivot-engine';
import { ViewListeners, type PivotChromeSlot, type PivotGroupSlotContext, type PivotGroupView } from './chrome';
import { widthFor, type GroupExtent } from './group-extent';
import { popupFrame } from './menu';
import { elementAt } from './must';
import { actions, element, operandNumber, slottedPanel, type PanelDraft, type PanelHandlers, type PivotPanel } from './panels';
import type { PivotScreenWords } from './words';

/** What Group… is opened on. */
export interface GroupModel {
    readonly layout: PivotLayout;
    /** The source's field: the one a field in groups was made of. */
    readonly field: PivotField;
    /** The source's fields. */
    readonly fields: readonly PivotField[];
    readonly caption: string;
    /** The locale a number is typed and shown in. */
    readonly locale: string;
    readonly words: PivotScreenWords;
}

/** Whom Group… calls back: OK and Cancel, and the smallest and the largest value it starts from. */
export interface GroupHandlers extends PanelHandlers {
    /** Asks for the smallest and the largest value the data holds of the field, for a field in no groups. */
    readonly extent: (signal: AbortSignal) => Promise<GroupExtent>;
}

// The units in the order Excel's dialog lists them, the smallest first.
const listedUnits: readonly PivotDateUnit[] = Object.freeze(pivotDateUnits.toReversed());

const problemWords: Readonly<Record<PivotGroupingProblem, string>> = Object.freeze({
    endsBeforeStart: 'group-ends-before-start', tooNarrow: 'group-too-narrow', noRoom: 'group-no-room',
});

type Typed = 'start' | 'end' | 'width';

/** A bound or a width as typed, or why it is none. */
type Read<T> = { readonly value: T | undefined } | { readonly refused: string };

/** Group…'s draft (ADR-0783): the start, the end, and the width or the units, until OK. A field in groups opens with
 * them; one in none starts from its data, which is asked for as the panel opens: a box typed in meanwhile keeps what was
 * typed, and OK pressed meanwhile groups once the answer is in, so what OK does never depends on how soon it came. */
export class GroupDraft implements PanelDraft<PivotGroupView> {
    readonly listeners = new ViewListeners();
    readonly #model: GroupModel;
    readonly #handlers: GroupHandlers;
    readonly #dates: boolean;
    readonly #own: PivotGrouping | undefined;
    readonly #asked = new AbortController();
    readonly #typed = new Set<Typed>();
    // Whether a box holds something its input cannot read as a date, which it reads out as empty.
    #unread: () => boolean = () => false;
    #pending = false;
    #applyOnceKnown = false;
    #view: PivotGroupView;

    constructor(model: GroupModel, handlers: GroupHandlers) {
        const { layout, field, caption, words } = model;
        this.#model = model;
        this.#handlers = handlers;
        this.#dates = field.type === 'date';
        const grouping = groupingOf(layout, field.name);
        const own = grouping?.kind === (this.#dates ? 'date' : 'range') ? grouping : undefined;
        this.#own = own;
        const chosen: readonly PivotDateUnit[] = own?.kind === 'date' ? own.units : ['month'];
        const timed = own?.kind === 'date' && [own.start, own.end].some(bound => bound?.includes('T') === true);
        this.#view = Object.freeze({
            title: words.fill('group-title', caption),
            dates: this.#dates,
            boundType: this.#dates ? (timed ? 'datetime-local' : 'date') : 'text',
            startLabel: words.word('group-start'),
            start: this.#shown(own?.start, timed),
            endLabel: words.word('group-end'),
            end: this.#shown(own?.end, timed),
            byLabel: words.word('group-by'),
            width: own?.kind === 'range' ? this.#shown(own.width, false) : '',
            units: this.#dates ? unitViews(chosen, words) : Object.freeze([]),
            daysLabel: words.word('group-days'),
            days: this.#dates ? this.#shown(own?.kind === 'date' && own.days !== undefined ? own.days : 1, false) : '',
            daysEnabled: this.#dates && daysAlone(chosen),
        });
        if (own === undefined) void this.#ask();
    }

    get view(): PivotGroupView {
        return this.#view;
    }

    /** Reads the boxes from the panel that draws them: a date half typed is no date, and its input answers it as empty. */
    within(panel: HTMLElement): void {
        this.#unread = () => [...panel.querySelectorAll('input')].some(input => input.validity.badInput);
    }

    /** Stops asking for the smallest and the largest value. */
    close(): void {
        this.#asked.abort();
        this.listeners.clear();
    }

    setStart(text: string): void {
        this.#type('setStart', 'start', text);
    }

    setEnd(text: string): void {
        this.#type('setEnd', 'end', text);
    }

    setWidth(text: string): void {
        if (this.#dates) throw new TypeError('setWidth is for a field of numbers; dates are grouped by units.');
        this.#type('setWidth', 'width', text);
    }

    setUnit(index: number, chosen: boolean): void {
        if (!this.#dates) throw new TypeError('setUnit is for a field of dates; numbers are grouped by a width.');
        if (!Number.isSafeInteger(index) || index < 0 || index >= listedUnits.length) {
            throw new RangeError(`setUnit is handed the index of one of the panel's ${listedUnits.length} units, not ${index}.`);
        }
        if (typeof chosen !== 'boolean') throw new TypeError('setUnit is handed whether the unit is chosen.');
        const units = Object.freeze(this.#view.units.map((unit, i) => (i === index ? Object.freeze({ ...unit, chosen }) : unit)));
        this.#change({ units, daysEnabled: daysAlone(chosenOf(units)) });
    }

    setDays(text: string): void {
        if (!this.#dates) throw new TypeError('setDays is for a field of dates; numbers are grouped by a width.');
        if (typeof text !== 'string') throw new TypeError('setDays is handed the number of days as typed.');
        this.#change({ days: text });
    }

    apply(): void {
        if (this.#pending) {
            this.#applyOnceKnown = true;
            return;
        }
        const { layout, field, fields, locale, words } = this.#model;
        const grouping = this.#dates ? this.#dateGrouping() : this.#rangeGrouping();
        if (typeof grouping === 'string') {
            this.#refuse(grouping);
            return;
        }
        const problem = pivotGroupingProblem(grouping);
        if (problem !== undefined) {
            this.#refuse(problemWords[problem]);
            return;
        }
        const options: PivotOptions = { locale, ...(words.label === undefined ? {} : { label: words.label }) };
        const next = setGrouping(layout, field.name, grouping, fields, options);
        if (next === layout) this.#handlers.cancel();
        else this.#handlers.apply(next);
    }

    // The grouping the boxes say, or the id of the words that say why they say none. A box left as it opened stands for
    // what it was opened on, digits and all, which a box may show in part.
    #rangeGrouping(): PivotGrouping | string {
        const own = this.#own?.kind === 'range' ? this.#own : undefined;
        const [start, end, width] = [this.#number('start', own?.start), this.#number('end', own?.end), this.#number('width', own?.width)];
        for (const read of [start, end]) if ('refused' in read) return read.refused;
        if ('refused' in width || width.value === undefined || width.value <= 0) return 'group-not-a-width';
        return Object.freeze({ kind: 'range', width: width.value, ...bounds(start, end) });
    }

    #dateGrouping(): PivotGrouping | string {
        if (this.#unread()) return 'group-not-a-date';
        const own = this.#own?.kind === 'date' ? this.#own : undefined;
        const units = chosenOf(this.#view.units);
        if (units.length === 0) return 'group-no-unit';
        const { days: typed, daysEnabled } = this.#view;
        const days = daysEnabled ? operandNumber(typed, this.#model.locale) : undefined;
        if (daysEnabled && (days === undefined || !Number.isInteger(days) || days < 1 || days > mostGroupDays)) return 'group-not-days';
        const start = this.#date('start', own?.start);
        const end = this.#date('end', own?.end);
        return Object.freeze({ kind: 'date', units: Object.freeze(units), ...(days === undefined || days === 1 ? {} : { days }), ...bounds(start, end) });
    }

    #number(box: Typed, own: number | undefined): Read<number> {
        const text = this.#view[box];
        if (own !== undefined && !this.#typed.has(box)) return { value: own };
        if (text.trim() === '') return { value: undefined };
        const value = operandNumber(text, this.#model.locale);
        return value === undefined ? { refused: 'value-filter-not-a-number' } : { value };
    }

    // The browser's date input answers `2026-01-31`, or `2026-01-31T09:00` with a time, whose seconds it may leave out.
    #date(box: 'start' | 'end', own: string | undefined): Read<string> {
        const text = this.#view[box];
        if (own !== undefined && !this.#typed.has(box)) return { value: own };
        if (text === '') return { value: undefined };
        return { value: /T\d{2}:\d{2}$/.test(text) ? `${text}:00` : text };
    }

    #shown(value: number | string | undefined, timed: boolean): string {
        if (value === undefined) return '';
        if (typeof value === 'number') return formatPivotNumber(value, 'G15', this.#model.locale);
        return timed && !value.includes('T') ? `${value}T00:00` : value;
    }

    // Asks for the smallest and the largest value, for a field in no groups.
    async #ask(): Promise<void> {
        this.#pending = true;
        const { words } = this.#model;
        this.#change({ note: words.word('loading') });
        const { signal } = this.#asked;
        let extent: GroupExtent;
        try {
            extent = await this.#handlers.extent(signal);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a panel closed asks nothing; a source that failed is said in the panel, and rethrown
            if (signal.aborted) return;
            this.#known({}, words.failed(error));
            throw error;
        }
        if (signal.aborted) return;
        const { numbers, days, refusal } = extent;
        this.#known({
            ...(numbers === undefined ? {} : {
                start: this.#shown(numbers.start, false), end: this.#shown(numbers.end, false), width: this.#shown(widthFor(numbers.start, numbers.end), false),
            }),
            ...days,
        }, refusal === undefined ? undefined : words.sourceRefused(refusal));
    }

    // What the data holds, in the boxes nobody typed in; and OK, if it was pressed while they were waited for.
    #known(starts: Partial<Record<Typed, string>>, note: string | undefined): void {
        this.#pending = false;
        const { note: _loading, ...kept } = this.#view;
        const untyped = { ...starts };
        for (const box of this.#typed) delete untyped[box];
        this.#view = Object.freeze({ ...kept, ...untyped, ...(note === undefined ? {} : { note }) });
        this.listeners.tell();
        if (this.#applyOnceKnown) this.apply();
    }

    #type(member: string, box: Typed, text: string): void {
        if (typeof text !== 'string') throw new TypeError(`${member} is handed the box's text as typed.`);
        this.#typed.add(box);
        this.#change({ [box]: text });
    }

    #refuse(word: string): void {
        this.#applyOnceKnown = false;
        this.#view = Object.freeze({ ...this.#view, refusal: this.#model.words.word(word) });
        this.listeners.tell();
    }

    // Any change of the draft takes back a refusal said for the draft before it, and an OK that was waiting to be.
    #change(change: Partial<PivotGroupView>): void {
        this.#applyOnceKnown = false;
        const { refusal: _said, ...kept } = this.#view;
        this.#view = Object.freeze({ ...kept, ...change });
        this.listeners.tell();
    }
}

function unitViews(chosen: readonly PivotDateUnit[], words: PivotScreenWords): PivotGroupView['units'] {
    return Object.freeze(listedUnits.map(unit => Object.freeze({ label: words.word(`group-unit-${unit}`), chosen: chosen.includes(unit) })));
}

function chosenOf(units: PivotGroupView['units']): readonly PivotDateUnit[] {
    return listedUnits.filter((_, i) => elementAt(units, i).chosen);
}

// Excel takes a number of days only where Days is the one unit chosen: a week is in no one month.
function daysAlone(units: readonly PivotDateUnit[]): boolean {
    return units.length === 1 && units[0] === 'day';
}

function bounds<T>(start: Read<T>, end: Read<T>): { start?: T; end?: T } {
    return {
        ...('value' in start && start.value !== undefined ? { start: start.value } : {}),
        ...('value' in end && end.value !== undefined ? { end: end.value } : {}),
    };
}

function write(input: HTMLInputElement, text: string): void {
    if (input.value !== text) input.value = text;
}

/** Group… (ADR-0783), drawn by `mount` where a Chrome gives one. OK is refused, the sentence said in the panel, for a box
 * that holds no number or date, for no unit chosen, and for an end before the start. */
export function groupPanel(document: Document, model: GroupModel, handlers: GroupHandlers, mount?: PivotChromeSlot<PivotGroupSlotContext>): PivotPanel {
    const { words } = model;
    const draft = new GroupDraft(model, handlers);
    if (mount !== undefined) {
        const slotted = slottedPanel(document, words.word('group'), 'field-list', 'group', mount, draft, handlers.cancel, words, input => ({
            setStart: input((text: string) => { draft.setStart(text); }),
            setEnd: input((text: string) => { draft.setEnd(text); }),
            setWidth: input((text: string) => { draft.setWidth(text); }),
            setUnit: input((index: number, chosen: boolean) => { draft.setUnit(index, chosen); }),
            setDays: input((text: string) => { draft.setDays(text); }),
        }), undefined, () => { draft.close(); });
        draft.within(slotted.element);
        return slotted;
    }
    const frame = popupFrame(document, 'field-list', 'dialog', handlers.cancel);
    frame.setAttribute('aria-label', words.word('group'));
    draft.within(frame);
    const panel = element(document, 'div', 'ex-pivot-panel ex-pivot-group');
    const title = element(document, 'div', 'ex-pivot-panel-title');
    title.textContent = draft.view.title;

    const box = (label: string, type: string, typed: (text: string) => void): { readonly row: HTMLLabelElement; readonly input: HTMLInputElement } => {
        const row = element(document, 'label', 'ex-pivot-row');
        const text = element(document, 'span');
        text.textContent = label;
        const input = element(document, 'input', 'ex-pivot-text');
        input.type = type;
        if (type === 'text') input.inputMode = 'decimal';
        input.addEventListener('input', () => { typed(input.value); });
        row.append(text, input);
        return { row, input };
    };
    const { view } = draft;
    const start = box(view.startLabel, view.boundType, text => { draft.setStart(text); });
    const end = box(view.endLabel, view.boundType, text => { draft.setEnd(text); });
    const width = view.dates ? undefined : box(view.byLabel, 'text', text => { draft.setWidth(text); });
    const days = view.dates ? box(view.daysLabel, 'text', text => { draft.setDays(text); }) : undefined;
    const units = element(document, 'fieldset', 'ex-pivot-fieldset ex-pivot-group-units');
    const legend = element(document, 'legend');
    legend.textContent = view.byLabel;
    units.append(legend);
    const ticks = view.units.map((unit, i) => {
        const row = element(document, 'label', 'ex-pivot-choice');
        const tick = element(document, 'input');
        tick.type = 'checkbox';
        tick.addEventListener('change', () => { draft.setUnit(i, tick.checked); });
        const text = element(document, 'span');
        text.textContent = unit.label;
        row.append(tick, text);
        units.append(row);
        return tick;
    });
    const note = element(document, 'div', 'ex-pivot-note');
    const refusal = element(document, 'div', 'ex-pivot-refusal');
    refusal.setAttribute('role', 'alert');
    const buttons = actions(document, words, () => { draft.apply(); }, handlers.cancel).box;
    panel.append(title, start.row, end.row);
    if (width !== undefined) panel.append(width.row);
    if (days !== undefined) panel.append(units, days.row);
    panel.append(buttons);
    // The controls are built once. What the data holds lands in the boxes nobody typed in, whose text is the draft's
    // already where somebody did.
    const say = (line: HTMLElement, sentence: string | undefined): void => {
        if (sentence === undefined) {
            line.remove();
            return;
        }
        line.textContent = sentence;
        if (line.parentNode !== panel) buttons.before(line);
    };
    const redraw = (): void => {
        const now = draft.view;
        write(start.input, now.start);
        write(end.input, now.end);
        if (width !== undefined) write(width.input, now.width);
        if (days !== undefined) {
            write(days.input, now.days);
            days.input.disabled = !now.daysEnabled;
        }
        ticks.forEach((tick, i) => { tick.checked = elementAt(now.units, i).chosen; });
        say(note, now.note);
        say(refusal, now.refusal);
    };
    redraw();
    draft.listeners.subscribe(redraw);
    frame.append(panel);
    return Object.freeze({ element: frame, takeKeyboard: () => { start.input.focus(); }, close: () => { draft.close(); } });
}
