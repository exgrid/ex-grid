// The Row Panels among the painted rows (ADR-0876): an element under each row whose panel is open, which the Consumer's
// content is mounted into and which stands while the row's panel stays painted, whatever becomes of the row's own element.

import { isA } from './any-window';
import { writeStyle } from './own-styles';

/** What a Row Panel's content is handed when it is mounted (ADR-0876). */
export interface GridRowPanelContext<Row> {
    /** The row it is open under, as the Window holds it now. */
    readonly row: Row;
}

/** The content mounted in a Row Panel that takes its row's next version in place (ADR-0876). */
export interface GridRowPanelContent<Row> {
    /** Hears the row's next version, or the same row handed again: what is in the panel, another grid or a form half written,
     * stands. */
    readonly update: (panel: GridRowPanelContext<Row>) => void;
    /** Settles once what was last handed stands in the slot, or answers `undefined` where it does already: for content a
     * framework renders after the mount. F6 into the panel waits for it, and what is typed meanwhile waits behind it. */
    readonly rendered?: () => PromiseLike<unknown> | undefined;
    /** Takes the content out of the slot. */
    readonly unmount: () => void;
}

/**
 * What fills the Row Panel open under a row (ADR-0876): mounts what the Consumer paints into `slot`, the panel's own element,
 * empty, and answers how to take it away. The panel is as tall as the source said and as wide as the grid's view; contents
 * larger than it scroll in it. It is mounted once the panel is in the DOM and kept while the panel stays painted. When a new
 * version of its row arrives, content answered with an `update` hears it and stands; content answered as the function that takes it
 * away is taken away and mounted again. The core writes the slot's own attributes, and nothing inside it. Hold the function: a
 * new one is mounted afresh in every panel.
 */
export type GridRowPanel<Row> = (slot: HTMLElement, panel: GridRowPanelContext<Row>) => (() => void) | GridRowPanelContent<Row>;

/** What one pass paints its panels by. */
export interface RowPanelPass<Row> {
    /** How wide the grid's view is: a panel's width, and it does not scroll sideways. */
    readonly widthPx: number;
    /** How wide the Row Headings and the Pinned Columns are together, which a panel's edges cover as a row's do. */
    readonly heldPx: number;
    /** How wide the Pinned Columns at the trailing edge are together (ADR-0857), which they cover too. */
    readonly heldEndPx: number;
    /** How many columns the panel's one cell spans. */
    readonly columnCount: number;
    /** The rows the header counts for in `aria-rowindex`. */
    readonly headerRowCount: number;
    /** What a screen reader is told the panel under a row is. */
    readonly labelOf: (row: Row) => string;
}

/** What of a pass the room itself is drawn by. */
export type RoomEdges = Pick<RowPanelPass<unknown>, 'widthPx' | 'heldPx' | 'heldEndPx'>;

/** Where a panel out of view stands, from the top of the painted rows, while it holds the keyboard. */
export interface PanelAway {
    readonly index: number;
    readonly topPx: number;
    readonly heightPx: number;
    /** Whether it stands above the painted rows. */
    readonly above: boolean;
}

interface OpenPanel<Row> {
    readonly element: HTMLElement;
    readonly slot: HTMLElement;
    index: number;
    row: Row;
    /** What it was mounted with, or `undefined` while a pass owes it a mount. */
    mounted: { readonly panel: GridRowPanel<Row>; readonly row: Row } | undefined;
    content: GridRowPanelContent<Row> | (() => void) | undefined;
}

// The room of a panel that has no content yet: as tall as the panel, holding a box as wide as the Viewport.
interface EmptyRoom {
    readonly element: HTMLElement;
    readonly box: HTMLElement;
}

/** The panels one grid shows. */
export class RowPanelSlots<Row> {
    readonly #doc: Document;
    #panel: GridRowPanel<Row> | undefined;
    // By row key, or without one by the row itself, as a Template cell's slot is kept.
    #open = new Map<unknown, OpenPanel<Row>>();
    #painted = new Map<unknown, OpenPanel<Row>>();
    // The room of a panel whose row has not come or is flung past, by position.
    #rooms = new Map<number, EmptyRoom>();
    #roomsPainted = new Map<number, EmptyRoom>();

    constructor(doc: Document) {
        this.#doc = doc;
    }

    /** What fills them; none in a grid whose Consumer gave none. */
    get panel(): GridRowPanel<Row> | undefined {
        return this.#panel;
    }

    set panel(panel: GridRowPanel<Row> | undefined) {
        this.#panel = panel;
    }

    /** The element of the panel open under the row at `index`, for this pass. */
    paint(key: unknown, row: Row, index: number, heightPx: number, pass: RowPanelPass<Row>): HTMLElement {
        let open = this.#open.get(key);
        if (open === undefined) {
            const slot = this.#doc.createElement('div');
            slot.className = 'ex-row-panel-slot';
            slot.setAttribute('role', 'gridcell');
            slot.setAttribute('aria-colindex', '1');
            // F6 comes here where the content has no control of its own, and the arrows then scroll it.
            slot.tabIndex = -1;
            const element = this.#doc.createElement('div');
            element.className = 'ex-row-panel';
            element.setAttribute('role', 'row');
            element.append(slot);
            open = { element, slot, index, row, mounted: undefined, content: undefined };
        }
        open.index = index;
        open.row = row;
        this.#painted.set(key, open);
        attribute(open.element, 'aria-rowindex', String(pass.headerRowCount + index + 1));
        attribute(open.slot, 'aria-colspan', String(pass.columnCount));
        attribute(open.slot, 'aria-label', pass.labelOf(row));
        size(open.element, roomStyle(heightPx, pass));
        size(open.slot, `width: ${String(pass.widthPx)}px`);
        return open.element;
    }

