// Template cells (ADR-0020): content of the Consumer's own, mounted in a slot that is kept by its row and column while they are
// painted. The keyboard is asked for with a number, which the cell's content answers once it stands (ADR-0037).

import { isA } from './any-window';
import { itemAt } from '../must';
import { sameCell, type CellPosition } from '../selection/cell';
import type { GridTemplate, GridTemplateCell, ResolvedColumn } from './grid-column';
import type { GridHost } from './grid-host';
import { keyboardTargetIn } from './keyboard-target';

/** What the Template cells ask of the grid. */
export type TemplateCellsHost<Row> = Pick<GridHost<Row>,
    'destroyed' | 'inHand' | 'kept' | 'keyboard' | 'options' | 'painted' | 'root' | 'source' | 'viewport'>;

/** A Template cell's content as mounted (ADR-0020): its slot, what it was mounted with, and how to take it
 * away. `cell` is undefined while a pass owes it a mount. */
export interface MountedTemplate<Row> {
    readonly slot: HTMLElement;
    template: GridTemplate<Row>;
    row: Row;
    readonly column: string;
    cell: GridTemplateCell<Row> | undefined;
    unmount: (() => void) | undefined;
}

/** What the Template cells of a row are painted by (ADR-0020): the row's key, the slots this pass has painted so far, and
 * the ones of this row. */
export interface TemplatePass<Row> {
    readonly key: unknown;
    readonly used: Set<MountedTemplate<Row>>;
    readonly slots: MountedTemplate<Row>[];
}

/** A Template's answer, checked as an untyped Consumer may give it. */
function isUnmount(value: unknown): value is () => void {
    return typeof value === 'function';
}

/** Mounts a Consumer's content in the cells of Template Columns, keeps it while its row is painted, and hands it the keyboard when asked. */
export class TemplateCells<Row> {
    readonly #grid: TemplateCellsHost<Row>;
    // A Template cell's focus request (ADR-0037): pending from the Space that asked until the pass that paints
    // the cell hands it over, then gone, so a cell mounted again later is never handed it. Dropped if the
    // Focus moves first.
    #request: { readonly cell: CellPosition; readonly number: number } | undefined;
    #requests = 0;
    // The Template cells' content as mounted (ADR-0020), by row key and column: a cell painted again keeps its
    // slot, and its content is mounted again into it only when its row instance changed or a request is handed
    // over. Mounts wait until the rows are in the DOM.
    readonly #mounted = new Map<unknown, Map<string, MountedTemplate<Row>>>();

    constructor(grid: TemplateCellsHost<Row>) {
        this.#grid = grid;
    }

    /** Asks the content of the cell for the keyboard: the pass that paints the cell hands it the request (ADR-0037). */
    askFocus(cell: CellPosition): void {
        this.#requests += 1;
        this.#request = { cell, number: this.#requests };
    }

    /** Every cell's content is taken away with the grid. */
    dispose(): void {
        for (const byColumn of this.#mounted.values()) {
            for (const mounted of byColumn.values()) this.#unmount(mounted);
        }
        this.#mounted.clear();
    }

    /** The Template cells' content, once the rows stand in the DOM (ADR-0020): a slot no longer painted has its
     * content taken away, a slot owed a mount is mounted, and a focus request is handed to the cell it was
     * made for on the pass that paints it, then gone (ADR-0037). */
    mountOwed(used: ReadonlySet<MountedTemplate<Row>>): void {
        for (const [key, byColumn] of this.#mounted) {
            for (const [name, mounted] of byColumn) {
                if (used.has(mounted)) continue;
                byColumn.delete(name);
                this.#unmount(mounted);
            }
            if (byColumn.size === 0) this.#mounted.delete(key);
        }
        const handed = this.#requestHanded(used);
        for (const mounted of used) {
            if (mounted.cell === undefined && mounted !== handed?.mounted) this.#mount(mounted, 0);
        }
        if (handed !== undefined) this.#mount(handed.mounted, handed.number);
    }

