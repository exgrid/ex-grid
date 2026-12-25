// ExPivot's built-in panels (ADR-0061): Field Settings… and Value Field Settings…, in the markup and under the
// classes the Razor component's PivotFieldSettingsView and PivotValueFieldSettingsView draw, so one stylesheet
// paints both (ADR-0350 section 4). A panel holds a draft until OK, which says the change as the next layout; Cancel
// and Escape drop it. Its controls are built once, when it opens, so nothing the pivot draws meanwhile writes over
// what the user is typing.
//
// What a draft holds and what OK makes of it is the draft's, which the built-in markup and a Chrome's slot draw alike
// (ADR-0390): swapping the Chrome changes no behaviour.

import {
    dateFiltersEqual, pivotDateComparisons, pivotDateFilter, pivotDateOperands, setDateFilter,
    formatPivotNumber, labelFiltersEqual, pivotTopBases, pivotValueComparisons, pivotValueFilter, setValueFilter, valueFiltersEqual, pivotAggregationNameId, pivotLabelComparisons, pivotLabelFilter, pivotCaptionId, pivotNumberFormatProblem, pivotShowValuesAsList,
    pivotShowValuesAsNameId, pivotSort, refusalWord, setLabelFilter, setSort, setSubtotals, setValueField, sortsEqual, pivotReadsOwnField,
    createPivotValueField, formatPivotCount, isPivotPercentage, pivotItemKeyId, pivotTakesBaseField, pivotTakesBaseItem, valueFieldsEqual, type PivotBaseItem, type PivotField,
    type PivotFieldPlacement, type PivotLabelComparison, type PivotLayout, type PivotValueComparison, type PivotValueFilter, type PivotShowValuesAs, type PivotSort, type PivotSourceFeatures, type PivotValueFieldInput,
} from '@ex-grid/pivot-engine';
import {
    SlotMount, ViewListeners, type PivotAggregationChoice, type PivotChoice, type PivotChromeSlot, type PivotFieldSettingsSlotContext, type PivotFieldSettingsView, type PivotLabelFilterSlotContext,
    type PivotLabelFilterView, type PivotPanelSlotContext, type PivotValueFilterSlotContext, type PivotValueFilterView,
    type PivotValueFieldSettingsSlotContext, type PivotValueFieldSettingsView,
} from './chrome';
import { SummarizeChoices, unansweredBy, type PivotOfferedAggregation, type SummarizeBy } from './custom-aggregations';
import { heldCulture } from '@ex-grid/data';
import { element as made } from './dom';
import { itemListCap, itemsProblemText, type FieldItems } from './items';
import { popupFrame, type PivotMenuPlace } from './menu';
import { elementAt } from './must';
import type { PivotScreenWords } from './words';

/** A panel open under a field's entry. */
export interface PivotPanel {
    /** Its frame, which the pivot places. */
    readonly element: HTMLElement;
    /** Gives the keyboard to its first control. */
    takeKeyboard(): void;
    /** Draws again what it shows of the pivot's state, which the pivot has drawn again. */
    redraw?(): void;
    /** Closed: stops what it has asked that is still on its way. */
    close?(): void;
    /** Whether a popup of a Chrome's contents is open, which may stand outside the frame and take the keyboard there. */
    innerPopupOpen?(): boolean;
}

/** Whom a panel calls back. */
export interface PanelHandlers {
    /** OK made `layout`, taken against the layout the panel was opened on. */
    readonly apply: (layout: PivotLayout) => void;
    /** Cancel or Escape, or OK with nothing changed. */
    readonly cancel: () => void;
}

// Each panel's radio group is named apart from every other's on the page (ADR-0018).
let groups = 0;

/** A panel's element. */
export function element<K extends keyof HTMLElementTagNameMap>(document: Document, tag: K, className?: string): HTMLElementTagNameMap[K] {
    const control = made(document, tag, className);
    // A draft's control claims nothing of the pivot's input: holding the keyboard, it is the pivot's own (ADR-0240).
    if (tag === 'input' || tag === 'select') control.setAttribute('data-ex-claims', '');
    return control;
}

function labelled(document: Document, words: string, control: HTMLElement): HTMLLabelElement {
    const row = element(document, 'label', 'ex-pivot-row');
    const text = element(document, 'span');
    text.textContent = words;
    row.append(text, control);
    return row;
}

/** OK and Cancel, which claim their click. */
export function actions(document: Document, words: PivotScreenWords, ok: () => void, cancel: () => void): { readonly box: HTMLElement; readonly ok: HTMLButtonElement } {
    const box = element(document, 'div', 'ex-pivot-panel-actions');
    const make = (className: string, id: string, pressed: () => void): HTMLButtonElement => {
        const button = element(document, 'button', className);
        button.type = 'button';
        button.setAttribute('data-ex-claims', 'click');
        button.textContent = words.word(id);
        button.addEventListener('click', pressed);
        return button;
    };
    const okButton = make('ex-pivot-ok', 'ok', ok);
    box.append(okButton, make('ex-pivot-cancel', 'cancel', cancel));
    return { box, ok: okButton };
}

/** A draft a panel draws: its view, told to its listeners at each change, and OK. */
export interface PanelDraft<View> {
    /** What the panel shows now: a new object at each change, and the same one otherwise. */
    readonly view: View;
    /** Hears each change to the view. */
    readonly listeners: ViewListeners;
    /** OK: the draft as the next layout, a refusal said in the view, or Cancel where nothing changed. */
    apply(): void;
}

/**
 * A panel whose contents a Chrome's slot draws (ADR-0390), inside the pivot's frame, from its draft: every choice is
 * the draft's, and OK and Cancel the panel's handlers'. A request for the keyboard mounts the contents again with the
 * next count; once the panel is closed, nothing they call back reaches the pivot.
 */
export function slottedPanel<View, Context extends PivotPanelSlotContext>(document: Document, frameLabel: string, place: PivotMenuPlace, name: string,
    mount: PivotChromeSlot<Context>, draft: PanelDraft<View>, cancel: () => void, words: PivotScreenWords,
    choices: (input: <Args extends unknown[]>(change: (...args: Args) => void) => (...args: Args) => void) => Omit<Context, keyof PivotPanelSlotContext | 'view'>,
    redraw?: () => void, closing?: () => void): PivotPanel {
    // A popup of the contents' own takes Escape first.
    const frame = popupFrame(document, place, 'dialog', cancel, () => slot.innerPopupOpen);
    frame.setAttribute('aria-label', frameLabel);
    const body = document.createElement('div');
    frame.append(body);
    const slot: SlotMount<Context> = new SlotMount<Context>(name, mount, body, focusRequest => {
        const input = <Args extends unknown[]>(change: (...args: Args) => void): ((...args: Args) => void) => slot.input(change);
        const parts: PivotPanelSlotContext & { readonly view: () => View } = {
            label: (id: string) => words.word(id),
            focusRequest,
            takeFocus: slot.takeFocus,
            subscribe: draft.listeners.subscribe,
            view: () => draft.view,
            apply: input(() => { draft.apply(); }),
            cancel: input(cancel),
            innerPopupChanged: slot.innerPopupChanged,
        };
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the parts every panel's context shares, and the choices this panel's adds, make its context
        return Object.freeze({ ...parts, ...choices(input) }) as unknown as Context;
    }, cancel);
    // Mounted first by the request for the keyboard its opening makes, once the pivot holds the panel as open: contents
    // that cannot be drawn then close a panel that stands.
    return Object.freeze({
        element: frame,
        takeKeyboard: () => { slot.request(); },
        innerPopupOpen: () => slot.innerPopupOpen,
        ...(redraw === undefined ? {} : { redraw }),
        close: () => {
            closing?.();
            draft.listeners.clear();
            slot.dispose();
        },
    });
}