    /** Whether the panel under a row has its content, which a fling then leaves in it. */
    isFilled(key: unknown): boolean {
        return this.#open.get(key)?.mounted !== undefined;
    }

    /** Empty room for the panel under the row at `index`, which has not come yet or is flung past (ADR-0004). */
    room(index: number, heightPx: number, pass: RowPanelPass<Row>): HTMLElement {
        let room = this.#rooms.get(index);
        if (room === undefined) {
            const element = this.#doc.createElement('div');
            element.className = 'ex-row-panel';
            element.setAttribute('aria-hidden', 'true');
            const box = this.#doc.createElement('div');
            box.className = 'ex-row-panel-empty';
            element.append(box);
            room = { element, box };
        }
        this.#roomsPainted.set(index, room);
        size(room.element, roomStyle(heightPx, pass));
        size(room.box, `width: ${String(pass.widthPx)}px`);
        return room.element;
    }

    /** The panel that holds the keyboard and that this pass paints nowhere, its row scrolled away: it stays, where `placeOf`
     * says it stands, so what is being typed in it is not taken away; or `undefined`. */
    keep(active: Element | null, pass: RoomEdges, placeOf: (key: unknown, index: number) => PanelAway | undefined): { readonly element: HTMLElement; readonly above: boolean } | undefined {
        if (active === null) return undefined;
        for (const [key, open] of this.#open) {
            if (this.#painted.has(key) || !open.element.contains(active)) continue;
            const away = placeOf(key, open.index);
            if (away === undefined) return undefined;
            open.index = away.index;
            this.#painted.set(key, open);
            size(open.element, `position: absolute; top: ${String(away.topPx)}px; left: 0; right: 0; ${roomStyle(away.heightPx, pass)}`);
            return { element: open.element, above: away.above };
        }
        return undefined;
    }

    /** Ends a pass, once its elements stand in the DOM: the content of a panel no longer painted is taken away, and content
     * owed is mounted. */
    settle(): void {
        const gone = [...this.#open].filter(([key]) => !this.#painted.has(key));
        this.#open = this.#painted;
        this.#painted = new Map();
        this.#rooms = this.#roomsPainted;
        this.#roomsPainted = new Map();
        for (const [, open] of gone) unmount(open);
        const panel = this.#panel;
        if (panel === undefined) return;
        for (const open of this.#open.values()) {
            const { row, slot, mounted, content } = open;
            if (mounted !== undefined && mounted.panel === panel && mounted.row === row) continue;
            const handed = Object.freeze({ row });
            if (mounted !== undefined && mounted.panel === panel && typeof content === 'object') {
                open.mounted = { panel, row };
                content.update(handed);
                continue;
            }
            unmount(open);
            open.mounted = { panel, row };
            const answered: unknown = panel(slot, handed);
            if (!isContent<Row>(answered)) {
                throw new TypeError(`A rowPanel answers the function that takes its content away, or an object with update and unmount, not ${answered === null ? 'null' : typeof answered} (ADR-0876).`);
            }
            open.content = answered;
        }
    }

    /** The position of the row whose panel holds `target`, or `undefined` for one in none of them, or in one of a grid
     * inside one. */
    holding(target: Element): number | undefined {
        const nearest = target.closest('.ex-row-panel');
        for (const { element, index } of this.#open.values()) if (element === nearest) return index;
        return undefined;
    }

    /** The panel under the row at `index`, where it has its content: its slot, and what its content still owes. */
    at(index: number): { readonly slot: HTMLElement; readonly rendered: PromiseLike<unknown> | undefined } | undefined {
        for (const { slot, mounted, content, index: at } of this.#open.values()) {
            if (at === index && mounted !== undefined) return { slot, rendered: typeof content === 'object' ? content.rendered?.() : undefined };
        }
        return undefined;
    }

    /** Whether `target` is in one of these panels, in a grid inside one too. */
    contains(target: EventTarget | null): boolean {
        if (this.#open.size === 0 || !isA(target, 'Node')) return false;
        for (const { element } of this.#open.values()) if (element.contains(target)) return true;
        return false;
    }

    /** Takes every panel's content away with the grid. */
    destroy(): void {
        for (const open of this.#open.values()) unmount(open);
        this.#open.clear();
    }
}

function unmount<Row>(open: OpenPanel<Row>): void {
    const { content } = open;
    open.content = undefined;
    open.mounted = undefined;
    if (typeof content === 'object') content.unmount();
    else content?.();
}

function attribute(element: HTMLElement, name: string, value: string): void {
    if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

function roomStyle(heightPx: number, { widthPx, heldPx, heldEndPx }: RoomEdges): string {
    return `height: ${String(heightPx)}px${heldPx === 0 ? '' : `; --ex-row-panel-held-width: ${String(heldPx)}px`}`
        + (heldEndPx === 0 ? '' : `; --ex-row-panel-held-end-width: ${String(heldEndPx)}px; --ex-row-panel-view-width: ${String(widthPx)}px`);
}

const sized = new WeakMap<HTMLElement, string>();

// Written only when it changed, so a pass that moves nothing touches nothing.
function size(element: HTMLElement, style: string): void {
    if (sized.get(element) === style) return;
    sized.set(element, style);
    writeStyle(element, style);
}

function isContent<Row>(value: unknown): value is GridRowPanelContent<Row> | (() => void) {
    return typeof value === 'function' || (typeof value === 'object' && value !== null
        && 'update' in value && typeof value.update === 'function' && 'unmount' in value && typeof value.unmount === 'function');
}
