// The Column Panel (ADR-0856): every column the Consumer could show in one list, to show, hide and order. It edits a draft and
// hands the grid one answer once it is accepted; the grid says it to the Consumer, who holds the columns.

import {
    columnsChosen, movedTo, peersOf, placeAmong, unitAt, type ColumnPanelEntry,
} from '../chrome/column-panel-model';
import { columnPanelLabelIds } from '../chrome/column-panel-words';
import type { ColumnBand } from '../columns/column-geometry';
import { isA } from './any-window';
import type { ColumnsChosen } from './column-choice';

/** The heading over each band's columns, while any is pinned. */
const headOf: Readonly<Record<ColumnBand, string>> = Object.freeze({
    leading: columnPanelLabelIds.pinned, scrollable: columnPanelLabelIds.scrolling, trailing: columnPanelLabelIds.pinnedTrailing,
});

/** What the panel needs of the grid. */
export interface ColumnPanelHooks {
    /** A name unique to this grid, for the message's id. */
    readonly id: string;
    readonly entries: readonly ColumnPanelEntry[];
    readonly words: (id: string) => string;
    readonly apply: (chosen: ColumnsChosen) => void;
    readonly cancel: () => void;
    /** Says a sentence to a screen reader. */
    readonly say: (words: string) => void;
}

/** A row of the list: a column, or the label of a group, named by the first column under it. */
interface PanelRow {
    readonly key: string;
    readonly label: string;
    /** How many labels it stands under. */
    readonly depth: number;
    /** The entries it stands for. */
    readonly names: readonly string[];
}

/** The panel's form. */
export class ColumnPanel {
    readonly element: HTMLFormElement;
    readonly #doc: Document;
    readonly #hooks: ColumnPanelHooks;
    readonly #search: HTMLInputElement;
    readonly #all: HTMLInputElement;
    readonly #list: HTMLElement;
    readonly #message: HTMLElement;
    #entries: readonly ColumnPanelEntry[];
    // The rows drawn, by element, and the row the list's one tab stop stands on.
    readonly #rows = new Map<Element, PanelRow>();
    #stop: string | undefined;
    #dragged: { readonly row: PanelRow; over: PanelRow | undefined } | undefined;

