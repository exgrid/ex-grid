// The status line after the rows (ADR-0014): the off-screen indicator (ADR-0014, ADR-0015), the marks' count and the step
// past the page (ADR-0043), the Selection Summary with its figures menu (ADR-0130), and the Error Count (ADR-0381).

import { summaryLabelIds } from '../chrome/summary-words';
import { markLabelIds } from '../chrome/mark-words';
import { selectionLabelIds } from '../chrome/selection-words';
import { frozenList } from '../frozen-list';
import { itemAt } from '../must';
import { ErrorCountBox, ErrorCountQuestions } from './error-count';
import type { RowKind } from '../paint/row-classes';
import type { RowMarks } from '../rows/row-marks';
import type { GridSourceState } from '../source/grid-source';
import type { SummaryFigure } from '../summary/summary-accumulator';
import type { RowRange } from '../viewport/row-range';
import { sameItems } from '../same-items';
import { SummaryMenu, toggledFigures } from './summary-menu';
import { rowsMovedUnder, selectsTwoCells, summaryFiguresShown, SummaryBox, SummaryQuestions, type SummaryAnswerer } from './selection-summary';
import type { GridHost } from './grid-host';
import type { OrderTaken } from './order-taken';

/** What the status line asks of the grid. */
export type StatusLineHost<Row> = Pick<GridHost<Row>,
    'commits' | 'destroyed' | 'errorStep' | 'extent' | 'inputOrder' | 'invalidate' | 'kept' | 'keyboard' | 'labelOf'
    | 'markPresses' | 'options' | 'orderNow' | 'pager' | 'places' | 'popovers' | 'reveals' | 'root' | 'rootPainter'
    | 'rowMarks' | 'source' | 'state' | 'totalRows'>;

