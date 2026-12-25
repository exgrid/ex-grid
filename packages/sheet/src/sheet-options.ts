// What a Consumer hands a Sheet, and what it is told: `createSheet`'s options, and the values its events and its
// commands carry.

import type {
    GridPresentationDefaults, GridChrome, GridDensity, GridSelection, ViewportSize, SelectionSummary, SummaryFigure, FontProblem, GridFont,
} from '@ex-grid/core';
import type {
    Workbook, SheetRefusal, WorkbookDocument, SheetDay, CellFormat, SheetDocument, CustomFunction, CustomFunctionFailure, CommentAuthor,
} from '@ex-grid/sheet-engine';
import type { SheetLabel, SheetToolbarCommand } from './sheet-words';
import type { SheetToolbarContent, SheetToolbarItemSlot } from './sheet-toolbar-slot';
import type { SheetFormatCellsSlot, SheetTabAddSlot, SheetTabSlot } from './sheet-chrome-slots';
import type { PointingScope, LinkedColumnColour } from './pointing-scope';
import type { PointingRefusal } from './pointing-refusal';

/**
 * A Consumer's own action on the Sheet Toolbar (ADR-0100), a Toolbar Item like ExSheet's: it stands in a row of its own
 * or among the formatting items, and while an edit is open it cannot be pressed. It carries a KeyTip only where one is
 * given.
 */
export interface SheetToolbarButton {
    /** Its name: the text it shows, its accessible name and its tooltip. */
    readonly text: string;
    /** What pressing it does. A press from the keys gives the keyboard back to the Sheet first, so what the press opens
     * may take it. */
    readonly onPress: () => void;
    /** Its KeyTip letters among its row's items. */
    readonly keyTip?: string | undefined;
    /** Why it cannot be pressed now, shown in its tooltip; `undefined` where it can. */
    readonly disabledReason?: string | undefined;
    /** Its own content, such as an icon, drawn in place of its text, which still names it. Hand the same function on
     * every update: a new one draws the content again. */
    readonly content?: SheetToolbarContent | undefined;
}

/** One element of a Toolbar Row: one of ExSheet's own items, named by its command and carrying Excel's KeyTip; a
 * separator between groups; or the Consumer's own button. */
export type SheetToolbarEntry = SheetToolbarCommand | 'separator' | SheetToolbarButton;

/** A Toolbar Row of the Consumer's (ADR-0100): one band of the Sheet Toolbar, as tall as the Formula Bar. */
export interface SheetToolbarRowOptions {
    /** The row's accessible name. */
    readonly label: string;
    /** The row's KeyTip letters, as a ribbon tab's; a row without one is reached by Tab and the arrows only. */
    readonly keyTip?: string | undefined;
    /** What the row holds, in order. */
    readonly items: readonly SheetToolbarEntry[];
}

/**
 * The Sheet's Chrome slots (ADR-0390), the C# `ISheetChrome`'s, each a mount function the Sheet calls with the slot's
 * element and what the slot is handed. A slot not given is drawn by the built-in Chrome. As `ISheetChrome` extends
 * `IGridChrome`, the grid's own slots are among them, and the Sheet hands those to its grid: the Cell Editor, the
 * Formula Bar's fields, the completion list, the find panel, the Context Menu, a cell's message and the Selection
 * Summary. The column menu and the filter panel are taken too, and never shown, since a Sheet's columns have no menu.
 */
export interface SheetChrome extends GridChrome<unknown> {
    /** Each Toolbar Item of the Sheet Toolbar (ADR-0100): a mount that answers `undefined` leaves the item to the
     * built-in Chrome, as the C# Chrome's `ToolbarItem` answering null does. */
    readonly toolbarItem?: SheetToolbarItemSlot;
    /** Format Cells' contents (ADR-0071), in the grid's popover frame. */
    readonly formatCells?: SheetFormatCellsSlot;
    /** Each Sheet Tab's face (ADR-0331 §4). */
    readonly sheetTab?: SheetTabSlot;
    /** The face of the button that adds a Sheet (ADR-0331 §4). */
    readonly sheetTabAdd?: SheetTabAddSlot;
}

