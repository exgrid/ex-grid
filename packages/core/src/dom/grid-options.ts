// What a Consumer hands a grid (ADR-0350 section 2): the options, and what they name. How each is checked is
// taken-options.ts; what the grid makes of them is the view's (grid-view.ts).

import type { GridCopyAnswer, GridCopyRequest } from '../clipboard/clipboard-data';
import type { GridClearIntent } from '../clipboard/clear-intent';
import type { GridHistory } from '../history/grid-history';
import type { TemporalLike } from '../chrome/operand-reading';
import type { GridPasteIntent } from '../clipboard/paste-intent';
import type { HeaderGroupToggle, HiddenMark } from '../columns/header-groups';
import type { GridEditIntent, EditDiscardReason, GridOverwriteNotice } from '../cells/edit-intent';
import type { GridDensity, GridHeaderDisplay } from '../grid-metrics';
import type { GridPresentationDefaults } from '../grid-presentation-defaults';
import type { CellTextMetrics } from '../columns/cell-text-metrics';
import type { GridFindPattern, GridFindResult } from '../finding/find';
import type { GridReplaceRequest, GridReplaceResult } from '../finding/replace';
import type { GridErrorCount, GridErrorCountRequest, GridErrorStepRequest } from '../cells/grid-ruleset';
import type { RowKind } from '../paint/row-classes';
import type { RowMarks } from '../rows/row-marks';
import type { CellPosition, GridDirection } from '../selection/cell';
import type { SelectionRange } from '../selection/range';
import type { GridFillIntent } from '../selection/fill-intent';
import type { GridSelection } from '../selection/selection';
import type { GridSource } from '../source/grid-source';
import type { GridSummaryRequest, GridSummaryResult } from '../summary/grid-summary';
import type { SummaryFigure } from '../summary/summary-accumulator';
import type { FontKey, GridFont } from '../columns/measured-font';
import type { GridDeleteRowsIntent, GridInsertRowsIntent } from '../rows/row-intents';
import type { GridColumnWidthChange } from './column-gestures';
import type { GridRowPanel } from './row-panel-slots';
import type { GridRowHeightChange } from './row-gestures';
import type { GridCommand, GridContextMenuContext } from './grid-command';
import type { GridChrome } from './grid-chrome';
import type { GridRefusal } from './grid-refusal';
import type { GridActionEvent, GridCellButtonPress, GridColumn, GridRowToggled, HeadingGap } from './grid-column';
import type { SelectionSummary } from './selection-summary';
import type { CellPaintOptions } from './cell-paint';
import type { GroupPanelOptions } from './group-panel';
import type { GridHeaderButton, GridHeaderButtonPress, GridHeaderPlace } from './header-button';
import type { FilterRowOptions } from './filter-row';
import type { FilterBuilderOptions } from './filter-builder';
import type { ColumnPanelOptions } from './column-choice';
import type { SearchBoxOptions } from './search-box';
import type { FormulaBarOptions } from './formula-bar';
import type { ComputedColumnChange } from '../columns/computed-columns';
import type { CompleteEditorText } from './completion';
import type { GridEditorRewrite, GridPointState } from './point-mode';
import type { GridPointedAt, GridPointArrow } from './pointed-at';
import type { GridOutlinedColumn } from './reference-outlines';
import type { GridEditorReference, ReferenceKeyColour } from '../cells/reference-colouring';

/** A Viewport axis: a number of pixels the Consumer declares, or `'stretch'`, the parent's (ADR-0028). */
export type ViewportSize = number | 'stretch';

/**
 * How tall the Viewport is: a {@link ViewportSize}, or as tall as the rows (ADR-1021). `'rows'` follows them up to 600
 * pixels and `{ rowsUpTo: 400 }` up to 400: a result that needs more scrolls in a Viewport of that height, so the rows in
 * the DOM never grow with the data. A result of no rows has the room of three, where the grid says so.
 */
export type ViewportHeight = ViewportSize | 'rows' | { readonly rowsUpTo: number };

/**
 * A declared key, pressed (ADR-0050, item 14): the key as it was declared, whether an edit was open, and the
 * Selection as the grid holds it at the key, with the Row Sequence Version it is written in. Raised and not
 * interpreted: the grid moves nothing, opens nothing, and leaves an open edit as it was, its text and caret
 * included.
 */
export interface GridDeclaredKeyPress {
    /** The key, in the canonical form it was declared in. */
    readonly key: string;
    /** Whether an edit was open: while one is, the Consumer decides what the key does. */
    readonly editOpen: boolean;
    /** The Selection at the key, which a key that acts on the Selection acts on. */
    readonly selection: GridSelection;
    /** The Row Sequence Version the Selection's positions are written in. */
    readonly rowSequenceVersion: number;
}

/**
 * What a reader of the grid looks at (ADR-0331): the Selection, with the Row Sequence Version its positions are
 * written in, and where the rows and columns are scrolled to. A Consumer that shows several sets of rows in one grid,
 * one at a time, as a Sheet shows its Sheets behind their tabs, keeps each set's view with `readView` and hands it
 * back with `showViewWith` when that set is shown again.
 */
export interface GridViewRead {
    /** The Row Sequence Version the Selection's positions are written in. */
    readonly rowSequenceVersion: number;
    /** The Selection. */
    readonly selection: GridSelection;
    /** The scroller's vertical offset, in pixels. */
    readonly scrollTopPx: number;
    /** The scroller's horizontal offset, in pixels. */
    readonly scrollLeftPx: number;
}

/** A range and its Focus, selected with rows a view brings (ADR-0331): `showViewWith`'s and `showNewView`'s place. */
export interface ViewPlace {
    /** The range selected. */
    readonly range: SelectionRange;
    /** The Focus, inside `range`. */
    readonly focus: CellPosition;
}

/**
 * A labelled rectangle over adjacent columns, in a tier above the header row (ADR-0032): colspan and rowspan
 * without a column tree. Its members are named, as a set: the painted order is the columns' own.
 */
export interface GridHeaderGroup {
    /** The caption; empty for a spacer rectangle. */
    readonly label: string;
    /** The member columns' names. They stand side by side in the column order, or the grid refuses the group. */
    readonly columns: readonly string[];
    /** The rectangle's top tier, 1 directly above the header row; 1 unless given. */
    readonly tier?: number;
    /** How many tiers the rectangle spans downward from its top tier; 1 unless given. */
    readonly tierSpan?: number;
    /** What names the group in `onHeaderGroupToggled` (ADR-0400). Required with `expanded`, and unique. */
    readonly id?: string;
    /** Whether the group shows open (ADR-0400): given, it draws a toggle, ▾ when true and ▸ when false, whose press
     * notifies `onHeaderGroupToggled`; the grid adds and removes no column, and shows the `expanded` it was last given. */
    readonly expanded?: boolean;
    /** The Hidden Mark a collapsed group wears (ADR-0400 section 6): the Cell State a column it hides holds, and the
     * reason, its accessible description. Only on a group declared `expanded: false`. */
    readonly hiddenMark?: HiddenMark;
}

/** A face of a grid's font that failed to load (ADR-0630 section 4). */
export interface FontProblem {
    /** The font the grid resolved. */
    readonly font: FontKey;
    /** The family whose face failed, unquoted and in lower case. */
    readonly family: string;
}

