// The buttons in the rows' cells: a row's actions (ADR-0020), its toggle (ADR-0710), a Cell Button (ADR-0734) and a cell's checkbox
// (ADR-0850). None takes the keyboard. A press is answered on the row it was made on as that row is now, or refused (ADR-0142); in
// a cell with several actions the keyboard chooses among them while the cell is Interactive (ADR-0037).

import { isA } from './any-window';
import { actionWithheldRefusalId, rowCommandRefusalId } from '../chrome/refusal-words';
import { gridLabelIds } from '../chrome/command-ids';
import { filledWords } from '../chrome/filled-words';
import { defined, itemAt } from '../must';
import type { GridKeyAction } from '../keys/grid-keys';
import { cell as cellPosition, sameCell, type CellPosition } from '../selection/cell';
import { Selection } from '../selection/selection';
import { rowMarkBox } from './grid-marks';
import type { GridRefusal } from './grid-refusal';
import type { GridAction, ResolvedColumn } from './grid-column';
import type { GridCellButton } from './cell-paint';
import type { GridPopoverContext } from './consumer-popover';
import { writeAttribute } from './own-styles';
import type { GridHost } from './grid-host';
import type { HeldClick, PressedRow } from './pressed-row';
import type { DroppedAim } from './dropped-aim';

/** What the buttons in the rows asks of the grid. */
export type RowButtonsHost<Row> = Pick<GridHost<Row>,
    'commits' | 'editor' | 'entries' | 'extent' | 'gate' | 'inHand' | 'invalidate' | 'kept' | 'keyboard' | 'labelOf'
    | 'live' | 'options' | 'places' | 'pointed' | 'popovers' | 'pressedRows' | 'root' | 'scroller' | 'sequence'
    | 'source' | 'toggledFocus'>;

/** A press on an action's button, from its mousedown until its click (ADR-0142): what the button stood for
 * when it was pressed. */
type ActionPress<Row> = PressedButton<Row> & {
    readonly button: Element;
    readonly pressed: PressedRow<Row>;
};

/** What a button of the grid's own in a row stands for: its column as painted, and the action. */
type PressedButton<Row> =
    | { readonly column: ResolvedColumn<Row>; readonly action: GridAction }
    /** A row's toggle, and the state it asks for: the opposite of the one it was painted in (ADR-0710). */
    | { readonly column: ResolvedColumn<Row>; readonly opens: boolean }
    /** A Cell Button (ADR-0734). */
    | { readonly column: ResolvedColumn<Row>; readonly cellButton: true }
    /** A cell's checkbox, and the value it writes: the opposite of the one it was painted in (ADR-0850). */
    | { readonly column: ResolvedColumn<Row>; readonly checks: boolean };

/** The action chosen in an Interactive cell (ADR-0037): its cell, and its place among the column's actions. */
export interface ChosenAction {
    readonly cell: CellPosition;
    readonly action: number;
}

/** Makes the buttons a row's cells hold, answers a press on one, by pointer or by Space, and keeps which action is chosen. */
export class RowButtons<Row> {
    readonly #grid: RowButtonsHost<Row>;
    // Interactive over the core's own actions (ADR-0037): the cell Space entered and the action chosen in it.
    // The keyboard never leaves the root; this is what the arrows move, what Space fires and what the row
    // paints. Valid only while the Focus is still that cell (choice).
    #interactive: ChosenAction | undefined;
    // Which action each painted button stands for, by column and position in it.
    readonly #made = new WeakMap<Element, PressedButton<Row>>();
    // The press under way, until its click or the release that ends it.
    #press: ActionPress<Row> | undefined;

    constructor(grid: RowButtonsHost<Row>) {
        this.#grid = grid;
    }

    /** Space aimed with a Selection an order move or a replaced source has dropped since (ADR-0142, LV-12,
     * LV-20): an action it would have fired is refused, naming no row, since the grid kept no row and no Row
     * Key of that Selection (ADR-0160). One action fires on Space; of several, the one chosen in the cell, and
     * none before one was. */
    refuseDropped(dropped: DroppedAim): void {
        const focus = dropped.focus;
        if (focus === undefined || focus.column >= this.#grid.options.columns.length) return;
        const { column, actions } = itemAt(this.#grid.options.columns, focus.column);
        const fired = actions.length === 1 ? 0 : dropped.chosenAction;
        if (fired === undefined || fired >= actions.length) return;
        this.#refuse({
            kind: 'action', reason: dropped.reason === 'sourceChanged' ? 'sourceChanged' : 'orderMoved', row: undefined,
            column: column.name, action: itemAt(actions, fired).name,
        });
    }

