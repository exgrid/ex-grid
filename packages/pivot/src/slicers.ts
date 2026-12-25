// The slicers (ADR-0881): above the report, one box for each placed field that has one, with a button for each of the
// field's Items, pressed while the report shows it. A press alone shows that Item only; with Ctrl (⌘ on a Mac), or while
// Multi-Select is on, it adds the Item or takes it away; with Shift it shows the run from the Item pressed last. What a
// press writes is the field's Hidden Items, as Filter… writes them, so the two are one filter. A press names its Item by
// key and is taken against the layout as it stands then, so presses that follow each other faster than the report answers
// each act on the one before (spine rule 6).

import { pivotItemKeyId, setHiddenItems, type PivotItemInfo, type PivotItemKey, type PivotLayout } from '@ex-grid/pivot-engine';
import { itemsProblemText, type FieldItems } from './items';
import { defined, elementAt } from './must';
import { element } from './panels';
import type { PivotScreenWords } from './words';

/** The most Items a slicer draws a button for: it stands on the page the whole time, where Filter… is opened and closed. A
 * field of more says so, and is filtered by Filter…, which has a search. */
export const slicerItemCap = 1_000;

/** What one slicer is drawn from. */
export interface SlicerModel {
    readonly field: string;
    readonly caption: string;
    readonly items: FieldItems;
    /** The Items the report leaves out: the field's Hidden Items, or those its Label or Value Filter hides. */
    readonly hidden: readonly PivotItemKey[];
    /** Whether the field carries a filter of any kind, which Clear Filter takes away. */
    readonly filtered: boolean;
}

/** How a press reads the Items shown already: `only` leaves them out, `toggle` adds or takes away the one pressed, `run`
 * shows every Item from the one pressed last. */
export type SlicerPress = 'only' | 'toggle' | 'run';

/** Whom the slicers call back. */
export interface SlicerHandlers {
    /** An Item pressed; `from` is where a run starts. */
    readonly press: (field: string, key: PivotItemKey, how: SlicerPress, from: PivotItemKey) => void;
    readonly clear: (field: string) => void;
}

/**
 * The layout a press makes, `items` being every Item of the field in the slicer's order and `hidden` those the report
 * leaves out. Taking the last Item shown away shows them all, as Excel's slicer does; a hidden key no Item carries stays
 * hidden, for when later data brings it.
 */
export function slicerPressed(layout: PivotLayout, field: string, items: readonly PivotItemKey[], hidden: readonly PivotItemKey[], key: PivotItemKey, how: SlicerPress,
    from: PivotItemKey): PivotLayout {
    const ids = items.map(pivotItemKeyId);
    const pressed = pivotItemKeyId(key);
    const next = new Map(hidden.map(item => [pivotItemKeyId(item), item]));
    if (how === 'toggle') {
        if (!next.delete(pressed)) next.set(pressed, key);
        if (ids.every(id => next.has(id))) return setHiddenItems(layout, field, [], []).layout;
    } else {
        const at = ids.indexOf(pressed);
        const start = how === 'run' ? ids.indexOf(pivotItemKeyId(from)) : at;
        // The Item a run starts from may have left the data since: the run is then the Item pressed.
        const [first, last] = start < 0 ? [at, at] : [Math.min(start, at), Math.max(start, at)];
        items.forEach((item, index) => {
            const id = elementAt(ids, index);
            if (index >= first && index <= last) next.delete(id);
            else next.set(id, item);
        });
    }
    return setHiddenItems(layout, field, next.values(), []).layout;
}

interface Slicer {
    readonly box: HTMLElement;
    readonly caption: HTMLElement;
    readonly multi: HTMLButtonElement;
    readonly clear: HTMLButtonElement;
    readonly list: HTMLElement;
    readonly note: HTMLElement;
    readonly buttons: Map<string, HTMLButtonElement>;
    /** Whether Multi-Select is on: a press adds or takes away, for a hand with no Ctrl. */
    multiSelect: boolean;
    /** The Item pressed last, where a run starts. */
    last: PivotItemKey | undefined;
    /** The Item the Tab key reaches: the one the arrow keys moved to, or the first. */
    reached: string | undefined;
}

