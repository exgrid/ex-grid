// What is said at a cell in a tooltip of its own, one at a time (ADR-0034): the Reject or the refusal an editor is held with;
// why a cell is flagged, asked of the Consumer once the Focus stands on it or the pointer rests over it; and the whole of a text
// painted cut, while the pointer rests on it (ADR-0583).

import { isA } from './any-window';
import { itemAt } from '../must';
import { isThenable } from '../thenable';
import type { CellState } from '../paint/cell-classes';
import { sameCell, type CellPosition } from '../selection/cell';
import { bottomRow } from '../selection/range';
import type { ViewportGeometry } from '../viewport/viewport-geometry';
import { ShownSlot, type GridCellMessageSlotContext } from './grid-chrome';
import type { GridColumn } from './grid-column';
import { writeAttribute } from './own-styles';
import type { TakenOptions } from './taken-options';
import type { GridHost } from './grid-host';
import { spanOf } from '../selection/selection';

/** What the message at a cell asks of the grid. */
export type CellMessageHost<Row> = Pick<GridHost<Row>,
    'bandHeightPx' | 'destroyed' | 'editor' | 'editorPlace' | 'extent' | 'header' | 'ids' | 'inHand' | 'invalidate'
    | 'kept' | 'options' | 'places' | 'pointer' | 'popovers' | 'presses' | 'reports' | 'root' | 'scroll' | 'scroller'
    | 'settled' | 'textFit' | 'underBar' | 'viewport'>;

/** The widest a cell's message lays out: emitted inline, never a stylesheet literal beside it (ADR-0027). */
const messageMaxWidthPx = 320;

/** The most of a cut text its box is given (ADR-0859): more than the box's twelve lines hold in any font a grid is read in.
 * The browser lays out all it is given, seen or not, and one word of 100,000 letters stopped the page for seven seconds. */
const fullTextMaxLength = 4_000;

/** What the box of a cut text is given: all of `text`, or its start and an ellipsis, never half of a surrogate pair. */
function shownFullText(text: string): string {
    if (text.length <= fullTextMaxLength) return text;
    const last = text.charCodeAt(fullTextMaxLength - 1);
    return `${text.slice(0, last >= 0xd800 && last <= 0xdbff ? fullTextMaxLength - 1 : fullTextMaxLength)}…`;
}

/** How long the Focus must stand on a cell, or the pointer rest over it, before its message opens (ADR-0034): the
 * intent to read, which is not the stillness the settle measures, so a number of its own. */
const popoverDelayMs = 300;

/** The cell a message is settled on, and what was last asked of it (ADR-0034). */
interface SettledMessage<Row> {
    readonly cell: CellPosition;
    /** The row the question was about, or none while the Window holds no row at the cell: nothing was asked. */
    readonly row: Row | undefined;
    /** The name of the column the question was about, or none while no column is at the cell. */
    readonly column: string | undefined;
    /** The sentence answered, or none: nothing to say, nothing asked, or the answer still out. */
    readonly text: string | undefined;
    /** Whether the answer is still out. Until it comes the grid is not settled (ADR-0220). */
    readonly awaited: boolean;
}

/** Settles on the cell to say something about, asks the Consumer why it is flagged, and draws what is said below it. */
export class CellMessage<Row> {
    readonly #grid: CellMessageHost<Row>;
    /** The tooltip, outside the scroller, which a held editor is described by. Not a live region: the root's says it once. */
    readonly element: HTMLElement;
    // The cell whose message is shown or asked for (ADR-0034), one at a time: settled on by the Focus standing or the
    // pointer coming to rest, until the Focus moves, the pointer rests elsewhere or leaves, an edit opens or the Chrome
    // closes it; and what was last asked of it (ADR-0034's note of 2026-12-09). While it stands its message is the one of
    // the row and the column now at it: either being another than the one asked about, the cell is asked again.
    #settled: SettledMessage<Row> | undefined;
    // The timers that settle on one: the Focus's, and the pointer's with where it was last seen moving.
    #cancelDelay: (() => void) | undefined;
    #cancelRest: (() => void) | undefined;
    #restAt: { readonly offsetX: number; readonly offsetY: number; readonly movedAt: number } | undefined;
    // The Chrome's cellMessage slot, standing in the message while it draws it (ADR-0390).
    readonly #slot: ShownSlot<GridCellMessageSlotContext>;
    // Where the pointer has come to rest (ADR-0859): a cell, or a column's header.
    #restsOn: CellPosition | { readonly header: number } | undefined;
    #stopEscape: (() => void) | undefined;

