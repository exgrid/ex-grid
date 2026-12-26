// The Sheet a Consumer draws into an element (ADR-0370 section 1), and the handle it holds of it. What is drawn is
// SheetView's (view/sheet-view.ts); a member of the handle about one feature goes straight to that feature's part.

import type {
    CellAddress, CellFormatChange, CellRange, SheetEdit, Value, Workbook, WorkbookDocument, CellFormat, AutoFilterCriterion,
} from '@ex-grid/sheet-engine';
import type { SheetOptions, FocusFormatReading, SheetCellMark, SheetTurn } from './sheet-options';
import { SheetView } from './view/sheet-view';

/** A Sheet drawn into an element, handed back by {@link createSheet}. */
export interface SheetHandle {
    /** The Workbook the Sheet edits. Change it only through the Sheet, or what is shown falls behind it. */
    readonly workbook: Workbook;
    /** Takes the options again, whole. */
    update(options: SheetOptions): void;
    /** Whether there is a step to undo. */
    readonly canUndo: boolean;
    /** Whether there is an undone step to redo. */
    readonly canRedo: boolean;
    /**
     * Whether an edit is open in the grid, from the moment a cell or the Formula Bar is typed in until the edit is
     * committed, cancelled or discarded (ADR-0048). While it is, `do`, `undo`, `redo`, `setCellFormat` and
     * `openFormatCells` are refused with a `SheetRefusedError`; `cellFormatAt` is a read, and answers.
     */
    readonly isEditing: boolean;
    /**
     * Protects a Sheet (ADR-0650): the Sheet named, or with no name the only Sheet of the Workbook; with several it
     * is refused, as `do` is (ADR-0331 section 6). A Protected Sheet refuses, whole, every write that covers a Locked
     * cell, and every change to a format, a column's width and its rows and columns. It is no step on the undo
     * stack, which is emptied: a step made before could put back an Entry in a cell that is now Locked. Raises
     * `onWorkbookChanged`. Answers whether it changed anything; false where the Sheet was protected already.
     *
     * @throws RangeError No Sheet of the Workbook is named `sheet`; nothing changed.
     * @throws SheetRefusedError An edit is open, or the Workbook holds several Sheets and none is named; nothing changed.
     */
    protectSheet(sheet?: string): boolean;
    /**
     * Takes a Sheet's protection off (ADR-0650), as `protectSheet` puts it on: the undo stack is emptied, and
     * `onWorkbookChanged` is raised. Answers whether it changed anything.
     *
     * @throws RangeError No Sheet of the Workbook is named `sheet`; nothing changed.
     * @throws SheetRefusedError An edit is open, or the Workbook holds several Sheets and none is named; nothing changed.
     */
    unprotectSheet(sheet?: string): boolean;
    /**
     * Freezes the leading `rows` rows and `columns` columns of a Sheet (CONTEXT.md, Frozen Panes; ADR-0730), 0 and 0
     * to unfreeze: Excel's Freeze Panes. The Sheet named, or with no name the only Sheet of the Workbook; with several it
     * is refused, as `do` is (ADR-0331 section 6). It is no step on the undo stack, which is left as it is. The Sheet
     * shown takes the panes at once, unless the Consumer's `pinnedRowCount` or `pinnedColumnCount` fix them. Raises
     * `onWorkbookChanged`. Answers whether it changed anything.
     *
     * @throws RangeError No Sheet of the Workbook is named `sheet`, or a count is not a whole number from 0 to one less
     * than Excel's edge; nothing changed.
     * @throws SheetRefusedError An edit is open, or the Workbook holds several Sheets and none is named; nothing changed.
     */
    freezePanes(rows: number, columns: number, sheet?: string): boolean;
    /**
     * Hides `count` rows from `start` (0-based) on a Sheet (CONTEXT.md, Hidden Rows and Columns; ADR-0731), as Excel's
     * Hide on the Row Heading does: rows hidden already among them stay hidden. The Sheet named, or with no name the
     * only Sheet of the Workbook; with several it is refused, as `do` is (ADR-0331 section 6). It is no step on the undo
     * stack, which is left as it is. On the Sheet shown the grid shows the rows that are left, with the Selection mapped
     * to them. Raises `onWorkbookChanged`. Answers whether it changed anything.
     *
     * @throws RangeError No Sheet of the Workbook is named `sheet`, the rows are not a run of the Sheet's, or they would
     * leave none of its rows shown; nothing changed.
     * @throws SheetRefusedError An edit is open, the Workbook holds several Sheets and none is named, or the Sheet is
     * protected (`sheetProtected`, ADR-0650); nothing changed.
     */
    hideRows(start: number, count: number, sheet?: string): boolean;
    /** Shows the rows hidden among `count` rows from `start` on a Sheet (ADR-0731): Excel's Unhide; as `hideRows`. */
    unhideRows(start: number, count: number, sheet?: string): boolean;
    /** Hides `count` columns from `start` (0-based) on a Sheet (ADR-0731); as `hideRows`. */
    hideColumns(start: number, count: number, sheet?: string): boolean;
    /** Shows the columns hidden among `count` columns from `start` on a Sheet (ADR-0731); as `unhideRows`. */
    unhideColumns(start: number, count: number, sheet?: string): boolean;
    /**
     * Gives a Sheet's tab the colour `colour`, `#RRGGBB` in either case, or takes it away when `undefined` (ADR-0735):
     * Excel's Tab Color. The Sheet named, or with no name the only Sheet of the Workbook, as `hideRows`. It is no step on
     * the undo stack. Raises `onWorkbookChanged`. Answers whether it changed anything.
     *
     * @throws RangeError No Sheet of the Workbook is named `sheet`, or the colour is not `#RRGGBB`; nothing changed.
     * @throws SheetRefusedError An edit is open, or the Workbook holds several Sheets and none is named; nothing changed.
     */
    setTabColour(colour: string | undefined, sheet?: string): boolean;
    /**
     * Hides the Sheet named `sheet` (ADR-0735): its tab is not drawn, Ctrl+PageUp and Ctrl+PageDown pass over it, and
     * Find does not look in it; its cells, and every Formula reading them, are as they were. Where it was shown, the next
     * Sheet not hidden is shown, or the one before where none is. It is no step on the undo stack. Raises
     * `onWorkbookChanged`. Answers whether it changed anything.
     *
     * @throws RangeError No Sheet of the Workbook is named `sheet`; nothing changed.
     * @throws SheetRefusedError An edit is open, or it is the only Sheet shown (`lastSheet`); nothing changed.
     */
    hideSheet(sheet: string): boolean;
    /** Shows again the Sheet named `sheet`, hidden by `hideSheet` (ADR-0735): its tab is drawn in its place, and the Sheet
     * shown stays as it is; as `hideSheet`. */
    unhideSheet(sheet: string): boolean;
    /**
     * Gives a Sheet an AutoFilter over `range` (CONTEXT.md, AutoFilter; ADR-0733), its first row the header and a button in
     * each of its cells, with no criterion; or takes it away, every row it filtered shown, when `range` is `undefined`. The
     * Sheet named, or with no name the only Sheet of the Workbook, as `hideRows`. It is no step on the undo stack. Raises
     * `onWorkbookChanged`. Answers whether it changed anything.
     *
     * @throws RangeError No Sheet of the Workbook is named `sheet`, or `range` is one row, whole rows or whole columns;
     * nothing changed.
     * @throws SheetRefusedError An edit is open, the Workbook holds several Sheets and none is named, or the Sheet is
     * protected (`sheetProtected`); nothing changed.
     */
    setAutoFilter(range: CellRange | undefined, sheet?: string): boolean;
    /** Takes a Sheet's AutoFilter away, every row it filtered shown (ADR-0733); as `setAutoFilter(undefined)`. */
    clearAutoFilter(sheet?: string): boolean;
    /**
     * Sets `criterion` on the AutoFilter's column `column` (0-based on the Sheet), or takes the column's away when
     * `undefined`, and filters the AutoFilter's rows again by every criterion it holds (ADR-0733 sections 2 and 3), as
     * the column's OK does. A number in a condition's operand is read in the Sheet's culture. As `setAutoFilter`.
     *
     * @throws RangeError No Sheet is named `sheet`, the Sheet has no AutoFilter, or the column is outside it; nothing changed.
     * @throws TypeError `criterion` is not one; nothing changed.
     * @throws SheetRefusedError As `setAutoFilter`.
     */
    filterColumn(column: number, criterion: AutoFilterCriterion | undefined, sheet?: string): boolean;
    /**
     * Filters the AutoFilter's rows again by the criteria it holds (ADR-0733 section 3): Excel's Reapply, which an edit
     * does not do. As `setAutoFilter`; a RangeError where the Sheet has no AutoFilter.
     */
    reapplyAutoFilter(sheet?: string): boolean;
    /**
     * A Consumer command: does `edit` as one operation on the user's undo stack (ADR-0048), and raises
     * `onWorkbookChanged`. It names no Sheet, so it is taken only while the Workbook holds one; with several it is
     * refused, and the Sheet is named with the other form (ADR-0331 §6). It does the edit exactly as it is written, and
     * widens no column.
     *
     * @throws SheetRefusedError The Sheet refuses the edit, an edit is open, or the Workbook holds several Sheets;
     * nothing changed.
     * @throws FormulaSyntaxError A typed Formula cannot be read; nothing changed.
     */
    do(edit: SheetEdit): void;
    /**
     * A Consumer command: does `edit` on the Sheet named `sheet`, shown or not, as one operation on the user's undo
     * stack (ADR-0048, ADR-0331 §6). A Sheet operation — `insertSheet`, `rename`, `moveSheet`, `copySheet`,
     * `deleteSheet` — acts on that Sheet and raises `onSheetsChanged`; the Sheet shown stays shown unless it is the one
     * deleted, and then the Sheet that takes its place is.
     *
     * @throws RangeError No Sheet of the Workbook is named `sheet`; nothing changed.
     * @throws SheetRefusedError The Sheet refuses the edit, or an edit is open; nothing changed.
     * @throws FormulaSyntaxError A typed Formula cannot be read; nothing changed.
     */
    do(sheet: string, edit: SheetEdit): void;
    /**
     * Sets the parts of a Cell Format that `change` names on the Selection the grid holds now, as one operation on the
     * undo stack (ADR-0071, ADR-0048): every part it does not name stays as each cell has it. A Selection of whole
     * columns or rows sets it on the columns or rows, and the change's Borders are relative to each range. It widens
     * as the formatting keys do: a Number Format, underline or strikethrough widens each column whose numbers it no
     * longer fits and the user has not sized, in the same operation. Answers false when nothing is selected.
     *
     * @throws RangeError The change sets no part of a Cell Format.
     * @throws SheetRefusedError An edit is open; nothing changed.
     */
    setCellFormat(change: CellFormatChange): boolean;
    /**
     * Sets on the Selection a change made from the Focus cell's Cell Format as it shows now, as a toggle key reads it
     * (ADR-0071, ADR-0100): Bold on over a Focus cell that is not bold, off over one that is. It widens as Excel's Home
     * tab buttons do: as the formatting keys do, and for a Font colour too. Otherwise it acts, refuses and answers as
     * `setCellFormat`; false when nothing is selected, and then `changeOf` is not called.
     *
     * @throws RangeError The change it makes sets no part of a Cell Format.
     * @throws SheetRefusedError An edit is open; nothing changed.
     */
    setCellFormatFromFocus(changeOf: (focus: CellFormat) => CellFormatChange): boolean;
    /**
     * The Focus cell's Cell Format as it shows now, read for a change made from it away from the Sheet, over a round
     * trip, and set with `setCellFormatFrom` (ADR-0100); undefined when nothing is selected. It is read for a change,
     * so it is refused while an edit is open, before the change is made.
     *
     * @throws SheetRefusedError An edit is open.
     */
    readFocusFormat(): FocusFormatReading | undefined;
    /**
     * Sets `change`, made from `reading`, on the Selection, as `setCellFormatFromFocus` sets the change it makes: only
     * while the Selection, the Sheet shown and the Focus cell's Cell Format are what `reading` was read from.
     * Otherwise the change would be set on cells it was not made for, or undo what it was made to do, so it is refused,
     * and the notice says so (ADR-0100, decided 2026-10-28). A reading is taken by its set, whatever comes of it.
     *
     * @throws TypeError `reading` was not read from this Sheet, or was set already.
     * @throws RangeError The change sets no part of a Cell Format.
     * @throws SheetRefusedError An edit is open; the Selection or the Sheet shown moved (`selectionMoved`); the Focus
     * cell's Cell Format changed (`focusFormatChanged`). Nothing changed.
     */
    setCellFormatFrom(reading: FocusFormatReading, change: CellFormatChange): boolean;
    /**
     * Opens Format Cells over the Selection the grid holds now, from the Consumer's own button (ADR-0071): on the Focus
     * cell's Cell Format, and on the tab shown last. OK sets the parts the user touched as one undo step; Cancel or
     * Escape sets nothing. Opening it again while it stands opens it afresh. Answers false when nothing is selected.
     *
     * @throws SheetRefusedError An edit is open; nothing opened.
     */
    openFormatCells(): boolean;
    /**
     * The Cell Format of the cell at `address` as it shows (ADR-0071): each part the cell's own, else its row's, else
     * its column's, else the default. It names no Sheet, so it is read only while the Workbook holds one; with several,
     * name the Sheet with the other form (ADR-0331 §6).
     *
     * @throws SheetRefusedError The Workbook holds several Sheets.
     */
    cellFormatAt(address: CellAddress): CellFormat;
    /**
     * The Cell Format of the cell at `address` on the Sheet named `sheet`, shown or not, as it shows.
     *
     * @throws RangeError No Sheet of the Workbook is named `sheet`.
     */
    cellFormatAt(sheet: string, address: CellAddress): CellFormat;
    /** Undoes the latest operation; false when there is none, which the notice says. */
    undo(): boolean;
    /** Redoes the latest operation undone; false when there is none, which the notice says. */
    redo(): boolean;
    /**
     * Declares a Linked Table Formulas read by name, as `ExSheet.DeclareLinkedTableAsync` does (ADR-0049): its readers
     * show `#GETTING_DATA` until a snapshot is pushed. The declaration is recorded in the document, so
     * `onWorkbookChanged` hears it when it changes what was declared; declaring the same table again changes nothing.
     * It is the Consumer's data, not a user's operation, so it is no step on the undo stack. `key` names the column, or
     * the columns, a row is read by.
     */
    declareLinkedTable(name: string, columns: readonly string[], key?: string | readonly string[]): void;
    /**
     * Replaces a Linked Table's rows with a whole snapshot, in one step, as `ExSheet.PushLinkedTableAsync` does
     * (ADR-0049): only the Formulas that read it, and what depends on them, recalculate, and only the rows whose
     * Values changed repaint. The document never holds a table's rows, so `onWorkbookChanged` hears nothing, and
     * nothing goes on the undo stack. A snapshot of a keyed table in which a key repeats is refused with the engine's
     * `RepeatedKeyError`, after the table's readers show `#GETTING_DATA` again.
     */
    pushLinkedTable(name: string, rows: Iterable<readonly (Value | undefined)[]>): void;
    /**
     * Recalculates the Formulas that call the functions named among `functions`, and what reads them (ADR-0843): asked once
     * the data a function answered `#GETTING_DATA` for has come, or what it reads has changed. It is no step on the undo
     * stack, and `onWorkbookChanged` hears nothing.
     *
     * @throws RangeError A name is not declared; nothing changed.
     */
    recalculateFunctions(...names: readonly string[]): void;
    /**
     * For ExBoard's sheets, whose author, an AI, could not see that a figure did not fit (ADR-0800): widens each column
     * the user has not sized to show what its cells hold now, on every Sheet; a Merged Cell and text that wraps widen none.
     * No column is made narrower, nor wider than 60 characters. The width is an automatic one, as an entry's is (ADR-0046): it is no step on the undo stack, `onWorkbookChanged` hears nothing, and
     * a width the user sets stands. A Protected Sheet's columns are left as they are (ADR-0650).
     */
    fitColumns(): void;
    /**
     * For ExBoard's sheets, which an AI writes again (ADR-0804): makes the Workbook record what `document` does as one operation
     * on the user's undo stack, raising `onWorkbookChanged` once, and answers whether it did. Answers false, with nothing changed, while
     * an edit is open, and where no edits come to the document: a Linked Table it does not declare, or a Sheet protected, hidden, filtered or
     * coloured otherwise. Sheets are told apart by name. Frozen Panes and a Linked Table declared stay when it is undone.
     */
    revise(document: WorkbookDocument): boolean;
    /** For ExBoard's sheets (ADR-0804): whether an operation done since the Workbook was opened, and not undone, moved cells, so that an
     * address names other cells than it did: rows or columns inserted or deleted, a sort, a Sheet renamed. */
    readonly cellsMoved: boolean;
    /**
     * For ExBoard's sheets (ADR-0890): marks cells as modified (CONTEXT.md, Cell State), each saying `message` once the Focus or the
     * pointer has settled on it, in place of those marked before; no mark is of the Workbook, or a step to undo. A Sheet is told by its
     * name, and a mark on one the Workbook does not hold is not shown.
     */
    markCells(marks: readonly SheetCellMark[]): void;
    /**
     * For ExBoard's sheets (ADR-0890): shows the Sheet named `sheet` and puts the Selection on its cell `at`, such as `C3`, scrolled
     * into view, as the Name Box does. Answers whether it did: not while an edit is open, and not on a Sheet or a cell that is hidden or not there.
     */
    showCell(sheet: string, at: string): boolean;
    /**
     * Replaces the Workbook with the Workbook Document `read` answers, taken at this call's place in the Input Order
     * (ADR-0330 §10), as `ExSheet.OpenAsync` does: the inputs made before it are taken against the Workbook they were
     * made on, and those made after it wait until the document arrives and are then taken against the new one, or
     * refused aloud when what they were taken against no longer holds (ADR-0142). Call it from the handler that hears
     * the user's choice of a file, with the read still to do, such as
     * `signal => openXlsxWorkbook(file, 'en-US', { signal }).then(read => read.document)` from `@ex-grid/sheet-xlsx`.
     *
     * In its turn, an edit still open refuses it by name, as a save is refused, and nothing is read: what is being typed
     * would be thrown away. From this call until the opening ends the Sheet's grid names it in its Settled Stamp, and a
     * plain Escape typed in the grid while it is placed aborts `read`'s signal: the Workbook stays as it was, and the
     * notice says so; an opening cancelled before its turn ends cancelled. While the read is under way the notice says
     * so, and the grid is busy and painted as a paste under way is. A read that fails leaves the Workbook as it was too,
     * says so with the failure's message, and the failure is this method's. When the document arrives it replaces the
     * whole Workbook, as a new `document` does (ADR-0048): the undo stack is cleared, the Linked Tables declared are gone
     * with the Workbook that held them, and `onWorkbookChanged` is raised with the Workbook opened. An Escape that comes
     * once it has landed changes nothing, and the Sheet says it came too late; one that finds the opening over otherwise
     * says there was nothing to cancel.
     *
     * Only the grid's inputs wait behind it. A method the Consumer calls meanwhile is not an input and is not held:
     * what it changes is replaced when the file lands. Once the Sheet is destroyed the signal is aborted, and nothing
     * lands.
     *
     * @param read - Reads the document, looking at the signal as it goes; a read that sees it aborted rejects with the
     *   signal's reason.
     * @returns True once the document opened; false when Escape cancelled the read, or the Sheet was destroyed first.
     * @throws SheetRefusedError An edit is open in the opening's turn; nothing was read.
     * @throws Error Whatever `read` failed with, such as `XlsxOpenError`, or the engine's refusal of the document;
     *   nothing opened. Or whatever `onWorkbookChanged` or `onSheetsChanged` failed with, once the file opened.
     */
    open(read: (signal: AbortSignal) => PromiseLike<WorkbookDocument>): Promise<boolean>;
    /**
     * Saves the Workbook at this call's place in the Input Order (ADR-0330 §10), as `ExSheet.SaveAsync` does: `write` is
     * handed the Workbook as the inputs made before the call left it — every Sheet with its Values, its Cell Formats and
     * widths, and the rows each Linked Table holds — such as `workbook => saveXlsxWorkbook(workbook)` from
     * `@ex-grid/sheet-xlsx`. The Workbook is lent for that call only: read it before the call's first `await`, as
     * `saveXlsxWorkbook` does, and never change it. The inputs made after the save are taken once `write` has returned,
     * not once its promise settles, so a slow write holds nobody up.
     *
     * @returns A promise that settles once `write`'s has.
     * @throws SheetRefusedError An edit is open: the file would quietly lack what is being typed. The Sheet says so, and
     *   nothing was written.
     * @throws Error Whatever `write` failed with, such as `XlsxSaveError`.
     */
    save(write: (workbook: Workbook) => void | PromiseLike<void>): Promise<void>;
    /** Hands the keyboard to the Sheet's grid: to the field an open edit is typed in, else to where the grid takes keys
     * (ADR-0080), as the grid's own `focus` does. A Consumer's control beside the Sheet gives the keyboard back with
     * this. Throws once the Sheet is destroyed, as `holdSettled` and `inOrder` do. */
    focus(): void;
    /**
     * Holds the Settled Mark of the Sheet's grid (ADR-0220) until the function it answers is called, as the grid's own
     * `holdSettled` does: for a Framework Adapter whose Chrome's contents arrive after their slot, a round trip later on
     * a circuit (ADR-0410 section 5), so that nothing reads the part before it stands. Each hold is let go once.
     */
    holdSettled(): () => void;
    /**
     * Runs `handling` in its place in the Input Order of the Sheet's grid (ADR-0240 section 6), as the grid's own
     * `inOrder` does: after every input made so far, and before any made after it, which wait until the promise it
     * answers settles. A Sheet destroyed before its turn runs nothing; one already destroyed throws. `handling` is handed
     * its turn, through which a file is opened or saved as part of it, as the grid's turn places work.
     */
    inOrder(handling: (turn: SheetTurn) => void | PromiseLike<void>): Promise<void>;
    /**
     * Says `sentence` in the Sheet's notice, where the Sheet says its own refusals (ADR-0100): for a Framework Adapter
     * whose Consumer's Toolbar button ran a command a round trip later that was refused, as the C# toolbar says one.
     * Throws once the Sheet is destroyed, as `inOrder` does.
     */
    tell(sentence: string): void;
    /** Stops the Sheet and empties its element. */
    destroy(): void;
}

