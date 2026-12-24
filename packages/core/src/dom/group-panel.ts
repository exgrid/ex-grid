// The Group Panel (ADR-0862): a band inside the grid's root, above the header, that holds the columns the rows are
// grouped by, outermost first. A header is dropped on it to group by that column, a chip dragged along it changes the
// order, and a chip's button takes its column out. The band only says what was asked: the Consumer holds the grouping
// and hands it back (ADR-0001). Nothing in it is a tab stop, since the grid is one (ADR-0020); the column menu carries
// the same two commands.

import { isA } from './any-window';
import { writeStyle } from './own-styles';

/** The grouping's declarations of a grid's options (ADR-0862). */
export interface GroupPanelOptions {
    /** Shows the Group Panel (ADR-0862): a band above the header that holds the columns in
     * {@link GroupPanelOptions.groupedBy}, to drop headers on. Its height is the header row's and comes off
     * `viewportHeight`. Off unless given; the column menu carries the grouping's commands either way. */
    readonly showGroupPanel?: boolean;
    /** The `name`s of the columns the rows are grouped by, outermost first, as your source groups them: none for an empty
     * list. The grid groups nothing by it (ADR-0001). A name the grid has no column of is shown as it is. Given together
     * with {@link GroupPanelOptions.onGroupedByChanged}. */
    readonly groupedBy?: readonly string[];
    /** Hears the columns the user asked to group by, outermost first (ADR-0862): group your source by them
     * (`source.groups.setBy`) and hand them back as {@link GroupPanelOptions.groupedBy}. */
    readonly onGroupedByChanged?: (groupedBy: readonly string[]) => void;
}

/** The grouping's declarations, taken and checked. */
export interface GroupPanelDeclarations {
    readonly shown: boolean;
    readonly by: readonly string[];
    readonly heard: (groupedBy: readonly string[]) => void;
}

/** The declarations in `options`, checked as an untyped caller may hand them; undefined for a grid that declares no
 * grouping. */
export function groupPanelDeclarations(options: GroupPanelOptions): GroupPanelDeclarations | undefined {
    const { showGroupPanel, groupedBy, onGroupedByChanged }: { readonly showGroupPanel?: unknown; readonly groupedBy?: unknown; readonly onGroupedByChanged?: unknown } = options;
    if (showGroupPanel !== undefined && typeof showGroupPanel !== 'boolean') throw new TypeError('showGroupPanel is true or false.');
    if (onGroupedByChanged !== undefined && typeof onGroupedByChanged !== 'function') throw new TypeError('onGroupedByChanged is a function of the names grouped by (ADR-0862).');
    if (groupedBy !== undefined && (!Array.isArray(groupedBy) || groupedBy.some(name => typeof name !== 'string' || name === '') || new Set(groupedBy).size < groupedBy.length)) {
        throw new TypeError(`groupedBy is a list of column names, each once, not ${JSON.stringify(groupedBy)} (ADR-0862).`);
    }
    if ((groupedBy === undefined) !== (onGroupedByChanged === undefined) || (showGroupPanel === true && groupedBy === undefined)) {
        throw new TypeError('groupedBy and onGroupedByChanged are given together, and showGroupPanel only with them: a grouping nobody hears could not be changed (ADR-0862).');
    }
    return options.groupedBy === undefined || options.onGroupedByChanged === undefined
        ? undefined
        : { shown: showGroupPanel === true, by: Object.freeze([...options.groupedBy]), heard: options.onGroupedByChanged };
}

/** Where a drag over the panel would put its column: in the place of the chip it is over, or last. */
export type GroupPanelPlace = { readonly instead: string } | 'last';

/** `by` with `name` in the place a drag names, taken out of its own first. Undefined where the chip it was over is no longer
 * grouped by, or nothing would change. */
export function groupedWith(by: readonly string[], name: string, place: GroupPanelPlace): readonly string[] | undefined {
    const at = place === 'last' ? by.length : by.indexOf(place.instead);
    if (at < 0) return undefined;
    const next = by.filter(each => each !== name);
    next.splice(at, 0, name);
    return next.every((each, i) => each === by[i]) ? undefined : Object.freeze(next);
}

/** What the band tells the grid. */
export interface GroupPanelHooks {
    /** A chip was pressed, which a drag may follow. */
    readonly pressed: (name: string, event: MouseEvent) => void;
    /** A chip's button was pressed. */
    readonly removed: (name: string) => void;
}