/** What Field Settings… is opened on. */
export interface FieldSettingsModel {
    readonly layout: PivotLayout;
    readonly placement: PivotFieldPlacement;
    readonly caption: string;
    /** The Value Fields' captions, which name the sorts by value. */
    readonly valueCaptions: readonly string[];
    readonly words: PivotScreenWords;
}

/** Field Settings…' draft: the subtotals and the order, until OK. */
export class FieldSettingsDraft implements PanelDraft<PivotFieldSettingsView> {
    readonly listeners = new ViewListeners();
    readonly #model: FieldSettingsModel;
    readonly #handlers: PanelHandlers;
    readonly #sorts: readonly { readonly sort: PivotSort; readonly label: string }[];
    #view: PivotFieldSettingsView;

    constructor(model: FieldSettingsModel, handlers: PanelHandlers) {
        this.#model = model;
        this.#handlers = handlers;
        const { placement, words } = model;
        // A to Z and Z to A by label, then each Value Field's two orders, as Excel's More Sort Options lists them.
        const sorts: { readonly sort: PivotSort; readonly label: string }[] = [
            { sort: pivotSort('ascending'), label: words.word('sort-label-ascending') },
            { sort: pivotSort('descending'), label: words.word('sort-label-descending') },
        ];
        model.valueCaptions.forEach((caption, i) => {
            sorts.push({ sort: pivotSort('ascending', i), label: words.fill('sort-value-ascending', caption) });
            sorts.push({ sort: pivotSort('descending', i), label: words.fill('sort-value-descending', caption) });
        });
        this.#sorts = sorts;
        const current = sorts.findIndex(({ sort }) => sortsEqual(sort, placement.sort));
        if (current < 0) throw new Error(`Internal: the field's order is none Field Settings… lists.`);
        this.#view = Object.freeze({
            caption: model.caption, subtotals: placement.subtotals, sorts: Object.freeze(sorts.map(({ label }) => label)), sort: current,
        });
    }

    get view(): PivotFieldSettingsView {
        return this.#view;
    }

    setSubtotals(automatic: boolean): void {
        if (typeof automatic !== 'boolean') throw new TypeError('setSubtotals is handed whether the subtotals are Automatic.');
        this.#change({ subtotals: automatic });
    }

    setSort(index: number): void {
        if (!Number.isSafeInteger(index) || index < 0 || index >= this.#sorts.length) {
            throw new RangeError(`setSort is handed the index of one of the panel's ${this.#sorts.length} orders, not ${index}.`);
        }
        this.#change({ sort: index });
    }

    apply(): void {
        const { layout, placement } = this.#model;
        const sort = elementAt(this.#sorts, this.#view.sort).sort;
        const { subtotals } = this.#view;
        if (subtotals === placement.subtotals && sortsEqual(sort, placement.sort)) {
            this.#handlers.cancel();
            return;
        }
        this.#handlers.apply(setSort(setSubtotals(layout, placement.field, subtotals), placement.field, sort));
    }

    #change(change: Partial<PivotFieldSettingsView>): void {
        this.#view = Object.freeze({ ...this.#view, ...change });
        this.listeners.tell();
    }
}

/** Field Settings… (ADR-0061): a row or column field's subtotals and order, drawn by `mount` where a Chrome gives one. */
export function fieldSettingsPanel(document: Document, model: FieldSettingsModel, handlers: PanelHandlers,
    mount?: PivotChromeSlot<PivotFieldSettingsSlotContext>): PivotPanel {
    const { words } = model;
    const draft = new FieldSettingsDraft(model, handlers);
    if (mount !== undefined) {
        return slottedPanel(document, words.word('field-settings'), 'field-list', 'fieldSettings', mount, draft, handlers.cancel, words, input => ({
            setSubtotals: input((automatic: boolean) => { draft.setSubtotals(automatic); }),
            setSort: input((index: number) => { draft.setSort(index); }),
        }));
    }
    const frame = popupFrame(document, 'field-list', 'dialog', handlers.cancel);
    frame.setAttribute('aria-label', words.word('field-settings'));
    const panel = element(document, 'div', 'ex-pivot-panel ex-pivot-field-settings');
    const title = element(document, 'div', 'ex-pivot-panel-title');
    title.textContent = model.caption;

    const fieldset = element(document, 'fieldset', 'ex-pivot-fieldset');
    const legend = element(document, 'legend');
    legend.textContent = words.word('subtotals');
    groups++;
    const group = `ex-pivot-subtotals-${groups}`;
    const radio = (id: string, automatic: boolean): { readonly row: HTMLLabelElement; readonly input: HTMLInputElement } => {
        const row = element(document, 'label', 'ex-pivot-choice');
        const input = element(document, 'input');
        input.type = 'radio';
        input.name = group;
        input.checked = draft.view.subtotals === automatic;
        input.addEventListener('change', () => { if (input.checked) draft.setSubtotals(automatic); });
        const text = element(document, 'span');
        text.textContent = words.word(id);
        row.append(input, text);
        return { row, input };
    };
    const automatic = radio('subtotals-automatic', true);
    const none = radio('subtotals-none', false);
    fieldset.append(legend, automatic.row, none.row);

    const select = element(document, 'select', 'ex-pivot-select');
    draft.view.sorts.forEach((label, i) => {
        const option = element(document, 'option');
        option.value = String(i);
        option.textContent = label;
        select.append(option);
    });
    select.value = String(draft.view.sort);
    select.addEventListener('change', () => { draft.setSort(Number(select.value)); });

    panel.append(title, fieldset, labelled(document, words.word('sort-order'), select), actions(document, words, () => { draft.apply(); }, handlers.cancel).box);
    frame.append(panel);
    return Object.freeze({ element: frame, takeKeyboard: () => { automatic.input.focus(); } });
}

/** What Label Filters… or Date Filters… is opened on. */
export interface LabelFilterModel {
    readonly layout: PivotLayout;
    readonly placement: PivotFieldPlacement;
    readonly caption: string;
    readonly words: PivotScreenWords;
    /** Date Filters… rather than Label Filters…. */
    readonly dates: boolean;
}

// The comparisons that read `?`, `*` and `~` as wildcards (ADR-0641 section 2); the ordering ones read them as they are.
const wildcardComparisons: ReadonlySet<PivotLabelComparison> = new Set<PivotLabelComparison>(['equals', 'doesNotEqual', 'beginsWith', 'doesNotBeginWith',
    'endsWith', 'doesNotEndWith', 'contains', 'doesNotContain']);

/** Label Filters…' draft (ADR-0641): the comparison and its operands, until OK. */
export class LabelFilterDraft implements PanelDraft<PivotLabelFilterView> {
    readonly listeners = new ViewListeners();
    readonly #model: LabelFilterModel;
    readonly #handlers: PanelHandlers;
    #view: PivotLabelFilterView;

