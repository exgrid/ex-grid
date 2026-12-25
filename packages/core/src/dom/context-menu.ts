// The Context Menu (ADR-0036, ADR-0039, ADR-0040): the core's commands and the Consumer's, on the cell a secondary click, a long
// press or the menu key names. How it stands is `popovers.ts`'s; what it is opened on, and what it offers, is decided here.

import { isA } from './any-window';
import { gridCommandIds } from '../chrome/command-ids';
import { resolveMenuKey } from '../chrome/menu-keys';
import { defined, itemAt } from '../must';
import { isThenable } from '../thenable';
import type { CellPosition } from '../selection/cell';
import { sameRanges } from '../selection/range';
import { fillHandleRange } from '../selection/fill-rules';
import { sameItems } from '../same-items';
import { rowsRefusal } from '../rows/row-intents';
import { coreCommand, type GridCommand, type GridContextMenuContext } from './grid-command';
import type { GridHost } from './grid-host';
import type { ClientPoint } from './open-edit';
import type { OrderTaken } from './order-taken';

/** What the Context Menu asks of the grid. */
export type ContextMenuHost<Row> = Pick<GridHost<Row>,
    'apply' | 'cellLeftPx' | 'columnNames' | 'commits' | 'copies' | 'destroyed' | 'entries' | 'extent' | 'fillHandle'
    | 'focusKeys' | 'gate' | 'geometry' | 'handedVersion' | 'inputOrder' | 'keyboard' | 'options' | 'orderNow'
    | 'pastes' | 'pointed' | 'pointer' | 'popovers' | 'reconcileSelection' | 'root' | 'rowEdits' | 'rowResize'
    | 'scrollLeftPx' | 'scrollTopPx' | 'selection' | 'state' | 'stillUnder' | 'totalRows' | 'touch' | 'turnPageTo'
    | 'viewport' | 'works' | 'writeKeys'>;

/** The commands a Consumer's `contextCommands` answered, checked: a command the menu cannot show or run is the
 * Consumer's defect, refused by name rather than shown as a blank or a button that does nothing. */
function checkedCommands(commands: unknown): readonly GridCommand[] {
    if (!Array.isArray(commands)) throw new TypeError('contextCommands answers an array of commands.');
    return (commands as readonly unknown[]).map(command => {
        if (!isCommand(command)) {
            throw new TypeError('A command contextCommands answers is { id: string, enabled: boolean, invoke: function }.');
        }
        return command;
    });
}

function isCommand(value: unknown): value is GridCommand {
    if (typeof value !== 'object' || value === null) return false;
    const { id, enabled, invoke } = value as { readonly id?: unknown; readonly enabled?: unknown; readonly invoke?: unknown };
    return typeof id === 'string' && typeof enabled === 'boolean' && typeof invoke === 'function';
}

/** Opens the Context Menu on a cell, by the pointer, a touch or the keyboard, with the core's commands and the Consumer's. */
export class ContextMenu<Row> {
    readonly #grid: ContextMenuHost<Row>;
    // The cell a secondary press on the rows landed on, and where, which the Context Menu its contextmenu raises opens
    // on: what that menu commits may move the page before the event arrives (ADR-0036, ADR-0240).
    #press: { readonly at: CellPosition | undefined; readonly leftPx: number; readonly topPx: number | undefined } | undefined;

    constructor(grid: ContextMenuHost<Row>) {
        this.#grid = grid;
    }

