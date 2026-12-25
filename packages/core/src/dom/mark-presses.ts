// The marks' checkboxes pressed (ADR-0043): a row's, by identity, and the header's, which names the result or the page as it stood
// at the press. One gesture raises one intent, which the Consumer's marks apply in their own time; one made on what is gone marks
// nothing, and is refused once (MK-9).

import { isA } from './any-window';
import { rowCommandRefusalId } from '../chrome/refusal-words';
import { rowMarkHeaderPress, rowMarkHeaderState, type RowMarkIntent, type RowMarks } from '../rows/row-marks';
import type { RowRange } from '../viewport/row-range';
import { rowsSelectedIn } from './grid-marks';
import type { GridHost } from './grid-host';
import type { OrderTaken } from './order-taken';
import type { HeldClick, PressedRow } from './pressed-row';

/** What the marks' checkboxes asks of the grid. */
export type MarkPressesHost<Row> = Pick<GridHost<Row>,
    'commits' | 'kept' | 'labelOf' | 'live' | 'options' | 'orderNow' | 'pager' | 'pointed' | 'pressedRows' | 'rowMarks'
    | 'source' | 'state' | 'stillUnder' | 'viewport'>;

/** A press on the header's checkbox: under a pager, the page it was pressed on too (ADR-0015). */
interface HeaderMarkPress extends OrderTaken {
    readonly paged: boolean;
    readonly page: RowRange | undefined;
}

/** Follows a press on a row's checkbox or the header's to its click, and raises the marking it asks for. */
export class MarkPresses<Row> {
    readonly #grid: MarkPressesHost<Row>;
    // The checkboxes painted, and the state each shows.
    readonly #boxes = new WeakMap<Element, boolean>();
    // The press under way on a row's checkbox, and the row it was painted in.
    #press: { readonly box: Element; readonly pressed: PressedRow<Row> } | undefined;
    // The order and source a press on the header's checkbox was made under, and, while a pager stood, the page it
    // named: `paged` with no `page` is a page that held no row (ADR-0043, ADR-0015).
    #headerPress: HeaderMarkPress | undefined;

    constructor(grid: MarkPressesHost<Row>) {
        this.#grid = grid;
    }