    constructor(model: LabelFilterModel, handlers: PanelHandlers) {
        this.#model = model;
        this.#handlers = handlers;
        const { placement } = model;
        // A field with no Label Filter opens on equals, with nothing typed, as Excel's Label Filters › Equals… does.
        const filter = placement.labelFilter;
        const comparison = filter === undefined ? 0 : pivotLabelComparisons.indexOf(filter.comparison);
        if (comparison < 0) throw new Error('Internal: the field\'s Label Filter compares as none Label Filters… lists.');
        if (filter === undefined) this.#view = this.#viewOf(comparison, '', '');
        // A one-operand comparison carries no second; the panel's second field then opens empty, as Excel's does.
        else this.#view = this.#viewOf(comparison, filter.value, filter.value2 === undefined ? '' : filter.value2);
    }

    get view(): PivotLabelFilterView {
        return this.#view;
    }

    setComparison(index: number): void {
        if (!Number.isSafeInteger(index) || index < 0 || index >= pivotLabelComparisons.length) {
            throw new RangeError(`setComparison is handed the index of one of the panel's ${pivotLabelComparisons.length} comparisons, not ${index}.`);
        }
        this.#change(index, this.#view.value, this.#view.value2);
    }

    setValue(text: string): void {
        if (typeof text !== 'string') throw new TypeError('setValue is handed the operand as typed.');
        this.#change(this.#view.comparison, text, this.#view.value2);
    }

    setValue2(text: string): void {
        if (typeof text !== 'string') throw new TypeError('setValue2 is handed the second operand as typed.');
        this.#change(this.#view.comparison, this.#view.value, text);
    }

    apply(): void {
        const { layout, placement } = this.#model;
        const { comparison: index, value, value2, between } = this.#view;
        const filter = pivotLabelFilter(elementAt(pivotLabelComparisons, index), value, between ? value2 : undefined);
        if (labelFiltersEqual(placement.labelFilter, filter)) {
            this.#handlers.cancel();
            return;
        }
        this.#handlers.apply(setLabelFilter(layout, placement.field, filter));
    }

    #viewOf(index: number, value: string, value2: string): PivotLabelFilterView {
        const { words, caption } = this.#model;
        const comparison = elementAt(pivotLabelComparisons, index);
        return Object.freeze({
            title: words.fill('label-filter-title', caption),
            show: words.word('label-filter-show'),
            comparisons: Object.freeze(pivotLabelComparisons.map(c => words.word(`label-${c}`))),
            comparison: index,
            operandType: 'text',
            operand: true,
            value,
            value2,
            between: comparison === 'between' || comparison === 'notBetween',
            and: words.word('label-filter-and'),
            hints: Object.freeze(wildcardComparisons.has(comparison) ? [words.word('label-filter-wildcard-one'), words.word('label-filter-wildcard-any')] : []),
        });
    }

    #change(index: number, value: string, value2: string): void {
        const now = this.#view;
        if (index === now.comparison && value === now.value && value2 === now.value2) return;
        this.#view = index === now.comparison ? Object.freeze({ ...now, value, value2 }) : this.#viewOf(index, value, value2);
        this.listeners.tell();
    }
}

/** Date Filters…' draft (ADR-0882): the comparison and its days, until OK. */
export class DateFilterDraft implements PanelDraft<PivotLabelFilterView> {
    readonly listeners = new ViewListeners();
    readonly #model: LabelFilterModel;
    readonly #handlers: PanelHandlers;
    #view: PivotLabelFilterView;

    constructor(model: LabelFilterModel, handlers: PanelHandlers) {
        this.#model = model;
        this.#handlers = handlers;
        const filter = model.placement.dateFilter;
        const comparison = filter === undefined ? 0 : pivotDateComparisons.indexOf(filter.comparison);
        if (comparison < 0) throw new Error('Internal: the field\'s Date Filter compares as none Date Filters… lists.');
        // A date input with no day in it is empty.
        this.#view = this.#viewOf(comparison, filter?.value === undefined ? '' : filter.value, filter?.value2 === undefined ? '' : filter.value2);
    }

    get view(): PivotLabelFilterView {
        return this.#view;
    }

    setComparison(index: number): void {
        if (!Number.isSafeInteger(index) || index < 0 || index >= pivotDateComparisons.length) {
            throw new RangeError(`setComparison is handed the index of one of the panel's ${pivotDateComparisons.length} comparisons, not ${index}.`);
        }
        this.#change(index, this.#view.value, this.#view.value2);
    }

    setValue(text: string): void {
        if (typeof text !== 'string') throw new TypeError('setValue is handed the day as the date input gives it.');
        this.#change(this.#view.comparison, text, this.#view.value2);
    }

    setValue2(text: string): void {
        if (typeof text !== 'string') throw new TypeError('setValue2 is handed the last day as the date input gives it.');
        this.#change(this.#view.comparison, this.#view.value, text);
    }

    apply(): void {
        const { layout, placement } = this.#model;
        const { comparison: index, value, value2, operand, between } = this.#view;
        if ((operand && !isDay(value)) || (between && !isDay(value2))) {
            this.#refuse('group-not-a-date');
            return;
        }
        // Days are written so that their text is in their order.
        if (between && value2 < value) {
            this.#refuse('group-ends-before-start');
            return;
        }
        const filter = pivotDateFilter(elementAt(pivotDateComparisons, index), operand ? value : undefined, between ? value2 : undefined);
        if (dateFiltersEqual(placement.dateFilter, filter)) {
            this.#handlers.cancel();
            return;
        }
        this.#handlers.apply(setDateFilter(layout, placement.field, filter));
    }

    #viewOf(index: number, value: string, value2: string): PivotLabelFilterView {
        const { words, caption } = this.#model;
        const operands = pivotDateOperands(elementAt(pivotDateComparisons, index));
        return Object.freeze({
            title: words.fill('date-filter-title', caption),
            show: words.word('date-filter-show'),
            comparisons: Object.freeze(pivotDateComparisons.map(c => words.word(`date-filter-${c}`))),
            comparison: index,
            operandType: 'date',
            operand: operands > 0,
            value,
            value2,
            between: operands === 2,
            and: words.word('label-filter-and'),
            hints: Object.freeze([]),
        });
    }

    // Any change of the draft takes back a refusal said for the draft before it.
    #change(index: number, value: string, value2: string): void {
        const now = this.#view;
        if (index === now.comparison && value === now.value && value2 === now.value2) return;
        this.#view = this.#viewOf(index, value, value2);
        this.listeners.tell();
    }

    #refuse(word: string): void {
        this.#view = Object.freeze({ ...this.#view, refusal: this.#model.words.word(word) });
        this.listeners.tell();
    }
}

// A day as a layout writes one, with a year of four digits: a date input gives a longer year as it is typed.
function isDay(text: string): boolean {
    return /^\d{4}-\d\d-\d\d$/.test(text);
}

/** Label Filters… (ADR-0641), a row or column field's comparison on its labels, or Date Filters… (ADR-0882), a field's on
 * its dates; drawn by `mount` where a Chrome gives one. */