    constructor(grid: CellMessageHost<Row>) {
        this.#grid = grid;
        const doc = grid.root.ownerDocument;
        this.element = doc.createElement('div');
        this.element.className = 'ex-message';
        this.element.id = `${grid.ids}message`;
        this.element.setAttribute('role', 'tooltip');
        this.#slot = new ShownSlot('cellMessage', doc.createElement('span'));
    }

    /** The message an editor is held with, or the one a flagged cell says while no edit is open (ADR-0034): below
     * its cell, never over the value it complains about, and only while that cell is painted. */
    paint(): void {
        const edit = this.#grid.editor.open;
        const geometry = this.#grid.scroll.geometry;
        const visible = this.#grid.scroll.visible;
        // A message names the row and the column it was asked about: rows or columns moved under it take it out of
        // this paint, rather than leave it under a cell it does not describe. The pass has asked the cell again
        // already where it could (follow); mid-drag, or with the row not in hand, it could not.
        const settled = this.#settled;
        // Under a popover hung from a cell or from the header it would cover what the popover offers, so it gives way
        // while one stands, and is back once it closes. The find panel stands while cells are gone through.
        const givesWay = this.#grid.popovers.kind !== undefined && this.#grid.popovers.kind !== 'find';
        const shown = givesWay || settled?.text === undefined || settled.row === undefined || !this.#isCurrent(settled) ? undefined
            : { cell: settled.cell, text: settled.text, row: settled.row };
        // An editor's message names the row the Window holds at its cell, or the row it opened on once the Window
        // holds none there, as its verdict is judged against (ADR-0034).
        const said = edit === undefined ? shown
            : edit.error === undefined ? undefined : { cell: edit.cell, text: edit.error, row: this.#grid.inHand.at(edit.cell.row)?.row ?? edit.openedOn };
        // In the editing dialog, the message is said in it, under its field (ADR-0700 section 9).
        const dialog = edit?.dialog;
        if (dialog !== undefined && said !== undefined) {
            writeAttribute(this.element, 'class', 'ex-message ex-message-error ex-message-framed');
            writeAttribute(this.element, 'style', undefined);
            this.#say(said.cell, said.text, true, 'normal');
            if (this.element.parentNode !== dialog.said) dialog.said.append(this.element);
            return;
        }
        if (geometry === undefined || visible === undefined) {
            this.#hide();
            return;
        }
        if (said === undefined) {
            // While the Consumer is still asked about the cell, its sentence is waited for rather than drawn over.
            const rests = edit !== undefined || this.#grid.presses.dragging || this.#grid.popovers.kind !== undefined || this.#settled?.awaited === true ? undefined : this.#restsOn;
            const cut = rests === undefined ? undefined : this.#grid.textFit.cutText(rests);
            if (rests === undefined || cut === undefined || (!('header' in rests) && this.#grid.editorPlace.isAway(rests, visible))) this.#hide();
            else {
                const whole = shownFullText(cut);
                const columnAt = 'header' in rests ? rests.header : spanOf(rests, this.#grid.extent).leftColumn;
                this.#place('ex-message ex-full-text', columnAt, 'header' in rests ? this.#grid.bandHeightPx
                    : this.#belowCellPx(rests, geometry),
                    this.#grid.options.metrics.cellMetrics.estimatePx(whole));
                this.#say({ row: 'header' in rests ? -1 : rests.row, column: columnAt }, whole, false, 'normal');
                if (this.element.parentNode !== this.#grid.root) this.#grid.scroller.after(this.element);
                this.#hearEscape(true);
            }
            return;
        }
        if (this.#grid.editorPlace.isAway(said.cell, visible)) {
            this.#hide();
            return;
        }
        // What the cell wears, asked as a painted cell's state is (ADR-0006). The box is the error's only where the
        // message is one: what an editor is held with, or what an Error cell says. Any other sentence describes its
        // cell, and is drawn so that nobody takes it for a Reject (ADR-0034's note of 2026-12-08).
        const askState = this.#grid.options.cellPaint.cellState;
        const cellState = askState === undefined ? 'normal' : askState(said.row, itemAt(this.#grid.options.columns, said.cell.column).column);
        this.#place(edit !== undefined || cellState === 'error' ? 'ex-message ex-message-error' : 'ex-message', spanOf(said.cell, this.#grid.extent).leftColumn,
            this.#belowCellPx(said.cell, geometry));
        this.#say(said.cell, said.text, edit !== undefined, cellState);
        if (this.element.parentNode !== this.#grid.root) this.#grid.scroller.after(this.element);
    }

    #hide(): void {
        this.#hearEscape(false);
        this.#slot.hide();
        this.element.remove();
    }

    // Where a message about a cell stands: under its row. A row taller than the others may end past the Viewport's bottom
    // edge, where its message would not be seen, and is held at it (ADR-0870).
    #belowCellPx(cell: CellPosition, geometry: ViewportGeometry): number {
        // Below the whole of a Merged Cell (ADR-0877).
        const span = spanOf(cell, this.#grid.extent);
        const heightPx = geometry.rows.throughPx(span.topRow, bottomRow(span));
        const below = this.#grid.bandHeightPx + geometry.viewportTopPxOf(span.topRow, this.#grid.scroll.topPx) + heightPx;
        return heightPx > this.#grid.options.metrics.rowHeightPx ? Math.min(below, this.#grid.scroll.visibleHeightPx) : below;
    }

    // The message's box below the column's cell, kept inside the readable width: moved left by what its text may need, where
    // that is known, and by the widest box otherwise.
    #place(classes: string, column: number, top: number, needPx = messageMaxWidthPx): void {
        writeAttribute(this.element, 'class', classes);
        const width = Math.min(messageMaxWidthPx, this.#grid.scroll.visibleWidthPx);
        const left = Math.min(Math.max(0, this.#grid.places.leftPxOf(column)), Math.max(0, this.#grid.scroll.visibleWidthPx - Math.min(width, needPx)));
        writeAttribute(this.element, 'style', this.#grid.underBar(`left: ${left}px; top: ${top}px; max-width: ${width}px`));
    }

    // Writes the message's text, or has the Chrome's cellMessage slot draw it (ADR-0390). The slot's close takes away
    // the flagged cell's message it was mounted for, and nothing after another has taken its place.
    #say(cell: CellPosition, text: string, editorError: boolean, cellState: CellState): void {
        const mount = this.#grid.options.chrome?.cellMessage;
        if (mount === undefined) {
            // The slot's element goes with its contents, whatever text it was left showing.
            const slotted = this.element.firstChild === this.#slot.element;
            this.#slot.hide();
            if (slotted || this.element.textContent !== text) this.element.textContent = text;
            return;
        }
        const column = itemAt(this.#grid.options.columns, cell.column).column.name;
        const key = JSON.stringify([cell.row, column, text, editorError, cellState]);
        this.#slot.show(mount, key, standing => Object.freeze({
            column, message: text, editorError, cellState,
            close: () => {
                if (this.#grid.destroyed || !standing() || editorError) return;
                if (this.close()) this.#grid.invalidate();
            },
        }));
        if (this.element.firstChild !== this.#slot.element || this.element.childNodes.length !== 1) {
            this.element.replaceChildren(this.#slot.element);
        }
    }

    /** The Focus moved: a message open belongs to the cell left and goes at once, and the cell reached is asked
     * about only once the Focus has stood on it for the delay, so a run of arrows across flagged cells asks
     * nothing. Until the delay has run the grid is not settled: whether a message opens is known only then. */
    focusMoved(target: CellPosition | undefined): void {
        if (this.close()) this.#grid.invalidate();
        this.#cancelDelay?.();
        this.#cancelDelay = undefined;
        if (this.#grid.options.cellMessage === undefined || target === undefined) return;
        // oxlint-disable-next-line ex-grid/no-timer-for-rest -- a move heard after it closes the message
        this.#cancelDelay = this.#grid.reports.clock.setTimer(() => { this.#onDelayed(target); }, popoverDelayMs);
    }

    #onDelayed(target: CellPosition): void {
        this.#cancelDelay = undefined;
        if (this.#grid.destroyed) return;
        if (this.#ask(target)) this.#grid.invalidate();
        this.#grid.settled.look();
    }

    // The one place the Consumer is asked why (ADR-0034), never while painting, and only for the cell settled on.
    // While an edit is open its own message outranks it, and mid-drag a message would sit under the release.
    // Answers whether a sentence came at once, which the caller has painted.
    #ask(target: CellPosition): boolean {
        const ask = this.#grid.options.cellMessage;
        if (ask === undefined || this.#grid.editor.open !== undefined || this.#grid.presses.dragging) return false;
        const row = this.#grid.inHand.of(target)?.row;
        const column = this.#grid.options.columns[target.column]?.column;
        // Settled on whatever it says, and before it is asked: a throw below must not have the next pass ask again.
        // Its row not in hand, or no column there, nothing can be asked: it is asked once both are (follow).
        const settled = { cell: target, row, column: column?.name, text: undefined, awaited: false };
        this.#settled = settled;
        if (row === undefined || column === undefined) return false;
        const said: unknown = ask(row, column);
        if (!isThenable(said)) return this.#answer(settled, column, said);
        // Answered later: opened once answered, where nothing has taken the question away meanwhile (the Focus moved,
        // the pointer left, an edit opened, the cell was asked again about another row). Until then whether a message
        // opens is not known, and the grid is not settled.
        const awaited = { ...settled, awaited: true };
        this.#settled = awaited;
        // oxlint-disable-next-line ex-grid/no-catch -- a failed answer leaves no question out, and the failure is rethrown
        void Promise.resolve(said).then(answer => {
            if (this.#settled !== awaited || this.#grid.destroyed) return;
            // Answered mid-drag, it is as if not asked: the pass the release brings asks again.
            this.#settled = this.#grid.presses.dragging ? { ...settled, row: undefined } : settled;
            this.#grid.invalidate();
            if (!this.#grid.presses.dragging) this.#answer(settled, column, answer);
        }, (error: unknown) => {
            if (this.#settled === awaited && !this.#grid.destroyed) {
                this.#settled = settled;
                this.#grid.invalidate();
            }
            throw error;
        });
        return false;
    }

    // The answer about the cell settled on, and whether it is a sentence. A pass paints it only while the cell still
    // holds the row and the column it is about, and asks again where it does not.
    #answer(settled: SettledMessage<Row>, column: GridColumn<Row>, said: unknown): boolean {
        if (said === undefined || said === '') return false;
        // From an untyped caller anything; a message that is not text would be painted as something it is not.
        if (typeof said !== 'string') {
            throw new TypeError(`Column '${column.name}': cellMessage answers a sentence or undefined, not ${typeof said} (ADR-0034).`);
        }
        this.#settled = { ...settled, text: said };
        return true;
    }

    // Whether the cell settled on still holds the row and the column it was last asked about.
    #isCurrent(settled: SettledMessage<Row>): boolean {
        return this.#grid.inHand.at(settled.cell.row)?.row === settled.row && this.#grid.options.columns[settled.cell.column]?.column.name === settled.column;
    }

    /** Rows or columns read again under the cell settled on (ADR-0034's note of 2026-12-09): it is asked about what it
     * holds now, at once, since the Focus or the pointer has already stood there for the delay. So what a user or a
     * script reads under a Focus that did not move never depends on when a read landed (issue #587). Asked once for
     * each row or column that comes to stand there, in the pass that paints it and before its paint. */
    follow(): void {
        const settled = this.#settled;
        if (settled === undefined || this.#isCurrent(settled)) return;
        this.#ask(settled.cell);
    }

    /** Whether a message was open, or asked about, which it no longer is. */
    close(): boolean {
        const settled = this.#settled;
        this.#settled = undefined;
        return settled !== undefined && (settled.text !== undefined || settled.awaited);
    }

    /** A drag has ended. A cell settled on is not asked mid-drag: read again meanwhile, it is asked in the pass this brings. */
    dragEnded(): void {
        if (this.#settled !== undefined) this.#grid.invalidate();
    }

    /** The options were taken, `was` those before them. */
    optionsTaken(was: TakenOptions<Row> | undefined): void {
        // The pointer is heard for a rest while its cell's whole text may be shown, or somebody asks why (ADR-0021's fifth entry).
        const taken = this.#grid.options;
        const heardRest = was !== undefined && (was.cellMessage !== undefined || !was.hideFullText);
        const hearsRest = taken.cellMessage !== undefined || !taken.hideFullText;
        if (hearsRest && !heardRest) {
            this.#grid.root.addEventListener('mousemove', this.#onRestMove);
            this.#grid.root.addEventListener('mouseleave', this.#onRestLeave);
        } else if (heardRest && !hearsRest) {
            this.#grid.root.removeEventListener('mousemove', this.#onRestMove);
            this.#grid.root.removeEventListener('mouseleave', this.#onRestLeave);
            this.dropRest();
        }
        if (taken.cellMessage !== was?.cellMessage) {
            // A message opened before goes with the question.
            if (taken.cellMessage === undefined) {
                this.close();
                this.#cancelDelay?.();
                this.#cancelDelay = undefined;
            } else if (was?.cellMessage === undefined) {
                // The Focus may already stand on a cell with something to say: it is asked as a Focus arriving is.
                this.focusMoved(this.#grid.kept.selection.focus);
            } else {
                // Another function is another judgement (a ruleset evaluated again): the cell settled on is asked
                // again, and its message goes if it has nothing more to say (ADR-0034).
                const settled = this.#settled;
                if (settled !== undefined) {
                    this.close();
                    this.#ask(settled.cell);
                    this.#grid.invalidate();
                }
            }
        }
    }

    /** Whether a message is still waited for, the Focus's delay or the Consumer's answer, which the grid is not settled
     * without (ADR-0220). */
    get owed(): boolean {
        return this.#cancelDelay !== undefined || this.#settled?.awaited === true;
    }

    // The pointer is heard only for its rest (ADR-0021's fifth entry): each move puts the rest off, and only a
    // pointer stopped over the rows asks about the cell under it. Over the header, a control of its own or the
    // message itself nothing is asked, and what is open stands. A move records where and when; the one timer
    // waits out what is left of the delay, so a pointer crossing the grid arms nothing per event.
    readonly #onRestMove = (event: MouseEvent): void => {
        const resting = this.#restsOn;
        if (event.target !== this.#grid.viewport) {
            const header = this.#headerUnder(event);
            if (header !== undefined && resting !== undefined && 'header' in resting && resting.header === header) return;
            this.dropRest();
            if (header !== undefined && !this.#grid.options.hideFullText) {
                // oxlint-disable-next-line ex-grid/no-timer-for-rest -- a move heard after it closes the text
                this.#cancelRest = this.#grid.reports.clock.setTimer(() => {
                    this.#cancelRest = undefined;
                    if (!this.#grid.destroyed) this.#restOn({ header });
                }, popoverDelayMs);
            }
            return;
        }
        // What the pointer has left says no more of itself; the next is shown once it has rested there.
        if (resting !== undefined) {
            const cell = this.#grid.pointer.cellUnder(event);
            if (cell === undefined || 'header' in resting || !sameCell(cell, resting)) this.#restOn(undefined);
        }
        if (this.#restAt === undefined) this.#dropRestTimer();
        this.#restAt = { offsetX: event.offsetX, offsetY: event.offsetY, movedAt: this.#grid.reports.clock.now() };
        // oxlint-disable-next-line ex-grid/no-timer-for-rest -- a move heard after it closes the text
        this.#cancelRest ??= this.#grid.reports.clock.setTimer(this.#onRestWaited, popoverDelayMs);
    };

    readonly #onRestWaited = (): void => {
        this.#cancelRest = undefined;
        const at = this.#restAt;
        if (at === undefined || this.#grid.destroyed) return;
        const still = this.#grid.reports.clock.now() - at.movedAt;
        if (still < popoverDelayMs) {
            // oxlint-disable-next-line ex-grid/no-timer-for-rest -- a move heard after it closes the text
            this.#cancelRest = this.#grid.reports.clock.setTimer(this.#onRestWaited, popoverDelayMs - still);
            return;
        }
        this.#restAt = undefined;
        this.#onRest(at);
    };

    #onRest(at: { readonly offsetX: number; readonly offsetY: number }): void {
        // Over a Row Heading there is no cell (ADR-0050, item 1).
        if (this.#grid.editor.open !== undefined || this.#grid.presses.dragging || this.#grid.pointer.inRowHeadings(at)) return;
        const cell = this.#grid.pointer.cellAt(at.offsetX, at.offsetY);
        if (!this.#grid.options.hideFullText) this.#restOn(cell);
        if (this.#grid.options.cellMessage === undefined) return;
        const settled = this.#settled;
        // Settled on already, whatever it said or has yet to say: a rest on the same cell asks nothing more.
        if (cell === undefined || (settled !== undefined && sameCell(settled.cell, cell))) return;
        // What was open belonged to the cell the pointer left, whether or not this one has anything to say.
        if (this.close()) this.#grid.invalidate();
        if (this.#ask(cell)) this.#grid.invalidate();
    }

    // Leaving the grid takes the message with it, whichever way it opened.
    readonly #onRestLeave = (): void => {
        this.dropRest();
        if (this.close()) this.#grid.invalidate();
    };

    dropRest(): void {
        this.#dropRestTimer();
        this.#restAt = undefined;
        this.#restOn(undefined);
    }

    #dropRestTimer(): void {
        this.#cancelRest?.();
        this.#cancelRest = undefined;
    }

    // The whole text of what the pointer rests on is read as it is painted (paint), so it follows the row, the
    // width and the format under it, and goes where nothing is cut any more.
    #restOn(target: CellPosition | { readonly header: number } | undefined): void {
        if (this.#restsOn === target) return;
        this.#restsOn = target;
        // Where no whole text stands and none is to, nothing on screen moves: a pass would take the Settled Mark off for a
        // pointer at rest, at whatever moment its delay ran out (ADR-0220).
        if (this.#stopEscape !== undefined || (target !== undefined && this.#grid.textFit.cutText(target) !== undefined)) this.#grid.invalidate();
    }

    // The column whose header the pointer is over. A header's cells take no pointer of their own, so it is read by arithmetic, as a
    // press on one is; the ▾ takes one, and in a column narrow enough it covers the label it stands beside.
    #headerUnder(event: MouseEvent): number | undefined {
        if (event.target === this.#grid.header.element) return this.#grid.pointer.headerColumnAt(event);
        const button = isA(event.target, 'Element') ? event.target.closest('.ex-menu-button') : null;
        const cell = button === null || !this.#grid.header.element.contains(button) ? null : button.closest('.ex-header-cell');
        const at = cell === null ? -1 : Number(cell.getAttribute('aria-colindex')) - 1;
        return at >= 0 && at < this.#grid.options.columns.length ? at : undefined;
    }

    // A text on hover is dismissed without moving the pointer (WCAG 1.4.13, ADR-0583), wherever the keyboard is: the document
    // is heard only while one stands, and the key does what it does besides.
    #hearEscape(on: boolean): void {
        if (on === (this.#stopEscape !== undefined)) return;
        if (!on) {
            this.#stopEscape?.();
            this.#stopEscape = undefined;
            return;
        }
        const heard = (event: KeyboardEvent): void => {
            if (event.key === 'Escape') this.dropRest();
        };
        const doc = this.#grid.root.ownerDocument;
        doc.addEventListener('keydown', heard, true);
        this.#stopEscape = () => { doc.removeEventListener('keydown', heard, true); };
    }

    /** The grid goes: nothing is waited for or heard any more, and a Chrome's contents of the message go with it. */
    dispose(): void {
        this.#hearEscape(false);
        this.#cancelDelay?.();
        this.#cancelRest?.();
        this.#grid.root.removeEventListener('mousemove', this.#onRestMove);
        this.#grid.root.removeEventListener('mouseleave', this.#onRestLeave);
        this.#slot.hide();
    }
}