    /** Space with the Focus in the Mark Column (ADR-0043, MK-1): every row with a selected cell in that column,
     * once each, as positions under the order the Selection was made in, since past the Window the grid has no
     * identity to name them by. The marks bring them into line: all marked if any was not. */
    markSelected(column: number): void {
        const marks = this.#grid.rowMarks.marks;
        const ranges = rowsSelectedIn(this.#grid.kept.selection.ranges, column);
        if (marks === undefined || ranges.length === 0) return;
        this.raise(marks, { kind: 'positions', ranges, rowSequenceVersion: this.#grid.state.rowSequenceVersion });
    }

    /** One marking gesture, one intent, never one per row (ADR-0043, MK-3). The marks apply it in their own time:
     * the grid paints what they answer when they say they changed. A failure of theirs is theirs, and reaches
     * the page as their unhandled rejection rather than a mark the grid pretends was made. */
    raise(marks: RowMarks<Row>, intent: RowMarkIntent<Row>): void {
        void marks.onMarkIntent(intent);
    }

    // A row's checkbox pressed (ADR-0043): its row by identity, wherever an order move has taken it, asked for the
    // state the checkbox did not show when it was pressed, which is what the gesture was taken against: a mark
    // the Consumer applied since, by another gesture, does not turn the press around (principle 6). Made on what
    // a source since replaced painted, or on a row the Window no longer holds, or that only a position under a
    // moved order names, it marks nothing and is refused once, and said as an action's refusal is (ADR-0043's
    // note of 2026-10-09, MK-9; ADR-0142, ADR-0160).
    #pressRow(pressed: PressedRow<Row>, marked: boolean, left = false): void {
        // Pointed at from outside, a press on the rows or the header is handed over instead (ADR-0058): the
        // stylesheet lets it through to them, and this is the guard behind it, for a click no press came before.
        if (this.#grid.pointed.now()) return;
        const marks = this.#grid.rowMarks.marks;
        if (marks === undefined) return;
        const now = this.#grid.pressedRows.take(pressed, left);
        if ('refused' in now) {
            this.#grid.live.sayRefusal(this.#grid.labelOf(rowCommandRefusalId));
            this.#grid.options.onRefused?.({ kind: 'mark', reason: now.refused });
            return;
        }
        this.raise(marks, { kind: 'oneRow', row: now.row, marked });
    }

    /** The header's checkbox pressed (ADR-0043): every Detail row of the current result, as it stands now, marked,
     * unless all are marked already, which unmarks them; counts not yet known mark. It names the result as it
     * stood at the press: made on what a source since replaced painted, or under an order that has moved since,
     * it marks nothing and is refused once, for the Consumer to word (MK-9). A click no press came before, one a
     * script made, names what the header names now.
     * Under a pager it lines up the page's rows instead, as positions, since a single gesture does not vault past the
     * page, and the whole result is offered beside the count (ADR-0015). A press names what was in force at it: the
     * page it was made on, though turned, resized or the pager removed since, or the whole result, though a pager
     * was added since. */
    pressHeader(press: HeaderMarkPress | undefined): void {
        // Pointed at from outside, as for a row's checkbox (#pressRow).
        if (this.#grid.pointed.now()) return;
        const marks = this.#grid.rowMarks.marks;
        if (marks === undefined || !this.holds(press)) return;
        if (press === undefined ? this.#grid.options.pageSize !== undefined : press.paged) {
            const page = press === undefined ? this.#grid.pager.rows() : press.page;
            if (page !== undefined) this.raise(marks, { kind: 'positions', ranges: [page], rowSequenceVersion: this.#grid.state.rowSequenceVersion });
            return;
        }
        const { counts } = marks;
        this.raise(marks, {
            kind: 'allRows', marked: rowMarkHeaderPress(counts === undefined ? 'some' : rowMarkHeaderState(counts)),
            rowSequenceVersion: this.#grid.state.rowSequenceVersion,
        });
    }

    /** Whether a press on a mark that names rows by position still names them: made on what a source since replaced
     * painted, or under an order that has moved since, it marks nothing and is refused once, for the Consumer to word
     * (MK-9). A click no press came before names what is there now. */
    holds(press: OrderTaken | undefined): boolean {
        if (press === undefined || this.#grid.stillUnder(press)) return true;
        this.#grid.options.onRefused?.({ kind: 'mark', reason: press.source === this.#grid.source ? 'orderMoved' : 'sourceChanged' });
        return false;
    }

    /** A checkbox a pass painted, and the state it shows, whose press asks for the other. */
    note(box: Element, marked: boolean): void {
        this.#boxes.set(box, marked);
    }

    /** A click held behind earlier input has taken the press of its checkbox. */
    dropPress(): void {
        this.#press = undefined;
    }

    /** The header's checkbox is pressed: its click names what is in force now. */
    headerPressed(): void {
        this.#headerPress = { ...this.#grid.orderNow(), paged: this.#grid.options.pageSize !== undefined, page: this.#grid.pager.rows() };
    }

    /** The press the header's checkbox was clicked by, over with the click; none where no press came before it. */
    takeHeaderPress(): HeaderMarkPress | undefined {
        const press = this.#headerPress;
        this.#headerPress = undefined;
        return press;
    }

    /** A new press anywhere ends the ones before it, whose release went unheard. */
    dropPresses(): void {
        this.#press = undefined;
        this.#headerPress = undefined;
    }

    /** A release that will raise no click on the mark pressed ends that press, the platform's cancel: a click that comes
     * later with no press, a script's or assistive technology's, is then taken as made on the paint it lands on, never on
     * a press it was not part of (MK-9). A release on the rows is the rows' own to judge (release), since it may
     * stand over the checkbox a pass put in the pressed one's place. */
    releasedAt(target: EventTarget | null): void {
        if (target !== this.#grid.rowMarks.headerBox) this.#headerPress = undefined;
        if (!(isA(target, 'Node') && this.#grid.viewport.contains(target))) this.#press = undefined;
    }

    /** What a click on a row's checkbox does, held behind earlier input: on the row of its press, for the state the
     * checkbox did not show. None where the click is on none. */
    clicked(target: Element): HeldClick<Row> | undefined {
        if (!this.#boxes.has(target)) return undefined;
        const marked = this.#boxes.get(target) !== true;
        return {
            pressed: this.#press?.box === target ? this.#press.pressed : undefined,
            act: (pressed, left) => { this.#pressRow(pressed, marked, left); },
        };
    }

    /** A press on a row's checkbox (ADR-0043): its default prevented, so it never takes the keyboard, as an action's
     * button does not, and the row it was painted in noted for its click (MK-9). */
    readonly onPress = (event: MouseEvent): void => {
        const box = event.target;
        if (!isA(box, 'Element') || !this.#boxes.has(box)) return;
        event.preventDefault();
        if (event.button !== 0) return;
        const pressed = this.#grid.pressedRows.of(box);
        this.#press = pressed === undefined ? undefined : { box, pressed };
    };

    /** The click on a row's checkbox: on the row it was pressed on. A click no press of the pointer came before,
     * one a script made, is taken on the row as painted now. An open edit is committed first, as for an action. */
    readonly onClick = (event: MouseEvent): void => {
        const press = this.#press;
        this.#press = undefined;
        const box = event.target;
        if (!isA(box, 'Element') || !this.#boxes.has(box)) return;
        const pressed = press !== undefined && press.box === box ? press.pressed : this.#grid.pressedRows.of(box);
        if (pressed === undefined) return;
        if (!this.#grid.commits.forRowCommand()) return;
        this.#pressRow(pressed, this.#boxes.get(box) !== true);
    };

    /** A press whose checkbox a pass took away before its release, as an action's (RowButtons.release): answered
     * at its release over a checkbox, as its click would have been, on the row it was pressed on, by identity
     * wherever an order move has taken it, or refused (MK-9); ended by a release anywhere else, the platform's
     * cancel. Unlike an action's, it is not held to the checkbox on the same row: a row's checkbox names its row
     * by identity, so a press released where it was made, over whatever row an order move put there, is still
     * the press the user made, whenever the move arrived (principle 6). */
    release(event: MouseEvent): void {
        const press = this.#press;
        const target = event.target;
        if (press === undefined || target === press.box) return;
        this.#press = undefined;
        if (press.box.isConnected || !isA(target, 'Element') || !this.#boxes.has(target)) return;
        if (!this.#grid.commits.commit()) return;
        this.#pressRow(press.pressed, this.#boxes.get(press.box) !== true);
    }
}