/** How many rows and columns every Sheet holds (ADR-0460), each from 1 to Excel's 1,048,576 rows and 16,384 columns. */
export interface SheetSizeOptions {
    /** How many rows, from 1 to 1,048,576; Excel's 1,048,576 unless given, so `{ columns: 10 }` narrows only the
     * columns. */
    readonly rows?: number;
    /** How many columns, from 1 to 16,384 (`A` to `XFD`); Excel's 16,384 unless given, so `{ rows: 10 }` shortens only
     * the rows. */
    readonly columns?: number;
}

/** What a Sheet is drawn with. */
export interface SheetOptions {
    /** The Workbook or Sheet to open; a new Workbook of one empty Sheet unless given. A new document object opens
     * it in place of what is shown, with nothing to undo, and `undefined` given in place of one opens an empty Sheet
     * in `locale`; one `onWorkbookChanged` handed out, handed back as a controlled component's state is, is the
     * Sheet's own and changes nothing. */
    readonly document?: SheetDocument | WorkbookDocument | undefined;
    /** The culture of a Sheet started empty: how typed constants are read and Values shown (ADR-0048). A document
     * carries its own. The browser's language unless given; one the engine holds no data for is refused by name. */
    readonly locale?: string;
    /** Shows the Formula Bar and its Name Box above the columns (ADR-0051); shown unless `false`. */
    readonly showFormulaBar?: boolean;
    /**
     * How many leading columns are pinned, for every Sheet (ADR-0046). Given, it or `pinnedRowCount` fixes the panes:
     * the Sheets' own Frozen Panes are still recorded and saved, but not shown, and Freeze Panes is offered to no user
     * (ADR-0730 section 3). Left out with `pinnedRowCount`, each Sheet shows its own Frozen Panes.
     */
    readonly pinnedColumnCount?: number;
    /** How many leading rows are pinned, for every Sheet; with `pinnedColumnCount`, the Consumer's panes (ADR-0730 section 3). */
    readonly pinnedRowCount?: number;
    /** Shows the Row Headings, the row numbers, beside the rows (ADR-0050); shown unless `false`. The Sheet still
     * addresses `A1` without them. */
    readonly showRowHeadings?: boolean;
    /** Shows the Column Headings, the column letters, above the rows (ADR-0050); shown unless `false`. The Sheet
     * still addresses `A1` without them. */
    readonly showColumnHeadings?: boolean;
    /** Shows the Sheet Tabs at the Sheet's foot, one per Sheet of the Workbook, as Excel does (ADR-0331); shown unless
     * `false`. Their band, as tall as the Formula Bar, comes off `viewportHeight`. */
    readonly showSheetTabs?: boolean;
    /** Shows the Sheet Toolbar above the Formula Bar (ADR-0100): Excel's Home tab formatting commands, acting on this
     * Sheet's Selection. Off unless `true`. Its band, a row as tall as the Formula Bar, comes off `viewportHeight`. */
    readonly showToolbar?: boolean;
    /**
     * The Sheet Toolbar's rows, top to bottom (ADR-0100). `'default'` is ExSheet's own row, Excel's Home tab's commands,
     * whose KeyTip is H; a row of the Consumer's holds ExSheet's items by their commands, separators and the Consumer's
     * own buttons, in the order given. Without it the toolbar is the default row alone. Every row is as tall as the
     * Formula Bar and comes off `viewportHeight`; what a row holds is fitted to it and clipped. KeyTips that would be
     * taken for one another at one level, two rows' or two items' of one row, are refused.
     */
    readonly toolbar?: readonly (SheetToolbarRowOptions | 'default')[] | undefined;
    /**
     * The typefaces Format Cells' Font tab and the Toolbar's Font menu list after the Workbook's Normal Font (ADR-0875),
     * in place of ExSheet's own list: the names the Workbook already uses and a few that come with Windows. A browser does
     * not say which typefaces a computer has, so an application that brings its own names them here. Any other name can
     * still be typed into Format Cells, and what a document names is kept.
     */
    readonly fontNames?: readonly string[] | undefined;
    /**
     * Hears the other value of `showToolbar` when the user asks to hide or show the Sheet Toolbar with Ctrl+F1, Excel's
     * key for the ribbon (ADR-0100). The Sheet holds nothing: whether the toolbar is shown is View State, the
     * Consumer's, so handing the value back as `showToolbar` is what lets the key work. Without it, Ctrl+F1 is not
     * claimed and stays the browser's.
     */
    readonly onShowToolbarChanged?: (shown: boolean) => void;
    /** The parts of the Sheet a Chrome of the Consumer's, or a Wrapper's, draws in place of the built-in ones (ADR-0390). */
    readonly chrome?: SheetChrome;
    /** ExSheet's Japanese words in place of its English (ADR-0370, section 10), chosen in one line, never by the
     * locale. */
    readonly japanese?: boolean;
    /** The Consumer's word for any id, which wins over ExSheet's own (ADR-0370, section 10). */
    readonly label?: SheetLabel;
    /**
     * The Consumer's word for each of the grid's own ids, its commands and its refusals (ADR-0036, ADR-0203), handed to
     * the Sheet's grid as its `commandLabel`: `undefined` keeps the grid's English, and the empty string silences the
     * announcement of a refusal. The Sheet's own ids are worded through `label`.
     */
    readonly commandLabel?: (id: string) => string | undefined;
    /** The Sheet's accessible name, in the Consumer's words, which its grid carries on its root and its Keyboard Field
     * (ADR-0620); unless given, the grid's words for `gridLabelIds.grid`, through `commandLabel`. A blank name is
     * refused. */
    readonly ariaLabel?: string;
    /** Shows the Selection Summary under the Sheet, as Excel's status bar does (ADR-0130); shown unless `false`.
     * `onSelectionSummaryChanged` still hears it while hidden. */
    readonly showSelectionSummary?: boolean;
    /** The Selection Summary's figures, Excel's Average, Count and Sum unless given (ADR-0130). The Sheet holds the
     * choice made in the figures menu from then on, and tells it through `onSummaryFiguresChanged`; figures handed here
     * that differ from the ones given before replace it. */
    readonly summaryFigures?: readonly SummaryFigure[];
    /** Hears the figures the user chose in the figures menu, a right-click on the summary (ADR-0130). The Sheet already
     * shows them. */
    readonly onSummaryFiguresChanged?: (figures: readonly SummaryFigure[]) => void;
    /** Hears the Selection Summary as it now stands (ADR-0130), for an application that shows the figures elsewhere. */
    readonly onSelectionSummaryChanged?: (summary: SelectionSummary) => void;
    /**
     * Offers copy with headers in the Context Menu and by Ctrl+Shift+C, which copies the Values with the column letters
     * as the first row (ADR-0048, ADR-0005). Off unless `true`: a Sheet's column letters are addresses, not headers, and
     * Excel has no such command (ADR-0050 item 13), so the key is left to the page.
     */
    readonly allowCopyWithHeaders?: boolean;
    /**
     * Whether the user is offered Protect Sheet and Unprotect Sheet in a Sheet Tab's menu (ADR-0650 section 8). Off
     * unless `true`: an application hands over a Protected Sheet so that its user cannot change the Locked cells, and
     * a menu that took the protection off would undo that. The application itself always may, with `protectSheet`
     * and `unprotectSheet`.
     */
    readonly allowSheetProtection?: boolean;
    /**
     * Hears that one of Excel's formatting keys was pressed while an edit is open (ADR-0071): the key changed nothing,
     * and the Sheet's notice says why. In that state Excel formats the selected characters, and a Cell Format is per
     * cell. The key is still claimed, so the browser's own meaning does not run either: Ctrl+U opens no page source.
     */
    readonly onFormatKeyRefused?: (refusal: SheetRefusal) => void;
    /** The grid's density (ADR-0028); a Wrapper's, then `compact`, unless given. Column widths in characters follow it. */
    readonly density?: GridDensity;
    /**
     * A Wrapper's widths and Density (ADR-0030), as the grid takes them: the cells are painted in the Wrapper's font, so
     * the Sheet's columns are measured in its characters, and the Sheet decides what fits by them (ADR-0016, ADR-0071).
     */
    readonly presentationDefaults?: GridPresentationDefaults;
    /**
     * The font the Sheet's cells are painted in, any size and any family, as the grid takes it (ADR-0630): a part given
     * beats the Wrapper's family and the Density's size. The browser measures it once per document, and the Sheet's
     * columns are measured in its characters, so Excel's 8.43 characters of a column are 8.43 of this font's digits;
     * when a face of it loads, the columns are measured again. Its line, the size times 1.2, fits the row or is refused.
     */
    readonly font?: GridFont;
    /** Hears that a face of `font`'s family failed to load (ADR-0630 section 4): the cells stay in the face the browser
     * paints instead, measured. */
    readonly onFontProblem?: (problem: FontProblem) => void;
    /** The height of a row in pixels (ADR-0013). */
    readonly rowHeight?: number;
    /**
     * How many rows and columns every Sheet holds (ADR-0460): `{ rows: 10, columns: 10 }` draws `A1:J10` and nothing
     * past it, and `{ rows: 10 }` holds ten rows of Excel's 16,384 columns. Excel's 1,048,576 × 16,384 unless given.
     * Every move stops at the edge, and a paste, a fill or an insertion that would put an Entry past it is refused by
     * name, never cut; a spilled array that would pass it is `#SPILL!`. A Reference past it still reads the empty cell
     * it names, so a Formula means what it means in Excel. A document with an Entry past it is refused when it is
     * opened, and a smaller size handed in later that would leave one outside, or while a cell is being edited, is
     * refused, the Sheet keeping the size it had; a smaller size taken empties the undo stack, whose steps could put an
     * Entry back past it. The size is the screen's, not the document's: it is not saved.
     */
    readonly sheetSize?: SheetSizeOptions;
    /** The grid's width: pixels, or `stretch` to fill the element's box. */
    readonly viewportWidth?: ViewportSize;
    /** The grid's height: pixels, or `stretch` to fill the element's box. */
    readonly viewportHeight?: ViewportSize;
    /**
     * The functions the application has for the Sheet's Formulas (CONTEXT.md, Custom Function; ADR-0843), beside Excel's:
     * `=DESK.PV(B2, C2)`. Completion lists them and the argument hint names their arguments. The whole list each time: the
     * Formulas that call one added, changed or gone are recalculated, and one no longer declared is `#NAME?`. A function
     * is the same one while it is the same object, so declare them once, outside a render. They are code, never part of the
     * document, and stay declared through a document or a file opened. One that cannot be declared, for its name or its
     * arguments, is refused before anything changes.
     */
    readonly functions?: readonly CustomFunction[];
    /**
     * Hears what one of `functions` threw as a Formula called it, or that it answered what is no Value (ADR-0843): the
     * Formula's cell shows `#VALUE!`, which no `IFERROR` catches. Heard after the change that called it, the first failure
     * of each function alone. Without it, the page is told as of any
     * error nothing caught (`reportError`), which the console shows.
     */
    readonly onFunctionFailed?: (failure: CustomFunctionFailure) => void;
    /** Hears the Workbook as it stands after each operation: an edit, an undo, a redo, a width. */
    readonly onWorkbookChanged?: (document: WorkbookDocument) => void;
    /**
     * Hears a Sheet added, deleted, renamed, moved or copied — by a command, by the user, or by an undo or redo of
     * one — after `onWorkbookChanged`, with the Sheets' names before and after (ADR-0331 §6). Showing another Sheet
     * changes no Sheet, and is not heard; neither is a new document opened.
     */
    readonly onSheetsChanged?: (change: SheetsChange) => void;
    /**
     * Hears whether there is a step to undo and one to redo, each time either changes: as the operation that changed it
     * ends, before `onWorkbookChanged` hears its document, and when a document opened empties the undo stack (ADR-0048). This is
     * where an application greys out its own Undo and Redo, as `canUndo` and `canRedo` read the same at any time.
     */
    readonly onHistoryChanged?: (history: SheetHistoryState) => void;
    /**
     * Hears whether an edit is open, each time that changes: `true` when a cell or the Formula Bar is typed in, or
     * opened with F2 or a double click, `false` when the edit is committed, cancelled or discarded (ADR-0048). While
     * one is open the commands that change the Sheet are refused, so this is where an application greys out its own
     * buttons for them, as Excel greys out its ribbon.
     */
    readonly onEditingChanged?: (open: boolean) => void;
    /**
     * Hears each Linked Table column the Formula being edited reads, and the colour its References wear in the
     * editor (ADR-0057, ADR-0049): each column once, in order of first appearance, under the table's and the
     * column's names as the Consumer declared them. Told once whenever that list changes and never when it does
     * not, and with an empty list when the edit ends. A table or column not declared names nothing and is not
     * told. The Sheet does not know where, or whether, the table is on screen, and outlines none of it itself: the
     * Consumer hands each entry to the grid that shows the table as one of its `outlinedColumns`, the grid column
     * that shows `column` with the same `colour`, and only it can vouch that that grid shows the rows the Formula
     * reads.
     */
    readonly onLinkedColumnColoursChanged?: (columns: readonly LinkedColumnColour[]) => void;
    /**
     * The Pointing Scope this Sheet belongs to (ADR-0058), or none. While this Sheet holds the keyboard, has an edit
     * open and is in Point, its caret standing where a Reference can go or what Point wrote there still standing, the
     * grids registered in the Scope are pointed at: a press on a cell writes
     * `XLOOKUP("R-4471", Positions[Id], Positions[PV])`, reading the cell by its row's key, where Point writes, and a
     * press on a column header `Positions[PV]`, in the table's column names as this Sheet declares them. A further press, on a registered grid or on this Sheet, replaces what this Point
     * wrote. A press that stands for anything else writes nothing, and is told through `onPointingRefused`. When the
     * keyboard leaves this Sheet, no grid is pointed at, and the edit stands.
     *
     * After such a press F4 changes nothing, and the arrow keys point inside the grid pressed: ↑ and ↓ one row further
     * in its current order, ← and → to the next column its table has, rewriting what this Point wrote, and the grid
     * scrolls the cell into view. After a press on a column header, ↓ points at the column's first row, and ← and → at
     * the next column its table has, as a column; ↑ moves nothing. The Scope also outlines, in the grids registered
     * for their table, the Linked Table columns the Formula edited here reads, and dashes the cell or column a press
     * wrote for until Point over what it wrote ends.
     */
    readonly pointingScope?: PointingScope | undefined;
    /**
     * Hears that a press on a grid of `pointingScope`, or an arrow key after one, wrote nothing into the Formula being
     * edited, and why (ADR-0058): more than one cell or column, a Header Group, a column the table does not have, a
     * table declared without a key, a blank key, a row not yet arrived. A drag that reached another cell took back
     * what its press wrote. The Formula's text is as it was before the press or the key. The Sheet shows nothing of
     * it itself: show the refusal's `message` where the page tells its user things.
     */
    readonly onPointingRefused?: (refusal: PointingRefusal) => void;
    /** Hears the grid's Selection each time it changes, as ExGrid reports it (ADR-0011/0014): what a status line
     * counts. The formatting commands do not wait for it: they act on the Selection the grid holds when they run. */
    readonly onSelectionChanged?: (selection: GridSelection) => void;
    /**
     * A fixed Sheet Seed (ADR-0180): what `RAND()`, `RANDBETWEEN` and `RANDARRAY` draw from, with the Sheet, the cell, the call's
     * place in its Formula and the count of changes since the document was opened — for a sheet that must show the
     * same draws whenever it is opened, such as a simulation someone else reviews. The draws still change at each
     * change of the Workbook, and never on the clock. Unless given, the Sheet chooses a seed whenever it opens a
     * document, so a reopened sheet draws again, as Excel's reopened workbook does. An unsigned 64-bit integer; the
     * seed is not recorded in the document.
     */
    readonly seed?: bigint;
    /**
     * A fixed Sheet Day: what `TODAY()` answers whatever the clock says (ADR-0121), for a report that must show the same
     * day whenever it is opened. It goes before `timeZone`. Unless given, the day is the clock's in the zone, read again
     * at midnight there, and at least once an hour.
     */
    readonly today?: SheetDay | undefined;
    /**
     * The IANA time zone whose day `TODAY()` and whose time of day `NOW()` answer (ADR-0121, ADR-0124), such as head
     * office's for a site that keeps one business day for every user. The browser's zone unless given, as Excel takes the
     * day on the user's own device; one the browser does not know is refused by name. A fixed `today` goes before it for
     * `TODAY()`, not for `NOW()`, which moves on as each minute turns.
     */
    readonly timeZone?: string | undefined;
    /**
     * Who is writing (ADR-0776): the name, and the account where there is one, that a Comment posted here carries and a Note is
     * signed with. Unless given, the name is "Author" in the Sheet's language, since ExSheet knows no user. The Comments of this author are the
     * ones the user may change in the panel, a courtesy and not a lock: whoever holds the document can change any of it.
     */
    readonly commentAuthor?: CommentAuthor | undefined;
}

