// Presses on the grid (ADR-0012). A press anywhere in the root ends what stood before it; one on the rows selects, points at a Reference while an edit
// points, or grabs the fill handle or a Reference's grip, and its drag is heard only while it runs (ADR-0008, ADR-0018).

import { isA } from './any-window';
import type { GridHost } from './grid-host';

/** What a press on the grid asks of it. */
export type GridPressesHost<Row> = Pick<GridHost<Row>,
    'buttons' | 'commits' | 'contextMenu' | 'edgeScroll' | 'editor' | 'editText' | 'entries' | 'extent' | 'fillHandle'
    | 'header' | 'headings' | 'inputOrder' | 'invalidate' | 'kept' | 'keyboard' | 'keyField' | 'markPresses' | 'message'
    | 'options' | 'point' | 'pointed' | 'pointer' | 'popovers' | 'referenceDrag' | 'root' | 'rowResize' | 'scroll'
    | 'spacer' | 'statusLine' | 'touch' | 'typing' | 'viewport'>;

/** A press on the grid's rows, the drag it begins, and what a press anywhere in the grid ends. */
export class GridPresses<Row> {
    readonly #grid: GridPressesHost<Row>;
    #dragging = false;

    constructor(grid: GridPressesHost<Row>) {
        this.#grid = grid;
    }

    /** Whether a drag begun on the grid runs. */
    get dragging(): boolean {
        return this.#dragging;
    }