/** Draws the line after the rows, asks for the figures it shows, and takes its buttons' presses. */
export class StatusLine<Row> {
    readonly #grid: StatusLineHost<Row>;
    /** The line, in the grid's root while it says something. */
    readonly element: HTMLElement;
    // The off-screen indicator's sentence and its button (ADR-0014), one each for the grid's life.
    readonly #offScreen: HTMLElement;
    readonly #goToSelection: HTMLElement;
    #shown: readonly HTMLElement[] = [];
    // The figures menu while it stands, or since it last did (ADR-0130), and the figures it last reported, until the
    // Consumer hands others back.
    #summaryMenu: SummaryMenu | undefined;
    #summaryChoice: readonly SummaryFigure[] | undefined;
    // The Selection Summary (ADR-0130): the question in force, its box, and how many times the rows under a standing
    // selection may have moved.
    readonly #summary: SummaryQuestions;
    readonly #summaryBox: SummaryBox;
    #rowsStamp = 0;
    // The offer of the whole result under a pager, and the Mark Column's, one each for the grid's life.
    readonly #selectWholeResult: HTMLElement;
    readonly #markResult: HTMLElement;
    #markResultPress: OrderTaken | undefined;
    // How many times the marks have said they changed, and the page's checkbox state with what it was asked over, so a
    // pass that changed none of it asks no row again (ADR-0027).
    #marksStamp = 0;
    #pageMarkedMemo: {
        readonly window: readonly Row[]; readonly windowStart: number; readonly start: number; readonly count: number;
        readonly rowKind: ((row: Row) => RowKind) | undefined; readonly marks: RowMarks<Row> | undefined; readonly stamp: number;
        readonly checked: 'false' | 'true' | 'mixed';
    } | undefined;
    // The Error Count (ADR-0381 section 3's note of 2026-11-01): the question in force and its button.
    readonly #errorCount: ErrorCountQuestions;
    readonly #errorCountBox: ErrorCountBox;
    #errorCountColumns: { readonly of: unknown; readonly names: readonly string[] } = { of: undefined, names: [] };

    constructor(grid: StatusLineHost<Row>) {
        this.#grid = grid;
        const doc = grid.root.ownerDocument;
        const button = (pressed: () => void, className?: string): HTMLElement => {
            const made = doc.createElement('button');
            made.type = 'button';
            if (className !== undefined) made.className = className;
            made.setAttribute('data-ex-claims', 'click');
            made.addEventListener('click', pressed);
            return made;
        };
        this.element = doc.createElement('div');
        this.element.className = 'ex-status';
        this.element.setAttribute('role', 'presentation');
        this.#offScreen = doc.createElement('span');
        this.#goToSelection = button(this.#onGoToSelection);
        this.#selectWholeResult = button(this.#onSelectWholeResult);
        this.#markResult = button(this.#onMarkResult, 'ex-mark-result');
        this.#markResult.addEventListener('mousedown', this.#onMarkResultPress);
        this.#summary = new SummaryQuestions(() => { grid.invalidate(); });
        this.#summaryBox = new SummaryBox(doc);
        this.#summaryBox.element.addEventListener('contextmenu', this.#onSummaryContextMenu);
        this.#errorCount = new ErrorCountQuestions(() => { grid.invalidate(); });
        this.#errorCountBox = new ErrorCountBox(doc, this.#onErrorCountPressed);
    }

    /** The header's checkbox and the marks' count, from the counts the Consumer answers, standing while it says something
     * (ADR-0043), and the Selection Summary, standing whenever the grid can summarise, figures or none, so the strip does
     * not come and go with every selection (ADR-0130). */
    paint(): void {
        const paged = this.#grid.options.pageSize !== undefined;
        const count = this.#grid.rowMarks.marks === undefined ? undefined
            : this.#grid.rowMarks.paint(id => this.#grid.labelOf(id), paged ? this.#pageMarked() : undefined);
        this.#reviewSummary();
        const shown: HTMLElement[] = [...this.#selectionSaid()];
        if (count !== undefined) shown.push(count);
        // Under a pager the header's checkbox lines up the page, and the whole result is the explicit step past it
        // (ADR-0015, ADR-0043).
        if (paged && this.#grid.rowMarks.marks !== undefined) {
            const counts = this.#grid.rowMarks.marks.counts;
            // The rows the marks count in the result, and until they have counted, the result's rows, as the C# core
            // says it (MarkableRows): the button is offered before the Consumer's first answer.
            const rows = counts === undefined ? this.#grid.totalRows : counts.rowsInResult;
            const said = this.#grid.labelOf(markLabelIds.markAllResultRows).replaceAll('{count}', String(rows));
            if (this.#markResult.textContent !== said) this.#markResult.textContent = said;
            shown.push(this.#markResult);
        }
        if (this.#grid.options.showSelectionSummary && this.canSummarize) {
            const summary = this.#summary.summary;
            const focus = this.#grid.kept.selection.focus;
            const column = focus === undefined ? undefined : this.#grid.options.columns[focus.column]?.column;
            this.#summaryBox.paint(summary, summaryFiguresShown(summary.result, column), id => this.#grid.labelOf(id), this.#grid.options.chrome?.selectionSummary);
            this.#summaryBox.claimMenu(this.#grid.options.onSummaryFiguresChanged !== undefined);
            shown.push(this.#summaryBox.element);
        } else {
            this.#summaryBox.hide();
        }
        // The Error Count stands while it is asked for, zero included, so the line does not come and go with the last
        // error (ADR-0381 section 3's note of 2026-11-01).
        this.#reviewErrorCount();
        if (this.#grid.options.countErrors !== undefined) {
            this.#errorCountBox.paint(this.#errorCount.count, this.#errorCount.failed, id => this.#grid.labelOf(id));
            shown.push(this.#errorCountBox.element);
        }
        // The menu's ticks are the figures handed back, which a press on it does not change by itself. It goes with
        // the line it was opened on, or with the Consumer that heard it, rather than stand with presses that do nothing.
        const menu = this.#summaryMenu;
        if (menu?.standing !== true) {
            this.#summaryMenu = undefined;
        } else if (this.#grid.options.onSummaryFiguresChanged === undefined || !shown.includes(this.#summaryBox.element)) {
            this.#summaryMenu = undefined;
            this.#grid.popovers.closeFrameAround(menu.element);
        } else {
            menu.paint(this.#grid.options.summaryFigures, id => this.#grid.labelOf(id), this.#grid.options.commandLabel);
        }
        if (!sameItems(shown, this.#shown)) {
            this.element.replaceChildren(...shown);
            this.#shown = shown;
        }
        if (shown.length === 0) {
            this.element.remove();
        } else {
            this.#grid.rootPainter.standAtFoot(this.element);
        }
    }

    // The off-screen indicator (ADR-0014, ADR-0015): a Selection none of whose rectangles meets what is painted is
    // said, with its size, so a paste into it is never made unseen and unannounced, and a button brings it back.
    // Judged against the offset the scroller is going to (ADR-0012), and with no row data. Under a pager the count
    // stands whenever anything is selected, with the offer of the whole result, the explicit way past the page's
    // context (ADR-0015).
    #selectionSaid(): readonly HTMLElement[] {
        const { ranges } = this.#grid.kept.selection;
        const paged = this.#grid.options.pageSize !== undefined;
        if (ranges.length === 0) return [];
        const inView = this.#grid.places.anyInView(ranges);
        if (inView && !paged) return [];
        const said = this.#grid.labelOf(inView ? selectionLabelIds.selectedCells : selectionLabelIds.selectedOutsideView)
            .replaceAll('{count}', String(this.#grid.kept.selection.cellCount));
        if (this.#offScreen.textContent !== said) this.#offScreen.textContent = said;
        const shown = [this.#offScreen];
        if (!inView) {
            const go = this.#grid.labelOf(selectionLabelIds.goToSelection);
            if (this.#goToSelection.textContent !== go) this.#goToSelection.textContent = go;
            shown.push(this.#goToSelection);
        }
        if (paged) {
            const all = this.#grid.labelOf(selectionLabelIds.selectAllRows).replaceAll('{count}', String(this.#grid.totalRows));
            if (this.#selectWholeResult.textContent !== all) this.#selectWholeResult.textContent = all;
            shown.push(this.#selectWholeResult);
        }
        return shown;
    }

    // What the header's checkbox shows under a pager (ADR-0043, ADR-0015): the page's rows, asked one by one, so
    // nothing is guessed, as the C# core asks them. A page row not in hand claims neither none nor all; Group and Total
    // rows take no mark. Asked again only when the page, the Window, the Row Kind or the marks moved.
    #pageMarked(): 'false' | 'true' | 'mixed' {
        const page = this.#grid.pager.rows();
        if (page === undefined) return 'false';
        const { window, windowStart } = this.#grid.state;
        const memo = this.#pageMarkedMemo;
        const marks = this.#grid.rowMarks.marks;
        if (memo !== undefined && memo.window === window && memo.windowStart === windowStart && memo.start === page.start
            && memo.count === page.count && memo.rowKind === this.#grid.options.rowKind && memo.marks === marks && memo.stamp === this.#marksStamp) {
            return memo.checked;
        }
        const checked = this.#askPageMarked(page, window, windowStart);
        this.#pageMarkedMemo = { window, windowStart, start: page.start, count: page.count, rowKind: this.#grid.options.rowKind, marks, stamp: this.#marksStamp, checked };
        return checked;
    }

    #askPageMarked(page: RowRange, window: readonly Row[], windowStart: number): 'false' | 'true' | 'mixed' {
        let marked = 0;
        let rows = 0;
        for (let row = page.start; row < page.start + page.count; row++) {
            const slice = row - windowStart;
            if (slice < 0 || slice >= window.length) return 'mixed';
            const data = itemAt(window, slice);
            if (this.#grid.options.rowKind !== undefined && this.#grid.options.rowKind(data) !== 'detail') continue;
            rows += 1;
            if (this.#grid.rowMarks.isMarked(data)) marked += 1;
        }
        return marked === 0 ? 'false' : marked === rows ? 'true' : 'mixed';
    }

    // "Select all N rows" under a pager (ADR-0015): what Ctrl+A does without one, the explicit way past the page.
    // An open edit is committed first, as a press on the corner commits it, and a Reject keeps the Selection.
    readonly #onSelectWholeResult = (): void => {
        if (this.#grid.destroyed || !this.#grid.commits.commit()) return;
        this.#grid.kept.reconcile();
        const extent = this.#grid.extent;
        if (extent.rowCount <= 0 || extent.columnCount <= 0) return;
        this.#grid.kept.apply(this.#grid.kept.selection.selectAll(extent));
        this.#grid.keyboard.take();
        this.#grid.invalidate();
    };

    // Go to selection: the Focus is revealed, on its page under a pager, and the keyboard is the grid's again
    // (ADR-0014, ADR-0015).
    readonly #onGoToSelection = (): void => {
        const focus = this.#grid.kept.selection.focus;
        if (this.#grid.destroyed || focus === undefined) return;
        this.#grid.reveals.show(focus);
        this.#grid.keyboard.take();
        this.#grid.invalidate();
    };

    /** A press anywhere in the grid ends one whose release went unheard, before the button notes its own. */
    pressed(): void {
        this.#markResultPress = undefined;
    }

    /** A release elsewhere raises no click on the button, and ends its press. */
    released(target: EventTarget | null): void {
        if (target !== this.#markResult) this.#markResultPress = undefined;
    }

    readonly #onMarkResultPress = (event: MouseEvent): void => {
        if (event.button === 0) this.#markResultPress = this.#grid.orderNow();
    };

    // "Mark all N rows" under a pager (ADR-0015, ADR-0043): the explicit step past the page, every row of the result
    // marked, judged against the order and source of its press as the header's is (MK-9).
    readonly #onMarkResult = (): void => {
        const press = this.#markResultPress;
        this.#markResultPress = undefined;
        const marks = this.#grid.rowMarks.marks;
        if (this.#grid.destroyed || marks === undefined || !this.#grid.commits.commit()) return;
        this.#grid.keyboard.take();
        if (!this.#grid.markPresses.holds(press)) return;
        this.#grid.markPresses.raise(marks, { kind: 'allRows', marked: true, rowSequenceVersion: this.#grid.state.rowSequenceVersion });
    };

    /** The marks have said they changed: the page's checkbox is asked again. */
    marksChanged(): void {
        this.#marksStamp += 1;
    }

    /** Whether anything can answer a Selection Summary: the Consumer, or a source that summarises. */
    get canSummarize(): boolean {
        return this.#grid.options.onSummarize !== undefined || this.#grid.source.summarize !== undefined;
    }

    get #summaryAnswerer(): SummaryAnswerer | undefined {
        if (this.#grid.options.onSummarize !== undefined) return this.#grid.options.onSummarize;
        const source = this.#grid.source;
        if (source.summarize === undefined) return undefined;
        return async (request, signal) => {
            if (source.summarize === undefined) throw new Error('Internal: a source that summarised no longer does.');
            return source.summarize(request, signal);
        };
    }

    // The question the grid's state asks (ADR-0130), run as the status line paints: a different one from the question
    // in force clears the figures in this very pass and owes the asking to the pass's end.
    #reviewSummary(): void {
        const selection = this.#grid.kept.selection;
        const asks = this.canSummarize && (this.#grid.options.showSelectionSummary || this.#grid.options.onSelectionSummaryChanged !== undefined)
            && this.#grid.options.summaryFigures.length > 0 && selectsTwoCells(selection.ranges);
        this.#summary.review(asks ? {
            ranges: selection.ranges, focus: selection.focus, binding: this.#grid.source, rowSequenceVersion: this.#grid.state.rowSequenceVersion,
            columns: this.#grid.kept.columnNames, figures: this.#grid.options.summaryFigures, rowsStamp: this.#rowsStamp,
        } : undefined);
    }

    /** Asks what the pass just painted asks: the figures of the Selection, and the count of errors. */
    ask(): void {
        void this.#summary.settle(() => this.#summaryAnswerer, this.#grid.options.onSelectionSummaryChanged);
        void this.#errorCount.settle(this.#grid.options.countErrors);
    }

    /** Notes whether the rows moved under the figures (ADR-0130). Walked only while a question stands, of this source
     * and under this order; with none, nothing on screen can be wrong, and the stamp moves so that the next question
     * asks afresh. A question asked under another order or of another source goes with the Selection (ADR-0011). */
    rowsHanded(previous: GridSourceState<Row>): void {
        const question = this.#summary.standing;
        if (question === undefined || question.binding !== this.#grid.source || question.rowSequenceVersion !== this.#grid.state.rowSequenceVersion
            || rowsMovedUnder(question.ranges, previous, this.#grid.state)) {
            this.#rowsStamp += 1;
        }
    }

    /** The values under the figures may have moved unseen: they are asked for again, where any stand or are asked for. */
    refreshSummary(): void {
        if (this.#grid.destroyed || this.#summary.standing === undefined) return;
        this.askSummaryAgain();
    }

    /** The values summed may have moved, an edit the grid handed over or a change it was told of: the next pass clears
     * the figures and asks again. */
    askSummaryAgain(): void {
        this.#rowsStamp += 1;
        this.#grid.invalidate();
    }

    /** The Consumer handed other figures back: the next press builds on those. */
    figuresHandedBack(): void {
        this.#summaryChoice = undefined;
    }

    // A right-click on the status line opens the figures menu where a Consumer hears the choice (ADR-0130), and is
    // the browser's otherwise. The grid's popover frame holds it, so it closes as any popover does.
    // An open edit commits first, as for the Context Menu (ADR-0036), and one held by a Reject keeps the keyboard.
    readonly #onSummaryContextMenu = (event: MouseEvent): void => {
        if (this.#grid.destroyed || this.#grid.options.onSummaryFiguresChanged === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        this.#grid.inputOrder.answer();
        if (!this.#grid.commits.commit()) return;
        const menu = new SummaryMenu(this.#grid.root.ownerDocument, figure => { this.#toggleSummaryFigure(menu, figure); });
        menu.paint(this.#grid.options.summaryFigures, id => this.#grid.labelOf(id), this.#grid.options.commandLabel);
        this.#grid.popovers.standFrame(() => menu.element, this.#grid.labelOf(summaryLabelIds.menu));
        this.#summaryMenu = menu;
        this.#summaryChoice = undefined;
    };

    // A press in the figures menu reports the figures with that one ticked or unticked. Presses come faster than a
    // Consumer may hand the figures back, so each builds on the choice last reported until the Consumer hands figures
    // that differ from the ones shown: two presses report the same choices however the Consumer is timed (the spine's
    // sixth rule).
    #toggleSummaryFigure(menu: SummaryMenu, figure: SummaryFigure): void {
        this.#grid.inputOrder.answer();
        const heard = this.#grid.options.onSummaryFiguresChanged;
        if (!menu.standing || heard === undefined) return;
        const choice = toggledFigures(this.#summaryChoice ?? this.#grid.options.summaryFigures, figure);
        this.#summaryChoice = choice;
        heard(choice);
    }

    // The question the grid's state asks of the Error Count (ADR-0381 section 3's note of 2026-11-01), run as the
    // status line paints: the judgement painted, the source, the order and the visible columns. A different one clears
    // the count in this very pass and owes the asking to the pass's end.
    #reviewErrorCount(): void {
        if (this.#grid.options.countErrors === undefined) {
            this.#errorCount.review(undefined);
            return;
        }
        // The names are read again only when the columns are other ones: this runs on every pass, scrolls included.
        if (this.#errorCountColumns.of !== this.#grid.options.columns) {
            this.#errorCountColumns = { of: this.#grid.options.columns, names: frozenList(this.#grid.options.columns.map(({ column }) => column.name)) };
        }
        this.#errorCount.review({
            binding: this.#grid.source, rowSequenceVersion: this.#grid.state.rowSequenceVersion, columns: this.#errorCountColumns.names,
            cellState: this.#grid.options.cellPaint.cellState, cellMessage: this.#grid.options.cellMessage,
        });
    }

    /** Whether the count of errors is being asked for, which the grid is not settled without (ADR-0220). */
    get countingErrors(): boolean {
        return this.#errorCount.asking;
    }

    // A press on the count is the step forward from the Focus, F8's (ADR-0381 section 3's note of 2026-11-01).
    readonly #onErrorCountPressed = (): void => {
        // An edit left open commits first, as the line's other buttons commit it (ED-26): the step would otherwise move
        // the Focus out from under it.
        if (this.#grid.destroyed || this.#grid.options.findError === undefined || !this.#grid.commits.commit()) return;
        this.#grid.keyboard.take();
        this.#grid.errorStep.take(false);
    };

    /** The grid goes: nothing is asked for any more, and a Chrome's contents of the line go with it. */
    dispose(): void {
        this.#summary.destroy();
        this.#errorCount.destroy();
        this.#errorCountBox.destroy();
        this.#summaryBox.hide();
        this.#summaryBox.element.removeEventListener('contextmenu', this.#onSummaryContextMenu);
    }
}