    // The slot this pass hands the focus request to, and the request, which is then gone: the Focus's cell,
    // once it is painted. A Focus moved first takes the request with it: nothing may take the keyboard for a
    // cell the user left.
    #requestHanded(used: ReadonlySet<MountedTemplate<Row>>): { readonly mounted: MountedTemplate<Row>; readonly number: number } | undefined {
        const request = this.#request;
        if (request === undefined) return undefined;
        const focus = this.#grid.kept.selection.focus;
        if (focus === undefined || !sameCell(focus, request.cell)) {
            this.#request = undefined;
            return undefined;
        }
        const held = this.#grid.inHand.at(focus.row);
        if (held === undefined || !this.#grid.painted.hasCell(focus)) return undefined;
        this.#request = undefined;
        const rowKey = this.#grid.source.rowKey;
        const mounted = this.#mounted.get(rowKey === undefined ? held.row : rowKey(held.row))?.get(itemAt(this.#grid.options.columns, focus.column).column.name);
        return mounted !== undefined && used.has(mounted) ? { mounted, number: request.number } : undefined;
    }

    // Mounts a Template cell's content into its slot, taking away what was mounted there first (ADR-0020).
    #mount(mounted: MountedTemplate<Row>, focusRequest: number): void {
        this.#unmount(mounted);
        const cell: GridTemplateCell<Row> = Object.freeze({
            row: mounted.row, column: mounted.column, focusRequest, takeKeyboard: this.#takeKeyboard,
        });
        mounted.cell = cell;
        const unmount: unknown = mounted.template(mounted.slot, cell);
        if (!isUnmount(unmount)) {
            throw new TypeError(`Column '${mounted.column}': a template answers the function that takes its content away, not ${typeof unmount} (ADR-0020).`);
        }
        mounted.unmount = unmount;
    }

    #unmount(mounted: MountedTemplate<Row>): void {
        const unmount = mounted.unmount;
        mounted.unmount = undefined;
        mounted.cell = undefined;
        unmount?.();
    }

    // A Template cell's content asking for the keyboard (ADR-0037): granted only while it is still this grid's,
    // DOM focus inside its root or on nothing (ADR-0204). A container hands it to its first enabled text field,
    // with its text selected, or else to its first enabled control.
    readonly #takeKeyboard = (control: HTMLElement): void => {
        if (!isA(control, 'HTMLElement')) {
            throw new TypeError('takeKeyboard is handed the element that takes the keyboard.');
        }
        // Content taken away since, or a grid gone, has nothing to hand the keyboard to.
        if (this.#grid.destroyed || !control.isConnected) return;
        if (!this.#grid.viewport.contains(control)) {
            throw new RangeError('takeKeyboard is handed a control inside its own cell: this grid hands the keyboard only within its rows.');
        }
        const { target, field } = keyboardTargetIn(control, 'takeKeyboard');
        // Only while the keyboard is still the grid's (ADR-0204).
        if (!this.#grid.keyboard.isHere()) return;
        target.focus({ preventScroll: true });
        field?.select();
    };

    /** The slot of a Template cell (ADR-0020): kept by its row's key and its column while it is painted, so a
     * row painted again keeps its content. Owed a mount when it is new, or its row instance or template
     * changed. A key met twice in one Window paints its content once, in the first of its rows (ADR-0140):
     * one slot cannot stand in two places. */
    slotFor(row: Row, resolved: ResolvedColumn<Row>, template: GridTemplate<Row>, paint: TemplatePass<Row>): MountedTemplate<Row> | undefined {
        let byColumn = this.#mounted.get(paint.key);
        if (byColumn === undefined) {
            byColumn = new Map();
            this.#mounted.set(paint.key, byColumn);
        }
        const name = resolved.column.name;
        let mounted = byColumn.get(name);
        if (mounted !== undefined && paint.used.has(mounted)) return undefined;
        if (mounted === undefined) {
            mounted = { slot: this.#grid.root.ownerDocument.createElement('div'), template, row, column: name, cell: undefined, unmount: undefined };
            byColumn.set(name, mounted);
        } else if (mounted.template !== template || mounted.row !== row) {
            mounted.template = template;
            mounted.row = row;
            mounted.cell = undefined;
        }
        paint.used.add(mounted);
        paint.slots.push(mounted);
        return mounted;
    }
}