export function labelFilterPanel(document: Document, model: LabelFilterModel, handlers: PanelHandlers,
    mount?: PivotChromeSlot<PivotLabelFilterSlotContext>): PivotPanel {
    const { words, dates } = model;
    const draft = dates ? new DateFilterDraft(model, handlers) : new LabelFilterDraft(model, handlers);
    const name = words.word(dates ? 'date-filters' : 'label-filters');
    if (mount !== undefined) {
        return slottedPanel(document, name, 'field-list', 'labelFilter', mount, draft, handlers.cancel, words, input => ({
            setComparison: input((index: number) => { draft.setComparison(index); }),
            setValue: input((text: string) => { draft.setValue(text); }),
            setValue2: input((text: string) => { draft.setValue2(text); }),
        }));
    }
    const frame = popupFrame(document, 'field-list', 'dialog', handlers.cancel);
    frame.setAttribute('aria-label', name);
    const panel = element(document, 'div', 'ex-pivot-panel ex-pivot-label-filter');
    const title = element(document, 'div', 'ex-pivot-panel-title');
    title.textContent = draft.view.title;
    const show = element(document, 'div', 'ex-pivot-label-filter-show');
    show.textContent = draft.view.show;

    const select = element(document, 'select', 'ex-pivot-select');
    select.setAttribute('aria-label', draft.view.show);
    draft.view.comparisons.forEach((label, i) => {
        const option = element(document, 'option');
        option.value = String(i);
        option.textContent = label;
        select.append(option);
    });
    select.value = String(draft.view.comparison);
    select.addEventListener('change', () => { draft.setComparison(Number(select.value)); });

    const operand = (text: string, typed: (value: string) => void): HTMLInputElement => {
        const input = element(document, 'input', 'ex-pivot-text');
        input.type = draft.view.operandType;
        input.value = text;
        input.setAttribute('aria-label', draft.view.show);
        input.addEventListener('input', () => { typed(input.value); });
        return input;
    };
    const value = operand(draft.view.value, text => { draft.setValue(text); });
    const value2 = operand(draft.view.value2, text => { draft.setValue2(text); });
    const and = element(document, 'span', 'ex-pivot-label-filter-and');
    and.textContent = draft.view.and;
    const operands = element(document, 'div', 'ex-pivot-label-filter-operands');
    const hints = element(document, 'div', 'ex-pivot-label-filter-hints');
    const refusal = element(document, 'div', 'ex-pivot-refusal');
    refusal.setAttribute('role', 'alert');
    // The controls are built once; a change of comparison shows or hides the operands and the hints.
    const redraw = (): void => {
        const now = draft.view;
        operands.replaceChildren(...(now.between ? [value, and, value2] : now.operand ? [value] : []));
        hints.replaceChildren(...now.hints.map(line => {
            const row = element(document, 'div');
            row.textContent = line;
            return row;
        }));
        if (now.refusal === undefined) {
            refusal.remove();
        } else {
            refusal.textContent = now.refusal;
            hints.after(refusal);
        }
    };
    panel.append(title, show, select, operands, hints, actions(document, words, () => { draft.apply(); }, handlers.cancel).box);
    redraw();
    draft.listeners.subscribe(redraw);
    frame.append(panel);
    return Object.freeze({ element: frame, takeKeyboard: () => { select.focus(); }, close: () => { draft.listeners.clear(); } });
}

/** What Value Filters… or Top 10… is opened on. */
export interface ValueFilterModel {
    readonly layout: PivotLayout;
    readonly placement: PivotFieldPlacement;
    readonly caption: string;
    /** The Value Fields' captions, in the layout's order. */
    readonly valueCaptions: readonly string[];
    /** The locale an operand is typed and shown in. */
    readonly locale: string;
    readonly words: PivotScreenWords;
    /** Top 10… rather than Value Filters…. */
    readonly top: boolean;
}

// Value Filters…' eight comparisons, in Excel's order, and Top 10's two (ADR-0641).
const valueComparisons: readonly PivotValueComparison[] = pivotValueComparisons.filter(c => c !== 'top' && c !== 'bottom');
const topComparisons: readonly PivotValueComparison[] = Object.freeze(['top', 'bottom']);

/** An operand as typed, read in `locale`'s conventions: its group separator may stand between digits, its decimal
 * separator before the fraction; `undefined` where the text is not a finite number. */
export function operandNumber(text: string, locale: string): number | undefined {
    const culture = heldCulture(locale);
    if (culture === undefined) throw new RangeError(`The locale '${locale}' is not one a pivot reads numbers in.`);
    const { group, decimal, negativeSign, positiveSign } = culture.number;
    // A group written as a space of some width is typed as any of them.
    const separators = group.trim() === '' ? [' ', '\u00a0', '\u202f', group] : [group];
    let plain = text.trim();
    if (plain.startsWith(negativeSign)) plain = `-${plain.slice(negativeSign.length)}`;
    else if (plain.startsWith(positiveSign)) plain = plain.slice(positiveSign.length);
    const [whole = '', ...fractions] = plain.split(decimal);
    if (fractions.length > 1) return undefined;
    const ungrouped = separators.reduce((digits, separator) => digits.split(separator).join(''), whole);
    const read = fractions.length === 0 ? ungrouped : `${ungrouped}.${fractions.join('')}`;
    if (!/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(read)) return undefined;
    const number = Number(read);
    return Number.isFinite(number) ? number : undefined;
}

/** Value Filters…' and Top 10…' draft (ADR-0641): the Value Field, the comparison, its operands and Top 10's basis,
 * until OK. */
export class ValueFilterDraft implements PanelDraft<PivotValueFilterView> {
    readonly listeners = new ViewListeners();
    readonly #model: ValueFilterModel;
    readonly #handlers: PanelHandlers;
    readonly #comparisons: readonly PivotValueComparison[];
    #view: PivotValueFilterView;