/** Draws a Sheet into `element`, which it owns from now on. */
export function createSheet(element: HTMLElement, options: SheetOptions = {}): SheetHandle {
    const view = new SheetView(element, options);
    return Object.freeze({
        get workbook() { return view.workbook; },
        get canUndo() { return view.operations.canUndo; },
        get canRedo() { return view.operations.canRedo; },
        get isEditing() { return view.isEditing; },
        update: (next: SheetOptions) => { view.update(next); },
        do: (sheetOrEdit: string | SheetEdit, edit?: SheetEdit) => { view.do(sheetOrEdit, edit); },
        protectSheet: (sheet?: string) => view.states.protectSheet(sheet),
        unprotectSheet: (sheet?: string) => view.states.unprotectSheet(sheet),
        freezePanes: (rows: number, columns: number, sheet?: string) => view.panes.freezePanes(rows, columns, sheet),
        hideRows: (start: number, count: number, sheet?: string) => view.hiding.hideByCode(true, true, start, count, sheet),
        unhideRows: (start: number, count: number, sheet?: string) => view.hiding.hideByCode(true, false, start, count, sheet),
        hideColumns: (start: number, count: number, sheet?: string) => view.hiding.hideByCode(false, true, start, count, sheet),
        unhideColumns: (start: number, count: number, sheet?: string) => view.hiding.hideByCode(false, false, start, count, sheet),
        setTabColour: (colour: string | undefined, sheet?: string) => view.states.setTabColour(colour, sheet),
        hideSheet: (sheet: string) => view.states.hideSheetByCode(sheet, true),
        unhideSheet: (sheet: string) => view.states.hideSheetByCode(sheet, false),
        setAutoFilter: (range: CellRange | undefined, sheet?: string) => view.filtering.setAutoFilter(range, sheet),
        clearAutoFilter: (sheet?: string) => view.filtering.setAutoFilter(undefined, sheet),
        filterColumn: (column: number, criterion: AutoFilterCriterion | undefined, sheet?: string) => view.filtering.filterColumn(column, criterion, sheet),
        reapplyAutoFilter: (sheet?: string) => view.filtering.reapplyAutoFilter(sheet),
        setCellFormat: (change: CellFormatChange) => view.formatting.setCellFormat(change),
        setCellFormatFromFocus: (changeOf: (focus: CellFormat) => CellFormatChange) => view.formatting.setCellFormatFromFocus(changeOf),
        readFocusFormat: () => view.formatting.readFocusFormat(),
        setCellFormatFrom: (reading: FocusFormatReading, change: CellFormatChange) => view.formatting.setCellFormatFrom(reading, change),
        openFormatCells: () => view.formatCells.openByCode(),
        cellFormatAt: (sheetOrAddress: string | CellAddress, address?: CellAddress) => view.formatting.cellFormatAt(sheetOrAddress, address),
        undo: () => view.operations.undo(),
        redo: () => view.operations.redo(),
        declareLinkedTable: (name: string, columns: readonly string[], key?: string | readonly string[]) => { view.declareLinkedTable(name, columns, key); },
        pushLinkedTable: (name: string, rows: Iterable<readonly (Value | undefined)[]>) => { view.pushLinkedTable(name, rows); },
        recalculateFunctions: (...names: readonly string[]) => { view.recalculateFunctions(names); },
        fitColumns: () => { view.sizes.fitColumns(); },
        revise: (document: WorkbookDocument) => view.revise(document),
        get cellsMoved() { return view.operations.history.cellsMoved; },
        markCells: (marks: readonly SheetCellMark[]) => { view.cellMarks.markCells(marks); },
        showCell: (sheet: string, at: string) => view.showCell(sheet, at),
        open: (read: (signal: AbortSignal) => PromiseLike<WorkbookDocument>) => view.files.open(read),
        save: (write: (workbook: Workbook) => void | PromiseLike<void>) => view.files.save(write),
        focus: () => { view.focus(); },
        holdSettled: () => view.holdSettled(),
        inOrder: (handling: (turn: SheetTurn) => void | PromiseLike<void>) => view.inOrder(handling),
        tell: (sentence: string) => { view.tellFromAdapter(sentence); },
        destroy: () => { view.destroy(); },
    });
}