    /** A press the browser aimed at the scroll content itself, which the rows did not cover yet. Pointed at from outside, a press is
     * handed over from the rows' box alone (ADR-0058). */
    readonly onContentPress = (event: MouseEvent): void => {
        if (event.target === this.#grid.spacer && !this.#grid.pointed.now()) this.onPress(event);
    };

    /** A press on the rows, on a band of held rows' grips, or on the scroll content beneath them. */
    readonly onPress = (event: MouseEvent): void => {
        // Pointed at from outside, the press is handed over and means nothing here (ADR-0058).
        if (this.#grid.pointed.takesRowsPress(event)) return;
        // A press that raises the Context Menu, the secondary button's or Control with the primary on macOS, is read
        // where it was made, before anything that follows it moves the page (ADR-0036, ADR-0240).
        const secondary = event.button === 2 || (event.button === 0 && event.ctrlKey);
        this.#grid.contextMenu.pressed(event, secondary);
        // A Reference Outline's grip (ADR-0480) takes the pointer of its own, for its cursor: where it was drawn says
        // where on the rows the press is.
        const grip = event.button === 0 ? this.#grid.referenceDrag.gripAt(event.target) : undefined;
        // Otherwise only a press on the rows' own box, whose cells take no pointer events: its offsets are the
        // Viewport's, which the arithmetic reads (ADR-0012). Or on the scroll content where the rows' box had not been
        // painted yet when the browser aimed the press (PointerPlace.pointOf).
        if (event.button === 0 && !secondary && this.#grid.rowResize.begin(event)) return;
        if (event.button !== 0 || (grip === undefined && event.target !== this.#grid.viewport && event.target !== this.#grid.spacer)) return;
        const modified = event.shiftKey || event.ctrlKey || event.metaKey || event.altKey;
        if (grip !== undefined && !modified && this.#grid.referenceDrag.press(grip.grip, this.#grid.referenceDrag.cellAt(event, grip, true))) {
            this.#grid.inputOrder.count();
            event.preventDefault();
            this.#grid.invalidate();
            return;
        }
        // Read before anything below changes what is painted: the handle is grabbed where the user saw it
        // (ADR-0050, item 5).
        const grabbed = grip !== undefined || event.shiftKey || event.ctrlKey || event.metaKey ? undefined : this.#grid.fillHandle.under(event);
        this.#grid.kept.reconcile();
        // With a modifier, a press on a grip is the press on the cell beneath it (ADR-0480, section 3).
        const at = grip === undefined ? this.#grid.pointer.cellUnder(event) : this.#grid.referenceDrag.cellAt(event, grip);
        if (at === undefined) return;
        if (grip === undefined && this.#grid.pointer.inRowHeadings(event)) {
            this.#grid.headings.pressRow(event, at.row);
            return;
        }
        this.#grid.inputOrder.count();
        // A press on a cell while editing may point, and then commits nothing: the keyboard stays in the editor
        // (ADR-0051).
        if (this.#grid.point.press(event, at)) {
            event.preventDefault();
            // The press is the user's own way back to the edit: a keyboard that had gone to a control on the page
            // comes back with it, to the surface the edit is typed in, its selection what Point wrote (ADR-0058, SH-35).
            const surface = this.#grid.editor.open === undefined ? undefined : this.#grid.editText.surface(this.#grid.editor.open);
            if (surface !== undefined && this.#grid.root.ownerDocument.activeElement !== surface) surface.focus({ preventScroll: true });
            return;
        }
        // While cells are chosen for a Reference, a press that points at nothing commits nothing either: the stage
        // ends by its own Done or Cancel (ADR-0700 section 12).
        if (this.#grid.editor.open?.dialog?.stage !== undefined) {
            event.preventDefault();
            return;
        }
        // A press past an open editor commits it, as Excel's click-away does; a Reject or a refusal holds it,
        // and the press keeps no meaning of its own: the keyboard stays in the editor (ADR-0034).
        if (!this.#grid.commits.commit()) {
            event.preventDefault();
            this.#grid.invalidate();
            return;
        }
        // A press is a new gesture: a Heading gesture whose release was not heard is over.
        this.#grid.headings.forget();
        // A press on the grid ends a release of Tab: the user has come back to it (ADR-0012).
        this.#grid.keyboard.keepTab();
        if (grabbed !== undefined && this.#grid.fillHandle.start(grabbed)) return;
        const extent = this.#grid.extent;
        const current = this.#grid.kept.selection;
        const toggling = this.#grid.pointer.toggles(event);
        const next = event.shiftKey ? current.extendTo(at, extent)
            : toggling ? current.toggleRange(at, extent)
                : current.click(at, extent);
        this.#grid.kept.apply(next);
        // A Ctrl+press that took a cell out of the Selection starts no drag.
        this.setDragging(!(toggling && current.contains(at)));
        this.#grid.invalidate();
    };

    // The pointer moved with a drag under way: what the drag is of takes the cell it is over.
    readonly #onDrag = (event: MouseEvent): void => {
        if ((event.buttons & 1) === 0) {
            this.setDragging(false);
            return;
        }
        // A Heading drag over the header or the cells: only the pointer's column counts (ADR-0050).
        if (this.#grid.headings.along !== undefined) {
            if (this.#grid.headings.hears(event)) this.#grid.headings.move(event);
            return;
        }
        if (this.#grid.pointed.takesMove(event)) return;
        if (event.target !== this.#grid.viewport) return;
        const at = this.#grid.pointer.cellUnder(event);
        if (at === undefined) return;
        // A grip drag (ADR-0480) scrolls at the edge as a selecting drag does (section 7).
        if (this.#grid.referenceDrag.dragging) {
            this.#grid.referenceDrag.move(at);
            const gripY = this.#grid.pointer.viewportYOf(event);
            if (gripY !== undefined) this.#grid.edgeScroll.pointerAt(event.offsetX - this.#grid.scroll.leftPx, gripY);
            return;
        }
        if (this.#grid.point.dragging) {
            this.#grid.point.drag(at);
            return;
        }
        if (this.#grid.fillHandle.dragging ? this.#grid.fillHandle.move(at) : this.#grid.kept.apply(this.#grid.kept.selection.extendTo(at, this.#grid.extent))) this.#grid.invalidate();
        const y = this.#grid.pointer.viewportYOf(event);
        if (y !== undefined) this.#grid.edgeScroll.pointerAt(event.offsetX - this.#grid.scroll.leftPx, y);
    };

    /** A release on the rows is an input answered too, wherever its press was, as the C# core counts it
     * (ADR-0220): it ends a drag begun there or on the header. */
    readonly onRelease = (event: MouseEvent): void => {
        if (event.button !== 0) return;
        this.#grid.inputOrder.count();
        this.#grid.invalidate();
        this.#grid.buttons.release(event);
        this.#grid.markPresses.release(event);
    };

    // A drag ends at its release anywhere on the grid, over the header too; released outside it, the next
    // move without the button ends it (#onDrag). Nothing is heard on the document: every grid on the page
    // would hear every drag (ADR-0018).
    readonly #onDragEnd = (event: MouseEvent): void => {
        // Where a Heading drag is released counts as a move: a fast release reaches another column without
        // a move between (ADR-0050, item 1; ADR-0012).
        if (this.#grid.headings.along !== undefined && this.#grid.headings.hears(event)) this.#grid.headings.move(event);
        // A grip drag's release counts as a move: a fast one reaches its cell with no move between (ADR-0480, section 8).
        if (this.#grid.referenceDrag.dragging && event.target === this.#grid.viewport) {
            const at = this.#grid.pointer.cellUnder(event);
            if (at !== undefined) this.#grid.referenceDrag.move(at);
        }
        // A fill-handle drag is raised where it is released, and over no cell where it was last reached.
        if (this.#grid.fillHandle.dragging) {
            this.#grid.fillHandle.finish(event.target === this.#grid.viewport ? this.#grid.pointer.cellUnder(event) : undefined);
            return;
        }
        this.setDragging(false);
    };

    // The pointer left the grid: the edge band stops, since outside it no event would contradict a running
    // timer. The drag stands, and the next move without the button ends it (ADR-0008).
    readonly #onLeave = (): void => {
        this.#grid.edgeScroll.stop();
    };

    /** A press anywhere in the root says the keyboard comes by the pointer now (KB-12). A press while the
     * Keyboard Field composes ends the composition first, so its text is the grid's ahead of the press: by
     * its default the press would end it after moving the Focus, and the text would open an edit there
     * (ADR-0080). */
    readonly onRootPress = (event: MouseEvent): void => {
        // A scroll the browser has not reported yet, written by a script just before the press, is read now: the
        // browser reports it at its next frame, after this press, and the cell under the pointer is where the content
        // stands, not where the offset last heard put it (ADR-0012, 2026-10-29). With nothing moved, nothing is done.
        this.#grid.scroll.read();
        // A new press, whose own button, if it is one, is noted after this: one before it whose release went
        // unheard is over.
        this.#grid.buttons.dropPress();
        this.#grid.markPresses.dropPresses();
        this.#grid.statusLine.pressed();
        // Ended before the press is marked: the field left says the keyboard has gone (KeyboardPlace.onLeft).
        if (this.#grid.typing.isComposing && event.button === 0) this.#grid.keyField.blur();
        this.#grid.keyboard.cameByPress();
        // A press anywhere else in the instance dismisses a popover, and keeps its own meaning: where it lands
        // decides where the keyboard goes (ADR-0010, ADR-0039).
        // The ▾ of the column menu standing is not elsewhere: its click closes that menu, as a toggle.
        const popover = this.#grid.popovers.standing;
        const pressed = this.#grid.header.partAt(event.target);
        const toggle = popover?.kind === 'column' && pressed?.kind === 'menu' && pressed.column === popover.column;
        if (popover !== undefined && !toggle && !(isA(event.target, 'Node') && popover.element.contains(event.target))) {
            this.#grid.popovers.close(false);
        }
        this.#grid.buttons.leaveCellPressed(event.target);
    };

    /** A release anywhere in the root, heard ahead of what it lands on. */
    readonly onRootRelease = (event: MouseEvent): void => {
        this.#grid.markPresses.releasedAt(event.target);
        this.#grid.statusLine.released(event.target);
        // Control with the primary button raises the Context Menu as it is pressed on macOS, and none elsewhere: released,
        // it is no press a later contextmenu (a long touch, the menu key) was raised by. The secondary button's raises
        // it after its release on Windows, so that press stays noted, and so does one whose contextmenu a pending
        // commit holds for its turn.
        if (event.button === 0 && !this.#grid.inputOrder.answerOut) this.#grid.contextMenu.released();
    };

    /** A double click on the rows (ADR-0063): on a cell that edits it opens the edit on its text, in Caret;
     * elsewhere the Consumer hears it, with the Focus its presses placed. While an edit is open it is the
     * editor's, and the editor's own takes no part here. */
    readonly onDoubleClick = (event: MouseEvent): void => {
        if (event.button === 0 && this.#grid.rowResize.fit(event)) return;
        // A double click on a Row Heading is two presses on it, and opens nothing (ADR-0050, item 1).
        if (event.button !== 0 || event.target !== this.#grid.viewport || this.#grid.editor.open !== undefined
            || this.#grid.pointer.inRowHeadings(event) || this.#grid.pointed.tookPress()) return;
        this.#grid.kept.reconcile();
        const at = this.#grid.pointer.cellUnder(event);
        if (at === undefined) return;
        this.#grid.inputOrder.count();
        this.#grid.invalidate();
        if (this.#grid.entries.isEditableCell(at)) {
            this.#grid.kept.apply(this.#grid.kept.selection.click(at, this.#grid.extent));
            if (this.#grid.entries.typesInto(at)) this.#grid.editor.start(at, 'caret', this.#grid.entries.openingTextAt(at), 'cell', true);
            return;
        }
        this.#grid.entries.tellEditNotOpened(at);
        this.#grid.options.onCellDoubleClick?.(at);
    };

    /** The move listeners stand only while a drag runs, so a pointer passing over costs nothing. Whatever
     * ends a drag ends a Heading drag, a press on the header and the edge band with it. */
    setDragging(dragging: boolean): void {
        if (!dragging) {
            this.#grid.headings.forget();
            this.#grid.fillHandle.endDrag();
            this.#grid.referenceDrag.endDrag();
            this.#grid.touch.endDrag();
            this.#grid.point.endDrag();
            this.#grid.pointed.endDrag();
        }
        if (dragging === this.#dragging) return;
        this.#dragging = dragging;
        // A drag over a Row Panel is over the row it is open under, not over what is in it (ADR-0876 section 1).
        this.#grid.spacer.toggleAttribute('data-ex-dragging', dragging);
        if (!dragging) this.#grid.message.dragEnded();
        if (dragging) {
            this.#grid.viewport.addEventListener('mousemove', this.#onDrag);
            this.#grid.header.element.addEventListener('mousemove', this.#onDrag);
            this.#grid.root.addEventListener('mouseup', this.#onDragEnd);
            this.#grid.root.addEventListener('mouseleave', this.#onLeave);
        } else {
            // The Name Box names the Focus again once the button is up, where a drag showed its size (ADR-0052).
            if (this.#grid.options.formulaBar.nameBoxSizeLabel !== undefined) this.#grid.invalidate();
            this.stopHearingDrag();
        }
    }

    /** A drag's moves, its release and the pointer leaving are heard no more: it ended, or the grid goes with it. */
    stopHearingDrag(): void {
        this.#grid.viewport.removeEventListener('mousemove', this.#onDrag);
        this.#grid.header.element.removeEventListener('mousemove', this.#onDrag);
        this.#grid.root.removeEventListener('mouseup', this.#onDragEnd);
        this.#grid.root.removeEventListener('mouseleave', this.#onLeave);
    }

    /** The row a drag under way began on, which alone it reads among the group rows held (ADR-0711); none while no drag
     * is, when a held row's pixels are its own. */
    get draggedFrom(): number | undefined {
        if (!this.#dragging) return undefined;
        return this.#grid.kept.selection.focus?.row ?? -1; // oxlint-disable-line ex-grid/no-stand-in-default -- a drag with no Focus began on no row, and no row is held at -1
    }
}