const svgNamespace = 'http://www.w3.org/2000/svg';

function icon(document: Document, path: string): SVGSVGElement {
    const svg = document.createElementNS(svgNamespace, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'ex-pivot-slicer-icon');
    const line = document.createElementNS(svgNamespace, 'path');
    line.setAttribute('d', path);
    svg.append(line);
    return svg;
}

// Two ticks beside two lines; a funnel with a cross.
const multiSelectPath = 'M1.5 4.5 3 6l2.5-3M1.5 11.5 3 13l2.5-3M8 4.5h6.5M8 11.5h6.5';
const clearFilterPath = 'M1.5 2.5h11L8.5 7.5v5l-3-1.5V7.5L1.5 2.5M11 10l4 4M15 10l-4 4';

/** The slicers of one pivot. */
export class SlicerStrip {
    /** Their box, which the pivot stands above the report while there is a slicer. */
    readonly element: HTMLElement;
    readonly #handlers: SlicerHandlers;
    readonly #slicers = new Map<string, Slicer>();

    constructor(document: Document, handlers: SlicerHandlers) {
        this.element = element(document, 'div', 'ex-pivot-slicers');
        this.element.setAttribute('role', 'group');
        this.#handlers = handlers;
    }

    /** Draws a slicer for each of `models`, in their order. A slicer keeps its elements while its field has one, so the
     * keyboard stays on the Item it is on. */
    draw(models: readonly SlicerModel[], words: PivotScreenWords): void {
        this.element.setAttribute('aria-label', words.word('slicers'));
        const drawn = models.map(model => {
            const slicer = this.#slicers.get(model.field) ?? this.#made(model.field);
            this.#slicers.set(model.field, slicer);
            this.#drawOne(slicer, model, words);
            return slicer.box;
        });
        for (const field of this.#slicers.keys()) {
            if (!models.some(model => model.field === field)) this.#slicers.delete(field);
        }
        place(this.element, drawn);
    }

