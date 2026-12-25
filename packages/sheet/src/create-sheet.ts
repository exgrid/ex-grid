// ExSheet drawn into an element (ADR-0370, section 1): one ExGrid as the Sheet's Consumer (ADR-0046), and the
// Sheet's notice beneath it, its live region. The Sheet holds and computes; the grid paints, selects, navigates and
// reports. Each intent the grid raises becomes one engine step on the one undo stack (ADR-0048), and each change
// the engine reports hands the grid a new instance for the rows it names and nothing else (ADR-0003).
//
// What is deliberately not wired: the grid's sort and filter, since a Sheet's rows are places (ADR-0046); the
// header click selects the column instead (ADR-0050 item 1), and the column menu is hidden, as Excel's Headings
// carry none (ADR-0050 item 12).

import {
    createGrid, formulaBarHeight, gridCellMetrics, GridPresentationDefaults, type CellTextMetrics, type GridTextOptions, gridChromeSlotNames, refusedCells, summaryFigureOrder, replacedCells, type CellPosition, type PasteRefusalReason, type GridChrome, type GridDirection,
    type GridClearIntent, type GridCopyAnswer, type GridCopyRequest, type GridColumn, type GridColumnWidthChange, type GridDensity, type GridEditIntent, type GridFindPattern, type GridHandle, type GridOptions, type GridRowHeightChange,
    type GridReplaceRequest, type GridReplaceResult, type GridFindRequest, type GridFindResult, type GridFindPanelSlotContext, type GridFindAllList, type FindOutcome, type FindPanelRefusedCell, type GridDeclaredKeyPress, findOutcomeText,
    type GridFillIntent, type GridOverwriteNotice, type GridPasteIntent, type GridRefusal, type GridSelection, type GridViewRead, type EditDiscardReason, type SelectionRange,
    type ViewportSize, type GridCommand, type GridContextMenuContext, type GridEditorReference, type ReferenceKeyColour, type GridPointArrow, type GridPointState, type EditorCompletion,
    type SelectionSummary, type SummaryFigure, builtInCommandLabel, reloadNoticeLabelIds, onGridFontLoaded, GridMetrics, type FontProblem, type GridFont,
    type GridCellButton, type GridCellButtonPress, type EditVerdict,
} from '@ex-grid/core';
import {
    BorderChange, BorderLine, CellAddress, checkCustomFunctions, CellFill, CellFormatChange, CellRange, ConditionalFormat, Culture, type DataValidation, Entry, NumberFormat, FormulaSyntaxError, IconSet, RepeatedKeyError, SheetEdit, SheetRefusedError, SheetSize, Value, whyNotADefinedName, Workbook,
    Sheet, SheetRefusal, WorkbookDocument, referenceText, type LinkedTable, type CellColour, type SheetDay, type CellFormat, type FillDirection, type HiddenPositions, type HorizontalAlignment, type SheetChange, type SheetDocument, type SheetRefusalReason, type WorkbookChange, type WorkbookStep,
    type FormatCondition, type ValidationChoice, type SortLevel, type SortOptions, type AutoFilterCriterion, type SheetAutoFilter, type CustomFunction, type CustomFunctionFailure,
    sameAnnotation, sameCommentAuthor, type AnnotatedCell, type CellAnnotation, type CellComment, type CellNote, type CommentAuthor, type CommentThread, type VerticalAlignment,
} from '@ex-grid/sheet-engine';
import { elementAt, unreachable } from './must';
import { browserTimeZone, checkTimeZone, dayOf, momentIn, sameDay, untilTheDayIsReadAgainMs, untilTheMinuteTurnsMs } from './sheet-moment';
import { exactNumberFor, isTooNarrowToShow, refusedIn, typedFor } from './sheet-clipboard';
import { sheetCopyAnswer, type SheetOwnCopy } from './sheet-copy';
import { appearanceLookup, charactersOfColumn, editorAppearanceLookup, heldLookup, indexOf, layoutLookup, SheetColumns, sheetCellPaint, unreadMessage, unreadState, type ColumnFit } from './sheet-columns';
import { SheetHistory, type SheetOperationStepped } from './sheet-history';
import { brokenTextsIn, pointsOf, sheetRowsOf } from './sheet-heights';
import { SheetRow, shownTextOf } from './sheet-row';
import { planSheetReplace, planWorkbookReplace, positionsOf, sheetCellMatches, sheetFindStep, sheetFindStepWorkbook, SheetWorkbookMatches } from './sheet-find';
import { sheetFindPanelSlot, type SheetFindWithin } from './sheet-find-panel';
import { SheetSource } from './sheet-source';
import { SheetPlaces } from './sheet-places';
import { absoluteText, nameOfRange, readNameBoxPlace, tableData, type NameBoxPlace } from './name-box-text';
import { SheetEdges } from './sheet-edges';
import { SheetWords, type SheetAnnotationRefusal, type SheetLabel, type SheetRulePreset, type SheetRulesChoice, type SheetRuleType, type SheetMergeChoice, type SheetSortChoice, type SheetTabCommand, type SheetToolbarBorder, type SheetToolbarCommand } from './sheet-words';
import { currentRegion, guessesHeader, sortTargetOf } from './sheet-sort';
import { SheetFilterPanel } from './sheet-filter-panel';
import { sheetFilterKeyOf, sheetFilterKeysDeclared } from './sheet-filter-keys';
import { SheetSortPanel, type SheetSortColumn } from './sheet-sort-panel';
import { barPicture } from './sheet-bar-sample';
import { iconSetGroups, iconSetPicture, SheetIcons } from './sheet-icons';
import { SheetRuleForm, SheetRulesManager } from './sheet-rule-panel';
import { SheetAlert } from './sheet-alert';
import { SheetListPanel } from './sheet-list-panel';
import { alertOf, alertSentence, inputMessageOf, SheetValidationDraft, validationsOver } from './sheet-validation';
import { SheetValidationPanel } from './sheet-validation-panel';
import { annotationCommands, annotationMessage, annotationStep, momentText, SheetMarks } from './sheet-annotations';
import { sheetAnnotationKeyOf, sheetAnnotationKeysDeclared, type SheetAnnotationKey } from './sheet-annotation-keys';
import { SheetNotePanel, SheetThreadPanel } from './sheet-annotation-panel';
import { rangesMeet, readyBars, readyScales, scaleCondition, SheetRuleDraft } from './sheet-rules';
import { SheetTabs } from './sheet-tabs';
import { stylesheetName, stylesheetStamp } from './shipped-stylesheet';
import { SheetToolbar, type SheetToolbarIcon, type SheetToolbarItem, type SheetToolbarPaint } from './sheet-toolbar';
import type { SheetToolbarContent, SheetToolbarItemSlot } from './sheet-toolbar-slot';
import { mountedSlot, type SheetFormatCellsSlot, type SheetFormatCellsSlotContext, type SheetTabAddSlot, type SheetTabSlot } from './sheet-chrome-slots';
import { SheetChoicesPanel, type SheetToolbarChoice } from './sheet-choices';
import { automaticColour, colourFromRgb, paintOf } from './cell-colour';
import {
    commaStyleCode, defaultCodeOf, recogniseNumberFormat,
} from './number-format-codes';
import { sheetTabKeys, sheetTabStepOf } from './sheet-tab-keys';
import { sheetFormatChangeFor, sheetFormatKeyOf, sheetFormatKeysDeclared, type SheetFormatKey } from './sheet-format-keys';
import { sheetContextCommands, sheetCommandWord, type SheetContextActions } from './sheet-context-commands';
import { sheetStructureEditFor, sheetStructureKeyOf, sheetStructureKeysDeclared, type SheetStructureKey } from './sheet-structure-keys';
import { sheetHidingKeyOf, sheetHidingKeysDeclared, type SheetHidingKey } from './sheet-hiding-keys';
import { SheetFonts } from './sheet-fonts';
import { LateFonts } from './sheet-late-fonts';
import { widensAsAHomeTabButtonDoes, widensAsAKeyDoes, widensAsFormatCellsOkDoes } from './sheet-widening';
import { FormatCellsDraft } from './format-cells-draft';
import { checkFontNames, fontSizeShown, offeredFontNames, sameFontName } from './font-choices';
import { formatCellsOffer, type FormatCellsTab, type NumberFormatCategory } from './format-cells-offer';
import { FormatCellsPanel } from './format-cells-panel';
import { linkedColumnsOf, sameLinkedColumns, sheetCompletion, sheetCycleReference, sheetMoveReference, sheetPointAt, sheetReferences, sheetReferenceTextOn } from './sheet-formula-aids';
import { PointingScope, type LinkedColumnColour, type PointingSheet } from './pointing-scope';
import type { PointingRefusal } from './pointing-refusal';
import { isImeKey } from './ime-key';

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

/** The Sheet's own slots, beside the grid's. */
const sheetSlotNames: readonly string[] = ['toolbarItem', 'formatCells', 'sheetTab', 'sheetTabAdd'];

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

// Whether `day` is a calendar day the engine takes as a Sheet Day (ADR-0121).
function isSheetDay(day: unknown): day is SheetDay {
    if (typeof day !== 'object' || day === null) return false;
    const { year, month, day: date }: { readonly year?: unknown; readonly month?: unknown; readonly day?: unknown } = day;
    if (typeof year !== 'number' || typeof month !== 'number' || typeof date !== 'number') return false;
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(date) || year < 1900 || year > 9999) return false;
    const read = new Date(Date.UTC(year, month - 1, date));
    return read.getUTCFullYear() === year && read.getUTCMonth() === month - 1 && read.getUTCDate() === date;
}

// Whether two lists name the same figures, in any order: the summary shows them in Excel's order whatever the order
// given (ADR-0130).
function sameFigures(a: readonly SummaryFigure[] | undefined, b: readonly SummaryFigure[] | undefined): boolean {
    if (a === b) return true;
    if (a === undefined || b === undefined) return false;
    const held = new Set(a);
    return held.size === new Set(b).size && b.every(figure => held.has(figure));
}

// Excel's key for the ribbon, which hides and shows the Sheet Toolbar (ADR-0100).
const toolbarToggleKey = 'Control+F1';

// The largest seed: a seed is an unsigned 64-bit integer, as the engine and C#'s ulong hold it (ADR-0180).
const maxSeed = (1n << 64n) - 1n;

// Whether `error` is the reason an aborted signal rejects with: the work ended cancelled (ADR-0240 section 12).
function cancelledBy(signal: AbortSignal, error: unknown): boolean {
    return signal.aborted && error === signal.reason;
}

// What a failure says, in the notice that says nothing opened.
function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

// A seed drawn from the browser's generator, as the C# Sheet draws one from Random.Shared (ADR-0180).
function chooseSeed(): bigint {
    return elementAt(crypto.getRandomValues(new BigUint64Array(1)), 0);
}

/** Draws a Sheet into `element`, which it owns from now on. */
export function createSheet(element: HTMLElement, options: SheetOptions = {}): SheetHandle {
    const view = new SheetView(element, options);
    return Object.freeze({
        get workbook() { return view.workbook; },
        get canUndo() { return view.canUndo; },
        get canRedo() { return view.canRedo; },
        get isEditing() { return view.isEditing; },
        update: (next: SheetOptions) => { view.update(next); },
        do: (sheetOrEdit: string | SheetEdit, edit?: SheetEdit) => { view.do(sheetOrEdit, edit); },
        protectSheet: (sheet?: string) => view.protectSheet(sheet),
        unprotectSheet: (sheet?: string) => view.unprotectSheet(sheet),
        freezePanes: (rows: number, columns: number, sheet?: string) => view.freezePanes(rows, columns, sheet),
        hideRows: (start: number, count: number, sheet?: string) => view.hideByCode(true, true, start, count, sheet),
        unhideRows: (start: number, count: number, sheet?: string) => view.hideByCode(true, false, start, count, sheet),
        hideColumns: (start: number, count: number, sheet?: string) => view.hideByCode(false, true, start, count, sheet),
        unhideColumns: (start: number, count: number, sheet?: string) => view.hideByCode(false, false, start, count, sheet),
        setTabColour: (colour: string | undefined, sheet?: string) => view.setTabColourByCode(colour, sheet),
        hideSheet: (sheet: string) => view.hideSheetByCode(sheet, true),
        unhideSheet: (sheet: string) => view.hideSheetByCode(sheet, false),
        setAutoFilter: (range: CellRange | undefined, sheet?: string) => view.setAutoFilterByCode(range, sheet),
        clearAutoFilter: (sheet?: string) => view.setAutoFilterByCode(undefined, sheet),
        filterColumn: (column: number, criterion: AutoFilterCriterion | undefined, sheet?: string) => view.filterColumnByCode(column, criterion, sheet),
        reapplyAutoFilter: (sheet?: string) => view.reapplyAutoFilterByCode(sheet),
        setCellFormat: (change: CellFormatChange) => view.setCellFormat(change),
        setCellFormatFromFocus: (changeOf: (focus: CellFormat) => CellFormatChange) => view.setCellFormatFromFocus(changeOf),
        readFocusFormat: () => view.readFocusFormat(),
        setCellFormatFrom: (reading: FocusFormatReading, change: CellFormatChange) => view.setCellFormatFrom(reading, change),
        openFormatCells: () => view.openFormatCells(),
        cellFormatAt: (sheetOrAddress: string | CellAddress, address?: CellAddress) => view.cellFormatAt(sheetOrAddress, address),
        undo: () => view.undo(),
        redo: () => view.redo(),
        declareLinkedTable: (name: string, columns: readonly string[], key?: string | readonly string[]) => { view.declareLinkedTable(name, columns, key); },
        pushLinkedTable: (name: string, rows: Iterable<readonly (Value | undefined)[]>) => { view.pushLinkedTable(name, rows); },
        recalculateFunctions: (...names: readonly string[]) => { view.recalculateFunctions(names); },
        fitColumns: () => { view.fitColumns(); },
        revise: (document: WorkbookDocument) => view.revise(document),
        get cellsMoved() { return view.cellsMoved; },
        markCells: (marks: readonly SheetCellMark[]) => { view.markCells(marks); },
        showCell: (sheet: string, at: string) => view.showCell(sheet, at),
        open: (read: (signal: AbortSignal) => PromiseLike<WorkbookDocument>) => view.open(read),
        save: (write: (workbook: Workbook) => void | PromiseLike<void>) => view.save(write),
        focus: () => { view.focus(); },
        holdSettled: () => view.holdSettled(),
        inOrder: (handling: (turn: SheetTurn) => void | PromiseLike<void>) => view.inOrder(handling),
        tell: (sentence: string) => { view.tellFromAdapter(sentence); },
        destroy: () => { view.destroy(); },
    });
}

/** The functions the options declare: none where they name none, which takes away those declared before. */
function functionsOf(options: SheetOptions): readonly CustomFunction[] {
    return options.functions === undefined ? [] : options.functions;
}

/** What a choice of a Toolbar Item's list is besides its label and what it does. */
interface ChoiceParts {
    readonly swatch?: CellColour;
    readonly strip?: readonly CellColour[];
    readonly picture?: (doc: Document) => Element;
    readonly heading?: string;
    readonly selected?: boolean;
    readonly disabledReason?: string;
    readonly opensPopover?: boolean;
}