    constructor(model: ValueFilterModel, handlers: PanelHandlers) {
        if (model.valueCaptions.length === 0) throw new Error('Internal: Value Filters… is opened on a layout with no Value Field to compare.');
        this.#model = model;
        this.#handlers = handlers;
        const { top, words, locale } = model;
        this.#comparisons = top ? topComparisons : valueComparisons;
        // The field's own filter, where it is one this panel sets; otherwise Excel's defaults: Value Filters… on equals
        // with nothing typed, Top 10… on the top 10 Items, both by the first Value Field.
        const own = model.placement.valueFilter;
        const filter = own !== undefined && this.#comparisons.includes(own.comparison) ? own : undefined;
        const shown = (n: number): string => formatPivotNumber(n, 'G15', locale);
        this.#view = Object.freeze({
            title: words.fill(top ? 'top-10-title' : 'value-filter-title', model.caption),
            top,
            show: words.word(top ? 'top-10-show' : 'value-filter-show'),
            values: Object.freeze([...model.valueCaptions]),
            value: filter === undefined ? 0 : filter.value,
            comparisons: Object.freeze(this.#comparisons.map(c => words.word(top ? `top-10-${c}` : `label-${c}`))),
            comparison: filter === undefined ? 0 : this.#comparisons.indexOf(filter.comparison),
            operand: filter === undefined ? (top ? shown(10) : '') : shown(filter.operand),
            operand2: filter?.operand2 === undefined ? '' : shown(filter.operand2),
            between: filter !== undefined && (filter.comparison === 'between' || filter.comparison === 'notBetween'),
            and: words.word('label-filter-and'),
            bases: Object.freeze(top ? pivotTopBases.map(b => words.word(`top-10-${b}`)) : []),
            basis: filter?.basis === undefined ? 0 : pivotTopBases.indexOf(filter.basis),
            by: words.word('top-10-by'),
        });
    }

    get view(): PivotValueFilterView {
        return this.#view;
    }

    setValue(index: number): void {
        this.#checkIndex('setValue', 'Value Fields', index, this.#view.values.length);
        this.#change({ value: index });
    }

    setComparison(index: number): void {
        this.#checkIndex('setComparison', 'comparisons', index, this.#comparisons.length);
        const comparison = elementAt(this.#comparisons, index);
        this.#change({ comparison: index, between: comparison === 'between' || comparison === 'notBetween' });
    }

    setOperand(text: string): void {
        if (typeof text !== 'string') throw new TypeError('setOperand is handed the operand as typed.');
        this.#change({ operand: text });
    }

    setOperand2(text: string): void {
        if (typeof text !== 'string') throw new TypeError('setOperand2 is handed the second operand as typed.');
        this.#change({ operand2: text });
    }

    setBasis(index: number): void {
        if (!this.#view.top) throw new TypeError('setBasis is for Top 10…, whose count counts Items, a percentage or a sum.');
        this.#checkIndex('setBasis', 'bases', index, pivotTopBases.length);
        this.#change({ basis: index });
    }

    apply(): void {
        const { layout, placement, locale, words } = this.#model;
        const view = this.#view;
        const operand = operandNumber(view.operand, locale);
        const operand2 = view.between ? operandNumber(view.operand2, locale) : undefined;
        if (operand === undefined || (view.between && operand2 === undefined)) {
            this.#refuse(words.word('value-filter-not-a-number'));
            return;
        }
        const comparison = elementAt(this.#comparisons, view.comparison);
        const basis = view.top ? elementAt(pivotTopBases, view.basis) : undefined;
        // Top 10's count is checked here, so the reason is said in the reader's words rather than thrown.
        if (basis === 'items' && (!Number.isSafeInteger(operand) || operand < 1)) {
            this.#refuse(words.word('top-10-refused-items'));
            return;
        }
        if (basis === 'percent' && (operand <= 0 || operand > 100)) {
            this.#refuse(words.word('top-10-refused-percent'));
            return;
        }
        if (basis === 'sum' && operand <= 0) {
            this.#refuse(words.word('top-10-refused-sum'));
            return;
        }
        const filter: PivotValueFilter = pivotValueFilter({
            value: view.value,
            comparison,
            operand,
            ...(operand2 === undefined ? {} : { operand2 }),
            ...(basis === undefined ? {} : { basis }),
        });
        if (valueFiltersEqual(placement.valueFilter, filter)) {
            this.#handlers.cancel();
            return;
        }
        this.#handlers.apply(setValueFilter(layout, placement.field, filter));
    }

    #checkIndex(member: string, what: string, index: number, count: number): void {
        if (!Number.isSafeInteger(index) || index < 0 || index >= count) {
            throw new RangeError(`${member} is handed the index of one of the panel's ${count} ${what}, not ${index}.`);
        }
    }

    #refuse(sentence: string): void {
        this.#view = Object.freeze({ ...this.#view, refusal: sentence });
        this.listeners.tell();
    }

    // Any change of the draft takes back a refusal said for the draft before it.
    #change(change: Partial<PivotValueFilterView>): void {
        const { refusal: _said, ...kept } = this.#view;
        this.#view = Object.freeze({ ...kept, ...change });
        this.listeners.tell();
    }
}

/** Value Filters… or Top 10… (ADR-0641): a row or column field's Items kept by a Value Field's figure at each, drawn by
 * `mount` where a Chrome gives one. OK is refused, the sentence said in the panel, for an operand that is not a number
 * and for a count Top 10 cannot keep. */
export function valueFilterPanel(document: Document, model: ValueFilterModel, handlers: PanelHandlers,
    mount?: PivotChromeSlot<PivotValueFilterSlotContext>): PivotPanel {
    const { words, top } = model;
    const draft = new ValueFilterDraft(model, handlers);
    const name = top ? 'top-10' : 'value-filters';
    if (mount !== undefined) {
        return slottedPanel(document, words.word(name), 'field-list', 'valueFilter', mount, draft, handlers.cancel, words, input => ({
            setValue: input((index: number) => { draft.setValue(index); }),
            setComparison: input((index: number) => { draft.setComparison(index); }),
            setOperand: input((text: string) => { draft.setOperand(text); }),
            setOperand2: input((text: string) => { draft.setOperand2(text); }),
            setBasis: input((index: number) => { draft.setBasis(index); }),
        }));
    }
    const frame = popupFrame(document, 'field-list', 'dialog', handlers.cancel);
    frame.setAttribute('aria-label', words.word(name));
    const panel = element(document, 'div', `ex-pivot-panel ex-pivot-value-filter${top ? ' ex-pivot-top-10' : ''}`);
    const title = element(document, 'div', 'ex-pivot-panel-title');
    title.textContent = draft.view.title;
    const show = element(document, 'div', 'ex-pivot-label-filter-show');
    show.textContent = draft.view.show;

    const choice = (labels: readonly string[], chosen: number, label: string, picked: (index: number) => void): HTMLSelectElement => {
        const select = element(document, 'select', 'ex-pivot-select');
        select.setAttribute('aria-label', label);
        labels.forEach((text, i) => {
            const option = element(document, 'option');
            option.value = String(i);
            option.textContent = text;
            select.append(option);
        });
        select.value = String(chosen);
        select.addEventListener('change', () => { picked(Number(select.value)); });
        return select;
    };
    const operand = (text: string, typed: (value: string) => void): HTMLInputElement => {
        const input = element(document, 'input', 'ex-pivot-text');
        input.type = 'text';
        input.inputMode = 'decimal';
        input.value = text;
        input.setAttribute('aria-label', draft.view.show);
        input.addEventListener('input', () => { typed(input.value); });
        return input;
    };
    const view = draft.view;
    const values = choice(view.values, view.value, words.word('value-filter-field'), index => { draft.setValue(index); });
    const comparison = choice(view.comparisons, view.comparison, view.show, index => { draft.setComparison(index); });
    const first = operand(view.operand, text => { draft.setOperand(text); });
    const second = operand(view.operand2, text => { draft.setOperand2(text); });
    const and = element(document, 'span', 'ex-pivot-label-filter-and');
    and.textContent = view.and;
    const operands = element(document, 'div', 'ex-pivot-label-filter-operands');
    const refusal = element(document, 'div', 'ex-pivot-refusal');
    refusal.setAttribute('role', 'alert');
    const controls: HTMLElement[] = [];
    if (top) {
        const basis = choice(view.bases, view.basis, words.word('top-10-basis'), index => { draft.setBasis(index); });
        const by = element(document, 'span', 'ex-pivot-label-filter-and');
        by.textContent = view.by;
        operands.append(comparison, first, basis);
        const byLine = element(document, 'div', 'ex-pivot-label-filter-operands');
        byLine.append(by, values);
        controls.push(operands, byLine);
    } else {
        controls.push(values, comparison, operands);
    }
    // The controls are built once; a change of comparison shows or hides the second operand, and a refusal is said
    // under the operands while it stands.
    const redraw = (): void => {
        const now = draft.view;
        if (!top) {
            if (now.between) operands.replaceChildren(first, and, second);
            else operands.replaceChildren(first);
        }
        if (now.refusal === undefined) {
            refusal.remove();
        } else {
            refusal.textContent = now.refusal;
            elementAt(controls, controls.length - 1).after(refusal);
        }
    };
    redraw();
    draft.listeners.subscribe(redraw);

    panel.append(title, show, ...controls, actions(document, words, () => { draft.apply(); }, handlers.cancel).box);
    frame.append(panel);
    return Object.freeze({ element: frame, takeKeyboard: () => { (top ? comparison : values).focus(); }, close: () => { draft.listeners.clear(); } });
}