    // A press on a row's button refused is said in the live region, in the words a row command whose row is gone says
    // (A11Y-16), or, the row being still here, in the words of one its row withholds, and raised by name (ADR-0142):
    // nothing the press would have done was done.
    #refuse(refusal: GridRefusal<Row> & { readonly kind: 'action' | 'rowToggle' | 'cellButton' }): void {
        this.#grid.live.sayRefusal(this.#grid.labelOf(refusal.reason === 'actionWithheld' ? actionWithheldRefusalId : rowCommandRefusalId));
        this.#grid.options.onRefused?.(refusal);
    }

    /** An action pressed, by pointer or by Space, raised on the row it was pressed on as that row is now
     * (ADR-0142, LV-12), or refused. Acted on the newest rows the source holds: one that gathers live changes
     * puts them out first (D5). Nothing else is done, not even to the keyboard (ADR-0037, amended): a press
     * never focused the button, and what the handler opens is the Consumer's. */
    pressAction(pressed: PressedRow<Row>, resolved: ResolvedColumn<Row>, action: GridAction, left = false): void {
        // Pointed at from outside, a press on the rows or the header is handed over instead (ADR-0058): the
        // stylesheet lets it through to them, and this is the guard behind it, for a click no press came before.
        if (this.#grid.pointed.now()) return;
        const column = resolved.column.name;
        const now = this.#grid.pressedRows.take(pressed, left);
        if ('refused' in now) {
            this.#refuse({ kind: 'action', reason: now.refused, row: now.held, column, action: action.name });
            return;
        }
        // The row as it is now withholds the action: its button stood when it was pressed, and a new version of the
        // row has taken it away since (ADR-0020's note of 2026-12-10).
        if (!resolved.offers(now.row, action)) {
            this.#refuse({ kind: 'action', reason: 'actionWithheld', row: now.row, column, action: action.name });
            return;
        }
        const heard = this.#grid.options.onAction;
        if (heard !== undefined) this.#grid.gate.asOneStep(() => { heard({ row: now.row, column, action: action.name }); });
    }

    /** A row's toggle pressed, or Space in its cell (ADR-0710): the state asked for is raised on the row as it is now, or
     * refused as an action's press is (pressAction), and the Focus goes to its cell. Nothing on screen opens or closes
     * here: the rows are the source's. */
    pressToggle(pressed: PressedRow<Row>, resolved: ResolvedColumn<Row>, opens: boolean, left = false): void {
        if (this.#grid.pointed.now()) return;
        const column = resolved.column.name;
        const now = this.#grid.pressedRows.take(pressed, left);
        if ('refused' in now) {
            this.#refuse({ kind: 'rowToggle', reason: now.refused, row: now.held, column });
            return;
        }
        const toggles = this.#grid.options.rowToggle;
        if (toggles?.column !== column || toggles.isOpen(now.row) === undefined) {
            this.#refuse({ kind: 'rowToggle', reason: 'actionWithheld', row: now.row, column });
            return;
        }
        const at = this.#grid.options.columns.findIndex(each => each.column.name === column);
        const row = this.#grid.pressedRows.positionOf(now.row, pressed.index);
        if (at !== -1 && row !== undefined) {
            // As a press on any other part of the cell places it (ADR-0012).
            const cell = cellPosition(row, at);
            const focus = this.#grid.kept.selection.focus;
            if (focus === undefined || !sameCell(focus, cell)) this.#grid.kept.apply(Selection.empty.click(cell, this.#grid.extent));
            // Asked for what it already is, as a second press on what the first has changed: no answer will come.
            this.#grid.toggledFocus.keepOnRow(toggles.isOpen(now.row) === opens ? undefined : { column, index: row, row: now.row, open: opens });
        }
        toggles.heard(Object.freeze({ row: now.row, open: opens }));
    }

    /** A Cell Button pressed, by a pointer, a script's click, a tap or Alt+↓ (ADR-0734): heard on the row as it is now, or
     * refused as an action's press is (pressAction). Neither the Focus nor the Selection moves; what opens is the
     * Consumer's, under the cell, by the press's openPopover. */
    pressCellButton(pressed: PressedRow<Row>, resolved: ResolvedColumn<Row>, left = false): void {
        if (this.#grid.pointed.now()) return;
        const column = resolved.column.name;
        const now = this.#grid.pressedRows.take(pressed, left);
        if ('refused' in now) {
            this.#refuse({ kind: 'cellButton', reason: now.refused, row: now.held, column });
            return;
        }
        // The cell as it is now carries no button: it stood when it was pressed, and the Consumer has taken it away.
        const at = this.#grid.options.columns.findIndex(each => each.column.name === column);
        const position = this.#grid.pressedRows.positionOf(now.row, pressed.index);
        if (at === -1 || position === undefined || this.cellButtonOf(now.row, resolved) === undefined) {
            this.#refuse({ kind: 'cellButton', reason: 'actionWithheld', row: now.row, column });
            return;
        }
        const heard = this.#grid.options.onCellButtonPress;
        if (heard === undefined) return;
        const row = now.row;
        const press = Object.freeze({
            row, column,
            openPopover: (content: (context: GridPopoverContext) => HTMLElement, label: string, closed?: () => void): boolean => {
                return this.#grid.popovers.openConsumers(content, label, closed, () => {
                    const box = this.#grid.places.boxPxOf(position, at);
                    return box === undefined ? {} : { under: { row, column, box } };
                });
            },
        });
        this.#grid.gate.asOneStep(() => { heard(press); });
    }

    /** The Focus's row, where its cell carries a Cell Button (ADR-0734 section 4): none over a row not in hand. */
    atFocus(): { readonly pressed: PressedRow<Row>; readonly resolved: ResolvedColumn<Row> } | undefined {
        this.#grid.kept.reconcile();
        const focus = this.#grid.kept.selection.focus;
        if (focus === undefined || focus.column >= this.#grid.options.columns.length) return undefined;
        const resolved = itemAt(this.#grid.options.columns, focus.column);
        const held = this.#grid.inHand.at(focus.row);
        if (held === undefined || this.cellButtonOf(held.row, resolved) === undefined) return undefined;
        return { pressed: { row: held.row, index: focus.row, sequence: this.#grid.sequence(), source: this.#grid.source }, resolved };
    }

    /** The Cell Button a cell carries (ADR-0734), checked as an untyped Consumer may answer it. */
    cellButtonOf(row: Row, resolved: ResolvedColumn<Row>): GridCellButton | undefined {
        const declared = this.#grid.options.cellPaint.cellButton;
        if (declared === undefined || !resolved.paintsValue) return undefined;
        const answer: unknown = declared(row, resolved.column);
        if (answer === undefined) return undefined;
        if (typeof answer !== 'object' || answer === null) throw new TypeError(`cellButton answers a Cell Button or undefined (ADR-0734), not ${answer === null ? 'null' : typeof answer}.`);
        const { label, filtered, sorted, atFocus }: { readonly label?: unknown; readonly filtered?: unknown; readonly sorted?: unknown; readonly atFocus?: unknown } = answer;
        if (typeof label !== 'string' || label.trim() === '') throw new TypeError('A Cell Button is named in the Consumer\'s words: its label is not empty (ADR-0033, ADR-0734).');
        if (filtered !== undefined && typeof filtered !== 'boolean') throw new TypeError('A Cell Button\'s filtered is true or false (ADR-0734).');
        if (atFocus !== undefined && typeof atFocus !== 'boolean') throw new TypeError('A Cell Button\'s atFocus is true or false (ADR-0774).');
        if (sorted !== undefined && sorted !== 'ascending' && sorted !== 'descending') throw new TypeError(`A Cell Button's sorted is 'ascending' or 'descending' (ADR-0734), not ${JSON.stringify(sorted)}.`);
        return answer as GridCellButton; // oxlint-disable-line typescript/no-unsafe-type-assertion -- every member was checked above
    }

    /** The room a Cell Button takes from its cell's text (ADR-0734 section 2): the column menu's band; none for one that
     * stands beside its cell (ADR-0774). */
    roomPx(row: Row, resolved: ResolvedColumn<Row>): number {
        const button = this.cellButtonOf(row, resolved);
        return button === undefined || button.atFocus === true ? 0 : this.#grid.options.metrics.menuButtonBandPx;
    }

    /** The Cell Button drawn beside the Focus now (ADR-0774), with the row it was asked for: none while an edit is open,
     * whose editor covers the cell. */
    besideFocus(): { readonly row: Row; readonly cell: CellPosition; readonly column: ResolvedColumn<Row>; readonly declared: GridCellButton } | undefined {
        const focus = this.#grid.kept.selection.focus;
        if (this.#grid.options.cellPaint.cellButton === undefined || focus === undefined || this.#grid.editor.open !== undefined || focus.column >= this.#grid.options.columns.length) return undefined;
        const held = this.#grid.inHand.at(focus.row);
        const column = itemAt(this.#grid.options.columns, focus.column);
        const declared = held === undefined ? undefined : this.cellButtonOf(held.row, column);
        return held === undefined || declared?.atFocus !== true ? undefined : { row: held.row, cell: focus, column, declared };
    }

    /** A cell's checkbox pressed, or Space in its cell (ADR-0850): the value asked for is written to the row as it is now, by
     * the commit an edit of the same text would make, so the verdict, a promise and a refusal are met as anywhere. A
     * Reject leaves the editor open on it, with its message. */
    pressCheck(pressed: PressedRow<Row>, resolved: ResolvedColumn<Row>, checks: boolean, left = false): void {
        if (this.#grid.pointed.now()) return;
        const column = resolved.column.name;
        this.#grid.source.publishGathered?.();
        this.#grid.kept.reconcile();
        const now = pressed.source !== this.#grid.source || left ? { refused: 'rowLeftTheWindow' as const } : this.#grid.pressedRows.now(pressed);
        const at = this.#grid.options.columns.findIndex(each => each.column.name === column);
        const row = 'refused' in now ? undefined : this.#grid.pressedRows.positionOf(now.row, pressed.index);
        if ('refused' in now || at === -1 || row === undefined) {
            this.#grid.live.sayRefusal(this.#grid.labelOf(rowCommandRefusalId));
            this.#grid.options.onRefused?.({ kind: 'commit', reason: 'refused' in now ? now.refused : 'rowLeftTheWindow', cell: cellPosition(pressed.index, Math.max(at, 0)), column });
            return;
        }
        // As a press on any other part of the cell places it (ADR-0012).
        const cell = cellPosition(row, at);
        const focus = this.#grid.kept.selection.focus;
        if (focus === undefined || !sameCell(focus, cell)) this.#grid.kept.apply(Selection.empty.click(cell, this.#grid.extent));
        if (!this.#grid.entries.isEditableCell(cell)) {
            this.#grid.entries.tellEditNotOpened(cell);
            this.#grid.live.sayRefusal(this.#grid.labelOf(rowCommandRefusalId));
            return;
        }
        this.#grid.editor.start(cell, 'overwrite', String(checks));
        // The write is all the press means, so it is not taken again once an answer given later lands: it would write back.
        this.#grid.commits.commit(false);
    }

    // A pointer's press on a painted button, answered. A toggle's puts the Focus in its cell, so it brings the keyboard
    // with it as a press on the cell does (ADR-0710): Space next opens what the press closed. An action's moves nothing.
    #answer(pressed: PressedRow<Row>, stands: PressedButton<Row>): void {
        if (('opens' in stands || 'checks' in stands) && !this.#grid.pointed.now()) this.#grid.keyboard.take();
        this.#pressOn(pressed, stands);
    }

    // A painted button's press answered: an action's, or a row's toggle's.
    #pressOn(pressed: PressedRow<Row>, stands: PressedButton<Row>, left = false): void {
        if ('action' in stands) this.pressAction(pressed, stands.column, stands.action, left);
        else if ('opens' in stands) this.pressToggle(pressed, stands.column, stands.opens, left);
        else if ('checks' in stands) this.pressCheck(pressed, stands.column, stands.checks, left);
        else this.pressCellButton(pressed, stands.column, left);
    }

    /** The chosen action of the Interactive cell, or none, including when the field is stale: Interactive
     * belongs to the Focus, so a Focus moved or dropped since, by a press, a sort or new columns, has ended it,
     * whatever the field still says (ADR-0037). */
    choice(): ChosenAction | undefined {
        const interactive = this.#interactive;
        const focus = this.#grid.kept.selection.focus;
        if (interactive === undefined || focus === undefined || !sameCell(focus, interactive.cell)
            || interactive.cell.column >= this.#grid.options.columns.length) {
            return undefined;
        }
        const resolved = itemAt(this.#grid.options.columns, interactive.cell.column);
        const { actions } = resolved;
        if (actions.length <= 1 || interactive.action >= actions.length) return undefined;
        // A chosen action a new version of its row withholds is no choice: its button is gone, and Space would fire
        // what nobody can see (ADR-0020's note of 2026-12-10). A row not in hand paints no button to judge.
        const held = resolved.withholds ? this.#grid.inHand.at(interactive.cell.row) : undefined;
        return held === undefined || resolved.offers(held.row, itemAt(actions, interactive.action)) ? interactive : undefined;
    }

    /** A key inside an Interactive cell (ADR-0037): whether it chose another action. Any other but Space and Escape, which
     * are answered on their own, leaves the cell first and keeps the meaning it has everywhere else. */
    chooseByKey(action: GridKeyAction): boolean {
        const choice = this.choice();
        if (choice === undefined) return false;
        const chosen = this.#choiceAfter(choice, action);
        if (chosen !== undefined) {
            this.#interactive = { cell: choice.cell, action: chosen };
            return true;
        }
        if (action.kind !== 'engage' && action.kind !== 'leave') {
            this.#interactive = undefined;
            this.#grid.invalidate();
        }
        return false;
    }

    /** Makes the cell Interactive, the first of its actions its row carries chosen; none where it carries none. */
    enterCell(cell: CellPosition, resolved: ResolvedColumn<Row>, row: Row): boolean {
        const first = resolved.actions.findIndex(action => resolved.offers(row, action));
        if (first !== -1) this.#interactive = { cell, action: first };
        return first !== -1;
    }

    /** The Interactive cell is left, the keyboard back on the whole grid. */
    leaveCell(): void {
        this.#interactive = undefined;
    }

    /** The action chosen in a cell while it is Interactive, whatever the field says of a Focus moved since. */
    chosenAt(cell: CellPosition): number | undefined {
        const interactive = this.#interactive;
        return interactive !== undefined && sameCell(interactive.cell, cell) ? interactive.action : undefined;
    }

    /** A press anywhere on the rows or the header leaves an Interactive cell, and keeps its own meaning (ADR-0037): the
     * chosen button's paint goes even where the press moves nothing. */
    leaveCellPressed(target: EventTarget | null): void {
        if (this.#interactive === undefined || !isA(target, 'Node') || !this.#grid.scroller.contains(target)) return;
        this.#interactive = undefined;
        this.#grid.invalidate();
    }

    // The action a key chooses inside an Interactive cell, or none for a key that does not choose (ADR-0037):
    // ← and → step, and Home and End, with the Ctrl+arrows that resolve to the same edge move, go to either
    // end. Clamped at both, never wrapping.
    // Among the actions the row carries: one it withholds has no button to choose, and is stepped over (ADR-0020's
    // note of 2026-12-10).
    #choiceAfter(choice: ChosenAction, action: GridKeyAction): number | undefined {
        const resolved = itemAt(this.#grid.options.columns, choice.cell.column);
        const left = action.direction === 'left';
        if (!left && action.direction !== 'right') return undefined;
        if (action.kind !== 'move' && action.kind !== 'moveToEdge') return undefined;
        const held = resolved.withholds ? this.#grid.inHand.at(choice.cell.row) : undefined;
        const offered = resolved.actions.map((each, at) => (held === undefined || resolved.offers(held.row, each) ? at : -1)).filter(at => at !== -1);
        if (action.kind === 'moveToEdge') return defined(left ? offered[0] : offered.at(-1), 'the chosen action\'s cell carries an action');
        const next = left ? offered.findLast(at => at < choice.action) : offered.find(at => at > choice.action);
        // Clamped at both ends (ADR-0037): the choice stays where the row carries no action past it.
        return next ?? choice.action;
    }

    /** A press begun is over: a new one, or a click held behind earlier input that has taken it. */
    dropPress(): void {
        this.#press = undefined;
    }

    /** What a click on a button does, held behind earlier input: on the row of its press. None where the click is on none. */
    clicked(target: Element): HeldClick<Row> | undefined {
        const stands = this.#made.get(target);
        return stands === undefined ? undefined : {
            pressed: this.#press?.button === target ? this.#press.pressed : undefined,
            act: (pressed, left) => { this.#pressOn(pressed, stands, left); },
        };
    }

    /** A press on an action's button (ADR-0020). Its default is prevented, so the button never takes the
     * keyboard: a press dragged off it, the platform's way to cancel a click, would leave it focused, and Enter
     * would then fire it natively, the key that never fires (ADR-0037). What it stood for is noted for its
     * click, as the row was painted when it was pressed. */
    readonly onPress = (event: MouseEvent): void => {
        const button = event.target;
        const stands = isA(button, 'Element') ? this.#made.get(button) : undefined;
        if (stands === undefined || !isA(button, 'Element')) return;
        event.preventDefault();
        if (event.button !== 0) return;
        const pressed = this.#grid.pressedRows.of(button);
        this.#press = pressed === undefined ? undefined : { ...stands, button, pressed };
    };

    /** The click on an action's button: acted on the row it was pressed on (ADR-0142). A click no press of
     * the pointer came before, one a script made, is taken on the row as painted now. */
    readonly onClick = (event: MouseEvent): void => {
        const press = this.#press;
        this.#press = undefined;
        const button = event.target;
        const stands = isA(button, 'Element') ? this.#made.get(button) : undefined;
        if (stands === undefined || !isA(button, 'Element')) return;
        const pressed = press !== undefined && press.button === button ? press.pressed : this.#grid.pressedRows.of(button);
        if (pressed === undefined) return;
        // A press past an open editor commits it first, as any click away does; a Reject or a refusal holds it,
        // and the press keeps no meaning of its own (ADR-0034).
        if (!this.#grid.commits.forRowCommand()) return;
        this.#answer(pressed, press !== undefined && press.button === button ? press : stands);
    };

    /** A press whose button a pass took away before its release, as a row the source handed over again is
     * painted anew: the browser clicks no button then, so the press is answered at its release, over the
     * button that stands in its place, for the same action of the same row. A release anywhere else is the
     * platform's cancel, and ends the press. No press is lost, and none fires twice (ADR-0142). */
    release(event: MouseEvent): void {
        const press = this.#press;
        const target = event.target;
        if (press === undefined || target === press.button) return;
        this.#press = undefined;
        if (press.button.isConnected || !isA(target, 'Element')) return;
        const over = this.#made.get(target);
        const overRow = this.#grid.pressedRows.of(target);
        const same = over !== undefined && ('action' in press ? 'action' in over && over.action.name === press.action.name
            : 'opens' in press ? 'opens' in over : 'checks' in press ? 'checks' in over : 'cellButton' in over);
        if (!same || overRow === undefined || over.column.column.name !== press.column.column.name || !this.#grid.pressedRows.same(press.pressed, overRow)) {
            return;
        }
        if (!this.#grid.commits.commit()) return;
        this.#answer(press.pressed, press);
    }

    /** One action's button (ADR-0020): the label its text, or its name where a class paints an icon. Never
     * holding the keyboard (ADR-0033, ADR-0037): out of the tab sequence, since the root is the grid's one tab
     * stop, and its press prevented. The chosen one of an Interactive cell is painted as the Focus is, and
     * carries the only id the root ever names a button by. */
    actionButton(column: ResolvedColumn<Row>, action: GridAction, chosenId: string | undefined): HTMLElement {
        const button = this.#grid.root.ownerDocument.createElement('button');
        button.type = 'button';
        button.setAttribute('data-ex-claims', 'click');
        button.className = (chosenId === undefined ? 'ex-action' : 'ex-action ex-action-chosen') + (action.className === undefined ? '' : ` ${action.className}`);
        if (chosenId !== undefined) button.id = chosenId;
        button.tabIndex = -1;
        button.title = action.label;
        // An icon-only button has no text to name it, and title alone is the last resort of the accessible
        // name, ignored by several readers' settings and out of reach of touch.
        if (action.className === undefined) button.textContent = action.label;
        else button.setAttribute('aria-label', action.label);
        this.#made.set(button, { column, action });
        return button;
    }

    /** A Cell Button (ADR-0734): a button of the grid's own at the cell's right edge, its picture the column menu's ▾,
     * ADR-0501's funnel or ADR-0500's arrows; pressed and never reached by Tab, and its press an action's (onPress). */
    cellButtonElement(column: ResolvedColumn<Row>, declared: GridCellButton, open: boolean): HTMLElement {
        const button = this.#grid.root.ownerDocument.createElement('button');
        button.type = 'button';
        button.className = 'ex-cell-button';
        button.tabIndex = -1;
        button.setAttribute('aria-label', declared.label);
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-expanded', String(open));
        if (declared.filtered === true) button.setAttribute('data-ex-filtered', '');
        if (declared.sorted !== undefined) button.setAttribute('data-ex-sorted', declared.sorted);
        button.setAttribute('data-ex-claims', 'click');
        this.#made.set(button, { column, cellButton: true });
        return button;
    }

    /** The Cell Button beside the Focus (ADR-0774). Hidden from assistive technology, as every piece of its layer is: it
     * stands in no cell, and what it does is said by its cell and done by Alt+↓. */
    besideFocusElement(declared: GridCellButton): HTMLElement {
        const { row, column } = defined(this.besideFocus(), 'the Cell Button beside the Focus');
        const button = this.cellButtonElement(column, declared, this.#grid.popovers.standsUnder(row, column.column.name));
        button.setAttribute('aria-hidden', 'true');
        return button;
    }

    /** Notes the cell the Cell Button beside the Focus stands for, in every pass that leaves it painted: its element is
     * kept while its place and its declaration are the same, though the row under it may be a new version of itself. */
    noteBesideFocus(...layers: readonly HTMLElement[]): void {
        const beside = this.besideFocus();
        if (beside === undefined) return;
        const { row, cell, column } = beside;
        for (const layer of layers) {
            const button = layer.lastElementChild;
            if (button === null || !button.classList.contains('ex-cell-button-at-focus')) continue;
            this.#grid.pressedRows.note(button, row, cell.row);
            this.#made.set(button, { column, cellButton: true });
            writeAttribute(button, 'aria-expanded', String(this.#grid.popovers.standsUnder(row, column.column.name)));
        }
    }

    /** Writes aria-expanded on the Cell Buttons painted now, as the popover one opened stands or goes: a row painted
     * later reads it as it paints (Popovers.standsUnder). */
    showOpen(): void {
        for (const button of this.#grid.root.querySelectorAll('.ex-cell-button')) {
            const stands = this.#made.get(button);
            const row = this.#grid.pressedRows.of(button)?.row;
            if (stands === undefined || row === undefined) continue;
            writeAttribute(button, 'aria-expanded', String(this.#grid.popovers.standsUnder(row, stands.column.column.name)));
        }
    }

    /** A cell's checkbox (ADR-0850), drawn as a row's mark is; its press is an action's (onPress). Where the row takes
     * no write it is painted disabled, stands for no press, and lets one through to its cell. */
    checkBox(column: ResolvedColumn<Row>, row: Row, value: boolean | null | undefined, label: string): HTMLElement {
        const box = rowMarkBox(this.#grid.root.ownerDocument, value === true, label);
        box.classList.add('ex-check');
        if (value === null || value === undefined) box.setAttribute('aria-checked', 'mixed');
        if (column.editable && (column.editableOf === undefined || column.editableOf(row))) this.#made.set(box, { column, checks: value !== true });
        else box.disabled = true;
        return box;
    }

    /** A row's toggle (ADR-0710): a button of the grid's own as a Header Group's is, with its picture, its words and its
     * width; pressed and never reached by Tab, and its press an action's (onPress). */
    rowToggleButton(column: ResolvedColumn<Row>, open: boolean, label: string): HTMLElement {
        const button = this.#grid.root.ownerDocument.createElement('button');
        button.type = 'button';
        button.className = 'ex-row-toggle';
        button.tabIndex = -1;
        button.setAttribute('aria-expanded', String(open));
        button.setAttribute('aria-label', filledWords(this.#grid.labelOf(open ? gridLabelIds.headerGroupCollapse : gridLabelIds.headerGroupExpand), { label }));
        button.setAttribute('data-ex-claims', 'click');
        this.#made.set(button, { column, opens: !open });
        return button;
    }

    /** The place of an action its row withholds, in a cell that carries another (ADR-0020's note of 2026-12-10): as
     * wide as its button, laid out by the browser from the same label and class, and nothing else of it. Hidden, so
     * it is not painted, not pressed, a press there reaching the cell as on any empty part of it, and not in the
     * accessibility tree; it stands for no action, so no press or click finds one by it. */
    withheldPlace(action: GridAction): HTMLElement {
        const place = this.#grid.root.ownerDocument.createElement('button');
        place.type = 'button';
        place.className = `ex-action ex-action-withheld${action.className === undefined ? '' : ` ${action.className}`}`;
        place.tabIndex = -1;
        place.disabled = true;
        place.setAttribute('aria-hidden', 'true');
        if (action.className === undefined) place.textContent = action.label;
        return place;
    }
}