/** What a grid is drawn from. Rows reach it only through a Grid Source; `rows` is `GridSource.from(rows)`. */
export interface GridOptions<Row> extends CellPaintOptions<Row>, FormulaBarOptions<Row>, GroupPanelOptions, SearchBoxOptions, FilterRowOptions, FilterBuilderOptions, ColumnPanelOptions {
    /** The columns, in display order. */
    readonly columns: readonly GridColumn<Row>[];
    /** Where the rows come from. Exactly one of `source` and `rows` is given. */
    readonly source?: GridSource<Row>;
    /** The rows, held by a source the grid makes over them. Exactly one of `source` and `rows` is given. */
    readonly rows?: readonly Row[];
    /** The preset every geometry not given comes from: the Wrapper's, then `compact`, unless given (ADR-0028). */
    readonly density?: GridDensity;
    /** The widths the width and overflow estimates read (ADR-0016), beating a Wrapper's and the preset's. Whoever
     * sets `--ex-font-family` owes them (ADR-0027). */
    readonly cellMetrics?: CellTextMetrics;
    /** What a design-system Wrapper hands every grid inside it (ADR-0030): the widths of the font its stylesheet
     * sets, and the Density, hover band and Row Stripes its own words map onto. A value given on the grid beats
     * it, and it beats the preset (ADR-0028). */
    readonly presentationDefaults?: GridPresentationDefaults;
    /** The height of every row in pixels, beating the preset's (ADR-0013). */
    readonly rowHeight?: number;
    /** The header's height in pixels; the row height's when only that is given (ADR-0028). */
    readonly headerHeight?: number;
    /** The Viewport's width: 800 pixels unless given, or `'stretch'` for the parent's (ADR-0028). */
    readonly viewportWidth?: ViewportSize;
    /** The Viewport's height, header and scrollbar included: 600 pixels unless given, `'stretch'` for the parent's, or
     * `'rows'` for as tall as the rows (ADR-0028, ADR-1021). The status line and the pager stand under it. */
    readonly viewportHeight?: ViewportHeight;
    /** How many columns from the left stay in place while the rest scroll (ADR-0004); none unless given. */
    readonly pinnedColumnCount?: number;
    /** How many of the last columns stay at the right edge while the rest scroll (ADR-0857); none unless given. View State,
     * as `pinnedColumnCount` is. In a Viewport too narrow to leave the scrolling columns 40 pixels between the two pinned
     * blocks, neither is held until it widens. */
    readonly pinnedTrailingColumnCount?: number;
    /** How many leading rows of the result stay under the header while the rest scroll (ADR-0600); none unless given.
     * Which rows they are is the order the source answers, and they stay rows of the result: selected, copied and
     * edited as any other. View State, as the pinned column count is. Refused under a pager, and over a source that
     * cannot hand them wherever the Viewport stands (`GridSource.setPinnedRows`). */
    readonly pinnedRowCount?: number;
    /** How many trailing rows of the result stay at the Viewport's bottom edge while the rest scroll (ADR-0600): a
     * total row the source keeps last, say. None unless given; refused as `pinnedRowCount` is. */
    readonly pinnedTrailingRowCount?: number;
    /** Whether the columns off screen are left out of the DOM (ADR-0004); true unless given. */
    readonly virtualiseColumns?: boolean;
    /** The Header Groups over the columns, in tiers above the header row (ADR-0032); none unless given. A
     * group whose members are not side by side, that straddles the Pinned Columns' edge or that overlaps
     * another is refused by name, as is a Viewport too short for the band and one row. */
    readonly headerGroups?: readonly GridHeaderGroup[];
    /** Hears the Selection each time it changes (ADR-0011): after the grid has painted it, once however
     * many gestures changed it in between. A Selection is dropped, and heard empty, when the Row Sequence
     * Version or the columns change. */
    readonly onSelectionChanged?: (selection: GridSelection) => void;
    /** The most cells one copy carries (ADR-0005): past it the grid copies nothing at all and says so,
     * rather than copy a part. A million unless given; at least one, since the cap may be raised but not
     * used to switch copying off. */
    readonly copyCellCap?: number;
    /** The most cells the grid reads of its rows for a write: the row or the column a fill key copies (ADR-0035), and the rows
     * it asks whether a cell takes the write (ADR-0520). Past it the write is refused by name. As many as `copyCellCap`
     * unless given. */
    readonly writeReadCellCap?: number;
    /**
     * Answers each copy the grid's own rules approved, in place of the grid's assembly (ADR-0050, item 9): the two
     * flavours to write, exactly as given, or a refusal in the Consumer's own sentence, which the grid says, raising
     * `onRefused` with `refusedByConsumer`, and writes nothing. A Consumer that holds what it copies, as a Sheet
     * holds Entries, answers from it however far the copy runs past the rows in hand.
     */
    readonly copyAnswer?: (request: GridCopyRequest) => GridCopyAnswer;
    /**
     * Answers each approved copy later (ADR-0152), as `copyAnswer` does now, for a Consumer that asks elsewhere for
     * what it copies: ExPivot asks its report source. A copy event then takes the asynchronous write, even when the
     * Window holds every cell. The Consumer captures what the copy reads, such as the report on screen, before it
     * awaits, and the grid never puts the rows in hand in place of an answer. The signal aborts when a newer copy
     * supersedes this one or the grid is destroyed; the answer is then written nowhere. A promise that rejects
     * with an `AbortError` is given up by whoever answers, who says why itself: nothing is written and nothing
     * said. Where both are given, `copyAnswer` answers a copy of no more than 20,000 cells and this a larger one, a part
     * at a time, so the grid goes on answering (ADR-0980). `tell` says how much of the copy is done, as a share from 0 to 1,
     * which the grid shows; without it the grid shows that a copy is under way and not how far it has come. The signal
     * aborts when the user cancels the copy too.
     */
    readonly copyAnswerAsync?: (request: GridCopyRequest, signal: AbortSignal, tell: (share: number) => void) => Promise<GridCopyAnswer>;
    /** Hears every gesture the grid refused, by kind and reason (ADR-0005): nothing it would have done was
     * done, and the grid has said why through its live region. */
    readonly onRefused?: (refusal: GridRefusal<Row>) => void;
    /**
     * Hears an action pressed (ADR-0020): a press on an Action Column's button, or Space on its cell, which
     * fires its one action, or the one chosen inside a cell with several (ADR-0037). On the row it was pressed
     * on, as the Window holds that row now; a press whose row the Window no longer holds, or that only a
     * position under a moved order names, raises nothing and is refused (`onRefused`, kind `action`). The
     * grid moves no keyboard after it: what the action opens is the Consumer's.
     */
    readonly onAction?: (event: GridActionEvent<Row>) => void;
    /**
     * Hears a Cell Button pressed (ADR-0734): a press on the button `cellButton` declares for a cell, a click a script
     * makes on it, a tap, or Alt+↓ on its cell. On the row it was pressed on, as the Window holds that row now; a press
     * whose row the Window no longer holds, or that only a position under a moved order names, raises nothing and is
     * refused (`onRefused`, kind `cellButton`). Neither the Focus nor the Selection moves; the press's `openPopover`
     * stands the Consumer's popover under the cell.
     */
    readonly onCellButtonPress?: (press: GridCellButtonPress<Row>) => void;
    /**
     * A header's Header Button (ADR-0911), or `undefined` for none: asked for each column painted in the header and for each
     * Header Group with an `id`. It stands at the header's right; a column's stands in the place of the column menu's ▾,
     * and its room is charged to an Auto width. Its press reaches `onHeaderButtonPress`. Its identity is the change
     * signal: hand a new function when the buttons, or what they show, change.
     */
    readonly headerButton?: (place: GridHeaderPlace) => GridHeaderButton | undefined;
    /**
     * Hears a Header Button pressed (ADR-0911): a press on it, a click a script makes on it, a tap, or Alt+↓ on a cell of
     * its column that carries no Cell Button. It neither sorts nor selects, and moves no keyboard: what it opens is the
     * Consumer's, placed from the box the press hands it.
     */
    readonly onHeaderButtonPress?: (press: GridHeaderButtonPress) => void;
    /**
     * Who holds the Row Marks of the Mark Column (ADR-0043): answers whether a row is marked, counts the marks,
     * and takes each marking gesture. Needed when a Mark Column is declared over `rows`, or over a `source` that
     * keeps no marks of its own; `GridSource.from` keeps them, and the Consumer reads them from it to act. Given
     * beside a `source` that keeps its own, it is refused: one of the two would have to silently win.
     */
    readonly marks?: RowMarks<Row>;
    /**
     * Hears the one intent each approved paste raises (ADR-0007, ADR-0014): every cell in one notification.
     * The grid writes nothing; the screen changes when the source hands over new row instances. A Consumer
     * that will not write it calls `intent.refuse()` before this returns, and the Selection stays where it
     * was (ADR-0050, item 3). Only columns declared `editable` take a paste; one that covers another is
     * refused whole (ADR-0035). It may answer later with a promise: until it settles the paste is pending, every
     * input made meanwhile waits for it, `refuse` may still be called, and Escape cancels it, aborting
     * `intent.signal` (ADR-0380).
     */
    readonly onPaste?: (intent: GridPasteIntent) => void | PromiseLike<void>;
    /** Whether a block pasted onto one cell spills from it (ADR-0050, item 3): written with that cell at its
     * top-left, and once accepted the block becomes the Selection. Off unless given, and a block onto one
     * cell is then refused (ADR-0014). Declared by a Consumer that holds every cell, such as a Sheet. */
    readonly pasteMaySpill?: boolean;
    /** Whether Alt+Enter breaks the line in a cell whose text is edited on one (ADR-0873), as in Excel: its editor becomes
     * one of lines, and the committed text holds the break. Off unless given, and the key then does nothing there
     * (ADR-0879). Declared by a Consumer that wraps the cell as it takes the text: in a cell that does not wrap, a break
     * is painted as a space, which its author cannot tell from one. */
    readonly breaksLines?: boolean;
    /** What the Row height… form counts in (ADR-0873): `'px'`, whole CSS pixels, unless given, or `'pt'`, points as Excel
     * counts a row, 72 to the inch of 96 CSS pixels, with parts of one and up to 409.5. `onRowHeightChanged` is told CSS
     * pixels either way. */
    readonly rowHeightUnit?: 'px' | 'pt';
    /** The fill handle (ADR-0050, item 5): painted at the corner of the Selection's one range while no edit is
     * open, and dragged along one axis to raise one Fill Intent through `onFill`. Off unless given. */
    readonly showFillHandle?: boolean;
    /**
     * Hears the one intent a fill-handle drag raises (ADR-0050, item 5): the source, the target beside it and the
     * direction. The grid writes nothing; what a fill means is the Consumer's. A Consumer that does not fill the
     * pattern calls `intent.refuse()` before this returns, and the Selection stays on the source; otherwise it
     * becomes the source and the target together. A target over a column not declared `editable` is refused
     * whole before anything is raised (`onRefused`, kind `paste`, reason `targetNotEditable`; ADR-0035). It may
     * answer later with a promise, as `onPaste` may: until it settles the fill is pending, every input made
     * meanwhile waits for it, `refuse` may still be called, and Escape cancels it, aborting `intent.signal`
     * (ADR-0380).
     */
    readonly onFill?: (intent: GridFillIntent) => void | PromiseLike<void>;
    /** The most a paste reads, in UTF-8 bytes across both flavours (ADR-0005): past it the paste is refused
     * whole, never pasted from the plain-text flavour alone, which is already rounded. 16 MB unless given. */
    readonly pasteByteCap?: number;
    /** A band across the Focus's row, beneath the Selection's tints (ADR-0008), filled with
     * `--ex-focus-row-fill`. Off unless given. */
    readonly highlightFocusRow?: boolean;
    /** A band down the Focus's column, beneath the Selection's tints (ADR-0008, 2026-11-03), filled with
     * `--ex-focus-column-fill`, which is `--ex-focus-row-fill` unless set. It covers the column's cells and not its
     * header, and with `highlightFocusRow` as well the two cross as Excel's Focus Cell does, the Focus's cell tinted
     * once. Off unless given. */
    readonly highlightFocusColumn?: boolean;
    /** A band across the row under the pointer, what every design system's table calls Hover (ADR-0029),
     * filled with `--ex-row-hover-background`. It is the overlay's, so no row learns anything and none is
     * painted again; it goes when the pointer leaves the grid or the rows move under it. Off unless given,
     * and while off the grid does not hear the pointer move at all. */
    readonly highlightHoverRow?: boolean;
    /**
     * Why a cell wears its Cell State, asked of the Consumer for one cell at a time (ADR-0034): once the Focus has
     * stood on it for 300 ms, or the pointer has come to rest over it as long, never while painting. The answer
     * is shown below the cell until the Focus moves or the pointer leaves the grid; `undefined` or an empty
     * sentence shows nothing. It is drawn as an error's where `cellState` answers `'error'` for the cell, and as a
     * plain description of it otherwise, so a message meant as an error needs its cell in that state. While an edit
     * is open its own message outranks it. While this is not given the grid does not hear the pointer move for it.
     * It may answer later, as Blazor's ExGrid does across the circuit (ADR-0380 section 5): the message opens once
     * answered, if its cell is still the one settled on, and the grid is not settled meanwhile.
     */
    readonly cellMessage?: (row: Row, column: GridColumn<Row>) => string | undefined | PromiseLike<string | undefined>;
    /**
     * Keys the Consumer names, which the grid takes from the browser and raises through `onDeclaredKey`, whether or
     * not an edit is open (ADR-0050, item 14): ExSheet's formatting keys, or a key of the page's own. Each is in
     * the canonical form, the event's `key` after `Control+`, `Meta+`, `Shift+` and `Alt+` in that order for the
     * modifiers held, Command folding into Control where it is the Primary Modifier (ADR-0012), and is matched
     * exactly, so a letter wanted under CapsLock too is declared in both cases. A key the core answers itself is
     * refused by name, as is one not in the canonical form. Taken only while the grid holds the keyboard on its
     * root, its Keyboard Field or an editor surface: a control inside the grid keeps its own keys.
     */
    readonly declaredKeys?: readonly string[];
    /** Hears a declared key pressed (ADR-0050, item 14). Required with `declaredKeys`: a key taken from the page
     * for nobody would be taken for nothing. It may answer later, as Blazor's ExGrid awaits its `OnDeclaredKey`
     * (ADR-0240's note of 2026-10-19): while the promise is out, every input made in the grid after the key, a row
     * Action or Mark click among them, is held in its order and taken once it settles, as behind `inOrder`. */
    readonly onDeclaredKey?: (press: GridDeclaredKeyPress) => void | PromiseLike<void>;
    /** Paints a Row Stripe on every second row of the result (ADR-0038), appearance only and off unless given.
     * Counted by the row's position in the whole result, so a stripe stays with its row while scrolling and on a
     * Placeholder; Row Kind and Cell State paint over it, and the overlays above it. The colour is
     * `--ex-row-stripe-background`. */
    readonly stripeRows?: boolean;
    /**
     * Rows per page: a pager exists when this is given, and its absence is continuous scrolling (ADR-0015). The
     * page is the context the grid shows: the scrollbar spans the page, a drag stops at its edge, and Ctrl+A and the
     * corner select it, while the keyboard crosses pages and the status line offers the whole result. A page turned
     * raises the same Range Request a scroll does. At least one.
     */
    readonly pageSize?: number;
    /**
     * The Range Request Margin (ADR-0183): how many rows short of the Window's edge the grid asks its source for rows.
     * At M, the source's `needRange` is called as soon as the rows on screen plus M rows either side, clamped into the
     * total, are not all in the Window, while the rows on screen may still be held, so a source that reads ahead is
     * asked before the Viewport reaches rows it does not hold. The request still names the rows on screen, and the
     * same rows are not asked for again until the Window moves: a scroll within the margin asks for the rows it shows
     * then. 0, the default, asks once the rows on screen are not all held. Set it only
     * where the source's answer reads ahead at least this far: one that answers exactly the rows asked for would be
     * asked again at every move near the edge. `GridSource.fetch` does not act on an early request, since its Window
     * still covers the rows on screen. A whole number of at least 0.
     */
    readonly rangeRequestMargin?: number;
    /** What role each row plays, detail, group or total (ADR-0024): none, and every row is a detail row. Asked once
     * per row painted, and by the Row Marks of every row of the result when they count or mark all, so it is a cheap
     * read of the row; its identity is the change signal: a new function paints the rows again, and the same one
     * answering otherwise paints nothing. The Mark Column paints no checkbox on a group or total row, and the marks
     * leave them out of "all" and of the counts. */
    readonly rowKind?: (row: Row) => RowKind;
    /**
     * Hears the one Clear Intent Delete raises over the Selection (ADR-0054): the positions should hold no
     * value, which the Consumer maps onto its own Blank per column. Judged by the paste's gate first: only
     * columns declared `editable` take it, and one that covers another is refused whole. Without it Delete is
     * the browser's.
     */
    readonly onClear?: (intent: GridClearIntent) => void;
    /**
     * Hears the user ask for new rows (ADR-0858): Ctrl+Shift+Plus, and *Insert rows above* and *Insert rows below* on the
     * Context Menu, which are there only while this is given. The Consumer makes the rows and says so with `intent.added`,
     * and the grid goes to the first of them. It may answer later with a promise: the inputs made meanwhile wait, so what
     * is typed next goes into the new row.
     */
    readonly onInsertRows?: (intent: GridInsertRowsIntent<Row>) => void | PromiseLike<void>;
    /**
     * Hears the user ask for the selected rows to go (ADR-0858): Ctrl+Minus, and *Delete rows* on the Context Menu, which
     * is there only while this is given. The grid asks nobody whether it is meant; a Consumer that wants the user asked
     * asks before it writes. It says so with `intent.deleted`, and the Focus goes to the row that took the first one's
     * place. It may answer later with a promise, as `onInsertRows` may.
     */
    readonly onDeleteRows?: (intent: GridDeleteRowsIntent) => void | PromiseLike<void>;
    /**
     * Ctrl+Z, forwarded (ADR-0007): the Consumer owns the history, because only it sees every change, an edit
     * in the grid and a row added elsewhere alike. The grid has nothing to put in the notification and changes
     * nothing on it. The key is taken from the page only while this is given, and never while the Cell Editor
     * is open, where Ctrl+Z undoes the typing.
     */
    readonly onUndo?: () => void;
    /** Ctrl+Y and Ctrl+Shift+Z, forwarded like `onUndo` (ADR-0007), both of Excel's spellings, on every
     * platform. */
    readonly onRedo?: () => void;
    /**
     * The history Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z ask (ADR-0790): the `GridUndoStack` the source records in, or a store's
     * own. Given one, the grid takes those keys always, save in an open Cell Editor, where they undo the typing, and says
     * when there is nothing to undo; runs each gesture that writes as one step of it; and holds the inputs made while an
     * answer is out. The cells a step put back are selected and brought into view where the source says them in its
     * state's `restored`, whoever asked for the step. Not given beside `onUndo` or `onRedo`, whose keys these are.
     */
    readonly history?: GridHistory;
    /**
     * Hears the Edit Intent each Cell Editor commit raises (ADR-0007): the row, the column and the text as the
     * user entered it. The grid writes nothing; the screen changes when the source hands over a new row
     * instance. A Consumer that will not write it calls `intent.refuse(message)` before this returns, and the
     * editor stays open with the typing (ADR-0142). It may answer later with a promise, against the newest
     * version it holds: until it settles the commit is pending, the editor stands read-only with the text, every
     * input made meanwhile waits for it, `refuse` may still be called, and Escape cancels it, aborting
     * `intent.signal` (ADR-0380). Without it no Cell Editor opens: typing onto a cell is
     * heard by nobody, and a grid with no column `editable` is display-only, its keyboard on its root
     * (ADR-0080).
     */
    readonly onEdit?: (intent: GridEditIntent<Row>) => void | PromiseLike<void>;
    /** Hears whether an edit is open, each time that changes (ADR-0050 section 6): once as one opens and once
     * as it ends, after what it ended in — the Edit Intent, or the discard — has been heard. */
    readonly onEditingChanged?: (open: boolean) => void;
    /** Hears an edit the grid threw away, with the reason (ADR-0011): the typing is gone when this arrives,
     * and what a Consumer owes the user is the reason, since nobody asked for it to happen. */
    readonly onEditDiscarded?: (reason: EditDiscardReason) => void;
    /**
     * Hears that an edit was asked for and not opened because the cell's row answered no (ADR-0650 section 7,
     * ADR-0050 item 15): a printable key, typed text, F2, Backspace or a double click on a cell whose column is
     * `editable` and asks the row (ADR-0520). The grid opens nothing, paints nothing and says nothing; a Consumer
     * that shows its user no reason for such a cell says it here. It is told where the grid decides, in its place
     * in the Input Order, so a key held behind a Pending Commit is told against the cell it lands on.
     */
    readonly onEditNotOpened?: (cell: CellPosition) => void;
    /**
     * Hears the Overwrite Notice (ADR-0142, LV-11, LV-21): a Cell Editor commit — Enter, Tab, an arrow in
     * Overwrite, a press elsewhere, Ctrl+Enter — landed, accepted, over a cell whose painted text changed while
     * the editor covered it, the one change the user could not see. It carries the Edit Intent's two texts, and
     * is raised exactly when they differ. The user's own earlier write to the cell, not yet settled when the
     * editor opened, is never told as a change (D1). The grid holds no string for it: Chrome words it into the
     * root's live region, as it words a refusal (A11Y-16), and nothing is added to the row. Not raised for a
     * commit whose handler handed over another source or other columns.
     */
    readonly onOverwriteNotice?: (notice: GridOverwriteNotice) => void;
    /** Hears a double click on a cell where no edit opens, after the click has placed the Focus there
     * (ADR-0063). The grid changes nothing: what the gesture means is the Consumer's. While an edit is open a
     * double click is the editor's, and on an Editable cell it opens one. */
    readonly onCellDoubleClick?: (cell: CellPosition) => void;
    /**
     * Hears the Escape that leaves the grid (ADR-0070): pressed on the grid with nothing left to dismiss, raised
     * beside the grid's own way out, which releases Tab first (ADR-0012): the grid keeps DOM focus, and the next
     * Tab or Shift+Tab leaves it. What leaving means, closing the Consumer's dialog for one, is the Consumer's,
     * which may put the keyboard somewhere first. Only the outermost Escape raises it: the one that closes a
     * popover, cancels an edit, leaves an Interactive cell, removes the Copied Range's outline or returns from a
     * control inside a cell peels its own layer and nothing else. Raised once per press: a held Escape's repeats
     * do nothing more (DC-62).
     */
    readonly onLeave?: () => void;
    /**
     * Hears a column resized by the user (ADR-0016), once per column: a drag on the grip at a header's right
     * edge, applied on release and never live, or a double click on it, which fits the column to its header and
     * every value the grid holds. A grip on a column wholly selected acts on every whole column selected, as in
     * Excel (FN-12c). The grid changes nothing: the width moves when the Consumer hands back the column declared
     * at it. Without it no column has a grip.
     */
    readonly onColumnWidthChanged?: (change: GridColumnWidthChange) => void;
    /**
     * Hears a Computed Column the user added, changed or removed (ADR-0894). A column's menu offers a new one while this is
     * given, in a form of the grid's own, and changing or removing on one there is. The grid changes nothing: hold the
     * definitions, apply the change with `changeComputedColumns`, and hand back the columns `withComputedColumns` makes.
     */
    readonly onComputedColumnChanged?: (change: ComputedColumnChange) => void;
    /**
     * Hears a row's height set by the user (ADR-0871), once per gesture: a drag on the lower edge of its Row Heading,
     * applied on release and never live, a double click there, which asks for the height the row needs, and the Context
     * Menu's Row height… and Fit row height, which do the same without a drag. On a row wholly selected it acts on every
     * whole row selected, as in Excel. The grid changes nothing: a row moves when its source names another height for it
     * (ADR-0870). Without it no Row Heading has a grip and the Context Menu has neither command.
     */
    readonly onRowHeightChanged?: (change: GridRowHeightChange) => void;
    /**
     * Hears the column order after the user dragged a header (ADR-0011): the unit grabbed moves whole, a leaf
     * within its Header Group or a group's rectangle among its peers, and never across the pinned boundary or a
     * group's edge (ADR-0032). Every column's `name`, in the new order; the grid changes nothing until the
     * Consumer hands back the columns in it. While it is given, a press on a header grabs the column to move it,
     * and no longer selects it as it is dragged (ADR-0050, item 1); a click still sorts.
     */
    readonly onColumnOrderChanged?: (order: readonly string[]) => void;
    /**
     * The Consumer's commands on the Context Menu (ADR-0036), which a secondary click on a cell opens, as do the
     * ContextMenu key and Shift+F10 on the Focus. They stand after the core's own, Copy and Copy with headers,
     * and are asked for each time the menu opens, with the cell it opened on and the Selection its commands act
     * on. A secondary click outside the Selection first collapses it onto the cell it lands on, so what a
     * command acts on is what the user can see. The answer may be a promise: the menu then stands once it settles,
     * and every input made meanwhile is held, in its order, and taken once it stands (ADR-0421). A menu whose
     * Selection an order, a source, columns or `placeSelection` moved meanwhile does not open, as an open one closes;
     * nor does one whose promise rejects, with an `AbortError` silently, as given up by whoever answers.
     */
    readonly contextCommands?: (context: GridContextMenuContext<Row>) => readonly GridCommand[] | PromiseLike<readonly GridCommand[]>;
    /** What the built-in menu calls a command, by its id (ADR-0036): the Consumer's words, in any language, or
     * `undefined` for the built-in English. A command the table does not know either is shown as its id. A refused
     * copy, paste, fill or Delete is said in the words it answers for the reason's id (ADR-0203:
     * `copyRefusalLabelIds`, `pasteRefusalLabelIds`, `shapeMismatchMaySpillLabelId`), where
     * `refusalColumnPlaceholder` stands for the column's header; `undefined` keeps the built-in English and `''`
     * says nothing, the refusal still reaching `onRefused`. */
    readonly commandLabel?: (id: string) => string | undefined;
    /** The grid's accessible name, in the Consumer's words (ADR-0620): the `aria-label` of the element that
     * carries `role="grid"` (ADR-0610), and its Keyboard Field's on a grid that edits, so a reader that tabs in hears which grid it is in. Unless given, the words
     * `commandLabel` answers for `gridLabelIds.grid`, else the built-in "Grid". A blank name is refused. */
    readonly ariaLabel?: string;
    /** Leaves Copy with headers off the Context Menu, and leaves its key, Ctrl+Shift+C, to the page (ADR-0050, item 13;
     * ADR-0005). Shown and taken unless given. */
    readonly hideCopyWithHeaders?: boolean;
    /** The Chrome slots a Wrapper fills (ADR-0390): each part named here is drawn by its mount function in place
     * of the built-in Chrome's, and what it means stays the core's. Read at each opening of the part: a part
     * standing keeps the contents it opened with. */
    readonly chrome?: GridChrome<Row>;
    /** Leaves the ▾ off every header, and Alt+↓ with nothing to do (ADR-0050, item 12): the column menu, the column's
     * commands, is shown unless given. For one column's menu alone, {@link GridColumn.hideColumnMenu} (ADR-1030). The ▾
     * is also where a header marks a filtered column. Without it a compact header keeps its box as a mark (ADR-0500), and
     * a header that has no box takes one for the funnel while its column is filtered, a mark with nothing to press: an
     * Auto column its header decides is that much wider while the Filter names it, and a width that was set stands
     * (ADR-0502). */
    readonly hideColumnMenu?: boolean;
    /** Shows nothing where the pointer rests on a cell or a header that is cut (ADR-0859): its whole text is shown there unless
     * given, below it, and `cellMessage`'s sentence stands in its place where it has one. */
    readonly hideFullText?: boolean;
    /** Says that there is nothing to show where the grid has no rows, and offers to clear a filter that left none (ADR-0859).
     * Off unless given, because a grid handed no rows cannot tell whether they are still on their way: a Grid Source that
     * fetches says so, and nothing is said until it has answered. */
    readonly showEmptyMessage?: boolean;
    /**
     * How every header lays out what stands beside its label (ADR-0500); `'standard'` unless given, which is the
     * layout an untouched grid always had. Under either, the ▾ of a column the Filter holds a spec for is painted as
     * a funnel (ADR-0501). `'compact'` puts the ▾ and the marks of the column's Sort and filter in
     * one Header Box inside the cell's right padding, so a header needs less width: the ▾ while the column has
     * neither, the mark of what it has while it has one, and a press on either opens the column menu. It moves no
     * meaning: a click on a header still sorts, and what can be sorted, filtered or hidden is declared as before. It
     * is chosen apart from `density`, `rowHeight` and `headerHeight`. Changing it on a grid in use keeps the rows,
     * the Sort, the Filter, the Selection, an open edit and every declared width. A column whose width is Auto keeps
     * what its values taught it and takes its header's new need in place of the old one, as it does when the ▾
     * comes or goes (ADR-0016): one its header decided follows the display, one its values decided does not move.
     */
    readonly headerDisplay?: GridHeaderDisplay;
    /** Hears "Hide this column" from the column menu, with the column's `name` (ADR-0010). The grid changes
     * nothing: the column goes when the Consumer hands back the columns without it. Without it the command is
     * shown disabled. */
    readonly onColumnHidden?: (column: string) => void;
    /**
     * Hears a Header Group's toggle (ADR-0400): a press on it, or Alt+Shift+↓ or ↑ from a cell under the group, with
     * the group's `id`, the state asked for, which is the opposite of the `expanded` shown when the input was taken,
     * and the Focus's column. The grid adds and removes no column: the Consumer answers by handing back the columns
     * and the group's new `expanded`. Required for any group declared `expanded`; given, Alt+Shift+↓ and ↑ cannot be
     * among `declaredKeys`.
     */
    readonly onHeaderGroupToggled?: (toggle: HeaderGroupToggle) => void;
    /**
     * The `name` of the column whose cells draw a row's toggle, ▸ or ▾, before their text (ADR-0710), with `rowOpen` and
     * `onRowToggled`: the three are given together. It is a column that paints a value. Every cell of it keeps the toggle's
     * place, so its texts line up whether a row draws one or not, and an Auto width counts it. A name no column has now,
     * as one hidden, draws none.
     */
    readonly rowToggleColumn?: string;
    /** Whether a row shows open, `true`, or closed, `false`; `undefined` draws no toggle in it (ADR-0710). Asked of every row
     * painted, on every paint, so it is a cheap read; an answer that changes paints its row again and no other. A source
     * that groups answers it as `groups.isOpen`. */
    readonly rowOpen?: (row: Row) => boolean | undefined;
    /**
     * Hears a row's toggle (ADR-0710): a press on it, or Space with the Focus in its cell, with the row and the state asked
     * for, the opposite of the one shown when the input was taken. The grid opens and closes nothing: the Consumer
     * answers by handing back other rows, as `groups.setOpen(row, open)` does on a source that groups. The Focus goes to the
     * cell pressed and stays on its row through the answer.
     */
    readonly onRowToggled?: (toggle: GridRowToggled<Row>) => void;
    /**
     * How deep a row stands under others, 0 for the outermost and for `undefined` (ADR-0860), given with the three above. A
     * row's toggle and text in `rowToggleColumn` start one toggle's width further in for each level, which an Auto width
     * counts and no copy, Find or export carries, since the value is as it was. The grid is then a tree grid to
     * assistive technology, and each row says its level. Asked of every row painted, on every paint, as `rowOpen` is. A
     * source that groups answers it as `groups.depthOf`.
     */
    readonly rowDepth?: (row: Row) => number | undefined;
    /**
     * The name of a row in its toggle's accessible words, `Expand {name}` and `Collapse {name}`, given beside `rowOpen`
     * (ADR-0801): for rows whose cells in `rowToggleColumn` read alike, as a trader's under its desk's name. Left out, or
     * for a row it answers `undefined` for, the name is the cell's text. Nothing drawn changes, and the cell is named by its
     * value as before. Asked of every row painted that draws a toggle, on every paint, so it is a cheap read; an answer that
     * changes paints its row again and no other.
     */
    readonly rowToggleLabel?: (row: Row) => string | undefined;
    /**
     * Fills the Row Panel open under a row (ADR-0876): room between a row and the next one, as tall as the source says
     * (`GridSource.from`'s `rowPanels`), for whatever belongs to the row, another grid, say. It is no row: the count, the
     * Selection, a copy, a paste and Find know nothing of it. F6 puts the keyboard in the panel of the Focus's row, and
     * Shift+F6 brings it back. A source that opens one in a grid given no `rowPanel` is refused. Hold the function, as a
     * column's `template` is held.
     */
    readonly rowPanel?: GridRowPanel<Row>;
    /** Hears the Pinned Columns' count the column menu asks for (ADR-0004, ADR-0010): "Pin up to this column"
     * and "Unpin all columns". The grid changes nothing until the Consumer hands back `pinnedColumnCount`.
     * Without it both commands are shown disabled. */
    readonly onPinnedCountChanged?: (count: number) => void;
    /** Hears how many of the last columns the column menu asks to pin at the right edge (ADR-0857): "Pin from this column to
     * the right", and "Unpin all columns", which asks for none at either edge. The grid changes nothing until the Consumer
     * hands back `pinnedTrailingColumnCount`. Without it the command is left out. */
    readonly onPinnedTrailingCountChanged?: (count: number) => void;
    /**
     * Hears that a `'stretch'` height has a parent that gives it none (ADR-0028, "A parent with no height is
     * named"): the browser reports the Viewport as tall as its header band, so no row can be painted. Heard once,
     * until a real height arrives, and never thrown, because a layout can pass through this state; a hidden tab
     * reports 0, which is not this. The core says nothing itself: the Consumer, or its adapter, names the parent.
     */
    readonly onParentWithoutHeight?: () => void;
    /**
     * The font the cells paint in, any size and any family (ADR-0630): a part given beats the Wrapper's, which beats
     * the preset's size and the stylesheet's family. A grid given one has the browser measure the font's glyphs, once
     * per size, family and document, and judges `####` by what it paints; the size is held to the row and the header,
     * and refused where its line does not fit. Explicit `cellMetrics` still beat the measured widths.
     */
    readonly font?: GridFont;
    /** Hears that a face of the `font`'s family failed to load (ADR-0630 section 4): the grid stays on the face the
     * browser paints instead, measured, and says nothing itself. */
    readonly onFontProblem?: (problem: FontProblem) => void;
    /**
     * The culture the grid reads typed text in (ADR-0370 section 10): a BCP 47 tag, or `'invariant'`, which
     * reads as .NET's InvariantCulture. A value typed into a filter's condition is read in it, and refused
     * where it is not the column's type as the culture writes it (ADR-0023). `'invariant'` unless given; the
     * core never reads the browser's language on its own, so one instance never reads two cultures. The React
     * adapter passes the browser's language when given none.
     */
    readonly locale?: string;
    /**
     * The Temporal namespace a date typed into a filter is made with (ADR-0350 section 16): the browser's own,
     * or the polyfill the page loads. Neither the core nor the React adapter reads the global one. A grid with a
     * Date column whose filter is offered is refused without it, naming the column, on every browser alike.
     */
    readonly temporal?: TemporalLike;
    /**
     * The Replace Request (ADR-0332 §3): Replace All, asked of the Consumer, who performs it and answers. Ctrl+H
     * opens the find panel with Replace only while this is given, a column is `editable` and the source finds;
     * otherwise the key is still taken, opens nothing and is refused (`onRefused`, kind `find`, reason
     * `replaceUnavailable`). The request carries Find's text and options, the replacement, the Selection as the
     * scope when more than one cell is selected, the columns in their current order, which of them are
     * Editable, and the source's Row Sequence Version they were read in. What is matched is each cell's entry,
     * the text the Cell Editor opens with. The Consumer writes every match or none, as one step of its undo
     * stack, and answers the count or the cells it could not write, under the version it read its rows in; an
     * answer under another is refused as the order having moved. `GridSource.from`'s `replace` answers it, and
     * `planReplace` is the reference. Replace, the current match alone, is an ordinary `onEdit`. A promise that
     * rejects with an `AbortError` is given up by whoever answers, who says why itself: the grid says nothing.
     */
    readonly onReplace?: (request: GridReplaceRequest) => GridReplaceResult | Promise<GridReplaceResult>;
    /**
     * The Match Mark's rule (ADR-0332 §4): whether a painted cell matches what the find panel holds. While the
     * panel holds a search, every painted cell it says matches wears `ex-match-mark`, and the current match, the
     * Focus a found step moved to, `ex-match-mark-current` as well. Unless given, the reference rule marks the
     * cells where the source is `GridSource.from`'s, which finds by it, and nothing is marked anywhere else: a
     * source that finds by a rule of its own passes it here to have the marks. It is asked about every painted cell
     * that carries a value, a column that is not queryable included, since the Consumer's own Find says where a step
     * lands; never about an Action or Mark cell. Hold it in a field: its identity is the change signal, and a new
     * function makes every painted row judge its cells again (ADR-0003).
     */
    readonly findMatch?: (row: Row, column: GridColumn<Row>, pattern: GridFindPattern) => boolean;
    /**
     * The next or the previous error cell (ADR-0381 section 3), asked when F8 or Shift+F8 is typed on the grid:
     * answered as a Find step is, with a row in the order the request was read in and a column name, or nothing
     * found. The grid knows only the cells it paints, so the step is the Consumer's; `GridRuleset.findError` answers
     * it from what the ruleset marked, given the rows in the grid's order. Without it the grid offers no step and
     * leaves F8 to the page; with it, F8 and Shift+F8 cannot be among `declaredKeys`. An answer about rows or columns
     * that moved while it was out moves nothing, and is said; none found is said too.
     */
    readonly findError?: (request: GridErrorStepRequest, signal: AbortSignal) => GridFindResult | PromiseLike<GridFindResult>;
    /**
     * The Error Count (ADR-0381 section 3's note of 2026-11-01), shown in the status line: every cell that wears
     * Error, and how many of them the error step cannot reach, in a row the Filter hides or a column that is hidden.
     * The grid knows only the cells it paints, so the count is the Consumer's; `GridRuleset.countErrors` answers it
     * from what the ruleset marked, given the rows in the grid's order. Asked again whenever what it counts may have
     * moved: another `cellState` or `cellMessage` function (a ruleset hands new ones after each `evaluate`), another
     * source, another order, or other visible columns; another `countErrors` function alone is not another question,
     * so one written inline does not ask on every render. An answer to an earlier question is dropped, and a failure
     * is said on the line. Pressing the count steps to the next error, as F8 does, so it is given only beside
     * `findError`.
     */
    readonly countErrors?: (request: GridErrorCountRequest, signal: AbortSignal) => GridErrorCount | PromiseLike<GridErrorCount>;
    /** Whether Find searches the column headers and Header Group labels too (ADR-0333): true unless given. A
     * header found is the current match, marked and named in the panel, and the Focus stays where it is. Turn
     * it off where the headers are addresses rather than content. */
    readonly findsHeaders?: boolean;
    /** A plain click on a column header selects the whole column, and nothing sorts: Excel's meaning, where
     * ADR-0012 gives the click to sorting (ADR-0050, item 1). Shift+click extends from the Focus's column as
     * always. Off unless given. */
    readonly headerClickSelects?: boolean;
    /**
     * The Row Headings (ADR-0050, item 1): a band held at the left edge beside the rows, each labelled by this
     * function, handed the row's position in the whole result, Placeholders included (the row number, on a
     * Sheet). The band stands outside the column index space: it is never in the Selection, a copy, Ctrl+A or the
     * Enter/Tab cycle. A press on a heading selects the whole row, Shift extends from the Focus's row, Ctrl adds
     * or takes the row out, and a drag across the headings selects whole rows; where the header stands too, a
     * click on the corner where the two meet selects all. None, and there is no band. Asked once per painted row,
     * so it is as cheap as `rowKind` has to be; a label that changes paints its row again.
     */
    readonly rowHeadings?: (row: number) => string;
    /**
     * Whether rows the Consumer leaves out lie beside a position's row, above it, below it or both (ADR-0731): its Row
     * Heading marks that edge with a double rule, as Excel's marks hidden rows. Asked once per painted row beside
     * `rowHeadings`, so it stays as cheap; an answer that changes paints its row again. None, and no heading is
     * marked. It paints only: the grid neither knows nor counts the rows left out.
     */
    readonly rowHeadingGaps?: (row: number) => HeadingGap | undefined;
    /**
     * The number the grid's words name a row by, from its position (ADR-0731): a line of the Find All list, a cell a
     * Replace or a paste could not write, the Cell Editor's name, and the Row height… form's accessible name where no Row
     * Headings are shown. For a Consumer that leaves rows out and numbers
     * the rest by its own, as ExSheet does over hidden rows, so a sentence names the row its Row Heading shows. A whole
     * number from 1. None, and a row's number is its place in the order shown, from 1.
     */
    readonly rowNumber?: (row: number) => number;
    /** The Row Headings' width in pixels (ADR-0050, ADR-0028): geometry, emitted inline. None, and it is estimated
     * from the Cell Metrics as the wider of the first and the last row's labels, which is the widest for row
     * numbers. */
    readonly rowHeadingWidth?: number;
    /** Takes the whole header band away, so the first row starts at the Viewport's top (ADR-0050, item 1): what a
     * headerless list asks for. Whole columns stay reachable with Ctrl+Space. Off unless given. */
    readonly hideHeader?: boolean;
    /** Where Ctrl+arrow stops (ADR-0050, item 2): handed the Focus and the direction, it answers the cell on that
     * line where the data ends, which the grid cannot know since it does not hold the data. Asked on Ctrl+arrow
     * and Ctrl+Shift+arrow only; Home and End keep their meaning. An answer off the Focus's line, behind it or
     * outside the grid is refused by name. The grid's edge unless given (ADR-0012). */
    readonly dataEdge?: (from: CellPosition, direction: GridDirection) => CellPosition;
    /**
     * The answer to a Selection Summary (ADR-0130): the figures over the cells the request names, in the order it
     * was read in, or a decline with a reason, never a partial figure; `summaryOf` is the reference for what each
     * figure is. A `source` that summarises, as `GridSource.from` does, answers through its own `summarize`, and
     * passing this beside one is refused by name; over `rows` this answers in place of the source the grid makes.
     * The signal aborts when the selection the request was asked of is gone: its answer is shown nowhere anyway.
     */
    readonly onSummarize?: (request: GridSummaryRequest, signal: AbortSignal) => GridSummaryResult | Promise<GridSummaryResult>;
    /** Whether the grid's own status line shows the Selection Summary (ADR-0130): on unless given, so a grid that
     * can summarise shows Excel's status-bar figures without being asked. Off: no strip and no figure on the
     * grid; a Consumer hearing `onSelectionSummaryChanged` is still told, and with nobody hearing either, nothing
     * is asked. */
    readonly showSelectionSummary?: boolean;
    /** The figures the status line shows, Excel's Average, Count and Sum unless given (ADR-0130). Shown in Excel's
     * order whatever the order given; none, and nothing is asked. */
    readonly summaryFigures?: readonly SummaryFigure[];
    /** Hears the Selection Summary as it now stands, after the pass that shows each change (ADR-0130): for a
     * Consumer that shows the figures elsewhere, such as an application-wide status bar. The grid never writes
     * them to a live region. */
    readonly onSelectionSummaryChanged?: (summary: SelectionSummary) => void;
    /**
     * The References in the editor's text (ADR-0057), the fifth formula entry aid. Asked synchronously while an
     * edit is open, from either editor surface, with the text as it stands after each change; it answers each
     * Reference's span and either the cells it names on this grid or a key naming something the grid does not
     * hold. It must answer for text that is not finished, `=SUM(A1,`, since a Formula is unfinished for as long as
     * it is typed, and with nothing for text that is not a Formula. References naming the same cells, or carrying
     * the same key, share a colour, handed out in order of first appearance round a palette of seven; a Consumer
     * never picks one. Each range answered is outlined in the selection overlay, cut to the painted rows, and the
     * grid never scrolls to show one. A commit or a cancel takes every outline away. A span that does not lie
     * inside the text, or overlaps another, is refused by name. None, and nothing is outlined.
     */
    readonly referencesIn?: (text: string) => readonly GridEditorReference[] | undefined;
    /** Hears the colour each key `referencesIn` answered was given (ADR-0057): each key once, in order of first
     * appearance, whenever that set changes and never when it does not, and an empty list when the edit ends. A
     * Reference naming cells on this grid is not told: the grid outlines it itself. The Consumer outlines what a
     * key names wherever it shows it, a Linked Table's column in the grid that shows the table. */
    readonly onReferenceKeyColoursChanged?: (keys: readonly ReferenceKeyColour[]) => void;
    /**
     * Columns to outline, each in a colour (ADR-0057): a Reference Outline over the column's body, across all its
     * rows, cut to the painted rows, with or without an edit or a Selection. It is how the grid that shows a Linked
     * Table outlines the columns a Formula edited elsewhere reads, in the colours that Formula's grid told its
     * Consumer. A column is named by its `name` and outlined wherever the order puts it; a name the grid does not
     * show is outlined nowhere, and a column listed twice is outlined twice in list order, the later over the
     * earlier. None, and nothing is outlined.
     */
    readonly outlinedColumns?: readonly GridOutlinedColumn[];
    /**
     * The text a Reference is rewritten to when its Reference Outline is dragged (ADR-0480): `reference` as it stands
     * in the editor's text, and the cells it is to name, answered as the Reference naming them written as `reference`
     * was (`$A$1` moved two columns is `$C$1`). Declared beside `referencesIn`, every outline over this grid's cells
     * carries grips while an edit is open: its edges, which move the Reference keeping its size, and a square at each
     * corner, which resizes it from the opposite corner. The text is rewritten each time the range reached changes;
     * the caret stays where it was, and Escape mid-drag puts the Reference back. A non-string or empty answer is
     * refused by name. None, and no outline carries a grip.
     */
    readonly moveReference?: (reference: string, range: SelectionRange) => string;
    /**
     * Whether, in this text with the caret here, a Reference can go at the caret (ADR-0051): after `=`, an operator,
     * `(` or `,` in a Formula. Asked synchronously on the editor's text and caret as each key or press finds them,
     * never on an earlier answer, so a fast typist is never pointed where the text no longer allows it. While it
     * answers true in Overwrite, an arrow points instead of committing (`=` ↓ ↓ writes the Reference two rows down),
     * Home points at the row's first column, End commits nothing and writes nothing (ADR-0058), and a press on a cell
     * points in any editing state. Where it answers false, Overwrite and Caret keep the meanings ADR-0012 gives the
     * arrows. Needs `referenceText`. None, and nothing is pointed.
     */
    readonly pointAt?: (text: string, caret: number) => boolean;
    /** The Reference text for a pointed range, written at the caret while pointing (ADR-0051): `A3`, `B7:C9` on a
     * Sheet. The grid knows positions; what they are called is the Consumer's. Required with `pointAt`. */
    readonly referenceText?: (range: SelectionRange) => string;
    /**
     * What F4 makes of the editor's text (ADR-0051): on a Sheet, the Reference at the caret cycled through its forms,
     * `=B2` → `=$B$2` → `=B$2` → `=$B2` → `=B2`. Asked with the text and the selection in the surface typed in, it
     * answers the whole new text and the selection in it, or nothing to change. The answer is written to both editor
     * surfaces, and its selection placed as a selection where the key found one or a caret before the text's end, and
     * as a caret at the selection's end where the caret stood at the text's end. While pointing it is asked over the
     * whole Reference the outline wrote, so both ends of a pointed range cycle together, and pointing goes on over the
     * rewritten Reference. Given, F4 is taken while an edit is open, and only then.
     */
    readonly cycleReference?: (text: string, start: number, end: number) => GridEditorRewrite | undefined;
    /**
     * Completion and the argument hint (ADR-0051): while an edit is open, the editor's text and caret are handed to
     * this as the user types or moves the caret, in the Cell Editor and in the Formula Bar alike, and the answer is
     * painted beneath the surface typed in, a list of candidates and a hint. ↑ and ↓ choose, Tab accepts the chosen
     * candidate and closes the list, the text it wrote asked about again for its hint alone, or the edit ended with it where the
     * answer's `endsEntry` says a candidate is all the cell takes, and Escape closes the list and leaves the edit open. A list takes no other key: where `pointAt` says a Reference can go at the caret, ←, →,
     * Home, End and the Shift+arrows point past it and close it, as they point without it (ADR-0058). A press on a
     * candidate accepts it. The answer may come now or later: one for text the user has typed on from is dropped,
     * never shown. Nothing, or an answer with nothing in it, shows nothing. None, and nothing is asked or painted.
     */
    readonly completeEditorText?: CompleteEditorText;
    /** Hears where the open edit stands with respect to Point (ADR-0058), when that changes and never when it does not,
     * as the key, the typing or the press that changed it is answered, and `'none'` when the edit ends. A Consumer that
     * points from other instances on the page declares them pointed at while it is not `'none'`. Never heard where
     * `pointAt` is not given. */
    readonly onPointStateChanged?: (state: GridPointState) => void;
    /**
     * Hears the arrow keys pressed while what Point wrote in the open edit was written from outside the grid
     * (`writtenFromOutside`; ADR-0058, "The keyboard"): ↑, ↓, ← and →, with Shift (`extends`) or the Primary
     * Modifier (`toEdge`) or both. They move nothing here, since the text stands for a cell of another instance: the
     * Consumer that wrote it moves it there, writing again through the handle's `writePointedText`, or refuses. Not
     * given, the arrows are taken and move nothing.
     */
    readonly onPointArrowFromOutside?: (arrow: GridPointArrow) => void;
    /**
     * A Consumer declaration (ADR-0058): that this grid is pointed at from outside, a Formula edited elsewhere on the
     * page pointing at its cells, and what it draws meanwhile. While `isPointedAt` holds and the grid has no edit of
     * its own open, a primary press on the rows or the column headers moves neither DOM focus nor the Selection and
     * the Focus, runs no sort, column menu, reorder, resize or Heading drag, and is handed to the declaration's
     * `onPress` as the pressed cell, the pressed column header, or a shape the Consumer will refuse; a drag onto
     * another cell or column is handed over once more. The root wears `ex-pointed-at`. Whether or not it holds, the
     * declaration's dashes and outlined columns are drawn in the selection overlay, and the grid answers the
     * declaration's steps and reveals for arrow keys pressed elsewhere (DC-55). The grid follows the declaration's
     * changes as it is told of them. None changes nothing.
     */
    readonly pointedAt?: GridPointedAt<Row>;
    /** Hears a change of figures made on the status line (ADR-0130): given, a right-click there opens Excel's menu
     * of the six figures, each ticked while shown, and a press on one reports the figures with it ticked or
     * unticked, in Excel's order. The grid holds no choice: the figures stay as `summaryFigures` says until the
     * Consumer hands the new ones back. Not given, the right-click is the browser's. */
    readonly onSummaryFiguresChanged?: (figures: readonly SummaryFigure[]) => void;
}