/** What one pass shows in the band. */
export interface GroupPanelPaint {
    readonly topPx: number;
    readonly heightPx: number;
    /** The band's width in pixels, or `undefined` to stretch with the root. */
    readonly widthPx: number | undefined;
    readonly chips: readonly { readonly name: string; readonly label: string; readonly remove: string }[];
    readonly label: string;
    /** The words of a band that holds none. */
    readonly empty: string;
    /** The place a drag in hand would drop at, and the column it holds; undefined while none is over the band. */
    readonly drop: { readonly name: string; readonly place: GroupPanelPlace } | undefined;
}

/** The band's elements and the two listeners on it. */
export class GroupPanel {
    readonly band: HTMLElement;
    readonly #doc: Document;
    readonly #hooks: GroupPanelHooks;
    // Each chip painted, by its column's name, and the name each stands for.
    readonly #names = new Map<Element, string>();
    #painted = '';

    constructor(doc: Document, hooks: GroupPanelHooks) {
        this.#doc = doc;
        this.#hooks = hooks;
        this.band = doc.createElement('div');
        this.band.className = 'ex-group-panel';
        this.band.setAttribute('role', 'group');
        this.band.addEventListener('mousedown', this.#onMouseDown);
        this.band.addEventListener('click', this.#onClick);
    }

    /** The place in the band an event stands over, or undefined where it is outside it. */
    placeAt(target: EventTarget | null): GroupPanelPlace | undefined {
        if (!isA(target, 'Element') || !this.band.contains(target)) return undefined;
        const name = this.#nameOf(target);
        return name === undefined ? 'last' : { instead: name };
    }

    paint(paint: GroupPanelPaint): void {
        writeStyle(this.band, `top: ${paint.topPx}px; height: ${paint.heightPx}px; ${paint.widthPx === undefined ? 'right: 0' : `width: ${paint.widthPx}px`}`);
        // Made again only when what it says changes, so a press on a chip still stands on it when it is let go.
        const says = JSON.stringify([paint.label, paint.empty, paint.chips]);
        if (says !== this.#painted) {
            this.#painted = says;
            this.band.setAttribute('aria-label', paint.label);
            this.#names.clear();
            this.band.replaceChildren(...(paint.chips.length === 0 ? [this.#element('span', 'ex-group-panel-empty', paint.empty)] : paint.chips.map(each => {
                const chip = this.#element('span', 'ex-group-chip', '');
                const remove = this.#element('button', 'ex-group-chip-remove', '');
                for (const [name, value] of [['type', 'button'], ['tabindex', '-1'], ['aria-label', each.remove]] as const) remove.setAttribute(name, value);
                chip.append(this.#element('span', 'ex-group-chip-label', each.label), remove);
                this.#names.set(chip, each.name);
                return chip;
            })));
        }
        const { drop } = paint;
        this.band.classList.toggle('ex-group-panel-drop', drop !== undefined);
        const held = paint.chips.findIndex(each => each.name === drop?.name);
        const over = drop === undefined || drop.place === 'last' ? -1 : paint.chips.findIndex(each => drop.place !== 'last' && each.name === drop.place.instead);
        [...this.#names.keys()].forEach((chip, at) => {
            // A chip moved from the left lands after the one it is over, whose place it takes; any other before it.
            chip.classList.toggle('ex-group-chip-before', at === over && held !== over && !(held >= 0 && held < over));
            chip.classList.toggle('ex-group-chip-after', (at === over && held >= 0 && held < over) || (drop?.place === 'last' && at === paint.chips.length - 1 && held !== at));
        });
    }

    #element(tag: string, className: string, text: string): HTMLElement {
        const element = this.#doc.createElement(tag);
        element.className = className;
        element.textContent = text;
        return element;
    }

    #nameOf(target: Element): string | undefined {
        const chip = target.closest('.ex-group-chip');
        return chip === null ? undefined : this.#names.get(chip);
    }

    // No press in the band takes the keyboard from the grid.
    readonly #onMouseDown = (event: MouseEvent): void => {
        event.preventDefault();
        if (event.button !== 0 || !isA(event.target, 'Element') || event.target.closest('.ex-group-chip-remove') !== null) return;
        const name = this.#nameOf(event.target);
        if (name !== undefined) this.#hooks.pressed(name, event);
    };

    readonly #onClick = (event: MouseEvent): void => {
        if (!isA(event.target, 'Element') || event.target.closest('.ex-group-chip-remove') === null) return;
        const name = this.#nameOf(event.target);
        if (name !== undefined) this.#hooks.removed(name);
    };
}