/** What Value Field Settings… is opened on. */
export interface ValueFieldSettingsModel {
    readonly layout: PivotLayout;
    readonly index: number;
    /** The field's caption. */
    readonly fieldCaption: string;
    /** The Value Field's caption as the report shows it. */
    readonly caption: string;
    readonly fields: readonly PivotField[];
    readonly features: PivotSourceFeatures;
    /** The Custom Aggregations the Consumer offers (ADR-0888). */
    readonly customAggregations: readonly PivotOfferedAggregation[];
    readonly locale: string;
    readonly words: PivotScreenWords;
}

/** Whom Value Field Settings… calls back: OK and Cancel, and a Base Field's Items. */
export interface ValueFieldSettingsHandlers extends PanelHandlers {
    /** A field's Items as they stand now, asked of the source: the same object while they have not changed. */
    readonly items: (field: string) => FieldItems;
}

// A Base Item's choice: previous and next by name, an Item by its key's id, whose kind and colon neither name has.
function baseItemChoice(item: PivotBaseItem): string {
    return typeof item === 'object' ? pivotItemKeyId(item) : item;
}

/** The Base Field and the Base Item as the panel's view says them: none where the calculation takes none. */
type BaseView = Pick<PivotValueFieldSettingsView, 'baseField' | 'baseFields' | 'baseItem' | 'baseItems' | 'baseItemNote'>;

/** Value Field Settings…' draft: the caption, the Aggregation, Show Values As with its Base Field and Base Item, and
 * the number format, until OK. It is drawn again by the pivot as the Base Field's Items land. */
export class ValueFieldSettingsDraft implements PanelDraft<PivotValueFieldSettingsView> {
    readonly listeners = new ViewListeners();
    readonly #model: ValueFieldSettingsModel;
    readonly #handlers: ValueFieldSettingsHandlers;
    readonly #baseFields: readonly PivotChoice<string>[];
    readonly #summarize: SummarizeChoices;
    #captionTouched = false;
    #formatTouched = false;
    // The Base Field and the Base Item the draft would take, kept while a calculation that takes none is chosen.
    #baseField: string;
    #baseItem: PivotBaseItem;
    // The Items last read, and the choices last made of a listing, so a caption typed makes no list again.
    #items: FieldItems | undefined;
    #drawnItems: { readonly listed: FieldItems['listed']; readonly field: string; readonly chosen: string; readonly choices: readonly PivotChoice<string>[] } | undefined;
    // The Items behind the choices, by their choices' values.
    #offeredItems: ReadonlyMap<string, PivotBaseItem> = new Map();
    #view: PivotValueFieldSettingsView;