    // A secondary click on the rows. Outside the Selection it collapses it onto the cell it lands on, so what a
    // command will act on is what the user can see; inside it, the Selection stands. The browser's own menu
    // never appears over the rows. A press past an open editor commits it first; a Reject or a refusal holds
    // it, and the click opens nothing (ADR-0010, ADR-0034).
    readonly onContextMenu = (event: MouseEvent): void => {
        // The browser's own menu for a finger held on the Selection Handle is not the user's (ADR-0700).
        if (this.#grid.touch.onControl(event.target)) {
            event.preventDefault();
            return;
        }
        // The grip on a Row Heading's edge is that heading's: the menu opens there as it does a pixel above (ADR-0871).
        const onGrip = this.#grid.rowResize.gripPoint(event);
        if (event.target !== this.#grid.viewport && onGrip === undefined) return;
        event.preventDefault();
        if (this.#grid.touch.pressesLong() || this.#grid.pointed.tookPress()) return;
        this.#grid.inputOrder.answer();
        // A commit made pending holds this event, which is taken again at its turn, with the press still noted.
        if (!this.#grid.commits.commit()) return;
        // The press that raised it says the cell, read before the commit or the page's answer to it moved anything;
        // a contextmenu with no press of its own reads the cell under it now.
        const pressed = this.#press ?? onGrip;
        this.#press = undefined;
        this.#grid.reconcileSelection();
        const at = pressed === undefined ? this.#grid.pointer.cellUnder(event) : pressed.at;
        const topPx = pressed === undefined ? this.#grid.pointer.viewportYOf(event) : pressed.topPx;
        if (at === undefined || topPx === undefined) {
            this.#grid.popovers.close(true);
            return;
        }
        this.#grid.keyboard.keepTab();
        const selection = this.#grid.selection;
        if (!selection.contains(at)) this.#grid.apply(selection.click(at, this.#grid.extent));
        this.open(at, pressed === undefined ? event.offsetX - this.#grid.scrollLeftPx : pressed.leftPx, topPx);
    };

    // Notes a press that raises the menu, where it was made; any other ends the one before it.
    pressed(event: MouseEvent, secondary: boolean): void {
        this.#press = !secondary ? undefined
            : event.target === this.#grid.viewport ? { at: this.#grid.pointer.cellUnder(event), leftPx: event.offsetX - this.#grid.scrollLeftPx, topPx: this.#grid.pointer.viewportYOf(event) }
                : this.#grid.rowResize.gripPoint(event);
    }

    // A press released where no menu follows it is no press a later one was raised by.
    released(): void {
        this.#press = undefined;
    }

    // The Context Menu from the keyboard, on the Focus, which is inside the Selection by construction, so
    // nothing about the Selection changes. It opens at the Focus cell's corner, where the user's attention
    // already is (ADR-0036).
    openAtFocus(): void {
        this.#grid.reconcileSelection();
        const focus = this.#grid.selection.focus;
        if (focus === undefined || this.#grid.geometry === undefined) return;
        this.#grid.turnPageTo(focus.row);
        const geometry = defined(this.#grid.geometry, 'the geometry a page turn resolves');
        this.open(focus, this.#grid.cellLeftPx(focus.column), geometry.viewportTopPxOf(focus.row, this.#grid.scrollTopPx));
    }

    // Opens the Context Menu on `cell`, at (leftPx, topPx) in the Viewport's readable box: the core's commands,
    // then the Consumer's, asked for now. Its first enabled item takes the keyboard (ADR-0039). A cell whose
    // row the Window does not hold opens nothing: there is no row to hand the commands. Commands answered later
    // take the menu's place in the Input Order (ADR-0421): it stands once they come, and what was typed meanwhile
    // reaches it then.
    open(cell: CellPosition, leftPx: number, topPx: number, client?: ClientPoint): void {
        const { window, windowStart } = this.#grid.state;
        const slice = cell.row - windowStart;
        if (slice < 0 || slice >= window.length || cell.column >= this.#grid.options.columns.length) return;
        const against = this.#grid.orderNow();
        const core = this.#commands(cell, against, client);
        const { column } = itemAt(this.#grid.options.columns, cell.column);
        const context: GridContextMenuContext<Row> = Object.freeze({
            row: itemAt(window, slice), column: column.name, columnType: column.type,
            selection: this.#grid.selection.ranges, rowSequenceVersion: this.#grid.handedVersion(), commands: core,
        });
        const answer = this.#grid.options.contextCommands === undefined ? Object.freeze([]) : this.#grid.options.contextCommands(context);
        if (!isThenable(answer)) {
            this.#stand(context, [...core, ...checkedCommands(answer)], against, leftPx, topPx, client);
            return;
        }
        // A menu standing goes now, the keyboard back on the grid, so no press reaches its commands while the next
        // menu's are out, and what is typed meanwhile is held for the menu that stands.
        this.#grid.popovers.close(true);
        const names = this.#grid.columnNames;
        // oxlint-disable-next-line ex-grid/no-catch -- an answer given up as an AbortError stands no menu; anything else is rethrown
        this.#grid.works.place(() => Promise.resolve(answer).then(extra => {
            // The Selection the commands act on went with an order, a source or columns that moved meanwhile, as an open
            // menu goes (ADR-0011, ADR-0036), or was placed elsewhere by the Consumer: no menu stands over another
            // Selection.
            if (this.#grid.destroyed || !this.#grid.stillUnder(against) || !sameItems(this.#grid.columnNames, names)
                || !sameRanges(this.#grid.selection.ranges, context.selection)) return;
            this.#stand(context, [...core, ...checkedCommands(extra)], against, leftPx, topPx, client);
        }, (error: unknown) => {
            // Given up by whoever answers, who says why itself, as a Find step is: no menu stands, and nothing more is
            // said (ADR-0055). Any other failure reaches the page.
            if (isA(error, 'DOMException') && error.name === 'AbortError') return;
            throw error;
        }));
    }

    // The core's own commands for a menu on `cell`, before the Consumer's.
    #commands(cell: CellPosition, against: OrderTaken, client: ClientPoint | undefined): readonly GridCommand[] {
        const canCopy = !this.#grid.selection.isEmpty;
        const core: GridCommand[] = [
            coreCommand(gridCommandIds.copy, canCopy, () => { this.#grid.copies.command(false); }),
        ];
        if (!this.#grid.options.hideCopyWithHeaders) {
            core.push(coreCommand(gridCommandIds.copyWithHeaders, canCopy, () => { this.#grid.copies.command(true); }));
        }
        // A grid that takes a paste offers it here, where a phone, which has no Ctrl+V, finds it (ADR-0700 section 5).
        if (this.#grid.gate.hasTaker(this.#grid.options.onPaste)) core.push(coreCommand(gridCommandIds.paste, canCopy, () => this.#grid.pastes.command()));
        // While touch is the input, a grid that fills offers Fill here: a phone has no fill handle to drag (ADR-0700 s11).
        if (this.#grid.touch.handles && this.#grid.options.showFillHandle && this.#grid.options.onFill !== undefined) {
            core.push(coreCommand(gridCommandIds.fill, fillHandleRange(this.#grid.selection) !== undefined, () => { this.#grid.fillHandle.enterPreview(); }));
        }
        // While touch is the input, the edit a double tap opens and Delete's clear, which a phone has no key for (ADR-0700 s14).
        if (this.#grid.touch.handles) {
            const focus = this.#grid.selection.focus;
            const editable = focus !== undefined && this.#grid.entries.isEditableCell(focus);
            core.push(coreCommand(gridCommandIds.edit, editable, () => {
                if (focus === undefined) return;
                if (this.#grid.entries.typesInto(focus)) this.#grid.touch.edit(focus, client);
                else this.#grid.focusKeys.engage();
            }));
            if (this.#grid.gate.hasTaker(this.#grid.options.onClear)) core.push(coreCommand(gridCommandIds.clear, canCopy, () => { this.#grid.writeKeys.clear(); }));
        }
        const named = rowsRefusal(this.#grid.selection.ranges, this.#grid.totalRows, this.#grid.options.columns.length) === undefined;
        if (this.#grid.options.onInsertRows !== undefined) {
            core.push(coreCommand(gridCommandIds.insertRowsAbove, named, () => { this.#grid.rowEdits.insert('above'); }),
                coreCommand(gridCommandIds.insertRowsBelow, named, () => { this.#grid.rowEdits.insert('below'); }));
        }
        if (this.#grid.options.onDeleteRows !== undefined) core.push(coreCommand(gridCommandIds.deleteRows, named, () => { this.#grid.rowEdits.delete(); }));
        // A row's height without a drag, for a keyboard and a touch, where a grid hears one (ADR-0871, WCAG 2.5.7).
        if (this.#grid.options.onRowHeightChanged !== undefined) {
            core.push(coreCommand(gridCommandIds.rowHeight, true, () => { this.#grid.rowResize.openForm(cell.row, against); }),
                coreCommand(gridCommandIds.fitRowHeight, true, () => { this.#grid.rowResize.hear(cell.row, undefined, against); }));
        }
        return Object.freeze(core);
    }

    // Stands the Context Menu of `context` with `commands`, the core's and the Consumer's.
    #stand(context: GridContextMenuContext<Row>, commands: readonly GridCommand[], against: OrderTaken, leftPx: number, topPx: number,
        client: ClientPoint | undefined): void {
        this.#grid.popovers.close(false);
        const element = this.#grid.root.ownerDocument.createElement('div');
        element.className = 'ex-popover';
        element.setAttribute('role', 'menu');
        const slot = this.#grid.options.chrome?.contextMenu;
        this.#grid.popovers.standMenu({ kind: 'context', element, commands, leftPx, topPx, against, client }, element, resolveMenuKey, false,
            slot === undefined ? undefined : { name: 'contextMenu', mount: slot, extra: {
                row: context.row, column: context.column, columnType: context.columnType, selection: context.selection,
                rowSequenceVersion: context.rowSequenceVersion,
            } });
    }
}