    constructor(doc: Document, hooks: ColumnPanelHooks) {
        this.#doc = doc;
        this.#hooks = hooks;
        this.#entries = hooks.entries;
        const { words } = hooks;
        this.element = doc.createElement('form');
        this.element.className = 'ex-column-panel';
        this.element.noValidate = true;
        this.element.setAttribute('data-ex-claims', 'submit');
        this.#search = this.#made('input', 'ex-column-panel-search', {
            type: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': words(columnPanelLabelIds.search), placeholder: words(columnPanelLabelIds.search),
        });
        this.#all = this.#made('input', 'ex-column-panel-check', { type: 'checkbox' });
        const all = this.#made('label', 'ex-column-panel-all', {});
        all.append(this.#all, this.#text(words(columnPanelLabelIds.all)));
        this.#list = this.#made('div', 'ex-column-panel-list', { role: 'group', 'aria-label': words(columnPanelLabelIds.title) });
        this.#message = this.#made('p', 'ex-builder-message', { id: `${hooks.id}-message` });
        this.#message.hidden = true;
        const actions = this.#made('div', 'ex-popover-actions', {});
        const ok = this.#made('button', 'ex-column-panel-apply', { type: 'submit' });
        ok.textContent = words(columnPanelLabelIds.apply);
        const cancel = this.#made('button', 'ex-column-panel-cancel', { type: 'button' });
        cancel.textContent = words(columnPanelLabelIds.cancel);
        actions.append(ok, cancel);
        this.element.append(this.#search, all, this.#list, this.#message, actions);
        this.element.addEventListener('submit', event => {
            event.preventDefault();
            this.#accept();
        });
        cancel.addEventListener('click', () => { hooks.cancel(); });
        this.#search.addEventListener('input', () => { this.#draw(); });
        this.#all.addEventListener('change', () => { this.#show(this.#listed().map(entry => entry.name), this.#all.checked); });
        this.#list.addEventListener('change', this.#onChange);
        this.#list.addEventListener('click', this.#onClick);
        this.#list.addEventListener('keydown', this.#onKeyDown);
        this.#list.addEventListener('focusin', this.#onFocusIn);
        this.#list.addEventListener('pointerdown', this.#onPointerDown);
        this.#list.addEventListener('pointermove', this.#onPointerMove);
        this.#list.addEventListener('pointerup', this.#onPointerUp);
        this.#list.addEventListener('pointercancel', this.#dropDrag);
        this.#list.addEventListener('pointerleave', this.#onPointerLeave);
        this.#draw();
    }

    /** Puts the keyboard on the first column. */
    focusFirst(): void {
        const [first] = this.#rows.keys();
        this.#checkOf(first)?.focus({ preventScroll: true });
    }

    #accept(): void {
        const chosen = columnsChosen(this.#entries);
        if (chosen.columns.length > 0) {
            this.#hooks.apply(chosen);
            return;
        }
        const refusal = this.#hooks.words(columnPanelLabelIds.noneShown);
        this.#message.textContent = refusal;
        this.#message.hidden = false;
        this.#all.setAttribute('aria-describedby', this.#message.id);
        this.#all.focus();
        this.#hooks.say(refusal);
    }

    // The columns the search field leaves: those with its words in their header or in a label over them.
    #listed(): readonly ColumnPanelEntry[] {
        const words = this.#search.value.trim().toLocaleLowerCase();
        return words === '' ? this.#entries : this.#entries.filter(({ header, groups }) => [header, ...groups].some(text => text.toLocaleLowerCase().includes(words)));
    }

    get #searching(): boolean {
        return this.#search.value.trim() !== '';
    }

    #show(names: readonly string[], shown: boolean): void {
        for (const entry of this.#entries) {
            if (names.includes(entry.name)) entry.shown = shown || entry.required;
        }
        this.#message.hidden = true;
        this.#all.removeAttribute('aria-describedby');
        this.#paintChecks();
    }

    // The list drawn whole, as its order, or what is looked for, changes; the checks alone are painted where they change.
    #draw(focus?: string): void {
        const { words } = this.#hooks;
        const listed = this.#listed();
        this.#rows.clear();
        const parts: HTMLElement[] = [];
        const heads = listed.some(entry => entry.band !== 'scrollable');
        let open: readonly string[] = [];
        let band: ColumnBand | undefined;
        listed.forEach((entry, index) => {
            if (heads && entry.band !== band) {
                const head = this.#made('div', 'ex-column-panel-head', {});
                head.textContent = words(headOf[entry.band]);
                parts.push(head);
                open = [];
            }
            band = entry.band;
            entry.groups.forEach((label, depth) => {
                if (entry.groups.slice(0, depth + 1).every((each, i) => open[i] === each)) return;
                const { first, count } = unitAt(listed, index, depth);
                parts.push(this.#row({ key: `${depth} ${entry.name}`, label, depth, names: listed.slice(first, first + count).map(each => each.name) }, true));
                open = entry.groups.slice(0, depth + 1);
            });
            open = entry.groups;
            parts.push(this.#row({ key: entry.name, label: entry.header, depth: entry.groups.length, names: [entry.name] }, false));
        });
        if (parts.length === 0) {
            const none = this.#made('div', 'ex-column-panel-none', {});
            none.textContent = words(columnPanelLabelIds.noneFound);
            parts.push(none);
        }
        this.#list.replaceChildren(...parts);
        const rows = [...this.#rows];
        const [first] = rows;
        if (!rows.some(([, row]) => row.key === this.#stop)) this.#stop = first?.[1].key;
        this.#paintStops();
        this.#paintChecks();
        if (focus !== undefined) this.#checkOf(rows.find(([, row]) => row.key === focus)?.[0])?.focus();
    }

    #row(row: PanelRow, group: boolean): HTMLElement {
        const { words } = this.#hooks;
        const element = this.#made('div', group ? 'ex-column-panel-row ex-column-panel-group' : 'ex-column-panel-row', {});
        element.style.setProperty('--ex-column-panel-depth', String(row.depth));
        const handle = this.#made('span', 'ex-column-panel-handle', { 'aria-hidden': 'true' });
        const label = this.#made('label', 'ex-column-panel-label', { title: row.label });
        label.append(this.#made('input', 'ex-column-panel-check', { type: 'checkbox' }), this.#text(row.label));
        element.append(handle, label);
        const place = this.#placeOf(row);
        for (const [step, id] of [[-1, columnPanelLabelIds.moveUp], [1, columnPanelLabelIds.moveDown]] as const) {
            const button = this.#made('button', `ex-column-panel-move ex-column-panel-${step < 0 ? 'up' : 'down'}`, { type: 'button', tabindex: '-1', 'aria-label': words(id).replaceAll('{column}', () => row.label) });
            button.disabled = place === undefined || (step < 0 ? place.index === 0 : place.index === place.count - 1);
            element.append(button);
        }
        element.classList.toggle('ex-column-panel-still', place === undefined || place.count === 1);
        this.#rows.set(element, row);
        return element;
    }

    // Where a row stands among those it can pass; none while the list shows only some of the columns.
    #placeOf(row: PanelRow): { readonly index: number; readonly count: number } | undefined {
        if (this.#searching) return undefined;
        const at = this.#indexOf(row);
        const peers = peersOf(this.#entries, at, row.depth);
        return { index: placeAmong(peers, at), count: peers.length };
    }

    #indexOf(row: PanelRow): number {
        return this.#entries.findIndex(entry => entry.name === row.names[0]);
    }

    #move(row: PanelRow, to: number): void {
        const moved = this.#searching ? undefined : movedTo(this.#entries, this.#indexOf(row), row.depth, to);
        if (moved === undefined) return;
        this.#entries = moved;
        this.#stop = row.key;
        this.#draw(row.key);
        const place = this.#placeOf(row);
        if (place === undefined) return;
        this.#hooks.say(this.#hooks.words(columnPanelLabelIds.moved).replaceAll(/\{(column|position|count)\}/gu, (_, name: string) =>
            (name === 'column' ? row.label : String(name === 'position' ? place.index + 1 : place.count))));
    }

    #paintChecks(): void {
        paintCheck(this.#all, this.#listed());
        for (const [element, row] of this.#rows) {
            const check = this.#checkOf(element);
            if (check !== undefined) paintCheck(check, this.#entries.filter(entry => row.names.includes(entry.name)));
        }
    }

    // The list is one tab stop, whose place the arrows move; a check that cannot be changed is still reached, to be moved.
    #paintStops(): void {
        for (const [element, row] of this.#rows) {
            const check = this.#checkOf(element);
            if (check !== undefined) check.tabIndex = row.key === this.#stop ? 0 : -1;
        }
    }

    #checkOf(element: Element | undefined): HTMLInputElement | undefined {
        const check = element?.querySelector('input');
        return check === null ? undefined : check;
    }

    #rowOf(target: EventTarget | null): readonly [Element, PanelRow] | undefined {
        const element = isA(target, 'Element') ? target.closest('.ex-column-panel-row') : null;
        const row = element === null ? undefined : this.#rows.get(element);
        return element === null || row === undefined ? undefined : [element, row];
    }

    readonly #onChange = (event: Event): void => {
        const found = this.#rowOf(event.target);
        const check = this.#checkOf(found?.[0]);
        if (found !== undefined && check !== undefined) this.#show(found[1].names, check.checked);
    };

    readonly #onClick = (event: MouseEvent): void => {
        const button = isA(event.target, 'Element') ? event.target.closest('.ex-column-panel-move') : null;
        const found = this.#rowOf(event.target);
        const place = found === undefined ? undefined : this.#placeOf(found[1]);
        if (button === null || found === undefined || place === undefined) return;
        this.#move(found[1], place.index + (button.classList.contains('ex-column-panel-up') ? -1 : 1));
    };

    readonly #onKeyDown = (event: KeyboardEvent): void => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
        const found = this.#rowOf(event.target);
        if (found === undefined) return;
        event.preventDefault();
        const step = event.key === 'ArrowUp' ? -1 : 1;
        if (event.altKey) {
            const place = this.#placeOf(found[1]);
            if (place !== undefined) this.#move(found[1], place.index + step);
            return;
        }
        const elements = [...this.#rows.keys()];
        this.#checkOf(elements[elements.indexOf(found[0]) + step])?.focus();
    };

    readonly #onFocusIn = (event: FocusEvent): void => {
        const found = this.#rowOf(event.target);
        if (found === undefined) return;
        this.#stop = found[1].key;
        this.#paintStops();
    };

    // A drag begins on the handle. The browser says which row the pointer is over, a finger's too once its capture is let go,
    // so nothing is measured.
    readonly #onPointerDown = (event: PointerEvent): void => {
        const found = this.#rowOf(event.target);
        if (event.button !== 0 || found === undefined || !isA(event.target, 'Element') || !event.target.classList.contains('ex-column-panel-handle')) return;
        const place = this.#placeOf(found[1]);
        if (place === undefined || place.count === 1) return;
        event.preventDefault();
        if (event.target.hasPointerCapture(event.pointerId)) event.target.releasePointerCapture(event.pointerId);
        this.#dragged = { row: found[1], over: undefined };
        this.#paintDrag();
    };

    readonly #onPointerMove = (event: PointerEvent): void => {
        const dragged = this.#dragged;
        if (dragged === undefined) return;
        // The button was let go where nothing here could hear it.
        if (event.buttons === 0) {
            this.#dropDrag();
            return;
        }
        const over = this.#rowOf(event.target)?.[1];
        if (over === dragged.over) return;
        dragged.over = over;
        this.#paintDrag();
    };

    readonly #onPointerUp = (): void => {
        const dragged = this.#dragged;
        const to = this.#dropPlace();
        this.#dropDrag();
        if (dragged !== undefined && to !== undefined) this.#move(dragged.row, to.to);
    };

    readonly #onPointerLeave = (): void => {
        if (this.#dragged === undefined) return;
        this.#dragged.over = undefined;
        this.#paintDrag();
    };

    readonly #dropDrag = (): void => {
        if (this.#dragged === undefined) return;
        this.#dragged = undefined;
        this.#paintDrag();
    };

    // The place the row in hand would take: that of the peer the pointer is over, or over a row inside it.
    #dropPlace(): { readonly from: number; readonly to: number; readonly names: readonly string[] } | undefined {
        const dragged = this.#dragged;
        if (dragged?.over === undefined) return undefined;
        const at = this.#indexOf(dragged.row);
        const peers = peersOf(this.#entries, at, dragged.row.depth);
        const from = placeAmong(peers, at);
        const to = placeAmong(peers, this.#indexOf(dragged.over));
        const peer = peers[to];
        return peer === undefined || to === from ? undefined : { from, to, names: this.#entries.slice(peer.first, peer.first + peer.count).map(entry => entry.name) };
    }

    #paintDrag(): void {
        const dragged = this.#dragged;
        const drop = this.#dropPlace();
        this.#list.classList.toggle('ex-column-panel-dragging', dragged !== undefined);
        const rows = [...this.#rows];
        const inDrop = rows.filter(([, row]) => drop !== undefined && row.names.every(name => drop.names.includes(name)));
        const before = drop !== undefined && drop.to < drop.from ? inDrop[0]?.[0] : undefined;
        const after = drop !== undefined && drop.to > drop.from ? inDrop.at(-1)?.[0] : undefined;
        for (const [element, row] of rows) {
            element.classList.toggle('ex-column-panel-held', dragged !== undefined && row.names.every(name => dragged.row.names.includes(name)));
            element.classList.toggle('ex-column-panel-before', element === before);
            element.classList.toggle('ex-column-panel-after', element === after);
        }
    }

    #made<Name extends 'div' | 'span' | 'p' | 'label' | 'button' | 'input'>(name: Name, className: string, attributes: Readonly<Record<string, string>>): HTMLElementTagNameMap[Name] {
        const element = this.#doc.createElement(name);
        element.className = className;
        for (const [attribute, value] of Object.entries(attributes)) element.setAttribute(attribute, value);
        return element;
    }

    #text(words: string): HTMLElement {
        const text = this.#made('span', 'ex-column-panel-text', {});
        text.textContent = words;
        return text;
    }
}

// A check says its columns are all shown, none, or some.
function paintCheck(check: HTMLInputElement, entries: readonly ColumnPanelEntry[]): void {
    const shown = entries.filter(entry => entry.shown).length;
    check.checked = entries.length > 0 && shown === entries.length;
    check.indeterminate = shown > 0 && shown < entries.length;
    // Still reached by the keyboard, since a column that cannot be hidden can be moved.
    check.setAttribute('aria-disabled', String(entries.every(entry => entry.required)));
}