/** Whether there is a step to undo and one to redo, as `onHistoryChanged` hears it. */
export interface SheetHistoryState {
    /** Whether there is a step to undo. */
    readonly canUndo: boolean;
    /** Whether there is an undone step to redo. */
    readonly canRedo: boolean;
}

/** The Sheets' names before and after a change to the Sheets (ADR-0331 §6), in the Workbook's order. */
export interface SheetsChange {
    /** The names as they were. */
    readonly before: readonly string[];
    /** The names as they are now. */
    readonly after: readonly string[];
    /** The name of the Sheet shown after the change. */
    readonly shown: string;
}

/**
 * The Focus cell's Cell Format, as `SheetHandle.readFocusFormat` read it: a change is made from it away from the Sheet,
 * and set with `SheetHandle.setCellFormatFrom`, which knows what it was read against (ADR-0100).
 */
export interface FocusFormatReading {
    /** The Focus cell's Cell Format as it showed. */
    readonly format: CellFormat;
}

/**
 * The turn of work the Sheet runs in its Input Order, handed to that work (ADR-0240 section 6). A file opened or saved
 * through it is opened or saved at once, inside the turn, as `open` and `save` do in their own place: for a Framework
 * Adapter whose Consumer's handler runs in another runtime while the turn is held, as a Toolbar button's press holds
 * it, where `open` and `save` would wait for the turn they belong to. The inputs made meanwhile wait behind both. Once
 * the turn's work has ended, each throws.
 */
export interface SheetTurn {
    /** Opens a file at once, inside this turn, as `SheetHandle.open` does in its place. */
    open(read: (signal: AbortSignal) => PromiseLike<WorkbookDocument>): Promise<boolean>;
    /** Saves the Workbook at once, inside this turn, as `SheetHandle.save` does in its place. */
    save(write: (workbook: Workbook) => void | PromiseLike<void>): Promise<void>;
}

/** A cell a Board marks on its sheet (ADR-0890). */
export interface SheetCellMark {
    /** The Sheet's name. */
    readonly sheet: string;
    /** The cell's address, as `C3`. */
    readonly at: string;
    /** What is said of it. */
    readonly message: string;
}