class SheetView {
    readonly #element: HTMLElement;
    readonly #gridElement: HTMLElement;
    // ExSheet's stylesheet's notice (ADR-0123, ERR-11), last in the root, as the Razor component drew it: shown by a stylesheet of another version,
    // hidden by its own, with no script. The Sheet's grid draws ExGrid's, and the Chrome's beside it.
    readonly #stylesheetNotice: HTMLElement;
    readonly #toolbar: SheetToolbar;
    readonly #tabs: SheetTabs;
    readonly #notice: HTMLElement;
    readonly #history = new SheetHistory();
    // The undo stack as `onHistoryChanged` was last raised with: empty, as the Sheet is made.
    #historyRaised: SheetHistoryState = Object.freeze({ canUndo: false, canRedo: false });
    #options: SheetOptions;
    #words: SheetWords;
    #unreadMessage: ReturnType<typeof unreadMessage>;
    #marksUnread = false;
    #marksHanded: { readonly board: CellMarks | undefined; readonly why: CellMarks['cellMessage']; readonly marks: CellMarks } | undefined;
    #workbook: Workbook;
    #document: SheetDocument | WorkbookDocument | undefined;
    readonly #source: SheetSource;
    // The Name Box's label for the Focus: the Sheet's address of the cell the grid shows there (ADR-0731 section 3).
    // While the Selection is exactly the place a Defined Name stands for, that name (ADR-0832), as Excel's shows. Another
    // function once the names change, so the grid asks it again.
    #nameBoxLabel = this.#nameBoxLabelNow();
    #nameBoxLabelNow(): (focus: CellPosition, range?: SelectionRange) => string {
        return (focus, range) => {
            const nameOf = (covered: CellRange): string | undefined => nameOfRange(this.#workbook, this.#source.sheet, covered);
            const named = range === undefined ? undefined : nameOf(this.#namedBy(range)) ?? nameOf(this.#rangeOf(range));
            return named === undefined ? this.#source.places.address(focus).toString() : named;
        };
    }
    // The names the label was made over: the Workbook's list is another once any of them changes.
    #namesLabelled: Workbook['heldNames'] | undefined;
    // The Sheet's range a grid rectangle covers, through the rows and columns the grid shows (ADR-0731 section 3).
    readonly #rangeOf = (range: SelectionRange): CellRange => this.#source.places.range(range);
    // What a name given to a Selection stands for: one Merged Cell selected is its first cell, which holds its Entry
    // (ADR-0877 section 6), and every other range is itself.
    #namedBy(range: SelectionRange): CellRange {
        const covered = this.#rangeOf(range);
        const merged = this.#source.sheet.mergedCells.at(covered.first);
        return merged?.contains(covered.last) === true ? new CellRange(merged.first) : covered;
    }
    #columns: SheetColumns;
    // The Cell Metrics the columns are measured with: compared with the next, so a face that loads measures them again
    // only where its widths moved.
    #columnMetrics: CellTextMetrics;
    // What a Font's typeface and size are painted as (ADR-0875): made again when the Sheet's own font or widths are others.
    #fonts: SheetFonts;
    // Stops hearing the faces of the Sheet's font, while it has one (ADR-0630 section 4).
    #fontWatch: (() => void) | undefined;
    // What was widened before a face it is painted in had loaded, judged again once it has (ADR-0875 section 3).
    readonly #lateFonts: LateFonts;
    #reading = 0;
    #appearance: ReturnType<typeof appearanceLookup>;
    // The icons of the Sheet's Icon Sets, named in its words (ADR-0772).
    #icons: SheetIcons;
    // The marks of its cells with a Note or a Comment Thread, told in its words (ADR-0776).
    #annotationMarks: SheetMarks;
    // The cells a Board marks (ADR-0890), and none, which asks no cell.
    #marks: CellMarks | undefined;
    #editorAppearance: ReturnType<typeof editorAppearanceLookup>;
    // Where each cell's text stands (ADR-0873), by the metrics the columns are sized by.
    #layout: ReturnType<typeof layoutLookup>;
    #held: { readonly hidden: HiddenPositions; readonly filter: SheetAutoFilter | undefined; readonly of: ReturnType<typeof heldLookup> } | undefined;
    #grid: GridHandle<SheetRow> | undefined;
    // Whether the notice stands through the move that completes the gesture that told it (a commit's Enter).
    #noticeOutlivesMove = false;
    // The Selection the grid last reported, and whether an edit is open there.
    #selection: GridSelection | undefined;
    #editing = false;
    #linkedColumnsTold: readonly LinkedColumnColour[] = [];
    // The figures chosen in the summary's menu, which stand until the Consumer hands other figures (ADR-0130).
    #summaryChoice: readonly SummaryFigure[] | undefined;
    // The Pointing Scope this Sheet joined (ADR-0058), where the grid last said its edit stands with respect to Point,
    // whether DOM focus is inside the Sheet as the browser last said, and whether the Scope last heard it points.
    #joinedScope: PointingScope | undefined;
    #pointState: GridPointState = 'none';
    #holdsKeyboard = false;
    #scopeHeardPoints = false;
    // The copy last put on the clipboard, whose Entries a paste of exactly it carries (ADR-0048), and the sentence a
    // copy of the Sheet's own was last refused with (ADR-0049).
    #ownCopy: SheetOwnCopy | undefined;
    #copyRefusal: string | undefined;
    // Format Cells while it stands in the grid's popover, and the Sheet, the Selection and the ranges it was opened
    // over; and the tab it last showed, which the next opening shows again (ADR-0071). The grid closing the popover
    // itself, by Escape or a press elsewhere, tells the Sheet nothing: the record stands, its frame gone, until the
    // next opening or move drops it, and nothing reads it as open meanwhile, as only the frame's OK sets anything.
    #formatCells: {
        readonly panel: FormatCellsPanel | SlottedFormatCells; readonly draft: FormatCellsDraft; readonly sheet: Sheet; readonly selection: GridSelection;
        readonly ranges: readonly CellRange[];
    } | undefined;
    #formatCellsTab: FormatCellsTab = 'number';
    // What each colour control's face sets: the colour chosen last from its list, red for the Font and yellow for the
    // Fill until one is, as Excel's start (ADR-0100). Taking the colour away is not kept.
    #faceFontColour: CellColour = colourFromRgb(0xFF0000);
    #faceFill: CellColour = colourFromRgb(0xFFFF00);
    // The Borders preset the face sets: the one chosen last, Bottom Border until one is.
    #faceBorder: SheetToolbarBorder = 'bottom';
    // The panes the grid was given last (ADR-0730).
    #panesGiven: { readonly rows: number; readonly columns: number } = { rows: 0, columns: 0 };
    // The Selection a toolbar list a Chrome draws stands over: one moved from it ends the list.
    #chromeListsOver: GridSelection | undefined;
    // What each Focus format reading was read against: the Sheet shown and the Selection (ADR-0100).
    readonly #readings = new WeakMap<FocusFormatReading, { readonly sheet: Sheet; readonly selection: GridSelection }>();
    // The grid's slots made from the chrome last given.
    #gridChromeOf: { readonly given: SheetChrome | undefined; readonly made: GridChrome<SheetRow> } | undefined;
    // A Toolbar Item's list while it stands in the grid's popover frame, and the Selection it was opened over.
    #choices: { readonly panel: SheetChoicesPanel; readonly selection: GridSelection; readonly keyTipRow: number | undefined } | undefined;
    // The Sort dialog while it stands in the grid's popover frame, the Sheet and the Selection it was opened over (ADR-0732).
    // The rule dialog or the Rules Manager while it stands (ADR-0770 section 5), over the Sheet and the Selection it was opened over.
    #rulesDialog: { readonly panel: SheetDialogPanel; readonly selection: GridSelection } | undefined;
    // A Note's or a thread's panel while it stands (ADR-0776 section 4), and the Selection it was opened over. An operation under it does not
    // end it, as it ends the dialogs: what is typed there is somebody's words, and it says so where its cell is another by then.
    #annotationPanel: { readonly panel: SheetNotePanel | SheetThreadPanel; readonly selection: GridSelection } | undefined;
    // A cell's list of allowed values where one stands (ADR-0773 section 4), and the Selection it was opened over.
    #validationList: { readonly panel: SheetListPanel; readonly selection: GridSelection } | undefined;
    // The question an Error Alert asks, while an entry waits behind it (ADR-0773 section 3).
    #alert: SheetAlert | undefined;
    // The Sheets whose invalid data is circled (ADR-0773 section 5): the component's own state, recorded nowhere.
    readonly #circled = new WeakSet<Sheet>();
    // The marks and messages the grid was last handed, by what they are read from: new functions as any of it changes.
    #validationMarks: {
        readonly validations: readonly DataValidation[]; readonly annotations: readonly AnnotatedCell[]; readonly reading: number | undefined; readonly words: SheetWords;
        readonly zone: string | undefined; readonly marks: CellMarks | undefined; readonly options: ValidationOptions;
    } | undefined;
    // Counts the changes under circled data: each may move what a cell breaks.
    #circleReading = 0;
    #sortDialog: { readonly panel: SheetSortPanel; readonly sheet: Sheet; readonly selection: GridSelection } | undefined;
    // A column's AutoFilter popover where one stands (ADR-0733 section 4).
    #filterPopover: { readonly panel: SheetFilterPanel; readonly sheet: Sheet } | undefined;
    // The header cells' buttons the grid was last handed, by the Sheet, its AutoFilter and the words they were made with:
    // a new function only when one of those changes, as ADR-0734 asks of a Cell Button's declaration.
    #buttons: {
        readonly sheet: Sheet; readonly filter: SheetAutoFilter | undefined; readonly validations: readonly DataValidation[]; readonly words: SheetWords;
        readonly of: (row: SheetRow, column: GridColumn<SheetRow>) => GridCellButton | undefined;
    } | undefined;
    // The Alt key went down alone where the toolbar's keys are heard, and its release has not been heard: the release
    // starts the KeyTips, unless another key went down first, a chord, which is not a KeyTip.
    #altAlone = false;
    // The category the Number Format menu shows, read once for each Number Format and culture the Focus cell has.
    // The typefaces the Toolbar's Font menu lists, until the next change to the Workbook or to the option.
    #fontNames: { readonly workbook: Workbook; readonly given: readonly string[] | undefined; readonly names: readonly string[] } | undefined;
    #shownCategory: { readonly format: NumberFormat; readonly culture: Culture; readonly category: NumberFormatCategory } | undefined;
    // A resize of several whole columns, reported a column at a time: its first step, and the columns still to
    // come, which join that step on the undo stack (FN-12c, ADR-0048).
    #resizing: { readonly first: WorkbookStep; readonly pending: Set<number> } | undefined;
    // Where Ctrl+arrow stops on the Sheet shown: its filled cells, indexed on the first Ctrl+arrow and kept in step
    // with every change after (ADR-0050, item 2).
    #edges: SheetEdges | undefined;
    #destroyed = false;
    // Each Sheet's view as it was left: its Selection and scroll offsets, given back when its tab is selected
    // again (ADR-0331 §1). A Sheet not yet shown has none, and opens on A1.
    #views = new WeakMap<Sheet, GridViewRead>();
    // The style properties the Sheet set on its element (#frame), each with the value the Consumer had given it.
    readonly #framed = new Map<string, { readonly value: string; readonly priority: string }>();
    // The documents this Sheet handed out: one handed back as `document`, as a controlled component's state comes
    // back, is the Sheet's own state, and is not opened again over its undo stack.
    readonly #raised = new WeakSet<object>();
    // The seed chosen when the document was opened, which draws while no `seed` is given (ADR-0180).
    #chosenSeed: bigint;
    // Whether the Workbook shown was opened from a file since the Consumer last handed a document (ADR-0330 §10).
    #fileOpened = false;
    // The Sheets' names as the Consumer last heard them, so a change says what it was taken from (ADR-0331 §6): at
    // open, the document's own.
    #sheetNames: readonly string[] = [];
    // The day read again at midnight in the zone, and NOW moved on as the minute turns (ADR-0121, ADR-0124).
    #dayTimer: ReturnType<typeof setTimeout> | undefined;
    #minuteTimer: ReturnType<typeof setTimeout> | undefined;
    // Whether what the Custom Functions threw is about to be told (ADR-0843).
    #tellingFailures = false;
    // The browser's zone, read once, as the C# Sheet is told it once at attach (ADR-0122).
    readonly #browserZone = browserTimeZone();

    constructor(element: HTMLElement, options: SheetOptions) {
        this.#element = element;
        this.#lateFonts = new LateFonts(element, () => { this.#faceLoaded(); });
        this.#options = SheetView.#checked(options);
        this.#words = new SheetWords({ japanese: this.#options.japanese, label: this.#options.label });
        this.#unreadMessage = unreadMessage(this.#words);
        this.#commandLabel = SheetView.#commandLabelOf(this.#words, this.#options.commandLabel);
        this.#document = this.#options.document;
        this.#chosenSeed = chooseSeed();
        this.#workbook = this.#open(this.#options);
        this.#source = new SheetSource(this.#workbook.shown, () => this.#words, () => this.#fonts, this.#findStepOf);
        this.#columnMetrics = SheetView.#metricsOf(this.#options, element.ownerDocument);
        this.#fonts = SheetView.#fontsOf(this.#options, element.ownerDocument);
        this.#columns = new SheetColumns(this.#columnMetrics, this.#judge);
        this.#columns.read(this.#workbook.shown);
        this.#icons = new SheetIcons(this.#words);
        this.#annotationMarks = new SheetMarks(this.#words);
        this.#appearance = this.#appearanceFor(this.#reading);
        this.#editorAppearance = editorAppearanceLookup(this.#fonts);
        this.#layout = layoutLookup(this.#columnMetrics, this.#hiddenColumns);
        // Everything a refusal could come from is asked before the element is touched, so a refused Sheet leaves it as
        // it was.
        const gridOptions = this.#gridOptions();

        element.classList.add('ex-sheet');
        element.setAttribute('data-ex-input-root', '');
        this.#stylesheetNotice = document.createElement('div');
        this.#stylesheetNotice.setAttribute('data-ex-notice', 'stylesheet');
        this.#stylesheetNotice.setAttribute('data-ex-stylesheet', stylesheetName);
        this.#stylesheetNotice.setAttribute('data-ex-stamp', stylesheetStamp);
        this.#stylesheetNotice.style.display = 'none';
        this.#wordStylesheetNotice();
        this.#gridElement = document.createElement('div');
        this.#notice = document.createElement('div');
        this.#notice.className = 'ex-sheet-notice';
        this.#notice.setAttribute('role', 'status');
        this.#tabs = new SheetTabs(document, {
            pressed: this.#onTabPressed, added: this.#onTabAdded, listKey: this.#onTabListKey,
            renameAsked: sheet => { this.#beginRename(sheet, false); },
            renameInput: text => {
                if (text === this.#renameText) return;
                this.#renameText = text;
                this.#tabs.markRenameRefused(false);
            },
            renameKey: key => {
                if (key === 'Enter') this.#commitRename(this.#renameFromTab ? 'tab' : 'grid');
                else this.#endRename(this.#renameFromTab ? 'tab' : 'grid');
            },
            renameLeft: session => {
                if (session !== this.#renameSession || this.#tabs.renaming === undefined) return;
                if (!this.#commitRename('nowhere')) this.#endRename('nowhere');
            },
            menuAsked: sheet => { this.#openTabMenu(sheet, false); },
            menuKey: this.#onTabMenuKey,
            menuCommand: command => { this.#tabCommand(command); },
            menuLeft: session => {
                if (session !== this.#menuSession || this.#menuSheet === undefined) return;
                this.#menuSheet = undefined;
                this.#tabs.closeMenu();
            },
            dropped: (sheet, target) => { this.#moveByDrag(sheet, target); },
        });
        this.#toolbar = new SheetToolbar(document, {
            giveBack: () => { this.#grid?.focus(); },
            // A choice of a list the Chrome draws, made as the built-in list's is.
            chosen: choice => {
                if (this.#editing) this.#tell(this.#words.toolbarWhileEditing);
                else choice.choose();
                this.#paintToolbar();
            },
            opening: () => { this.#chromeListsOver = this.#grid?.readView().selection; },
        });
        element.replaceChildren(this.#gridElement, this.#notice, this.#stylesheetNotice);
        element.addEventListener('focusout', this.#onSheetFocusOut);
        element.addEventListener('pointerdown', this.#forgetAlt, { capture: true });
        element.addEventListener('wheel', this.#forgetAlt, { capture: true, passive: true });
        element.addEventListener('focusin', this.#onKeyboardIn);
        element.addEventListener('focusout', this.#onKeyboardOut);
        this.#holdsKeyboard = element.contains(element.ownerDocument.activeElement);
        this.#grid = createGrid(this.#gridElement, gridOptions);
        // Heard once the grid hears it, so the grid has read the face again when the columns are measured again.
        this.#watchFont();
        // Excel's keys for the Sheet Tabs, heard on the Sheet before its grid hears them, wherever in it the keyboard
        // is, so the browser does not move among its own tabs (ADR-0331 §4). Listened to once the grid is, so a key the
        // grid holds behind a commit or an opening is heard here in its turn, not before it (ADR-0240).
        element.addEventListener('keydown', this.#onSheetKey, { capture: true });
        element.addEventListener('keyup', this.#onSheetKeyUp, { capture: true });
        this.#bindPointingScope();
        this.#paintFrame();
        this.#armTheDay();
        this.#armTheMinute();
        this.#tellFunctionFailures();
    }

    get workbook(): Workbook { return this.#workbook; }

    get canUndo(): boolean { return this.#history.canUndo; }

    get canRedo(): boolean { return this.#history.canRedo; }

    get isEditing(): boolean { return this.#editing; }

    update(options: SheetOptions): void {
        this.#alive();
        const next = SheetView.#checked(options);
        // A height too short for the bands is refused before anything changes, so the Sheet keeps the options it had.
        this.#gridHeight(next);
        // A font whose line does not fit the row is refused before anything changes too (ADR-0630). Measured again only
        // where the widths are others: defaults made again with the same widths change nothing.
        const metrics = SheetView.#metricsOf(next, this.#element.ownerDocument);
        // Judged by the culture the Sheet holds, so a locale naming that culture again changes nothing; with a document,
        // the document's culture is the one, as the option says.
        // A file opened since is a document of its own, whose culture the file's opening declared (ADR-0330 §10).
        if (next.document === undefined && this.#document === undefined && !this.#fileOpened
            && Culture.of(next.locale ?? navigator.language) !== this.#source.sheet.culture) {
            throw new Error("A Sheet's culture is recorded in its document, so it is not changed on a live Sheet: Entries typed would not be read again (ADR-0048).");
        }
        // Another Sheet Size gives every Sheet of the Workbook held the new edge, refused before anything changes when it
        // would leave an Entry outside (ADR-0460). A document opened in this update opens at the size it names.
        const size = sheetSizeOf(next);
        const reopening = next.document !== this.#document && !(next.document !== undefined && this.#raised.has(next.document));
        const before = this.#workbook.size;
        const shrinks = size.rows < before.rows || size.columns < before.columns;
        // An edit open may stand on a cell past a smaller edge, so a smaller size waits for it, as a command does.
        if (!reopening && shrinks) this.#refuseWhileEditing();
        const resized = reopening || size.equals(before) ? undefined : this.#workbook.resize(size);
        const fontsBefore = this.#fonts;
        this.#readFonts(next);
        if (!metrics.equals(this.#columnMetrics)) {
            this.#columnMetrics = metrics;
            this.#layout = layoutLookup(metrics, this.#hiddenColumns);
            this.#columns = new SheetColumns(metrics, this.#judge);
            this.#columns.read(this.#source.sheet);
        }
        const wordsMoved = next.label !== this.#options.label || next.japanese !== this.#options.japanese;
        if (wordsMoved) {
            this.#words = new SheetWords({ japanese: next.japanese, label: next.label });
            this.#icons = new SheetIcons(this.#words);
            this.#annotationMarks = new SheetMarks(this.#words);
            // A cell's icon and its mark are told in the Sheet's words, so every painted row is read again where one may stand.
            const { conditionalFormats, annotations } = this.#source.sheet;
            if (annotations.length > 0 || conditionalFormats.some(({ condition }) => condition.kind === 'iconSet')) this.#appearance = this.#appearanceFor(++this.#reading);
            this.#unreadMessage = unreadMessage(this.#words);
        }
        if (wordsMoved || next.commandLabel !== this.#options.commandLabel) {
            this.#commandLabel = SheetView.#commandLabelOf(this.#words, next.commandLabel);
            this.#wordStylesheetNotice();
        }
        const seedBefore = this.#options.seed;
        const previous = this.#options;
        this.#options = next;
        // The family heard is resolved from the Density and the Wrapper's defaults too (ADR-0630 section 1); defaults made
        // again in a new object, as a framework's render may, leave the listener standing.
        if (next.font?.sizePx !== previous.font?.sizePx || next.font?.family !== previous.font?.family || next.density !== previous.density
            || next.presentationDefaults?.density !== previous.presentationDefaults?.density
            || next.presentationDefaults?.fontFamily !== previous.presentationDefaults?.fontFamily) {
            this.#watchFont();
        }
        // Other figures handed over replace the choice made in the menu; the same figures again leave it standing.
        if (!sameFigures(next.summaryFigures, previous.summaryFigures)) this.#summaryChoice = undefined;
        // A document this Sheet raised, handed back, is its own state: nothing is opened again.
        if (next.document !== undefined && this.#raised.has(next.document)) this.#document = next.document;
        if (next.document !== this.#document) {
            this.#document = next.document;
            this.#chosenSeed = chooseSeed();
            this.#replaceWorkbook(this.#open(next), false);
            return;
        }
        if (resized !== undefined) {
            // A step undone or redone after a smaller size could put an Entry back past its edge, so the undo stack
            // goes with the larger size, as it goes with a document opened.
            if (shrinks) {
                this.#history.clear();
                this.#raiseHistory();
            }
            // The rows and columns are drawn again to the new edge, from A1: a view kept from before may lie past it.
            this.#views = new WeakMap();
            this.#showSheet(this.#workbook.shown);
            this.#changed([resized], false, false);
        }
        // A new seed, or none, which goes back to the one chosen at opening, draws again at the same count of changes:
        // no change of the Sheet's, so neither the document nor the notice hears it.
        if (next.seed !== seedBefore) this.#changed([this.#workbook.setSeed(next.seed ?? this.#chosenSeed)], false, false);
        // The same functions again change nothing: each is the one it was while it is the same object (ADR-0843).
        if (next.functions !== previous.functions) this.#changed([this.#workbook.setCustomFunctions(functionsOf(next))], false, false);
        // A new fixed day or zone sets the day at once, and NOW reads the new zone.
        if (!sameDay(next.today, previous.today) || next.timeZone !== previous.timeZone) {
            this.#changed([this.#workbook.setToday(this.#resolveDay(next)), this.#workbook.recalculateVolatile()], false, false);
            this.#armTheDay();
            this.#armTheMinute();
        }
        this.#grid?.update(this.#gridOptions());
        // The faces to wait for are the font's given now.
        if (this.#fonts !== fontsBefore) {
            this.#lateFonts.stop();
            this.#faceLoaded();
        }
        // A summary declined over a refused cell says why in the words that stand.
        if (wordsMoved) this.#grid?.refreshSummary();
        this.#bindPointingScope();
        this.#paintFrame();
    }

    do(sheetOrEdit: string | SheetEdit, edit?: SheetEdit): void {
        this.#alive();
        if (typeof sheetOrEdit !== 'string') {
            this.#refuseUnnamedSheet();
            this.#refuseWhileEditing();
            this.#perform(sheetOrEdit);
            return;
        }
        if (edit === undefined) throw new TypeError('A command that names its Sheet names its edit too.');
        const target = this.#named(sheetOrEdit);
        this.#refuseWhileEditing();
        this.#perform(edit, undefined, undefined, target);
    }

    protectSheet(sheet?: string): boolean {
        return this.#protectionByConsumer(sheet, true);
    }

    unprotectSheet(sheet?: string): boolean {
        return this.#protectionByConsumer(sheet, false);
    }

    #protectionByConsumer(sheet: string | undefined, on: boolean): boolean {
        this.#alive();
        if (sheet !== undefined && typeof sheet !== 'string') throw new TypeError('A Sheet is named by its name.');
        if (sheet === undefined) this.#refuseUnnamedSheet();
        const target = sheet === undefined ? this.#source.sheet : this.#named(sheet);
        this.#refuseWhileEditing();
        return this.#setProtection(target, on);
    }

    // Protection switched on `sheet` (ADR-0650 section 2): no step, and the undo stack is emptied. On the Sheet shown,
    // its columns are read again, since those that hold a Locked cell ask the row only while it is protected, and
    // Format Cells and a Toolbar Item's list, which would set a format, end. The tab takes or loses its mark, and
    // the document is raised. Answers whether anything changed.
    #setProtection(sheet: Sheet, on: boolean): boolean {
        const switched = on ? this.#workbook.protect(sheet.name) : this.#workbook.unprotect(sheet.name);
        if (!switched) return false;
        this.#resizing = undefined;
        this.#history.clear();
        if (sheet === this.#source.sheet) {
            this.#endFormatCells();
            this.#endChoices();
            this.#columns.read(sheet);
            this.#grid?.update(this.#gridOptions());
        }
        this.#paintFrame();
        this.#raiseDocument();
        return true;
    }

    freezePanes(rows: number, columns: number, sheet?: string): boolean {
        this.#alive();
        if (sheet !== undefined && typeof sheet !== 'string') throw new TypeError('A Sheet is named by its name.');
        if (sheet === undefined) this.#refuseUnnamedSheet();
        const target = sheet === undefined ? this.#source.sheet : this.#named(sheet);
        this.#refuseWhileEditing();
        return this.#freeze(target, rows, columns);
    }

    setTabColourByCode(colour: string | undefined, sheet?: string): boolean {
        this.#alive();
        if (sheet !== undefined && typeof sheet !== 'string') throw new TypeError('A Sheet is named by its name.');
        if (colour !== undefined && typeof colour !== 'string') throw new TypeError('A tab colour is #RRGGBB, or undefined for none.');
        if (sheet === undefined) this.#refuseUnnamedSheet();
        const target = sheet === undefined ? this.#source.sheet : this.#named(sheet);
        this.#refuseWhileEditing();
        return this.#colourTab(target, colour);
    }

    hideSheetByCode(sheet: string, hide: boolean): boolean {
        this.#alive();
        if (typeof sheet !== 'string') throw new TypeError('A Sheet is named by its name.');
        const target = this.#named(sheet);
        this.#refuseWhileEditing();
        return hide ? this.#hideSheet(target) : this.#unhideSheet(target);
    }

    hideByCode(rows: boolean, hide: boolean, start: number, count: number, sheet?: string): boolean {
        this.#alive();
        if (sheet !== undefined && typeof sheet !== 'string') throw new TypeError('A Sheet is named by its name.');
        if (sheet === undefined) this.#refuseUnnamedSheet();
        const target = sheet === undefined ? this.#source.sheet : this.#named(sheet);
        this.#refuseWhileEditing();
        return this.#hide(target, rows, hide, [{ first: start, count }]);
    }

    setAutoFilterByCode(range: CellRange | undefined, sheet?: string): boolean {
        const target = this.#namedForCode(sheet);
        return this.#filterSheet(target, () => this.#workbook.setAutoFilter(target.name, range));
    }

    filterColumnByCode(column: number, criterion: AutoFilterCriterion | undefined, sheet?: string): boolean {
        const target = this.#namedForCode(sheet);
        return this.#filterSheet(target, () => this.#workbook.filterColumn(target.name, column, criterion));
    }

    reapplyAutoFilterByCode(sheet?: string): boolean {
        const target = this.#namedForCode(sheet);
        return this.#filterSheet(target, () => this.#workbook.reapplyAutoFilter(target.name));
    }

    // The Sheet a Consumer command names, or with no name the only one; refused while an edit is open.
    #namedForCode(sheet: string | undefined): Sheet {
        this.#alive();
        if (sheet !== undefined && typeof sheet !== 'string') throw new TypeError('A Sheet is named by its name.');
        if (sheet === undefined) this.#refuseUnnamedSheet();
        const target = sheet === undefined ? this.#source.sheet : this.#named(sheet);
        this.#refuseWhileEditing();
        return target;
    }

    // ---- The AutoFilter (ADR-0733) ----------------------------------------------------------------------------

    // Filter on the toolbar, or Ctrl+Shift+L (ADR-0733 section 4): off where the Sheet shown has an AutoFilter, every
    // criterion with it; else on over the Selection's range where it is more than one cell, or the current region round the
    // Focus, the first row its header.
    #toggleAutoFilterByUser(): void {
        const sheet = this.#source.sheet;
        if (sheet.autoFilter !== undefined) {
            this.#filterByUser(sheet, () => this.#workbook.setAutoFilter(sheet.name, undefined));
            return;
        }
        const selection = this.#grid?.readView().selection;
        if (selection === undefined || selection.isEmpty) return;
        const only = selection.ranges[0];
        if (only === undefined || selection.ranges.length > 1) {
            this.#tell(this.#words.filterNothing);
            return;
        }
        const range = this.#rangeOf(only);
        const focus = selection.focus === undefined ? range.first : this.#source.places.address(selection.focus);
        const one = range.rowCount === 1 && range.columnCount === 1;
        const target = one || range.isWholeColumns || range.isWholeRows
            ? currentRegion(sheet, new CellRange(focus, focus), this.#workbook.size.lastCell) : range;
        if (target === undefined || target.rowCount < 2 || target.isWholeColumns || target.isWholeRows) {
            this.#tell(this.#words.filterNothing);
            return;
        }
        this.#filterByUser(sheet, () => this.#workbook.setAutoFilter(sheet.name, target));
    }

    // The Filter item's list (ADR-0733 sections 3 and 4), as Excel's Sort & Filter menu holds them: Filter turns the
    // AutoFilter on or off; Clear takes every criterion away, the AutoFilter staying; Reapply filters the rows again by the
    // criteria it holds. Clear and Reapply are unavailable where the Sheet shown has no AutoFilter, Clear where it holds no
    // criterion.
    #filterChoices(): SheetToolbarChoice[] {
        const sheet = this.#source.sheet;
        const filter = sheet.autoFilter;
        const words = this.#words;
        const none = filter === undefined ? words.filterChoiceUnavailable : undefined;
        const nothingToClear = filter === undefined ? none : filter.filters ? undefined : words.filterChoiceNothingToClear;
        return [
            this.#choice(words.filterChoice('filter'), () => { this.#toggleAutoFilterByUser(); }, { selected: filter !== undefined }),
            this.#choice(words.filterChoice('clear'), () => {
                if (filter !== undefined) this.#filterByUser(sheet, () => this.#workbook.setAutoFilter(sheet.name, filter.range));
            }, nothingToClear === undefined ? {} : { disabledReason: nothingToClear }),
            this.#choice(words.filterChoice('reapply'), () => {
                if (filter !== undefined) this.#filterByUser(sheet, () => this.#workbook.reapplyAutoFilter(sheet.name));
            }, none === undefined ? {} : { disabledReason: none }),
        ];
    }

    // A filter the user asks for: refused while an edit is open and on a Protected Sheet, the notice saying why; then
    // Excel's status while a criterion filters, "3 of 6 records found".
    #filterByUser(sheet: Sheet, act: () => WorkbookChange): void {
        if (this.#editing) {
            this.#tell(this.#words.filterWhileEditing);
            return;
        }
        if (sheet.isProtected) {
            this.#tell(this.#words.filterProtected(sheet.name));
            return;
        }
        this.#filterSheet(sheet, act);
        const filter = sheet.autoFilter;
        if (filter?.filters !== true) return;
        const first = filter.headerRow + 1;
        const last = filter.range.last.row;
        const all = last - first + 1;
        const left = sheet.filteredRows.hiddenBefore(last + 1) - sheet.filteredRows.hiddenBefore(first);
        // The status stands until the next gesture, past the Selection the grid reports as the rows it shows move.
        this.#tell(this.#words.filterRecords(all - left, all), { outlivesMove: true });
    }

    // The AutoFilter of `sheet` set, a criterion set or the rows filtered again (ADR-0733 sections 1 and 3): no step, and
    // the undo stack stays as it is. Where the rows filtered changed on the Sheet shown, the grid is shown the new mapping
    // as hiding shows it; where only the AutoFilter changed, its buttons are drawn again. The document is raised. Answers
    // whether anything changed.
    #filterSheet(sheet: Sheet, act: () => WorkbookChange): boolean {
        const filterBefore = sheet.autoFilter;
        const rowsBefore = sheet.filteredRows;
        const shown = sheet === this.#source.sheet;
        const view = shown ? this.#grid?.readView() : undefined;
        const places = this.#source.places;
        const change = act();
        const filter = sheet.autoFilter;
        const sameFilter = filter === undefined ? filterBefore === undefined : filter.equals(filterBefore);
        const sameRows = sheet.filteredRows.equals(rowsBefore);
        if (sameFilter && sameRows) return false;
        if (!shown) {
            if (!sameRows) this.#views.delete(sheet);
            this.#changed([change]);
            return true;
        }
        this.#endFilterPopover();
        if (sameRows) {
            this.#grid?.update(this.#gridOptions());
            this.#changed([change]);
            return true;
        }
        this.#dropWorkbookFindAll();
        this.#endFormatCells();
        this.#endChoices();
        this.#clearNotice();
        this.#resizing = undefined;
        this.#edges = undefined;
        this.#columns.read(sheet);
        this.#source.show(sheet);
        const grid = this.#grid;
        if (grid !== undefined && view !== undefined) {
            const version = this.#source.snapshot().rowSequenceVersion;
            grid.showViewWith(view, version);
            const placed = mappedSelection(view.selection, places, this.#source.places);
            grid.placeSelection(placed.ranges, placed.focus, version);
        }
        grid?.update(this.#gridOptions());
        grid?.refreshSummary();
        this.#paintFrame();
        this.#changed([change]);
        return true;
    }

    // The cells' buttons. Each cell of the AutoFilter's header row on the Sheet shown carries one (ADR-0733 section 4, ADR-0734),
    // named by its column's header, with Excel's funnel where its column filters; any other cell whose Data Validation is a
    // list with its drop-down carries one beside it while it is the Focus (ADR-0773 section 4, ADR-0774).
    #cellButtons(): (row: SheetRow, column: GridColumn<SheetRow>) => GridCellButton | undefined {
        const sheet = this.#source.sheet;
        const { autoFilter: filter, dataValidations: validations } = sheet;
        const words = this.#words;
        const held = this.#buttons;
        if (held?.sheet === sheet && held.filter === filter && held.validations === validations && held.words === words) return held.of;
        const list: GridCellButton = Object.freeze({ label: words.validation('list'), atFocus: true });
        const of = (row: SheetRow, column: GridColumn<SheetRow>): GridCellButton | undefined => {
            if (row.sheet !== sheet) return undefined;
            const at = indexOf(column);
            if (filter !== undefined && isFilterHeader(filter, row.index, at)) {
                return { label: words.filterButton(headerName(sheet, filter.headerRow, at)), filtered: filter.criteria.has(at) };
            }
            return validations.length > 0 && hasDropDown(sheet.dataValidationAt(addressOf(row, column))) ? list : undefined;
        };
        this.#buttons = { sheet, filter, validations, words, of };
        return of;
    }

    readonly #hiddenColumns = (): HiddenPositions => this.#source.sheet.hiddenColumns;

    // Which cells hold something, for the texts that run over those that do not (ADR-0874): the same function while the
    // Sheet hides the same columns and its header cells carry the same buttons.
    #heldCells(): ReturnType<typeof heldLookup> {
        const { hiddenColumns, autoFilter } = this.#source.sheet;
        const held = this.#held;
        if (held !== undefined && held.filter === autoFilter && held.hidden.equals(hiddenColumns)) return held.of;
        const of = heldLookup(hiddenColumns, autoFilter);
        this.#held = { hidden: hiddenColumns, filter: autoFilter, of };
        return of;
    }

    // A cell's button pressed, by the pointer or Alt+Down (ADR-0734): a header cell's column's popover opens under it, or the
    // cell's list of allowed values.
    readonly #onCellButtonPress = (press: GridCellButtonPress<SheetRow>): void => {
        const sheet = this.#source.sheet;
        const filter = sheet.autoFilter;
        const column = CellAddress.tryParseColumn(press.column);
        if (column === undefined || press.row.sheet !== sheet) return;
        if (filter === undefined || !isFilterHeader(filter, press.row.index, column)) {
            this.#openValidationList(press, sheet, new CellAddress(press.row.index, column));
            return;
        }
        if (this.#editing) {
            this.#tell(this.#words.filterWhileEditing);
            return;
        }
        const words = this.#words;
        const listed = this.#workbook.autoFilterValues(sheet.name, column);
        let numeric = false;
        for (let row = filter.headerRow + 1; row <= filter.range.last.row; row++) {
            const value = sheet.getValue(new CellAddress(row, column));
            if (value === undefined) continue;
            numeric = value.kind === 'number';
            break;
        }
        const close = (): void => {
            if (this.#filterPopover?.panel !== panel) return;
            this.#endFilterPopover();
        };
        const panel: SheetFilterPanel = new SheetFilterPanel(this.#element.ownerDocument, words, {
            name: headerName(sheet, filter.headerRow, column), values: listed.values, blanks: listed.blanks,
            criterion: filter.criteria.get(column), numeric,
        }, {
            sort: descending => {
                close();
                // Sort A to Z over the AutoFilter's range, its header kept, the rows it leaves out in their places (ADR-0732).
                const refused = this.#sortRange(sheet, filter.range, [{ column, descending }], { header: true });
                if (refused !== undefined) this.#tell(refused);
            },
            clear: () => {
                close();
                this.#filterByUser(sheet, () => this.#workbook.filterColumn(sheet.name, column, undefined));
            },
            ok: criterion => {
                if (this.#editing) return words.filterWhileEditing;
                if (sheet.isProtected) return words.filterProtected(sheet.name);
                close();
                this.#filterByUser(sheet, () => this.#workbook.filterColumn(sheet.name, column, criterion));
                return undefined;
            },
            cancel: close,
        });
        this.#endFormatCells();
        this.#endChoices();
        this.#endSortDialog();
        this.#clearNotice();
        if (!press.openPopover(() => panel.element, words.filterPanel('title'), () => {
            if (this.#filterPopover?.panel === panel) this.#filterPopover = undefined;
        })) return;
        this.#filterPopover = { panel, sheet };
        panel.takeKeyboard();
    };

    // Ends a column's AutoFilter popover where it stands: the grid's popover closes and gives the keyboard back.
    #endFilterPopover(): void {
        const standing = this.#filterPopover;
        if (standing === undefined) return;
        this.#filterPopover = undefined;
        if (this.#gridElement.contains(standing.panel.element)) this.#grid?.closePopover();
    }

    // Whether the Selection is one range that holds the grid's `range`.
    #selectionHolds(range: SelectionRange): boolean {
        const selection = this.#grid?.readView().selection;
        if (selection?.ranges.length !== 1) return false;
        const [only] = selection.ranges;
        return only !== undefined && only.topRow <= range.topRow && only.leftColumn <= range.leftColumn
            && range.topRow + range.rowCount <= only.topRow + only.rowCount
            && range.leftColumn + range.columnCount <= only.leftColumn + only.columnCount;
    }

    // Whether `range` spans a row its Sheet's AutoFilter leaves out.
    #spansFiltered(range: CellRange): boolean {
        return this.#source.sheet.filteredRows.hasAny(range.first.row, range.last.row);
    }

    // The runs of `range`'s rows a write over it reaches: the rows shown where it spans rows the AutoFilter leaves out, and
    // otherwise the whole of it, the rows hidden by hand included (ADR-0733 section 5, ADR-0731 section 4).
    #writtenRunsOf(range: CellRange): readonly CellRange[] {
        if (!this.#spansFiltered(range)) return [range];
        return this.#source.places.hiddenRows.shownRowsOf(range);
    }

    // Those runs where each cell of `range` takes the same: a Merged Cell a part of which is shown holds its Entry in its first
    // cell, whose row may be left out, so that cell is written too (ADR-0877 section 6).
    #filledRunsOf(range: CellRange): readonly CellRange[] {
        const runs = this.#writtenRunsOf(range);
        const { places, sheet } = this.#source;
        const firsts = sheet.mergedCells.touching(range).map(({ first }) => first)
            .filter(first => range.contains(first) && !runs.some(run => run.contains(first)) && places.position(first) !== undefined);
        return [...runs, ...firsts.map(first => new CellRange(first))];
    }

    // The user's Hide or Unhide over the Sheet's `ranges`, from the Context Menu or a key (ADR-0731 section 5): refused
    // while an edit is open, over a Protected Sheet, and where it would hide every row or column, the notice saying why.
    #hideByUser(rows: boolean, hide: boolean, ranges: readonly CellRange[]): void {
        if (this.#editing) {
            this.#tell(this.#words.hidingWhileEditing);
            return;
        }
        if (this.#refusedByProtection()) return;
        const sheet = this.#source.sheet;
        const runs = mergedRuns(ranges.map(range => (rows
            ? { first: range.first.row, count: range.rowCount } : { first: range.first.column, count: range.columnCount })));
        if (hide) {
            const hidden = rows ? sheet.hiddenRows : sheet.hiddenColumns;
            const shown = rows ? this.#source.places.rowCount : this.#source.places.columnCount;
            const hiding = runs.reduce((sum, run) => sum + run.count - (hidden.hiddenBefore(run.first + run.count) - hidden.hiddenBefore(run.first)), 0);
            if (hiding >= shown) {
                this.#tell(this.#words.hideEvery(rows));
                return;
            }
        }
        this.#hide(sheet, rows, hide, runs);
    }

    // A hiding key over the Selection (ADR-0731 section 5): the rows or the columns every range spans.
    #hidingKey(kind: SheetHidingKey): void {
        if (this.#editing) {
            this.#tell(this.#words.hidingWhileEditing);
            return;
        }
        const selection = this.#grid?.readView().selection;
        if (selection === undefined || selection.isEmpty) return;
        this.#hideByUser(kind !== 'hideColumns', kind !== 'unhideRows', selection.ranges.map(range => this.#source.places.span(range)));
    }

    // Rows or columns of `sheet` hidden or shown, run by run (ADR-0731 sections 1 and 3): no step, and the undo stack
    // stays as it is. On the Sheet shown the grid is shown the new mapping under a new Row Sequence Version, scrolled
    // where it was, and the Selection is mapped through it; another Sheet's view, read under the mapping it had, is
    // dropped, so it opens on A1. The document is raised. Answers whether anything changed.
    #hide(sheet: Sheet, rows: boolean, hide: boolean, runs: readonly { readonly first: number; readonly count: number }[]): boolean {
        const before = rows ? sheet.hiddenRows : sheet.hiddenColumns;
        const shown = sheet === this.#source.sheet;
        const view = shown ? this.#grid?.readView() : undefined;
        const places = this.#source.places;
        const changes = runs.map(({ first, count }) => {
            if (rows) return hide ? this.#workbook.hideRows(sheet.name, first, count) : this.#workbook.unhideRows(sheet.name, first, count);
            return hide ? this.#workbook.hideColumns(sheet.name, first, count) : this.#workbook.unhideColumns(sheet.name, first, count);
        });
        if ((rows ? sheet.hiddenRows : sheet.hiddenColumns).equals(before)) return false;
        if (!shown) {
            this.#views.delete(sheet);
            this.#changed(changes);
            return true;
        }
        this.#dropWorkbookFindAll();
        this.#endFormatCells();
        this.#endChoices();
        this.#clearNotice();
        this.#resizing = undefined;
        this.#edges = undefined;
        this.#columns.read(sheet);
        this.#source.show(sheet);
        const grid = this.#grid;
        if (grid !== undefined && view !== undefined) {
            const version = this.#source.snapshot().rowSequenceVersion;
            grid.showViewWith(view, version);
            const placed = mappedSelection(view.selection, places, this.#source.places);
            grid.placeSelection(placed.ranges, placed.focus, version);
        }
        grid?.update(this.#gridOptions());
        grid?.refreshSummary();
        this.#paintFrame();
        this.#raiseDocument();
        return true;
    }

    // Frozen Panes set on `sheet` (ADR-0730 sections 1 and 3): no step, and the undo stack stays as it is. On the Sheet
    // shown the grid takes them at once, unless the Consumer's counts fix them; the toolbar's menu says Unfreeze Panes
    // or Freeze Panes, and the document is raised. Answers whether anything changed.
    #freeze(sheet: Sheet, rows: number, columns: number): boolean {
        if (!this.#workbook.freezePanes(sheet.name, rows, columns)) return false;
        if (sheet === this.#source.sheet) {
            // Frozen at another row, the rows pinned are others: a list or a resize under way ends with them.
            this.#endChoices();
            this.#grid?.update(this.#gridOptions());
        }
        this.#paintFrame();
        this.#raiseDocument();
        return true;
    }

    // A tab's colour set on `sheet` (ADR-0735 sections 1 and 2): no step, and the undo stack stays as it is. The tabs are
    // drawn again and the document is raised. Answers whether anything changed.
    #colourTab(sheet: Sheet, colour: string | undefined): boolean {
        if (!this.#workbook.setTabColour(sheet.name, colour)) return false;
        this.#paintFrame();
        this.#raiseDocument();
        return true;
    }

    // `sheet` hidden (ADR-0735 section 3): no step. Where it was shown, the Workbook shows the Sheet near it, and so does the
    // grid. A tab gesture on it ends. Answers whether anything changed; the only Sheet shown is refused by the engine.
    #hideSheet(sheet: Sheet): boolean {
        if (!this.#workbook.hideSheet(sheet.name)) return false;
        if (this.#tabs.renaming === sheet) this.#endRename('nowhere');
        if (this.#menuSheet === sheet) this.#closeTabMenu('grid');
        if (sheet === this.#source.sheet) this.#showSheet(this.#workbook.shown);
        else this.#paintFrame();
        this.#raiseDocument();
        return true;
    }

    // `sheet` shown again (ADR-0735 section 3): no step; its tab is drawn in its place.
    #unhideSheet(sheet: Sheet): boolean {
        if (!this.#workbook.showSheet(sheet.name)) return false;
        this.#paintFrame();
        this.#raiseDocument();
        return true;
    }

    // The Sheets whose tabs are drawn, in tab order: every Sheet but those hidden (ADR-0735 section 4).
    get #shownSheets(): readonly Sheet[] {
        return this.#workbook.sheets.filter(sheet => !sheet.isHidden);
    }

    // The panes the grid is given (ADR-0730 section 3): the Consumer's, where it gives either count, an axis not given at
    // 0; else the Sheet shown's Frozen Panes.
    #panes(): { readonly rows: number; readonly columns: number } {
        const { pinnedRowCount, pinnedColumnCount } = this.#options;
        if (this.#panesFixed) return { rows: pinnedRowCount ?? 0, columns: pinnedColumnCount ?? 0 }; // oxlint-disable-line ex-grid/no-stand-in-default -- an axis the Consumer leaves out of its panes pins nothing (ADR-0730 section 3)
        // Frozen Panes are counted in the Sheet's rows and columns; the grid pins those of them it shows (ADR-0731 section 6).
        const { sheet, places } = this.#source;
        return { rows: places.shownRowsOf(sheet.frozenRows), columns: places.shownColumnsOf(sheet.frozenColumns) };
    }

    // Whether the Consumer's counts fix the panes (ADR-0730 section 3).
    get #panesFixed(): boolean {
        return this.#options.pinnedRowCount !== undefined || this.#options.pinnedColumnCount !== undefined;
    }

    // An engine's refusal as the Sheet says it: a Locked cell and a Protected Sheet in the Sheet's own words, which
    // have a Japanese, and every other in the engine's (ADR-0650 sections 3 and 4).
    #refusalWords(refusal: SheetRefusal, sheet: Sheet = this.#source.sheet): string {
        if (refusal.reason === 'cellLocked' && refusal.cell !== undefined) return this.#words.cellLocked(refusal.cell, sheet.name);
        if (refusal.reason === 'sheetProtected') return this.#words.sheetProtected(sheet.name);
        if (refusal.reason === 'sortRangeEmpty') return this.#words.sortNothing;
        if (refusal.reason === 'sortCutsArray') return this.#words.sortCutsArray;
        if (refusal.reason === 'tableKeepsRows') return this.#words.tableKeepsRows;
        if (refusal.reason === 'sortMovesUnread' && refusal.cell !== undefined) return this.#words.sortMovesUnread(refusal.cell);
        return this.#words.refused(refusal);
    }

    // A change to formats asked for by the user on a Protected Sheet: nothing opens and nothing is set, and the notice
    // says why (ADR-0650 section 9). Whether it was refused.
    #refusedByProtection(): boolean {
        const sheet = this.#source.sheet;
        if (!sheet.isProtected) return false;
        this.#tell(this.#words.sheetProtected(sheet.name));
        return true;
    }

    setCellFormat(change: CellFormatChange): boolean {
        this.#alive();
        if (change.isEmpty) throw new RangeError('The change sets no part of a Cell Format.');
        this.#refuseWhileEditing();
        // The Selection as the grid holds it now, which a Selection notice still on its way may not have said yet.
        const selection = this.#grid?.readView().selection;
        if (selection === undefined || selection.isEmpty) return false;
        const cells = selection.ranges.map(this.#rangeOf);
        this.#perform(SheetEdit.setCellFormat(cells, change), undefined, widensAsAKeyDoes(change) ? cells : undefined);
        return true;
    }

    setCellFormatFromFocus(changeOf: (focus: CellFormat) => CellFormatChange): boolean {
        if (typeof changeOf !== 'function') throw new TypeError('setCellFormatFromFocus takes the change as a function of the Focus cell\'s Cell Format.');
        this.#alive();
        this.#refuseWhileEditing();
        return this.#formatFromFocus(changeOf, widensAsAHomeTabButtonDoes);
    }

    readFocusFormat(): FocusFormatReading | undefined {
        this.#alive();
        // Read for a change, which an open edit refuses: refused here, before the change is made from it.
        this.#refuseWhileEditing();
        // The Selection as the grid holds it now, which a Selection notice still on its way may not have said yet.
        const selection = this.#grid?.readView().selection;
        const focus = selection?.focus;
        if (selection === undefined || focus === undefined) return undefined;
        const sheet = this.#source.sheet;
        const reading: FocusFormatReading = Object.freeze({ format: sheet.getCellFormat(this.#source.places.address(focus)) });
        this.#readings.set(reading, { sheet, selection });
        return reading;
    }

    setCellFormatFrom(reading: FocusFormatReading, change: CellFormatChange): boolean {
        this.#alive();
        const against = this.#readings.get(reading);
        if (against === undefined) throw new TypeError('setCellFormatFrom takes a reading this Sheet\'s readFocusFormat made, once.');
        // A reading is taken by its set, whatever comes of it: set again, it would be a change made from a state the
        // user may have left and come back to.
        this.#readings.delete(reading);
        if (change.isEmpty) throw new RangeError('The change sets no part of a Cell Format.');
        this.#refuseWhileEditing();
        // What the change was made from, which must still stand: set on another Selection, or over a format that has
        // changed since, it would be a plausible change to cells, or in a direction, it was not made for (ADR-0100).
        // Cells moved under a Selection that stands, their Focus format unchanged, take the change a call made now would
        // make.
        const selection = this.#grid?.readView().selection;
        const focus = selection?.focus;
        if (selection === undefined || focus === undefined || this.#source.sheet !== against.sheet || !selection.equals(against.selection)) {
            this.#refuseAndTell('selectionMoved', this.#words.selectionMoved);
        }
        if (!against.sheet.getCellFormat(this.#source.places.address(focus)).equals(reading.format)) {
            this.#refuseAndTell('focusFormatChanged', this.#words.focusFormatChanged);
        }
        const cells = selection.ranges.map(this.#rangeOf);
        this.#perform(SheetEdit.setCellFormat(cells, change), undefined, widensAsAHomeTabButtonDoes(change) ? cells : undefined);
        return true;
    }

    // A refusal of a change made away from the Sheet, said in the notice too: the user moved what it was made from, and
    // sees it come to nothing.
    #refuseAndTell(reason: SheetRefusalReason, sentence: string): never {
        // The move it names may be heard after it, and that Selection notice must not take the sentence away.
        this.#tell(sentence, { outlivesMove: true });
        throw new SheetRefusedError(new SheetRefusal(reason, sentence));
    }

    openFormatCells(): boolean {
        this.#alive();
        this.#refuseWhileEditing();
        this.#openFormatCells();
        return this.#formatCells !== undefined;
    }

    cellFormatAt(sheetOrAddress: string | CellAddress, address?: CellAddress): CellFormat {
        this.#alive();
        if (typeof sheetOrAddress !== 'string') {
            this.#refuseUnnamedSheet();
            return this.#source.sheet.getCellFormat(sheetOrAddress);
        }
        if (address === undefined) throw new TypeError('A read that names its Sheet names its cell too.');
        return this.#named(sheetOrAddress).getCellFormat(address);
    }

    #named(sheet: string): Sheet {
        const found = this.#workbook.find(sheet);
        if (found === undefined) throw new RangeError(`No Sheet of the Workbook is named '${sheet}'.`);
        return found;
    }

    // A command or an address that names no Sheet, refused while the Workbook holds several: taken against the Sheet
    // shown, its outcome would depend on whether a press on a tab came before it (ADR-0331 §6).
    #refuseUnnamedSheet(): void {
        const count = this.#workbook.sheets.length;
        if (count > 1) throw new SheetRefusedError(new SheetRefusal('sheetNotNamed', this.#words.sheetNotNamed(count)));
    }

    undo(): boolean {
        this.#alive();
        this.#refuseWhileEditing();
        const stepped = this.#history.undo();
        if (stepped === undefined) {
            this.#tell(this.#words.nothingToUndo);
            return false;
        }
        this.#stepped(stepped);
        return true;
    }

    redo(): boolean {
        this.#alive();
        this.#refuseWhileEditing();
        const stepped = this.#history.redo();
        if (stepped === undefined) {
            this.#tell(this.#words.nothingToRedo);
            return false;
        }
        this.#stepped(stepped);
        return true;
    }

    declareLinkedTable(name: string, columns: readonly string[], key: string | readonly string[] = []): void {
        this.#alive();
        // The engine counts a declaration that declares or replaces a table, and no other: only such a one is
        // recorded in the document, so only it raises one.
        const before = this.#workbook.changes;
        const change = this.#workbook.declareLinkedTable(name, columns, key);
        const declared = before !== this.#workbook.changes;
        this.#changed([change], declared, false);
        if (declared) {
            this.#referencesIn = this.#referencesOnSheetShown();
            this.#grid?.update(this.#gridOptions());
        }
    }

    pushLinkedTable(name: string, rows: Iterable<readonly (Value | undefined)[]>): void {
        this.#alive();
        let change: WorkbookChange;
        try {
            change = this.#workbook.pushLinkedTable(name, rows);
        } catch (error) {
            if (!(error instanceof RepeatedKeyError)) throw error;
            // The table went back to waiting: its readers show #GETTING_DATA, on every Sheet, and then the Consumer
            // hears why (ADR-0049). The refusal names what it changed on the Workbook's first Sheet; another Sheet shown
            // has every row of its Window read again, as the C# Sheet's are.
            const first = this.#source.sheet === this.#workbook.sheets[0];
            this.#sheetChanged(first ? [error.change] : [], false);
            if (!first) {
                this.#source.renewWindow();
                this.#grid?.refreshSummary();
            }
            this.#paintToolbar();
            throw error;
        }
        this.#changed([change], false, false);
    }

    recalculateFunctions(names: readonly string[]): void {
        this.#alive();
        this.#changed([this.#workbook.recalculateFunctions(names)], false, false);
    }

    fitColumns(): void {
        this.#alive();
        for (const sheet of this.#workbook.sheets) {
            if (sheet.isProtected) continue;
            const { widths, fonts } = this.#columns.fittedTo(sheet, this.#fonts);
            this.#lateFonts.fitted(fonts, this.#workbook.normalFont, this.#fonts);
            for (const [column, characters] of widths) {
                const change = sheet.setAutomaticColumnWidth(CellRange.wholeColumns(column, column), characters);
                if (sheet === this.#source.sheet) this.#sheetChanged([change], false);
            }
        }
    }

    markCells(marks: readonly SheetCellMark[]): void {
        this.#alive();
        // The key is the Sheet as a Workbook tells it apart, and the cell; read by the row the grid paints.
        const messages = new Map(marks.map(({ sheet, at, message }) => [`${at}!${sheet.toUpperCase()}`, message]));
        const of = (row: SheetRow, column: GridColumn<SheetRow>): string | undefined => messages.get(`${row.placeAt(indexOf(column)).toString()}!${this.#source.sheet.name.toUpperCase()}`);
        this.#marks = messages.size === 0 ? undefined : { cellState: (row, column) => (of(row, column) === undefined ? 'normal' : 'modified'), cellMessage: of };
        this.#grid?.update(this.#gridOptions());
    }

    showCell(name: string, at: string): boolean {
        this.#alive();
        const sheet = this.#workbook.find(name);
        if (this.#editing || sheet === undefined || sheet.isHidden) return false;
        if (sheet !== this.#source.sheet) {
            this.#showSheet(sheet);
            this.#raiseDocument();
        }
        return this.#select(new CellRange(CellAddress.parse(at)));
    }

    get cellsMoved(): boolean {
        return this.#history.cellsMoved;
    }

    revise(document: WorkbookDocument): boolean {
        this.#alive();
        if (this.#editing) return false;
        const from = this.#source.sheet;
        const steps = this.#workbook.revise(document);
        if (steps === undefined) return false;
        this.#resizing = undefined;
        if (steps.length > 0) this.#history.record(steps, from);
        this.#changed(steps.map(step => step.change), false);
        // A Linked Table declared or panes frozen change what the grid is given, and are no step.
        this.#referencesIn = this.#referencesOnSheetShown();
        this.#grid?.update(this.#gridOptions());
        this.#paintFrame();
        this.#raiseDocument();
        return true;
    }

    // A step taken under an open editor would change the cells, or the Sheet, it commits to: refused, as the C#
    // Sheet's is (ADR-0048).
    #refuseWhileEditing(): void {
        if (this.#editing) throw new SheetRefusedError(new SheetRefusal('editIsOpen', this.#words.editIsOpen));
    }

    // ---- Opening and saving a file in the Input Order (ADR-0330 §10) -----------------------------------------
    //
    // The Consumer chooses the file and delivers the written one (ADR-0330 §2): the Sheet references no file format, and
    // takes a Workbook Document still being read, or lends the Workbook to a writer, each at its own place in the order.

    // Async, so a Sheet destroyed is a rejection, as every refusal of an opening is.
    async open(read: (signal: AbortSignal) => PromiseLike<WorkbookDocument>): Promise<boolean> {
        this.#alive();
        const grid = this.#grid;
        if (grid === undefined) throw new Error('This Sheet was destroyed.');
        return await this.#openIn(read, (opening, tooLate) => grid.cancellableInOrder(opening, tooLate));
    }

    // Opens in the place `place` puts the opening: the Sheet's order, or a turn under way (ADR-0240 section 6).
    async #openIn(read: (signal: AbortSignal) => PromiseLike<WorkbookDocument>,
        place: (opening: (signal: AbortSignal) => Promise<void>, tooLate: (landed: boolean) => void) => Promise<boolean>): Promise<boolean> {
        if (typeof read !== 'function') throw new TypeError('open takes the read as a function of an AbortSignal (ADR-0330 §10).');
        // What a handler of the Consumer's throws once the file has landed is that handler's, held until the opening has
        // ended as landed: it never reads as a cancel, nor as a failure of the opening.
        let afterLanding: { readonly error: unknown } | undefined;
        const opening = async (signal: AbortSignal): Promise<void> => {
            await this.#opening(read, signal);
            try {
                this.#raiseDocument();
            // oxlint-disable-next-line ex-grid/no-catch -- held, and rethrown once the opening has ended as landed
            } catch (error) {
                afterLanding = { error };
            }
        };
        const landed = await place(opening, this.#openingCameTooLate);
        if (afterLanding !== undefined) throw afterLanding.error;
        return landed;
    }

    // An Escape that came too late, said in its own turn.
    readonly #openingCameTooLate = (landed: boolean): void => {
        if (this.#destroyed) return;
        this.#tell(landed ? this.#words.openingAlreadyLanded : this.#words.openingNothingToCancel, { outlivesMove: true });
    };

    // The opening, in its turn: refused while an edit is open; else said, read, and landed, or left as it was and thrown.
    async #opening(read: (signal: AbortSignal) => PromiseLike<WorkbookDocument>, signal: AbortSignal): Promise<void> {
        // The grid runs it, so the Sheet still stands here. An Escape that came while the opening waited for its turn has cancelled it already: it ends cancelled, whatever
        // its turn finds.
        if (signal.aborted) {
            this.#tell(this.#words.openingCancelled, { outlivesMove: true });
            throw signal.reason;
        }
        this.#refuseFileWhileEditing(this.#words.openWhileEditing);
        this.#tell(this.#words.opening, { outlivesMove: true });
        let document: unknown;
        try {
            document = await read(signal);
            if (!(document instanceof WorkbookDocument)) throw new TypeError('The read answered no Workbook Document (ADR-0330 §10).');
            // The point past which an Escape finds the file opened.
            signal.throwIfAborted();
        } catch (error) {
            if (!this.#destroyed) {
                this.#tell(cancelledBy(signal, error) ? this.#words.openingCancelled : this.#words.openingRefused(messageOf(error)), { outlivesMove: true });
            }
            throw error;
        }
        // The Sheet still stands here: destroying it destroys the grid, which aborts the signal looked at above.
        let opened: Workbook;
        // A seed of its own, as a new document gets one, and the names the Consumer has heard, which a change to the
        // Sheets is said against once it lands (ADR-0180, ADR-0331 §6).
        const seed = chooseSeed();
        const heard = this.#sheetNames;
        try {
            // Read before anything is replaced: a document the engine refuses leaves the Workbook as it was.
            opened = this.#open(this.#options, document, seed);
        } catch (error) {
            this.#sheetNames = heard;
            this.#tell(this.#words.openingRefused(messageOf(error)), { outlivesMove: true });
            throw error;
        }
        this.#sheetNames = heard;
        this.#chosenSeed = seed;
        // The inputs held behind the opening are taken after it, on the Workbook opened.
        this.#replaceWorkbook(opened, true);
        this.#tell(this.#words.opened, { outlivesMove: true });
    }

    // Whether the undo stack holds a step to undo and one to redo, raised when either moved since it was last raised.
    #raiseHistory(): void {
        const { canUndo, canRedo } = this.#history;
        if (canUndo === this.#historyRaised.canUndo && canRedo === this.#historyRaised.canRedo) return;
        this.#historyRaised = Object.freeze({ canUndo, canRedo });
        this.#options.onHistoryChanged?.(this.#historyRaised);
    }

    // A Workbook opened replaces the one shown, from a new document or a file (ADR-0048, ADR-0330 §10): its undo stack
    // and its views go with it, under a new Row Sequence Version, which drops the Selection and refuses what was aimed
    // at the old cells (ADR-0011, ADR-0142).
    #replaceWorkbook(opened: Workbook, fromFile: boolean): void {
        this.#dropWorkbookFindAll();
        // What an Error Alert asks about is an entry of the Workbook that goes.
        this.#alert?.withdraw();
        this.#fileOpened = fromFile;
        this.#workbook = opened;
        this.#history.clear(true);
        this.#lateFonts.clear();
        this.#raiseHistory();
        this.#showSheet(opened.shown);
        this.#armTheDay();
        this.#armTheMinute();
        this.#tellFunctionFailures();
    }

    // Async, so a Sheet destroyed is a rejection, as every refusal of a save is.
    async save(write: (workbook: Workbook) => void | PromiseLike<void>): Promise<void> {
        this.#alive();
        const grid = this.#grid;
        if (grid === undefined) throw new Error('This Sheet was destroyed.');
        await this.#saveIn(write, saving => grid.inOrder(saving));
    }

    // Saves in the place `place` puts the save: the Sheet's order, or a turn under way (ADR-0240 section 6).
    async #saveIn(write: (workbook: Workbook) => void | PromiseLike<void>, place: (saving: () => void) => Promise<void>): Promise<void> {
        if (typeof write !== 'function') throw new TypeError('save takes the write as a function of the Workbook (ADR-0330 §10).');
        const written: { writing?: PromiseLike<void> } = {};
        await place(() => {
            this.#refuseFileWhileEditing(this.#words.saveWhileEditing);
            written.writing = Promise.resolve(write(this.#workbook));
        });
        // A save whose turn never came — the Sheet destroyed while inputs before it were held — wrote nothing, and says so.
        if (written.writing === undefined) throw new Error('This Sheet was destroyed before the save\'s turn: nothing was written.');
        await written.writing;
    }

    focus(): void {
        this.#liveGrid().focus();
    }

    holdSettled(): () => void {
        return this.#liveGrid().holdSettled();
    }

    inOrder(handling: (turn: SheetTurn) => void | PromiseLike<void>): Promise<void> {
        if (typeof handling !== 'function') throw new TypeError('inOrder takes the work as a function (ADR-0240 section 6).');
        return this.#liveGrid().inOrder(turn => handling({
            // Async, so a Sheet destroyed, or a turn ended, is a rejection, as the Sheet's own open and save answer.
            open: async read => {
                this.#alive();
                return await this.#openIn(read, (opening, tooLate) => turn.cancellableInOrder(opening, tooLate));
            },
            save: async write => {
                this.#alive();
                await this.#saveIn(write, saving => turn.inOrder(saving));
            },
        }));
    }

    tellFromAdapter(sentence: string): void {
        if (typeof sentence !== 'string') throw new TypeError('tell takes the sentence to say.');
        this.#alive();
        this.#tell(sentence);
    }

    // The Sheet's grid, while the Sheet stands.
    #liveGrid(): GridHandle<SheetRow> {
        this.#alive();
        const grid = this.#grid;
        if (grid === undefined) throw new Error('Internal: a Sheet that stands has no grid.');
        return grid;
    }

    // A file opened or saved while an edit is open is refused by name, and said (ADR-0330 §10, ADR-0048).
    #refuseFileWhileEditing(sentence: string): void {
        if (!this.#editing) return;
        this.#tell(sentence);
        throw new SheetRefusedError(new SheetRefusal('editIsOpen', sentence));
    }

    destroy(): void {
        if (this.#destroyed) return;
        this.#destroyed = true;
        clearTimeout(this.#dayTimer);
        clearTimeout(this.#minuteTimer);
        // Let go of first, so nothing the grid tells as it goes reads it again.
        const grid = this.#grid;
        this.#grid = undefined;
        grid?.destroy();
        this.#fontWatch?.();
        this.#fontWatch = undefined;
        this.#lateFonts.clear();
        // A Chrome's toolbar contents and tab faces go with the Sheet.
        this.#toolbar.dispose();
        this.#tabs.dispose();
        // A destroyed Sheet points at nothing.
        this.#joinedScope?.leave(this.#pointingSheet);
        this.#joinedScope = undefined;
        this.#element.removeEventListener('focusin', this.#onKeyboardIn);
        this.#element.removeEventListener('focusout', this.#onKeyboardOut);
        this.#element.removeEventListener('keydown', this.#onSheetKey, { capture: true });
        this.#element.removeEventListener('keyup', this.#onSheetKeyUp, { capture: true });
        this.#element.removeEventListener('focusout', this.#onSheetFocusOut);
        this.#element.removeEventListener('pointerdown', this.#forgetAlt, { capture: true });
        this.#element.removeEventListener('wheel', this.#forgetAlt, { capture: true });
        this.#element.replaceChildren();
        this.#element.classList.remove('ex-sheet');
        this.#element.removeAttribute('data-ex-input-root');
        this.#frame({});
    }

    // ---- The grid ---------------------------------------------------------------------------------------------

    // Hears the faces of the Sheet's font while it has one, and measures its columns again when one loads: they are sized
    // in the font's characters, which the grid has read again by then (ADR-0630 section 4, issue #637).
    #watchFont(): void {
        this.#fontWatch?.();
        this.#fontWatch = undefined;
        const { font, density, presentationDefaults } = this.#options;
        if (font === undefined) return;
        this.#fontWatch = onGridFontLoaded(this.#element, {
            font, ...(density === undefined ? {} : { density }), ...(presentationDefaults === undefined ? {} : { presentationDefaults }),
        }, () => { this.#fontLoaded(); });
    }

    // What the cells' Fonts are painted as under `options`: every row's look is read again where that moved (ADR-0875).
    #readFonts(options: SheetOptions): void {
        const fonts = SheetView.#fontsOf(options, this.#element.ownerDocument);
        if (fonts.answersAs(this.#fonts)) return;
        this.#fonts = fonts;
        this.#appearance = this.#appearanceFor(++this.#reading);
        this.#editorAppearance = editorAppearanceLookup(fonts);
    }

    #fontLoaded(): void {
        if (this.#destroyed) return;
        const metrics = SheetView.#metricsOf(this.#options, this.#element.ownerDocument);
        if (metrics.equals(this.#columnMetrics)) return;
        this.#columnMetrics = metrics;
        this.#readFonts(this.#options);
        this.#layout = layoutLookup(metrics, this.#hiddenColumns);
        this.#columns = new SheetColumns(metrics, this.#judge);
        this.#columns.read(this.#source.sheet);
        this.#grid?.update(this.#gridOptions());
    }

    // The panes as the grid's counts, noted as given, so a change that moves them is told to the grid (ADR-0730).
    #pinnedCounts(): { readonly pinnedRowCount: number; readonly pinnedColumnCount: number } {
        const panes = this.#panes();
        this.#panesGiven = panes;
        return { pinnedRowCount: panes.rows, pinnedColumnCount: panes.columns };
    }

    #gridOptions(): GridOptions<SheetRow> {
        const { rowHeight, viewportWidth, density, presentationDefaults, font, onFontProblem } = this.#options;
        if (this.#namesLabelled !== this.#workbook.heldNames) {
            this.#namesLabelled = this.#workbook.heldNames;
            this.#nameBoxLabel = this.#nameBoxLabelNow();
        }
        const viewportHeight = this.#gridHeight(this.#options);
        return {
            columns: this.#columns.all,
            source: this.#source,
            ...(density === undefined ? {} : { density }),
            ...(presentationDefaults === undefined ? {} : { presentationDefaults }),
            ...(font === undefined ? {} : { font }),
            ...(onFontProblem === undefined ? {} : { onFontProblem }),
            ...(rowHeight === undefined ? {} : { rowHeight }),
            ...(viewportWidth === undefined ? {} : { viewportWidth }),
            ...(viewportHeight === undefined ? {} : { viewportHeight }),
            ...sheetCellPaint,
            cellAppearance: this.#appearance,
            editorAppearance: this.#editorAppearance,
            // Text Placement (ADR-0873): Alt+Enter makes an editor of one line one of lines, since a text committed with a
            // break wraps its cell; and a row's height is said in points, as Excel says it.
            cellLayout: this.#layout,
            nearestHeldCell: this.#heldCells(),
            breaksLines: true,
            rowHeightUnit: 'pt',
            headerClickSelects: true,
            // The Sheet's Frozen Panes, or the Consumer's counts (ADR-0730 section 3).
            ...this.#pinnedCounts(),
            // The Sheet's row numbers, which skip where rows are hidden, and the edges hidden rows lie beside (ADR-0731).
            ...(this.#options.showRowHeadings === false ? {} : this.#source.places.hiddenRows.isEmpty
                ? { rowHeadings: rowLabel } : { rowHeadings: this.#source.places.rowLabel, rowHeadingGaps: this.#source.places.rowGap }),
            // And the grid's words name a row by that number too, whether or not the headings are shown.
            ...(this.#source.places.hiddenRows.isEmpty ? {} : { rowNumber: this.#source.places.rowNumber }),
            hideHeader: this.#options.showColumnHeadings === false,
            showFormulaBar: this.#options.showFormulaBar !== false,
            nameBoxLabel: this.#nameBoxLabel,
            nameBoxSizeLabel,
            onNameBoxEntered: this.#onNameBoxEntered,
            dataEdge: this.#dataEdge,
            hideColumnMenu: true,
            hideCopyWithHeaders: this.#options.allowCopyWithHeaders !== true,
            declaredKeys: sheetDeclaredKeys,
            onDeclaredKey: this.#onDeclaredKey,
            contextCommands: this.#contextCommands,
            commandLabel: this.#commandLabel,
            ...(this.#options.ariaLabel === undefined ? {} : { ariaLabel: this.#options.ariaLabel }),
            // The Selection Summary is the Sheet Source's (ADR-0130); the Sheet holds the figures chosen in its menu.
            ...(this.#options.showSelectionSummary === undefined ? {} : { showSelectionSummary: this.#options.showSelectionSummary }),
            ...this.#summaryFiguresShown(),
            ...(this.#options.onSelectionSummaryChanged === undefined ? {} : { onSelectionSummaryChanged: this.#options.onSelectionSummaryChanged }),
            onSummaryFiguresChanged: this.#onSummaryFiguresChanged,
            // Find matches the text a cell is shown with, by the Sheet's rule; the column letters are addresses,
            // not content, and Excel's Find never stops on them (ADR-0332 §4, ADR-0333 §2).
            findMatch: sheetFindMatch,
            findsHeaders: false,
            onReplace: this.#onReplace,
            pasteMaySpill: true,
            onEdit: this.#onEdit,
            copyAnswer: this.#copyAnswer,
            onPaste: this.#onPaste,
            showFillHandle: true,
            onFill: this.#onFill,
            onClear: this.#onClear,
            onUndo: this.#onUndo,
            onRedo: this.#onRedo,
            // A Protected Sheet's widths and heights stay as they are (ADR-0650 section 4): without the handlers no column
            // and no row has a grip.
            ...(this.#source.sheet.isProtected ? {} : { onColumnWidthChanged: this.#onColumnWidthChanged, onRowHeightChanged: this.#onRowHeightChanged }),
            onSelectionChanged: this.#onSelectionChanged,
            onEditingChanged: this.#onEditingChanged,
            // The References in the Formula being edited are coloured and outlined (ADR-0057): on the Sheet the
            // Formula is typed on, all of them; on another shown to point at its cells, those naming it (ADR-0331 §5).
            referencesIn: this.#referencesIn,
            onReferenceKeyColoursChanged: this.#onKeyColoursChanged,
            // An outline dragged by its edge or a corner square rewrites its Reference in its own form (ADR-0480).
            moveReference: this.#moveReference,
            // Point: the arrows and a press write a Reference where one can go, and F4 cycles its forms (ADR-0051).
            pointAt: sheetPointAt,
            referenceText: this.#referenceText,
            cycleReference: sheetCycleReference,
            onPointStateChanged: this.#onPointStateChanged,
            onPointArrowFromOutside: this.#onPointArrow,
            // Completion and the argument hint, beneath the surface typed in (ADR-0051, ADR-0058).
            completeEditorText: this.#completeEditorText,
            onRefused: this.#onRefused,
            // The AutoFilter's buttons in its header cells, and their presses (ADR-0733 section 4, ADR-0734).
            cellButton: this.#cellButtons(),
            // The Input Message of the cell the Focus stands on, the marks of invalid data (ADR-0773 sections 4 and 5), and those of #cellMarks.
            ...this.#validationOptions(),
            onCellButtonPress: this.#onCellButtonPress,
            onEditDiscarded: this.#onEditDiscarded,
            onEditNotOpened: this.#onEditNotOpened,
            onOverwriteNotice: this.#onOverwriteNotice,
            ...this.#gridChrome(),
        };
    }

    // The marks of cells the grid is handed beside its validations' and Annotations': a Board's (ADR-0890), and those over what a
    // file held that the engine does not read, with why (ADR-0835). On a cell with both, a Value that does not follow its
    // Formula is what the mark says, and the message says both. The second are not given while the
    // Workbook has held nothing of the kind: with a message to ask for, the grid settles only once the Focus has stood on
    // its cell for a while, and every other Sheet would wait for nothing.
    #cellMarks(): CellMarks | undefined {
        const board = this.#marks;
        this.#marksUnread = this.#workbook.hasHeldUnread;
        if (!this.#marksUnread) return board;
        const why = this.#unreadMessage;
        const handed = this.#marksHanded;
        if (handed !== undefined && handed.board === board && handed.why === why) return handed.marks;
        const marks: CellMarks = board === undefined ? { cellState: unreadState, cellMessage: why } : {
            cellState: (row, column) => {
                const state = unreadState(row, column);
                return state === 'normal' ? board.cellState(row, column) : state;
            },
            cellMessage: (row, column) => joined([why(row, column), board.cellMessage(row, column)]),
        };
        this.#marksHanded = { board, why, marks };
        return marks;
    }

    // The figures the summary shows: those chosen in its menu, else the Consumer's, else the grid's own.
    #summaryFiguresShown(): { readonly summaryFigures?: readonly SummaryFigure[] } {
        const figures = this.#summaryChoice ?? this.#options.summaryFigures;
        return figures === undefined ? {} : { summaryFigures: figures };
    }

    // A choice made in the summary's menu: the Sheet holds it and shows it, then tells the Consumer (ADR-0130).
    readonly #onSummaryFiguresChanged = (figures: readonly SummaryFigure[]): void => {
        this.#summaryChoice = Object.freeze([...figures]);
        this.#grid?.update(this.#gridOptions());
        this.#options.onSummaryFiguresChanged?.(this.#summaryChoice);
    };

    // The grid's slots of the Sheet's chrome, handed to its grid as they were given: the same object while the chrome
    // is, so the grid keeps the parts it has drawn (ADR-0390).
    // The find panel is the Sheet's own, with Within (ADR-0332 §5), where the chrome draws none: a Chrome's panel is
    // the grid's, and searches the Sheet shown.
    #gridChrome(): { readonly chrome: GridChrome<SheetRow> } {
        const chrome = this.#options.chrome;
        if (this.#gridChromeOf === undefined || this.#gridChromeOf.given !== chrome) {
            const slots: Record<string, unknown> = { findPanel: this.#findPanel };
            for (const name of gridChromeSlotNames) {
                const slot = chrome?.[name];
                if (slot !== undefined) slots[name] = slot;
            }
            // The stylesheets the Chrome brings, whose notices the grid renders beside ExGrid's own (ADR-0123, ERR-11).
            if (chrome?.stylesheets !== undefined) slots['stylesheets'] = chrome.stylesheets;
            // The grid's slots, each checked a function by #checked.
            this.#gridChromeOf = { given: chrome, made: slots };
        }
        return { chrome: this.#gridChromeOf.made };
    }

    readonly #onEdit = (intent: GridEditIntent<SheetRow>): void => {
        const column = CellAddress.tryParseColumn(intent.column);
        if (column === undefined) throw new Error(`Internal: '${intent.column}' is not one of the Sheet's columns.`);
        // A Formula committed while another Sheet is shown lands on the Sheet it was typed on (ADR-0331 §5).
        if (intent.row.sheet !== this.#source.sheet) {
            if (!this.#workbook.sheets.includes(intent.row.sheet)) {
                intent.refuse(this.#words.editSheetGone);
                return;
            }
            // Shown, and told, before the commit, which may yet be refused.
            this.#showSheet(intent.row.sheet);
            this.#raiseDocument();
        }
        const address = intent.row.placeAt(column);
        try {
            const cell = [new CellRange(address)];
            this.#perform(SheetEdit.enter(address, intent.value), undefined, cell, undefined, cell);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal and an unreadable Formula are answers told to the user; anything else is rethrown
            // Refused, so the grid holds the edit with the reason, or a Replace names the cell, rather than taking a
            // write that did not happen as made. The column's verdict rejects an unreadable Formula before the intent
            // is raised (ADR-0034); this is the net under it.
            if (error instanceof FormulaSyntaxError) {
                intent.refuse(this.#words.formulaUnreadable(error));
                return;
            }
            if (error instanceof SheetRefusedError) {
                intent.refuse(this.#refusalWords(error.refusal));
                return;
            }
            throw error;
        }
    };

    // A copy (ADR-0050 item 9, ADR-0048): the engine copies the range, so the clipboard carries the Values exactly as
    // the engine gives them however far the range runs beyond the Window, and a copy reaching #GETTING_DATA is
    // refused in the engine's words (ADR-0049). The Entries of a one-range copy are kept, so that a paste of exactly
    // this block back into the Sheet carries them.
    readonly #copyAnswer = (request: GridCopyRequest): GridCopyAnswer => {
        const { answer, own } = sheetCopyAnswer(this.#source.sheet, request, refusal => this.#refusalWords(refusal), this.#source.places);
        if (answer.kind === 'refuse') {
            // The clipboard still holds the last copy, so the Entries kept for it still stand.
            this.#copyRefusal = answer.sentence;
            return answer;
        }
        this.#ownCopy = own;
        return answer;
    };

    readonly #onPaste = (intent: GridPasteIntent): void => {
        // Rows are places, so the order moves only when another Sheet is shown (ADR-0046); an intent written
        // under any other version names positions that mean something else, and is dropped (ADR-0011).
        if (intent.rowSequenceVersion !== this.#source.snapshot().rowSequenceVersion) {
            intent.refuse();
            return;
        }
        const sheet = this.#source.sheet;
        // Ctrl+D and Ctrl+R (ADR-0035): the range the grid read, its Entries copied with relative References
        // shifted, never a series (ADR-0050 item 5).
        if (intent.fillSource !== undefined) {
            const { fillSource } = intent;
            const direction: FillDirection = firstTarget(intent).topRow > fillSource.topRow + fillSource.rowCount - 1 ? 'down' : 'right';
            const target = this.#source.places.filled(fillSource, firstTarget(intent), direction);
            // A Selection one row tall fills from the row shown above it: with rows hidden between, they are not selected
            // and are not written, and the row above the Selection is one nobody can see (ADR-0731 section 4).
            if (!target.equals(this.#rangeOf(firstTarget(intent))) && !this.#selectionHolds(fillSource)) {
                intent.refuse();
                this.#tell(this.#words.fillFromHidden);
                return;
            }
            const source = this.#rangeOf(fillSource);
            if (!this.#spansFiltered(target)) {
                this.#performChecked(intent, SheetEdit.fillCopy(source, target, direction));
                return;
            }
            // Over rows the AutoFilter leaves out, the rows shown are written and no other, as a paste writes them (ADR-0733
            // section 5). Whole columns filled to the right take their format with them, which reaches every row: refused.
            if (source.isWholeColumns) {
                intent.refuse();
                this.#tell(this.#words.filterFillRefused);
                return;
            }
            this.#performChecked(intent, SheetEdit.fillCopyOver(source, target, direction, this.#source.places.hiddenRows));
            return;
        }
        // Ctrl+Enter (ADR-0050 item 5): text typed into every cell of the Selection, read as entered in the cell
        // the grid names, a Formula's relative References shifted by each cell's offset.
        if (intent.enteredAt !== undefined) {
            const at = intent.enteredAt;
            // Into the shown cells only, as Excel's Ctrl+Enter writes a filtered range (ADR-0733 section 5).
            const targets = intent.plan.targets.map(this.#rangeOf).flatMap(range => this.#filledRunsOf(range));
            this.#performRefusing(intent, () => SheetEdit.enterInto(targets, this.#source.places.address(at), intent.valueFor(at)), undefined, targets);
            return;
        }
        const targets = this.#pasteTargets(intent);
        // Over rows the AutoFilter leaves out, the block's rows are laid onto the rows shown, one after another, and nothing
        // is written where nobody can see it (ADR-0733 section 5).
        // One value pasted over a range goes into each cell once, so a Merged Cell takes it in its first (ADR-0877 section 6).
        const oneValue = intent.values.length === 1 && intent.values[0]?.length === 1;
        const written = targets.map(range => (oneValue ? this.#filledRunsOf(range) : this.#writtenRunsOf(range)));
        // The grid judged the shape by the rows and columns it shows; over hidden ones the Sheet's range is larger, and a
        // block that does not repeat over it whole would leave a cell of the Selection unwritten: refused in the words of
        // any other shape that does not fit (ADR-0014, ADR-0731 section 4).
        const { rows, columns } = intent.plan.source;
        if (written.some(runs => runs.reduce((count, run) => count + run.rowCount, 0) % rows !== 0)
            || targets.some(range => range.columnCount % columns !== 0)) {
            intent.refuse();
            this.#tell(this.#words.pasteRefused('shapeMismatch', this.#workbook.size.lastCell));
            return;
        }
        // This Sheet's own copy pasted back (ADR-0048): its Entries, formats and alignment, relative References
        // shifted by the distance pasted, over each target range the grid approved, as one step on the undo stack.
        const own = this.#ownCopy;
        if (own?.isPastedAs(intent.values, intent.origins) === true) {
            this.#performRefusing(intent, () => SheetEdit.pasteOverRuns(own.block, written), targets);
            this.#standPasted(intent, targets);
            return;
        }
        // A Sheet's copy holding a refused cell, marked in its table: refused whole, rather than turn the refusal into
        // an Error Value a Formula can catch (ADR-0047, 2026-10-12).
        const refusedFrom = firstRefusedIn(intent);
        if (refusedFrom !== undefined) {
            intent.refuse();
            this.#tell(this.#words.pasteRefusedFormula(refusedFrom));
            return;
        }
        const typed: [CellAddress, string][] = [];
        const exact: [CellAddress, Entry | undefined][] = [];
        for (const runs of written) {
            // The block tiles over the rows written from the first of them, and over the Sheet's columns, hidden ones counted.
            let laid = 0;
            for (const [row, first, last] of rowsOf(runs)) {
                const fieldRow = laid++ % rows;
                for (let column = first; column <= last; column++) {
                    const from = { row: fieldRow, column: (column - first) % columns };
                    const field = elementAt(elementAt(intent.values, from.row), from.column);
                    const origin = elementAt(elementAt(intent.origins, from.row), from.column);
                    const address = new CellAddress(row, column);
                    if (oneValue && sheet.mergedCells.isCovered(address)) continue;
                    const number = exactNumberFor(field, origin);
                    if (number !== undefined) {
                        exact.push([address, Entry.fromValue(Value.fromNumber(number))]);
                        continue;
                    }
                    if (isTooNarrowToShow(field, origin)) {
                        intent.refuse();
                        this.#tell(this.#words.pasteTooNarrowToShow(field, address));
                        return;
                    }
                    const text = typedFor(field, origin, sheet.culture);
                    if (text === undefined) {
                        intent.refuse();
                        this.#tell(this.#words.pasteReadsDifferently(field, sheet.culture));
                        return;
                    }
                    typed.push([address, text]);
                }
            }
        }
        // The typed fields and the exact numbers are one engine edit: one step on the undo stack (ADR-0048). Its
        // undo selects the ranges pasted over (ADR-0331 §3).
        this.#performRefusing(intent, () => SheetEdit.pasteFields(typed, exact), targets);
        this.#standPasted(intent, targets);
    };

    // The Sheet's ranges a paste is over (ADR-0731 section 4), the hidden rows and columns inside them included, as Excel's
    // paste writes over rows hidden by hand. Over the Selection, each range between its corners, as every other write over
    // it. A block pasted onto one cell runs as many of the Sheet's rows and columns from that cell as it holds, and where
    // that would span rows the AutoFilter leaves out, as many of the rows shown (ADR-0733 section 5).
    #pasteTargets(intent: GridPasteIntent): readonly CellRange[] {
        const { targets, source } = intent.plan;
        const [only] = targets;
        if (targets.length !== 1 || only === undefined || !this.#pastesOntoOneCell(only)) return targets.map(this.#rangeOf);
        const first = this.#source.places.address({ row: only.topRow, column: only.leftColumn });
        const lastColumn = first.column + source.columns - 1;
        const range = new CellRange(first, new CellAddress(first.row + source.rows - 1, lastColumn));
        if (!this.#spansFiltered(range)) return [range];
        return [new CellRange(first, new CellAddress(this.#source.places.sheetRow(only.topRow + source.rows - 1), lastColumn))];
    }

    // Whether the grid's `target` is a block run from one selected cell, not the Selection it was pasted over.
    #pastesOntoOneCell(target: SelectionRange): boolean {
        const selection = this.#grid?.readView().selection;
        if (selection?.ranges.length !== 1) return false;
        const [only] = selection.ranges;
        return only?.rowCount === 1 && only.columnCount === 1 && only.topRow === target.topRow && only.leftColumn === target.leftColumn;
    }

    // Where a block just pasted stands in the grid, told where hidden rows or columns inside it make that fewer cells than
    // it holds, so the Selection covers what was pasted and nothing after it (ADR-0050 item 3, ADR-0731 section 3).
    #standPasted(intent: GridPasteIntent, targets: readonly CellRange[]): void {
        const [only] = targets;
        if (intent.refused || targets.length !== 1 || only === undefined || intent.plan.collapsesSelection) return;
        const shown = this.#source.places.selection(only);
        if (shown !== undefined) intent.standsIn(shown);
    }

    // A Fill Intent (ADR-0050, item 5), filled as Excel fills by the engine: copies with relative References shifted,
    // a linear series from two or more numbers, dates by day, as one step on the undo stack. Any other pattern is
    // refused before anything is written: the grid is told, so the Selection stays on the source, and the user is
    // told why.
    readonly #onFill = (intent: GridFillIntent): void => {
        if (intent.rowSequenceVersion !== this.#source.snapshot().rowSequenceVersion) {
            intent.refuse();
            return;
        }
        // A fill over rows the AutoFilter leaves out would write them too (ADR-0733 section 5, note of 2026-12-22).
        const target = this.#source.places.filled(intent.source, intent.target, intent.direction);
        if (this.#spansFiltered(target)) {
            intent.refuse();
            this.#tell(this.#words.filterFillRefused);
            return;
        }
        this.#performChecked(intent, SheetEdit.fill(this.#rangeOf(intent.source), target, intent.direction));
    };

    readonly #onClear = (intent: GridClearIntent): void => {
        if (intent.rowSequenceVersion !== this.#source.snapshot().rowSequenceVersion) return;
        // The engine clears the ranges as one edit of its own, judged by what they cover: a Protected Sheet refuses a
        // Delete over a Locked cell whatever the cells hold (ADR-0650 section 3). Only the cells that hold an Entry
        // are written, so a Delete over whole columns costs what they hold, not a million cells each (ADR-0054);
        // formats stay, as Excel's Delete leaves them. A Delete that would clear nothing is no step.
        const sheet = this.#source.sheet;
        // Delete clears the shown cells only, as Excel's does over a filtered range (ADR-0733 section 5).
        const ranges = intent.targets.map(this.#rangeOf).flatMap(range => this.#filledRunsOf(range));
        const edit = SheetEdit.clear(ranges);
        const refusal = this.#workbook.check(sheet.name, edit);
        if (refusal !== undefined) {
            this.#tell(this.#refusalWords(refusal));
            return;
        }
        if (sheet.entriesIn(ranges).length === 0) return;
        try {
            this.#perform(edit, ranges);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal and an unreadable Formula are answers told to the user; anything else is rethrown
            if (!(error instanceof SheetRefusedError)) throw error;
            this.#tell(this.#refusalWords(error.refusal));
        }
    };

    /**
     * The grid's Replace Request (ADR-0332 §3): Replace All over the Sheet shown, inside the Selection when more than
     * one cell is selected, matched on each cell's Entry. All or nothing: a replaced Formula the engine cannot read
     * refuses it all, naming every such cell. Otherwise one step on the undo stack, as typing the replaced Entries
     * would be, which widens the columns a number no longer fits, and the count.
     */
    readonly #onReplace = (request: GridReplaceRequest): GridReplaceResult => {
        this.#findMoved();
        const version = this.#source.snapshot().rowSequenceVersion;
        // A Sheet's rows are places, so a request on another version names nothing here (ADR-0046): answered under the
        // version shown, which the grid refuses as the order having moved, and nothing is written.
        if (request.rowSequenceVersion !== version) return replacedCells(0, version);
        const sheet = this.#source.sheet;
        const positions = positionsOf(request.columns);
        const places = this.#source.places;
        const plan = planSheetReplace(sheet, request, request.replacement, positions, request.scope, (address, text) => {
            const verdict = new SheetRow(sheet, address.row).judge(text, address.column, error => this.#words.formulaUnreadable(error));
            return verdict.kind === 'reject' ? verdict.message : undefined;
        }, places);
        // A refused cell is named where the grid shows it: the plan walks only the rows it shows (ADR-0731).
        const cellAt = (address: CellAddress, position: number, message: string): { readonly row: number; readonly column: string; readonly message: string } =>
            ({ row: places.gridRow(address.row) ?? unreachableRow(address.row), column: request.columns[position] ?? unreachableColumn(position), message });
        if (plan.refused.length > 0) return refusedCells(plan.refused.map(cell => cellAt(cell.address, cell.position, cell.reason)), version);
        if (plan.writes.length === 0) return replacedCells(0, version);
        const written = plan.writes.map(write => new CellRange(write.address));
        try {
            this.#perform(SheetEdit.enterMany(plan.writes.map(write => [write.address, write.text] as const)), undefined, written);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal and an unreadable Formula are answers told to the user; anything else is rethrown
            const message = error instanceof FormulaSyntaxError ? this.#words.formulaUnreadable(error)
                : error instanceof SheetRefusedError ? this.#refusalWords(error.refusal) : undefined;
            if (message === undefined) throw error;
            return refusedCells(plan.writes.map(write => cellAt(write.address, positions.get(write.address.column) ?? unreachableColumn(write.address.column), message)), version);
        }
        return replacedCells(plan.writes.length, version);
    };

    readonly #onUndo = (): void => { this.undo(); };

    readonly #onRedo = (): void => { this.redo(); };

    readonly #onColumnWidthChanged = (change: GridColumnWidthChange): void => {
        const column = CellAddress.tryParseColumn(change.column);
        if (column === undefined) throw new Error(`Internal: '${change.column}' is not one of the Sheet's columns.`);
        const characters = charactersOfColumn(change.widthPx, this.#columns.metrics);
        if (characters === undefined) return;
        // The width is recorded as the user's, so an entry never widens the column again (ADR-0046).
        const sheet = this.#source.sheet;
        // A resize taken before the Sheet was protected and heard after it: the width stays (ADR-0650 section 4).
        if (this.#refusedByProtection()) return;
        const step = this.#workbook.do(sheet.name, SheetEdit.setColumnWidth(CellRange.wholeColumns(column, column), characters));
        const resizing = this.#resizing;
        if (resizing !== undefined && resizing.pending.delete(column) && this.#history.tryExtend(resizing.first, step)) {
            if (resizing.pending.size === 0) this.#resizing = undefined;
        } else {
            this.#history.record([step], sheet);
            // The whole columns the grid resizes with this one, from the Selection it chose them by (FN-12c).
            const places = this.#source.places;
            const resized = this.#selection === undefined ? [] : this.#selection.wholeColumns(this.#extent).map(c => places.sheetColumn(c));
            this.#resizing = resized.includes(column) && resized.length > 1 ? { first: step, pending: new Set(resized.filter(c => c !== column)) } : undefined;
        }
        this.#changed([step.change]);
    };

    // What was typed into the Name Box, read as a Defined Name (ADR-0832), as Excel's: the place it stands for; 'answered'
    // where it stands for none, which is said, or where no such name is defined and it is now, for the Selection.
    #placeOfName(typed: string): NameBoxPlace | 'answered' | undefined {
        const name = typed.trim();
        const shown = this.#source.sheet;
        const at = this.#workbook.rangeOfName(name, shown.name);
        if (at !== undefined) return { sheet: at.sheet.name, range: at.range };
        // A Sheet Table's name goes to its data, as Excel's does (ADR-0833).
        const found = this.#workbook.findTable(name);
        if (found !== undefined) return { sheet: found.sheet.name, range: tableData(found.table) };
        if (whyNotADefinedName(name) !== undefined) return undefined;
        if (this.#workbook.findName(name, undefined, shown) !== undefined) {
            this.#tell(this.#words.nameOfNoPlace(name));
            return 'answered';
        }
        const ranges = this.#grid?.readView().selection.ranges;
        const only = ranges?.[0];
        if (ranges === undefined || only === undefined || ranges.length > 1) {
            this.#tell(this.#words.nameNeedsOneRange(name));
            return 'answered';
        }
        this.#clearNotice();
        this.#structureCommand(SheetEdit.defineName(name, `=${absoluteText(this.#namedBy(only))}`));
        return 'answered';
    }

    // The rows the user made taller or shorter, by their edge or by the Row height… form, or fitted to their text again
    // (ADR-0871, ADR-0873): one step of the undo stack over the rows the grid shows among them.
    readonly #onRowHeightChanged = (change: GridRowHeightChange): void => {
        const snapshot = this.#source.snapshot();
        // Positions read under another order name other rows (ADR-0011).
        if (change.rowSequenceVersion !== snapshot.rowSequenceVersion) return;
        // A gesture taken before the Sheet was protected and heard after it: the height stays (ADR-0650 section 4).
        if (this.#refusedByProtection()) return;
        if (change.heightPx !== undefined && this.#source.pastWhatScrollsWith(change.rows, change.heightPx)) {
            this.#tell(this.#words.rowsTooTall);
            return;
        }
        this.#perform(SheetEdit.setRowHeights(sheetRowsOf(this.#source.places, change.rows), change.heightPx === undefined ? undefined : pointsOf(change.heightPx)));
    };

    // What was typed into the Name Box, read as a place: a range of the Sheet shown, or of the Sheet named before it,
    // which is shown with the place selected (ADR-0051; ADR-0331 §5).
    readonly #onNameBoxEntered = (typed: string): void => {
        const place = readNameBoxPlace(typed) ?? this.#placeOfName(typed);
        if (place === 'answered') return;
        const sheet = place === undefined ? undefined : place.sheet === undefined ? this.#source.sheet : this.#workbook.find(place.sheet);
        if (place === undefined || sheet === undefined) {
            this.#tell(this.#words.addressUnreadable(typed));
            return;
        }
        // A hidden Sheet is not shown by a place typed: unhidden first, as Excel's Go To does nothing there (ADR-0735 section 4).
        if (sheet.isHidden) {
            this.#tell(this.#words.goToHiddenSheet(sheet.name));
            return;
        }
        // Whole columns and whole rows are the Sheet Size's; a place past it is refused by name (ADR-0460).
        const range = this.#workbook.size.fit(place.range);
        if (range === undefined) {
            this.#tell(this.#words.addressPastEdge(typed.trim(), this.#workbook.size.lastCell));
            return;
        }
        // A place whose first cell the Sheet hides is refused, and said: Excel would put the Focus there unseen, where
        // typing changes a cell nobody sees (ADR-0731 section 4).
        const hidden = sheet.hiddenRows.has(range.first.row) ? this.#words.goToHiddenRow(range.first.row + 1)
            : sheet.hiddenColumns.has(range.first.column) ? this.#words.goToHiddenColumn(CellAddress.columnName(range.first.column)) : undefined;
        if (hidden !== undefined) {
            this.#tell(hidden);
            return;
        }
        this.#clearNotice();
        if (sheet !== this.#source.sheet) {
            this.#showSheet(sheet);
            this.#raiseDocument();
        }
        this.#select(range);
    };

    // The grid's extent: the Sheet Size's rows and columns (ADR-0460), less those the Sheet hides (ADR-0731).
    get #extent(): { readonly rowCount: number; readonly columnCount: number } {
        const { rowCount, columnCount } = this.#source.places;
        return { rowCount, columnCount };
    }

    readonly #dataEdge = (from: CellPosition, direction: GridDirection): CellPosition => {
        const sheet = this.#source.sheet;
        this.#edges ??= SheetEdges.of(sheet);
        // Read over the cells the grid shows, as the arrows move (ADR-0731 section 4; what Excel does beside a hidden run is
        // asked of Excel).
        const places = this.#source.places;
        const at = this.#edges.find(places.place(from), direction, this.#workbook.size, places.hiddenRows, places.hiddenColumns, places.mergedCells);
        // The cell it stopped on, itself: a covered cell of a Merged Cell has no position of its own, and its row and column have.
        const row = places.gridRow(at.row);
        const column = places.gridColumn(at.column);
        if (row === undefined || column === undefined) throw new Error('Internal: Ctrl+arrow stopped on a cell the Sheet does not show.');
        return { row, column };
    };

    // Places the Selection on `range`, its Focus on its first shown cell, against the rows shown now (ADR-0050, item 4);
    // a range the grid shows no cell of places nothing, and answers false (ADR-0731 section 3).
    #select(range: CellRange): boolean {
        const shown = this.#source.places.selection(range);
        if (shown === undefined) return false;
        this.#grid?.placeSelection(shown, { row: shown.topRow, column: shown.leftColumn }, this.#source.snapshot().rowSequenceVersion);
        return true;
    }

    readonly #onSelectionChanged = (selection: GridSelection): void => {
        if (this.#destroyed) return;
        this.#followSelection(selection);
        // Heard last, so a Consumer that reads or formats from here finds the Sheet already following the move.
        this.#options.onSelectionChanged?.(selection);
    };

    #followSelection(selection: GridSelection): void {
        // A Chrome's toolbar list reads the Selection it opened over, as the built-in one does: a Selection moved
        // since ends it. The notice of the Selection it opened over, given after the grid's paint, is no move.
        if (this.#chromeListsOver?.equals(selection) === false) {
            this.#chromeListsOver = selection;
            this.#toolbar.endLists();
        }
        const before = this.#selection?.focus;
        this.#selection = selection;
        // The Toolbar shows the Focus cell's state: a Selection grown or shrunk around the same Focus changes none of it.
        const focus = selection.focus;
        if (before === undefined || focus === undefined || before.row !== focus.row || before.column !== focus.column) this.#paintToolbar();
        // Format Cells shows the Selection it opened over and sets what OK names on it: a Selection moved under it,
        // by the Name Box or a Consumer, ends it. The notice of the Selection it opened over, which the grid gives after
        // its paint, is no move.
        if (this.#formatCells?.selection.equals(selection) === false) this.#endFormatCells();
        if (this.#choices?.selection.equals(selection) === false) this.#endChoices();
        if (this.#sortDialog?.selection.equals(selection) === false) this.#endSortDialog();
        if (this.#rulesDialog?.selection.equals(selection) === false) this.#endRulesDialog();
        if (this.#validationList?.selection.equals(selection) === false) this.#endValidationList();
        if (this.#annotationPanel?.selection.equals(selection) === false) this.#endAnnotationPanel();
        // A Selection the grid dropped, as another Sheet is shown, is no move of the user's: the notice stands.
        if (selection.isEmpty) return;
        // The user moved on: what the notice said is behind them, unless it was told by the gesture that moved.
        if (this.#noticeOutlivesMove) {
            this.#noticeOutlivesMove = false;
            return;
        }
        this.#clearNotice();
    }

    readonly #onRefused = (refusal: GridRefusal): void => {
        switch (refusal.kind) {
            case 'paste': this.#tell(this.#lockedWriteWords(refusal.reason) ?? this.#words.pasteRefused(refusal.reason, this.#workbook.size.lastCell), { saidByGrid: true }); return;
            // A refusal of the Sheet's own is in the engine's words, which the grid relayed from the copy answer.
            case 'copy': {
                const own = this.#copyRefusal;
                this.#copyRefusal = undefined;
                this.#tell(refusal.reason === 'refusedByConsumer' && own !== undefined ? own : this.#words.copyRefused(refusal.reason), { saidByGrid: true });
                return;
            }
            case 'commit':
                this.#tell(this.#words.commitRefused(this.#source.places.address(refusal.cell).toString(), refusal.reason), { saidByGrid: true });
                return;
            case 'placement': this.#tell(this.#words.placementRefused(refusal.reason), { saidByGrid: true }); return;
            // The find panel says its own outcomes (ADR-0332 §5); a Sheet has no Action Column (ADR-0037), no Mark
            // Column (ADR-0043) and no row's toggle (ADR-0710) to refuse.
            case 'find':
            case 'action':
            case 'mark':
            case 'rowToggle': return;
            // The Sheet inserts and deletes its rows itself, and gives the grid no handler for either (ADR-0858).
            case 'rows': return;
            // An AutoFilter's button refused (ADR-0734): the grid has said why through its live region.
            case 'cellButton': return;
            // A Sheet's undo is its engine's (ADR-0048): the grid under it is given no history.
            case 'history': return;
            default: unreachable(refusal);
        }
    };

    // A write the grid refused before the Sheet was asked, on a Protected Sheet whose columns ask the row (ADR-0650
    // section 6): a cell that is not Editable there is a Locked one, so the words are the engine's for the first
    // Locked cell the Selection covers, or say that the target covers one where the Selection itself does not. A
    // target with more cells to ask than the grid asks at once is said the same way where the Selection covers a
    // Locked cell, since that alone refuses it. `undefined` for every other refusal.
    #lockedWriteWords(reason: PasteRefusalReason): string | undefined {
        const sheet = this.#source.sheet;
        if (!sheet.isProtected || (reason !== 'targetCellNotEditable' && reason !== 'tooLarge' && reason !== 'targetRowsUnavailable')) return undefined;
        const selection = this.#grid?.readView().selection;
        const locked = selection === undefined ? undefined : sheet.lockedRefusal(selection.ranges.map(this.#rangeOf));
        if (locked !== undefined) return this.#refusalWords(locked);
        return reason === 'targetCellNotEditable' ? this.#words.writeCoversLocked(sheet.name) : undefined;
    }

    // An edit asked for on a Locked cell of the Protected Sheet shown (ADR-0650 section 6): the grid opened nothing,
    // and the Sheet says why, as Excel does at the first key.
    readonly #onEditNotOpened = (cell: CellPosition): void => {
        const sheet = this.#source.sheet;
        if (sheet.isProtected) this.#tell(this.#words.cellLocked(this.#source.places.address(cell), sheet.name), { outlivesMove: false });
    };

    // The grid tells only a change, so each call is one the Consumer hears. An edit the destroyed grid discards is not
    // told: the Sheet is gone, and a handler that asked it anything would be refused.
    readonly #onEditingChanged = (open: boolean): void => {
        this.#editing = open;
        if (this.#destroyed) return;
        // An edit ended while another Sheet than its own is shown, cancelled or discarded, shows its own again, where
        // its cell is (ADR-0331 §5). A commit has shown it already (#onEdit).
        if (!open) this.#returnToEditHome();
        this.#paintToolbar();
        this.#options.onEditingChanged?.(open);
    };

    // Made again when the declared tables change, a Reference to a column being coloured only once its table is
    // declared, and with each Sheet shown: the grid asks again of a new function (ADR-0057, ADR-0331 §5).
    #referencesIn = this.#referencesOnSheetShown();

    #referencesOnSheetShown(): (text: string) => readonly GridEditorReference[] {
        return text => sheetReferences(this.#source.sheet, text, this.#editHome, this.#source.places, this.#editAt());
    }

    // The Reference Point writes: bare on the Sheet the Formula is typed on, named with its Sheet on another (ADR-0331 §5).
    readonly #referenceText = (range: SelectionRange): string => sheetReferenceTextOn(this.#rangeOf(range), this.#source.sheet, this.#editHome);

    // A dragged Reference rewritten to name other cells of the Sheet shown, written as it was (ADR-0480).
    readonly #moveReference = (reference: string, range: SelectionRange): string => sheetMoveReference(this.#source.sheet, reference, this.#rangeOf(range), this.#editHome);

    // The Sheet the open edit was opened on, once another Sheet has been shown while it is typed (ADR-0331 §5): its
    // Formula is committed there, and the edit's end shows it again.
    #editHome: Sheet | undefined;
    // The cell of that Sheet the edit was opened on.
    #editHomeAt: CellAddress | undefined;

    // The cell the open edit is typed in, on the Sheet it is typed on: the Focus, which stays there while the edit points.
    #editAt(): CellAddress | undefined {
        if (this.#editHome !== undefined) return this.#editHomeAt;
        const focus = this.#grid?.readView().selection.focus;
        return focus === undefined ? undefined : this.#source.places.address(focus);
    }

    // The Linked Tables offered are the Workbook's, whichever of its Sheets is shown while the Formula is typed.
    readonly #completeEditorText = (text: string, caret: number): EditorCompletion | undefined => sheetCompletion(this.#editHome ?? this.#source.sheet, text, caret, this.#editAt());

    // The colours the grid gave the keys of the Formula being edited, as the Linked Table columns they name
    // (ADR-0057): told to the Consumer when they differ from what it was last told.
    readonly #onKeyColoursChanged = (keys: readonly ReferenceKeyColour[]): void => {
        const columns = linkedColumnsOf(this.#source.sheet, keys);
        if (sameLinkedColumns(columns, this.#linkedColumnsTold)) return;
        this.#linkedColumnsTold = columns;
        this.#joinedScope?.outlineLinkedColumns(this.#pointingSheet, columns);
        this.#options.onLinkedColumnColoursChanged?.(columns);
    };

    // ---- The Pointing Scope (ADR-0058) -------------------------------------------------------------------------

    // What the Scope asks of this Sheet: its declared tables, and its edit to write into. The TS grid keeps a press
    // on another grid in its place among this Sheet's keys by the browser's own event order, so no root is named.
    readonly #pointingSheet: PointingSheet = pointingSheet(() => this.#source.sheet.linkedTables, {
        writePointedText: async text => this.#grid !== undefined && this.#grid.writePointedText(text),
        takeBackPointedText: async () => this.#grid !== undefined && this.#grid.takeBackPointedText(),
        tellPointingRefused: async refusal => { this.#options.onPointingRefused?.(refusal); },
    });

    // Joins the Scope given, leaving one no longer given.
    #bindPointingScope(): void {
        const scope = this.#options.pointingScope;
        if (scope === this.#joinedScope) return;
        this.#joinedScope?.leave(this.#pointingSheet);
        this.#scopeHeardPoints = false;
        this.#joinedScope = scope;
        if (scope === undefined) return;
        scope.join(this.#pointingSheet);
        // The columns an edit already open reads are outlined in the new Scope's grids.
        scope.outlineLinkedColumns(this.#pointingSheet, this.#linkedColumnsTold);
        this.#tellScopeWhetherPointing();
    }

    // Tells the Scope whether this Sheet points, when that changed: it holds the keyboard and its edit is in Point.
    #tellScopeWhetherPointing(): void {
        const scope = this.#joinedScope;
        if (scope === undefined) return;
        const points = this.#holdsKeyboard && this.#pointState !== 'none';
        if (points === this.#scopeHeardPoints) return;
        this.#scopeHeardPoints = points;
        scope.points(this.#pointingSheet, points);
    }

    readonly #onPointStateChanged = (state: GridPointState): void => {
        this.#pointState = state;
        if (this.#destroyed) return;
        this.#tellScopeWhetherPointing();
        // Whether or not this Sheet holds the keyboard: the dashes go once Point over what a press wrote has ended.
        this.#joinedScope?.pointStateChanged(this.#pointingSheet, state);
    };

    // The arrows point inside the grid the press landed on (ADR-0058, "The keyboard").
    readonly #onPointArrow = (arrow: GridPointArrow): void => {
        void this.#joinedScope?.pointArrow(this.#pointingSheet, arrow);
    };

    // The keyboard coming into the Sheet, or leaving it: a move inside it, the grid's root to the editor as `=`
    // opens it, leaves it inside.
    readonly #onKeyboardIn = (): void => {
        this.#holdsKeyboard = true;
        this.#tellScopeWhetherPointing();
    };

    readonly #onKeyboardOut = (event: FocusEvent): void => {
        const to = event.relatedTarget;
        this.#holdsKeyboard = to instanceof Node && this.#element.contains(to);
        this.#tellScopeWhetherPointing();
    };

    readonly #onEditDiscarded = (reason: EditDiscardReason): void => {
        // A discard at the commit is the commit gesture's, and stands through the move that completes it.
        this.#tell(this.#words.editDiscarded(reason), { outlivesMove: reason === 'rowLeftTheWindow' || reason === 'columnNoLongerEditable' });
    };

    readonly #onOverwriteNotice = (notice: GridOverwriteNotice): void => {
        const address = this.#source.places.address(notice.cell).toString();
        this.#tell(this.#words.overwritten(address, notice.seenText, notice.replacedText), { outlivesMove: true });
    };

    // ---- The Sheet Tabs (ADR-0331 §4) ------------------------------------------------------------------------

    // A band of the Sheet's own, a Toolbar Row or the tabs: the Formula Bar's height, so they read as bands of one
    // frame, as the C# Sheet draws them.
    get #bandRowPx(): number {
        return SheetView.#bandRowPxOf(this.#options);
    }

    static #bandRowPxOf(options: SheetOptions): number {
        return formulaBarHeight(SheetView.#densityOf(options), options.rowHeight);
    }

    // The grid's Density as it resolves it (ADR-0028, ADR-0030): the Sheet's, a Wrapper's, then compact. The band's
    // height reads it; the widths are the grid's own resolution (#metricsOf).
    static #densityOf(options: SheetOptions): GridDensity {
        // oxlint-disable-next-line ex-grid/no-stand-in-default -- ADR-0028: an untouched grid is compact, as createGrid's is
        return options.density ?? options.presentationDefaults?.density ?? 'compact';
    }

    // What the grid's text is charged by, as the core's helpers take it, `doc` being where its fonts are measured.
    static #textOptionsOf(options: SheetOptions, doc: Document): GridTextOptions {
        const { density, presentationDefaults, font } = options;
        return {
            ...(density === undefined ? {} : { density }), ...(presentationDefaults === undefined ? {} : { presentationDefaults }),
            ...(font === undefined ? {} : { font }), document: doc,
        };
    }

    static #fontsOf(options: SheetOptions, doc: Document): SheetFonts {
        return new SheetFonts(SheetView.#textOptionsOf(options, doc));
    }

    // The Cell Metrics the grid paints with, as it resolves them: its Density's, a Wrapper's widths at it (ADR-0030), or
    // its font's as the browser measured them in `doc`, the grid's own document (ADR-0630).
    static #metricsOf(options: SheetOptions, doc: Document): CellTextMetrics {
        const { font, rowHeight } = options;
        const metrics = gridCellMetrics(SheetView.#textOptionsOf(options, doc));
        // A size whose line does not fit the row is refused here, before anything changes, as the grid would refuse it
        // once the Sheet had taken it (ADR-0630 section 5).
        if (font?.sizePx !== undefined) {
            GridMetrics.resolve({
                density: SheetView.#densityOf(options), fontSizePx: font.sizePx, cellMetrics: metrics, ...(rowHeight === undefined ? {} : { rowHeightPx: rowHeight }),
            });
        }
        return metrics;
    }

    get #tabsHeightPx(): number {
        return SheetView.#tabsHeightOf(this.#options);
    }

    static #tabsHeightOf(options: SheetOptions): number {
        return options.showSheetTabs === false ? 0 : SheetView.#bandRowPxOf(options);
    }

    // The Sheet's box, its toolbar and its tabs. With neither band the element lays out as if they were not there.
    // With either, it holds the grid and its bands: at the declared width, or under a stretched height as a column as
    // tall as its parent, in which the grid takes what the bands leave.
    #paintFrame(): void {
        const tabs = this.#options.showSheetTabs !== false;
        const toolbar = this.#options.showToolbar === true;
        if (!tabs && this.#tabs.area.isConnected) {
            // The faces a Chrome drew go with the band, and are drawn again when it is shown.
            this.#tabs.dispose();
            this.#tabs.area.remove();
        }
        if (!toolbar && this.#toolbar.band.isConnected) {
            // A band taken away takes its KeyTips and an item's list with it, and while it holds the keyboard hands it
            // back first, so the next key is not the page's.
            this.#toolbar.dropKeyTips();
            this.#endChoices();
            const holds = this.#toolbar.holdsKeyboard;
            this.#toolbar.band.remove();
            if (holds) this.#grid?.focus();
        }
        if (!tabs && !toolbar) {
            this.#frame({});
            return;
        }
        const { viewportWidth, viewportHeight } = this.#options;
        const width = typeof viewportWidth === 'number' ? { width: `${String(viewportWidth)}px` } : { 'min-width': '0' };
        this.#frame(viewportHeight === 'stretch'
            ? { display: 'flex', 'flex-direction': 'column', height: '100%', flex: '1 1 auto', 'min-height': '0', ...width }
            : { display: 'block', ...width });
        if (toolbar) {
            if (!this.#toolbar.band.isConnected) this.#gridElement.before(this.#toolbar.band);
            this.#paintToolbar();
        }
        if (tabs) {
            if (!this.#tabs.area.isConnected) this.#gridElement.after(this.#tabs.area);
            this.#forgetTabGesturesGone();
            this.#tabs.paint({
                sheets: this.#shownSheets, shown: this.#source.sheet, heightPx: this.#tabsHeightPx,
                listName: this.#words.sheetTabsName, addName: this.#words.newSheetName,
                protectedName: name => this.#words.protectedSheetTabName(name),
                tabFace: this.#options.chrome?.sheetTab, addFace: this.#options.chrome?.sheetTabAdd,
            });
        }
    }

    // The properties of the element's style the Sheet sets, and only those: one it stops setting gets back the value
    // the Consumer had given it, so what the Consumer set there stays theirs.
    #frame(properties: Readonly<Record<string, string>>): void {
        const style = this.#element.style;
        for (const [name, given] of this.#framed) {
            if (name in properties) continue;
            this.#framed.delete(name);
            if (given.value === '') style.removeProperty(name);
            else style.setProperty(name, given.value, given.priority);
        }
        for (const [name, value] of Object.entries(properties)) {
            if (!this.#framed.has(name)) this.#framed.set(name, { value: style.getPropertyValue(name), priority: style.getPropertyPriority(name) });
            if (style.getPropertyValue(name) !== value) style.setProperty(name, value);
        }
    }

    // The grid's height under `options`: the Sheet's, less its bands. A Sheet too short to hold them is refused by name.
    #gridHeight(options: SheetOptions): ViewportSize | undefined {
        const height = options.viewportHeight;
        if (typeof height !== 'number') return height;
        const tabs = SheetView.#tabsHeightOf(options);
        const toolbar = options.showToolbar === true ? SheetToolbar.heightPx(toolbarRowsOf(options).length, SheetView.#bandRowPxOf(options)) : 0;
        if (height <= tabs + toolbar) {
            const bands = [
                ...(toolbar > 0 ? [`its Sheet Toolbar's ${String(toolbar)}px band (ADR-0100)`] : []),
                ...(tabs > 0 ? [`its Sheet Tabs' ${String(tabs)}px band (ADR-0331)`] : []),
            ];
            throw new RangeError(`A Sheet of ${String(height)}px cannot hold ${bands.join(', ')} and a grid.`);
        }
        return height - tabs - toolbar;
    }

    // ---- The Sheet Toolbar (ADR-0100) ------------------------------------------------------------------------

    #paintToolbar(): void {
        if (this.#options.showToolbar !== true) return;
        // What a list a Chrome draws stands over from here, whether the band's keys or a press opens it.
        this.#chromeListsOver = this.#grid?.readView().selection;
        const rows = this.#toolbarRows();
        this.#toolbar.paint({ name: this.#words.toolbarName, rowHeightPx: this.#bandRowPx, rows, itemSlot: this.#options.chrome?.toolbarItem });
    }

    // The rows the options give, the default one Excel's Home tab's commands in its order (ADR-0100), each item's state
    // the Focus cell's as the grid holds it now. While an edit is open every item is unavailable, the Consumer's
    // included, and says why.
    #toolbarRows(): SheetToolbarPaint['rows'] {
        const focus = this.#grid?.readView().selection.focus;
        const format = focus === undefined ? undefined : this.#source.sheet.getCellFormat(this.#source.places.address(focus));
        const words = this.#words;
        const item = (key: SheetToolbarCommand, icon: SheetToolbarIcon | undefined, act: ((focused: CellFormat) => CellFormatChange) | 'formatCells' | 'filter' | 'merge' | undefined,
            { pressed, shortcut, disabledReason, list, text, swatch }: {
                readonly pressed?: boolean; readonly shortcut?: string; readonly disabledReason?: string | undefined;
                // A split control's list, or a menu's, which has no `act`.
                readonly list?: () => readonly SheetToolbarChoice[]; readonly text?: string; readonly swatch?: CellColour;
            } = {}): SheetToolbarItem => {
            const name = words.toolbarItem(key);
            const kind = list === undefined ? (pressed === undefined ? 'button' : 'toggle') : (act === undefined ? 'menu' : 'split');
            return {
                key, command: key, kind, name, icon, pressed: pressed === true, text, content: undefined,
                tooltip: shortcut === undefined ? name : words.toolbarItemWithShortcut(name, shortcut),
                swatch: swatch === undefined ? undefined : paintOf(swatch),
                moreName: kind === 'split' ? words.toolbarMore(name) : undefined,
                // An open edit is the reason over any other, as the C# Sheet's.
                disabledReason: this.#editing ? words.toolbarWhileEditing : disabledReason,
                press: act === undefined ? undefined : () => { this.#toolbarPressed(act); },
                open: list === undefined ? undefined : (keyTipRow: number | undefined) => { this.#openChoices(name, list(), keyTipRow); },
                list,
                keyTip: toolbarKeyTips[key],
            };
        };
        const key = (kind: SheetFormatKey) => (focused: CellFormat): CellFormatChange => sheetFormatChangeFor(kind, focused, this.#source.sheet.culture);
        const culture = this.#source.sheet.culture;
        const shown = format === undefined ? 'general' : this.#categoryOf(format.numberFormat, culture);
        const fontColour = this.#faceFontColour;
        const fill = this.#faceFill;
        const border = this.#faceBorder;
        const { normalFont } = this.#workbook;
        const commands: Readonly<Record<SheetToolbarCommand, SheetToolbarItem>> = {
            // The Font and its size (ADR-0875 section 5): not in the default row. Each face shows the Focus cell's.
            fontName: item('fontName', undefined, undefined, {
                text: format?.font.name ?? words.normalFontName(normalFont.name),
                list: () => this.#fontNameChoices(format?.font.name),
            }),
            fontSize: item('fontSize', undefined, undefined, {
                text: fontSizeShown(format?.font.size ?? normalFont.size, culture),
                list: () => formatCellsOffer.fontSizes.map(size => this.#choice(String(size), () => {
                    this.#formatByUser(() => new CellFormatChange({ fontSize: size }), widensAsAHomeTabButtonDoes);
                }, { selected: size === (format?.font.size ?? normalFont.size) })),
            }),
            // Each cell steps from its own size, along the sizes the list has.
            increaseFontSize: item('increaseFontSize', 'increaseFontSize', () => new CellFormatChange({ fontSizeBy: 1 })),
            decreaseFontSize: item('decreaseFontSize', 'decreaseFontSize', () => new CellFormatChange({ fontSizeBy: -1 })),
            bold: item('bold', 'bold', key('bold'), { pressed: format?.font.bold === true, shortcut: 'Ctrl+B' }),
            italic: item('italic', 'italic', key('italic'), { pressed: format?.font.italic === true, shortcut: 'Ctrl+I' }),
            underline: item('underline', 'underline', key('underline'), { pressed: format?.font.underline === true, shortcut: 'Ctrl+U' }),
            strikethrough: item('strikethrough', 'strikethrough', key('strikethrough'), { pressed: format?.font.strikethrough === true, shortcut: 'Ctrl+5' }),
            fontColour: item('fontColour', 'fontColour', () => new CellFormatChange({ fontColour }), {
                swatch: fontColour,
                list: () => this.#colourChoices(words.toolbarAutomatic,
                    format === undefined || format.font.colour.isAutomatic ? undefined : format.font.colour,
                    chosen => {
                        // Taking the colour away is not kept: the face goes on setting the last colour chosen.
                        if (!chosen.isAutomatic) this.#faceFontColour = chosen;
                        return new CellFormatChange({ fontColour: chosen });
                    }),
            }),
            fill: item('fill', 'fill', () => new CellFormatChange({ fill: CellFill.solid(fill) }), {
                swatch: fill,
                list: () => this.#colourChoices(words.toolbarNoFill, format?.fill.colour, chosen => {
                    if (chosen.isAutomatic) return new CellFormatChange({ fill: CellFill.none });
                    this.#faceFill = chosen;
                    return new CellFormatChange({ fill: CellFill.solid(chosen) });
                }),
            }),
            borders: item('borders', 'borders', () => new CellFormatChange({ borders: borderPresets[border] }), {
                list: () => toolbarBorders.map(preset => this.#choice(words.toolbarBorder(preset), () => {
                    this.#faceBorder = preset;
                    this.#formatByUser(() => new CellFormatChange({ borders: borderPresets[preset] }), widensAsAHomeTabButtonDoes);
                })),
            }),
            alignTop: item('alignTop', 'alignTop', alignVertically('top'), { pressed: format?.placement.verticalAlignment === 'top' }),
            alignMiddle: item('alignMiddle', 'alignMiddle', alignVertically('center'), { pressed: format?.placement.verticalAlignment === 'center' }),
            alignBottom: item('alignBottom', 'alignBottom', alignVertically('bottom'), { pressed: format?.placement.verticalAlignment === 'bottom' }),
            alignLeft: item('alignLeft', 'alignLeft', align('left'), { pressed: format?.alignment === 'left' }),
            alignCenter: item('alignCenter', 'alignCenter', align('center'), { pressed: format?.alignment === 'center' }),
            alignRight: item('alignRight', 'alignRight', align('right'), { pressed: format?.alignment === 'right' }),
            // Each cell steps from its own indent (ADR-0873), and a step up sets Left where neither Left nor Right is.
            decreaseIndent: item('decreaseIndent', 'decreaseIndent', () => new CellFormatChange({ indentBy: -1 })),
            increaseIndent: item('increaseIndent', 'increaseIndent', () => new CellFormatChange({ indentBy: 1 })),
            wrapText: item('wrapText', 'wrapText', focused => new CellFormatChange({ wrap: !focused.placement.wrap }), { pressed: format?.placement.wrap === true }),
            // Merge & Centre, a press of which on a Merged Cell unmerges it, and Excel's four choices (ADR-0877 section 2). Any of
            // them may ask first, in the list's place.
            mergeCells: item('mergeCells', 'mergeCells', 'merge', {
                list: () => mergeChoices.map(kind => this.#choice(words.mergeChoice(kind), () => { this.#mergeByUser(kind); }, { opensPopover: true })),
            }),
            numberFormat: item('numberFormat', undefined, undefined, {
                text: words.categoryName(shown),
                list: () => this.#numberFormatChoices(shown),
            }),
            percent: item('percent', 'percent', key('percent'), { shortcut: 'Ctrl+Shift+%' }),
            // Excel's Comma Style: Accounting's code with no symbol (ADR-0100, ADR-0830).
            comma: item('comma', 'comma', () => new CellFormatChange({ numberFormat: NumberFormat.parse(commaStyleCode(culture)) })),
            formatCells: item('formatCells', 'formatCells', 'formatCells', { shortcut: 'Ctrl+1' }),
            // Excel's View tab's menu (ADR-0730 section 4): not in the default row, unavailable where the Consumer's
            // counts fix the panes.
            freezePanes: item('freezePanes', undefined, undefined, {
                text: words.toolbarItem('freezePanes'),
                disabledReason: this.#panesFixed ? words.panesFixed : undefined,
                list: () => this.#freezeChoices(),
            }),
            // Excel's Home tab's Sort & Filter less its filter (ADR-0732 section 5): not in the default row.
            sort: item('sort', undefined, undefined, {
                text: words.toolbarItem('sort'),
                list: () => [
                    this.#choice(words.sortChoice('ascending'), () => { this.#sortByUser('ascending'); }, { opensPopover: true }),
                    this.#choice(words.sortChoice('descending'), () => { this.#sortByUser('descending'); }, { opensPopover: true }),
                    this.#choice(words.sortChoice('custom'), () => { this.#sortByUser('custom'); }, { opensPopover: true }),
                ],
            }),
            // Excel's Data tab's Filter (ADR-0733 section 4), a split control: a press turns the AutoFilter on or off, and
            // its list holds Clear and Reapply; not in the default row.
            filter: item('filter', undefined, 'filter', {
                text: words.toolbarItem('filter'), shortcut: 'Ctrl+Shift+L', list: () => this.#filterChoices(),
            }),
            // Excel's Home tab's Conditional Formatting (ADR-0770 section 5): not in the default row.
            conditionalFormat: item('conditionalFormat', undefined, undefined, {
                text: words.toolbarItem('conditionalFormat'), list: () => this.#rulesChoices(),
            }),
            // Excel's Data tab's Data Validation (ADR-0773 section 7): not in the default row.
            dataValidation: item('dataValidation', undefined, undefined, {
                text: words.toolbarItem('dataValidation'), list: () => this.#validationMenu(),
            }),
            // Excel's Review tab's Comments and Notes (ADR-0776 section 4): not in the default row.
            comments: item('comments', undefined, undefined, {
                text: words.toolbarItem('comments'), list: () => this.#annotationMenu(),
            }),
        };
        return toolbarRowsOf(this.#options).map((row, r) => {
            const { label, keyTip, items }: SheetToolbarRowOptions = row === 'default' ? { label: words.toolbarHomeRow, keyTip: 'H', items: defaultToolbarRow } : row;
            return {
                label,
                keyTip: keyTip?.toUpperCase(),
                // Each item's key is its place, so the item the keyboard is on stays named while the rows stay as they are.
                items: items.map((entry, i): SheetToolbarItem | 'separator' => {
                    if (entry === 'separator') return entry;
                    if (typeof entry === 'string') return { ...commands[entry], key: `${String(r)}-${entry}` };
                    return this.#consumerItem(entry, `${String(r)}-${String(i)}`);
                }),
            };
        });
    }

    // A Consumer's own button (ADR-0100): pressed as ExSheet's items are, and unavailable while an edit is open.
    #consumerItem(button: SheetToolbarButton, key: string): SheetToolbarItem {
        return {
            key, command: undefined, kind: 'button', name: button.text, tooltip: button.text, icon: undefined,
            text: button.content === undefined ? button.text : undefined, content: button.content, swatch: undefined,
            moreName: undefined, pressed: false,
            disabledReason: this.#editing ? this.#words.toolbarWhileEditing : button.disabledReason,
            // An edit opened since the last pass refuses the press, as ExSheet's own items do, whatever that pass showed.
            press: () => {
                if (this.#editing) this.#tell(this.#words.toolbarWhileEditing);
                else button.onPress();
            },
            open: undefined,
            list: undefined,
            keyTip: button.keyTip?.toUpperCase(),
        };
    }

    // The Font menu (ADR-0875 section 5): the Normal Font, then the typefaces offered, the Focus cell's marked.
    #fontNameChoices(focused: string | undefined): SheetToolbarChoice[] {
        const { normalFont } = this.#workbook;
        const { fontNames: given } = this.#options;
        // Read anew after each change, and not at each paint: a Chrome that draws the item is handed its list with every view.
        if (this.#fontNames?.workbook !== this.#workbook || this.#fontNames.given !== given) {
            this.#fontNames = { workbook: this.#workbook, given, names: offeredFontNames(this.#workbook, this.#source.sheet.culture, given) };
        }
        return [normalFont.name, ...this.#fontNames.names].map((name, at) => this.#choice(at === 0 ? this.#words.normalFontName(name) : name, () => {
            this.#formatByUser(() => new CellFormatChange({ fontName: name }), widensAsAHomeTabButtonDoes);
        }, { selected: focused === undefined ? at === 0 : sameFontName(focused, name) }));
    }

    #categoryOf(format: NumberFormat, culture: Culture): NumberFormatCategory {
        const known = this.#shownCategory;
        if (known?.format === format && known.culture === culture) return known.category;
        const category = recogniseNumberFormat(format, culture).category;
        this.#shownCategory = { format, culture, category };
        return category;
    }

    // A choice of a Toolbar Item's list that sets a format, as the item's face does.
    #choice(label: string, choose: () => void, { swatch, strip, picture, heading, selected = false, disabledReason, opensPopover = false }: ChoiceParts = {}): SheetToolbarChoice {
        return { label, swatch: swatch === undefined ? undefined : paintOf(swatch), strip: strip?.map(paintOf), picture, heading, selected, disabledReason, opensPopover, choose };
    }

    // ---- Conditional Formats (ADR-0770 section 5) ----

    // The Conditional Formatting item's list, Excel's menu: its five submenus open a list in this one's place.
    #rulesChoices(): SheetToolbarChoice[] {
        const words = this.#words;
        const opens = { opensPopover: true } as const;
        const presets = (title: SheetRulesChoice, offered: readonly SheetRulePreset[]): SheetToolbarChoice => this.#choice(words.rulesChoice(title), () => {
            this.#openChoices(words.rulesChoice(title), offered.map(preset => this.#choice(words.rulePreset(preset), () => { this.#openRuleDialog(preset); }, opens)), undefined);
        }, opens);
        return [
            presets('highlight', ['greaterThan', 'lessThan', 'between', 'equal', 'textContains', 'dateOccurring', 'duplicate', 'moreRules']),
            presets('topBottom', ['top10', 'top10Percent', 'bottom10', 'bottom10Percent', 'aboveAverage', 'belowAverage', 'moreRules']),
            this.#readyRules('dataBars', (['gradient', 'solid'] as const).flatMap(fill => readyBars(fill).map(([name, bar]) => ({
                label: words.dataBarName(name), condition: { kind: 'dataBar', bar } as const, shown: { picture: (doc: Document) => barPicture(doc, bar), heading: words.dataBarFill(fill) },
            }))), 'dataBar'),
            this.#readyRules('colourScales', readyScales.map(([name, colours]) => ({
                label: words.colourScaleName(name), condition: scaleCondition(colours), shown: { strip: colours.map(colourFromRgb) },
            })), 'colourScale'),
            this.#readyRules('iconSets', iconSetGroups.flatMap(([group, sets]) => sets.map(set => ({
                label: words.iconSetName(set), condition: { kind: 'iconSet', icons: new IconSet({ set }) } as const,
                shown: { picture: (doc: Document) => iconSetPicture(doc, set), heading: words.iconSetGroup(group) },
            }))), 'iconSet'),
            this.#choice(words.rulesChoice('newRule'), () => { this.#openRuleDialog('moreRules'); }, opens),
            this.#choice(words.rulesChoice('clearSelected'), () => {
                this.#onRules('selection', ({ sheet, ranges }) => {
                    // A Selection no rule reaches is left as it is, and no step is recorded.
                    const reached = sheet.conditionalFormats.some(rule => rule.ranges.some(range => ranges.some(cut => rangesMeet(range, cut))));
                    if (reached) this.#setRules(sheet, SheetEdit.clearConditionalFormats(ranges));
                });
            }),
            this.#choice(words.rulesChoice('clearSheet'), () => {
                this.#onRules('sheet', ({ sheet }) => { if (sheet.conditionalFormats.length > 0) this.#setRules(sheet, SheetEdit.clearConditionalFormats()); });
            }),
            this.#choice(words.rulesChoice('manage'), () => { this.#openRulesManager(); }, opens),
        ];
    }

    // A submenu of rules that show something on every number of the Selection, each set as it is chosen, as Excel's are, and
    // More Rules…, which opens the dialog on their kind.
    #readyRules(title: 'dataBars' | 'colourScales' | 'iconSets', ready: readonly { readonly label: string; readonly condition: FormatCondition; readonly shown: ChoiceParts }[],
        type: 'dataBar' | 'colourScale' | 'iconSet'): SheetToolbarChoice {
        const words = this.#words;
        const opens = { opensPopover: true } as const;
        return this.#choice(words.rulesChoice(title), () => {
            this.#openChoices(words.rulesChoice(title), [
                ...ready.map(({ label, condition, shown }) => this.#choice(label, () => {
                    this.#onRules('selection', ({ sheet, ranges }) => { this.#setRules(sheet, SheetEdit.addConditionalFormat(ConditionalFormat.of(ranges, condition))); });
                }, shown)),
                this.#choice(words.rulePreset('moreRules'), () => { this.#openRuleDialog('moreRules', type); }, opens),
            ], undefined);
        }, opens);
    }

    // What a rule command acts on: the Sheet shown and the Selection as the grid holds it now. Refused while an edit is
    // open and on a Protected Sheet, the notice saying why, as every change to formats is, and so is one of the Selection
    // where no cell is selected.
    #onRules(of: 'selection' | 'sheet', act: (over: { readonly grid: GridHandle<SheetRow>; readonly sheet: Sheet; readonly selection: GridSelection; readonly ranges: readonly CellRange[] }) => void): void {
        const grid = this.#grid;
        const selection = grid?.readView().selection;
        if (grid === undefined || selection === undefined) return;
        if (selection.isEmpty && of === 'selection') {
            this.#tell(this.#words.rulesNeedSelection);
            return;
        }
        if (this.#editing) {
            this.#tell(this.#words.rulesWhileEditing);
            return;
        }
        if (this.#refusedByProtection()) return;
        act({ grid, sheet: this.#source.sheet, selection, ranges: selection.ranges.map(this.#rangeOf) });
    }

    // Sets the rules `edits` carry, as one step; the words of a refusal, or `undefined`.
    #setRules(sheet: Sheet, ...edits: readonly SheetEdit[]): string | undefined {
        if (this.#editing) return this.#words.rulesWhileEditing;
        const refusal = edits.map(edit => this.#workbook.check(sheet.name, edit)).find(each => each !== undefined);
        if (refusal !== undefined) return this.#refusalWords(refusal, sheet);
        this.#performAll(edits, undefined, sheet);
        return undefined;
    }

    // The rule dialog, New Formatting Rule, over the Selection, on the fields the choice names. OK puts the rule first on
    // the Sheet, or shows why not and stays; a Selection moved or another Sheet shown ends it, as each ends Format Cells.
    #openRuleDialog(preset: SheetRulePreset, type?: SheetRuleType): void {
        this.#onRules('selection', ({ grid, sheet, selection, ranges }) => {
            const draft = SheetRuleDraft.of(preset, ranges, sheet.culture);
            if (type !== undefined) draft.type = type;
            const panel: SheetRuleForm = new SheetRuleForm(this.#element.ownerDocument, this.#words, draft, {
                ok: rule => {
                    if (this.#rulesDialog?.panel !== panel) return undefined;
                    const refused = this.#setRules(sheet, SheetEdit.addConditionalFormat(rule));
                    if (refused === undefined) this.#endRulesDialog();
                    return refused;
                },
                cancel: () => { if (this.#rulesDialog?.panel === panel) this.#endRulesDialog(); },
            });
            this.#showRulesDialog(grid, selection, panel, this.#words.rule('title.new'), () => panel.element);
        });
    }

    // The Rules Manager over the Sheet shown: OK sets the list as one step where anything in it changed.
    #openRulesManager(): void {
        this.#onRules('sheet', ({ grid, sheet, selection, ranges }) => {
            const { culture, conditionalFormats: rules } = sheet;
            // The frame's own ear for a rule written in the manager's place, given as it mounts.
            let writing: ((open: boolean) => void) | undefined;
            const panel: SheetRulesManager = new SheetRulesManager(this.#element.ownerDocument, this.#words, culture, rules,
                rule => (rule === undefined ? SheetRuleDraft.of('moreRules', ranges, culture) : SheetRuleDraft.from(rule, culture)), {
                    ok: list => {
                        if (this.#rulesDialog?.panel !== panel) return undefined;
                        const changed = list.length !== rules.length || list.some((rule, at) => rule !== rules[at]);
                        const refused = changed ? this.#setRules(sheet, SheetEdit.setConditionalFormats(list)) : undefined;
                        if (refused === undefined) this.#endRulesDialog();
                        return refused;
                    },
                    cancel: () => { if (this.#rulesDialog?.panel === panel) this.#endRulesDialog(); },
                    writing: open => { writing?.(open); },
                });
            this.#showRulesDialog(grid, selection, panel, this.#words.rule('title.manage'), context => {
                writing = context.innerPopupChanged;
                return panel.element;
            });
        });
    }

    #showRulesDialog(grid: GridHandle<SheetRow>, selection: GridSelection, panel: SheetDialogPanel, title: string,
        mount: Parameters<GridHandle<SheetRow>['openPopover']>[0]): void {
        this.#endFormatCells();
        this.#endChoices();
        this.#clearNotice();
        if (!grid.openPopover(mount, title)) return;
        this.#rulesDialog = { panel, selection };
        panel.takeKeyboard();
    }

    // Ends the rule dialog or the Rules Manager where it stands, as the Sort dialog is ended.
    #endRulesDialog(): void {
        const standing = this.#rulesDialog;
        if (standing === undefined) return;
        this.#rulesDialog = undefined;
        if (this.#gridElement.contains(standing.panel.element)) this.#grid?.closePopover();
    }

    // ---- Data Validations (ADR-0773) ----

    // The verdict on what is entered (ADR-0034): a Formula the engine cannot read is held with its reason, and an entry that
    // breaks its cell's Data Validation is held, or asked about, as its Error Alert says. Only typing is judged so: a Replace
    // asks too, with no edit open.
    readonly #judge = (row: SheetRow, column: number, typed: string, signal: AbortSignal): EditVerdict | Promise<EditVerdict> => {
        const read = row.judge(typed, column, error => this.#words.formulaUnreadable(error));
        const { sheet } = row;
        const grid = this.#grid;
        // A Sheet deleted under its open edit refuses the entry itself, in onEdit.
        if (read.kind !== 'accept' || grid?.readEditText() === undefined || !this.#workbook.sheets.includes(sheet)) return read;
        const broken = this.#workbook.judgeEntry(sheet.name, new CellAddress(row.index, column), typed);
        if (broken?.raisesErrorAlert !== true) return read;
        const { style } = broken.errorAlert;
        return style === 'stop' ? { kind: 'reject', message: alertSentence(broken, this.#words) } : this.#ask(grid, broken, style, signal);
    };

    // Asks whether an entry that breaks `broken` goes in (ADR-0773 section 3). The keyboard is on the question before this returns,
    // so the key after the one that committed answers it, however fast it comes; and back on the editor before the answer is
    // given, where what the grid held meanwhile is taken again.
    #ask(grid: GridHandle<SheetRow>, broken: DataValidation, style: 'warning' | 'information', signal: AbortSignal): Promise<EditVerdict> {
        const words = this.#words;
        const { title, text } = alertOf(broken, words);
        const drop = { label: words.rule('label.cancel'), answer: 'drop' } as const;
        const buttons = style === 'warning'
            ? [{ label: words.validation('yes'), answer: 'enter' }, { label: words.validation('no'), answer: 'edit' }, drop] as const
            : [{ label: words.rule('label.ok'), answer: 'enter' }, drop] as const;
        return new Promise(resolve => {
            const settle = (verdict: EditVerdict): void => {
                signal.removeEventListener('abort', gone);
                if (this.#alert === alert) this.#alert = undefined;
                grid.returnKeyboard(alert.element);
                alert.element.remove();
                resolve(verdict);
            };
            // The commit was called off, as another document opened calls it off: nobody waits for the answer.
            const gone = (): void => { settle({ kind: 'discard' }); };
            const alert: SheetAlert = new SheetAlert(this.#element.ownerDocument, {
                name: words.validation('title'), title, text: style === 'warning' ? `${text}\n\n${words.validation('continue')}` : text, style,
            }, buttons, style === 'warning' ? 1 : 0, answer => {
                settle(answer === 'enter' ? { kind: 'accept' } : answer === 'edit' ? { kind: 'reject', message: alertSentence(broken, words) } : { kind: 'discard' });
            });
            signal.addEventListener('abort', gone);
            this.#alert = alert;
            this.#element.append(alert.element);
            grid.handKeyboardTo(alert.first, { preventScroll: true });
            // Typed in the Formula Bar, the entry left the keyboard on a field the grid takes no keyboard from.
            const active = this.#element.ownerDocument.activeElement;
            if (active !== alert.first && this.#element.contains(active)) alert.first.focus({ preventScroll: true });
        });
    }

    // What the grid is told of the validations and the Annotations of the Sheet shown: nothing where it has none, so that the grid
    // hears no pointer for messages there are none of.
    #validationOptions(): ValidationOptions {
        const { sheet } = this.#source;
        const { dataValidations: validations, annotations } = sheet;
        const marks = this.#cellMarks();
        if (validations.length === 0 && annotations.length === 0) return marks === undefined ? {} : marks;
        const words = this.#words;
        const zone = this.#zoneOf(this.#options);
        const reading = this.#circled.has(sheet) ? this.#circleReading : undefined;
        const held = this.#validationMarks;
        if (held?.validations === validations && held.annotations === annotations && held.reading === reading && held.words === words && held.zone === zone
            && held.marks === marks) return held.options;
        const breaks = (row: SheetRow, column: GridColumn<SheetRow>): boolean => reading !== undefined && row.sheet === sheet && sheet.breaksValidation(addressOf(row, column));
        const ofValidation = (row: SheetRow, column: GridColumn<SheetRow>): string | undefined => {
            const validation = sheet.dataValidationAt(addressOf(row, column));
            if (validation === undefined) return undefined;
            if (breaks(row, column)) return alertSentence(validation, words);
            // An Input Message is the selected cell's: a pointer resting on another shows none, as Excel shows none.
            const focus = this.#grid?.readView().selection.focus;
            const focused = focus === undefined ? undefined : this.#source.places.address(focus);
            return focused?.equals(addressOf(row, column)) === true ? inputMessageOf(validation) : undefined;
        };
        const momentOf = (comment: CellComment): string => momentText(comment.posted, zone, sheet.culture);
        const options: ValidationOptions = {
            // Data that breaks its rule shows as that on a cell a Board marks too, and the message says both.
            ...(reading === undefined ? marks : { cellState: (row, column) => (breaks(row, column) ? 'error' : marks === undefined ? 'normal' : marks.cellState(row, column)) }),
            cellMessage: (row, column) => {
                if (row.sheet !== sheet) return undefined;
                const annotation = sheet.annotationAt(addressOf(row, column));
                return joined([ofValidation(row, column), annotation === undefined ? undefined : annotationMessage(annotation, words, momentOf), marks?.cellMessage(row, column)]);
            },
        };
        this.#validationMarks = { validations, annotations, reading, words, zone, marks, options };
        return options;
    }

    // The Data Validation item's list, Excel's (ADR-0773 section 7).
    #validationMenu(): SheetToolbarChoice[] {
        const words = this.#words;
        const { sheet } = this.#source;
        const circle = (on: boolean): void => {
            if (this.#circled.has(sheet) === on) return;
            if (on) this.#circled.add(sheet);
            else this.#circled.delete(sheet);
            this.#grid?.update(this.#gridOptions());
            if (on) this.#tell(words.validation('circled'), { outlivesMove: true });
        };
        return [
            this.#choice(words.validation('menu.open'), () => { this.#openValidationDialog(); }, { opensPopover: true }),
            this.#choice(words.validation('menu.circle'), () => { circle(true); }, { selected: this.#circled.has(sheet) }),
            this.#choice(words.validation('menu.clearCircles'), () => { circle(false); }),
        ];
    }

    // The Data Validation dialog over the Selection, on the validation of the Focus's cell. OK sets it on every cell selected,
    // and on every other cell with the settings it opened on where that is asked, as one step where anything changed.
    #openValidationDialog(): void {
        this.#onRules('selection', ({ grid, sheet, selection, ranges }) => {
            const words = this.#words;
            const focus = selection.focus === undefined ? undefined : this.#source.places.address(selection.focus);
            const opened = focus === undefined ? undefined : sheet.dataValidationAt(focus);
            const { found, gaps } = validationsOver(sheet, ranges);
            const mixed = opened === undefined ? found.length > 0 : gaps || found.length > 1;
            const hasAlike = opened !== undefined && !opened.ranges.every(range => ranges.some(each => each.contains(range.first) && each.contains(range.last)));
            const draft = new SheetValidationDraft(ranges, sheet.culture, opened);
            const panel: SheetValidationPanel = new SheetValidationPanel(this.#element.ownerDocument, words, draft, mixed, hasAlike, {
                ok: validation => {
                    if (this.#rulesDialog?.panel !== panel) return undefined;
                    // The cells already say so: no step is recorded.
                    const same = !mixed && (opened === undefined ? validation.isEmpty : opened.saysAs(validation));
                    const reached = draft.alike && opened !== undefined ? [validation.over(opened.ranges)] : [];
                    const refused = same ? undefined : this.#setRules(sheet, ...reached.map(each => SheetEdit.setDataValidation(each)), SheetEdit.setDataValidation(validation));
                    if (refused === undefined) this.#endRulesDialog();
                    return refused;
                },
                cancel: () => { if (this.#rulesDialog?.panel === panel) this.#endRulesDialog(); },
            });
            this.#showRulesDialog(grid, selection, panel, words.validation('title'), () => panel.element);
        });
    }

    // ---- Notes and Comments (ADR-0776) ----

    // The Comments item's list, as ADR-0776 section 4 has it.
    #annotationMenu(): SheetToolbarChoice[] {
        const words = this.#words;
        const opens = { opensPopover: true } as const;
        return [
            this.#choice(words.command('newComment'), () => { this.#openAnnotation('thread'); }, opens),
            this.#choice(words.command('newNote'), () => { this.#openAnnotation('note'); }, opens),
            this.#choice(words.annotation('menu.delete'), () => {
                this.#onAnnotations(({ sheet, selection }) => {
                    const ranges = selection.ranges.map(this.#rangeOf);
                    if (!sheet.annotations.some(({ address }) => ranges.some(range => range.contains(address)))) return 'noneSelected';
                    if (!this.#refusedByProtection()) this.#perform(SheetEdit.clearAnnotations(ranges));
                    return undefined;
                });
            }),
            this.#choice(words.annotation('menu.previous'), () => { this.#stepAnnotation(true); }),
            this.#choice(words.annotation('menu.next'), () => { this.#stepAnnotation(false); }),
        ];
    }

    // What the Context Menu offers for the Focus's cell: each command acts on what the cell had as the menu opened, or says that
    // it has changed.
    #annotationActions(): SheetContextActions['annotation'] {
        const { sheet } = this.#source;
        const focus = this.#grid?.readView().selection.focus;
        const address = focus === undefined ? undefined : this.#source.places.address(focus);
        if (address === undefined) return [];
        const opened = this.#cellRead(sheet, address);
        return annotationCommands(opened.annotation).map(command => ({
            command,
            invoke: () => {
                switch (command) {
                    case 'newComment':
                    case 'replyToComment':
                        this.#openAnnotation('thread');
                        return;
                    case 'newNote':
                    case 'editNote':
                        this.#openAnnotation('note');
                        return;
                    case 'deleteComment':
                    case 'deleteNote':
                        this.#onAnnotations(({ sheet: now, address: at }) => {
                            if (now !== sheet || !at.equals(address) || !sameRead(this.#cellRead(now, at), opened)) return 'changed';
                            if (!this.#refusedByProtection()) this.#perform(SheetEdit.clearAnnotations([new CellRange(at)]));
                            return undefined;
                        });
                        return;
                    default: unreachable(command);
                }
            },
        }));
    }

    // What a command of Notes and Comments acts on: the Sheet shown, the Selection as the grid holds it now and its Focus's cell. `act`
    // answers why it did nothing, which the notice says; refused while an edit is open and where no cell is selected.
    #onAnnotations(act: (over: { readonly grid: GridHandle<SheetRow>; readonly sheet: Sheet; readonly selection: GridSelection; readonly address: CellAddress }) => SheetAnnotationRefusal | undefined): void {
        const grid = this.#grid;
        if (grid === undefined) return;
        const { selection } = grid.readView();
        const refused = selection.focus === undefined ? 'noCell' : this.#editing ? 'editing'
            : act({ grid, sheet: this.#source.sheet, selection, address: this.#source.places.address(selection.focus) });
        if (refused !== undefined) this.#tell(this.#words.annotationRefused(refused), { outlivesMove: true });
    }

    // Moves the Focus to the Annotation after the Focus's cell, or before it, going round. One on a hidden row or column is passed over,
    // as the grid shows no cell for it.
    #stepAnnotation(previous: boolean): void {
        this.#onAnnotations(({ sheet, address }) => {
            const { places } = this.#source;
            const to = annotationStep(sheet.annotations.filter(cell => places.position(cell.address) !== undefined), address, previous);
            if (to === undefined) return 'none';
            this.#select(new CellRange(to.address));
            return undefined;
        });
    }

    // Opens what the Focus's cell has, a Note or a Comment Thread, or a new one of `kind` where it has none (ADR-0776 section 4). On
    // a Protected Sheet what is there is shown to be read, and nothing new is begun.
    #openAnnotation(kind: SheetAnnotationKey): void {
        this.#onAnnotations(({ grid, sheet, selection, address }) => {
            const opened = sheet.annotationAt(address);
            if (opened === undefined && this.#refusedByProtection()) return undefined;
            if (opened === undefined ? kind === 'note' : opened.kind === 'note') this.#openNote(grid, sheet, selection, address, opened?.kind === 'note' ? opened : undefined);
            else this.#openThread(grid, sheet, selection, address, opened?.kind === 'thread' ? opened : undefined);
            return undefined;
        });
    }

    #openNote(grid: GridHandle<SheetRow>, sheet: Sheet, selection: GridSelection, address: CellAddress, opened: CellNote | undefined): void {
        const words = this.#words;
        const author = this.#options.commentAuthor;
        // What was read as the panel opened stands against the cell until it closes: another's words are not written over unseen.
        const against = this.#cellRead(sheet, address);
        // As Excel's begins, where the Consumer said who is writing: the name on a line of its own.
        const begins = author === undefined ? '' : `${author.name}:\n`;
        const panel: SheetNotePanel = new SheetNotePanel(this.#element.ownerDocument, words, opened === undefined ? begins : opened.text, sheet.isProtected, {
            ok: text => {
                if (this.#annotationPanel?.panel !== panel) return undefined;
                if (text.trim() === '' || (opened === undefined && text.trim() === begins.trim())) return words.annotationRefused('empty');
                const refused = opened?.text === text ? undefined
                    : this.#annotate(sheet, address, against, { kind: 'note', author: opened === undefined ? this.#commentAuthor().name : opened.author, text });
                if (refused === undefined) this.#endAnnotationPanel();
                return refused;
            },
            cancel: () => { if (this.#annotationPanel?.panel === panel) this.#endAnnotationPanel(); },
        });
        this.#showAnnotation(grid, selection, panel, words.annotationTitle('note', address), () => panel.element);
    }

    #openThread(grid: GridHandle<SheetRow>, sheet: Sheet, selection: GridSelection, address: CellAddress, opened: CommentThread | undefined): void {
        const words = this.#words;
        // What the panel shows, and the cell as it was read then, which every action is taken against.
        let shown = opened;
        let against = this.#cellRead(sheet, address);
        let editing: ((open: boolean) => void) | undefined;
        const zone = this.#zoneOf(this.#options);
        // Puts `next` in place of what the panel shows; where the cell has something else by now, the panel shows that instead.
        const put = (next: CommentThread | undefined): string | undefined => {
            if (this.#annotationPanel?.panel !== panel) return undefined;
            const refused = this.#annotate(sheet, address, against, next);
            const now = this.#cellRead(sheet, address);
            if (refused === undefined) {
                shown = next;
                against = now;
            }
            else if (now.annotation?.kind !== 'note' && !sameRead(now, against)) {
                shown = now.annotation;
                against = now;
                panel.show(shown);
            }
            return refused;
        };
        const done = (refused: string | undefined): string | undefined => {
            if (refused === undefined && this.#annotationPanel?.panel === panel) this.#endAnnotationPanel();
            return refused;
        };
        const panel: SheetThreadPanel = new SheetThreadPanel(this.#element.ownerDocument, words, opened, {
            isOwn: comment => sameCommentAuthor(comment.author, this.#commentAuthor()),
            moment: comment => momentText(comment.posted, zone, sheet.culture),
            readOnly: sheet.isProtected,
        }, {
            post: text => {
                if (text.trim() === '') return words.annotationRefused('empty');
                const comment: CellComment = { author: this.#commentAuthor(), posted: new Date().toISOString(), text };
                return done(put({ kind: 'thread', resolved: false, comments: [...(shown === undefined ? [] : shown.comments), comment] }));
            },
            edit: (at, text) => {
                if (shown === undefined) return undefined;
                if (text.trim() === '') return words.annotationRefused('empty');
                if (shown.comments[at]?.text === text) return undefined;
                const refused = put({ ...shown, comments: shown.comments.map((comment, index) => (index === at ? { ...comment, text } : comment)) });
                if (refused === undefined) panel.show(shown);
                return refused;
            },
            resolve: resolved => {
                if (shown === undefined) return undefined;
                const refused = put({ ...shown, resolved });
                if (refused !== undefined || resolved) return done(refused);
                panel.show(shown);
                panel.takeKeyboard();
                return undefined;
            },
            remove: () => done(put(undefined)),
            cancel: () => { if (this.#annotationPanel?.panel === panel) this.#endAnnotationPanel(); },
            editing: open => { editing?.(open); },
        });
        this.#showAnnotation(grid, selection, panel, words.annotationTitle('thread', address), context => {
            editing = context.innerPopupChanged;
            return panel.element;
        });
    }

    #showAnnotation(grid: GridHandle<SheetRow>, selection: GridSelection, panel: SheetNotePanel | SheetThreadPanel, title: string, mount: Parameters<GridHandle<SheetRow>['openPopover']>[0]): void {
        this.#endFormatCells();
        this.#endChoices();
        this.#clearNotice();
        // Beside its cell, which is seen while something is said about it.
        if (!grid.openPopover(mount, title, undefined, 'besideFocus')) return;
        this.#annotationPanel = { panel, selection };
        panel.takeKeyboard();
    }

    // Ends a Note's or a thread's panel where it stands, as the rule dialog is ended.
    #endAnnotationPanel(): void {
        const standing = this.#annotationPanel;
        if (standing === undefined) return;
        this.#annotationPanel = undefined;
        if (this.#gridElement.contains(standing.panel.element)) this.#grid?.closePopover();
    }

    // What a panel's actions are taken against: what the cell says and what is said about it.
    #cellRead(sheet: Sheet, address: CellAddress): CellRead {
        return { annotation: sheet.annotationAt(address), entry: sheet.getEntryText(address) };
    }

    // Puts `next` on the cell, or takes what it has away, as one step; the words of a refusal, or `undefined`. What the user saw is what
    // was read as the panel showed it, so a cell with something else by now, or moved from there, keeps what it has.
    #annotate(sheet: Sheet, address: CellAddress, against: CellRead, next: CellAnnotation | undefined): string | undefined {
        if (this.#editing) return this.#words.annotationRefused('editing');
        if (!sameRead(this.#cellRead(sheet, address), against)) return this.#words.annotationRefused('changed');
        const edit = next === undefined ? SheetEdit.clearAnnotations([new CellRange(address)]) : SheetEdit.annotate(address, next);
        const refusal = this.#workbook.check(sheet.name, edit);
        if (refusal !== undefined) return this.#refusalWords(refusal, sheet);
        this.#perform(edit, undefined, undefined, sheet);
        return undefined;
    }

    // Who is writing: the Consumer's to say, and "Author" where it did not (ADR-0776 section 5).
    #commentAuthor(): CommentAuthor {
        return this.#options.commentAuthor ?? { name: this.#words.annotation('author') };
    }

    // A cell's list of allowed values under it (ADR-0773 section 4), the value it holds chosen. Choosing one enters it as one step.
    #openValidationList(press: GridCellButtonPress<SheetRow>, sheet: Sheet, address: CellAddress): void {
        const selection = this.#grid?.readView().selection;
        if (selection === undefined || !hasDropDown(sheet.dataValidationAt(address))) return;
        const words = this.#words;
        const choices = sheet.validationChoices(address);
        if (choices === undefined || choices.length === 0) {
            this.#tell(words.validation(choices === undefined ? 'listWaits' : 'listEmpty'));
            return;
        }
        const now = sheet.getValue(address);
        const widthPx = this.#columns.widthPxOf(address.column);
        const panel: SheetListPanel = new SheetListPanel(this.#element.ownerDocument, words.validation('list'), choices.map(({ text }) => text),
            now === undefined ? -1 : choices.findIndex(({ value }) => value.equals(now)), widthPx, at => {
                if (this.#validationList?.panel !== panel) return;
                this.#endValidationList();
                this.#enterChoice(sheet, address, elementAt(choices, at));
            });
        this.#endFormatCells();
        this.#endChoices();
        this.#clearNotice();
        if (!press.openPopover(() => panel.element, words.validation('list'), () => {
            if (this.#validationList?.panel === panel) this.#validationList = undefined;
        })) return;
        this.#validationList = { panel, selection };
        panel.takeKeyboard();
    }

    // Enters a value chosen from a cell's list, as one step with the Number Format it comes with where the cell has none of its
    // own. It is not judged, being one of the values allowed; one the list no longer holds, its source having moved on
    // while it stood open, is not entered.
    #enterChoice(sheet: Sheet, address: CellAddress, choice: ValidationChoice): void {
        if (sheet.validationChoices(address)?.some(({ value }) => value.equals(choice.value)) !== true) {
            this.#tell(this.#words.validation('listMoved'), { outlivesMove: true });
            return;
        }
        const formats = !choice.format.isGeneral && sheet.getNumberFormat(address).isGeneral;
        const edits = [
            ...(formats ? [SheetEdit.setNumberFormat(new CellRange(address), choice.format)] : []),
            SheetEdit.setEntries([[address, Entry.fromValue(choice.value)]]),
        ];
        const refusal = edits.map(edit => this.#workbook.check(sheet.name, edit)).find(each => each !== undefined);
        if (refusal !== undefined) {
            this.#tell(this.#refusalWords(refusal, sheet), { outlivesMove: true });
            return;
        }
        this.#performAll(edits, [new CellRange(address)], sheet);
    }

    // Ends a cell's list where it stands, as a column's AutoFilter popover is ended.
    #endValidationList(): void {
        const standing = this.#validationList;
        if (standing === undefined) return;
        this.#validationList = undefined;
        if (this.#gridElement.contains(standing.panel.element)) this.#grid?.closePopover();
    }

    // The Freeze Panes menu, Excel's three choices in its order (ADR-0730 section 4): the first unfreezes where the Sheet
    // shown has a pane frozen, and with the Focus at A1 freezes nothing and says so.
    #freezeChoices(): SheetToolbarChoice[] {
        const sheet = this.#source.sheet;
        const words = this.#words;
        const frozen = sheet.frozenRows > 0 || sheet.frozenColumns > 0;
        const first = frozen
            ? this.#choice(words.freezeChoice('unfreezePanes'), () => { this.#freezeByUser(0, 0); })
            : this.#choice(words.freezeChoice('freezePanes'), () => {
                const focus = this.#grid?.readView().selection.focus;
                // The Sheet's rows above the Focus and columns left of it, hidden ones among them (ADR-0731 section 6).
                const at = focus === undefined ? undefined : this.#source.places.address(focus);
                if (at === undefined || (at.row === 0 && at.column === 0)) {
                    this.#tell(words.nothingToFreeze);
                    return;
                }
                this.#freezeByUser(at.row, at.column);
            });
        return [
            first,
            this.#choice(words.freezeChoice('freezeTopRow'), () => { this.#freezeByUser(1, 0); }),
            this.#choice(words.freezeChoice('freezeFirstColumn'), () => { this.#freezeByUser(0, 1); }),
        ];
    }

    #focusIsMerged(): boolean {
        const focus = this.#grid?.readView().selection.focus;
        const { places, sheet } = this.#source;
        return focus !== undefined && sheet.mergedCells.at(places.place(focus)) !== undefined;
    }

    // Cells the user merges or unmerges from the toolbar or the Context Menu (ADR-0877 section 2), over each range of the Selection.
    #mergeByUser(kind: SheetMergeChoice): void {
        const selection = this.#grid?.readView().selection;
        if (selection === undefined || selection.isEmpty) return;
        if (this.#editing) {
            this.#tell(this.#words.toolbarWhileEditing);
            return;
        }
        this.#merge(kind, selection.ranges.map(this.#rangeOf));
    }

    // `ranges` merged or unmerged as one step, after the change of their formats `first` where one is made with it. A merge that
    // would discard values is asked about first, in Excel's words, and one refused says why; neither changes anything.
    #merge(kind: SheetMergeChoice, ranges: readonly CellRange[], first?: { readonly change: CellFormatChange; readonly widenOver: readonly CellRange[] | undefined }): void {
        const { sheet } = this.#source;
        const across = kind === 'mergeAcross';
        const center = kind === 'mergeCenter';
        const editFor = (discardOthers: boolean): SheetEdit => (kind === 'unmergeCells' ? SheetEdit.unmergeCells(ranges) : SheetEdit.mergeCells(ranges, { across, center, discardOthers }));
        const done = (edit: SheetEdit): void => {
            this.#performAll(first === undefined ? [edit] : [SheetEdit.setCellFormat(ranges, first.change), edit], first?.widenOver, sheet);
        };
        const refusal = this.#workbook.check(sheet.name, editFor(false));
        if (refusal === undefined) {
            done(editFor(false));
            return;
        }
        if (refusal.reason !== 'mergeWouldDiscard') {
            this.#tell(this.#refusalWords(refusal));
            return;
        }
        this.#openChoices(this.#words.mergeWarning('title'), [
            this.#choice(this.#words.mergeWarning('merge'), () => { done(editFor(true)); }, { selected: true }),
            this.#choice(this.#words.mergeWarning('cancel'), () => { /* nothing is merged */ }),
        ], undefined);
        this.#tell(this.#words.mergeWarningSaid(discardedBy(sheet, ranges, across)));
    }

    // A sort the user asks for from the toolbar or the Context Menu (ADR-0732 sections 3 and 4): over one range of the
    // Selection, from one cell its current region, the first row a header where it looks like one; the Sort Warning
    // first where data stands beside a range of more than one cell; Custom Sort… opens the Sort dialog on what it found.
    #sortByUser(kind: SheetSortChoice): void {
        const grid = this.#grid;
        const selection = grid?.readView().selection;
        if (grid === undefined || selection === undefined || selection.isEmpty) return;
        if (this.#editing) {
            this.#tell(this.#words.sortWhileEditing);
            return;
        }
        if (selection.ranges.length > 1) {
            this.#tell(this.#words.sortMultipleSelections);
            return;
        }
        const sheet = this.#source.sheet;
        const places = this.#source.places;
        const only = selection.ranges[0];
        const focus = selection.focus === undefined ? undefined : places.address(selection.focus);
        if (only === undefined || focus === undefined) return;
        const target = sortTargetOf(sheet, this.#rangeOf(only), this.#workbook.size.lastCell);
        if (target === undefined) {
            this.#tell(this.#words.sortNothing);
            return;
        }
        const sortOver = (range: CellRange): void => {
            const header = guessesHeader(sheet, range);
            if (kind === 'custom') {
                this.#openSortDialog(sheet, range, header, focus.column);
                return;
            }
            const refused = this.#sortRange(sheet, range, [{ column: focus.column, descending: kind === 'descending' }], { header });
            if (refused !== undefined) this.#tell(refused);
        };
        const wider = target.wider;
        if (wider === undefined) {
            sortOver(target.range);
            return;
        }
        // Excel's Sort Warning: expanding is the choice the keys start on.
        this.#openChoices(this.#words.sortWarning('title'), [
            this.#choice(this.#words.sortWarning('expand'), () => { sortOver(wider); }, { selected: true, opensPopover: kind === 'custom' }),
            this.#choice(this.#words.sortWarning('continue'), () => { sortOver(target.range); }, { opensPopover: kind === 'custom' }),
        ], undefined);
        this.#tell(this.#words.sortWarning('said'));
    }

    // Sorts `range` of `sheet` as one step, the Selection left where it stood; the words of a refusal, or `undefined`.
    #sortRange(sheet: Sheet, range: CellRange, levels: readonly SortLevel[], options: SortOptions): string | undefined {
        const edit = SheetEdit.sort(range, levels, options);
        const refusal = this.#workbook.check(sheet.name, edit);
        if (refusal?.reason === 'sheetProtected') return this.#words.sortProtected(sheet.name);
        if (refusal !== undefined) return this.#refusalWords(refusal, sheet);
        this.#perform(edit, undefined, undefined, sheet);
        return undefined;
    }

    // The Sort dialog (ADR-0732 section 5) over `range`, in the grid's popover frame, opened on one level, the Focus's
    // column A to Z, and the header guessed. OK sorts and closes it, or shows why not and stays; a Selection moved or
    // another Sheet shown ends it, as each ends Format Cells.
    #openSortDialog(sheet: Sheet, range: CellRange, header: boolean, focusColumn: number): void {
        const grid = this.#grid;
        const selection = grid?.readView().selection;
        if (grid === undefined || selection === undefined) return;
        const columns: SheetSortColumn[] = [];
        for (let column = range.first.column; column <= range.last.column; column++) {
            const top = sheet.getValue(new CellAddress(range.first.row, column));
            let numeric = false;
            for (let row = range.first.row + 1; row <= range.last.row; row++) {
                const value = sheet.getValue(new CellAddress(row, column));
                if (value === undefined) continue;
                numeric = value.kind === 'number';
                break;
            }
            columns.push({ column, letters: CellAddress.columnName(column), header: top?.kind === 'text' ? top.text : undefined, numeric });
        }
        const panel: SheetSortPanel = new SheetSortPanel(this.#element.ownerDocument, this.#words, columns,
            { levels: [{ column: focusColumn, descending: false }], header, caseSensitive: false }, {
                ok: choices => {
                    if (this.#sortDialog?.panel !== panel) return undefined;
                    if (this.#editing) return this.#words.sortWhileEditing;
                    const refused = this.#sortRange(sheet, range, choices.levels, { header: choices.header, caseSensitive: choices.caseSensitive });
                    if (refused === undefined) this.#endSortDialog();
                    return refused;
                },
                cancel: () => { if (this.#sortDialog?.panel === panel) this.#endSortDialog(); },
            });
        this.#endFormatCells();
        this.#endChoices();
        this.#clearNotice();
        if (!grid.openPopover(() => panel.element, this.#words.sortDialog('title'))) return;
        this.#sortDialog = { panel, sheet, selection };
        panel.takeKeyboard();
    }

    // Ends the Sort dialog where it stands: the grid's popover closes and gives the keyboard back. One the grid already
    // closed, by Escape or a press elsewhere, has left its frame, and only the record goes.
    #endSortDialog(): void {
        const standing = this.#sortDialog;
        if (standing === undefined) return;
        this.#sortDialog = undefined;
        if (this.#gridElement.contains(standing.panel.element)) this.#grid?.closePopover();
    }

    // Panes a user's choice sets on the Sheet shown: refused while an edit is open, as every Toolbar Item is.
    #freezeByUser(rows: number, columns: number): void {
        if (this.#editing) {
            this.#tell(this.#words.toolbarWhileEditing);
            return;
        }
        this.#freeze(this.#source.sheet, rows, columns);
    }

    // A colour control's list: the choice that takes the colour away, then the Office theme's colours and the ten
    // standard ones, as Format Cells offers them, the Focus cell's own marked (`undefined` where it has none). Each
    // sets through the Home tab buttons' widening.
    #colourChoices(takenAway: string, focus: CellColour | undefined, changeOf: (chosen: CellColour) => CellFormatChange): SheetToolbarChoice[] {
        const set = (chosen: CellColour) => (): void => { this.#formatByUser(() => changeOf(chosen), widensAsAHomeTabButtonDoes); };
        const swatches = [...formatCellsOffer.themeColours.flat(), ...formatCellsOffer.standardColours];
        return [
            // Automatic, which the Fill's change reads as No Fill.
            this.#choice(takenAway, set(automaticColour()), { selected: focus === undefined }),
            ...swatches.map(swatch => this.#choice(this.#words.swatchName(swatch), set(swatch.colour), {
                swatch: swatch.colour, selected: focus?.equals(swatch.colour) === true,
            })),
        ];
    }

    // The Number Format list: Excel's categories in Excel's order, each setting what Format Cells' Number tab sets when
    // the category is chosen with its defaults. Special is not on Excel's ribbon list, and More Number Formats… opens Format Cells.
    #numberFormatChoices(shown: NumberFormatCategory): SheetToolbarChoice[] {
        const culture = this.#source.sheet.culture;
        const choices: SheetToolbarChoice[] = [];
        for (const { category } of formatCellsOffer.categories) {
            if (category === 'special') continue;
            if (category === 'custom') {
                choices.push(this.#choice(this.#words.toolbarMoreNumberFormats, () => { this.#openFormatCells(); }, { opensPopover: true }));
                continue;
            }
            const label = this.#words.categoryName(category);
            const numberFormat = NumberFormat.parse(defaultCodeOf(category, culture));
            choices.push(this.#choice(label, () => {
                this.#formatByUser(() => new CellFormatChange({ numberFormat }), widensAsAHomeTabButtonDoes);
            }, { selected: category === shown }));
        }
        return choices;
    }

    // A Toolbar Item's list, in the grid's popover frame (ADR-0100, ADR-0050 item 16), the keyboard on the choice the
    // Focus cell has. A choice closes the frame, which gives the keyboard back to the grid, and is then made; one that
    // opens a popover in the list's place is made first, so what it opens takes the frame, and the list is closed
    // after it only where nothing took its place. The list reads the Selection and the Sheet it was opened over: a
    // Selection moved, another Sheet shown or an operation run ends it, as each ends Format Cells. An edit open at the
    // opening shows nothing, and the notice says why.
    #openChoices(title: string, choices: readonly SheetToolbarChoice[], keyTipRow: number | undefined): void {
        const grid = this.#grid;
        const selection = grid?.readView().selection;
        if (grid === undefined || selection === undefined) return;
        if (this.#editing) {
            this.#tell(this.#words.toolbarWhileEditing);
            return;
        }
        const panel: SheetChoicesPanel = new SheetChoicesPanel(this.#element.ownerDocument, title, choices, {
            chosen: choice => {
                if (this.#choices?.panel !== panel) return;
                if (!choice.opensPopover) this.#endChoices();
                else this.#choices = undefined;
                if (this.#editing) this.#tell(this.#words.toolbarWhileEditing);
                else choice.choose();
                if (this.#gridElement.contains(panel.element)) grid.closePopover();
                // The face sets what was chosen last, though the choice changed nothing.
                this.#paintToolbar();
            },
        });
        this.#endFormatCells();
        this.#endChoices();
        this.#clearNotice();
        if (!grid.openPopover(() => panel.element, title)) return;
        this.#choices = { panel, selection, keyTipRow };
        panel.takeKeyboard();
    }

    // Ends a Toolbar Item's list where it stands: the grid's popover closes and gives the keyboard back. One the grid
    // already closed, by Escape or a press elsewhere, has left its frame, and only the record goes.
    #endChoices(): void {
        this.#endSortDialog();
        this.#endRulesDialog();
        this.#endValidationList();
        // A list a Chrome draws ends with it.
        this.#toolbar.endLists();
        const standing = this.#choices;
        if (standing === undefined) return;
        this.#choices = undefined;
        if (this.#gridElement.contains(standing.panel.element)) this.#grid?.closePopover();
    }

    // A Toolbar Item pressed: its change of the Focus cell's format on the Selection, widening as Excel's Home tab
    // buttons do, or Format Cells… opened. An edit open at the press, whatever the last pass showed, changes nothing,
    // and the notice says why.
    #toolbarPressed(act: ((focused: CellFormat) => CellFormatChange) | 'formatCells' | 'filter' | 'merge'): void {
        if (this.#editing) {
            this.#tell(this.#words.toolbarWhileEditing);
            return;
        }
        if (act === 'formatCells') this.#openFormatCells();
        else if (act === 'filter') this.#toggleAutoFilterByUser();
        else if (act === 'merge') this.#mergeByUser(this.#focusIsMerged() ? 'unmergeCells' : 'mergeCenter');
        else this.#formatByUser(act, widensAsAHomeTabButtonDoes);
    }

    // A press on a tab shows its Sheet; the keyboard stays in the grid, where the next key acts on it. A name being
    // edited on another tab is committed first, and a menu closes.
    readonly #onTabPressed = (sheet: Sheet): void => {
        if (!this.#workbook.sheets.includes(sheet) || this.#refusedSwitch(true)) return;
        if (this.#tabs.renaming === sheet) return;
        this.#leaveTabGestures('grid');
        this.#sayLeftOrClear();
        if (sheet !== this.#source.sheet) {
            this.#showSheet(sheet);
            this.#raiseDocument();
        }
        // Pressed while the keyboard is on the tab list, it moves with the selection, as the list's keys move it.
        if (this.#tabs.holdsKeyboard) this.#tabs.focus(sheet);
    };

    // + adds a Sheet after the one shown, as Excel's button does.
    readonly #onTabAdded = (): void => { this.#addSheet(false); };

    // The keys on the tab list, where Tab put the keyboard: ← and → select the tab before or after, Home and End the
    // first and the last, the keyboard staying on the tab selected; Escape or Enter gives it back to the grid.
    readonly #onTabListKey = (event: KeyboardEvent): boolean => {
        // Shift+F10 and the menu key open the tab's menu, the keyboard coming back to the tab when it closes; taken
        // on the key, so the browser raises no context menu of its own after it.
        if ((event.key === 'F10' && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) || (event.key === 'ContextMenu' && !event.shiftKey)) {
            this.#openTabMenu(this.#source.sheet, true);
            return true;
        }
        if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return false;
        const sheets = this.#shownSheets;
        const at = sheets.indexOf(this.#source.sheet);
        switch (event.key) {
            case 'ArrowLeft':
            case 'ArrowRight':
            case 'Home':
            case 'End': {
                if (this.#refusedSwitch()) return true;
                const to = event.key === 'Home' ? 0 : event.key === 'End' ? sheets.length - 1 : at + (event.key === 'ArrowLeft' ? -1 : 1);
                const sheet = sheets[to];
                if (sheet === undefined) return true;
                this.#clearNotice();
                if (sheet !== this.#source.sheet) {
                    this.#showSheet(sheet);
                    this.#raiseDocument();
                }
                this.#tabs.focus(sheet);
                return true;
            }
            case 'Escape':
            case 'Enter':
                this.#grid?.focus();
                return true;
            default:
                return false;
        }
    };

    // Ctrl+PageUp and Ctrl+PageDown show the Sheet before or after the one shown, never past the first or the last;
    // Shift+F11 adds a Sheet before it. Claimed from the browser wherever in the Sheet the keyboard is.
    readonly #onSheetKey = (event: KeyboardEvent): void => {
        const grid = this.#grid;
        if (isImeKey(event) || grid === undefined) return;
        if (this.#toolbarKey(event)) return;
        const key = grid.keyName(event);
        const step = sheetTabStepOf(key);
        if (step === undefined && key !== sheetTabKeys.insert) {
            this.#onCellKey(event, key);
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (step === undefined) {
            this.#addSheet(true);
            return;
        }
        if (this.#refusedSwitch(true)) return;
        // A hidden Sheet is passed over (ADR-0735 section 4).
        const sheets = this.#shownSheets;
        const sheet = sheets[sheets.indexOf(this.#source.sheet) + step];
        if (sheet === undefined) return;
        this.#clearNotice();
        const onTabs = this.#tabs.holdsKeyboard;
        this.#showSheet(sheet);
        this.#raiseDocument();
        if (onTabs) this.#tabs.focus(sheet);
    };

    // The Sheet Toolbar's keys (ADR-0100), while it is shown: the Alt key alone and F10 start the KeyTips where the grid
    // takes keys; while an edit is open they start nothing, and the browser's menu does not open from them either, which
    // would take the keyboard from the edit (ADR-0450's run, 2026-11-02: Chrome's did). Escape in a list a KeyTip opened
    // goes back to its row's KeyTips, as Excel's does (R2 (b)). Answers whether the key was one of them.
    #toolbarKey(event: KeyboardEvent): boolean {
        if (this.#options.showToolbar !== true) return false;
        const target = event.target;
        // While the KeyTips stand every key typed on the band is theirs, a key the Sheet would claim among them.
        if (this.#toolbar.showsKeyTips && target === this.#toolbar.band) return true;
        const choices = this.#choices;
        const keyTipRow = choices?.keyTipRow;
        if (event.key === 'Escape' && keyTipRow !== undefined && target instanceof Node && choices?.panel.element.contains(target) === true) {
            event.preventDefault();
            event.stopPropagation();
            this.#endChoices();
            this.#toolbar.backToKeyTips(keyTipRow);
            return true;
        }
        const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey;
        if (event.key === 'Alt') {
            this.#altAlone = plain && this.#takesGridKeys(target);
            return this.#altAlone;
        }
        // Any other key between an Alt's press and its release: that Alt is not alone.
        this.#altAlone = false;
        if (event.key !== 'F10' || !plain || event.altKey || !this.#takesGridKeys(target)) return false;
        if (this.#editing) {
            event.preventDefault();
            return true;
        }
        if (!this.#toolbar.startKeyTips()) return false;
        event.preventDefault();
        event.stopPropagation();
        return true;
    }

    // The Alt key's release, when it went down alone, starts the KeyTips; its default, which would take the keyboard to
    // the browser's menu, is the KeyTips' too. While an edit is open it starts nothing, and its default is still held.
    readonly #onSheetKeyUp = (event: KeyboardEvent): void => {
        if (event.key !== 'Alt' || !this.#altAlone) return;
        this.#altAlone = false;
        if (this.#options.showToolbar !== true || !this.#takesGridKeys(event.target)) return;
        if (this.#editing || this.#toolbar.startKeyTips()) event.preventDefault();
    };

    // The keyboard leaving where it was between an Alt's press and its release, as Alt+Tab takes it from the page: no
    // release comes, and a later one is not that Alt's.
    readonly #onSheetFocusOut = (): void => { this.#altAlone = false; };

    // A press or a wheel between an Alt's press and its release, as Alt+click and Alt+wheel are: that Alt is not alone.
    readonly #forgetAlt = (): void => { this.#altAlone = false; };

    // Where the Sheet's own keys are heard: in the grid, outside a panel it opened and the Name Box, whose fields keep
    // their own keys, as the C# Sheet's declared keys are.
    #takesGridKeys(target: EventTarget | null): boolean {
        return target instanceof Element && this.#gridElement.contains(target) && target.closest('.ex-popover, .ex-name-box') === null;
    }

    // Excel's formatting keys and its insert and delete keys on the Sheet Toolbar's band (ADR-0071, "Keys"; ADR-0100),
    // whose tooltips name them. Where the grid takes keys they are its declared keys, taken by the grid in their place
    // in the Input Order and heard by #onDeclaredKey (ADR-0050 item 14); the Name Box and a panel the grid opened keep
    // their own. Ctrl+1 waits on Format Cells.
    #onCellKey(event: KeyboardEvent, key: string): void {
        if (key === toolbarToggleKey) {
            this.#toolbarToggleKey(event);
            return;
        }
        const format = sheetFormatKeyOf(key);
        const structure = format === undefined ? sheetStructureKeyOf(key) : undefined;
        if (format === undefined && structure === undefined) return;
        const target = event.target;
        // Ctrl+1 inside Format Cells opens nothing more, and is not the browser's, whose Ctrl+1 leaves the page.
        if (format === 'formatCells' && target instanceof Element && target.closest('.ex-format-cells, .ex-format-cells-slot') !== null) {
            event.preventDefault();
            return;
        }
        // The band leaves Ctrl's keys to the Sheet.
        if (target !== this.#toolbar.band) return;
        event.preventDefault();
        event.stopPropagation();
        if (format !== undefined) this.#formatKey(format);
        else if (structure !== undefined) this.#structureKey(structure);
    }

    // A formatting key or an insert or delete key, taken by the grid where it holds the keyboard, on the Selection it
    // held at the key (ADR-0050 item 14).
    readonly #onDeclaredKey = (press: GridDeclaredKeyPress): void => {
        const format = sheetFormatKeyOf(press.key);
        if (format !== undefined) {
            this.#formatKey(format);
            return;
        }
        const hiding = sheetHidingKeyOf(press.key);
        if (hiding !== undefined) {
            this.#hidingKey(hiding);
            return;
        }
        const filtering = sheetFilterKeyOf(press.key);
        if (filtering !== undefined) {
            this.#toggleAutoFilterByUser();
            return;
        }
        const annotation = sheetAnnotationKeyOf(press.key);
        if (annotation !== undefined) {
            this.#openAnnotation(annotation);
            return;
        }
        const structure = sheetStructureKeyOf(press.key);
        if (structure === undefined) throw new Error(`Internal: '${press.key}' is not one of the keys the Sheet declares.`);
        this.#structureKey(structure);
    };

    // Ctrl+F1, claimed only where the Consumer hears it: the toolbar's other state is told, and the Consumer shows it.
    #toolbarToggleKey(event: KeyboardEvent): void {
        const changed = this.#options.onShowToolbarChanged;
        const target = event.target;
        if (changed === undefined || (target !== this.#toolbar.band && !this.#takesGridKeys(target))) return;
        event.preventDefault();
        event.stopPropagation();
        changed(this.#options.showToolbar !== true);
    }

    // A formatting key sets its change on every range of the Selection as one step, its toggle's direction the Focus
    // cell's (case 17), widening the columns a number no longer fits where the key widens (ADR-0071). While an edit
    // is open it changes nothing, and the notice says why.
    #formatKey(kind: SheetFormatKey): void {
        if (this.#editing) {
            const refusal = new SheetRefusal('editIsOpen', this.#words.formatKeyWhileEditing);
            this.#tell(refusal.message);
            this.#options.onFormatKeyRefused?.(refusal);
            return;
        }
        // Ctrl+1 opens Format Cells and sets nothing itself (ADR-0071, case 22).
        if (kind === 'formatCells') {
            this.#openFormatCells();
            return;
        }
        this.#formatByUser(focus => sheetFormatChangeFor(kind, focus, this.#source.sheet.culture), widensAsAKeyDoes);
    }

    // A format set by the user's own gesture, a key or the Sheet Toolbar: on a Protected Sheet nothing is set and the
    // notice says why, where a Consumer's own call is answered by the engine's refusal, thrown (ADR-0650 section 9).
    #formatByUser(changeOf: (focus: CellFormat) => CellFormatChange, widens: (change: CellFormatChange) => boolean): boolean {
        return !this.#refusedByProtection() && this.#formatFromFocus(changeOf, widens);
    }

    // The change `changeOf` makes of the Focus cell's format, set on every range of the Selection as one step, widening
    // the columns a number no longer fits where `widens` says the gesture does (ADR-0071, ADR-0100); false over no
    // Selection, where `changeOf` is not asked.
    #formatFromFocus(changeOf: (focus: CellFormat) => CellFormatChange, widens: (change: CellFormatChange) => boolean): boolean {
        const selection = this.#grid?.readView().selection;
        const focus = selection?.focus;
        if (selection === undefined || focus === undefined) return false;
        const change = changeOf(this.#source.sheet.getCellFormat(this.#source.places.address(focus)));
        if (change.isEmpty) throw new RangeError('The change sets no part of a Cell Format.');
        const cells = selection.ranges.map(this.#rangeOf);
        this.#perform(SheetEdit.setCellFormat(cells, change), undefined, widens(change) ? cells : undefined);
        return true;
    }

    // Format Cells over the Selection the grid holds, in the grid's popover frame (ADR-0071, ADR-0050 item 16), opening
    // on the Focus cell's Cell Format and on the tab it last showed. Opened while it stands, it opens afresh.
    #openFormatCells(): void {
        const grid = this.#grid;
        const selection = grid?.readView().selection;
        const focus = selection?.focus;
        if (grid === undefined || selection === undefined || focus === undefined) return;
        // On a Protected Sheet Format Cells does not open: it could set nothing (ADR-0650 section 9).
        if (this.#refusedByProtection()) return;
        const ranges = selection.ranges.map(this.#rangeOf);
        const draft = FormatCellsDraft.open(this.#source.sheet, this.#source.places.address(focus), ranges, this.#options.fontNames);
        const callbacks = {
            ok: () => this.#formatCellsOk(panel),
            cancel: () => { if (this.#formatCells?.panel === panel) this.#endFormatCells(); },
            tabShown: (tab: FormatCellsTab) => { this.#formatCellsTab = tab; },
        };
        const mount = this.#options.chrome?.formatCells;
        const panel: FormatCellsPanel | SlottedFormatCells = mount === undefined
            ? new FormatCellsPanel(this.#element.ownerDocument, draft, this.#words, this.#formatCellsTab, callbacks)
            : new SlottedFormatCells(this.#element.ownerDocument, mount);
        this.#endFormatCells();
        this.#clearNotice();
        const sheet = this.#source.sheet;
        const tab = this.#formatCellsTab;
        const words = this.#words;
        const opened = grid.openPopover(context => {
            if (panel instanceof SlottedFormatCells) {
                panel.mount(Object.freeze({
                    draft, tab, tabShown: callbacks.tabShown, ok: callbacks.ok, cancel: callbacks.cancel, words,
                    takeKeyboard: (control: HTMLElement) => { if (panel.live) this.#grid?.handKeyboardTo(control, { preventScroll: true }); },
                    innerPopupChanged: (open: boolean) => { if (panel.live) context.innerPopupChanged(open); },
                }));
            }
            return panel.element;
        }, words.formatCellsTitle, panel instanceof SlottedFormatCells ? () => { panel.dispose(); } : undefined);
        if (opened) this.#formatCells = { panel, draft, sheet, selection, ranges };
    }

    // Format Cells' OK (ADR-0071, SH-45): the parts the user touched, set on the ranges it was opened over as one undo
    // step, widening the columns whose numbers no longer fit where a Number Format or any part of the Font is among
    // them; with nothing touched nothing is set and no step recorded. A draft holding a refusal sets nothing and
    // stays open, for the panel to show why. It is taken against the Sheet it was opened over: shown another, which
    // ends it, an OK that still arrives sets nothing (the spine's sixth rule).
    #formatCellsOk(panel: FormatCellsPanel | SlottedFormatCells): boolean {
        const standing = this.#formatCells;
        if (standing?.panel !== panel) return true;
        if (standing.draft.refusal !== undefined) return false;
        const { change, mergeChange } = standing.draft;
        this.#endFormatCells();
        if ((change.isEmpty && mergeChange === undefined) || standing.sheet !== this.#source.sheet) return true;
        if (this.#editing) {
            this.#tell(this.#words.formatKeyWhileEditing);
            return true;
        }
        const widenOver = widensAsFormatCellsOkDoes(change) ? standing.ranges : undefined;
        // Merge cells is set with the formats, as one step (ADR-0877 section 2).
        if (mergeChange === undefined) this.#perform(SheetEdit.setCellFormat(standing.ranges, change), undefined, widenOver);
        else this.#merge(mergeChange ? 'mergeCells' : 'unmergeCells', standing.ranges, change.isEmpty ? undefined : { change, widenOver });
        return true;
    }

    // Ends Format Cells where it stands: the grid's popover closes and gives the keyboard back. One the grid already
    // closed, by Escape or a press elsewhere, has left its frame, and only the record goes.
    #endFormatCells(): void {
        const standing = this.#formatCells;
        if (standing === undefined) return;
        this.#formatCells = undefined;
        // Its frame is in the grid's element, attached to the page or not, until the grid closes it.
        if (this.#gridElement.contains(standing.panel.element)) this.#grid?.closePopover();
    }

    // ---- Find Within (ADR-0332 §5, ADR-0331 §8) -------------------------------------------------------------------

    // Where the panel searches, as it last chose: kept across a close and a reopen, as the grid keeps the text.
    #findWithin: SheetFindWithin = 'sheet';
    // The panel a Find All over the Workbook was listed in, while its list may stand (ADR-0470 §7).
    #workbookFindAll: GridFindPanelSlotContext | undefined;
    // Every answer that changes what the panel says moves this on: a step asked, the grid's Replace Request, a choice
    // of Within. The Sheet's own Replace All's outcome is said while nothing has moved it since, and the panel has not
    // been mounted again.
    #findEvents = 0;
    #ownFind: { readonly outcome: FindOutcome; readonly events: number } | undefined;
    readonly #findListeners = new Set<() => void>();

    #findMoved(): void {
        this.#findEvents += 1;
        if (this.#ownFind === undefined) return;
        this.#ownFind = undefined;
        this.#tellFind();
    }

    #tellFind(): void {
        // A listener may stop hearing as it hears.
        for (const listener of Array.from(this.#findListeners)) listener();
    }

    #sayOwnFind(outcome: FindOutcome): void {
        this.#ownFind = { outcome, events: this.#findEvents };
        this.#tellFind();
    }

    // The find panel's contents, made once with the Sheet, so the grid sees no change of Chrome.
    readonly #findPanel = sheetFindPanelSlot({
        within: () => this.#findWithin,
        // A choice of Within is a click taken in its place in the Input Order (ADR-0240): a step numbered before it
        // searches where the panel searched then, one numbered after it where it searches now.
        chooseWithin: (within, context) => {
            this.#findWithin = within;
            this.#findMoved();
            context.dropFindAll();
            this.#workbookFindAll = undefined;
        },
        // Over the Sheet, the grid's list; over the Workbook, the Sheet's own, which the grid draws (ADR-0470 §7).
        findAll: context => {
            if (this.#findWithin === 'workbook') context.listFindAll(() => this.#listWorkbook(context));
            else context.findAll();
        },
        // Over the Sheet, the grid's Replace Request; over the Workbook, the Sheet's own.
        replaceAll: context => {
            if (this.#findWithin === 'workbook') {
                // Its writes may move what matches, as the grid's Replace All drops its list (ADR-0470 §6).
                this.#dropWorkbookFindAll();
                this.#replaceAllInWorkbook(context);
            }
            else context.replaceAll();
        },
        outcome: context => {
            const own = this.#ownFind;
            return own !== undefined && own.events === this.#findEvents ? findOutcomeText(own.outcome, context.label) : context.view().outcome;
        },
        subscribe: listener => {
            this.#findListeners.add(listener);
            return () => { this.#findListeners.delete(listener); };
        },
        mounted: () => { this.#ownFind = undefined; },
    });

    /**
     * One Find step (ADR-0055, ADR-0332 §5), over the Sheet shown or over the Workbook. A match on the Sheet the step
     * was asked of is the answer. A match on another Sheet shows that Sheet with the cell selected and taken as the
     * current match, handed to the grid under the Sheet's rows, and the step is given up: its answer could name only a
     * place among the rows it was asked about. While an edit is open no other Sheet is shown, and the notice says why.
     */
    readonly #findStepOf = (sheet: Sheet, request: GridFindRequest, places: SheetPlaces): Promise<GridFindResult> => {
        this.#findMoved();
        // A step asked of the Sheet shown before the last one searches that Sheet alone: the Workbook is walked from
        // the Sheet shown.
        if (this.#findWithin === 'sheet' || sheet !== this.#source.sheet) return Promise.resolve(sheetFindStep(sheet, request, places));
        // A hidden Sheet is not looked in (ADR-0735 section 4).
        const found = sheetFindStepWorkbook(this.#shownSheets, sheet, request);
        if (found === undefined) return Promise.resolve({ found: false });
        const column = request.columns[found.position];
        if (column === undefined) throw new Error(`Internal: no column stands at ${String(found.position)} of the request.`);
        if (found.sheet === sheet) return Promise.resolve({ found: true, row: found.row, column });
        if (this.#refusedSwitch()) return Promise.reject(new DOMException('The match is on another Sheet, which is not shown while an edit is open.', 'AbortError'));
        // Shown in the step's own turn, after the grid has taken the step as out, so the answer it gives up is this one.
        return Promise.resolve().then(() => {
            if (this.#destroyed) throw new DOMException('The Sheet was destroyed.', 'AbortError');
            this.#clearNotice();
            this.#showSheet(found.sheet, { row: found.row, column: found.position });
            this.#raiseDocument();
            throw new DOMException('The match is on another Sheet, now shown with it selected.', 'AbortError');
        });
    };

    /**
     * Find All over the Workbook (ADR-0470 §7), asked in the press's turn: every Sheet's matches, in tab order, each line
     * named by its Sheet and address (`Sheet2!B12`) and showing its cell's text, for the grid to draw. The Sheet holds
     * the cells, so it drops the list at any change to the Workbook.
     */
    #listWorkbook(context: GridFindPanelSlotContext): GridFindAllList {
        const view = context.view();
        const matches = new SheetWorkbookMatches(this.#shownSheets, { text: view.text, matchCase: view.matchCase, wholeCell: view.wholeCell });
        this.#workbookFindAll = context;
        return {
            count: matches.count,
            line: index => {
                const { sheet, address } = matches.at(index);
                return { where: referenceText(new CellRange(address), sheet.name), text: shownTextOf(sheet, address) };
            },
            choose: index => this.#chooseWorkbookMatch(matches.at(index)),
        };
    }

    // A line of the Workbook's list chosen (ADR-0470 §4): a match on the Sheet shown is placed as a step's answer is;
    // one on another Sheet shows that Sheet with the cell selected, as a step over the Workbook does. While an edit is
    // open nothing moves, and the notice says why. Answers whether the Focus moved, so the list marks the line only then.
    #chooseWorkbookMatch({ sheet, address }: { readonly sheet: Sheet; readonly address: CellAddress }): boolean {
        if (this.#destroyed) return false;
        if (this.#editing) {
            this.#tell(this.#words.editIsOpen);
            return false;
        }
        // The cell where that Sheet's grid shows it (ADR-0731); a cell hidden since the list was read is not gone to.
        const cell = SheetPlaces.of(sheet).position(address);
        if (cell === undefined) {
            this.#tell(sheet.hiddenRows.has(address.row) ? this.#words.goToHiddenRow(address.row + 1)
                : this.#words.goToHiddenColumn(CellAddress.columnName(address.column)));
            return false;
        }
        if (sheet === this.#source.sheet) {
            const grid = this.#grid;
            if (grid === undefined) throw new Error('Internal: the Workbook\'s Find All list was chosen from with no grid drawn.');
            return grid.placeMatch(cell, this.#source.snapshot().rowSequenceVersion);
        }
        this.#clearNotice();
        this.#showSheet(sheet, cell);
        this.#raiseDocument();
        return true;
    }

    // The Workbook's Find All list goes: the cells it was read from changed.
    #dropWorkbookFindAll(): void {
        const context = this.#workbookFindAll;
        this.#workbookFindAll = undefined;
        context?.dropFindAll();
    }

    /**
     * Replace All over the Workbook (ADR-0332 §5), from the panel's button in its place in the Input Order: every
     * cell of every Sheet whose Entry matches, all or nothing, as one step on the undo stack, which shows the Sheet it
     * was done from — refused whole when any replaced Formula cannot be read, naming each such cell by its Sheet —
     * and the count said. With nothing matched, the panel says no match.
     */
    #replaceAllInWorkbook(context: GridFindPanelSlotContext): void {
        this.#findMoved();
        const view = context.view();
        if (!view.replaceShown || view.replaceWaiting || view.text === '') return;
        if (this.#editing) {
            this.#tell(this.#words.editIsOpen);
            return;
        }
        const pattern: GridFindPattern = { text: view.text, matchCase: view.matchCase, wholeCell: view.wholeCell };
        const plan = planWorkbookReplace(this.#shownSheets, pattern, view.replaceText, (sheet, address, text) => {
            const verdict = new SheetRow(sheet, address.row).judge(text, address.column, error => this.#words.formulaUnreadable(error));
            return verdict.kind === 'reject' ? verdict.message : undefined;
        });
        if (plan.refused.length > 0) {
            this.#sayOwnFind({ kind: 'replaceRefused', cells: plan.refused.map(cell => refusedCellOf(cell, cell.reason)) });
            return;
        }
        if (plan.writes.length === 0) {
            this.#sayOwnFind({ kind: 'notFound' });
            return;
        }
        this.#clearNotice();
        const from = this.#source.sheet;
        const bySheet = new Map<Sheet, CellAddress[]>();
        for (const write of plan.writes) {
            const cells = bySheet.get(write.sheet);
            if (cells === undefined) bySheet.set(write.sheet, [write.address]);
            else cells.push(write.address);
        }
        const steps: WorkbookStep[] = [];
        try {
            // One engine step across the Sheets (one change, ADR-0180).
            steps.push(this.#workbook.doAll([...bySheet.keys()].map(sheet => [sheet.name,
                SheetEdit.enterMany(plan.writes.filter(write => write.sheet === sheet).map(write => [write.address, write.text] as const))] as const)));
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal and an unreadable Formula are answers told to the user; anything else is rethrown
            const message = error instanceof FormulaSyntaxError ? this.#words.formulaUnreadable(error)
                // In the engine's words, which name the Sheet that refused: it may not be the one shown.
                : error instanceof SheetRefusedError ? this.#words.refused(error.refusal) : undefined;
            if (message === undefined) throw error;
            this.#tell(message);
            this.#sayOwnFind({ kind: 'replaceRefused', cells: plan.writes.map(write => refusedCellOf(write, message)) });
            return;
        }
        // The widths a typed number widens its column to, as typing it would (ADR-0047), in the same undo step.
        this.#resizing = undefined;
        for (const [sheet, addresses] of bySheet) {
            // A Protected Sheet's widths stay as they are (ADR-0650 section 4).
            if (sheet.isProtected) continue;
            steps.push(...this.#widen(elementAt(steps, 0), sheet, addresses.map(address => new CellRange(address))));
        }
        this.#history.record(steps, from);
        this.#changed(steps.map(step => step.change));
        this.#sayOwnFind({ kind: 'replaced', count: plan.writes.length });
    }

    // ---- The Context Menu (ADR-0036) ----------------------------------------------------------------------------

    // The grid's commandLabel: the Consumer's word for an id first, the empty string that silences a refusal among
    // them, then the Sheet's word for one of its own ids, and otherwise none, so the grid words the rest. A new
    // function only when the words or the Consumer's commandLabel change, so the grid words its menu again then and
    // only then.
    #commandLabel: (id: string) => string | undefined;

    // The stylesheet's notice says the Consumer's words where its commandLabel has some, as the grid's does.
    #wordStylesheetNotice(): void {
        const id = reloadNoticeLabelIds.stylesheet;
        const words = this.#commandLabel(id) ?? builtInCommandLabel(id);
        if (this.#stylesheetNotice.textContent !== words) this.#stylesheetNotice.textContent = words;
    }

    static #commandLabelOf(words: SheetWords, consumer: ((id: string) => string | undefined) | undefined): (id: string) => string | undefined {
        if (consumer === undefined) return id => sheetCommandWord(words, id);
        return id => {
            const given: unknown = consumer(id);
            if (given !== undefined && typeof given !== 'string') throw new TypeError(`commandLabel answers a word or undefined, not ${typeof given} (ADR-0036).`);
            return given ?? sheetCommandWord(words, id);
        };
    }

    // Inserting and deleting the rows or columns the Selection spans, and Format Cells (ADR-0071), after the grid's
    // clipboard commands, as C#'s ContextCommandsFor adds them.
    readonly #contextCommands = (context: GridContextMenuContext<SheetRow>): readonly GridCommand[] => sheetContextCommands(context.selection, this.#extent, this.#source.places, {
        structure: edit => { this.#structureCommand(edit); },
        hide: (rows, hide, ranges) => { this.#hideByUser(rows, hide, ranges); },
        merge: kind => { this.#mergeByUser(kind); },
        sort: kind => { this.#sortByUser(kind); },
        formatCells: () => { this.#formatCellsByUser(); },
        annotation: this.#annotationActions(),
    });

    // A structural command from the menu: one step on the undo stack; refused while an edit is open, or by the
    // engine, it changes nothing and the notice says why (ADR-0048).
    #structureCommand(edit: SheetEdit): void {
        if (this.#editing) {
            this.#tell(this.#words.editIsOpen);
            return;
        }
        try {
            this.#perform(edit);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal is an answer told to the user; anything else is rethrown
            if (!(error instanceof SheetRefusedError)) throw error;
            this.#tell(this.#refusalWords(error.refusal));
        }
    }

    // Format Cells chosen by the user, from the menu: refused while an edit is open, and said (ADR-0071).
    #formatCellsByUser(): void {
        if (this.#editing) {
            this.#tell(this.#words.editIsOpen);
            return;
        }
        this.#openFormatCells();
    }

    // Ctrl+Plus and Ctrl+Minus: over whole rows they insert or delete those rows, over whole columns those columns,
    // each one step; over any other Selection, and while an edit is open, nothing changes and the notice says why
    // (ADR-0050 item 14).
    #structureKey(kind: SheetStructureKey): void {
        const insert = kind === 'insert';
        if (this.#editing) {
            this.#tell(this.#words.structureKeyWhileEditing(insert));
            return;
        }
        const selection = this.#grid?.readView().selection;
        if (selection === undefined || selection.isEmpty) return;
        const edit = sheetStructureEditFor(kind, selection, this.#extent, range => this.#source.places.span(range));
        if (edit === undefined) {
            this.#tell(this.#words.structureKeyNeedsWholeRowsOrColumns(insert));
            return;
        }
        try {
            this.#perform(edit);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal is an answer told to the user; anything else is rethrown
            if (!(error instanceof SheetRefusedError)) throw error;
            this.#tell(this.#refusalWords(error.refusal));
        }
    }

    // While an edit is open another Sheet is shown only to point at its cells: with `pointing`, while the edit's text is
    // a Formula, as Excel shows one (ADR-0331 §5), noting the Sheet the edit is typed on. Otherwise it is not, and the
    // notice says why. The text is read from the grid, as the key or press being answered left it. Whether it refused.
    #refusedSwitch(pointing = false): boolean {
        const text = this.#grid?.readEditText();
        if (text === undefined && !this.#editing) return false;
        if (pointing && text?.startsWith('=') === true) {
            if (this.#editHome === undefined) {
                this.#editHomeAt = this.#editAt();
                this.#editHome = this.#source.sheet;
            }
            return false;
        }
        this.#tell(this.#words.sheetSwitchWhileEditing);
        return true;
    }

    // The edit has ended: where another Sheet than the one it was typed on is shown, that one is shown again, where its
    // cell is (ADR-0331 §5).
    #returnToEditHome(): void {
        const home = this.#editHome;
        if (home === undefined) return;
        this.#editHome = undefined;
        if (home !== this.#source.sheet && this.#workbook.sheets.includes(home)) {
            this.#showSheet(home);
            this.#raiseDocument();
        } else {
            // The References on the Sheet shown are all its own again.
            this.#referencesIn = this.#referencesOnSheetShown();
            this.#grid?.update(this.#gridOptions());
        }
    }

    // A new, empty Sheet beside the one shown, named as Excel names it, and shown, as Excel shows the Sheet it adds:
    // one step on the undo stack, whose undo shows the Sheet it was added from (ADR-0331 §3).
    #addSheet(before: boolean): void {
        if (this.#refusedSheetOperation()) return;
        // A name being edited is committed first, the keyboard going back to the grid as the field goes; the keyboard
        // on a tab itself stays on the tab list.
        const onTabs = this.#tabs.holdsKeyboard && this.#tabs.renaming === undefined && !this.#tabs.menuOpen;
        this.#leaveTabGestures('grid');
        const from = this.#source.sheet;
        this.#resizing = undefined;
        const step = this.#workbook.do(from.name, SheetEdit.insertSheet(undefined, before));
        this.#history.record([step], from);
        this.#showSheet(step.sheet);
        this.#raiseDocument();
        // The tabs moved to make room lose the keyboard: one on the list goes to the new Sheet's tab, selected now.
        if (onTabs) this.#tabs.focus(step.sheet);
        this.#say(this.#words.sheetAdded(step.sheet.name), { outlivesMove: true });
    }

    // ---- What the tabs do besides showing a Sheet (ADR-0331 §4; exsheet-workbook ticket 06) ---------------------
    //
    // A double click edits a tab's name in place, the tab's menu — a secondary press, Shift+F10 or the menu key —
    // deletes, moves left or right, copies and renames, and a drag moves a tab. Each is one step on the one undo stack
    // (ADR-0331 §3), said in the notice. While an edit is open none is done, and the notice says why. Each is answered
    // within the input that made it, so a key typed straight after it acts where it left the Sheet and the keyboard.

    // The name typed on its tab, the edit's session, whether it was begun from the keyboard on the tab list (Enter and
    // Escape give the keyboard back to the tab, where it came from), and whether it is ending.
    #renameText = '';
    #renameSession = 0;
    #renameFromTab = false;
    #renameEnding = false;
    // The tab's menu: the Sheet it acts on, the command the keyboard is on, whether the keyboard came from that
    // Sheet's tab, and the menu's session.
    #menuSheet: Sheet | undefined;
    #menuActive: SheetTabCommand = 'rename';
    #menuFromTab = false;
    #menuSession = 0;
    // What ending a gesture on the tabs said — a name committed, or refused and kept — when the operation that ended
    // it says something of its own: both are said, the first not lost under the second.
    #saidOnLeaving: string | undefined;
    // What committing or refusing the name last said, so leaving the edit keeps only what the edit itself said.
    #renameSaid: string | undefined;

    // Any open edit refuses a Sheet operation, and the notice says why.
    #refusedSheetOperation(): boolean {
        if (!this.#editing) return false;
        this.#tell(this.#words.sheetOperationWhileEditing);
        return true;
    }

    // Where the keyboard goes as a gesture on the tabs ends: nowhere, where the input that ends it hands it on itself;
    // the grid; or the tab it came from.
    #keyboardTo(to: 'nowhere' | 'grid' | 'tab', sheet: Sheet): void {
        if (to === 'grid') this.#grid?.focus();
        else if (to === 'tab' && this.#workbook.sheets.includes(sheet)) this.#tabs.focus(sheet);
        else if (to === 'tab') this.#grid?.focus();
    }

    // A name being edited is committed — or, refused, kept as it was — and a menu closes, before another gesture on the
    // tabs. What the edit's end said is kept, and said with what the operation says next.
    #leaveTabGestures(keyboard: 'nowhere' | 'grid'): void {
        this.#saidOnLeaving = undefined;
        if (this.#tabs.renaming !== undefined) {
            this.#renameSaid = undefined;
            if (!this.#commitRename(keyboard)) this.#endRename(keyboard);
            this.#saidOnLeaving = this.#renameSaid;
        }
        if (this.#menuSheet !== undefined) this.#closeTabMenu(keyboard);
    }

    // Says `sentence` after what ending a gesture on the tabs said, if it said anything.
    #say(sentence: string, options?: { readonly outlivesMove?: boolean }): void {
        const said = this.#saidOnLeaving;
        this.#saidOnLeaving = undefined;
        this.#tell(said === undefined ? sentence : `${said} ${sentence}`, options);
    }

    // For an operation that says nothing of its own: what ending a gesture on the tabs said stands, else the notice is
    // cleared.
    #sayLeftOrClear(): void {
        const said = this.#saidOnLeaving;
        this.#saidOnLeaving = undefined;
        if (said === undefined) this.#clearNotice();
        else this.#tell(said);
    }

    // Edits `sheet`'s name on its tab, its whole name selected and the keyboard on the field, so the keys typed straight
    // after it are the field's.
    #beginRename(sheet: Sheet, fromTab: boolean): void {
        if (this.#refusedSheetOperation() || !this.#workbook.sheets.includes(sheet) || this.#tabs.renaming === sheet) return;
        this.#leaveTabGestures('nowhere');
        if (sheet !== this.#source.sheet) {
            this.#sayLeftOrClear();
            this.#showSheet(sheet);
            this.#raiseDocument();
        }
        this.#renameText = sheet.name;
        this.#renameFromTab = fromTab;
        this.#renameSession = this.#tabs.beginRename(sheet, sheet.name, this.#words.sheetNameField);
    }

    // Commits the name typed: one step, every Formula naming the Sheet rewritten (ADR-0331 §4). A name Excel's rules
    // refuse is refused by name, and the field stays, holding the keyboard. Answers whether the edit ended.
    #commitRename(keyboard: 'nowhere' | 'grid' | 'tab'): boolean {
        const sheet = this.#tabs.renaming;
        if (sheet === undefined || this.#renameEnding) return true;
        const name = this.#renameText;
        if (!this.#workbook.sheets.includes(sheet) || name === sheet.name) {
            this.#endRename(keyboard);
            return true;
        }
        const reason = Sheet.whyNotAName(name);
        if (reason !== undefined) {
            this.#refuseRename(reason);
            return false;
        }
        const from = sheet.name;
        let step: WorkbookStep;
        try {
            step = this.#workbook.do(from, SheetEdit.rename(name));
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal is an answer told to the user; anything else is rethrown
            if (!(error instanceof SheetRefusedError)) throw error;
            this.#refuseRename(error.refusal.message);
            return false;
        }
        this.#history.record([step], sheet);
        this.#endRename(keyboard);
        // A rename changes the Sheets: #changed draws the tabs again and raises the document, once.
        this.#changed([step.change]);
        this.#renameSaid = this.#words.sheetRenamed(from, sheet.name);
        this.#tell(this.#renameSaid);
        return true;
    }

    #refuseRename(reason: string): void {
        this.#tabs.markRenameRefused(true);
        this.#renameSaid = this.#words.sheetNotRenamed(reason);
        this.#tell(this.#renameSaid);
    }

    // Ends the name's edit, the keyboard going `keyboard` while the field still holds it, and the tab drawn again.
    #endRename(keyboard: 'nowhere' | 'grid' | 'tab'): void {
        const sheet = this.#tabs.renaming;
        if (sheet === undefined || this.#renameEnding) return;
        this.#renameEnding = true;
        // The edit is over before the keyboard moves, so the field's losing it ends nothing again.
        this.#renameSession = -1;
        // To the grid while the field still holds it; to the tab once it is drawn again in the field's place.
        if (keyboard === 'grid') this.#keyboardTo('grid', sheet);
        this.#tabs.endRename();
        this.#renameEnding = false;
        this.#renameFromTab = false;
        if (keyboard === 'tab') this.#keyboardTo('tab', sheet);
    }

    // Opens `sheet`'s menu, showing the Sheet, with the keyboard on its first command that can be done. A menu already
    // open for the Sheet stays as it is.
    #openTabMenu(sheet: Sheet, fromTab: boolean): void {
        if (this.#menuSheet === sheet || this.#refusedSheetOperation() || !this.#workbook.sheets.includes(sheet)) return;
        this.#leaveTabGestures('nowhere');
        if (sheet !== this.#source.sheet) {
            this.#sayLeftOrClear();
            this.#showSheet(sheet);
            this.#raiseDocument();
        }
        this.#menuSheet = sheet;
        this.#menuFromTab = fromTab;
        const first = this.#tabCommandsOf(sheet).find(command => this.#tabCommandRefusal(command, sheet) === undefined);
        if (first === undefined) throw new Error('Internal: Rename can always be done on a Sheet of the Workbook.');
        this.#menuActive = first;
        this.#menuSession = this.#paintTabMenu(sheet);
    }

    // The menu's commands as they stand: which can be done on its Sheet, and which the keyboard is on.
    #paintTabMenu(sheet: Sheet): number {
        return this.#tabs.showMenu({
            name: this.#words.sheetMenuName(sheet.name),
            active: this.#menuActive,
            items: this.#tabCommandsOf(sheet).map(command => ({
                command, label: this.#words.tabCommand(command), disabledReason: this.#tabCommandRefusal(command, sheet),
            })),
        });
    }

    // The menu's commands for `sheet`: the five every tab has; where the application offers its user protection, Protect
    // Sheet or Unprotect Sheet, whichever the Sheet's state leaves to do (ADR-0650 section 8); then Tab Color, Hide and
    // Unhide… (ADR-0735 section 3).
    #tabCommandsOf(sheet: Sheet): readonly SheetTabCommand[] {
        if (this.#options.allowSheetProtection !== true) return [...tabCommandOrder, ...tabShowingCommands];
        return [...tabCommandOrder, sheet.isProtected ? 'unprotect' : 'protect', ...tabShowingCommands];
    }

    // Why `command` cannot be done on `sheet` in the Workbook as it stands now, or `undefined` where it can.
    #tabCommandRefusal(command: SheetTabCommand, sheet: Sheet): string | undefined {
        const sheets = this.#workbook.sheets;
        const at = sheets.indexOf(sheet);
        if (at < 0) return this.#words.sheetGone;
        if (command === 'delete' && sheets.length === 1) return this.#words.onlySheet;
        // Moves pass over the hidden Sheets, whose tabs are not drawn; Hide and Delete leave one Sheet shown (ADR-0735).
        const shown = this.#shownSheets;
        const onlyShown = shown.length === 1 && shown[0] === sheet;
        if ((command === 'delete' || command === 'hide') && onlyShown) return this.#words.onlyShownSheet;
        if (command === 'moveLeft' && shown.indexOf(sheet) <= 0) return this.#words.firstSheet;
        if (command === 'moveRight' && shown.indexOf(sheet) === shown.length - 1) return this.#words.lastSheet;
        if (command === 'unhide' && shown.length === sheets.length) return this.#words.noHiddenSheet;
        return undefined;
    }

    // The menu's keys: ↑ and ↓ move among the commands that can be done, round from the last to the first, Home and End
    // to the first and the last, Enter or Space does the command, and Escape, Tab, the menu key or Shift+F10 closes the
    // menu, the keyboard going back to the tab it came from, or to the grid.
    readonly #onTabMenuKey = (event: KeyboardEvent): boolean => {
        const sheet = this.#menuSheet;
        if (sheet === undefined) return false;
        const enabled = this.#tabCommandsOf(sheet).filter(command => this.#tabCommandRefusal(command, sheet) === undefined);
        const back = this.#menuFromTab ? 'tab' : 'grid';
        switch (event.key) {
            case 'ArrowDown':
            case 'ArrowUp': {
                const at = enabled.indexOf(this.#menuActive);
                const step = event.key === 'ArrowDown' ? 1 : -1;
                this.#menuActive = elementAt(enabled, ((((at < 0 ? 0 : at + step) % enabled.length) + enabled.length) % enabled.length));
                this.#paintTabMenu(sheet);
                return true;
            }
            case 'Home':
            case 'End':
                this.#menuActive = elementAt(enabled, event.key === 'Home' ? 0 : enabled.length - 1);
                this.#paintTabMenu(sheet);
                return true;
            case 'Enter':
            case ' ':
                this.#tabCommand(this.#menuActive);
                return true;
            case 'Escape':
            case 'Tab':
            case 'ContextMenu':
                this.#closeTabMenu(back);
                return true;
            case 'F10':
                if (!event.shiftKey) return false;
                this.#closeTabMenu(back);
                return true;
            default:
                return false;
        }
    };

    // Closes the menu, handing the keyboard on first, while the menu still holds it.
    #closeTabMenu(keyboard: 'nowhere' | 'grid' | 'tab'): void {
        const sheet = this.#menuSheet;
        if (sheet === undefined) return;
        this.#menuSheet = undefined;
        this.#menuSession = -1;
        if (keyboard !== 'nowhere') this.#keyboardTo(keyboard, sheet);
        this.#tabs.closeMenu();
    }

    // The command on the menu's Sheet: each one step, said in the notice, the keyboard going back to the grid — but for
    // Rename, which hands it to the name's field. A command that cannot be done does nothing, and the menu stays.
    #tabCommand(command: SheetTabCommand): void {
        const sheet = this.#menuSheet;
        if (sheet === undefined || this.#tabCommandRefusal(command, sheet) !== undefined) return;
        if (command === 'rename') {
            this.#beginRename(sheet, this.#menuFromTab);
            return;
        }
        this.#closeTabMenu('grid');
        if (this.#refusedSheetOperation()) return;
        const name = sheet.name;
        switch (command) {
            case 'delete':
                if (this.#sheetOperation(sheet, SheetEdit.deleteSheet()) === undefined) return;
                this.#tell(this.#words.sheetDeleted(name));
                return;
            case 'moveLeft':
            case 'moveRight': {
                // Beside the tab drawn before or after it: hidden Sheets between keep their places (ADR-0735 section 4).
                const shown = this.#shownSheets;
                const beside = elementAt(shown, shown.indexOf(sheet) + (command === 'moveLeft' ? -1 : 1));
                const to = this.#workbook.sheets.indexOf(beside);
                if (this.#sheetOperation(sheet, SheetEdit.moveSheet(to)) === undefined) return;
                this.#tell(this.#words.sheetMoved(name, to + 1, this.#workbook.sheets.length));
                return;
            }
            case 'copy': {
                const copied = this.#sheetOperation(sheet, SheetEdit.copySheet(), step => step.sheet);
                if (copied === undefined) return;
                this.#tell(this.#words.sheetCopied(name, copied.sheet.name));
                return;
            }
            case 'tabColour':
                this.#openChoices(this.#words.tabCommand('tabColour'), this.#tabColourChoices(sheet), undefined);
                return;
            case 'hide':
                if (!this.#workbook.sheets.includes(sheet) || !this.#hideSheetByUser(sheet)) return;
                this.#tell(this.#words.sheetHidden(name), { outlivesMove: true });
                return;
            case 'unhide':
                this.#openChoices(this.#words.unhideSheetTitle, this.#workbook.sheets.filter(s => s.isHidden).map(hidden =>
                    this.#choice(hidden.name, () => { this.#unhideSheetByUser(hidden); })), undefined);
                return;
            case 'protect':
            case 'unprotect': {
                const on = command === 'protect';
                // The menu was drawn for the state the Sheet was in: a command that no longer changes it says nothing.
                if (!this.#workbook.sheets.includes(sheet) || !this.#setProtection(sheet, on)) return;
                this.#tell(on ? this.#words.sheetNowProtected(name) : this.#words.sheetNowUnprotected(name));
                return;
            }
        }
    }

    // Tab Color's list (ADR-0735 section 3): No Color, then the Office theme's colours and the ten standard ones, as the
    // Font Colour and Fill lists offer them, the tab's own marked. Each sets the colour on `sheet`.
    #tabColourChoices(sheet: Sheet): SheetToolbarChoice[] {
        const set = (colour: string | undefined) => (): void => {
            if (this.#workbook.sheets.includes(sheet)) this.#colourTab(sheet, colour);
        };
        const swatches = [...formatCellsOffer.themeColours.flat(), ...formatCellsOffer.standardColours];
        return [
            this.#choice(this.#words.tabColourNone, set(undefined), { selected: sheet.tabColour === undefined }),
            ...swatches.map(swatch => {
                const colour = `#${swatch.colour.rgb.toString(16).toUpperCase().padStart(6, '0')}`;
                return this.#choice(this.#words.swatchName(swatch), set(colour), { swatch: swatch.colour, selected: sheet.tabColour === colour });
            }),
        ];
    }

    // Hide on a tab's menu: refused, and said, where the engine refuses it.
    #hideSheetByUser(sheet: Sheet): boolean {
        try {
            return this.#hideSheet(sheet);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal is an answer told to the user; anything else is rethrown
            if (!(error instanceof SheetRefusedError)) throw error;
            this.#tell(this.#refusalWords(error.refusal));
            return false;
        }
    }

    // A Sheet chosen from Unhide's list: shown again, and shown, as Excel shows the Sheet it unhides.
    #unhideSheetByUser(sheet: Sheet): void {
        if (!this.#workbook.sheets.includes(sheet) || !sheet.isHidden) return;
        this.#unhideSheet(sheet);
        this.#showSheet(sheet);
        this.#raiseDocument();
        this.#tell(this.#words.sheetUnhidden(sheet.name), { outlivesMove: true });
    }

    // `edit` done on `sheet` as one step on the undo stack, showing `show`'s Sheet when asked, else the Sheet shown
    // where it stands — the next, where the shown one was deleted. A refusal is said. Answers the step, or none.
    #sheetOperation(sheet: Sheet, edit: SheetEdit, show?: (step: WorkbookStep) => Sheet): WorkbookStep | undefined {
        if (!this.#workbook.sheets.includes(sheet)) return undefined;
        this.#resizing = undefined;
        let step: WorkbookStep;
        try {
            step = this.#workbook.do(sheet.name, edit);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal is an answer told to the user; anything else is rethrown
            if (!(error instanceof SheetRefusedError)) throw error;
            this.#tell(this.#refusalWords(error.refusal));
            return undefined;
        }
        this.#history.record([step], sheet);
        const shown = show?.(step);
        const target = shown !== undefined && this.#workbook.sheets.includes(shown) ? shown : this.#workbook.shown;
        if (target === this.#source.sheet) {
            // A change to the Sheets: #changed draws the tabs again and raises the document, once.
            this.#changed([step.change]);
            return step;
        }
        this.#showSheet(target);
        this.#raiseDocument();
        this.#paintFrame();
        return step;
    }

    // A tab dragged onto another, or past the last: it moves to that place, and its Sheet is shown.
    #moveByDrag(sheet: Sheet, target: Sheet | undefined): void {
        const sheets = this.#workbook.sheets;
        if (this.#refusedSheetOperation() || !sheets.includes(sheet) || (target !== undefined && !sheets.includes(target))) return;
        this.#leaveTabGestures('grid');
        const to = target === undefined ? sheets.length - 1 : sheets.indexOf(target);
        if (to === sheets.indexOf(sheet)) {
            this.#sayLeftOrClear();
            if (sheet !== this.#source.sheet) {
                this.#showSheet(sheet);
                this.#raiseDocument();
            }
            return;
        }
        const name = sheet.name;
        // A move refused says why, after what ending a name's edit said, if it said anything.
        if (this.#sheetOperation(sheet, SheetEdit.moveSheet(to), () => sheet) === undefined) {
            const refused = this.#notice.textContent;
            this.#say(refused);
            return;
        }
        this.#say(this.#words.sheetMoved(name, to + 1, this.#workbook.sheets.length));
    }

    // The Sheets have changed — by a gesture, a Consumer's command, an undo or a redo: a name being edited on a tab
    // whose Sheet is gone ends, and so does its menu, the keyboard they held going back to the grid; a menu still standing is
    // drawn again, so what it offers follows the Sheets as they stand.
    #forgetTabGesturesGone(): void {
        const sheets = this.#workbook.sheets;
        const renaming = this.#tabs.renaming;
        // The keyboard goes to the grid only from the field or the menu that held it: one elsewhere on the page stays.
        const keyboard = this.#tabs.gestureHoldsKeyboard ? 'grid' : 'nowhere';
        if (renaming !== undefined && !sheets.includes(renaming)) this.#endRename(keyboard);
        const menuSheet = this.#menuSheet;
        if (menuSheet === undefined) return;
        if (!sheets.includes(menuSheet)) {
            this.#closeTabMenu(keyboard);
            return;
        }
        if (this.#tabCommandRefusal(this.#menuActive, menuSheet) !== undefined) {
            const first = this.#tabCommandsOf(menuSheet).find(command => this.#tabCommandRefusal(command, menuSheet) === undefined);
            if (first !== undefined) this.#menuActive = first;
        }
        this.#paintTabMenu(menuSheet);
    }

    // ---- Operations ------------------------------------------------------------------------------------------

    /** `edit` on `sheet`, the Sheet shown unless named, as one operation on the undo stack; its undo selects `selects`
     * where given. The columns a number entered over `widenOver` no longer fits are widened in the same operation, so
     * one undo puts back both (ADR-0048; ADR-0071, case 17); and so are the cells of `typedInto` that a text with a line
     * break was typed into wrapped, as Excel wraps them (ADR-0873 section 3). */
    #perform(edit: SheetEdit, selects?: readonly CellRange[], widenOver?: readonly CellRange[], sheet: Sheet = this.#source.sheet, typedInto?: readonly CellRange[]): void {
        this.#performStep(() => this.#workbook.do(sheet.name, edit), selects, widenOver, sheet, typedInto);
    }

    // `edits` on `sheet` in their order, as one operation, as #perform's one is; none of them an operation on Sheets.
    #performAll(edits: readonly SheetEdit[], widenOver: readonly CellRange[] | undefined, sheet: Sheet): void {
        this.#performStep(() => this.#workbook.doAll(edits.map(edit => [sheet.name, edit])), undefined, widenOver, sheet);
    }

    #performStep(done: () => WorkbookStep, selects: readonly CellRange[] | undefined, widenOver: readonly CellRange[] | undefined, sheet: Sheet, typedInto?: readonly CellRange[]): void {
        this.#resizing = undefined;
        const steps: WorkbookStep[] = [done()];
        // An entry does not widen its column on a Protected Sheet: a width is refused there (ADR-0650 section 4).
        if (widenOver !== undefined && !sheet.isProtected) {
            steps.push(...this.#widen(elementAt(steps, 0), sheet, widenOver));
        }
        // Nor does it wrap its cell there: a format is refused too.
        const broken = typedInto === undefined || sheet.isProtected ? [] : brokenTextsIn(sheet, typedInto);
        if (broken.length > 0) steps.push(this.#workbook.do(sheet.name, SheetEdit.setCellFormat(broken, new CellFormatChange({ wrap: true }))));
        this.#history.record(steps, sheet, selects);
        this.#changed(steps.map(step => step.change));
    }

    // The columns the numbers of `cells` no longer fit, widened in the operation that began with `first`; and widened again in
    // it once a face they are painted in that is still to load has (ADR-0875 section 3).
    #widen(first: WorkbookStep, sheet: Sheet, cells: readonly CellRange[]): readonly WorkbookStep[] {
        const { widths, fonts } = this.#columns.widenedBy(sheet, cells, this.#fonts);
        this.#lateFonts.entered({ first, sheet, cells }, fonts, this.#fonts);
        return this.#widenTo(sheet, widths);
    }

    #widenTo(sheet: Sheet, widths: ColumnFit['widths']): readonly WorkbookStep[] {
        return widths.map(([column, characters]) => this.#workbook.do(sheet.name, SheetEdit.setAutomaticColumnWidth(CellRange.wholeColumns(column, column), characters)));
    }

    // What waited for a face, judged again once it has loaded: the Sheet's own columns first, whose characters may be its.
    #faceLoaded(): void {
        this.#fontLoaded();
        this.#widenLate();
        if (this.#lateFonts.takeFits()) this.fitColumns();
    }

    // The columns of the entries that waited for a face, judged by the faces there now. A column only grows, as in the entry,
    // and one the user has sized since stays; the wider width is a part of the entry's operation, so one undo puts back both.
    #widenLate(): void {
        const changes: WorkbookChange[] = [];
        for (const { first, sheet, cells } of this.#lateFonts.entriesOn(this.#history)) {
            if (sheet.isProtected || !this.#workbook.sheets.includes(sheet)) continue;
            const { widths, fonts } = this.#columns.widenedBy(sheet, cells, this.#fonts);
            this.#lateFonts.wait(fonts, this.#workbook.normalFont, this.#fonts);
            for (const step of this.#widenTo(sheet, widths)) {
                this.#history.extend(first, step);
                changes.push(step.change);
            }
        }
        if (changes.length > 0) this.#changed(changes, true, false);
    }

    /** `edit` checked before anything is written: a refusal is told to the grid, which leaves the Selection where
     * it was, and to the user (ADR-0050 item 5). */
    #performChecked(intent: GridPasteIntent | GridFillIntent, edit: SheetEdit): void {
        const refusal = this.#workbook.check(this.#source.sheet.name, edit);
        if (refusal !== undefined) {
            intent.refuse();
            this.#tell(this.#refusalWords(refusal));
            return;
        }
        this.#perform(edit);
    }

    /** The edit `make` builds, done; one the engine refuses, or a Formula it cannot read, is told to the grid
     * and to the user, and nothing is written. */
    #performRefusing(intent: GridPasteIntent, make: () => SheetEdit, selects?: readonly CellRange[], typedInto?: readonly CellRange[]): void {
        try {
            this.#perform(make(), selects, undefined, undefined, typedInto);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal and an unreadable Formula are answers told to the user; anything else is rethrown
            if (error instanceof FormulaSyntaxError) {
                intent.refuse();
                this.#tell(this.#words.formulaUnreadable(error));
                return;
            }
            if (error instanceof SheetRefusedError) {
                intent.refuse();
                this.#tell(this.#refusalWords(error.refusal));
                return;
            }
            throw error;
        }
    }

    /** An undo or a redo: the Sheet it names is shown, and what it changed is painted (ADR-0331 §3). */
    #stepped(stepped: SheetOperationStepped): void {
        const named = stepped.operation.shownAfter(this.#workbook);
        // A step on a hidden Sheet is undone or redone where it stands, the Sheet shown staying (ADR-0735 section 4).
        const target = named.isHidden ? this.#source.sheet : named;
        if (target === this.#source.sheet) {
            this.#changed(stepped.changes);
        } else {
            this.#showSheet(target);
            this.#raiseDocument();
        }
        // Excel selects what the step changed (ADR-0048), on the Sheet it changed it on.
        const selects = target === stepped.operation.from ? stepped.operation.selects() : undefined;
        if (selects !== undefined) this.#select(selects);
        // A width from before a face loaded may be back: one undone meanwhile is done again as wide as the fallback asked
        // for, and the undo of a later one gives a column the width it had then.
        this.#widenLate();
    }

    /**
     * What one operation changed across the Workbook: the Sheet shown paints what it changed there, and the document is
     * raised unless `raiseDocument` is false. A user's own operation ends Format Cells and clears the notice; a
     * Consumer's programmatic change (`byUser` false: a Linked Table's declaration or snapshot) leaves both standing, as
     * the C# Sheet's does, since it changes Values and no format Format Cells read.
     */
    #changed(changes: readonly WorkbookChange[], raiseDocument = true, byUser = true): void {
        this.#tellFunctionFailures();
        this.#fontNames = undefined;
        this.#dropWorkbookFindAll();
        // Format Cells read the cells it was opened over: an operation under it, an undo or a Toolbar press, ends it,
        // so its OK never sets a draft read from formats or places that no longer stand (the spine's sixth rule).
        if (byUser) {
            this.#endFormatCells();
            this.#endChoices();
        }
        const sheet = this.#source.sheet;
        if (changes.some(change => change.changesSheets) && !this.#workbook.sheets.includes(sheet)) {
            this.#showSheet(this.#workbook.shown);
            if (raiseDocument) this.#raiseDocument();
            return;
        }
        this.#sheetChanged(changes.map(change => change.for(sheet)), byUser);
        if (changes.some(change => change.changesSheets)) this.#paintFrame();
        else this.#paintToolbar();
        if (raiseDocument) this.#raiseDocument();
    }

    // How the cells look in one reading of the formatting. A rule is judged as its cell is painted, so what a Custom
    // Function of its Formula threw is told from here (ADR-0770 section 3, ADR-0843).
    #appearanceFor(reading: number): ReturnType<typeof appearanceLookup> {
        const lookup = appearanceLookup(reading, this.#icons, this.#annotationMarks, this.#fonts);
        return (row, column) => {
            const appearance = lookup(row, column);
            this.#tellFunctionFailures();
            return appearance;
        };
    }

    // What the Custom Functions threw as the change recalculated, told once whatever is under way has ended, so a handler
    // that acts on the Sheet, or a Framework Adapter still making it, finds it whole (ADR-0843).
    #tellFunctionFailures(): void {
        const workbook = this.#workbook;
        if (this.#tellingFailures || workbook.customFunctions.length === 0) return;
        this.#tellingFailures = true;
        queueMicrotask(() => {
            this.#tellingFailures = false;
            if (this.#destroyed) return;
            for (const failure of this.#workbook.takeFunctionFailures()) {
                const { onFunctionFailed } = this.#options;
                if (onFunctionFailed === undefined) reportError(new Error(`ExSheet: ${failure.name} failed in ${failure.sheet}!${failure.cell.toString()}: ${messageOf(failure.error)}`, { cause: failure.error }));
                else onFunctionFailed(failure);
            }
        });
    }

    #sheetChanged(changes: readonly SheetChange[], byUser = true): void {
        if (byUser) this.#clearNotice();
        const edges = this.#edges;
        if (edges !== undefined) for (const change of changes) edges.update(this.#source.sheet, change);
        let options = false;
        // A whole row's or column's Cell Format reaches cells that hold nothing, which the engine names no row of:
        // every painted row is read again, and the grid repaints those whose look changed (ADR-0071). An insertion or a
        // deletion is among these changes, and moves the hidden and filtered rows and columns after it (ADR-0731
        // section 2): the grid is then shown the rows and columns that are left, as a Hide shows them.
        const reformats = changes.some(change => change.reformatsUnnamedRows);
        if (reformats) {
            this.#appearance = this.#appearanceFor(++this.#reading);
            options = true;
        }
        // What a circled cell breaks may have moved with any Value; and a validation set or taken away moves its cells' buttons
        // and messages (ADR-0773).
        const { sheet } = this.#source;
        if (this.#circled.has(sheet)) this.#circleReading += 1;
        if (this.#circled.has(sheet) || (this.#buttons?.sheet === sheet && this.#buttons.validations !== sheet.dataValidations)) options = true;
        if (reformats && !this.#source.places.isOf(sheet)) {
            this.#showPlacesMoved();
            return;
        }
        // The widths the Sheet records follow the change, its undo and redo included (ADR-0046).
        const widths = [...new Set(changes.flatMap(change => change.columns))];
        if (widths.length > 0 && this.#columns.read(this.#source.sheet, widths)) options = true;
        // An insertion or a deletion above the split moved it (ADR-0730 section 2).
        const panes = this.#panes();
        if (panes.rows !== this.#panesGiven.rows || panes.columns !== this.#panesGiven.columns) options = true;
        if (this.#marksUnread !== this.#workbook.hasHeldUnread) options = true;
        // The Name Box names a Defined Name's place (ADR-0832).
        if (this.#namesLabelled !== this.#workbook.heldNames) options = true;
        if (options) this.#grid?.update(this.#gridOptions());
        this.#source.changed(changes);
        // A change may reach cells under the Selection that the Window does not hold, a recalculation or a whole
        // column's format among them: the Selection Summary is asked again (ADR-0130).
        this.#grid?.refreshSummary();
    }

    // The Sheet shown under the places its rows and columns stand in now (ADR-0731 section 3): under a new Row Sequence
    // Version, scrolled where it was, with the Selection on the Sheet's cells it was on.
    #showPlacesMoved(): void {
        const grid = this.#grid;
        const sheet = this.#source.sheet;
        const before = this.#source.places;
        const view = grid?.readView();
        this.#resizing = undefined;
        this.#edges = undefined;
        this.#columns.read(sheet);
        this.#source.show(sheet);
        if (grid !== undefined && view !== undefined) {
            const version = this.#source.snapshot().rowSequenceVersion;
            grid.showViewWith(view, version);
            const placed = mappedSelection(view.selection, before, this.#source.places);
            grid.placeSelection(placed.ranges, placed.focus, version);
        }
        grid?.update(this.#gridOptions());
        grid?.refreshSummary();
    }

    // `match`, where given, is a Find step's match on `sheet` (ADR-0332 §5): selected and taken as the current match in
    // place of the view the Sheet was left with.
    #showSheet(sheet: Sheet, match?: CellPosition): void {
        // Format Cells read the Sheet it was opened over: another shown, or this one opened again, ends it, and so does
        // a Toolbar Item's list.
        this.#endFormatCells();
        this.#endChoices();
        this.#endAnnotationPanel();
        const grid = this.#grid;
        const leaving = this.#source.sheet;
        if (grid !== undefined && leaving !== sheet) this.#views.set(leaving, grid.readView());
        // The Workbook records the Sheet shown: its document reopens on it, and its volatile functions recalculate
        // there (ADR-0331).
        this.#workbook.shown = sheet;
        this.#resizing = undefined;
        this.#edges = undefined;
        this.#columns.read(sheet);
        this.#appearance = this.#appearanceFor(++this.#reading);
        this.#source.show(sheet);
        this.#referencesIn = this.#referencesOnSheetShown();
        // The view it was left with comes with its rows, under the version they are shown with; a Sheet shown for the
        // first time opens on A1, scrolled to it, as Excel's does. Either is rows of their own, so an edit open stays
        // with the Sheet it was typed on (ADR-0331 §5).
        const view = this.#views.get(sheet);
        const version = this.#source.snapshot().rowSequenceVersion;
        if (grid !== undefined) {
            if (view !== undefined) grid.showViewWith(view, version);
            else grid.showNewView(version, { range: { topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }, focus: { row: 0, column: 0 } });
        }
        grid?.update(this.#gridOptions());
        this.#paintFrame();
        if (match !== undefined) grid?.placeMatch(match, version);
    }

    // The undo stack where it moved, then the document, then a change to the Sheets where the names moved. The stack goes
    // first so a Consumer that renders its own Undo when it hears the document, as a Blazor one does, reads it as it stands. The names are taken as heard before either
    // handler runs, so one that throws or acts on the Sheet again leaves the next change said against these.
    #raiseDocument(): void {
        this.#raiseHistory();
        const before = this.#sheetNames;
        const after = this.#workbook.sheets.map(sheet => sheet.name);
        const sheetsChanged = after.length !== before.length || after.some((name, at) => name !== before[at]);
        this.#sheetNames = after;
        const change: SheetsChange = { before, after, shown: this.#workbook.shown.name };
        const { onWorkbookChanged } = this.#options;
        if (onWorkbookChanged !== undefined) {
            const raised = this.#workbook.toDocument();
            this.#raised.add(raised);
            onWorkbookChanged(raised);
        }
        if (sheetsChanged) this.#options.onSheetsChanged?.(change);
    }

    // A document opened, with its seed: the Consumer's, or the one just chosen, at a count of 0 changes (ADR-0180). Its
    // Sheets' names are the ones the Consumer has heard.
    #open(options: SheetOptions, document = options.document, chosenSeed = this.#chosenSeed): Workbook {
        const size = sheetSizeOf(options);
        const workbook = document === undefined ? new Workbook(Culture.of(options.locale ?? navigator.language), undefined, size) : Workbook.open(document, size);
        workbook.setSeed(options.seed ?? chosenSeed, 0);
        if (options.functions !== undefined) workbook.setCustomFunctions(options.functions);
        // The day and the clock, before any row is read: every Sheet reads them, one added later too. NOW reads the zone
        // the options name when the engine asks, once per recalculation.
        workbook.nowSource = () => {
            const zone = this.#zoneOf(this.#options);
            return zone === undefined ? undefined : momentIn(zone, new Date());
        };
        workbook.setToday(this.#resolveDay(options));
        // The document's NOW was computed before the clock was given, and waits until it is read again.
        workbook.recalculateVolatile();
        this.#sheetNames = workbook.sheets.map(sheet => sheet.name);
        return workbook;
    }

    // ---- The Sheet Day and NOW (ADR-0121, ADR-0124) ---------------------------------------------------------

    // The zone the options name, else the browser's; none where the browser does not say it (ADR-0121).
    #zoneOf(options: SheetOptions): string | undefined {
        return options.timeZone ?? this.#browserZone;
    }

    // The fixed day, else the day in the zone now; none while no zone is known, when TODAY() waits.
    #resolveDay(options: SheetOptions): SheetDay | undefined {
        if (options.today !== undefined) return options.today;
        const zone = this.#zoneOf(options);
        return zone === undefined ? undefined : dayOf(momentIn(zone, new Date()));
    }

    // Reads the day again when it can have changed: at the next midnight in the zone, and at most an hour after this
    // reading. With a fixed day, nothing is armed.
    #armTheDay(): void {
        clearTimeout(this.#dayTimer);
        this.#dayTimer = undefined;
        const zone = this.#zoneOf(this.#options);
        if (this.#options.today !== undefined || zone === undefined) return;
        const due = untilTheDayIsReadAgainMs(momentIn(zone, new Date()));
        this.#dayTimer = setTimeout(() => {
            this.#dayTimer = undefined;
            if (this.#destroyed) return;
            const change = this.#workbook.setToday(this.#resolveDay(this.#options));
            this.#armTheDay();
            this.#changedByTheClock(change);
        }, due);
    }

    // Moves NOW on as the minute turns: the volatile Formulas are recalculated, and nothing at all where there are none.
    #armTheMinute(): void {
        clearTimeout(this.#minuteTimer);
        this.#minuteTimer = setTimeout(() => {
            this.#minuteTimer = undefined;
            if (this.#destroyed) return;
            this.#armTheMinute();
            if (this.#workbook.hasVolatileFormulas) this.#changedByTheClock(this.#workbook.recalculateVolatile());
        }, untilTheMinuteTurnsMs(Date.now()));
    }

    // What the clock moved, painted only where it reached a row of the Sheet shown, or what a Conditional Format shows on
    // one (ADR-0770): a RAND or an OFFSET recalculated by the minute changes nothing there, and the Sheet is left as it stands.
    #changedByTheClock(change: WorkbookChange): void {
        const shown = change.for(this.#source.sheet);
        if (shown.rows.length > 0 || shown.recalculated.length > 0 || shown.reformatsUnnamedRows) this.#changed([change], false, false);
    }

    // ---- The notice ------------------------------------------------------------------------------------------

    /** Says `sentence` in the notice. One the grid has already said in its own live region is shown but not said
     * again (ADR-0203). */
    #tell(sentence: string, { outlivesMove = false, saidByGrid = false }: { readonly outlivesMove?: boolean; readonly saidByGrid?: boolean } = {}): void {
        this.#noticeOutlivesMove = outlivesMove;
        if (saidByGrid) {
            const span = document.createElement('span');
            span.setAttribute('aria-hidden', 'true');
            span.textContent = sentence;
            this.#notice.replaceChildren(span);
            return;
        }
        this.#notice.textContent = sentence;
    }

    #clearNotice(): void {
        this.#noticeOutlivesMove = false;
        this.#notice.replaceChildren();
    }

    #alive(): void {
        if (this.#destroyed) throw new Error('This Sheet was destroyed.');
    }

    static #checked(options: SheetOptions): SheetOptions {
        // Checked as an untyped caller may hand them, where they arrive (CONVENTIONS.md).
        const given: unknown = options;
        if (typeof given !== 'object' || given === null) throw new TypeError("A Sheet's options are an object.");
        const { locale, seed }: { readonly locale?: unknown; readonly seed?: unknown } = options;
        if (locale !== undefined && typeof locale !== 'string') throw new TypeError("A Sheet's locale is a language tag, such as 'en-US'.");
        // Refused here, before anything changes, where the engine would refuse it only once the Sheet had taken it.
        if (seed !== undefined && (typeof seed !== 'bigint' || seed < 0n || seed > maxSeed)) {
            throw new RangeError(`${typeof seed === 'bigint' ? seed.toString() : typeof seed} is not a seed: a seed is a bigint from 0 to 2^64 - 1.`);
        }
        const { timeZone, today }: { readonly timeZone?: unknown; readonly today?: unknown } = options;
        if (timeZone !== undefined) {
            if (typeof timeZone !== 'string') throw new TypeError("A Sheet's time zone is an IANA name, such as 'Asia/Tokyo'.");
            checkTimeZone(timeZone);
        }
        if (today !== undefined && !isSheetDay(today)) throw new RangeError("A Sheet Day is a calendar day from 1900 to 9999: { year, month, day }.");
        // The day is taken as it is now: one the Consumer changes in place afterwards is a new day only when handed over again.
        const taken = today === undefined ? options : { ...options, today: { year: today.year, month: today.month, day: today.day } };
        const author: unknown = options.commentAuthor;
        if (author !== undefined) {
            const { name, userId, providerId }: { readonly name?: unknown; readonly userId?: unknown; readonly providerId?: unknown } = typeof author === 'object' && author !== null ? author : {};
            if (typeof name !== 'string' || name.trim() === '') throw new TypeError("A Sheet's commentAuthor is { name, userId?, providerId? }, its name not empty (ADR-0776).");
            if ([userId, providerId].some(each => each !== undefined && typeof each !== 'string')) throw new TypeError("The userId and the providerId of a Sheet's commentAuthor are texts (ADR-0776).");
        }
        checkToolbar(options.toolbar);
        checkFontNames(options.fontNames);
        // Refused here by name, as the engine's size refuses one (ADR-0460).
        sheetSizeOf(options);
        const figures: unknown = options.summaryFigures;
        if (figures !== undefined && (!Array.isArray(figures) || figures.some((figure: unknown) => !summaryFigureOrder.some(known => known === figure)))) {
            throw new TypeError(`summaryFigures is a list of the figures ${summaryFigureOrder.join(', ')} (ADR-0130).`);
        }
        if (options.functions !== undefined) checkCustomFunctions(options.functions);
        const onFunctionFailed: unknown = options.onFunctionFailed;
        if (onFunctionFailed !== undefined && typeof onFunctionFailed !== 'function') throw new TypeError('onFunctionFailed is a function of the failure (ADR-0843).');
        const onFontProblem: unknown = options.onFontProblem;
        if (onFontProblem !== undefined && typeof onFontProblem !== 'function') throw new TypeError('onFontProblem is a function of the font problem (ADR-0630).');
        const defaults: unknown = options.presentationDefaults;
        if (defaults !== undefined && !(defaults instanceof GridPresentationDefaults)) {
            throw new TypeError('presentationDefaults is a GridPresentationDefaults, as a Wrapper makes one (ADR-0030).');
        }
        const chrome: unknown = options.chrome;
        if (chrome !== undefined) {
            if (typeof chrome !== 'object' || chrome === null) throw new TypeError("A Sheet's chrome is an object of Chrome slots, each a mount function (ADR-0390).");
            const names: readonly string[] = [...sheetSlotNames, ...gridChromeSlotNames];
            for (const [name, slot] of Object.entries(chrome)) {
                // The stylesheets the Chrome brings are the grid's to check, as it renders their notices (ADR-0123).
                if (name === 'stylesheets') continue;
                if (!names.includes(name)) throw new TypeError(`A Sheet's chrome has no slot '${name}': its slots are ${names.join(', ')} (ADR-0390).`);
                if (slot !== undefined && typeof slot !== 'function') throw new TypeError(`chrome.${name} is a mount function (ADR-0390).`);
            }
        }
        const handlers: readonly (readonly [string, unknown])[] = [
            ['onWorkbookChanged', options.onWorkbookChanged], ['onSheetsChanged', options.onSheetsChanged], ['onHistoryChanged', options.onHistoryChanged],
            ['onEditingChanged', options.onEditingChanged], ['onSelectionChanged', options.onSelectionChanged],
            ['onShowToolbarChanged', options.onShowToolbarChanged], ['onLinkedColumnColoursChanged', options.onLinkedColumnColoursChanged],
            ['onPointingRefused', options.onPointingRefused], ['onSummaryFiguresChanged', options.onSummaryFiguresChanged],
            ['onSelectionSummaryChanged', options.onSelectionSummaryChanged], ['onFormatKeyRefused', options.onFormatKeyRefused],
            ['commandLabel', options.commandLabel],
        ];
        const scope: unknown = options.pointingScope;
        if (scope !== undefined && !(scope instanceof PointingScope)) throw new TypeError('pointingScope is a PointingScope (ADR-0058).');
        for (const [name, handler] of handlers) {
            if (handler !== undefined && typeof handler !== 'function') throw new TypeError(`${name} is a function.`);
        }
        return taken;
    }
}

// A Sheet as its Pointing Scope reads it (ADR-0058): its declared tables, read as they stand when asked.
function pointingSheet(
    linkedTables: () => readonly LinkedTable[], edit: Pick<PointingSheet, 'writePointedText' | 'takeBackPointedText' | 'tellPointingRefused'>,
): PointingSheet {
    return {
        get linkedTables() { return linkedTables(); },
        rootId: undefined,
        writePointedText: edit.writePointedText,
        takeBackPointedText: edit.takeBackPointedText,
        tellPointingRefused: edit.tellPointingRefused,
    };
}

// The Match Mark's rule (ADR-0332 §4): the one a step finds by, so a mark is never a match no step reaches.
const sheetFindMatch = (row: SheetRow, column: GridColumn<SheetRow>, pattern: GridFindPattern): boolean => {
    const at = CellAddress.tryParseColumn(column.name);
    if (at === undefined) throw new Error(`Internal: '${column.name}' is not one of the Sheet's columns.`);
    return sheetCellMatches(row.sheet, row.placeAt(at), pattern, row.at(at)?.text);
};

/** A cell a Replace All over the Workbook could not write, as the find panel names it: by its Sheet and column. */
function refusedCellOf(cell: { readonly sheet: Sheet; readonly address: CellAddress }, reason: string): FindPanelRefusedCell {
    return { rowNumber: cell.address.row + 1, column: sheetQualifier(cell.sheet) + CellAddress.columnName(cell.address.column), reason };
}

/** The commands of a Sheet Tab's menu, in its order (ADR-0331 §4). */
const tabCommandOrder: readonly SheetTabCommand[] = ['rename', 'delete', 'moveLeft', 'moveRight', 'copy'];
// After Protect Sheet, as Excel's menu has them (ADR-0735 section 3).
const tabShowingCommands: readonly SheetTabCommand[] = ['tabColour', 'hide', 'unhide'];

/** The keys the Sheet declares to its grid: Excel's formatting keys and its insert and delete keys (ADR-0050 item 14). */
const sheetDeclaredKeys: readonly string[] = Object.freeze([...sheetFormatKeysDeclared(), ...sheetStructureKeysDeclared(), ...sheetHidingKeysDeclared(),
    ...sheetFilterKeysDeclared(), ...sheetAnnotationKeysDeclared()]);

// A header cell's text, which names its column in the AutoFilter's button and popover; its letters where it holds none.
function headerName(sheet: Sheet, row: number, column: number): string {
    const value = sheet.getValue(new CellAddress(row, column));
    if (value === undefined) return CellAddress.columnName(column);
    const text = sheet.getDisplay(new CellAddress(row, column)).text;
    return text === '' ? CellAddress.columnName(column) : text;
}

/** How a Reference names `sheet` before its cell, quoted where its name needs it: `Sheet2!`, `'Q1 Sales'!`. */
function sheetQualifier(sheet: Sheet): string {
    const a1 = referenceText(new CellRange(new CellAddress(0, 0)), sheet.name);
    return a1.slice(0, a1.length - 'A1'.length);
}

function unreachableColumn(position: number): never {
    throw new Error(`Internal: no column of the request stands at ${String(position)}.`);
}

function unreachableRow(row: number): never {
    throw new Error(`Internal: the Sheet row ${String(row + 1)} is hidden, and a plan over the grid's rows named it.`);
}

// A dialog of the Sheet's own that stands in the grid's popover frame over the Selection it was opened on.
type SheetDialogPanel = SheetRuleForm | SheetRulesManager | SheetValidationPanel;

// What the grid is told of a Sheet's Data Validations and Annotations.
type ValidationOptions = Pick<GridOptions<SheetRow>, 'cellState' | 'cellMessage'>;

/** What the grid is given for the cells that wear a mark: a Board's (ADR-0890), or an Unread Cell's (ADR-0835). */
interface CellMarks extends Required<ValidationOptions> {
    readonly cellMessage: (row: SheetRow, column: GridColumn<SheetRow>) => string | undefined;
}

// The messages said of one cell, one under the other; none where there is none.
function joined(messages: readonly (string | undefined)[]): string | undefined {
    const said = messages.filter(each => each !== undefined);
    return said.length === 0 ? undefined : said.join('\n\n');
}

// A cell as a panel or a menu read it: what is said about it, and its Entry.
interface CellRead {
    readonly annotation: CellAnnotation | undefined;
    readonly entry: string;
}

const sameRead = (a: CellRead, b: CellRead): boolean => a.entry === b.entry
    && (a.annotation === undefined || b.annotation === undefined ? a.annotation === b.annotation : sameAnnotation(a.annotation, b.annotation));

const addressOf = (row: SheetRow, column: GridColumn<SheetRow>): CellAddress => new CellAddress(row.index, indexOf(column));

// Whether the cell is a header cell of the AutoFilter.
const isFilterHeader = (filter: SheetAutoFilter, row: number, column: number): boolean =>
    row === filter.headerRow && column >= filter.range.first.column && column <= filter.range.last.column;

// Whether a cell under `validation` has a list to drop down.
const hasDropDown = (validation: DataValidation | undefined): boolean =>
    validation?.dropDown === true && (validation.rule.kind === 'list' || validation.rule.kind === 'listFrom');

// Each Toolbar Item's KeyTip, Excel's Home tab's where Excel has one (ADR-0100; a reading until a Windows run reads them
// all). Strikethrough has none in Excel, and ExSheet's own is 4. Excel reaches Format Cells… through the Cells group's
// Format menu, O, then E: ExSheet has no such menu, so its letters are both, O narrowing to it and E running it.
const toolbarKeyTips: Readonly<Record<SheetToolbarCommand, string>> = {
    fontName: 'FF', fontSize: 'FS', increaseFontSize: 'FG', decreaseFontSize: 'FK', bold: '1', italic: '2', underline: '3', strikethrough: '4', fontColour: 'FC', fill: 'H', borders: 'B',
    alignTop: 'AT', alignMiddle: 'AM', alignBottom: 'AB', alignLeft: 'AL', alignCenter: 'AC', alignRight: 'AR',
    decreaseIndent: '5', increaseIndent: '6', wrapText: 'W', mergeCells: 'M', numberFormat: 'N', percent: 'P', comma: 'K', formatCells: 'OE',
    // Excel's View tab's, reached by Alt, W, F (ADR-0730 section 4): a row of the Consumer's keyed W holds it.
    freezePanes: 'F',
    // Excel's Home tab's Sort & Filter, Alt, H, S (ADR-0732 section 5).
    sort: 'S',
    // Excel's Data tab's Filter, Alt, A, T (ADR-0733 section 4).
    filter: 'T',
    // Excel's Home tab's Conditional Formatting, Alt, H, L (ADR-0770 section 5).
    conditionalFormat: 'L',
    // Excel's Data tab's Data Validation, Alt, A, V (ADR-0773 section 7).
    dataValidation: 'V',
    // Excel's Review tab's New Comment, Alt, R, C (ADR-0776 section 4).
    comments: 'C',
};

// Excel's Borders presets, in its list's order, each relative to every selected range as Format Cells' are (ADR-0100).
const toolbarBorders: readonly SheetToolbarBorder[] = ['bottom', 'top', 'left', 'right', 'none', 'all', 'outside', 'thickOutside'];
const thinLine = new BorderLine('thin');
const borderPresets: Readonly<Record<SheetToolbarBorder, BorderChange>> = {
    bottom: new BorderChange({ bottom: thinLine }),
    top: new BorderChange({ top: thinLine }),
    left: new BorderChange({ left: thinLine }),
    right: new BorderChange({ right: thinLine }),
    none: BorderChange.none,
    all: new BorderChange({ top: thinLine, bottom: thinLine, left: thinLine, right: thinLine, insideHorizontal: thinLine, insideVertical: thinLine }),
    outside: BorderChange.outline(thinLine),
    thickOutside: BorderChange.outline(new BorderLine('thick')),
};

// An alignment item's change: the alignment, or General where the Focus cell has it, as Excel's buttons do (ADR-0100).
const align = (alignment: HorizontalAlignment) => (focused: CellFormat): CellFormatChange =>
    new CellFormatChange({ alignment: focused.alignment === alignment ? 'general' : alignment });

// A vertical alignment item's change (ADR-0873): the alignment, or Bottom, the default, where the Focus cell has it, as
// the horizontal ones go back to General.
const alignVertically = (verticalAlignment: VerticalAlignment) => (focused: CellFormat): CellFormatChange =>
    new CellFormatChange({ verticalAlignment: focused.placement.verticalAlignment === verticalAlignment ? 'bottom' : verticalAlignment });

// The default row: Excel's Home tab's commands in its order (ADR-0100).
const defaultToolbarRow: readonly (SheetToolbarCommand | 'separator')[] = [
    'bold', 'italic', 'underline', 'strikethrough', 'separator', 'fontColour', 'fill', 'separator', 'borders', 'separator',
    'alignLeft', 'alignCenter', 'alignRight', 'separator', 'numberFormat', 'percent', 'comma', 'separator', 'formatCells',
];

// The Toolbar's rows as the options give them. The grid's height is laid out from their count without drawing them.
const toolbarRowsOf = (options: SheetOptions): readonly (SheetToolbarRowOptions | 'default')[] => options.toolbar ?? ['default'];

// The Toolbar's rows as an untyped caller may hand them (CONVENTIONS.md): refused by what is wrong, before anything changes.
function checkToolbar(given: unknown): void {
    if (given === undefined) return;
    if (!Array.isArray(given) || given.length === 0) throw new TypeError("A Sheet Toolbar's rows are a list of one row or more; a toolbar of none is not shown: leave showToolbar off.");
    const rows: readonly unknown[] = given;
    if (rows.filter(row => row === 'default').length > 1) throw new RangeError("ExSheet's default row stands once on a toolbar (ADR-0100).");
    for (const row of rows) {
        if (row === 'default') continue;
        if (typeof row !== 'object' || row === null) throw new TypeError("A Toolbar Row is 'default' or { label, keyTip?, items }.");
        const { label, keyTip, items }: { readonly label?: unknown; readonly keyTip?: unknown; readonly items?: unknown } = row;
        if (typeof label !== 'string' || label === '') throw new TypeError("A Toolbar Row's label, its accessible name, is a string that is not empty.");
        checkKeyTip(keyTip, `the Toolbar Row '${label}'`);
        // A row of nothing would take a band off the Sheet's height and show nothing in it.
        if (!Array.isArray(items) || items.length === 0) throw new TypeError(`The items of the Toolbar Row '${label}' are a list of one item or more.`);
        const entries: readonly unknown[] = items;
        for (const entry of entries) {
            if (entry === 'separator') continue;
            if (typeof entry === 'string') {
                if (!Object.hasOwn(toolbarKeyTips, entry)) throw new RangeError(`'${entry}' is not one of ExSheet's toolbar commands: ${Object.keys(toolbarKeyTips).join(', ')}.`);
                continue;
            }
            if (typeof entry !== 'object' || entry === null) throw new TypeError("A Toolbar Row's item is one of ExSheet's commands, 'separator', or a button { text, onPress, keyTip?, disabledReason?, content? }.");
            const { text, onPress, keyTip: letters, disabledReason, content }: {
                readonly text?: unknown; readonly onPress?: unknown; readonly keyTip?: unknown; readonly disabledReason?: unknown; readonly content?: unknown;
            } = entry;
            if (typeof text !== 'string' || text === '') throw new TypeError("A toolbar button's text, its name, is a string that is not empty.");
            if (typeof onPress !== 'function') throw new TypeError(`The toolbar button '${text}' has an onPress, which is a function.`);
            checkKeyTip(letters, `the button '${text}'`);
            if (disabledReason !== undefined && typeof disabledReason !== 'string') throw new TypeError(`The disabledReason of the toolbar button '${text}' is a string, or undefined where it can be pressed.`);
            if (content !== undefined && typeof content !== 'function') throw new TypeError(`The content of the toolbar button '${text}' is a function that mounts it into the element it is handed.`);
        }
    }
    refuseCollidingKeyTips(given);
}

// The KeyTips of one level, refused where one begins another.
function refuseCollidingAtOneLevel(tips: readonly { readonly letters: string; readonly name: string }[]): void {
    tips.forEach((tip, i) => {
        for (const other of tips.slice(0, i)) {
            if (tip.letters.startsWith(other.letters) || other.letters.startsWith(tip.letters)) {
                throw new RangeError(`The KeyTips '${other.letters}' of ${other.name} and '${tip.letters}' of ${tip.name} collide at one level: typed, one would be taken for the other. Give one of them other letters (ADR-0100).`);
            }
        }
    });
}

// KeyTip letters are typed: letters or digits, one or more, read without case.
function checkKeyTip(letters: unknown, name: string): void {
    if (letters !== undefined && (typeof letters !== 'string' || !/^[\p{L}\p{N}]+$/u.test(letters))) {
        throw new TypeError(`The KeyTip of ${name} is letters or digits that can be typed, such as 'R'.`);
    }
}

// The KeyTip letters of a toolbar's rows, and of each row's items, which may not be taken for one another at one level
// (ADR-0100): one that begins another would be typed as it. Refused by name.
function refuseCollidingKeyTips(rows: readonly (SheetToolbarRowOptions | 'default')[]): void {
    refuseCollidingAtOneLevel(rows.flatMap(row => {
        if (row === 'default') return [{ letters: 'H', name: "ExSheet's default row" }];
        return row.keyTip === undefined ? [] : [{ letters: row.keyTip.toUpperCase(), name: `the Toolbar Row '${row.label}'` }];
    }));
    for (const row of rows) {
        if (row === 'default') continue;
        refuseCollidingAtOneLevel(row.items.flatMap(item => {
            if (item === 'separator') return [];
            if (typeof item === 'string') return [{ letters: toolbarKeyTips[item], name: `the item '${item}'` }];
            return item.keyTip === undefined ? [] : [{ letters: item.keyTip.toUpperCase(), name: `the button '${item.text}'` }];
        }));
    }
}

// The Name Box names the Focus as A1 does (ADR-0051).
// The Sheet Size the options give, Excel's unless one is given (ADR-0460).
function sheetSizeOf(options: SheetOptions): SheetSize {
    const given: unknown = options.sheetSize;
    if (given === undefined) return SheetSize.excel;
    if (typeof given !== 'object' || given === null) throw new TypeError("A Sheet's sheetSize is { rows, columns } (ADR-0460).");
    const keys = Object.keys(given);
    if (keys.length === 0 || keys.some(key => key !== 'rows' && key !== 'columns'))
        throw new TypeError(`A Sheet's sheetSize is { rows, columns }, one of them or both; it was given ${keys.length === 0 ? '{}' : `{ ${keys.join(', ')} }`} (ADR-0460).`);
    const { rows, columns }: { readonly rows?: unknown; readonly columns?: unknown } = given;
    return new SheetSize(countOf(rows, 'rows', SheetSize.excel.rows), countOf(columns, 'columns', SheetSize.excel.columns));
}

/** A count of a `sheetSize`, Excel's when it is not given; one given as anything but a number is refused by name. */
function countOf(given: unknown, name: 'rows' | 'columns', excel: number): number {
    if (given === undefined) return excel;
    if (typeof given !== 'number') throw new TypeError(`A Sheet's sheetSize.${name} is a number (ADR-0460).`);
    return given;
}

// The size of a range a drag selects, in the Name Box, as Excel's shows it while the button is down (ADR-0052).
const nameBoxSizeLabel = (range: SelectionRange): string =>
    `${String(range.rowCount)}R x ${String(range.columnCount)}C`;

// A Row Heading is Excel's row number, which is the position plus one in every culture (ADR-0050, ADR-0048).
const rowLabel = (row: number): string => String(row + 1);

/** The cell the first pasted field ExSheet marked refused was copied from, in the order of the copied block, or
 * `undefined` for a paste that holds none. */
function firstRefusedIn(intent: GridPasteIntent): CellAddress | undefined {
    const source = intent.plan.source;
    for (const range of intent.plan.targets) {
        // Every field of the block lands in each target range, from its top-left (ADR-0014).
        for (let row = 0; row < Math.min(source.rows, range.rowCount); row++) {
            for (let column = 0; column < Math.min(source.columns, range.columnCount); column++) {
                const from = refusedIn(intent.markFor({ row: range.topRow + row, column: range.leftColumn + column }));
                if (from !== undefined) return from;
            }
        }
    }
    return undefined;
}

/** Each row of `runs`, in order, with the first and last column its run writes. */
function* rowsOf(runs: readonly CellRange[]): Generator<readonly [row: number, first: number, last: number]> {
    for (const { first, last } of runs) {
        for (let row = first.row; row <= last.row; row++) yield [row, first.column, last.column];
    }
}

function firstTarget(intent: GridPasteIntent): SelectionRange {
    const [first] = intent.plan.targets;
    if (first === undefined) throw new Error('Internal: a paste names at least one target.');
    return first;
}

// Format Cells drawn by a Chrome (ADR-0390): the slot it stands in, in the grid's popover frame, and its contents,
// taken away however the frame closes. Its calls reach nothing once they are.
class SlottedFormatCells {
    readonly element: HTMLElement;
    readonly #mount: SheetFormatCellsSlot;
    #cleanup: (() => void) | undefined;
    #live = false;

    constructor(doc: Document, mount: SheetFormatCellsSlot) {
        this.#mount = mount;
        this.element = doc.createElement('div');
        // A class of its own, by which Ctrl+1 inside it opens nothing more: not the built-in Format Cells', whose layout
        // is the built-in contents'.
        this.element.className = 'ex-format-cells-slot';
    }

    get live(): boolean {
        return this.#live;
    }

    mount(context: SheetFormatCellsSlotContext): void {
        this.#live = true;
        this.#cleanup = mountedSlot('formatCells', () => this.#mount(this.element, context));
    }

    dispose(): void {
        if (!this.#live) return;
        this.#live = false;
        const cleanup = this.#cleanup;
        this.#cleanup = undefined;
        cleanup?.();
    }
}

// Runs of positions, merged where they meet or overlap, in order: each hidden or shown once (ADR-0731).
function mergedRuns(runs: readonly { readonly first: number; readonly count: number }[]): { readonly first: number; readonly count: number }[] {
    const merged: { first: number; count: number }[] = [];
    for (const run of runs.toSorted((a, b) => a.first - b.first)) {
        const last = merged.at(-1);
        if (last !== undefined && run.first <= last.first + last.count) last.count = Math.max(last.count, run.first + run.count - last.first);
        else merged.push({ first: run.first, count: run.count });
    }
    return merged;
}

// The Selection read under `before` as the grid shows it under `after` (ADR-0731 section 3): each range by the Sheet's
// cells it covers, those of which no cell is shown left out; the Focus on its cell where that is shown and in a range
// kept, else on the first cell of the last range kept. Where none is kept, the cell the grid now shows at the Focus's
// place, as the arrows would land below the rows just hidden.
function mappedSelection(selection: GridSelection, before: SheetPlaces, after: SheetPlaces): { readonly ranges: readonly SelectionRange[]; readonly focus: CellPosition } {
    const ranges = selection.ranges.flatMap(range => {
        const shown = after.selection(before.range(range));
        return shown === undefined ? [] : [shown];
    });
    const focus = selection.focus;
    const focusAt = focus === undefined ? undefined : after.position(before.address(focus));
    if (focusAt !== undefined && ranges.some(range => contains(range, focusAt))) return { ranges, focus: focusAt };
    const last = ranges.at(-1);
    if (last !== undefined) return { ranges, focus: { row: last.topRow, column: last.leftColumn } };
    const row = Math.min(focus?.row ?? 0, after.rowCount - 1); // oxlint-disable-line ex-grid/no-stand-in-default -- a Selection with no Focus is placed from the first cell
    const column = Math.min(focus?.column ?? 0, after.columnCount - 1); // oxlint-disable-line ex-grid/no-stand-in-default -- as above
    return { ranges: [{ topRow: row, leftColumn: column, rowCount: 1, columnCount: 1 }], focus: { row, column } };
}

function contains(range: SelectionRange, at: CellPosition): boolean {
    return at.row >= range.topRow && at.row < range.topRow + range.rowCount && at.column >= range.leftColumn && at.column < range.leftColumn + range.columnCount;
}

// The Merge & Centre list, in Excel's order (ADR-0877 section 2).
const mergeChoices: readonly SheetMergeChoice[] = ['mergeCenter', 'mergeAcross', 'mergeCells', 'unmergeCells'];

// How many cells of `ranges` would lose what they hold: every one that holds something or has an Annotation, but the first of
// its range, or, across, of its row, and the cell of the Annotation kept (ADR-0877 section 2).
function discardedBy(sheet: Sheet, ranges: readonly CellRange[], across: boolean): number {
    let discarded = 0;
    for (const range of ranges) {
        const groups = new Map<number, { readonly held: CellAddress[]; readonly annotated: CellAddress[] }>();
        const groupOf = ({ row }: CellAddress): { readonly held: CellAddress[]; readonly annotated: CellAddress[] } => {
            const at = across ? row : range.first.row;
            const group = groups.get(at) ?? { held: [], annotated: [] };
            groups.set(at, group);
            return group;
        };
        for (const address of sheet.entryAddressesIn(range)) groupOf(address).held.push(address);
        for (const { address } of sheet.annotations) if (range.contains(address)) groupOf(address).annotated.push(address);
        for (const { held: [kept, ...others], annotated } of groups.values()) {
            const note = annotated.find(address => kept?.equals(address) === true) ?? annotated[0];
            discarded += new Set([...others, ...annotated.filter(address => address !== note)].map(address => address.key)).size;
        }
    }
    return discarded;
}