    #made(field: string): Slicer {
        const document = this.element.ownerDocument;
        const button = (className: string, path: string, pressed: () => void): HTMLButtonElement => {
            const made = element(document, 'button', className);
            made.type = 'button';
            made.setAttribute('data-ex-claims', 'click');
            made.append(icon(document, path));
            made.addEventListener('click', pressed);
            return made;
        };
        const box = element(document, 'div', 'ex-pivot-slicer');
        box.setAttribute('role', 'group');
        const heading = element(document, 'div', 'ex-pivot-slicer-heading');
        const caption = element(document, 'span', 'ex-pivot-slicer-caption');
        const list = element(document, 'div', 'ex-pivot-slicer-items');
        const note = element(document, 'div', 'ex-pivot-slicer-note');
        note.setAttribute('role', 'status');
        const slicer: Slicer = {
            box, caption, list, note,
            multi: button('ex-pivot-slicer-button ex-pivot-slicer-multi', multiSelectPath, () => {
                slicer.multiSelect = !slicer.multiSelect;
                slicer.multi.setAttribute('aria-pressed', String(slicer.multiSelect));
            }),
            clear: button('ex-pivot-slicer-button ex-pivot-slicer-clear', clearFilterPath, () => {
                if (slicer.clear.getAttribute('aria-disabled') !== 'true') this.#handlers.clear(field);
            }),
            buttons: new Map(),
            multiSelect: false,
            last: undefined,
            reached: undefined,
        };
        slicer.multi.setAttribute('aria-pressed', 'false');
        list.addEventListener('keydown', event => { moveAlong(slicer, event); });
        heading.append(caption, slicer.multi, slicer.clear);
        box.append(heading, list);
        return slicer;
    }

    #drawOne(slicer: Slicer, model: SlicerModel, words: PivotScreenWords): void {
        const { items } = model;
        write(slicer.caption, model.caption);
        slicer.caption.title = model.caption;
        slicer.box.setAttribute('aria-label', model.caption);
        name(slicer.multi, words.word('multi-select'));
        name(slicer.clear, words.word('clear-filter'));
        // Never disabled outright: pressed, it would hand the keyboard to the page.
        slicer.clear.setAttribute('aria-disabled', String(!model.filtered));
        const page = items.listed;
        const note = items.problem !== undefined ? itemsProblemText(items.problem, words)
            : page === undefined ? words.word('loading')
            : page.total > Math.min(page.items.length, slicerItemCap) ? words.word('slicer-too-many-items')
            : undefined;
        if (note === undefined) slicer.note.remove();
        else {
            write(slicer.note, note);
            slicer.list.before(slicer.note);
        }
        this.#drawItems(slicer, model, note === undefined ? defined(page, 'the Items of a slicer').items : []);
        if (items.pending) slicer.list.setAttribute('aria-busy', 'true');
        else slicer.list.removeAttribute('aria-busy');
    }

    #drawItems(slicer: Slicer, model: SlicerModel, items: readonly PivotItemInfo[]): void {
        const hidden = new Set(model.hidden.map(pivotItemKeyId));
        const kept = new Map<string, HTMLButtonElement>();
        for (const item of items) {
            const id = pivotItemKeyId(item.key);
            const button = slicer.buttons.get(id) ?? this.#item(slicer, model.field, item.key);
            write(button, item.label);
            button.title = item.label;
            button.setAttribute('aria-pressed', String(!hidden.has(id)));
            kept.set(id, button);
        }
        slicer.buttons.clear();
        for (const [id, button] of kept) slicer.buttons.set(id, button);
        if (slicer.reached === undefined || !kept.has(slicer.reached)) [slicer.reached] = kept.keys();
        for (const [id, button] of kept) button.tabIndex = id === slicer.reached ? 0 : -1;
        place(slicer.list, [...kept.values()]);
    }

    #item(slicer: Slicer, field: string, key: PivotItemKey): HTMLButtonElement {
        const button = element(this.element.ownerDocument, 'button', 'ex-pivot-slicer-item');
        button.type = 'button';
        button.setAttribute('data-ex-claims', 'click keydown');
        button.addEventListener('click', event => {
            const how = event.shiftKey ? 'run' : event.ctrlKey || event.metaKey || slicer.multiSelect ? 'toggle' : 'only';
            const from = slicer.last ?? key;
            // A run keeps its start, so a second Shift press stretches or shrinks the same one.
            if (how !== 'run') slicer.last = key;
            reach(slicer, pivotItemKeyId(key));
            this.#handlers.press(field, key, how, from);
        });
        return button;
    }
}

function write(target: HTMLElement, text: string): void {
    if (target.textContent !== text) target.textContent = text;
}

function name(button: HTMLElement, label: string): void {
    button.setAttribute('aria-label', label);
    button.title = label;
}

function place(parent: HTMLElement, parts: readonly HTMLElement[]): void {
    const { children } = parent;
    if (parts.length !== children.length || parts.some((part, i) => children[i] !== part)) parent.replaceChildren(...parts);
}

function reach(slicer: Slicer, id: string): HTMLButtonElement | undefined {
    const button = slicer.buttons.get(id);
    if (button === undefined) return undefined;
    if (slicer.reached !== undefined) slicer.buttons.get(slicer.reached)?.setAttribute('tabindex', '-1');
    slicer.reached = id;
    button.tabIndex = 0;
    return button;
}

// The arrow keys, Home and End move among the Items, of which Tab reaches one.
function moveAlong(slicer: Slicer, event: KeyboardEvent): void {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const ids = [...slicer.buttons.keys()];
    const at = slicer.reached === undefined ? -1 : ids.indexOf(slicer.reached);
    const to = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? at + 1
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? at - 1
        : event.key === 'Home' ? 0
        : event.key === 'End' ? ids.length - 1
        : undefined;
    if (to === undefined) return;
    event.preventDefault();
    const id = ids[to];
    if (id !== undefined) reach(slicer, id)?.focus();
}