    constructor(model: ValueFieldSettingsModel, handlers: ValueFieldSettingsHandlers) {
        this.#model = model;
        this.#handlers = handlers;
        const { layout, index, words, features, customAggregations } = model;
        const value = elementAt(layout.values, index);
        this.#summarize = new SummarizeChoices(value, customAggregations, features, words, layout.calculatedFields?.some(({ name }) => name === value.field) === true);
        const showValuesAsChoices = pivotShowValuesAsList.map(choice => Object.freeze<PivotChoice<PivotShowValuesAs>>({
            value: choice, label: words.word(pivotShowValuesAsNameId(choice)), enabled: true,
        }));
        const numberFormat = value.numberFormat ?? ''; // oxlint-disable-line ex-grid/no-stand-in-default -- no format of its own is General, which the field shows empty
        // Every field declared, as Excel's list holds them: one that stands in neither Rows nor Columns shows #N/A,
        // and shows its figures once it is moved there (ADR-0780).
        this.#baseFields = Object.freeze(model.fields.map(field => Object.freeze<PivotChoice<string>>({ value: field.name, label: field.caption, enabled: true })));
        // One not chosen yet opens on the outermost field of the report, in which every row but the totals has a figure.
        this.#baseField = value.baseField ?? layout.rows[0]?.field ?? layout.columns[0]?.field ?? value.field;
        this.#baseItem = value.baseItem ?? 'previous'; // oxlint-disable-line ex-grid/no-stand-in-default -- a choice the user has not made yet, shown in the panel before OK
        this.#view = Object.freeze({
            sourceCaption: model.fieldCaption,
            caption: model.caption,
            aggregation: this.#summarize.held,
            aggregations: this.#summarize.choices,
            showValuesAs: value.showValuesAs,
            showValuesAsChoices: Object.freeze(showValuesAsChoices),
            ...this.#baseOf(value.showValuesAs),
            numberFormat,
            numberFormatPlaceholder: words.word('number-format-general'),
            sample: this.#sampleOf(value.showValuesAs, numberFormat),
        });
    }

    get view(): PivotValueFieldSettingsView {
        return this.#view;
    }

    setCaption(text: string): void {
        if (typeof text !== 'string') throw new TypeError('setCaption is handed the caption as typed.');
        this.#captionTouched = true;
        this.#change({ caption: text });
    }

    setAggregation(aggregation: PivotAggregationChoice): void {
        const by = this.#summarize.of(aggregation);
        // An Aggregation the source does not answer is never chosen: it is never asked for (ADR-0066).
        const value = elementAt(this.#model.layout.values, this.#model.index);
        if (unansweredBy(by, value.field, this.#model.features) !== undefined) {
            this.listeners.tell();
            return;
        }
        // A number format the user has not typed is the one the Custom Aggregation is offered with, else the Value Field's.
        const numberFormat = this.#formatTouched ? this.#view.numberFormat
            : by.numberFormat ?? value.numberFormat ?? ''; // oxlint-disable-line ex-grid/no-stand-in-default -- no format of its own is General, which the field shows empty
        // A caption the user has not written follows the Aggregation, as Excel's Custom Name box does.
        this.#change({
            aggregation, numberFormat, sample: this.#sampleOf(this.#view.showValuesAs, numberFormat),
            ...(!this.#captionTouched && value.caption === undefined ? { caption: this.#defaultCaption(by) } : {}),
        });
    }

    setShowValuesAs(showValuesAs: PivotShowValuesAs): void {
        if (!pivotShowValuesAsList.includes(showValuesAs)) throw new RangeError(`'${showValuesAs}' is not a Show Values As.`);
        this.#change({ showValuesAs, sample: this.#sampleOf(showValuesAs, this.#view.numberFormat) });
    }

    setBaseField(field: string): void {
        if (!this.#baseFields.some(choice => choice.value === field)) throw new RangeError(`'${field}' is not a Pivot Field of the source.`);
        // An Item is the field's it was chosen from: another field's Base Item is chosen again.
        if (field !== this.#baseField) this.#baseItem = typeof this.#baseItem === 'object' ? 'previous' : this.#baseItem;
        this.#baseField = field;
        this.#change({});
    }

    setBaseItem(choice: string): void {
        const item = this.#offeredItems.get(choice);
        // Only an Item the panel lists now is chosen: a pick from a list a newer one has replaced names nothing the
        // user sees, and changes nothing (spine rule 6).
        if (item === undefined) {
            this.listeners.tell();
            return;
        }
        this.#baseItem = item;
        this.#change({});
    }

    /** Draws the Base Field's Items again, when they have changed. */
    redraw(): void {
        const { baseField, baseItems } = this.#view;
        if (baseField === undefined || baseItems === undefined || this.#handlers.items(baseField) === this.#items) return;
        const { refusal } = this.#view;
        this.#change(refusal === undefined ? {} : { refusal });
    }

    setNumberFormat(text: string): void {
        if (typeof text !== 'string') throw new TypeError('setNumberFormat is handed the number format as typed.');
        this.#formatTouched = true;
        this.#change({ numberFormat: text, sample: this.#sampleOf(this.#view.showValuesAs, text) });
    }

    apply(): void {
        const { layout, index, words, features } = this.#model;
        const value = elementAt(layout.values, index);
        const { showValuesAs: shown } = this.#view;
        const chosen = this.#summarize.of(this.#view.aggregation);
        const unanswered = unansweredBy(chosen, value.field, features);
        // A Value Field the Consumer handed in with an Aggregation the source does not answer is refused here, never
        // asked for (ADR-0066).
        if (unanswered !== undefined) {
            this.#refuse(words.fill('aggregation-not-offered', words.word(pivotAggregationNameId(unanswered))));
            return;
        }
        const trimmed = this.#view.caption.trim();
        // A caption left as the pivot wrote it stays the pivot's, and follows the Aggregation and the words.
        const own = (!this.#captionTouched && value.caption === undefined) || trimmed === this.#defaultCaption(chosen) ? undefined : trimmed;
        const numberFormat = this.#view.numberFormat.trim();
        const input: PivotValueFieldInput = {
            field: value.field,
            aggregation: chosen.aggregation,
            ...(chosen.custom === undefined ? {} : { customAggregation: chosen.custom }),
            showValuesAs: shown,
            ...(pivotTakesBaseField(shown) ? { baseField: this.#baseField } : {}),
            ...(pivotTakesBaseItem(shown) ? { baseItem: this.#baseItem } : {}),
            ...(own === undefined ? {} : { caption: own }),
            ...(numberFormat === '' ? {} : { numberFormat }),
            ...(value.conditionalFormats === undefined ? {} : { conditionalFormats: value.conditionalFormats }),
        };
        if (valueFieldsEqual(createPivotValueField(input), value)) {
            this.#handlers.cancel();
            return;
        }
        const result = setValueField(layout, index, input, this.#model.fields, { locale: this.#model.locale, ...(words.label === undefined ? {} : { label: words.label }) });
        if (result.refusal !== undefined) {
            this.#refuse(words.word(refusalWord(result.refusal)));
            return;
        }
        this.#handlers.apply(result.layout);
    }

    // The caption the report gives a Value Field that has none of its own, as the engine writes it.
    #defaultCaption({ aggregation, custom }: SummarizeBy): string {
        const { words, fieldCaption } = this.#model;
        if (custom === undefined) return words.fill(pivotCaptionId(aggregation), fieldCaption);
        return pivotReadsOwnField(custom.expression) ? words.fill('caption-custom', fieldCaption, custom.name) : custom.name;
    }

    // What the panel offers for the calculation `showValuesAs`: the Base Field where it takes one, and the Base Item
    // with (previous), (next) and the field's Items, as Excel's Show Values As tab lists them (ADR-0780).
    #baseOf(showValuesAs: PivotShowValuesAs): BaseView {
        if (!pivotTakesBaseField(showValuesAs)) return {};
        const field = this.#baseField;
        const base = { baseField: field, baseFields: this.#baseFields };
        if (!pivotTakesBaseItem(showValuesAs)) return base;
        const { words, locale } = this.#model;
        const items = this.#handlers.items(field);
        this.#items = items;
        const chosen = baseItemChoice(this.#baseItem);
        const note = items.problem !== undefined ? itemsProblemText(items.problem, words)
            : items.listed === undefined ? words.word('loading')
            : items.listed.total > items.listed.items.length ? words.fill('base-items-cut', formatPivotCount(itemListCap, locale))
            : undefined;
        return { ...base, baseItem: chosen, baseItems: this.#baseItemsOf(items.listed, field, chosen), ...(note === undefined ? {} : { baseItemNote: note }) };
    }

    #baseItemsOf(listed: FieldItems['listed'], field: string, chosen: string): readonly PivotChoice<string>[] {
        const { words } = this.#model;
        const drawn = this.#drawnItems;
        if (drawn !== undefined && drawn.listed === listed && drawn.field === field && (drawn.chosen === chosen || drawn.choices.some(choice => choice.value === chosen))) return drawn.choices;
        const offered = new Map<string, PivotBaseItem>([['previous', 'previous'], ['next', 'next']]);
        const choices: PivotChoice<string>[] = [
            Object.freeze({ value: 'previous', label: words.word('base-item-previous'), enabled: true }),
            Object.freeze({ value: 'next', label: words.word('base-item-next'), enabled: true }),
        ];
        for (const { key, label } of listed === undefined ? [] : listed.items) {
            const value = pivotItemKeyId(key);
            offered.set(value, key);
            choices.push(Object.freeze({ value, label, enabled: true }));
        }
        // The Item the Value Field names stays chosen where the list does not hold it — on its way, past the most the
        // panel lists, or gone from the source — named by its key's own text.
        if (!offered.has(chosen) && typeof this.#baseItem === 'object') {
            const { value: text } = this.#baseItem;
            offered.set(chosen, this.#baseItem);
            choices.push(Object.freeze({ value: chosen, label: text === undefined ? words.word('blank') : text, enabled: true }));
        }
        this.#offeredItems = offered;
        this.#drawnItems = { listed, field, chosen, choices: Object.freeze(choices) };
        return this.#drawnItems.choices;
    }

    // A number shown in the draft's format, or the reason it cannot be, so a format is seen before it is applied.
    #sampleOf(showValuesAs: PivotShowValuesAs, format: string): string {
        const { words, locale } = this.#model;
        const trimmed = format.trim();
        const percent = isPivotPercentage(showValuesAs);
        if (trimmed !== '' && pivotNumberFormatProblem(trimmed) !== undefined) return words.word('refused-number-format');
        return words.fill('sample', formatPivotNumber(percent ? 0.1234 : -1234.5678, trimmed === '' ? (percent ? '0.00%' : 'G15') : trimmed, locale));
    }

    #refuse(sentence: string): void {
        this.#view = Object.freeze({ ...this.#view, refusal: sentence });
        this.listeners.tell();
    }

    // Any change of the draft takes back a refusal said for the draft before it.
    #change(change: Partial<PivotValueFieldSettingsView>): void {
        const { refusal: _said, baseField: _field, baseFields: _fields, baseItem: _item, baseItems: _items, baseItemNote: _note, ...kept } = this.#view;
        const next = { ...kept, ...change };
        this.#view = Object.freeze({ ...next, ...this.#baseOf(next.showValuesAs) });
        this.listeners.tell();
    }
}

/** Value Field Settings… (ADR-0061): the caption, the Aggregation, Show Values As — with its Base Field and its Base
 * Item where the calculation takes them (ADR-0780) — and the number format with a sample, drawn by `mount` where a Chrome gives one. OK is refused, the sentence said in the panel, for a caption taken
 * or empty and for a format that cannot be used; an Aggregation the source does not answer is offered disabled, with
 * the reason (ADR-0066). */
export function valueFieldSettingsPanel(document: Document, model: ValueFieldSettingsModel, handlers: ValueFieldSettingsHandlers,
    mount?: PivotChromeSlot<PivotValueFieldSettingsSlotContext>): PivotPanel {
    const { words } = model;
    const draft = new ValueFieldSettingsDraft(model, handlers);
    if (mount !== undefined) {
        return slottedPanel(document, words.word('value-field-settings'), 'field-list', 'valueFieldSettings', mount, draft, handlers.cancel, words, input => ({
            setCaption: input((text: string) => { draft.setCaption(text); }),
            setAggregation: input((aggregation: PivotAggregationChoice) => { draft.setAggregation(aggregation); }),
            setShowValuesAs: input((showValuesAs: PivotShowValuesAs) => { draft.setShowValuesAs(showValuesAs); }),
            setBaseField: input((field: string) => { draft.setBaseField(field); }),
            setBaseItem: input((item: string) => { draft.setBaseItem(item); }),
            setNumberFormat: input((text: string) => { draft.setNumberFormat(text); }),
        }), () => { draft.redraw(); });
    }
    const view = (): PivotValueFieldSettingsView => draft.view;
    const frame = popupFrame(document, 'field-list', 'dialog', handlers.cancel);
    frame.setAttribute('aria-label', words.word('value-field-settings'));
    const panel = element(document, 'div', 'ex-pivot-panel ex-pivot-value-settings');
    const title = element(document, 'div', 'ex-pivot-panel-title');
    title.textContent = words.word('value-field-settings');
    const source = element(document, 'div', 'ex-pivot-row ex-pivot-source');
    source.textContent = view().sourceCaption;

    const caption = element(document, 'input', 'ex-pivot-text');
    caption.type = 'text';
    caption.value = view().caption;

    const aggregation = element(document, 'select', 'ex-pivot-select');
    const notOffered: HTMLElement[] = [];
    for (const choice of view().aggregations) {
        const option = element(document, 'option');
        option.value = choice.value;
        option.textContent = choice.label;
        if (choice.reason !== undefined) {
            option.disabled = true;
            option.title = choice.reason;
            const note = element(document, 'div', 'ex-pivot-note ex-pivot-not-offered');
            note.textContent = choice.reason;
            notOffered.push(note);
        }
        aggregation.append(option);
    }
    aggregation.value = view().aggregation;

    const showAs = element(document, 'select', 'ex-pivot-select');
    for (const choice of view().showValuesAsChoices) {
        const option = element(document, 'option');
        option.value = choice.value;
        option.textContent = choice.label;
        showAs.append(option);
    }
    showAs.value = view().showValuesAs;

    // The Base Field and the Base Item stand under Show Values As while the calculation takes them (ADR-0780).
    const showAsRow = labelled(document, words.word('show-values-as'), showAs);
    const baseField = element(document, 'select', 'ex-pivot-select');
    const baseFieldRow = labelled(document, words.word('base-field'), baseField);
    const baseItem = element(document, 'select', 'ex-pivot-select');
    const baseItemRow = labelled(document, words.word('base-item'), baseItem);
    const baseItemNote = element(document, 'div', 'ex-pivot-note');
    // A select's options are written only when its list is another one, so an open list stands while the draft changes.
    const offered = new Map<HTMLSelectElement, readonly PivotChoice<string>[]>();
    const offer = (select: HTMLSelectElement, choices: readonly PivotChoice<string>[], chosen: string): void => {
        if (offered.get(select) !== choices) {
            offered.set(select, choices);
            select.replaceChildren(...choices.map(choice => {
                const option = element(document, 'option');
                option.value = choice.value;
                option.textContent = choice.label;
                return option;
            }));
        }
        select.value = chosen;
    };

    const format = element(document, 'input', 'ex-pivot-text');
    format.type = 'text';
    format.placeholder = view().numberFormatPlaceholder;
    format.value = view().numberFormat;
    const sample = element(document, 'div', 'ex-pivot-sample');
    // The refusal is said under the sample while it stands, and is not on the page otherwise, as the Razor component's.
    const refusal = element(document, 'div', 'ex-pivot-refusal');
    refusal.setAttribute('role', 'alert');

    // Each control shows the draft: a text field is written only where the draft differs from what is typed in it, so
    // the caret stays where the user put it.
    const drawn = (): void => {
        const now = view();
        if (caption.value !== now.caption) caption.value = now.caption;
        aggregation.value = now.aggregation;
        showAs.value = now.showValuesAs;
        const under: HTMLElement[] = [];
        if (now.baseField !== undefined && now.baseFields !== undefined) {
            offer(baseField, now.baseFields, now.baseField);
            under.push(baseFieldRow);
        }
        if (now.baseItem !== undefined && now.baseItems !== undefined) {
            offer(baseItem, now.baseItems, now.baseItem);
            under.push(baseItemRow);
        }
        if (now.baseItemNote !== undefined) {
            baseItemNote.textContent = now.baseItemNote;
            under.push(baseItemNote);
        }
        // Moved only where one arrives or leaves: a control moved in the page loses the keyboard.
        for (const row of [baseFieldRow, baseItemRow, baseItemNote]) if (!under.includes(row)) row.remove();
        under.forEach((row, i) => {
            const above = i === 0 ? showAsRow : elementAt(under, i - 1);
            if (above.nextElementSibling !== row) above.after(row);
        });
        if (format.value !== now.numberFormat) format.value = now.numberFormat;
        sample.textContent = now.sample;
        if (now.refusal === undefined) {
            refusal.remove();
        } else {
            refusal.textContent = now.refusal;
            sample.after(refusal);
        }
    };
    draft.listeners.subscribe(drawn);
    caption.addEventListener('input', () => { draft.setCaption(caption.value); });
    aggregation.addEventListener('change', () => {
        const picked = view().aggregations.find(choice => choice.value === aggregation.value);
        if (picked === undefined) throw new Error(`Internal: '${aggregation.value}' is not an Aggregation the panel offers.`);
        draft.setAggregation(picked.value);
    });
    showAs.addEventListener('change', () => {
        const picked = pivotShowValuesAsList.find(s => s === showAs.value);
        if (picked === undefined) throw new Error(`Internal: '${showAs.value}' is not a Show Values As.`);
        draft.setShowValuesAs(picked);
    });
    baseField.addEventListener('change', () => { draft.setBaseField(baseField.value); });
    baseItem.addEventListener('change', () => { draft.setBaseItem(baseItem.value); });
    format.addEventListener('input', () => { draft.setNumberFormat(format.value); });

    panel.append(
        title, source,
        labelled(document, words.word('custom-name'), caption),
        labelled(document, words.word('summarize-by'), aggregation),
        ...notOffered,
        showAsRow,
        labelled(document, words.word('number-format'), format),
        sample,
        actions(document, words, () => { draft.apply(); }, handlers.cancel).box,
    );
    frame.append(panel);
    drawn();
    return Object.freeze({
        element: frame,
        takeKeyboard: () => { caption.focus(); },
        redraw: () => { draft.redraw(); },
        close: () => { draft.listeners.clear(); },
    });
}
