// The grid in the DOM (ADR-0350 sections 2 and 4): the Script Core builds and updates the elements inside
// the instance root itself, to the DOM contract the C# core writes, so ex-grid.css and layer 3 read both
// alike. A row is plain markup and the only unit that is skipped or painted again (ADR-0003); the cells
// are rebuilt with their row.
//
// One pass resolves and paints, as the C# component's render does (PrepareRender, then the markup): what
// the browser told and what the Consumer handed over become the Viewport's slice and the columns on
// screen, and the DOM is brought to them. Anything that changes them asks for a pass, which runs in a
// microtask, so a burst of changes in one task paints once.

import { isA } from './any-window';
import { TouchGestures, touchParameters, type TouchCandidate } from './touch-gestures';
import { showCaret } from './caret-shown';
import { AutoWidth } from '../columns/auto-width';
import { assembleCopy, checkedCopyAnswer, fieldCopyFlavours, type CopyFlavours, type GridCopyRequest } from '../clipboard/clipboard-data';
import { firstCellNotEditable, targetRowsToAsk } from '../clipboard/cell-editable';
import { pasteShape, planCopy, planFill, planPaste, type CopyPlan, type FillPlan, type PastePlan } from '../clipboard/clipboard-rules';
import { GridClearIntent } from '../clipboard/clear-intent';
import {
    actionWithheldRefusalId, columnPlaceholder, commitAlreadyLandedId, commitCancelledId, copyRefusalLabelIds, errorStepMovedId,
    errorStepNoneId, heldInputLostId, pasteAlreadyLandedId, pasteRefusalLabelIds, pasteUnderWayId, rowCommandRefusalId, typingNotTakenId,
    rowPlaceholder, shapeMismatchMaySpillLabelId,
} from '../chrome/refusal-words';
import { builtInCommandLabel } from '../chrome/command-labels';
import { summaryLabelIds } from '../chrome/summary-words';
import { columnWidthLabelIds } from '../chrome/column-width-words';
import { computedColumnLabelIds } from '../chrome/computed-column-words';
import { rowHeightLabelIds } from '../chrome/row-height-words';
import { markLabelIds } from '../chrome/mark-words';
import { selectionLabelIds } from '../chrome/selection-words';
import { gridCommandIds, gridLabelIds, reloadNoticeLabelIds } from '../chrome/command-ids';
import { filledWords } from '../chrome/filled-words';
import { historyLabelIds } from '../chrome/history-words';
import type { GridHistory, GridStepDirection, GridStepOutcome } from '../history/grid-history';
import { placedCells, restoredCells, type GridRestored } from '../history/restored';
import { letterOf, menuLetter, resolveColumnMenuKey, resolveMenuKey } from '../chrome/menu-keys';
import { canApply } from '../chrome/filter-panel-choices';
import { FilterPanelModel } from '../chrome/filter-panel-model';
import { filterOperatorsFor, searchWords, type FilterSpec, type GridFilter } from '../query/filter';
import { parseClipboardBlock, type ClipboardBlock } from '../clipboard/clipboard-parse';
import { GridPasteIntent } from '../clipboard/paste-intent';
import { ColumnGeometry, sameColumnRange, type ColumnRange } from '../columns/column-geometry';
import type { HeaderGroup, HeaderGroupLayout, HeaderGroupToggle } from '../columns/header-groups';
import { reorderColumns } from '../columns/header-reorder';
import { hashesWhenOverflowing, decideOverflow, type OverflowDecision } from '../columns/overflow-rules';
import { changeHighlightShowingUntil } from '../cells/change-highlight';
import { entryFor, rawText, textFor } from '../cells/display-text';
import { checkedVerdict, GridEditIntent, type EditDiscardReason, type EditVerdict } from '../cells/edit-intent';
import {
    cancelsPending, editsAsTyped, elementDefault, eventAgain, heldEvent, heldEventTypes, heldInputOf, inputDefault, isClipboardKey,
    keyDefault, selectionOf, typedField, typeText, type HeldInput, type PendingCommit, type GridTurn,
} from './pending-commit';
import { HeldTextCommit } from './held-text-commit';
import { EditHistory, isHistoryInput, type EditState } from './edit-history';
import type { GridMetrics, GridHeaderDisplay } from '../grid-metrics';
import type { CellAppearance, FilledText, CellTextMeasure } from '../cells/cell-appearance';
import type { GridFindResult } from '../finding/find';
import { frozenList } from '../frozen-list';
import { defined, elementAt, itemAt, unreachable } from '../must';
import { isThenable } from '../thenable';
import { editingKeysByMode } from '../keys/editing-keys';
import {
    canonicalKey, copiesWithHeaders, errorStepOf, headerGroupKeyOf, resolveKey, rowEditKeyOf, rowPanelKeyOf, type GridKeyAction,
    type KeyPress,
} from '../keys/grid-keys';
import type { GridErrorStepRequest } from '../cells/grid-ruleset';
import { ErrorCountBox, ErrorCountQuestions } from './error-count';
import { cellClasses, type CellState, type CellTone, type MatchMark } from '../paint/cell-classes';
import { rowMarkStyles } from '../paint/heading-mark-styles';
import { rowClasses, type RowKind } from '../paint/row-classes';
import { rowMarkHeaderPress, rowMarkHeaderState, type MarkRefusalReason, type RowMarkIntent, type RowMarks } from '../rows/row-marks';
import { cell as cellPosition, sameCell, type CellPosition, type GridDirection, type GridExtent } from '../selection/cell';
import { markedRows, wholeRowRuns, runsHold } from '../selection/heading-marks';
import { edgeBandRowsPerTick } from '../selection/edge-band';
import { HeldSelection } from '../selection/held';
import type { MergedRanges } from '../selection/merged-ranges';
import {
    bottomRow, boundingRange, fromCorners, rangeCellCount, rangeContains, rightColumn, sameRange as sameSelectionRange, selectionRange,
    spansEveryColumn, spansEveryRow, type SelectionRange,
} from '../selection/range';
import { GridFillIntent } from '../selection/fill-intent';
import {
    fillExtensionFor, fillHandleCorner, fillHandleRange, planHandleFill, type FillExtension, type FillHandleCorner,
} from '../selection/fill-rules';
import { selectionHandleAt, selectionHandleMove, touchFillHandleAt, type SelectionHandleCorner } from '../selection/selection-handle';
import {
    handle as paintedHandle, handleCell, handleCentrePx, gripResizes, gripCursor, type ReadableEdge, type ReferenceGripKind,
} from '../paint/selection-styles';
import { Selection } from '../selection/selection';
import { nextSort } from '../query/sort';
import type { GridSource, GridSourceState } from '../source/grid-source';
import { filterSearching, filterWhere, filtersEqual, filterWith, filterWithout, searchesEqual, specsEqual } from '../source/filters';
import { InMemoryGridSource } from '../source/in-memory-source';
import type { SummaryFigure } from '../summary/summary-accumulator';
import { distinctKeyOf, refuseRepeatedRow, refuseRepeatedRows } from '../source/distinct-rows';
import { keyOf, type RowKey, type RowKeyOf } from '../source/row-key';
import { rowRange, type RowRange } from '../viewport/row-range';
import { clamp } from '../viewport/checks';
import { ViewportBox } from '../viewport/viewport-box';
import { PageGeometry } from '../viewport/page-geometry';
import { GroupSpanIndex } from '../viewport/group-spans';
import { EvenRows, rowOffsetsOf, type RowHeights, type RowPlacement } from '../viewport/row-heights';
import { ViewportGeometry } from '../viewport/viewport-geometry';
import type { BrowserReports, FontLoadReport, ViewportReport } from './browser-reports';
import { FontLedger } from './font-ledger';
import {
    familyNames, fontKeyText, fontReadName, measuredTextStyle, type CellWeight, type FontKey, type FontReading, type HeardFont,
    type MeasuredFont,
} from '../columns/measured-font';
import { sameItems } from '../same-items';
import { ClipboardLedger, type LedgerWrite } from './clipboard-ledger';
import {
    GridDeleteRowsIntent, GridInsertRowsIntent, insertionBeside, placeOfAdded, rowsRefusal, rowsTouched, type RowsAdded,
    type RowsRefusalReason,
} from '../rows/row-intents';
import { emptyLabelIds } from '../chrome/empty-words';
import { rowLabelIds, rowsRefusalLabelIds } from '../chrome/row-words';
import { ColumnStyles, layLine } from './column-styles';
import { cellBox, editorAway, keyFieldBox, opensAnEdit } from './cell-editing';
import {
    boundaryLeftPx, columnsResizedWith, dragThresholdPx, dropBoundaries, grabbedAt, guideLeftPx, nearestBoundary, type ColumnGesture,
} from './column-gestures';
import { fieldLines, fieldText, handOver, hasLines, oneLine, writeField, type EditorField } from './editor-lines';
import { declaredWidthPxOf, isFirstOf, mergedClasses, mergedRowOf, type MergedPiece } from './merged-paint';
import { noRepeats, RepeatedValues, type RepeatedCell, type RepeatedRow } from './repeated-values';
import { ColumnPlaces, overhangsOf, type OverhangPiece } from './overhang';
import { CellWidths, type TextWidths } from './cell-widths';
import { edgePx, LineMetrics, RowFitting, textShiftPx } from './row-fitting';
import { RowPanelSlots, type RoomEdges, type RowPanelPass } from './row-panel-slots';
import { lineCount } from '../columns/wrapped-text';
import { draggedRowHeightPx, leastRowHeightPx, rowsResizedWith, type RowResizeGesture } from './row-gestures';
import { CopiedRange } from './copied-range';
import type { GridCommand, GridContextMenuContext } from './grid-command';
import {
    contextMenuRoomPx, contextMenuStyle, editDialogStyle, fillBarStyle, framedContextMenuStyle, MenuItems, popoverAcross, popoverMinWidthPx,
    besideCellStyle, underCellStyle, type CellBoxPx, type MenuKeyTable, type MenuPlace, type VisualRect,
} from './menu-popover';
import {
    columnMenuExtra, ShownSlot, SlottedEditor, SlottedFilterPanel, SlottedMenu, type CellEditorView, type GridCellMessageSlotContext,
    type GridChromeSlot, type GridLoadingIndicatorSlotContext, type GridMenuSlotContext,
} from './grid-chrome';
import { FilterPanel, type FilterPlace, type FilterUi } from './filter-panel';
import type { FindPlace } from './find-panel';
import { GridMarks, rowMarkBox, rowsSelectedIn } from './grid-marks';
import { copyValues, gatherRows, windowCovers, windowRowAt } from './grid-copy';
import { exceedsUtf8 } from './grid-paste';
import type { ActionRefusalReason, GridRefusal } from './grid-refusal';
import {
    headerOf, type GridAction, type GridColumn, type GridTemplate, type GridTemplateCell, type HeadingGap, type ResolvedColumn,
} from './grid-column';
import { moveByKey, movingKinds, type KeyReveal } from './key-moves';
import {
    selectionLayers, type CellButtonPaint, type FillPaint, type GripPaint, type LayerGrip, type LayerPiece, type PointPaint,
    type SelectionLayers,
} from './selection-layers';
import { SummaryMenu, toggledFigures } from './summary-menu';
import { rowsMovedUnder, selectsTwoCells, summaryFiguresShown, SummaryBox, SummaryQuestions, type SummaryAnswerer } from './selection-summary';
import { stylesheetName, stylesheetStamp } from './shipped-stylesheet';
import { barElements, iconElement, markElement } from './cell-drawing';
import { indentWithin, type CellPaint, type CellLayout, type GridCellButton, type GridVerticalAlign } from './cell-paint';
import { GroupPanel, groupedWith } from './group-panel';
import { checkedHeaderButton, type GridHeaderBox, type GridHeaderButton, type GridHeaderPlace } from './header-button';
import { EmptyMessage } from './empty-message';
import { FilterRow, type FilterRowField } from './filter-row';
import { FilterBuilderBand, FilterBuilderPanel } from './filter-builder';
import { groupSummary, type FilterBuilderColumn } from '../chrome/filter-builder-model';
import { filterBuilderLabelIds } from '../chrome/filter-builder-words';
import { ColumnPanel } from './column-panel';
import { columnPanelEntries } from '../chrome/column-panel-model';
import { columnPanelLabelIds } from '../chrome/column-panel-words';
import { conditionsOf, mapFilterSpecs, type FilterGroup } from '../query/filter-group';
import { SearchBox } from './search-box';
import { FormulaBar, type FormulaBarDeclarations, type FormulaBarHooks } from './formula-bar';
import type { ColumnType } from '../query/columns';
import { checkedAppearance, RowAppearances, type CellDrawing, type RowAppearance } from '../paint/row-appearances';
import { ConsumerPopoverFrame, type GridPopoverContext, type GridPopoverPlace } from './consumer-popover';
import { formulaReads, type ComputedColumnDefinition } from '../columns/computed-columns';
import { SizeForm } from './size-form';
import { ComputedColumnForm, type ComputedFormColumn } from './computed-column-form';
import { columnEditorLabelIds } from '../chrome/column-editor-words';
import {
    checkedChoices, choiceNamed, choicesFor, choicesOf, dayOfEntry, entryOfDay, mostChoicesListed, openingEntry, readEntry, steppedText,
    type EntryContext, type EntryReading,
} from './column-editor';
import type { IsoDay } from '../query/dates';
import { calendarCulture, CalendarBox, dayAllowed, dayByKey, dayWithin } from './day-calendar';
import { monthAfter, type CalendarMonth } from '../query/iso-days';
import { isBlank } from '../query/query-engine';
import { browserDay, periodCondition } from '../chrome/period-condition';
import { checkedCompletion, CompletionBox, completionKey, completionPlace, type CompletionPlace } from './completion';
import { checkedRewrite, pointArrowOf, pointStep, type GridPointState, type PointOptions } from './point-mode';
import type { GridPointedAt, GridPointedPress, GridPointedStep, PointedAtGrid } from './pointed-at';
import { acceptCandidate, EditorCompletion, EditorHint, replaceSpan } from '../cells/editor-text';
import { ReferenceOutlines, withinExtent, type GridOutlinedColumn } from './reference-outlines';
import { OwnStyleSheet, writeStyle, writeAttribute } from './own-styles';
import { ReferenceHighlights, ReferenceTextLayer, type ColouredStretch, type PointedSpan } from './reference-text';
import type { ReferenceColouring } from '../cells/reference-colouring';
import { isImeKey } from './ime-key';
import type { ViewportSize, GridDeclaredKeyPress, GridViewRead, ViewPlace, GridOptions } from './grid-options';
import { depthOf, toggleNameOf } from './row-toggles';
import { noPinnedRows, headerRowsOf, bandHeightPxOf, takenOptions, type TakenOptions, type OptionsTaker } from './taken-options';
import type { GridHost } from './grid-host';
import { HeaderBand, headingGapClasses } from './header-band';
import { FindAndReplace, type MatchMarks } from './find-and-replace';
import type { UserWrite } from './user-writes';
import type { OpenEdit, EditChoices, EditCalendar, EditDialog, ClientPoint } from './open-edit';

/** Where the fill handle stands: the range it fills from and the corner it is drawn at (ADR-0050, item 5). */
type FillHandleAt = { readonly range: SelectionRange; readonly corner: FillHandleCorner };

// A grip as it was drawn (ADR-0480): in the pinned layer or the scrolling one, and in a band of Pinned Rows, whose
// rows it stands over, or among the scrolling rows (ADR-0600).
interface DrawnGrip {
    readonly grip: LayerGrip;
    readonly pinned: boolean;
    readonly band?: RowRange;
}

// The Selection Handle as its layer drew it (ADR-0700): its box's top-left in the layer, and the layer.
interface DrawnSelectionHandle {
    readonly leftPx: number;
    readonly topPx: number;
    readonly pinned: boolean;
    readonly band?: RowRange;
}

// A drag of the Selection Handle (ADR-0045 Q6, ADR-0700): the finger it follows, the Row Sequence Version the Selection
// it moves was made in, the distance from the finger to the handle's corner when it was taken, which the corner keeps
// while the finger moves, where the finger came down, whether it has moved past the slop, and the cell last reached.
interface SelectionDrag {
    readonly pointerId: number;
    readonly version: number;
    readonly corner: SelectionHandleCorner;
    readonly toCornerX: number;
    readonly toCornerY: number;
    readonly downX: number;
    readonly downY: number;
    moved: boolean;
    reached: CellPosition | undefined;
}
// A column handle standing (ADR-0700 section 10): what a drag of it does, the column it stands on by name, its element,
// whether a drag of it is under way, and where that drag has taken it, in content space.
interface ColumnHandle {
    readonly kind: 'resize' | 'move';
    readonly name: string;
    readonly element: HTMLElement;
    dragging: boolean;
    dragLeftPx: number | undefined;
}

/** One band of Pinned Rows (ADR-0600): a sticky element in the scroll content, outside the rows' translated layer
 * (a sticky element inside a transformed one is held as if it were not moved, measured 2026-12-14), holding the rows
 * it pins and the selection layers over them, as the Viewport holds the scrolling rows and theirs. */
interface RowBand {
    /** The edge it stands at; `held` for a group row's, under the top one (ADR-0711). */
    readonly edge: 'top' | 'bottom' | 'held';
    readonly element: HTMLElement;
    /** The rows the band holds, apart from its layers and editor: the box the grid owns them by (ADR-0610). */
    readonly rows: HTMLElement;
    readonly shadeLayer: HTMLElement;
    readonly pinnedLayer: HTMLElement;
    readonly selectionLayer: HTMLElement;
    readonly rowMarkLayer: HTMLElement;
    readonly editorPinned: HTMLElement;
    /** The layers' rectangles as last painted, so an unchanged pass writes nothing. */
    painted: string | undefined;
    shadeHolds: boolean;
    paintedRowMarks: readonly string[];
}

// The box a set of rows stands in (ADR-0610): a `rowgroup` holding the rows and nothing else, which the grid element
// owns by reference. Laid out as a plain block, so the rows flow, paint and stack as they did as the container's own
// children.
function rowsBoxOf(doc: Document, id: string): HTMLElement {
    const box = doc.createElement('div');
    box.className = 'ex-rows';
    box.id = id;
    box.setAttribute('role', 'rowgroup');
    return box;
}

function rowBandOf(doc: Document, edge: RowBand['edge'], id: string): RowBand {
    const made = (className: string): HTMLElement => {
        const element = doc.createElement('div');
        element.className = className;
        element.setAttribute('aria-hidden', 'true');
        return element;
    };
    const element = doc.createElement('div');
    element.className = `ex-pinned-rows ex-pinned-rows-${edge}`;
    const editorPinned = doc.createElement('div');
    editorPinned.className = 'ex-editor-pinned';
    return {
        edge, element, rows: rowsBoxOf(doc, id), shadeLayer: made('ex-shade-pinned'), pinnedLayer: made('ex-selection-pinned'), selectionLayer: made('ex-selection'),
        rowMarkLayer: made('ex-heading-marks-rows'), editorPinned, painted: undefined, shadeHolds: false, paintedRowMarks: [],
    };
}

// The source's state, its Window checked for a row that stands twice, a null row or a null key, unless the source
// vouches that it holds none (ADR-0141): a new Window is walked whole, once, and a Window the grid already checked is not.
function checkedState<Row>(source: GridSource<Row>, previous: GridSourceState<Row> | undefined): GridSourceState<Row> {
    const state = source.snapshot();
    if (source.vouchesDistinctRows !== true && state.window !== previous?.window) {
        refuseRepeatedRows(state.window, state.windowStart, source.rowKey);
    }
    return state;
}

function sameHeights(before: RowHeights | undefined, now: RowHeights | undefined): boolean {
    return now === before || (now !== undefined && before?.equals(now) === true);
}

// The column a row's current match is judged at in the column `c`: a merge's is its first (ADR-0877), so that every cell of it
// wears the mark.
const currentIn = (merged: MergedPiece | undefined, c: number, current: number): number =>
    (merged !== undefined && merged.range.leftColumn === current ? c : current);

// The key a painted row is kept by, its Row Key or without one the row itself. The painted rows are checked whether
// the Window was vouched for or not, so a broken promise is refused by name as soon as it reaches the screen
// (ADR-0141's note of 2026-10-07, LV-10): a null row, a null key, or a key one of this pass's rows already holds.
function paintedKey<Row>(row: Row, index: number, rowKey: RowKeyOf<Row> | undefined, painted: ReadonlyMap<unknown, { readonly index: number }>): unknown {
    const key = distinctKeyOf(row, index, rowKey);
    const first = painted.get(key);
    if (first !== undefined) refuseRepeatedRow(first.index, index, key, rowKey !== undefined);
    return key;
}

// Whether a placement names a list of ranges, placed as handed, and not the one range a click leaves (ADR-0050 item 4).
const isRangeList = (place: SelectionRange | readonly SelectionRange[]): place is readonly SelectionRange[] => Array.isArray(place);

// A place a Consumer hands is refused by name where it holds no cell, or its Focus lies outside it.
function checkPlace({ range, focus }: ViewPlace): void {
    if (!Number.isInteger(range.topRow) || !Number.isInteger(range.leftColumn) || range.topRow < 0 || range.leftColumn < 0
        || !Number.isInteger(range.rowCount) || !Number.isInteger(range.columnCount) || range.rowCount < 1 || range.columnCount < 1) {
        throw new RangeError('A range starts at row and column 0 or after and holds a cell at least (ADR-0050).');
    }
    if (!Number.isInteger(focus.row) || !Number.isInteger(focus.column)
        || focus.row < range.topRow || focus.row > bottomRow(range) || focus.column < range.leftColumn || focus.column >= range.leftColumn + range.columnCount) {
        throw new RangeError('The Focus is placed inside the range it belongs to (ADR-0050, ADR-0052).');
    }
}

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

/** One of the core's own commands, frozen as a Consumer's would be handed it. */
const coreCommand = (id: string, enabled: boolean, invoke: () => void | PromiseLike<void>): GridCommand => Object.freeze({ id, enabled, invoke });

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

// A commit's gesture that will not be taken again, as its commit did not land: a held row command it was stops being
// followed (ADR-0240's note of 2026-10-19).
function dropTrigger(trigger: HeldInput | undefined): void {
    if (trigger?.kind === 'turn') trigger.dropped?.();
}

// The words each mode of the Cell Editor is said in (ADR-0580): Excel's status bar's Enter, Edit and Point.
const editorModeLabelIds: Readonly<Record<OpenEdit<unknown>['mode'], string>> = Object.freeze({
    overwrite: gridLabelIds.editorModeEnter,
    caret: gridLabelIds.editorModeEdit,
    point: gridLabelIds.editorModePoint,
});

// The widest a typed width may be where a column's MaxWidth is less (ADR-0581): MaxWidth bounds what the grid
// computes, not the user's width, so the form's bound is its own. 4,096 px is wider than any display the grid is
// drawn on at 100%; Excel's own Column Width stops at 255 characters, about 1,790 px.
const typedWidthCeilingPx = 4096;

// How often a grid filtered by a period looks whether the day has turned, at the longest: a timer for the midnight alone
// is late by as long as the machine slept (ADR-0854).
const dayTurnCheckMs = 600_000;
// The tallest a typed height may be (ADR-0871): as wide as a typed width goes. Excel's own Row Height stops at 409.5
// points, 546 px, which a Consumer that wants it holds to itself.
const typedHeightCeilingPx = 4096;

// What the Row height… form counts in, and the heights it takes (ADR-0871, ADR-0873). Points are Excel's, 72 to the inch
// of 96 CSS pixels: any part of one, up to Excel's 409.5, and at least one pixel, so a row typed low is still a row.
const pixelHeights = Object.freeze({ labels: rowHeightLabelIds, pxPerUnit: 1, min: leastRowHeightPx, max: typedHeightCeilingPx, fractional: false });
const pointHeights = Object.freeze({
    labels: Object.freeze({ ...rowHeightLabelIds, field: rowHeightLabelIds.fieldInPoints, outOfRange: rowHeightLabelIds.outOfRangeInPoints }),
    pxPerUnit: 4 / 3, min: 0.75, max: 409.5, fractional: true,
});

/**
 * The heights the Layout Ceiling's probes are declared at (ADR-0053). Chrome and Safari lay the first out at the tallest
 * they can, which is the ceiling. Firefox lays an element over 2^30 / 60 px (17,895,697) out at nothing, and lets a sticky
 * element, as the header is, go half as far down: the ceiling there is half of the tallest of the others laid out. The
 * second is for a page at its own size, the third and the fourth for one whose own CSS zoom is up to 2 and up to 4.
 */
const tallestProbePx = 33_554_432;
const lowerProbesPx: readonly number[] = Object.freeze([16_777_216, 8_388_608, 4_194_304]);

/** How long scrolling must have stood still before a fling's Placeholders are painted over (ADR-0004), and
 * a Selection before it is announced (ADR-0033). */
const settleDelayMs = 150;

// What the writes of one pointing join in the edit's undo history: the References written as the outline moves, by
// press, drag or key, are one step, as is text written from outside and taken back (ADR-0380 section 3's note of
// 2026-11-07).
const pointingWrites: object = Object.freeze({});

/** How long the Focus must stand on a cell, or the pointer rest over it, before its message opens (ADR-0034): the
 * intent to read, which is not the stillness the settle measures, so a number of its own. */
const popoverDelayMs = 300;

/** How often a drag held in an edge band scrolls a step (ADR-0008). */
const edgeScrollTickMs = 50;

/** The keys whose own keydown is no key of the grid's: they neither take nor end a release of Tab. */
const modifierKeys: ReadonlySet<string> = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock']);

/** Home and End where Command is the primary key, which the browser binds to a scroll in a text field (ticket 32). */
const appleCaretKeys: ReadonlySet<string> = new Set(['Home', 'End', 'Shift+Home', 'Shift+End']);

/** The shortest and longest waits the Change Highlight timer is armed for (ADR-0068). */
const shortestHighlightWaitMs = 1;
const longestHighlightWaitMs = 24 * 60 * 60 * 1000;

/** What each instance's ids begin with, so two grids on a page never share one (ADR-0018). */
let instances = 0;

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

/** What a cell that paints its value holds, and how it fits (ADR-0016). */
interface CellFit {
    readonly value: unknown;
    /** The value as text: its accessible name. */
    readonly text: string;
    /** What it paints where that fits: the text, or what the Consumer paints in its place (ADR-0050). */
    readonly painted: string;
    /** What it paints in two parts, with a character repeated between them (ADR-0830). */
    readonly filled: FilledText | undefined;
    readonly numeric: boolean;
    readonly toggles: boolean;
    readonly button: GridCellButton | undefined;
    readonly layout: CellLayout;
    /** The indent it is painted at. */
    readonly indentPx: number;
    /** The widths of the font its text is painted in (ADR-0875). */
    readonly widths: TextWidths;
    /** The width its column declares, or its Merged Cell's columns do. */
    readonly columnPx: number;
    /** What stands beside its text there. */
    readonly besidePx: number;
    /** The one less the other. */
    readonly widthPx: number;
    readonly decision: OverflowDecision;
}

// What stands beside a cell's text, summed once for its Auto width and for whether it fits: a toggle's place (ADR-0710), the
// band of a Cell Button (ADR-0734 section 2), a Cell Icon's room (ADR-0771 section 3) and the indent (ADR-0873).
const besideTextPx = ({ togglePx, buttonPx, iconPx, indentPx }: { readonly togglePx: number; readonly buttonPx: number; readonly iconPx: number; readonly indentPx: number }): number =>
    togglePx + buttonPx + iconPx + indentPx;

// The pieces of a row no text runs over cells in (ADR-0874).
const noOverhangs: ReadonlyMap<number, OverhangPiece> = new Map();

/** A row as it was last painted: what decides whether it is painted again (ADR-0003). */
interface PaintedRow<Row> {
    readonly element: HTMLElement;
    readonly row: Row;
    readonly index: number;
    readonly styles: ColumnStyles;
    readonly columns: readonly ResolvedColumn<Row>[];
    readonly placeholder: boolean;
    readonly scrollable: ColumnRange | undefined;
    /** What its cells' Match Marks were judged by, and the column of the current match in it, or -1. */
    readonly marks: MatchMarks<Row> | undefined;
    readonly current: number;
    /** The painted cells its marks fell on, so a new search repaints only the rows whose marks moved. */
    readonly matched: string;
    /** The per-cell declarations it was painted under, and its cells' appearance (ADR-0050, item 15). */
    readonly paint: CellPaint<Row>;
    readonly appearance: RowAppearance | undefined;
    /** The chosen action of an Interactive cell in it, as `column:action`, or empty (ADR-0037). */
    readonly chosen: string;
    /** The Template slots it painted (ADR-0020). */
    readonly slots: readonly MountedTemplate<Row>[];
    /** Whether its Mark Column's checkbox was painted marked (ADR-0043): a changed mark paints this row again
     * and no other (MK-4). */
    readonly marked: boolean;
    /** Whether it was painted open, closed or with no toggle, and the column its toggle stands in (ADR-0710). */
    readonly open: boolean | undefined;
    readonly toggleColumn: string | undefined;
    /** How deep it was painted (ADR-0860). */
    readonly depth: number;
    /** The name the Consumer gave its toggle, where it draws one and the Consumer names them (ADR-0801). */
    readonly toggleName: string | undefined;
    /** The Row Kind it was asked under, and whether it wore a stripe (ADR-0024, ADR-0038). */
    readonly rowKind: ((row: Row) => RowKind) | undefined;
    readonly stripe: boolean;
    /** Its Row Heading's label and style, or none without the band (ADR-0050, item 1). */
    readonly heading: string | undefined;
    /** What its Row Heading marked as left out beside it (ADR-0731). */
    readonly headingGap: HeadingGap | undefined;
    readonly headingStyle: string | undefined;
    /** Whether its Row Heading had a grip to drag its height by (ADR-0871). */
    readonly headingGrip: boolean;
    /** The wrapped columns' lines it was painted by, and the height it had where it paints a cell of one (ADR-0872): its
     * text is broken for the room it has. */
    readonly fitting: RowFitting<Row> | undefined;
    /** The widths its cells were judged by (ADR-0875). */
    readonly widths: CellWidths | undefined;
    /** The height it had, where what it paints is placed by it. */
    readonly laidOutAtPx: number | undefined;
    /** The earliest end among the Change Highlights it painted, or none (ADR-0068): the time that paints it again. */
    readonly highlightEnd: number | undefined;
    /** Its cells that hold a piece of another cell's text, and the column that text is of (ADR-0874). */
    readonly overhung: readonly OverhungCell[];
    /** What the pieces of the merges across it were placed by (ADR-0877). */
    readonly merged: string;
    /** What its cells of Value Runs were painted by, or empty for none (ADR-0878). */
    readonly repeats: string;
}

/** A painted cell that another cell's text runs over (ADR-0874). */
interface OverhungCell {
    readonly element: HTMLElement;
    readonly of: number;
}

// The Focus a row's toggle remembers for the rows that answer it (ADR-0710): the row by its key, or by its position, and
// the state asked for, which tells the answer from rows that moved for another reason.
interface RowToggleFocus<Row> {
    readonly column: string;
    readonly row: number;
    readonly key: RowKey | undefined;
    readonly open: boolean;
    /** The Selection the Focus stands in: any other gesture's, and the toggle keeps nothing. */
    readonly selection: Selection;
    readonly source: GridSource<Row>;
    /** Whether the row was held under the header when it was pressed (ADR-0711). */
    readonly held: boolean;
}

// The Focus a Header Group's toggle remembers (ADR-0011's section "A Header Group's toggle keeps the Focus"), or a
// column menu's Move left or Move right (ADR-0581): what was notified, the toggle or the moved column's name, and the
// row by its key, or by its position under the order it was taken in. Let go when anything else placed or dropped the
// Focus first, which the Selection and the source it was taken under tell.
interface ToggleFocus {
    readonly toggle: HeaderGroupToggle | { readonly moved: string };
    readonly selection: Selection;
    readonly source: object;
    readonly sequence: number;
    readonly row: number;
    readonly key: RowKey | undefined;
}

// The popover standing (ADR-0039, ADR-0040): its element and the commands it shows, and where it stands. The
// Context Menu is held where it was opened in the Viewport's readable box and against what: an order, columns
// or a source that moved take the Selection its commands act on, and the menu with it (ADR-0011, ADR-0036).
// A column's menu stands under its column's header, followed by the column's name (ADR-0010).
// The find panel stands in the grid's top right under the header, and holds no commands (ADR-0055).
// A Consumer's popover stands under the header band, centred across the grid (ADR-0050, item 16).
type OpenPopover = MenuPopover | { readonly kind: 'find'; readonly element: HTMLElement; readonly panel: FindPlace }
    | {
        readonly kind: 'consumer'; readonly element: HTMLElement; readonly frame: ConsumerPopoverFrame; readonly opening: object;
        // The grid's own contents in the frame, the figures menu, which the Consumer's closePopover leaves alone.
        readonly own: boolean;
        // What the Consumer hears as its contents go, however the frame closes, before the frame leaves the page.
        readonly closed: (() => void) | undefined;
        // The cell a Cell Button's press opened it under, and that cell's box as it stood then (ADR-0734 section 5).
        readonly under: { readonly row: unknown; readonly column: string; readonly box: CellBoxPx } | undefined;
        // The Focus's cell's box as it stood when it was opened beside it (ADR-0776).
        readonly beside: CellBoxPx | undefined;
        // The order and the source the grid's own contents name a row under (ADR-0871): one that moved takes them away.
        readonly against: OrderTaken | undefined;
    };

// An order and the source it is of, as something that names a row by its position was taken against them (ADR-0011).
interface OrderTaken {
    readonly version: number;
    readonly source: unknown;
}

type MenuPopover = {
    readonly element: HTMLElement;
    readonly commands: readonly GridCommand[];
    readonly items: MenuPlace;
} & ({
    readonly kind: 'context';
    readonly leftPx: number;
    readonly topPx: number;
    readonly version: number;
    readonly source: unknown;
    /** Opened by touch: the menu stands in a frame placed against the visual viewport at this point, not in the
     * grid's box, which on a phone may be wider than the screen (ADR-0045 Q11, ADR-0262, ADR-0700 section 8). */
    readonly client?: ClientPoint | undefined;
} | {
    readonly kind: 'column';
    readonly column: string;
    /** The column's filter, below its commands, where the column can be filtered (ADR-0044). */
    readonly panel: FilterPlace | undefined;
});

/** A popover about to stand: everything but the items #standMenu makes. */
type StandingPopover = MenuPopover extends infer P ? (P extends unknown ? Omit<P, 'items'> : never) : never;

// A Selection the rows or the source dropped: where the typing aimed at it was going, why it went, and whether
// the Consumer has heard of typing thrown away with it (ADR-0142).
interface DroppedAim {
    readonly focus: CellPosition | undefined;
    readonly reason: EditDiscardReason;
    /** The action chosen in the Focus's cell while it was Interactive (ADR-0037). */
    readonly chosenAction: number | undefined;
    told: boolean;
}

/** A Template cell's content as mounted (ADR-0020): its slot, what it was mounted with, and how to take it
 * away. `cell` is undefined while a pass owes it a mount. */
interface MountedTemplate<Row> {
    readonly slot: HTMLElement;
    template: GridTemplate<Row>;
    row: Row;
    readonly column: string;
    cell: GridTemplateCell<Row> | undefined;
    unmount: (() => void) | undefined;
}

/** A row pressed on, as its element was painted: its row, its position, and the order and source it was
 * painted under (ADR-0142). */
interface PressedRow<Row> {
    readonly row: Row;
    readonly index: number;
    readonly sequence: number;
    readonly source: unknown;
}

/** A row Action or row Mark click held behind earlier input (ADR-0240's note of 2026-10-19): the row it was made
 * on, whether that row has left the Window while it waited, and what it does at its turn. */
interface HeldRowCommand<Row> {
    readonly pressed: PressedRow<Row>;
    left: boolean;
    readonly act: (pressed: PressedRow<Row>, left: boolean) => void;
}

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

/** What a row being painted is told and gathers (ADR-0037, ADR-0020): its key, the chosen action of an
 * Interactive cell in it, the Template slots this pass has painted so far, and the ones it paints. */
interface RowPaint<Row> {
    readonly key: unknown;
    readonly chosen: { readonly column: number; readonly action: number } | undefined;
    readonly marked: boolean;
    /** Whether its toggle shows it open, or `undefined` for none (ADR-0710). */
    readonly open: boolean | undefined;
    /** How deep it stands (ADR-0860). */
    readonly depth: number;
    /** The name the Consumer gave its toggle, or `undefined` for the cell's text (ADR-0801). */
    readonly toggleName: string | undefined;
    readonly used: Set<MountedTemplate<Row>>;
    readonly slots: MountedTemplate<Row>[];
    /** Its cells' appearance (ADR-0050, item 15). */
    readonly appearance: RowAppearance | undefined;
    /** The role it plays, asked once for the row (ADR-0024). */
    readonly kind: RowKind;
    /** Its Row Heading's label, or none without the band (ADR-0050, item 1). */
    readonly heading: string | undefined;
    /** What its Row Heading marked as left out beside it (ADR-0731). */
    readonly headingGap: HeadingGap | undefined;
    /** The time its Change Highlights are painted by, read once for the pass while they are declared (ADR-0068),
     * and the earliest end among the marks its cells painted, gathered as they are. */
    readonly now: number | undefined;
    highlightEnd: number | undefined;
    /** Its height, and whether what its cells paint is placed by it, lines or a text at its bottom, noted as they are
     * painted (ADR-0872, ADR-0873). */
    readonly heightPx: number;
    followsHeight: boolean;
    /** The pieces of the texts that run over its cells, by the column of each painted cell (ADR-0874), and the cells of
     * them that are not the text's own, gathered as they are painted. */
    readonly pieces: ReadonlyMap<number, OverhangPiece>;
    readonly overhung: OverhungCell[];
    /** The pieces of the merges that cross it, by the column of each painted cell (ADR-0877). */
    readonly merged: ReadonlyMap<number, MergedPiece>;
    /** Its cells of Value Runs of two rows or more, by column (ADR-0878). */
    readonly repeated: ReadonlyMap<number, RepeatedCell>;
}

/** The row at the top edge of the view, and how far into it the edge is. */
interface TopShown {
    readonly row: number;
    readonly intoPx: number;
}

/** A reveal's repaint under way (ADR-0012, 2026-10-08): where the reveal left the scroller, and what stops
 * the frame it waits for. */
interface Repaint {
    readonly top: number;
    readonly left: number;
    cancel: () => void;
}

// A copy past the Window as gathered (ADR-0005): its flavours, and the copy to outline once they are written,
// where the browser can say the clipboard changed (ADR-0170).
interface GatheredCopy<Row> {
    readonly flavours: CopyFlavours;
    /** Made once the write lands, so the cells' text is read again off the write's path; none where the copy is
     * not outlined, which still replaces the outline before. */
    readonly outline: () => CopiedRange<Row> | undefined;
}

// A write of the grid's own by the asynchronous route (ADR-0170): what was gathered, once in hand; the write as
// counted in the document's ledger of writes the browser has yet to report, once it is; and whether the write
// has already ended, after which it is never counted.
interface OwnWrite<Row> {
    gathered: GatheredCopy<Row> | undefined;
    counted: LedgerWrite | undefined;
    ended: boolean;
}

// The bounds on what D1 follows, for a Consumer that never hands over a new Window: cells per write, the
// painted rows first, and writes kept. Beyond them a cell is not followed, and an editor opened on it tells
// the user's own write arriving under it as a change, erring towards a notice (ADR-0142).
const userWriteCellsFollowed = 1024;
const userWritesKept = 64;

// A press handed over whose button is still down (ADR-0058): where it was, on a header or not, and where the pointer
// stood, to place a header drag by its client delta.
interface PointedDrag {
    readonly from: CellPosition;
    readonly fromHeader: boolean;
    readonly x: number;
    readonly clientX: number;
}

// The coloured text's layers of one grid (ADR-0057).
interface ReferenceTextLayers {
    readonly highlights: ReferenceHighlights;
    readonly style: OwnStyleSheet;
    readonly cell: ReferenceTextLayer;
    readonly bar: ReferenceTextLayer;
}

// What the pointed dashes were last found from: the declaration, the columns, the Window and the painted rows.
interface PointDashesAsked {
    readonly dashes: object | undefined;
    readonly columns: readonly unknown[];
    readonly window: readonly unknown[];
    readonly windowStart: number;
    readonly start: number | undefined;
    readonly count: number | undefined;
    readonly totalRows: number;
}

function sameDashesAsked(was: PointDashesAsked, now: PointDashesAsked): boolean {
    return was.dashes === now.dashes && was.columns === now.columns && was.window === now.window && was.windowStart === now.windowStart
        && was.start === now.start && was.count === now.count && was.totalRows === now.totalRows;
}

/**
 * A Reference Outline's grip drag (ADR-0480): the edit it was pressed in, the Reference's span in the text as it now
 * stands and the text last written, the range drawn when it was pressed and the one reached since, what the drag
 * holds still (the cell pressed, for a move; the opposite corner, for a resize), and the edit as it was, which Escape
 * puts back.
 */
interface GripDrag {
    readonly edit: object;
    readonly resizes: boolean;
    readonly from: SelectionRange;
    readonly held: CellPosition;
    readonly start: number;
    length: number;
    written: string;
    reached: SelectionRange;
    readonly before: GripBefore;
}

/** The edit as a grip drag found it (ADR-0480, section 6). */
interface GripBefore {
    readonly text: string;
    readonly selectionStart: number;
    readonly selectionEnd: number;
    readonly mode: 'overwrite' | 'caret' | 'point';
    readonly pointer: Selection | undefined;
    readonly pointStart: number;
    readonly pointLength: number;
    readonly pointWritten: string | undefined;
}

// The corner of `range` across from the square `kind` names: what a resize holds still (ADR-0480).
function oppositeCorner(range: SelectionRange, kind: ReferenceGripKind): CellPosition {
    const top = kind === 'bottomLeft' || kind === 'bottomRight';
    const left = kind === 'topRight' || kind === 'bottomRight';
    return cellPosition(top ? range.topRow : bottomRow(range), left ? range.leftColumn : rightColumn(range));
}

// The cell of `range` nearest a press at `at` on the edge `kind` names: what a move holds (ADR-0480). Across the edge
// it is the edge's own row or column, whatever `at` says there, as half the edge's strip lies outside the range.
function edgeCellOf(range: SelectionRange, kind: ReferenceGripKind, at: CellPosition): CellPosition {
    const row = kind === 'top' ? range.topRow : kind === 'bottom' ? bottomRow(range) : clamp(at.row, range.topRow, bottomRow(range));
    const column = kind === 'left' ? range.leftColumn : kind === 'right' ? rightColumn(range) : clamp(at.column, range.leftColumn, rightColumn(range));
    return cellPosition(row, column);
}

/** An open edit's Point as it stood before a write from outside: what taking the write back returns it to. */
interface PointBefore {
    readonly text: string;
    readonly caret: number;
    readonly mode: 'overwrite' | 'caret' | 'point';
    readonly pointer: Selection | undefined;
    readonly start: number;
    readonly length: number;
    readonly written: string | undefined;
    readonly fromOutside: boolean;
}

// Work of the Consumer's in the Input Order (ADR-0240 sections 6 and 12, ADR-0330 section 10), from the place it took
// until it ends.
interface PlacedWork {
    /** The number the stamp names cancellable work by (`data-ex-work-placed`, `data-ex-work`). */
    readonly id: number;
    /** Handed to the work as its signal, and aborted by the Escape that cancels it. */
    readonly controller: AbortController;
    /** Says that an Escape came after the work had landed (true) or found nothing to cancel (false); none for work
     * an Escape does not cancel. */
    readonly tooLate: ((landed: boolean) => void) | undefined;
    /** Answers the caller with nothing run, for work still waiting as the grid goes. */
    readonly neverRan: () => void;
    started: boolean;
    ended: 'landed' | 'cancelled' | 'failed' | undefined;
}

// F6 taken and its panel not entered yet (ADR-0876 section 6): the row, and what lets go of the inputs made since.
interface RowPanelEntry {
    readonly row: number;
    readonly entered: () => void;
}

// What the Formula Bar last read of the Focus, and what it was read through (ADR-0051).
interface BarReading<Row> {
    readonly focus: CellPosition | undefined;
    /** The Selection where it is one range, which the Name Box's words may name (ADR-0832). */
    readonly range: SelectionRange | undefined;
    readonly row: Row | undefined;
    readonly declared: FormulaBarDeclarations<Row>;
    readonly cellPaint: CellPaint<Row>;
    readonly columns: readonly ResolvedColumn<Row>[];
    readonly commandLabel: ((id: string) => string | undefined) | undefined;
    readonly editHeard: unknown;
    readonly placeholder: boolean;
    readonly text: string;
    readonly borrowed: boolean;
    readonly lines: boolean;
    readonly named: string;
    readonly editable: boolean;
    readonly nameBoxLabel: string;
    readonly textLabel: string;
}

// A touch contact's press on the rows (ADR-0700): the cell under it and where in the Viewport's readable box, read as it
// was made, and the Row Sequence Version they are written in.
interface TouchPress {
    readonly pointerId: number;
    readonly at: CellPosition | undefined;
    readonly leftPx: number;
    readonly topPx: number | undefined;
    readonly version: number;
    /** Where the finger came down in the layout viewport's coordinates: where a frame it opens is placed. */
    readonly client: ClientPoint;
}

// A Fill by touch standing (ADR-0045 Q10, ADR-0700 section 11): the source, and the order and the source it was taken
// under, as a fill-handle drag's are; the bar that applies or cancels it; and what the handle has reached, the cell and
// the outline the preview paints, kept after the finger lifts until Apply or Cancel.
interface TouchFill<Row> {
    readonly source: SelectionRange;
    readonly sequence: number;
    readonly binding: GridSource<Row>;
    readonly bar: HTMLElement;
    readonly apply: HTMLButtonElement;
    outline: SelectionRange | undefined;
    reached: CellPosition | undefined;
}

// A press on the editing dialog's button keeps the keyboard in the field, and the software keyboard up (ADR-0700).
function keepKeyboard(event: Event): void {
    event.preventDefault();
}

// A frame's button (ADR-0700 sections 9, 11 and 12) is pressed by a finger lifted on it, and otherwise by its click.
// Chrome sends no click for a tap that follows a drag's lift by less than about 100 ms, and a handle's drag is what
// comes just before Apply or Done. The lift's compatibility mousedown and click, which would land on whatever stands
// there once the press has changed the frame (the stage's next buttons, or a cell under a bar gone), are stopped at its
// touchend; a click that still comes finds its frame changed and does nothing (principle 6).
function pressedOnLift(button: HTMLButtonElement, press: () => void): void {
    let touchedOn: number | undefined;
    let pressedByLift = false;
    button.addEventListener('pointerdown', event => {
        touchedOn = event.pointerType === 'touch' ? event.pointerId : undefined;
        pressedByLift = false;
    });
    button.addEventListener('pointerup', event => {
        const pressed = event.pointerType === 'touch' && event.pointerId === touchedOn && event.target === button;
        touchedOn = undefined;
        if (!pressed) return;
        pressedByLift = true;
        press();
    });
    button.addEventListener('pointercancel', () => { touchedOn = undefined; });
    button.addEventListener('touchend', event => {
        if (pressedByLift && event.cancelable) event.preventDefault();
        pressedByLift = false;
    });
    button.addEventListener('click', press);
}

// A long press on a column handle opens no menu of the browser's: the press is the handle's.
function preventDefault(event: Event): void {
    event.preventDefault();
}

// A touch pointer event's facts, as the recogniser takes them.
function touchFact(event: PointerEvent): { readonly pointerId: number; readonly x: number; readonly y: number; readonly time: number } {
    return { pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
}

/** What the Consumer said it did with a rows' intent, and where the Focus goes for it (ADR-0858). */
type RowsDone<Row> =
    | { readonly kind: 'added'; readonly said: RowsAdded<Row>; readonly column: number }
    | { readonly kind: 'deleted'; readonly count: number; readonly row: number; readonly column: number };

/** The same, with what the gesture was made over, until the rows it left arrive. */
interface RowsPlaced<Row> {
    readonly source: GridSource<Row>;
    readonly version: number;
    readonly selection: Selection;
    readonly done: RowsDone<Row>;
}

function isInMemory<Row>(source: GridSource<Row>): source is InMemoryGridSource<Row> {
    return source instanceof InMemoryGridSource;
}

/** The refusals the grid words itself (ADR-0203); a commit's is the Consumer's to word (A11Y-16). */
type WordedRefusal = Extract<GridRefusal, { readonly kind: 'copy' | 'paste' }>;

/** A column's tone rule's answer about a value, refused by the column's name where it is no tone (ADR-0006). */
function toneOf<Row>(column: GridColumn<Row>, value: unknown): CellTone {
    const tone: unknown = defined(column.tone, 'a tone rule')(value);
    if (tone !== 'none' && tone !== 'positive' && tone !== 'negative') {
        throw new RangeError(`Column '${column.name}': its tone rule answered ${JSON.stringify(tone)} for ${JSON.stringify(value)}; a tone is none, positive or negative (ADR-0006).`);
    }
    return tone;
}

/** A page follow (ADR-0204): armed by a move for the Focus it moved to and the cell its reveal brought into
 * the Viewport, and asked once that cell is painted. `rowsKept` says the reveal left the rows where the user had
 * them, as it does for a range of whole columns (ADR-0052). */
interface Follow {
    readonly focus: CellPosition;
    readonly target: CellPosition;
    readonly rowsKept?: boolean;
}

/** A run of columns brought into view across only, the rows left where they are: a header Find found (ADR-0333 §1), or a
 * column named from outside (ADR-0058). */
interface ColumnsReveal {
    readonly first: number;
    readonly last: number;
}

/** Whether two lists hold the same ranges, in order. */
function sameRanges(a: readonly SelectionRange[], b: readonly SelectionRange[]): boolean {
    return a.length === b.length && a.every((range, i) => sameSelectionRange(range, itemAt(b, i)));
}

// The columns a Search of the grid's own names (ADR-0852): those shown that a source may be asked about.
function searchedColumnsOf<Row>(columns: readonly ResolvedColumn<Row>[]): readonly string[] {
    return columns.filter(({ column }) => column.queryable !== false).map(({ column }) => column.name);
}

/** The rows the Heading Mark marks over the Row Headings, and the Selection and extent they were made for. */
interface RowHeadingMarks {
    readonly selection: Selection;
    readonly extent: GridExtent;
    readonly rows: readonly RowRange[];
    readonly whole: readonly RowRange[];
}

/** The stretch half of the root's style (ADR-0028, "Which element takes the box"). */
function stretchRootStyle(width: ViewportSize, height: ViewportSize): string {
    if (height !== 'stretch') return width === 'stretch' ? '; min-width: 0' : '';
    return width === 'stretch'
        ? '; display: flex; flex-direction: column; height: 100%; flex: 1 1 auto; min-height: 0; min-width: 0'
        : '; display: flex; flex-direction: column; height: 100%; flex: 1 1 auto; min-height: 0';
}

/** A press on a mark of the grid's own, held to the order and source it was taken against (MK-9). */
interface MarkPress {
    readonly sequence: number;
    readonly source: unknown;
}

/** A press on the header's checkbox: under a pager, the page it was pressed on too (ADR-0015). */
interface HeaderMarkPress extends MarkPress {
    readonly paged: boolean;
    readonly page: RowRange | undefined;
}

/** The element a grid at `root` hears its input on (ADR-0240): the nearest Input Root around it, never one beyond a grid
 * it is nested in, as the C# script found it, or `root` itself. A Framework Adapter that hears a grid's input before the
 * grid does listens there. */
export function gridInputRoot(root: HTMLElement): HTMLElement {
    const around = root.parentElement?.closest<HTMLElement>('[data-ex-input-root], .ex-grid');
    return around?.hasAttribute('data-ex-input-root') === true ? around : root;
}

/** The surfaces that joined an Input Root from elsewhere on the page, and the grids that hear them there. */
interface JoinedSurfaces {
    readonly surfaces: Set<HTMLElement>;
    readonly heardBy: Set<(surface: HTMLElement, joined: boolean) => void>;
}

const joinedSurfaces = new WeakMap<HTMLElement, JoinedSurfaces>();

function joinedTo(inputRoot: HTMLElement): JoinedSurfaces {
    let joined = joinedSurfaces.get(inputRoot);
    if (joined === undefined) joinedSurfaces.set(inputRoot, joined = { surfaces: new Set(), heardBy: new Set() });
    return joined;
}

/**
 * Joins `surface`, a part of the product drawn elsewhere on the page, to `inputRoot`, the product's Input Root (ADR-0240
 * section 6, ADR-0784): an input made on it takes its place in the Input Order of the grid that hears that root, as one
 * made on a surface inside it does, and one of a grid drawn there later too. Answers the function that takes it away.
 */
export function joinInputRoot(inputRoot: HTMLElement, surface: HTMLElement): () => void {
    if (inputRoot.contains(surface) || surface.contains(inputRoot)) throw new Error('A surface joins an Input Root from outside it: this one stands inside it, or around it.');
    const joined = joinedTo(inputRoot);
    if (joined.surfaces.has(surface)) throw new Error('This surface joined this Input Root already.');
    joined.surfaces.add(surface);
    surface.setAttribute('data-ex-input-surface', '');
    for (const hear of joined.heardBy) hear(surface, true);
    return () => {
        if (!joined.surfaces.delete(surface)) return;
        surface.removeAttribute('data-ex-input-surface');
        for (const hear of joined.heardBy) hear(surface, false);
    };
}

/**
 * One grid in one element. Made by `createGrid`, which hands back its handle; nothing outside the core
 * holds it.
 */
export class GridView<Row> {
    readonly #host: GridHost<Row> = GridView.#hostOf(this);
    readonly #root: HTMLElement;
    // The Input Root (ADR-0240 ticket 04): the product's box around the grid that marks itself `data-ex-input-root`,
    // whose surfaces outside the grid — the Sheet's toolbar and tabs — wait behind what the grid holds for; the grid's
    // own root where none stands around it.
    readonly #inputRoot: HTMLElement;
    readonly #reports: BrowserReports;
    readonly #ids: string;
    readonly #scroller: HTMLElement;
    readonly #spacer: HTMLElement;
    /** The element that is the grid to assistive technology (ADR-0610): `role="grid"`, its counts, and the tab stop of a
     * grid that does not edit. It owns the header and the rows by reference, and holds nothing else. */
    readonly #table: HTMLElement;
    readonly #header: HeaderBand<Row>;
    readonly #viewport: HTMLElement;
    /** The Viewport's rows, apart from its layers, the Keyboard Field and the Cell Editor (ADR-0610). */
    readonly #rows: HTMLElement;
    // The bands of Pinned Rows, and the element that stands for the rows between them in the scroll content's flow,
    // so the bottom band's place in the flow is the end of the rows, where its sticky offset holds it (ADR-0600).
    readonly #bandTop: RowBand;
    readonly #bandBottom: RowBand;
    readonly #bandFiller: HTMLElement;
    // The bands of the group rows held under the header, outermost first, made as they are needed (ADR-0711): each holds
    // one row, since the rows held are not next to each other in the result.
    readonly #heldBands: RowBand[] = [];
    // The rows of the result they hold now, and the room each leaves among the scrolling rows while it stands there too.
    #heldRows: readonly number[] = [];
    readonly #rowRooms: HTMLElement[] = [];
    // The heights the geometry was resolved from: other ones keep the row at the top edge where it is (ADR-0870).
    #geometryHeights: RowHeights | undefined;
    #geometryPanels: RowHeights | undefined;
    // The source's spans as the geometry reads them, for the state they came with.
    #groupSpans: { readonly state: GridSourceState<Row>; readonly index: GroupSpanIndex } | undefined;
    readonly #stamp: HTMLElement;
    // The stylesheet's notice (ADR-0123), worded through `commandLabel`.
    readonly #stylesheetNotice: HTMLElement;
    // The notices of the stylesheets the Chrome brings, beside the grid's own, and what they were drawn from.
    #chromeNotices: readonly HTMLElement[] = [];
    #chromeNoticesDrawn = '';
    readonly #announce: HTMLElement;
    readonly #shadeLayer: HTMLElement;
    readonly #pinnedLayer: HTMLElement;
    readonly #selectionLayer: HTMLElement;
    readonly #rowMarkLayer: HTMLElement;
    readonly #metaIsPrimary: boolean;
    readonly #stops: (() => void)[] = [];

    // What the Consumer handed over, checked and resolved: the options in force, taken whole in one step (#commit).
    #options: TakenOptions<Row>;
    #source: GridSource<Row>;
    // Set once the first source is subscribed to, which is the grid holding a source at all.
    #unsubscribe: (() => void) | undefined;
    #state: GridSourceState<Row>;
    #sequenceOffset = 0;
    // The source last told how many rows are pinned (ADR-0600).
    #pinnedRowsToldTo: GridSource<Row> | undefined;
    // The Focus's position as the source was last told it, and the source (ADR-0051's section of 2026-12-25).
    #positionTold: { readonly source: GridSource<Row>; readonly position: number | undefined } | undefined;
    // Interactive over the core's own actions (ADR-0037): the cell Space entered and the action chosen in it.
    // The keyboard never leaves the root; this is what the arrows move, what Space fires and what the row
    // paints. Valid only while the Focus is still that cell (#interactiveChoice).
    #interactive: { readonly cell: CellPosition; readonly action: number } | undefined;
    // A Template cell's focus request (ADR-0037): pending from the Space that asked until the pass that paints
    // the cell hands it over, then gone, so a cell mounted again later is never handed it. Dropped if the
    // Focus moves first.
    #focusRequest: { readonly cell: CellPosition; readonly number: number } | undefined;
    #focusRequests = 0;
    // The Template cells' content as mounted (ADR-0020), by row key and column: a cell painted again keeps its
    // slot, and its content is mounted again into it only when its row instance changed or a request is handed
    // over. Mounts wait until the rows are in the DOM.
    readonly #templates = new Map<unknown, Map<string, MountedTemplate<Row>>>();
    // What each painted row element was painted for, and the order and source the last pass painted under, so
    // a press on one of its buttons names its row (ADR-0142). Every row in the DOM is the last pass's.
    readonly #rowsPainted = new WeakMap<Element, { readonly row: Row; readonly index: number }>();
    #paintedUnder: { readonly sequence: number; readonly source: unknown } | undefined;
    // Which action each painted button stands for, by column and position in it.
    readonly #actionButtons = new WeakMap<Element, PressedButton<Row>>();
    #actionPress: ActionPress<Row> | undefined;
    // The Row Marks (ADR-0043): who holds them, the header's checkbox and the count; every painted row's
    // checkbox, with whether it was painted marked; and a press on one, from its mousedown until its click, with
    // the row it was painted in, or on the header's, with the order and source it was made under (MK-9).
    readonly #rowMarks: GridMarks<Row>;
    readonly #markBoxes = new WeakMap<Element, boolean>();
    #markPress: { readonly box: Element; readonly pressed: PressedRow<Row> } | undefined;
    // Row Action and row Mark clicks held behind earlier input, each with the row it was made on, noted at the click,
    // and whether that row has left the Window since: one that left is refused at its turn, though it came back
    // (ADR-0240's note of 2026-10-19).
    readonly #heldRowCommands = new Set<HeldRowCommand<Row>>();
    // The field held typing changed last, whose text is committed when it is left (ADR-0210).
    readonly #heldText = new HeldTextCommit();
    // The order and source a press on the header's checkbox was made under, and, while a pager stood, the page it
    // named: `paged` with no `page` is a page that held no row (ADR-0043, ADR-0015).
    #headerMarkPress: HeaderMarkPress | undefined;
    // The status line after the rows (ADR-0014): the marks' count and the Selection Summary, standing while either
    // has its place in it.
    readonly #status: HTMLElement;
    // The off-screen indicator's sentence and its button (ADR-0014), one each for the grid's life.
    readonly #offScreen: HTMLElement;
    readonly #goToSelection: HTMLElement;
    #statusShown: readonly HTMLElement[] = [];
    // The figures menu while it stands, or since it last did (ADR-0130), and the figures it last reported, until the
    // Consumer hands others back.
    #summaryMenu: SummaryMenu | undefined;
    #summaryChoice: readonly SummaryFigure[] | undefined;
    // The Selection Summary (ADR-0130): the question in force, its box, and how many times the rows under a standing
    // selection may have moved.
    readonly #summary: SummaryQuestions;
    readonly #summaryBox: SummaryBox;
    #summaryRowsStamp = 0;
    // A fill-handle drag (ADR-0050, item 5): the range it started from, and the order and the source it was taken
    // under; the cell the pointer last reached; and the outline that paints, the source and what the drag has
    // reached as one rectangle, kept so the layers see the same object until the drag reaches elsewhere.
    #handleDrag: { readonly source: SelectionRange; readonly sequence: number; readonly binding: GridSource<Row> } | undefined;
    #handlePointer: CellPosition | undefined;
    #handleOutline: SelectionRange | undefined;
    // A Fill by touch standing (TouchFill).
    #touchFill: TouchFill<Row> | undefined;
    // The pager (ADR-0015): the page shown, transient view state as the scroll offset is, which the geometry runs over
    // alone. The pager's buttons and count, the status line's offer of the whole result, and the Mark Column's, one each
    // for the grid's life.
    #pageIndex = 0;
    readonly #pager: HTMLElement;
    readonly #pageBack: HTMLButtonElement;
    readonly #pageOn: HTMLButtonElement;
    readonly #pageShown: HTMLElement;
    readonly #selectWholeResult: HTMLElement;
    readonly #markResult: HTMLElement;
    #markResultPress: MarkPress | undefined;
    // The cell a secondary press on the rows landed on, and where, which the Context Menu its contextmenu raises opens
    // on: what that menu commits may move the page before the event arrives (ADR-0036, ADR-0240).
    #secondaryPress: { readonly at: CellPosition | undefined; readonly leftPx: number; readonly topPx: number | undefined } | undefined;
    // The touch path (ADR-0260, ADR-0700): the recogniser; the press a touch contact made on the rows, read as it was
    // made with the Row Sequence Version it was read in, which is what its candidate is taken against (principle 6);
    // and whether the browser's compatibility mouse events for the contact's lift are the grid's to stop, because the
    // grid answered its candidate itself.
    readonly #gestures: TouchGestures;
    #touchPress: TouchPress | undefined;
    #touchTaken = false;
    // Where the double tap that is opening an edit in its dialog was made, while it opens (ADR-0700 section 12).
    #framedFrom: ClientPoint | undefined;
    // The handles' presentation (ADR-0045 revised Q9, ADR-0260): the Selection Handle while touch is the input, the fill
    // handle (where declared) while the mouse is. First what the browser reports of its pointers, then the input
    // itself. The Selection Handle as drawn, and its drag; and a first touch that landed on a painted fill handle,
    // which only changes the presentation (Q9), by its pointer.
    #touchHandles: boolean;
    readonly #selectionHandleElements = new WeakMap<Element, DrawnSelectionHandle>();
    // The Selection's actions buttons drawn (ADR-0700 section 14), and the touch pressed on one, lifted where it went down.
    readonly #selectionActionsElements = new WeakSet<Element>();
    #actionsPress: { readonly pointerId: number; readonly client: ClientPoint } | undefined;
    #selectionDrag: SelectionDrag | undefined;
    #selectionDragDown: CellPosition | undefined;
    #swallowedTouch: number | undefined;
    // The visual viewport, reported while a frame placed against it stands, and how to stop hearing of it (ADR-0262).
    #visualViewport: VisualRect | undefined;
    #stopVisualViewport: (() => void) | undefined;
    // How many times the marks have said they changed, and the page's checkbox state with what it was asked over, so a
    // pass that changed none of it asks no row again (ADR-0027).
    #marksStamp = 0;
    #pageMarkedMemo: {
        readonly window: readonly Row[]; readonly windowStart: number; readonly start: number; readonly count: number;
        readonly rowKind: ((row: Row) => RowKind) | undefined; readonly marks: RowMarks<Row> | undefined; readonly stamp: number;
        readonly checked: 'false' | 'true' | 'mixed';
    } | undefined;
    // The row under the pointer, while the hover band is on and the pointer is over a row (ADR-0029).
    #hoverRow: number | undefined;
    // The cell whose message is shown or asked for (ADR-0034), one at a time: settled on by the Focus standing or the
    // pointer coming to rest, until the Focus moves, the pointer rests elsewhere or leaves, an edit opens or the Chrome
    // closes it; and what was last asked of it (ADR-0034's note of 2026-12-09). While it stands its message is the one of
    // the row and the column now at it: either being another than the one asked about, the cell is asked again.
    #settledMessage: SettledMessage<Row> | undefined;
    // The timers that settle on one: the Focus's, and the pointer's with where it was last seen moving.
    #cancelMessage: (() => void) | undefined;
    #cancelRest: (() => void) | undefined;
    #restAt: { readonly x: number; readonly y: number; readonly movedAt: number } | undefined;
    // The next look at whether the day has turned under a period, and the Filter whose bounds were last asked for again.
    #cancelDayTurn: (() => void) | undefined;
    #staleFilter: GridFilter | undefined;
    // Whether the grid answered the Escape now held down, whose repeats it then takes and does nothing with (DC-62).
    #escapeAnswered = false;
    // The copies the asynchronous route is still writing, each holding the Settled Mark (ADR-0220), and what
    // stops the latest one's reads of the source when another copy supersedes it or the grid is destroyed.
    #clipboardWrites = 0;
    #copy: AbortController | undefined;
    // Where the Focus goes with the next order, once rows were added or deleted by a gesture (ADR-0858).
    #rowsPlaced: RowsPlaced<Row> | undefined;
    // What a step put back, as the source's state last said it, and the one still to be shown (ADR-0790 section 3). One
    // the state already held as the source was taken is an earlier step's, and is not shown.
    #restoredSeen: GridRestored<Row> | undefined;
    #restoredOwed: GridRestored<Row> | undefined;
    /** What a step taken by a key (ADR-0790), or typing on a row not in hand (ADR-0204), waits with, until the Focus's row is
     * in hand. */
    #focusRowAwaited: (() => void) | undefined;
    // Whether what waits is typing, whose cell the view stays at until it is taken (ADR-0204's section of 2026-12-25).
    #typingAwaitsRow = false;
    // Whether typing that waited so was just refused: what was typed behind it goes with it, until another gesture says where
    // the next key is aimed, or everything held has been taken.
    #typingRefused = false;
    // A fill key's rows asked of the source, while they are: a newer fill, or the grid destroyed, stops it.
    #fill: AbortController | undefined;
    // The Copied Range (ADR-0170): the copy outlined, and the ledger every grid of the document counts the
    // writes of its copies in, which says whose write a change of the clipboard reports. A browser that cannot
    // report a change outlines nothing.
    #copied: CopiedRange<Row> | undefined;
    readonly #ledger: ClipboardLedger;
    readonly #clipboardWatched: boolean;

    // The Cell Editor (ADR-0010) and what stands for the keyboard while none is open (ADR-0080).
    #edit: OpenEdit<Row> | undefined;
    // Whether an edit is open as the Consumer last heard it (ADR-0050 section 6).
    #heardOpen = false;
    // The editor asks for the keyboard once it is painted: on opening, and after a gesture it held.
    #editorFocusOwed = false;
    // The user's own writes that have not settled, oldest first (ADR-0142, D1).
    readonly #userWrites: UserWrite[] = [];
    readonly #keyFieldLayer: HTMLElement;
    readonly #keyField: HTMLInputElement;
    // The Keyboard Field's composition (ADR-0080): whether an IME composes there now; how much of the field's
    // value has been handed on, so a second composition finished before the keyboard left carries only its
    // own text; and whether a key the IME took there is still being told, from its keydown to the next keyup
    // the root hears. The editor's request for the keyboard waits while either holds: moving DOM focus would
    // end a composition half-typed, or carry a key that starts the next one into the editor without its
    // romaji (the sixteenth Windows run's k6).
    #composing = false;
    #carried = 0;
    #imeKeyTold = false;
    readonly #editorPinned: HTMLElement;
    readonly #message: HTMLElement;
    // The Size Tip (ADR-0052, 2026-09-29), painted while a drag across Headings covers more than one column or row.
    #sizeTip: HTMLElement | undefined;
    // The Chrome's cellMessage slot, standing in the message while it draws it (ADR-0390).
    readonly #messageSlot: ShownSlot<GridCellMessageSlotContext>;
    // The Chrome's loadingIndicator slot, at the root's foot while the Chrome has one (ADR-0390).
    readonly #loadingSlot: ShownSlot<GridLoadingIndicatorSlotContext>;
    // Whether the keyboard last came to the grid by a press, which a text field's :focus-visible cannot tell
    // (KB-12, ADR-0080).
    #keyboardByPress = false;
    #held = HeldSelection.empty(0);
    // The source the held Selection was last reconciled with, to tell another source from a moved order.
    #heldSource: GridSource<Row> | undefined;
    // A Selection the rows or the source dropped since the last paint: what a key typed meanwhile was aimed at
    // (ADR-0142).
    #droppedAim: DroppedAim | undefined;
    // Every Selection the rows or the source dropped, counted, and the last: a composition is aimed at what was
    // painted when it began, however many paints come before it ends (ADR-0142).
    #drops = 0;
    #lastDrop: DroppedAim | undefined;
    // What a composition in the Keyboard Field was aimed at as it began: the drops counted by then, and the
    // Selection dropped before it that no paint had shown yet.
    #composedAim: { readonly drops: number; readonly dropped: DroppedAim | undefined } | undefined;
    #columnNames: readonly string[] = [];
    // The Selection the Consumer last heard.
    #raised: Selection = Selection.empty;
    #dragging = false;
    // Escape with nothing to dismiss releases Tab: the next Tab is the browser's (ADR-0012).
    #tabReleased = false;
    // The inputs answered, written on the stamp by the pass that paints the answer (ADR-0220).
    #answered = 0;
    #revealOwed: KeyReveal | ColumnsReveal | undefined;
    #revealToken = 0;
    #repaint: Repaint | undefined;
    #followArmed: Follow | undefined;
    #followToken = 0;
    #cancelFollow: (() => void) | undefined;
    // The live region (ADR-0033): what it says, and the ranges it last described.
    #announcedRanges: readonly SelectionRange[] = [];
    #describesSelection = false;
    // Whether the region says the mode of an edit F2 switched (ADR-0580), which goes with the edit.
    #describesMode = false;
    // A refusal was said while this edit stood (ADR-0580): F2's mode sentence then does not take its place, since the
    // refusal is what the user must hear, and the field's description says the mode anyway. Cleared as an edit opens.
    #refusedInEdit = false;
    #cancelAnnounce: (() => void) | undefined;
    // Owed while the browser may yet tell a box the last written scroll content changed (ADR-0220).
    #cancelBoxTold: (() => void) | undefined;
    // The root's, the scroller's and the scroll content's boxes as last written, and the root's parts, whose change
    // is what may change the box the browser tells.
    #laidOut: string | undefined;

    // What the browser told (ADR-0013, ADR-0028, ADR-0053, ADR-0090).
    #viewportReport: ViewportReport | undefined;
    #ceilingPx: number | undefined;
    #devicePixelRatio: number | undefined;
    #scrollTopPx = 0;
    #scrollLeftPx = 0;

    // What a pass resolves.
    #geometry: ViewportGeometry | undefined;
    #visible: RowRange | undefined;
    #styles: ColumnStyles;
    #scrollable: ColumnRange | undefined;
    #autoWidths: readonly AutoWidth[] = [];
    // What the Auto widths' headers were last charged under (#chargeHeaders). `filtered` is the names the Filter
    // held, as one string to compare, as the painted header keeps them.
    #chargedHeaders: {
        readonly columns: readonly ResolvedColumn<Row>[]; readonly metrics: GridMetrics; readonly hideColumnMenu: boolean;
        readonly headerButton: ((place: GridHeaderPlace) => GridHeaderButton | undefined) | undefined;
        readonly display: GridHeaderDisplay; readonly filtered: string;
    } | undefined;
    #measuredWindow: readonly Row[] | undefined;
    #measuredWindowStart = -1;
    #measuredVisible: RowRange | undefined;
    #placeholderMode = false;
    #cancelSettle: (() => void) | undefined;
    #lastRaised: { readonly range: RowRange; readonly windowStart: number; readonly windowCount: number; answered: boolean } | undefined;

    // What is painted.
    #painted = new Map<unknown, PaintedRow<Row>>();
    // The one Change Highlight timer and the end it is armed for, while a mark is painted (ADR-0068).
    #highlightTimer: { readonly cancel: () => void; readonly end: number } | undefined;
    // The placeholder rows on screen, by position: a position still waiting keeps its element (ADR-0003).
    #placeholders = new Map<number, HTMLElement>();
    // How many rows of the tree the header stood for as the rows were last painted.
    #rowsPaintedUnder: number | undefined;
    readonly #written = new Map<string, string>();
    #layoutId = 0;
    #paintId = 0;
    #layoutStyles: ColumnStyles | undefined;
    #paintedLayers: string | undefined;
    // The band the Keyboard Field and the Cell Editor stand in this pass, or none among the scrolling rows (ADR-0600).
    #keyFieldBand: RowBand | undefined;
    #editorBand: RowBand | undefined;
    #paintedRowMarks: readonly string[] = [];
    #visibleWidthPx = 0;
    #visibleHeightPx = 0;

    // A Heading drag (ADR-0050 item 1, ADR-0012, 2026-09-29), a press on the header that is not yet a click
    // or a drag, where the press was, and a click a gesture has already answered.
    #headingDrag = false;
    #headerPress: { readonly column: number; readonly extends: boolean; readonly toggles: boolean } | undefined;
    #headingPress = { x: 0, y: 0, clientX: 0, clientY: 0 };
    #gestureConsumedClick = false;
    // A drag on the header's grip or of a header (ADR-0011, ADR-0016): what it holds, and the one element it
    // paints, the resize guide or the drop indicator, over the band and the rows.
    #columnGesture: ColumnGesture | undefined;
    // Whether the drag in hand is a pointer's from a column handle (ADR-0700 section 10), heard as pointer events, and
    // followed by no click of its own to swallow.
    #columnGesturePointer = false;
    #gestureLine: HTMLElement | undefined;
    // A drag on a Row Heading's lower edge (ADR-0871): what it holds, how far it has gone, and the line it paints.
    #rowGesture: RowResizeGesture | undefined;
    #rowGestureHeightPx = 0;
    #rowGuide: HTMLElement | undefined;
    readonly #rowGrips = new WeakSet<Element>();
    // The column handle a touch drags a column's width or place by, while it stands (ADR-0700 section 10).
    #columnHandle: ColumnHandle | undefined;
    #reorderDrops: { readonly geometry: ColumnGeometry; readonly layout: HeaderGroupLayout; readonly boundaries: readonly number[] } | undefined;
    // The popover standing: the Context Menu (ADR-0036), a column's menu, a panel, one at a time.
    #popover: OpenPopover | undefined;
    // The Focus a Header Group's toggle remembers for the columns push that answers it (ADR-0400, ADR-0011's section on the
    // toggle).
    #toggleFocus: ToggleFocus | undefined;
    // The Row Panels' slots, and the row whose panel F6 asked the keyboard into, until the pass that paints it (ADR-0876).
    readonly #rowPanels: RowPanelSlots<Row>;
    #rowPanelFocusOwed: RowPanelEntry | undefined;
    // The Focus a row's toggle remembers for the rows that answer it (ADR-0710).
    #rowToggleFocus: RowToggleFocus<Row> | undefined;
    // The key an open edit follows, and the source it was told to (ADR-0440 section 5).
    #heldEditKey: { readonly source: GridSource<Row>; readonly key: RowKey } | undefined;
    // Whether the Consumer has heard that a stretched height has no parent height (ADR-0028).
    #namedParentWithoutHeight = false;
    // The options last taken, which a face of the grid's font loading takes again (ADR-0630 section 4); the report that
    // asked, while they are taken again for it; and what hears the document's fonts, while the grid has a `font`.
    #lastOptions: GridOptions<Row> | undefined;
    #fontReport: FontLoadReport | undefined;
    #fontWatch: { readonly fonts: ReadonlyMap<string, HeardFont>; readonly stop: () => void } | undefined;
    // The error step's question while it is out (ADR-0381 section 3).
    #errorStepping: AbortController | undefined;
    // The Error Count (ADR-0381 section 3's note of 2026-11-01): the question in force and its button.
    readonly #errorCount: ErrorCountQuestions;
    readonly #errorCountBox: ErrorCountBox;
    #errorCountColumns: { readonly of: unknown; readonly names: readonly string[] } = { of: undefined, names: [] };
    // The Formula Bar's band (ADR-0051), made once and in the root while it is shown.
    readonly #bar: FormulaBar;
    // The band that holds the columns the rows are grouped by (ADR-0862).
    readonly #groupPanel: GroupPanel;
    // The Search Box, its band on the root only while it is declared (ADR-0852).
    readonly #searchBox: SearchBox;
    readonly #builderBand: FilterBuilderBand;
    // What the Column Panel that stands was opened on (ADR-0856): the choices, the columns and the pinned count.
    #columnPanelOn: { readonly frame: HTMLElement; readonly on: string } | undefined;
    // The Filter Row, in the scroll content only while it is declared, and the column whose field Tab owes the keyboard
    // once the pass that reveals it has painted it (ADR-0853).
    readonly #filterRow: FilterRow;
    // Where the pointer has come to rest (ADR-0859): a cell, or a column's header.
    #restsOn: CellPosition | { readonly header: number } | undefined;
    #stopEscape: (() => void) | undefined;
    readonly #empty = new EmptyMessage();
    #filterFieldOwed: string | undefined;
    #barRead: BarReading<Row> | undefined;
    readonly #appearances = new RowAppearances<Row>();
    // The wrapped columns' lines (ADR-0872), the source last told of them, and the heights in force where the rows it
    // fitted stand past what a grid can scroll.
    #rowFitting: RowFitting<Row> | undefined;
    #rowFitToldTo: GridSource<Row> | undefined;
    // The widths each cell's text is judged and broken over lines by, an editor's included (ADR-0872, ADR-0879, ADR-0875),
    // and the fonts the cells have named that were read, which the grid hears load.
    #cellWidths: CellWidths | undefined;
    readonly #cellFonts = new Map<string, HeardFont>();
    // Where the columns a Consumer names stand, and the painted cells whose piece of an edited cell's text is not shown
    // (ADR-0874).
    #columnPlaces: ColumnPlaces<Row> | undefined;
    #overhangHidden: ReadonlySet<HTMLElement> = new Set();
    // The cell of a Merged Cell shown to assistive technology in place of its first, scrolled away (ADR-0877).
    #mergeNaming: HTMLElement | undefined;
    // The merges found to lie inside the rows and columns there were (ADR-0877).
    #mergedChecked: { readonly mergedCells: MergedRanges; readonly rows: number; readonly columns: number } | undefined;
    // Which rows are painted joined in the columns that show repeated values once (ADR-0878), for the columns they were read of.
    #repeats: RepeatedValues<Row> | undefined;
    // The cells merged when the Selection was last fitted to them.
    #mergedReconciled: MergedRanges | undefined;
    // The font they are measured in, where the grid was given none.
    #lineKey: FontKey | undefined;
    #cappedHeights: { readonly named: RowHeights; readonly fitting: RowFitting<Row>; readonly total: number; readonly bandPx: number; readonly panels: RowHeights | undefined; readonly heights: RowHeights } | undefined;
    #appearanceStyle: OwnStyleSheet | undefined;
    #appearanceVersion = -1;
    // The Row Headings (ADR-0050, item 1): the width the column geometry was made with, and the one style string every heading and the
    // corner are painted with: a new string only when the width moves, so a row compares it without painting.
    #leadPx = 0;
    #rowHeadingStyle: string | undefined;
    // The hidden markers after the painted rows, by position, and every marker ever made, which the pass tells from
    // a row (ADR-0008); the marked rows' runs, made once per Selection.
    #headingStates = new Map<number, HTMLElement>();
    readonly #headingStateElements = new WeakSet<ChildNode>();
    #rowMarkRuns: RowHeadingMarks | undefined;
    // Which Headings a Heading drag runs along (ADR-0050, item 1).
    #headingAxis: 'columns' | 'rows' = 'columns';
    // A Pending Commit (ADR-0380 section 3), and the stamps given so far. `#input` is the last input the root heard
    // ahead of everything in it: while its dispatch is under way, it is the gesture a commit made in its handler
    // waits with. `#retaking` carries that gesture from a verdict answered to the intent it raises.
    #pending: PendingCommit<Row> | undefined;
    #pendingStamps = 0;
    // Work of the Consumer's placed and not ended, in the order it was placed; the cancellable one whose turn is under
    // way; the count that numbers each; and whether cancellable work's handling is being called (ADR-0240 section 12).
    #works: PlacedWork[] = [];
    // How many pendings of work started inside a turn stand at the head of that turn's held inputs.
    readonly #heldInsideTurn = new WeakMap<PendingCommit<Row>, number>();
    #workUnderWay: PlacedWork | undefined;
    #worksPlaced = 0;
    #workStarting = false;
    #input: Event | undefined;
    // The input a Chrome slot's callback last counted (ADR-0220).
    #inputAnswered: Event | undefined;
    #retaking: HeldInput | undefined;
    // An Escape cancelled a commit, and its repeats are its own.
    #escapeCancelled = false;
    // Presses let through behind a pending input for the drag the browser starts from them (ADR-0362), each with the
    // control its default focuses and whether the product was kept from hearing that focus, until its turn.
    readonly #letThrough = new WeakMap<Event, LetThroughPress>();
    // The latest of them while its release has not come: the focus its default makes is kept from the product.
    #pressFocusing: LetThroughPress | undefined;
    // Those whose turn has not come, in their order.
    readonly #pressesWaiting: LetThroughPress[] = [];
    // The edge band (ADR-0008): where the pointer stands in the Viewport's readable box and the step each
    // tick takes, and an offset a step moved that the next pass writes.
    #edge: { readonly x: number; readonly y: number; readonly rows: number; readonly stepXPx: number } | undefined;
    #cancelEdgeTick: (() => void) | undefined;
    #scrollOwed = false;
    // The views this grid read (readView), each holding the grid's own Selection and the set of rows it was read of; the
    // one handed back to be shown when the grid takes the version it names, in place of the empty Selection a new
    // version leaves (ADR-0331). A view of rows never shown (showNewView) brings a set of its own.
    readonly #viewsRead = new WeakMap<GridViewRead, { readonly selection: Selection; readonly set: number }>();
    #viewAhead: {
        readonly selection: Selection | ViewPlace | undefined; readonly set: number | undefined;
        readonly version: number; readonly topPx: number; readonly leftPx: number;
    } | undefined;
    // The set of rows shown, by a number the grid gives each set a view brings in, and the numbers given so far. Rows
    // the source hands under a new version with no view are the same set, in another order (ADR-0331 §5).
    #rowSet = 1;
    #rowSetsGiven = 1;
    // The state the Selection was last reconciled under: the Window an edit leaving its set is read from.
    #reconciledState: GridSourceState<Row> | undefined;
    // Whether the offsets taken from a view are still to be kept inside the rows shown, as the browser keeps them.
    #viewScrollUnclamped = false;
    // The row a new page size brings to the top of the view, once the geometry over it is made (ADR-0015).
    #topRowOwed: number | undefined;
    // The Layout Ceiling as the view meets it (ADR-0053, "The rows in view stay in view"): whether one was heard that
    // no pass has painted, the top of the view kept over it, whether this pass moved the offset to keep it, where the
    // browser put the offset the grid wrote before the first ceiling, and the offset the last scroll left.
    #ceilingUnpainted = false;
    #topKeptOverCeiling: TopShown | undefined;
    #movedOverCeiling = false;
    #landedUntoldPx: number | undefined;
    #scrolledFrom: { readonly topPx: number; readonly geometry: ViewportGeometry } | undefined;
    #layerInputs: Readonly<Record<string, unknown>> | undefined;
    // The References coloured and outlined (ADR-0057): the colouring, the columns and the key colours.
    readonly #referenceOutlines = new ReferenceOutlines();
    // Point (ADR-0051): the pointing outline as a Focus and an Extent of its own, a one-range selection moved by the
    // transitions the Selection's own use; the span of the text its Reference occupies, and the text as the core last
    // wrote it. Pointing stands only while the editor's text is still that text and its caret stands after it: anything
    // typed ends it, as a caret moved does.
    #pointer: Selection | undefined;
    #pointStart = 0;
    #pointLength = 0;
    #pointWritten: string | undefined;
    #pointDragging = false;
    // A Reference Outline's grip drag (ADR-0480): what it was pressed on and against, and what it has reached. The
    // grips as last drawn, each element with what it is, so a press on one is read without the layout.
    #gripDrag: GripDrag | undefined;
    readonly #gripElements = new WeakMap<Element, DrawnGrip>();
    // Whether what Point wrote was handed in from outside (ADR-0058): no outline stands over this grid's cells for
    // it, and F4 and the arrows change nothing while it stands. With it, the edit as it was before that write.
    #pointedFromOutside = false;
    #pointBefore: PointBefore | undefined;
    // Whether what Point wrote stands with no outline, which stood over rows another set has replaced (#takeRowSet):
    // the next arrow or press points afresh, from where pointing starts among the rows shown, and writes in its place.
    #pointAside = false;
    #pointStateTold: GridPointState = 'none';
    // Completion (ADR-0051): the answer shown and the candidate chosen in it, the number of the last question asked (an
    // answer to any other is stale and dropped, DC-18), and the text and caret the core last saw, so a caret the field
    // reports moved asks again and one that stayed does not. The caret is -1 while not known.
    #completion: { readonly answer: EditorCompletion; selected: number } | undefined;
    #completionAsked = 0;
    #completionSeen: { readonly text: string; readonly caret: number } | undefined;
    readonly #completionBox: CompletionBox;
    readonly #calendarBox: CalendarBox;
    // The declaration this grid is pointed at through (ADR-0058), and what stops hearing it.
    #pointedAt: GridPointedAt<Row> | undefined;
    #pointedAtStop: (() => void) | undefined;
    // Whether the last press on the rows or the header was handed over: the click, the double click and the context
    // menu that follow it are the same gesture, and keep no meaning of their own.
    #pressHandedOver = false;
    // A press handed over whose button is still down: a move onto another cell or column hands the drag over once.
    #pointedDrag: PointedDrag | undefined;
    // The last press handed over: a drag from it is handed over behind it.
    #pointedPressHandOver: Promise<void> = Promise.resolve();
    // The coloured text (ADR-0057): the grid's highlights and their stylesheet, and the layers beneath the Cell Editor
    // and the Formula Bar's field, made the first time a References function is declared.
    #referenceText: ReferenceTextLayers | undefined;
    // The editor surface an IME composes in, which its layer never shows over.
    #composingIn: EditorField | undefined;
    // The dashes and the outlined columns as last worked out, held so a pass that changed neither finds them the same.
    #pointDashesAsked: { readonly asked: PointDashesAsked; readonly range: SelectionRange | undefined } | undefined;
    #outlinedColumnsAsked: { readonly own: readonly GridOutlinedColumn[] | undefined; readonly declared: readonly GridOutlinedColumn[] | undefined;
        readonly both: readonly GridOutlinedColumn[] | undefined; } | undefined;
    // Options handed over while an edit is open: the next pass tells the Point state as they left it, when it is not
    // what the Consumer last heard, through whichever handler it now hands.
    #pointStateOwed = false;
    #shadeHolds = false;

    // The Settled Mark (ADR-0220).
    #passOwed = false;
    #settledShown: boolean | undefined;
    // What a Framework Adapter still owes the page, each held until it stands: a slot's contents a round trip away
    // (ADR-0410 section 5).
    #settledHolds = 0;
    // What waits for every slot's contents to stand, called once no hold is left, or as the grid goes.
    readonly #heldDrawn: (() => void)[] = [];
    #destroyed = false;

    // What the grid's parts ask of it.
    static #hostOf<Row>(view: GridView<Row>): GridHost<Row> {
        return {
            get root() { return view.#root; },
            get destroyed() { return view.#destroyed; },
            get options() { return view.#options; },
            get source() { return view.#source; },
            get state() { return view.#state; },
            sequence: () => view.#sequence(),
            get totalRows() { return view.#totalRows; },
            get extent() { return view.#extent; },
            rowAt: row => view.#rowAt(row),
            rowNumberOf: index => view.#rowNumberOf(index),
            rowNumbered: index => view.#rowNumbered(index),
            get selection() { return view.#held.selection; },
            reconcileSelection: () => { view.#reconcileSelection(); },
            apply: next => view.#apply(next),
            revealAndFollow: focus => { view.#revealAndFollow(focus); },
            revealColumns: (first, last) => { view.#revealColumns(first, last); },
            labelOf: id => view.#labelOf(id),
            sayRefusal: words => { view.#sayRefusal(words); },
            invalidate: () => { view.#invalidate(); },
            askSummaryAgain: () => { view.#askSummaryAgain(); },
            get findPlace() { return view.#findPlace; },
            standFindPlace: panel => { view.#standFindPlace(panel); },
            closePopover: giveBack => { view.#closePopover(giveBack); },
            takeChromeFocus: (control, preventScroll, owed) => { view.#takeChromeFocus(control, preventScroll, owed); },
            get slotsOwed() { return view.#settledHolds > 0; },
            slotsDrawn: () => view.#slotsDrawn(),
            get answer() { return view.#answer; },
            get answerInput() { return view.#answerInput; },
            stepInTurn: step => view.#stepInTurn(step),
            pendStep: (landed, stepping, cancelled) => { view.#pendStep(landed, stepping, cancelled); },
            pend: (answer, pending, retake, answered, failed) => { view.#pend(answer, pending, retake, answered, failed); },
            inOrder: handling => view.inOrder(handling),
            paintedTextAt: at => view.#paintedTextAt(at),
            openingTextAt: at => view.#openingTextAt(at),
            entryContext: choices => view.#entryContext(choices),
            verdictOf: (column, row, text, controller, pending, retake, again) => view.#verdictOf(column, row, text, controller, pending, retake, again),
            supersedeFill: () => { view.#supersedeFill(); },
            noteUserWrite: targets => view.#noteUserWrite(targets),
            heardNow: (hear, answered) => view.#heardNow(hear, answered),
            intentAnswered: (intent, written, failed) => { view.#intentAnswered(intent, written, failed); },
            asOneStep: write => view.#asOneStep(write),
        };
    }

    // Find and Replace (ADR-0055, ADR-0332, ADR-0333).
    readonly #find = new FindAndReplace<Row>(this.#host);

    constructor(root: HTMLElement, options: GridOptions<Row>, reports: BrowserReports) {
        this.#root = root;
        this.#inputRoot = gridInputRoot(root);
        this.#reports = reports;
        this.#gestures = new TouchGestures((ms, run) => reports.clock.setTimer(run, ms), this.#onLongPress);
        this.#touchHandles = reports.pointsFinely(root) !== true;
        instances += 1;
        this.#ids = `ex${instances}-`;
        const doc = root.ownerDocument;
        this.#ledger = ClipboardLedger.of(doc);
        const element = (tag: string, attributes: Readonly<Record<string, string>>): HTMLElement => {
            const made = doc.createElement(tag);
            for (const [name, value] of Object.entries(attributes)) {
                if (name === 'style') writeStyle(made, value);
                else made.setAttribute(name, value);
            }
            return made;
        };

        // Everything handed over is checked and resolved, and the source told its columns, before anything
        // of the grid's exists: options a grid cannot be drawn from leave nothing behind.
        const taken = takenOptions(options, undefined, this.#optionsTaker());
        this.#options = taken;
        this.#lastOptions = options;
        this.#prepare(taken, undefined);
        this.#source = taken.source;
        this.#state = checkedState(taken.source, undefined);

        // The root's own attributes (ADR-0033): `dir` so a grid on an RTL page is an LTR island. The keys are heard
        // on the root (ADR-0018); the grid assistive technology reads, and the tab stop, is the grid element inside it
        // (ADR-0610). The root is focusable out of the tab sequence, and hands focus given it on to the grid.
        root.setAttribute('tabindex', '-1');
        root.setAttribute('dir', 'ltr');
        root.setAttribute('id', `${this.#ids}root`);
        root.setAttribute('data-ex-reveal', '0');
        root.setAttribute('data-ex-follow', '0');

        // The core's half of the Settled Mark, as the C# core writes it on the root's first child: every
        // input answered as it is taken, and no layer an Escape would peel (ADR-0220, ADR-0230).
        const stamp = element('span', { hidden: '', 'data-ex-answered': '0', 'data-ex-escape-leaves': '' });
        this.#stamp = stamp;
        // The stylesheet's notice (ADR-0123): shown by a stylesheet of another version, hidden by its own.
        const notice = element('div', {
            'data-ex-notice': 'stylesheet', 'data-ex-stylesheet': stylesheetName, 'data-ex-stamp': stylesheetStamp, style: 'display: none',
        });
        this.#stylesheetNotice = notice;
        // One scroll container for both axes, the header and the Pinned Columns held by `position: sticky`
        // inside it; tabindex -1 keeps it out of the tab sequence (A11Y-4).
        // It stands outside the grid element, so focus a press gives it is no child a grid may not own (ADR-0610).
        this.#scroller = element('div', { class: 'ex-scroller', tabindex: '-1' });
        this.#spacer = element('div', { class: 'ex-spacer' });
        // The grid element (ADR-0610): zero-size and held at the scroller's corner, so focus coming to it scrolls
        // nothing; it owns the header and the rows by reference, so the layers, the Keyboard Field and the Cell Editor
        // beside the rows are no children of the grid's.
        this.#table = element('div', { class: 'ex-table', id: `${this.#ids}grid`, role: 'grid', 'aria-multiselectable': 'true', tabindex: '0' });
        this.#rowMarks = new GridMarks(doc, () => {
            this.#marksStamp += 1;
            this.#invalidate();
        });
        this.#header = new HeaderBand(doc, `${this.#ids}header`, {
            labelOf: id => this.#labelOf(id), buttonAt: place => this.#headerButtonAt(place), markBox: this.#rowMarks.headerBox,
        });
        this.#viewport = element('div', { class: 'ex-viewport', 'data-ex-claims': 'contextmenu' });
        this.#rows = rowsBoxOf(doc, `${this.#ids}rows`);
        // The selection layers (ADR-0008, ADR-0206): paint, not content, so hidden from the accessibility
        // tree, and the Viewport's first children, so they ride its translation and pass under the pinned
        // cells. The pinned shade layer stands only while it holds a tint.
        this.#shadeLayer = element('div', { class: 'ex-shade-pinned', 'aria-hidden': 'true' });
        this.#pinnedLayer = element('div', { class: 'ex-selection-pinned', 'aria-hidden': 'true' });
        this.#selectionLayer = element('div', { class: 'ex-selection', 'aria-hidden': 'true' });
        // The Heading Mark's layer over the Row Headings (ADR-0008, 2026-10-13): a zero-size sticky layer at the
        // Viewport's left edge, as the Row Headings are, and above them. It stands only while it holds a mark.
        this.#rowMarkLayer = element('div', { class: 'ex-heading-marks-rows', 'aria-hidden': 'true' });
        // The Keyboard Field (ADR-0080): a text field of the grid's own, the Viewport's first child while some
        // column edits, so an IME has somewhere to start on a selected cell. Unseen; its value is the core's.
        this.#keyFieldLayer = element('div', { class: 'ex-key-field-layer' });
        const keyField = doc.createElement('input');
        for (const [name, value] of Object.entries({
            class: 'ex-key-field', tabindex: '0', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
        })) {
            keyField.setAttribute(name, value);
        }
        this.#keyField = keyField;
        this.#keyFieldLayer.append(keyField);
        // The sticky anchor a Cell Editor over a Pinned Column rides, as the pinned selection layer does.
        this.#editorPinned = element('div', { class: 'ex-editor-pinned' });
        this.#bandTop = rowBandOf(doc, 'top', `${this.#ids}rows-top`);
        this.#bandBottom = rowBandOf(doc, 'bottom', `${this.#ids}rows-bottom`);
        this.#bandFiller = element('div', { class: 'ex-pinned-rows-filler', 'aria-hidden': 'true' });
        // The message a Reject or a refusal holds the editor with (ADR-0034): a tooltip outside the scroller,
        // which the editor is described by. Not a live region: the root's says it once.
        this.#message = element('div', { class: 'ex-message', id: `${this.#ids}message`, role: 'tooltip' });
        this.#messageSlot = new ShownSlot('cellMessage', element('span', {}));
        this.#loadingSlot = new ShownSlot('loadingIndicator', element('div', { class: 'ex-loading-indicator' }));
        // The completion list and hint, beneath the surface typed in, outside the scroller as the message is (ADR-0051).
        this.#completionBox = new CompletionBox(doc, this.#ids, (index, answer) => { this.#acceptCandidate(index, answer); });
        this.#calendarBox = new CalendarBox(doc, this.#ids, day => { this.#chooseDay(day); }, months => { this.#turnCalendar(months); });
        this.#rowPanels = new RowPanelSlots(doc);
        // The status line sits where the C# core's holds it (ADR-0014, ADR-0043, ADR-0130): after the rows, outside
        // the scroller.
        this.#status = element('div', { class: 'ex-status', role: 'presentation' });
        this.#offScreen = element('span', {});
        this.#goToSelection = element('button', { type: 'button', 'data-ex-claims': 'click' });
        this.#goToSelection.addEventListener('click', this.#onGoToSelection);
        this.#selectWholeResult = element('button', { type: 'button', 'data-ex-claims': 'click' });
        this.#selectWholeResult.addEventListener('click', this.#onSelectWholeResult);
        this.#markResult = element('button', { type: 'button', class: 'ex-mark-result', 'data-ex-claims': 'click' });
        this.#markResult.addEventListener('mousedown', this.#onMarkResultPress);
        this.#markResult.addEventListener('click', this.#onMarkResult);
        // The pager stands after the rows, ahead of the status line, as the C# core's does (ADR-0015).
        this.#pager = element('div', { class: 'ex-pager', role: 'presentation' });
        const pagerButton = (text: string, turned: () => void): HTMLButtonElement => {
            const button = doc.createElement('button');
            Object.assign(button, { type: 'button', textContent: text });
            button.setAttribute('data-ex-claims', 'click');
            button.addEventListener('click', turned);
            return button;
        };
        this.#pageBack = pagerButton('‹', this.#onPageBack);
        this.#pageShown = element('span', {});
        this.#pageOn = pagerButton('›', this.#onPageOn);
        this.#pager.append(this.#pageBack, this.#pageShown, this.#pageOn);
        this.#summary = new SummaryQuestions(() => {
            this.#invalidate();
        });
        this.#summaryBox = new SummaryBox(doc);
        this.#errorCount = new ErrorCountQuestions(() => {
            this.#invalidate();
        });
        this.#errorCountBox = new ErrorCountBox(doc, this.#onErrorCountPressed);
        this.#summaryBox.element.addEventListener('contextmenu', this.#onSummaryContextMenu);
        this.#stops.push(() => { this.#summaryBox.element.removeEventListener('contextmenu', this.#onSummaryContextMenu); });
        this.#bar = new FormulaBar(doc, this.#barHooks, { text: undefined, nameBox: undefined });
        this.#groupPanel = new GroupPanel(doc, {
            pressed: (name, event) => {
                if (this.#commitEdit()) this.#beginColumnGesture({ kind: 'grouped', name, startClientX: event.clientX, place: undefined });
            },
            removed: name => { if (this.#commitEdit()) this.#groupBy(this.#options.grouping?.by.filter(each => each !== name)); },
        });
        // A caret moved in the bar's text, as in the editor's (ADR-0051), and the events the coloured text follows,
        // heard on the band whichever field stands in it.
        this.#bar.band.addEventListener('keyup', this.#onBarCaret);
        this.#bar.band.addEventListener('mouseup', this.#onBarCaret);
        this.#bar.band.addEventListener('compositionend', this.#onEditComposed);
        this.#hearSurface(this.#bar.band);
        this.#filterRow = new FilterRow(doc, `${this.#ids}filters`, reports.clock, {
            ask: (name, spec) => {
                this.#source.setFilter(filterWith(this.#state.filter, name, spec));
                this.#invalidate();
            },
            refused: sentence => { this.#sayRefusal(sentence); },
            move: (name, step) => this.#moveFilterField(name, step),
            toGrid: () => {
                this.#takeKeyboard();
                this.#answered += 1;
                this.#invalidate();
            },
            menu: name => { if (!this.#options.hideColumnMenu) this.#toggleColumnMenu(name); },
            waited: () => { this.#lookSettled(); },
            focused: () => { this.#onNameBoxFocused(); },
        });
        this.#searchBox = new SearchBox(doc, reports.clock, {
            ask: text => { this.search(text); },
            toGrid: () => {
                this.#takeKeyboard();
                this.#answered += 1;
                this.#invalidate();
            },
            waited: () => { this.#lookSettled(); },
            focused: () => { this.#onNameBoxFocused(); },
        });
        this.#builderBand = new FilterBuilderBand(doc, `${this.#ids}conditions`, {
            open: () => { this.#toggleFilterBuilder(); },
            clear: () => {
                this.#setWhere(undefined);
                this.#takeKeyboard();
            },
            toGrid: () => {
                this.#takeKeyboard();
                this.#answered += 1;
                this.#invalidate();
            },
            focused: () => { this.#onNameBoxFocused(); },
        });
        this.#spacer.append(this.#table, this.#header.element, this.#viewport);
        this.#scroller.append(this.#spacer);
        const announce = element('div', { class: 'ex-announce', role: 'status' });
        this.#announce = announce;
        const probe = element('div', { class: 'ex-ceiling-probe', 'aria-hidden': 'true' });
        const ofHeight = (height: number): HTMLElement => element('div', { style: `position: absolute; top: 0; width: 1px; height: ${height}px` });
        const [tallest, lower] = [ofHeight(tallestProbePx), lowerProbesPx.map(ofHeight)];
        probe.append(tallest, ...lower);
        root.replaceChildren(stamp, notice, this.#scroller, announce, probe);
        this.#styles = new ColumnStyles(new ColumnGeometry({ widthsPx: [], pinnedCount: 0, viewportWidthPx: 1 }));
        this.#metaIsPrimary = reports.metaIsPrimary();

        // A first pass that throws leaves nothing listening either: there is no handle to stop it with.
        let drawn = false;
        try {
            this.#commit(taken, undefined);
            this.#wordNotice();
            const onScroll = (): void => {
                this.#onScroll();
            };
            this.#scroller.addEventListener('scroll', onScroll, { passive: true });
            // Every input, heard on the Input Root ahead of the grid's own listeners, so a Pending Commit holds it first
            // (ADR-0380 section 3), and holds what is made on the product's surfaces around the grid too (ADR-0240).
            const inputRoot = this.#inputRoot;
            const hearInputs = (around: HTMLElement, hear: boolean): void => {
                if (hear) {
                    for (const type of heldEventTypes) around.addEventListener(type, this.#onInput, true);
                    around.addEventListener('focusin', this.#onPressFocused, true);
                    around.addEventListener('dragstart', this.#onDragStarted, true);
                    return;
                }
                for (const type of heldEventTypes) around.removeEventListener(type, this.#onInput, true);
                around.removeEventListener('focusin', this.#onPressFocused, true);
                around.removeEventListener('dragstart', this.#onDragStarted, true);
            };
            hearInputs(inputRoot, true);
            // The surfaces that joined it from elsewhere on the page (ADR-0784), now and while the grid stands.
            const { surfaces, heardBy } = joinedTo(inputRoot);
            for (const surface of surfaces) hearInputs(surface, true);
            heardBy.add(hearInputs);
            // The keys, heard on the root in the capture phase, ahead of anything inside it (ADR-0018).
            root.addEventListener('keydown', this.#onKeyDown, true);
            this.#viewport.addEventListener('mousedown', this.#onPress);
            // A press the browser aimed at the scroll content itself, before the grid painted at a scroll it had not
            // reported yet (#pointOf). The rows' box and the header bubble through here and are answered by their own.
            this.#spacer.addEventListener('mousedown', this.#onContentPress);
            this.#viewport.addEventListener('mouseup', this.#onRelease);
            this.#viewport.addEventListener('mousedown', this.#onActionPress);
            this.#viewport.addEventListener('click', this.#onActionClick);
            this.#viewport.addEventListener('mousedown', this.#onMarkPress);
            this.#viewport.addEventListener('click', this.#onMarkClick);
            this.#viewport.addEventListener('dblclick', this.#onDoubleClick);
            this.#viewport.addEventListener('contextmenu', this.#onContextMenu);
            // The touch path (ADR-0260, ADR-0700): a touch pointer's facts on the rows, and its lift's compatibility
            // mouse events, which only a listener that may cancel can stop. The move is heard only while a contact is down.
            this.#viewport.addEventListener('pointerdown', this.#onTouchDown);
            this.#viewport.addEventListener('pointerup', this.#onTouchUp);
            this.#viewport.addEventListener('pointercancel', this.#onTouchCancel);
            this.#viewport.addEventListener('touchend', this.#onTouchEnd, { passive: false });
            // Which kind of pointer the user is using, from its origin and never from compatibility events (ADR-0045, Q9).
            root.addEventListener('pointerdown', this.#onPointerKind, true);
            for (const band of [this.#bandTop.element, this.#bandBottom.element]) this.#listenOnBand(band);
            root.addEventListener('mousedown', this.#onRootPress, true);
            root.addEventListener('mouseup', this.#onRootRelease, true);
            root.addEventListener('focus', this.#onFocused, true);
            keyField.addEventListener('input', this.#onKeyFieldInput);
            keyField.addEventListener('compositionstart', this.#onKeyFieldComposing);
            keyField.addEventListener('compositionend', this.#onKeyFieldComposed);
            root.addEventListener('keyup', this.#onKeyUp, true);
            this.#header.element.addEventListener('mousedown', this.#onHeaderPress);
            this.#header.element.addEventListener('click', this.#onHeaderClick);
            this.#header.element.addEventListener('dblclick', this.#onHeaderDoubleClick);
            root.addEventListener('focusout', this.#onFocusLeft);
            // The browser's own copy command fires the copy event on the root that holds the keyboard; Ctrl+C is
            // never a key of the grid's, which would prevent the very command that fires it (ADR-0005).
            root.addEventListener('copy', this.#onCopy);
            root.addEventListener('paste', this.#onPaste);
            this.#stops.push(
                () => { this.#scroller.removeEventListener('scroll', onScroll); },
                () => {
                    this.#viewport.removeEventListener('pointerdown', this.#onTouchDown);
                    this.#viewport.removeEventListener('pointermove', this.#onTouchMove);
                    this.#viewport.removeEventListener('pointermove', this.#onSelectionHandleMove);
                    this.#viewport.removeEventListener('pointerup', this.#onTouchUp);
                    this.#viewport.removeEventListener('pointercancel', this.#onTouchCancel);
                    this.#viewport.removeEventListener('touchend', this.#onTouchEnd);
                    root.removeEventListener('pointerdown', this.#onPointerKind, true);
                    this.#gestures.stop();
                },
                () => {
                    heardBy.delete(hearInputs);
                    for (const around of [inputRoot, ...surfaces]) hearInputs(around, false);
                },
                () => { root.removeEventListener('keydown', this.#onKeyDown, true); },
                () => { this.#viewport.removeEventListener('mousedown', this.#onPress); },
                () => { this.#spacer.removeEventListener('mousedown', this.#onContentPress); },
                () => { this.#viewport.removeEventListener('mouseup', this.#onRelease); },
                () => { this.#viewport.removeEventListener('mousedown', this.#onActionPress); },
                () => { this.#viewport.removeEventListener('click', this.#onActionClick); },
                () => { this.#viewport.removeEventListener('mousedown', this.#onMarkPress); },
                () => { this.#viewport.removeEventListener('click', this.#onMarkClick); },
                () => { this.#viewport.removeEventListener('dblclick', this.#onDoubleClick); },
                () => { this.#viewport.removeEventListener('contextmenu', this.#onContextMenu); },
                () => { root.removeEventListener('mousedown', this.#onRootPress, true); },
                () => { root.removeEventListener('mouseup', this.#onRootRelease, true); },
                () => { root.removeEventListener('focus', this.#onFocused, true); },
                () => { keyField.removeEventListener('input', this.#onKeyFieldInput); },
                () => { keyField.removeEventListener('compositionstart', this.#onKeyFieldComposing); },
                () => { keyField.removeEventListener('compositionend', this.#onKeyFieldComposed); },
                () => { root.removeEventListener('keyup', this.#onKeyUp, true); },
                () => { root.removeEventListener('focusout', this.#onFocusLeft); },
                () => { root.removeEventListener('mouseup', this.#onDragEnd); },
                () => { this.#viewport.removeEventListener('mousemove', this.#onDrag); },
                () => { this.#header.element.removeEventListener('mousedown', this.#onHeaderPress); },
                () => { this.#header.element.removeEventListener('click', this.#onHeaderClick); },
                () => { this.#header.element.removeEventListener('dblclick', this.#onHeaderDoubleClick); },
                () => { this.#endColumnGesture(); },
                () => { this.#endRowGesture(); },
                () => { this.#header.element.removeEventListener('mousemove', this.#onDrag); },
                () => { root.removeEventListener('mouseleave', this.#onLeave); },
                () => { root.removeEventListener('mousemove', this.#onHover); },
                () => { root.removeEventListener('mouseleave', this.#dropHover); },
                () => { root.removeEventListener('mousemove', this.#onRestMove); },
                () => { root.removeEventListener('mouseleave', this.#onRestLeave); },
                () => { root.removeEventListener('copy', this.#onCopy); },
                () => { root.removeEventListener('paste', this.#onPaste); },
            );
            // Each report is held as it begins, after the listeners' removal above: one that refuses the root,
            // as the Device Pixel's refuses a document no window shows, leaves nothing the grid cannot take back.
            this.#stops.push(reports.observeViewport(this.#scroller, report => {
                this.#viewportReport = report;
                this.#nameParentWithoutHeight(report.contentHeightPx);
                this.#invalidate();
            }));
            this.#stops.push(reports.observeCeiling(tallest, lower, ceilingPx => { this.#hearCeiling(ceilingPx); }, () => { this.#invalidate(); }));
            this.#stops.push(reports.observeDevicePixel(root, ratio => {
                this.#devicePixelRatio = ratio;
                this.#invalidate();
            }));
            const stopClipboard = reports.observeClipboard(root, this.#onClipboardChange);
            this.#clipboardWatched = stopClipboard !== undefined;
            if (stopClipboard !== undefined) {
                this.#ledger.join(this);
                this.#stops.push(stopClipboard, () => { this.#ledger.leave(this); });
            }
            this.#pass();
            drawn = true;
        } finally {
            if (!drawn) this.destroy();
        }
    }

    /** Takes the Consumer's options again; what did not change costs nothing (ADR-0003). Options a grid
     * cannot be drawn from are refused whole: the grid stays as it was. */
    update(options: GridOptions<Row>): void {
        if (this.#destroyed) throw new Error('This grid was destroyed: a grid destroyed is not drawn again.');
        const was = this.#options;
        const taken = takenOptions(options, was, this.#optionsTaker());
        this.#lastOptions = options;
        this.#prepare(taken, was);
        this.#commit(taken, was);
        this.#wordNotice();
        this.#invalidate();
    }

    // The Measured Font of `key` in the grid's document (ADR-0630 section 2): the ledger's, read once per document, and
    // read again once for a report of a face that loaded while the options are taken again for it.
    #measuredFont(key: FontKey, weight?: CellWeight): MeasuredFont {
        const ledger = FontLedger.of(this.#root.ownerDocument);
        const read = (): FontReading => this.#reports.readFont(this.#root, key, weight);
        const settled = (): boolean => this.#reports.fontSettled(this.#root, key, weight);
        const report = this.#fontReport;
        return report === undefined ? ledger.measured(key, read, settled, weight) : ledger.measuredAfter(key, report.cause, read, settled, weight);
    }

    // The font wrapped text is broken by, heard from the moment it is read: at once where the grid's options are taken
    // already, and as they are where it was read to take them.
    #measuredLineFont(key: FontKey): MeasuredFont {
        const font = this.#measuredFont(key);
        if (key === this.#lineKey) this.#alsoHearFont({ key });
        return font;
    }

    // The font a cell names, read for its weight alone and heard from then on (ADR-0875).
    readonly #measuredCellFont = (key: FontKey, weight: CellWeight): MeasuredFont => {
        const font = this.#measuredFont(key, weight);
        const heard = { key, weight };
        this.#cellFonts.set(fontReadName(key, weight), heard);
        this.#alsoHearFont(heard);
        return font;
    };

    // The fonts to hear: the one the grid was given, or the one its wrapped text was broken by, now or before these options,
    // and those its cells named while they may name any (ADR-0875).
    #heardFonts({ fontKey, lineFont, cellPaint }: TakenOptions<Row>): readonly HeardFont[] {
        if (cellPaint.cellAppearance === undefined) this.#cellFonts.clear();
        const named = [...this.#cellFonts.values()];
        if (fontKey !== undefined) return [{ key: fontKey }, ...named];
        if (lineFont === undefined) return named;
        const { key, metrics } = lineFont;
        return metrics.isRead || this.#fontWatch?.fonts.has(fontKeyText(key)) === true ? [{ key }, ...named] : named;
    }

    // Hears the document's fonts while the grid has read one, and only then; another set of them hears afresh (ADR-0630
    // section 4, ADR-0018).
    #watchFonts(fonts: readonly HeardFont[]): void {
        const watch = this.#fontWatch;
        const named = new Map(fonts.map(font => [fontReadName(font.key, font.weight), font]));
        if (watch !== undefined && watch.fonts.size === named.size && [...named.keys()].every(name => watch.fonts.has(name))) return;
        watch?.stop();
        this.#fontWatch = undefined;
        if (named.size === 0 || this.#destroyed) return;
        this.#fontWatch = { fonts: named, stop: this.#reports.observeFontLoading(this.#root, [...named.values()], report => { this.#onFontLoad(named, report); }) };
    }

    #alsoHearFont(font: HeardFont): void {
        const heard = this.#fontWatch?.fonts;
        if (heard?.has(fontReadName(font.key, font.weight)) !== true) this.#watchFonts([...(heard === undefined ? [] : heard.values()), font]);
    }

    // A face loaded or failed: only one of the families this grid paints in is its business. A face loaded has the options
    // taken again, which asks the ledger for each font again for this report; a face failed is told, and the grid stays on
    // what the browser paints (ADR-0630 section 4).
    #onFontLoad(fonts: ReadonlyMap<string, HeardFont>, report: FontLoadReport): void {
        if (this.#destroyed) return;
        // One read at two weights is one font to the Consumer.
        const ours = [...new Map([...fonts.values()].map(({ key }) => [fontKeyText(key), key])).values()].flatMap(font => {
            const names = familyNames(font.family);
            return [...new Set(report.families.filter(family => names.includes(family)))].map(family => ({ font, family }));
        });
        if (ours.length === 0) return;
        if (report.outcome === 'failed') {
            for (const problem of ours) this.#options.onFontProblem?.(problem);
            return;
        }
        const options = defined(this.#lastOptions, 'the options last taken');
        this.#fontReport = report;
        try {
            this.update(options);
        } finally {
            this.#fontReport = undefined;
        }
    }

    // The stylesheet's notice says the Consumer's words where `commandLabel` has some, as the C# core's does. Called
    // after `#commit`, which takes the `commandLabel` it asks.
    // The Chrome's stylesheets' notices stand beside it, drawn again when the Chrome's list or the words change.
    #wordNotice(): void {
        const words = this.#labelOf(reloadNoticeLabelIds.stylesheet);
        if (this.#stylesheetNotice.textContent !== words) this.#stylesheetNotice.textContent = words;
        const brought = this.#options.chrome?.stylesheets;
        const sheets = brought === undefined ? [] : brought;
        const drawn = JSON.stringify([words, sheets.map(sheet => [sheet.name, sheet.stamp])]);
        if (drawn === this.#chromeNoticesDrawn) return;
        this.#chromeNoticesDrawn = drawn;
        for (const notice of this.#chromeNotices) notice.remove();
        this.#chromeNotices = sheets.map(sheet => {
            const notice = this.#stylesheetNotice.ownerDocument.createElement('div');
            notice.setAttribute('data-ex-notice', 'stylesheet');
            notice.setAttribute('data-ex-stylesheet', sheet.name);
            notice.setAttribute('data-ex-stamp', sheet.stamp);
            notice.style.display = 'none';
            notice.textContent = words;
            return notice;
        });
        this.#stylesheetNotice.after(...this.#chromeNotices);
    }

    /**
     * The Consumer asks the grid to place the Selection and the Focus (ADR-0050, item 4): one range becomes the
     * one range, with the Focus on `focus` inside it, and the grid then does what it does after a click: an open
     * edit commits first, a menu closes, and the Focus is scrolled into view. A list of ranges is placed as handed
     * (the note of 2026-11-12): in its order, each range made in its own turn as Ctrl+clicks would have left them,
     * ranges that overlap neither merged nor refused, and the Focus held by the last range that holds `focus`
     * (ADR-0055). The Selection stays the grid's; the
     * Consumer asks and the grid places. Positions mean something only under the order they were written in, so
     * a request under another Row Sequence Version than the one the grid's source says (its `snapshot()`) places
     * nothing and is refused (`onRefused`, kind `placement`, reason `orderMoved`), as is one whose edit commit
     * brought in another source (`sourceChanged`, ADR-0142) or moved the columns (`columnsMoved`, ADR-0011). The
     * version is all a request carries, so one made after the source was replaced is taken as written for the
     * new one, as the C# grid takes it. True once placed; false when refused, or when a Reject or a refusal held
     * the open edit (ADR-0034), which says so itself, or while its commit is pending (ADR-0380). A range reaching outside the grid, a Focus outside the
     * range or outside every range of a list, a list of no range, or a grid with no cells throws a RangeError and
     * changes nothing.
     */
    placeSelection(ranges: SelectionRange | readonly SelectionRange[], focus: CellPosition, rowSequenceVersion: number): boolean {
        if (this.#destroyed) throw new Error('This grid was destroyed: a grid destroyed places nothing.');
        // Changes a live source gathered are the order's before the check, as a commit's are (ADR-0142 D5).
        this.#source.publishGathered?.();
        const extent = this.#extent;
        if (extent.rowCount === 0 || extent.columnCount === 0) {
            throw new RangeError(`The grid has no cells to place a Selection on (${String(extent.rowCount)} rows × ${String(extent.columnCount)} columns) (ADR-0050).`);
        }
        // Checked first, and before anything changes: a place outside the grid is the Consumer's mistake, whatever
        // else holds, and commits nothing. The Selection is made here, once, from what was handed as the call was
        // made: a handler the open edit's commit calls below may write to the Consumer's own list, ranges or Focus.
        const placed = isRangeList(ranges) ? this.#held.selection.placeRanges(ranges, focus, extent) : this.#held.selection.place(ranges, focus, extent);
        const target = defined(placed.focus, 'the Focus placed');
        // The version the grid hands, which is the source's own and the one a Consumer reads.
        if (rowSequenceVersion !== this.#handedVersion()) {
            this.#options.onRefused?.({ kind: 'placement', reason: 'orderMoved' });
            return false;
        }
        // The source and the columns the request was made under: the version alone cannot tell a replaced source
        // (ADR-0142), and column positions name other columns once the columns move (ADR-0011).
        const source = this.#source;
        const names = this.#options.columns.map(({ column }) => column.name);
        this.#answered += 1;
        this.#invalidate();
        // The Consumer's call is answered here: a commit pending makes it false, and nothing takes it again.
        if (!this.#commitEdit(false)) return false;
        // A menu standing at the old place closes, and a drag ends, so its next move does not reshape the place
        // from the old anchor.
        this.#closePopover(true);
        this.#setDragging(false);
        this.#interactive = undefined;
        // The commit's intent may have moved the order or handed over another source: the positions name other
        // rows now (ADR-0011, ADR-0142).
        if (source !== this.#source) {
            this.#options.onRefused?.({ kind: 'placement', reason: 'sourceChanged' });
            return false;
        }
        if (!sameItems(names, this.#options.columns.map(({ column }) => column.name))) {
            this.#options.onRefused?.({ kind: 'placement', reason: 'columnsMoved' });
            return false;
        }
        if (rowSequenceVersion !== this.#handedVersion()) {
            this.#options.onRefused?.({ kind: 'placement', reason: 'orderMoved' });
            return false;
        }
        this.#reconcileSelection();
        // The commit may have changed how many rows there are under the same order, as a fetching source's total
        // can: a place that no longer fits names rows that are not there, which the order moving says.
        const now = this.#extent;
        if (placed.ranges.some(range => range.topRow + range.rowCount > now.rowCount || range.leftColumn + range.columnCount > now.columnCount)) {
            this.#options.onRefused?.({ kind: 'placement', reason: 'orderMoved' });
            return false;
        }
        // Revealed in the Viewport; the page is not moved for it, as a Consumer's placement is no move the grid made
        // (ADR-0204): a Name Box's Go To scrolls the grid, never the page under it.
        if (this.#apply(placed)) {
            this.#reveal(target);
        }
        return true;
    }

    /**
     * Places the Selection on `cell` alone and takes it as the current match a Find step found there (ADR-0332 §5),
     * as the step's own answer would land: a Consumer that answers a step by showing other rows, a Sheet showing the
     * Sheet the match is on, places the match itself under the version it shows them with, and gives the step up. The
     * find panel stays open with the keyboard. The cell wears `ex-match-mark-current` while the panel holds a search,
     * and the next step goes on from it. Answers false, and places nothing, under a version the grid has moved past;
     * with an edit open it throws, since a step's answer never lands over one.
     */
    placeMatch(cell: CellPosition, rowSequenceVersion: number): boolean {
        if (this.#destroyed) throw new Error('This grid was destroyed: a grid destroyed places nothing.');
        if (this.#edit !== undefined) throw new Error('A match is placed with no edit open: a Find step never lands over one (ADR-0332).');
        this.#source.publishGathered?.();
        const extent = this.#extent;
        if (!Number.isInteger(cell.row) || !Number.isInteger(cell.column) || cell.row < 0 || cell.column < 0
            || cell.row >= extent.rowCount || cell.column >= extent.columnCount) {
            throw new RangeError(`The match (row ${String(cell.row)}, column ${String(cell.column)}) is outside the grid's `
                + `${String(extent.rowCount)} rows × ${String(extent.columnCount)} columns (ADR-0332).`);
        }
        if (rowSequenceVersion !== this.#handedVersion()) {
            this.#options.onRefused?.({ kind: 'placement', reason: 'orderMoved' });
            return false;
        }
        this.#find.place(cellPosition(cell.row, cell.column));
        this.#answered += 1;
        this.#invalidate();
        return true;
    }

    /** Stops hearing everything and empties the root. */
    destroy(): void {
        if (this.#destroyed) return;
        this.#destroyed = true;
        this.#hearEscape(false);
        this.#watchFonts([]);
        for (const drawn of this.#heldDrawn.splice(0)) drawn();
        this.#cancelSettle?.();
        this.#cancelAnnounce?.();
        this.#cancelBoxTold?.();
        this.#cancelFollow?.();
        this.#cancelMessage?.();
        this.#cancelRest?.();
        this.#cancelDayTurn?.();
        this.#repaint?.cancel();
        this.#stopEdgeTimer();
        this.#stopHighlightTimer();
        this.#copy?.abort();
        this.#fill?.abort();
        this.#errorStepping?.abort();
        this.#errorStepping = undefined;
        this.#find.giveUpStep();
        // A commit pending as the grid goes is cancelled: nothing is to be written, and its held inputs go with it.
        this.#pending?.controller.abort();
        this.#pending = undefined;
        this.#lookForFocusRow();
        this.#heldRowCommands.clear();
        this.#heldText.retire();
        // Work of the Consumer's is cancelled, and work still waiting never runs (ADR-0240 section 12).
        const works = this.#works;
        this.#works = [];
        this.#workUnderWay = undefined;
        for (const work of works) {
            work.controller.abort();
            if (!work.started) work.neverRan();
        }
        // An edit open as the grid goes ends with it: the Consumer hears the end of every open (ADR-0050
        // section 6). The typing goes with the grid, which is the Consumer's own doing.
        this.#edit?.slot?.dispose();
        this.#edit = undefined;
        this.#tellEditing();
        this.#endPointing();
        this.#tellPointState();
        // A declaration this grid answered for is answered no more: its steps find no grid.
        this.#bindPointedAt(undefined);
        // The keys go with the edit: a Consumer outlining a table's column for them hears that none is read (ADR-0057).
        this.#referenceOutlines.tellKeys(this.#colouring(), this.#options.referenceOutlines.onReferenceKeyColoursChanged);
        // The coloured text's highlights are this grid's own, and go with it, as do its stylesheets (ADR-0590).
        this.#referenceText?.highlights.unregister();
        this.#referenceText?.style.remove();
        this.#appearanceStyle?.remove();
        // A Chrome slot's contents are taken away with the grid, as a Template cell's are.
        const popover = this.#popover;
        this.#popover = undefined;
        // What the opener's closed throws is thrown once the rest of the grid has gone.
        let failed: { readonly error: unknown } | undefined;
        if (popover?.kind === 'find') popover.panel.dispose();
        else if (popover?.kind === 'consumer') {
            try {
                popover.closed?.();
            } catch (error: unknown) { // oxlint-disable-line ex-grid/no-catch -- rethrown below, once destroy has run the rest
                failed = { error };
            }
        } else if (popover !== undefined) popover.items.dispose();
        for (const stop of this.#stops) stop();
        // A frame that stood against the visual viewport went with the grid: it is heard no more (ADR-0262, RT-15).
        this.#touchFill = undefined;
        this.#stopVisualViewport?.();
        this.#stopVisualViewport = undefined;
        this.#visualViewport = undefined;
        this.#unsubscribe?.();
        this.#letGoOfRowFit();
        this.#letGoOfPosition();
        this.#rowMarks.destroy();
        this.#summary.destroy();
        this.#errorCount.destroy();
        this.#errorCountBox.destroy();
        this.#summaryBox.hide();
        this.#completionBox.hide();
        this.#messageSlot.hide();
        this.#loadingSlot.hide();
        this.#bar.dispose();
        this.#searchBox.dispose();
        this.#builderBand.element.remove();
        this.#filterRow.dispose();
        // Every Template cell's content is taken away with the grid (ADR-0020).
        for (const byColumn of this.#templates.values()) {
            for (const mounted of byColumn.values()) this.#unmount(mounted);
        }
        this.#templates.clear();
        this.#rowPanels.destroy();
        this.#root.replaceChildren();
        for (const name of ['tabindex', 'dir', 'id', 'role', 'aria-multiselectable', 'data-ex-reveal', 'data-ex-follow',
            'data-ex-follow-focus', 'aria-activedescendant', 'data-ex-settled', 'class', 'style', 'aria-rowcount', 'aria-colcount',
            'data-ex-focus-visible', 'data-ex-pending-commit']) {
            this.#root.removeAttribute(name);
        }
        if (failed !== undefined) throw failed.error;
    }

    // What the grid brings to the taking of its options.
    #optionsTaker(): OptionsTaker {
        return { autoWidths: this.#autoWidths, measuredFont: key => this.#measuredFont(key), measuredLineFont: key => this.#measuredLineFont(key) };
    }

    // What the taken options ask of the sources, the last step that may refuse them: the source told its
    // columns, and a source the grid made over new rows given the Sort and the Filter in force over the
    // last ones. A source the grid made and then refused is dropped, never held.
    #prepare(taken: TakenOptions<Row>, was: TakenOptions<Row> | undefined): void {
        const { source, own } = taken;
        const previousOwn = was?.own;
        const newSource = source !== this.#sourceIfAny();
        const newColumns = taken.columns !== was?.columns;
        if (newSource || newColumns) source.setColumns(taken.columns.map(({ column }) => column));
        if (own !== undefined && own !== previousOwn && previousOwn !== undefined) {
            const { sorts, filter } = previousOwn.snapshot();
            own.setSorts(sorts);
            own.setFilter(filter);
        }
        // A Search over what the grid showed goes on over what it shows now: a hidden column's match would be a row
        // nothing on screen explains. A Search over a Consumer's own list of columns is the Consumer's (ADR-0852).
        if (!newColumns || (newSource && previousOwn === undefined)) return;
        const { filter } = source.snapshot();
        const search = filter?.search;
        const shown = searchedColumnsOf(taken.columns);
        if (search === undefined || shown.length === 0 || !searchesEqual(search, { ...search, columns: this.#searchedColumns })) return;
        const next = { ...search, columns: shown };
        if (!searchesEqual(search, next)) source.setFilter(filterSearching(filter, next));
    }

    // The source in force, or none while the constructor has not taken one.
    #sourceIfAny(): GridSource<Row> | undefined {
        return this.#unsubscribe === undefined ? undefined : this.#source;
    }

    // What was taken becomes the grid's. Nothing here refuses.
    #commit(taken: TakenOptions<Row>, was: TakenOptions<Row> | undefined): void {
        const { source } = taken;
        if (source !== this.#sourceIfAny()) {
            // The order the grid judges its gestures under moves on whenever its source is another one: every
            // position may now name another row (ADR-0011), whatever version the new source counts from.
            const shown = this.#unsubscribe === undefined ? undefined : this.#sequence();
            this.#unsubscribe?.();
            this.#letGoOfRowFit();
            this.#letGoOfPosition();
            this.#source = source;
            this.#unsubscribe = source.subscribe(this.#onSource);
            const { window, windowStart } = this.#state;
            this.#state = checkedState(source, undefined);
            this.#restoredSeen = this.#state.restored;
            this.#restoredOwed = undefined;
            this.#sequenceOffset = shown === undefined ? 0 : shown + 1 - this.#state.rowSequenceVersion;
            this.#lastRaised = undefined;
            this.#userWritesTakenIn(window, windowStart);
        }
        this.#options = taken;
        if (taken.columns !== was?.columns) {
            this.#autoWidths = taken.autoWidths;
            this.#measuredWindow = undefined;
        }
        // Another row height, a Density or a RowHeight, keeps the first row shown at the top, never the pixel offset,
        // which would show other rows (VZ-11, ADR-0028); under a pager the row is placed within its page (VZ-13).
        if (was !== undefined && taken.metrics.rowHeightPx !== was.metrics.rowHeightPx && this.#visible !== undefined && taken.pageSize === was.pageSize) {
            this.#topRowOwed = this.#visible.start;
            this.#viewScrollUnclamped = true;
        }
        // A toggle's place is part of what its column's cells need (ADR-0710): a column that takes it or gives it up is
        // measured afresh.
        if (taken.rowToggle?.column !== was?.rowToggle?.column || (taken.rowToggle?.depth === undefined) !== (was?.rowToggle?.depth === undefined)) {
            const moved = [taken.rowToggle?.column, was?.rowToggle?.column];
            this.#autoWidths = taken.columns.map(({ column, spec }, c) => (moved.includes(column.name) ? AutoWidth.of(spec) : itemAt(this.#autoWidths, c)));
            this.#chargedHeaders = undefined;
            this.#measuredWindow = undefined;
        }
        this.#rowPanels.panel = taken.rowPanel;
        // The source is told the counts whenever they or the source change, so it hands the Pinned Rows wherever the
        // Viewport stands (ADR-0600, section 6).
        const rowsMoved = was !== undefined && (taken.pinnedRows.leading !== was.pinnedRows.leading || taken.pinnedRows.trailing !== was.pinnedRows.trailing);
        if (rowsMoved || this.#pinnedRowsToldTo !== source) {
            if (taken.pinnedRows !== noPinnedRows || this.#pinnedRowsToldTo === source) source.setPinnedRows?.(taken.pinnedRows.leading, taken.pinnedRows.trailing);
            this.#pinnedRowsToldTo = source;
        }
        // Every row's place in the accessibility tree counts the header's rows, so a change in the tiers
        // paints every row again (ADR-0033).
        if (taken.headerLayout.tierCount !== was?.headerLayout.tierCount || taken.hideHeader !== was.hideHeader) {
            this.#painted = new Map();
            this.#placeholders = new Map();
        }
        this.#rowMarks.bind(taken.marks, taken.rowKind);
        if (taken.pageSize !== was?.pageSize) {
            // A new size shows the first row shown before — the page's first, or the first painted without a pager —
            // at the top of the page that holds it, kept inside the pages there are as the geometry is made.
            // Nothing painted yet shows no row, and the first page is shown from its top.
            const first = was?.pageSize === undefined ? this.#visible?.start : this.#pageIndex * was.pageSize;
            this.#pageIndex = taken.pageSize === undefined || first === undefined ? 0 : Math.floor(first / taken.pageSize);
            this.#topRowOwed = first;
            this.#viewScrollUnclamped = true;
            if (taken.pageSize === undefined) {
                this.#pager.remove();
            } else if (!this.#pager.isConnected) {
                this.#root.insertBefore(this.#pager, this.#status.isConnected ? this.#status : this.#announce);
            }
        }
        // A Placeholder wears its stripe too, and is painted again with it.
        if (taken.stripeRows !== was?.stripeRows) this.#placeholders = new Map();
        // A handle taken away takes its drag with it: nothing it reached is raised, and the rest of the gesture is
        // no selection drag either.
        if (!taken.showFillHandle && this.#handleDrag !== undefined) this.#setDragging(false);
        if (taken.highlightHoverRow !== (was?.highlightHoverRow === true)) {
            // Heard only while the band is on: off, a pointer crossing the grid costs nothing (ADR-0021's fifth
            // entry, which the Script Core keeps as its own rule).
            if (taken.highlightHoverRow) {
                this.#root.addEventListener('mousemove', this.#onHover);
                this.#root.addEventListener('mouseleave', this.#dropHover);
            } else {
                this.#root.removeEventListener('mousemove', this.#onHover);
                this.#root.removeEventListener('mouseleave', this.#dropHover);
                this.#hoverRow = undefined;
            }
        }
        // The pointer is heard for a rest while its cell's whole text may be shown, or somebody asks why (ADR-0021's fifth entry).
        const heardRest = was !== undefined && (was.cellMessage !== undefined || !was.hideFullText);
        const hearsRest = taken.cellMessage !== undefined || !taken.hideFullText;
        if (hearsRest && !heardRest) {
            this.#root.addEventListener('mousemove', this.#onRestMove);
            this.#root.addEventListener('mouseleave', this.#onRestLeave);
        } else if (heardRest && !hearsRest) {
            this.#root.removeEventListener('mousemove', this.#onRestMove);
            this.#root.removeEventListener('mouseleave', this.#onRestLeave);
            this.#dropRest();
        }
        if (taken.cellMessage !== was?.cellMessage) {
            // A message opened before goes with the question.
            if (taken.cellMessage === undefined) {
                this.#closeMessage();
                this.#cancelMessage?.();
                this.#cancelMessage = undefined;
            } else if (was?.cellMessage === undefined) {
                // The Focus may already stand on a cell with something to say: it is asked as a Focus arriving is.
                this.#scheduleMessage(this.#held.selection.focus);
            } else {
                // Another function is another judgement (a ruleset evaluated again): the cell settled on is asked
                // again, and its message goes if it has nothing more to say (ADR-0034).
                const settled = this.#settledMessage;
                if (settled !== undefined) {
                    this.#closeMessage();
                    this.#askMessage(settled.cell);
                    this.#invalidate();
                }
            }
        }
        if (taken.onRowHeightChanged === undefined) this.#endRowGesture();
        this.#lineKey = taken.lineFont?.key;
        this.#watchFonts(this.#heardFonts(taken));
        // A toggle or a move no longer heard remembers no Focus for an answer that will not come.
        const kept = this.#toggleFocus;
        if (kept !== undefined && ('moved' in kept.toggle ? taken.onColumnOrderChanged : taken.onHeaderGroupToggled) === undefined) {
            this.#toggleFocus = undefined;
        }
        // A Placeholder wears its position's heading, and is painted again with new labels.
        if (taken.rowHeadings !== was?.rowHeadings || taken.rowHeadingGaps !== was?.rowHeadingGaps) this.#placeholders = new Map();
        if (taken.summaryFigures !== was?.summaryFigures) this.#summaryChoice = undefined;
        const pointWithdrawn = taken.point.pointAt === undefined || taken.point.referenceText === undefined;
        const pointed = this.#edit;
        if (pointed !== undefined && pointWithdrawn && pointed.mode === 'point') {
            // Pointing taken away mid-edit: what it wrote stays, and the edit goes on as typing leaves it.
            this.#endPointing();
            this.#setDragging(false);
            pointed.mode = this.#modeAfterPointing(pointed);
        }
        this.#pointStateOwed = pointed !== undefined;
        if (taken.completeEditorText === undefined && was?.completeEditorText !== undefined) this.#closeCompletion();
        this.#bindPointedAt(taken.pointedAt);
        this.#find.reviewPanel();
        // A Column Panel answers for the columns it was opened on: over others it closes, as a Cancel (ADR-0856).
        const columnPanel = this.#standingColumnPanel;
        if (columnPanel !== undefined && columnPanel.on !== this.#columnPanelSubject()) this.#closePopover(true);
        this.#renewPeriods();
        this.#fitRows(source, taken);
    }

    // The wrapped columns laid out by what was just taken, and the source told how tall their rows stand (ADR-0872). Only
    // where something it answers by moved: a source asks every row again for a new fit.
    #fitRows(source: GridSource<Row>, taken: TakenOptions<Row>): void {
        const toggles = this.#options.rowToggle;
        const { rowHeightPx, cellMetrics } = taken.metrics;
        this.#cellWidths = CellWidths.of({
            font: taken.paintedFont, rowHeightPx, cellMetrics,
            line: taken.lineFont?.metrics ?? LineMetrics.known(cellMetrics, taken.measuredFont), read: this.#measuredCellFont,
        }, this.#cellWidths);
        const fitting = RowFitting.of({
            rowHeightPx, cellMetrics, widths: this.#cellWidths,
            columns: this.#options.columns,
            toggle: toggles === undefined ? undefined
                : { column: toggles.column, levelPx: this.#options.metrics.headerGroupToggleWidthPx, depthOf: row => depthOf(toggles, row), from: toggles.depth },
            cellPaint: this.#options.cellPaint, buttonPx: this.#options.metrics.menuButtonBandPx, iconPx: this.#options.metrics.cellIconRoomPx,
        }, this.#rowFitting);
        if (fitting === this.#rowFitting && (fitting === undefined || this.#rowFitToldTo === source)) return;
        this.#rowFitting = fitting;
        this.#rowFitToldTo = source;
        source.setRowFit?.(fitting);
    }

    // A source let go fits its rows to nothing: it may outlive the grid, or be shown by one whose columns do not wrap.
    #letGoOfRowFit(): void {
        const told = this.#rowFitToldTo;
        this.#rowFitToldTo = undefined;
        if (this.#rowFitting !== undefined) told?.setRowFit?.(undefined);
    }

    // The source names the Focus's row wherever its Window stands, where it can (ADR-0051's section of 2026-12-25). Told
    // before the pass asks for rows, so the state whose Window no longer holds the row names it.
    #tellHeldPosition(): void {
        const source = this.#source;
        const position = this.#held.selection.focus?.row;
        if (this.#positionTold?.position === position) return;
        this.#positionTold = { source, position };
        source.holdPosition?.(position);
    }

    // A source let go of names no row for this grid any more: it may outlive it.
    #letGoOfPosition(): void {
        const told = this.#positionTold;
        this.#positionTold = undefined;
        if (told?.position !== undefined) told.source.holdPosition?.(undefined);
    }

    // The heights the source names, kept to what a grid can scroll where they were counted from its text (ADR-0872): a
    // column dragged narrow over a very long result asks for more, and its rows then all stop at the lines there is room
    // for, each saying it is cut, rather than the grid refusing to be drawn. Heights nobody counted are refused as they
    // are (ADR-0870).
    #rowHeightsNow(): RowHeights | undefined {
        const named = this.#state.rowHeights;
        const fitting = this.#rowFitting;
        const total = this.#totalRows;
        if (named === undefined || fitting === undefined || total === 0 || this.#options.pageSize !== undefined) return named;
        const bandPx = this.#bandHeightPx;
        const held = this.#cappedHeights;
        const panels = this.#rowPanelHeightsNow();
        if (held?.named === named && held.fitting === fitting && held.total === total && held.bandPx === bandPx && held.panels === panels) return held.heights;
        const { rowHeightPx } = this.#options.metrics;
        const panelsPx = panels === undefined ? 0 : panels.runs().reduce((sum, { count = 1, heightPx }) => sum + (count * heightPx), 0);
        const roomPx = Math.max(total, ViewportGeometry.maxVariedHeightPx - bandPx - panelsPx);
        const offsets = rowOffsetsOf(named, 0, total, rowHeightPx);
        const heights = offsets === undefined || offsets.contentHeightPx <= roomPx ? named : named.atMost(fitting.heightPxWithin(roomPx / total));
        this.#cappedHeights = { named, fitting, total, bandPx, panels, heights };
        return heights;
    }

    // The heights of the Row Panels open now (ADR-0876). Their room is painted only where something fills it: a grid given
    // no `rowPanel` would show the reader a gap that says nothing.
    #rowPanelHeightsNow(): RowHeights | undefined {
        const heights = this.#state.rowPanelHeights;
        const [first] = heights === undefined || this.#rowPanels.panel !== undefined ? [] : heights.runs();
        if (first !== undefined) throw new Error(`The source has a Row Panel open under row ${first.row}, and this grid was given no rowPanel to fill it (ADR-0876).`);
        return heights;
    }

    // The order the grid's own gestures are judged under: the source's Row Sequence Version, carried past every
    // change of source, so a gesture taken under one source is never taken as under the next. Never handed to a
    // Consumer, who is handed the source's own (`#state.rowSequenceVersion`), the one its `snapshot()` says and
    // `placeSelection` and `showViewWith` take (ADR-0050, ADR-0142, ADR-0331), as the C# grid hands it. Rows handed
    // as a new array are a source of their own, which counts from 0 as any new source does.
    #sequence(): number {
        return this.#state.rowSequenceVersion + this.#sequenceOffset;
    }

    // The Row Sequence Version every value handed to a Consumer carries: an intent, the Context Menu's context, a
    // view read, the copy request and the viewport's `data-ex-sequence` (ADR-0011, ADR-0050). Never `#sequence()`.
    #handedVersion(): number {
        return this.#state.rowSequenceVersion;
    }

    readonly #onSource = (): void => {
        const previous = this.#state;
        const { window, windowStart } = previous;
        this.#state = checkedState(this.#source, previous);
        const { restored } = this.#state;
        if (restored !== undefined && restored !== this.#restoredSeen) {
            this.#restoredSeen = restored;
            this.#restoredOwed = restored;
        }
        this.#noteRowsLeft();
        this.#noteRowsForSummary(previous);
        this.#userWritesTakenIn(window, windowStart);
        this.#invalidate();
        this.#renewPeriods();
    };

    // Holds each period in the Filter to its bounds as they are today (ADR-0854): asked for again where the source's are
    // another day's, as in a view saved last month or as midnight passes. One the source answers with the same bounds is
    // not asked for twice.
    #renewPeriods(): void {
        this.#cancelDayTurn?.();
        this.#cancelDayTurn = undefined;
        const { filter } = this.#state;
        if (filter === undefined || [...Object.values(filter.columns), ...(filter.where === undefined ? [] : conditionsOf(filter.where).map(({ spec }) => spec))].every(spec => isBlank(spec.period))) {
            this.#staleFilter = undefined;
            return;
        }
        const now = new Date();
        const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
        this.#cancelDayTurn = this.#reports.clock.setTimer(() => { this.#renewPeriods(); }, Math.min(dayTurnCheckMs, Math.max(1, midnight - now.getTime())));
        const next = mapFilterSpecs(filter, (name, spec) => {
            const declared = this.#options.columns.find(({ column }) => column.name === name)?.column;
            if (isBlank(spec.period) || declared?.type !== 'date') return spec;
            const today = periodCondition(spec.period, { dateType: declared.dateType, culture: this.#options.culture, temporal: this.#options.temporal });
            return specsEqual(spec, today) ? spec : today;
        });
        if (filtersEqual(filter, next)) {
            this.#staleFilter = undefined;
        } else if (!filtersEqual(filter, this.#staleFilter)) {
            this.#staleFilter = filter;
            this.#source.setFilter(next);
            this.#invalidate();
        }
    }

    // Notes whether the rows moved under the figures (ADR-0130). Walked only while a question stands, of this source
    // and under this order; with none, nothing on screen can be wrong, and the stamp moves so that the next question
    // asks afresh. A question asked under another order or of another source goes with the Selection (ADR-0011).
    #noteRowsForSummary(previous: GridSourceState<Row>): void {
        const question = this.#summary.standing;
        if (question === undefined || question.binding !== this.#source || question.rowSequenceVersion !== this.#state.rowSequenceVersion
            || rowsMovedUnder(question.ranges, previous, this.#state)) {
            this.#summaryRowsStamp += 1;
        }
    }

    #onScroll(): void {
        // A reveal's repaint is the browser's business: meanwhile the grid stands where the reveal left the
        // scroller, and a scroll the user makes is read when the repaint yields to it (ADR-0012).
        if (this.#repaint !== undefined) return;
        // The offsets the browser holds, read on the scroll it reports, and at a press before it is reported
        // (#onRootPress): the one read this grid makes.
        const held = this.#scroller.scrollTop;
        const left = this.#scroller.scrollLeft;
        // Where the browser put an offset the grid wrote before it told the Layout Ceiling is not a scroll: the grid
        // still means the offset it wrote. Any other offset is somebody's, and stands (ADR-0053).
        if (held !== this.#landedUntoldPx) this.#landedUntoldPx = undefined;
        const top = this.#landedUntoldPx === undefined ? held : this.#scrollTopPx;
        if (top === this.#scrollTopPx && left === this.#scrollLeftPx) return;
        // The user scrolled away from a move whose cell is not painted yet: the page no longer follows it
        // (ADR-0204).
        this.#followArmed = undefined;
        // Typing that waits for its row keeps the view at its cell: a wheel still turning would leave the row unasked for,
        // and the typing with nowhere to go (ADR-0204's section of 2026-12-25).
        const focus = this.#held.selection.focus;
        if (this.#typingAwaitsRow && focus !== undefined) this.#revealTyped(focus);
        // A pointer at rest is over another cell now: the rest is waited for again from the next movement (ADR-0034).
        this.#dropRest();
        // The rows moved under a still pointer: the band would stand on a row the pointer is no longer over. It
        // goes, and the next movement brings it back. Panning sideways moves no row under it.
        if (top !== this.#scrollTopPx) this.#dropHover();
        const painted = this.#visible;
        const previousLeftPx = this.#scrollLeftPx;
        this.#scrolledFrom = this.#geometry === undefined ? undefined : { topPx: this.#scrollTopPx, geometry: this.#geometry };
        this.#scrollTopPx = top;
        this.#scrollLeftPx = left;
        const landed = this.#geometry?.sliceAt(top);
        // Either axis on its own makes a fling, and the horizontal one only while the columns are
        // virtualised: off, panning changes no cell (ADR-0004).
        const flung = (painted !== undefined && landed !== undefined && landed.start !== painted.start
            && defined(this.#geometry, 'the geometry a slice came from').isFling(painted.start, landed.start))
            || (this.#options.virtualiseColumns && this.#styles.geometry.isFling(previousLeftPx, left));
        if (flung) this.#placeholderMode = true;
        if (this.#placeholderMode) {
            // Any scrolling keeps it unsettled: the delay measures stillness.
            this.#cancelSettle?.();
            this.#cancelSettle = this.#reports.clock.setTimer(this.#onSettle, settleDelayMs);
        }
        this.#invalidate();
    }

    readonly #onSettle = (): void => {
        this.#cancelSettle = undefined;
        this.#placeholderMode = false;
        this.#invalidate();
    };

    #invalidate(): void {
        if (this.#destroyed) return;
        this.#showSettled(false);
        if (this.#passOwed) return;
        this.#passOwed = true;
        queueMicrotask(() => {
            this.#passOwed = false;
            if (!this.#destroyed) this.#pass();
        });
    }

    #pass(): void {
        this.#reconcileSelection();
        this.#resolve();
        const revealed = this.#stageReveal();
        this.#stageFollow();
        // The cell a message is settled on is asked about the row this pass paints at it, before the paint, so the
        // message that stands is never taken down and put back for a read. The Consumer's answer may throw: the rows
        // are painted all the same, and the failure is the Consumer's to hear.
        try {
            this.#followMessage();
        } finally {
            this.#paintPass(revealed);
        }
    }

    #paintPass(revealed: boolean): void {
        this.#paint();
        this.#lookForNewLayout();
        const stepped = this.#scrollOwed;
        this.#scrollOwed = false;
        if (revealed || stepped) {
            // Written in the task that painted the slice, so the offset and the rows reach the screen
            // together (ADR-0012, 2026-09-29); its scroll event then finds nothing moved. An edge band's
            // step is written so too (ADR-0008).
            this.#scroller.scrollTop = this.#scrollTopPx;
            this.#scroller.scrollLeft = this.#scrollLeftPx;
            this.#scrolledFrom = undefined;
            if (this.#ceilingPx === undefined) this.#landedUntoldPx = this.#scroller.scrollTop;
        }
        if (this.#movedOverCeiling) this.#repaint?.cancel();
        if (revealed || this.#movedOverCeiling) this.#repaintAfterReveal(this.#scrollTopPx, this.#scrollLeftPx);
        this.#movedOverCeiling = false;
        this.#focusEditor();
        this.#gateReferenceTexts();
        this.#tellHeldPosition();
        this.#raiseRangeIfUncovered();
        this.#lookForFocusRow();
        this.#raiseSelection();
        this.#referenceOutlines.tellKeys(this.#colouring(), this.#options.referenceOutlines.onReferenceKeyColoursChanged);
        if (this.#pointStateOwed) {
            this.#pointStateOwed = false;
            this.#tellPointState();
        }
        void this.#summary.settle(() => this.#summaryAnswerer, this.#options.onSelectionSummaryChanged);
        void this.#errorCount.settle(this.#options.countErrors);
        this.#lookSettled();
    }

    // Settled while nothing is owed: no pass, no fling's settle, no announcement, no reveal's repaint and
    // no page follow, and the browser has told the box and the ceiling (ADR-0220). A follow armed while the box
    // holds no row waits on the browser to grow the box, which nothing the grid does brings, so it is not owed.
    #lookSettled(): void {
        this.#showSettled(!this.#passOwed && this.#cancelSettle === undefined && this.#cancelAnnounce === undefined
            && this.#cancelBoxTold === undefined && !this.#searchBox.waiting && !this.#filterRow.waiting && this.#filterFieldOwed === undefined
            && this.#repaint === undefined && this.#cancelMessage === undefined
            && (this.#followArmed === undefined || this.#visible === undefined)
            && this.#cancelFollow === undefined
            && this.#clipboardWrites === 0 && this.#viewportReport !== undefined && this.#ceilingPx !== undefined
            && !this.#ceilingUnpainted
            && !(this.#popover?.kind === 'column' && this.#popover.panel?.fetching === true)
            && !this.#find.out && this.#errorStepping === undefined && !this.#errorCount.asking && this.#pending === undefined
            && this.#settledMessage?.awaited !== true && this.#settledHolds === 0);
    }

    #showSettled(settled: boolean): void {
        if (settled === this.#settledShown) return;
        this.#settledShown = settled;
        this.#root.toggleAttribute('data-ex-settled', settled);
    }

    // A stretched height whose parent gives it none is as tall as its content, which before any row is painted is
    // the header band alone: the exact signature (ADR-0028, "A parent with no height is named"). Heard once until a
    // real height arrives; a hidden tab reports 0 and is not this.
    #nameParentWithoutHeight(heightPx: number): void {
        if (this.#options.height !== 'stretch') return;
        const band = this.#bandHeightPx;
        if (heightPx > band + 0.5) {
            this.#namedParentWithoutHeight = false;
            return;
        }
        // Without a header the band is 0, which a hidden tab reports too: nothing tells them apart.
        if (this.#namedParentWithoutHeight || band === 0 || heightPx < band - 0.5) return;
        this.#namedParentWithoutHeight = true;
        this.#options.onParentWithoutHeight?.();
    }

    // ---- Resolving (the C# core's PrepareRender) ------------------------------------------------------

    // The header band: the header row and a tier per level of Header Groups above it (ADR-0032).
    get #bandHeightPx(): number {
        return this.#headerPx + (this.#options.showFilterRow ? this.#options.metrics.headerHeightPx : 0);
    }

    // The header's own part of the band, which its presses are read in and its cells laid out in: the Filter Row stands under
    // it, an element of its own (ADR-0853).
    get #headerPx(): number {
        return this.#options.hideHeader ? 0 : bandHeightPxOf(this.#options.headerLayout, this.#options.metrics);
    }

    // The Formula Bar's band, or nothing while it is off (ADR-0051).
    get #formulaBarPx(): number {
        return this.#options.formulaBar.shown ? this.#options.metrics.formulaBarHeightPx : 0;
    }

    // The bands above the header: the Formula Bar's, the Search Box's under it (ADR-0051, ADR-0852), and last the Group
    // Panel's (ADR-0862), where a header is dragged to with nothing between.
    get #barPx(): number {
        return this.#groupPanelTopPx + (this.#options.grouping?.shown === true ? this.#options.metrics.headerHeightPx : 0);
    }

    get #groupPanelTopPx(): number {
        return this.#formulaBarPx + (this.#options.showSearchBox || this.#options.showFilterBuilder ? this.#options.metrics.headerHeightPx : 0);
    }

    // A popover's place below those bands: its `top` is the root's padding box's, which the first of them starts
    // (ADR-0051, ADR-0040).
    #underBar(style: string): string {
        const barPx = this.#barPx;
        return barPx === 0 ? style : `${style}; margin-top: ${barPx}px`;
    }

    // The rows the header stands for in the accessibility tree, ahead of the data rows (ADR-0033).
    get #headerRowCount(): number {
        return this.#options.hideHeader ? 0 : headerRowsOf(this.#options.headerLayout) + (this.#options.showFilterRow ? 1 : 0);
    }

    #resolve(): void {
        const report = this.#viewportReport;
        const visibleWidthPx = this.#options.width === 'stretch'
            ? Math.max(0, report?.contentWidthPx ?? 0) // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0028: a stretched axis is 0 until the browser reports it, and paints nothing
            : ViewportBox.visibleWidthOf(this.#options.width, report?.gutterWidthPx ?? 0); // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0013: the gutter is 0 until the browser reports otherwise
        this.#visibleWidthPx = visibleWidthPx;
        const visibleHeightPx = this.#options.height === 'stretch'
            ? Math.max(0, report?.contentHeightPx ?? 0) // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0028: as the width
            : ViewportBox.visibleHeightOf(this.#options.height - this.#barPx, report?.gutterHeightPx ?? 0); // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0013: as the width
        // A box that shrinks until the popover has less than a row of room would leave it showing no item,
        // and still holding the keyboard: it closes as a Cancel. Only a shrink does: one opened in a box that
        // small is the Consumer's box, not a change (ADR-0040).
        const popover = this.#popover;
        if (popover !== undefined && visibleHeightPx < this.#visibleHeightPx
            && this.#popoverRoomPx(popover, visibleHeightPx) < this.#options.metrics.rowHeightPx) {
            this.#closePopover(true);
        }
        this.#visibleHeightPx = visibleHeightPx;
        const band = this.#bandHeightPx;
        const total = this.#totalRows;
        if (visibleHeightPx <= band || visibleWidthPx <= 0) {
            // A declared height this small is the Consumer's defect, said by name; a reported zero is a
            // hidden tab, and paints nothing until the next report (ADR-0013, ADR-0028).
            if (visibleHeightPx <= band && this.#options.height !== 'stretch') {
                throw new Error(`A horizontal scrollbar takes ${report?.gutterHeightPx ?? 0}px out of the ${this.#options.height - this.#barPx}px Viewport${this.#barPx === 0 ? '' : ` left under the ${this.#barPx}px of bands above the header`}, ` // oxlint-disable-line ex-grid/no-stand-in-default -- the message names the gutter, 0 until reported
                    + `leaving ${visibleHeightPx}px — not enough for the header band's own ${band}px, let alone a row. `
                    + 'Declare a Viewport tall enough to hold its own scrollbar (ADR-0013).');
            }
            this.#visible = undefined;
            this.#heldRows = [];
            this.#scrollable = undefined;
            this.#geometry = undefined;
            this.#resolveColumnGeometry(visibleWidthPx);
            return;
        }
        // The rows share the scroll content with the header band, so they get what it leaves, under the
        // ceiling less the band (ADR-0013, ADR-0053). Under a pager the arithmetic runs over the page alone: the
        // scrollbar spans the page, and the page's edge is where a drag stops (ADR-0015).
        const size = this.#options.pageSize;
        if (size !== undefined && this.#pageIndex > this.#pageCount - 1) {
            // The result shrank under the page shown: its new last page is shown from its top, as a turn shows it.
            this.#pageIndex = this.#pageCount - 1;
            this.#scrollTopPx = 0;
            this.#scrollOwed = true;
            this.#hoverRow = undefined;
            this.#dropRest();
        }
        const firstRow = size === undefined ? 0 : this.#pageIndex * size;
        const rows = {
            rowHeightPx: this.#options.metrics.rowHeightPx,
            viewportHeightPx: visibleHeightPx - band,
            totalRowCount: size === undefined ? total : Math.min(Math.max(total - firstRow, 0), size),
            scrollRoomPx: Math.max(1, (this.#ceilingPx ?? ViewportGeometry.maxScrollHeightPx) - band),
            headerBandPx: band,
            leadingPinnedCount: this.#options.pinnedRows.leading,
            trailingPinnedCount: this.#options.pinnedRows.trailing,
            // Under a pager nothing is held, as no row is pinned there (ADR-0600 section 9, ADR-0711).
            groupSpans: size === undefined ? this.#groupSpansNow() : undefined,
            rowHeights: this.#rowHeightsNow(),
            panelHeights: this.#rowPanelHeightsNow(),
        };
        const geometry = size === undefined ? new ViewportGeometry(rows) : new PageGeometry(firstRow, rows);
        const kept = this.#topKeptOverCeiling;
        this.#topKeptOverCeiling = undefined;
        this.#ceilingUnpainted = false;
        const top = this.#topRowOwed === undefined ? kept ?? this.#topKeptUnderHeights(firstRow) : { row: this.#topRowOwed, intoPx: 0 };
        this.#geometry = geometry;
        this.#geometryHeights = rows.rowHeights;
        this.#geometryPanels = rows.panelHeights;
        this.#topRowOwed = undefined;
        if (top !== undefined && top.row >= firstRow && top.row < firstRow + rows.totalRowCount) {
            const offset = Math.min(Math.max(geometry.scrollTopAt(geometry.offsetPxOf(top.row) + Math.min(top.intoPx, geometry.roomPxOf(top.row))), 0), geometry.maxScrollTopPx);
            if (offset !== this.#scrollTopPx || top.intoPx === 0) {
                this.#scrollTopPx = offset;
                this.#scrollOwed = true;
                this.#movedOverCeiling = top === kept;
            }
        }
        // Offsets from a view of other rows may lie past these rows' end. They are kept inside here, as the browser
        // keeps the ones written, from the arithmetic and never read back (ADR-0331, ADR-0021).
        const clampView = this.#viewScrollUnclamped;
        this.#viewScrollUnclamped = false;
        if (clampView) this.#scrollTopPx = Math.min(Math.max(this.#scrollTopPx, 0), geometry.maxScrollTopPx);
        this.#visible = geometry.sliceAt(this.#scrollTopPx);
        this.#heldRows = geometry.heldGroupRowsAt(this.#scrollTopPx);
        this.#observeAutoWidths();
        this.#resolveColumnGeometry(visibleWidthPx);
        if (clampView) this.#scrollLeftPx = Math.min(Math.max(this.#scrollLeftPx, 0), this.#styles.geometry.maxScrollLeftPx);
        this.#scrollable = this.#styles.geometry.scrollableSliceAt(this.#scrollLeftPx, this.#options.virtualiseColumns);
        this.#checkMergedCells();
    }

    // The row at the top edge and how far into it the edge is, where the source has named other heights, or opened or closed
    // a Row Panel, since the last pass (ADR-0870, ADR-0876): rows that grow or shrink above the Viewport move nothing in it, as another row height does not
    // (ADR-0028). None at the top of the result, where nothing is above.
    #topKeptUnderHeights(firstRow: number): TopShown | undefined {
        if (sameHeights(this.#geometryHeights, this.#rowHeightsNow()) && sameHeights(this.#geometryPanels, this.#rowPanelHeightsNow())) return undefined;
        // Another page is another set of rows, shown from where the turn put it (ADR-0015).
        if (this.#geometry instanceof PageGeometry && this.#geometry.firstRow !== firstRow) return undefined;
        return this.#topShown(this.#geometry, this.#scrollTopPx);
    }

    #topShown(was: ViewportGeometry | undefined, scrollTopPx: number): TopShown | undefined {
        if (was === undefined || scrollTopPx <= 0) return undefined;
        const offset = was.contentOffsetAt(Math.min(scrollTopPx, was.maxScrollTopPx));
        const row = was.rowAt(offset);
        return row === undefined ? undefined : { row, intoPx: offset - was.offsetPxOf(row) };
    }

    // The browser lays a box out no taller than `ceilingPx` from here on (ADR-0053). The rows in view stay in view: the
    // next pass works the offset out again from the row at the top edge.
    #hearCeiling(ceilingPx: number): void {
        const first = this.#ceilingPx === undefined;
        const placed = this.#landedUntoldPx !== undefined;
        this.#ceilingPx = ceilingPx;
        this.#landedUntoldPx = undefined;
        this.#ceilingUnpainted = true;
        this.#showSettled(false);
        if (this.#topKeptOverCeiling !== undefined) return;
        if (first) {
            // The first one told is the initial measurement: an offset somebody else scrolled to is read through the
            // geometry it gives. One the grid wrote itself was worked out without it, and is worked out again.
            if (placed) this.#topKeptOverCeiling = this.#topShown(this.#geometry, this.#scrollTopPx);
            return;
        }
        // An offset past the furthest the new ceiling lets the browser hold was cut there by the browser as it laid the
        // rows out, which is no scroll of anybody's. Its scroll event is still to come, or, where something on the page
        // read a layout first, has been heard as a scroll to that end. The grid's own offsets never reach it: a
        // compressed spacer stops a margin short of the ceiling.
        const furthest = ceilingPx + this.#bandHeightPx - this.#visibleHeightPx;
        const from = this.#scrolledFrom;
        const short = ViewportGeometry.layoutCeilingMarginPx / 2;
        if (from !== undefined && from.topPx > furthest
            && Math.abs(this.#scrollTopPx - (ceilingPx - this.#visibleHeightPx)) <= this.#bandHeightPx + short) {
            this.#topKeptOverCeiling = this.#topShown(from.geometry, from.topPx);
            return;
        }
        // Otherwise the view gives way to a scroll the grid has not heard yet. Within two pixels it is the same offset:
        // this far down the browser keeps it in single precision, in pixels of the zoom that changed.
        if (this.#scrollTopPx <= furthest && Math.abs(this.#scroller.scrollTop - this.#scrollTopPx) > 2) return;
        this.#topKeptOverCeiling = this.#topShown(this.#geometry, this.#scrollTopPx);
    }

    #groupSpansNow(): GroupSpanIndex | undefined {
        const state = this.#state;
        if (state.groupSpans === undefined) return undefined;
        if (this.#groupSpans?.state !== state) {
            this.#groupSpans = { state, index: new GroupSpanIndex(state.groupSpans, state.windowStart, state.windowStart + state.window.length) };
        }
        return this.#groupSpans.index;
    }

    get #totalRows(): number {
        return this.#state.totalCount ?? this.#state.windowStart + this.#state.window.length;
    }

    // Auto widths grow from what has been painted, every column observed so the horizontal axis stays
    // still, and only the rows newly on screen read (ADR-0016). Nothing is painted mid-fling, so nothing is
    // measured then.
    #observeAutoWidths(): void {
        const { window, windowStart, mergedCells } = this.#state;
        const sameWindow = this.#measuredWindow === window && this.#measuredWindowStart === windowStart;
        if (this.#placeholderMode && this.#measuredWindow !== undefined) return;
        const visible = this.#visible;
        const seen = sameWindow ? this.#measuredVisible : undefined;
        if (sameWindow && seen?.start === visible?.start && seen?.count === visible?.count) return;
        this.#measuredWindow = window;
        this.#measuredWindowStart = windowStart;
        this.#measuredVisible = visible;
        if (visible === undefined) return;
        const widths = [...this.#autoWidths];
        for (let index = visible.start; index < visible.start + visible.count; index++) {
            if (seen !== undefined && index >= seen.start && index < seen.start + seen.count) continue;
            const slice = index - windowStart;
            if (slice < 0 || slice >= window.length) continue;
            const row = itemAt(window, slice);
            this.#options.columns.forEach(({ column, spec, paintsValue }, c) => {
                // A Template or Action cell has no text to measure: observed, the empty string would hold the
                // column at MinWidth, below the estimate it already carries (ADR-0016, ADR-0020).
                if (!spec.width.isAuto || !paintsValue || mergedCells?.at(cellPosition(index, c)) !== undefined) return;
                const text = textFor(column, column.value(row));
                widths[c] = itemAt(widths, c).observe(this.#widths.of(this.#appearanceOf(row, column)).metrics.for(column.type).estimatePx(text) + this.#besideTextPx(row, itemAt(this.#options.columns, c)));
            });
        }
        this.#autoWidths = widths;
    }

    // The room a row's toggle takes in its column's cells (ADR-0710): kept in every one of them, as wide as a Header
    // Group's, and as much again for each level its row stands in (ADR-0860).
    #toggleRoomPx(column: string, row: Row): number {
        return this.#options.rowToggle?.column === column ? this.#options.metrics.headerGroupToggleWidthPx * (1 + depthOf(this.#options.rowToggle, row)) : 0;
    }

    // The room a cell keeps beside its text: a toggle's, a Cell Button's, a Cell Icon's and its indent's (ADR-0710, ADR-0734,
    // ADR-0771, ADR-0873).
    #besideTextPx(row: Row, resolved: ResolvedColumn<Row>): number {
        const { column } = resolved;
        return besideTextPx({
            togglePx: this.#toggleRoomPx(column.name, row), buttonPx: this.#cellButtonRoomPx(row, resolved), iconPx: this.#cellIconRoomPx(row, column),
            indentPx: this.#options.cellPaint.indentPxOf(row, column, this.#options.cellPaint.layoutOf(row, column)),
        });
    }

    // What the header of the column at `index` needs now (ADR-0016): its label and what stands beside it under the
    // grid's Header Display, and a box for the funnel while the Filter names the column, charged only to a header
    // that has no box already (ADR-0500, ADR-0502). Read from what the grid is told, never from a layout.
    #headerNeedPx(index: number): number {
        const { column, header } = itemAt(this.#options.columns, index);
        return this.#options.metrics.headerRequiredPx({
            label: header, menuButton: !this.#options.hideColumnMenu || this.#headerButtonAt({ column: column.name }) !== undefined, sortable: column.queryable !== false, display: this.#options.headerDisplay,
            filtered: this.#filteredColumns().includes(column.name),
        });
    }

    // The names of the columns whose header marks a Filter: those the Filter the grid is given holds a spec for
    // (ADR-0501), and none while the grid paints no header. It is what a header with no box for the mark is charged
    // for, so a mark that is not painted is never charged (ADR-0502).
    #filteredColumns(): readonly string[] {
        const filter = this.#state.filter;
        return filter === undefined || this.#options.hideHeader ? [] : Object.keys(filter.columns);
    }

    // The header is content an Auto column paints too: unobserved, a short one would stand with its label chopped
    // (ADR-0016). Its need is a fact of how the header is drawn, held apart from what the values taught the column
    // and replaced when that fact moves (ADR-0500): the columns or the metrics, the ▾, the display, and the names
    // the Filter holds, which widen only a header with no box for the funnel and only while it shows one (ADR-0502).
    // So the widths follow what the grid holds now, whatever order it came in, and nothing is charged twice.
    #chargeHeaders(): void {
        const filtered = JSON.stringify(this.#filteredColumns());
        const charged = this.#chargedHeaders;
        if (charged?.columns === this.#options.columns && charged.metrics === this.#options.metrics && charged.hideColumnMenu === this.#options.hideColumnMenu
            && charged.display === this.#options.headerDisplay && charged.filtered === filtered && charged.headerButton === this.#options.headerButton) {
            return;
        }
        this.#chargedHeaders = { columns: this.#options.columns, metrics: this.#options.metrics, hideColumnMenu: this.#options.hideColumnMenu, display: this.#options.headerDisplay, filtered, headerButton: this.#options.headerButton };
        this.#autoWidths = this.#options.columns.map(({ spec }, c) => {
            const width = itemAt(this.#autoWidths, c);
            return spec.width.isAuto ? width.underHeader(this.#headerNeedPx(c)) : width;
        });
    }

    // A new geometry only when something it is made of moved, so an unchanged layout keeps its instance and
    // the rows keep skipping (ADR-0003). The Auto widths it reads take their headers' charge first, here, so
    // no geometry is ever resolved from a width whose header was not counted.
    #resolveColumnGeometry(viewportWidthPx: number): void {
        this.#chargeHeaders();
        const widths = this.#options.columns.map(({ spec }, c) => spec.resolveWidthPx(itemAt(this.#autoWidths, c)));
        const geometry = this.#styles.geometry;
        const width = Math.max(1, viewportWidthPx);
        const leadPx = this.#resolveRowHeadingWidth();
        if (geometry.count === widths.length && geometry.requestedPinnedCount === this.#options.pinnedCount && geometry.requestedPinnedTrailingCount === this.#options.pinnedTrailingCount
            && geometry.viewportWidthPx === width && geometry.devicePixelRatio === this.#devicePixelRatio && this.#leadPx === leadPx
            && widths.every((px, c) => geometry.declaredWidthPxOf(c) === px)) {
            return;
        }
        this.#leadPx = leadPx;
        this.#styles = new ColumnStyles(new ColumnGeometry({
            widthsPx: widths,
            pinnedCount: this.#options.pinnedCount,
            pinnedTrailingCount: this.#options.pinnedTrailingCount,
            viewportWidthPx: width,
            leadWidthPx: leadPx,
            ...(this.#devicePixelRatio === undefined ? {} : { devicePixelRatio: this.#devicePixelRatio }),
        }));
        const style = leadPx === 0 ? undefined : `width: ${this.#styles.geometry.leadWidthPx}px`;
        if (style !== this.#rowHeadingStyle) {
            this.#rowHeadingStyle = style;
            this.#placeholders = new Map();
        }
    }

    // The Row Headings' width (ADR-0050, ADR-0028): the Consumer's number where it gave one, otherwise the wider of
    // the first and the last row's labels as the Cell Metrics estimate a cell's text and padding; none without the
    // band. Resolved with the column geometry, so a result that grows a digit widens the band. On a Device Pixel, so
    // every column edge is counted from where the band is painted, as the C# grid counts it (ADR-0090).
    #resolveRowHeadingWidth(): number {
        if (this.#options.rowHeadings === undefined) return 0;
        if (this.#options.rowHeadingWidth !== undefined) return ColumnGeometry.onDevicePixel(this.#options.rowHeadingWidth, this.#devicePixelRatio);
        const asText = this.#options.metrics.cellMetrics.for('text');
        const width = Math.max(asText.estimatePx(this.#headingAt(0)), asText.estimatePx(this.#headingAt(Math.max(0, this.#totalRows - 1))));
        return ColumnGeometry.onDevicePixel(width, this.#devicePixelRatio);
    }

    #raiseRangeIfUncovered(): void {
        // Mid-fling the range is passing through; settling raises the one landed on (ADR-0004).
        const range = this.#visible;
        if (this.#placeholderMode) return;
        const { window, windowStart } = this.#state;
        // With a margin, the Window must hold the rows either side of those on screen too, or they are asked for now,
        // while those on screen may still be held. The request names the rows on screen all the same (ADR-0183).
        const needed = range === undefined ? undefined : this.#withMargin(range);
        if (range === undefined || needed === undefined || (needed.start >= windowStart && needed.start + needed.count <= windowStart + window.length)) {
            this.#lastRaised = undefined;
            return;
        }
        // Asked once, and not again until the Window moved: where it sits counts, never which instance it
        // is, or a source answering with rows that still miss would be asked forever (ADR-0001).
        const last = this.#lastRaised;
        if (last !== undefined && last.range.start === range.start && last.range.count === range.count
            && last.windowStart === windowStart && last.windowCount === window.length) {
            return;
        }
        const raised = { range, windowStart, windowCount: window.length, answered: false };
        this.#lastRaised = raised;
        // A source whose fetch fails says so through its own rejection, which reaches the page unheard as
        // any unhandled error does: nothing here makes it go away (ADR-0025), a `finally` included.
        void Promise.resolve(this.#source.needRange(rowRange(range.start, range.count))).finally(() => {
            raised.answered = true;
            this.#lookForFocusRow();
        });
    }

    // The rows on screen and the Range Request Margin either side, clamped into the total (ADR-0183): what the Window
    // must hold for no request to be made. Never short of the rows on screen, whatever the total says: a Window that
    // does not hold them is uncovered at any margin.
    #withMargin(onScreen: RowRange): RowRange {
        const margin = this.#options.rangeRequestMargin;
        if (margin === 0) return onScreen;
        const end = onScreen.start + onScreen.count;
        const start = Math.max(0, onScreen.start - margin);
        // A total not known yet bounds nothing: the margin reaches past the Window's end however far it ends.
        const total = this.#state.totalCount;
        const last = total === undefined ? end + margin : Math.max(end, Math.min(total, end + margin));
        return rowRange(start, last - start);
    }

    // ---- The Selection, the keys and the press (ADR-0011, ADR-0012, ADR-0052) ----------------------------

    get #extent(): GridExtent {
        const { mergedCells } = this.#state;
        const extent = { rowCount: this.#totalRows, columnCount: this.#options.columns.length };
        return mergedCells === undefined || mergedCells.isEmpty ? extent : { ...extent, mergedCells };
    }

    // The cells the cell at `at` takes: its own, or those of the Merged Cell it is part of (ADR-0877).
    #spanOf(at: CellPosition): SelectionRange {
        return this.#state.mergedCells?.at(at) ?? selectionRange(at.row, at.column, 1, 1);
    }

    // A merge that reaches past the rows or the columns names cells that are not there, and is refused by name (ADR-0877).
    #checkMergedCells(): void {
        const { mergedCells } = this.#state;
        const rows = this.#totalRows;
        const columns = this.#options.columns.length;
        const checked = this.#mergedChecked;
        if (mergedCells === undefined || (checked?.mergedCells === mergedCells && checked.rows === rows && checked.columns === columns)) return;
        const past = mergedCells.ranges.find(range => bottomRow(range) >= rows || rightColumn(range) >= columns);
        if (past !== undefined) {
            throw new RangeError(`The merged range at (${past.topRow}, ${past.leftColumn}), ${past.rowCount} × ${past.columnCount}, reaches outside the grid (${rows} rows × ${columns} columns) (ADR-0877).`);
        }
        this.#mergedChecked = { mergedCells, rows, columns };
    }

    // Drops the Selection when the positions it is written in stop meaning what they meant (ADR-0011): the
    // Row Sequence Version for the rows, which moves on with another source too, and the columns by name,
    // in order, never the array's identity, which a Framework Adapter hands afresh on every render.
    #reconcileSelection(): void {
        const left = this.#reconciledState;
        this.#reconciledState = this.#state;
        const version = this.#sequence();
        const names = this.#options.columns.map(({ column }) => column.name);
        const columnsMoved = !sameItems(names, this.#columnNames);
        const was = this.#held.selection;
        // A toggle's Focus is let go once anything else has placed or dropped the Focus, or the source is another.
        let toggled = this.#toggleFocus;
        if (toggled !== undefined && (toggled.selection !== was || toggled.source !== this.#source)) {
            toggled = undefined;
            this.#toggleFocus = undefined;
        }
        this.#held = columnsMoved ? HeldSelection.empty(version) : this.#held.under(version);
        if (columnsMoved && toggled !== undefined) {
            // The first columns push after a toggle answers it, whatever it shows: only the Focus it remembered comes
            // back, by name, never the Selection (ADR-0011, ADR-0400 section 9).
            this.#toggleFocus = undefined;
            const kept = this.#focusAfterToggle(toggled, names);
            if (kept !== undefined) {
                this.#held = HeldSelection.of(version, Selection.empty.click(kept, this.#extent));
                this.#reveal(kept);
            }
        }
        if (!columnsMoved) this.#keepToggledRow(version);
        // A view handed ahead is taken with the version it names, so the Selection and the version arrive together
        // and nothing between them meets an empty one (ADR-0331). One that does not fit the rows shown is not.
        const ahead = this.#viewAhead;
        if (ahead !== undefined && ahead.version === this.#handedVersion()) {
            this.#viewAhead = undefined;
            this.#takeRowSet(ahead.set ?? ++this.#rowSetsGiven, left);
            const extent = this.#extent;
            const fits = (range: SelectionRange): boolean => bottomRow(range) < extent.rowCount && range.leftColumn + range.columnCount <= extent.columnCount;
            // Rows never shown with no place given are left with nothing selected, as a new version leaves them.
            const shown = ahead.selection;
            if (!columnsMoved && shown !== undefined) {
                if (shown instanceof Selection) {
                    if (shown.ranges.every(fits)) this.#held = HeldSelection.of(version, shown);
                } else if (fits(shown.range)) {
                    this.#held = HeldSelection.of(version, Selection.empty.place(shown.range, shown.focus, extent));
                    // A place handed with the rows is gone to, as a placement among the rows shown reveals its Focus.
                    this.#reveal(shown.focus);
                }
            }
            // The offsets come back either way: the browser keeps them inside the rows shown.
            this.#scrollTopPx = ahead.topPx;
            this.#scrollLeftPx = ahead.leftPx;
            this.#scrollOwed = true;
            this.#viewScrollUnclamped = true;
        }
        const placed = this.#rowsPlaced;
        if (placed !== undefined && this.#rowsArrived(placed)) {
            this.#rowsPlaced = undefined;
            if (!columnsMoved) this.#placeRows(placed, was);
        }
        this.#showRestored(was);
        // Cells merged or unmerged under a Selection that stands: its ranges hold whole merges again (ADR-0877).
        const { mergedCells } = this.#state;
        if (mergedCells !== this.#mergedReconciled || ahead !== undefined) {
            this.#mergedReconciled = mergedCells;
            this.#held = this.#held.with(this.#held.selection.refitted(this.#extent));
        }
        if (!was.isEmpty && this.#held.selection.isEmpty) {
            const interactive = this.#interactive;
            this.#droppedAim = {
                focus: columnsMoved ? undefined : was.focus,
                reason: this.#source === this.#heldSource ? 'orderMoved' : 'sourceChanged',
                chosenAction: !columnsMoved && interactive !== undefined && was.focus !== undefined && sameCell(interactive.cell, was.focus)
                    ? interactive.action : undefined,
                told: false,
            };
            this.#drops += 1;
            this.#lastDrop = this.#droppedAim;
        }
        this.#heldSource = this.#source;
        this.#columnNames = names;
        // The Context Menu's commands act on the Selection it was opened over; an order, columns or a source
        // that moved took that Selection, and the menu goes with it, as a Cancel (ADR-0011, ADR-0036). A
        // column's menu follows its column wherever it moved, and goes with it, or with the ▾ when the column
        // menu is hidden.
        // The find panel stands through both: a step's answer is judged against the order it was asked under.
        const popover = this.#popover;
        // So does a Consumer's popover: what it acts on is the Consumer's to judge (ADR-0050, item 16). The grid's own Row
        // height form names its row by position, and goes with the order it was opened under (ADR-0871).
        if (popover?.kind === 'consumer' && popover.against !== undefined && !this.#stillUnder(popover.against)) this.#closePopover(true);
        if (popover !== undefined && popover.kind !== 'find' && popover.kind !== 'consumer' && (popover.kind === 'context'
            ? columnsMoved || popover.version !== version || popover.source !== this.#source
            : !names.includes(popover.column) || this.#options.hideColumnMenu)) {
            this.#closePopover(true);
        }
        this.#reconcileEdit();
        // The Copied Range is written in the same coordinates and dropped on the same triggers; it also goes
        // when a copied cell the Window holds comes to read otherwise (ADR-0170).
        const copied = this.#copied;
        if (copied !== undefined && (copied.version !== version || !sameItems(copied.columnNames, names)
            || !copied.holds(this.#options.columns, this.#state.window, this.#state.windowStart))) {
            this.#copied = undefined;
        }
    }

    // Where a toggle's Focus stands in the columns that answered it (ADR-0011, ADR-0400 section 9): in its column by
    // name, or the group's first member, on its row by Row Key, or by position while the order it was taken in holds.
    #focusAfterToggle(toggled: ToggleFocus, names: readonly string[]): CellPosition | undefined {
        const { toggle } = toggled;
        // A moved column is found by its name, wherever the order the Consumer pushed put it (ADR-0581).
        const found = 'moved' in toggle ? names.indexOf(toggle.moved) : this.#options.headerLayout.focusColumnAfter(toggle, names);
        const column = found === -1 ? undefined : found;
        if (column === undefined) return undefined;
        // A row the Window did not hold when the toggle was taken has no key, and one whose key the Window no longer
        // holds is not found by it: either is still its position while the order it was taken in holds.
        const byKey = toggled.key === undefined ? undefined : this.#positionOfKey(toggled.key, toggled.row);
        const row = byKey !== undefined ? byKey : this.#sequence() === toggled.sequence ? toggled.row : undefined;
        return row === undefined || row >= this.#totalRows ? undefined : cellPosition(row, column);
    }

    // The Focus a row's toggle keeps through the rows that answer it (ADR-0710, ADR-0011). The rows below a toggled row
    // come and go; the row itself stays, found by its Row Key, or by its position where the source has none. Rows that
    // move for another reason first drop the Selection as they always do, and the Focus comes back with the answer, so
    // what is left does not depend on which came first.
    #keepToggledRow(version: number): void {
        const toggled = this.#rowToggleFocus;
        const held = this.#held.selection;
        if (toggled === undefined) return;
        const stands = held === toggled.selection;
        // Another gesture has placed the Focus since, or the source is another.
        if ((!stands && !held.isEmpty) || toggled.source !== this.#source) {
            this.#rowToggleFocus = undefined;
            return;
        }
        const column = this.#options.columns.findIndex(each => each.column.name === toggled.column);
        const at = toggled.key === undefined ? toggled.row : this.#positionOfKey(toggled.key, toggled.row);
        const found = at === undefined ? undefined : this.#rowAt(at);
        if (column === -1 || at === undefined || found === undefined || this.#options.rowToggle?.isOpen(found.row) !== toggled.open) {
            this.#rowToggleFocus = { ...toggled, selection: held };
            return;
        }
        // Answered: whatever moves the rows next is another matter, and drops the Selection as ever.
        this.#rowToggleFocus = undefined;
        // Pressed where it was held under the header, its rows scrolled past: closed, it stands where the page has left
        // it, so the page goes to it (ADR-0711).
        if (toggled.held) {
            this.#reveal(cellPosition(at, column));
        }
        if (stands && !held.isEmpty) return;
        this.#held = HeldSelection.of(version, Selection.empty.click(cellPosition(at, column), this.#extent));
    }

    // A Header Group's toggle pressed, or its key typed, in its turn (ADR-0400 sections 1 and 5): the opposite of what
    // the group shows now is notified, and the Focus remembered for the push that answers it. Nothing on screen changes.
    #toggleGroup(group: HeaderGroup): void {
        const heard = defined(this.#options.onHeaderGroupToggled, 'the toggle\'s onHeaderGroupToggled');
        this.#reconcileSelection();
        const { focus } = this.#held.selection;
        const toggle = group.toggled(focus === undefined ? undefined : itemAt(this.#options.columns, focus.column).column.name);
        this.#keepFocusFor(toggle);
        heard(toggle);
    }

    // The Focus a toggle or a move remembers for the columns push that answers it: the Focus's row, by its key where the
    // source keys its rows; none where there is no Focus. The Selection must be reconciled first.
    #keepFocusFor(toggle: ToggleFocus['toggle']): void {
        const selection = this.#held.selection;
        const { focus } = selection;
        if (focus === undefined) {
            this.#toggleFocus = undefined;
            return;
        }
        const rowKey = this.#source.rowKey;
        const held = this.#rowAt(focus.row);
        this.#toggleFocus = {
            toggle, selection, source: this.#source, sequence: this.#sequence(), row: focus.row,
            key: rowKey === undefined || held === undefined ? undefined : keyOf(rowKey, held.row, 'The row a toggle kept the Focus on'),
        };
    }

    // Takes a gesture's Selection; whether it changed anything.
    #apply(next: Selection): boolean {
        // A gesture's own Selection is what the next key is aimed at.
        this.#droppedAim = undefined;
        this.#typingRefused = false;
        if (next.equals(this.#held.selection)) return false;
        this.#held = this.#held.with(next);
        return true;
    }

    // The Consumer hears the Selection the pass painted, once however many gestures made it, and the live
    // region is armed for it (ADR-0033).
    #raiseSelection(): void {
        const selection = this.#held.selection;
        if (selection === this.#raised) return;
        const before = this.#raised.focus;
        this.#raised = selection;
        const { focus } = selection;
        if (before === undefined ? focus !== undefined : focus === undefined || !sameCell(before, focus)) this.#scheduleMessage(focus);
        this.#scheduleAnnouncement(selection);
        this.#options.onSelectionChanged?.(selection);
    }

    // Only when the ranges moved: a Focus move announces nothing, aria-activedescendant moved with it. A
    // 1×1 or empty Selection is not announced, and a sentence describing the one it replaced is emptied,
    // silently (A11Y-10). The rest is said once the Selection has stood still for the settle delay.
    #scheduleAnnouncement(selection: Selection): void {
        const { ranges } = selection;
        if (sameRanges(ranges, this.#announcedRanges)) return;
        if (ranges.length === 0 || selection.isOneCell) {
            this.#announcedRanges = ranges;
            this.#cancelAnnounce?.();
            this.#cancelAnnounce = undefined;
            if (this.#describesSelection) this.#say('');
            return;
        }
        this.#cancelAnnounce?.();
        this.#cancelAnnounce = this.#reports.clock.setTimer(this.#onAnnounceSettled, settleDelayMs);
    }

    readonly #onAnnounceSettled = (): void => {
        this.#cancelAnnounce = undefined;
        if (this.#destroyed) return;
        const selection = this.#held.selection;
        if (!sameRanges(selection.ranges, this.#announcedRanges)) {
            this.#announcedRanges = selection.ranges;
            this.#say(this.#describe(selection));
            this.#describesSelection = true;
        }
        this.#lookSettled();
    };

    #say(sentence: string): void {
        this.#describesSelection = false;
        this.#describesMode = false;
        this.#announce.textContent = sentence;
    }

    // ---- Undo and redo through the Consumer's history (ADR-0790) -------------------------------------------

    // Everything `write` writes is one step of the history, where it has a way to say so. What a Consumer's own history
    // does with it is its own; that the handler ran is not.
    #asOneStep<T>(write: () => T): T {
        const history = this.#options.history;
        if (history?.asOneStep === undefined) return write();
        let ran: { readonly answer: T } | undefined;
        history.asOneStep(() => {
            if (ran !== undefined) throw new Error('The grid\'s history ran a write twice: asOneStep runs it once (ADR-0790).');
            const answer = write();
            ran = { answer };
            return answer;
        });
        // Read back through a function: the assignment above is inside one, which the type does not follow.
        const read = (): { readonly answer: T } | undefined => ran;
        const written = read();
        if (written === undefined) throw new Error('The grid\'s history did not run a write it was handed: asOneStep runs it before it answers (ADR-0790).');
        return written.answer;
    }

    // Ctrl+Z or Ctrl+Y asked of the history. One answered later is waited for in the Input Order, as a declared key's
    // answer is: the inputs made meanwhile land where they would had it come at once.
    #step(history: GridHistory, direction: GridStepDirection): void {
        // What a live source gathered is on screen first, as before a commit (ADR-0142 D5): a cell a step is refused over is
        // one the user can see.
        this.#source.publishGathered?.();
        const can: unknown = direction === 'undo' ? history.canUndo : history.canRedo;
        if (typeof can !== 'boolean') {
            throw new TypeError(`The grid's history answered ${String(can)} for ${direction === 'undo' ? 'canUndo' : 'canRedo'}: it is true or false (ADR-0790).`);
        }
        if (!can) {
            this.#sayOver(this.#labelOf(historyLabelIds[direction].nothing));
            return;
        }
        const seen = this.#restoredSeen;
        const answer = direction === 'undo' ? history.undo() : history.redo();
        if (isThenable(answer)) {
            void this.#placeWork(async () => {
                this.#stepped(direction, await answer, seen);
                await this.#stepShown(seen);
            }, undefined, undefined);
            return;
        }
        this.#stepped(direction, answer, seen);
        const shown = this.#stepShown(seen);
        if (shown !== undefined) void this.#placeWork(() => shown, undefined, undefined);
    }

    // A step may bring the Focus to a row the Window does not hold yet, and what is typed next is typed into it: an edit
    // cannot start before the row is there (ADR-0012), so the step is out until it is, or until nothing brings it any more.
    #stepShown(seen: GridRestored<Row> | undefined): Promise<void> | undefined {
        const { window, totalCount } = this.#state;
        return this.#destroyed || this.#restoredSeen === seen || window.length === totalCount ? undefined : this.#focusRowAnswered();
    }

    // Kept once the Focus's row is in hand, or once nothing brings it any more. One input waits at a time: those after it
    // are held behind it.
    #focusRowAnswered(): Promise<void> {
        if (this.#focusRowAwaited !== undefined) throw new Error('Internal: one input waits for the Focus\'s row at a time.');
        return new Promise(resolve => {
            this.#focusRowAwaited = resolve;
            this.#invalidate();
        });
    }

    // Looked at once each pass has asked for the rows it shows, and once what it asked is answered.
    #lookForFocusRow(): void {
        const awaited = this.#focusRowAwaited;
        if (awaited === undefined || this.#focusRowComing()) return;
        this.#focusRowAwaited = undefined;
        awaited();
    }

    // Whether the Focus's row is still to come: a pass or a fling's settle has yet to ask for it, or it was asked for and
    // the source has neither answered nor said that it is done loading.
    #focusRowComing(): boolean {
        const { focus } = this.#held.selection;
        if (this.#destroyed || focus === undefined || this.#rowInHand(focus) !== undefined) return false;
        if (this.#passOwed || this.#placeholderMode) return true;
        const raised = this.#lastRaised;
        return raised !== undefined && focus.row >= raised.range.start && focus.row < raised.range.start + raised.range.count
            && (!raised.answered || this.#state.loading);
    }

    // What became of a step. One that the source has said more of, by the cells it put back, is said by those.
    #stepped(direction: GridStepDirection, outcome: GridStepOutcome | void, seen: GridRestored<Row> | undefined): void {
        if (this.#destroyed) return;
        const ids = historyLabelIds[direction];
        if (typeof outcome !== 'object' || outcome.kind === 'done') {
            if (this.#restoredSeen === seen) this.#sayOver(this.#labelOf(ids.done));
            return;
        }
        if (outcome.kind === 'nothing') {
            this.#sayOver(this.#labelOf(ids.nothing));
            return;
        }
        const { row, column, message } = outcome;
        const { window, windowStart } = this.#state;
        const at = window.indexOf(row as Row); // oxlint-disable-line typescript/no-unsafe-type-assertion -- looked for among the rows, not read as one
        const named = column === undefined ? undefined : this.#options.columns.find(each => each.column.name === column);
        this.#sayOver(message ?? (named === undefined ? this.#labelOf(ids.refused)
            : filledWords(this.#labelOf(at < 0 ? ids.refusedColumn : ids.refusedCell), { column: headerOf(named), row: String(windowStart + at + 1) })));
        this.#options.onRefused?.({ kind: 'history', reason: 'stepRefused', direction, row: at < 0 ? undefined : window[at], column, message });
    }

    // Shows what a step put back (ADR-0790 section 3), whoever asked for it: its cells selected, the first of them brought
    // into view, and the step said. An edit open keeps the Selection where it is, and the step is said over it.
    #showRestored(was: Selection): void {
        const restored = this.#restoredOwed;
        if (restored === undefined) return;
        this.#restoredOwed = undefined;
        const { window, windowStart } = this.#state;
        const { ranges, hidden } = restored.cells === undefined
            ? restoredCells(restored.rows, this.#options.columns.map(({ column, editable }) => ({ value: column.value, editable })), this.#rowsHeld(window), windowStart)
            : placedCells(restored.cells, this.#options.columns.map(({ column }) => column.name));
        const first = ranges[0];
        if (first !== undefined && this.#edit === undefined) {
            const target = cellPosition(first.topRow, first.leftColumn);
            const placed = Selection.empty.placeRanges(ranges, target, this.#extent);
            // As a Consumer's placement does: a drag's next move does not reshape the place from the old anchor, and the
            // Context Menu's commands were opened over other cells. The find panel stands.
            this.#setDragging(false);
            this.#interactive = undefined;
            if (this.#popover?.kind === 'context') this.#closePopover(true);
            this.#apply(placed);
            // Brought into view though the Selection is the one that stood: the user may have scrolled away from it.
            this.#reveal(target);
        }
        const { wentFrom } = restored;
        // Rows that went leave nothing to select, and the keyboard is not left nowhere: the row in their place has it (ADR-0858).
        if (first === undefined && wentFrom !== undefined && this.#edit === undefined && this.#totalRows > 0 && this.#options.columns.length > 0) {
            const column = was.focus === undefined ? 0 : Math.min(was.focus.column, this.#options.columns.length - 1);
            this.#focusAt(cellPosition(Math.min(wentFrom, this.#totalRows - 1), column));
        }
        const ids = historyLabelIds[restored.direction];
        const count = ranges.reduce((cells, range) => cells + rangeCellCount(range), 0);
        this.#sayOver(filledWords(this.#labelOf(count === 0 ? hidden ? ids.hidden : ids.done : hidden ? ids.partHidden : ids.cells), { count: String(count) }));
    }

    // The Window as the source holds it: a tree's parent is painted with the figures of the rows under it (ADR-0861), and a
    // step puts back the row held.
    #rowsHeld(window: readonly Row[]): readonly Row[] {
        const source = this.#source;
        return isInMemory(source) && source.tree !== undefined ? window.map(row => source.ownRowOf(row)) : window;
    }

    // The extent in one sentence, naming the corners by index (ADR-0033), as the C# core words it.
    #describe(selection: Selection): string {
        const { ranges } = selection;
        if (ranges.length === 0) return '';
        if (ranges.length > 1) return `${selection.cellCount} cells in ${ranges.length} ranges selected`;
        const range = itemAt(ranges, 0);
        const left = itemAt(this.#options.columns, range.leftColumn).header;
        const right = itemAt(this.#options.columns, range.leftColumn + range.columnCount - 1).header;
        return `${range.rowCount} rows by ${range.columnCount} columns selected, `
            + `${left} ${range.topRow + 1} to ${right} ${range.topRow + range.rowCount}`;
    }

    readonly #onKeyDown = (event: KeyboardEvent): void => {
        // The keyboard came by a key, which the root's ring says from here on (KB-12, ADR-0080).
        this.#keyboardByPress = false;
        // Mid-composition an IME owns Enter, Escape and the arrows; one it takes in the Keyboard Field is told
        // until its keyup (ADR-0080). A modifier's own keydown is no key.
        if (isImeKey(event)) {
            if (event.target === this.#keyField) this.#imeKeyTold = true;
            return;
        }
        const press: KeyPress = {
            key: event.key, ctrl: event.ctrlKey, shift: event.shiftKey, alt: event.altKey, meta: event.metaKey,
            metaIsPrimary: this.#metaIsPrimary,
        };
        if (modifierKeys.has(event.key)) {
            // The Alt key alone is the one modifier a Consumer may declare (ADR-0100), heard where the grid holds the
            // keyboard: its root, its Keyboard Field, or an editor surface.
            const edit = this.#edit;
            const held = this.#onGridElement(event.target) || event.target === this.#keyField
                || (edit !== undefined && (this.#inEditor(edit, event.target) || event.target === this.#bar.text));
            if (event.key === 'Alt' && held) this.#raiseDeclaredKey(event, press);
            return;
        }
        // The page's text selection is never the grid's to copy (CP-10): a key on the root drops it before the
        // browser runs the command it is the default of, so Ctrl+C fires its copy event on the root. It leaves a caret
        // in the element that holds the keyboard, since Firefox aims the copy and the paste of a page with no
        // selection at the body, and the grid heard neither. Not from the Keyboard Field (ADR-0080), whose caret is
        // the document's selection then, and which an IME needs.
        if (this.#onGridElement(event.target) && isA(event.target, 'Node')) {
            this.#root.ownerDocument.getSelection()?.collapse(event.target, 0);
        }
        const popover = this.#popover;
        const onGrid = this.#onGridElement(event.target) || event.target === this.#keyField;
        const inPopover = popover !== undefined && isA(event.target, 'Node') && popover.element.contains(event.target);
        const escape = event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.metaKey;
        // A held Escape is one press (ADR-0012, refined with ADR-0070): the press peels its one layer, and the
        // repeats dismiss nothing more, nor end the release of Tab the press made. Otherwise a held key closed a
        // popover and then cancelled the edit under it, or released Tab and raised onLeave again and again (DC-62).
        // Only a press the grid answered: one it left to the page, a control or a chord keeps its repeats too, and a
        // control of the Consumer's in a cell keeps its own whatever brought the keyboard back to it.
        const inCell = isA(event.target, 'Element') && event.target !== this.#keyField && this.#viewport.contains(event.target);
        if (!event.repeat) this.#escapeAnswered = false;
        else if (event.key === 'Escape' && this.#escapeAnswered && !inCell) {
            this.#taken(event);
            return;
        }
        // A grip drag is the innermost layer Escape peels: the Reference goes back, and the edit stays (ADR-0480, section 6).
        if (escape && !event.repeat && this.#gripDrag !== undefined && this.#cancelGripDrag()) {
            this.#taken(event);
            return;
        }
        // A stage of choosing a Reference is peeled next: the edit's text and caret go back, and the edit goes on (Q21).
        if (escape && !event.repeat && this.#edit?.dialog?.stage !== undefined) {
            this.#leaveReferenceStage(false);
            this.#escapeAnswered = true;
            this.#taken(event);
            return;
        }
        // A Fill by touch is peeled next: it ends, and nothing is written (ADR-0045 Q27).
        if (escape && !event.repeat && this.#touchFill !== undefined) {
            this.#setDragging(false);
            this.#cancelTouchFill();
            this.#escapeAnswered = true;
            this.#taken(event);
            return;
        }
        // A column handle standing is peeled next: it goes, and a drag of it applies nothing (ADR-0700 section 10).
        if (escape && !event.repeat && this.#columnHandle !== undefined) {
            this.#endColumnGesture();
            this.#dropColumnHandle();
            this.#escapeAnswered = true;
            this.#invalidate();
            this.#taken(event);
            return;
        }
        // Escape peels a popover before anything else, from inside it or from the grid (ADR-0012's layering,
        // ADR-0039); the keyboard comes back to the grid.
        if (popover !== undefined && escape && (onGrid || inPopover) && !innerPopupOpen(popover)) {
            this.#taken(event);
            this.#closePopover(true);
            return;
        }
        const edit = this.#edit;
        // The Formula Bar's text is the editor's second surface, and its keys are the editor's (ADR-0051).
        if (edit !== undefined && (this.#inEditor(edit, event.target) || event.target === this.#bar.text)) {
            if (this.#raiseDeclaredKey(event, press)) return;
            this.#onEditorKey(event, press, edit);
            return;
        }
        // The bar's text with no edit open reads a cell that does not edit: Escape, Enter and Tab hand the keyboard
        // back to the grid, since the field is no tab stop to leave by (ADR-0051, ADR-0020).
        if (edit === undefined && event.target === this.#bar.text
            && (event.key === 'Escape' || event.key === 'Enter' || event.key === 'Tab')) {
            this.#taken(event);
            this.#takeKeyboard();
            return;
        }
        // A key the IME did not take, typed while the editor a composition opened still waits for the keyboard
        // in the Keyboard Field: the key it took before has been told whole, so the editor takes the keyboard
        // now, and the key is the editor's, its character typed where DOM focus now is (ADR-0080).
        if (edit !== undefined && event.target === this.#keyField) {
            // A declared key is the Consumer's to answer while the edit stays as it is, waiting for the keyboard too.
            if (this.#raiseDeclaredKey(event, press)) return;
            this.#imeKeyTold = false;
            this.#editorFocusOwed = true;
            this.#focusEditor();
            this.#onEditorKey(event, press, edit);
            return;
        }
        // Ctrl+F and Ctrl+H on the grid, or anywhere in a popover of its own, its fields included: the find panel
        // takes the popover's place, and the browser's own find, which sees only the painted rows, stays shut. Taken
        // on every grid, and refused where nothing can search (ADR-0055, ADR-0332 §2).
        if (onGrid || inPopover || event.target === this.#searchBox.field || event.target === this.#builderBand.button || this.#filterRow.owns(event.target)) {
            const { kind } = resolveKey(press);
            if (kind === 'find' || kind === 'replace') {
                this.#taken(event);
                // A Consumer's popover holds work of the Consumer's, as Format Cells holds a draft: the find panel does
                // not take its place, and the browser's find stays shut too.
                if (!(inPopover && popover.kind === 'consumer')) this.#find.open(kind === 'replace');
                return;
            }
        }
        // Escape from a control inside a cell, a Template Column's own, is the way out of that cell and not of
        // the grid (ADR-0020): the keyboard comes back to the grid, and an Interactive cell the pointer walked
        // away from ends too. Not from a control of a grid nested in a cell, whose own Escape it is. A held
        // Escape's repeats are the control's: the press brought the keyboard back, and they bring nothing more.
        const target = event.target;
        if (!event.repeat && isA(target, 'Element') && target !== this.#keyField && this.#viewport.contains(target)
            && target.closest('.ex-grid') === this.#root && resolveKey(press).kind === 'leave') {
            this.#taken(event);
            const panel = this.#rowPanels.holding(target);
            if (panel === undefined) {
                this.#interactive = undefined;
                this.#takeKeyboard();
            } else {
                this.#leaveRowPanel(panel);
            }
            return;
        }
        // Shift+F6 in a Row Panel comes back to the grid whose panel it is, from a grid inside it too (ADR-0876 section 6).
        if (isA(target, 'Element') && rowPanelKeyOf(press) === 'leave') {
            const panel = this.#rowPanels.holding(target);
            if (panel !== undefined) {
                this.#taken(event);
                this.#leaveRowPanel(panel);
                return;
            }
        }
        // A key typed in a control inside the root is that control's: only the root and this grid's own
        // Keyboard Field are the grid's (ADR-0010, ADR-0080).
        if (!this.#onGridElement(target) && target !== this.#keyField) return;
        // A key on the grid while a menu's Chrome contents still owe the opening focus, a round trip away on a
        // circuit, is the menu's, answered against the place it keeps as a key on an item is (ADR-0410 section 5).
        if (popover !== undefined && (popover.kind === 'column' || popover.kind === 'context')
            && popover.items.keyOnGrid(event.key, event.shiftKey, event.ctrlKey || event.altKey || event.metaKey)) {
            this.#taken(event);
            return;
        }
        // A released Tab is the browser's, and any other key ends the release (ADR-0012).
        if (this.#tabReleased) {
            this.#tabReleased = false;
            const canonical = canonicalKey(press);
            if (canonical === 'Tab' || canonical === 'Shift+Tab') return;
        }
        // A held Space engages once (ADR-0037): it fires a single action, and its repeats would fire it again on
        // the same row for as long as it is held. They are taken, so the page does not scroll by them either,
        // and dropped. Shift+Space and Ctrl+Space name whole regions, and repeat harmlessly.
        if (event.repeat && canonicalKey(press) === ' ') {
            this.#taken(event);
            return;
        }
        const action = resolveKey(press);
        // Inside a cell with several actions the keyboard never left the root (ADR-0037): the arrows, Home and
        // End choose within it, clamped at both ends, never leaving it by overshoot; Space and Escape are
        // answered below; every other key leaves the cell first and keeps the meaning it has everywhere else,
        // Enter and Tab included, which is why nothing ever fires on them (ADR-0020).
        this.#reconcileSelection();
        const choice = this.#interactiveChoice();
        if (choice !== undefined) {
            const chosen = this.#choiceAfter(choice, action);
            if (chosen !== undefined) {
                this.#taken(event);
                this.#interactive = { cell: choice.cell, action: chosen };
                return;
            }
            if (action.kind !== 'engage' && action.kind !== 'leave') {
                this.#interactive = undefined;
                this.#invalidate();
            }
        }
        // A declared key is the Consumer's, and resolves to nothing of the core's (ADR-0050, item 14): raised, and
        // it moves nothing.
        if (action.kind === 'none' && this.#raiseDeclaredKey(event, press)) return;
        // Space engages with the Focus cell's content (ADR-0020, ADR-0037). Aimed with a Selection an order move
        // or a replaced source has dropped since, it engages nothing, never the Focus in force the user did not
        // aim at, and an action it was aimed at is refused (ADR-0142). With nothing selected it is a first key
        // like any other, and only places the Focus (ADR-0012): it never fires or enters a cell the user has not
        // seen focused.
        if (action.kind === 'engage') {
            const dropped = this.#droppedAim;
            if (dropped !== undefined) {
                this.#taken(event);
                this.#refuseDroppedSpace(dropped);
                return;
            }
            if (!this.#held.selection.isEmpty) {
                this.#taken(event);
                this.#engage();
                return;
            }
        }
        // F2 and a character the key table does not name open the Cell Editor on a cell that edits (ADR-0010):
        // the character typed onto it is not lost, since the editor opens holding it; Caret keeps the cell's
        // text. Shift+Space and Ctrl+Space are the key table's, and select.
        const typed = action.kind === 'none' && opensAnEdit(event.key, event.ctrlKey, event.altKey, event.metaKey, event.shiftKey);
        if (this.#canEdit && typed) {
            const caret = event.key === 'F2';
            if (this.#tryOpenEdit(caret ? 'caret' : 'overwrite', caret ? undefined : event.key)) {
                this.#taken(event);
                return;
            }
        }
        // Backspace opens an empty Overwrite on a grid that edits (ADR-0035).
        if (action.kind === 'clearAndEdit' && this.#canEdit) {
            this.#taken(event);
            this.#tryOpenEdit('overwrite', '');
            return;
        }
        // Ctrl+Z and Ctrl+Y ask the history the grid was given (ADR-0790), or are forwarded and nothing else, while the
        // Consumer listens (ADR-0007): the history, and what the screen shows afterwards, are the Consumer's, and arrive
        // as new row instances.
        // An edit left open while the keyboard went elsewhere (ED-26) is answered first: none of these keys
        // writes past it, or undoes under it.
        if (this.#edit === undefined && (action.kind === 'undo' || action.kind === 'redo')) {
            if (this.#options.history !== undefined) {
                this.#taken(event);
                this.#step(this.#options.history, action.kind);
                return;
            }
            const heard = action.kind === 'undo' ? this.#options.onUndo : this.#options.onRedo;
            if (heard !== undefined) {
                this.#taken(event);
                heard();
                return;
            }
        }
        // Delete clears, and Ctrl+D and Ctrl+R fill, on a grid that hears the write (ADR-0054, ADR-0035).
        const fills = action.kind === 'fillDown' || action.kind === 'fillRight';
        if (this.#edit === undefined
            && ((action.kind === 'clear' && this.#writes(this.#options.onClear)) || (fills && this.#writes(this.#options.onPaste)))) {
            this.#taken(event);
            if (action.kind === 'clear') this.#clear();
            else this.#fillFromKey(action.kind === 'fillDown' ? 'down' : 'right');
            return;
        }
        // The ContextMenu key and Shift+F10 open the Context Menu on the Focus, and the browser's own never
        // appears (ADR-0036, CTX-4).
        if (action.kind === 'openContextMenu') {
            this.#taken(event);
            this.#openContextMenuAtFocus();
            return;
        }
        // Alt+↓ on a cell that carries a Cell Button presses it, as Excel's opens a header cell's drop-down (ADR-0734
        // section 4), in place of the column menu.
        if (action.kind === 'openColumnMenu' && this.#cellButtonAtFocus() !== undefined) {
            this.#taken(event);
            if (!this.#commitEdit()) return;
            const pressed = this.#cellButtonAtFocus();
            if (pressed !== undefined) this.#pressCellButton(pressed.pressed, pressed.resolved);
            return;
        }
        // Alt+↓ presses the Header Button of the Focus's column, where it carries one, as Excel's opens a PivotTable header's
        // drop-down (ADR-0911): it stands in the column menu's place.
        if (action.kind === 'openColumnMenu') {
            const place = this.#headerPlaceAtFocus();
            if (place !== undefined) {
                this.#taken(event);
                if (this.#commitEdit()) this.#pressHeaderButton(place);
                return;
            }
        }
        // Alt+↓ opens the Focus's column menu, on a grid whose headers carry one (ADR-0039). On one whose headers carry
        // none it does nothing, and is taken all the same: left to the browser it scrolls a page of rows by (KB-28).
        if (action.kind === 'openColumnMenu') {
            this.#taken(event);
            if (!this.#options.hideColumnMenu) this.#openColumnMenuAtFocus();
            return;
        }
        // Ctrl+Shift+C copies with headers, on a grid that offers it (ADR-0005), as the Context Menu's item does: the key
        // fires no copy event, so the write takes the asynchronous route, inside the press's activation. Not past an edit
        // left open (ED-26): it would copy the value the edit has not yet replaced.
        if (!this.#options.hideCopyWithHeaders && this.#edit === undefined && copiesWithHeaders(press)) {
            this.#taken(event);
            this.#commandCopy(true);
            return;
        }
        // Ctrl+Shift+Plus adds rows and Ctrl+Minus deletes them, each on a grid given its handler (ADR-0858). Not past an edit
        // left open (ED-26). A held key's repeats are taken, so the page does not zoom by them, and dropped: each press is
        // one gesture.
        const rowKey = this.#edit !== undefined ? undefined : rowEditKeyOf(press);
        if ((rowKey === 'insert' && this.#options.onInsertRows !== undefined) || (rowKey === 'delete' && this.#options.onDeleteRows !== undefined)) {
            this.#taken(event);
            if (event.repeat) return;
            if (rowKey === 'insert') this.#insertRows('above');
            else this.#deleteRows();
            return;
        }
        // F8 and Shift+F8 step to the next and the previous error cell, on a grid given findError (ADR-0381). Not
        // past an edit left open (ED-26): the step would move the Focus out from under it.
        const errorStep = this.#options.findError === undefined || this.#edit !== undefined ? undefined : errorStepOf(press);
        if (errorStep !== undefined) {
            this.#taken(event);
            this.#stepToError(errorStep === 'previous');
            return;
        }
        // F6 goes into the Row Panel open under the Focus's row (ADR-0876 section 6); with none open there the key is the
        // page's. Not past an edit left open (ED-26).
        if (this.#rowPanels.panel !== undefined && this.#edit === undefined && rowPanelKeyOf(press) === 'enter') {
            if (this.#enterRowPanel()) this.#taken(event);
            return;
        }
        // Alt+Shift+↓ and ↑ open and close the lowest Header Group over the Focus's column that answers, on a grid
        // given onHeaderGroupToggled (ADR-0400 section 4); where none answers, the key is the page's. Not past an
        // edit left open (ED-26), whose keys they are.
        const groupKey = this.#options.onHeaderGroupToggled === undefined || this.#edit !== undefined ? undefined : headerGroupKeyOf(press);
        if (groupKey !== undefined) {
            const focus = this.#held.selection.focus;
            const group = focus === undefined ? undefined : this.#options.headerLayout.toggleOver(focus.column, groupKey === 'expand');
            if (group === undefined) return;
            this.#taken(event);
            this.#toggleGroup(group.group);
            return;
        }
        if (action.kind !== 'leave' && !movingKinds.has(action.kind)) return;
        this.#taken(event);
        if (action.kind === 'leave') {
            this.#reconcileSelection();
            // The Interactive layer comes first (ADR-0037, ADR-0012's layering): Escape leaves the cell, and the
            // Focus and the keyboard stay. The Copied Range is the last layer before the way out (ADR-0170): with
            // a copy outlined, Escape removes the outline and does nothing else. With nothing left to dismiss it
            // is the way out of Enter and Tab cycling: the keyboard stays and the next Tab leaves the grid.
            // An edit still open, reached by an Escape on the root rather than in the editor, is a layer too, and
            // the one the Escape cancels (ADR-0230): leaving over it would let the Consumer close a dialog on
            // text nobody committed.
            if (this.#edit !== undefined) this.#endEdit(undefined);
            else if (this.#interactiveChoice() !== undefined) this.#interactive = undefined;
            else if (this.#copied === undefined) this.#leave();
            else this.#copied = undefined;
        } else {
            this.#moveByKey(action, event.key);
        }
    };

    // The Escape with nothing left to dismiss (ADR-0012, ADR-0070): Tab is released first, so a Consumer's handler
    // that puts the keyboard elsewhere finds the release made, and then the Consumer that listens hears it.
    #leave(): void {
        this.#tabReleased = true;
        this.#options.onLeave?.();
    }

    // A key the grid answers: the browser's own meaning is prevented, nothing inside hears it, and the pass
    // that paints the answer is asked for.
    #taken(event: KeyboardEvent): void {
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape' && !event.repeat) this.#escapeAnswered = true;
        this.#answered += 1;
        this.#invalidate();
    }

    #moveByKey(action: GridKeyAction, key: string): void {
        this.#reconcileSelection();
        const geometry = this.#geometry;
        // A key with nothing selected starts at the first cell on screen, and with nothing painted it has nothing to
        // start at; a key with a Focus moves from it whatever the box shows meanwhile, a box too small for a row
        // included. A key typed as the box grows back moves, whether or not the browser has reported the new size
        // yet (ADR-0040; spine rule 6), as the C# core's does.
        const start = this.#firstVisibleCell();
        // PageUp and PageDown move by the rows fully visible, at least one (ADR-0012): one in a box that holds none.
        const selection = this.#held.selection;
        const from = action.kind === 'extendByViewport' ? selection.extent : selection.focus;
        const viewportRows = geometry === undefined || from === undefined ? 1
            : geometry.pageRowsFrom(from.row, action.direction === 'up' ? 'up' : 'down');
        // The Consumer's edge is asked on the arrows only: Home and End resolve to the same moves and keep ADR-0012's
        // meaning (ADR-0050, item 2).
        const edge = this.#options.dataEdge !== undefined && key.startsWith('Arrow') ? this.#options.dataEdge : undefined;
        const extent = this.#extent;
        const move = moveByKey(action, this.#held.selection, extent, start, viewportRows, edge, this.#selectAllContext(extent));
        if (move === undefined) return;
        this.#apply(move.selection);
        this.#revealOwed = move.reveal;
        const focus = move.selection.focus;
        // And the page follows what the reveal brings into view (ADR-0204).
        if (focus !== undefined) this.#followArmed = { focus, target: move.reveal.target };
    }

    // ---- Actions and Template cells (ADR-0020, ADR-0037, ADR-0142) --------------------------------------

    // Space on the Focus cell (ADR-0020, completed by ADR-0037): fires a single action; enters a cell with
    // several, the first one chosen; asks a Template cell's content to take the keyboard; and opens Overwrite
    // on a cell that edits, the space already in it. Inside an Interactive cell it fires the chosen action, and
    // leaves: an action changes the row under it, and staying would leave the chosen action over whatever row
    // slid into its place, one Space from firing on that. A Focus over a row not in hand engages nothing.
    #engage(): void {
        const focus = defined(this.#held.selection.focus, 'the Focus Space engages');
        const resolved = itemAt(this.#options.columns, focus.column);
        const choice = this.#interactiveChoice();
        this.#interactive = undefined;
        // The Mark Column acts on the Selection's rows, not on the one under the Focus, and needs none of them in
        // hand: they are named by position (ADR-0043).
        if (resolved.mark) {
            this.#markSelectedRows(focus.column);
            return;
        }
        const held = this.#rowAt(focus.row);
        const { actions, template } = resolved;
        // Where Space writes, it waits for the row as a character does; an action, or a control in a cell, is not
        // reached for on a row nobody can see.
        if (actions.length === 0 && template === undefined && this.#typingWaitsFor(focus)) {
            if (!this.#typingRefused) this.#takeOnceRowHere(focus, () => { this.#engage(); });
            return;
        }
        if (held === undefined) return;
        const pressed: PressedRow<Row> = { row: held.row, index: focus.row, sequence: this.#sequence(), source: this.#source };
        const open = this.#options.rowToggle?.column === resolved.column.name ? this.#options.rowToggle.isOpen(held.row) : undefined;
        if (open !== undefined) {
            this.#pressToggle(pressed, resolved, !open);
        } else if (choice !== undefined) {
            this.#pressAction(pressed, resolved, itemAt(actions, choice.action));
        } else if (actions.length === 1) {
            // An action the row withholds has no button, and Space engages nothing (ADR-0020's note of 2026-12-10).
            if (resolved.offers(held.row, itemAt(actions, 0))) this.#pressAction(pressed, resolved, itemAt(actions, 0));
        } else if (actions.length > 1) {
            // Entered by the count declared, whatever the row withholds, so Space means one thing on every row of a
            // column: the first action the row carries is chosen, and a cell that carries none is not entered.
            const first = actions.findIndex(action => resolved.offers(held.row, action));
            if (first === -1) return;
            // The keyboard stays on the root: what changes is which action the row paints as chosen, and what
            // aria-activedescendant names. A chosen button nobody can see is no choice, so the Focus is revealed.
            this.#interactive = { cell: focus, action: first };
            this.#reveal(focus);
        } else if (template !== undefined) {
            // Asked, never reached into: the pass that paints the cell hands the request to its content, which
            // focuses its own control (ADR-0037), so the cell has to be painted for it.
            this.#focusRequests += 1;
            this.#focusRequest = { cell: focus, number: this.#focusRequests };
            this.#reveal(focus);
        } else if (resolved.editor?.kind === 'checkbox') {
            if (this.#isEditableCell(focus)) this.#pressCheck(pressed, resolved, resolved.column.value(held.row) !== true);
            else this.#tellEditNotOpened(focus);
        } else if (this.#canEdit) {
            this.#tryOpenEdit('overwrite', ' ');
        }
    }

    // Space with the Focus in the Mark Column (ADR-0043, MK-1): every row with a selected cell in that column,
    // once each, as positions under the order the Selection was made in, since past the Window the grid has no
    // identity to name them by. The marks bring them into line: all marked if any was not.
    #markSelectedRows(column: number): void {
        const marks = this.#rowMarks.marks;
        const ranges = rowsSelectedIn(this.#held.selection.ranges, column);
        if (marks === undefined || ranges.length === 0) return;
        this.#raiseMark(marks, { kind: 'positions', ranges, rowSequenceVersion: this.#state.rowSequenceVersion });
    }

    // One marking gesture, one intent, never one per row (ADR-0043, MK-3). The marks apply it in their own time:
    // the grid paints what they answer when they say they changed. A failure of theirs is theirs, and reaches
    // the page as their unhandled rejection rather than a mark the grid pretends was made.
    #raiseMark(marks: RowMarks<Row>, intent: RowMarkIntent<Row>): void {
        void marks.onMarkIntent(intent);
    }

    // A row's checkbox pressed (ADR-0043): its row by identity, wherever an order move has taken it, asked for the
    // state the checkbox did not show when it was pressed, which is what the gesture was taken against: a mark
    // the Consumer applied since, by another gesture, does not turn the press around (principle 6). Made on what
    // a source since replaced painted, or on a row the Window no longer holds, or that only a position under a
    // moved order names, it marks nothing and is refused once, and said as an action's refusal is (ADR-0043's
    // note of 2026-10-09, MK-9; ADR-0142, ADR-0160).
    #pressRowMark(pressed: PressedRow<Row>, marked: boolean, left = false): void {
        // Pointed at from outside, a press on the rows or the header is handed over instead (ADR-0058): the
        // stylesheet lets it through to them, and this is the guard behind it, for a click no press came before.
        if (this.#pointedAtNow()) return;
        const marks = this.#rowMarks.marks;
        if (marks === undefined) return;
        if (pressed.source !== this.#source) {
            this.#refuseRowMark('sourceChanged');
            return;
        }
        this.#source.publishGathered?.();
        this.#reconcileSelection();
        // Held behind earlier input, as an action's (#pressAction).
        const now = left ? { refused: 'rowLeftTheWindow' as const } : this.#pressedRowNow(pressed);
        if ('refused' in now) {
            this.#refuseRowMark(now.refused);
            return;
        }
        this.#raiseMark(marks, { kind: 'oneRow', row: now.row, marked });
    }

    #refuseRowMark(reason: MarkRefusalReason): void {
        this.#sayRefusal(this.#labelOf(rowCommandRefusalId));
        this.#options.onRefused?.({ kind: 'mark', reason });
    }

    // The header's checkbox pressed (ADR-0043): every Detail row of the current result, as it stands now, marked,
    // unless all are marked already, which unmarks them; counts not yet known mark. It names the result as it
    // stood at the press: made on what a source since replaced painted, or under an order that has moved since,
    // it marks nothing and is refused once, for the Consumer to word (MK-9). A click no press came before, one a
    // script made, names what the header names now.
    // Under a pager it lines up the page's rows instead, as positions, since a single gesture does not vault past the
    // page, and the whole result is offered beside the count (ADR-0015). A press names what was in force at it: the
    // page it was made on, though turned, resized or the pager removed since, or the whole result, though a pager
    // was added since.
    #pressHeaderMark(press: HeaderMarkPress | undefined): void {
        // Pointed at from outside, as for a row's checkbox (#pressRowMark).
        if (this.#pointedAtNow()) return;
        const marks = this.#rowMarks.marks;
        if (marks === undefined || !this.#markPressHolds(press)) return;
        if (press === undefined ? this.#options.pageSize !== undefined : press.paged) {
            const page = press === undefined ? this.#pageRows() : press.page;
            if (page !== undefined) this.#raiseMark(marks, { kind: 'positions', ranges: [page], rowSequenceVersion: this.#state.rowSequenceVersion });
            return;
        }
        const { counts } = marks;
        this.#raiseMark(marks, {
            kind: 'allRows', marked: rowMarkHeaderPress(counts === undefined ? 'some' : rowMarkHeaderState(counts)),
            rowSequenceVersion: this.#state.rowSequenceVersion,
        });
    }

    // Whether a press on a mark that names rows by position still names them: made on what a source since replaced
    // painted, or under an order that has moved since, it marks nothing and is refused once, for the Consumer to word
    // (MK-9). A click no press came before names what is there now.
    #markPressHolds(press: MarkPress | undefined): boolean {
        if (press === undefined || (press.source === this.#source && press.sequence === this.#sequence())) return true;
        this.#options.onRefused?.({ kind: 'mark', reason: press.source === this.#source ? 'orderMoved' : 'sourceChanged' });
        return false;
    }

    // Space aimed with a Selection an order move or a replaced source has dropped since (ADR-0142, LV-12,
    // LV-20): an action it would have fired is refused, naming no row, since the grid kept no row and no Row
    // Key of that Selection (ADR-0160). One action fires on Space; of several, the one chosen in the cell, and
    // none before one was.
    #refuseDroppedSpace(dropped: DroppedAim): void {
        const focus = dropped.focus;
        if (focus === undefined || focus.column >= this.#options.columns.length) return;
        const { column, actions } = itemAt(this.#options.columns, focus.column);
        const fired = actions.length === 1 ? 0 : dropped.chosenAction;
        if (fired === undefined || fired >= actions.length) return;
        this.#refuseAction({
            kind: 'action', reason: dropped.reason === 'sourceChanged' ? 'sourceChanged' : 'orderMoved', row: undefined,
            column: column.name, action: itemAt(actions, fired).name,
        });
    }

    // An action refused is said in the live region, in the words a row command whose row is gone says
    // (A11Y-16), and raised by name (ADR-0142): nothing the press would have done was done.
    #refuseAction(refusal: GridRefusal<Row> & { readonly kind: 'action' }): void {
        this.#sayRefusal(this.#labelOf(rowCommandRefusalId));
        this.#options.onRefused?.(refusal);
    }

    // An action pressed, by pointer or by Space, raised on the row it was pressed on as that row is now
    // (ADR-0142, LV-12), or refused. Acted on the newest rows the source holds: one that gathers live changes
    // puts them out first (D5). Nothing else is done, not even to the keyboard (ADR-0037, amended): a press
    // never focused the button, and what the handler opens is the Consumer's.
    #pressAction(pressed: PressedRow<Row>, resolved: ResolvedColumn<Row>, action: GridAction, left = false): void {
        // Pointed at from outside, a press on the rows or the header is handed over instead (ADR-0058): the
        // stylesheet lets it through to them, and this is the guard behind it, for a click no press came before.
        if (this.#pointedAtNow()) return;
        const column = resolved.column.name;
        // Made on what a source since replaced painted: its row is another source's, whatever the new one holds
        // there, so the refusal names no row.
        if (pressed.source !== this.#source) {
            this.#refuseAction({ kind: 'action', reason: 'sourceChanged', row: undefined, column, action: action.name });
            return;
        }
        this.#source.publishGathered?.();
        this.#reconcileSelection();
        // A press held behind earlier input whose row left the Window meanwhile has lost it, though it came back
        // (ADR-0240's note of 2026-10-19).
        const now = left ? { refused: 'rowLeftTheWindow' as const } : this.#pressedRowNow(pressed);
        if ('refused' in now) {
            // The refusal names the row only while the Window holds it (ADR-0160).
            this.#refuseAction({
                kind: 'action', reason: now.refused, row: this.#windowHolds(pressed.row) ? pressed.row : undefined, column, action: action.name,
            });
            return;
        }
        // The row as it is now withholds the action: its button stood when it was pressed, and a new version of the
        // row has taken it away since (ADR-0020's note of 2026-12-10). Said in its own words, as the row is still here.
        if (!resolved.offers(now.row, action)) {
            this.#sayRefusal(this.#labelOf(actionWithheldRefusalId));
            this.#options.onRefused?.({ kind: 'action', reason: 'actionWithheld', row: now.row, column, action: action.name });
            return;
        }
        const heard = this.#options.onAction;
        if (heard !== undefined) this.#asOneStep(() => { heard({ row: now.row, column, action: action.name }); });
    }

    // A row's toggle pressed, or Space in its cell (ADR-0710): the state asked for is raised on the row as it is now, or
    // refused as an action's press is (#pressAction), and the Focus goes to its cell. Nothing on screen opens or closes
    // here: the rows are the source's.
    #pressToggle(pressed: PressedRow<Row>, resolved: ResolvedColumn<Row>, opens: boolean, left = false): void {
        if (this.#pointedAtNow()) return;
        const column = resolved.column.name;
        const refuse = (reason: ActionRefusalReason, row: Row | undefined): void => {
            this.#sayRefusal(this.#labelOf(reason === 'actionWithheld' ? actionWithheldRefusalId : rowCommandRefusalId));
            this.#options.onRefused?.({ kind: 'rowToggle', reason, row, column });
        };
        if (pressed.source !== this.#source) {
            refuse('sourceChanged', undefined);
            return;
        }
        this.#source.publishGathered?.();
        this.#reconcileSelection();
        const now = left ? { refused: 'rowLeftTheWindow' as const } : this.#pressedRowNow(pressed);
        if ('refused' in now) {
            refuse(now.refused, this.#windowHolds(pressed.row) ? pressed.row : undefined);
            return;
        }
        const toggles = this.#options.rowToggle;
        if (toggles?.column !== column || toggles.isOpen(now.row) === undefined) {
            refuse('actionWithheld', now.row);
            return;
        }
        const at = this.#options.columns.findIndex(each => each.column.name === column);
        const row = this.#positionOfRow(now.row, pressed.index);
        if (at !== -1 && row !== undefined) {
            // As a press on any other part of the cell places it (ADR-0012).
            const cell = cellPosition(row, at);
            const focus = this.#held.selection.focus;
            if (focus === undefined || !sameCell(focus, cell)) this.#apply(Selection.empty.click(cell, this.#extent));
            const rowKey = this.#source.rowKey;
            // Asked for what it already is, as a second press on what the first has changed: no answer will come.
            this.#rowToggleFocus = toggles.isOpen(now.row) === opens ? undefined : {
                column, row, open: opens, selection: this.#held.selection, source: this.#source, held: this.#heldRows.includes(row),
                key: rowKey === undefined ? undefined : keyOf(rowKey, now.row, 'The row a toggle was pressed on'),
            };
        }
        toggles.heard(Object.freeze({ row: now.row, open: opens }));
    }

    // A Cell Button pressed, by a pointer, a script's click, a tap or Alt+↓ (ADR-0734): heard on the row as it is now, or
    // refused as an action's press is (#pressAction). Neither the Focus nor the Selection moves; what opens is the
    // Consumer's, under the cell, by the press's openPopover.
    #pressCellButton(pressed: PressedRow<Row>, resolved: ResolvedColumn<Row>, left = false): void {
        if (this.#pointedAtNow()) return;
        const column = resolved.column.name;
        const refuse = (reason: ActionRefusalReason, row: Row | undefined): void => {
            this.#sayRefusal(this.#labelOf(reason === 'actionWithheld' ? actionWithheldRefusalId : rowCommandRefusalId));
            this.#options.onRefused?.({ kind: 'cellButton', reason, row, column });
        };
        if (pressed.source !== this.#source) {
            refuse('sourceChanged', undefined);
            return;
        }
        this.#source.publishGathered?.();
        this.#reconcileSelection();
        const now = left ? { refused: 'rowLeftTheWindow' as const } : this.#pressedRowNow(pressed);
        if ('refused' in now) {
            refuse(now.refused, this.#windowHolds(pressed.row) ? pressed.row : undefined);
            return;
        }
        // The cell as it is now carries no button: it stood when it was pressed, and the Consumer has taken it away.
        const at = this.#options.columns.findIndex(each => each.column.name === column);
        const position = this.#positionOfRow(now.row, pressed.index);
        if (at === -1 || position === undefined || this.#cellButtonOf(now.row, resolved) === undefined) {
            refuse('actionWithheld', now.row);
            return;
        }
        const heard = this.#options.onCellButtonPress;
        if (heard === undefined) return;
        const row = now.row;
        const press = Object.freeze({
            row, column,
            openPopover: (content: (context: GridPopoverContext) => HTMLElement, label: string, closed?: () => void): boolean => {
                if (this.#destroyed) throw new Error('This grid was destroyed.');
                if (typeof content !== 'function') throw new TypeError("A Consumer's popover's content is a function that makes its element (ADR-0050, item 16).");
                if (typeof label !== 'string' || label.trim() === '') throw new TypeError("A Consumer's popover is named in the Consumer's words: its label is not empty (ADR-0033).");
                const hears: unknown = closed;
                if (hears !== undefined && typeof hears !== 'function') throw new TypeError("A Consumer's popover's closed is the function that hears it close.");
                if (this.#edit !== undefined) return false;
                const box = this.#cellBoxPx(position, at);
                this.#standFrame(content, label, false, closed, box === undefined ? undefined : { row, column, box });
                return true;
            },
        });
        this.#asOneStep(() => { heard(press); });
    }

    // The Header Button at a place, as the Consumer declares it now (ADR-0911).
    #headerButtonAt(place: GridHeaderPlace): GridHeaderButton | undefined {
        return checkedHeaderButton(this.#options.headerButton?.(Object.freeze(place)));
    }

    // The header of the Focus's column, where it carries a Header Button; none while the header is hidden.
    #headerPlaceAtFocus(): GridHeaderPlace | undefined {
        this.#reconcileSelection();
        const focus = this.#held.selection.focus;
        if (this.#options.hideHeader || focus === undefined || focus.column >= this.#options.columns.length) return undefined;
        const place = { column: itemAt(this.#options.columns, focus.column).column.name };
        return this.#headerButtonAt(place) === undefined ? undefined : place;
    }

    // A Header Button pressed (ADR-0911): heard for the header as it stands now, or nothing once it has gone or carries none.
    #pressHeaderButton(place: GridHeaderPlace): void {
        if (this.#pointedAtNow()) return;
        const box = this.#headerBoxPx(place);
        if (box === undefined || this.#headerButtonAt(place) === undefined) return;
        this.#options.onHeaderButtonPress?.(Object.freeze({ place: Object.freeze(place), box: Object.freeze(box) }));
    }

    // A header's box in the grid's box, from the column offsets, the tiers and the scroll the grid holds: nothing is measured.
    #headerBoxPx(place: GridHeaderPlace): GridHeaderBox | undefined {
        const geometry = this.#styles.geometry;
        if (geometry.count !== this.#options.columns.length) return undefined;
        const tierPx = this.#options.metrics.headerHeightPx;
        const layout = this.#options.headerLayout;
        if (place.group !== undefined) {
            const group = layout.groups.find(candidate => candidate.group.id === place.group);
            if (group === undefined) return undefined;
            const last = group.firstColumn + group.memberCount - 1;
            const topPx = (layout.tierCount - group.topTier) * tierPx;
            return {
                leftPx: this.#cellLeftPx(group.firstColumn), rightPx: this.#cellLeftPx(last) + geometry.widthPxOf(last), topPx, bottomPx: topPx + (group.tierSpan * tierPx),
            };
        }
        const at = this.#options.columns.findIndex(({ column }) => column.name === place.column);
        if (at < 0) return undefined;
        const leftPx = this.#cellLeftPx(at);
        // The Filter Row stands under the headers, and is no part of one (ADR-0853).
        const bottomPx = this.#headerPx;
        return { leftPx, rightPx: leftPx + geometry.widthPxOf(at), topPx: bottomPx - (layout.tierCount > 0 ? layout.leafTierSpanOf(at) * tierPx : bottomPx), bottomPx };
    }

    // The Focus's row, where its cell carries a Cell Button (ADR-0734 section 4): none over a row not in hand.
    #cellButtonAtFocus(): { readonly pressed: PressedRow<Row>; readonly resolved: ResolvedColumn<Row> } | undefined {
        this.#reconcileSelection();
        const focus = this.#held.selection.focus;
        if (focus === undefined || focus.column >= this.#options.columns.length) return undefined;
        const resolved = itemAt(this.#options.columns, focus.column);
        const held = this.#rowAt(focus.row);
        if (held === undefined || this.#cellButtonOf(held.row, resolved) === undefined) return undefined;
        return { pressed: { row: held.row, index: focus.row, sequence: this.#sequence(), source: this.#source }, resolved };
    }

    // A cell's box in the grid's box, from the column offsets, the row's place and the scroll the grid holds (ADR-0734
    // section 5): nothing is measured. None while no geometry is resolved.
    #cellBoxPx(row: number, column: number): CellBoxPx | undefined {
        const geometry = this.#geometry;
        if (geometry === undefined) return undefined;
        const leftPx = this.#cellLeftPx(column);
        const topPx = this.#bandHeightPx + geometry.viewportTopPxOf(row, this.#scrollTopPx);
        return { leftPx, rightPx: leftPx + this.#styles.geometry.widthPxOf(column), topPx, bottomPx: topPx + geometry.heightPxOf(row) };
    }

    // The Cell Button a cell carries (ADR-0734), checked as an untyped Consumer may answer it.
    #cellButtonOf(row: Row, resolved: ResolvedColumn<Row>): GridCellButton | undefined {
        const declared = this.#options.cellPaint.cellButton;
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

    // The room a Cell Button takes from its cell's text (ADR-0734 section 2): the column menu's band; none for one that
    // stands beside its cell (ADR-0774).
    #cellButtonRoomPx(row: Row, resolved: ResolvedColumn<Row>): number {
        const button = this.#cellButtonOf(row, resolved);
        return button === undefined || button.atFocus === true ? 0 : this.#options.metrics.menuButtonBandPx;
    }

    // The Cell Button drawn beside the Focus now (ADR-0774), with the row it was asked for: none while an edit is open,
    // whose editor covers the cell.
    #buttonBesideFocus(): { readonly row: Row; readonly cell: CellPosition; readonly column: ResolvedColumn<Row>; readonly declared: GridCellButton } | undefined {
        const focus = this.#held.selection.focus;
        if (this.#options.cellPaint.cellButton === undefined || focus === undefined || this.#edit !== undefined || focus.column >= this.#options.columns.length) return undefined;
        const held = this.#rowAt(focus.row);
        const column = itemAt(this.#options.columns, focus.column);
        const declared = held === undefined ? undefined : this.#cellButtonOf(held.row, column);
        return held === undefined || declared?.atFocus !== true ? undefined : { row: held.row, cell: focus, column, declared };
    }

    // The room a Cell Icon takes from its cell's text (ADR-0771 section 3).
    #cellIconRoomPx(row: Row, column: GridColumn<Row>): number {
        return this.#options.cellPaint.cellAppearance?.(row, column).icon === undefined ? 0 : this.#options.metrics.cellIconRoomPx;
    }

    // A cell's checkbox pressed, or Space in its cell (ADR-0850): the value asked for is written to the row as it is now, by
    // the commit an edit of the same text would make, so the verdict, a promise and a refusal are met as anywhere. A
    // Reject leaves the editor open on it, with its message.
    #pressCheck(pressed: PressedRow<Row>, resolved: ResolvedColumn<Row>, checks: boolean, left = false): void {
        if (this.#pointedAtNow()) return;
        const column = resolved.column.name;
        this.#source.publishGathered?.();
        this.#reconcileSelection();
        const now = pressed.source !== this.#source || left ? { refused: 'rowLeftTheWindow' as const } : this.#pressedRowNow(pressed);
        const at = this.#options.columns.findIndex(each => each.column.name === column);
        const row = 'refused' in now ? undefined : this.#positionOfRow(now.row, pressed.index);
        if ('refused' in now || at === -1 || row === undefined) {
            this.#sayRefusal(this.#labelOf(rowCommandRefusalId));
            this.#options.onRefused?.({ kind: 'commit', reason: 'refused' in now ? now.refused : 'rowLeftTheWindow', cell: cellPosition(pressed.index, Math.max(at, 0)), column });
            return;
        }
        // As a press on any other part of the cell places it (ADR-0012).
        const cell = cellPosition(row, at);
        const focus = this.#held.selection.focus;
        if (focus === undefined || !sameCell(focus, cell)) this.#apply(Selection.empty.click(cell, this.#extent));
        if (!this.#isEditableCell(cell)) {
            this.#tellEditNotOpened(cell);
            this.#sayRefusal(this.#labelOf(rowCommandRefusalId));
            return;
        }
        this.#startEdit(cell, 'overwrite', String(checks));
        // The write is all the press means, so it is not taken again once an answer given later lands: it would write back.
        this.#commitEdit(false);
    }

    // A pointer's press on a painted button, answered. A toggle's puts the Focus in its cell, so it brings the keyboard
    // with it as a press on the cell does (ADR-0710): Space next opens what the press closed. An action's moves nothing.
    #pressAnswered(pressed: PressedRow<Row>, stands: PressedButton<Row>): void {
        if (('opens' in stands || 'checks' in stands) && !this.#pointedAtNow()) this.#takeKeyboard();
        this.#pressButton(pressed, stands);
    }

    // A painted button's press answered: an action's, or a row's toggle's.
    #pressButton(pressed: PressedRow<Row>, stands: PressedButton<Row>, left = false): void {
        if ('action' in stands) this.#pressAction(pressed, stands.column, stands.action, left);
        else if ('opens' in stands) this.#pressToggle(pressed, stands.column, stands.opens, left);
        else if ('checks' in stands) this.#pressCheck(pressed, stands.column, stands.checks, left);
        else this.#pressCellButton(pressed, stands.column, left);
    }

    // Where a row in hand stands in the result: in the Window, or beside it as a Pinned Row, the one at `near` first.
    #positionOfRow(row: Row, near: number): number | undefined {
        if (this.#rowAt(near)?.row === row) return near;
        const slice = this.#state.window.indexOf(row);
        return slice === -1 ? this.#state.pinned?.find(held => held.row === row)?.position : this.#state.windowStart + slice;
    }

    // The row a press acts on now (ADR-0142, LV-12): with a Row Key, the row under the pressed row's key,
    // wherever the Window holds it (ADR-0140); without one, the pressed instance while the Window holds it,
    // else the row at the position it was pressed at, while the order it was pressed under holds.
    #pressedRowNow(pressed: PressedRow<Row>): { readonly row: Row } | { readonly refused: 'rowLeftTheWindow' | 'orderMoved' } {
        const rowKey = this.#source.rowKey;
        if (rowKey !== undefined) {
            // A key met twice in one Window names its row only where it was pressed (ADR-0140).
            const at = this.#positionOfKey(keyOf(rowKey, pressed.row, 'The row an action was pressed on'), pressed.index);
            const found = at === undefined ? undefined : this.#rowAt(at);
            return found === undefined ? { refused: 'rowLeftTheWindow' } : found;
        }
        if (this.#state.window.includes(pressed.row)) return { row: pressed.row };
        if (this.#sequence() !== pressed.sequence) return { refused: 'orderMoved' };
        const at = this.#rowAt(pressed.index);
        return at === undefined ? { refused: 'rowLeftTheWindow' } : at;
    }

    // Whether the Window holds a row: by its key where the source keys its rows, else as the instance.
    #windowHolds(row: Row): boolean {
        const rowKey = this.#source.rowKey;
        if (rowKey === undefined) return this.#state.window.includes(row);
        const key = keyOf(rowKey, row, 'The row an action was pressed on');
        return this.#state.window.some(held => keyOf(rowKey, held, 'A row of the Window') === key);
    }

    // The chosen action of the Interactive cell, or none, including when the field is stale: Interactive
    // belongs to the Focus, so a Focus moved or dropped since, by a press, a sort or new columns, has ended it,
    // whatever the field still says (ADR-0037).
    #interactiveChoice(): { readonly cell: CellPosition; readonly action: number } | undefined {
        const interactive = this.#interactive;
        const focus = this.#held.selection.focus;
        if (interactive === undefined || focus === undefined || !sameCell(focus, interactive.cell)
            || interactive.cell.column >= this.#options.columns.length) {
            return undefined;
        }
        const resolved = itemAt(this.#options.columns, interactive.cell.column);
        const { actions } = resolved;
        if (actions.length <= 1 || interactive.action >= actions.length) return undefined;
        // A chosen action a new version of its row withholds is no choice: its button is gone, and Space would fire
        // what nobody can see (ADR-0020's note of 2026-12-10). A row not in hand paints no button to judge.
        const held = resolved.withholds ? this.#rowAt(interactive.cell.row) : undefined;
        return held === undefined || resolved.offers(held.row, itemAt(actions, interactive.action)) ? interactive : undefined;
    }

    // The action a key chooses inside an Interactive cell, or none for a key that does not choose (ADR-0037):
    // ← and → step, and Home and End, with the Ctrl+arrows that resolve to the same edge move, go to either
    // end. Clamped at both, never wrapping.
    // Among the actions the row carries: one it withholds has no button to choose, and is stepped over (ADR-0020's
    // note of 2026-12-10).
    #choiceAfter(choice: { readonly cell: CellPosition; readonly action: number }, action: GridKeyAction): number | undefined {
        const resolved = itemAt(this.#options.columns, choice.cell.column);
        const left = action.direction === 'left';
        if (!left && action.direction !== 'right') return undefined;
        if (action.kind !== 'move' && action.kind !== 'moveToEdge') return undefined;
        const held = resolved.withholds ? this.#rowAt(choice.cell.row) : undefined;
        const offered = resolved.actions.map((each, at) => (held === undefined || resolved.offers(held.row, each) ? at : -1)).filter(at => at !== -1);
        if (action.kind === 'moveToEdge') return defined(left ? offered[0] : offered.at(-1), 'the chosen action\'s cell carries an action');
        const next = left ? offered.findLast(at => at < choice.action) : offered.find(at => at > choice.action);
        // Clamped at both ends (ADR-0037): the choice stays where the row carries no action past it.
        return next ?? choice.action;
    }

    // A press on an action's button (ADR-0020). Its default is prevented, so the button never takes the
    // keyboard: a press dragged off it, the platform's way to cancel a click, would leave it focused, and Enter
    // would then fire it natively, the key that never fires (ADR-0037). What it stood for is noted for its
    // click, as the row was painted when it was pressed.
    readonly #onActionPress = (event: MouseEvent): void => {
        const button = event.target;
        const stands = isA(button, 'Element') ? this.#actionButtons.get(button) : undefined;
        if (stands === undefined || !isA(button, 'Element')) return;
        event.preventDefault();
        if (event.button !== 0) return;
        const pressed = this.#pressedRowOf(button);
        this.#actionPress = pressed === undefined ? undefined : { ...stands, button, pressed };
    };

    // The click on an action's button: acted on the row it was pressed on (ADR-0142). A click no press of
    // the pointer came before, one a script made, is taken on the row as painted now.
    readonly #onActionClick = (event: MouseEvent): void => {
        const press = this.#actionPress;
        this.#actionPress = undefined;
        const button = event.target;
        const stands = isA(button, 'Element') ? this.#actionButtons.get(button) : undefined;
        if (stands === undefined || !isA(button, 'Element')) return;
        const pressed = press !== undefined && press.button === button ? press.pressed : this.#pressedRowOf(button);
        if (pressed === undefined) return;
        // A press past an open editor commits it first, as any click away does; a Reject or a refusal holds it,
        // and the press keeps no meaning of its own (ADR-0034).
        if (!this.#answerRowCommand()) return;
        this.#pressAnswered(pressed, press !== undefined && press.button === button ? press : stands);
    };

    // A press whose button a pass took away before its release, as a row the source handed over again is
    // painted anew: the browser clicks no button then, so the press is answered at its release, over the
    // button that stands in its place, for the same action of the same row. A release anywhere else is the
    // platform's cancel, and ends the press. No press is lost, and none fires twice (ADR-0142).
    #releaseActionPress(event: MouseEvent): void {
        const press = this.#actionPress;
        const target = event.target;
        if (press === undefined || target === press.button) return;
        this.#actionPress = undefined;
        if (press.button.isConnected || !isA(target, 'Element')) return;
        const over = this.#actionButtons.get(target);
        const overRow = this.#pressedRowOf(target);
        const same = over !== undefined && ('action' in press ? 'action' in over && over.action.name === press.action.name
            : 'opens' in press ? 'opens' in over : 'checks' in press ? 'checks' in over : 'cellButton' in over);
        if (!same || overRow === undefined || over.column.column.name !== press.column.column.name || !this.#sameRowPainted(press.pressed, overRow)) {
            return;
        }
        if (!this.#commitEdit()) return;
        this.#pressAnswered(press.pressed, press);
    }

    // Whether two painted rows are one row: by its key where the source keys its rows, else by its position
    // under the same order, a new instance there being its new version (ADR-0140).
    #sameRowPainted(was: PressedRow<Row>, now: PressedRow<Row>): boolean {
        const rowKey = this.#source.rowKey;
        if (rowKey === undefined) return was.sequence === now.sequence && was.index === now.index;
        return keyOf(rowKey, was.row, 'The row an action was pressed on') === keyOf(rowKey, now.row, 'A row of the Window');
    }

    // The row a button was painted in, under the order and source of the pass that painted it.
    #pressedRowOf(button: Element): PressedRow<Row> | undefined {
        // A Cell Button beside the Focus stands in no row, and is noted by itself (ADR-0774).
        const element = button.closest('[role="row"], .ex-cell-button-at-focus');
        const painted = element === null ? undefined : this.#rowsPainted.get(element);
        const under = this.#paintedUnder;
        return painted === undefined || under === undefined ? undefined : { ...painted, ...under };
    }

    // A press on a row's checkbox (ADR-0043): its default prevented, so it never takes the keyboard, as an action's
    // button does not, and the row it was painted in noted for its click (MK-9).
    readonly #onMarkPress = (event: MouseEvent): void => {
        const box = event.target;
        if (!isA(box, 'Element') || !this.#markBoxes.has(box)) return;
        event.preventDefault();
        if (event.button !== 0) return;
        const pressed = this.#pressedRowOf(box);
        this.#markPress = pressed === undefined ? undefined : { box, pressed };
    };

    // The click on a row's checkbox: on the row it was pressed on. A click no press of the pointer came before,
    // one a script made, is taken on the row as painted now. An open edit is committed first, as for an action.
    readonly #onMarkClick = (event: MouseEvent): void => {
        const press = this.#markPress;
        this.#markPress = undefined;
        const box = event.target;
        if (!isA(box, 'Element') || !this.#markBoxes.has(box)) return;
        const pressed = press !== undefined && press.box === box ? press.pressed : this.#pressedRowOf(box);
        if (pressed === undefined) return;
        if (!this.#answerRowCommand()) return;
        this.#pressRowMark(pressed, this.#markBoxes.get(box) !== true);
    };

    // A press whose checkbox a pass took away before its release, as an action's (#releaseActionPress): answered
    // at its release over a checkbox, as its click would have been, on the row it was pressed on, by identity
    // wherever an order move has taken it, or refused (MK-9); ended by a release anywhere else, the platform's
    // cancel. Unlike an action's, it is not held to the checkbox on the same row: a row's checkbox names its row
    // by identity, so a press released where it was made, over whatever row an order move put there, is still
    // the press the user made, whenever the move arrived (principle 6).
    #releaseMarkPress(event: MouseEvent): void {
        const press = this.#markPress;
        const target = event.target;
        if (press === undefined || target === press.box) return;
        this.#markPress = undefined;
        if (press.box.isConnected || !isA(target, 'Element') || !this.#markBoxes.has(target)) return;
        if (!this.#commitEdit()) return;
        this.#pressRowMark(press.pressed, this.#markBoxes.get(press.box) !== true);
    }

    readonly #onContentPress = (event: MouseEvent): void => {
        // Pointed at from outside, a press is handed over from the rows' box alone (ADR-0058).
        if (event.target === this.#spacer && !this.#pointedAtNow()) this.#onPress(event);
    };

    readonly #onPress = (event: MouseEvent): void => {
        // Pointed at from outside, the press is handed over and means nothing here (ADR-0058).
        if (this.#pointedAtNow()) {
            this.#handOverRowsPress(event);
            return;
        }
        this.#pressHandedOver = false;
        // A press that raises the Context Menu, the secondary button's or Control with the primary on macOS, is read
        // where it was made, before anything that follows it moves the page (ADR-0036, ADR-0240).
        const secondary = event.button === 2 || (event.button === 0 && event.ctrlKey);
        this.#secondaryPress = !secondary ? undefined
            : event.target === this.#viewport ? { at: this.#cellUnder(event), leftPx: event.offsetX - this.#scrollLeftPx, topPx: this.#viewportYOf(event) }
                : this.#rowGripPoint(event);
        // A Reference Outline's grip (ADR-0480) takes the pointer of its own, for its cursor: where it was drawn says
        // where on the rows the press is.
        const grip = event.button === 0 && isA(event.target, 'Element') ? this.#gripElements.get(event.target) : undefined;
        // Otherwise only a press on the rows' own box, whose cells take no pointer events: its offsets are the
        // Viewport's, which the arithmetic reads (ADR-0012). Or on the scroll content where the rows' box had not been
        // painted yet when the browser aimed the press (#pointOf).
        if (event.button === 0 && !secondary && this.#beginRowResize(event)) return;
        if (event.button !== 0 || (grip === undefined && event.target !== this.#viewport && event.target !== this.#spacer)) return;
        const modified = event.shiftKey || event.ctrlKey || event.metaKey || event.altKey;
        if (grip !== undefined && !modified && this.#pressGrip(grip.grip, this.#cellAtGrip(event, grip, true))) {
            this.#answered += 1;
            event.preventDefault();
            this.#invalidate();
            return;
        }
        // Read before anything below changes what is painted: the handle is grabbed where the user saw it
        // (ADR-0050, item 5).
        const grabbed = grip !== undefined || event.shiftKey || event.ctrlKey || event.metaKey ? undefined : this.#fillHandleUnder(event);
        this.#reconcileSelection();
        // With a modifier, a press on a grip is the press on the cell beneath it (ADR-0480, section 3).
        const at = grip === undefined ? this.#cellUnder(event) : this.#cellAtGrip(event, grip);
        if (at === undefined) return;
        if (grip === undefined && this.#inRowHeadings(event)) {
            this.#pressRowHeading(event, at.row);
            return;
        }
        this.#answered += 1;
        // A press on a cell while editing may point, and then commits nothing: the keyboard stays in the editor
        // (ADR-0051).
        if (this.#pointPress(event, at)) {
            event.preventDefault();
            // The press is the user's own way back to the edit: a keyboard that had gone to a control on the page
            // comes back with it, to the surface the edit is typed in, its selection what Point wrote (ADR-0058, SH-35).
            const surface = this.#edit === undefined ? undefined : this.#surfaceOf(this.#edit);
            if (surface !== undefined && this.#root.ownerDocument.activeElement !== surface) surface.focus({ preventScroll: true });
            return;
        }
        // While cells are chosen for a Reference, a press that points at nothing commits nothing either: the stage
        // ends by its own Done or Cancel (ADR-0700 section 12).
        if (this.#edit?.dialog?.stage !== undefined) {
            event.preventDefault();
            return;
        }
        // A press past an open editor commits it, as Excel's click-away does; a Reject or a refusal holds it,
        // and the press keeps no meaning of its own: the keyboard stays in the editor (ADR-0034).
        if (!this.#commitEdit()) {
            event.preventDefault();
            this.#invalidate();
            return;
        }
        // A press is a new gesture: a Heading gesture whose release was not heard is over.
        this.#forgetHeadingDrag();
        // A press on the grid ends a release of Tab: the user has come back to it (ADR-0012).
        this.#tabReleased = false;
        if (grabbed !== undefined && this.#startHandleDrag(grabbed)) return;
        const extent = this.#extent;
        const current = this.#held.selection;
        const toggling = this.#toggles(event);
        const next = event.shiftKey ? current.extendTo(at, extent)
            : toggling ? current.toggleRange(at, extent)
                : current.click(at, extent);
        this.#apply(next);
        // A Ctrl+press that took a cell out of the Selection starts no drag.
        this.#setDragging(!(toggling && current.contains(at)));
        this.#invalidate();
    };

    readonly #onDrag = (event: MouseEvent): void => {
        if ((event.buttons & 1) === 0) {
            this.#setDragging(false);
            return;
        }
        // A Heading drag over the header or the cells: only the pointer's column counts (ADR-0050).
        if (this.#headingDrag) {
            if (!this.#headingHears(event)) return;
            this.#moveHeadingDrag(event);
            return;
        }
        if (this.#pointedDrag !== undefined) {
            this.#movePointedDrag(event);
            return;
        }
        if (event.target !== this.#viewport) return;
        const at = this.#cellUnder(event);
        if (at === undefined) return;
        // A grip drag (ADR-0480) scrolls at the edge as a selecting drag does (section 7).
        if (this.#gripDrag !== undefined) {
            this.#moveGripDrag(at);
            const gripY = this.#viewportYOf(event);
            if (gripY !== undefined) this.#updateEdgeBand(event.offsetX - this.#scrollLeftPx, gripY);
            return;
        }
        if (this.#pointDragging) {
            this.#pointDrag(at);
            return;
        }
        if (this.#handleDrag !== undefined ? this.#moveHandlePointer(at) : this.#apply(this.#held.selection.extendTo(at, this.#extent))) this.#invalidate();
        const y = this.#viewportYOf(event);
        if (y !== undefined) this.#updateEdgeBand(event.offsetX - this.#scrollLeftPx, y);
    };

    // A release on the rows is an input answered too, wherever its press was, as the C# core counts it
    // (ADR-0220): it ends a drag begun there or on the header.
    readonly #onRelease = (event: MouseEvent): void => {
        if (event.button !== 0) return;
        this.#answered += 1;
        this.#invalidate();
        this.#releaseActionPress(event);
        this.#releaseMarkPress(event);
    };

    // A drag ends at its release anywhere on the grid, over the header too; released outside it, the next
    // move without the button ends it (#onDrag). Nothing is heard on the document: every grid on the page
    // would hear every drag (ADR-0018).
    readonly #onDragEnd = (event: MouseEvent): void => {
        // Where a Heading drag is released counts as a move: a fast release reaches another column without
        // a move between (ADR-0050, item 1; ADR-0012).
        if (this.#headingDrag && this.#headingHears(event)) this.#moveHeadingDrag(event);
        // A grip drag's release counts as a move: a fast one reaches its cell with no move between (ADR-0480, section 8).
        if (this.#gripDrag !== undefined && event.target === this.#viewport) {
            const at = this.#cellUnder(event);
            if (at !== undefined) this.#moveGripDrag(at);
        }
        // A fill-handle drag is raised where it is released, and over no cell where it was last reached.
        if (this.#handleDrag !== undefined) {
            this.#finishHandleDrag(event.target === this.#viewport ? this.#cellUnder(event) : undefined);
            return;
        }
        this.#setDragging(false);
    };

    // Whether a Heading drag takes this move or release: the Column Headings are what one over the header band is
    // over, so a Row Heading drag learns nothing there, as the C# core refuses it (ADR-0050, item 1).
    #headingHears(event: MouseEvent): boolean {
        return this.#headingAxis !== 'rows' || !(isA(event.target, 'Node') && this.#header.element.contains(event.target));
    }

    // The pointer left the grid: the edge band stops, since outside it no event would contradict a running
    // timer. The drag stands, and the next move without the button ends it (ADR-0008).
    readonly #onLeave = (): void => {
        this.#stopEdgeTimer();
    };

    // The hover band (ADR-0029): the pointer moving onto another row moves it, by the same arithmetic a press
    // goes through; a move within the row it stands on paints nothing. Cells take no pointer events, so a move
    // over the rows lands on the Viewport. Inside it but on an element of its own, the editor or a Consumer's
    // control, the band stands; on the header, a scrollbar or a Row Panel no row is under the pointer, and it goes.
    readonly #onHover = (event: MouseEvent): void => {
        if (event.target !== this.#viewport) {
            if (!(isA(event.target, 'Node') && this.#viewport.contains(event.target)) || this.#rowPanels.contains(event.target)) this.#dropHover();
            return;
        }
        const row = this.#cellUnder(event)?.row;
        if (row === this.#hoverRow) return;
        this.#hoverRow = row;
        this.#invalidate();
    };

    // The pointer leaving the rows, or the rows moving under it, takes the band with it.
    readonly #dropHover = (): void => {
        if (this.#hoverRow === undefined) return;
        this.#hoverRow = undefined;
        this.#invalidate();
    };

    // ---- A flagged cell's message (ADR-0034) -----------------------------------------------------------------

    // The Focus moved: a message open belongs to the cell left and goes at once, and the cell reached is asked
    // about only once the Focus has stood on it for the delay, so a run of arrows across flagged cells asks
    // nothing. Until the delay has run the grid is not settled: whether a message opens is known only then.
    #scheduleMessage(target: CellPosition | undefined): void {
        if (this.#closeMessage()) this.#invalidate();
        this.#cancelMessage?.();
        this.#cancelMessage = undefined;
        if (this.#options.cellMessage === undefined || target === undefined) return;
        this.#cancelMessage = this.#reports.clock.setTimer(() => { this.#onMessageSettled(target); }, popoverDelayMs);
    }

    #onMessageSettled(target: CellPosition): void {
        this.#cancelMessage = undefined;
        if (this.#destroyed) return;
        if (this.#askMessage(target)) this.#invalidate();
        this.#lookSettled();
    }

    // The pointer is heard only for its rest (ADR-0021's fifth entry): each move puts the rest off, and only a
    // pointer stopped over the rows asks about the cell under it. Over the header, a control of its own or the
    // message itself nothing is asked, and what is open stands. A move records where and when; the one timer
    // waits out what is left of the delay, so a pointer crossing the grid arms nothing per event.
    readonly #onRestMove = (event: MouseEvent): void => {
        const resting = this.#restsOn;
        if (event.target !== this.#viewport) {
            const header = this.#headerUnder(event);
            if (header !== undefined && resting !== undefined && 'header' in resting && resting.header === header) return;
            this.#dropRest();
            if (header !== undefined && !this.#options.hideFullText) {
                this.#cancelRest = this.#reports.clock.setTimer(() => {
                    this.#cancelRest = undefined;
                    if (!this.#destroyed) this.#restOn({ header });
                }, popoverDelayMs);
            }
            return;
        }
        // What the pointer has left says no more of itself; the next is shown once it has rested there.
        if (resting !== undefined) {
            const cell = this.#cellUnder(event);
            if (cell === undefined || 'header' in resting || !sameCell(cell, resting)) this.#restOn(undefined);
        }
        if (this.#restAt === undefined) this.#dropRestTimer();
        this.#restAt = { x: event.offsetX, y: event.offsetY, movedAt: this.#reports.clock.now() };
        this.#cancelRest ??= this.#reports.clock.setTimer(this.#onRestWaited, popoverDelayMs);
    };

    readonly #onRestWaited = (): void => {
        this.#cancelRest = undefined;
        const at = this.#restAt;
        if (at === undefined || this.#destroyed) return;
        const still = this.#reports.clock.now() - at.movedAt;
        if (still < popoverDelayMs) {
            this.#cancelRest = this.#reports.clock.setTimer(this.#onRestWaited, popoverDelayMs - still);
            return;
        }
        this.#restAt = undefined;
        this.#onRest(at.x, at.y);
    };

    #dropRest(): void {
        this.#dropRestTimer();
        this.#restAt = undefined;
        this.#restOn(undefined);
    }

    #dropRestTimer(): void {
        this.#cancelRest?.();
        this.#cancelRest = undefined;
    }

    // The whole text of what the pointer rests on is read as it is painted (#paintMessage), so it follows the row, the
    // width and the format under it, and goes where nothing is cut any more.
    #restOn(target: CellPosition | { readonly header: number } | undefined): void {
        if (this.#restsOn === target) return;
        this.#restsOn = target;
        // Where no whole text stands and none is to, nothing on screen moves: a pass would take the Settled Mark off for a
        // pointer at rest, at whatever moment its delay ran out (ADR-0220).
        if (this.#stopEscape !== undefined || (target !== undefined && this.#cutText(target) !== undefined)) this.#invalidate();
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
            if (event.key === 'Escape') this.#dropRest();
        };
        const doc = this.#root.ownerDocument;
        doc.addEventListener('keydown', heard, true);
        this.#stopEscape = () => { doc.removeEventListener('keydown', heard, true); };
    }

    // The column whose header the pointer is over. A header's cells take no pointer of their own, so it is read by arithmetic, as a
    // press on one is; the ▾ takes one, and in a column narrow enough it covers the label it stands beside.
    #headerUnder(event: MouseEvent): number | undefined {
        if (event.target === this.#header.element) return this.#headerColumnAt(event);
        const button = isA(event.target, 'Element') ? event.target.closest('.ex-menu-button') : null;
        const cell = button === null || !this.#header.element.contains(button) ? null : button.closest('.ex-header-cell');
        const at = cell === null ? -1 : Number(cell.getAttribute('aria-colindex')) - 1;
        return at >= 0 && at < this.#options.columns.length ? at : undefined;
    }

    // The whole text of a cell painted cut or as `####`, or of a header whose label is cut, by the widths the grid decides
    // both from, never by a measurement (ADR-0016, ADR-0021): an estimate errs wide, so a text that is cut is never missed.
    #cutText(target: CellPosition | { readonly header: number }): string | undefined {
        if ('header' in target) {
            const column = this.#options.columns[target.header];
            return column !== undefined && this.#headerNeedPx(target.header) > this.#styles.geometry.declaredWidthPxOf(target.header) ? column.header : undefined;
        }
        const row = this.#placeholderMode && this.#bandOf(target.row) === undefined ? undefined : this.#rowAt(target.row)?.row;
        const column = this.#options.columns[target.column];
        const geometry = this.#geometry;
        if (row === undefined || column === undefined || geometry === undefined || !column.paintsValue || column.editor?.kind === 'checkbox') return undefined;
        // A wrapped cell is cut where its text has more lines than its row has room for (ADR-0872).
        const merged = mergedRowOf(this.#state.mergedCells, target.row, { start: target.column, count: 1 }, this.#styles.geometry, this.#placement).pieces.get(target.column);
        const lines = this.#rowFitting?.linesOf(row, column.column.name, merged?.heightPx ?? geometry.heightPxOf(target.row), merged?.declaredWidthPx);
        if (lines !== undefined) return lines.cut ? textFor(column.column, column.column.value(row)) : undefined;
        // A text that runs over the cells beside it is cut where they end too, and is read over any of them (ADR-0874).
        const piece = this.#overhangs(row, target.row, { start: target.column, count: 1 }).get(target.column);
        if (piece !== undefined) {
            const { column: of } = itemAt(this.#options.columns, piece.of);
            return piece.isCut ? textFor(of, of.value(row)) : undefined;
        }
        const { text, painted, decision, widths, columnPx, besidePx } = this.#fitOf(row, target.column, [...this.#painted.values()].find(({ index }) => index === target.row)?.appearance, merged);
        return text !== '' && (decision.isHashed || widths.metrics.estimatePx(painted) + besidePx > columnPx) ? text : undefined;
    }

    #onRest(x: number, y: number): void {
        if (this.#edit !== undefined || this.#dragging) return;
        // Over a Row Heading there is no cell (ADR-0050, item 1).
        if (this.#rowHeadingStyle !== undefined && this.#styles.geometry.isInLead(x, this.#scrollLeftPx)) return;
        const cell = this.#cellAt(x, y);
        if (!this.#options.hideFullText) this.#restOn(cell);
        if (this.#options.cellMessage === undefined) return;
        const settled = this.#settledMessage;
        // Settled on already, whatever it said or has yet to say: a rest on the same cell asks nothing more.
        if (cell === undefined || (settled !== undefined && sameCell(settled.cell, cell))) return;
        // What was open belonged to the cell the pointer left, whether or not this one has anything to say.
        if (this.#closeMessage()) this.#invalidate();
        if (this.#askMessage(cell)) this.#invalidate();
    }

    // Leaving the grid takes the message with it, whichever way it opened.
    readonly #onRestLeave = (): void => {
        this.#dropRest();
        if (this.#closeMessage()) this.#invalidate();
    };

    // The one place the Consumer is asked why (ADR-0034), never while painting, and only for the cell settled on.
    // While an edit is open its own message outranks it, and mid-drag a message would sit under the release.
    // Answers whether a sentence came at once, which the caller has painted.
    #askMessage(target: CellPosition): boolean {
        const ask = this.#options.cellMessage;
        if (ask === undefined || this.#edit !== undefined || this.#dragging) return false;
        const row = this.#rowOf(target)?.row;
        const column = this.#options.columns[target.column]?.column;
        // Settled on whatever it says, and before it is asked: a throw below must not have the next pass ask again.
        // Its row not in hand, or no column there, nothing can be asked: it is asked once both are (#followMessage).
        const settled = { cell: target, row, column: column?.name, text: undefined, awaited: false };
        this.#settledMessage = settled;
        if (row === undefined || column === undefined) return false;
        const said: unknown = ask(row, column);
        if (!isThenable(said)) return this.#answerMessage(settled, column, said);
        // Answered later: opened once answered, where nothing has taken the question away meanwhile (the Focus moved,
        // the pointer left, an edit opened, the cell was asked again about another row). Until then whether a message
        // opens is not known, and the grid is not settled.
        const awaited = { ...settled, awaited: true };
        this.#settledMessage = awaited;
        // oxlint-disable-next-line ex-grid/no-catch -- a failed answer leaves no question out, and the failure is rethrown
        void Promise.resolve(said).then(answer => {
            if (this.#settledMessage !== awaited || this.#destroyed) return;
            // Answered mid-drag, it is as if not asked: the pass the release brings asks again.
            this.#settledMessage = this.#dragging ? { ...settled, row: undefined } : settled;
            this.#invalidate();
            if (!this.#dragging) this.#answerMessage(settled, column, answer);
        }, (error: unknown) => {
            if (this.#settledMessage === awaited && !this.#destroyed) {
                this.#settledMessage = settled;
                this.#invalidate();
            }
            throw error;
        });
        return false;
    }

    // The answer about the cell settled on, and whether it is a sentence. A pass paints it only while the cell still
    // holds the row and the column it is about, and asks again where it does not.
    #answerMessage(settled: SettledMessage<Row>, column: GridColumn<Row>, said: unknown): boolean {
        if (said === undefined || said === '') return false;
        // From an untyped caller anything; a message that is not text would be painted as something it is not.
        if (typeof said !== 'string') {
            throw new TypeError(`Column '${column.name}': cellMessage answers a sentence or undefined, not ${typeof said} (ADR-0034).`);
        }
        this.#settledMessage = { ...settled, text: said };
        return true;
    }

    // Whether the cell settled on still holds the row and the column it was last asked about.
    #messageCurrent(settled: SettledMessage<Row>): boolean {
        return this.#rowAt(settled.cell.row)?.row === settled.row && this.#options.columns[settled.cell.column]?.column.name === settled.column;
    }

    // Rows or columns read again under the cell settled on (ADR-0034's note of 2026-12-09): it is asked about what it
    // holds now, at once, since the Focus or the pointer has already stood there for the delay. So what a user or a
    // script reads under a Focus that did not move never depends on when a read landed (issue #587). Asked once for
    // each row or column that comes to stand there, in the pass that paints it and before its paint.
    #followMessage(): void {
        const settled = this.#settledMessage;
        if (settled === undefined || this.#messageCurrent(settled)) return;
        this.#askMessage(settled.cell);
    }

    // Whether a message was open, or asked about, which it no longer is.
    #closeMessage(): boolean {
        const settled = this.#settledMessage;
        this.#settledMessage = undefined;
        return settled !== undefined && (settled.text !== undefined || settled.awaited);
    }

    // ---- The Cell Editor (ADR-0010, ADR-0034, ADR-0142) ------------------------------------------------------

    // Whether typing can open an edit here: some column edits and somebody hears the intent (ADR-0080). A grid
    // where neither holds is display-only, and keeps the keyboard on its root.
    get #canEdit(): boolean {
        return this.#options.onEdit !== undefined && this.#options.columns.some(({ editable }) => editable);
    }

    // A cell an edit may open on: its column Editable and its row in hand, never mid-fling (ADR-0035), and, where
    // the column asks the row, the row answering yes (ADR-0520).
    #isEditableCell(at: CellPosition): boolean {
        const held = this.#rowInHand(at);
        return held !== undefined && this.#editsIn(at.column, held.row);
    }

    // Whether a column takes an edit in a row: what the Formula Bar asks of the Focus's row, in the Window or named beyond it.
    #editsIn(at: number, row: Row): boolean {
        if (this.#options.onEdit === undefined || at < 0 || at >= this.#options.columns.length) return false;
        const { editable, editableOf } = itemAt(this.#options.columns, at);
        return editable && (editableOf === undefined || editableOf(row));
    }

    // The row an edit on a cell would be of: none while the rows fly past, but for a Pinned Row's (ADR-0004, ADR-0600).
    #rowInHand(at: CellPosition): { readonly row: Row } | undefined {
        return this.#placeholderMode && this.#bandOf(at.row) === undefined ? undefined : this.#rowOf(at);
    }

    // Whether what is typed on a cell waits for its row (ADR-0204's section of 2026-12-25): its column is Editable, and the
    // row, scrolled away from or still being read, is not there to ask or to type into.
    #typingWaitsFor(at: CellPosition): boolean {
        return this.#options.onEdit !== undefined && at.column < this.#options.columns.length && itemAt(this.#options.columns, at.column).editable
            && this.#rowInHand(at) === undefined;
    }

    // Whether typing on a cell opens an edit, now or once its row is there: what the Keyboard Field takes text by.
    #takesTyping(at: CellPosition): boolean {
        return (this.#isEditableCell(at) || this.#typingWaitsFor(at)) && this.#typesInto(at);
    }

    // Tells the Consumer that an edit was asked for on a cell whose column is Editable and whose row answers no
    // (ADR-0650 section 7). A cell that does not edit for any other reason, its column not Editable or its row not
    // in hand, is not told: it looks display-only, and is.
    #tellEditNotOpened(at: CellPosition): void {
        const heard = this.#options.onEditNotOpened;
        if (heard === undefined || this.#options.onEdit === undefined || at.column < 0 || at.column >= this.#options.columns.length) return;
        const column = itemAt(this.#options.columns, at.column);
        if (!column.editable || column.editableOf === undefined) return;
        const held = this.#rowInHand(at);
        if (held === undefined || column.editableOf(held.row)) return;
        heard(at);
    }

    // The row the Window holds at a position, or a Pinned Row the source hands beside it, or none.
    #rowAt(row: number): { readonly row: Row } | undefined {
        const slice = row - this.#state.windowStart;
        if (slice >= 0 && slice < this.#state.window.length) return { row: itemAt(this.#state.window, slice) };
        // A Pinned Row the source hands beside its Window is a row in hand, wherever the Window stands (ADR-0600).
        const pinned = this.#state.pinned?.find(held => held.position === row);
        if (pinned !== undefined) return { row: pinned.row };
        // So is a group row it hands with the rows it stands over (ADR-0711).
        const group = this.#state.groupSpans?.spans.find(span => span.position === row)?.row;
        return group === undefined ? undefined : { row: group };
    }

    // The row at a position of the result: in the Window, or among the rows the source names beyond the rows it hands over,
    // the one an open edit's key follows (ADR-0440 section 5) and the Focus's (ADR-0051's section of 2026-12-25). The Formula
    // Bar shows a cell there, an edit of it is read and lands there, and a Merged Cell is read there (#rowOf); nothing else of
    // the grid reads a row it does not show.
    #heldRowAt(row: number): { readonly row: Row } | undefined {
        const held = this.#rowAt(row);
        if (held !== undefined) return held;
        const beyond = this.#state.beyond?.find(other => other.position === row);
        return beyond === undefined ? undefined : { row: beyond.row };
    }

    // The row in hand that answers for the cell at a position: its own, or, for a Merged Cell that runs on into the Window from a
    // first row above it, that row as the source hands it beyond the Window (ADR-0877 section 4). The cell is in sight then, so
    // the Formula Bar shows it and typing opens it, as they do any other's.
    #rowOf(at: CellPosition): { readonly row: Row } | undefined {
        return this.#state.mergedCells?.at(at) === undefined ? this.#rowAt(at.row) : this.#heldRowAt(at.row);
    }

    // The text an edit opens on: the Consumer's where it declares one, as a Sheet's Entry (ADR-0051), and the
    // value's own otherwise.
    #openingTextAt(at: CellPosition): string {
        const declared = this.#options.cellPaint.editorText;
        const held = declared === undefined ? undefined : this.#heldRowAt(at.row);
        const text = declared === undefined || held === undefined ? undefined : declared(held.row, itemAt(this.#options.columns, at.column).column);
        if (text !== undefined) return text;
        const { editor, column } = itemAt(this.#options.columns, at.column);
        const row = editor === undefined ? undefined : this.#heldRowAt(at.row);
        const entry = editor === undefined || row === undefined ? undefined : openingEntry(editor, column.value(row.row), this.#options.culture);
        return entry ?? this.#entryAt(at);
    }

    // Whether an edit of the cell is typed: a cell painted as a checkbox opens no editor, and is written by a press on it
    // or Space (ADR-0850).
    #typesInto(at: CellPosition): boolean {
        return itemAt(this.#options.columns, at.column).editor?.kind !== 'checkbox';
    }

    // What reading an entry needs of the grid (ADR-0850).
    #entryContext(choices: readonly string[] | undefined): EntryContext {
        return { culture: this.#options.culture, temporal: this.#options.temporal, words: id => this.#labelOf(id), choices };
    }

    // What the edit's text reads as, where its column declares its editor (ADR-0850). The text it opened on is never
    // refused: a cell that held it before is not made wrong by an edit that changed nothing.
    #entryReading(edit: OpenEdit<Row>, column: ResolvedColumn<Row>, text: string): EntryReading | undefined {
        if (column.editor === undefined) return undefined;
        const reading = readEntry(column.editor, column.column, text, this.#entryContext(edit.choices?.listed));
        return reading.kind === 'refused' && text === edit.untypedText ? { kind: 'read', value: undefined } : reading;
    }

    // Asks for the choices of the row an edit opens on (ADR-0850), once: answered later, the list is shown as they come.
    #askChoices(at: CellPosition, row: Row): EditChoices | undefined {
        const { editor, column } = itemAt(this.#options.columns, at.column);
        if (editor?.kind !== 'choice') return undefined;
        const answer = choicesOf(editor, row, column.name);
        if (!isThenable(answer)) return { listed: answer, asked: undefined };
        const choices: EditChoices = {
            listed: undefined,
            asked: Promise.resolve(answer).then(later => {
                choices.listed = checkedChoices(later, column.name);
                const edit = this.#edit;
                if (this.#destroyed || edit?.choices !== choices) return;
                this.#showChoices(edit, this.#editorText(edit));
                this.#invalidate();
            }),
        };
        return choices;
    }

    // Shows the choices `text` narrows the list to, and marks the one a commit would write (ADR-0850): the one the text
    // names, else the first where nothing else may be written. An empty text marks none, so Enter over it writes a
    // Blank; and the text the edit opened on narrows nothing, so the list opens whole.
    #showChoices(edit: OpenEdit<Row>, text: string): void {
        this.#completionSeen = { text, caret: this.#caretOf(edit) };
        this.#completion = undefined;
        this.#completionAsked += 1;
        this.#invalidate();
        const listed = edit.choices?.listed;
        const editor = itemAt(this.#options.columns, edit.cell.column).editor;
        if (listed === undefined || editor?.kind !== 'choice') return;
        const opening = text === edit.untypedText;
        const found = opening ? listed : choicesFor(listed, text);
        if (found.length === 0) return;
        const named = text.trim() === '' ? undefined : choiceNamed(found, text);
        const at = named !== undefined ? found.indexOf(named) : opening || text.trim() === '' || editor.allowOther === true ? -1 : 0;
        // The list is a run of the choices found that holds the marked one, never more than it can hold at once.
        const from = at < mostChoicesListed ? 0 : Math.min(at, found.length - mostChoicesListed);
        const shown = found.slice(from, from + mostChoicesListed);
        const hint = shown.length === found.length ? undefined : new EditorHint({
            text: filledWords(this.#labelOf(columnEditorLabelIds.moreChoices), { shown: String(shown.length), count: String(found.length) }),
        });
        const candidates = shown.map(choice => ({ label: choice, insert: choice, start: 0, length: text.length }));
        this.#completion = { answer: new EditorCompletion(hint === undefined ? { candidates } : { candidates, hint }), selected: at === -1 ? -1 : at - from };
    }

    // Puts the choice a commit writes into the editor (ADR-0850): the one the list marks, or the one the text names but
    // for its letters' case. False while the choices are still on their way: the commit is pending, and `again` makes it
    // once they have come.
    #settleChoice(edit: OpenEdit<Row>, retake: boolean, again: () => boolean): boolean {
        const { choices } = edit;
        if (choices === undefined) return true;
        const name = itemAt(this.#options.columns, edit.cell.column).column.name;
        if (choices.listed === undefined) {
            this.#pend(defined(choices.asked, 'the choices a commit waits for'), {
                controller: new AbortController(), edit, phase: 'verdict', cancelled: () => { this.#commitCancelled(edit, name); },
            }, retake, again, () => {
                // Nothing can judge the text, so it is held with the reason; a new edit asks again (ADR-0850 section 3).
                if (this.#edit === edit) this.#holdEdit(edit, this.#labelOf(columnEditorLabelIds.choicesNotArrived));
            });
            return false;
        }
        const shown = this.#completionListOpen() ? this.#completion : undefined;
        const text = this.#editorText(edit);
        const marked = shown === undefined || shown.selected === -1 ? undefined : itemAt(shown.answer.candidates, shown.selected).insert;
        const editor = itemAt(this.#options.columns, edit.cell.column).editor;
        const chosen = marked ?? (editor?.kind === 'choice' && editor.allowOther !== true ? choiceNamed(choices.listed, text) : undefined);
        if (chosen !== undefined && chosen !== text) this.#writeEditText(edit, chosen, chosen.length, chosen.length);
        this.#closeCompletion();
        return true;
    }

    // ↑ or ↓ in a number's editor that declares a step (ADR-0850): whether it stepped, or had a step to refuse.
    #stepNumber(edit: OpenEdit<Row>, up: boolean): boolean {
        const { editor } = itemAt(this.#options.columns, edit.cell.column);
        if (editor?.kind !== 'number' || editor.step === undefined) return false;
        const text = this.#editorText(edit);
        const stepped = steppedText(editor, text, up, this.#options.culture);
        if (stepped !== undefined && stepped !== text) this.#writeEditText(edit, stepped, stepped.length, stepped.length);
        return true;
    }

    // ---- The calendar under a date's editor (ADR-0851) ------------------------------------------------------

    // A key while a date is edited: Alt+↓ chooses from the calendar, opened again if it was closed, and the arrows and
    // their kin then move the day, which is written to the field as they go; Escape ends it, giving back the text it
    // began on. Every other key ends the choosing and is the editor's own. Whether the key was the calendar's.
    #calendarKey(edit: OpenEdit<Row>, canonical: string): boolean {
        const { calendar } = edit;
        const { editor, column } = itemAt(this.#options.columns, edit.cell.column);
        if (calendar === undefined || editor?.kind !== 'date') return false;
        const text = this.#editorText(edit);
        const context = this.#entryContext(undefined);
        const read = dayOfEntry(column, text, context);
        if (canonical === 'Alt+ArrowDown') {
            calendar.open = true;
            calendar.month = undefined;
            calendar.choosing ??= { from: text };
            this.#writeDay(edit, dayWithin(read ?? calendar.today, editor));
            return true;
        }
        if (canonical === 'Escape' && calendar.open) {
            const { choosing } = calendar;
            calendar.open = false;
            calendar.choosing = undefined;
            if (choosing !== undefined && choosing.from !== text) this.#writeEditText(edit, choosing.from, choosing.from.length, choosing.from.length);
            this.#invalidate();
            return true;
        }
        const to = calendar.choosing === undefined || read === undefined ? undefined : dayByKey(canonical, read, calendarCulture(this.#options.culture.name).weekStart, editor);
        if (to === undefined) return false;
        calendar.month = undefined;
        this.#writeDay(edit, to);
        return true;
    }

    // Writes a day into the editor, the time its text held kept.
    #writeDay(edit: OpenEdit<Row>, day: IsoDay): void {
        const { column } = itemAt(this.#options.columns, edit.cell.column);
        const text = this.#editorText(edit);
        const next = entryOfDay(column, text, day, this.#entryContext(undefined));
        if (next !== text) this.#writeEditText(edit, next, next.length, next.length);
        this.#completionSeen = { text: next, caret: next.length };
        this.#invalidate();
    }

    // A day pressed: written, as a press on a choice writes it, the Focus staying on its cell.
    #chooseDay(day: IsoDay): void {
        const edit = this.#edit;
        if (edit?.calendar === undefined || this.#pending !== undefined) return;
        this.#answered += 1;
        this.#writeDay(edit, day);
        this.#commitEdit(false);
        this.#invalidate();
    }

    // A press on the calendar's button to another month: what is shown, and nothing of the edit.
    #turnCalendar(months: number): void {
        const edit = this.#edit;
        if (edit?.calendar === undefined) return;
        const to = monthAfter(this.#calendarMonth(edit, edit.calendar), months);
        if (to === undefined) return;
        edit.calendar.month = to;
        this.#invalidate();
    }

    #calendarMonth(edit: OpenEdit<Row>, calendar: EditCalendar): CalendarMonth {
        const { year, month } = calendar.month ?? dayOfEntry(itemAt(this.#options.columns, edit.cell.column).column, this.#editorText(edit), this.#entryContext(undefined)) ?? calendar.today;
        return { year, month };
    }

    // The calendar, where the completion list would stand: the two never do together, a date's editor completing nothing.
    #paintCalendar(): void {
        const edit = this.#edit;
        const box = this.#calendarBox;
        const { editor, column } = edit === undefined ? { editor: undefined, column: undefined } : itemAt(this.#options.columns, edit.cell.column);
        const place = edit?.calendar?.open === true ? this.#completionPlaceOf(edit) : undefined;
        if (edit?.calendar === undefined || editor?.kind !== 'date' || column === undefined || place === undefined) {
            box.element.remove();
            return;
        }
        const chosen = dayOfEntry(column, this.#editorText(edit), this.#entryContext(undefined));
        const { min, max } = editor;
        box.paint({
            month: this.#calendarMonth(edit, edit.calendar), chosen: chosen !== undefined && dayAllowed(chosen, editor) ? chosen : undefined, today: edit.calendar.today,
            bounds: { ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }) }, culture: calendarCulture(this.#options.culture.name),
            previousLabel: this.#labelOf(columnEditorLabelIds.previousMonth), nextLabel: this.#labelOf(columnEditorLabelIds.nextMonth),
        });
        this.#standUnderEditor(box.element, edit, place);
        const field = this.#surfaceOf(edit);
        if (field === undefined) return;
        writeAttribute(field, 'aria-controls', box.gridId);
        if (edit.calendar.choosing !== undefined && chosen !== undefined) writeAttribute(field, 'aria-activedescendant', box.dayId(chosen));
    }

    // The entry a cell holds where the Consumer declares none: the painted text, or an unformatted number whole
    // (ADR-0006, note of 2026-10-26).
    #entryAt(at: CellPosition): string {
        const held = this.#heldRowAt(at.row);
        if (held === undefined) return '';
        const { column } = itemAt(this.#options.columns, at.column);
        return entryFor(column, column.value(held.row));
    }

    // The text a cell paints: what an edit opens on in Caret, and what a commit is told it saw and replaced.
    #paintedTextAt(at: CellPosition): string {
        const held = this.#heldRowAt(at.row);
        if (held === undefined) return '';
        const { column } = itemAt(this.#options.columns, at.column);
        return textFor(column, column.value(held.row));
    }

    // The cell a key pressed with nothing selected starts at: the first on screen (ADR-0012), in the first
    // Pinned Column, or the first scrollable column painted; with neither, there is no column at all.
    #firstVisibleCell(): CellPosition | undefined {
        const visible = this.#visible;
        if (visible === undefined) return undefined;
        const scrollable = this.#scrollable;
        return cellPosition(visible.start, this.#styles.geometry.pinnedCount > 0 || scrollable === undefined ? 0 : scrollable.start);
    }

    // Opens the Cell Editor on the Focus, placing one by the first key's rule where there is none (ADR-0012),
    // holding `typed`, or the cell's text where none was typed. A cell that does not edit opens nothing.
    // Whether the key is answered: opened, or thrown away with the Selection it was aimed at.
    #tryOpenEdit(mode: OpenEdit<Row>['mode'], typed: string | undefined): boolean {
        this.#reconcileSelection();
        if (this.#discardedAim()) return true;
        const extent = this.#extent;
        if (extent.rowCount <= 0 || extent.columnCount <= 0) return false;
        let selection = this.#held.selection;
        if (selection.isEmpty) {
            const start = this.#firstVisibleCell();
            if (start === undefined) return false;
            selection = selection.click(start, extent);
        }
        const focus = defined(selection.focus, 'the Focus of a Selection that is not empty');
        if (this.#typingRefused) return true;
        if (this.#typingWaitsFor(focus) && this.#typesInto(focus)) {
            this.#apply(selection);
            this.#takeOnceRowHere(focus, () => { this.#tryOpenEdit(mode, typed); });
            return true;
        }
        if (!this.#isEditableCell(focus)) {
            this.#tellEditNotOpened(focus);
            return false;
        }
        if (!this.#typesInto(focus)) return false;
        this.#apply(selection);
        if (typed === undefined) this.#startEdit(focus, mode, this.#openingTextAt(focus), 'cell', true);
        else this.#startEdit(focus, mode, typed);
        return true;
    }

    // Typing aimed at the Focus while its row is not in hand (ADR-0204's section of 2026-12-25): a wheel took it out of the
    // Window, or it is still being read. The cell is brought into view, as an edit opening brings it, which asks for its row,
    // and `take` is the input's turn once the row is there; the inputs made meanwhile are held behind it, as behind a Pending
    // Commit, so all of it lands as it would had the row been in hand. What it was aimed at is checked again then: a Selection
    // dropped since throws it away and is told (ADR-0142), and a row that did not come, or another cell that has the Focus by
    // now, takes none of it, which is said.
    #takeOnceRowHere(at: CellPosition, take: () => void): void {
        // Asked and not answered with the row, the range is asked again: typing is a new gesture, and is told to be made again.
        if (this.#lastRaised?.answered === true && !this.#state.loading) this.#lastRaised = undefined;
        const [drops, sequence] = [this.#drops, this.#sequence()];
        const turn: HeldInput = {
            kind: 'turn',
            take: () => {
                this.#reconcileSelection();
                if (drops !== this.#drops) {
                    this.#droppedAim = this.#lastDrop;
                    this.#discardedAim();
                    return;
                }
                const focus = this.#held.selection.focus;
                if (focus === undefined || !sameCell(focus, at) || sequence !== this.#sequence() || this.#rowInHand(at) === undefined) {
                    this.#typingRefused = true;
                    this.#sayRefusal(this.#labelOf(typingNotTakenId));
                    return;
                }
                take();
            },
        };
        const retaking = this.#retaking;
        this.#retaking = turn;
        this.#typingAwaitsRow = true;
        this.#revealTyped(at);
        try {
            this.#pend(this.#focusRowAnswered(), { controller: new AbortController(), edit: undefined, phase: 'work', cancelled: () => undefined }, true, () => {
                this.#typingAwaitsRow = false;
                return true;
            });
        } finally {
            this.#retaking = retaking;
        }
    }

    // The cell typed on brought whole into the Viewport, and followed by the page (ADR-0204).
    #revealTyped(at: CellPosition): void {
        this.#revealAndFollow(at, true);
    }

    // Typing aimed at a Selection the rows or the source took away since it was painted is thrown away, never
    // opened on the first cell of an order the user has not seen; the Consumer hears it once (ADR-0142, decided
    // 2026-10-08). Whether there was such an aim.
    #discardedAim(): boolean {
        const dropped = this.#droppedAim;
        if (dropped === undefined) return false;
        if (!dropped.told && dropped.focus !== undefined && (this.#isEditableCell(dropped.focus) || this.#typingWaitsFor(dropped.focus))) {
            dropped.told = true;
            this.#options.onEditDiscarded?.(dropped.reason);
        }
        return true;
    }

    // Whether a cell's text, opened as `text`, is edited on lines (ADR-0879): in a wrapped column always, and elsewhere
    // where the text has a line break, which an input would drop. An entry its column reads (a choice, a day, a number of
    // ADR-0850) is one line, wrapped or not.
    #editedOnLines(row: Row, { column, editor }: ResolvedColumn<Row>, text: string): boolean {
        return hasLines(text) || (editor === undefined && this.#rowFitting?.wrapsCell(row, column.name) === true);
    }

    #startEdit(at: CellPosition, mode: OpenEdit<Row>['mode'], opening: string, surface: OpenEdit<Row>['surface'] = 'cell', onOwnText = false,
        framed = false): void {
        // An edit opening ends the Copied Range, as an edit ends Excel's copy mode (ADR-0170), and a flagged cell's
        // message, which the editor's own outranks from here on (ADR-0034).
        this.#copied = undefined;
        this.#refusedInEdit = false;
        this.#closeMessage();
        // The cell's own editor opens over its cell brought whole into the Viewport, clear of the header band and the
        // Pinned Columns, as Excel scrolls to the active cell when typing begins (ADR-0204's section of 2026-12-12): a
        // wheel or the scrollbar may have left the Focus under them, or away. Then it is followed as reaching its cell
        // is: the page brings it into the window at the nearest edge once it is painted, while the keyboard is still
        // this grid's. A Formula Bar edit is typed where the user already is, and moves nothing.
        const focus = this.#held.selection.focus;
        if (surface === 'cell' && focus !== undefined && sameCell(focus, at)) this.#revealTyped(at);
        const doc = this.#root.ownerDocument;
        const resolved = itemAt(this.#options.columns, at.column);
        const { column, editor } = resolved;
        // A checkbox's write is typed by nobody: the core's own field stands in for it (ADR-0850).
        const checks = editor?.kind === 'checkbox';
        const declared = checks ? undefined : this.#options.chrome?.cellEditor;
        const held = defined(this.#heldRowAt(at.row), 'the row an edit opens on');
        const lines = this.#editedOnLines(held.row, resolved, opening);
        const text = fieldLines(opening);
        // A Chrome's cellEditor draws the field in a box of the core's (ADR-0390); it hands the field over once
        // drawn, and the keyboard owed is given then, as to the core's own.
        const slot: SlottedEditor | undefined = declared === undefined ? undefined : new SlottedEditor(doc, declared,
            { column: column.name, columnType: column.type, initialText: text },
            (): CellEditorView => {
                const edit = this.#edit;
                if (edit === undefined || edit.slot !== slot) throw new Error('Internal: the cell editor\'s view is read while its edit is not open.');
                return { mode: edit.mode, error: edit.error, pending: this.#pending !== undefined && this.#pending.edit === edit, lines: edit.lines };
            },
            (control, preventScroll, owed) => {
                if (this.#edit?.slot !== slot) return;
                if (owed) this.#focusEditor();
                else this.#takeChromeFocus(control, preventScroll, false);
            },
            () => { if (this.#edit?.slot === slot) this.#endEdit(undefined); },
            // A field drawn anew while the commit is pending takes no input either (ADR-0380 section 3); the pass marks
            // it as the editor stands.
            field => {
                const edit = this.#edit;
                if (edit?.slot !== slot) return;
                field.readOnly = this.#pending !== undefined && this.#pending.edit === edit;
                this.#invalidate();
            });
        const element = slot?.box ?? doc.createElement(lines ? 'textarea' : 'input');
        element.className = 'ex-editor';
        if (slot === undefined) builtInEditor(element).value = text;
        // The software keyboard of digits where the platform has one. iOS's has no minus sign, so a column that takes a
        // negative number keeps the whole keyboard (ADR-0850).
        if (slot === undefined && editor?.kind === 'number' && editor.min !== undefined && editor.min >= 0) element.inputMode = 'decimal';
        this.#hearEditor(element, slot);
        const rowKey = this.#source.rowKey;
        const dialog = framed ? this.#editDialog(at) : undefined;
        const opened: OpenEdit<Row> = {
            dialog,
            cell: at, mode, element, slot, lines, source: this.#source, columnNames: this.#columnNames, sequence: this.#sequence(),
            key: rowKey === undefined ? undefined : keyOf(rowKey, held.row, 'The row an edit opens on'),
            seenText: this.#paintedTextAt(at), openedOn: held.row, openedBeyond: this.#rowOf(at) === undefined, error: undefined,
            awaits: this.#userWritesOver(at), rebaseOwed: false, surface, untypedText: onOwnText ? text : undefined,
            set: this.#rowSet, awayRow: undefined, leftInOrder: true,
            // Opened with the caret at the end of its text, where the editor puts it as it takes the keyboard.
            history: new EditHistory({ text, start: text.length, end: text.length }),
            choices: this.#askChoices(at, held.row),
            calendar: itemAt(this.#options.columns, at.column).editor?.kind === 'date' ? { open: true, month: undefined, choosing: undefined, today: browserDay() } : undefined,
        };
        this.#edit = opened;
        // The editor takes the keyboard in the task that opened it, with the caret placed by the core at the end
        // of the opening text: a key typed next lands in it whenever the pass paints, never in the Keyboard
        // Field behind it (the spine's sixth rule). The pass then sets it over its cell.
        this.#editorFocusOwed = !checks;
        const nodes = this.#paintEditor();
        // Over a Pinned Row it is put in the row's band, where the pass holds it (ADR-0600).
        // Ahead of the rows' box, as the pass stands it, and never inside it (ADR-0610).
        const band = this.#editorBand;
        const container = band?.element ?? this.#viewport;
        const rowsBox = band?.rows ?? this.#rows;
        for (const node of nodes) {
            if (!node.isConnected) container.insertBefore(node, rowsBox.parentNode === container ? rowsBox : null);
        }
        if (dialog !== undefined) {
            this.#scroller.after(dialog.frame);
            this.#hearVisualViewport();
        }
        slot?.open();
        if (!checks) this.#focusEditor();
        this.#tellEditing();
        this.#invalidate();
        // Its References are asked of the opening text now, where an answer refused is refused (ADR-0057).
        this.#colouring();
        // A character typed onto the cell is typing, and is asked about; an edit opened on the cell's text is not,
        // until the user types or moves the caret in it (ADR-0051). Opened by a press into the Formula Bar, the caret
        // is where the press put it, not known until the field reports it.
        if (opened.choices !== undefined) {
            this.#showChoices(opened, text);
        } else if (mode === 'overwrite') {
            this.#requestCompletion(this.#edit, true, text.length);
        } else {
            this.#closeCompletion();
            this.#completionSeen = { text, caret: surface === 'bar' ? -1 : text.length };
        }
        this.#tellPointState();
    }

    // The editor's own events, heard on the core's field or on the box a Chrome draws its field in.
    #hearEditor(element: HTMLElement, slot: SlottedEditor | undefined): void {
        // One uncommitted text in two places: what is typed in the cell is shown in the bar (ADR-0051), and a
        // press back into the cell types there again. Heard on the box a Chrome draws in, as its field's events rise.
        element.addEventListener('input', this.#onEditorTyped);
        // An undo or a redo asked of its field is the edit's own history's (ADR-0380 section 3's note of 2026-11-07).
        element.addEventListener('beforeinput', this.#onEditorInputAsked);
        element.addEventListener('focusin', this.#onEditorFocused);
        // A caret moved by the field's own keys or a press inside its text (ADR-0051), heard as they rise from a
        // Chrome's field too.
        element.addEventListener('keyup', this.#onEditorCaret);
        element.addEventListener('mouseup', this.#onEditorCaret);
        // A composition ended in either surface is a step of the edit's history of its own.
        element.addEventListener('compositionend', this.#onEditComposed);
        // The coloured text is laid over the core's own field only, whose text it is measured to match (ADR-0057).
        if (slot === undefined) this.#hearSurface(builtInEditor(element));
    }

    // Alt+Enter in an edit (ADR-0879): a line break where its text stands on lines, and where the Consumer wraps the cell
    // that takes one (ADR-0873), the edit then becoming one of lines. It is asked for by the key alone, so no composition
    // stands in the field that goes.
    #breakLine(edit: OpenEdit<Row>): void {
        if (!edit.lines) {
            edit.lines = true;
            if (edit.slot === undefined) this.#takeLines(edit);
            this.#bar.takeLines();
        }
        const field = this.#surfaceOf(edit);
        if (isA(field, 'HTMLTextAreaElement')) {
            typeText(field, '\n', 'insertLineBreak');
            return;
        }
        // A Chrome that has drawn an `input` shows the break as a space until it draws a text area, if it does: the text is
        // the core's, and holds the break whatever is typed meanwhile.
        const { text, start, end } = this.#editState(edit);
        this.#writeEditText(edit, `${text.slice(0, start)}\n${text.slice(end)}`, start + 1, start + 1);
        edit.slot?.review();
        this.#afterTyping(edit);
        this.#invalidate();
    }

    // The core's own field for an edit, an input, replaced by a text area holding the same text, selection and keyboard.
    #takeLines(edit: OpenEdit<Row>): void {
        const was = builtInEditor(edit.element);
        const made = this.#root.ownerDocument.createElement('textarea');
        made.className = was.className;
        made.value = was.value;
        made.readOnly = was.readOnly;
        this.#hearEditor(made, undefined);
        edit.element = made;
        // Beside the old one first, so that the keyboard goes from field to field and never leaves the grid.
        was.after(made);
        this.#paintEditor();
        handOver(was, made);
        was.remove();
    }

    // The editing dialog for an edit opened by touch on `at` (ADR-0045 Q11, ADR-0700 section 9): named as the field is,
    // by its cell; the field goes in its middle, a message about the edit below it, and Cancel and OK after. A press on
    // a button keeps the keyboard where it is, in the field, so the software keyboard stays up; its click then cancels
    // as Escape does, or commits as Enter does without moving the Focus. The buttons' clicks take their turn as every
    // click does (ADR-0240).
    #editDialog(at: CellPosition): EditDialog {
        const doc = this.#root.ownerDocument;
        const make = (tag: string, className: string): HTMLElement => {
            const made = doc.createElement(tag);
            made.className = className;
            return made;
        };
        const frame = make('div', 'ex-edit-dialog');
        frame.setAttribute('role', 'dialog');
        const name = this.#labelOf(gridLabelIds.cellEditor)
            .replaceAll('{column}', itemAt(this.#options.columns, at.column).header).replaceAll('{row}', this.#rowNumbered(at.row));
        const title = make('div', 'ex-edit-dialog-title');
        title.id = `${this.#ids}edit-dialog-title`;
        title.textContent = name;
        frame.setAttribute('aria-labelledby', title.id);
        const field = make('div', 'ex-edit-dialog-field');
        const said = make('div', 'ex-edit-dialog-said');
        const actions = make('div', 'ex-edit-dialog-actions');
        const button = (id: string, run: () => void): HTMLButtonElement => {
            const made = doc.createElement('button');
            made.className = `ex-edit-dialog-button ex-${id}`;
            made.setAttribute('type', 'button');
            made.textContent = this.#labelOf(id);
            made.addEventListener('mousedown', keepKeyboard);
            pressedOnLift(made, () => {
                if (this.#edit?.dialog?.frame !== frame || made.disabled) return;
                this.#answered += 1;
                run();
                this.#invalidate();
            });
            return made;
        };
        // Where the grid points, Select cells opens the stage of choosing a Reference (ADR-0045 Q14, ADR-0700 section 12).
        const { pointAt, referenceText } = this.#options.point;
        const point = pointAt === undefined || referenceText === undefined ? undefined
            : button(gridLabelIds.editDialogPoint, () => { this.#enterReferenceStage(); });
        const ordinary = [
            ...(point === undefined ? [] : [point]),
            button(gridLabelIds.editDialogCancel, () => { this.#endEdit(undefined); }),
            button(gridLabelIds.editDialogCommit, () => { this.#commitEdit(); }),
        ];
        const staged = [
            button(gridLabelIds.editDialogPointCancel, () => { this.#leaveReferenceStage(false); }),
            button(gridLabelIds.editDialogPointDone, () => { this.#leaveReferenceStage(true); }),
        ];
        actions.append(...ordinary);
        frame.append(title, field, said, actions);
        return { frame, field, said, title, name, actions, point, ordinary, staged, stage: undefined, openedFrom: this.#framedFrom };
    }

    // Raises the key when it is declared (ADR-0050, item 14), and answers whether it was: the key then means nothing
    // more to the core, in either state, and the browser does nothing with it either. Nothing is reconciled first:
    // an open edit is left exactly as it was, and the Selection is the one the grid holds at the key.
    #raiseDeclaredKey(event: KeyboardEvent, press: KeyPress): boolean {
        const heard = this.#options.onDeclaredKey;
        const key = canonicalKey(press);
        if (heard === undefined || !this.#options.declaredKeys.has(key)) return false;
        this.#taken(event);
        const pressed: GridDeclaredKeyPress = Object.freeze({
            key, editOpen: this.#edit !== undefined, selection: this.#held.selection, rowSequenceVersion: this.#handedVersion(),
        });
        // An answer still out takes the key's place in the Input Order: every input made after the key is held until it
        // settles, as behind Blazor's awaited OnDeclaredKey (ADR-0240's note of 2026-10-19). A failure the handler throws
        // is thrown here, and one its promise rejects with reaches the page as that rejection, unheard.
        const answer = heard(pressed);
        if (isThenable(answer)) void this.#placeWork(() => answer, undefined, undefined);
        return true;
    }

    // A key typed in the Cell Editor: the mode's own keys are the grid's, and every other is the field's
    // (ADR-0010). Escape cancels, F2 switches the mode, Ctrl+Enter fills, and the rest commit and then do what
    // they do with no edit open: Enter and Tab cycle, and Overwrite's arrows move or extend (ED-2).
    #onEditorKey(event: KeyboardEvent, press: KeyPress, edit: OpenEdit<Row>): void {
        const canonical = canonicalKey(press);
        // A caret the field moved since Point wrote ends pointing before the key is decided (ADR-0051).
        this.#settlePointCaret(edit);
        // F4 is taken while an edit is open where the Consumer rewrites References, and only then (ADR-0051).
        if (canonical === 'F4' && this.#options.point.cycleReference !== undefined) {
            this.#taken(event);
            this.#cycleReferenceKey(edit, this.#options.point.cycleReference);
            return;
        }
        // Ctrl+Z and Ctrl+Y walk the edit's own history, whatever a list or Point shows (ADR-0380 section 3's note of
        // 2026-11-07). Taken here, not left for the browser to ask through beforeinput: the browser asks only while its
        // own history has a step, and after an undo of the grid's its redo has none.
        const step = resolveKey(press).kind;
        if (step === 'undo' || step === 'redo') {
            this.#taken(event);
            this.#walkHistory(edit, step === 'redo');
            return;
        }
        // Alt+↓ shows a list of choices closed by Escape again, and ↑ and ↓ step a number in Caret (ADR-0850).
        if (edit.choices !== undefined && canonical === 'Alt+ArrowDown') {
            this.#taken(event);
            this.#showChoices(edit, this.#editorText(edit));
            return;
        }
        if (this.#calendarKey(edit, canonical)) {
            this.#taken(event);
            return;
        }
        if (edit.mode === 'caret' && (canonical === 'ArrowUp' || canonical === 'ArrowDown') && this.#stepNumber(edit, canonical === 'ArrowUp')) {
            this.#taken(event);
            return;
        }
        // A list for another text or caret than the field's is asked again before the key is decided against it.
        if (this.#completionListOpen() && this.#completionMoved(edit)) this.#requestCompletion(edit);
        const listed = this.#completionListOpen();
        const overPoint = listed && this.#completionOverPoint(edit);
        // Alt+Enter breaks the line, as in Excel; in the editing dialog, whose OK commits and whose software keyboard has
        // no Alt, Enter does (ADR-0879).
        if ((canonical === 'Alt+Enter' && (this.#options.breaksLines || (edit.lines && isA(event.target, 'HTMLTextAreaElement'))))
            || (canonical === 'Enter' && edit.lines && edit.dialog !== undefined && !listed && isA(event.target, 'HTMLTextAreaElement'))) {
            this.#taken(event);
            this.#breakLine(edit);
            return;
        }
        const keys = listed ? overPoint ? 'completionOverPoint' : 'completion'
            : edit.mode === 'caret' ? 'editing' : edit.mode === 'overwrite' ? 'overwrite' : this.#pointedFromOutside ? 'pointed' : 'point';
        if (!editingKeysByMode[keys].includes(canonical)) {
            this.#scrollingKeyInField(event, canonical);
            return;
        }
        if (listed && this.#completionKey(canonical, overPoint)) {
            this.#taken(event);
            this.#invalidate();
            return;
        }
        if (this.#pointKey(canonical, edit)) {
            this.#taken(event);
            this.#invalidate();
            return;
        }
        this.#taken(event);
        switch (canonical) {
            case 'Escape':
                // The uncommitted text was the grid's, and goes with the editor (ADR-0007).
                this.#endEdit(undefined);
                return;
            case 'F2':
                this.#f2(edit);
                // The key's one effect is the mode, which nothing on screen but the field's look says: the live region
                // says it, once per press (ADR-0580).
                if (!this.#refusedInEdit) {
                    this.#say(this.#labelOf(editorModeLabelIds[edit.mode]));
                    this.#describesMode = true;
                }
                this.#invalidate();
                return;
            case 'Control+Enter':
                this.#commitFill(edit);
                return;
            case 'Control+f':
            case 'Control+F':
            case 'Control+h':
            case 'Control+H':
                // Find and Replace are disabled while a cell is being edited (ADR-0055, ADR-0332 §2), and the
                // browser's own would search only the painted rows.
                return;
            default:
                this.#commitAndKey(press);
        }
    }

    // A key left to an editor surface that the browser would scroll the grid with is answered here (ADR-0010's note
    // of 2026-09-30, ticket 32): scrolled away, the edited cell left the painted rows. PageUp and PageDown, which move
    // no caret in a one-line field, do nothing on every platform, and Home and End, bound to a scroll where Command is
    // the primary key, place the caret or, with Shift, extend the selection as they do elsewhere. The keys the core
    // claims, Home and End in Overwrite and Point, stay the core's.
    #scrollingKeyInField(event: KeyboardEvent, canonical: string): void {
        if (canonical === 'PageUp' || canonical === 'PageDown') {
            this.#taken(event);
            return;
        }
        const field = event.target;
        if (this.#metaIsPrimary && appleCaretKeys.has(canonical) && (isA(field, 'HTMLInputElement') || isA(field, 'HTMLTextAreaElement'))) {
            this.#taken(event);
            keyDefault(field, event, true);
        }
    }

    // Commits, and then does what the key does with no edit open (ADR-0010, ED-2). A held commit keeps the
    // key no meaning of its own (ADR-0034); a commit that left no Selection, its handler having moved the
    // order, moves nothing and places nothing from the first cell on screen (ADR-0011).
    #commitAndKey(press: KeyPress): void {
        if (!this.#commitEdit()) return;
        this.#reconcileSelection();
        if (this.#held.selection.isEmpty) return;
        const action = resolveKey(press);
        if (movingKinds.has(action.kind)) this.#moveByKey(action, press.key);
    }

    /**
     * A commit leaves the grid as an Edit Intent and nothing else (ADR-0007): the painted value does not change
     * until the source hands over a new row instance. True once no edit stands; false when a Reject or a
     * refusal held the editor, or a Discard ended the edit (ADR-0774), whose gesture then keeps no meaning of its own (ADR-0034), and false while the
     * commit is pending (ADR-0380): its gesture is taken again once it lands. `retake` is false for a commit made
     * by the Consumer's own call, whose caller is told and has no gesture to take again. `judged` is a verdict
     * answered later, with the signal it was handed: the commit is taken again against the rows as they stand
     * then, and the verdict is not asked again.
     */
    #commitEdit(retake = true, judged?: { readonly verdict: EditVerdict; readonly controller: AbortController }): boolean {
        // One commit at a time (ADR-0142): nothing is committed, nor placed after it, while another is pending. Work of
        // the Consumer's out is no commit: with no edit open there is nothing to commit, and a command it calls as it
        // lands is taken (ADR-0240 section 6).
        if (this.#pending !== undefined && (this.#pending.phase === 'verdict' || this.#pending.phase === 'intent' || this.#edit !== undefined)) return false;
        const edit = this.#edit;
        if (edit === undefined) return true;
        // Made on the newest rows the source holds: one that gathers live changes puts them out now
        // (ADR-0142 D5). What they did to the edit is answered here, by the row the commit goes to.
        this.#source.publishGathered?.();
        this.#reconcileSelection();
        if (this.#edit !== edit) return true;
        const column = itemAt(this.#options.columns, edit.cell.column);
        const name = column.column.name;
        const landing = this.#landingOf(edit);
        if (landing.kind === 'discard') {
            this.#endEdit(landing.reason);
            return true;
        }
        if (landing.kind === 'refused') {
            this.#holdEdit(edit, undefined);
            this.#options.onRefused?.({ kind: 'commit', reason: landing.reason, cell: edit.cell, column: name });
            return false;
        }
        // Asked again, not assumed from when the editor opened: a Consumer may revoke the declaration
        // mid-edit, and `editable` means a write may land here (ADR-0035).
        const heard = this.#options.onEdit;
        if (!column.editable || heard === undefined) {
            this.#endEdit('columnNoLongerEditable');
            return true;
        }
        const { row } = landing;
        // The row is asked again too, as it stands where the commit lands: another version of it may have come
        // in under the editor, and one that answers no takes no write (ADR-0520 section 2).
        if (column.editableOf !== undefined && !column.editableOf(row)) {
            this.#endEdit('cellNoLongerEditable');
            return true;
        }
        // The choice the list marks is what is written, and choices still on their way are waited for (ADR-0850).
        if (!this.#settleChoice(edit, retake, () => this.#edit === edit && this.#commitEdit(retake, judged))) return false;
        // The calendar has said its day, and a reason the commit is held for stands where it stood (ADR-0851).
        if (edit.calendar !== undefined) {
            edit.calendar.open = false;
            edit.calendar.choosing = undefined;
        }
        const text = this.#committedText(edit);
        const entry = this.#entryReading(edit, column, text);
        if (entry?.kind === 'refused') {
            this.#holdEdit(edit, entry.message);
            return false;
        }
        const controller = judged?.controller ?? new AbortController();
        // The Consumer's judgement, at the one moment a veto is still possible (ADR-0034), now or later (ADR-0380).
        const verdict = judged?.verdict ?? this.#verdictOf(column, row, text, controller,
            { edit, cancelled: () => { this.#commitCancelled(edit, name); } }, retake,
            answered => this.#edit === edit && this.#commitEdit(retake, { verdict: answered, controller }));
        if (verdict === undefined) return false;
        if (verdict.kind === 'reject') {
            this.#holdEdit(edit, verdict.message);
            return false;
        }
        // Dropped on the user's word to the Consumer, as Escape drops it: the gesture keeps no meaning (ADR-0774).
        if (verdict.kind === 'discard') {
            this.#endEdit(undefined);
            return false;
        }
        // The commit lands over whatever the cell paints now, and the intent says what the user saw of it
        // (ADR-0142). A flag raises the intent unchanged: the mark comes back through what the cell shows.
        this.#supersedeFill();
        // Away, the cell is not painted: what it holds is read from the edit's own row as the grid last held it, so a
        // change made to that row is told as any other is (LV-11), and no cell shown is the user's write (ADR-0331 §5).
        // A row the Consumer replaced with another instance while away is not seen: the grid holds no Window of it.
        const away = this.#away(edit);
        const replaced = away ? textFor(column.column, column.column.value(row)) : this.#paintedTextAt(landing.cell);
        const intent = new GridEditIntent(row, name, text, edit.seenText, replaced, controller.signal, entry?.value);
        // The user's own write (D1), noted before the Consumer hears it, and taken back if refused.
        const written = this.#noteUserWrite(away ? [] : [fromCorners(landing.cell, landing.cell)]);
        const answer = this.#heardNow(() => heard(intent), failed => { this.#intentAnswered(intent, written, failed); });
        if (answer !== undefined) {
            this.#pend(answer, {
                controller, edit, phase: 'intent',
                cancelled: () => {
                    this.#intentAnswered(intent, written, true);
                    this.#commitCancelled(edit, name);
                },
                answersCancel: () => intent.answeringCancel,
                answeredBeforeCancel: landed => { if (landed && !intent.refused) this.#sayRefusal(this.#labelOf(commitAlreadyLandedId)); },
            }, retake, () => {
                this.#intentAnswered(intent, written, false);
                return this.#editLanded(edit, intent, landing.cell);
            }, () => { this.#intentAnswered(intent, written, true); });
            return false;
        }
        return this.#editLanded(edit, intent, landing.cell);
    }

    // A column's verdict on `text` for `row` (ADR-0034), or none yet: answered with a promise, the commit is pending,
    // and `again` takes it up with the verdict once it comes, against the rows as they stand then (ADR-0380).
    #verdictOf(column: ResolvedColumn<Row>, row: Row, text: string, controller: AbortController,
        pending: Pick<PendingCommit<Row>, 'edit' | 'cancelled'>, retake: boolean, again: (verdict: EditVerdict) => boolean): EditVerdict | undefined {
        const { validate, name } = column.column;
        const given: unknown = validate === undefined ? { kind: 'accept' } : validate(row, text, controller.signal);
        if (!isThenable(given)) return checkedVerdict(given, name);
        this.#pend(given, { ...pending, controller, phase: 'verdict' }, retake, answer => again(checkedVerdict(answer, name)));
        return undefined;
    }

    // A Consumer's handler heard (ADR-0142, ADR-0380 section 2): answered now, `answered` ends the time to refuse in
    // at once, told whether the handler threw; answered with a promise, that is handed back, and the caller ends it
    // once the promise settles.
    #heardNow(hear: () => unknown, answered: (failed: boolean) => void): PromiseLike<unknown> | undefined {
        let answer: unknown;
        let returned = false;
        try {
            answer = this.#asOneStep(hear);
            returned = true;
        } finally {
            if (!returned || !isThenable(answer)) answered(!returned);
        }
        return isThenable(answer) ? answer : undefined;
    }

    // The Consumer has answered an Edit Intent, a paste intent or a fill intent: the time to refuse in ends, what the source gathered
    // while it wrote is put out (D5), and the user's write is taken back where it was refused, cancelled or its handler
    // failed.
    #intentAnswered(intent: { seal(): void; readonly refused: boolean }, written: UserWrite, failed: boolean): void {
        intent.seal();
        this.#source.publishGathered?.();
        this.#userWriteAnswered(written, failed || intent.refused);
    }

    // An intent answered and not refused ends the edit as committed; refused, it holds the editor. A source or
    // columns the Consumer handed over while it answered are the commit's own doing: accepted, the edit ends as
    // committed; refused, the editor cannot stand over rows or columns the grid no longer shows, and the edit is
    // discarded with the reason (ADR-0142). Neither raises a notice: its cell would name a position among rows or
    // columns the grid no longer shows. Nor does a commit away whose answer did not hand its own rows back, for the
    // same reason (ADR-0331 §5).
    #editLanded(edit: OpenEdit<Row>, intent: GridEditIntent<Row>, cell: CellPosition): boolean {
        const outlived = this.#outlivedBy(edit);
        const refusal = intent.refusalMessage;
        const amongItsRows = !this.#away(edit) || this.#viewAhead?.set === edit.set;
        if (refusal === undefined || outlived !== undefined) {
            this.#endEdit(refusal === undefined ? undefined : outlived);
            if (refusal === undefined && outlived === undefined && amongItsRows) {
                this.#raiseOverwriteNotice(cell, intent.column, intent.seenText, intent.replacedText);
            }
            return true;
        }
        this.#holdEdit(edit, refusal);
        return false;
    }

    // A commit the user cancelled while its answer was out (ADR-0380 section 3): the editor stays with the text, and
    // the cancel is said aloud and raised, as a refused commit is.
    #commitCancelled(edit: OpenEdit<Row>, column: string): void {
        if (this.#edit === edit) this.#holdEdit(edit, undefined);
        this.#sayRefusal(this.#labelOf(commitCancelledId));
        this.#options.onRefused?.({ kind: 'commit', reason: 'cancelled', cell: edit.cell, column });
    }

    // ---- A Pending Commit (ADR-0380 section 3) ------------------------------------------------------------
    //
    // A verdict, or the Consumer's answer to an intent, may be a promise. While it is out the commit is pending:
    // the root carries a stamp, set in the handler of the gesture that committed, so the next input's handler sees
    // it however fast it follows; the editor stands read-only with its text and the keyboard; and every input made
    // meanwhile is held, in the order it was made, and taken once the answer has come, against what it left. Typed
    // fast or slow, the same inputs end with the same cells (spine rule 6). An Escape whose keydown sees the stamp
    // cancels instead: an input that acts ahead of its turn (ADR-0240 section 12).

    // A commit's answer is out. `answered` takes it, against the rows as they stand then, and says whether the
    // commit landed: the gesture that made it is then taken again, where `retake` allows, and the held inputs after
    // it. `failed` takes back what an answer that failed leaves, and the failure is rethrown once they are taken.
    #pend<T>(answer: PromiseLike<T>, pending: Pick<PendingCommit<Row>, 'controller' | 'edit' | 'phase' | 'cancelled' | 'underWay' | 'answersCancel' | 'answeredBeforeCancel'>, retake: boolean,
        answered: (value: T) => boolean, failed?: () => void): void {
        const input = this.#input;
        const trigger: HeldInput | undefined = !retake ? undefined
            : this.#retaking ?? (input !== undefined && input.eventPhase !== Event.NONE ? heldEvent(input) : undefined);
        // The field that holds the keyboard takes no input of its own either, so no IME starts in it meanwhile.
        const holder = typedField(this.#keyboardHolder());
        const stilled = holder === undefined || (pending.edit !== undefined && this.#inEditor(pending.edit, holder)) ? undefined : holder;
        this.#pendingStamps += 1;
        const out: PendingCommit<Row> = { ...pending, stamp: this.#pendingStamps, trigger, held: [], stilled };
        this.#pending = out;
        this.#root.setAttribute('data-ex-pending-commit', String(out.stamp));
        this.#markPending(out, true);
        this.#showSettled(false);
        this.#invalidate();
        // oxlint-disable-next-line ex-grid/no-catch -- a failed answer holds nothing: the inputs are taken, and the failure rethrown
        void Promise.resolve(answer).then(value => {
            if (!this.#unpend(out)) return;
            if (out.cancelling === true) {
                // The cancel came after the handler had answered (ED-34): its answer is taken, the gesture that made the
                // commit keeps no meaning, as the Escape's turn closes nothing, and which happened is said.
                let landed = false;
                try {
                    landed = answered(value);
                    out.answeredBeforeCancel?.(landed);
                } finally {
                    this.#afterAnswer(out, false);
                }
                return;
            }
            this.#retaking = out.trigger;
            let landed = false;
            try {
                landed = answered(value);
            } finally {
                this.#retaking = undefined;
                this.#afterAnswer(out, landed);
            }
        }, (error: unknown) => {
            if (!this.#unpend(out)) return;
            if (out.cancelling === true && error === out.controller.signal.reason) {
                // The cancel came in time: nothing was written, and it is said as a cancel is (ED-34).
                try {
                    out.cancelled();
                } finally {
                    this.#afterAnswer(out, false);
                }
                return;
            }
            try {
                failed?.();
            } finally {
                this.#afterAnswer(out, false);
            }
            throw error;
        });
    }

    // The answer is in, or the commit cancelled: the stamp goes, and the editor takes input again. False where the
    // commit was no longer pending: cancelled already, its editor taken away, or the grid destroyed.
    #unpend(out: PendingCommit<Row>): boolean {
        if (this.#pending !== out || this.#destroyed) return false;
        this.#pending = undefined;
        this.#root.removeAttribute('data-ex-pending-commit');
        this.#markPending(out, false);
        this.#invalidate();
        return true;
    }

    // The editor of a Pending Commit, and the field that holds the keyboard, take no input of their own, and the
    // editor says it is busy (ADR-0380 section 3).
    #markPending(out: PendingCommit<Row>, pending: boolean): void {
        // The Keyboard Field goes back to what its cell takes, which the row that came meanwhile may have settled.
        if (out.stilled !== undefined) out.stilled.readOnly = pending || (out.stilled === this.#keyField && !this.#keyFieldTakesText());
        const edit = out.edit;
        if (edit === undefined) return;
        const field = this.#editorField(edit);
        if (field !== undefined) field.readOnly = pending;
        if (pending) edit.element.setAttribute('aria-busy', 'true');
        else edit.element.removeAttribute('aria-busy');
        edit.slot?.review();
    }

    // What an answer leaves to take: the gesture, where the commit landed, and the inputs held behind it. A commit
    // that goes on pending, its intent now out, keeps them waiting.
    #afterAnswer(out: PendingCommit<Row>, landed: boolean): void {
        const next = this.#pending;
        if (next !== undefined) {
            next.held.push(...out.held);
            if (next.trigger !== out.trigger) dropTrigger(out.trigger);
            return;
        }
        if (!landed) dropTrigger(out.trigger);
        this.#takeAgain(landed && out.trigger !== undefined ? [out.trigger, ...out.held] : out.held);
    }

    // The held inputs taken in their order. One that makes another commit pending holds the rest behind it. Those that
    // could not be taken are said, once.
    #takeAgain(inputs: readonly HeldInput[]): void {
        let lost = false;
        for (let i = 0; i < inputs.length && !this.#destroyed; i++) {
            const next = this.#pending;
            if (next !== undefined) {
                next.held.push(...inputs.slice(i));
                break;
            }
            if (!this.#takeTyped(itemAt(inputs, i))) lost = true;
        }
        this.#typingRefused = false;
        if (this.#destroyed) return;
        if (lost) this.#sayRefusal(this.#labelOf(heldInputLostId));
        this.#lookSettled();
    }

    // One held input taken at its turn, and the field it typed into noted, so leaving the field commits that text as
    // the browser would have had the user typed it (ADR-0210). Text put in with no key lands on the field it was put in;
    // the rest where the keyboard is. The Keyboard Field's text and the built-in Cell Editor's are the grid's own, which
    // it hears as they are typed.
    #takeTyped(input: HeldInput): boolean {
        const holder = this.#keyboardHolder();
        const put = input.kind === 'event' && input.event.type === 'beforeinput' && isA(input.event.target, 'Element') && input.event.target.isConnected
            ? input.event.target : holder;
        const edit = this.#edit;
        const own = put === this.#keyField || (edit !== undefined && edit.slot === undefined && put === this.#editorField(edit));
        const field = own ? undefined : typedField(put);
        const before = field?.value;
        // Text put into the field that holds the keyboard goes through the browser's own editing, which commits it itself.
        const byBrowser = field !== undefined && editsAsTyped(field);
        const taken = this.#takeOne(input);
        if (field !== undefined && before !== undefined && field.isConnected && field.value !== before) this.#heldText.typed(field, before, byBrowser);
        return taken;
    }

    // One held input, taken at its turn where it lands now. A key, typed text and the clipboard's commands go to
    // what holds the keyboard; a press to where it was made. An event made again has no default of its own, so
    // what the browser would have done with one the page left alone is done here: a field types or moves its caret,
    // a control is pressed, Tab moves on, a press focuses. False for one that cannot be taken again.
    #takeOne(input: HeldInput): boolean {
        const holder = this.#keyboardHolder();
        const field = typedField(holder);
        const grids = holder === this.#root || holder === this.#keyField;
        switch (input.kind) {
            case 'paste': {
                const { flavours } = input;
                if (!grids) {
                    if (field !== undefined && flavours !== undefined) typeText(field, flavours.text, 'insertFromPaste');
                } else if (flavours === undefined) {
                    this.#refuse({ kind: 'paste', reason: 'unreadable' });
                } else {
                    this.#pasteFlavours(flavours.text, flavours.html);
                }
                return true;
            }
            case 'copy':
            case 'cut':
                if (field !== undefined && !grids) this.#fieldCopy(field, input.kind === 'cut');
                // The grid's copy, by the asynchronous route a menu's takes: the event that carried data is gone.
                // The grid has no cut of its own (ADR-0005).
                else if (grids && input.kind === 'copy') this.#commandCopy(false);
                return true;
            case 'turn':
                input.take();
                return true;
            case 'event':
                break;
        }
        const { event } = input;
        if (isA(event, 'CompositionEvent') && event.type === 'compositionend') {
            // A composition held whole is taken as its text (ADR-0380 section 3).
            if (field !== undefined && event.data !== '') typeText(field, event.data, 'insertText');
            return true;
        }
        // A key held had its default prevented, so no text followed it: text put in a field while input was held came
        // with no key, a drop, a dictation or an automation's fill, and is put in again (ADR-0380 section 3).
        if (event.type === 'beforeinput' && isA(event, 'InputEvent') && !event.isComposing && !event.inputType.includes('Composition')) {
            const target = typedField(isA(event.target, 'Element') && event.target.isConnected ? event.target : holder);
            // An undo or a redo asked by the browser's menu, in an open edit: its history's (ADR-0380 section 3's note
            // of 2026-11-07).
            const walk = target === undefined ? undefined : this.#historyOf(target);
            if (walk !== undefined && isHistoryInput(event.inputType)) {
                walk(event.inputType === 'historyRedo');
                return true;
            }
            return target !== undefined && inputDefault(target, event) !== 'lost';
        }
        if (event.type === 'compositionstart' || event.type === 'compositionupdate' || event.type === 'beforeinput' || event.type === 'input') {
            return true;
        }
        let again = eventAgain(event, input.offset);
        if (isA(event, 'KeyboardEvent')) {
            // A key an IME was composing carries none of its text: it cannot be typed again.
            if (event.type === 'keydown' && isImeKey(event)) return false;
            this.#heldText.handOn(holder, event, () => holder.dispatchEvent(again));
            if (event.type !== 'keydown' || again.defaultPrevented) return true;
            const done = field === undefined ? 'none' : keyDefault(field, event, this.#metaIsPrimary, this.#historyOf(field));
            return (done === 'none' ? elementDefault(holder, event) : done) !== 'lost';
        }
        // A press lands where it was made. A pass may have painted that control anew since: it lands then on what stands
        // at the same point, and on nothing where nothing of the grid's does.
        let target = event.target;
        const letThrough = this.#letThrough.get(event);
        if (letThrough !== undefined) {
            this.#pressesWaiting.splice(this.#pressesWaiting.indexOf(letThrough), 1);
            if (this.#pressFocusing === letThrough) this.#pressFocusing = undefined;
            // Its drag has run, and may have taken what it pressed away: the press is not made again on what stands there
            // since.
            if (!isA(target, 'Element') || !target.isConnected) return true;
        }
        if (!isA(target, 'Element') || !target.isConnected) {
            const doc = this.#root.ownerDocument;
            const under = isA(event, 'MouseEvent') && typeof doc.elementFromPoint === 'function' ? doc.elementFromPoint(event.clientX, event.clientY) : null;
            target = under !== null && this.#inInputRoot(under) ? under : null;
            // Its offsets were into what it pressed: into what stands there now, the browser works them out from the point.
            again = eventAgain(event, undefined);
        }
        if (!isA(target, 'Element')) return false;
        target.dispatchEvent(again);
        if (event.type !== 'mousedown' || again.defaultPrevented) return true;
        if (letThrough === undefined) {
            pressedControl(target)?.focus({ preventScroll: true });
            return true;
        }
        // A press let through for its drag gives the keyboard back to what it pressed, only while the keyboard is still
        // the instance's or on nothing: a click elsewhere since put it where the user wanted it. Where its default left
        // the keyboard there already, the product hears now the focus it was kept from (ADR-0362).
        const doc = this.#root.ownerDocument;
        const active = doc.activeElement;
        if (active !== null && active !== doc.body && !this.#inInputRoot(active)) return true;
        const control = labelledControl(target);
        if (control === undefined) return true;
        const told = letThrough.kept && control === active;
        control.focus({ preventScroll: true });
        if (told) control.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        return true;
    }

    // What holds the keyboard in the grid now: what has DOM focus inside the Input Root, the grid or a surface of the
    // product's around it, or, where the keyboard has left it, what the grid would hand it to (ADR-0080).
    #keyboardHolder(): HTMLElement {
        let active = this.#root.ownerDocument.activeElement;
        // A press let through for its drag moved DOM focus ahead of its turn: until that turn, the keyboard is where it
        // was pressed from, unless an answer since moved it on (ADR-0362).
        const waiting = this.#pressesWaiting[0];
        if (waiting !== undefined && active === waiting.control && waiting.from !== null && waiting.from.isConnected) active = waiting.from;
        if (isA(active, 'HTMLElement') && (this.#root.contains(active) || this.#inProductSurface(active))) return active;
        const edit = this.#edit;
        if (edit !== undefined && edit.element.isConnected) return this.#editorField(edit) ?? edit.element;
        return this.#keyField.isConnected ? this.#keyField : this.#root;
    }

    // A copy or a cut in a text field, taken at its turn: its selected text goes to the clipboard as the field's own
    // copy would put it, and a cut deletes it.
    #fieldCopy(field: HTMLInputElement | HTMLTextAreaElement, cut: boolean): void {
        const start = selectionOf(field, 'start');
        const end = selectionOf(field, 'end');
        if (start === end) return;
        const text = field.value.slice(start, end);
        // oxlint-disable-next-line ex-grid/no-catch -- a field's copy the browser refused is said, as the grid's own is; anything else is rethrown
        void this.#reports.writeClipboard(this.#root, Promise.resolve(fieldCopyFlavours(text))).then(undefined, (error: unknown) => {
            if (this.#destroyed) return;
            if (typeof error === 'object' && error !== null && Reflect.get(error, 'name') === 'NotAllowedError') {
                this.#refuse({ kind: 'copy', reason: 'clipboardUnavailable' });
                return;
            }
            throw error;
        });
        if (cut) typeText(field, '', 'deleteByCut');
    }

    // Every input on the Input Root, heard ahead of everything in it; one not in this grid's order passes. With no
    // commit pending an input in the grid is noted as the input under way, and one on a surface around it is that
    // surface's; while one is, it is held in its turn, nothing inside hearing it and the browser's own meaning
    // prevented, and an Escape cancels the commit instead. A move with no button down is the hover's, and passes. A clipboard
    // key keeps its default, which is the copy, cut or paste event held in its turn after it.
    readonly #onInput = (event: Event): void => {
        const pending = this.#pending;
        if (!this.#holds(event)) return;
        if (pending === undefined) {
            if (isA(event.target, 'Node') && this.#root.contains(event.target)) this.#input = event;
            // The repeats of an Escape that cancelled are that Escape's, and close nothing (ADR-0012).
            if (isA(event, 'KeyboardEvent') && event.type === 'keydown') {
                if (event.repeat && event.key === 'Escape' && this.#escapeCancelled) {
                    event.stopImmediatePropagation();
                    event.preventDefault();
                    return;
                }
                if (!event.repeat) this.#escapeCancelled = false;
            }
            return;
        }
        if (isA(event, 'MouseEvent') && event.type === 'mousemove' && event.buttons === 0) return;
        event.stopImmediatePropagation();
        // The release of a press let through for its drag: the focus its default made is the product's again to hear.
        if (event.type === 'mouseup') this.#pressFocusing = undefined;
        // Cancellable work placed is what the stamp names, so an Escape cancels it first, behind a commit too (ADR-0240
        // section 12); with none, a commit's Escape cancels the commit, and work no Escape cancels holds it as a key.
        const workPlaced = this.#works.some(work => work.tooLate !== undefined);
        if (cancelsPending(event) && (workPlaced || pending.phase !== 'work')) {
            event.preventDefault();
            if (workPlaced) this.#cancelWork(pending, isA(event, 'KeyboardEvent') && event.repeat);
            else this.#cancelPending(pending);
            return;
        }
        // A press the browser may drag from keeps its default, from which the browser starts the drag: a press whose
        // default is prevented starts none. The product hears it, and the focus its default made, only at its turn
        // (ADR-0362 and its note of 2026-10-26).
        if (startsDrag(event, within => this.#inInputRoot(within))) {
            const press: LetThroughPress = { from: this.#root.ownerDocument.activeElement, control: pressedControl(event.target), kept: false };
            this.#letThrough.set(event, press);
            this.#pressesWaiting.push(press);
            this.#pressFocusing = press;
        } else if (event.cancelable && !isClipboardKey(event)) {
            event.preventDefault();
        }
        if (isA(event, 'MouseEvent') && this.#holdRowCommand(event, pending)) return;
        pending.held.push(heldInputOf(event));
    };

    // The focus the default of a press let through for its drag gave the control it pressed, kept from the product until
    // the press's turn, behind the inputs held before it (ADR-0362's note of 2026-10-26).
    readonly #onPressFocused = (event: FocusEvent): void => {
        const press = this.#pressFocusing;
        if (press === undefined || press.control === undefined || event.target !== press.control) return;
        event.stopImmediatePropagation();
        press.kept = true;
    };

    // A drag started: the default of the press it started from has done its focusing, and a focus an earlier answer
    // moves during the drag is the product's to hear.
    readonly #onDragStarted = (): void => {
        this.#pressFocusing = undefined;
    };

    // A row Action or row Mark click held behind earlier input (ADR-0240's note of 2026-10-19): its row is noted now,
    // at the click, with a Mark's painted state, as is the row of its press, and followed while it waits; at its turn it
    // acts on that row, or is refused where the row left the Window meanwhile. Never looked for again in the DOM,
    // where another row's button may stand by then. Its press and release are held as any are, and mean nothing more
    // at their turn. True where the click was one of these, and is taken care of.
    #holdRowCommand(event: MouseEvent, pending: PendingCommit<Row>): boolean {
        const target = event.target;
        if (!isA(target, 'Element')) return false;
        const action = this.#actionButtons.get(target);
        const box = this.#markBoxes.has(target);
        if (action === undefined && !box) return false;
        if (event.type === 'mousedown') {
            if (action !== undefined) this.#onActionPress(event);
            else this.#onMarkPress(event);
            return false;
        }
        if (event.type !== 'click') return false;
        let press: PressedRow<Row> | undefined;
        let act: (pressed: PressedRow<Row>, left: boolean) => void;
        if (action !== undefined) {
            press = this.#actionPress?.button === target ? this.#actionPress.pressed : undefined;
            act = (pressed, left) => { this.#pressButton(pressed, action, left); };
        } else {
            press = this.#markPress?.box === target ? this.#markPress.pressed : undefined;
            const marked = this.#markBoxes.get(target) !== true;
            act = (pressed, left) => { this.#pressRowMark(pressed, marked, left); };
        }
        this.#actionPress = undefined;
        this.#markPress = undefined;
        const pressed = press ?? this.#pressedRowOf(target);
        if (pressed === undefined) return true;
        // A row the Window no longer holds at the click is lost already, though its button is still painted.
        const command: HeldRowCommand<Row> = { pressed, left: this.#leftTheWindow(pressed), act };
        this.#heldRowCommands.add(command);
        pending.held.push(this.#rowCommandTurn(command));
        return true;
    }

    // A held row command's turn. An open edit is committed first, as for a click made now: a commit whose answer is out
    // keeps the command, followed still, as the gesture it takes again once it lands.
    #rowCommandTurn(command: HeldRowCommand<Row>): HeldInput {
        const turn: HeldInput = {
            kind: 'turn',
            take: () => {
                const retaking = this.#retaking;
                this.#retaking = turn;
                let committed: boolean;
                try {
                    committed = this.#answerRowCommand();
                } finally {
                    this.#retaking = retaking;
                }
                // A commit whose answer is out takes this turn again once it lands; one held by a Reject or a refusal
                // ends the command, which keeps no meaning of its own.
                if (!committed && this.#pending?.trigger === turn) return;
                this.#heldRowCommands.delete(command);
                if (!committed) return;
                command.act(command.pressed, command.left);
            },
            dropped: () => { this.#heldRowCommands.delete(command); },
        };
        return turn;
    }

    // A click on a row command, answered: the stamp counts it, and an open edit is committed first, as any click away
    // does. False where a Reject, a refusal or an answer still out holds the edit, and the click keeps no meaning of its
    // own, or waits for that answer.
    #answerRowCommand(): boolean {
        this.#answered += 1;
        this.#invalidate();
        return this.#commitEdit();
    }

    // Whether a row command's row is gone from the Window, where the source it was made on is still bound: one a
    // replaced source painted is refused as that at its turn. Without a Row Key, a new instance at the position it was
    // pressed at, under the order it was pressed under, is that row's new version, and the row has not left (ADR-0140).
    #leftTheWindow(pressed: PressedRow<Row>): boolean {
        if (pressed.source !== this.#source) return false;
        const now = this.#pressedRowNow(pressed);
        return 'refused' in now && now.refused === 'rowLeftTheWindow';
    }

    // A new Window: a held row command whose row it no longer holds has lost it for good (ADR-0240's note of
    // 2026-10-19). One made on what a replaced source painted is refused as that at its turn.
    #noteRowsLeft(): void {
        for (const command of this.#heldRowCommands) {
            if (!command.left && this.#leftTheWindow(command.pressed)) command.left = true;
        }
    }

    // Whether an input is in this grid's order (ADR-0240 ticket 04): any made in the grid; on the product's surfaces
    // around it, in its Input Root and not inside another grid's or another Input Root, a key, typed text or a
    // clipboard command, and a press only on a control that claims it (`data-ex-claims`), as the C# script holds
    // them. A press on any other control there keeps its own default, which a press taken again could not bring about.
    #holds(event: Event): boolean {
        const { target } = event;
        if (!isA(target, 'Node')) return false;
        if (this.#root.contains(target)) return true;
        if (!this.#inProductSurface(target)) return false;
        if (!isA(event, 'MouseEvent')) return true;
        const element = isA(target, 'Element') ? target : target.parentElement;
        const claimant = element?.closest('[data-ex-claims]');
        return claimant !== null && claimant !== undefined && this.#inInputRoot(claimant);
    }

    // Whether a node stands in the Input Root, or on a surface that joined it from elsewhere on the page.
    #inInputRoot(node: Node): boolean {
        return this.#inputRoot.contains(node) || [...joinedTo(this.#inputRoot).surfaces].some(surface => surface.contains(node));
    }

    // Whether a node stands on a surface of the product's own around the grid: in its Input Root or on one that joined
    // it, and in no other grid, Input Root or other product's surface inside it.
    #inProductSurface(node: Node): boolean {
        if (this.#inputRoot === this.#root || !this.#inInputRoot(node)) return false;
        const element = isA(node, 'Element') ? node : node.parentElement;
        const nearest = element?.closest<HTMLElement>('[data-ex-input-root], [data-ex-input-surface], .ex-grid');
        return nearest === this.#inputRoot || (nearest !== null && nearest !== undefined && joinedTo(this.#inputRoot).surfaces.has(nearest));
    }

    // Escape on a Pending Commit (ADR-0380 section 3). Its keydown saw the stamp, so the answer has not been taken:
    // the signal is aborted, nothing is written, and the cancel is said. The editor stays with the text, the inputs
    // held before the Escape are taken in it, and the Escape's own turn closes nothing, its repeats included.
    #cancelPending(pending: PendingCommit<Row>): void {
        this.#escapeAnswered = true;
        this.#escapeCancelled = true;
        this.#answered += 1;
        // A handler that answers a cancel says whether it came in time (ED-34): the signal is aborted and the commit
        // stays pending, holding the inputs after the Escape, until it settles. A second Escape meanwhile adds nothing.
        if (pending.phase === 'intent' && pending.answersCancel?.() === true) {
            if (pending.cancelling === true) return;
            pending.cancelling = true;
            pending.controller.abort();
            return;
        }
        if (!this.#unpend(pending)) return;
        pending.controller.abort();
        pending.cancelled();
        dropTrigger(pending.trigger);
        this.#takeAgain(pending.held);
    }

    // ---- Work of the Consumer's in the Input Order (ADR-0240 sections 6 and 12, ADR-0330 section 10) ----------
    //
    // A command of the Consumer's that no input of the grid's made — a file opened from a button outside it, a save —
    // takes one place in the order: after every input made so far, before any made after it, which are held while its
    // promise is out as they are behind a Pending Commit and taken once it ends, against what it left. Cancellable
    // work is named by the stamp from the moment it is placed until it ends, and an Escape whose keydown sees it
    // cancels it: the input that acts ahead of its turn, decided by what the keydown sees and never by when the work
    // ends. The work decides when it lands; an Escape that came too late is answered in its own turn.

    /**
     * Runs `handling`, work of the Consumer's that no input of the grid's made, in its place in the Input Order
     * (ADR-0240 section 6): at once when nothing is pending, else after the inputs held so far. While the promise it
     * answers is out, every input made in the grid is held, in its order, and taken once it settles; an Escape is held
     * too, and does what it was typed to do. Once the grid is destroyed it runs nothing.
     */
    inOrder(handling: (turn: GridTurn) => void | PromiseLike<void>): Promise<void> {
        return this.#inOrderWithin(handling, undefined);
    }

    /**
     * Runs `handling` in its place in the Input Order as `inOrder` does, and lets the user cancel it with Escape
     * (ADR-0240 section 12, ADR-0330 section 10). From this call until it ends the stamp names it
     * (`data-ex-work-placed`) and no longer says an Escape leaves the grid; from its turn until it ends the root is busy
     * (`aria-busy`), names it (`data-ex-work`) and is painted as a paste under way is. A plain Escape whose keydown sees
     * it placed aborts `handling`'s signal, the first such work's not aborted yet, and does nothing else; one that finds
     * every placed work aborted already is answered as that work ends. The work decides when it lands: up to that point
     * it looks at the signal and rejects with the signal's reason once aborted; past it, it lands whatever the signal
     * says. An Escape that found the work landed is answered in its own turn by `cancelledTooLate(true)`, one that found
     * nothing to cancel by `cancelledTooLate(false)`. Destroying the grid aborts the signal, and work still waiting
     * never runs.
     *
     * @returns True once the work has landed; false when it rejected with its aborted signal's reason, or never ran.
     *   Any other failure is the promise's.
     * @throws Error Called while cancellable work's handling is being called: one Escape could not say which it cancels.
     */
    cancellableInOrder(handling: (signal: AbortSignal) => void | PromiseLike<void>, cancelledTooLate: (landed: boolean) => void): Promise<boolean> {
        return this.#cancellableWithin(handling, cancelledTooLate, () => undefined);
    }

    // The grid's inOrder and a turn's, the turn's placed `within` the work it was handed to.
    #inOrderWithin(handling: (turn: GridTurn) => void | PromiseLike<void>, within: (() => PlacedWork) | undefined): Promise<void> {
        if (typeof handling !== 'function') throw new TypeError('inOrder takes the work as a function (ADR-0240).');
        return this.#placeWork((_signal, work) => handling(this.#turnOf(work)), undefined, within?.()).then(() => undefined);
    }

    #cancellableWithin(
        handling: (signal: AbortSignal) => void | PromiseLike<void>, cancelledTooLate: (landed: boolean) => void, within: () => PlacedWork | undefined,
    ): Promise<boolean> {
        if (typeof handling !== 'function' || typeof cancelledTooLate !== 'function') {
            throw new TypeError('cancellableInOrder takes the work and what says a cancel came too late, as functions (ADR-0240).');
        }
        const outer = within();
        if (this.#workStarting) {
            throw new Error('Cancellable work cannot be placed while cancellable work starts: one Escape could not say which it cancels. Place it once the work under way has ended (ADR-0240).');
        }
        return this.#placeWork(handling, cancelledTooLate, outer);
    }

    // The turn handed to `work`: what is placed through it starts at once, inside the work's turn, while that work has
    // not ended (ADR-0240 section 6).
    #turnOf(work: PlacedWork): GridTurn {
        const within = (): PlacedWork => {
            if (work.ended !== undefined) throw new Error('This turn has ended: place the work with the grid\'s own inOrder (ADR-0240 section 6).');
            return work;
        };
        return {
            inOrder: handling => this.#inOrderWithin(handling, within),
            cancellableInOrder: (handling, cancelledTooLate) => this.#cancellableWithin(handling, cancelledTooLate, within),
        };
    }

    // Work in its place in the order: at once when nothing is pending or when it is placed inside a turn under way
    // (`within`), else after the inputs held so far. Placed inside a turn, it is pending, if at all, once that turn's
    // own work has ended: the inputs held meanwhile wait behind both.
    #placeWork(handling: (signal: AbortSignal, work: PlacedWork) => void | PromiseLike<void>, tooLate: ((landed: boolean) => void) | undefined, within: PlacedWork | undefined): Promise<boolean> {
        if (this.#destroyed) return Promise.resolve(false);
        return new Promise<boolean>((resolve, reject) => {
            const work: PlacedWork = {
                id: ++this.#worksPlaced, controller: new AbortController(), tooLate, neverRan: () => { resolve(false); }, started: false, ended: undefined,
            };
            this.#works.push(work);
            // The stamp names it, and stops saying an Escape leaves, from here on.
            if (tooLate !== undefined) this.#invalidate();
            const start = (): void => { this.#startWork(work, handling, resolve, reject, within !== undefined); };
            const pending = this.#pending;
            if (pending === undefined || within !== undefined) start();
            else pending.held.push({ kind: 'turn', take: start });
        });
    }

    // The work's turn: called with its signal, and pending while what it answers is out.
    #startWork(
        work: PlacedWork, handling: (signal: AbortSignal, work: PlacedWork) => void | PromiseLike<void>, resolve: (ran: boolean) => void, reject: (error: unknown) => void,
        inside: boolean,
    ): void {
        if (this.#destroyed) {
            resolve(false);
            return;
        }
        work.started = true;
        const cancellable = work.tooLate !== undefined;
        if (cancellable) this.#workUnderWay = work;
        const end = (error: unknown, failed: boolean): void => {
            const { signal } = work.controller;
            const ended = !failed ? 'landed' : signal.aborted && error === signal.reason ? 'cancelled' : 'failed';
            this.#endWork(work, ended);
            if (ended === 'failed') reject(error);
            else resolve(ended === 'landed');
        };
        let answer: void | PromiseLike<void>;
        const starting = this.#workStarting;
        this.#workStarting = starting || cancellable;
        try {
            answer = handling(work.controller.signal, work);
        // oxlint-disable-next-line ex-grid/no-catch -- the work's own failure is its caller's, answered through the promise
        } catch (error) {
            end(error, true);
            return;
        } finally {
            this.#workStarting = starting;
        }
        if (!isThenable(answer)) {
            end(undefined, false);
            return;
        }
        // Pending from here, the keyboard's field taking no input of its own meanwhile, so no IME starts in it. What the
        // handling itself left pending — work it placed, a commit it made — is taken first, and this work is pending
        // after it, if it has not ended by then.
        let out: PendingCommit<Row> | undefined;
        const pend = (): void => {
            if (work.ended !== undefined || this.#destroyed) return;
            this.#pendingStamps += 1;
            const pending: PendingCommit<Row> = {
                stamp: this.#pendingStamps, controller: work.controller, edit: undefined, phase: 'work', trigger: undefined, held: [],
                cancelled: () => undefined, stilled: typedField(this.#keyboardHolder()),
            };
            out = pending;
            this.#pending = pending;
            this.#markPending(pending, true);
            this.#showSettled(false);
            this.#invalidate();
        };
        const before = this.#pending;
        if (before === undefined) pend();
        else if (inside) {
            // Inside a turn, it is pending as the turn ends, ahead of the inputs held while the turn was out, which wait
            // behind both (ADR-0240 section 6), and behind the work started inside it before it.
            const ahead = this.#heldInsideTurn.get(before) ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- none started inside this turn yet
            before.held.splice(ahead, 0, { kind: 'turn', take: pend });
            this.#heldInsideTurn.set(before, ahead + 1);
        } else before.held.push({ kind: 'turn', take: pend });
        const settled = (error: unknown, failed: boolean): void => {
            const pending = out;
            const unpended = pending !== undefined && this.#unpend(pending);
            end(error, failed);
            if (unpended) this.#afterAnswer(pending, false);
        };
        // oxlint-disable-next-line ex-grid/no-catch -- the work's failure is its caller's, rejected through the promise placeWork answers
        answer.then(() => { settled(undefined, false); }, (error: unknown) => { settled(error, true); });
    }

    // The work has ended: it leaves the stamp, and the root is no longer busy.
    #endWork(work: PlacedWork, ended: 'landed' | 'cancelled' | 'failed'): void {
        work.ended = ended;
        this.#works = this.#works.filter(placed => placed !== work);
        if (this.#workUnderWay === work) this.#workUnderWay = undefined;
        if (!this.#destroyed) this.#invalidate();
    }

    // A plain Escape whose keydown saw cancellable work placed (ADR-0240 section 12): the work under way, else the first
    // such work not cancelled yet, is cancelled; where every one is, the Escape is answered as the first ends. Work placed
    // inside a turn starts ahead of work placed before it and still held, so the one under way is not always the first. Either way it is answered in its
    // own turn, after the work: too late where the work landed, nothing to cancel where it ended otherwise than by this
    // cancel. It does nothing else, and its repeats nothing at all.
    #cancelWork(pending: PendingCommit<Row>, repeat: boolean): void {
        if (repeat) return;
        this.#escapeAnswered = true;
        this.#escapeCancelled = true;
        this.#answered += 1;
        const placed = this.#works.filter(work => work.tooLate !== undefined);
        const underWay = this.#workUnderWay;
        const target = underWay !== undefined && !underWay.controller.signal.aborted ? underWay : placed.find(work => !work.controller.signal.aborted);
        const named = target ?? itemAt(placed, 0);
        target?.controller.abort();
        const tooLate = named.tooLate;
        if (tooLate === undefined) throw new Error('Internal: work an Escape names is cancellable.');
        pending.held.push({
            kind: 'turn',
            take: () => {
                const { ended } = named;
                if (ended === undefined) throw new Error('Internal: an Escape is answered after the work it named.');
                if (named === target && ended === 'cancelled') return;
                try {
                    tooLate(ended === 'landed');
                // oxlint-disable-next-line ex-grid/no-catch -- rethrown outside the order: the inputs held behind the Escape are still taken in it
                } catch (error) {
                    queueMicrotask(() => { throw error; });
                }
            },
        });
        this.#invalidate();
    }

    // ---- D1: the user's own writes count as seen, for the Overwrite Notice (ADR-0142) ----------------------
    //
    // A write the grid raises for the user's own gesture is followed from the moment it is raised until it
    // settles, by the positions it covers. An editor opened over one of its cells while it has not settled
    // awaits it, and when it settles the editor's seen text becomes what the cell paints then: the change it
    // brings is the user's own. After that, any change under the editor is told. A write settles at a point
    // in the grid's order of events, never at a time and never by comparing text: once its handler has
    // returned unrefused and a new Window — another list or another start — has been taken in since it was
    // raised. A bound source is asked to put out what it gathered as the handler returns (D5), so a source
    // that publishes the Consumer's write at once settles it at once. An order move or another source lets it
    // go, as does a Window that holds none of its rows; an editor that awaited it reads the cell then too.

    // Notes a write as it is raised, before the Consumer hears it: the cells of it the Window holds, the
    // painted rows first, as far as the bound.
    #noteUserWrite(targets: readonly SelectionRange[]): UserWrite {
        const write: UserWrite = {
            source: this.#source, sequence: this.#sequence(), columnNames: this.#columnNames, cells: new Map(), cellCount: 0,
            answered: false, windowTakenIn: false,
        };
        const visible = this.#visible;
        if (visible !== undefined) this.#followUserWriteCells(targets, visible.start, visible.start + visible.count - 1, write);
        const { window, windowStart } = this.#state;
        this.#followUserWriteCells(targets, windowStart, windowStart + window.length - 1, write);
        // The values summed may move with it (ADR-0130).
        this.#askSummaryAgain();
        if (write.cellCount > 0) {
            this.#userWrites.push(write);
            if (this.#userWrites.length > userWritesKept) {
                // Past the bound: no longer followed, and an editor that awaited it keeps what it saw.
                const dropped = defined(this.#userWrites.shift(), 'the oldest write followed');
                this.#edit?.awaits.delete(dropped);
            }
        }
        return write;
    }

    #followUserWriteCells(targets: readonly SelectionRange[], fromRow: number, toRow: number, write: UserWrite): void {
        const columnCount = this.#options.columns.length;
        for (const range of targets) {
            for (let row = Math.max(range.topRow, fromRow); row <= Math.min(bottomRow(range), toRow); row++) {
                if (this.#rowAt(row) === undefined) continue;
                let columns = write.cells.get(row);
                for (let column = Math.max(range.leftColumn, 0); column < Math.min(range.leftColumn + range.columnCount, columnCount); column++) {
                    if (write.cellCount >= userWriteCellsFollowed) return;
                    if (columns === undefined) {
                        columns = new Set();
                        write.cells.set(row, columns);
                    }
                    if (columns.has(column)) continue;
                    columns.add(column);
                    write.cellCount += 1;
                }
            }
        }
    }

    // The unsettled writes of the user's own over a cell an editor opens on, under the source, the order and
    // the columns now.
    #userWritesOver(at: CellPosition): Set<UserWrite> {
        const sequence = this.#sequence();
        return new Set(this.#userWrites.filter(write => write.source === this.#source && write.sequence === sequence
            && sameItems(write.columnNames, this.#columnNames) && write.cells.get(at.row)?.has(at.column) === true));
    }

    // A write's handler is done (D1, D5), after the source put out what it gathered. One refused, or whose
    // handler threw, is taken back: nothing says it wrote. An accepted one settles now if a new Window was
    // taken in since it was raised, and otherwise with the first one taken in after this.
    #userWriteAnswered(write: UserWrite, refused: boolean): void {
        const kept = this.#userWrites.indexOf(write);
        if (refused) {
            if (kept >= 0) this.#userWrites.splice(kept, 1);
            this.#edit?.awaits.delete(write);
            return;
        }
        write.answered = true;
        if (!write.windowTakenIn || kept < 0) return;
        this.#userWrites.splice(kept, 1);
        this.#settled(write);
    }

    // The user's own writes against the Window just taken in (D1). Under another source or another order a
    // write's positions name other rows, and it goes. A new Window lets go of the cells whose rows it no
    // longer holds, and is the one a write waits for: one whose handler has returned settles. The same
    // Window again settles nothing.
    #userWritesTakenIn(previous: readonly Row[], previousStart: number): void {
        if (this.#userWrites.length === 0) return;
        const { window, windowStart } = this.#state;
        const newWindow = previous !== window || previousStart !== windowStart;
        const sequence = this.#sequence();
        for (let i = this.#userWrites.length - 1; i >= 0; i--) {
            const write = itemAt(this.#userWrites, i);
            let goes: boolean;
            if (write.source !== this.#source || write.sequence !== sequence) {
                goes = true;
            } else if (!newWindow) {
                goes = false;
            } else {
                for (const [row, columns] of write.cells) {
                    if (this.#rowAt(row) !== undefined) continue;
                    write.cells.delete(row);
                    write.cellCount -= columns.size;
                }
                write.windowTakenIn = true;
                goes = write.answered || write.cellCount === 0;
            }
            if (!goes) continue;
            this.#userWrites.splice(i, 1);
            this.#settled(write);
        }
    }

    // A write settled or went: an editor that awaited it reads its cell again, once it has followed its row.
    #settled(write: UserWrite): void {
        const edit = this.#edit;
        if (edit === undefined || !edit.awaits.delete(write)) return;
        edit.rebaseOwed = true;
        this.#invalidate();
    }

    // The editor's seen text moves to what its cell paints now, read from the edited row only: by its Row
    // Key, or by its position while the order it opened under holds. While the Window does not hold that
    // row, the editor keeps what it saw before, never another row's text; the commit may then tell the user's
    // own write as a change, which errs towards a notice (ADR-0142's accepted limits).
    #rebaseEdit(edit: OpenEdit<Row>): void {
        // Away, the cell is not painted: the reading stays owed until its own rows come back (ADR-0331 §5).
        if (this.#away(edit)) return;
        edit.rebaseOwed = false;
        const held = this.#heldRowAt(edit.cell.row);
        if (held === undefined) return;
        const rowKey = this.#source.rowKey;
        const own = edit.key === undefined
            ? this.#sequence() === edit.sequence
            : rowKey !== undefined && keyOf(rowKey, held.row, 'A row of the Window') === edit.key;
        if (own) edit.seenText = this.#paintedTextAt(edit.cell);
    }

    // The Overwrite Notice a landed commit owes (ADR-0142, LV-11): exactly when what the user saw and what
    // the commit replaced differ.
    #raiseOverwriteNotice(cell: CellPosition, column: string, seenText: string, replacedText: string): void {
        if (seenText === replacedText || this.#destroyed) return;
        this.#options.onOverwriteNotice?.({ cell, column, seenText, replacedText });
    }

    // Where a commit lands (ADR-0142, LV-20): on the row the editor opened on, by its Row Key wherever the
    // Window holds it now, or, without one, at the editor's position while the order it opened under holds, in the Window
    // or as the source names the Focus's row beyond it. Without a Row Key, a row that left the Window of a source that
    // names none takes the typing with it (ED-21).
    #landingOf(edit: OpenEdit<Row>):
        | { readonly kind: 'row'; readonly row: Row; readonly cell: CellPosition }
        | { readonly kind: 'refused'; readonly reason: 'rowLeftTheWindow' | 'orderMoved' }
        | { readonly kind: 'discard'; readonly reason: EditDiscardReason } {
        // Away among rows another set replaced (ADR-0331 §5): the commit lands on the row the edit was opened on, as the
        // grid last held it, at the edit's own cell among those rows. Gone before the set was replaced, the grid never
        // held it away, and the typing goes with it (ED-21).
        if (this.#away(edit)) {
            return edit.awayRow === undefined ? { kind: 'discard', reason: 'rowLeftTheWindow' } : { kind: 'row', row: edit.awayRow, cell: edit.cell };
        }
        if (edit.key !== undefined) {
            const at = this.#positionOfKey(edit.key, edit.cell.row);
            if (at === undefined) return { kind: 'refused', reason: 'rowLeftTheWindow' };
            const cell = cellPosition(at, edit.cell.column);
            return { kind: 'row', row: defined(this.#heldRowAt(at), 'the row a key was found at').row, cell };
        }
        if (this.#sequence() !== edit.sequence) return { kind: 'refused', reason: 'orderMoved' };
        const held = this.#heldRowAt(edit.cell.row);
        return held === undefined ? { kind: 'discard', reason: 'rowLeftTheWindow' } : { kind: 'row', row: held.row, cell: edit.cell };
    }

    // Where the Window holds the row with `key` now, looked for first where it stood: a row met under its key
    // more than once cannot be told apart from another, and is not followed (ADR-0140).
    #positionOfKey(key: RowKey, near: number): number | undefined {
        const rowKey = this.#source.rowKey;
        if (rowKey === undefined) return undefined;
        const { window, windowStart } = this.#state;
        const slice = near - windowStart;
        if (slice >= 0 && slice < window.length && keyOf(rowKey, itemAt(window, slice), 'A row of the Window') === key) return near;
        let found: number | undefined;
        for (let i = 0; i < window.length; i++) {
            if (keyOf(rowKey, itemAt(window, i), 'A row of the Window') !== key) continue;
            if (found !== undefined) return undefined;
            found = windowStart + i;
        }
        // Beyond the slice handed over, where the source's Window holds the row an open edit follows (ADR-0440 section 5).
        for (const held of this.#state.beyond ?? []) { // oxlint-disable-line ex-grid/no-stand-in-default -- a source that hands over its whole Window holds no row beyond it
            if (keyOf(rowKey, held.row, 'A row beyond the Window') !== key) continue;
            if (found !== undefined) return undefined;
            found = held.position;
        }
        return found;
    }

    // Whether the open edit is away: opened among rows another set has replaced (ADR-0331 §5).
    #away(edit: OpenEdit<Row>): boolean {
        return edit.set !== this.#rowSet;
    }

    // The rows of `set` are shown now (ADR-0331 §5). An open edit leaving its own set is set aside with them: its row
    // as last held, and Point's outline, which stood over the rows left, goes while what it wrote stays, for the next
    // point to replace. Back among its own set, the edit stands over its cell under the version they are shown under
    // now, as when it was opened: the Consumer vouches that a view handed back is of the same rows in the same order.
    //
    // `left` is the state the grid last reconciled under, the edit's own rows: the edited row is read from its Window,
    // the one row the grid holds beyond its Window while the edit is away (ADR-0160), by its key, or without one at
    // its position while the order it opened under holds. A Window that no longer held it leaves none, and a commit
    // away then has no row to land on (ED-21); an order that had moved leaves its position naming no row of its own,
    // back among those rows too, so the commit there is refused as before (LV-20).
    #takeRowSet(set: number, left: GridSourceState<Row> | undefined): void {
        if (set === this.#rowSet) return;
        const edit = this.#edit;
        const wasAway = edit !== undefined && this.#away(edit);
        this.#rowSet = set;
        if (edit === undefined) return;
        if (set === edit.set) {
            if (edit.leftInOrder) edit.sequence = this.#sequence();
            edit.awayRow = undefined;
        } else if (!wasAway) {
            const inOrder = left !== undefined && left.rowSequenceVersion + this.#sequenceOffset === edit.sequence;
            edit.leftInOrder = edit.key !== undefined || inOrder;
            edit.awayRow = left === undefined ? undefined : this.#editedRowAmong(edit, left, inOrder);
        }
        // An outline over the rows left goes, whether or not it still stood: what it wrote stays for the next point.
        if (this.#pointer !== undefined) {
            this.#pointAside = this.#pointingContinues(edit);
            this.#pointer = undefined;
        }
    }

    // The row the open edit was opened on among the rows of `state`: under its key wherever it stands, met once; or,
    // without one, at the edit's position while `inOrder`, the order it was opened under holding there.
    #editedRowAmong(edit: OpenEdit<Row>, state: GridSourceState<Row>, inOrder: boolean): Row | undefined {
        const { window, windowStart } = state;
        const rowKey = this.#source.rowKey;
        if (edit.key !== undefined) {
            if (rowKey === undefined) return undefined;
            const found = [...window, ...(state.beyond ?? []).map(held => held.row)] // oxlint-disable-line ex-grid/no-stand-in-default -- a source that hands over its whole Window holds no row beyond it
                .filter(row => keyOf(rowKey, row, 'A row of the Window') === edit.key);
            return found.length === 1 ? found[0] : undefined;
        }
        if (!inOrder) return undefined;
        const slice = edit.cell.row - windowStart;
        return slice >= 0 && slice < window.length ? itemAt(window, slice) : state.beyond?.find(held => held.position === edit.cell.row)?.row;
    }

    // What took the open edit's rows or columns away: another source, or other columns (ADR-0011, ADR-0142).
    #outlivedBy(edit: OpenEdit<Row>): EditDiscardReason | undefined {
        if (edit.source !== this.#source) return 'sourceChanged';
        // The columns in force, not as last reconciled: a handler may have handed over others just now.
        if (!sameItems(edit.columnNames, this.#options.columns.map(({ column: { name } }) => name))) return 'columnsChanged';
        return undefined;
    }

    // Answers what the rows and columns did to an open edit, as the Selection is answered (ADR-0011): taken
    // away with another source or other columns, and, with a Row Key, followed to where its row stands now,
    // the Focus with it, while the Selection the order move dropped stays dropped. The grid does not scroll
    // to follow it; a row the Window no longer holds leaves the editor where it is.
    #reconcileEdit(): void {
        const edit = this.#edit;
        if (edit === undefined) return;
        const outlived = this.#outlivedBy(edit);
        // Under an intent's answer, what the Consumer hands over is the commit's own doing, answered when it lands.
        const answering = this.#pending?.edit === edit && this.#pending.phase === 'intent';
        if (outlived !== undefined && !answering) {
            this.#endEdit(outlived);
            return;
        }
        // Away, the rows shown are another set's, and no key among them names the edit's row.
        if (edit.key !== undefined && !this.#away(edit)) {
            const at = this.#positionOfKey(edit.key, edit.cell.row);
            if (at !== undefined) {
                edit.cell = cellPosition(at, edit.cell.column);
                const focus = this.#held.selection.focus;
                if (focus === undefined || !sameCell(focus, edit.cell)) this.#apply(Selection.empty.click(edit.cell, this.#extent));
            }
        }
        // An editor whose text is still the committed value it opened on holds a copy of committed data, not typing:
        // once the Window no longer holds its row it closes as Escape closes it, its field saying it still holds that
        // text and is not composing (ST-2, ADR-0007's note of 2026-10-11). One with typed text stays (ADR-0142).
        if (!answering && !this.#editedRowInWindow(edit) && this.#untouched(edit)) {
            this.#endEdit(undefined);
            return;
        }
        if (edit.rebaseOwed) this.#rebaseEdit(edit);
    }

    // Whether the Window holds the row the editor opened on: with a Row Key, the row under its key, wherever it stands
    // now; without one, the row at the editor's position while the order it opened under holds (ADR-0011, ADR-0142).
    #editedRowInWindow(edit: OpenEdit<Row>): boolean {
        // Away, the rows shown are another set's: the edit's row is set aside, not gone (ADR-0331 §5).
        if (this.#away(edit)) return true;
        if (edit.key !== undefined) return this.#positionOfKey(edit.key, edit.cell.row) !== undefined;
        // Opened on a row the Window did not hold, it has none to lose: it stands while the source names the row.
        return this.#sequence() === edit.sequence && (edit.openedBeyond ? this.#heldRowAt(edit.cell.row) : this.#rowOf(edit.cell)) !== undefined;
    }

    // Whether the field the edit is typed in still holds the committed text it opened on and is not composing.
    #untouched(edit: OpenEdit<Row>): boolean {
        if (edit.untypedText === undefined) return false;
        const field = this.#surfaceOf(edit);
        return field !== undefined && this.#composingIn !== field && fieldText(field, edit.untypedText) === edit.untypedText;
    }

    // Holds the editor (ADR-0034, ADR-0142): the typing stays, the keyboard stays in it, and the Consumer's
    // sentence, where there is one, is shown at it and said in the live region. Escape is the way out.
    #holdEdit(edit: OpenEdit<Row>, message: string | undefined): void {
        edit.error = message;
        this.#editorFocusOwed = true;
        if (message !== undefined) this.#sayRefusal(message);
        this.#invalidate();
    }

    // Ctrl+Enter fills the Selection with the editor's text (ADR-0007, ADR-0035): one paste intent carrying
    // every cell, judged by the paste's gate over the whole Selection, not the one cell the editor opened on.
    // A refusal judges the operation and never the text, so the editor stays with the typing in it. `judged` is a
    // verdict answered later (ADR-0380): the gate is passed again, and the verdict not asked again.
    // `asked` says the target's rows have answered for their cells (ADR-0520): they are not asked again.
    #commitFill(edit: OpenEdit<Row>, judged?: { readonly verdict: EditVerdict; readonly controller: AbortController }, asked = false): void {
        if (this.#pending !== undefined) return;
        this.#source.publishGathered?.();
        this.#reconcileSelection();
        if (this.#edit !== edit) return;
        // A fill is positional: once the order has moved since the editor opened, the Selection it was aimed
        // with no longer names those rows (ADR-0142; ADR-0011's note of 2026-10-07). Away among another set's rows,
        // the Selection names that set's rows, never the edit's, whatever version they are shown under (ADR-0331 §5).
        if (this.#away(edit) || this.#sequence() !== edit.sequence) {
            this.#refuse({ kind: 'paste', reason: 'orderMoved' });
            return;
        }
        const heard = this.#options.onPaste;
        const columns = this.#options.columns;
        const selection = this.#held.selection.isEmpty ? Selection.empty.click(edit.cell, this.#extent) : this.#held.selection;
        const decision = planPaste(selection, pasteShape(1, 1),
            column => heard !== undefined && column >= 0 && column < columns.length && itemAt(columns, column).editable);
        if (decision.refused) {
            this.#refuse({ kind: 'paste', reason: decision.reason }, decision.reason === 'targetNotEditable' ? decision.column : undefined);
            return;
        }
        const column = itemAt(columns, edit.cell.column);
        const name = column.column.name;
        // The cells the fill would write are asked by their rows before the value is judged: a Refusal judges the
        // operation, and leaves the editor with its typing as the column's does (ADR-0035, ADR-0520). Rows beyond
        // the Window are read first, and the gate is passed again once they are in.
        if (!asked) {
            this.#askTarget(decision.plan.targets, edit, () => {
                if (this.#edit === edit) this.#commitFill(edit, judged, true);
            }, () => { this.#commitCancelled(edit, name); });
            return;
        }
        if (!this.#settleChoice(edit, false, () => {
            if (this.#edit === edit) this.#commitFill(edit, judged, true);
            return false;
        })) return;
        const text = this.#committedText(edit);
        // Read by the column the text was typed in, as the verdict is asked of it (ADR-0850): the other cells are the
        // Consumer's to read.
        const entry = this.#entryReading(edit, column, text);
        if (entry?.kind === 'refused') {
            this.#holdEdit(edit, entry.message);
            return;
        }
        // The verdict judges the value, once, against the row the editor opened on, as the Window holds it now
        // or, gone from it, as it opened: a fill's targets may lie outside the Window, with no row to pass for
        // most of them (ADR-0034's fill carve-out), and a fill is never left unjudged. The other rows are the
        // Consumer's to judge in onPaste (ADR-0380 section 4).
        const controller = judged?.controller ?? new AbortController();
        const held = this.#heldRowAt(edit.cell.row);
        const verdict = judged?.verdict ?? this.#verdictOf(column, held === undefined ? edit.openedOn : held.row, text, controller,
            { edit, cancelled: () => { this.#commitCancelled(edit, name); } }, false, answered => {
                if (this.#edit === edit) this.#commitFill(edit, { verdict: answered, controller }, true);
                return false;
            });
        if (verdict === undefined) return;
        if (verdict.kind === 'reject') {
            this.#holdEdit(edit, verdict.message);
            return;
        }
        if (verdict.kind === 'discard') {
            this.#endEdit(undefined);
            return;
        }
        this.#supersedeFill();
        const intent = new GridPasteIntent(decision.plan, [[text]], [['shownText']], this.#handedVersion(), undefined, controller.signal, edit.cell);
        // The fill lands over its target as entered (ADR-0142, LV-13). The edited cell lay under the editor: a
        // change there is told once the fill lands (LV-11).
        const seen = edit.seenText;
        const replaced = this.#paintedTextAt(edit.cell);
        const written = this.#noteUserWrite(decision.plan.targets);
        // The editor is down before the Consumer hears the fill, so whatever it hands over meanwhile discards
        // nothing: it is the fill's own doing (ADR-0142), and no notice follows another source or other columns.
        let answer: PromiseLike<unknown> | undefined;
        this.#endEdit(undefined, () => {
            answer = this.#heardNow(() => defined(heard, 'the paste\'s listener')(intent), failed => { this.#intentAnswered(intent, written, failed); });
        });
        const landed = (): void => {
            if (this.#outlivedBy(edit) === undefined && !intent.refused) this.#raiseOverwriteNotice(edit.cell, name, seen, replaced);
        };
        if (answer === undefined) landed();
        else this.#intentPending(answer, intent, controller, written, landed);
    }

    // A paste's or a fill's intent answered later (ADR-0380 section 2): it is pending with no editor, and an Escape
    // cancels it aloud. `landed` runs once the Consumer has answered, refused or not.
    #intentPending(
        answer: PromiseLike<unknown>, intent: GridPasteIntent | GridFillIntent, controller: AbortController, written: UserWrite, landed: () => void,
    ): void {
        this.#pend(answer, {
            controller, edit: undefined, phase: 'intent', underWay: true,
            cancelled: () => {
                this.#intentAnswered(intent, written, true);
                this.#refuse({ kind: 'paste', reason: 'cancelled' });
            },
            answersCancel: () => intent.answeringCancel,
            answeredBeforeCancel: () => { if (!intent.refused) this.#sayRefusal(this.#labelOf(pasteAlreadyLandedId)); },
        }, false, () => {
            this.#intentAnswered(intent, written, false);
            landed();
            return true;
        }, () => { this.#intentAnswered(intent, written, true); });
        // Said once, as it starts: the root says it for as long as it lasts (ADR-0240 section 12).
        if (this.#pending?.underWay === true) this.#say(this.#labelOf(pasteUnderWayId));
    }

    /**
     * Ends the edit (ADR-0010). What it ended in — a discard's reason, a fill's intent — reaches the Consumer
     * before the end itself, so a command the Consumer runs on hearing the end comes after the value (ADR-0050
     * section 6). The keyboard comes back to the grid where the editor held it.
     */
    #endEdit(discarded: EditDiscardReason | undefined, endedIn?: () => void): void {
        const edit = this.#edit;
        if (edit === undefined) return;
        this.#edit = undefined;
        this.#calendarBox.element.remove();
        // A mode named for an editor that is gone is no longer true: emptied, silently (ADR-0580, as A11Y-10's range).
        if (this.#describesMode) this.#say('');
        if (this.#endPointing() || this.#gripDrag !== undefined) this.#setDragging(false);
        // The list and the hint answer the edit, and go with it, as the outline does (ADR-0051).
        this.#closeCompletion();
        this.#completionSeen = undefined;
        this.#tellPointState();
        // An editor taken away under its verdict's answer, its rows or columns gone (ADR-0011): nothing is to be
        // written, the answer is not taken, and the inputs held behind it are taken once the end has been told, the
        // gesture with them, as a discard at once lets it keep its meaning.
        const pending = this.#pending;
        if (pending?.edit === edit && this.#unpend(pending)) {
            pending.controller.abort();
            queueMicrotask(() => {
                if (!this.#destroyed) this.#afterAnswer(pending, true);
            });
        }
        this.#editorFocusOwed = false;
        const element = edit.element;
        const doc = this.#root.ownerDocument;
        // Handed back before the editor goes, so DOM focus never falls to the page between the two; from the
        // Formula Bar too, whose text then reads the Focus cell's again (ADR-0051).
        if (this.#inEditor(edit, doc.activeElement) || doc.activeElement === this.#bar.text) this.#takeKeyboard();
        element.remove();
        edit.slot?.dispose();
        if (edit.dialog !== undefined) {
            edit.dialog.frame.remove();
            this.#releaseVisualViewport();
        }
        this.#referenceText?.cell.element.remove();
        // A composition the editor took with it is over, whether or not the browser says so.
        this.#composingIn = undefined;
        this.#gateReferenceTexts();
        this.#invalidate();
        if (endedIn !== undefined) endedIn();
        if (discarded !== undefined) this.#options.onEditDiscarded?.(discarded);
        this.#tellEditing();
    }


    // ---- Point (ADR-0051) -------------------------------------------------------------------------------------

    // The field the edit is typed in: the cell's editor, or the Formula Bar's text. None while a Chrome's cellEditor
    // slot has drawn no field yet (ADR-0390).
    #surfaceOf(edit: OpenEdit<Row>): EditorField | undefined {
        return edit.surface === 'bar' ? this.#bar.text : this.#editorField(edit);
    }

    // The caret in the surface the edit is typed in, or -1 where the field holds none, or none stands yet.
    #caretOf(edit: OpenEdit<Row>): number {
        return this.#surfaceOf(edit)?.selectionStart ?? -1; // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0051: a caret not known is never guessed at, and -1 points nowhere
    }

    // Writes the edit's text into both surfaces and places the selection in the one typed in (ADR-0051): no input
    // event is fired, so it is not typing.
    #writeEditText(edit: OpenEdit<Row>, text: string, start: number, end: number, join?: object | 'history'): void {
        this.#writeEditorText(edit, text);
        if (this.#options.formulaBar.shown) this.#bar.showText(text);
        const surface = this.#surfaceOf(edit);
        if (surface !== undefined) {
            surface.setSelectionRange(start, end);
            showCaret(surface, end);
        }
        // Written by the grid, a step of the edit's own, or of the gesture it joins; one its history asked for is that
        // history's.
        if (join !== 'history') edit.history.written({ text, start, end }, join);
    }

    // The edit as its history keeps it now: its text, and the selection in the surface it is typed in, `from` where
    // the input came from a field of its own. A Chrome's field not yet drawn takes the caret at the text's end once it
    // is (#focusEditor).
    #editState(edit: OpenEdit<Row>, from?: EventTarget | null): EditState {
        const field = isA(from, 'HTMLInputElement') || isA(from, 'HTMLTextAreaElement') ? from : this.#surfaceOf(edit);
        const text = this.#editorText(edit);
        if (field === undefined || field.selectionStart === null || field.selectionEnd === null) return { text, start: text.length, end: text.length };
        return { text, start: field.selectionStart, end: field.selectionEnd };
    }

    // Undo or redo in an open edit, Ctrl+Z or Ctrl+Y, typed or asked by the browser's menu: the edit's own history is
    // walked, never the field's, whose runs any change elsewhere in the page splits (ADR-0380 section 3's note of
    // 2026-11-07). The field and the bar show what it gives back, as typing would.
    #walkHistory(edit: OpenEdit<Row>, redo: boolean): void {
        const state = redo ? edit.history.redo() : edit.history.undo();
        if (state === undefined) return;
        this.#writeEditText(edit, state.text, state.start, state.end, 'history');
        const surface = this.#surfaceOf(edit);
        // Told as typing is, so whatever hears the field, a Chrome's contents among them, hears the text it shows.
        if (surface === undefined) this.#afterTyping(edit);
        else surface.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: redo ? 'historyRedo' : 'historyUndo' }));
    }

    // The open edit's history walk, where `field` is one of the edit's surfaces, the cell's field or the bar's text.
    #historyOf(field: HTMLInputElement | HTMLTextAreaElement): ((redo: boolean) => void) | undefined {
        const edit = this.#edit;
        if (edit === undefined || (field !== this.#editorField(edit) && field !== this.#bar.text)) return undefined;
        return redo => { this.#walkHistory(edit, redo); };
    }

    // A composition ended in one of the edit's surfaces: the next is a step of its own (ADR-0380 section 3's note of
    // 2026-11-07).
    readonly #onEditComposed = (event: Event): void => {
        const edit = this.#edit;
        if (edit !== undefined && (this.#inEditor(edit, event.target) || event.target === this.#bar.text)) edit.history.compositionEnded();
    };

    // An input about to be made in the cell's editor: an undo or a redo there is the edit's history's. Whatever it
    // types, its cell is brought clear first (#revealEditedCell).
    readonly #onEditorInputAsked = (event: Event): void => {
        const edit = this.#edit;
        if (edit === undefined || !this.#inEditor(edit, event.target)) return;
        this.#revealEditedCell(edit);
        if (!isA(event, 'InputEvent') || !isHistoryInput(event.inputType)) return;
        event.preventDefault();
        this.#walkHistory(edit, event.inputType === 'historyRedo');
    };

    // A key typed in the Cell Editor after a wheel or the scrollbar left its cell partly under the header band or the
    // Pinned Columns brings the cell whole into the Viewport, clear of both, by the grid's own reveal (ADR-0204's section
    // of 2026-12-12). Asked before the input is made, so the pass writes the offset before the browser reveals the
    // caret, which then finds it in view: left to the browser, the caret alone came out. An editor whose row is not
    // among the rows painted, scrolled out or followed out by an order move, is not chased (ADR-0011): it is typed in
    // unseen, as before.
    #revealEditedCell(edit: OpenEdit<Row>): void {
        const visible = this.#visible;
        if (visible === undefined || this.#editorAway(edit.cell, visible)) return;
        this.#reveal(edit.cell, true);
        this.#invalidate();
    }

    // Whether what Point wrote stands, its outline over this grid's cells or text written from outside, the
    // editor's text is still the text it was written into, and the caret still stands after it.
    #pointingContinues(edit: OpenEdit<Row>): boolean {
        return (this.#pointer !== undefined || this.#pointedFromOutside || this.#pointAside) && this.#editorText(edit) === this.#pointWritten
            && this.#caretOf(edit) === this.#pointStart + this.#pointLength;
    }

    // The outline goes; the text written stays. Whether anything stood.
    #endPointing(): boolean {
        const stood = this.#pointer !== undefined || this.#pointedFromOutside || this.#pointWritten !== undefined;
        this.#pointer = undefined;
        this.#pointAside = false;
        this.#pointWritten = undefined;
        this.#pointDragging = false;
        this.#pointedFromOutside = false;
        this.#pointBefore = undefined;
        return stood;
    }

    // Typing ends pointing: the outline goes, and Point gives way to Overwrite, whose arrows point again wherever
    // the Consumer says a Reference can go, or to Caret in the Formula Bar, which is never in Overwrite (ADR-0051,
    // 2026-09-30; ED-29).
    #typed(edit: OpenEdit<Row>): void {
        const stood = this.#endPointing();
        if (edit.mode === 'point') edit.mode = this.#modeAfterPointing(edit);
        // An editor of lines grows with what is typed in it (ADR-0879).
        if (stood || edit.lines) this.#invalidate();
        this.#tellPointState();
    }

    // What Point gives way to when typing or a rewrite ends it: Overwrite, or Caret in the Formula Bar.
    #modeAfterPointing(edit: OpenEdit<Row>): 'caret' | 'overwrite' {
        return edit.surface === 'bar' ? 'caret' : 'overwrite';
    }

    // A caret moved away from what Point wrote ends pointing, as typing ends it, and the edit is in Caret: the user
    // has taken the caret into the text (ADR-0051's third round).
    // In Point that has written nothing yet, as F2 leaves it, the caret moved from where it stood ends Point so too.
    #settlePointCaret(edit: OpenEdit<Row>): void {
        if (this.#pointWritten === undefined) {
            if (edit.mode === 'point' && this.#caretOf(edit) !== this.#pointStart) {
                edit.mode = 'caret';
                this.#invalidate();
            }
            return;
        }
        if (this.#pointingContinues(edit)) return;
        if (this.#editorText(edit) !== this.#pointWritten) {
            this.#typed(edit);
            return;
        }
        this.#endPointing();
        if (edit.mode === 'point') edit.mode = 'caret';
        this.#invalidate();
    }

    // The field's own keys or a press inside its text may have moved its caret.
    // A caret moved in the bar's text field, heard on its band: the Name Box beside it is no surface of the edit.
    readonly #onBarCaret = (event: Event): void => {
        if (event.target === this.#bar.text) this.#onEditorCaret(event);
    };

    readonly #onEditorCaret = (event: Event): void => {
        const edit = this.#edit;
        if (edit === undefined) return;
        // A caret moved between two inputs ends the run of the edit's history open before it.
        edit.history.moved(this.#editState(edit, event.target));
        this.#settlePointCaret(edit);
        // Completion acts at the caret where it now stands (ADR-0051's second round).
        if (this.#options.completeEditorText !== undefined && this.#completionMoved(edit)) this.#requestCompletion(edit);
        this.#tellPointState();
    };

    // Where the open edit stands with respect to Point (ADR-0058).
    #currentPointState(): GridPointState {
        const edit = this.#edit;
        const { pointAt } = this.#options.point;
        if (edit === undefined || pointAt === undefined) return 'none';
        if (this.#pointingContinues(edit)) return this.#pointedFromOutside ? 'writtenFromOutside' : 'inPoint';
        const text = this.#editorText(edit);
        const caret = this.#caretOf(edit);
        return caret >= 0 && caret <= text.length && pointAt(text, caret) ? 'inPoint' : 'none';
    }

    // Tells the Consumer the Point state when it is not what the Consumer last heard.
    #tellPointState(): void {
        // A Chrome's cell editor hears the mode where it changed, Point's steps among them (ADR-0390).
        this.#edit?.slot?.review();
        // Select cells is offered where a Reference can go at the caret (ADR-0700 section 12).
        const point = this.#edit?.dialog?.point;
        if (point !== undefined) point.disabled = this.#currentPointState() === 'none';
        const told = this.#options.point.onPointStateChanged;
        if (told === undefined) return;
        const state = this.#currentPointState();
        if (state === this.#pointStateTold) return;
        this.#pointStateTold = state;
        told(state);
    }

    // Where pointing starts: the edited cell, or, while the edit is away, the Focus of the rows shown, the first cell
    // where they have none, as Excel points from the active cell of the Sheet shown (ADR-0331 §5).
    #pointOrigin(edit: OpenEdit<Row>): CellPosition {
        if (!this.#away(edit)) return edit.cell;
        return this.#held.selection.focus ?? cellPosition(0, 0);
    }

    /**
     * A key Point may take while editing (ADR-0051): while an outline stands over unchanged text it moves or extends
     * it, the Primary Modifier's to the data edge the Consumer answers, and Shift+Home extends it to the row's first
     * column. Otherwise, in Overwrite or Point, it starts pointing from the edited cell where the Consumer says a
     * Reference can go at the caret, and End there is taken and does nothing (ADR-0058, Q53). What a press outside the
     * grid wrote has no cell here to move from: its keys are taken and move nothing. Whether the key was Point's.
     */
    #pointKey(canonical: string, edit: OpenEdit<Row>): boolean {
        const { pointAt, referenceText } = this.#options.point;
        const step = pointStep(canonical);
        if (pointAt === undefined || referenceText === undefined || step === undefined) return false;
        const continues = this.#pointingContinues(edit);
        if (continues && this.#pointedFromOutside) {
            // The text stands for a cell of another instance: the Consumer that wrote it moves it there (ADR-0058).
            // Home, End, and the arrows where no Consumer hears them, are taken and move nothing, as the C# core's.
            const arrow = pointArrowOf(canonical);
            const heard = this.#options.point.onPointArrowFromOutside;
            if (arrow !== undefined && heard !== undefined) heard(arrow);
            return true;
        }
        const extent = this.#extent;
        if (extent.rowCount <= 0 || extent.columnCount <= 0) return false;
        let pointer = continues ? this.#pointer : undefined;
        if (!continues) {
            this.#endPointing();
            const caret = this.#caretOf(edit);
            // Caret's arrows are the field's.
            if (edit.mode === 'caret' || caret < 0 || !pointAt(this.#editorText(edit), caret)) return false;
            // End turns on an End Mode in Excel, which the grid does not have: it writes nothing and commits nothing.
            if (canonical === 'End') return true;
            pointer = Selection.empty.click(this.#pointOrigin(edit), extent);
            this.#pointStart = caret;
            this.#pointLength = 0;
        } else if (pointer === undefined) {
            // Set aside with the rows it stood over: the arrow points afresh from among the rows shown, over what was
            // written (ADR-0331 §5).
            pointer = Selection.empty.click(this.#pointOrigin(edit), extent);
            this.#pointAside = false;
        }
        const { direction, move } = step;
        const edge = this.#options.dataEdge;
        switch (move) {
            case 'move': this.#pointer = pointer.move(direction, extent); break;
            case 'extend': this.#pointer = pointer.extend(direction, extent); break;
            case 'edge': this.#pointer = pointer.moveToEdge(direction, extent); break;
            case 'extendToEdge': this.#pointer = pointer.extendToEdge(direction, extent); break;
            case 'dataEdge': this.#pointer = pointer.moveToEdge(direction, extent, edge); break;
            case 'extendToDataEdge': this.#pointer = pointer.extendToEdge(direction, extent, edge); break;
            default: return unreachable(move);
        }
        this.#writePointedReference(edit, true);
        return true;
    }

    /**
     * A press on a cell while editing (ADR-0051): it points, at that cell, or with Shift from the outline's Focus or
     * the edited cell, where an outline stands over unchanged text or the Consumer says a Reference can go at the
     * caret. The press does not commit, and the drag it starts extends the outline. Whether it pointed.
     */
    #pointPress(event: MouseEvent, at: CellPosition): boolean {
        const edit = this.#edit;
        const { pointAt, referenceText } = this.#options.point;
        if (edit === undefined || pointAt === undefined || referenceText === undefined) return false;
        const extent = this.#extent;
        const continues = this.#pointingContinues(edit);
        // What a press outside the grid wrote is replaced by this cell's Reference, in the same place (ADR-0058):
        // there is no outline here to move, so Shift reaches from the edited cell.
        const from = continues ? this.#pointer : undefined;
        if (!continues) {
            this.#endPointing();
            const caret = this.#caretOf(edit);
            // A caret not known is not guessed at: the Reference would land somewhere else.
            if (caret < 0 || !pointAt(this.#editorText(edit), caret)) return false;
            this.#pointStart = caret;
            this.#pointLength = 0;
        }
        // What was pointed among rows since replaced is replaced in the same place, and Shift reaches from where
        // pointing starts, as it does before anything is pointed (ADR-0331 §5).
        this.#pointAside = false;
        this.#pointer = event.shiftKey ? (from ?? Selection.empty.click(this.#pointOrigin(edit), extent)).extendTo(at, extent) : Selection.empty.click(at, extent);
        this.#writePointedReference(edit, false);
        this.#setDragging(true);
        this.#pointDragging = true;
        return true;
    }

    // The pointing drag moved onto `at`: the outline extends to it.
    #pointDrag(at: CellPosition): void {
        const edit = this.#edit;
        const pointer = this.#pointer;
        if (edit === undefined || pointer === undefined || !this.#pointingContinues(edit)) return;
        const reached = pointer.extent;
        if (reached !== undefined && sameCell(reached, at)) return;
        this.#pointer = pointer.extendTo(at, this.#extent);
        this.#writePointedReference(edit, false);
    }

    // ---- Choosing a Reference by touch (ADR-0045 Q14/Q21, ADR-0700 section 12) -------------------------------------

    // Select cells: the editing dialog stands aside across the bottom, the software keyboard goes down, and a tap on a
    // cell points at it as a press does, the edit staying open and the Focus on its cell. Only where a Reference can go
    // at the caret.
    #enterReferenceStage(): void {
        const edit = this.#edit;
        const dialog = edit?.dialog;
        if (edit === undefined || dialog === undefined || dialog.stage !== undefined || this.#currentPointState() === 'none') return;
        const surface = this.#surfaceOf(edit);
        if (surface === undefined) return;
        dialog.stage = { entry: this.#editState(edit), mode: edit.mode, surface, inputMode: surface.getAttribute('inputmode') };
        // The field keeps the keyboard, so no composition or caret is lost; it only asks for no software keyboard.
        surface.setAttribute('inputmode', 'none');
        dialog.frame.setAttribute('data-ex-stage', 'point');
        dialog.title.textContent = this.#labelOf(gridLabelIds.editDialogPointing);
        dialog.actions.replaceChildren(...dialog.staged);
        this.#closeCompletion();
        this.#placeEditDialog();
        this.#invalidate();
    }

    // Done keeps what was pointed, Cancel puts back the text and caret the stage began with (Q21): either way the edit
    // goes on in its dialog, the field asking for the software keyboard again.
    #leaveReferenceStage(keep: boolean): void {
        const edit = this.#edit;
        const dialog = edit?.dialog;
        const stage = dialog?.stage;
        if (edit === undefined || dialog === undefined || stage === undefined) return;
        dialog.stage = undefined;
        if (this.#selectionDrag !== undefined) this.#setDragging(false);
        if (stage.inputMode === null) stage.surface.removeAttribute('inputmode');
        else stage.surface.setAttribute('inputmode', stage.inputMode);
        dialog.frame.removeAttribute('data-ex-stage');
        dialog.title.textContent = dialog.name;
        dialog.actions.replaceChildren(...dialog.ordinary);
        if (!keep) {
            const stood = this.#endPointing();
            edit.mode = stage.mode;
            const { text, start, end } = stage.entry;
            if (stood || this.#editorText(edit) !== text) this.#writeEditText(edit, text, start, end);
            else this.#surfaceOf(edit)?.setSelectionRange(start, end);
            this.#askReferences();
        }
        if (this.#root.ownerDocument.activeElement !== stage.surface) stage.surface.focus({ preventScroll: true });
        this.#placeEditDialog();
        this.#tellPointState();
        this.#invalidate();
    }

    // The outline's handle reached `at`: the outline extends to it from its Focus, as a Selection's handle extends a
    // Selection, and the Reference written for it is written again.
    #movePointHandle(edit: OpenEdit<Row>, at: CellPosition): boolean {
        const pointer = this.#pointer;
        if (pointer === undefined || !this.#pointingContinues(edit)) {
            this.#setDragging(false);
            return false;
        }
        const next = selectionHandleMove(pointer, at, this.#extent);
        if (next === undefined) return false;
        const [was, now] = [elementAt(pointer.ranges, 0), elementAt(next.ranges, 0)];
        if (sameSelectionRange(was, now)) return false;
        this.#pointer = next;
        this.#writePointedReference(edit, false);
        return true;
    }

    // ---- Dragging a Reference Outline (ADR-0480) ---------------------------------------------------------------

    // Whether the open edit's outlines carry grips: a Reference can be dragged while an edit is open whose References
    // the Consumer answers and rewrites, its commit not waiting on a verdict, and pointed at from outside by no one.
    #gripsShown(): boolean {
        const { referencesIn, moveReference } = this.#options.referenceOutlines;
        // While cells are chosen for a Reference by touch, the outline's own handle extends it, and no grip stands over
        // that handle (ADR-0700 section 12).
        return this.#edit !== undefined && referencesIn !== undefined && moveReference !== undefined && this.#pending === undefined
            && !this.#pointedAtNow() && this.#edit.dialog?.stage === undefined;
    }

    // The outlines that carry grips, by their place among the colouring's outlines, as they are drawn on the grid.
    #gripPaint(colouring: ReferenceColouring, rowCount: number, columnCount: number): GripPaint | undefined {
        const visible = this.#visible;
        const geometry = this.#geometry;
        if (visible === undefined || geometry === undefined) return undefined;
        const outlines = colouring.outlines.flatMap(([range, colour], outline) => {
            const drawn = withinExtent(range, { rowCount, columnCount });
            return drawn === undefined ? [] : [{ outline, range: drawn, named: range, colour }];
        });
        if (outlines.length === 0) return undefined;
        const readable = this.#readableEdge(visible, geometry);
        return {
            outlines, gripPx: this.#options.metrics.referenceGripPx, squarePx: this.#options.metrics.referenceHandleSizePx,
            pinnedLeftPx: this.#styles.geometry.leadWidthPx, scrollableLeftPx: readable.leftPx,
        };
    }

    // The cell under a press on a grip, from where the grip was drawn and the press's offset inside it: a pinned
    // layer's coordinates are the Viewport's less the scroll offset, as it is held against the Viewport's left edge.
    // `along` reads an edge's strip only along its edge: across it, half the strip lies outside the range, past the
    // last row or column where the range ends there, and the drag holds the edge's own row or column (edgeCellOf),
    // so the axis across is not read and is answered as 0.
    #cellAtGrip(event: MouseEvent, drawn: DrawnGrip, along = false): CellPosition | undefined {
        const geometry = this.#geometry;
        const visible = this.#visible;
        if (geometry === undefined || visible === undefined) return undefined;
        const x = drawn.grip.leftPx + event.offsetX + (drawn.pinned ? this.#scrollLeftPx : 0);
        // A band's grip stands over the band's rows, its top counted from the band's first row (ADR-0600).
        const band = drawn.band;
        const row = band === undefined
            ? geometry.rowAt(drawn.grip.topPx + event.offsetY + geometry.offsetPxOf(visible.start))
            : this.#bandRowAt(band, drawn.grip.topPx + event.offsetY);
        const column = this.#styles.geometry.columnAt(x, this.#scrollLeftPx);
        const { kind } = drawn.grip;
        if (along && (kind === 'left' || kind === 'right')) return row === undefined ? undefined : cellPosition(row, 0);
        if (along && (kind === 'top' || kind === 'bottom')) return column === undefined ? undefined : cellPosition(0, column);
        return row === undefined || column === undefined ? undefined : cellPosition(row, column);
    }

    /**
     * A press on a grip (ADR-0480, section 3): an edge holds the cell of the range nearest the press, a square the
     * opposite corner, and the drag begins; the text is not touched until the range reached changes. Taken against
     * the colouring the grips were drawn for: an outline gone, or text changed since, refuses the press, which does
     * nothing. Whether the press was the grip's.
     */
    #pressGrip(grip: LayerGrip, at: CellPosition | undefined): boolean {
        const edit = this.#edit;
        const moveReference = this.#options.referenceOutlines.moveReference;
        if (edit === undefined || moveReference === undefined || !this.#gripsShown()) return false;
        const text = this.#editorText(edit);
        const colouring = this.#referenceOutlines.asked;
        const named = colouring.references.filter(reference => reference.range !== undefined)[grip.outline];
        // The range as the Reference names it, never cut to the grid's extent: a move or a resize of a Reference that
        // reaches past the grid keeps what lies there (the spine's first rule).
        const from = colouring.outlines[grip.outline]?.[0];
        const resizes = gripResizes(grip.kind);
        if (this.#referenceOutlines.askedFor !== text || named === undefined || from === undefined
            || withinExtent(from, this.#extent) === undefined || (!resizes && at === undefined)) return true;
        const surface = this.#surfaceOf(edit);
        const held = resizes ? oppositeCorner(from, grip.kind) : edgeCellOf(from, grip.kind, defined(at, 'the cell an edge was pressed on'));
        this.#gripDrag = {
            edit, resizes, from, held, start: named.start, length: named.length, written: text, reached: from,
            before: {
                text, selectionStart: surface?.selectionStart ?? -1, selectionEnd: surface?.selectionEnd ?? -1, // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0480: a caret not known is put back as not known
                mode: edit.mode, pointer: this.#pointer, pointStart: this.#pointStart, pointLength: this.#pointLength, pointWritten: this.#pointWritten,
            },
        };
        this.#root.setAttribute('data-ex-reference-drag', gripCursor(grip.kind));
        this.#setDragging(true);
        // The keyboard stays in the edit, and comes back to its surface from a control it had gone to (ADR-0058, SH-35).
        if (surface !== undefined && this.#root.ownerDocument.activeElement !== surface) surface.focus({ preventScroll: true });
        return true;
    }

    /**
     * The drag reached `at` (ADR-0480, section 3): a move takes the range by as many rows and columns as `at` lies
     * from the cell held, kept inside the grid, or where it reached past the grid when pressed, no further past it
     * than it was; a resize spans the held corner and `at`. Where the range reached
     * changed, the Reference is rewritten in place by the Consumer's answer, the caret and Point's span moved with the
     * text around them. Text changed meanwhile by anything but the drag ends it: the span it holds is no longer the
     * Reference's. Whether anything changed.
     */
    #moveGripDrag(at: CellPosition): boolean {
        const drag = this.#gripDrag;
        const edit = this.#edit;
        const moveReference = this.#options.referenceOutlines.moveReference;
        if (drag === undefined) return false;
        if (edit === undefined || edit !== drag.edit || moveReference === undefined || this.#editorText(edit) !== drag.written) {
            this.#setDragging(false);
            return false;
        }
        const extent = this.#extent;
        const { from, held } = drag;
        const reached = drag.resizes ? fromCorners(held, at) : selectionRange(
            clamp(from.topRow + at.row - held.row, 0, Math.max(extent.rowCount - from.rowCount, from.topRow)),
            clamp(from.leftColumn + at.column - held.column, 0, Math.max(extent.columnCount - from.columnCount, from.leftColumn)),
            from.rowCount, from.columnCount);
        if (sameSelectionRange(reached, drag.reached)) return false;
        const answer: unknown = moveReference(drag.written.slice(drag.start, drag.start + drag.length), reached);
        if (typeof answer !== 'string' || answer === '') {
            throw new TypeError('moveReference answered no text for a dragged Reference: a Reference is a non-empty string (ADR-0480).');
        }
        const [text] = replaceSpan(drag.written, drag.start, drag.length, answer);
        const end = drag.start + drag.length;
        const delta = answer.length - drag.length;
        // Text after the Reference moves with it; a place inside it goes to its end (ADR-0480, section 3).
        const moved = (place: number): number => (place < 0 || place <= drag.start ? place : place >= end ? place + delta : drag.start + answer.length);
        const surface = this.#surfaceOf(edit);
        const selectionStart = moved(surface?.selectionStart ?? -1); // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0480: a caret not known stays not known
        const selectionEnd = moved(surface?.selectionEnd ?? -1); // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0480: as above
        // Pointing goes on: over the moved range where it is the Reference Point writes, its span moved otherwise.
        if (this.#pointWritten !== undefined && this.#pointingContinues(edit)) {
            if (this.#pointStart === drag.start && this.#pointer !== undefined) {
                this.#pointLength = answer.length;
                this.#pointer = Selection.empty.click(cellPosition(reached.topRow, reached.leftColumn), extent)
                    .extendTo(cellPosition(bottomRow(reached), rightColumn(reached)), extent);
            } else if (this.#pointStart >= end) {
                this.#pointStart += delta;
            }
            this.#pointWritten = text;
        }
        this.#writeEditorText(edit, text);
        if (this.#options.formulaBar.shown) this.#bar.showText(text);
        if (surface !== undefined && selectionStart >= 0) surface.setSelectionRange(selectionStart, Math.max(selectionStart, selectionEnd));
        // The drag, press to release, is one step of the edit's history.
        edit.history.written(this.#editState(edit), drag);
        drag.length = answer.length;
        drag.written = text;
        drag.reached = reached;
        this.#closeCompletion();
        this.#askReferences();
        this.#tellPointState();
        this.#invalidate();
        return true;
    }

    // Escape mid-drag (ADR-0480, section 6): the edit as the press found it, its text, caret, mode and pointing, and
    // the drag over. The edit stays open. Text typed since the drag last wrote has ended the drag already, as the
    // next move would find (#moveGripDrag): the drag is over, nothing is put back, and the Escape is not the drag's.
    // Whether the Escape was the drag's.
    #cancelGripDrag(): boolean {
        const drag = this.#gripDrag;
        const edit = this.#edit;
        this.#setDragging(false);
        if (drag === undefined || edit === undefined || edit !== drag.edit || this.#editorText(edit) !== drag.written) return false;
        const { before } = drag;
        if (this.#editorText(edit) !== before.text) {
            this.#writeEditorText(edit, before.text);
            if (this.#options.formulaBar.shown) this.#bar.showText(before.text);
            const surface = this.#surfaceOf(edit);
            if (surface !== undefined && before.selectionStart >= 0) surface.setSelectionRange(before.selectionStart, before.selectionEnd);
            // The drag's step taken back with it: nothing is left to undo of a drag cancelled.
            edit.history.written(this.#editState(edit), drag);
        }
        edit.mode = before.mode;
        if (before.pointWritten !== undefined) {
            this.#pointer = before.pointer;
            this.#pointStart = before.pointStart;
            this.#pointLength = before.pointLength;
            this.#pointWritten = before.pointWritten;
        }
        this.#askReferences();
        this.#tellPointState();
        this.#invalidate();
        return true;
    }

    // The drag is over, wherever it reached: the root's cursor and the grips' pointer events come back.
    #endGripDrag(): void {
        if (this.#gripDrag === undefined) return;
        this.#gripDrag = undefined;
        this.#root.removeAttribute('data-ex-reference-drag');
    }

    // F2 moves between the states (ADR-0010), and where pointing is declared between Caret and Point: from Caret it
    // points where the Consumer says a Reference can go at the caret, and from Point it moves the caret again, the
    // outline gone and its Reference left written (ADR-0051).
    #f2(edit: OpenEdit<Row>): void {
        const { pointAt, referenceText } = this.#options.point;
        const caret = this.#caretOf(edit);
        const points = pointAt !== undefined && referenceText !== undefined && caret >= 0 && pointAt(this.#editorText(edit), caret);
        edit.mode = edit.mode === 'point' ? 'caret' : edit.mode === 'caret' ? (points ? 'point' : 'overwrite') : 'caret';
        if (this.#endPointing()) this.#invalidate();
        // Point here has written nothing: it stands at this caret until the caret moves.
        if (edit.mode === 'point') {
            this.#pointStart = caret;
            this.#pointLength = 0;
        }
        this.#tellPointState();
    }

    /**
     * Writes the Consumer's Reference text for the outline in place of the one written for it before, or the first
     * time at the caret, and leaves the caret after it (ADR-0051). The edit is now in Point. Its moving end is kept on
     * screen as the Extent is (ADR-0052): the pointed cell when the outline moves, the far end when Shift extends it.
     */
    #writePointedReference(edit: OpenEdit<Row>, reveal: boolean): void {
        const pointer = defined(this.#pointer, 'the outline a Reference is written for');
        const referenceText = defined(this.#options.point.referenceText, 'the Reference text pointing writes');
        const range = elementAt(pointer.ranges, 0);
        const reference: unknown = referenceText(range);
        if (typeof reference !== 'string' || reference === '') {
            throw new TypeError('referenceText answered no text for a pointed range: a Reference is a non-empty string (ADR-0051).');
        }
        const [text, caret] = replaceSpan(this.#editorText(edit), this.#pointStart, this.#pointLength, reference);
        this.#pointLength = reference.length;
        this.#writeEditText(edit, text, caret, caret, pointingWrites);
        this.#pointWritten = text;
        edit.mode = 'point';
        this.#pointAside = false;
        // This grid's own cell replaces whatever a press outside it wrote.
        this.#pointedFromOutside = false;
        this.#pointBefore = undefined;
        if (reveal) {
            const target = defined(pointer.extent, 'the outline\'s moving end');
            this.#revealOwed = { target, extending: pointer.focusRange, rowStart: false, stepRows: 0 };
        }
        this.#closeCompletion();
        this.#tellPointState();
        this.#askReferences();
        this.#invalidate();
    }

    /**
     * F4 while an edit is open (ADR-0051, 2026-09-29): the Consumer's rewrite of the text at the selection in the
     * surface typed in, written back and its selection placed: as a selection where the key found one or a caret
     * before the text's end, and as a caret at the selection's end where the caret stood at the text's end (the
     * seventeenth Windows run, Part C; R1 (iv) and (v); run 18a). While pointing it is the whole Reference the outline
     * wrote, so both ends of a pointed range cycle together (R1 (vi)), and pointing goes on over what it became, the
     * caret at its end. After a press outside the grid, F4 changes nothing (ADR-0058).
     */
    #cycleReferenceKey(edit: OpenEdit<Row>, cycle: NonNullable<PointOptions['cycleReference']>): void {
        const pointing = this.#pointingContinues(edit);
        if (pointing && this.#pointedFromOutside) return;
        const text = this.#editorText(edit);
        const start = pointing ? this.#pointStart : this.#caretOf(edit);
        let end = pointing ? this.#pointStart + this.#pointLength : this.#surfaceOf(edit)?.selectionEnd ?? start;
        if (start < 0 || start > text.length) return;
        if (end < start || end > text.length) end = start;
        const answer: unknown = cycle(text, start, end);
        if (answer === undefined) return;
        const { text: rewritten, selectionStart, selectionEnd } = checkedRewrite(answer);
        // The outline's Reference is what lies between the text before it and the text after it, both unchanged; a
        // rewrite that touched either has rewritten more than the outline's Reference, and pointing ends as typing ends it.
        const before = this.#pointStart;
        const after = text.length - this.#pointStart - this.#pointLength;
        const keeps = pointing && rewritten.length >= before + after && rewritten.startsWith(text.slice(0, before))
            && rewritten.endsWith(text.slice(text.length - after));
        const selects = !keeps && (start !== end || start < text.length);
        if (keeps) {
            this.#pointLength = rewritten.length - before - after;
            this.#pointWritten = rewritten;
        } else {
            this.#endPointing();
            if (edit.mode === 'point') edit.mode = this.#modeAfterPointing(edit);
        }
        this.#writeEditText(edit, rewritten, selects ? selectionStart : selectionEnd, selectionEnd);
        // What pointing goes on over takes no list; text rewritten otherwise is asked about at its new caret.
        if (keeps) this.#closeCompletion();
        else this.#requestCompletion(edit);
        this.#tellPointState();
        this.#askReferences();
        this.#invalidate();
    }

    /**
     * Writes `text` into the open edit as Point writes a Reference, for a press a Consumer took outside the grid
     * (ADR-0058). See the handle's `writePointedText`.
     */
    writePointedText(text: string): boolean {
        const given: unknown = text;
        if (typeof given !== 'string' || given === '') throw new TypeError('A text written from outside is a non-empty string (ADR-0058).');
        const edit = this.#edit;
        // A commit waiting on its verdict keeps the text that verdict judges (ADR-0380).
        if (this.#destroyed || edit === undefined || this.#pending !== undefined || this.#currentPointState() === 'none') return false;
        if (!this.#pointingContinues(edit)) {
            // Nothing this Point wrote stands: the text goes in at the caret.
            this.#endPointing();
            this.#pointStart = this.#caretOf(edit);
            this.#pointLength = 0;
        }
        const before: PointBefore = {
            text: this.#editorText(edit), caret: this.#caretOf(edit), mode: edit.mode, pointer: this.#pointer, start: this.#pointStart,
            length: this.#pointLength, written: this.#pointWritten, fromOutside: this.#pointedFromOutside,
        };
        const [written, caret] = replaceSpan(this.#editorText(edit), this.#pointStart, this.#pointLength, text);
        this.#pointer = undefined;
        this.#setDragging(false);
        this.#pointLength = text.length;
        this.#writeEditText(edit, written, caret, caret, pointingWrites);
        this.#pointWritten = written;
        this.#pointedFromOutside = true;
        this.#pointBefore = before;
        edit.mode = 'point';
        this.#closeCompletion();
        this.#tellPointState();
        this.#askReferences();
        this.#invalidate();
        return true;
    }

    /** Takes back the text `writePointedText` wrote last, while it still stands (ADR-0058). See the handle's. */
    takeBackPointedText(): boolean {
        const edit = this.#edit;
        const before = this.#pointBefore;
        if (this.#destroyed || edit === undefined || this.#pending !== undefined || before === undefined || !this.#pointedFromOutside
            || !this.#pointingContinues(edit)) return false;
        this.#pointBefore = undefined;
        this.#setDragging(false);
        // A write is taken only where a caret stood (#currentPointState), so the one before it is known.
        if (before.caret < 0) throw new Error('A text written from outside was taken where no caret stood (ADR-0058).');
        this.#writeEditText(edit, before.text, before.caret, before.caret, pointingWrites);
        edit.mode = before.mode;
        this.#pointer = before.pointer;
        this.#pointStart = before.start;
        this.#pointLength = before.length;
        this.#pointWritten = before.written;
        this.#pointedFromOutside = before.fromOutside;
        // What Point wrote before stands again, and takes no list; text that was only waiting for a Reference is
        // asked about again, as it was before the press.
        if (this.#pointingContinues(edit)) this.#closeCompletion();
        else this.#requestCompletion(edit);
        this.#tellPointState();
        this.#askReferences();
        this.#invalidate();
        return true;
    }

    // ---- Completion (ADR-0051) --------------------------------------------------------------------------------

    // Whether a list of candidates is showing, the state in which ↑, ↓, Tab and Escape are the list's. A hint alone
    // takes no key.
    #completionListOpen(): boolean {
        const shown = this.#completion;
        return this.#edit !== undefined && shown !== undefined && shown.answer.candidates.length > 0;
    }

    // Whether the list is open over Point (ADR-0058, "What the tenth Windows run settled"): the caret stands where the
    // Consumer says a Reference can go, outside Caret, whose arrows are the editor's. ←, →, Home, End and the
    // Shift+arrows then point, as they would without the list, where in a list of names they are the editor's.
    #completionOverPoint(edit: OpenEdit<Row>): boolean {
        const { pointAt, referenceText } = this.#options.point;
        if (edit.mode === 'caret' || pointAt === undefined || referenceText === undefined) return false;
        const text = this.#editorText(edit);
        const caret = this.#caretOf(edit);
        return caret >= 0 && caret <= text.length && pointAt(text, caret);
    }

    // Whether the field's text or caret is not the one the core last saw.
    #completionMoved(edit: OpenEdit<Row>): boolean {
        const seen = this.#completionSeen;
        return seen === undefined || seen.text !== this.#editorText(edit) || seen.caret !== this.#caretOf(edit);
    }

    /**
     * Hands the edit's text and caret to the Consumer (ADR-0051). What is showing is taken down first, and every
     * earlier question is made stale: nothing answers the new text until its own answer comes. An answer given now is
     * shown in the pass already on its way. `listed` false shows the answer's hint alone: for the text Tab wrote, the
     * name just accepted as a rule, whose list would come back on it and keep Tab from moving on (ADR-0058, the tenth
     * Windows run).
     */
    #requestCompletion(edit: OpenEdit<Row>, listed = true, caret = this.#caretOf(edit)): void {
        // A date typed is followed by its calendar, and ends the choosing by key (ADR-0851); a caret moved is not typing.
        if (edit.calendar !== undefined) {
            const text = this.#editorText(edit);
            if (this.#completionSeen?.text !== text) {
                edit.calendar.open = true;
                edit.calendar.month = undefined;
                edit.calendar.choosing = undefined;
                this.#invalidate();
            }
            this.#completionSeen = { text, caret };
            return;
        }
        // A column's choices answer the text alone, whatever the caret does in it (ADR-0850).
        if (edit.choices !== undefined) {
            const text = this.#editorText(edit);
            if (this.#completionSeen?.text === text) this.#completionSeen = { text, caret };
            else this.#showChoices(edit, text);
            return;
        }
        if (this.#completion !== undefined) {
            this.#completion = undefined;
            this.#invalidate();
        }
        this.#completionAsked += 1;
        const asked = this.#completionAsked;
        const text = this.#editorText(edit);
        this.#completionSeen = { text, caret };
        const complete = this.#options.completeEditorText;
        // A caret not known is waited for, never guessed: a list for the wrong caret would replace the wrong span.
        if (complete === undefined || caret < 0 || caret > text.length) return;
        const answer: unknown = complete(text, caret);
        if (isThenable(answer)) {
            // A failure of the Consumer's reaches the page as its unhandled rejection, as a source's does (ADR-0025).
            void Promise.resolve(answer).then(later => { this.#showCompletion(asked, text, later, listed); });
            return;
        }
        this.#showCompletion(asked, text, answer, listed);
    }

    // Shows an answer, unless it is stale: asked before a later question, for text that is no longer the editor's,
    // or after the edit closed (ADR-0051, DC-18). Its hint alone where it was asked for without a list.
    #showCompletion(asked: number, text: string, given: unknown, listed: boolean): void {
        const checked = checkedCompletion(given);
        const edit = this.#edit;
        if (this.#destroyed || asked !== this.#completionAsked || edit === undefined || this.#editorText(edit) !== text || checked === undefined) return;
        const answer = listed || checked.candidates.length === 0 ? checked
            : checked.hint === undefined ? EditorCompletion.none : new EditorCompletion({ candidates: [], hint: checked.hint });
        if (answer.isEmpty) return;
        this.#completion = { answer, selected: 0 };
        this.#invalidate();
    }

    // Takes the list and the hint down, and makes any answer still on its way stale. The text and caret it leaves
    // are seen: a caret that stays where it is asks nothing again.
    #closeCompletion(): void {
        if (this.#completion !== undefined) this.#invalidate();
        this.#completion = undefined;
        this.#completionAsked += 1;
        const edit = this.#edit;
        if (edit !== undefined) this.#completionSeen = { text: this.#editorText(edit), caret: this.#caretOf(edit) };
    }

    // A key typed while a list is open (ADR-0051): whether it was the list's. Closed over Point by ←, →, Home, End
    // or a Shift+arrow, the list lets the key point. Tab is the edit's as well where a candidate is the whole entry.
    #completionKey(canonical: string, overPoint: boolean): boolean {
        const shown = defined(this.#completion, 'the list a key is typed in');
        const last = shown.answer.candidates.length - 1;
        const action = completionKey(canonical, overPoint);
        // Over a column's choices Tab commits the marked one and moves, as Enter does (ADR-0850).
        if (action === 'accept' && this.#edit?.choices !== undefined) return false;
        switch (action) {
            case 'down': shown.selected = Math.min(last, shown.selected + 1); return true;
            case 'up': shown.selected = Math.max(0, shown.selected - 1); return true;
            case 'accept': this.#acceptCandidate(shown.selected, shown.answer); return !shown.answer.endsEntry;
            case 'close': this.#closeCompletion(); return true;
            case 'closeAndPoint': this.#closeCompletion(); return false;
            case undefined: return false;
            default: return unreachable(action);
        }
    }

    /**
     * Accepts a candidate (ADR-0051), by Tab or a press on it: its span of the text is replaced by what it writes, in
     * both surfaces, and the caret stands after it. The list closes (ADR-0058, the tenth Windows run), and the new
     * text is asked about for its hint alone, so the hint for what was just accepted can follow.
     */
    #acceptCandidate(index: number, shown: EditorCompletion): void {
        const edit = this.#edit;
        // An accept carries the answer it was made on, and is refused once another has come (the spine's sixth rule).
        const candidate = this.#completionListOpen() && this.#completion?.answer === shown ? shown.candidates[index] : undefined;
        if (edit === undefined || candidate === undefined) return;
        // A press on a choice writes it, and the Focus stays on its cell (ADR-0850).
        if (edit.choices !== undefined) {
            defined(this.#completion, 'the list a choice was pressed in').selected = index;
            this.#answered += 1;
            // The press means the choice alone, and is not taken again once an answer given later lands.
            this.#commitEdit(false);
            this.#invalidate();
            return;
        }
        const [text, caret] = acceptCandidate(this.#editorText(edit), candidate);
        this.#writeEditText(edit, text, caret, caret);
        this.#askReferences();
        this.#gateReferenceTexts();
        this.#tellPointState();
        this.#invalidate();
        // Last: a Consumer's completion that throws leaves the References asked and the Point state told.
        this.#requestCompletion(edit, false, caret);
    }

    // Where the box stands: beneath the surface typed in (ADR-0040). None before the grid has its geometry.
    #completionPlaceOf(edit: OpenEdit<Row>): CompletionPlace | undefined {
        const metrics = this.#options.metrics;
        const inBar = edit.surface === 'bar' && this.#options.formulaBar.shown;
        const geometry = this.#geometry;
        if (!inBar && geometry === undefined) return undefined;
        return completionPlace({
            inBar, barPx: inBar ? this.#formulaBarPx : this.#barPx, nameBoxWidthPx: metrics.nameBoxWidthPx, bandHeightPx: this.#bandHeightPx,
            rowHeightPx: metrics.rowHeightPx, visibleHeightPx: this.#visibleHeightPx,
            cellLeftPx: inBar ? 0 : this.#cellLeftPx(edit.cell.column),
            cellTopPx: inBar || geometry === undefined ? 0 : geometry.viewportTopPxOf(edit.cell.row, this.#scrollTopPx),
            cellHeightPx: inBar || geometry === undefined ? metrics.rowHeightPx : geometry.heightPxOf(edit.cell.row),
        });
    }

    // Stands a box beneath the surface typed in. A column's own, its choices or its calendar, stands in the editing
    // dialog where there is one, under its field (ADR-0850): the dialog covers the cell it would hang from.
    #standUnderEditor(element: HTMLElement, edit: OpenEdit<Row>, place: CompletionPlace): void {
        const { leftPx, widths } = popoverAcross(place.leftPx, this.#visibleWidthPx);
        const frame = edit.choices === undefined && edit.calendar === undefined ? undefined : edit.dialog;
        writeAttribute(element, 'style', frame !== undefined ? undefined : `left: ${leftPx}px; top: ${place.topPx}px; ${place.above ? 'transform: translateY(-100%); ' : ''}`
            + `${widths}; max-height: ${place.roomPx}px`);
        element.classList.toggle('ex-completion-framed', frame !== undefined);
        if (frame !== undefined) {
            if (element.parentNode !== frame.frame) frame.field.after(element);
        } else if (element.parentNode !== this.#root) {
            this.#scroller.after(element);
        }
    }

    // The list and the hint, and what the editor surfaces say of them to assistive technology: `aria-autocomplete`
    // where completion is declared, and while a list is shown, the list it controls and the chosen candidate on the
    // surface typed in.
    #paintCompletion(): void {
        const edit = this.#edit;
        const shown = this.#completion;
        const box = this.#completionBox;
        const place = edit === undefined || shown === undefined ? undefined : this.#completionPlaceOf(edit);
        if (place === undefined || shown === undefined) {
            box.hide();
            box.element.remove();
        } else {
            box.paint(shown.answer, shown.selected, this.#options.chrome?.editorCompletion);
            this.#standUnderEditor(box.element, defined(edit, 'the edit a list stands under'), place);
        }
        const listed = place !== undefined && this.#completionListOpen() ? shown : undefined;
        const typedIn = edit === undefined ? undefined : this.#surfaceOf(edit);
        const autocomplete = this.#options.completeEditorText === undefined && edit?.choices === undefined ? undefined : 'list';
        const cellField = edit === undefined ? undefined : this.#editorField(edit);
        for (const surface of [cellField, this.#bar.text]) {
            if (surface === undefined) continue;
            const controls = surface === typedIn ? listed : undefined;
            writeAttribute(surface, 'aria-autocomplete', autocomplete);
            writeAttribute(surface, 'aria-controls', controls === undefined ? undefined : box.listId);
            writeAttribute(surface, 'aria-activedescendant', controls === undefined || controls.selected === -1 ? undefined : box.optionId(controls.selected));
        }
        this.#paintCalendar();
    }

    // ---- The coloured text (ADR-0057) -----------------------------------------------------------------------

    // The layers, made the first time a References function is declared: the bar's stands in the band before its
    // field from then on, empty while no edit is open; the cell's is placed with the editor. None while no function is
    // declared, and those made before are taken away.
    #referenceTextLayers(): ReferenceTextLayers | undefined {
        const made = this.#referenceText;
        if (this.#options.referenceOutlines.referencesIn === undefined) {
            if (made !== undefined) {
                this.#referenceText = undefined;
                this.#bar.text?.classList.remove('ex-reference-text-shown');
                this.#edit?.element.classList.remove('ex-reference-text-shown');
                made.cell.uncolour();
                made.bar.uncolour();
                made.highlights.unregister();
                made.cell.element.remove();
                made.bar.element.remove();
                made.style.remove();
            }
            return undefined;
        }
        const doc = this.#root.ownerDocument;
        const layers = made ?? this.#makeReferenceTextLayers(doc);
        layers.style.follow();
        // Before the bar's text box, which a Chrome's field may be drawn in: the gate shows the colours over the core's own only.
        const textBox = this.#bar.textBox;
        if (layers.bar.element.nextSibling !== textBox && textBox.parentNode === this.#bar.band) this.#bar.band.insertBefore(layers.bar.element, textBox);
        return layers;
    }

    #makeReferenceTextLayers(doc: Document): ReferenceTextLayers {
        const highlights = new ReferenceHighlights(this.#ids);
        const style = new OwnStyleSheet(this.#root);
        style.replace(highlights.css);
        const layers: ReferenceTextLayers = {
            highlights, style,
            cell: new ReferenceTextLayer(doc, 'ex-reference-text ex-reference-text-cell'),
            bar: new ReferenceTextLayer(doc, 'ex-reference-text ex-reference-text-bar'),
        };
        this.#referenceText = layers;
        return layers;
    }

    // The coloured text shown in the surface the edit is in, the field holding DOM focus, as Excel colours only that
    // one, while the layer's text is the field's value and no IME composes there; the other surface keeps its plain
    // text. Both layers carry the text, so the colours follow a press from one surface into the other.
    // The References are not asked here: they were asked of the text in the input or the pass that changed it, where a
    // refused answer is refused. A text not yet asked about is not coloured.
    #gateReferenceTexts(): void {
        if (this.#destroyed) return;
        const layers = this.#referenceTextLayers();
        if (layers === undefined) return;
        const edit = this.#edit;
        const outlines = this.#referenceOutlines;
        const text = edit === undefined ? '' : this.#editorText(edit);
        const stretches = edit === undefined || outlines.askedFor !== text ? [] : layers.highlights.coloursOf(outlines.asked, this.#pointedSpan(edit));
        // The core's own field only: a Chrome's field is drawn in a look the layer is not measured against (ADR-0057).
        const cellField = edit === undefined || edit.slot !== undefined ? undefined : builtInEditor(edit.element);
        this.#gateReferenceText(layers, layers.cell, cellField, text, stretches);
        const barShown = edit !== undefined && this.#options.formulaBar.shown;
        writeAttribute(layers.bar.element, 'style', `left: ${this.#options.metrics.nameBoxWidthPx}px`);
        this.#gateReferenceText(layers, layers.bar, this.#bar.builtInText, barShown ? text : '', barShown ? stretches : []);
    }

    #gateReferenceText(layers: ReferenceTextLayers, layer: ReferenceTextLayer, field: EditorField | undefined, text: string,
        stretches: readonly ColouredStretch[]): void {
        const written = layer.write(text, stretches);
        // Beneath a text area the text breaks where the field breaks it (ADR-0879).
        layer.element.classList.toggle('ex-reference-text-lines', isA(field, 'HTMLTextAreaElement'));
        const shown = field !== undefined && this.#edit !== undefined && field.ownerDocument.activeElement === field
            && this.#composingIn !== field && field.value === text;
        if (field !== undefined) {
            const was = field.classList.contains('ex-reference-text-shown');
            if (shown !== was) field.classList.toggle('ex-reference-text-shown', shown);
            // Read only when the text or the look changed: the field's own scroll is heard as it happens.
            if (shown && (written || !was)) layer.scrollTo(field.scrollLeft, field.scrollTop);
        }
        if (shown) layer.colour(layers.highlights);
        else layer.uncolour();
    }

    // Where what Point wrote stands, shown selected (ADR-0051, ADR-0058): the Reference Point is writing, or the text a
    // press outside the grid wrote, while pointing; none otherwise. A look only: the field's text is never selected.
    #pointedSpan(edit: OpenEdit<Row>): PointedSpan | undefined {
        return this.#pointingContinues(edit) ? { start: this.#pointStart, length: this.#pointLength } : undefined;
    }

    // An editor surface's own events the coloured text follows: the keyboard leaving it, a composition, and its text
    // scrolled sideways.
    // Heard on the field, or on the band that holds whichever field stands: the keyboard's moves and the
    // compositions rise to it, and its scroll is heard in the capture phase, as a scroll does not rise.
    #hearSurface(holder: HTMLElement): void {
        holder.addEventListener('focusout', this.#onSurfaceChanged);
        holder.addEventListener('focusin', this.#onSurfaceChanged);
        holder.addEventListener('compositionstart', this.#onCompositionStarted);
        holder.addEventListener('compositionend', this.#onCompositionEnded);
        holder.addEventListener('scroll', this.#onSurfaceScrolled, true);
    }

    readonly #onSurfaceChanged = (): void => {
        this.#gateReferenceTexts();
    };

    readonly #onCompositionStarted = (event: Event): void => {
        if (isA(event.target, 'HTMLInputElement') || isA(event.target, 'HTMLTextAreaElement')) this.#composingIn = event.target;
        this.#gateReferenceTexts();
    };

    readonly #onCompositionEnded = (): void => {
        this.#composingIn = undefined;
        this.#gateReferenceTexts();
    };

    readonly #onSurfaceScrolled = (event: Event): void => {
        const field = event.target;
        const layers = this.#referenceText;
        if (layers === undefined || (!isA(field, 'HTMLInputElement') && !isA(field, 'HTMLTextAreaElement'))) return;
        if (field === this.#bar.builtInText) layers.bar.scrollTo(field.scrollLeft, field.scrollTop);
        else if (field === this.#edit?.element) layers.cell.scrollTo(field.scrollLeft, field.scrollTop);
    };

    // ---- Pointed at from outside (ADR-0058) ---------------------------------------------------------------------

    // Whether the grid is pointed at now: declared so, and holding no open edit of its own, which a press goes to.
    #pointedAtNow(): boolean {
        return this.#pointedAt?.isPointedAt === true && this.#edit === undefined;
    }

    // Hears the declaration passed, and answers its steps; stops hearing one no longer passed.
    #bindPointedAt(declared: GridPointedAt<Row> | undefined): void {
        if (declared === this.#pointedAt) return;
        this.#pointedAtStop?.();
        this.#pointedAtStop = undefined;
        this.#pointedAt = declared;
        if (declared === undefined) return;
        const stopHearing = declared.onChanged(() => { if (!this.#destroyed) this.#invalidate(); });
        const detach = declared.attach(this.#pointedAtAnswers);
        this.#pointedAtStop = () => {
            stopHearing();
            detach();
        };
    }

    // What the grid answers a declaration for arrow keys pressed elsewhere (DC-55): the Selection, the Focus and the
    // scroll do not move, except as a reveal asks.
    readonly #pointedAtAnswers: PointedAtGrid<Row> = {
        step: async (isRow, column, direction, isColumn) => this.#pointedStep(isRow, column, direction, isColumn),
        stepFromColumn: async (column, direction, isColumn) => this.#pointedStepFromColumn(column, direction, isColumn),
        reveal: async (isRow, column) => this.#revealPointedCell(isRow, column),
        revealColumn: async column => this.#revealPointedColumn(column),
    };

    /**
     * A press on the rows while the grid is pointed at (ADR-0058): its default prevented, so DOM focus stays where it
     * is, and handed over as the cell it landed on, or as more than one cell with Shift or on a Row Heading. The
     * Selection and the Focus do not move, and no edit opens or commits. A press on a cell is followed while its
     * button is down, so that a drag onto another cell is handed over too.
     */
    #handOverRowsPress(event: MouseEvent): void {
        event.preventDefault();
        this.#answered += 1;
        this.#invalidate();
        this.#pressHandedOver = true;
        this.#setDragging(false);
        const pointedAt = this.#pointedAt;
        if (event.button !== 0 || pointedAt === undefined || event.target !== this.#viewport) return;
        const at = this.#cellUnder(event);
        let press: GridPointedPress<Row>;
        if (this.#inRowHeadings(event)) {
            if (at === undefined) return;
            press = { kind: 'severalCells' };
        } else if (event.offsetX < 0 || event.offsetX >= this.#styles.geometry.totalWidthPx || at === undefined) {
            // Past the last column the rows are dead space, not the last column again.
            return;
        } else if (event.shiftKey) {
            press = { kind: 'severalCells' };
        } else {
            press = { kind: 'cell', row: this.#rowAt(at.row)?.row, column: itemAt(this.#options.columns, at.column).column.name };
            this.#handOver(pointedAt, press);
            this.#setDragging(true);
            this.#pointedDrag = { from: at, fromHeader: false, x: event.offsetX, clientX: event.clientX };
            return;
        }
        this.#handOver(pointedAt, press);
    }

    /**
     * A press on the header while the grid is pointed at (ADR-0058): handed over as the column whose header it landed
     * on, as several columns with Shift, as a Header Group's rectangle, or as more than one cell on the corner where
     * the Headings meet. Nothing is sorted, selected, grabbed or opened. A press on a column's header is followed
     * while its button is down, so that a drag onto another column is handed over too.
     */
    #handOverHeaderPress(event: MouseEvent): void {
        event.preventDefault();
        this.#pressHandedOver = true;
        this.#setDragging(false);
        const pointedAt = this.#pointedAt;
        if (event.button !== 0 || pointedAt === undefined || event.target !== this.#header.element) return;
        let press: GridPointedPress<Row>;
        if (this.#rowHeadingStyle !== undefined && this.#styles.geometry.isInLead(event.offsetX, this.#scrollLeftPx)) {
            press = { kind: 'severalCells' };
        } else {
            const column = this.#columnUnderHeader(event);
            if (column === undefined) return;
            const layout = this.#options.headerLayout;
            const tierPx = this.#options.metrics.headerHeightPx;
            if (layout.tierCount > 0 && event.offsetY < this.#headerPx - (layout.leafTierSpanOf(column) * tierPx)) {
                const tier = layout.tierCount - Math.floor(event.offsetY / tierPx);
                const group = layout.groups.find(candidate => column >= candidate.firstColumn && column < candidate.firstColumn + candidate.memberCount
                    && tier >= candidate.bottomTier && tier <= candidate.topTier);
                // An empty tier above a leaf that does not stretch there is no header at all.
                if (group === undefined) return;
                press = { kind: 'headerGroup' };
            } else if (event.shiftKey) {
                press = { kind: 'severalColumns' };
            } else {
                press = { kind: 'columnHeader', column: itemAt(this.#options.columns, column).column.name };
                this.#handOver(pointedAt, press);
                this.#setDragging(true);
                this.#pointedDrag = { from: cellPosition(0, column), fromHeader: true, x: event.offsetX, clientX: event.clientX };
                return;
            }
        }
        this.#handOver(pointedAt, press);
    }

    // Whether a click, a double click or a context menu on the rows or the header means nothing here: its press was
    // handed over, or, a click no press came before, the grid is pointed at now.
    #handedOver(): boolean {
        return this.#pressHandedOver || this.#pointedAtNow();
    }

    // A press handed over: the Consumer's answer is its own, and a failure of it reaches the page as its unhandled
    // rejection, as a source's does (ADR-0025).
    #handOver(pointedAt: GridPointedAt<Row>, press: GridPointedPress<Row>): void {
        this.#pointedPressHandOver = pointedAt.onPress(press);
    }

    /**
     * A move while a press handed over is held. From a cell, reaching another cell makes it a drag across cells;
     * from a header, reaching another column makes it a drag across columns. Either is handed over once, behind the
     * press it began with, and the drag ends there: nothing it passes over is selected.
     */
    #movePointedDrag(event: MouseEvent): void {
        const drag = defined(this.#pointedDrag, 'the press a pointed drag began with');
        const pointedAt = this.#pointedAt;
        let moved: boolean;
        if (drag.fromHeader) {
            // Placed by its client delta from the press, whatever element the event fired on, as a Heading drag is.
            const x = drag.x + (event.clientX - drag.clientX);
            const column = Number.isFinite(x) ? this.#styles.geometry.columnAt(x, this.#scrollLeftPx) : undefined;
            moved = column !== undefined && column !== drag.from.column;
        } else {
            const at = event.target === this.#viewport ? this.#cellUnder(event) : undefined;
            moved = at !== undefined && !sameCell(at, drag.from);
        }
        if (!moved) return;
        this.#setDragging(false);
        if (pointedAt === undefined) return;
        const dragged: GridPointedPress<Row> = { kind: drag.fromHeader ? 'severalColumns' : 'severalCells', dragged: true };
        const press = this.#pointedPressHandOver;
        // Behind the press, whatever its answer: its own failure has reached the page as its own rejection.
        void (async () => {
            await Promise.allSettled([press]);
            if (!this.#destroyed) await pointedAt.onPress(dragged);
        })();
    }

    // The first painted row `isRow` names, or none.
    #paintedRowOf(isRow: (row: Row) => boolean): number | undefined {
        const visible = this.#visible;
        if (visible === undefined) return undefined;
        for (let row = visible.start; row < visible.start + visible.count; row += 1) {
            const held = this.#rowAt(row);
            if (held !== undefined && isRow(held.row)) return row;
        }
        return undefined;
    }

    // The position, in the whole result, of the row `isRow` names: the painted rows are asked first, since the cell
    // pointed at was pressed or revealed there, and then the rest of the Window. None when the grid holds no such row.
    #pointedRowOf(isRow: (row: Row) => boolean): number | undefined {
        const painted = this.#paintedRowOf(isRow);
        if (painted !== undefined) return painted;
        const { window, windowStart } = this.#state;
        const found = window.findIndex(row => isRow(row));
        return found < 0 ? undefined : windowStart + found;
    }

    // The name of the nearest column left or right of `from` that `isColumn` answers true for, passing over the rest.
    #nearestColumn(from: number, direction: GridDirection, isColumn: (column: string) => boolean): string | undefined {
        const step = direction === 'left' ? -1 : 1;
        for (let c = from + step; c >= 0 && c < this.#options.columns.length; c += step) {
            const { name } = itemAt(this.#options.columns, c).column;
            if (isColumn(name)) return name;
        }
        return undefined;
    }

    // The cell one step from the named one (ADR-0058, "The keyboard"; DC-55): a row up or down in the current order,
    // in the same column, or the nearest column the Consumer names left or right, in the same row.
    #pointedStep(isRow: (row: Row) => boolean, column: string, direction: GridDirection, isColumn: (column: string) => boolean): GridPointedStep<Row> {
        const from = this.#columnNamed(column);
        const row = this.#destroyed || !this.#pointedAtNow() || from === undefined ? undefined : this.#pointedRowOf(isRow);
        if (from === undefined || row === undefined) return { kind: 'notHeld' };
        if (direction === 'up' || direction === 'down') {
            const next = direction === 'up' ? row - 1 : row + 1;
            if (next < 0 || next >= this.#totalRows) return { kind: 'edge' };
            const held = this.#rowAt(next);
            return held === undefined ? { kind: 'rowNotArrived', column } : { kind: 'cell', row: held.row, column };
        }
        const reached = this.#nearestColumn(from, direction, isColumn);
        return reached === undefined ? { kind: 'edge' } : { kind: 'cell', row: this.#rowAt(row)?.row, column: reached };
    }

    // What one step from a whole column reaches (ADR-0058, "The keyboard"; DC-55): down, the column's first row in
    // the current order; left or right, the nearest column the Consumer names, as a column; up, nothing.
    #pointedStepFromColumn(column: string, direction: GridDirection, isColumn: (column: string) => boolean): GridPointedStep<Row> {
        const from = this.#columnNamed(column);
        if (this.#destroyed || !this.#pointedAtNow() || from === undefined) return { kind: 'notHeld' };
        switch (direction) {
            case 'up':
                return { kind: 'edge' };
            case 'down': {
                if (this.#totalRows === 0) return { kind: 'edge' };
                const first = this.#rowAt(0);
                return first === undefined ? { kind: 'rowNotArrived', column } : { kind: 'cell', row: first.row, column };
            }
            case 'left':
            case 'right': {
                const reached = this.#nearestColumn(from, direction, isColumn);
                return reached === undefined ? { kind: 'edge' } : { kind: 'column', column: reached };
            }
            default:
                return unreachable(direction);
        }
    }

    // Scrolls the named cell into view, as Point's outline is kept in view (DC-55): the page turns where one is
    // paged. The Selection and the Focus do not move. Whether the grid holds the cell.
    #revealPointedCell(isRow: (row: Row) => boolean, column: string): boolean {
        const c = this.#columnNamed(column);
        const row = this.#destroyed || c === undefined ? undefined : this.#pointedRowOf(isRow);
        if (c === undefined || row === undefined) return false;
        this.#reveal(cellPosition(row, c));
        this.#invalidate();
        return true;
    }

    // Scrolls the named column into view across only (ADR-0058, 2026-10-01; DC-55): its body is what is dashed, and
    // no row of it is the one pointed at, so the rows stay where they are. Whether the grid shows the column.
    #revealPointedColumn(column: string): boolean {
        const c = this.#destroyed ? undefined : this.#columnNamed(column);
        if (c === undefined) return false;
        this.#revealColumns(c, c);
        this.#invalidate();
        return true;
    }

    // The dashes the declaration asks for, as the range they are drawn over: the named column's body across all its
    // rows, or its cell in the first painted row the declaration names. None for no dashes asked, a column the grid
    // does not show, or a row that is not painted: the grid never scrolls to show one. The same range while it is.
    // Asked again only when what it reads changed, since a row's dashes ask the Consumer about every painted row.
    #pointDashesRange(): SelectionRange | undefined {
        const dashes = this.#pointedAt?.dashes;
        const visible = this.#visible;
        const asked: PointDashesAsked = {
            dashes, columns: this.#options.columns, window: this.#state.window, windowStart: this.#state.windowStart,
            start: visible?.start, count: visible?.count, totalRows: this.#totalRows,
        };
        const was = this.#pointDashesAsked;
        if (was !== undefined && sameDashesAsked(was.asked, asked)) return was.range;
        const column = dashes === undefined || this.#totalRows <= 0 ? undefined : this.#columnNamed(dashes.column);
        let range: SelectionRange | undefined;
        if (dashes !== undefined && column !== undefined) {
            const isRow = dashes.row;
            if (isRow === undefined) {
                range = selectionRange(0, column, this.#totalRows, 1);
            } else {
                const found = this.#paintedRowOf(isRow);
                if (found !== undefined) range = selectionRange(found, column, 1, 1);
            }
        }
        const painted = range === undefined || was?.range === undefined || !sameSelectionRange(range, was.range) ? range : was.range;
        this.#pointDashesAsked = { asked, range: painted };
        return painted;
    }

    // The columns outlined: the Consumer's own, then the declaration's, the same list while neither changed.
    #outlinedColumnsBoth(): readonly GridOutlinedColumn[] | undefined {
        const own = this.#options.referenceOutlines.outlinedColumns;
        const declared = this.#pointedAt?.outlinedColumns;
        const was = this.#outlinedColumnsAsked;
        if (was !== undefined && was.own === own && was.declared === declared) return was.both;
        const both = own === undefined ? declared : declared === undefined ? own : [...own, ...declared];
        this.#outlinedColumnsAsked = { own, declared, both };
        return both;
    }

    // ---- The Formula Bar (ADR-0051) ---------------------------------------------------------------------------

    /** A key press in the grid's canonical form (ADR-0012), as this grid reads its own keys. */
    keyName(event: KeyboardEvent): string {
        return canonicalKey({
            key: event.key, ctrl: event.ctrlKey, shift: event.shiftKey, alt: event.altKey, meta: event.metaKey, metaIsPrimary: this.#metaIsPrimary,
        });
    }

    /** The view as the grid holds it now (ADR-0331): the Selection with the version it is written in, and the
     * offsets the grid last knew. */
    readView(): GridViewRead {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        this.#reconcileSelection();
        const selection = this.#held.selection;
        const view: GridViewRead = Object.freeze({
            rowSequenceVersion: this.#handedVersion(), selection, scrollTopPx: this.#scrollTopPx, scrollLeftPx: this.#scrollLeftPx,
        });
        this.#viewsRead.set(view, { selection, set: this.#rowSet });
        return view;
    }

    /**
     * Shows `view`, which this grid read, once the grid takes rows under `rowSequenceVersion`, the source's own, as
     * a find request names it, since a Consumer knows it before the grid takes the rows (ADR-0331): its Selection in place of the empty one a new version leaves (ADR-0011),
     * and its offsets. A Consumer that swaps the rows the grid shows hands the view of the rows it brings, under the
     * version it brings them with, as it brings them: the grid takes both in its next pass. A view
     * handed later replaces one not yet taken; one whose version the grid never takes is never shown, and a Selection
     * that does not fit the rows then shown is dropped, as a new version drops any, while the offsets still come back.
     * With `place`, that range and its Focus are selected in place of the view's Selection, where they fit, and the
     * Focus is revealed from the view's offsets: a place among the rows the Consumer brings, handed with them.
     */
    showViewWith(view: GridViewRead, rowSequenceVersion: number, place?: ViewPlace): void {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        const read = this.#viewsRead.get(view);
        if (read === undefined) throw new TypeError('A view handed back is one this grid read with readView (ADR-0331).');
        if (!Number.isInteger(rowSequenceVersion)) throw new TypeError('rowSequenceVersion is a whole number.');
        if (place !== undefined) checkPlace(place);
        this.#viewAhead = {
            selection: place ?? read.selection, set: read.set, version: rowSequenceVersion, topPx: view.scrollTopPx, leftPx: view.scrollLeftPx,
        };
        this.#invalidate();
    }

    /**
     * Shows rows this grid holds no view of, a Sheet shown for the first time, once the grid takes rows under
     * `rowSequenceVersion`, as {@link GridView.showViewWith} shows a view it read (ADR-0331): scrolled to the start,
     * with `place` selected where it is given and fits those rows, and nothing selected otherwise. They are rows of
     * their own: an edit open as they are taken stays open with the rows it was opened among, away (ADR-0331 §5). A
     * place selected is revealed.
     */
    showNewView(rowSequenceVersion: number, place?: ViewPlace): void {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        if (!Number.isInteger(rowSequenceVersion)) throw new TypeError('rowSequenceVersion is a whole number.');
        if (place !== undefined) checkPlace(place);
        this.#viewAhead = { selection: place, set: undefined, version: rowSequenceVersion, topPx: 0, leftPx: 0 };
        this.#invalidate();
    }

    /** The open edit's text as the grid holds it, or undefined while no edit is open: a Consumer deciding what a key of
     * its own means with an edit open reads the text it was pressed over (a Sheet shows another Sheet while a Formula
     * is typed, and not while a constant is, ADR-0331 §5). */
    readEditText(): string | undefined {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        const edit = this.#edit;
        return edit === undefined ? undefined : this.#editorText(edit);
    }

    /** Hands the keyboard to the grid: to the field an open edit is typed in, else to where the grid takes keys
     * (ADR-0080). For a Consumer's own control beside the grid, such as a Sheet's tabs, that gives it back. */
    focus(): void {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        const edit = this.#edit;
        if (edit === undefined) {
            this.#takeKeyboard();
            return;
        }
        const surface = this.#editSurface(edit);
        if (surface.isConnected) surface.focus({ preventScroll: true });
    }

    /** Says `sentence` in the live region as a refusal of the grid's own is said (ADR-0033, ADR-0240 section 11). */
    announce(sentence: string): void {
        if (typeof sentence !== 'string') throw new TypeError('announce is handed the sentence to say.');
        if (this.#destroyed) return;
        this.#sayRefusal(sentence);
    }

    /**
     * The keyboard back to the grid from something of the Consumer's that held it over the grid and goes away, a
     * dialog, a panel, a tab (DC-61, ADR-0070), or from a Chrome's frame outside it (ADR-0071): to the field an
     * open edit is typed in, else to the Keyboard Field, else the root (ADR-0080). Granted only while the keyboard
     * is still this grid's, DOM focus inside its root or on nothing, and not on the Formula Bar or the Name Box,
     * where the user is typing (ADR-0021): a control or a grid the user has moved to keeps it (ADR-0018). `from`,
     * the frame that holds the keyboard as it goes, widens the condition to DOM focus on it or inside it, so the
     * frame gives the keyboard back before it is removed (ADR-0050 item 16, note of 2026-10-12). It moves neither
     * the Focus nor the Selection and scrolls nothing. Once the grid is gone, it does nothing.
     */
    returnKeyboard(from?: Element): void {
        if (from !== undefined && !isA(from, 'Element')) throw new TypeError('returnKeyboard is handed the frame that holds the keyboard.');
        if (this.#destroyed) return;
        const active = this.#root.ownerDocument.activeElement;
        const fromFrame = from !== undefined && active !== null && from.contains(active);
        if (!fromFrame && (!this.#keyboardHere() || this.#onOwnField())) return;
        this.focus();
    }

    /**
     * Hands the keyboard the grid holds on to a control of the Consumer's own (DC-61, ADR-0070): the first control
     * of a frame or a tab opened from the grid, a dialog's Close, in place of the control's own `focus()`. A
     * container names its first enabled text field, its text selected, or else its first enabled control, and one
     * holding neither is refused with a RangeError. Granted under `returnKeyboard`'s condition, so a press the user
     * made meanwhile keeps the keyboard where it put it. It moves neither the Focus nor the Selection and paints
     * nothing; the control scrolls into view unless `preventScroll` says not to. Once the grid is gone, the control
     * takes the keyboard by its own focus.
     */
    handKeyboardTo(control: HTMLElement, options?: { readonly preventScroll?: boolean }): void {
        if (!isA(control, 'HTMLElement')) throw new TypeError('handKeyboardTo is handed the element that takes the keyboard.');
        // A control taken away since has nothing to hand the keyboard to.
        if (!control.isConnected) return;
        const { target, field } = keyboardTargetIn(control, 'handKeyboardTo');
        if (!this.#destroyed && (!this.#keyboardHere() || this.#onOwnField())) return;
        target.focus({ preventScroll: options?.preventScroll === true });
        field?.select();
    }

    // What the bar hears, handed to each bar made.
    readonly #barHooks: FormulaBarHooks = {
        textTyped: (text, inputType) => { this.#onBarTyped(text, inputType); },
        textInputAsked: inputType => this.#onBarInputAsked(inputType),
        textFocused: () => { this.#onBarFocused(); },
        nameBoxEntered: typed => { this.#onNameBoxEntered(typed); },
        nameBoxLeft: () => { this.#onNameBoxLeft(); },
        nameBoxFocused: () => { this.#onNameBoxFocused(); },
    };

    // The field an open edit is typed in: the bar's text where it was typed there and the field stands, else the
    // cell's editor.
    #editSurface(edit: OpenEdit<Row>): HTMLElement {
        const bar = edit.surface === 'bar' ? this.#bar.text : undefined;
        return bar?.isConnected === true ? bar : this.#editorField(edit) ?? edit.element;
    }

    // DOM focus on the Formula Bar's text, the Name Box or the Search Box, the fields of the grid's own beside the rows that hold
    // the keyboard while the user types in them: a hand-back leaves it there (ADR-0021, widened 2026-09-28).
    #onOwnField(): boolean {
        const active = this.#root.ownerDocument.activeElement;
        return active !== null && (active === this.#bar.text || active === this.#bar.nameBox || active === this.#searchBox.field || active === this.#builderBand.button || this.#filterRow.owns(active));
    }

    // A press or a key into the bar's text opens an edit on the Focus there, in Caret, its caret where the press
    // put it; an edit standing in the cell moves to the bar, in Caret (ADR-0051).
    readonly #onBarFocused = (): void => {
        const edit = this.#edit;
        if (edit !== undefined) {
            // Only a move from the cell is a new surface; the grid giving the bar its keyboard back keeps the mode
            // the user chose there with F2.
            if (edit.surface !== 'bar') {
                edit.surface = 'bar';
                edit.mode = 'caret';
                edit.slot?.review();
                // The outline goes with the move, and its Reference stays written (ADR-0051).
                if (this.#endPointing()) this.#invalidate();
                this.#tellPointState();
            }
            return;
        }
        // The bar holds the keyboard now: a menu standing closes without taking it back (ADR-0050, item 16).
        this.#closePopover(false);
        this.#reconcileSelection();
        if (this.#discardedAim()) return;
        const focus = this.#held.selection.focus;
        const held = focus === undefined ? undefined : this.#heldRowAt(focus.row);
        if (focus === undefined || held === undefined || !this.#editsIn(focus.column, held.row) || !this.#typesInto(focus) || !this.#bar.editable) return;
        this.#startEdit(focus, 'caret', this.#openingTextAt(focus), 'bar', true);
    };

    // Typed in the bar: the one uncommitted text, shown over the cell as well (ADR-0051).
    readonly #onBarTyped = (typed: string, inputType: string): void => {
        if (this.#edit === undefined) this.#onBarFocused();
        const edit = this.#edit;
        // No edit could open, though the last pass left the field writable (the column, the Selection or the rows
        // moved since): what was typed goes, and the next pass shows the Focus's text again, as the C# core does.
        if (edit === undefined) {
            this.#invalidate();
            return;
        }
        // A paste of lines, which a text area takes, is typed in one line where the cell's own field takes one (ADR-0879).
        // A Chrome's `input` shows its breaks as spaces, and they are kept.
        const field = this.#bar.text;
        const text = !edit.lines ? oneLine(typed) : field === undefined ? typed : fieldText(field, this.#editorText(edit));
        if (text !== typed && field !== undefined) {
            const { selectionStart, selectionEnd } = field;
            this.#bar.showText(text);
            field.setSelectionRange(selectionStart, selectionEnd);
        }
        this.#writeEditorText(edit, text);
        // Typed in the bar, a step of the edit's history as typing in the cell is; an undo there is the history's own.
        if (!isHistoryInput(inputType)) edit.history.typed(inputType, this.#editState(edit, this.#bar.text));
        this.#afterTyping(edit);
    };

    // An input about to be made in the bar's text: an undo or a redo of the edit open is the edit's history's, and the
    // bar's own is not made.
    #onBarInputAsked(inputType: string): boolean {
        const edit = this.#edit;
        if (!isHistoryInput(inputType) || edit === undefined) return false;
        this.#walkHistory(edit, inputType === 'historyRedo');
        return true;
    }

    // What follows the edit's text typed or given back by its history: Point ends, the References are asked again,
    // and the completion with them (ADR-0051, ADR-0057).
    #afterTyping(edit: OpenEdit<Row>): void {
        this.#typed(edit);
        this.#askReferences();
        this.#gateReferenceTexts();
        // Last: a Consumer's completion that throws leaves the References asked and the gate told.
        this.#requestCompletion(edit);
    }

    // Typed in the cell: shown in the bar as well (ADR-0051).
    // `event` is the field's input, none where the core typed the text itself (#carryKeyFieldText).
    readonly #onEditorTyped = (event?: Event): void => {
        const edit = this.#edit;
        if (edit !== undefined && this.#options.formulaBar.shown) this.#bar.showText(this.#editorText(edit));
        if (edit === undefined) return;
        // A step of the edit's history; an undo or a redo given back by the history is its own.
        const inputType = isA(event, 'InputEvent') ? event.inputType : 'insertText';
        if (!isHistoryInput(inputType)) edit.history.typed(inputType, this.#editState(edit, event?.target));
        this.#afterTyping(edit);
    };

    // A press back into the cell's editor: the edit is typed there again.
    readonly #onEditorFocused = (): void => {
        const edit = this.#edit;
        if (edit !== undefined) edit.surface = 'cell';
    };

    // A press into the Name Box, or into the Search Box, commits an edit standing, in place, as Excel's does; one a Reject or a refusal holds
    // takes the keyboard back to where it was typed (ADR-0051, ADR-0034).
    readonly #onNameBoxFocused = (): void => {
        const edit = this.#edit;
        // A commit pending lands in place too, the keyboard left where the user put it (ADR-0380).
        if (edit === undefined || this.#commitEdit(false) || this.#pending?.edit === edit) return;
        const surface = this.#editSurface(edit);
        if (surface.isConnected) surface.focus({ preventScroll: true });
    };

    // Enter in the Name Box: the keyboard is the grid's again, and the Consumer resolves what was typed and places
    // the Selection (ADR-0051; ADR-0050, item 4).
    readonly #onNameBoxEntered = (typed: string): void => {
        this.#takeKeyboard();
        this.#answered += 1;
        this.#invalidate();
        this.#options.formulaBar.onNameBoxEntered?.(typed);
    };

    // Escape in the Name Box: what was typed goes, and the keyboard is the grid's again.
    readonly #onNameBoxLeft = (): void => {
        this.#takeKeyboard();
        this.#answered += 1;
        this.#invalidate();
    };

    // The bar shows the Focus: the Name Box names it in the Consumer's words, and the text field holds the text an
    // edit would open on, the Entry on a Sheet, or, while an edit stands, its uncommitted text (ADR-0051). A cell
    // whose own text is empty may show the Consumer's borrowed text, dimmed and read only (ADR-0125).
    #paintFormulaBar(): void {
        const declared = this.#options.formulaBar;
        const bar = this.#bar;
        if (!declared.shown) {
            // A band taken away while it holds the keyboard hands it back first: to the editor, where an edit was
            // typed in the bar, or to the grid, so the next key is not the page's.
            if (bar.band.contains(this.#root.ownerDocument.activeElement)) {
                const edit = this.#edit;
                if (edit !== undefined) {
                    edit.surface = 'cell';
                    (this.#editorField(edit) ?? edit.element).focus({ preventScroll: true });
                } else {
                    this.#takeKeyboard();
                }
            }
            bar.band.remove();
            // A Chrome's fields go with the band, and are drawn again when it shows.
            bar.hide();
            return;
        }
        // A field the Consumer's Chrome now draws by another mount function is made again, though not while it is in
        // use, holding the keyboard or an edit typed there: its contents stand until a pass where it is not (ADR-0390).
        const doc = this.#root.ownerDocument;
        bar.adopt({ text: this.#options.chrome?.formulaBarText, nameBox: this.#options.chrome?.nameBox },
            box => box.contains(doc.activeElement) || (box.classList.contains('ex-formula-bar-text') && this.#edit?.surface === 'bar'));
        if (bar.band.parentNode !== this.#root) this.#scroller.after(bar.band);
        const edit = this.#edit;
        const read = this.#barReading();
        bar.paint({
            heightPx: this.#formulaBarPx,
            widthPx: this.#options.width === 'stretch' ? undefined : this.#options.width,
            nameBoxWidthPx: this.#options.metrics.nameBoxWidthPx,
            nameBox: this.#nameBoxText(read.named),
            text: edit === undefined ? read.text : this.#editorText(edit),
            borrowed: edit === undefined && read.borrowed,
            editable: edit !== undefined || read.editable,
            lines: edit === undefined ? read.lines : edit.lines,
            nameBoxLabel: read.nameBoxLabel,
            textLabel: read.textLabel,
        });
    }

    // The Group Panel (ADR-0862): a chip per column grouped by, in its header's words, or the name where the grid has no
    // such column.
    #paintGroupPanel(): void {
        const grouping = this.#options.grouping;
        const panel = this.#groupPanel;
        if (grouping?.shown !== true) {
            panel.band.remove();
            return;
        }
        if (panel.band.parentNode !== this.#root) this.#scroller.after(panel.band);
        const gesture = this.#columnGesture;
        const name = gesture === undefined || gesture.kind === 'resize' ? undefined : gesture.name;
        const place = gesture === undefined || gesture.kind === 'resize' ? undefined : gesture.place;
        panel.paint({
            topPx: this.#groupPanelTopPx, heightPx: this.#options.metrics.headerHeightPx, widthPx: this.#options.width === 'stretch' ? undefined : this.#options.width,
            chips: grouping.by.map(each => {
                const column = this.#columnNamed(each);
                const label = column === undefined ? each : itemAt(this.#options.columns, column).header;
                return { name: each, label, remove: filledWords(this.#labelOf(gridLabelIds.groupPanelRemove), { label }) };
            }),
            label: this.#labelOf(gridLabelIds.groupPanel), empty: this.#labelOf(gridLabelIds.groupPanelEmpty),
            drop: name === undefined || place === undefined ? undefined : { name, place },
        });
    }

    // Whether the user may group by a column (ADR-0862): one with values to group by, unless it is declared otherwise.
    #groupable(column: number): boolean {
        const { column: { queryable, groupable } } = itemAt(this.#options.columns, column);
        return queryable !== false && groupable !== false;
    }

    // What the user asked to group by, said to the Consumer; nothing where it is nothing new.
    #groupBy(by: readonly string[] | undefined): void {
        const grouping = this.#options.grouping;
        if (grouping === undefined || by === undefined || sameItems(by, grouping.by)) return;
        this.#reconcileSelection();
        grouping.heard(Object.freeze([...by]));
    }

    /**
     * Searches the rows for `text` (ADR-0852): the source is handed its Filter with a Search of the words over the
     * columns the grid shows, every column's own condition kept. A text of no word takes the Search away.
     */
    search(text: string): void {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        if (typeof text !== 'string') throw new TypeError('search is handed the text to search the rows for.');
        const searched = searchWords(text).length > 0;
        const columns = this.#searchedColumns;
        if (searched && columns.length === 0) throw new Error('No column of the grid can be searched: every one is `queryable: false` (ADR-0852).');
        const filter = this.#state.filter;
        const search = searched ? { text: text.trim(), columns } : undefined;
        if (searchesEqual(search, filter?.search)) return;
        this.#source.setFilter(filterSearching(filter, search));
        this.#invalidate();
    }

    // The columns a Search of the grid's own names: those shown that the source may be asked about.
    get #searchedColumns(): readonly string[] {
        return searchedColumnsOf(this.#options.columns);
    }

    // The Filter Row's fields stand over the columns the header paints, and show each column's condition in force (ADR-0853).
    #paintFilterRow(): void {
        const row = this.#filterRow;
        if (!this.#options.showFilterRow) {
            if (row.element.contains(this.#root.ownerDocument.activeElement)) this.#takeKeyboard();
            if (row.element.isConnected) row.dispose();
            this.#filterFieldOwed = undefined;
            return;
        }
        if (this.#header.element.nextSibling !== row.element) this.#header.element.after(row.element);
        const { geometry } = this.#styles;
        const stands = geometry.count === this.#options.columns.length;
        const field = (c: number): FilterRowField => {
            const { column, header } = itemAt(this.#options.columns, c);
            const pinned = geometry.isHeld(c);
            return {
                name: column.name, index: c, pinned, style: pinned ? this.#styles.pinnedCell(c) : this.#styles.cell(c),
                awayStyle: `position: absolute; left: ${geometry.offsetPxOf(c)}px; width: ${geometry.widthPxOf(c)}px`,
                column: column.queryable === false ? undefined : { type: column.type, dateType: column.dateType, culture: this.#options.culture, temporal: this.#options.temporal, words: id => this.#labelOf(id) },
                spec: this.#filterOf(column.name),
                label: filledWords(this.#labelOf(gridLabelIds.filterRowField), { label: header }),
                textOf: value => textFor(column, value),
            };
        };
        const scrollable = this.#scrollable;
        const slice = scrollable === undefined ? [] : Array.from({ length: scrollable.count }, (_, i) => scrollable.start + i);
        const painted = [...geometry.heldColumns, ...slice].toSorted((a, b) => a - b);
        row.paint({
            topPx: this.#headerPx, heightPx: this.#options.metrics.headerHeightPx, rowIndex: headerRowsOf(this.#options.headerLayout) + 1,
            lead: this.#rowHeadingStyle, gap: scrollable !== undefined && this.#styles.hasGap(scrollable.start) ? this.#styles.gap(scrollable.start) : undefined,
            trailing: { first: geometry.firstTrailing, gap: this.#styles.gapBeforeTrailing(scrollable) },
            fields: stands ? painted.map(field) : [],
            fieldOf: name => {
                const c = stands ? this.#columnNamed(name) : undefined;
                return c === undefined ? undefined : field(c);
            },
            words: id => this.#labelOf(id),
        });
        if (this.#filterFieldOwed !== undefined && row.focus(this.#filterFieldOwed)) {
            this.#filterFieldOwed = undefined;
            // The field left may stand for a column scrolled away, kept only while it held the keyboard.
            this.#invalidate();
        }
    }

    // Tab from one column's field to the next that has one, revealed first; past the last the keyboard is the grid's, and
    // before the first the browser's own Shift+Tab goes on.
    #moveFilterField(name: string, step: 1 | -1): boolean {
        const from = this.#columnNamed(name);
        if (from === undefined) return false;
        let to = from + step;
        while (to >= 0 && to < this.#options.columns.length && itemAt(this.#options.columns, to).column.queryable === false) to += step;
        if (to < 0) return false;
        this.#answered += 1;
        if (to >= this.#options.columns.length) {
            this.#takeKeyboard();
        } else {
            this.#revealColumns(to, to);
            this.#filterFieldOwed = itemAt(this.#options.columns, to).column.name;
        }
        this.#invalidate();
        return true;
    }

    // The columns the Filter Builder offers: those shown that carry a value.
    get #builderColumns(): readonly FilterBuilderColumn[] {
        return this.#options.columns.filter(({ column }) => column.queryable !== false).map(({ column, header }) => ({
            name: column.name, header, type: column.type, dateType: column.dateType, culture: this.#options.culture, temporal: this.#options.temporal,
            words: id => this.#labelOf(id), textOf: value => textFor(column, value),
        }));
    }

    // The conditions across columns, every other part of the Filter kept (ADR-0855).
    #setWhere(where: FilterGroup | undefined): void {
        const { filter } = this.#state;
        this.#answered += 1;
        this.#invalidate();
        const next = filterWhere(filter, where);
        if (!filtersEqual(filter, next)) this.#source.setFilter(next);
    }

    // The band's button opens the panel, and closes it where it stands. An open edit is committed first, as a column's menu
    // commits it (ADR-0010, ADR-0034).
    #toggleFilterBuilder(): void {
        this.#answered += 1;
        this.#invalidate();
        if (this.#pointedAtNow() || !this.#commitEdit()) return;
        const standing = this.#popover;
        if (standing?.kind === 'consumer' && standing.element.querySelector('.ex-builder') !== null) {
            this.#closePopover(true);
            return;
        }
        const panel = new FilterBuilderPanel(this.#root.ownerDocument, {
            id: `${this.#ids}builder`, columns: this.#builderColumns, group: this.#state.filter?.where, words: id => this.#labelOf(id),
            apply: group => {
                this.#closePopover(true);
                this.#setWhere(group);
            },
            cancel: () => { this.#closePopover(true); },
            refused: words => { this.#sayRefusal(words); },
        });
        this.#standFrame(() => panel.element, this.#labelOf(filterBuilderLabelIds.title), true);
        panel.focusFirst();
    }

    // The declarations a Column Panel is opened on, as text to compare: the choices, the columns in their order and the pinned count.
    #columnPanelSubject(): string {
        return JSON.stringify([this.#options.columnPanel?.choices, this.#options.columns.map(({ column: { name } }) => name), this.#styles.geometry.requestedPinnedCount,
            this.#styles.geometry.requestedPinnedTrailingCount]);
    }

    // The Column Panel that stands, and what it was opened on; none once its frame is no longer the popover.
    get #standingColumnPanel(): { readonly on: string } | undefined {
        const standing = this.#columnPanelOn;
        return standing !== undefined && this.#popover?.element === standing.frame ? standing : undefined;
    }

    /** Commits the open edit in its place in the Input Order, and answers once it has landed (ADR-0858 section 5). */
    async commitEdit(): Promise<boolean> {
        const placed = (): Promise<void> => this.inOrder(() => undefined);
        // One commit at a time: one the user has made already, or work of the Consumer's, lands first.
        await placed();
        this.#commitEdit(false);
        await placed();
        return this.#edit === undefined;
    }

    /**
     * Opens the Column Panel (ADR-0856), as the column menu's `Columns…` does: an open edit is committed first. False where the
     * edit could not be, and the panel does not open. Throws where no `columnChoices` are declared.
     */
    openColumnPanel(): boolean {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        const declared = this.#options.columnPanel;
        if (declared === undefined) throw new Error('The Column Panel shows the columns a grid could show: declare columnChoices and onColumnsChosen (ADR-0856).');
        this.#answered += 1;
        this.#invalidate();
        if (this.#pointedAtNow() || !this.#commitEdit()) return false;
        const panel = new ColumnPanel(this.#root.ownerDocument, {
            id: `${this.#ids}columns`,
            entries: columnPanelEntries(declared.choices, this.#options.columns.map(({ column: { name } }) => name), this.#styles.geometry.requestedPinnedCount,
                this.#styles.geometry.requestedPinnedTrailingCount),
            words: id => this.#labelOf(id),
            apply: chosen => {
                this.#closePopover(true);
                this.#options.columnPanel?.heard(chosen);
            },
            cancel: () => { this.#closePopover(true); },
            say: words => { this.#sayRefusal(words); },
        });
        this.#standFrame(() => panel.element, this.#labelOf(columnPanelLabelIds.title), true);
        const frame = this.#popover?.element;
        if (frame === undefined) throw new Error('Internal: the Column Panel stands in no frame.');
        this.#columnPanelOn = { frame, on: this.#columnPanelSubject() };
        panel.focusFirst();
        return true;
    }

    // The band says the conditions in force, whoever set them: the panel, code, or a view brought back.
    #paintFilterBuilder(): void {
        const { element: band } = this.#builderBand;
        if (!this.#options.showFilterBuilder) {
            if (band.contains(this.#root.ownerDocument.activeElement)) this.#takeKeyboard();
            if (band.isConnected) band.remove();
            return;
        }
        if (band.parentNode !== this.#root) this.#scroller.before(band);
        const width = this.#options.width === 'stretch' ? undefined : this.#options.width;
        const across = this.#options.showSearchBox
            ? width === undefined ? 'left: 50%; right: 0' : `left: ${width / 2}px; width: ${width / 2}px`
            : width === undefined ? 'left: 0; right: 0' : `left: 0; width: ${width}px`;
        const where = this.#state.filter?.where;
        const columns = this.#builderColumns;
        this.#builderBand.paint({
            style: `top: ${this.#formulaBarPx}px; height: ${this.#options.metrics.headerHeightPx}px; ${across}`,
            summary: where === undefined ? '' : groupSummary(where, name => columns.find(column => column.name === name), id => this.#labelOf(id)),
            enabled: columns.length > 0,
            openLabel: this.#labelOf(filterBuilderLabelIds.open), clearLabel: this.#labelOf(filterBuilderLabelIds.clear),
        });
    }

    // The Search Box shows the words in force, whoever set them: the box, the handle, or a view brought back.
    #paintSearchBox(): void {
        const box = this.#searchBox;
        if (!this.#options.showSearchBox) {
            if (box.band.contains(this.#root.ownerDocument.activeElement)) this.#takeKeyboard();
            if (box.band.isConnected) box.dispose();
            return;
        }
        // Before the scroller, so Tab comes to the box ahead of the grid.
        if (box.band.parentNode !== this.#root) this.#scroller.before(box.band);
        const search = this.#state.filter?.search;
        box.paint({
            topPx: this.#formulaBarPx,
            heightPx: this.#options.metrics.headerHeightPx,
            widthPx: this.#options.width === 'stretch' ? undefined : this.#options.width,
            shared: this.#options.showFilterBuilder,
            text: search === undefined ? '' : search.text,
            enabled: this.#searchedColumns.length > 0,
            label: this.#labelOf(gridLabelIds.searchBox),
            clearLabel: this.#labelOf(gridLabelIds.searchBoxClear),
        });
    }

    // The Name Box's text, as the C# core's NameBoxText: the Consumer's words for the Focus (`named`). While a pointing
    // outline stands over an open edit it names the outline's Focus instead, as Excel's does in Point (the Focus itself
    // has not moved), and the edited cell again the moment the outline goes; while what Point wrote came from outside
    // the grid, nothing, since the cell pressed there has no name here and naming the edited cell would read as
    // pointing at it (ADR-0058). While a selecting drag holds the button over more than one cell, the Consumer's words
    // for the range's size, as Excel's shows `4R x 3C` (ADR-0052). Asked on each pass: these change between passes
    // that leave the Focus where it was.
    #nameBoxText(named: string): string {
        const declared = this.#options.formulaBar;
        if (this.#edit !== undefined) {
            if (this.#pointedFromOutside) return '';
            const pointer = this.#pointer?.focus;
            if (pointer !== undefined) return this.#nameBoxWords(declared.nameBoxLabel?.(pointer), 'nameBoxLabel');
        }
        // A drag across Headings shows its size in the Size Tip instead, and the Name Box is empty while the tip shows;
        // over one column or row it names the Focus (ADR-0052, 2026-09-29).
        if (this.#headingDrag) return this.#sizeTipText() === undefined ? named : '';
        const range = this.#held.selection.focusRange;
        const sizeLabel = declared.nameBoxSizeLabel;
        if (sizeLabel === undefined || range === undefined || !this.#dragging || this.#handleDrag !== undefined
            || this.#pointDragging || rangeCellCount(range) <= 1) {
            return named;
        }
        const size: unknown = sizeLabel(range);
        if (size === undefined) return named;
        return this.#nameBoxWords(size, 'nameBoxSizeLabel');
    }

    #nameBoxWords(words: unknown, from: string): string {
        if (words === undefined) return '';
        if (typeof words !== 'string') throw new TypeError(`${from} answers the Name Box's text, not ${typeof words} (ADR-0051).`);
        return words;
    }

    // The Consumer's words for the Focus, or for the one range selected (ADR-0051, ADR-0832).
    #nameOfFocus(focus: CellPosition | undefined, range: SelectionRange | undefined): string {
        const label = this.#options.formulaBar.nameBoxLabel;
        if (focus === undefined || label === undefined) return '';
        const named: unknown = label(focus, range);
        if (typeof named !== 'string') throw new TypeError(`nameBoxLabel answers the Name Box's text, not ${typeof named} (ADR-0051).`);
        return named;
    }

    // What the bar reads of the Focus, asked of the Consumer again only when the Focus, its row's instance or a
    // declaration it is read through changed: a scroll's passes ask nothing (ADR-0003).
    #barReading(): BarReading<Row> {
        const declared = this.#options.formulaBar;
        const focus = this.#held.selection.focus;
        const held = focus === undefined ? undefined : this.#heldRowAt(focus.row);
        const range = this.#held.selection.ranges.length === 1 ? this.#held.selection.ranges[0] : undefined;
        const last = this.#barRead;
        if (last !== undefined && last.declared === declared && last.cellPaint === this.#options.cellPaint && last.columns === this.#options.columns
            && last.commandLabel === this.#options.commandLabel && last.editHeard === this.#options.onEdit
            && last.placeholder === this.#placeholderMode && last.row === held?.row
            && (focus === undefined ? last.focus === undefined : last.focus !== undefined && sameCell(last.focus, focus))) {
            if (last.range === undefined ? range === undefined : range !== undefined && sameSelectionRange(last.range, range)) return last;
            // Only what the Selection covers changed: the Focus's text stands, and its words are asked again.
            this.#barRead = { ...last, range, named: this.#nameOfFocus(focus, range) };
            return this.#barRead;
        }
        let text = '';
        let borrowed = false;
        if (focus !== undefined && held !== undefined) {
            // Borrowed text, where the Consumer lends any, wins over the cell's own, as the C# core's does: a spilled
            // cell paints its Value, and the bar shows the Anchor's Formula in its place (ADR-0125).
            const borrow = declared.borrowedText;
            const lent: unknown = borrow?.(held.row, itemAt(this.#options.columns, focus.column).column);
            if (lent !== undefined && typeof lent !== 'string') throw new TypeError(`formulaBarBorrowedText answers text or undefined, not ${typeof lent}.`);
            if (lent === undefined) {
                text = this.#openingTextAt(focus);
            } else {
                text = lent;
                borrowed = true;
            }
        }
        const read: BarReading<Row> = {
            focus, range, row: held?.row, declared, cellPaint: this.#options.cellPaint, columns: this.#options.columns, commandLabel: this.#options.commandLabel,
            editHeard: this.#options.onEdit, placeholder: this.#placeholderMode, text, borrowed, named: this.#nameOfFocus(focus, range),
            editable: focus !== undefined && held !== undefined && !borrowed && this.#editsIn(focus.column, held.row) && this.#typesInto(focus),
            lines: focus !== undefined && held !== undefined && this.#editedOnLines(held.row, itemAt(this.#options.columns, focus.column), text),
            nameBoxLabel: this.#labelOf(gridLabelIds.nameBox),
            textLabel: this.#labelOf(gridLabelIds.formulaBar),
        };
        this.#barRead = read;
        return read;
    }

    // The Consumer hears whether an edit is open when that is not what it last heard (ADR-0050 section 6).
    #tellEditing(): void {
        this.#holdEditKey();
        const open = this.#edit !== undefined;
        if (open === this.#heardOpen) return;
        this.#heardOpen = open;
        this.#options.onEditingChanged?.(open);
    }

    // The key an open edit follows, told to the source it was opened over, and taken back as the edit ends: a source
    // that hands over a slice of its Window then names that row wherever its Window holds it (ADR-0440 section 5).
    #holdEditKey(): void {
        const edit = this.#edit;
        const held = this.#heldEditKey;
        if (held !== undefined && (edit === undefined || held.source !== edit.source || held.key !== edit.key)) {
            this.#heldEditKey = undefined;
            held.source.holdKey?.(undefined);
        }
        if (edit?.key === undefined || this.#heldEditKey !== undefined) return;
        this.#heldEditKey = { source: edit.source, key: edit.key };
        edit.source.holdKey?.(edit.key);
    }

    // ---- Delete and the fill keys (ADR-0054, ADR-0035) -------------------------------------------------------

    // A write raised while a fill's rows are still asked for comes after the fill in the user's order, so the
    // fill, which would land later over it, is given up and said to be (the spine's sixth rule): the newer
    // write stands whatever the source's round trip took.
    #supersedeFill(): void {
        const fill = this.#fill;
        if (fill === undefined) return;
        fill.abort();
        this.#fill = undefined;
        this.#refuse({ kind: 'paste', reason: 'cancelled' });
    }

    // Whether a write key is the grid's: someone hears the write, and some column takes one.
    #writes(heard: ((intent: never) => unknown) | undefined): boolean {
        return heard !== undefined && this.#options.columns.some(({ editable }) => editable);
    }

    // Whether a write heard by `heard` may land in a column: declared Editable, and heard (ADR-0035).
    #columnTakes(column: number, heard: unknown): boolean {
        const columns = this.#options.columns;
        return heard !== undefined && column >= 0 && column < columns.length && itemAt(columns, column).editable;
    }

    // The Selection a write key is aimed at, judged on the newest rows the source holds (ADR-0142 D5). One the
    // rows or the source took away since it was painted refuses the write aloud, never writing over rows the
    // user did not select (ADR-0011); with nothing selected the key only places the Focus, as any first key
    // does (ADR-0012). `undefined` once answered.
    #writeTarget(): Selection | undefined {
        this.#source.publishGathered?.();
        this.#reconcileSelection();
        const dropped = this.#droppedAim;
        if (dropped !== undefined) {
            this.#refuse({ kind: 'paste', reason: dropped.reason === 'sourceChanged' ? 'sourceChanged' : 'orderMoved' });
            return undefined;
        }
        const selection = this.#held.selection;
        if (!selection.isEmpty) return selection;
        const start = this.#firstVisibleCell();
        if (start !== undefined) this.#apply(selection.click(start, this.#extent));
        return undefined;
    }

    // The last test of a write's gate (ADR-0520 sections 3 and 4): the cells of its planned target in the columns
    // whose `editable` asks the row. `then` raises the write, and runs at once where no column of the target asks, or
    // where the Window holds every row to ask and each answers yes. Rows beyond the Window are read from the source
    // first, as a copy reads them (ADR-0005), and the write is pending meanwhile (ADR-0380 section 3): the inputs made
    // behind it wait, and an Escape cancels it, said by `cancelled`. A cell whose row answers no refuses the write
    // whole and is named; so do more cells to ask than a copy carries, and rows that could not all be had. `then`
    // does not run for a write refused here.
    #askTarget(targets: readonly SelectionRange[], edit: OpenEdit<Row> | undefined, then: () => void, cancelled?: () => void): void {
        const columns = this.#options.columns;
        const ask = targetRowsToAsk(targets, column => itemAt(columns, column).editableOf !== undefined);
        if (ask.runs.length === 0) {
            then();
            return;
        }
        if (ask.cellCount > this.#options.copyCellCap) {
            this.#refuse({ kind: 'paste', reason: 'tooLarge' });
            return;
        }
        const judged = (rowAt: (row: number) => Row): boolean => {
            const cell = firstCellNotEditable(targets, column => itemAt(columns, column).editableOf, rowAt);
            if (cell === undefined) return true;
            this.#refuse({ kind: 'paste', reason: 'targetCellNotEditable' }, cell.column, cell.row);
            return false;
        };
        const { window, windowStart } = this.#state;
        const holds = ({ start, count }: RowRange): boolean => start >= windowStart && start + count <= windowStart + window.length;
        if (ask.runs.every(holds)) {
            if (judged(row => itemAt(window, row - windowStart))) then();
            return;
        }
        const source = this.#source;
        const version = this.#sequence();
        const controller = new AbortController();
        const reading = Promise.all(ask.runs.map(async run => (holds(run)
            ? window.slice(run.start - windowStart, run.start - windowStart + run.count)
            : source.rows(run, controller.signal))));
        this.#pend(reading, {
            controller, edit, phase: 'rows',
            cancelled: cancelled ?? ((): void => { this.#refuse({ kind: 'paste', reason: 'cancelled' }); }),
        }, false, answers => {
            // Judged on the newest rows the source holds, as the gesture was (ADR-0142 D5): what moved while the rows
            // were out makes them, and the positions they were asked at, someone else's (ADR-0011).
            this.#source.publishGathered?.();
            if (source !== this.#source) {
                this.#refuse({ kind: 'paste', reason: 'sourceChanged' });
                return false;
            }
            if (version !== this.#sequence()) {
                this.#refuse({ kind: 'paste', reason: 'orderMoved' });
                return false;
            }
            const rows = new Map<number, Row>();
            let short = columns !== this.#options.columns;
            ask.runs.forEach((run, index) => {
                const answered = itemAt(answers, index);
                if (answered.length < run.count) short = true;
                else for (let offset = 0; offset < run.count; offset++) rows.set(run.start + offset, itemAt(answered, offset));
            });
            // A run that came back short is not the whole target, and a row not asked is never read as a yes.
            if (short) {
                this.#refuse({ kind: 'paste', reason: 'targetRowsUnavailable' });
                return false;
            }
            if (!judged(row => this.#askedRow(rows, row))) return false;
            then();
            return true;
        }, () => {
            // Said, and the failure itself left to surface: the refusal is the user's, the error the Consumer's.
            this.#refuse({ kind: 'paste', reason: 'targetRowsUnavailable' });
        });
    }

    // A row read for a write's gate, by its position. A Consumer's row may be any value, `undefined` among them, so
    // the position is what is checked.
    #askedRow(rows: ReadonlyMap<number, Row>, row: number): Row {
        if (!rows.has(row)) throw new Error(`Internal: row ${row} was not read for the write's gate.`);
        return rows.get(row) as Row; // oxlint-disable-line typescript/no-unsafe-type-assertion -- the position was checked above
    }

    // Delete (ADR-0054): one Clear Intent over the whole Selection, judged by the paste's gate as a 1×1 block,
    // so only the empty Selection and the Editable declaration can refuse it, in ADR-0035's order. No verdict
    // runs: there is no value to judge.
    #clear(): void {
        const target = this.#writeTarget();
        const heard = this.#options.onClear;
        if (target === undefined || heard === undefined) return;
        const decision = planPaste(target, pasteShape(1, 1), column => this.#columnTakes(column, heard));
        if (decision.refused) {
            this.#refuse({ kind: 'paste', reason: decision.reason }, decision.reason === 'targetNotEditable' ? decision.column : undefined);
            return;
        }
        const { targets } = decision.plan;
        this.#askTarget(targets, undefined, () => {
            // Asked again once the rows are in: a Consumer that stopped hearing a clear meanwhile takes none.
            const hears = this.#options.onClear;
            if (hears === undefined) {
                this.#refuse({ kind: 'paste', reason: 'cancelled' });
                return;
            }
            this.#supersedeFill();
            const written = this.#noteUserWrite(targets);
            let returned = false;
            try {
                this.#asOneStep(() => { hears(new GridClearIntent(targets, this.#handedVersion())); });
                returned = true;
            } finally {
                // What the source gathered while the Consumer wrote is put out as its handler returns (D5).
                this.#source.publishGathered?.();
                this.#userWriteAnswered(written, !returned);
            }
        });
    }

    // ---- Rows added and deleted (ADR-0858) -----------------------------------------------------------------

    #insertRows(side: 'above' | 'below'): void {
        this.#source.publishGathered?.();
        this.#reconcileSelection();
        const heard = this.#options.onInsertRows;
        if (heard === undefined) return;
        const { selection } = this.#held;
        const { focus, ranges } = selection;
        // A grid with no rows has nothing to select, and its first row is asked for all the same.
        const empty = this.#totalRows === 0;
        const refused = empty ? undefined : rowsRefusal(ranges, this.#totalRows, this.#options.columns.length);
        const range = focus === undefined ? undefined : ranges.find(each => rangeContains(each, focus));
        if (refused !== undefined || (!empty && range === undefined)) {
            this.#refuseRows(refused === undefined ? 'emptySelection' : refused);
            return;
        }
        const at = range === undefined ? { beside: undefined, position: 0, count: 1 } : insertionBeside(range, side);
        const { window, windowStart } = this.#state;
        const intent = new GridInsertRowsIntent<Row>(side, at.beside === undefined ? undefined : window[at.beside - windowStart], at.position, at.count, this.#handedVersion());
        const column = focus === undefined ? 0 : focus.column;
        this.#askRows(() => heard(intent), () => intent.said === undefined ? undefined : { kind: 'added', said: intent.said, column });
    }

    #deleteRows(): void {
        this.#source.publishGathered?.();
        this.#reconcileSelection();
        const heard = this.#options.onDeleteRows;
        if (heard === undefined) return;
        const { selection } = this.#held;
        const refused = rowsRefusal(selection.ranges, this.#totalRows, this.#options.columns.length);
        if (refused !== undefined) {
            this.#refuseRows(refused);
            return;
        }
        const intent = new GridDeleteRowsIntent(rowsTouched(selection.ranges), this.#handedVersion());
        const column = defined(selection.focus, 'the Focus of a Selection that names rows').column;
        const top = itemAt(intent.ranges, 0).start;
        this.#askRows(() => heard(intent), () => intent.said === undefined ? undefined : { kind: 'deleted', count: intent.said, row: top, column });
    }

    // Raises a rows' intent, and owes the Focus its place once the Consumer has said what it did. An answer that comes later
    // is waited for in the Input Order, so what is typed after the key lands where it would had it come at once.
    #askRows(raise: () => void | PromiseLike<void>, done: () => RowsDone<Row> | undefined): void {
        const asked = { source: this.#source, version: this.#sequence(), selection: this.#held.selection };
        const answered = (): void => {
            if (this.#destroyed) return;
            const said = done();
            if (said === undefined) return;
            this.#source.publishGathered?.();
            this.#rowsPlaced = { ...asked, done: said };
            this.#reconcileSelection();
            this.#invalidate();
        };
        const answer = this.#asOneStep(raise);
        if (isThenable(answer)) void this.#placeWork(async () => { await answer; answered(); }, undefined, undefined);
        else answered();
    }

    // Whether the rows on screen are those the Consumer's answer left. A source of `GridSource.from` has them as it answers,
    // a Filter that hides them included. Rows given as `rows` come with the next options, as another source, and one that
    // fetches brings them under a new order: until then the place is owed. Rows none of which is shown have no place to wait for.
    #rowsArrived({ source, version, done }: RowsPlaced<Row>): boolean {
        if (done.kind === 'added' && 'position' in done.said && done.said.position === undefined) return true;
        return this.#source !== source || this.#sequence() !== version || (this.#options.own === undefined && source instanceof InMemoryGridSource);
    }

    #refuseRows(reason: RowsRefusalReason): void {
        this.#sayRefusal(this.#labelOf(rowsRefusalLabelIds[reason]));
        this.#options.onRefused?.({ kind: 'rows', reason });
    }

    // The Focus on the first row added, or on the row that took a deleted one's place, and what was done said. The order the
    // rows arrived in dropped the Selection (ADR-0011); this places it anew by the rows. A Selection the user placed since
    // the gesture is theirs, and stays.
    #placeRows({ done, selection }: RowsPlaced<Row>, was: Selection): void {
        const { window, windowStart } = this.#state;
        const { row, hidden } = done.kind === 'added' ? placeOfAdded(done.said, window, windowStart)
            : { row: this.#totalRows === 0 ? undefined : Math.min(done.row, this.#totalRows - 1), hidden: false };
        if ((was === selection || was.isEmpty) && row !== undefined && row < this.#totalRows && done.column < this.#options.columns.length) {
            this.#focusAt(cellPosition(row, done.column));
        }
        if (done.kind === 'deleted') {
            this.#sayRefusal(filledWords(this.#labelOf(rowLabelIds.deleted), { count: String(done.count) }));
        } else {
            // A source that fetches may hold a row outside its Window: only one that has every row, or the Consumer, can say
            // that one is hidden.
            const known = 'position' in done.said || this.#source instanceof InMemoryGridSource;
            const count = 'position' in done.said ? done.said.count : done.said.rows.length;
            this.#sayRefusal(filledWords(this.#labelOf(hidden && known ? rowLabelIds.addedHidden : rowLabelIds.added), { count: String(count) }));
        }
    }

    // One cell selected and brought into view, where the rows it was found among have just been taken in.
    #focusAt(target: CellPosition): void {
        this.#held = HeldSelection.of(this.#sequence(), Selection.empty.click(target, this.#extent));
        this.#reveal(target);
    }

    // Ctrl+D and Ctrl+R (ADR-0035): the source row or column read in its raw, locale-free form, never the
    // displayed text, which may be rounded or ####, and raised as one paste intent. Rows the Window holds are
    // read from it at once; the rest are asked of the source, and anything short of the whole source refuses
    // the fill rather than filling from a guess.
    #fillFromKey(direction: 'down' | 'right'): void {
        const target = this.#writeTarget();
        const heard = this.#options.onPaste;
        if (target === undefined || heard === undefined) return;
        const decision = planFill(target, direction, column => this.#columnTakes(column, heard), { cellCap: this.#options.copyCellCap });
        if (decision.refused) {
            this.#refuse({ kind: 'paste', reason: decision.reason }, decision.reason === 'targetNotEditable' ? decision.column : undefined);
            return;
        }
        const { plan } = decision;
        // The cells written are asked, never the cells read: the source may hold ones that take no write (ADR-0520).
        this.#askTarget(plan.paste.targets, undefined, () => { this.#fillPlanned(plan); });
    }

    // A fill key's plan, its target judged: the source read, from the Window or the source, and the intent raised.
    #fillPlanned(plan: FillPlan): void {
        const heard = this.#options.onPaste;
        // Nobody hears a paste any more: the fill has nowhere to go, and says so.
        if (heard === undefined) {
            this.#refuse({ kind: 'paste', reason: 'cancelled' });
            return;
        }
        const { topRow, rowCount } = plan.source;
        const { window, windowStart } = this.#state;
        this.#supersedeFill();
        if (topRow >= windowStart && topRow + rowCount <= windowStart + window.length) {
            this.#raiseFill(plan, window.slice(topRow - windowStart, topRow - windowStart + rowCount), heard);
            return;
        }
        const fill = new AbortController();
        this.#fill = fill;
        const source = this.#source;
        const columns = this.#options.columns;
        const version = this.#sequence();
        // oxlint-disable-next-line ex-grid/no-catch -- an aborted fill's own rejection is expected and refuses nothing; any other failure is said and rethrown
        void source.rows({ start: topRow, count: rowCount }, fill.signal).then(rows => {
            if (fill.signal.aborted) return;
            this.#fill = undefined;
            // A source replaced while the rows were asked for: they were read from the source the key was aimed
            // at, and its positions are another source's rows now (ADR-0142).
            if (source !== this.#source) {
                this.#refuse({ kind: 'paste', reason: 'sourceChanged' });
                return;
            }
            // An order or columns that moved while the rows were asked for make both the rows and the positions
            // someone else's (ADR-0011); a run that came back short is not the whole source.
            if (rows.length < rowCount || version !== this.#sequence() || columns !== this.#options.columns) {
                this.#refuse({ kind: 'paste', reason: 'sourceUnavailable' });
                return;
            }
            // Nobody hears a paste any more: the fill has nowhere to go, and says so.
            const now = this.#options.onPaste;
            if (now === undefined) this.#refuse({ kind: 'paste', reason: 'cancelled' });
            else this.#raiseFill(plan, rows, now);
        }, (error: unknown) => {
            if (fill.signal.aborted) return;
            this.#fill = undefined;
            // Said, and the failure itself left to surface: the refusal is the user's, the error the Consumer's.
            this.#refuse({ kind: 'paste', reason: 'sourceUnavailable' });
            throw error;
        });
    }

    // The fill's one paste intent, its block read from the source's rows as each cell's raw value.
    #raiseFill(plan: FillPlan, rows: readonly Row[], heard: (intent: GridPasteIntent) => void | PromiseLike<void>): void {
        const { source } = plan;
        const columns = this.#options.columns;
        const values = rows.map(row => Array.from({ length: source.columnCount },
            (_, offset) => rawText(itemAt(columns, source.leftColumn + offset).column.value(row))));
        // Raw values are written in the invariant notation, and read so (ADR-0050, item 10): never shown text,
        // which a Consumer reads under its own culture, `1234.5` becoming 12345 under de-DE.
        const controller = new AbortController();
        const intent = new GridPasteIntent(plan.paste, values, values.map(row => row.map(() => 'invariant' as const)),
            this.#handedVersion(), undefined, controller.signal, undefined, source);
        const written = this.#noteUserWrite(plan.paste.targets);
        const answer = this.#heardNow(() => heard(intent), failed => { this.#intentAnswered(intent, written, failed); });
        if (answer !== undefined) this.#intentPending(answer, intent, controller, written, () => undefined);
        this.#invalidate();
    }

    // ---- The Context Menu (ADR-0036, ADR-0039, ADR-0040) -------------------------------------------------

    // A secondary click on the rows. Outside the Selection it collapses it onto the cell it lands on, so what a
    // command will act on is what the user can see; inside it, the Selection stands. The browser's own menu
    // never appears over the rows. A press past an open editor commits it first; a Reject or a refusal holds
    // it, and the click opens nothing (ADR-0010, ADR-0034).
    readonly #onContextMenu = (event: MouseEvent): void => {
        // The browser's own menu for a finger held on the Selection Handle is not the user's (ADR-0700).
        if (isA(event.target, 'Element') && (this.#selectionHandleElements.has(event.target) || this.#selectionActionsElements.has(event.target))) {
            event.preventDefault();
            return;
        }
        // The grip on a Row Heading's edge is that heading's: the menu opens there as it does a pixel above (ADR-0871).
        const onGrip = this.#rowGripPoint(event);
        if (event.target !== this.#viewport && onGrip === undefined) return;
        event.preventDefault();
        // The browser's own menu for a held touch (Android's long press) is the grid's long press, made now and once;
        // any other contextmenu while a touch is down, or for one the grid has answered, opens nothing more (ADR-0700).
        if (this.#gestures.active || this.#touchTaken) {
            const candidate = this.#gestures.pressLongNow();
            if (candidate !== undefined) this.#onLongPress(candidate);
            return;
        }
        if (this.#handedOver()) return;
        this.#answered += 1;
        this.#invalidate();
        // A commit made pending holds this event, which is taken again at its turn, with the press still noted.
        if (!this.#commitEdit()) return;
        // The press that raised it says the cell, read before the commit or the page's answer to it moved anything;
        // a contextmenu with no press of its own reads the cell under it now.
        const pressed = this.#secondaryPress ?? onGrip;
        this.#secondaryPress = undefined;
        this.#reconcileSelection();
        const at = pressed === undefined ? this.#cellUnder(event) : pressed.at;
        const topPx = pressed === undefined ? this.#viewportYOf(event) : pressed.topPx;
        if (at === undefined || topPx === undefined) {
            this.#closePopover(true);
            return;
        }
        this.#tabReleased = false;
        const selection = this.#held.selection;
        if (!selection.contains(at)) this.#apply(selection.click(at, this.#extent));
        this.#openContextMenu(at, pressed === undefined ? event.offsetX - this.#scrollLeftPx : pressed.leftPx, topPx);
    };

    // The kind of pointer pressed anywhere in the instance (ADR-0045 revised Q9, ADR-0700 section 4): a touch puts the
    // Keyboard Field in `inputmode="none"`, so focusing it opens no software keyboard, and an actual mouse press takes
    // that off. A pen or a pointer the browser cannot name changes nothing.
    readonly #onPointerKind = (event: PointerEvent): void => {
        // A contact anywhere else in the grid takes a standing column handle away (ADR-0700 section 10).
        const handle = this.#columnHandle;
        if (handle !== undefined && event.target !== handle.element && this.#columnGesture === undefined) {
            this.#dropColumnHandle();
            this.#invalidate();
        }
        if (event.pointerType === 'touch') {
            this.#keyField.setAttribute('inputmode', 'none');
            // A touch takes the Selection Handle, but not while a drag holds the meaning it began with (Q9). A first touch
            // on the fill handle painted for the mouse only does that: it starts no Fill and no selection.
            if (!this.#touchHandles && !this.#dragging) {
                this.#swallowedTouch = this.#fillHandleUnder(event) === undefined ? undefined : event.pointerId;
                this.#touchHandles = true;
                this.#invalidate();
            }
        } else if (event.pointerType === 'mouse') {
            this.#keyField.removeAttribute('inputmode');
            // The mouse has its own fill handle: a Fill by touch standing ends, written nothing.
            if (this.#touchFill !== undefined && !(isA(event.target, 'Node') && this.#touchFill.bar.contains(event.target))) this.#cancelTouchFill();
            // A touch the grid answered is over: the mouse's own secondary click opens its menu again.
            this.#touchTaken = false;
            // A mouse press brings its presentation back; a mouse that only moves does not (Q9).
            if (this.#touchHandles && !this.#dragging) {
                this.#touchHandles = false;
                this.#invalidate();
            }
        }
    };

    // A touch contact pressed on the rows: its facts to the recogniser, and the cell it landed on read now, where the
    // user saw it, with the Row Sequence Version it was read in. A contact on anything that takes its own press, an
    // action's button or a row's checkbox, is that control's, and makes no candidate here.
    readonly #onTouchDown = (event: PointerEvent): void => {
        if (event.pointerType !== 'touch') return;
        // A finger in a Row Panel is its contents' (ADR-0876 section 7).
        if (this.#rowPanels.contains(event.target)) return;
        // A first touch on the mouse's fill handle has done its one thing, and its lift is stopped (Q9).
        if (this.#swallowedTouch === event.pointerId) {
            this.#swallowedTouch = undefined;
            this.#touchTaken = true;
            return;
        }
        // While the Selection Handle is dragged, another finger makes nothing of its own here.
        if (this.#selectionDrag !== undefined) return;
        // A finger on the actions button is the button's: its lift opens the menu, and nothing else is made of it.
        if (isA(event.target, 'Element') && this.#selectionActionsElements.has(event.target)) {
            if (!this.#gestures.active) {
                this.#cancelTouchFill();
                this.#touchTaken = true;
                this.#actionsPress = { pointerId: event.pointerId, client: { x: event.clientX, y: event.clientY } };
            }
            return;
        }
        const handle = isA(event.target, 'Element') ? this.#selectionHandleElements.get(event.target) : undefined;
        // A contact anywhere else on the rows ends a Fill by touch, written nothing (ADR-0045 Q27).
        if (handle === undefined) this.#cancelTouchFill();
        if (handle !== undefined && !this.#gestures.active) {
            this.#startSelectionDrag(event, handle);
            return;
        }
        if (!this.#gestures.active) {
            this.#touchTaken = false;
            this.#touchPress = event.target === this.#viewport || event.target === this.#spacer
                ? {
                    pointerId: event.pointerId, at: this.#cellUnder(event), leftPx: event.offsetX - this.#scrollLeftPx, topPx: this.#viewportYOf(event),
                    version: this.#sequence(), client: { x: event.clientX, y: event.clientY },
                }
                : undefined;
            this.#viewport.addEventListener('pointermove', this.#onTouchMove);
        }
        this.#gestures.down(touchFact(event));
    };

    readonly #onTouchMove = (event: PointerEvent): void => {
        if (event.pointerType === 'touch') this.#gestures.move(touchFact(event));
    };

    // A contact lifted: a tap is left to the browser's compatibility events, which select as a press does; the second
    // tap of a double tap is the grid's, and its compatibility events are stopped at the touchend that follows.
    readonly #onTouchUp = (event: PointerEvent): void => {
        if (event.pointerType !== 'touch') return;
        if (this.#selectionDrag?.pointerId === event.pointerId) {
            this.#liftSelectionHandle();
            return;
        }
        if (this.#actionsPress?.pointerId === event.pointerId) {
            this.#liftSelectionActions(event);
            return;
        }
        const candidate = this.#gestures.up(touchFact(event));
        if (!this.#gestures.active) this.#viewport.removeEventListener('pointermove', this.#onTouchMove);
        // While cells are chosen for a Reference, a second tap points again, as the first did (ADR-0700 section 12).
        if (candidate?.kind !== 'doubleTap' || this.#edit?.dialog?.stage !== undefined) return;
        this.#touchTaken = true;
        this.#takeTouch(candidate);
    };

    readonly #onTouchCancel = (event: PointerEvent): void => {
        if (event.pointerType !== 'touch') return;
        // A drag of the Selection Handle the browser took back keeps the last Selection it reached (RT-12).
        if (this.#selectionDrag?.pointerId === event.pointerId) {
            this.#setDragging(false);
            // A Fill's drag interrupted discards its preview, and the Fill with it (ADR-0045 Q20).
            this.#cancelTouchFill();
            this.#invalidate();
            return;
        }
        // A finger on the actions button the browser took for a pan opens nothing.
        if (this.#actionsPress?.pointerId === event.pointerId) {
            this.#actionsPress = undefined;
            return;
        }
        this.#gestures.cancel(event.pointerId);
        if (!this.#gestures.active) this.#viewport.removeEventListener('pointermove', this.#onTouchMove);
    };

    // A tap on the Selection's actions button (ADR-0045 Q5, ADR-0700 section 14): the Context Menu over the Selection as
    // it stands, at the Focus, placed by the finger as a long press's is. A finger that moved off the button before its
    // lift, as far as a tap's slop, took nothing. Taken in its place in the Input Order, as a long press is.
    #liftSelectionActions(event: PointerEvent): void {
        const press = this.#actionsPress;
        this.#actionsPress = undefined;
        if (press === undefined || Math.hypot(event.clientX - press.client.x, event.clientY - press.client.y) > touchParameters.slopPx) return;
        const take = (): void => {
            if (this.#destroyed || this.#handedOver() || this.#edit !== undefined) return;
            const focus = this.#held.selection.focus;
            const geometry = this.#geometry;
            if (focus === undefined || geometry === undefined) return;
            this.#touchContextMenu(focus, this.#cellLeftPx(focus.column), geometry.viewportTopPxOf(focus.row, this.#scrollTopPx), press.client);
        };
        if (!this.#stepInTurn(take)) take();
    }

    // The lift's touchend: where the grid answered the contact itself, the browser's compatibility mousedown, click
    // and dblclick would answer it a second time, so they are stopped here, the one place they can be (ADR-0260).
    readonly #onTouchEnd = (event: TouchEvent): void => {
        if (this.#touchTaken && event.cancelable) event.preventDefault();
    };

    readonly #onLongPress = (candidate: TouchCandidate): void => {
        this.#touchTaken = true;
        this.#takeTouch(candidate);
    };

    // A finger taken on the Selection Handle (ADR-0045 Q6, ADR-0700): the drag follows it wherever it goes, the Viewport
    // holding the pointer, so its moves are read in the Viewport's offsets, the rows' arithmetic (ADR-0012), whatever
    // the layers paint meanwhile. The handle's box takes `touch-action: pinch-zoom`, so the finger pans nothing, and a
    // second finger still pinches (ADR-0260). Its lift's compatibility events are the grid's to stop.
    #startSelectionDrag(event: PointerEvent, drawn: DrawnSelectionHandle): void {
        const handle = this.#selectionHandle();
        if (handle === undefined) return;
        this.#touchTaken = true;
        const half = touchParameters.selectionHandleGrabPx / 2;
        const fingerX = drawn.leftPx + event.offsetX;
        const fingerY = drawn.topPx + event.offsetY;
        this.#selectionDrag = {
            pointerId: event.pointerId, version: this.#sequence(), corner: handle.corner,
            toCornerX: half - event.offsetX, toCornerY: half - event.offsetY,
            downX: event.clientX, downY: event.clientY, moved: false, reached: undefined,
        };
        // The cell under the finger, for a lift that never moved (#liftSelectionHandle).
        this.#selectionDragDown = this.#cellAtSelectionHandle(drawn, fingerX, fingerY);
        this.#viewport.setPointerCapture(event.pointerId);
        this.#viewport.addEventListener('pointermove', this.#onSelectionHandleMove);
        this.#setDragging(true);
    }

    // The cell under a point of the handle's box, given in the box's layer's offsets (#cellAtGrip's arithmetic).
    #cellAtSelectionHandle(drawn: DrawnSelectionHandle, x: number, y: number): CellPosition | undefined {
        const geometry = this.#geometry;
        const visible = this.#visible;
        if (geometry === undefined || visible === undefined) return undefined;
        const band = drawn.band;
        const row = band === undefined ? geometry.rowAt(y + geometry.offsetPxOf(visible.start)) : this.#bandRowAt(band, y);
        const column = this.#styles.geometry.columnAt(x + (drawn.pinned ? this.#scrollLeftPx : 0), this.#scrollLeftPx);
        return row === undefined || column === undefined ? undefined : cellPosition(row, column);
    }

    // A move of the finger on the handle: the corner, which keeps its distance from the finger, reaches a cell when it
    // passes half a row into it, and the Extent goes there; the Focus stays (RT-5). At the Viewport's edge the rows
    // scroll as a selecting drag's do (ADR-0008).
    readonly #onSelectionHandleMove = (event: PointerEvent): void => {
        const drag = this.#selectionDrag;
        if (drag?.pointerId !== event.pointerId || event.target !== this.#viewport) return;
        if (!drag.moved && Math.hypot(event.clientX - drag.downX, event.clientY - drag.downY) > touchParameters.slopPx) drag.moved = true;
        const bias = this.#options.metrics.rowHeightPx / 2;
        const x = event.offsetX + drag.toCornerX + (drag.corner.horizontal === 'right' ? -bias : bias);
        const y = event.offsetY + drag.toCornerY + (drag.corner.vertical === 'bottom' ? -bias : bias);
        const at = drag.moved ? this.#handleTarget(x, y, drag.corner) : undefined;
        if (at !== undefined && (drag.reached === undefined || !sameCell(at, drag.reached))) {
            drag.reached = at;
            if (this.#moveSelectionHandle(at)) this.#invalidate();
        }
        const fingerY = this.#viewportYOf(event);
        if (fingerY !== undefined) this.#updateEdgeBand(event.offsetX - this.#scrollLeftPx, fingerY);
    };

    // The cell a handle's corner at (x, y) in the Viewport's offsets reaches. Whole columns move along the columns
    // only, so a corner over the header still reaches its column; whole rows along the rows only.
    #handleTarget(x: number, y: number, corner: SelectionHandleCorner): CellPosition | undefined {
        const geometry = this.#geometry;
        const visible = this.#visible;
        if (geometry === undefined || visible === undefined) return undefined;
        const column = this.#styles.geometry.columnAt(x, this.#scrollLeftPx);
        const row = geometry.rowAtReadable(y + geometry.offsetPxOf(visible.start) - geometry.contentOffsetAt(this.#scrollTopPx), this.#scrollTopPx, this.#draggedFrom);
        if (corner.wholeColumns) return column === undefined ? undefined : cellPosition(0, column);
        if (corner.wholeRows) return row === undefined ? undefined : cellPosition(row, 0);
        return row === undefined || column === undefined ? undefined : cellPosition(row, column);
    }

    // The Selection a reached cell makes, against the Selection the drag began on: an order moved or a Selection
    // replaced meanwhile ends the drag, and nothing moves (principle 6).
    #moveSelectionHandle(at: CellPosition): boolean {
        const drag = this.#selectionDrag;
        if (drag === undefined) return false;
        const fill = this.#touchFill;
        if (fill !== undefined) return this.#moveTouchFill(fill, drag.version, at);
        const edit = this.#edit;
        if (edit?.dialog?.stage !== undefined) return this.#movePointHandle(edit, at);
        if (this.#sequence() !== drag.version || this.#handedOver()) {
            this.#setDragging(false);
            return false;
        }
        const next = selectionHandleMove(this.#held.selection, at, this.#extent);
        return next !== undefined && this.#apply(next);
    }

    // The finger lifted from the handle. One that never moved was a tap where the handle's box lies over the cells:
    // outside the Selection it selects the cell, as a tap there would; inside it, the Selection stands.
    #liftSelectionHandle(): void {
        const drag = this.#selectionDrag;
        const down = this.#selectionDragDown;
        this.#setDragging(false);
        this.#invalidate();
        // A Fill's handle lifted writes nothing: its preview stands for Apply (ADR-0045 Q10).
        if (this.#touchFill !== undefined) return;
        // The outline's handle lifted leaves the Reference it wrote standing (ADR-0700 section 12).
        if (this.#edit?.dialog?.stage !== undefined) return;
        if (drag === undefined || drag.moved || down === undefined || this.#sequence() !== drag.version) return;
        this.#answered += 1;
        if (!this.#held.selection.contains(down)) this.#apply(this.#held.selection.click(down, this.#extent));
    }

    #endSelectionDrag(): void {
        if (this.#selectionDrag === undefined) return;
        this.#selectionDrag = undefined;
        this.#selectionDragDown = undefined;
        this.#stopEdgeTimer();
        this.#viewport.removeEventListener('pointermove', this.#onSelectionHandleMove);
    }

    // A candidate taken in its place in the Input Order, behind whatever is held (ADR-0240), against the press it was
    // made of: a press read in another Row Sequence Version, or made where no cell was, means nothing now (principle 6).
    #takeTouch(candidate: TouchCandidate): void {
        const press = this.#touchPress;
        if (press?.pointerId !== candidate.pointerId) return;
        const take = (): void => {
            if (this.#destroyed || press.at === undefined || press.topPx === undefined || this.#sequence() !== press.version || this.#handedOver()) return;
            // While cells are chosen for a Reference, a tap points and nothing else opens (ADR-0700 section 12).
            if (this.#edit?.dialog?.stage !== undefined) return;
            if (candidate.kind === 'longPress') this.#touchContextMenu(press.at, press.leftPx, press.topPx, press.client);
            else if (candidate.kind === 'doubleTap') this.#touchEdit(press.at, press.client);
        };
        if (!this.#stepInTurn(take)) take();
    }

    // A long press on the rows: the Selection's actions, as a secondary click opens them (ADR-0045 Q5). Inside the
    // Selection it stands; outside, the pressed cell becomes it first. The menu writes nothing.
    #touchContextMenu(at: CellPosition, leftPx: number, topPx: number, client: ClientPoint): void {
        this.#answered += 1;
        this.#invalidate();
        if (!this.#commitEdit()) return;
        this.#reconcileSelection();
        this.#tabReleased = false;
        const selection = this.#held.selection;
        if (!selection.contains(at)) this.#apply(selection.click(at, this.#extent));
        this.#openContextMenu(at, leftPx, topPx, client);
    }

    // A double tap on the rows: the edit a double click opens, where the cell edits (ADR-0045 Q4); elsewhere the
    // Consumer hears it, as a double click is heard. The field the edit is typed in has no `inputmode="none"`, so the
    // software keyboard opens for it in this gesture (ADR-0261).
    #touchEdit(at: CellPosition, client: ClientPoint | undefined): void {
        if (this.#edit !== undefined) return;
        this.#reconcileSelection();
        this.#answered += 1;
        this.#invalidate();
        if (this.#isEditableCell(at)) {
            this.#apply(this.#held.selection.click(at, this.#extent));
            if (!this.#typesInto(at)) return;
            this.#framedFrom = client;
            try {
                this.#startEdit(at, 'caret', this.#openingTextAt(at), 'cell', true, true);
            } finally {
                this.#framedFrom = undefined;
            }
            return;
        }
        this.#tellEditNotOpened(at);
        this.#options.onCellDoubleClick?.(at);
    }

    // The Context Menu from the keyboard, on the Focus, which is inside the Selection by construction, so
    // nothing about the Selection changes. It opens at the Focus cell's corner, where the user's attention
    // already is (ADR-0036).
    #openContextMenuAtFocus(): void {
        this.#reconcileSelection();
        const focus = this.#held.selection.focus;
        if (focus === undefined || this.#geometry === undefined) return;
        // Under a pager the Focus may stand on another page, which the menu turns to and reveals the Focus on, as a
        // key that reveals it does (ADR-0015): the menu opens over the page that holds its cell.
        const size = this.#options.pageSize;
        if (size !== undefined && this.#turnPageTo(Math.floor(focus.row / size))) {
            this.#scrollTopPx = defined(this.#geometry, 'the geometry a page turn resolves').scrollTopToReveal(focus.row, 0);
            this.#resolve();
            this.#invalidate();
        }
        const geometry = defined(this.#geometry, 'the geometry a page turn resolves');
        this.#openContextMenu(focus, this.#cellLeftPx(focus.column), geometry.viewportTopPxOf(focus.row, this.#scrollTopPx));
    }

    // A cell's left edge in the Viewport's readable box, as the C# core's CellCorner reads it: a Pinned
    // Column's stands still, any other's moves with the scroll.
    #cellLeftPx(column: number): number {
        const columns = this.#styles.geometry;
        return columns.offsetPxOf(column) + columns.heldShiftPx(column, this.#scrollLeftPx) - this.#scrollLeftPx;
    }

    // Opens the Context Menu on `cell`, at (leftPx, topPx) in the Viewport's readable box: the core's commands,
    // then the Consumer's, asked for now. Its first enabled item takes the keyboard (ADR-0039). A cell whose
    // row the Window does not hold opens nothing: there is no row to hand the commands. Commands answered later
    // take the menu's place in the Input Order (ADR-0421): it stands once they come, and what was typed meanwhile
    // reaches it then.
    #openContextMenu(cell: CellPosition, leftPx: number, topPx: number, client?: ClientPoint): void {
        const { window, windowStart } = this.#state;
        const slice = cell.row - windowStart;
        if (slice < 0 || slice >= window.length || cell.column >= this.#options.columns.length) return;
        const canCopy = !this.#held.selection.isEmpty;
        const core: GridCommand[] = [
            coreCommand(gridCommandIds.copy, canCopy, () => { this.#commandCopy(false); }),
        ];
        if (!this.#options.hideCopyWithHeaders) {
            core.push(coreCommand(gridCommandIds.copyWithHeaders, canCopy, () => { this.#commandCopy(true); }));
        }
        // A grid that takes a paste offers it here, where a phone, which has no Ctrl+V, finds it (ADR-0700 section 5).
        if (this.#writes(this.#options.onPaste)) core.push(coreCommand(gridCommandIds.paste, canCopy, () => this.#commandPaste()));
        // While touch is the input, a grid that fills offers Fill here: a phone has no fill handle to drag (ADR-0700 s11).
        if (this.#touchHandles && this.#options.showFillHandle && this.#options.onFill !== undefined) {
            core.push(coreCommand(gridCommandIds.fill, fillHandleRange(this.#held.selection) !== undefined, () => { this.#enterTouchFill(); }));
        }
        // While touch is the input, the edit a double tap opens and Delete's clear, which a phone has no key for (ADR-0700 s14).
        if (this.#touchHandles) {
            const focus = this.#held.selection.focus;
            const editable = focus !== undefined && this.#isEditableCell(focus);
            core.push(coreCommand(gridCommandIds.edit, editable, () => {
                if (focus === undefined) return;
                if (this.#typesInto(focus)) this.#touchEdit(focus, client);
                else this.#engage();
            }));
            if (this.#writes(this.#options.onClear)) core.push(coreCommand(gridCommandIds.clear, canCopy, () => { this.#clear(); }));
        }
        const named = rowsRefusal(this.#held.selection.ranges, this.#totalRows, this.#options.columns.length) === undefined;
        if (this.#options.onInsertRows !== undefined) {
            core.push(coreCommand(gridCommandIds.insertRowsAbove, named, () => { this.#insertRows('above'); }),
                coreCommand(gridCommandIds.insertRowsBelow, named, () => { this.#insertRows('below'); }));
        }
        if (this.#options.onDeleteRows !== undefined) core.push(coreCommand(gridCommandIds.deleteRows, named, () => { this.#deleteRows(); }));
        // A row's height without a drag, for a keyboard and a touch, where a grid hears one (ADR-0871, WCAG 2.5.7).
        if (this.#options.onRowHeightChanged !== undefined) {
            const against = this.#orderNow();
            core.push(coreCommand(gridCommandIds.rowHeight, true, () => { this.#openRowHeight(cell.row, against); }),
                coreCommand(gridCommandIds.fitRowHeight, true, () => { this.#hearRowHeight(cell.row, undefined, against); }));
        }
        const { column } = itemAt(this.#options.columns, cell.column);
        const version = this.#sequence();
        const context: GridContextMenuContext<Row> = Object.freeze({
            row: itemAt(window, slice), column: column.name, columnType: column.type,
            selection: this.#held.selection.ranges, rowSequenceVersion: this.#handedVersion(), commands: Object.freeze(core),
        });
        const answer = this.#options.contextCommands === undefined ? Object.freeze([]) : this.#options.contextCommands(context);
        if (!isThenable(answer)) {
            this.#standContextMenu(context, [...core, ...checkedCommands(answer)], version, leftPx, topPx, client);
            return;
        }
        // A menu standing goes now, the keyboard back on the grid, so no press reaches its commands while the next
        // menu's are out, and what is typed meanwhile is held for the menu that stands.
        this.#closePopover(true);
        const source = this.#source;
        const names = this.#columnNames;
        // oxlint-disable-next-line ex-grid/no-catch -- an answer given up as an AbortError stands no menu; anything else is rethrown
        void this.#placeWork(() => Promise.resolve(answer).then(extra => {
            // The Selection the commands act on went with an order, a source or columns that moved meanwhile, as an open
            // menu goes (ADR-0011, ADR-0036), or was placed elsewhere by the Consumer: no menu stands over another
            // Selection.
            if (this.#destroyed || this.#sequence() !== version || this.#source !== source || !sameItems(this.#columnNames, names)
                || !sameRanges(this.#held.selection.ranges, context.selection)) return;
            this.#standContextMenu(context, [...core, ...checkedCommands(extra)], version, leftPx, topPx, client);
        }, (error: unknown) => {
            // Given up by whoever answers, who says why itself, as a Find step is: no menu stands, and nothing more is
            // said (ADR-0055). Any other failure reaches the page.
            if (isA(error, 'DOMException') && error.name === 'AbortError') return;
            throw error;
        }), undefined, undefined);
    }

    // Stands the Context Menu of `context` with `commands`, the core's and the Consumer's.
    #standContextMenu(context: GridContextMenuContext<Row>, commands: readonly GridCommand[], version: number, leftPx: number, topPx: number,
        client: ClientPoint | undefined): void {
        this.#closePopover(false);
        const element = this.#root.ownerDocument.createElement('div');
        element.className = 'ex-popover';
        element.setAttribute('role', 'menu');
        const slot = this.#options.chrome?.contextMenu;
        this.#standMenu({ kind: 'context', element, commands, leftPx, topPx, version, source: this.#source, client }, element, resolveMenuKey, false,
            slot === undefined ? undefined : { name: 'contextMenu', mount: slot, extra: {
                row: context.row, column: context.column, columnType: context.columnType, selection: context.selection,
                rowSequenceVersion: context.rowSequenceVersion,
            } });
    }

    // Stands a menu's popover: its items in `container`, inside the popover's element, placed under the root
    // after the scroller, and its first enabled item taking the keyboard (ADR-0039). `lettered` marks Excel's
    // letters, the column menu's (ADR-0044). Where a Chrome slot is filled, its contents draw the items in
    // `container` instead, mounted once the popover stands, and answer through the same table (ADR-0390).
    #standMenu<Extra extends object>(popover: StandingPopover, container: HTMLElement, table: MenuKeyTable, lettered: boolean,
        slot?: { readonly name: string; readonly mount: GridChromeSlot<GridMenuSlotContext & Extra>; readonly extra: Extra }): void {
        const label = (id: string): string => this.#labelOf(id);
        const answers = {
            run: (index: number) => { this.#runCommand(index); },
            cancel: () => { this.#closePopover(true); },
            answered: this.#answer,
            toFilter: (where: 'filterFirst' | 'filterLast' | 'filterSearch') => { this.#toFilter(where); },
        };
        const items: MenuPlace = slot === undefined
            ? new MenuItems(container, popover.commands, label, table, answers, lettered)
            : new SlottedMenu(container, slot.name, slot.mount, slot.extra, popover.commands, label, table,
                { ...answers, answered: this.#answerInput },
                (control, preventScroll, owed) => { this.#takeChromeFocus(control, preventScroll, owed); });
        this.#popover = { ...popover, items };
        // A frame placed against the visual viewport follows it while it stands, and only then (ADR-0262).
        if (popover.kind === 'context' && popover.client !== undefined) this.#hearVisualViewport();
        this.#placePopover();
        this.#scroller.after(popover.element);
        try {
            items.focus();
        } catch (error) {
            // A slot whose contents could not be drawn leaves no empty menu standing.
            this.#closePopover(true);
            throw error;
        }
        // Contents a Framework Adapter draws later, a round trip away on a circuit, owe the keyboard the opening
        // asked for: meanwhile the grid holds it, wherever it stood, so a key typed before they are drawn is the
        // menu's (ADR-0410 section 5) and never lands on the page.
        if (items.focusOwed && this.#root.ownerDocument.activeElement !== this.#keyField) this.#takeKeyboard();
        this.#invalidate();
    }

    // An input reached a popover and was answered (ADR-0220).
    readonly #answer = (): void => {
        this.#answered += 1;
        this.#invalidate();
    };

    // The same, for a Chrome slot's contents, which may call back twice for one input: a key resolved, then the
    // command it runs invoked. The input the root heard is counted once.
    readonly #answerInput = (): void => {
        const input = this.#input;
        if (input !== undefined && input === this.#inputAnswered) return;
        this.#inputAnswered = input;
        this.#answer();
    };

    // What the built-in menu calls a command: the Consumer's words where it has some, the built-in English
    // otherwise, and the id for a command neither knows (ADR-0036).
    #labelOf(id: string): string {
        const words = this.#options.commandLabel?.(id);
        if (words !== undefined && typeof words !== 'string') {
            throw new TypeError(`commandLabel answered ${typeof words} for '${id}': it answers a command's words, or undefined for the built-in ones.`);
        }
        return words ?? builtInCommandLabel(id);
    }

    // The grid's accessible name: the Consumer's, else the Chrome's words for `grid` (ADR-0620). A blank one is refused,
    // since a name of nothing is the defect the name is there to close.
    #gridName(): string {
        const name = this.#options.ariaLabel ?? this.#labelOf(gridLabelIds.grid);
        if (name.trim() === '') {
            throw new TypeError(`commandLabel answered a blank name for '${gridLabelIds.grid}': the grid's name is never blank (ADR-0620).`);
        }
        return name;
    }

    // A command chosen: the menu closes and the keyboard is back on the grid before it runs, so a command may
    // move the keyboard on itself, and the keys typed after it are the grid's (ADR-0039, ADR-0044's note of
    // 2026-10-12).
    #runCommand(index: number): void {
        const popover = this.#popover;
        if (popover === undefined || popover.kind === 'find' || popover.kind === 'consumer') return;
        const shown = itemAt(popover.commands, index);
        if (!shown.enabled) return;
        // A column's commands are asked again as the grid stands now: the column may have moved, or the pinned
        // count changed, since the menu opened, and a command runs against what is, never what was (principle
        // 6). One no longer enabled runs nothing, and the menu is drawn again as the commands now stand, so the
        // user sees why.
        let command = shown;
        if (popover.kind === 'column') {
            const column = this.#options.columns.findIndex(({ column: declared }) => declared.name === popover.column);
            const now = column < 0 ? undefined : this.#columnCommands(column).find(found => found.id === shown.id);
            if (now?.enabled !== true) {
                if (column < 0) this.#closePopover(true);
                else this.#openColumnMenu(column);
                return;
            }
            command = now;
        }
        this.#closePopover(true);
        // A command still running takes its place in the Input Order: every input made after the press is held until
        // it settles (ADR-0421), as behind a declared key's answer. A failure its promise rejects with reaches the page
        // as that rejection, unheard.
        const ran = command.invoke();
        if (isThenable(ran)) void this.#placeWork(() => ran, undefined, undefined);
        this.#invalidate();
    }

    // Closes the popover standing. However the core closes it, the keyboard comes back to the grid
    // (`giveBack`, ADR-0039); a press that dismisses it keeps its own meaning, and where it lands decides.
    // Taken back only while it is still this grid's, or on nothing, as the C# core's reclaimFocus takes it:
    // a menu an order or a shrink closes after the user has put the keyboard on another grid or a field of
    // the page's must not take it from there mid-typing (ADR-0018).
    #closePopover(giveBack: boolean): void {
        const popover = this.#popover;
        if (popover === undefined) return;
        this.#popover = undefined;
        const doc = this.#root.ownerDocument;
        // Read before the contents go: a slot's cleanup that empties it moves DOM focus off what it held.
        const held = popover.element.contains(doc.activeElement);
        // A Chrome slot's contents are taken away before their slot goes (ADR-0390). A cleanup of the Consumer's that
        // throws still leaves no part of the popover standing, and the failure is said once it is gone.
        try {
            if (popover.kind === 'column') popover.panel?.close();
        } finally {
            try {
                if (popover.kind === 'column' || popover.kind === 'context') popover.items.dispose();
                else if (popover.kind === 'find') popover.panel.dispose();
                else popover.closed?.();
            } finally {
                this.#popoverGone(popover, held, giveBack);
            }
        }
    }

    // The rest of a popover's closing, once its contents are gone.
    #popoverGone(popover: OpenPopover, held: boolean, giveBack: boolean): void {
        const doc = this.#root.ownerDocument;
        if (popover.kind === 'consumer' && popover.under !== undefined) this.#markCellButtonsOpen();
        if (popover.kind === 'find') this.#find.panelGone();
        const active = doc.activeElement;
        const ours = active === null || active === doc.body || active === doc.documentElement || this.#root.contains(active);
        popover.element.remove();
        this.#releaseVisualViewport();
        if (held || (giveBack && ours)) this.#takeKeyboard();
        this.#invalidate();
    }

    /**
     * Shows a Consumer's own contents in the grid's popover frame (ADR-0050, item 16), in place of any popover that
     * stands. The frame stands under the header band, centred across the grid and inside its box, and contents taller
     * or wider than the room scroll inside it (ADR-0040). Its first control takes the keyboard, Tab and Shift+Tab wrap
     * inside it, and Escape, a press elsewhere in
     * the instance and the box shrinking below a row close it as a Cancel; however it closes, the keyboard returns to
     * the grid (ADR-0039). Refused (false) while an edit is open, which the popover would take the keyboard from with
     * its text uncommitted. A label that names nothing is refused by name: a dialog that names nothing says nothing
     * to assistive technology (ADR-0033). The opening, a wrap and a close by the handle are each an input answered
     * (ADR-0220); a popover that stood before is closed only once the new contents are made. `place` 'besideFocus' stands it beside
     * the Focus's cell instead, or under or over it where neither side has the width, while the cell is in view and has the room (ADR-0776).
     */
    openPopover(content: (context: GridPopoverContext) => HTMLElement, label: string, closed?: () => void, place: GridPopoverPlace = 'grid'): boolean {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        if (typeof content !== 'function') throw new TypeError("A Consumer's popover's content is a function that makes its element (ADR-0050, item 16).");
        if (typeof label !== 'string' || label.trim() === '') throw new TypeError("A Consumer's popover is named in the Consumer's words: its label is not empty (ADR-0033).");
        // Checked as a script may hand it, whatever its type says.
        const hears: unknown = closed;
        if (hears !== undefined && typeof hears !== 'function') throw new TypeError("A Consumer's popover's closed is the function that hears it close.");
        const where: unknown = place;
        if (where !== 'grid' && where !== 'besideFocus') throw new TypeError("A Consumer's popover's place is 'grid' or 'besideFocus' (ADR-0776).");
        if (this.#edit !== undefined) return false;
        this.#reconcileSelection();
        const focus = place === 'besideFocus' ? this.#held.selection.focus : undefined;
        this.#standFrame(content, label, false, closed, undefined, focus === undefined ? undefined : this.#cellBoxPx(focus.row, focus.column));
        return true;
    }

    // Stands contents in the popover frame, the Consumer's or the grid's own, in place of any popover that stands.
    #standFrame(content: (context: GridPopoverContext) => HTMLElement, label: string, own: boolean, closed?: () => void,
        under?: { readonly row: Row; readonly column: string; readonly box: CellBoxPx }, beside?: CellBoxPx, against?: OrderTaken): void {
        // The context speaks for this opening only: once another popover stands, its close closes nothing.
        const opening = {};
        const standing = (): ConsumerPopoverFrame | undefined => {
            const popover = this.#popover;
            return popover?.kind === 'consumer' && popover.opening === opening ? popover.frame : undefined;
        };
        const context: GridPopoverContext = Object.freeze({
            close: () => { if (standing() !== undefined) this.#closePopover(true); },
            innerPopupChanged: (open: boolean) => {
                const frame = standing();
                if (frame !== undefined) frame.innerPopupOpen = open;
            },
        });
        const contents: unknown = content(context);
        if (!isA(contents, 'HTMLElement')) throw new TypeError("A Consumer's popover's content function answers the element to show (ADR-0050, item 16).");
        // The contents may have opened another popover as they were made: this one takes its place.
        this.#closePopover(false);
        const frame = new ConsumerPopoverFrame(this.#root.ownerDocument, label, contents, this.#answer);
        this.#popover = { kind: 'consumer', element: frame.element, frame, opening, own, closed, under, beside, against };
        this.#placePopover();
        if (under !== undefined) this.#markCellButtonsOpen();
        this.#scroller.after(frame.element);
        frame.focusFirst();
        this.#answer();
    }

    /** Holds the Settled Mark until the answer is called, once (ADR-0410 section 5). */
    holdSettled(): () => void {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        this.#settledHolds += 1;
        this.#showSettled(false);
        let held = true;
        return () => {
            if (!held) return;
            held = false;
            this.#settledHolds -= 1;
            if (this.#destroyed) return;
            if (this.#settledHolds === 0) for (const drawn of this.#heldDrawn.splice(0)) drawn();
            this.#lookSettled();
        };
    }

    // Answers once every slot's contents a Framework Adapter owes the page stand (ADR-0410 section 5), or the grid goes.
    #slotsDrawn(): Promise<void> {
        return new Promise(resolve => {
            if (this.#settledHolds === 0 || this.#destroyed) resolve();
            else this.#heldDrawn.push(resolve);
        });
    }

    /** Closes a Consumer's popover where one stands (ADR-0050, item 16); the keyboard returns to the grid. */
    closePopover(): void {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        if (this.#popover?.kind !== 'consumer' || this.#popover.own) return;
        this.#closePopover(true);
        this.#answer();
    }

    // The visual viewport is heard while a frame placed against it stands, a touch's menu or the editing dialog, and
    // only then (ADR-0262, RT-15): its first report places the frame, and each later one places it again.
    #hearVisualViewport(): void {
        this.#stopVisualViewport ??= this.#reports.observeVisualViewport(this.#root, rect => {
            this.#visualViewport = rect;
            this.#placePopover();
            this.#placeEditDialog();
            this.#placeFillBar();
        });
    }

    // Stops hearing it once the last frame placed against it is gone.
    #releaseVisualViewport(): void {
        const popover = this.#popover;
        if ((popover?.kind === 'context' && popover.client !== undefined) || this.#edit?.dialog !== undefined || this.#touchFill !== undefined) return;
        this.#stopVisualViewport?.();
        this.#stopVisualViewport = undefined;
        this.#visualViewport = undefined;
    }

    // The editing dialog stands across the top of the visual viewport, where a software keyboard, which rises from the
    // bottom, leaves it in view, and no taller than the room it leaves (ADR-0700 section 9).
    #placeEditDialog(): void {
        const dialog = this.#edit?.dialog;
        const rect = this.#visualViewport;
        if (dialog === undefined || rect === undefined) return;
        // While cells are chosen for a Reference, with the software keyboard down, it stands across the bottom, as the
        // Fill bar does, clear of the cells above it, or across the top where the edit was opened in the lower half of
        // what the screen shows: the cells about the edited one stay clear of it either way (ADR-0700 section 12).
        const low = dialog.openedFrom !== undefined && dialog.openedFrom.y > rect.top + (rect.height / 2);
        writeAttribute(dialog.frame, 'style', dialog.stage === undefined || low ? editDialogStyle(rect) : fillBarStyle(rect));
    }

    // The popover's place and bounds, from the geometry the grid already holds (ADR-0040): written again as the
    // box changes, never measured.
    #placePopover(): void {
        const popover = this.#popover;
        if (popover === undefined) return;
        if (popover.kind === 'context' && popover.client !== undefined) {
            const rect = this.#visualViewport;
            if (rect !== undefined) writeAttribute(popover.element, 'style', framedContextMenuStyle(popover.client, rect));
            // A frame stands on the page's frame layer, above its own fixed bars (ADR-0700 section 9).
            writeAttribute(popover.element, 'data-ex-framed', '');
            return;
        }
        if (popover.kind === 'context') {
            writeAttribute(popover.element, 'style',
                this.#underBar(contextMenuStyle(popover.leftPx, this.#bandHeightPx + popover.topPx, this.#visibleWidthPx, this.#visibleHeightPx)));
            return;
        }
        // A Consumer's popover under the header, centred across the grid, as wide as its contents within the grid's
        // width (ADR-0050, item 16).
        if (popover.kind === 'consumer' && popover.under !== undefined) {
            writeAttribute(popover.element, 'style', this.#underBar(underCellStyle(popover.under.box, this.#visibleWidthPx, this.#visibleHeightPx)));
            return;
        }
        const besideCell = popover.kind !== 'consumer' || popover.beside === undefined ? undefined
            : besideCellStyle(popover.beside, this.#bandHeightPx, this.#visibleWidthPx, this.#visibleHeightPx);
        if (besideCell !== undefined) {
            writeAttribute(popover.element, 'style', this.#underBar(besideCell));
            return;
        }
        if (popover.kind === 'consumer') {
            const widest = Math.max(0, this.#visibleWidthPx);
            writeAttribute(popover.element, 'style', this.#underBar(`left: ${widest / 2}px; top: ${this.#bandHeightPx}px; transform: translateX(-50%); `
                + `width: max-content; min-width: ${Math.min(popoverMinWidthPx, widest)}px; max-width: ${widest}px; `
                + `max-height: ${this.#popoverRoomPx(popover, this.#visibleHeightPx)}px`));
            return;
        }
        // The find panel in the grid's top right, under the header, anchored by its right edge at the Viewport's
        // with the width bounds every popover is clamped with, so it never reaches past the grid's left edge
        // either (ADR-0040).
        if (popover.kind === 'find') {
            writeAttribute(popover.element, 'style', this.#underBar(`left: ${Math.max(0, this.#visibleWidthPx)}px; top: ${this.#bandHeightPx}px; `
                + `transform: translateX(-100%); ${popoverAcross(0, this.#visibleWidthPx).widths}; `
                + `max-height: ${this.#popoverRoomPx(popover, this.#visibleHeightPx)}px`));
            return;
        }
        // Under its column's header, from the band's foot to the box's (ADR-0040).
        const column = this.#options.columns.findIndex(({ column: { name } }) => name === popover.column);
        if (column < 0) return;
        const { leftPx, widths } = popoverAcross(this.#cellLeftPx(column), this.#visibleWidthPx);
        writeAttribute(popover.element, 'style',
            this.#underBar(`left: ${leftPx}px; top: ${this.#bandHeightPx}px; ${widths}; max-height: ${this.#popoverRoomPx(popover, this.#visibleHeightPx)}px`));
    }

    // How tall the popover may be in a box `visibleHeightPx` tall: the Context Menu's side of the pointer, a
    // column menu's room below the header band (ADR-0040).
    #popoverRoomPx(popover: OpenPopover, visibleHeightPx: number): number {
        return popover.kind === 'context'
            ? contextMenuRoomPx(this.#bandHeightPx + popover.topPx, visibleHeightPx)
            : Math.max(0, visibleHeightPx - this.#bandHeightPx);
    }

    // ---- The column menu (ADR-0010, ADR-0039, ADR-0044) ---------------------------------------------------

    // The ▾ is a toggle: pressed on the column whose menu stands, it closes it, as a Cancel; on another column,
    // that column's menu takes the place of whatever popover stood. A press past an open editor commits it
    // first, and one the edit holds opens nothing (ADR-0010, ADR-0034).
    #toggleColumnMenu(name: string): void {
        this.#answered += 1;
        this.#invalidate();
        // Pointed at from outside, no column menu opens (ADR-0058), as for a row's checkbox (#pressRowMark).
        if (this.#pointedAtNow()) return;
        if (!this.#commitEdit()) return;
        const popover = this.#popover;
        if (popover?.kind === 'column' && popover.column === name) {
            this.#closePopover(true);
            return;
        }
        const column = this.#options.columns.findIndex(({ column: declared }) => declared.name === name);
        if (column >= 0) this.#openColumnMenu(column);
    }

    // Alt+↓ (ADR-0039): the Focus's column's menu, opened, never toggled shut. With no Focus it does nothing.
    #openColumnMenuAtFocus(): void {
        this.#reconcileSelection();
        const focus = this.#held.selection.focus;
        if (focus === undefined || focus.column >= this.#options.columns.length) return;
        const popover = this.#popover;
        if (popover?.kind === 'column' && popover.column === itemAt(this.#options.columns, focus.column).column.name) return;
        this.#openColumnMenu(focus.column);
    }

    // The column's popover (ADR-0044), as Excel's drop-down: its commands, which the core decides (ADR-0010),
    // and below them, where the column can be filtered, its filter (ADR-0009), Tab wrapping through both by a
    // sentinel either side of the filter. Named by the column's own header, the Consumer's words, so the core
    // holds no sentence (ADR-0039): a dialog holding the menu and the filter, the menu alone where there is no
    // filter. Its first enabled command takes the keyboard.
    #openColumnMenu(column: number): void {
        const { column: declared, header, filterUi } = itemAt(this.#options.columns, column);
        const commands = this.#columnCommands(column);
        this.#closePopover(false);
        const doc = this.#root.ownerDocument;
        const filterable = declared.queryable !== false;
        const element = doc.createElement('div');
        element.className = 'ex-popover';
        element.setAttribute('role', filterable ? 'dialog' : 'none');
        if (filterable) element.setAttribute('aria-label', header);
        const menu = doc.createElement('div');
        menu.className = 'ex-popover-commands';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', header);
        // The letters that run a command here, enabled ones only, as the C# core writes them for its key
        // listener (ADR-0010, ADR-0044).
        menu.setAttribute('data-ex-letters', commands.filter(command => command.enabled).map(command => letterOf(command.id) ?? '').join('')); // oxlint-disable-line ex-grid/no-stand-in-default -- a command Excel gives no letter adds none
        element.append(menu);
        const name = declared.name;
        const panel = filterable ? this.#filterPanel(doc, declared, filterUi) : undefined;
        if (panel !== undefined) element.append(panel.lead, panel.body, panel.trail);
        const slot = this.#options.chrome?.columnMenu;
        this.#standMenu({ kind: 'column', element, commands, column: name, panel }, menu,
            (pressed, shift, chord, held, current) => resolveColumnMenuKey(pressed, shift, chord, held, current, filterable), true,
            slot === undefined ? undefined : { name: 'columnMenu', mount: slot, extra: columnMenuExtra(name, declared.type) });
        if (panel === undefined || this.#popover?.kind !== 'column' || this.#popover.panel !== panel) return;
        try {
            panel.open();
        } catch (error) {
            // A slot whose contents could not be drawn leaves no empty panel standing.
            this.#closePopover(true);
            throw error;
        }
    }

    // A column's filter for one opening (ADR-0009): its state and what each choice means, drawn by the built-in panel
    // or by the Chrome's filterPanel slot (ADR-0390).
    #filterPanel(doc: Document, declared: GridColumn<Row>, filterUi: FilterUi): FilterPlace {
        const name = declared.name;
        const model = new FilterPanelModel({
            name, type: declared.type, dateType: declared.dateType ?? 'dateTime', filterUi, // oxlint-disable-line ex-grid/no-stand-in-default -- a Date column's dates are dateTime unless declared
            textOf: value => textFor(declared, value),
        }, this.#filterOf(name), this.#options.culture, this.#options.temporal, signal => this.#source.distinctValues(name, signal), () => { this.#invalidate(); },
        id => this.#labelOf(id));
        const answers = {
            apply: (spec: FilterSpec | undefined) => { this.#applyFilter(name, spec); },
            cancel: () => { this.#closePopover(true); },
            letter: (key: string) => this.#valueListLetter(key),
            returnToCommands: () => {
                const standing = this.#popover;
                if (standing?.kind === 'column') standing.items.focusFirst();
            },
            answered: this.#answer,
        };
        const slot = this.#options.chrome?.filterPanel;
        if (slot === undefined) return new FilterPanel(doc, model, answers);
        return new SlottedFilterPanel(doc, slot, model, { ...answers, answered: this.#answerInput },
            (control, preventScroll, owed) => { this.#takeChromeFocus(control, preventScroll, owed); });
    }

    // Tab, Shift+Tab and E on a command (ADR-0044): the keyboard goes into the filter below.
    #toFilter(where: 'filterFirst' | 'filterLast' | 'filterSearch'): void {
        const popover = this.#popover;
        const panel = popover?.kind === 'column' ? popover.panel : undefined;
        if (panel === undefined) return;
        if (where === 'filterFirst') panel.focusFirst();
        else if (where === 'filterLast') panel.focusLast();
        else panel.focusSearch();
    }

    // A key on the value list (ADR-0044): Excel's letters act there as on the commands, S, O and C running their
    // command and E going back to the search box. Whether it was one.
    #valueListLetter(key: string): boolean {
        const popover = this.#popover;
        if (popover?.kind !== 'column') return false;
        const meaning = menuLetter(key, false, popover.commands, true);
        if (meaning.kind === 'run') {
            this.#runCommand(meaning.item);
            return true;
        }
        if (meaning.kind === 'filterSearch') {
            popover.panel?.focusSearch();
            return true;
        }
        return false;
    }

    // The column's spec in force, which its filter panel opens on.
    #filterOf(name: string): FilterSpec | undefined {
        const filter = this.#state.filter;
        return filter !== undefined && Object.hasOwn(filter.columns, name) ? filter.columns[name] : undefined;
    }

    // The one way a panel's answer reaches the Filter (ADR-0009): the column's spec replaced, or removed, in the
    // whole Filter, every other column's and the Opaque Filter kept; the popover closes and the keyboard comes
    // back to the grid, and the source applies it. An in with no values is refused, and the panel stands: the
    // engine would refuse it (ADR-0023, ticket 76). So is a clause whose operator the column was not offered: a
    // Chrome lays out the operators, it cannot add one (ADR-0010, FN-18).
    #applyFilter(name: string, spec: FilterSpec | undefined): void {
        const column = this.#options.columns.find(({ column: declared }) => declared.name === name);
        if (column === undefined || !canApply(spec)) return;
        const allowed = filterOperatorsFor(column.column.type);
        if (spec !== undefined && !spec.clauses.every(clause => allowed.includes(clause.operator))) return;
        const next = filterWith(this.#state.filter, name, spec);
        this.#closePopover(true);
        this.#source.setFilter(next);
        this.#invalidate();
    }

    // The column's commands (ADR-0010, ADR-0044): every one moves View State, so each ends in the source or in
    // a Consumer's callback. A command nobody hears is shown disabled rather than left out, so every Chrome lays
    // out the same list. The Sort and the Filter are the source's to apply.
    #columnCommands(column: number): readonly GridCommand[] {
        const { column: declared } = itemAt(this.#options.columns, column);
        const name = declared.name;
        const queryable = declared.queryable !== false;
        const geometry = this.#styles.geometry;
        const hidden = this.#options.onColumnHidden;
        const pinned = this.#options.onPinnedCountChanged;
        const pinnedTrailing = this.#options.onPinnedTrailingCountChanged;
        const { requestedPinnedCount: leading, requestedPinnedTrailingCount: trailing } = geometry;
        const last = this.#options.columns.length - column;
        const widths = this.#options.onColumnWidthChanged;
        const filter = this.#state.filter;
        const filtered = filter !== undefined && Object.hasOwn(filter.columns, name);
        return Object.freeze([
            coreCommand(gridCommandIds.sortAscending, queryable, () => { this.#source.setSorts([{ column: name, direction: 'ascending' }]); }),
            coreCommand(gridCommandIds.sortDescending, queryable, () => { this.#source.setSorts([{ column: name, direction: 'descending' }]); }),
            coreCommand(gridCommandIds.clearFilter, queryable && filtered, () => { this.#clearFilterOf(name); }),
            coreCommand(gridCommandIds.hide, hidden !== undefined, () => { hidden?.(name); }),
            // Never a pin the grid would refuse: a boundary through a Header Group cannot be drawn honestly
            // (ADR-0032).
            coreCommand(gridCommandIds.pin, pinned !== undefined && leading !== column + 1 && column < this.#options.columns.length - trailing
                && this.#options.headerLayout.allowsPinnedCount(column + 1), () => { pinned?.(column + 1); }),
            // The columns from this one on, at the right edge (ADR-0857): the boundary before it is the one asked about.
            ...(pinnedTrailing === undefined ? [] : [coreCommand(gridCommandIds.pinTrailing,
                trailing !== last && column >= leading && this.#options.headerLayout.allowsPinnedCount(column), () => { pinnedTrailing(last); })]),
            coreCommand(gridCommandIds.unpin, (pinned !== undefined && leading > 0) || (pinnedTrailing !== undefined && trailing > 0), () => {
                if (leading > 0) pinned?.(0);
                if (trailing > 0) pinnedTrailing?.(0);
            }),
            coreCommand(gridCommandIds.sizeToFit, widths !== undefined && itemAt(this.#options.columns, column).paintsValue, () => {
                widths?.({ column: name, widthPx: this.#fittedPx(column) });
            }),
            // A path to the header's drags that needs no drag (ADR-0581, WCAG 2.1.1 and 2.5.7): one place left or
            // right among the places a drag could drop the column, and a width typed in a form.
            coreCommand(gridCommandIds.moveLeft, this.#moveBoundary(column, -1) !== undefined, () => { this.#moveColumn(name, -1); }),
            coreCommand(gridCommandIds.moveRight, this.#moveBoundary(column, 1) !== undefined, () => { this.#moveColumn(name, 1); }),
            coreCommand(gridCommandIds.columnWidth, widths !== undefined, () => { this.#openColumnWidth(name); }),
            // The Group Panel's drags without one (ADR-0862), on a grid that hears a grouping.
            ...(this.#options.grouping === undefined ? [] : [this.#options.grouping.by.includes(name)
                ? coreCommand(gridCommandIds.ungroup, true, () => { this.#groupBy(this.#options.grouping?.by.filter(each => each !== name)); })
                : coreCommand(gridCommandIds.groupBy, this.#groupable(column), () => {
                    const by = this.#options.grouping?.by;
                    this.#groupBy(by === undefined || by.includes(name) ? undefined : [...by, name]);
                })]),
            ...this.#computedCommands(name, declared.computed),
            // Every column the Consumer could show, where it names them (ADR-0856).
            ...(this.#options.columnPanel === undefined ? [] : [coreCommand(gridCommandIds.columns, true, () => { this.openColumnPanel(); })]),
            // ExGrid's explicit column selection, for an input with no Shift+click (ADR-0045 Q16, ADR-0700 section 10).
            coreCommand(gridCommandIds.selectColumn, true, () => { this.#selectWholeColumn(name); }),
            // While touch is the input, the header's drags start here, from a handle the menu stands (ADR-0700 section 10).
            ...(this.#touchHandles ? [
                coreCommand(gridCommandIds.resizeColumn, widths !== undefined, () => { this.#standColumnHandle('resize', name); }),
                coreCommand(gridCommandIds.moveColumn,
                    this.#moveBoundary(column, -1) !== undefined || this.#moveBoundary(column, 1) !== undefined,
                    () => { this.#standColumnHandle('move', name); }),
            ] : []),
        ]);
    }

    // The boundary Move left (-1) or Move right (1) drops a column at (ADR-0581): the nearest one a drag could drop
    // it at on that side, past its own edges; none where no reorder is heard or the column can go no further.
    #moveBoundary(column: number, step: -1 | 1): number | undefined {
        if (this.#options.onColumnOrderChanged === undefined) return undefined;
        const boundaries = dropBoundaries(this.#styles.geometry, this.#options.headerLayout, column, 1);
        return step < 0 ? boundaries.findLast(boundary => boundary < column) : boundaries.find(boundary => boundary > column + 1);
    }

    // Move left or Move right run: the move is taken against the columns as they stand when it runs, by the column's
    // name, and reported as a drag's drop is, the whole order (ADR-0011).
    #moveColumn(name: string, step: -1 | 1): void {
        const heard = this.#options.onColumnOrderChanged;
        const column = this.#columnNamed(name);
        if (heard === undefined || column === undefined) return;
        const boundary = this.#moveBoundary(column, step);
        if (boundary === undefined) return;
        // The Focus comes back on the moved column, on its row, once the order that answers the move is pushed, so a
        // second move, or anything else, starts where the user is (ADR-0581, as a toggle's does, ADR-0400 section 9).
        this.#reconcileSelection();
        this.#keepFocusFor({ moved: name });
        heard(reorderColumns({ names: this.#options.columns.map(({ column: { name: named } }) => named), unitFirst: column, unitCount: 1, insertAt: boundary }));
    }

    // Select column (ADR-0700 section 10): the whole column, as a click on a header that selects makes it, the Focus on
    // the first row on screen.
    #selectWholeColumn(name: string): void {
        const column = this.#columnNamed(name);
        const extent = this.#extent;
        if (column === undefined || extent.rowCount <= 0) return;
        this.#reconcileSelection();
        if (this.#apply(this.#held.selection.selectColumn(column, extent, this.#firstVisibleRow))) this.#invalidate();
    }

    // Resize by dragging or Move by dragging (ADR-0700 section 10): the column's handle stands in the header band until
    // a drag of it ends, a contact anywhere else in the grid, or Escape.
    #standColumnHandle(kind: ColumnHandle['kind'], name: string): void {
        this.#dropColumnHandle();
        const element = this.#root.ownerDocument.createElement('div');
        element.className = `ex-selection-handle ex-column-handle ex-column-handle-${kind}`;
        element.setAttribute('aria-hidden', 'true');
        element.addEventListener('pointerdown', this.#onColumnHandleDown);
        element.addEventListener('contextmenu', preventDefault);
        this.#spacer.append(element);
        this.#columnHandle = { kind, name, element, dragging: false, dragLeftPx: undefined };
        this.#invalidate();
    }

    #dropColumnHandle(): void {
        const handle = this.#columnHandle;
        if (handle === undefined) return;
        this.#columnHandle = undefined;
        handle.element.removeEventListener('pointerdown', this.#onColumnHandleDown);
        handle.element.removeEventListener('contextmenu', preventDefault);
        handle.element.remove();
    }

    // The handle stands in the header band, which sticks to the scroller's top: on the column's right edge for a resize,
    // on its middle for a move, and under the finger's place while it is dragged. Placed from the geometry, never
    // measured; a column gone takes the handle with it.
    #placeColumnHandle(): void {
        const handle = this.#columnHandle;
        if (handle === undefined) return;
        const column = this.#columnNamed(handle.name);
        if (column === undefined) {
            this.#dropColumnHandle();
            return;
        }
        const geometry = this.#styles.geometry;
        const rides = geometry.heldShiftPx(column, this.#scrollLeftPx);
        const leftPx = handle.dragLeftPx ?? (handle.kind === 'resize'
            ? guideLeftPx(geometry, column, geometry.declaredWidthPxOf(column), this.#scrollLeftPx)
            : rides + geometry.offsetPxOf(column) + (geometry.widthPxOf(column) / 2));
        const grabPx = touchParameters.selectionHandleGrabPx;
        // Under Header Groups it stands on the column's own leaf, anchored to the band's bottom, never on a group's
        // label above it (ADR-0032).
        const layout = this.#options.headerLayout;
        const leafPx = layout.tierCount === 0 ? this.#headerPx : layout.leafTierSpanOf(column) * this.#options.metrics.headerHeightPx;
        const topPx = this.#scrollTopPx + this.#headerPx - (leafPx / 2) - (grabPx / 2);
        writeStyle(handle.element, `left: ${leftPx - (grabPx / 2)}px; top: ${topPx}px; width: ${grabPx}px; height: ${grabPx}px; `
            + `--ex-selection-handle-dot: ${touchParameters.selectionHandleDotPx}px`);
    }

    // A contact on the handle begins the drag the handle stands for, as the mouse's grip or header drag would begin it,
    // heard as pointer events until it lifts or is cancelled.
    readonly #onColumnHandleDown = (event: PointerEvent): void => {
        const handle = this.#columnHandle;
        if (handle === undefined || event.button !== 0 || this.#columnGesture !== undefined) return;
        const column = this.#columnNamed(handle.name);
        if (column === undefined) return;
        event.preventDefault();
        if (typeof handle.element.setPointerCapture === 'function') handle.element.setPointerCapture(event.pointerId);
        const geometry = this.#styles.geometry;
        if (handle.kind === 'resize') {
            const startWidthPx = geometry.declaredWidthPxOf(column);
            this.#beginColumnGesture({ kind: 'resize', name: handle.name, startClientX: event.clientX, startWidthPx }, true);
            this.#showGestureLine('ex-resize-guide', guideLeftPx(geometry, column, startWidthPx, this.#scrollLeftPx));
        } else {
            const rides = geometry.heldShiftPx(column, this.#scrollLeftPx);
            this.#beginColumnGesture({
                kind: 'reorder', names: this.#options.columns.map(({ column: { name } }) => name), unitFirst: column, unitCount: 1,
                startClientX: event.clientX, startContentX: rides + geometry.offsetPxOf(column) + (geometry.widthPxOf(column) / 2),
                reordering: false, boundary: undefined, name: undefined, place: undefined,
            }, true);
        }
        handle.dragging = true;
    };

    // Column width… (ADR-0581): the grid's own form in the popover frame, its field holding the declared width,
    // selected. A width it accepts is reported as a grip's drag would report it.
    #openColumnWidth(name: string): void {
        const column = this.#columnNamed(name);
        if (column === undefined) return;
        const { header, spec } = itemAt(this.#options.columns, column);
        const form = new SizeForm(this.#root.ownerDocument, {
            id: `${this.#ids}width`, labels: columnWidthLabelIds, size: this.#styles.geometry.declaredWidthPxOf(column),
            min: Math.ceil(spec.minWidthPx), max: Math.floor(Math.max(spec.maxWidthPx, typedWidthCeilingPx)), fractional: false,
            words: id => this.#labelOf(id),
            apply: widthPx => {
                this.#closePopover(true);
                this.#applyTypedWidth(name, widthPx);
            },
            cancel: () => { this.#closePopover(true); },
            refused: words => { this.#sayRefusal(words); },
        });
        this.#standFrame(() => form.element, this.#labelOf(columnWidthLabelIds.title).replaceAll('{column}', header), true);
        form.field.select();
    }

    // The Computed Columns' commands (ADR-0894), which stand only where their answer is heard: most grids have none, and a
    // menu that names one promises it.
    #computedCommands(name: string, computed: ComputedColumnDefinition | undefined): readonly GridCommand[] {
        if (this.#options.onComputedColumnChanged === undefined) return [];
        const add = coreCommand(gridCommandIds.addComputedColumn, true, () => { this.#openComputedColumn(name, undefined); });
        if (computed === undefined) return [add];
        const read = this.#options.columns.some(({ column: { computed: other } }) => other !== undefined && formulaReads(other.formula).includes(name));
        return [
            add,
            coreCommand(gridCommandIds.editComputedColumn, true, () => { this.#openComputedColumn(name, computed); }),
            coreCommand(gridCommandIds.removeComputedColumn, !read, () => { this.#options.onComputedColumnChanged?.(Object.freeze({ kind: 'remove', name })); }),
        ];
    }

    // The form of a Computed Column (ADR-0894): of a new one, after the column `name`, or of that column itself, `computed`.
    #openComputedColumn(name: string, computed: ComputedColumnDefinition | undefined): void {
        const columns = this.#options.columns.map(({ column, header }): ComputedFormColumn => ({
            name: column.name, header, number: column.type === 'number', reads: column.computed === undefined ? [] : formulaReads(column.computed.formula),
        }));
        const form = new ComputedColumnForm(this.#root.ownerDocument, {
            id: `${this.#ids}computed`, columns, computed, locale: this.#options.culture.name,
            words: id => this.#labelOf(id),
            apply: made => {
                this.#closePopover(true);
                this.#options.onComputedColumnChanged?.(Object.freeze(computed === undefined ? { kind: 'add', ...made, after: name } : { kind: 'change', name, ...made }));
            },
            cancel: () => { this.#closePopover(true); },
            refused: words => { this.#sayRefusal(words); },
        });
        const title = computed === undefined ? this.#labelOf(computedColumnLabelIds.addTitle)
            : this.#labelOf(computedColumnLabelIds.editTitle).replaceAll('{column}', computed.header);
        this.#standFrame(() => form.element, title, true);
        form.field.select();
    }

    // A typed width lands as a grip's drag does (ADR-0016, FN-12c): on every whole column the Selection covers
    // where the column is one of them, each bounded below by its own MinWidth, and decided before the first is heard.
    #applyTypedWidth(name: string, widthPx: number): void {
        const heard = this.#options.onColumnWidthChanged;
        const column = this.#columnNamed(name);
        if (heard === undefined || column === undefined) return;
        this.#reconcileSelection();
        const changes = columnsResizedWith(this.#held.selection.wholeColumns(this.#extent), column).map(each => {
            const { column: { name: named }, spec } = itemAt(this.#options.columns, each);
            return { column: named, widthPx: Math.max(spec.minWidthPx, widthPx) };
        });
        for (const change of changes) heard(change);
    }

    // Row height… (ADR-0871): the same form for a row, its field holding the height it is painted at. It names the row by
    // position, so it goes with the order it was opened under.
    #openRowHeight(row: number, against: OrderTaken): void {
        const geometry = this.#geometry;
        if (geometry === undefined || !this.#stillUnder(against)) return;
        const { pxPerUnit, ...unit } = this.#options.rowHeightUnit === 'pt' ? pointHeights : pixelHeights;
        const form = new SizeForm(this.#root.ownerDocument, {
            id: `${this.#ids}height`, ...unit, size: geometry.heightPxOf(row) / pxPerUnit,
            words: id => this.#labelOf(id),
            apply: height => {
                this.#closePopover(true);
                this.#hearRowHeight(row, height * pxPerUnit, against);
            },
            cancel: () => { this.#closePopover(true); },
            refused: words => { this.#sayRefusal(words); },
        });
        const named = this.#rowHeadingStyle === undefined ? String(row + 1) : this.#headingAt(row);
        this.#standFrame(() => form.element, this.#labelOf(rowHeightLabelIds.title).replaceAll('{row}', named), true, undefined, undefined, undefined, against);
        form.field.select();
    }

    #orderNow(): OrderTaken {
        return { version: this.#sequence(), source: this.#source };
    }

    // Whether the order something named a row under is still the order of the rows held now (ADR-0011).
    #stillUnder({ version, source }: OrderTaken): boolean {
        return version === this.#sequence() && source === this.#source;
    }

    // The user's height for the row at `row`, or for every whole row selected where it is one of them, said once
    // (ADR-0871): `undefined` is the height each needs. The rows move when the Consumer's source names their height. An
    // order that moved since the row was named makes its position another row's, and nothing is said (ADR-0011).
    #hearRowHeight(row: number, heightPx: number | undefined, against: OrderTaken): void {
        const heard = this.#options.onRowHeightChanged;
        if (heard === undefined || !this.#stillUnder(against)) return;
        this.#reconcileSelection();
        const rows = rowsResizedWith(wholeRowRuns(this.#held.selection, this.#extent), row);
        heard(Object.freeze({ rows, heightPx, rowSequenceVersion: this.#handedVersion() }));
    }

    // Clear filter (ADR-0044): the column's own spec goes, every other column's and the Opaque Filter stay.
    #clearFilterOf(name: string): void {
        if (this.#state.filter !== undefined) this.#source.setFilter(filterWithout(this.#state.filter, name));
    }

    // ---- Find and Replace (ADR-0055, ADR-0332, ADR-0333) ---------------------------------------------------

    // The find panel, while it is the popover that stands.
    get #findPlace(): FindPlace | undefined {
        return this.#popover?.kind === 'find' ? this.#popover.panel : undefined;
    }

    // Stands a find panel as the popover, where none stands.
    #standFindPlace(panel: FindPlace): void {
        this.#popover = { kind: 'find', element: panel.element, panel };
        this.#placePopover();
        this.#scroller.after(panel.element);
    }

    // An input that reaches the grid as a call while an answer is out — a step a Chrome slot's contents asked for, or
    // one of their changes, which no held event carried: taken in its place, behind the inputs held so far (ADR-0240
    // section 3). True when it was placed there; false when nothing is out, and the caller takes it now.
    #stepInTurn(step: () => void): boolean {
        const pending = this.#pending;
        if (pending === undefined) return false;
        pending.held.push({ kind: 'turn', take: step });
        return true;
    }

    // A Find or error step's answer is out (ADR-0240 section 3, ADR-0451): every input made meanwhile is held, in its
    // order, and taken once the answer has landed, so a step taken straight after another starts from where the first
    // landed, and a tick or a typed letter after a step leaves the step as it was asked, however long the answer takes
    // (spine rule 6). It is no commit: the root carries no Pending Commit stamp, only no Settled Mark. An Escape whose
    // keydown sees it cancels the step, which moves nothing and closes nothing (ADR-0240 section 12). A step given up
    // otherwise, by the panel closing or the grid going, holds nothing from that moment on.
    #pendStep(landed: PromiseLike<void>, stepping: AbortController, cancelled: () => void): void {
        if (stepping.signal.aborted || this.#destroyed) return;
        this.#pendingStamps += 1;
        const out: PendingCommit<Row> = {
            stamp: this.#pendingStamps, controller: stepping, edit: undefined, phase: 'step', trigger: undefined, held: [], cancelled,
            stilled: typedField(this.#keyboardHolder()),
        };
        this.#pending = out;
        this.#markPending(out, true);
        this.#showSettled(false);
        this.#invalidate();
        const release = (): void => {
            if (this.#unpend(out)) this.#afterAnswer(out, false);
        };
        // Given up where the panel closes or another answer lands: the inputs held behind it are taken once what gave
        // it up has run, not inside it.
        stepping.signal.addEventListener('abort', () => { queueMicrotask(release); }, { once: true });
        // oxlint-disable-next-line ex-grid/no-catch -- a failed step holds nothing: the inputs are taken, and the failure rethrown
        void Promise.resolve(landed).then(release, (error: unknown) => {
            release();
            throw error;
        });
    }

    /**
     * The error step (ADR-0381 section 3): asked of the Consumer from the Focus, in the columns' current order and
     * the source's version, as a Find step is. A found cell becomes the Focus and is revealed, wherever it stands in
     * the result. An answer under another version or source, or naming a column that has left, moves nothing and is
     * said, and so is none found. The inputs made while its answer is out wait for it, and an Escape cancels it
     * (ADR-0451 section 3).
     */
    #stepToError(backward: boolean): void {
        if (this.#stepInTurn(() => { this.#stepToError(backward); })) return;
        const ask = defined(this.#options.findError, 'the error step\'s findError');
        this.#errorStepping?.abort();
        this.#errorStepping = undefined;
        this.#reconcileSelection();
        const source = this.#source;
        const selection = this.#held.selection;
        const request: GridErrorStepRequest = Object.freeze({
            backward, from: selection.focus, columns: frozenList(this.#options.columns.map(({ column }) => column.name)),
            rowSequenceVersion: this.#state.rowSequenceVersion,
        });
        const stepping = new AbortController();
        this.#errorStepping = stepping;
        this.#invalidate();
        // oxlint-disable-next-line ex-grid/no-catch -- a step given up by whoever answers moves nothing; any other failure is rethrown
        const landed = Promise.resolve().then(() => ask(request, stepping.signal)).then(answer => {
            if (this.#destroyed || this.#errorStepping !== stepping) return;
            this.#errorStepping = undefined;
            this.#invalidate();
            this.#errorAnswered(request, answer, source);
        }, (error: unknown) => {
            if (this.#destroyed || this.#errorStepping !== stepping) return;
            this.#errorStepping = undefined;
            this.#invalidate();
            // Given up by whoever answers, who says why itself: nothing moves, and no "no error" is claimed for cells
            // nobody read (ADR-0055's rule for a Find step).
            if (isA(error, 'DOMException') && error.name === 'AbortError') return;
            throw error;
        });
        this.#pendStep(landed, stepping, () => {
            if (this.#errorStepping !== stepping) return;
            this.#errorStepping = undefined;
            this.#invalidate();
        });
    }

    // An error step's answer, judged against what it was asked under (ADR-0381, ADR-0011, ADR-0142).
    #errorAnswered(request: GridErrorStepRequest, answer: GridFindResult, source: GridSource<Row>): void {
        // The shape first: a Consumer's defect is the same defect whether or not the rows moved meanwhile.
        const given: unknown = answer;
        if (typeof given !== 'object' || given === null || typeof (given as { readonly found?: unknown }).found !== 'boolean') {
            throw new TypeError('findError answered something other than a Find result: { found: true, row, column } or { found: false } (ADR-0381).');
        }
        if (source !== this.#source || request.rowSequenceVersion !== this.#state.rowSequenceVersion) {
            this.#sayRefusal(this.#labelOf(errorStepMovedId));
            return;
        }
        const total = this.#totalRows;
        if (answer.found && (!request.columns.includes(answer.column) || !Number.isInteger(answer.row) || answer.row < 0 || answer.row >= total)) {
            throw new RangeError(`The error step's answer (row ${answer.row}, column '${answer.column}') is outside the request: it asked about `
                + `the columns [${request.columns.join(', ')}] of a result of ${total} rows (ADR-0381).`);
        }
        if (!answer.found) {
            this.#sayRefusal(this.#labelOf(errorStepNoneId));
            return;
        }
        const column = this.#options.columns.findIndex(({ column: declared }) => declared.name === answer.column);
        if (column < 0) {
            this.#sayRefusal(this.#labelOf(errorStepMovedId));
            return;
        }
        this.#reconcileSelection();
        const found = cellPosition(answer.row, column);
        this.#apply(this.#held.selection.click(found, this.#extent));
        this.#revealAndFollow(found);
        this.#invalidate();
    }

    // ---- The clipboard (ADR-0005) ------------------------------------------------------------------------

    // A copy the browser's command asked for. Refused, the clipboard stays as it was: the default copy of a
    // user-select: none root carries nothing, so the event is left alone. Approved, a Selection the Window
    // holds is written on the event itself, which needs no permission; one that runs past it starts the
    // asynchronous write now, inside the gesture, and gathers the rows while the browser waits. Each copy
    // supersedes the one before it, so a slow copy still gathering never lands over a newer one.
    readonly #onCopy = (event: ClipboardEvent): void => {
        // Only when the grid itself holds the keyboard, on its root or its Keyboard Field: a control inside the
        // grid, the Cell Editor among them, keeps its own clipboard (ADR-0080).
        if (!this.#onGridElement(event.target) && event.target !== this.#keyField) return;
        this.#copy?.abort();
        this.#copy = undefined;
        // The Selection as the source and the columns stand now, not as the last pass left it (ADR-0011).
        this.#reconcileSelection();
        const decision = planCopy(this.#held.selection, { cellCap: this.#options.copyCellCap });
        if (decision.refused) {
            this.#refuse({ kind: 'copy', reason: decision.reason });
            return;
        }
        const { plan } = decision;
        const state = this.#state;
        const columns = this.#options.columns;
        const data = event.clipboardData;
        // The Consumer's flavours where it answers copies (ADR-0050, item 9), or nothing where it refused, which it
        // has said.
        const answered = this.#options.copyAnswer === undefined ? undefined : this.#answeredCopy(plan, false);
        if (this.#options.copyAnswer !== undefined && answered === undefined) return;
        // A Consumer that answers later answers on the asynchronous write, whatever the Window holds (ADR-0152).
        if (this.#options.copyAnswer === undefined && this.#options.copyAnswerAsync !== undefined) {
            this.#writeAnsweredLater(plan, false);
            event.preventDefault();
            return;
        }
        const covered = windowCovers(plan, state);
        if (data !== null && (answered !== undefined || covered)) {
            // Both flavours in one operation: what was on screen in text/plain, and the raw value in
            // text/html, which Excel prefers and reads with its precision and type (ADR-0005).
            const { text, html } = answered === undefined ? assembleCopy(plan, copyValues(columns, windowRowAt(state))) : answered;
            event.preventDefault();
            data.setData('text/plain', text);
            data.setData('text/html', html);
            // Set here, the write cannot fail: it is the grid's own, and it has landed (ADR-0170). Outlined where the
            // Window holds every row it copied, and not when made while a write by the asynchronous route is in
            // flight, which it may land on either side of.
            if (this.#clipboardWatched) {
                const counted = this.#ledger.count(this);
                this.#land(covered && !counted.uncertain ? CopiedRange.of(plan, this.#sequence(), columns, windowRowAt(state)) : undefined);
            }
            return;
        }
        // Started before the event is taken from the browser: a write that cannot start leaves the clipboard
        // as the default copy leaves it, untouched.
        if (answered === undefined) this.#writeCopy(plan, false);
        else this.#writeAnswered(plan, answered);
        event.preventDefault();
    };

    // The Context Menu's copy and Ctrl+Shift+C (ADR-0005, ADR-0036): neither a menu item's click nor a taken key fires
    // a copy event, so it always takes the asynchronous route, whatever the Selection's size, started inside the
    // gesture that chose it. With headers, the header row counts against the cap and goes into both flavours.
    // The Context Menu's Paste (ADR-0700 section 5): the clipboard read by the asynchronous route, started now, in the
    // tap or click that chose it, and pasted as Ctrl+V pastes it. Its answer takes the command's place in the Input
    // Order, so what is typed meanwhile is taken against what the paste left. A read the browser refuses is a paste
    // refused as unreadable.
    #commandPaste(): Promise<void> {
        return this.#reports.readClipboard(this.#root).then(read => {
            if (this.#destroyed) return;
            if (read === undefined) {
                this.#refuse({ kind: 'paste', reason: 'unreadable' });
                return;
            }
            this.#pasteFlavours(read.text, read.html);
        });
    }

    #commandCopy(withHeaders: boolean): void {
        this.#copy?.abort();
        this.#copy = undefined;
        this.#reconcileSelection();
        const decision = planCopy(this.#held.selection, { cellCap: this.#options.copyCellCap, withHeaders });
        if (decision.refused) {
            this.#refuse({ kind: 'copy', reason: decision.reason });
            return;
        }
        if (this.#options.copyAnswer !== undefined) {
            const answer = this.#answeredCopy(decision.plan, withHeaders);
            if (answer !== undefined) this.#writeAnswered(decision.plan, answer);
            return;
        }
        if (this.#options.copyAnswerAsync !== undefined) {
            this.#writeAnsweredLater(decision.plan, withHeaders);
            return;
        }
        this.#writeCopy(decision.plan, withHeaders);
    }

    // The Consumer's answer to an approved copy (ADR-0050, item 9), or nothing where it refused, which is said in its
    // own sentence.
    #answeredCopy(plan: CopyPlan, withHeaders: boolean): { readonly text: string; readonly html: string } | undefined {
        return this.#takenAnswer(defined(this.#options.copyAnswer, 'the copy answer')({ plan, withHeaders, rowSequenceVersion: this.#handedVersion() }));
    }

    // A Consumer's answer, checked: its flavours, or nothing where it refused, which is said in its own sentence.
    #takenAnswer(given: unknown): CopyFlavours | undefined {
        const answer = checkedCopyAnswer(given);
        if (answer.kind === 'write') return answer;
        this.#sayRefusal(answer.sentence);
        this.#options.onRefused?.({ kind: 'copy', reason: 'refusedByConsumer' });
        return undefined;
    }

    // The Consumer's flavours written where no copy event carries them: the menu's copy, or a copy event without
    // its data. Held as a gathered copy is: handed over a microtask later, when a newer copy has superseded it,
    // nothing is written, and its outline, where the Window holds every row it copied, lands with its write
    // (ADR-0170).
    #writeAnswered(plan: CopyPlan, answered: CopyFlavours): void {
        const state = this.#state;
        const columns = this.#options.columns;
        const version = this.#sequence();
        const outlined = windowCovers(plan, state);
        this.#writeGathered(signal => Promise.resolve().then(() => (signal.aborted ? undefined : {
            flavours: answered, outline: () => (outlined ? CopiedRange.of(plan, version, columns, windowRowAt(state)) : undefined),
        })));
    }

    // The Consumer's later answer to an approved copy (ADR-0152), written as it comes, held as a gathered copy is: one a
    // newer copy superseded, or one answered after the grid was destroyed, writes nothing and says nothing. Its outline is
    // taken as the copy is asked, as the rows in hand stand then, and lands with its write (ADR-0170).
    #writeAnsweredLater(plan: CopyPlan, withHeaders: boolean): void {
        const answerAsync = defined(this.#options.copyAnswerAsync, 'the asynchronous copy answer');
        const request: GridCopyRequest = { plan, withHeaders, rowSequenceVersion: this.#handedVersion() };
        const state = this.#state;
        const columns = this.#options.columns;
        const version = this.#sequence();
        const outlined = windowCovers(plan, state);
        this.#writeGathered(async signal => {
            let given: unknown;
            try {
                given = await answerAsync(request, signal);
            // oxlint-disable-next-line ex-grid/no-catch -- a superseded copy's own abort, or one given up by whoever answers, writes nothing; any other failure is said and rethrown
            } catch (error) {
                if (signal.aborted || this.#destroyed) return undefined;
                // Given up by whoever answers, who says why itself (ADR-0240 section 11): nothing is written.
                if (isA(error, 'DOMException') && error.name === 'AbortError') return undefined;
                // Said, and the failure itself left to surface, as a gather's is: the refusal is the user's, the error
                // the Consumer's.
                this.#refuse({ kind: 'copy', reason: 'rowsUnavailable' });
                throw error;
            }
            if (signal.aborted || this.#destroyed) return undefined;
            const flavours = this.#takenAnswer(given);
            return flavours === undefined ? undefined : {
                flavours, outline: () => (outlined ? CopiedRange.of(plan, version, columns, windowRowAt(state)) : undefined),
            };
        });
    }

    // The asynchronous write of a copy (ADR-0005): the rows gathered while the browser waits.
    #writeCopy(plan: CopyPlan, withHeaders: boolean): void {
        this.#writeGathered(signal => this.#gatherCopy(plan, this.#state, this.#options.columns, this.#sequence(), withHeaders, signal));
    }

    // A copy written as `gather` hands it over, held as the one a newer copy supersedes.
    #writeGathered(gather: (signal: AbortSignal) => Promise<GatheredCopy<Row> | undefined>): void {
        const copy = new AbortController();
        // Counted as the grid's own write the moment it is in hand, before the browser writes it, so the change
        // it causes finds it counted (ADR-0170).
        const own: OwnWrite<Row> = { gathered: undefined, counted: undefined, ended: false };
        const flavours = gather(copy.signal).then(gathered => {
            if (gathered === undefined) return undefined;
            own.gathered = gathered;
            if (this.#clipboardWatched && !own.ended) own.counted = this.#ledger.count(this, true);
            return gathered.flavours;
        });
        let written: Promise<boolean>;
        try {
            written = this.#reports.writeClipboard(this.#root, flavours);
        } catch (error) {
            copy.abort();
            throw error;
        }
        this.#copy = copy;
        this.#holdWhileWriting(written, copy, own);
    }

    // A copy's write landed (ADR-0170): its outline replaces the one before, or none does. The pass checks it
    // as it checks every outline: the order or the columns moved since it was made drop it, as does a copied
    // cell the Window holds that reads otherwise.
    #land(copied: CopiedRange<Row> | undefined): void {
        this.#copied = copied;
        this.#invalidate();
    }

    // The clipboard changed. A change this grid's own copy made keeps the outline, and so does one made before
    // a write of this grid's that the browser has yet to report: what the clipboard holds is about to be this
    // grid's. Any other — another application's, another grid's later copy, a text field's, or this grid's own
    // that may have landed on either side of another — means the clipboard may no longer hold what the outline
    // marks (ADR-0170).
    readonly #onClipboardChange = (change: object): void => {
        const by = this.#ledger.hear(change);
        if ((by?.owner === this && !by.uncertain) || this.#ledger.awaits(this)) return;
        if (this.#copied === undefined) return;
        this.#copied = undefined;
        this.#invalidate();
    };

    // The flavours of a copy past the Window, or nothing. Rows that could not all be had, or that the order
    // or the columns moved under while they were gathered, refuse the copy by name: neither the fraction in
    // hand nor rows of two orders is ever written (ADR-0005, ADR-0011). A copy superseded or a grid
    // destroyed writes nothing and says nothing.
    async #gatherCopy(plan: CopyPlan, state: GridSourceState<Row>, columns: readonly ResolvedColumn<Row>[], version: number,
        withHeaders: boolean, signal: AbortSignal): Promise<GatheredCopy<Row> | undefined> {
        const moved = (): boolean => this.#sequence() !== version || this.#options.columns !== columns;
        let rows: ReadonlyMap<number, Row> | undefined;
        try {
            rows = await gatherRows(plan, state, this.#source, signal, moved);
        // oxlint-disable-next-line ex-grid/no-catch -- a superseded copy's own abort is expected and writes nothing; any other failure is rethrown
        } catch (error) {
            if (signal.aborted) return undefined;
            // Said, and the failure itself left to surface: the refusal is the user's, the error the Consumer's.
            this.#refuse({ kind: 'copy', reason: 'rowsUnavailable' });
            throw error;
        }
        if (signal.aborted) return undefined;
        if (rows === undefined || moved()) {
            this.#refuse({ kind: 'copy', reason: 'rowsUnavailable' });
            return undefined;
        }
        const rowAt = (row: number): Row => defined(rows.get(row), 'a gathered row');
        const values = copyValues(columns, rowAt);
        const flavours = assembleCopy(plan, withHeaders ? { ...values, headerAt: column => itemAt(columns, column).header } : values);
        return { flavours, outline: () => CopiedRange.of(plan, version, columns, rowAt) };
    }

    // The asynchronous write (ADR-0005) holds the Settled Mark until it has written or refused (ADR-0220). A
    // write the browser would not make is a refusal of its own: a user told nothing would paste the old
    // clipboard believing it the copy. A write that lands is outlined (ADR-0170), and one that fails gives
    // back its count of the grid's own writes.
    #holdWhileWriting(written: Promise<boolean>, copy: AbortController, own: OwnWrite<Row>): void {
        this.#clipboardWrites += 1;
        this.#showSettled(false);
        const done = (): void => {
            this.#clipboardWrites -= 1;
            if (this.#copy === copy) this.#copy = undefined;
            if (!this.#destroyed) this.#lookSettled();
        };
        const landed = (wrote: boolean): void => {
            own.ended = true;
            const { gathered, counted } = own;
            if (counted !== undefined) {
                if (wrote) this.#ledger.landed(counted);
                else this.#ledger.withdraw(counted);
            }
            // Landed before the Settled Mark is looked at, so the mark never shows the write without its outline.
            // A newer copy superseded this one, and yet its write landed after it: the clipboard holds this
            // one, which the newer outline would misname, so none stands (ADR-0170). Nor does one for a write that
            // may have landed on either side of another.
            if (wrote && gathered !== undefined && this.#clipboardWatched && !this.#destroyed) {
                this.#land(copy.signal.aborted || counted?.uncertain === true ? undefined : gathered.outline());
            }
            done();
        };
        // oxlint-disable-next-line ex-grid/no-catch -- every rejection is said: a refused write as a refusal, anything else rethrown
        written.then(landed, (error: unknown) => {
            own.ended = true;
            // A failed write causes no change; a change from elsewhere may have taken its count already.
            if (own.counted !== undefined) this.#ledger.withdraw(own.counted);
            done();
            if (this.#destroyed || copy.signal.aborted) return;
            // By name, not by class: the error is the grid's window's, which need not be this realm's.
            if (typeof error === 'object' && error !== null && Reflect.get(error, 'name') === 'NotAllowedError') {
                this.#refuse({ kind: 'copy', reason: 'clipboardUnavailable' });
                return;
            }
            throw error;
        });
    }

    // A refused gesture is said in the live region and raised by name (ADR-0005, ADR-0203). It stands down
    // a description of the Selection still owed, which would otherwise say over it, and a refusal said
    // again is emptied first and said in the next frame: the same text written again is no change, and the
    // second refusal is the one the user needs (A11Y-16).
    // `column`, for a paste refused over a column that is not Editable, is the column its words name; with `row`, the
    // cell of one refused because its row answers no (ADR-0520).
    #refuse(refusal: WordedRefusal, column?: number, row?: number): void {
        this.#sayRefusal(this.#wordsFor(refusal, column, row));
        this.#options.onRefused?.(refusal);
    }

    // A sentence a refusal or a held edit says in the live region (A11Y-15, A11Y-16). The Consumer's empty words
    // silence it (ADR-0203): the Consumer owns saying it, so what the grid still owed saying stands down too, and the
    // refusal is still raised by name.
    #sayRefusal(words: string): void {
        if (words !== '' && this.#edit !== undefined) this.#refusedInEdit = true;
        this.#sayOver(words);
    }

    // Says a sentence over a description of the Selection still owed, and says it again where it is the one last said.
    #sayOver(words: string): void {
        this.#announcedRanges = this.#held.selection.ranges;
        this.#cancelAnnounce?.();
        this.#cancelAnnounce = undefined;
        if (words !== '' && this.#announce.textContent === words) {
            this.#say('');
            this.#showSettled(false);
            this.#cancelAnnounce = this.#reports.nextFrame(this.#root, () => {
                this.#cancelAnnounce = undefined;
                if (this.#destroyed) return;
                this.#say(words);
                this.#lookSettled();
            });
            return;
        }
        if (words !== '') this.#say(words);
        // A Selection's sentence that was owed is owed no longer, and no pass follows a refusal to look again: left
        // unread, the Settled Mark stayed off until something else repainted (ADR-0220).
        this.#lookSettled();
    }

    // The words a refusal is said in (ADR-0203): the Consumer's through `commandLabel` by the reason's id, else the
    // built-in English. A shape mismatch where a paste may spill offers a single cell too, and a column that is not
    // Editable is named by its header, or by its name where the header is blank. A cell that is not Editable is named by
    // that and its row's number, counted from 1 in the order shown, as a refused Replace names a cell (ADR-0520).
    #wordsFor(refusal: WordedRefusal, column: number | undefined, row?: number): string {
        const spills = refusal.kind === 'paste' && refusal.reason === 'shapeMismatch' && this.#options.pasteMaySpill;
        const id = refusal.kind === 'copy' ? copyRefusalLabelIds[refusal.reason] : spills ? shapeMismatchMaySpillLabelId : pasteRefusalLabelIds[refusal.reason];
        const words = this.#labelOf(id);
        const numbered = row === undefined ? words : words.replaceAll(rowPlaceholder, this.#rowNumbered(row));
        if (column === undefined || !numbered.includes(columnPlaceholder)) return numbered;
        const refused = headerOf(itemAt(this.#options.columns, column));
        // As text, never as a replacement pattern: a header may hold `$&`.
        return numbered.replaceAll(columnPlaceholder, () => refused);
    }

    // A paste the browser's command fired on the root (ADR-0014). The flavours are readable only inside the
    // event, so both are read here; past the byte cap the paste is refused whole, and a clipboard holding
    // nothing tabular is no paste at all. The default is prevented either way: pasting into an element that
    // is not editable does nothing, and must not start doing something later.
    readonly #onPaste = (event: ClipboardEvent): void => {
        // Only when the grid itself holds the keyboard, on its root or its Keyboard Field: a control inside the
        // grid, the Cell Editor among them, keeps its own clipboard (ADR-0080).
        if (!this.#onGridElement(event.target) && event.target !== this.#keyField) return;
        event.preventDefault();
        const data = event.clipboardData;
        if (data === null) {
            this.#refuse({ kind: 'paste', reason: 'unreadable' });
            return;
        }
        this.#pasteFlavours(data.getData('text/plain'), data.getData('text/html'));
    };

    // A paste's two flavours, read in its event, or kept from it while a commit was pending (ADR-0380).
    #pasteFlavours(text: string, html: string): void {
        if (exceedsUtf8([text, html], this.#options.pasteByteCap)) {
            this.#refuse({ kind: 'paste', reason: 'tooLarge' });
            return;
        }
        const block = parseClipboardBlock(html, text);
        if (block !== undefined) this.#paste(block);
    }

    // Plans a parsed block onto the Selection and raises its one intent (ADR-0014, ADR-0035, ADR-0050 item 3).
    #paste(block: ClipboardBlock): void {
        // The Selection the user aimed with, as last painted. Judged on the newest rows the source holds: one
        // that gathers live changes puts them out now (ADR-0142 D5, LV-16). An order that moved since takes
        // that Selection, and the paste is refused aloud rather than written over other rows (ADR-0011).
        const aimed = this.#held;
        this.#source.publishGathered?.();
        this.#reconcileSelection();
        if (!aimed.selection.isEmpty && aimed.rowSequenceVersion !== this.#sequence()) {
            this.#refuse({ kind: 'paste', reason: 'orderMoved' });
            return;
        }
        const target = this.#held.selection;
        const columns = this.#options.columns;
        // A grid nobody hears a paste from writes no cell: every column is then one that cannot be edited.
        const heard = this.#options.onPaste !== undefined;
        const decision = planPaste(
            target, pasteShape(block.values.length, itemAt(block.values, 0).length),
            column => heard && column >= 0 && column < columns.length && itemAt(columns, column).editable,
            { ...(this.#options.pasteMaySpill ? { spillWithin: this.#extent } : {}), plainTextOnly: !block.isFromTable },
        );
        if (decision.refused) {
            this.#refuse({ kind: 'paste', reason: decision.reason }, decision.reason === 'targetNotEditable' ? decision.column : undefined);
            return;
        }
        const { plan } = decision;
        this.#askTarget(plan.targets, undefined, () => { this.#pastePlanned(plan, block, target); });
    }

    // A paste's plan, its target judged (ADR-0520): its one intent raised.
    #pastePlanned(plan: PastePlan, block: ClipboardBlock, target: Selection): void {
        const hear = this.#options.onPaste;
        // Nobody hears a paste any more: it has nowhere to go, and says so.
        if (hear === undefined) {
            this.#refuse({ kind: 'paste', reason: 'cancelled' });
            return;
        }
        const version = this.#sequence();
        this.#supersedeFill();
        const controller = new AbortController();
        const intent = new GridPasteIntent(plan, block.values, block.origins, this.#handedVersion(), block.marks, controller.signal);
        const noted = this.#noteUserWrite(plan.targets);
        // Answered once it returns, or once its promise settles: a refusal after that would be one the grid can no
        // longer honour. What the source gathered while the Consumer wrote is put out then (ADR-0142 D5).
        const answer = this.#heardNow(() => hear(intent), failed => { this.#intentAnswered(intent, noted, failed); });
        if (answer === undefined) this.#pasted(intent, target, version);
        else this.#intentPending(answer, intent, controller, noted, () => { this.#pasted(intent, target, version); });
    }

    // A paste the Consumer answered: written, the Selection collapses to it or takes the block it spilled.
    #pasted(intent: GridPasteIntent, target: Selection, version: number): void {
        const { plan } = intent;
        // A refused paste wrote nothing: the Selection stays where it was (ADR-0050, item 3).
        if (intent.refused) return;
        this.#reconcileSelection();
        // Positions mean something only under the order they were written in: a handler that moved it, or
        // took the cells away, places nothing (ADR-0011).
        const extent = this.#extent;
        const planned = itemAt(plan.targets, 0);
        const written = intent.stoodIn ?? planned;
        if (this.#sequence() !== version || bottomRow(written) >= extent.rowCount
            || written.leftColumn + written.columnCount > extent.columnCount) {
            return;
        }
        // One value of plain text went into one cell of a larger Selection, which collapses to it (ADR-0014,
        // amended 2026-09-29); a spilled block becomes the Selection, with nothing scrolled (ADR-0050, item 3).
        const spilled = this.#options.pasteMaySpill && plan.targets.length === 1 && target.ranges.length === 1
            && !sameSelectionRange(planned, itemAt(target.ranges, 0));
        if (!plan.collapsesSelection && !spilled) return;
        if (this.#apply(this.#held.selection.place(written, cellPosition(written.topRow, written.leftColumn), extent))) this.#invalidate();
    }

    // The Keyboard Field's caret goes with the keyboard (ADR-0080, note of 2026-12-25). WebKit types at the document's
    // caret, wherever the keyboard is, and can leave it in the field it was in: a digit typed at Format Cells, chosen
    // with the mouse from MudBlazor's menu, went into the cell behind it and took the keyboard back.
    #letCaretGo(): void {
        if (this.#composing) return;
        const selection = this.#root.ownerDocument.getSelection();
        if (selection !== null && this.#keyFieldLayer.contains(selection.anchorNode)) selection.removeAllRanges();
    }

    // DOM focus leaving the grid ends a release of Tab, as the C# core's key gate does (ADR-0080). The
    // Keyboard Field left takes the root's ring with it, and the keyboard back in from outside is the
    // keyboard's, whatever pressed last. An edit left for another control stands (ED-26).
    readonly #onFocusLeft = (event: FocusEvent): void => {
        const next = event.relatedTarget;
        if (event.target === this.#keyField) {
            this.#settleKeyField();
            this.#markFocusVisible(false);
            if (isA(next, 'Element')) this.#letCaretGo();
        }
        // A key the IME took that is still being told ends here: its keyup, if it comes, is told wherever the
        // keyboard went, and none of it can start a composition here (ADR-0080). The editor's request that
        // waited for it is judged where the keyboard is going, since DOM focus is on nothing meanwhile.
        if (this.#imeKeyTold) {
            this.#imeKeyTold = false;
            this.#focusEditor(isA(next, 'Element') ? next : undefined);
        }
        if (!isA(next, 'Node') || !this.#root.contains(next)) {
            this.#tabReleased = false;
            this.#keyboardByPress = false;
        }
    };

    // Focus that lands on the root, on the grid element of a grid that edits, or on the scroller by a press on the rows,
    // is passed on at once to what holds the keyboard here: an open edit's editor, or the Keyboard Field where the grid has one
    // (ADR-0080). The keys and aria-activedescendant are never the scroller's (ADR-0033).
    readonly #onFocused = (event: FocusEvent): void => {
        const target = event.target;
        const edit = this.#edit;
        if (edit !== undefined && (this.#onGridElement(target) || target === this.#scroller || target === this.#keyField)) {
            // Back into a grid whose edit stands, the keyboard is the edit's (ED-26), on the surface it was typed on.
            const surface = this.#editSurface(edit);
            if (surface.isConnected) surface.focus({ preventScroll: true });
            return;
        }
        // The grid element holds the keyboard itself where the grid has no Keyboard Field (ADR-0610).
        if (target === this.#root || target === this.#scroller || (target === this.#table && this.#keyField.isConnected)) {
            this.#takeKeyboard();
        } else if (target === this.#keyField) {
            this.#markFocusVisible(!this.#keyboardByPress);
        }
    };

    // A press anywhere in the root says the keyboard comes by the pointer now (KB-12). A press while the
    // Keyboard Field composes ends the composition first, so its text is the grid's ahead of the press: by
    // its default the press would end it after moving the Focus, and the text would open an edit there
    // (ADR-0080).
    readonly #onRootPress = (event: MouseEvent): void => {
        // A scroll the browser has not reported yet, written by a script just before the press, is read now: the
        // browser reports it at its next frame, after this press, and the cell under the pointer is where the content
        // stands, not where the offset last heard put it (ADR-0012, 2026-10-29). With nothing moved, nothing is done.
        this.#onScroll();
        // A new press, whose own button, if it is one, is noted after this: one before it whose release went
        // unheard is over.
        this.#actionPress = undefined;
        this.#markPress = undefined;
        this.#headerMarkPress = undefined;
        this.#markResultPress = undefined;
        // Ended before the press is marked: the field left says the keyboard has gone (#onFocusLeft).
        if (this.#composing && event.button === 0) this.#keyField.blur();
        this.#keyboardByPress = true;
        // A press anywhere else in the instance dismisses a popover, and keeps its own meaning: where it lands
        // decides where the keyboard goes (ADR-0010, ADR-0039).
        // The ▾ of the column menu standing is not elsewhere: its click closes that menu, as a toggle.
        const popover = this.#popover;
        const pressed = this.#header.partAt(event.target);
        const toggle = popover?.kind === 'column' && pressed?.kind === 'menu' && pressed.column === popover.column;
        if (popover !== undefined && !toggle && !(isA(event.target, 'Node') && popover.element.contains(event.target))) {
            this.#closePopover(false);
        }
        // A press anywhere on the rows or the header leaves an Interactive cell, and keeps its own meaning
        // (ADR-0037): the chosen button's paint goes even where the press moves nothing.
        if (this.#interactive !== undefined && isA(event.target, 'Node') && this.#scroller.contains(event.target)) {
            this.#interactive = undefined;
            this.#invalidate();
        }
    };

    // A release that will raise no click on the mark pressed ends that press, the platform's cancel: a click that
    // comes later with no press, a script's or assistive technology's, is then taken as made on the paint it
    // lands on, never on a press it was not part of (MK-9). A release on the rows is the rows' own to judge
    // (#releaseMarkPress), since it may stand over the checkbox a pass put in the pressed one's place.
    readonly #onRootRelease = (event: MouseEvent): void => {
        if (event.target !== this.#rowMarks.headerBox) this.#headerMarkPress = undefined;
        if (event.target !== this.#markResult) this.#markResultPress = undefined;
        if (!(isA(event.target, 'Node') && this.#viewport.contains(event.target))) this.#markPress = undefined;
        // Control with the primary button raises the Context Menu as it is pressed on macOS, and none elsewhere: released,
        // it is no press a later contextmenu (a long touch, the menu key) was raised by. The secondary button's raises
        // it after its release on Windows, so that press stays noted, and so does one whose contextmenu a pending
        // commit holds for its turn.
        if (event.button === 0 && this.#pending === undefined) this.#secondaryPress = undefined;
    };

    // The root's keyup: a key the IME took in the Keyboard Field has been told whole, since everything it owed
    // the page came before it, so the editor's request that waited for it is granted (ADR-0080).
    readonly #onKeyUp = (): void => {
        if (!this.#imeKeyTold) return;
        this.#imeKeyTold = false;
        this.#focusEditor();
    };

    // The root's ring while its Keyboard Field holds a keyboard that did not come of a press: a text field
    // matches :focus-visible on every focus, so it cannot say how the keyboard arrived (KB-12, ADR-0080).
    #markFocusVisible(on: boolean): void {
        this.#root.toggleAttribute('data-ex-focus-visible', on);
    }

    // An event on the grid element, or on the root, which is focusable so that focus handed to it, by a script or a
    // test's driver, comes to the grid: the root hands it on as it arrives, and an event dispatched on it is the grid's
    // as it was while the root was the tab stop (ADR-0610).
    #onGridElement(target: EventTarget | null): boolean {
        return target === this.#table || target === this.#root;
    }

    // Puts the keyboard where the grid holds it with no edit open: its Keyboard Field where it has one, its
    // grid element otherwise (ADR-0080, ADR-0610).
    #takeKeyboard(): void {
        const field = this.#keyField;
        if (field.isConnected) field.focus({ preventScroll: true });
        else this.#table.focus({ preventScroll: true });
    }

    // Text put into the Keyboard Field outside a composition (ADR-0080). What an IME inserts without composing
    // it — a full-width space, a character some IMEs commit at once — is carried as a composition's text is;
    // anything else — the browser's own undo, a drop — is not typing the grid takes, and goes.
    readonly #onKeyFieldInput = (event: Event): void => {
        if (this.#composing || (isA(event, 'InputEvent') && event.isComposing)) return;
        if (isA(event, 'InputEvent') && (event.inputType === 'insertText' || event.inputType === 'insertReplacementText')) {
            this.#keyField.classList.add('ex-key-field-composing');
            this.#carryKeyFieldText();
        } else {
            this.#keyField.value = this.#keyField.value.slice(0, this.#carried);
        }
    };

    // A composition starts in the Keyboard Field, which the stylesheet then draws over the Focus as the
    // editor looks (ADR-0080). The Focus is revealed, as Excel scrolls to the active cell when typing begins;
    // nothing else changes until it ends. DOM focus never moves while it lasts.
    readonly #onKeyFieldComposing = (): void => {
        this.#composing = true;
        this.#keyField.classList.add('ex-key-field-composing');
        if (this.#edit !== undefined) return;
        this.#reconcileSelection();
        this.#composedAim = { drops: this.#drops, dropped: this.#droppedAim };
        // Whole, clear of the header band and the Pinned Columns, where a scroll left it partly under them too
        // (ADR-0204's section of 2026-12-12). A Focus wholly in view moves nothing.
        const focus = this.#held.selection.focus;
        if (focus !== undefined) {
            this.#reveal(focus);
        }
        // A Selection the reconcile just dropped is painted gone while the composition lasts.
        this.#invalidate();
    };

    // A composition ends in the Keyboard Field, with its text, or with none when it was cancelled.
    readonly #onKeyFieldComposed = (): void => {
        this.#composing = false;
        this.#carryKeyFieldText();
    };

    // The field's text past what has already gone (ADR-0080). With no edit open it opens Overwrite holding it,
    // judged as a typed character is, and aimed at what was painted when the composition began: a Selection
    // dropped since throws it away (ADR-0142). An empty text opens an empty edit, as Excel's does when Escape
    // ends a composition. With an edit open — a second composition, finished before the editor took the
    // keyboard — it is typed at the editor's caret. The field keeps showing it until the keyboard leaves.
    #carryKeyFieldText(): void {
        const field = this.#keyField;
        const text = field.value.slice(this.#carried);
        this.#carried = field.value.length;
        const edit = this.#edit;
        if (edit !== undefined) {
            const editor = this.#editorField(edit);
            if (editor === undefined) {
                // Typed before a Chrome drew the field: the field is handed it once drawn.
                this.#writeEditorText(edit, this.#editorText(edit) + text);
            } else {
                const start = editor.selectionStart ?? editor.value.length;
                // oxlint-disable-next-line ex-grid/no-script-edit -- the Keyboard Field holds the keyboard here, not the editor, so the browser's editing cannot reach it
                if (text !== '') editor.setRangeText(text, start, editor.selectionEnd ?? start, 'end');
                // Typed by the core, with no input event: a field drawn anew is handed it too.
                if (edit.slot !== undefined) edit.slot.text = editor.value;
            }
            // Typed as the field types, so the bar shows it and its References are asked again (ADR-0051, ADR-0057).
            if (text !== '') this.#onEditorTyped();
        } else if (!this.#destroyed && this.#canEdit) {
            this.#answered += 1;
            // Aimed at what was painted as it began: a Selection dropped since, or dropped before it and not
            // yet painted then, throws the text away (ADR-0142).
            const aim = this.#composedAim;
            this.#reconcileSelection();
            if (aim !== undefined) this.#droppedAim = this.#drops !== aim.drops ? this.#lastDrop : aim.dropped;
            this.#tryOpenEdit('overwrite', text);
            this.#invalidate();
        }
        this.#composedAim = undefined;
        if (this.#edit === undefined || this.#root.ownerDocument.activeElement !== field) this.#settleKeyField();
        this.#focusEditor();
    }

    // The Keyboard Field unseen and empty again: once the keyboard has left it, or when its text opened
    // nothing. Never while it composes, which would end the composition.
    #settleKeyField(): void {
        if (this.#composing) return;
        this.#keyField.value = '';
        this.#carried = 0;
        this.#keyField.classList.remove('ex-key-field-composing');
    }

    // A double click on the rows (ADR-0063): on a cell that edits it opens the edit on its text, in Caret;
    // elsewhere the Consumer hears it, with the Focus its presses placed. While an edit is open it is the
    // editor's, and the editor's own takes no part here.
    readonly #onDoubleClick = (event: MouseEvent): void => {
        if (event.button === 0 && this.#fitRowAt(event)) return;
        // A double click on a Row Heading is two presses on it, and opens nothing (ADR-0050, item 1).
        if (event.button !== 0 || event.target !== this.#viewport || this.#edit !== undefined || this.#inRowHeadings(event) || this.#handedOver()) return;
        this.#reconcileSelection();
        const at = this.#cellUnder(event);
        if (at === undefined) return;
        this.#answered += 1;
        this.#invalidate();
        if (this.#isEditableCell(at)) {
            this.#apply(this.#held.selection.click(at, this.#extent));
            if (this.#typesInto(at)) this.#startEdit(at, 'caret', this.#openingTextAt(at), 'cell', true);
            return;
        }
        this.#tellEditNotOpened(at);
        this.#options.onCellDoubleClick?.(at);
    };

    // The move listeners stand only while a drag runs, so a pointer passing over costs nothing. Whatever
    // ends a drag ends a Heading drag, a press on the header and the edge band with it.
    #setDragging(dragging: boolean): void {
        if (!dragging) {
            this.#forgetHeadingDrag();
            this.#endHandleDrag();
            this.#endGripDrag();
            this.#endSelectionDrag();
            this.#pointDragging = false;
            this.#pointedDrag = undefined;
        }
        if (dragging === this.#dragging) return;
        this.#dragging = dragging;
        // A drag over a Row Panel is over the row it is open under, not over what is in it (ADR-0876 section 1).
        this.#spacer.toggleAttribute('data-ex-dragging', dragging);
        // A cell settled on is not asked mid-drag: read again meanwhile, it is asked in the pass the release brings.
        if (!dragging && this.#settledMessage !== undefined) this.#invalidate();
        if (dragging) {
            this.#viewport.addEventListener('mousemove', this.#onDrag);
            this.#header.element.addEventListener('mousemove', this.#onDrag);
            this.#root.addEventListener('mouseup', this.#onDragEnd);
            this.#root.addEventListener('mouseleave', this.#onLeave);
        } else {
            // The Name Box names the Focus again once the button is up, where a drag showed its size (ADR-0052).
            if (this.#options.formulaBar.nameBoxSizeLabel !== undefined) this.#invalidate();
            this.#viewport.removeEventListener('mousemove', this.#onDrag);
            this.#header.element.removeEventListener('mousemove', this.#onDrag);
            this.#root.removeEventListener('mouseup', this.#onDragEnd);
            this.#root.removeEventListener('mouseleave', this.#onLeave);
        }
    }

    #forgetHeadingDrag(): void {
        this.#headingDrag = false;
        this.#headerPress = undefined;
        // Back to the columns' axis, which a press on the header takes without saying so: a drag left on the
        // rows' would extend the next column's gesture by row (ADR-0050, item 1).
        this.#headingAxis = 'columns';
        this.#stopEdgeTimer();
    }

    // Whether a press adds or takes out (ADR-0012): Ctrl, or Meta where Meta is Command; Shift outranks it.
    #toggles(event: MouseEvent): boolean {
        return !event.shiftKey && (event.ctrlKey || (event.metaKey && this.#metaIsPrimary));
    }

    // ---- The fill handle (ADR-0050, item 5) --------------------------------------------------------------

    // The handle where it is painted: declared, with no edit open, on a Selection of one range that is not every
    // cell, at the corner that range's shape names.
    #fillHandle(): { readonly range: SelectionRange; readonly corner: FillHandleCorner } | undefined {
        if (!this.#options.showFillHandle || this.#touchHandles || this.#edit !== undefined) return undefined;
        const range = fillHandleRange(this.#held.selection);
        const corner = range === undefined ? undefined : fillHandleCorner(range, this.#extent);
        return range === undefined || corner === undefined ? undefined : { range, corner };
    }

    // What the layers paint of the fill: the handle where it stands, and a running drag's outline.
    #fillPaint(handle: { readonly range: SelectionRange; readonly corner: FillHandleCorner } | undefined, readable: ReadableEdge | undefined): FillPaint {
        const selectionHandle = this.#selectionHandle();
        return {
            outline: this.#handleOutline ?? this.#touchFill?.outline,
            handle: handle === undefined || readable === undefined ? undefined : { ...handle, sizePx: this.#options.metrics.fillHandleSizePx, readable },
            selectionHandle: selectionHandle === undefined || readable === undefined ? undefined : {
                ...selectionHandle, grabPx: touchParameters.selectionHandleGrabPx, dotPx: touchParameters.selectionHandleDotPx, readable,
            },
            // The actions button stands beside the Selection's own handle only, not a Fill's or a Reference's (ADR-0700 s14).
            selectionActions: selectionHandle === undefined || readable === undefined || this.#touchFill !== undefined || this.#edit !== undefined
                ? undefined : { ...selectionHandle, grabPx: touchParameters.selectionHandleGrabPx, readable },
        };
    }

    // The Selection Handle where it is painted (ADR-0045 Q6/Q17, ADR-0700): while touch is the presentation, with no edit
    // open, on a Selection of one range that is not every cell.
    #selectionHandle(): { readonly range: SelectionRange; readonly corner: SelectionHandleCorner } | undefined {
        // A Fill by touch stands its handle on the preview's far corner instead (ADR-0700 section 11).
        const fill = this.#touchFill;
        if (fill !== undefined) return this.#edit === undefined ? touchFillHandleAt(fill.source, fill.outline, this.#extent) : undefined;
        // While cells are chosen for a Reference, on the outline pointed, which it extends (ADR-0700 section 12).
        const edit = this.#edit;
        if (edit?.dialog?.stage !== undefined) {
            const pointer = this.#pointer;
            return pointer === undefined || !this.#pointingContinues(edit) ? undefined : selectionHandleAt(pointer, this.#extent);
        }
        return !this.#touchHandles || this.#edit !== undefined ? undefined : selectionHandleAt(this.#held.selection, this.#extent);
    }

    // Where the readable area begins over the painted rows, for a handle held at its edge: its top below the first
    // painted row's top, and its left in the content's coordinates.
    #readableEdge(visible: RowRange, geometry: ViewportGeometry): ReadableEdge {
        const columns = this.#styles.geometry;
        return {
            topPx: Math.max(0, -geometry.scrolledTopPxOf(visible.start, this.#scrollTopPx)),
            leftPx: Math.min(Math.max(this.#scrollLeftPx, 0), columns.maxScrollLeftPx) + columns.pinnedWidthPx,
        };
    }

    // The range whose fill handle a press lands on, or `undefined`: arithmetic, as every other press on the rows is
    // (ADR-0008), at the place the handle is painted, with a grab box twice its side about its centre. A handle
    // not painted, or scrolled under the Pinned Columns at either edge or the Row Headings, cannot be grabbed, as it cannot be
    // seen; and a press on a Row Heading is the Heading's, though a whole row's handle stands beside it.
    #fillHandleUnder(event: MouseEvent): SelectionRange | undefined {
        const handle = this.#fillHandle();
        const visible = this.#visible;
        const geometry = this.#geometry;
        const point = this.#pointOf(event);
        if (handle === undefined || visible === undefined || geometry === undefined || point === undefined) return undefined;
        const columns = this.#styles.geometry;
        if (columns.isInLead(point.x, this.#scrollLeftPx)) return undefined;
        const size = this.#options.metrics.fillHandleSizePx;
        const readable = this.#readableEdge(visible, geometry);
        const cornerBand = columns.bandOf(handleCell(handle.range, handle.corner).column);
        // Grabbed only where it is painted: the same judgement the layer makes.
        if (paintedHandle(handle.range, handle.corner, columns, geometry.rows, visible, size, cornerBand, readable) === undefined) return undefined;
        const [x, y] = handleCentrePx(handle.range, handle.corner, columns, geometry.rows, visible.start, size, readable);
        const scrollLeft = readable.leftPx - columns.pinnedWidthPx;
        // The pinned layer stays put as the content pans, and the press is read in the content's coordinates.
        const held = cornerBand !== 'scrollable';
        if (!held && (x - scrollLeft < columns.pinnedWidthPx
            || (columns.pinnedTrailingCount > 0 && x - scrollLeft > columns.viewportWidthPx - columns.pinnedTrailingWidthPx))) return undefined;
        const centreX = held ? x + scrollLeft : x;
        return Math.abs(point.x - centreX) <= size && Math.abs(point.y - y) <= size ? handle.range : undefined;
    }

    // A press on the handle of `grabbed` starts a fill drag, not a selection: the Selection stays as it is, and the
    // moves reach out from it along one axis. Whether one started: a Selection the press's reconcile changed is
    // not the one whose handle the user grabbed.
    #startHandleDrag(grabbed: SelectionRange): boolean {
        const source = fillHandleRange(this.#held.selection);
        if (source === undefined || !sameSelectionRange(source, grabbed)) return false;
        this.#handleDrag = { source, sequence: this.#sequence(), binding: this.#source };
        this.#handlePointer = undefined;
        this.#handleOutline = undefined;
        this.#setDragging(true);
        this.#invalidate();
        return true;
    }

    // The drag's pointer moved onto `cell`. Whether what is painted changes: the outline moves only when what the
    // drag reaches does.
    #moveHandlePointer(cell: CellPosition): boolean {
        const drag = this.#handleDrag;
        if (drag === undefined || (this.#handlePointer !== undefined && sameCell(cell, this.#handlePointer))) return false;
        this.#handlePointer = cell;
        const reached = fillExtensionFor(drag.source, cell);
        const outline = reached === undefined ? undefined : boundingRange(drag.source, reached.target);
        const was = this.#handleOutline;
        if (outline === undefined ? was === undefined : was !== undefined && sameSelectionRange(outline, was)) return false;
        this.#handleOutline = outline;
        return true;
    }

    // A fill drag over, raised or not: its outline goes.
    #endHandleDrag(): void {
        if (this.#handleDrag === undefined) return;
        this.#handleDrag = undefined;
        this.#handlePointer = undefined;
        this.#handleOutline = undefined;
        this.#invalidate();
    }

    // The drag's release (ADR-0050, item 5): exactly one Fill Intent, or one refusal, or nothing when the pointer
    // came back inside the source. Editable is judged on the target before anything is raised (ADR-0035). Judged
    // on the newest rows the source holds (ADR-0142 D5): positions taken under an order that has moved since, or
    // on what a source since replaced painted, name other rows, so such a drag is refused, as a paste aimed under
    // another order is (ADR-0011).
    #finishHandleDrag(releasedOn: CellPosition | undefined): void {
        const drag = this.#handleDrag;
        const pointer = releasedOn ?? this.#handlePointer;
        this.#setDragging(false);
        // An edit opened while the button was held takes the handle away, and with it the drag: nothing is raised
        // under an open editor (ADR-0034).
        if (this.#destroyed || drag === undefined || pointer === undefined || this.#edit !== undefined) return;
        this.#raiseHandleFill(drag, pointer);
    }

    // The Fill a handle reached `pointer` from `drag`'s source raises: by the mouse's release, or by touch's Apply
    // (ADR-0045 Q10), the same judgement either way.
    #raiseHandleFill(drag: { readonly source: SelectionRange; readonly sequence: number; readonly binding: GridSource<Row> }, pointer: CellPosition): void {
        const columns = this.#options.columns;
        const decision = planHandleFill(drag.source, pointer, column => column >= 0 && column < columns.length && itemAt(columns, column).editable);
        // A release back inside the source raises nothing, under any order.
        if (decision === undefined) return;
        this.#source.publishGathered?.();
        this.#reconcileSelection();
        if (drag.binding !== this.#source) {
            this.#refuse({ kind: 'paste', reason: 'sourceChanged' });
            return;
        }
        if (drag.sequence !== this.#sequence()) {
            this.#refuse({ kind: 'paste', reason: 'orderMoved' });
            return;
        }
        if (decision.refused) {
            this.#refuse({ kind: 'paste', reason: decision.reason }, decision.column);
            return;
        }
        // Nobody taking the intent is nobody accepting it: the Selection stays on the source.
        if (this.#options.onFill === undefined) return;
        const { extension } = decision;
        // The cells the fill would write are asked by their rows (ADR-0520), the source's own never.
        this.#askTarget([extension.target], undefined, () => { this.#handleFilled(drag, extension); });
    }

    // Fill, chosen from the Context Menu while touch is the input (ADR-0045 Q10, ADR-0700 section 11): the Selection's one
    // range is the source, taken with the order and the source it was chosen under. Its handle stands where the
    // Selection Handle stood, a drag of it previews the cells the Fill would write, and a bar across the bottom of the
    // visual viewport says so and holds Cancel and Apply. Nothing is written until Apply.
    #enterTouchFill(): void {
        this.#reconcileSelection();
        const source = fillHandleRange(this.#held.selection);
        if (this.#destroyed || source === undefined || this.#edit !== undefined || this.#options.onFill === undefined) return;
        this.#cancelTouchFill();
        const doc = this.#root.ownerDocument;
        const make = (tag: string, className: string): HTMLElement => {
            const made = doc.createElement(tag);
            made.className = className;
            return made;
        };
        const bar = make('div', 'ex-edit-dialog ex-fill-bar');
        bar.setAttribute('role', 'group');
        const said = make('div', 'ex-edit-dialog-title');
        said.id = `${this.#ids}fill-bar`;
        said.textContent = this.#labelOf(gridLabelIds.fillBar);
        bar.setAttribute('aria-labelledby', said.id);
        const actions = make('div', 'ex-edit-dialog-actions');
        const button = (id: string, run: () => void): HTMLButtonElement => {
            const made = doc.createElement('button');
            made.className = `ex-edit-dialog-button ex-${id}`;
            made.type = 'button';
            made.textContent = this.#labelOf(id);
            pressedOnLift(made, () => {
                if (this.#touchFill?.bar !== bar || made.disabled) return;
                this.#answered += 1;
                run();
                this.#invalidate();
            });
            return made;
        };
        const apply = button(gridLabelIds.fillApply, () => { this.#applyTouchFill(); });
        // Nothing to apply until the handle has reached past the source.
        apply.disabled = true;
        actions.append(button(gridLabelIds.fillCancel, () => { this.#cancelTouchFill(); }), apply);
        bar.append(said, actions);
        this.#touchFill = { source, sequence: this.#sequence(), binding: this.#source, bar, apply, outline: undefined, reached: undefined };
        this.#scroller.after(bar);
        this.#hearVisualViewport();
        this.#placeFillBar();
        this.#invalidate();
    }

    // The Fill's handle reached `at`: the preview is the source and the cells the Fill would write, as the mouse's
    // drag outlines them (ADR-0050, item 5). An order moved under the drag ends it, and Apply will refuse.
    #moveTouchFill(fill: TouchFill<Row>, version: number, at: CellPosition): boolean {
        if (this.#sequence() !== version) {
            this.#setDragging(false);
            return false;
        }
        const reached = fillExtensionFor(fill.source, at);
        fill.reached = reached === undefined ? undefined : at;
        fill.apply.disabled = reached === undefined;
        const outline = reached === undefined ? undefined : boundingRange(fill.source, reached.target);
        const was = fill.outline;
        if (outline === undefined ? was === undefined : was !== undefined && sameSelectionRange(outline, was)) return false;
        fill.outline = outline;
        return true;
    }

    // Apply: the Fill the preview shows, raised once, judged as the mouse's release is, against the source, the order
    // and the source it was chosen under: never rebound to rows that have moved since (ADR-0045 Q10).
    #applyTouchFill(): void {
        const fill = this.#touchFill;
        if (fill === undefined) return;
        const { reached } = fill;
        this.#cancelTouchFill();
        if (this.#destroyed || reached === undefined || this.#edit !== undefined) return;
        this.#raiseHandleFill(fill, reached);
    }

    // The Fill ends, written nothing: Cancel, Escape, a contact elsewhere or an interrupted drag.
    #cancelTouchFill(): void {
        const fill = this.#touchFill;
        if (fill === undefined) return;
        this.#touchFill = undefined;
        fill.bar.remove();
        this.#releaseVisualViewport();
        this.#invalidate();
    }

    // The bar stands across the bottom of the visual viewport, clear of the cells a finger drags over above it.
    #placeFillBar(): void {
        const fill = this.#touchFill;
        const rect = this.#visualViewport;
        if (fill === undefined || rect === undefined) return;
        writeAttribute(fill.bar, 'style', fillBarStyle(rect));
    }

    // A Fill Handle drag's extension, its target judged: its one Fill Intent raised.
    #handleFilled(drag: { readonly source: SelectionRange; readonly sequence: number; readonly binding: GridSource<Row> }, extension: FillExtension): void {
        const listener = this.#options.onFill;
        if (listener === undefined) return;
        this.#supersedeFill();
        const controller = new AbortController();
        const intent = new GridFillIntent(drag.source, extension.target, extension.direction, this.#handedVersion(), controller.signal);
        // The user's own write (ADR-0142 D1), taken back if refused; what the source gathered while the Consumer
        // filled is put out as it answers (D5).
        const written = this.#noteUserWrite([intent.target]);
        const landed = (): void => {
            if (!intent.refused) this.#selectFilled(drag.source, intent.target, drag.sequence, drag.binding);
        };
        const answer = this.#heardNow(() => listener(intent), failed => { this.#intentAnswered(intent, written, failed); });
        // Answered later, the fill is pending as a paste is, and the Selection is placed once it lands (ADR-0380).
        if (answer === undefined) landed();
        else this.#intentPending(answer, intent, controller, written, landed);
    }

    // After a fill the Consumer accepted, the Selection is the source and the target together, as in Excel
    // (ADR-0050, item 5 refined), the Focus on the cell it was on, inside the source, so nothing scrolls. Positions
    // mean something only under the order they were written in, and the Selection is the user's: if the order or
    // the source moved while the Consumer filled, or the Selection is no longer the source, nothing is placed
    // (ADR-0011).
    #selectFilled(source: SelectionRange, target: SelectionRange, sequence: number, binding: GridSource<Row>): void {
        this.#reconcileSelection();
        if (this.#destroyed || sequence !== this.#sequence() || binding !== this.#source) return;
        const current = this.#held.selection;
        const focus = current.focus;
        if (current.ranges.length !== 1 || !sameSelectionRange(itemAt(current.ranges, 0), source) || focus === undefined || !rangeContains(source, focus)) {
            return;
        }
        const extent = this.#extent;
        const filled = boundingRange(source, target);
        if (bottomRow(filled) >= extent.rowCount || rightColumn(filled) >= extent.columnCount) return;
        if (this.#apply(current.place(filled, focus, extent))) this.#invalidate();
    }

    // ---- The header: its press, its click and the Heading drag (ADR-0012, ADR-0050 item 1) -------------

    // A press on the header. The click sorts on a plain grid, so the press selects nothing until the
    // pointer reaches another column; released where it was pressed, it is a click (ADR-0012, 2026-09-29).
    readonly #onHeaderPress = (event: MouseEvent): void => {
        this.#answered += 1;
        this.#invalidate();
        if (this.#pointedAtNow()) {
            this.#handOverHeaderPress(event);
            return;
        }
        this.#pressHandedOver = false;
        // A new press is a new story: a release outside the header raises no click, and a flag left
        // standing would eat the next genuine sort.
        this.#gestureConsumedClick = false;
        this.#tabReleased = false;
        // A press on the header's checkbox is the checkbox's: it neither sorts, selects nor drags, never takes the
        // keyboard, and notes the order and source it was made under for its click (ADR-0043, MK-9).
        if (event.target === this.#rowMarks.headerBox) {
            event.preventDefault();
            if (event.button === 0) {
                this.#headerMarkPress = { sequence: this.#sequence(), source: this.#source, paged: this.#options.pageSize !== undefined, page: this.#pageRows() };
            }
            return;
        }
        if (event.button !== 0) return;
        // A press on a ▾ is the button's: its click opens the menu, and it neither sorts nor drags. It never takes
        // the keyboard itself: an edit the click cannot commit keeps it in the editor (ADR-0034), and a menu the
        // click opens takes it from where it is.
        const part = this.#header.partAt(event.target);
        if (part !== undefined && part.kind !== 'grip') {
            event.preventDefault();
            return;
        }
        // A press on a grip begins a resize (ADR-0016); its click is the gesture's, never the header's.
        if (part !== undefined) {
            this.#beginResize(part.index, event);
            return;
        }
        if (event.target !== this.#header.element) return;
        // A press on a heading commits an open edit first (ED-26); one the edit holds sorts and selects
        // nothing, and the keyboard stays in the editor (ADR-0034).
        if (!this.#commitEdit()) {
            event.preventDefault();
            this.#gestureConsumedClick = true;
            return;
        }
        // Where a reorder is heard, or a Group Panel stands to drop it on (ADR-0862), dragging a header moves it
        // (ADR-0011); elsewhere a press on a heading begins a Heading drag (ADR-0050, item 1).
        if (this.#options.onColumnOrderChanged !== undefined || this.#options.grouping?.shown === true) {
            this.#beginReorder(event);
            return;
        }
        this.#reconcileSelection();
        const column = this.#headerColumnAt(event);
        if (column === undefined) return;
        // A new gesture on its own axis, as a press on a Row Heading is: nothing of the last Heading drag stands.
        this.#forgetHeadingDrag();
        this.#headingPress = {
            x: event.offsetX - this.#scrollLeftPx, y: event.offsetY - this.#bandHeightPx, clientX: event.clientX, clientY: event.clientY,
        };
        this.#setDragging(true);
        // Where a click selects (ADR-0050, item 1), the press selects at once and its click is the gesture's tail,
        // never a sort.
        if (this.#options.headerClickSelects) {
            this.#gestureConsumedClick = true;
            this.#beginHeadingDrag(column, event.shiftKey, this.#toggles(event));
            return;
        }
        this.#headerPress = { column, extends: event.shiftKey, toggles: this.#toggles(event) };
        this.#headingDrag = true;
    };

    // Clicking a column header sorts, and never selects the column; Shift+click selects whole columns and
    // Ctrl+click adds or takes one out, and neither sorts (ADR-0012). What the Sort does to the rows is the
    // source's (ADR-0001, ADR-0011).
    readonly #onHeaderClick = (event: MouseEvent): void => {
        this.#answered += 1;
        this.#invalidate();
        if (this.#handedOver()) return;
        if (event.target === this.#rowMarks.headerBox) {
            const press = this.#headerMarkPress;
            this.#headerMarkPress = undefined;
            if (this.#commitEdit()) this.#pressHeaderMark(press);
            return;
        }
        // A Heading drag's click is the gesture's tail, not a sort.
        if (this.#gestureConsumedClick) {
            this.#gestureConsumedClick = false;
            if (this.#headingDrag) this.#setDragging(false);
            return;
        }
        // A press whose release was not heard ends with its click, and a click on another column than
        // the one pressed is a drag's tail (ADR-0012, 2026-09-29).
        if (this.#headerPress !== undefined) {
            this.#moveHeadingDrag(event);
            // The move made it a drag when it reached another column, and the press is gone.
            const dragged = !this.#pressPending;
            this.#gestureConsumedClick = false;
            this.#setDragging(false);
            if (dragged) return;
        }
        // A ▾ carries its column's name, so a click that lands after the columns moved and before the header is
        // painted again acts on the column it showed, or on nothing once that column has gone (principle 6).
        const part = this.#header.partAt(event.target);
        if (part?.kind === 'menu' && event.button === 0) {
            this.#toggleColumnMenu(part.column);
            return;
        }
        // A Header Button carries its header's place (ADR-0911), and an open edit is settled first, as by a press on a header.
        if (part?.kind === 'button') {
            if (event.button === 0 && this.#commitEdit()) this.#pressHeaderButton(part.place);
            return;
        }
        // A toggle carries its group's id, so a click that lands after the groups changed acts on the group as it
        // shows now, or on nothing once the group draws no toggle (ADR-0400 section 5). An open edit is settled first,
        // as by a press on a header.
        if (part?.kind === 'toggle') {
            if (event.button !== 0 || !this.#commitEdit()) return;
            const group = this.#options.headerGroups.find(candidate => candidate.id === part.group);
            if (group?.expanded !== undefined) this.#toggleGroup(group);
            return;
        }
        if (event.button !== 0 || event.target !== this.#header.element) return;
        this.#reconcileSelection();
        // The corner where the two Headings meet selects all (ADR-0050), as Ctrl+A does, and puts the Focus on the
        // top-left cell on screen, as a Heading click puts it on the first row or column on screen (ADR-0052).
        if (this.#rowHeadingStyle !== undefined && this.#styles.geometry.isInLead(event.offsetX, this.#scrollLeftPx)) {
            this.#selectAllFromCorner();
            return;
        }
        const column = this.#headerColumnAt(event);
        if (column === undefined) return;
        const extent = this.#extent;
        const current = this.#held.selection;
        if (event.shiftKey || this.#toggles(event)) {
            // Selection is positional: a column that cannot be sorted is selected like any other. From
            // nothing selected, the Focus is on the first row on screen (KB-9).
            if (extent.rowCount <= 0) return;
            this.#apply(event.shiftKey
                ? current.extendToColumn(column, extent, this.#firstVisibleRow)
                : current.toggleColumn(column, extent, this.#firstVisibleRow));
            return;
        }
        const { column: declared } = itemAt(this.#options.columns, column);
        if (declared.queryable === false) return;
        this.#source.setSorts(nextSort(this.#state.sorts, declared.name));
    };

    // A double click on a grip is Size to fit (ADR-0016, FN-12a): each column it acts on is fixed at its
    // header's need and every value the grid holds, not only the painted rows, or a column fitted a moment ago
    // shows #### a few rows down; bounded by the declaration.
    readonly #onHeaderDoubleClick = (event: MouseEvent): void => {
        const part = this.#header.partAt(event.target);
        const heard = this.#options.onColumnWidthChanged;
        if (part?.kind !== 'grip' || heard === undefined || this.#handedOver()) return;
        this.#answered += 1;
        this.#invalidate();
        this.#reconcileSelection();
        const changes = columnsResizedWith(this.#held.selection.wholeColumns(this.#extent), part.index)
            // Only a column that paints its value is fitted to it (ADR-0020).
            .filter(column => itemAt(this.#options.columns, column).paintsValue)
            .map(column => ({ column: itemAt(this.#options.columns, column).column.name, widthPx: this.#fittedPx(column) }));
        // Decided before the first is heard: a Consumer answering it with new columns does not move the rest.
        for (const change of changes) heard(change);
    };

    #fittedPx(index: number): number {
        const { column, spec } = itemAt(this.#options.columns, index);
        // The header as it stands, its funnel's box included where it takes one for a Filter (ADR-0502).
        let required = this.#headerNeedPx(index);
        const { window, windowStart, mergedCells } = this.#state;
        for (const [slice, row] of window.entries()) {
            // A Merged Cell stands in more than the column, and is not counted (ADR-0877 section 6).
            if (mergedCells?.at(cellPosition(windowStart + slice, index)) !== undefined) continue;
            required = Math.max(required, (this.#rowFitting?.widthPxFor(row, column.name)
                ?? this.#widths.of(this.#appearanceOf(row, column)).metrics.for(column.type).estimatePx(textFor(column, column.value(row))))
                + this.#besideTextPx(row, itemAt(this.#options.columns, index)));
        }
        return spec.sizeToFit(required).fixedPx;
    }

    // ---- The header's drags: a resize from a grip and a reorder (ADR-0011, ADR-0016, ADR-0032) ----------

    // The guide starts at the width the column declares, not the one painted on Device Pixels (ADR-0090): a
    // resize reports the declared width moved by the drag, never a rounding the Consumer did not ask for.
    #beginResize(column: number, event: MouseEvent): void {
        const geometry = this.#styles.geometry;
        const startWidthPx = geometry.declaredWidthPxOf(column);
        this.#beginColumnGesture({ kind: 'resize', name: itemAt(this.#options.columns, column).column.name, startClientX: event.clientX, startWidthPx });
        this.#showGestureLine('ex-resize-guide', guideLeftPx(geometry, column, startWidthPx, this.#scrollLeftPx));
    }

    // What a press grabs is the unit that moves (ADR-0032): the leaf under it, or the rectangle standing over it
    // in a tier above. Nothing moves until the pointer passes the threshold, so a plain click stays a sort.
    #beginReorder(event: MouseEvent): void {
        const column = this.#columnUnderHeader(event);
        if (column === undefined) return;
        const grabbed = grabbedAt(this.#options.headerLayout, column, event.offsetY, this.#headerPx, this.#options.metrics.headerHeightPx);
        if (grabbed === undefined) return;
        const leaf = grabbed === 'leaf';
        this.#beginColumnGesture({
            kind: 'reorder', names: this.#options.columns.map(({ column: { name } }) => name),
            unitFirst: leaf ? column : grabbed.firstColumn, unitCount: leaf ? 1 : grabbed.memberCount,
            startClientX: event.clientX, startContentX: event.offsetX, reordering: false, boundary: undefined,
            name: leaf && this.#groupable(column) ? itemAt(this.#options.columns, column).column.name : undefined, place: undefined,
        });
    }

    // The drag is heard on the root, over the header and the rows alike, and only while it runs.
    #beginColumnGesture(gesture: ColumnGesture, pointer = false): void {
        this.#endColumnGesture();
        this.#columnGesture = gesture;
        this.#columnGesturePointer = pointer;
        if (pointer) {
            this.#root.addEventListener('pointermove', this.#onColumnGestureMove);
            this.#root.addEventListener('pointerup', this.#onColumnGestureEnd);
            this.#root.addEventListener('pointercancel', this.#onColumnGestureCancel);
            return;
        }
        this.#root.addEventListener('mousemove', this.#onColumnGestureMove);
        this.#root.addEventListener('mouseup', this.#onColumnGestureEnd);
    }

    // A cancelled contact applies nothing (RT-12): the guide or the indicator goes, and the handle with it.
    readonly #onColumnGestureCancel = (): void => {
        if (this.#columnGesture === undefined) return;
        this.#endColumnGesture();
        this.#invalidate();
    };

    #endColumnGesture(): void {
        const over = this.#columnGesture !== undefined && this.#columnGesture.kind !== 'resize' && this.#columnGesture.place !== undefined;
        this.#columnGesture = undefined;
        // The Group Panel shows no drop once nothing is held over it.
        if (over) this.#paintGroupPanel();
        this.#reorderDrops = undefined;
        this.#gestureLine?.remove();
        this.#gestureLine = undefined;
        this.#root.removeEventListener('mousemove', this.#onColumnGestureMove);
        this.#root.removeEventListener('mouseup', this.#onColumnGestureEnd);
        this.#root.removeEventListener('pointermove', this.#onColumnGestureMove);
        this.#root.removeEventListener('pointerup', this.#onColumnGestureEnd);
        this.#root.removeEventListener('pointercancel', this.#onColumnGestureCancel);
        // A handle's drag is one operation: it ends with the drag, applied or not.
        if (this.#columnHandle?.dragging === true) this.#dropColumnHandle();
    }

    // The guide or the indicator: one element over the band and the rows, its left edge on a Device Pixel as a
    // column's is (ADR-0090), the selection overlay's mechanism for the overlay's reason (ADR-0016).
    #showGestureLine(className: string, leftPx: number): void {
        let line = this.#gestureLine;
        if (line === undefined) {
            line = this.#root.ownerDocument.createElement('div');
            line.className = className;
            line.setAttribute('aria-hidden', 'true');
            this.#spacer.append(line);
            this.#gestureLine = line;
        }
        writeStyle(line, `left: ${ColumnGeometry.onDevicePixel(leftPx, this.#devicePixelRatio)}px`);
    }

    #columnNamed(name: string): number | undefined {
        const index = this.#options.columns.findIndex(({ column }) => column.name === name);
        return index < 0 ? undefined : index;
    }

    // Whether the columns still stand in the order a reorder lifted its unit from: a drop against another order
    // would report a move of other columns, so the drag ends instead (a gesture carries what it was taken
    // against).
    #inOrder(names: readonly string[]): boolean {
        return sameItems(names, this.#options.columns.map(({ column }) => column.name));
    }

    readonly #onColumnGestureMove = (event: MouseEvent): void => {
        const gesture = this.#columnGesture;
        if (gesture === undefined) return;
        // Released outside the grid: nothing is applied, and a vanished drag drops nowhere.
        if ((event.buttons & 1) === 0) {
            this.#endColumnGesture();
            return;
        }
        const geometry = this.#styles.geometry;
        if (gesture.kind === 'resize') {
            // A column handed over meanwhile is followed by its name; one gone takes the drag with it.
            const column = this.#columnNamed(gesture.name);
            if (column === undefined) {
                this.#endColumnGesture();
                return;
            }
            const widthPx = Math.max(itemAt(this.#options.columns, column).spec.minWidthPx, gesture.startWidthPx + (event.clientX - gesture.startClientX));
            const guidePx = guideLeftPx(geometry, column, widthPx, this.#scrollLeftPx);
            this.#showGestureLine('ex-resize-guide', guidePx);
            this.#followColumnHandle(guidePx);
            return;
        }
        // Over the Group Panel the column is grouped by, not moved (ADR-0862).
        const place = this.#options.grouping?.shown === true && gesture.name !== undefined ? this.#groupPanel.placeAt(event.target) : undefined;
        if (gesture.kind === 'grouped') {
            if (gesture.place === place || (gesture.place === undefined && Math.abs(event.clientX - gesture.startClientX) <= dragThresholdPx)) return;
            this.#columnGesture = { ...gesture, place };
            this.#paintGroupPanel();
            return;
        }
        if (!this.#inOrder(gesture.names)) {
            this.#endColumnGesture();
            return;
        }
        if (place !== undefined) {
            this.#gestureLine?.remove();
            this.#gestureLine = undefined;
            this.#columnGesture = { ...gesture, reordering: true, boundary: undefined, place };
            this.#paintGroupPanel();
            return;
        }
        if (gesture.place !== undefined) {
            this.#columnGesture = { ...gesture, place: undefined };
            this.#paintGroupPanel();
        }
        if (!gesture.reordering && Math.abs(event.clientX - gesture.startClientX) <= dragThresholdPx) return;
        const contentX = gesture.startContentX + (event.clientX - gesture.startClientX);
        // Worked out once per geometry and layout, not on every move.
        let drops = this.#reorderDrops;
        if (drops === undefined || drops.geometry !== geometry || drops.layout !== this.#options.headerLayout) {
            drops = { geometry, layout: this.#options.headerLayout, boundaries: dropBoundaries(geometry, this.#options.headerLayout, gesture.unitFirst, gesture.unitCount) };
            this.#reorderDrops = drops;
        }
        const boundary = nearestBoundary(geometry, drops.boundaries, gesture.unitFirst, contentX, this.#scrollLeftPx);
        // With no reorder heard the header goes nowhere but the Group Panel, so no place is promised here.
        if (this.#options.onColumnOrderChanged === undefined) {
            this.#columnGesture = { ...gesture, reordering: true, boundary: undefined, place: undefined };
            return;
        }
        this.#columnGesture = { ...gesture, reordering: true, boundary, place: undefined };
        // Where the unit will land: it stops at the pinned boundary and at a group's edge rather than promising a
        // drop that would be refused (ADR-0011).
        this.#showGestureLine('ex-drop-indicator', boundaryLeftPx(geometry, boundary, gesture.unitFirst, this.#scrollLeftPx));
        this.#followColumnHandle(contentX);
    };

    // A dragged handle stands where the finger has taken it: on the guide, or under the finger along the header.
    #followColumnHandle(leftPx: number): void {
        const handle = this.#columnHandle;
        if (handle?.dragging !== true) return;
        handle.dragLeftPx = leftPx;
        this.#placeColumnHandle();
    }

    readonly #onColumnGestureEnd = (event: MouseEvent): void => {
        const gesture = this.#columnGesture;
        // Another button let go mid-drag ends nothing: the drag is the left button's.
        if (gesture === undefined || event.button !== 0) return;
        this.#endColumnGesture();
        this.#answered += 1;
        this.#invalidate();
        // A pointer's drag from a handle is followed by no click of its own: the next click is the user's.
        const pointer = this.#columnGesturePointer;
        if (gesture.kind === 'resize') {
            // The click that ends it is the gesture's tail, not a sort.
            if (!pointer) this.#gestureConsumedClick = true;
            const deltaPx = event.clientX - gesture.startClientX;
            const grabbed = this.#columnNamed(gesture.name);
            const heard = this.#options.onColumnWidthChanged;
            // A press that barely moved is a click, or half of a double click: it reports nothing, or it would turn
            // an Auto column Fixed behind the user's back (ADR-0016).
            if (Math.abs(deltaPx) <= dragThresholdPx || grabbed === undefined || heard === undefined) return;
            this.#reconcileSelection();
            // Every whole column takes the grabbed one's new width, the guide's, as in Excel, each bounded below
            // by its own MinWidth (FN-12c), and decided before the first is heard.
            const widthPx = Math.max(itemAt(this.#options.columns, grabbed).spec.minWidthPx, gesture.startWidthPx + deltaPx);
            const changes = columnsResizedWith(this.#held.selection.wholeColumns(this.#extent), grabbed).map(column => {
                const { column: { name }, spec } = itemAt(this.#options.columns, column);
                return { column: name, widthPx: Math.max(spec.minWidthPx, widthPx) };
            });
            for (const change of changes) heard(change);
            return;
        }
        if (gesture.place !== undefined && gesture.name !== undefined) {
            this.#gestureConsumedClick = true;
            const grouping = this.#options.grouping;
            if (grouping?.shown === true) this.#groupBy(groupedWith(grouping.by, gesture.name, gesture.place));
            return;
        }
        // A chip let go outside the panel stays in it: its button takes it out.
        if (gesture.kind === 'grouped') return;
        // A candidate that never crossed the threshold: the click that follows stays a sort.
        if (!gesture.reordering) return;
        if (!pointer) this.#gestureConsumedClick = true;
        const { boundary, unitFirst, unitCount, names } = gesture;
        const heard = this.#options.onColumnOrderChanged;
        // Dropped on its own edges, the unit stays where it was, and nothing is heard.
        if (boundary === undefined || heard === undefined || !this.#inOrder(names)
            || (boundary >= unitFirst && boundary <= unitFirst + unitCount)) return;
        heard(reorderColumns({ names, unitFirst, unitCount, insertAt: boundary }));
    };

    // ---- A row's height by its heading's lower edge (ADR-0871) --------------------------------------------

    // A press on the grip of a Row Heading begins a resize, as a header's does (ADR-0016): applied on release, and never
    // the heading's own press. Whether the press was a grip's.
    #beginRowResize(event: MouseEvent): boolean {
        const grip = event.target;
        if (!isA(grip, 'Element') || !this.#rowGrips.has(grip)) return false;
        this.#answered += 1;
        this.#invalidate();
        const pressed = this.#pressedRowOf(grip);
        const geometry = this.#geometry;
        if (pressed === undefined || geometry === undefined) return true;
        this.#endRowGesture();
        const heightPx = geometry.heightPxOf(pressed.index);
        this.#rowGesture = {
            row: pressed.index, startClientY: event.clientY, startHeightPx: heightPx, against: { version: pressed.sequence, source: pressed.source },
        };
        this.#rowGestureHeightPx = heightPx;
        this.#root.addEventListener('mousemove', this.#onRowGestureMove);
        this.#root.addEventListener('mouseup', this.#onRowGestureEnd);
        return true;
    }

    // Where a press on a Row Heading's grip is, as the Viewport reads one beside it: its row, in the first column on
    // screen, as a press on the heading itself. None where the press is not a grip's.
    #rowGripPoint(event: MouseEvent): { readonly at: CellPosition; readonly leftPx: number; readonly topPx: number } | undefined {
        const grip = event.target;
        const geometry = this.#geometry;
        if (!isA(grip, 'Element') || !this.#rowGrips.has(grip) || geometry === undefined) return undefined;
        const pressed = this.#pressedRowOf(grip);
        if (pressed === undefined) return undefined;
        const endPx = geometry.viewportTopPxOf(pressed.index, this.#scrollTopPx) + geometry.heightPxOf(pressed.index);
        return { at: cellPosition(pressed.index, this.#firstVisibleColumn), leftPx: event.offsetX, topPx: endPx - this.#options.metrics.resizeGripWidthPx + event.offsetY };
    }

    #endRowGesture(): void {
        this.#rowGesture = undefined;
        this.#rowGuide?.remove();
        this.#rowGuide = undefined;
        this.#root.removeEventListener('mousemove', this.#onRowGestureMove);
        this.#root.removeEventListener('mouseup', this.#onRowGestureEnd);
    }

    readonly #onRowGestureMove = (event: MouseEvent): void => {
        const gesture = this.#rowGesture;
        if (gesture === undefined) return;
        // Released outside the grid, nothing is applied.
        if ((event.buttons & 1) === 0) this.#endRowGesture();
        else this.#rowGestureHeightPx = draggedRowHeightPx(gesture, event.clientY);
        this.#invalidate();
    };

    readonly #onRowGestureEnd = (event: MouseEvent): void => {
        const gesture = this.#rowGesture;
        // Another button let go mid-drag ends nothing: the drag is the left button's.
        if (gesture === undefined || event.button !== 0) return;
        this.#answered += 1;
        this.#invalidate();
        this.#endRowGesture();
        // A press that barely moved is a click, or half of a double click (ADR-0016).
        if (Math.abs(event.clientY - gesture.startClientY) <= dragThresholdPx) return;
        this.#hearRowHeight(gesture.row, draggedRowHeightPx(gesture, event.clientY), gesture.against);
    };

    // A double click on a grip asks for the height the row needs (ADR-0871). Whether it was a grip's.
    #fitRowAt(event: MouseEvent): boolean {
        const grip = event.target;
        if (!isA(grip, 'Element') || !this.#rowGrips.has(grip)) return false;
        this.#answered += 1;
        this.#invalidate();
        const pressed = this.#pressedRowOf(grip);
        if (pressed !== undefined) this.#hearRowHeight(pressed.index, undefined, { version: pressed.sequence, source: pressed.source });
        return true;
    }

    // The line where the dragged row would end, across the grid's box: painted beside the scroller as a message is, so
    // it adds nothing to what scrolls, and placed in the pass, so it stays on its row as the rows scroll under it.
    #paintRowGuide(): void {
        const gesture = this.#rowGesture;
        if (gesture !== undefined && !this.#stillUnder(gesture.against)) this.#endRowGesture();
        const geometry = this.#geometry;
        const top = this.#rowGesture === undefined || geometry === undefined ? undefined
            : geometry.viewportTopPxOf(this.#rowGesture.row, this.#scrollTopPx) + this.#rowGestureHeightPx;
        if (top === undefined || geometry === undefined || top < 0 || top > geometry.viewportHeightPx) {
            this.#rowGuide?.remove();
            this.#rowGuide = undefined;
            return;
        }
        let guide = this.#rowGuide;
        if (guide === undefined) {
            guide = this.#root.ownerDocument.createElement('div');
            guide.className = 'ex-row-resize-guide';
            guide.setAttribute('aria-hidden', 'true');
            this.#scroller.after(guide);
            this.#rowGuide = guide;
        }
        writeAttribute(guide, 'style', this.#underBar(
            `top: ${ColumnGeometry.onDevicePixel(this.#bandHeightPx + top, this.#devicePixelRatio)}px; width: ${this.#visibleWidthPx}px`));
    }

    // Read through a getter: after #moveHeadingDrag, which may clear the press, the narrowing at the call
    // would still hold it set.
    get #pressPending(): boolean {
        return this.#headerPress !== undefined;
    }

    // The column a press or a click on the header names, or none: the corner where the Headings meet names
    // none, nor does the dead space past the last column, where columnAt would clamp for a drag, nor a Header
    // Group's rectangle, which is not the leaf under it (ADR-0032).
    #headerColumnAt(event: MouseEvent): number | undefined {
        const column = this.#columnUnderHeader(event);
        if (column === undefined) return undefined;
        const layout = this.#options.headerLayout;
        if (layout.tierCount > 0 && event.offsetY < this.#headerPx - (layout.leafTierSpanOf(column) * this.#options.metrics.headerHeightPx)) {
            return undefined;
        }
        return column;
    }

    // The column under a press on the header, whatever tier it is in: none in the corner where the Headings
    // meet, or past the last column, where columnAt would clamp for a drag.
    #columnUnderHeader(event: MouseEvent): number | undefined {
        const geometry = this.#styles.geometry;
        const x = event.offsetX;
        if (!Number.isFinite(x) || !Number.isFinite(event.offsetY) || geometry.isInLead(x, this.#scrollLeftPx)
            || x < 0 || x >= geometry.totalWidthPx) return undefined;
        return geometry.columnAt(x, this.#scrollLeftPx);
    }

    // The row the Focus lands on when a Column Heading is pressed: the first on screen, so the Viewport
    // does not move for a press on the header (KB-9).
    get #firstVisibleRow(): number {
        return this.#visible?.start ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- KB-9: with no row painted the Focus goes on the first row, as the C# core puts it
    }

    #selectAllFromCorner(): void {
        const extent = this.#extent;
        if (extent.rowCount <= 0 || extent.columnCount <= 0) return;
        let all = this.#held.selection.selectAll(extent, this.#selectAllContext(extent));
        const [whole] = all.ranges;
        const topLeft = this.#firstVisibleCell();
        if (whole !== undefined && topLeft !== undefined && rangeContains(whole, topLeft)) all = all.place(whole, topLeft, extent);
        this.#apply(all);
    }

    // Whether a pointer on the rows is over the Row Headings, which name no column (ADR-0050, item 1).
    #inRowHeadings(event: MouseEvent): boolean {
        return this.#rowHeadingStyle !== undefined && this.#styles.geometry.isInLead(event.offsetX, this.#scrollLeftPx);
    }

    // A press on a Row Heading (ADR-0050, item 1): the whole row, with Shift whole rows from the Focus's, with Ctrl
    // the row added or taken out, and then a Heading drag whose moves extend by row; a cell drag's would extend by
    // cell and collapse the whole rows. The band stands outside the column index space, so the Focus lands in the
    // first column on screen, where the Viewport already is. An open edit commits first (ED-26), and one the edit
    // holds selects nothing (ADR-0034).
    #pressRowHeading(event: MouseEvent, row: number): void {
        this.#answered += 1;
        this.#invalidate();
        if (!this.#commitEdit()) {
            event.preventDefault();
            return;
        }
        this.#forgetHeadingDrag();
        this.#tabReleased = false;
        const y = this.#viewportYOf(event);
        if (y === undefined) return;
        this.#headingPress = { x: event.offsetX - this.#scrollLeftPx, y, clientX: event.clientX, clientY: event.clientY };
        this.#setDragging(true);
        this.#beginRowHeadingDrag(row, event.shiftKey, this.#toggles(event));
    }

    // The column the Focus lands in when a Row Heading is pressed: the first on screen, so the Viewport does not
    // move for a press on the band (KB-9).
    get #firstVisibleColumn(): number {
        return this.#firstVisibleCell()?.column ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- KB-9: with no row painted the Focus goes on the first column, as the C# core puts it
    }

    // What a press on a Row Heading selects, as #beginHeadingDrag does for a column (ADR-0050, item 1; ADR-0052).
    #beginRowHeadingDrag(row: number, extendsSelection: boolean, toggles: boolean): void {
        const extent = this.#extent;
        if (extent.rowCount <= 0 || extent.columnCount <= 0) {
            this.#setDragging(false);
            return;
        }
        const current = this.#held.selection;
        const first = this.#firstVisibleColumn;
        if (toggles && current.coversRow(row, extent)) {
            this.#apply(current.toggleRow(row, extent, first));
            this.#setDragging(false);
            return;
        }
        this.#apply(extendsSelection ? current.extendToRow(row, extent, first)
            : toggles ? current.toggleRow(row, extent, first)
                : current.selectRow(row, extent, first));
        this.#headerPress = undefined;
        this.#headingAxis = 'rows';
        this.#headingDrag = true;
    }

    // What a press on a Column Heading selects (ADR-0050, item 1; ADR-0052): the whole column, or with
    // Shift whole columns from the Focus's to this one, and then the drag. With Ctrl the column is added as
    // a new range; or, wholly selected, taken out, and no drag begins.
    #beginHeadingDrag(column: number, extendsSelection: boolean, toggles: boolean): void {
        const extent = this.#extent;
        if (extent.rowCount <= 0 || extent.columnCount <= 0) {
            this.#setDragging(false);
            return;
        }
        const current = this.#held.selection;
        const first = this.#firstVisibleRow;
        if (toggles && current.coversColumn(column, extent)) {
            this.#apply(current.toggleColumn(column, extent, first));
            this.#setDragging(false);
            return;
        }
        this.#apply(extendsSelection ? current.extendToColumn(column, extent, first)
            : toggles ? current.toggleColumn(column, extent, first)
                : current.selectColumn(column, extent, first));
        this.#headerPress = undefined;
        this.#headingAxis = 'columns';
        this.#headingDrag = true;
    }

    // The pointer moved during a Heading gesture, over the header or the cells: the Extent goes to its
    // column, whatever row it is over. A press becomes a drag when the pointer reaches another column, and
    // from then on never sorts, even released back over the column it started on (ADR-0012). Every event is
    // placed by its client delta from the press, whatever element it fired on: nothing is measured
    // (ADR-0021).
    #moveHeadingDrag(event: MouseEvent): void {
        const press = this.#headingPress;
        const x = press.x + (event.clientX - press.clientX);
        const y = press.y + (event.clientY - press.clientY);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        // Along the Row Headings only the pointer's row counts, whatever column it is over (ADR-0050, item 1).
        if (this.#headingAxis === 'rows') {
            const geometry = this.#geometry;
            const row = geometry?.rowAt(geometry.contentOffsetAt(this.#scrollTopPx) + y);
            if (row === undefined) return;
            if (this.#apply(this.#held.selection.extendToRow(row, this.#extent, this.#firstVisibleColumn))) this.#invalidate();
            this.#updateEdgeBand(x, y);
            return;
        }
        const column = this.#styles.geometry.columnAt(x + this.#scrollLeftPx, this.#scrollLeftPx);
        if (column === undefined) return;
        const pending = this.#headerPress;
        if (pending !== undefined) {
            if (column === pending.column) return;
            this.#gestureConsumedClick = true;
            this.#beginHeadingDrag(pending.column, pending.extends, pending.toggles);
            this.#invalidate();
            if (!this.#headingDrag) return;
        }
        if (this.#apply(this.#held.selection.extendToColumn(column, this.#extent, this.#firstVisibleRow))) this.#invalidate();
        this.#updateEdgeBand(x, y);
    }

    // ---- The edge band (ADR-0008) -------------------------------------------------------------------------

    // Where a pointer on the Viewport stands in its readable box, down from the top of the rows, or none
    // with no rows painted to read it against.
    #viewportYOf(event: MouseEvent): number | undefined {
        const geometry = this.#geometry;
        const visible = this.#visible;
        const point = this.#pointOf(event);
        return geometry === undefined || visible === undefined || point === undefined
            ? undefined
            : point.y + geometry.offsetPxOf(visible.start) - geometry.contentOffsetAt(this.#scrollTopPx);
    }

    // The edge bands for a pointer at (x, y) in the Viewport's readable box. Sideways the unit is a row
    // height a rate step: columns are of unequal width, and the band has no column unit. A Heading drag
    // scrolls along its Heading's axis only (ADR-0050, item 1).
    #updateEdgeBand(viewportX: number, viewportY: number): void {
        const geometry = this.#geometry;
        if (geometry === undefined || this.#visible === undefined) return;
        const columnsOnly = this.#headingDrag && this.#headingAxis === 'columns';
        const rowsOnly = this.#headingDrag && this.#headingAxis === 'rows';
        const rows = columnsOnly ? 0 : edgeBandRowsPerTick(viewportY, geometry.viewportHeightPx, geometry.rowsPerViewport);
        const stepXPx = rowsOnly ? 0 : edgeBandRowsPerTick(viewportX, this.#visibleWidthPx, Number.MAX_SAFE_INTEGER) * this.#options.metrics.rowHeightPx;
        if (rows === 0 && stepXPx === 0) {
            this.#stopEdgeTimer();
            return;
        }
        this.#edge = { x: viewportX, y: viewportY, rows, stepXPx };
        this.#cancelEdgeTick ??= this.#reports.clock.setTimer(this.#onEdgeTick, edgeScrollTickMs);
    }

    #stopEdgeTimer(): void {
        this.#cancelEdgeTick?.();
        this.#cancelEdgeTick = undefined;
        this.#edge = undefined;
    }

    // A tick: the model moves a step first, so the ticks compound deterministically, and the pass writes
    // the offset with the rows it paints there. The pointer has not moved; the cell under it has, and the
    // Extent follows it. The rate stays under the fling threshold, so the rows never turn to Placeholders.
    readonly #onEdgeTick = (): void => {
        this.#cancelEdgeTick = undefined;
        const edge = this.#edge;
        if (this.#destroyed || !this.#dragging || edge === undefined || this.#geometry === undefined) return;
        this.#cancelEdgeTick = this.#reports.clock.setTimer(this.#onEdgeTick, edgeScrollTickMs);
        // No rows to step is no vertical move at all: through a compressed mapping a step of nothing could
        // come back an ulp away, and the rows would drift under a Heading drag (ADR-0053).
        const top = edge.rows === 0 ? this.#scrollTopPx
            : this.#geometry.scrollTopStepped(this.#scrollTopPx, edge.rows * this.#options.metrics.rowHeightPx);
        const left = Math.min(Math.max(this.#scrollLeftPx + edge.stepXPx, 0), this.#styles.geometry.maxScrollLeftPx);
        const moved = top !== this.#scrollTopPx || left !== this.#scrollLeftPx;
        if (moved) {
            this.#scrollTopPx = top;
            this.#scrollLeftPx = left;
            this.#scrollOwed = true;
            this.#resolve();
        }
        const geometry = this.#geometry;
        const row = geometry.rowAtReadable(edge.y, top, this.#draggedFrom);
        const column = this.#styles.geometry.columnAt(edge.x + left, left);
        let changed = false;
        if (row !== undefined && column !== undefined) {
            const extent = this.#extent;
            const current = this.#held.selection;
            changed = this.#gripDrag !== undefined ? this.#moveGripDrag(cellPosition(row, column))
                : this.#handleDrag !== undefined ? this.#moveHandlePointer(cellPosition(row, column))
                : this.#selectionDrag !== undefined ? this.#moveSelectionHandle(cellPosition(row, column))
                : this.#apply(!this.#headingDrag ? current.extendTo(cellPosition(row, column), extent)
                    : this.#headingAxis === 'rows' ? current.extendToRow(row, extent, this.#firstVisibleColumn)
                        : current.extendToColumn(column, extent, this.#firstVisibleRow));
        }
        if (moved || changed) this.#invalidate();
    };

    // The cell under a pointer on the Viewport, by arithmetic on its offsets (ADR-0012): rows counted from
    // the row painted first, columns from the content's left edge.
    #cellUnder(event: MouseEvent): CellPosition | undefined {
        const point = this.#pointOf(event);
        return point === undefined ? undefined : this.#cellAt(point.x, point.y);
    }

    // Where a pointer event is, in offsets into the Viewport. A press on the scroll content itself is one the browser
    // aimed before the grid had painted at a scroll it had not reported yet: #onRootPress reads that scroll first, and
    // the press is then read where it was made, from the content's own offsets, the scroll offset and the header band,
    // as the Viewport's offsets would read it (ADR-0012, 2026-10-29 and 2026-12-14). Its place in the content is the
    // browser's fact, not a measurement. Outside the readable box there is no cell to read.
    #pointOf(event: MouseEvent): { readonly x: number; readonly y: number } | undefined {
        if (event.target !== this.#spacer) return { x: event.offsetX, y: event.offsetY };
        const geometry = this.#geometry;
        const visible = this.#visible;
        if (geometry === undefined || visible === undefined) return undefined;
        const readable = event.offsetY - this.#scrollTopPx - this.#bandHeightPx;
        if (readable < 0 || readable >= geometry.viewportHeightPx) return undefined;
        return { x: event.offsetX, y: readable - geometry.offsetPxOf(visible.start) + geometry.contentOffsetAt(this.#scrollTopPx) };
    }

    // The row a drag under way began on, which alone it reads among the group rows held (ADR-0711); none while no drag
    // is, when a held row's pixels are its own.
    get #draggedFrom(): number | undefined {
        if (!this.#dragging) return undefined;
        return this.#held.selection.focus?.row ?? -1; // oxlint-disable-line ex-grid/no-stand-in-default -- a drag with no Focus began on no row, and no row is held at -1
    }

    // The cell at a pair of offsets into the Viewport, whose top edge is the first painted row's.
    #cellAt(x: number, y: number): CellPosition | undefined {
        const geometry = this.#geometry;
        const visible = this.#visible;
        if (geometry === undefined || visible === undefined) return undefined;
        // Read in the readable area, where a band's pixels are its Pinned Row's (ADR-0600).
        const row = geometry.rowAtReadable(y + geometry.offsetPxOf(visible.start) - geometry.contentOffsetAt(this.#scrollTopPx), this.#scrollTopPx,
            this.#draggedFrom);
        const column = this.#styles.geometry.columnAt(x, this.#scrollLeftPx);
        return row === undefined || column === undefined ? undefined : cellPosition(row, column);
    }

    #cellId(position: CellPosition): string {
        return `${this.#ids}r${position.row}c${position.column}`;
    }

    // Whether a cell is in the DOM now: its row painted with its data, and its column pinned or in the
    // horizontal slice, never mid-fling, when the scrollable cells are skipped (ADR-0004, ADR-0033).
    // Whether a row is among those painted now, its data in hand: the first half of #cellIsPainted.
    #rowIsPainted(row: number): boolean {
        // A Pinned Row is painted in its band whenever it is in hand (ADR-0600).
        if (this.#bandOf(row) !== undefined) return this.#rowAt(row) !== undefined;
        const visible = this.#visible;
        if (visible === undefined || row < visible.start || row >= visible.start + visible.count) return false;
        const slice = row - this.#state.windowStart;
        return slice >= 0 && slice < this.#state.window.length;
    }

    #cellIsPainted(position: CellPosition): boolean {
        if (!this.#rowIsPainted(position.row)) return false;
        if (this.#styles.geometry.isHeld(position.column)) return true;
        const columns = this.#scrollable;
        return !this.#placeholderMode && columns !== undefined
            && position.column >= columns.start && position.column < columns.start + columns.count;
    }

    // The painted cell that stands for the Focus to assistive technology: its own, or, on a Merged Cell whose first cell is
    // scrolled away, the first of its cells on screen (ADR-0877 section 5). Undefined where none of it is painted.
    #cellNaming(focus: CellPosition): CellPosition | undefined {
        if (this.#cellIsPainted(focus)) return focus;
        const span = this.#spanOf(focus);
        if (span.rowCount === 1 && span.columnCount === 1) return undefined;
        const { topRow, leftColumn } = span;
        const rows = this.#visible === undefined ? [topRow] : [topRow, Math.min(Math.max(topRow, this.#visible.start), bottomRow(span)), bottomRow(span)];
        const columns = this.#scrollable === undefined ? [leftColumn] : [leftColumn, Math.min(Math.max(leftColumn, this.#scrollable.start), rightColumn(span))];
        for (const row of rows) for (const column of columns) if (this.#cellIsPainted(cellPosition(row, column))) return cellPosition(row, column);
        return undefined;
    }

    // The next pass brings a cell into view, in place of what it was to bring there before (ADR-0012); `toEdit` where the
    // cell is shown to be edited (ADR-0877).
    #reveal(target: CellPosition, toEdit = false): void {
        this.#revealOwed = { target, extending: undefined, rowStart: false, stepRows: 0, ...(toEdit ? { toEdit } : {}) };
    }

    // The next pass brings a run of columns into view across only, the rows left where they are.
    #revealColumns(first: number, last: number): void {
        this.#revealOwed = { first, last };
    }

    // A cell the Focus stands on is brought into view, and the page follows it (ADR-0204).
    #revealAndFollow(focus: CellPosition, toEdit = false): void {
        this.#reveal(focus, toEdit);
        this.#followArmed = { focus, target: focus };
    }

    // Moves the model to where a key's reveal is going, and resolves the slice there, so the pass paints
    // the rows at the offset it then writes (ADR-0012, 2026-09-29). Whether there is an offset to write.
    #stageReveal(): boolean {
        // A box too small for a row has no offset to reveal at: the reveal stays owed for the pass that has one,
        // so a key that moved the Focus meanwhile brings it into view once the box grows back (ADR-0040).
        if (this.#geometry === undefined) return false;
        const reveal = this.#revealOwed;
        this.#revealOwed = undefined;
        if (reveal === undefined) return false;
        const columns = this.#styles.geometry;
        if ('first' in reveal) {
            // Its last column, then its first, so a run wider than the Viewport shows its start. A pinned column is in
            // view already.
            let left = this.#scrollLeftPx;
            if (reveal.last < columns.count) left = columns.scrollLeftToReveal(reveal.last, left);
            if (reveal.first < columns.count) left = columns.scrollLeftToReveal(reveal.first, left);
            return this.#revealAt(this.#scrollTopPx, left);
        }
        const { target } = reveal;
        if (target.row >= this.#totalRows || target.column >= columns.count) return false;
        // While extending, an axis the range spans end to end is not scrolled for (ADR-0052, 2026-09-29).
        const range = reveal.extending;
        const extent = this.#extent;
        const keepsRows = range !== undefined && spansEveryRow(range, extent);
        // The keyboard crosses pages; dragging does not (ADR-0015): a cell carried past the page's edge turns the
        // page, and the reveal then places it in the new one. A page turn is the pager's scroll, so an extension the
        // view does not scroll down for turns none.
        const size = this.#options.pageSize;
        if (size !== undefined && !keepsRows) this.#turnPageTo(Math.floor(target.row / size));
        const geometry = defined(this.#geometry, 'the geometry a page turn resolves');
        let top = this.#scrollTopPx;
        if (keepsRows) {
            const follow = this.#followArmed;
            if (follow !== undefined) this.#followArmed = { ...follow, rowsKept: true };
        } else {
            // PageUp and PageDown scroll by the rows the Focus moved, through the mapping, so a compressed grid
            // moves by rows (ADR-0053); the reveal still runs over the stepped offset.
            const stepped = reveal.stepRows === 0
                ? this.#scrollTopPx
                : geometry.scrollTopStepped(this.#scrollTopPx, geometry.rows.spanPx(target.row - reveal.stepRows, target.row));
            top = this.#scrollTopShowing(reveal, geometry, stepped);
            // A key to the result's first or last row takes the scrolling rows to their start or end with it, where
            // the row it reached is a Pinned Row the reveal does not move for (ADR-0600, section 4).
            if (geometry.isPinnedRow(target.row) && reveal.resultEdge === 'start') top = 0;
            if (geometry.isPinnedRow(target.row) && reveal.resultEdge === 'end') top = geometry.maxScrollTopPx;
        }
        // "Go to the beginning" is not "make this cell visible": with Pinned Columns the two come apart.
        let left = reveal.rowStart ? 0 : this.#scrollLeftShowing(reveal, columns);
        if (range !== undefined && spansEveryColumn(range, extent) && !reveal.rowStart) left = this.#scrollLeftPx;
        return this.#revealAt(top, left);
    }

    // The offsets that show a reveal's cell. A Merged Cell is shown whole where there is room (ADR-0877 section 3). One there is no room
    // for is left where it is while a row, or a column's start, of it shows, and is otherwise shown from the cell a key came to it by;
    // to be edited it is shown from its start, where its text is written.
    #scrollTopShowing(reveal: KeyReveal, geometry: ViewportGeometry, from: number): number {
        const { row } = reveal.target;
        const span = this.#revealedSpan(reveal);
        if (span === undefined || span.rowCount === 1 || geometry.isPinnedRow(row)) return geometry.scrollTopToReveal(row, from);
        const roomPx = geometry.viewportHeightPx - geometry.leadingBandPx - geometry.trailingBandPx;
        const heightPx = geometry.rows.throughPx(span.topRow, bottomRow(span));
        if (heightPx <= roomPx) return geometry.scrollTopToReveal(span.topRow, geometry.scrollTopToReveal(bottomRow(span), from));
        if (reveal.toEdit !== true) {
            const shownPx = geometry.contentOffsetAt(from) + geometry.leadingBandPx;
            const topPx = geometry.offsetPxOf(span.topRow);
            const seenPx = Math.min(topPx + heightPx, shownPx + roomPx) - Math.max(topPx, shownPx);
            if (seenPx >= this.#options.metrics.rowHeightPx) return from;
        }
        return geometry.scrollTopToReveal(reveal.toEdit === true ? span.topRow : row, from);
    }

    #scrollLeftShowing(reveal: KeyReveal, columns: ColumnGeometry): number {
        const from = this.#scrollLeftPx;
        const { column } = reveal.target;
        const span = this.#revealedSpan(reveal);
        if (span === undefined || span.columnCount === 1) return columns.scrollLeftToReveal(column, from);
        // Its part in the Pinned Columns is always shown. The editor lies over all of it, so to edit the rest is brought beside.
        if (span.leftColumn < columns.pinnedCount) {
            return columns.scrollLeftToReveal(reveal.toEdit === true && rightColumn(span) >= columns.pinnedCount ? columns.pinnedCount : column, from);
        }
        const roomPx = columns.viewportWidthPx - columns.pinnedWidthPx;
        const leftPx = columns.offsetPxOf(span.leftColumn);
        const rightPx = columns.offsetPxOf(rightColumn(span) + 1);
        if (rightPx - leftPx <= roomPx) return columns.scrollLeftToReveal(span.leftColumn, columns.scrollLeftToReveal(rightColumn(span), from));
        if (reveal.toEdit !== true) {
            const shownPx = from + columns.pinnedWidthPx;
            if (Math.min(rightPx, shownPx + roomPx) - Math.max(leftPx, shownPx) >= this.#options.metrics.rowHeightPx) return from;
        }
        return columns.scrollLeftToReveal(reveal.toEdit === true ? span.leftColumn : column, from);
    }

    // The Merged Cell a reveal is of, or none where its cell is one, where a range is being extended, whose end is followed, and
    // under a pager, whose pages show their rows alone (ADR-0015).
    #revealedSpan({ target, extending }: KeyReveal): SelectionRange | undefined {
        return extending !== undefined || this.#options.pageSize !== undefined ? undefined : this.#state.mergedCells?.at(target);
    }

    // Moves the offsets a reveal asked for, whether it moved anything.
    #revealAt(top: number, left: number): boolean {
        if (top === this.#scrollTopPx && left === this.#scrollLeftPx) return false;
        // A reveal that moves the rows under a still pointer takes the band, as a scroll does; this pass paints
        // it gone.
        if (top !== this.#scrollTopPx) this.#hoverRow = undefined;
        this.#scrollTopPx = top;
        this.#scrollLeftPx = left;
        this.#revealToken += 1;
        this.#repaint?.cancel();
        this.#repaint = undefined;
        this.#resolve();
        return true;
    }

    // A reveal's repaint (ADR-0012, 2026-10-08): under Citrix with hardware acceleration off, a far reveal
    // left the Viewport white until the offset moved once more. So the offset moves a pixel in the frame
    // after the reveal's and back in the frame after that. The grid hears nothing of it (#onScroll), and a
    // scroll the user makes in between stands: the move back is not made, and the offset is read again. The
    // move back writes the value the reveal wrote, on the moved axis only.
    #repaintAfterReveal(writtenTop: number, writtenLeft: number): void {
        const scroller = this.#scroller;
        const current: Repaint = { top: scroller.scrollTop, left: scroller.scrollLeft, cancel: () => { /* no frame asked yet */ } };
        this.#repaint = current;
        current.cancel = this.#reports.nextFrame(this.#root, () => {
            if (this.#repaint !== current) return;
            if (scroller.scrollTop !== current.top || scroller.scrollLeft !== current.left) {
                this.#yieldRepaint();
                return;
            }
            // Away from the edge the offset stands at, so the move is never clamped to nothing; across, where
            // the rows cannot scroll at all.
            scroller.scrollTop = current.top + (current.top > 0 ? -1 : 1);
            const across = scroller.scrollTop === current.top;
            if (across) scroller.scrollLeft = current.left + (current.left > 0 ? -1 : 1);
            const moved = { top: scroller.scrollTop, left: scroller.scrollLeft };
            if (moved.top === current.top && moved.left === current.left) {
                this.#endRepaint();
                return;
            }
            current.cancel = this.#reports.nextFrame(this.#root, () => {
                if (this.#repaint !== current) return;
                if (scroller.scrollTop !== moved.top || scroller.scrollLeft !== moved.left) {
                    this.#yieldRepaint();
                    return;
                }
                if (across) scroller.scrollLeft = writtenLeft;
                else scroller.scrollTop = writtenTop;
                this.#endRepaint();
            });
        });
    }

    // The offset is read once more: a write the browser clamped stands where it landed, not where it was
    // asked to.
    #endRepaint(): void {
        this.#repaint = undefined;
        this.#onScroll();
        this.#lookSettled();
    }

    // The user scrolled during the repaint: their offset stands, and is read.
    #yieldRepaint(): void {
        this.#repaint = undefined;
        this.#onScroll();
        this.#lookSettled();
    }

    // Numbers a page follow once the cell it brings in is painted (ADR-0204), and asks the browser after
    // the frame that paints it, and after a reveal's repaint. One whose Focus has moved on is dropped.
    #stageFollow(): void {
        const follow = this.#followArmed;
        if (follow === undefined) return;
        const focus = this.#held.selection.focus;
        if (focus === undefined || !sameCell(focus, follow.focus)) {
            this.#followArmed = undefined;
            return;
        }
        if (!this.#cellIsPainted(follow.target)) {
            // A target whose row is painted and whose column is not is one no later pass will paint on its own: the
            // reveal moved the axis the Selection grew on and left the other where the user had it, so the Extent of
            // whole rows is the last column, off to the right for ever (ADR-0052). Rows still on their way are the
            // other case, and that follow stays armed for the pass that paints them. Whole columns are the same on the
            // other axis: the reveal left the rows where the user had them, so the Extent, the last row, is one no
            // later pass reaches either. Dropped rather than kept, or the Settled Mark would never come back
            // (ADR-0220).
            if (follow.rowsKept === true || this.#rowIsPainted(follow.target.row)) this.#followArmed = undefined;
            return;
        }
        this.#followArmed = undefined;
        this.#followToken += 1;
        this.#cancelFollow?.();
        const afterPaint = (): void => {
            let cancelTimer: (() => void) | undefined;
            const cancelFrame = this.#reports.nextFrame(this.#root, () => {
                cancelTimer = this.#reports.clock.setTimer(() => {
                    if (this.#repaint !== undefined) {
                        afterPaint();
                        return;
                    }
                    this.#cancelFollow = undefined;
                    this.#follow(follow);
                    this.#lookSettled();
                }, 0);
            });
            this.#cancelFollow = () => {
                cancelFrame();
                cancelTimer?.();
            };
        };
        afterPaint();
    }

    // The browser places, the grid does not measure (ADR-0204): the page moves the cell into the window at
    // the nearest edge, only while the keyboard is still this grid's and the Focus is the one the follow
    // was taken for. The grid's own scroller is the grid's, and is put back if the browser moved it.
    #follow(follow: Follow): void {
        const focus = this.#held.selection.focus;
        if (this.#destroyed || focus === undefined || !sameCell(focus, follow.focus) || !this.#keyboardHere()) return;
        const element = this.#root.querySelector(`#${CSS.escape(this.#cellId(follow.target))}`);
        if (element === null) return;
        const scroller = this.#scroller;
        const top = scroller.scrollTop;
        const left = scroller.scrollLeft;
        element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (scroller.scrollTop !== top) scroller.scrollTop = top;
        if (scroller.scrollLeft !== left) scroller.scrollLeft = left;
    }

    // A Chrome slot's control takes the keyboard (ADR-0204, ADR-0390). A focus the grid owes, the one a menu's
    // opening asked for, is taken wherever DOM focus stands, as the built-in menu takes it: a press on a ▾ never moves
    // the keyboard itself (ADR-0039). Any other only while the keyboard is still this grid's, so a grid or a field
    // of the page's the user has moved to keeps it.
    #takeChromeFocus(control: HTMLElement, preventScroll: boolean, owed: boolean): void {
        if (!control.isConnected) return;
        // A focus the grid asked for is the grid's to give wherever its contents stand, a Wrapper's popover outside the
        // root included; but not once the user took the keyboard to another grid meanwhile (ADR-0204, SRV-5).
        if (owed ? this.#keyboardInAnotherGrid() : !this.#keyboardHere()) return;
        keyboardTargetIn(control, 'takeFocus').target.focus({ preventScroll });
    }

    // DOM focus in a grid that is not this one: another on the page, or one nested in this root.
    #keyboardInAnotherGrid(): boolean {
        const grid = this.#root.ownerDocument.activeElement?.closest('.ex-grid');
        return grid !== null && grid !== undefined && grid !== this.#root;
    }

    // DOM focus inside this root and not in a grid nested in it, or on nothing; or, while the keyboard is
    // moving, where it is going.
    #keyboardHere(toward?: Element): boolean {
        const active = toward ?? this.#root.ownerDocument.activeElement;
        const doc = this.#root.ownerDocument;
        return active === null || active === doc.body || active === doc.documentElement
            || (this.#root.contains(active) && active.closest('.ex-grid') === this.#root);
    }

    // The colours of the References in the open edit's text (ADR-0057), asked of the Consumer only when the text or
    // the function changed since it was last asked; none while no edit is open.
    #colouring(): ReferenceColouring {
        return this.#referenceOutlines.colouring(this.#edit === undefined ? undefined : this.#editorText(this.#edit), this.#options.referenceOutlines.referencesIn);
    }

    // The References asked again of the editor's text as it now stands, where it changed (ADR-0057): an answer refused
    // is refused here, in the input that changed it, and never in a pass. A pass is owed only when what the layers
    // paint or the keys told changed, so typing text that is no Formula paints nothing.
    #askReferences(): void {
        if (this.#options.referenceOutlines.referencesIn === undefined) return;
        const was = this.#referenceOutlines.asked;
        try {
            this.#colouring();
        } finally {
            // A refused answer is held as none: the outlines of the text before it go too.
            if (!ReferenceOutlines.same(was, this.#referenceOutlines.asked)) this.#invalidate();
        }
    }

    // Point's outline (ADR-0051, ADR-0057): dashes in the Focus outline's colour. Where the text names the range it
    // points at, that range has its Reference Outline, and the dashes lie just inside its line; where it does not, or
    // where no References function is given, the dashes are Point's own look.
    #pointPaint(pointer: Selection | undefined, colouring: ReferenceColouring): PointPaint | undefined {
        const range = pointer?.ranges[0];
        if (range === undefined) return undefined;
        return { range, className: colouring.colourOf(range) === undefined ? 'ex-point' : 'ex-point ex-point-on-reference' };
    }

    // The selection layers' rectangles over the painted rows, written only when they changed. The layers
    // the Viewport holds first, in order.
    #paintLayers(): readonly HTMLElement[] {
        const visible = this.#visible;
        const geometry = this.#geometry;
        // What lies above the layer at its edges (ADR-0008, 2026-10-01): the first row whose top edge is below
        // the readable area's top, and the offset that takes a column under the pinned block. Under a band of Pinned
        // Rows the edge is the band's (ADR-0600).
        const firstOpenRow = visible === undefined || geometry === undefined ? -1 : this.#firstOpenRow(visible, geometry);
        // The fill handle, and where the readable area it is held at the edge of begins (ADR-0050, item 5).
        const handle = this.#fillHandle();
        const readable = (handle === undefined && this.#selectionHandle() === undefined) || visible === undefined || geometry === undefined
            ? undefined : this.#readableEdge(visible, geometry);
        // Under a band the header's Heading Mark lies a band away, so it replaces no side here (ADR-0008, D2).
        const underHeader = geometry === undefined || (geometry.leadingBandPx === 0 && this.#heldRows.length === 0);
        const inputs = this.#layerInputsNow(visible, firstOpenRow, underHeader, handle, readable);
        const was = this.#layerInputs;
        // A pass that moved none of them, every scroll frame along an axis the layers ignore, writes nothing.
        if (was === undefined || Object.entries(inputs).some(([name, value]) => was[name] !== value)) {
            this.#layerInputs = inputs;
            const pieces = visible === undefined || geometry === undefined
                ? { shade: undefined, pinned: [], scrollable: [] }
                : this.#selectionPieces(visible, firstOpenRow, underHeader, handle, readable);
            const signature = JSON.stringify(pieces);
            if (signature !== this.#paintedLayers) {
                this.#paintedLayers = signature;
                this.#fillLayers(pieces, this.#shadeLayer, this.#pinnedLayer, this.#selectionLayer);
                this.#shadeHolds = pieces.shade !== undefined;
            }
        }
        this.#noteBesideFocus(this.#pinnedLayer, this.#selectionLayer);
        return this.#shadeHolds ? [this.#shadeLayer, this.#pinnedLayer, this.#selectionLayer] : [this.#pinnedLayer, this.#selectionLayer];
    }

    // The first row among the scrolling ones whose top edge nothing covers (ADR-0008, 2026-10-01): below the
    // readable area's top, or with a band of leading Pinned Rows below the band, whose edge covers a top side as the
    // header's does (ADR-0600).
    #firstOpenRow(visible: RowRange, geometry: ViewportGeometry): number {
        const band = geometry.leadingBandPx + geometry.heldGroupRowsPx(this.#heldRows);
        if (band > 0) {
            const under = geometry.rowAtReadable(band, this.#scrollTopPx);
            return under === undefined ? visible.start : under + 1;
        }
        return geometry.scrolledTopPxOf(visible.start, this.#scrollTopPx) > 0.01 ? visible.start : visible.start + 1;
    }

    // What the selection layers are painted from, each held, so a pass that moved none of them writes nothing.
    #layerInputsNow(visible: RowRange | undefined, firstOpenRow: number, underHeader: boolean, handle: FillHandleAt | undefined,
        readable: ReadableEdge | undefined): Readonly<Record<string, unknown>> {
        const button = this.#buttonBesideFocus();
        return {
            selection: this.#held.selection, merged: this.#state.mergedCells, copied: this.#copied, start: visible?.start, count: visible?.count, styles: this.#styles,
            rowHeightPx: this.#options.metrics.rowHeightPx, rowHeights: this.#rowHeightsNow(), panelHeights: this.#rowPanelHeightsNow(), scrollLeftPx: this.#scrollLeftPx, firstOpenRow, underHeader,
            handleRange: handle?.range, handleCorner: handle?.corner, handleSizePx: this.#options.metrics.fillHandleSizePx,
            readableTopPx: readable?.topPx, readableLeftPx: readable?.leftPx, fillOutline: this.#handleOutline ?? this.#touchFill?.outline,
            // The Selection Handle's presentation, and an edit that takes it away (ADR-0700).
            touchHandles: this.#touchHandles, editing: this.#edit !== undefined, touchFill: this.#touchFill !== undefined,
            // A row the source has since taken away has no band; the next movement finds the row there now.
            hoverRow: this.#hoverRow !== undefined && this.#hoverRow < this.#totalRows ? this.#hoverRow : undefined,
            focusRow: this.#options.highlightFocusRow,
            focusColumn: this.#options.highlightFocusColumn,
            // Each held, so a pass that changed neither text nor columns finds them the same.
            colouring: this.#colouring(), extentRows: this.#totalRows, extentColumns: this.#options.columns.length,
            pointer: this.#edit === undefined ? undefined : this.#pointer,
            outlinedColumns: this.#referenceOutlines.columns(this.#outlinedColumnsBoth(), this.#columnNames, this.#totalRows),
            pointDashes: this.#pointDashesRange(),
            // The grips (ADR-0480): drawn while a Reference can be dragged, held at the edges of what covers them.
            grips: this.#gripsShown(), pinnedWidthPx: this.#styles.geometry.pinnedWidthPx, leadWidthPx: this.#styles.geometry.leadWidthPx,
            // The Cell Button beside the Focus (ADR-0774): the row and what it declares; the Focus is the Selection's.
            buttonRow: button?.row, buttonLabel: button?.declared.label, buttonFiltered: button?.declared.filtered, buttonSorted: button?.declared.sorted,
            buttonSizePx: this.#options.metrics.menuButtonWidthPx,
        };
    }

    // The rectangles the selection layers hold over the rows `painted`: the scrolling rows, or a band's (ADR-0600).
    // `underHeader` is whether the rows begin at the header, whose Heading Mark then replaces a covered top side.
    #selectionPieces(painted: RowRange, firstOpenRow: number, underHeader: boolean, handle: FillHandleAt | undefined,
        readable: ReadableEdge | undefined): SelectionLayers {
        const extentRows = this.#totalRows;
        const extentColumns = this.#options.columns.length;
        const colouring = this.#colouring();
        const hoverRow = this.#hoverRow !== undefined && this.#hoverRow < extentRows ? this.#hoverRow : undefined;
        const copied = this.#copied;
        return selectionLayers(this.#held.selection, copied === undefined ? [] : copied.rectangles, this.#styles.geometry, this.#placement, painted,
            { firstOpenRow, scrollLeftPx: this.#scrollLeftPx, hasHeader: underHeader },
            { hoverRow, focusRow: this.#options.highlightFocusRow, focusColumn: this.#options.highlightFocusColumn, rowCount: extentRows },
            this.#fillPaint(handle, readable), {
                references: colouring.outlines.flatMap(([range, colour]) => {
                    const drawn = withinExtent(range, { rowCount: extentRows, columnCount: extentColumns });
                    return drawn === undefined ? [] : [[drawn, colour] as const];
                }),
                columns: this.#referenceOutlines.columns(this.#outlinedColumnsBoth(), this.#columnNames, extentRows),
                point: this.#pointPaint(this.#edit === undefined ? undefined : this.#pointer, colouring),
                pointDashes: this.#pointDashesRange(),
                grips: this.#gripsShown() ? this.#gripPaint(colouring, extentRows, extentColumns) : undefined,
            }, this.#cellButtonPaint());
    }

    #cellButtonPaint(): CellButtonPaint | undefined {
        const button = this.#buttonBesideFocus();
        if (button === undefined) return undefined;
        const { geometry } = this.#styles;
        const { focus } = this.#held.selection;
        // The trailing Pinned Columns stand over the readable area's right end (ADR-0857).
        const readablePx = geometry.viewportWidthPx - geometry.pinnedTrailingWidthPx;
        return {
            declared: button.declared, sizePx: this.#options.metrics.menuButtonWidthPx, pinnedRightPx: focus !== undefined && geometry.bandOf(focus.column) === 'trailing' ? geometry.viewportWidthPx : readablePx,
            scrollableRightPx: Math.min(Math.max(this.#scrollLeftPx, 0), geometry.maxScrollLeftPx) + readablePx,
        };
    }

    // Writes a layer set's rectangles into its three layers, a grip noted with the layer it stands in (ADR-0480).
    #fillLayers(pieces: SelectionLayers, shade: HTMLElement, pinnedLayer: HTMLElement, scrollableLayer: HTMLElement, band?: RowRange): void {
        const fill = (layer: HTMLElement, held: readonly LayerPiece[]): void => {
            const pinned = layer !== scrollableLayer;
            layer.replaceChildren(...held.map(({ className, style, grip, selectionHandle, selectionActions, cellButton }) => {
                const made = cellButton === undefined ? this.#root.ownerDocument.createElement('div') : this.#besideFocusElement(cellButton);
                made.className = className;
                writeStyle(made, style);
                if (grip !== undefined) {
                    made.setAttribute('data-ex-grip', grip.kind);
                    this.#gripElements.set(made, band === undefined ? { grip, pinned } : { grip, pinned, band });
                }
                if (selectionHandle !== undefined) {
                    this.#selectionHandleElements.set(made, band === undefined ? { ...selectionHandle, pinned } : { ...selectionHandle, pinned, band });
                }
                if (selectionActions === true) {
                    made.setAttribute('aria-hidden', 'true');
                    this.#selectionActionsElements.add(made);
                }
                return made;
            }));
        };
        if (pieces.shade !== undefined) fill(shade, pieces.shade);
        fill(pinnedLayer, pieces.pinned);
        fill(scrollableLayer, pieces.scrollable);
    }

    // A band's selection layers (ADR-0600): the same rectangles over the rows it holds, cut to them by the band. Its
    // first row's top edge meets the header as the first row's does at the top of the result, a held row's under
    // another band meets that band (ADR-0711), and a bottom band's meets nothing.
    #paintBandLayers(band: RowBand, held: RowRange): readonly HTMLElement[] {
        const visible = this.#visible;
        const geometry = this.#geometry;
        const handle = this.#fillHandle();
        const readable = (handle === undefined && this.#selectionHandle() === undefined) || visible === undefined || geometry === undefined
            ? undefined : this.#readableEdge(visible, geometry);
        const underHeader = band.edge === 'top'
            || (band.edge === 'held' && this.#heldBands[0] === band && (geometry === undefined || geometry.leadingBandPx === 0));
        // Under the held row just before it in the result, whose band draws this row's top side at its own edge.
        const followsHeld = band.edge === 'held' && this.#heldRows[this.#heldBands.indexOf(band) - 1] === held.start - 1;
        const pieces = this.#selectionPieces(held, band.edge === 'bottom' || followsHeld ? held.start : held.start + 1, underHeader, handle, readable);
        const signature = JSON.stringify(pieces);
        if (signature !== band.painted) {
            band.painted = signature;
            this.#fillLayers(pieces, band.shadeLayer, band.pinnedLayer, band.selectionLayer, held);
            band.shadeHolds = pieces.shade !== undefined;
        }
        this.#noteBesideFocus(band.pinnedLayer, band.selectionLayer);
        if (!band.shadeHolds) band.shadeLayer.remove();
        return band.shadeHolds ? [band.shadeLayer, band.pinnedLayer, band.selectionLayer] : [band.pinnedLayer, band.selectionLayer];
    }

    // The runs of marked rows cut after each painted row a panel is open under: the mark is the Row Headings', and none stands
    // beside a panel (ADR-0876).
    #withoutPanels(runs: readonly RowRange[], painted: RowRange): readonly RowRange[] {
        const panels = this.#rowPanelHeightsNow();
        if (panels === undefined) return runs;
        const open: number[] = [];
        for (let row = painted.start; row < painted.start + painted.count; row++) if (panels.heightOf(row) !== undefined) open.push(row);
        return runs.flatMap(run => {
            const cut: RowRange[] = [];
            let { start } = run;
            for (const row of open) {
                if (row < start || row >= run.start + run.count - 1) continue;
                cut.push(rowRange(start, row + 1 - start));
                start = row + 1;
            }
            return [...cut, rowRange(start, run.start + run.count - start)];
        });
    }

    // A band's Heading Mark over its Row Headings, as #paintRowMarks paints the scrolling rows' (ADR-0600).
    #paintBandRowMarks(band: RowBand, held: RowRange): readonly HTMLElement[] {
        const runs = this.#rowHeadingMarks();
        const styles = runs === undefined ? []
            : rowMarkStyles(this.#withoutPanels(runs.rows, held), held, this.#placement, this.#styles.geometry.leadWidthPx);
        if (!sameItems(band.paintedRowMarks, styles)) {
            band.paintedRowMarks = styles;
            const doc = this.#root.ownerDocument;
            band.rowMarkLayer.replaceChildren(...styles.map(style => {
                const made = doc.createElement('div');
                made.className = 'ex-heading-mark ex-heading-mark-row';
                writeStyle(made, style);
                return made;
            }));
        }
        if (styles.length === 0) band.rowMarkLayer.remove();
        return styles.length === 0 ? [] : [band.rowMarkLayer];
    }

    // The row at `px` down from the top of a band holding `band`, or none past its rows (ADR-0600).
    #bandRowAt(band: RowRange, px: number): number | undefined {
        if (px < 0) return undefined;
        const placement = this.#placement;
        // A band holds a handful of rows, each at a height that may be its own (ADR-0870).
        for (let row = band.start; row < band.start + band.count; row++) if (px < placement.spanPx(band.start, row + 1)) return row;
        return undefined;
    }

    // How far apart the rows stand (ADR-0870): every one at the grid's row height while no geometry is resolved.
    get #placement(): RowPlacement {
        return this.#geometry?.rows ?? new EvenRows(this.#options.metrics.rowHeightPx);
    }

    // The rows a band holds now, or none (ADR-0600).
    #bandRows(band: RowBand): RowRange | undefined {
        const geometry = this.#geometry;
        if (geometry === undefined) return undefined;
        if (band.edge === 'held') {
            const row = this.#heldRows[this.#heldBands.indexOf(band)];
            return row === undefined ? undefined : rowRange(row, 1);
        }
        if (band.edge === 'top') return geometry.leadingPinnedCount === 0 ? undefined : rowRange(0, geometry.leadingPinnedCount);
        return geometry.trailingPinnedCount === 0 ? undefined : rowRange(geometry.firstTrailingRow, geometry.trailingPinnedCount);
    }

    // The band a row is held in, or none for a row that scrolls (ADR-0600).
    #bandOf(row: number): RowBand | undefined {
        const geometry = this.#geometry;
        const place = this.#heldRows.indexOf(row);
        if (place !== -1) return this.#heldBand(place);
        if (geometry === undefined || !geometry.isPinnedRow(row)) return undefined;
        return row < geometry.leadingPinnedCount ? this.#bandTop : this.#bandBottom;
    }

    // A band of Pinned Rows lets every press through to the rows' layer beneath it, but an action's button or a row's
    // checkbox in it takes its own, as it does among the scrolling rows (ADR-0600, ADR-0020, ADR-0043).
    #listenOnBand(band: HTMLElement): void {
        band.addEventListener('mousedown', this.#onActionPress);
        band.addEventListener('click', this.#onActionClick);
        band.addEventListener('mousedown', this.#onMarkPress);
        band.addEventListener('click', this.#onMarkClick);
        band.addEventListener('mouseup', this.#onRelease);
        // A Reference Outline's grip drawn in a band (ADR-0480): #onPress answers only a grip there.
        band.addEventListener('mousedown', this.#onPress);
        // A Row Heading's grip in it is double-clicked, and opens the Context Menu, as one in the rows does (ADR-0871).
        band.addEventListener('dblclick', this.#onDoubleClick);
        band.addEventListener('contextmenu', this.#onContextMenu);
        this.#stops.push(() => {
            band.removeEventListener('contextmenu', this.#onContextMenu);
            band.removeEventListener('dblclick', this.#onDoubleClick);
            band.removeEventListener('mousedown', this.#onPress);
            band.removeEventListener('mousedown', this.#onActionPress);
            band.removeEventListener('click', this.#onActionClick);
            band.removeEventListener('mousedown', this.#onMarkPress);
            band.removeEventListener('click', this.#onMarkClick);
            band.removeEventListener('mouseup', this.#onRelease);
        });
    }

    // The band of the group row held in a place, counted from the outermost (ADR-0711).
    #heldBand(place: number): RowBand {
        for (let at = this.#heldBands.length; at <= place; at++) {
            const band = rowBandOf(this.#root.ownerDocument, 'held', `${this.#ids}rows-held-${at}`);
            this.#heldBands.push(band);
            this.#listenOnBand(band.element);
        }
        return itemAt(this.#heldBands, place);
    }

    // The bands that hold a row now, the group rows' among them.
    get #heldBandsNow(): readonly RowBand[] {
        return this.#heldRows.map((_, place) => this.#heldBand(place));
    }

    // The bands in the scroll content's flow (ADR-0600): the top one after the header, where its sticky offset holds it
    // under the header; the bottom one after a filler as tall as the rows between, so its place in the flow is the
    // rows' end and its sticky offset holds it at the Viewport's bottom edge until the end is reached. Neither adds to
    // the content's height, which the spacer states.
    #placeBands(top: RowRange | undefined, bottom: RowRange | undefined): void {
        const spacer = this.#spacer;
        const viewport = this.#viewport;
        const placement = this.#placement;
        const heightOf = (rows: RowRange): number => placement.spanPx(rows.start, rows.start + rows.count);
        const topPx = top === undefined ? 0 : heightOf(top);
        const topBand = this.#bandTop.element;
        if (top === undefined) {
            topBand.remove();
        } else {
            if (topBand.parentNode !== spacer || topBand.nextSibling !== viewport) spacer.insertBefore(topBand, viewport);
            this.#write(topBand, 'bandTop', 'style', `top: ${this.#bandHeightPx}px; height: ${topPx}px`);
        }
        // The group rows held stand each in its place under it, and scroll with nothing: which rows they are is the pass's
        // to say, from the offset it paints at (ADR-0711).
        const heldNow = this.#heldBandsNow;
        let heldPx = 0;
        for (const [place, { element: held }] of heldNow.entries()) {
            const row = itemAt(this.#heldRows, place);
            const rowPx = placement.throughPx(row, row);
            const after = place === 0 ? (top === undefined ? undefined : topBand) : itemAt(heldNow, place - 1).element;
            if (held.parentNode !== spacer || (after !== undefined && after.nextSibling !== held)) spacer.insertBefore(held, viewport);
            writeAttribute(held, 'class', place === heldNow.length - 1 ? 'ex-pinned-rows ex-group-row-held ex-pinned-rows-top' : 'ex-pinned-rows ex-group-row-held');
            writeAttribute(held, 'style', `top: ${this.#bandHeightPx + topPx + heldPx}px; height: ${rowPx}px`);
            heldPx += rowPx;
        }
        for (const band of this.#heldBands.slice(heldNow.length)) band.element.remove();
        const filler = this.#bandFiller;
        const bottomBand = this.#bandBottom.element;
        if (bottom === undefined) {
            filler.remove();
            bottomBand.remove();
            return;
        }
        if (viewport.nextSibling !== filler) viewport.after(filler);
        if (filler.nextSibling !== bottomBand) filler.after(bottomBand);
        const scrollHeightPx = this.#geometry?.scrollHeightPx ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- a bottom band stands only with a geometry
        const between = Math.max(0, scrollHeightPx - topPx - heldPx - heightOf(bottom));
        this.#write(filler, 'bandFiller', 'style', `height: ${between}px`);
        this.#write(bottomBand, 'bandBottom', 'style', `height: ${heightOf(bottom)}px`);
    }

    // The Heading Mark over the Row Headings (ADR-0008, 2026-10-13): one rectangle per run of marked rows, cut to
    // the painted rows, on whose right edge the stylesheet draws the line. Over the Headings, as the header's part
    // is over the header cells, so no row learns the Selection and every row still skips its render (ADR-0003).
    // The layer is in the DOM only while it holds a rectangle.
    #paintRowMarks(): readonly HTMLElement[] {
        const runs = this.#rowHeadingMarks();
        const visible = this.#visible;
        const styles = runs === undefined || visible === undefined ? []
            : rowMarkStyles(this.#withoutPanels(runs.rows, visible), visible, this.#placement, this.#styles.geometry.leadWidthPx);
        if (!sameItems(this.#paintedRowMarks, styles)) {
            this.#paintedRowMarks = styles;
            const doc = this.#root.ownerDocument;
            this.#rowMarkLayer.replaceChildren(...styles.map(style => {
                const made = doc.createElement('div');
                made.className = 'ex-heading-mark ex-heading-mark-row';
                writeStyle(made, style);
                return made;
            }));
        }
        return styles.length === 0 ? [] : [this.#rowMarkLayer];
    }

    // ---- Painting -------------------------------------------------------------------------------------

    /** Writes an attribute only when it changed, so an unchanged pass touches nothing. */
    #write(element: HTMLElement, key: string, name: string, value: string | undefined): void {
        const slot = `${key}:${name}`;
        if (this.#written.get(slot) === value) return;
        if (name === 'style') {
            if (value === undefined) this.#written.delete(slot);
            else this.#written.set(slot, value);
            writeStyle(element, value);
        } else if (value === undefined) {
            this.#written.delete(slot);
            element.removeAttribute(name);
        } else {
            this.#written.set(slot, value);
            element.setAttribute(name, value);
        }
    }

    // A box or scroll content written may change the box the browser tells: content that comes to overflow shows a
    // scrollbar, which takes its strip out of the Viewport (ADR-0013). Until the browser has laid it out and told
    // any such change the grid is not settled: a reading taken before would see a band built again (ADR-0220).
    #lookForNewLayout(): void {
        // The scroller's box alone: what it declares to a scroll of the browser's own (#scrollClearance) changes none.
        const layout = `${this.#root.getAttribute('style')}|${this.#scrollerStyle()}|${this.#spacer.getAttribute('style')}|`
            + [...this.#root.children].map(child => child.className).join(' ');
        if (layout === this.#laidOut) return;
        this.#laidOut = layout;
        this.#awaitBoxTold();
    }

    #awaitBoxTold(): void {
        this.#cancelBoxTold?.();
        this.#cancelBoxTold = undefined;
        const ask = { open: true };
        const cancel = this.#reports.afterLayout(this.#root, () => {
            const owed = ask.open && this.#cancelBoxTold !== undefined;
            ask.open = false;
            if (!owed) return;
            this.#cancelBoxTold = undefined;
            this.#lookSettled();
        });
        // Told as it was asked, where nothing is laid out: nothing is owed.
        if (ask.open) {
            this.#cancelBoxTold = () => {
                ask.open = false;
                cancel();
            };
        }
    }

    #paint(): void {
        // What is painted now is what the next key is aimed at.
        this.#droppedAim = undefined;
        const metrics = this.#options.metrics;
        const geometry = this.#styles.geometry;
        const root = this.#root;
        // ex-loading while rows are on their way, and ex-editing while the Cell Editor stands (ADR-0029).
        this.#write(root, 'root', 'class',
            `ex-grid${this.#state.loading ? ' ex-loading' : ''}${this.#edit === undefined ? '' : ' ex-editing'}${this.#pointedAtNow() ? ' ex-pointed-at' : ''}`
            + (this.#pending?.underWay === true ? ' ex-pasting' : ''));
        // The Geometry Tokens, inline on the root from the same resolved metrics the arithmetic reads
        // (ADR-0027, ADR-0028), and the Device Pixel once told (ADR-0090).
        this.#write(root, 'root', 'style', `--ex-row-height: ${metrics.rowHeightPx}px; --ex-header-height: ${metrics.headerHeightPx}px; `
            + `--ex-font-size: ${metrics.fontSizePx}px; --ex-cell-padding-x: ${metrics.cellPaddingXPx}px; `
            // A grid given a font paints its text as the font was read, whatever the page around it sets: a spacing, a
            // stretch, a feature or a case the reading did not have would paint wider than it charges (ADR-0630).
            + (metrics.fontFamily === undefined ? '' : `--ex-font-family: ${metrics.fontFamily}; ${measuredTextStyle}; `)
            + `--ex-action-padding-x: ${metrics.actionPaddingXPx}px; --ex-action-border-width: ${metrics.actionBorderPx}px; `
            + `--ex-action-gap: ${metrics.actionGapPx}px; --ex-menu-button-width: ${metrics.menuButtonWidthPx}px; `
            + `--ex-menu-button-inset: ${metrics.menuButtonInsetPx}px; --ex-sort-mark-width: ${metrics.sortMarkWidthPx}px; `
            + `--ex-resize-grip-width: ${metrics.resizeGripWidthPx}px; --ex-column-guide-width: ${metrics.columnGuideWidthPx}px; `
            + `--ex-header-group-toggle-width: ${metrics.headerGroupToggleWidthPx}px; `
            + `--ex-cell-icon-size: ${metrics.cellIconSizePx}px; --ex-cell-icon-room: ${metrics.cellIconRoomPx}px`
            // Wrapped lines stand this far apart (ADR-0872).
            + (this.#rowFitting === undefined ? '' : `; --ex-line-pitch: ${this.#rowFitting.linePitchPx}px`)
            + stretchRootStyle(this.#options.width, this.#options.height)
            // The room at the root's top the bands stand in: the scroller starts below it (ADR-0051).
            + (this.#barPx === 0 ? '' : `; padding-top: ${this.#barPx}px; box-sizing: border-box`)
            + (this.#devicePixelRatio === undefined ? '' : `; --ex-dp: ${1 / this.#devicePixelRatio}px`));
        // Rows that say how deep they stand are a tree grid's, the one role whose rows have a level (ADR-0860).
        this.#write(this.#table, 'table', 'role', this.#options.rowToggle?.depth === undefined ? 'grid' : 'treegrid');
        this.#write(this.#table, 'table', 'aria-rowcount', String(this.#totalRows + this.#headerRowCount));
        this.#write(this.#table, 'table', 'aria-colcount', String(this.#options.columns.length));
        // The numbers a reveal and a page follow are known by (ADR-0012, ADR-0204), the Focus a follow
        // was taken for, painted or not, and the Focus cell for assistive technology only while it is in
        // the DOM, so the attribute never names a missing id (ADR-0033).
        this.#write(root, 'root', 'data-ex-reveal', String(this.#revealToken));
        this.#write(root, 'root', 'data-ex-follow', String(this.#followToken));
        const focus = this.#held.selection.focus;
        this.#write(root, 'root', 'data-ex-follow-focus', focus === undefined ? undefined : this.#cellId(focus));
        // The element holding the keyboard carries it: the Keyboard Field on a grid that edits, which is then
        // the one tab stop, and the grid element otherwise (ADR-0080, ADR-0610).
        const keyFieldShown = this.#canEdit;
        // Interactive over several actions, it names the chosen button, which assistive technology reads by the
        // label every action carries, as it would under real focus (ADR-0037).
        const choice = this.#interactiveChoice();
        const named = focus === undefined ? undefined : this.#cellNaming(focus);
        const active = named === undefined ? undefined : choice === undefined ? this.#cellId(named) : `${this.#cellId(named)}a${choice.action}`;
        // The grid's name, on the grid element and on the field that holds the keyboard, from one value (ADR-0620;
        // on the grid element, not the root, since ADR-0610).
        const name = this.#gridName();
        this.#write(this.#table, 'table', 'aria-label', name);
        this.#write(this.#keyField, 'keyField', 'aria-label', name);
        this.#write(this.#table, 'table', 'tabindex', keyFieldShown ? '-1' : '0');
        this.#write(this.#table, 'table', 'aria-activedescendant', keyFieldShown ? undefined : active);
        this.#write(this.#keyField, 'keyField', 'aria-activedescendant', keyFieldShown ? active : undefined);
        this.#write(this.#stamp, 'stamp', 'data-ex-answered', String(this.#answered));
        // Whether an Escape on the root would leave the grid now: not while it would leave an Interactive cell
        // or peel the Copied Range (ADR-0230 section 1, ADR-0037, ADR-0170).
        // Cancellable work placed is what an Escape cancels, named by the latest placed (ADR-0240 section 12); under
        // way, the root is busy and painted as a paste under way is.
        const placedWork = this.#works.findLast(work => work.tooLate !== undefined);
        this.#write(this.#stamp, 'stamp', 'data-ex-work-placed', placedWork === undefined ? undefined : String(placedWork.id));
        this.#write(root, 'root', 'data-ex-work', this.#workUnderWay === undefined ? undefined : String(this.#workUnderWay.id));
        this.#write(root, 'root', 'aria-busy', this.#workUnderWay === undefined && this.#pending?.underWay !== true ? undefined : 'true');
        this.#write(this.#stamp, 'stamp', 'data-ex-escape-leaves',
            choice === undefined && this.#copied === undefined && this.#edit === undefined && this.#popover === undefined && placedWork === undefined ? '' : undefined);
        const scrollHeightPx = this.#geometry?.scrollHeightPx ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0013: a Viewport with no room for a row scrolls nothing
        this.#write(this.#scroller, 'scroller', 'style', this.#scrollerStyle() + this.#scrollPadding());
        // The height through a custom property, whose value the CSSOM keeps as written: a length declared outright reads
        // back to six significant figures (22369362px as 2.23694e+07px), and the harness reads the height declared
        // against the Layout Ceiling (ADR-0053, ADR-0590).
        this.#write(this.#spacer, 'spacer', 'style',
            `width: ${geometry.totalWidthPx}px; --ex-spacer-height: ${this.#bandHeightPx + scrollHeightPx}px; height: var(--ex-spacer-height)`);
        this.#find.followFocus();
        this.#paintHeader();
        this.#paintFilterRow();
        this.#paintViewport();
        this.#paintStatus();
        this.#paintMessage();
        this.#paintRowGuide();
        this.#paintSizeTip();
        this.#paintLoading();
        this.#paintEmpty();
        this.#paintFormulaBar();
        this.#paintGroupPanel();
        this.#paintSearchBox();
        this.#paintFilterBuilder();
        this.#paintCompletion();
        this.#placePopover();
        this.#placeColumnHandle();
    }

    // The Size Tip's text (ADR-0052, 2026-09-29): the Consumer's size label for the range, while a Heading drag covers
    // more than one column or row. None otherwise, over one, without a label or with no answer: then nothing is
    // painted and the Name Box names the Focus.
    #sizeTipText(): string | undefined {
        const label = this.#options.formulaBar.nameBoxSizeLabel;
        const range = this.#held.selection.focusRange;
        if (!this.#dragging || !this.#headingDrag || this.#headerPress !== undefined || label === undefined || range === undefined) return undefined;
        const covered = this.#headingAxis === 'columns' ? range.columnCount : range.rowCount;
        if (covered <= 1) return undefined;
        const size: unknown = label(range);
        return size === undefined ? undefined : this.#nameBoxWords(size, 'nameBoxSizeLabel');
    }

    // The Size Tip (ADR-0052, 2026-09-29), at the Heading the Extent is on: beneath its Column Heading, or beside its
    // Row Heading, inside the grid's box. It follows the Extent's Heading, not the pointer, so it is written only when
    // the Extent moves to another; its width is the Cell Metrics' estimate of its text, so nothing is measured
    // (ADR-0021). Under the root and outside the scroll container, as a popover is (ADR-0040); paint only, taking no
    // pointer and saying nothing to assistive technology, to which the live region describes the range (ADR-0033).
    #paintSizeTip(): void {
        const text = this.#sizeTipText();
        const extent = this.#held.selection.extent;
        const geometry = this.#geometry;
        if (text === undefined || extent === undefined || geometry === undefined) {
            this.#sizeTip?.remove();
            this.#sizeTip = undefined;
            return;
        }
        let tip = this.#sizeTip;
        if (tip === undefined) {
            tip = this.#root.ownerDocument.createElement('div');
            tip.className = 'ex-size-tip';
            tip.setAttribute('aria-hidden', 'true');
            this.#sizeTip = tip;
        }
        const band = this.#bandHeightPx;
        const width = Math.min(this.#options.metrics.cellMetrics.for('text').estimatePx(text), Math.max(0, this.#visibleWidthPx));
        let left: number;
        let top: number;
        if (this.#headingAxis === 'columns') {
            left = this.#cellLeftPx(extent.column);
            top = band;
        } else {
            left = this.#styles.geometry.leadWidthPx;
            top = Math.min(Math.max(band + geometry.viewportTopPxOf(extent.row, this.#scrollTopPx), band),
                Math.max(band, this.#visibleHeightPx - this.#options.metrics.rowHeightPx));
        }
        left = Math.min(Math.max(left, 0), Math.max(0, this.#visibleWidthPx - width));
        writeAttribute(tip, 'style', `left: ${left}px; top: ${this.#barPx + top}px; width: ${width}px`);
        if (tip.textContent !== text) tip.textContent = text;
        if (tip.parentNode !== this.#root) this.#scroller.after(tip);
    }

    // The Chrome's loading indicator (ADR-0010), at the root's foot before the pager and the status line, as the C#
    // core renders it: handed whether rows are on their way and how many painted rows are Placeholders, which stay
    // the core's (ADR-0004).
    #paintLoading(): void {
        const mount = this.#options.chrome?.loadingIndicator;
        const box = this.#loadingSlot.element;
        if (mount === undefined) {
            this.#loadingSlot.hide();
            box.remove();
            return;
        }
        const loading = this.#state.loading;
        const placeholderRows = this.#placeholderCount();
        this.#loadingSlot.show(mount, `${loading} ${placeholderRows}`, () => Object.freeze({ loading, placeholderRows }));
        const before = this.#pager.parentNode === this.#root ? this.#pager : this.#status.parentNode === this.#root ? this.#status : this.#announce;
        if (box.nextSibling !== before) this.#root.insertBefore(box, before);
    }

    // How many of the painted rows are Placeholders: every one while a fling paints them, and otherwise those the
    // Window does not hold.
    #placeholderCount(): number {
        const visible = this.#visible;
        if (visible === undefined) return 0;
        if (this.#placeholderMode) return visible.count;
        let count = 0;
        for (let row = visible.start; row < visible.start + visible.count; row++) {
            if (this.#rowAt(row) === undefined) count += 1;
        }
        return count;
    }

    // A right-click on the status line opens the figures menu where a Consumer hears the choice (ADR-0130), and is
    // the browser's otherwise. The grid's popover frame holds it, so it closes as any popover does.
    // An open edit commits first, as for the Context Menu (ADR-0036), and one held by a Reject keeps the keyboard.
    readonly #onSummaryContextMenu = (event: MouseEvent): void => {
        if (this.#destroyed || this.#options.onSummaryFiguresChanged === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        this.#answer();
        if (!this.#commitEdit()) return;
        const menu = new SummaryMenu(this.#root.ownerDocument, figure => { this.#toggleSummaryFigure(menu, figure); });
        menu.paint(this.#options.summaryFigures, id => this.#labelOf(id), this.#options.commandLabel);
        this.#standFrame(() => menu.element, this.#labelOf(summaryLabelIds.menu), true);
        this.#summaryMenu = menu;
        this.#summaryChoice = undefined;
    };

    // A press in the figures menu reports the figures with that one ticked or unticked. Presses come faster than a
    // Consumer may hand the figures back, so each builds on the choice last reported until the Consumer hands figures
    // that differ from the ones shown: two presses report the same choices however the Consumer is timed (the spine's
    // sixth rule).
    #toggleSummaryFigure(menu: SummaryMenu, figure: SummaryFigure): void {
        this.#answer();
        const heard = this.#options.onSummaryFiguresChanged;
        if (!menu.standing || heard === undefined) return;
        const choice = toggledFigures(this.#summaryChoice ?? this.#options.summaryFigures, figure);
        this.#summaryChoice = choice;
        heard(choice);
    }

    // The status line after the rows, outside the scroller (ADR-0014): the header's checkbox and the marks' count
    // from the counts the Consumer answers, standing while it says something (ADR-0043), and the Selection
    // Summary, standing whenever the grid can summarise, figures or none, so the strip does not come and go with
    // every selection (ADR-0130).
    #paintStatus(): void {
        this.#paintPager();
        const paged = this.#options.pageSize !== undefined;
        const count = this.#rowMarks.marks === undefined ? undefined
            : this.#rowMarks.paint(id => this.#labelOf(id), paged ? this.#pageMarked() : undefined);
        this.#reviewSummary();
        const shown: HTMLElement[] = [...this.#selectionStatus()];
        if (count !== undefined) shown.push(count);
        // Under a pager the header's checkbox lines up the page, and the whole result is the explicit step past it
        // (ADR-0015, ADR-0043).
        if (paged && this.#rowMarks.marks !== undefined) {
            const counts = this.#rowMarks.marks.counts;
            // The rows the marks count in the result, and until they have counted, the result's rows, as the C# core
            // says it (MarkableRows): the button is offered before the Consumer's first answer.
            const rows = counts === undefined ? this.#totalRows : counts.rowsInResult;
            const said = this.#labelOf(markLabelIds.markAllResultRows).replaceAll('{count}', String(rows));
            if (this.#markResult.textContent !== said) this.#markResult.textContent = said;
            shown.push(this.#markResult);
        }
        if (this.#options.showSelectionSummary && this.canSummarize) {
            const summary = this.#summary.summary;
            const focus = this.#held.selection.focus;
            const column = focus === undefined ? undefined : this.#options.columns[focus.column]?.column;
            this.#summaryBox.paint(summary, summaryFiguresShown(summary.result, column), id => this.#labelOf(id), this.#options.chrome?.selectionSummary);
            this.#summaryBox.claimMenu(this.#options.onSummaryFiguresChanged !== undefined);
            shown.push(this.#summaryBox.element);
        } else {
            this.#summaryBox.hide();
        }
        // The Error Count stands while it is asked for, zero included, so the line does not come and go with the last
        // error (ADR-0381 section 3's note of 2026-11-01).
        this.#reviewErrorCount();
        if (this.#options.countErrors !== undefined) {
            this.#errorCountBox.paint(this.#errorCount.count, this.#errorCount.failed, id => this.#labelOf(id));
            shown.push(this.#errorCountBox.element);
        }
        // The menu's ticks are the figures handed back, which a press on it does not change by itself. It goes with
        // the line it was opened on, or with the Consumer that heard it, rather than stand with presses that do nothing.
        const menu = this.#summaryMenu;
        if (menu?.standing !== true) {
            this.#summaryMenu = undefined;
        } else if (this.#options.onSummaryFiguresChanged === undefined || !shown.includes(this.#summaryBox.element)) {
            this.#summaryMenu = undefined;
            const popover = this.#popover;
            if (popover?.kind === 'consumer' && popover.element.contains(menu.element)) this.#closePopover(true);
        } else {
            menu.paint(this.#options.summaryFigures, id => this.#labelOf(id), this.#options.commandLabel);
        }
        if (!sameItems(shown, this.#statusShown)) {
            this.#status.replaceChildren(...shown);
            this.#statusShown = shown;
        }
        if (shown.length === 0) {
            this.#status.remove();
        } else if (!this.#status.isConnected) {
            this.#root.insertBefore(this.#status, this.#announce);
        }
    }

    // The off-screen indicator (ADR-0014, ADR-0015): a Selection none of whose rectangles meets what is painted is
    // said, with its size, so a paste into it is never made unseen and unannounced, and a button brings it back.
    // Judged against the offset the scroller is going to (ADR-0012), and with no row data. Under a pager the count
    // stands whenever anything is selected, with the offer of the whole result, the explicit way past the page's
    // context (ADR-0015).
    #selectionStatus(): readonly HTMLElement[] {
        const { ranges } = this.#held.selection;
        const paged = this.#options.pageSize !== undefined;
        if (ranges.length === 0) return [];
        const inView = this.#selectionInView(ranges);
        if (inView && !paged) return [];
        const said = this.#labelOf(inView ? selectionLabelIds.selectedCells : selectionLabelIds.selectedOutsideView)
            .replaceAll('{count}', String(this.#held.selection.cellCount));
        if (this.#offScreen.textContent !== said) this.#offScreen.textContent = said;
        const shown = [this.#offScreen];
        if (!inView) {
            const go = this.#labelOf(selectionLabelIds.goToSelection);
            if (this.#goToSelection.textContent !== go) this.#goToSelection.textContent = go;
            shown.push(this.#goToSelection);
        }
        if (paged) {
            const all = this.#labelOf(selectionLabelIds.selectAllRows).replaceAll('{count}', String(this.#totalRows));
            if (this.#selectWholeResult.textContent !== all) this.#selectWholeResult.textContent = all;
            shown.push(this.#selectWholeResult);
        }
        return shown;
    }

    // The pager's count and its buttons, each disabled at its end (ADR-0015).
    #paintPager(): void {
        if (this.#options.pageSize === undefined) return;
        const count = this.#pageCount;
        const said = `${this.#pageIndex + 1} / ${count}`;
        if (this.#pageShown.textContent !== said) this.#pageShown.textContent = said;
        if (this.#pageBack.disabled !== (this.#pageIndex === 0)) this.#pageBack.disabled = this.#pageIndex === 0;
        if (this.#pageOn.disabled !== (this.#pageIndex >= count - 1)) this.#pageOn.disabled = this.#pageIndex >= count - 1;
    }

    // What the header's checkbox shows under a pager (ADR-0043, ADR-0015): the page's rows, asked one by one, so
    // nothing is guessed, as the C# core asks them. A page row not in hand claims neither none nor all; Group and Total
    // rows take no mark. Asked again only when the page, the Window, the Row Kind or the marks moved.
    #pageMarked(): 'false' | 'true' | 'mixed' {
        const page = this.#pageRows();
        if (page === undefined) return 'false';
        const { window, windowStart } = this.#state;
        const memo = this.#pageMarkedMemo;
        const marks = this.#rowMarks.marks;
        if (memo !== undefined && memo.window === window && memo.windowStart === windowStart && memo.start === page.start
            && memo.count === page.count && memo.rowKind === this.#options.rowKind && memo.marks === marks && memo.stamp === this.#marksStamp) {
            return memo.checked;
        }
        const checked = this.#askPageMarked(page, window, windowStart);
        this.#pageMarkedMemo = { window, windowStart, start: page.start, count: page.count, rowKind: this.#options.rowKind, marks, stamp: this.#marksStamp, checked };
        return checked;
    }

    #askPageMarked(page: RowRange, window: readonly Row[], windowStart: number): 'false' | 'true' | 'mixed' {
        let marked = 0;
        let rows = 0;
        for (let row = page.start; row < page.start + page.count; row++) {
            const slice = row - windowStart;
            if (slice < 0 || slice >= window.length) return 'mixed';
            const data = itemAt(window, slice);
            if (this.#options.rowKind !== undefined && this.#options.rowKind(data) !== 'detail') continue;
            rows += 1;
            if (this.#rowMarks.isMarked(data)) marked += 1;
        }
        return marked === 0 ? 'false' : marked === rows ? 'true' : 'mixed';
    }

    // Whether any rectangle meets the painted rows and, on them, a pinned column or the painted slice of the others.
    // Before the first pass nothing is known to be out of view, and nothing is said.
    #selectionInView(ranges: readonly SelectionRange[]): boolean {
        const visible = this.#visible;
        if (visible === undefined) return true;
        const { pinnedCount, pinnedTrailingCount, firstTrailing } = this.#styles.geometry;
        const scrollable = this.#scrollable;
        // The rows of the bands of Pinned Rows are painted wherever the others stand (ADR-0600).
        const painted = [visible, this.#bandRows(this.#bandTop), this.#bandRows(this.#bandBottom), ...this.#heldRows.map(row => rowRange(row, 1))].flatMap(rows => (rows === undefined ? [] : [rows]));
        return ranges.some(range => painted.some(rows => range.topRow < rows.start + rows.count && bottomRow(range) >= rows.start)
            && (range.leftColumn < pinnedCount || (pinnedTrailingCount > 0 && rightColumn(range) >= firstTrailing)
                || (scrollable !== undefined && range.leftColumn < scrollable.start + scrollable.count && rightColumn(range) >= scrollable.start)));
    }

    // "Mark all N rows" under a pager (ADR-0015, ADR-0043): the explicit step past the page, every row of the result
    // marked, judged against the order and source of its press as the header's is (MK-9).
    readonly #onMarkResultPress = (event: MouseEvent): void => {
        if (event.button === 0) this.#markResultPress = { sequence: this.#sequence(), source: this.#source };
    };

    readonly #onMarkResult = (): void => {
        const press = this.#markResultPress;
        this.#markResultPress = undefined;
        const marks = this.#rowMarks.marks;
        if (this.#destroyed || marks === undefined || !this.#commitEdit()) return;
        this.#takeKeyboard();
        if (!this.#markPressHolds(press)) return;
        this.#raiseMark(marks, { kind: 'allRows', marked: true, rowSequenceVersion: this.#state.rowSequenceVersion });
    };

    // "Select all N rows" under a pager (ADR-0015): what Ctrl+A does without one, the explicit way past the page.
    // An open edit is committed first, as a press on the corner commits it, and a Reject keeps the Selection.
    readonly #onSelectWholeResult = (): void => {
        if (this.#destroyed || !this.#commitEdit()) return;
        this.#reconcileSelection();
        const extent = this.#extent;
        if (extent.rowCount <= 0 || extent.columnCount <= 0) return;
        this.#apply(this.#held.selection.selectAll(extent));
        this.#takeKeyboard();
        this.#invalidate();
    };

    readonly #onPageBack = (): void => {
        this.#turnPageBy(-1);
    };

    readonly #onPageOn = (): void => {
        this.#turnPageBy(1);
    };

    // A page turned by the pager (ADR-0015): the same machinery as a scroll, the new page's slice resolved at its top
    // and the Range Request raised if the Window does not cover it. The keyboard comes back to the grid, so an open
    // edit is committed first: left standing, it would hold no keyboard on a page that does not show it, and a Reject
    // keeps the page.
    #turnPageBy(delta: number): void {
        if (this.#destroyed || this.#options.pageSize === undefined || !this.#commitEdit()) return;
        this.#turnPageTo(this.#pageIndex + delta);
        this.#takeKeyboard();
        this.#invalidate();
    }

    // Shows another page from its top, whether it turned. The offset is written with the rows the pass paints, and
    // the pointer's band and rest go with the rows that moved from under it.
    #turnPageTo(index: number): boolean {
        const size = this.#options.pageSize;
        if (size === undefined) return false;
        const target = Math.min(Math.max(index, 0), this.#pageCount - 1);
        if (target === this.#pageIndex) return false;
        this.#pageIndex = target;
        this.#scrollTopPx = 0;
        this.#scrollOwed = true;
        this.#hoverRow = undefined;
        this.#dropRest();
        this.#resolve();
        return true;
    }

    get #pageCount(): number {
        const size = this.#options.pageSize;
        return size === undefined ? 1 : Math.max(1, Math.ceil(this.#totalRows / size));
    }

    // The rows of the page shown, as positions in the whole result: none while no pager stands or the page is empty.
    #pageRows(): RowRange | undefined {
        const size = this.#options.pageSize;
        if (size === undefined) return undefined;
        const first = this.#pageIndex * size;
        const count = Math.min(size, this.#totalRows - first);
        return count > 0 ? rowRange(first, count) : undefined;
    }

    // What Ctrl+A and the corner select under a pager (ADR-0015): the page, which reads as the world; with none, every
    // row.
    #selectAllContext(extent: GridExtent): { readonly firstRow: number; readonly rowCount: number } | undefined {
        const size = this.#options.pageSize;
        if (size === undefined) return undefined;
        // The page the next pass shows: a result that shrank since the last keeps its last page.
        const index = Math.min(this.#pageIndex, Math.max(0, Math.ceil(extent.rowCount / size) - 1));
        const firstRow = Math.min(index * size, extent.rowCount - 1);
        return { firstRow, rowCount: Math.min(extent.rowCount - firstRow, size) };
    }

    // Go to selection: the Focus is revealed, on its page under a pager, and the keyboard is the grid's again
    // (ADR-0014, ADR-0015).
    readonly #onGoToSelection = (): void => {
        const focus = this.#held.selection.focus;
        if (this.#destroyed || focus === undefined) return;
        this.#reveal(focus);
        this.#takeKeyboard();
        this.#invalidate();
    };

    // The question the grid's state asks of the Error Count (ADR-0381 section 3's note of 2026-11-01), run as the
    // status line paints: the judgement painted, the source, the order and the visible columns. A different one clears
    // the count in this very pass and owes the asking to the pass's end.
    #reviewErrorCount(): void {
        if (this.#options.countErrors === undefined) {
            this.#errorCount.review(undefined);
            return;
        }
        // The names are read again only when the columns are other ones: this runs on every pass, scrolls included.
        if (this.#errorCountColumns.of !== this.#options.columns) {
            this.#errorCountColumns = { of: this.#options.columns, names: frozenList(this.#options.columns.map(({ column }) => column.name)) };
        }
        this.#errorCount.review({
            binding: this.#source, rowSequenceVersion: this.#state.rowSequenceVersion, columns: this.#errorCountColumns.names,
            cellState: this.#options.cellPaint.cellState, cellMessage: this.#options.cellMessage,
        });
    }

    // A press on the count is the step forward from the Focus, F8's (ADR-0381 section 3's note of 2026-11-01).
    readonly #onErrorCountPressed = (): void => {
        // An edit left open commits first, as the line's other buttons commit it (ED-26): the step would otherwise move
        // the Focus out from under it.
        if (this.#destroyed || this.#options.findError === undefined || !this.#commitEdit()) return;
        this.#takeKeyboard();
        this.#stepToError(false);
    };

    /** Whether anything can answer a Selection Summary (ADR-0130): `onSummarize`, or a source that summarises.
     * False: no figure ever appears. */
    get canSummarize(): boolean {
        return this.#options.onSummarize !== undefined || this.#source.summarize !== undefined;
    }

    get #summaryAnswerer(): SummaryAnswerer | undefined {
        if (this.#options.onSummarize !== undefined) return this.#options.onSummarize;
        const source = this.#source;
        if (source.summarize === undefined) return undefined;
        return async (request, signal) => {
            if (source.summarize === undefined) throw new Error('Internal: a source that summarised no longer does.');
            return source.summarize(request, signal);
        };
    }

    // The question the grid's state asks (ADR-0130), run as the status line paints: a different one from the question
    // in force clears the figures in this very pass and owes the asking to the pass's end.
    #reviewSummary(): void {
        const selection = this.#held.selection;
        const asks = this.canSummarize && (this.#options.showSelectionSummary || this.#options.onSelectionSummaryChanged !== undefined)
            && this.#options.summaryFigures.length > 0 && selectsTwoCells(selection.ranges);
        this.#summary.review(asks ? {
            ranges: selection.ranges, focus: selection.focus, binding: this.#source, rowSequenceVersion: this.#state.rowSequenceVersion,
            columns: this.#columnNames, figures: this.#options.summaryFigures, rowsStamp: this.#summaryRowsStamp,
        } : undefined);
    }

    /**
     * Tells the grid that the values under the selection may have moved where it cannot see them, a change outside
     * the Window or a recalculation (ADR-0130): the figures clear at once and the question is asked again. Nothing
     * happens while no figure stands or is being asked for.
     */
    refreshSummary(): void {
        if (this.#destroyed || this.#summary.standing === undefined) return;
        this.#askSummaryAgain();
    }

    // The values summed may have moved, an edit the grid handed over or a change it was told of: the next pass clears
    // the figures and asks again.
    #askSummaryAgain(): void {
        this.#summaryRowsStamp += 1;
        this.#invalidate();
    }

    #scrollerStyle(): string {
        const width = this.#options.width;
        const height = this.#options.height === 'stretch' ? 'stretch' : this.#options.height - this.#barPx;
        if (width === 'stretch' && height === 'stretch') return 'flex: 1 1 auto; min-height: 0';
        if (width === 'stretch') return `height: ${height}px`;
        if (height === 'stretch') return `width: ${width}px; flex: 1 1 auto; min-height: 0`;
        return `width: ${width}px; height: ${height}px`;
    }

    // What covers the scroller's box, for a scroll the browser makes by itself (ADR-0204's note of 2026-12-10): the
    // header band over its top, and the Pinned Columns with the Row Headings over its left, from the resolved
    // geometry (ADR-0027, ADR-0028). Scrolling what holds the keyboard into view (a focus without preventScroll, a
    // key typed in a field out of view, the root moved in the document), the browser knows nothing of either and
    // would bring the cell in under them (ADR-0021). Nothing sideways for a Pinned Column, which is held in place
    // and never needs revealing: told the Pinned Columns cover it, the browser scrolls the rest under it for
    // nothing, at every key typed (measured, Chrome 158). The bands of Pinned Rows cover its top below the header
    // and its bottom, and nothing is declared for a cell held in a band, for the same reason (ADR-0600).
    #scrollClearance(at: CellPosition | undefined, pinnedColumn: boolean): string {
        const geometry = this.#geometry;
        const held = at !== undefined && this.#bandOf(at.row) !== undefined;
        const top = this.#bandHeightPx + (held || geometry === undefined ? 0
            : geometry.leadingBandPx + (at === undefined ? 0 : geometry.groupRowsClearancePx(at.row)));
        const bottom = held || geometry === undefined ? 0 : geometry.trailingBandPx;
        const { pinnedWidthPx, pinnedTrailingWidthPx } = this.#styles.geometry;
        return `${top}px ${pinnedColumn ? 0 : pinnedTrailingWidthPx}px ${bottom}px ${pinnedColumn ? 0 : pinnedWidthPx}px`;
    }

    // The scroller declares it as its scroll padding only while the Cell Editor stands, which is when a caret is
    // revealed in it. At any other time it would have the browser scroll the rows for a control of the header's, or
    // of a Pinned Column's, that took the keyboard: both are held in place, inside what the padding calls covered.
    // With no edit open the Keyboard Field carries its own, as a scroll margin (#paintKeyField).
    #scrollPadding(): string {
        const edit = this.#edit;
        return edit === undefined ? '' : `; scroll-padding: ${this.#scrollClearance(edit.cell, this.#styles.geometry.isHeld(edit.cell.column))}`;
    }

    #paintHeader(): void {
        if (this.#options.hideHeader) {
            this.#header.hide();
            return;
        }
        if (this.#header.element.parentNode !== this.#spacer) this.#spacer.prepend(this.#header.element);
        this.#header.paint({
            options: this.#options, styles: this.#styles, scrollable: this.#scrollable, sorts: this.#state.sorts, filtered: this.#filteredColumns(),
            cornerStyle: this.#rowHeadingStyle, selection: this.#held.selection, extent: this.#extent, matches: this.#find.headerMatches(),
        });
    }

    #paintViewport(): void {
        const viewport = this.#viewport;
        const visible = this.#visible;
        const geometry = this.#geometry;
        if (this.#layoutStyles !== this.#styles) {
            this.#layoutStyles = this.#styles;
            this.#layoutId += 1;
        }
        // Placed from the offset the slice is painted at, on the nearest Device Pixel (ADR-0053, DC-59).
        const topPx = geometry === undefined || visible === undefined ? 0 : geometry.paintedTopPxOf(visible.start, this.#scrollTopPx);
        // The stylesheet's default is one header tier; tiers move where the rows begin, so the band's height
        // travels inline (ADR-0032).
        const transform = `transform: translateY(round(nearest, ${topPx}px, var(--ex-dp, 1px)))`;
        // The rows a band holds are painted there and not here, and keep their room in the slice, so the rows' layer
        // still spans the readable area and every press on it is read where it was made (ADR-0600).
        const topRows = this.#bandRows(this.#bandTop);
        const bottomRows = this.#bandRows(this.#bandBottom);
        const placement = this.#placement;
        const sliceEnd = visible === undefined ? 0 : visible.start + visible.count;
        const keptAbove = visible === undefined || topRows === undefined ? 0 : Math.max(0, Math.min(topRows.count, sliceEnd) - visible.start);
        const keptBelow = visible === undefined || bottomRows === undefined ? 0 : Math.max(0, sliceEnd - Math.max(bottomRows.start, visible.start));
        // The room above is the rows' own margin, not the Viewport's padding: the layers in the Viewport's flow before
        // the rows, sticky to its left edge (the Pinned Columns' selection layers, the pinned editor, the held Keyboard
        // Field), would stand below the padding, a band's height lower than the rows they are drawn over. The room
        // below stays the Viewport's, where nothing follows the rows.
        const room = keptBelow === 0 ? '' : `; padding-bottom: ${placement.spanPx(sliceEnd - keptBelow, sliceEnd)}px`;
        // A hidden header moves where the rows begin too (ADR-0050, item 1).
        this.#write(viewport, 'viewport', 'style', (this.#options.headerLayout.tierCount === 0 && !this.#options.hideHeader && !this.#options.showFilterRow
            ? transform : `top: ${this.#bandHeightPx}px; ${transform}`) + room);
        this.#write(this.#rows, 'rows', 'style', keptAbove === 0 || visible === undefined ? undefined : `margin-top: ${placement.spanPx(visible.start, visible.start + keptAbove)}px`);
        this.#placeBands(topRows, bottomRows);
        this.#write(viewport, 'viewport', 'data-ex-first-row', visible === undefined ? undefined : String(visible.start));
        this.#write(viewport, 'viewport', 'data-ex-sequence', String(this.#handedVersion()));
        this.#write(viewport, 'viewport', 'data-ex-layout', String(this.#layoutId));

        const layers = this.#paintLayers();
        // The Keyboard Field first, then the selection layers, then the Cell Editor, then the rows, as the C#
        // core's markup stands them (ADR-0080, ADR-0010). The field and the editor stand in the band of a Pinned Row
        // they are over, and so does each band's own selection layers and Heading Mark (ADR-0600).
        const field = this.#canEdit ? [this.#paintKeyField()] : [];
        const editor = this.#paintEditor();
        const fieldBand = this.#keyFieldBand;
        const editorBand = this.#editorBand;
        // The Row Headings' Heading Mark stands above them and below the editor, as the C# core stands it.
        const rowMarks = this.#paintRowMarks();
        // Each container holds its layers and then its rows' box, which holds the rows and nothing else: the grid element
        // owns the boxes, and so none of what stands beside the rows (ADR-0610).
        const viewportChildren: HTMLElement[] = [...(fieldBand === undefined ? field : []), ...layers, ...rowMarks, ...(editorBand === undefined ? editor : []), this.#rows];
        const bandChildren = (band: RowBand, held: RowRange | undefined): HTMLElement[] => held === undefined ? [] : [
            ...(fieldBand === band ? field : []), ...this.#paintBandLayers(band, held), ...this.#paintBandRowMarks(band, held),
            ...(editorBand === band ? editor : []), band.rows,
        ];
        const topChildren = bandChildren(this.#bandTop, topRows);
        const bottomChildren = bandChildren(this.#bandBottom, bottomRows);
        const heldBands = this.#heldBandsNow.map((band, place) => {
            const row = itemAt(this.#heldRows, place);
            return { band, row, children: bandChildren(band, rowRange(row, 1)), rows: new Array<HTMLElement>() };
        });
        const rows: HTMLElement[] = [];
        const topHeld: HTMLElement[] = [];
        const bottomHeld: HTMLElement[] = [];
        const next = new Map<unknown, PaintedRow<Row>>();
        const nextPlaceholders = new Map<number, HTMLElement>();
        const nextStates = new Map<number, HTMLElement>();
        // Set from the closures below, which the compiler's narrowing does not follow, so held in an object.
        const repaint = { owed: false };
        // The earliest end among the Change Highlights this pass leaves painted, a row painted under a key met twice
        // included (ADR-0068).
        let earliestHighlight: number | undefined;
        const doc = viewport.ownerDocument;
        // A control of a Template cell's content holding the keyboard: a row painted again moves its slot,
        // which takes DOM focus off it, so it is given back once the rows stand (ADR-0020).
        const active = doc.activeElement;
        const edit = this.#edit;
        const slotHeld = isA(active, 'HTMLElement') && active !== this.#keyField && (edit === undefined || !this.#inEditor(edit, active))
            && (viewport.contains(active) || this.#bandTop.element.contains(active) || this.#bandBottom.element.contains(active)
                || this.#heldBands.some(band => band.element.contains(active))) ? active : undefined;
        // The Template slots this pass paints; every other is taken away after it (ADR-0020).
        const used = new Set<MountedTemplate<Row>>();
        const choice = this.#interactiveChoice();
        if (visible !== undefined || topRows !== undefined || bottomRows !== undefined) {
            const { window, windowStart } = this.#state;
            const rowKey = this.#source.rowKey;
            const marks = this.#find.marks();
            const found = this.#find.currentCell;
            const paint = this.#options.cellPaint;
            const lookup = paint.cellAppearance;
            const scrollableNow = this.#placeholderMode ? undefined : this.#scrollable;
            // Every row of one pass paints its Change Highlights by one time, read only while they are declared
            // (ADR-0068): a row whose earliest mark has ended by it paints again, and no other row does.
            const now = paint.cellChangedAt === undefined ? undefined : this.#reports.clock.now();
            const ended = (end: number | undefined): void => {
                if (end !== undefined && (earliestHighlight === undefined || end < earliestHighlight)) earliestHighlight = end;
            };
            if (lookup !== undefined) {
                const columns = this.#options.columns;
                this.#appearances.begin((row, c) => lookup(row, itemAt(columns, c).column), lookup, paint.edgeBorder, columns,
                    columns.length, this.#styles.geometry.pinnedCount, scrollableNow, this.#styles.geometry.pinnedTrailingCount);
            }
            // A hidden marker after every painted row while the Row Headings stand, which the stylesheet paints that
            // row's heading from (ADR-0008, 2026-10-13): no row learns the Selection, and the markers' count never
            // moves with its size (ADR-0003).
            const runs = this.#rowHeadingMarks();
            const headingState = (index: number, into: HTMLElement[]): void => {
                if (runs === undefined) return;
                let marker = this.#headingStates.get(index);
                if (marker === undefined) marker = this.#headingStateElement();
                const className = runsHold(runs.whole, index) ? 'ex-heading-state ex-heading-marked ex-heading-whole'
                    : runsHold(runs.rows, index) ? 'ex-heading-state ex-heading-marked' : 'ex-heading-state';
                if (marker.className !== className) marker.className = className;
                nextStates.set(index, marker);
                into.push(marker);
            };
            const repeats = this.#repeatsNow();
            repeats?.begin(this.#options.rowKind);
            const inSight = repeats === undefined ? 0 : this.#firstRowInSight();
            const rowIn = (at: number): Row | undefined => {
                const slice = at - windowStart;
                return slice < 0 || slice >= window.length ? undefined : itemAt(window, slice);
            };
            // A row at its place: among the scrolling rows, or in a band, which a fling passes by (ADR-0600, ADR-0004):
            // a Pinned Row painted before keeps its paint through one, and one not yet painted waits as the rows do.
            const paintAt = (index: number, into: HTMLElement[], held: boolean, top: number): void => {
                const handed = this.#rowAt(index);
                const heightPx = placement.throughPx(index, index);
                if (handed === undefined) {
                    let placeholder = this.#placeholders.get(index);
                    if (placeholder === undefined) {
                        placeholder = this.#placeholderRow(index);
                        repaint.owed = true;
                    }
                    this.#sizeRow(placeholder, heightPx);
                    nextPlaceholders.set(index, placeholder);
                    into.push(placeholder);
                    headingState(index, into);
                    return;
                }
                const { row } = handed;
                const key: unknown = paintedKey(row, index, rowKey, next);
                const was = this.#painted.get(key);
                if (held && this.#placeholderMode && was !== undefined && was.row === row && was.index === index && !was.placeholder) {
                    this.#sizeRow(was.element, heightPx);
                    next.set(key, was);
                    for (const slot of was.slots) used.add(slot);
                    into.push(was.element);
                    headingState(index, into);
                    return;
                }
                const scrollable = this.#placeholderMode ? undefined : this.#scrollable;
                const foundSpan = marks === undefined || found === undefined ? undefined : this.#spanOf(found);
                const current = foundSpan === undefined || index < foundSpan.topRow || index > bottomRow(foundSpan) ? -1 : foundSpan.leftColumn;
                const appearance = lookup === undefined ? undefined : this.#appearances.at(index, row, rowIn(index - 1), rowIn(index + 1));
                const merged = mergedRowOf(this.#state.mergedCells, index, scrollable, this.#styles.geometry, placement);
                const repeated = this.#repeatsAt(repeats, row, index, top);
                // Only the row of an Interactive cell is told its chosen action, so that no other row paints
                // again for the choice (ADR-0037, ADR-0003).
                const chosenHere = choice !== undefined && choice.cell.row === index ? { column: choice.cell.column, action: choice.action } : undefined;
                const chosen = chosenHere === undefined ? '' : `${chosenHere.column}:${chosenHere.action}`;
                // Asked for every row painted while a Mark Column stands, and part of what decides whether the row
                // paints again, so a changed mark paints its row and no other (ADR-0043, MK-4).
                const marked = this.#rowMarks.isMarked(row);
                // A row's toggle likewise (ADR-0710): asked for every row painted, and an answer that changed paints its row.
                const toggle = this.#options.rowToggle;
                const open = toggle?.isOpen(row);
                const depth = depthOf(toggle, row);
                const toggleName = toggle === undefined || open === undefined ? undefined : toggleNameOf(toggle, row);
                const stripe = this.#stripeAt(index);
                const headingStyle = this.#rowHeadingStyle;
                const heading = headingStyle === undefined ? undefined : this.#headingAt(index);
                const headingGap = headingStyle === undefined ? undefined : this.#headingGapAt(index);
                const headingGrip = headingStyle !== undefined && this.#options.onRowHeightChanged !== undefined;
                if (was !== undefined && was.row === row && was.index === index && was.styles === this.#styles
                    && was.rowKind === this.#options.rowKind && was.stripe === stripe && was.heading === heading && was.headingGap === headingGap && was.headingStyle === headingStyle && was.headingGrip === headingGrip
                    && was.columns === this.#options.columns && was.placeholder === this.#placeholderMode && sameColumnRange(was.scrollable, scrollable)
                    && paint.paintsRowsAs(was.paint) && was.appearance === appearance && was.chosen === chosen && was.marked === marked && was.open === open
                    && was.toggleColumn === toggle?.column && was.toggleName === toggleName && was.depth === depth && was.merged === merged.key && was.repeats === repeated.key
                    && was.fitting === this.#rowFitting && was.widths === this.#cellWidths && (was.laidOutAtPx === undefined || was.laidOutAtPx === heightPx)
                    && (was.highlightEnd === undefined || (now !== undefined && now < was.highlightEnd))) {
                    // A row whose height alone changed is made taller or shorter as it stands: no cell of it paints again
                    // (ADR-0870, ADR-0003).
                    this.#sizeRow(was.element, heightPx);
                    if (was.marks === marks && was.current === current) {
                        ended(was.highlightEnd);
                        next.set(key, was);
                        for (const slot of was.slots) used.add(slot);
                        into.push(was.element);
                        headingState(index, into);
                        return;
                    }
                    // A new search judges the row's cells again, and paints the row again only where its marks
                    // moved (ADR-0332 §4, ADR-0003).
                    if (this.#matchedIn(row, scrollable, marks, current, merged.pieces) === was.matched) {
                        ended(was.highlightEnd);
                        next.set(key, { ...was, marks, current });
                        for (const slot of was.slots) used.add(slot);
                        into.push(was.element);
                        headingState(index, into);
                        return;
                    }
                }
                const kind = this.#options.rowKind === undefined ? 'detail' : this.#options.rowKind(row);
                const rowPaint: RowPaint<Row> = { key, chosen: chosenHere, marked, open, toggleName, depth, used, slots: [], appearance, kind, heading, headingGap, now, highlightEnd: undefined, heightPx, followsHeight: false,
                    pieces: this.#overhangs(row, index, scrollable), overhung: [], merged: merged.pieces, repeated: repeated.cells };
                const { element, matched } = this.#rowElement(row, index, scrollable, marks, current, rowPaint, stripe);
                this.#sizeRow(element, heightPx);
                ended(rowPaint.highlightEnd);
                repaint.owed = true;
                // A key met twice in one pass was refused above (`paintedKey`), so each painted row is kept by its own.
                next.set(key, {
                    element, row, index, styles: this.#styles, columns: this.#options.columns, placeholder: this.#placeholderMode, scrollable,
                    marks, current, matched, paint, appearance, chosen, slots: rowPaint.slots, marked, open, depth, toggleColumn: toggle?.column, toggleName, rowKind: this.#options.rowKind, stripe,
                    heading, headingGap, headingStyle, headingGrip, fitting: this.#rowFitting, widths: this.#cellWidths, laidOutAtPx: rowPaint.followsHeight ? heightPx : undefined,
                    highlightEnd: rowPaint.highlightEnd, overhung: rowPaint.overhung, merged: merged.key, repeats: repeated.key,
                });
                into.push(element);
                headingState(index, into);
            };
            // The panel open under a row, after it (ADR-0876): with its content once its row is in hand and the rows are not flung
            // past, unless it has it already or F6 asked the keyboard into it.
            const panels = this.#rowPanelHeightsNow();
            const panelPass = panels === undefined ? undefined : this.#rowPanelPass();
            const panelAt = (index: number, into: HTMLElement[], held: boolean): void => {
                const heightPx = panels?.heightOf(index);
                if (panelPass === undefined || heightPx === undefined) return;
                const row = this.#rowAt(index)?.row;
                const key: unknown = row === undefined ? undefined : distinctKeyOf(row, index, rowKey);
                into.push(row === undefined || (this.#placeholderMode && !held && index !== this.#rowPanelFocusOwed?.row && !this.#rowPanels.isFilled(key))
                    ? this.#rowPanels.room(index, heightPx, panelPass) : this.#rowPanels.paint(key, row, index, heightPx, panelPass));
            };
            if (topRows !== undefined) {
                for (let index = topRows.start; index < topRows.start + topRows.count; index++) {
                    paintAt(index, topHeld, true, topRows.start);
                    panelAt(index, topHeld, true);
                }
            }
            for (const held of heldBands) paintAt(held.row, held.rows, true, held.row);
            if (visible !== undefined) {
                for (let index = visible.start; index < sliceEnd; index++) {
                    // A group row held that has not left the slice yet leaves its room there, so the rows after it stand
                    // where they were (ADR-0711).
                    const place = this.#heldRows.indexOf(index);
                    if (place !== -1) {
                        rows.push(this.#rowRoom(place, placement.throughPx(index, index)));
                        panelAt(index, rows, false);
                        continue;
                    }
                    if (index < (topRows?.count ?? 0) || (bottomRows !== undefined && index >= bottomRows.start)) continue; // oxlint-disable-line ex-grid/no-stand-in-default -- no top band holds no row
                    paintAt(index, rows, false, inSight);
                    panelAt(index, rows, false);
                }
            }
            if (bottomRows !== undefined) {
                for (let index = bottomRows.start; index < bottomRows.start + bottomRows.count; index++) {
                    paintAt(index, bottomHeld, true, bottomRows.start);
                    panelAt(index, bottomHeld, true);
                }
            }
            if (visible !== undefined) this.#keepRowPanel(doc.activeElement, visible, panels, rows);
        }
        this.#painted = next;
        this.#hideEditedOverhang();
        this.#showMergeNaming();
        this.#armHighlightTimer(earliestHighlight);
        this.#placeholders = nextPlaceholders;
        // A header that gained or lost a row moves every row's place in the tree, the rows painted before it did among them.
        const headerRows = this.#headerRowCount;
        if (this.#rowsPaintedUnder !== undefined && this.#rowsPaintedUnder !== headerRows) {
            for (const { element, index } of next.values()) writeAttribute(element, 'aria-rowindex', String(headerRows + index + 1));
            for (const [index, element] of nextPlaceholders) writeAttribute(element, 'aria-rowindex', String(headerRows + index + 1));
        }
        this.#rowsPaintedUnder = headerRows;
        this.#headingStates = nextStates;
        if (this.#options.cellPaint.cellAppearance !== undefined) this.#appearances.end();
        this.#paintAppearanceStyle();
        // In order, moving only what is out of place, so a row that stays is not touched (ADR-0003). A
        // selection layer coming or going paints no cell.
        const isLayer = (node: ChildNode): boolean =>
            node === this.#shadeLayer || node === this.#pinnedLayer || node === this.#selectionLayer || node === this.#keyFieldLayer
            || node === this.#rowMarkLayer || node === this.#editorPinned || node === this.#edit?.element || node === this.#referenceText?.cell.element
            || node === this.#rows || this.#headingStateElements.has(node) || [this.#bandTop, this.#bandBottom, ...this.#heldBands].some(band => node === band.shadeLayer
                || node === band.pinnedLayer || node === band.selectionLayer || node === band.rowMarkLayer || node === band.editorPinned
                || node === band.rows);
        // The shade layer gone is taken out first, or every row after it would be moved past it.
        if (!layers.includes(this.#shadeLayer)) this.#shadeLayer.remove();
        // The Heading Mark's layer likewise: a Selection cleared would otherwise move every row past it.
        if (rowMarks.length === 0) this.#rowMarkLayer.remove();
        if (field.length === 0) {
            // A grid that stopped editing hands the keyboard to its grid element as the field goes, or DOM focus would
            // fall to the page (ADR-0080, ADR-0610). Taken once the field is gone, which the element's focus would hand on.
            const held = doc.activeElement === this.#keyField;
            this.#keyFieldLayer.remove();
            // A composition the field took with it is over, whether or not the browser says so.
            this.#composing = false;
            this.#imeKeyTold = false;
            this.#settleKeyField();
            if (held) this.#table.focus({ preventScroll: true });
        }
        // Moving a focused field blurs it: the editor taken into or out of the pinned anchor keeps the keyboard.
        const editing = this.#edit;
        const editorHeld = editing !== undefined && isA(doc.activeElement, 'HTMLElement') && this.#inEditor(editing, doc.activeElement)
            ? doc.activeElement : undefined;
        if (!editor.includes(this.#editorPinned)) this.#editorPinned.remove();
        for (const band of [this.#bandTop, this.#bandBottom, ...this.#heldBands]) if (!editor.includes(band.editorPinned)) band.editorPinned.remove();
        // The Keyboard Field moved into or out of a band keeps the keyboard, as the editor does (ADR-0600, ADR-0080).
        const fieldHeld = doc.activeElement === this.#keyField;
        // Takes a node out of its container, and answers what followed it.
        const takeOut = (leaving: ChildNode): ChildNode | null => {
            const after = leaving.nextSibling;
            leaving.remove();
            if (!isLayer(leaving)) repaint.owed = true;
            return after;
        };
        const arrange = (container: HTMLElement, children: readonly HTMLElement[]): void => {
            let at: ChildNode | null = container.firstChild;
            const stays = (node: ChildNode): boolean => children.some(child => child === node);
            for (const row of children) {
                // What leaves goes before a row is put in front of it: a row that stays would be moved past it instead,
                // the browser drops the click of a press that began on a row since moved, and what is scrolled inside a
                // Row Panel would lose its place (ADR-0876).
                while (at !== null && at !== row && !stays(at)) at = takeOut(at);
                if (at === row) {
                    at = at.nextSibling;
                } else {
                    container.insertBefore(row, at);
                    if (!isLayer(row)) repaint.owed = true;
                }
            }
            while (at !== null) at = takeOut(at);
        };
        // A row leaving a band for the scrolling rows, or the other way, is taken out of the one before it is put in
        // the other, so each container is arranged once.
        arrange(this.#bandTop.rows, topHeld);
        arrange(this.#bandBottom.rows, bottomHeld);
        for (const held of heldBands) arrange(held.band.rows, held.rows);
        arrange(this.#rows, rows);
        arrange(this.#bandTop.element, topChildren);
        arrange(this.#bandBottom.element, bottomChildren);
        for (const held of heldBands) arrange(held.band.element, held.children);
        arrange(viewport, viewportChildren);
        // What the grid element owns, in the order the rows are read: the header, then each box that stands (ADR-0610).
        // Only elements in the DOM are named, so the reference never points at a missing id (ADR-0033).
        const owned = [this.#header.element, this.#filterRow.element, this.#bandTop.rows, ...heldBands.map(held => held.band.rows), this.#rows, this.#bandBottom.rows].filter(box => box.isConnected && this.#spacer.contains(box));
        this.#write(this.#table, 'table', 'aria-owns', owned.map(box => box.id).join(' '));
        if (fieldHeld && field.length > 0 && doc.activeElement !== this.#keyField) this.#keyField.focus({ preventScroll: true });
        if (editorHeld !== undefined && doc.activeElement !== editorHeld) editorHeld.focus({ preventScroll: true });
        if (repaint.owed) this.#paintId += 1;
        this.#write(viewport, 'viewport', 'data-ex-paint', String(this.#paintId));
        this.#paintedUnder = { sequence: this.#sequence(), source: this.#source };
        this.#mountTemplates(used);
        this.#rowPanels.settle();
        this.#enterRowPanelOwed();
        // Given back once the content stands: a control mounted again in its place is a new one, and the keyboard
        // it held comes back to the grid rather than falling to the page.
        if (slotHeld !== undefined && doc.activeElement !== slotHeld) {
            if (slotHeld.isConnected) slotHeld.focus({ preventScroll: true });
            else if (!this.#root.contains(doc.activeElement)) this.#takeKeyboard();
        }
    }

    // What this pass paints its Row Panels by (ADR-0876).
    #rowPanelPass(): RowPanelPass<Row> {
        const named = (this.#options.rowToggle === undefined ? undefined : this.#options.columns.find(({ column }) => column.name === this.#options.rowToggle?.column))
            ?? this.#options.columns.find(({ paintsValue }) => paintsValue);
        return {
            ...this.#rowPanelEdges(), columnCount: this.#options.columns.length, headerRowCount: this.#headerRowCount,
            labelOf: row => filledWords(this.#labelOf(gridLabelIds.rowPanel), { label: named === undefined ? '' : textFor(named.column, named.column.value(row)) }),
        };
    }

    #rowPanelEdges(): RoomEdges {
        const { geometry } = this.#styles;
        return { widthPx: geometry.viewportWidthPx, heldPx: geometry.pinnedWidthPx, heldEndPx: geometry.pinnedTrailingWidthPx };
    }

    // The panel the keyboard is in stays, wherever its row has been scrolled to, at its own place among the rows: what is
    // typed in it would otherwise be thrown away by a turn of the wheel, and nobody told (ADR-0876 section 4).
    #keepRowPanel(active: Element | null, visible: RowRange, panels: RowHeights | undefined, rows: HTMLElement[]): void {
        const placement = this.#placement;
        const { rowKey } = this.#source;
        const kept = this.#rowPanels.keep(active, this.#rowPanelEdges(), (key, was) => {
            const held = this.#rowAt(was)?.row;
            const index = held !== undefined && distinctKeyOf(held, was, rowKey) === key ? was
                : rowKey === undefined ? undefined : this.#positionOfKey(key as RowKey, was); // oxlint-disable-line typescript/no-unsafe-type-assertion -- what a source with a Row Key keeps its rows by is that key
            const heightPx = index === undefined ? undefined : panels?.heightOf(index);
            if (index === undefined || heightPx === undefined) return undefined;
            const above = index < visible.start;
            const topPx = placement.throughPx(visible.start, index);
            // Under a compressed scroll the rows' places are the painted ones' alone (ADR-0053), so one below them stands
            // above instead, where nothing it does makes the content longer.
            return { index, above, heightPx, topPx: this.#geometry?.isCompressed === true && !above ? -heightPx : topPx };
        });
        if (kept === undefined) return;
        if (kept.above) rows.unshift(kept.element);
        else rows.push(kept.element);
    }

    // F6 with the Focus on a row whose panel is open (ADR-0876 section 6): the row is brought into view, and the pass that
    // paints its panel puts the keyboard there, the inputs made meanwhile waiting for it (ADR-0240). A row not yet in hand is
    // brought into view and no more: what a key typed after this one does would otherwise hang on when the row comes. Answers
    // whether the key was the grid's.
    #enterRowPanel(): boolean {
        this.#reconcileSelection();
        const focus = this.#held.selection.focus;
        if (focus === undefined || this.#rowPanelHeightsNow()?.heightOf(focus.row) === undefined) return false;
        this.#rowPanelFocusOwed?.entered();
        this.#rowPanelFocusOwed = undefined;
        if (this.#rowAt(focus.row) !== undefined) {
            void this.inOrder(() => new Promise<void>(resolve => { this.#rowPanelFocusOwed = { row: focus.row, entered: resolve }; }));
        }
        this.#reveal(focus);
        return true;
    }

    // The pass that F6 asked for has painted the panel: its first control takes the keyboard, or the panel itself where it has
    // none, and the arrows then scroll it. The browser brings what takes it into view, below the row, which was. Content a
    // framework still renders is waited for, the panel holding the keyboard. Rows that moved before the pass take the request
    // with them. Whatever came of it, the inputs held since F6 are taken then.
    #enterRowPanelOwed(): void {
        const owed = this.#rowPanelFocusOwed;
        if (owed === undefined) return;
        this.#rowPanelFocusOwed = undefined;
        const panel = this.#held.selection.focus?.row === owed.row ? this.#rowPanels.at(owed.row) : undefined;
        if (panel === undefined || !this.#keyboardHere()) {
            owed.entered();
            return;
        }
        const { slot, rendered } = panel;
        if (rendered === undefined) {
            enterPanel(slot);
            owed.entered();
            return;
        }
        slot.focus();
        const enter = async (): Promise<void> => {
            try {
                await rendered;
                if (slot.ownerDocument.activeElement === slot) enterPanel(slot);
            } finally {
                owed.entered();
            }
        };
        void enter();
    }

    // The keyboard comes back from the panel under a row: to the Focus on that row, in the column it was in (ADR-0876).
    #leaveRowPanel(row: number): void {
        this.#reconcileSelection();
        const focus = this.#held.selection.focus;
        if (focus?.row !== row && this.#options.columns.length > 0) {
            this.#apply(Selection.empty.click(cellPosition(row, focus === undefined ? 0 : focus.column), this.#extent));
        }
        this.#interactive = undefined;
        const target = this.#held.selection.focus;
        if (target !== undefined) this.#reveal(target);
        this.#takeKeyboard();
    }

    // The room a held group row leaves among the scrolling rows, a row's height of nothing (ADR-0711).
    #rowRoom(place: number, heightPx: number): HTMLElement {
        for (let at = this.#rowRooms.length; at <= place; at++) {
            const room = this.#root.ownerDocument.createElement('div');
            room.className = 'ex-row-room';
            room.setAttribute('aria-hidden', 'true');
            this.#rowRooms.push(room);
        }
        const room = itemAt(this.#rowRooms, place);
        this.#sizeRow(room, heightPx);
        return room;
    }

    // A row's own height, written on its element where it is not the grid's (ADR-0870): the property itself and not a
    // Geometry Token, which a grid mounted inside one of the row's cells would inherit. Its first line stands where a row
    // of the grid's height has it, and in the middle of one shorter than that.
    #sizeRow(element: HTMLElement, heightPx: number): void {
        const basePx = this.#options.metrics.rowHeightPx;
        const height = heightPx === basePx ? '' : `${String(heightPx)}px`;
        if (element.style.height === height) return;
        element.style.height = height;
        element.style.lineHeight = heightPx < basePx ? height : '';
    }

    // The Template cells' content, once the rows stand in the DOM (ADR-0020): a slot no longer painted has its
    // content taken away, a slot owed a mount is mounted, and a focus request is handed to the cell it was
    // made for on the pass that paints it, then gone (ADR-0037).
    #mountTemplates(used: ReadonlySet<MountedTemplate<Row>>): void {
        for (const [key, byColumn] of this.#templates) {
            for (const [name, mounted] of byColumn) {
                if (used.has(mounted)) continue;
                byColumn.delete(name);
                this.#unmount(mounted);
            }
            if (byColumn.size === 0) this.#templates.delete(key);
        }
        const handed = this.#focusRequestHanded(used);
        for (const mounted of used) {
            if (mounted.cell === undefined && mounted !== handed?.mounted) this.#mount(mounted, 0);
        }
        if (handed !== undefined) this.#mount(handed.mounted, handed.number);
    }

    // The slot this pass hands the focus request to, and the request, which is then gone: the Focus's cell,
    // once it is painted. A Focus moved first takes the request with it: nothing may take the keyboard for a
    // cell the user left.
    #focusRequestHanded(used: ReadonlySet<MountedTemplate<Row>>): { readonly mounted: MountedTemplate<Row>; readonly number: number } | undefined {
        const request = this.#focusRequest;
        if (request === undefined) return undefined;
        const focus = this.#held.selection.focus;
        if (focus === undefined || !sameCell(focus, request.cell)) {
            this.#focusRequest = undefined;
            return undefined;
        }
        const held = this.#rowAt(focus.row);
        if (held === undefined || !this.#cellIsPainted(focus)) return undefined;
        this.#focusRequest = undefined;
        const rowKey = this.#source.rowKey;
        const mounted = this.#templates.get(rowKey === undefined ? held.row : rowKey(held.row))?.get(itemAt(this.#options.columns, focus.column).column.name);
        return mounted !== undefined && used.has(mounted) ? { mounted, number: request.number } : undefined;
    }

    // Mounts a Template cell's content into its slot, taking away what was mounted there first (ADR-0020).
    #mount(mounted: MountedTemplate<Row>, focusRequest: number): void {
        this.#unmount(mounted);
        const cell: GridTemplateCell<Row> = Object.freeze({
            row: mounted.row, column: mounted.column, focusRequest, takeKeyboard: this.#takeKeyboardFor,
        });
        mounted.cell = cell;
        const unmount: unknown = mounted.template(mounted.slot, cell);
        if (!isUnmount(unmount)) {
            throw new TypeError(`Column '${mounted.column}': a template answers the function that takes its content away, not ${typeof unmount} (ADR-0020).`);
        }
        mounted.unmount = unmount;
    }

    #unmount(mounted: MountedTemplate<Row>): void {
        const unmount = mounted.unmount;
        mounted.unmount = undefined;
        mounted.cell = undefined;
        unmount?.();
    }

    // A Template cell's content asking for the keyboard (ADR-0037): granted only while it is still this grid's,
    // DOM focus inside its root or on nothing (ADR-0204). A container hands it to its first enabled text field,
    // with its text selected, or else to its first enabled control.
    readonly #takeKeyboardFor = (control: HTMLElement): void => {
        if (!isA(control, 'HTMLElement')) {
            throw new TypeError('takeKeyboard is handed the element that takes the keyboard.');
        }
        // Content taken away since, or a grid gone, has nothing to hand the keyboard to.
        if (this.#destroyed || !control.isConnected) return;
        if (!this.#viewport.contains(control)) {
            throw new RangeError('takeKeyboard is handed a control inside its own cell: this grid hands the keyboard only within its rows.');
        }
        const { target, field } = keyboardTargetIn(control, 'takeKeyboard');
        // Only while the keyboard is still the grid's (ADR-0204).
        if (!this.#keyboardHere()) return;
        target.focus({ preventScroll: true });
        field?.select();
    };

    // The Keyboard Field's box and state (ADR-0080): over the Focus, or the first painted cell with none, and
    // read-only over a cell that typing would not open, so an IME stays off there.
    #paintKeyField(): HTMLElement {
        const focus = this.#held.selection.focus;
        const over = focus ?? this.#firstVisibleCell();
        const span = over === undefined ? undefined : this.#fieldSpan(over);
        // Over a Pinned Row the field stands in its band, laid out against the rows the band holds (ADR-0600).
        const band = over === undefined ? undefined : this.#bandOf(over.row);
        this.#keyFieldBand = band;
        const box = keyFieldBox(span, this.#styles.geometry, this.#placement, band === undefined ? this.#visible : this.#bandRows(band));
        this.#write(this.#keyFieldLayer, 'keyFieldLayer', 'class', box.pinned ? 'ex-key-field-layer ex-key-field-held' : 'ex-key-field-layer');
        // Its scroll margin is what covers the scroller's box (#scrollClearance): the browser, scrolling the field
        // into view as it takes the keyboard, brings the Focus in clear of the band and the Pinned Columns. Not
        // while an edit is open, when the scroller's padding says it: the two together would clear them twice.
        // It is in the grid's font whatever its cell's is: what an IME composes in it is the editor's at once.
        const row = over === undefined ? undefined : this.#rowAt(over.row)?.row;
        const style = over === undefined || row === undefined || span === undefined ? box.style : box.style
            + this.#textPlaceStyle(row, itemAt(this.#options.columns, over.column).column, this.#placement.throughPx(span.topRow, bottomRow(span)), this.#options.metrics.rowHeightPx, this.#fieldWidthPx(over));
        this.#write(this.#keyField, 'keyField', 'style', this.#edit === undefined ? `${style}; scroll-margin: ${this.#scrollClearance(over, box.pinned)}` : style);
        this.#write(this.#keyField, 'keyField', 'readonly', this.#keyFieldTakesText() ? undefined : '');
        return this.#keyFieldLayer;
    }

    // Whether the Keyboard Field takes text: with a Focus, only where typing opens an edit, so an IME stays off elsewhere. One
    // composing keeps what it takes until it ends, when its text is judged as typed text is (ADR-0080).
    #keyFieldTakesText(): boolean {
        const focus = this.#held.selection.focus;
        return this.#composing || focus === undefined || this.#takesTyping(focus);
    }

    // The widths a cell's text is judged by, made as the grid took its options.
    get #widths(): CellWidths {
        return defined(this.#cellWidths, 'the widths a cell is judged by');
    }

    // A cell's appearance as the Consumer answers it, checked, for a cell asked about by itself.
    #appearanceOf(row: Row, column: GridColumn<Row>): CellAppearance | undefined {
        const { cellAppearance } = this.#options.cellPaint;
        return cellAppearance === undefined ? undefined : checkedAppearance(cellAppearance(row, column));
    }

    // The Cell Editor's Font and Fill (ADR-0050, item 15): the Consumer's editor appearance where it declares one,
    // the cell's own otherwise, so the editor reads like the cell it covers. The Borders stay the cell's.
    #editorLook(edit: OpenEdit<Row>): string | undefined {
        const appearance = this.#editorAppearance(edit);
        return appearance === undefined ? undefined : this.#appearances.styles.editorClassFor(appearance);
    }

    #editorAppearance(edit: OpenEdit<Row>): CellAppearance | undefined {
        const declared = this.#options.cellPaint.editorAppearance ?? this.#options.cellPaint.cellAppearance;
        if (declared === undefined) return undefined;
        const { cell } = edit;
        // Away, the rows shown are another set's: the look is the edit's own row's (ADR-0331 §5).
        const row = this.#away(edit) ? edit.awayRow ?? edit.openedOn : this.#rowAt(cell.row)?.row ?? edit.openedOn;
        return checkedAppearance(declared(row, itemAt(this.#options.columns, cell.column).column));
    }

    // The Cell Editor (ADR-0010): one input floated over its cell, never inside a row, which would break the
    // rows' skipping (ADR-0003). Over a Pinned Column it rides a sticky anchor as the pinned layer does. A
    // row it followed out of view leaves it open and unseen on the first painted row (ADR-0011).
    #paintEditor(): readonly HTMLElement[] {
        const edit = this.#edit;
        this.#editorBand = undefined;
        if (edit === undefined) return [];
        const { element } = edit;
        // The coloured text stands under the core's own field only: a Chrome's field is drawn in a look the layer is not
        // measured against (ADR-0057, ADR-0390).
        const layers = this.#referenceTextLayers();
        const layer = edit.slot === undefined ? layers?.cell.element : undefined;
        // Over a Pinned Row the editor stands in its band, laid out against the rows the band holds (ADR-0600).
        const band = edit.dialog !== undefined || this.#away(edit) ? undefined : this.#bandOf(edit.cell.row);
        this.#editorBand = band;
        const visible = band === undefined ? this.#visible : this.#bandRows(band);
        if (edit.dialog !== undefined) {
            // In the editing dialog the field takes the dialog's width, wherever its cell has scrolled (ADR-0700 section 9).
            const look = this.#editorLook(edit);
            const base = edit.lines ? 'ex-editor ex-editor-framed ex-editor-lines' : 'ex-editor ex-editor-framed';
            writeAttribute(element, 'class', look === undefined ? base : `${base} ${look}`);
            writeAttribute(element, 'style', undefined);
            writeAttribute(element, 'data-ex-cell', `${edit.cell.row} ${edit.cell.column}`);
            if (element.parentNode !== edit.dialog.field) edit.dialog.field.append(element);
        } else if (visible !== undefined) {
            // Away, it takes its column's box on the first painted row, where it holds the keyboard but is neither
            // seen nor pressed (ADR-0011's note of 2026-10-07).
            const away = band === undefined && this.#editorAway(edit.cell, visible);
            const at = away ? cellPosition(visible.start, edit.cell.column) : edit.cell;
            const linePx = Math.max(this.#options.metrics.rowHeightPx, this.#editorWidths(edit).lines.heightPxFor(1));
            const box = defined(cellBox(away ? at : this.#fieldSpan(at), this.#styles.geometry, this.#placement, visible, linePx), 'the box of a cell among the painted rows');
            const look = this.#editorLook(edit);
            // The coloured text's mark is the gate's (#gateReferenceTexts), and is kept here.
            const shown = element.classList.contains('ex-reference-text-shown') ? ' ex-reference-text-shown' : '';
            const base = (away ? 'ex-editor ex-editor-away' : 'ex-editor') + (edit.lines ? ' ex-editor-lines' : '');
            writeAttribute(element, 'class', `${look === undefined ? base : `${base} ${look}`}${shown}`);
            const style = away ? box.style : box.style
                + (edit.lines ? this.#editorLinesStyle(edit, band === undefined) : this.#editorLineStyle(edit, band === undefined));
            writeAttribute(element, 'style', style);
            writeAttribute(element, 'data-ex-cell', `${at.row} ${at.column}`);
            if (layer !== undefined) {
                // The coloured text takes the editor's box and look, so its characters stand where the field's do.
                const under = `ex-reference-text ex-reference-text-cell${edit.lines ? ' ex-reference-text-lines' : ''}${away ? ' ex-editor-away' : ''}`;
                writeAttribute(layer, 'class', look === undefined ? under : `${under} ${look}`);
                writeAttribute(layer, 'style', style);
            }
        }
        // A checkbox's write shows no field unless it is held: its text is the grid's own words for a boolean (ADR-0850).
        element.classList.toggle('ex-editor-unseen', edit.error === undefined && !this.#typesInto(edit.cell));
        // A Reject or a refusal is said at the editor's field, which the message describes (ADR-0034). The field is
        // named by the cell it edits, which it stands outside the rows of, and described by its mode (ADR-0580): a
        // Chrome's field as the core's own, the Chrome's words resolved by id.
        const field = this.#editorField(edit);
        if (field !== undefined) {
            writeAttribute(field, 'aria-invalid', edit.error === undefined ? undefined : 'true');
            writeAttribute(field, 'aria-describedby', edit.error === undefined ? undefined : this.#message.id);
            writeAttribute(field, 'aria-label', this.#labelOf(gridLabelIds.cellEditor)
                .replaceAll('{column}', itemAt(this.#options.columns, edit.cell.column).header).replaceAll('{row}', this.#rowNumbered(edit.cell.row)));
            writeAttribute(field, 'aria-description', this.#labelOf(editorModeLabelIds[edit.mode]));
        }
        edit.slot?.review();
        if (edit.dialog !== undefined) return [];
        if (this.#styles.geometry.isHeld(edit.cell.column)) {
            const anchor = band === undefined ? this.#editorPinned : band.editorPinned;
            if (element.parentNode !== anchor) anchor.append(element);
            if (layer !== undefined && layer.nextSibling !== element) anchor.insertBefore(layer, element);
            return [anchor];
        }
        return layer === undefined ? [element] : [layer, element];
    }

    // What the place of a cell's text adds to the box of a field laid over it (ADR-0873), so that its one line stands where
    // the cell's does: how far down it is in a row taller than the others, and its indent. A field's text is aligned to
    // the left whatever its cell's is, so an indent from the right moves nothing in it.
    #textPlaceStyle(row: Row, column: GridColumn<Row>, heightPx: number, linePx: number, widthPx: number): string {
        if (this.#options.cellPaint.cellLayout === undefined) return '';
        const layout = this.#options.cellPaint.layoutOf(row, column);
        const shiftPx = textShiftPx(this.#fieldVertical(layout, heightPx), heightPx, linePx);
        const indentPx = this.#editorIndentPx(row, column, layout, widthPx);
        return (shiftPx === 0 ? '' : `; padding-top: ${shiftPx}px; padding-bottom: ${heightPx - linePx - shiftPx}px`)
            + (indentPx === 0 ? '' : `; padding-left: ${this.#options.metrics.cellPaddingXPx + indentPx}px`);
    }

    // What a cell's text adds to the box of the editor of one line over it. One in a font larger than its row holds is as
    // tall as a line of it, over the rows beside its own (ADR-0875 section 6).
    #editorLineStyle(edit: OpenEdit<Row>, grows: boolean): string {
        const linePx = this.#editorWidths(edit).lines.heightPxFor(1);
        const { heightPx, style } = this.#editorHeight(edit, linePx, grows);
        const row = this.#rowAt(edit.cell.row)?.row ?? edit.openedOn;
        return (linePx > this.#options.metrics.rowHeightPx ? `; line-height: ${Math.min(linePx, heightPx)}px` : '')
            + this.#textPlaceStyle(row, itemAt(this.#options.columns, edit.cell.column).column, heightPx, linePx, this.#fieldWidthPx(edit.cell)) + style;
    }

    // The widths the editor's text is laid out by: those of the font it is shown in, its cell's own where that has one.
    #editorWidths(edit: OpenEdit<Row>): TextWidths {
        return this.#widths.of(this.#editorAppearance(edit));
    }

    // How tall an editor whose text asks for `neededPx` stands: its cell's height, or that much where it grows over the rows
    // below and, past the Viewport's bottom edge, up. It is counted, as a row's height is, never measured. In a band of
    // Pinned Rows, which clips, it keeps its cell's height.
    #editorHeight(edit: OpenEdit<Row>, neededPx: number, grows: boolean): { readonly heightPx: number; readonly style: string } {
        const span = this.#fieldSpan(edit.cell);
        const cellPx = this.#placement.throughPx(span.topRow, bottomRow(span));
        const geometry = this.#geometry;
        if (!grows || geometry === undefined) return { heightPx: cellPx, style: '' };
        const cellTopPx = geometry.viewportTopPxOf(edit.cell.row, this.#scrollTopPx);
        const roomPx = this.#visibleHeightPx - this.#bandHeightPx;
        const heightPx = Math.max(cellPx, Math.min(neededPx, roomPx));
        if (heightPx === cellPx) return { heightPx, style: '' };
        const raisedPx = Math.max(0, Math.min(cellTopPx + heightPx - roomPx, cellTopPx));
        return { heightPx, style: `; height: ${heightPx}px${raisedPx > 0 ? `; margin-top: ${-raisedPx}px` : ''}` };
    }

    // The cells a field over the cell `at` covers: its own, or its Merged Cell's (ADR-0877). One that runs on below the Pinned
    // Rows is covered in their band alone, which clips the field, so that what is typed never scrolls away from it.
    #fieldSpan(at: CellPosition): SelectionRange {
        const span = this.#spanOf(at);
        const band = this.#bandOf(at.row);
        const rows = band === undefined ? undefined : this.#bandRows(band);
        if (rows === undefined) return span;
        const rowCount = Math.min(span.rowCount, rows.start + rows.count - span.topRow);
        return rowCount === span.rowCount ? span : { ...span, rowCount };
    }

    // Where a field's text stands down a cell `heightPx` tall: where its cell's does, and at the top of a Merged Cell taller
    // than the room there is, whose middle and bottom are out of sight (ADR-0877).
    #fieldVertical(layout: CellLayout, heightPx: number): GridVerticalAlign {
        return heightPx > this.#visibleHeightPx - this.#bandHeightPx ? 'top' : layout.vertical;
    }

    // The width declared for the cell a field lies over, or for its Merged Cell (ADR-0877).
    #fieldWidthPx(at: CellPosition): number {
        const span = this.#state.mergedCells?.at(at);
        return span === undefined ? itemAt(this.#options.columns, at.column).spec.resolveWidthPx(itemAt(this.#autoWidths, at.column)) : declaredWidthPxOf(span, this.#styles.geometry);
    }

    // The indent a field over a cell `widthPx` wide keeps at its left: its cell's, where the cell's text is aligned there.
    #editorIndentPx(row: Row, column: GridColumn<Row>, layout: CellLayout, widthPx: number): number {
        const { cellType } = this.#options.cellPaint;
        const align = this.#options.cellPaint.alignOf(row, column);
        const numeric = hashesWhenOverflowing(cellType === undefined ? column.type : cellType(row, column));
        if (align !== 'left' && (align !== 'auto' || numeric)) return 0;
        return indentWithin(this.#options.cellPaint.indentPxOf(row, column, layout), this.#options.metrics.cellMetrics.contentWidthPx(widthPx), this.#options.metrics.cellMetrics.fullWidthPx);
    }

    // What an editor of lines adds to its cell's box (ADR-0879): its lines a pitch apart from where the cell's first stands,
    // and room for all of them; past the room there is, it scrolls.
    #editorLinesStyle(edit: OpenEdit<Row>, grows: boolean): string {
        const { lines, lineMetrics } = this.#editorWidths(edit);
        const { column } = itemAt(this.#options.columns, edit.cell.column);
        const widthPx = this.#fieldWidthPx(edit.cell);
        const row = this.#rowAt(edit.cell.row)?.row ?? edit.openedOn;
        const layout = this.#options.cellPaint.layoutOf(row, column);
        const indentPx = this.#editorIndentPx(row, column, layout, widthPx);
        const count = lineCount(this.#editorText(edit), lineMetrics.contentWidthPx(widthPx) - indentPx - edgePx, lineMetrics, Number.POSITIVE_INFINITY);
        const neededPx = lines.heightPxFor(count);
        const { heightPx, style } = this.#editorHeight(edit, neededPx, grows);
        // Where its cell's lines stand (ADR-0873), and at the top where there is no room for all of them.
        const topPx = lines.topPxFor(count, heightPx, neededPx > heightPx ? 'top' : this.#fieldVertical(layout, heightPx));
        return `; --ex-line-pitch: ${lines.linePitchPx}px; --ex-lines-top: ${topPx}px; padding-bottom: 0px`
            + (indentPx === 0 ? '' : `; padding-left: ${this.#options.metrics.cellPaddingXPx + indentPx}px`) + style;
    }

    // Whether the editor, or a message, is away from the rows painted (ADR-0011), or under a pager from the page: the
    // row just before a page is on the page before, and never scrolls into this one (ADR-0015).
    #editorAway(at: CellPosition, painted: RowRange): boolean {
        // Away among another set's rows, its cell is none of the rows painted (ADR-0331 §5).
        const edit = this.#edit;
        if (edit !== undefined && this.#away(edit)) return true;
        // A Pinned Row stands in its band wherever the rows have scrolled (ADR-0600).
        if (this.#bandOf(at.row) !== undefined) return false;
        const page = this.#pageRows();
        return editorAway(at, painted) || (page !== undefined && (at.row < page.start || at.row >= page.start + page.count));
    }

    // The message an editor is held with, or the one a flagged cell says while no edit is open (ADR-0034): below
    // its cell, never over the value it complains about, and only while that cell is painted.
    #paintMessage(): void {
        const edit = this.#edit;
        const geometry = this.#geometry;
        const visible = this.#visible;
        // A message names the row and the column it was asked about: rows or columns moved under it take it out of
        // this paint, rather than leave it under a cell it does not describe. The pass has asked the cell again
        // already where it could (#followMessage); mid-drag, or with the row not in hand, it could not.
        const settled = this.#settledMessage;
        // Under a popover hung from a cell or from the header it would cover what the popover offers, so it gives way
        // while one stands, and is back once it closes. The find panel stands while cells are gone through.
        const givesWay = this.#popover !== undefined && this.#popover.kind !== 'find';
        const shown = givesWay || settled?.text === undefined || settled.row === undefined || !this.#messageCurrent(settled) ? undefined
            : { cell: settled.cell, text: settled.text, row: settled.row };
        // An editor's message names the row the Window holds at its cell, or the row it opened on once the Window
        // holds none there, as its verdict is judged against (ADR-0034).
        const said = edit === undefined ? shown
            : edit.error === undefined ? undefined : { cell: edit.cell, text: edit.error, row: this.#rowAt(edit.cell.row)?.row ?? edit.openedOn };
        // In the editing dialog, the message is said in it, under its field (ADR-0700 section 9).
        const dialog = edit?.dialog;
        if (dialog !== undefined && said !== undefined) {
            writeAttribute(this.#message, 'class', 'ex-message ex-message-error ex-message-framed');
            writeAttribute(this.#message, 'style', undefined);
            this.#sayMessage(said.cell, said.text, true, 'normal');
            if (this.#message.parentNode !== dialog.said) dialog.said.append(this.#message);
            return;
        }
        if (geometry === undefined || visible === undefined) {
            this.#hideMessage();
            return;
        }
        if (said === undefined) {
            // While the Consumer is still asked about the cell, its sentence is waited for rather than drawn over.
            const rests = edit !== undefined || this.#dragging || this.#popover !== undefined || this.#settledMessage?.awaited === true ? undefined : this.#restsOn;
            const cut = rests === undefined ? undefined : this.#cutText(rests);
            if (rests === undefined || cut === undefined || (!('header' in rests) && this.#editorAway(rests, visible))) this.#hideMessage();
            else {
                const whole = shownFullText(cut);
                const columnAt = 'header' in rests ? rests.header : this.#spanOf(rests).leftColumn;
                this.#placeMessage('ex-message ex-full-text', columnAt, 'header' in rests ? this.#bandHeightPx
                    : this.#belowCellPx(rests, geometry),
                    this.#options.metrics.cellMetrics.estimatePx(whole));
                this.#sayMessage({ row: 'header' in rests ? -1 : rests.row, column: columnAt }, whole, false, 'normal');
                if (this.#message.parentNode !== this.#root) this.#scroller.after(this.#message);
                this.#hearEscape(true);
            }
            return;
        }
        if (this.#editorAway(said.cell, visible)) {
            this.#hideMessage();
            return;
        }
        // What the cell wears, asked as a painted cell's state is (ADR-0006). The box is the error's only where the
        // message is one: what an editor is held with, or what an Error cell says. Any other sentence describes its
        // cell, and is drawn so that nobody takes it for a Reject (ADR-0034's note of 2026-12-08).
        const askState = this.#options.cellPaint.cellState;
        const cellState = askState === undefined ? 'normal' : askState(said.row, itemAt(this.#options.columns, said.cell.column).column);
        this.#placeMessage(edit !== undefined || cellState === 'error' ? 'ex-message ex-message-error' : 'ex-message', this.#spanOf(said.cell).leftColumn,
            this.#belowCellPx(said.cell, geometry));
        this.#sayMessage(said.cell, said.text, edit !== undefined, cellState);
        if (this.#message.parentNode !== this.#root) this.#scroller.after(this.#message);
    }

    #hideMessage(): void {
        this.#hearEscape(false);
        this.#messageSlot.hide();
        this.#message.remove();
    }

    // Where a message about a cell stands: under its row. A row taller than the others may end past the Viewport's bottom
    // edge, where its message would not be seen, and is held at it (ADR-0870).
    #belowCellPx(cell: CellPosition, geometry: ViewportGeometry): number {
        // Below the whole of a Merged Cell (ADR-0877).
        const span = this.#spanOf(cell);
        const heightPx = geometry.rows.throughPx(span.topRow, bottomRow(span));
        const below = this.#bandHeightPx + geometry.viewportTopPxOf(span.topRow, this.#scrollTopPx) + heightPx;
        return heightPx > this.#options.metrics.rowHeightPx ? Math.min(below, this.#visibleHeightPx) : below;
    }

    // The message's box below the column's cell, kept inside the readable width: moved left by what its text may need, where
    // that is known, and by the widest box otherwise.
    #placeMessage(classes: string, column: number, top: number, needPx = messageMaxWidthPx): void {
        writeAttribute(this.#message, 'class', classes);
        const width = Math.min(messageMaxWidthPx, this.#visibleWidthPx);
        const left = Math.min(Math.max(0, this.#cellLeftPx(column)), Math.max(0, this.#visibleWidthPx - Math.min(width, needPx)));
        writeAttribute(this.#message, 'style', this.#underBar(`left: ${left}px; top: ${top}px; max-width: ${width}px`));
    }

    // Says that no row is there (ADR-0859), in the middle of where they would stand, and once aloud. Nothing is said while an
    // answer is on its way or one failed, since whether there are rows is not known then.
    #paintEmpty(): void {
        const { loading, lastError, filter } = this.#state;
        const nothing = this.#options.showEmptyMessage && this.#totalRows === 0 && !loading && lastError === undefined && this.#options.columns.length > 0;
        if (!nothing) {
            this.#empty.hide();
            return;
        }
        const filtered = filter !== undefined && (filter.where !== undefined || filter.search !== undefined || Object.keys(filter.columns).length > 0);
        const said = this.#labelOf(filtered ? emptyLabelIds.noMatch : emptyLabelIds.noRows);
        const appeared = this.#empty.show(this.#root, this.#scroller, {
            style: this.#underBar(`left: 0; top: ${this.#bandHeightPx}px; width: ${this.#visibleWidthPx}px; height: ${Math.max(0, this.#visibleHeightPx - this.#bandHeightPx)}px`),
            said, clear: filtered ? this.#labelOf(emptyLabelIds.clear) : undefined,
            onClear: () => {
                const { filter: now } = this.#state;
                this.#source.setFilter(now?.opaque === undefined ? undefined : { columns: {}, opaque: now.opaque });
                this.#takeKeyboard();
                this.#invalidate();
            },
        });
        if (appeared) this.#say(said);
    }

    // Writes the message's text, or has the Chrome's cellMessage slot draw it (ADR-0390). The slot's close takes away
    // the flagged cell's message it was mounted for, and nothing after another has taken its place.
    #sayMessage(cell: CellPosition, text: string, editorError: boolean, cellState: CellState): void {
        const mount = this.#options.chrome?.cellMessage;
        if (mount === undefined) {
            // The slot's element goes with its contents, whatever text it was left showing.
            const slotted = this.#message.firstChild === this.#messageSlot.element;
            this.#messageSlot.hide();
            if (slotted || this.#message.textContent !== text) this.#message.textContent = text;
            return;
        }
        const column = itemAt(this.#options.columns, cell.column).column.name;
        const key = JSON.stringify([cell.row, column, text, editorError, cellState]);
        this.#messageSlot.show(mount, key, standing => Object.freeze({
            column, message: text, editorError, cellState,
            close: () => {
                if (this.#destroyed || !standing() || editorError) return;
                if (this.#closeMessage()) this.#invalidate();
            },
        }));
        if (this.#message.firstChild !== this.#messageSlot.element || this.#message.childNodes.length !== 1) {
            this.#message.replaceChildren(this.#messageSlot.element);
        }
    }

    // The editor takes the keyboard once it is painted, while the keyboard is this grid's: on opening, with
    // the caret placed at the end of its text by the core, never left where the browser puts it (ADR-0010).
    // The request waits while the Keyboard Field composes, or a key the IME took there is still being told
    // (ADR-0080); `toward` is where the keyboard is going when the field is being left.
    #focusEditor(toward?: Element): void {
        if (!this.#editorFocusOwed || this.#composing || this.#imeKeyTold) return;
        const edit = this.#edit;
        // A Chrome's field not yet drawn: its contents hand it over once drawn, and the request waits for them.
        if (edit !== undefined && edit.surface === 'cell' && edit.slot !== undefined && edit.slot.field() === undefined) return;
        this.#editorFocusOwed = false;
        if (edit === undefined || !edit.element.isConnected || !this.#keyboardHere(toward)) return;
        // An edit typed in the Formula Bar keeps the keyboard there, its caret where the user put it (ADR-0051).
        const bar = edit.surface === 'bar' ? this.#bar.text : undefined;
        if (bar?.isConnected === true) {
            if (this.#root.ownerDocument.activeElement !== bar) bar.focus({ preventScroll: true });
            return;
        }
        const element = this.#editorField(edit);
        if (element === undefined || this.#root.ownerDocument.activeElement === element) return;
        element.focus({ preventScroll: true });
        element.setSelectionRange(element.value.length, element.value.length);
        showCaret(element, element.value.length);
    }

    // Whether `target` is the editor's: its own field, or anything in the box a Chrome draws it in.
    #inEditor(edit: OpenEdit<Row>, target: EventTarget | null): boolean {
        return isA(target, 'Node') && edit.element.contains(target);
    }

    // The field an edit's text is typed in: the core's own, or the one a Chrome drew, once it has.
    #editorField(edit: OpenEdit<Row>): EditorField | undefined {
        return edit.slot === undefined ? builtInEditor(edit.element) : edit.slot.field();
    }

    // The edit's uncommitted text (ADR-0010).
    #editorText(edit: OpenEdit<Row>): string {
        return edit.slot === undefined ? builtInEditor(edit.element).value : edit.slot.text;
    }

    // The text a commit writes: the field's, which a Chrome must have drawn (ADR-0390).
    #committedText(edit: OpenEdit<Row>): string {
        return edit.slot === undefined ? builtInEditor(edit.element).value : edit.slot.committed();
    }

    // Writes the edit's uncommitted text, as typing in the Formula Bar does (ADR-0051).
    #writeEditorText(edit: OpenEdit<Row>, text: string): void {
        if (edit.slot === undefined) writeField(builtInEditor(edit.element), text);
        else edit.slot.text = text;
    }

    // Whether the row at this position in the whole result wears a stripe: the second, the fourth, …, counted in the
    // result and never on the screen, so a stripe stays with its row however far the Viewport scrolls (ADR-0038).
    #stripeAt(index: number): boolean {
        return this.#options.stripeRows && (index & 1) === 1;
    }

    // A position with no row behind it at all: not even a Pinned Column has anything to paint, and
    // aria-busy, because a value that has not arrived must not read as one (ADR-0004, ADR-0033).
    #placeholderRow(index: number): HTMLElement {
        const element = this.#root.ownerDocument.createElement('div');
        element.className = rowClasses({ kind: 'detail', placeholder: true, stripe: this.#stripeAt(index) });
        element.setAttribute('role', 'row');
        element.setAttribute('aria-rowindex', String(this.#headerRowCount + index + 1));
        element.setAttribute('aria-busy', 'true');
        // A Row Heading is a position's label, so a row that has not arrived still has one (ADR-0050).
        const style = this.#rowHeadingStyle;
        if (style !== undefined) element.append(this.#rowHeadingElement(this.#headingAt(index), style, this.#headingGapAt(index)));
        return element;
    }

    // A painted position's Row Heading label (ADR-0050, item 1), refused where the Consumer answers no text: a
    // heading that read "undefined" would be the band lying about its row.
    #headingAt(index: number): string {
        const label = this.#options.rowHeadings;
        if (label === undefined) throw new Error('Internal: a Row Heading was asked for with no band.');
        const text: unknown = label(index);
        if (typeof text !== 'string') throw new TypeError(`rowHeadings answers a row's label as text, not ${String(text)} (ADR-0050).`);
        return text;
    }

    // The number the grid's words name the row at `index` by (ADR-0731): the Consumer's where it numbers its rows, refused
    // where it is none, else its place in the order, from 1.
    #rowNumberOf(index: number): number {
        const number: unknown = this.#options.rowNumber === undefined ? index + 1 : this.#options.rowNumber(index);
        if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 1) {
            throw new TypeError(`rowNumber answers a row's number, a whole number from 1, not ${String(number)} (ADR-0731).`);
        }
        return number;
    }

    // That number as the words hold it.
    #rowNumbered(index: number): string {
        return String(this.#rowNumberOf(index));
    }

    // A painted position's Heading Gap (ADR-0731), refused where the Consumer answers anything but one of the three.
    #headingGapAt(index: number): HeadingGap | undefined {
        const gaps = this.#options.rowHeadingGaps;
        if (gaps === undefined) return undefined;
        const gap: unknown = gaps(index);
        if (gap !== undefined && gap !== 'before' && gap !== 'after' && gap !== 'both') {
            throw new TypeError(`rowHeadingGaps answers 'before', 'after', 'both' or nothing, not ${typeof gap === 'string' ? gap : typeof gap} (ADR-0731).`);
        }
        return gap;
    }

    // The Row Heading (ADR-0050): first in its row's flow and held at the left edge by the stylesheet. Paint only,
    // and hidden from assistive technology: the row's aria-rowindex already says where it is. Rows left out beside it
    // are marked on its edge (ADR-0731).
    #rowHeadingElement(label: string, style: string, gap: HeadingGap | undefined): HTMLElement {
        const heading = this.#root.ownerDocument.createElement('div');
        heading.className = gap === undefined ? 'ex-row-heading' : `ex-row-heading${headingGapClasses[gap]}`;
        writeStyle(heading, style);
        heading.setAttribute('aria-hidden', 'true');
        heading.textContent = label;
        return heading;
    }

    #rowGrip(): HTMLElement {
        const grip = this.#root.ownerDocument.createElement('div');
        grip.className = 'ex-row-resize-grip';
        this.#rowGrips.add(grip);
        return grip;
    }

    #headingStateElement(): HTMLElement {
        const marker = this.#root.ownerDocument.createElement('div');
        marker.setAttribute('aria-hidden', 'true');
        this.#headingStateElements.add(marker);
        return marker;
    }

    // The rows the Heading Mark marks, made once per Selection and extent, or none while no Row Headings stand
    // (ADR-0008, 2026-10-13).
    #rowHeadingMarks(): RowHeadingMarks | undefined {
        if (this.#rowHeadingStyle === undefined) return undefined;
        const selection = this.#held.selection;
        const extent = this.#extent;
        let marks = this.#rowMarkRuns;
        if (marks === undefined || marks.selection !== selection
            || marks.extent.rowCount !== extent.rowCount || marks.extent.columnCount !== extent.columnCount) {
            marks = { selection, extent, rows: markedRows(selection), whole: wholeRowRuns(selection, extent) };
            this.#rowMarkRuns = marks;
        }
        return marks;
    }

    // The generated stylesheet of a per-cell appearance (ADR-0050, item 15; ADR-0071): one rule per Font, per Fill
    // colour and per line on each side, added the first time a cell asks for one. A stylesheet the root's document
    // adopts, not a `<style>` a Content Security Policy refuses, and after the document's own stylesheets as a `<style>`
    // last in the root was (ADR-0590). Written only when a rule was added.
    #paintAppearanceStyle(): void {
        if (!this.#options.cellPaint.paintsAppearance) {
            this.#appearanceStyle?.detach();
            return;
        }
        const style = this.#appearanceStyle ?? new OwnStyleSheet(this.#root);
        this.#appearanceStyle = style;
        // Rules are only ever added: the stylesheet is written again only when one was.
        const { version, css } = this.#appearances.styles;
        if (version !== this.#appearanceVersion) {
            this.#appearanceVersion = version;
            style.replace(css);
        } else {
            style.follow();
        }
    }

    // A row: the Pinned Columns, then one gap for what is virtualised away to the left, then the scrollable
    // columns on screen (ADR-0004), then a gap for those to the right and the trailing Pinned Columns (ADR-0857). Mid-fling only the pinned cells are painted, and the row says it is busy.
    #rowElement(row: Row, index: number, scrollable: ColumnRange | undefined, marks: MatchMarks<Row> | undefined,
        current: number, paint: RowPaint<Row>, stripe: boolean): { readonly element: HTMLElement; readonly matched: string } {
        const element = this.#root.ownerDocument.createElement('div');
        // A Placeholder keeps its Kind: a group row that blinked into a detail row mid-fling would be the landmark
        // lying about itself (ADR-0024, ADR-0004).
        element.className = rowClasses({ kind: paint.kind, placeholder: this.#placeholderMode, stripe });
        element.setAttribute('role', 'row');
        element.setAttribute('aria-rowindex', String(this.#headerRowCount + index + 1));
        if (this.#options.rowToggle?.depth !== undefined) element.setAttribute('aria-level', String(paint.depth + 1));
        if (this.#placeholderMode) element.setAttribute('aria-busy', 'true');
        if (paint.heading !== undefined && this.#rowHeadingStyle !== undefined) {
            const heading = this.#rowHeadingElement(paint.heading, this.#rowHeadingStyle, paint.headingGap);
            // Its lower edge is dragged where a height is heard (ADR-0871); a row that has not arrived has none.
            if (this.#options.onRowHeightChanged !== undefined) heading.append(this.#rowGrip());
            element.append(heading);
        }
        this.#rowsPainted.set(element, { row, index });
        let matched = '';
        const cell = (c: number, pinned: boolean): HTMLElement => {
            const painted = this.#cell(row, index, c, pinned, marks, current, paint);
            matched += markKey(c, painted.mark);
            return painted.element;
        };
        layLine(this.#root.ownerDocument, this.#styles, scrollable, cell, part => { element.append(part); });
        return { element, matched };
    }

    // The Match Mark a painted cell wears (ADR-0332 §4): only on a cell Find can land on, which a column with
    // no value of its own to search is not, judged by its displayed text where the caller has it.
    // An Action or Mark cell carries no value and is never marked. The reference rule skips a column that is not
    // queryable, as `GridSource.from` finds in none; a Consumer's rule is asked about every other cell, since the
    // Consumer's own Find says where a step lands (ExPivot's report columns are not queryable, and are searched).
    #markOf(row: Row, c: number, marks: MatchMarks<Row> | undefined, current: number, shown?: string): MatchMark {
        const { column, actions, mark } = itemAt(this.#options.columns, c);
        if (marks === undefined || actions.length > 0 || mark || (marks.rule === undefined && column.queryable === false)
            || !marks.matches(row, column, shown)) return 'none';
        return c === current ? 'current' : 'match';
    }

    // The marks a row's painted cells wear, written as #rowElement writes them while it paints.
    #matchedIn(row: Row, scrollable: ColumnRange | undefined, marks: MatchMarks<Row> | undefined, current: number,
        merged: ReadonlyMap<number, MergedPiece>): string {
        let matched = '';
        const holds = (c: number): number => currentIn(merged.get(c), c, current);
        for (let c = 0; c < this.#styles.geometry.pinnedCount; c++) matched += markKey(c, this.#markOf(row, c, marks, holds(c)));
        if (scrollable !== undefined) {
            for (let c = scrollable.start; c < scrollable.start + scrollable.count; c++) matched += markKey(c, this.#markOf(row, c, marks, holds(c)));
        }
        for (let c = this.#styles.geometry.firstTrailing; c < this.#styles.geometry.count; c++) matched += markKey(c, this.#markOf(row, c, marks, current));
        return matched;
    }

    // The columns that show repeated values once (ADR-0878), or none.
    #repeatsNow(): RepeatedValues<Row> | undefined {
        if (this.#repeats?.isOf(this.#options.columns) !== true) this.#repeats = RepeatedValues.of(this.#options.columns);
        return this.#repeats;
    }

    // What a painted row wears of its Value Runs, `top` being the first row in sight where it stands: the band's, or the rows'.
    #repeatsAt(repeats: RepeatedValues<Row> | undefined, row: Row, index: number, top: number): RepeatedRow {
        if (repeats === undefined) return noRepeats;
        // In a tree only from a row at the same depth: a parent's value may be a figure of its children, and would join theirs.
        const depth = depthOf(this.#options.rowToggle, row);
        const beside = (at: number, crossed: number): Row | undefined => {
            const other = this.#runsAcross(crossed) ? this.#rowAt(at)?.row : undefined;
            return other === undefined || depthOf(this.#options.rowToggle, other) !== depth ? undefined : other;
        };
        return repeats.of({ index, row, above: beside(index - 1, index - 1), below: beside(index + 1, index) }, top);
    }

    // Whether a Value Run may go on from the row at a position to the one after it (ADR-0878): not across an open Row Panel, an
    // edge of the Pinned Rows or a page's.
    #runsAcross(index: number): boolean {
        const geometry = defined(this.#geometry, 'the geometry rows are painted by');
        const page = this.#pageRows();
        const next = index + 1;
        return index >= 0 && this.#rowPanelHeightsNow()?.heightOf(index) === undefined && next !== geometry.leadingPinnedCount
            && (geometry.trailingPinnedCount === 0 || next !== geometry.firstTrailingRow) && next !== page?.start
            && (page === undefined || next !== page.start + page.count);
    }

    // The first scrolling row whose first line stands whole below the header, the Pinned Rows and the group rows held there: a row
    // with no more hidden than a quarter of a row of the grid's height, less than stands above a line of text in one (ADR-0878).
    #firstRowInSight(): number {
        const geometry = this.#geometry;
        const visible = this.#visible;
        if (geometry === undefined || visible === undefined) return 0;
        const whollyPastPx = geometry.leadingBandPx + geometry.heldGroupRowsPx(this.#heldRows) - (this.#options.metrics.rowHeightPx / 4);
        let row = visible.start;
        while (row < visible.start + visible.count - 1 && geometry.scrolledTopPxOf(row, this.#scrollTopPx) < whollyPastPx) row += 1;
        return row;
    }

    // The pieces of the texts that run over the row's cells (ADR-0874). A cell that wraps, that holds a toggle, a Cell
    // Button, a Cell Icon or a checkbox beside its text or for it, or that is in a Cell State, keeps its text to itself, and so does a Merged Cell (ADR-0877).
    #overhangs(row: Row, index: number, scrollable: ColumnRange | undefined): ReadonlyMap<number, OverhangPiece> {
        const cellPaint = this.#options.cellPaint;
        if (cellPaint.nearestHeldCell === undefined) return noOverhangs;
        const columns = this.#options.columns;
        const places = this.#columnPlaces?.isOf(columns) === true ? this.#columnPlaces : new ColumnPlaces(columns);
        this.#columnPlaces = places;
        return overhangsOf(row, scrollable, places, {
            columns, geometry: this.#styles.geometry, cellPaint, widths: this.#widths,
            staysIn: (at, resolved, column) => this.#state.mergedCells?.at({ row: index, column }) !== undefined
                || this.#rowFitting?.wrapsCell(at, resolved.column.name) === true || this.#options.rowToggle?.column === resolved.column.name
                || this.#cellButtonRoomPx(at, resolved) > 0 || this.#cellIconRoomPx(at, resolved.column) > 0 || resolved.editor?.kind === 'checkbox'
                || (cellPaint.cellState !== undefined && cellPaint.cellState(at, resolved.column) !== 'normal'),
        });
    }

    // Every cell of a Merged Cell but its first is hidden from assistive technology, save the one that stands for the Focus
    // while the first is scrolled away (ADR-0877 section 5). Told as it stands: no row paints again for it (ADR-0003).
    #showMergeNaming(): void {
        const focus = this.#held.selection.focus;
        const at = focus === undefined ? undefined : this.#cellNaming(focus);
        const naming = focus === undefined || at === undefined || sameCell(at, focus) ? undefined
            : Array.from(this.#painted.values()).find(({ index }) => index === at.row)?.element.querySelector<HTMLElement>(`#${CSS.escape(this.#cellId(at))}`) ?? undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- a querySelector's null is the absence itself
        if (naming === this.#mergeNaming) return;
        this.#mergeNaming?.setAttribute('aria-hidden', 'true');
        naming?.removeAttribute('aria-hidden');
        this.#mergeNaming = naming;
    }

    // While a cell is edited its editor holds its text, so the part of it over the cells beside it is not shown (ADR-0874).
    // The cells are told so as they stand: no row paints again for an edit (ADR-0003).
    #hideEditedOverhang(): void {
        const edit = this.#edit;
        const hidden = new Set<HTMLElement>();
        if (edit !== undefined && !this.#away(edit)) {
            for (const { index, overhung } of this.#painted.values()) {
                if (index === edit.cell.row) for (const { element, of } of overhung) if (of === edit.cell.column) hidden.add(element);
            }
            for (const element of this.#mergedBelowField(edit.cell)) hidden.add(element);
        }
        for (const element of this.#overhangHidden) if (!hidden.has(element)) element.classList.remove('ex-overhang-edited');
        for (const element of hidden) element.classList.add('ex-overhang-edited');
        this.#overhangHidden = hidden;
    }

    // The painted cells of the Merged Cell at `at` that a field over it does not cover (#fieldSpan).
    #mergedBelowField(at: CellPosition): readonly HTMLElement[] {
        const span = this.#spanOf(at);
        const first = span.topRow + this.#fieldSpan(at).rowCount;
        if (first > bottomRow(span)) return [];
        return Array.from(this.#painted.values()).filter(({ index }) => index >= first && index <= bottomRow(span))
            .flatMap(({ element }) => Array.from(element.querySelectorAll<HTMLElement>('.ex-merged')))
            .filter(cell => {
                const column = Number(cell.getAttribute('aria-colindex')) - 1;
                return column >= span.leftColumn && column <= rightColumn(span);
            });
    }

    // The piece of a text that a cell shows (ADR-0874): the text itself in its own cell, and in another's an attribute the
    // stylesheet paints, so that a cell that holds nothing holds no text, to a script or to a screen reader.
    #overhangElement(piece: OverhangPiece, own: boolean, row: Row, heightPx: number): HTMLElement {
        const element = this.#root.ownerDocument.createElement('span');
        const appearance = this.#appearanceOf(row, itemAt(this.#options.columns, piece.of).column);
        const font = appearance === undefined ? undefined : this.#appearances.styles.overhangClassFor(appearance);
        element.className = font === undefined ? 'ex-overhang' : `ex-overhang ${font}`;
        const linePx = this.#widths.of(appearance).lines.heightPxFor(1);
        const shiftPx = textShiftPx(piece.vertical, heightPx, linePx);
        writeStyle(element, `left: ${String(piece.leftPx)}px; width: ${String(piece.widthPx)}px; text-align: ${piece.align}${shiftPx === 0 ? '' : `; top: ${String(shiftPx)}px`}`
            + (linePx > this.#options.metrics.rowHeightPx ? `; line-height: ${String(Math.min(linePx, heightPx))}px` : ''));
        if (own) {
            element.textContent = piece.text;
        } else {
            element.setAttribute('aria-hidden', 'true');
            element.setAttribute('data-ex-text', piece.text);
        }
        return element;
    }

    // What a cell that paints its value holds, and whether that fits the room its column gives it.
    #fitOf(row: Row, c: number, appearance: RowAppearance | undefined, merged: MergedPiece | undefined): CellFit {
        const { column, numeric: columnNumeric } = itemAt(this.#options.columns, c);
        const cellPaint = this.#options.cellPaint;
        const value = column.value(row);
        const text = textFor(column, value);
        // A cell's own kind and alignment, where the Consumer declares them, over its column's (ADR-0050, items 6
        // and 7); a bold cell is judged by the bold widths (ADR-0016), and one in a font of its own by that font's (ADR-0875).
        const type = cellPaint.cellType === undefined ? column.type : checkedType(cellPaint.cellType(row, column));
        const numeric = cellPaint.cellType === undefined ? columnNumeric : hashesWhenOverflowing(type);
        const widths = this.#widths.of(appearance?.fontOf(c));
        const { measure } = widths;
        // The declared width, not the one put on Device Pixels: an Auto column is exactly as wide as its
        // widest estimate, and rounding it must not hash the value it grew for (ADR-0090).
        const columnPx = merged === undefined ? this.#styles.geometry.declaredWidthPxOf(c) : merged.declaredWidthPx;
        const toggles = this.#options.rowToggle?.column === column.name;
        const button = this.#cellButtonOf(row, itemAt(this.#options.columns, c));
        const layout = cellPaint.layoutOf(row, column);
        const beside = {
            togglePx: toggles ? this.#toggleRoomPx(column.name, row) : 0, buttonPx: button === undefined || button.atFocus === true ? 0 : this.#options.metrics.menuButtonBandPx,
            iconPx: appearance?.drawingOf(c)?.icon === undefined ? 0 : this.#options.metrics.cellIconRoomPx, indentPx: 0,
        };
        // A number is judged with its whole indent, and a text's gives way to its column (ADR-0873's note of 2026-12-25).
        const declaredIndentPx = cellPaint.indentPxOf(row, column, layout);
        const indentPx = numeric || declaredIndentPx === 0 ? declaredIndentPx
            : indentWithin(declaredIndentPx, this.#options.metrics.cellMetrics.contentWidthPx(columnPx - besideTextPx(beside)), this.#options.metrics.cellMetrics.fullWidthPx);
        // The same sum an Auto width adds to its estimate (#besideTextPx), so the value it grew for fits it whatever fractions
        // its glyphs are charged.
        const besidePx = besideTextPx({ ...beside, indentPx });
        const widthPx = columnPx - besidePx;
        const given = cellPaint.paintedText?.(row, column, measure.contentWidthPx(widthPx), measure) ?? text;
        const filled = typeof given === 'string' ? undefined : given;
        const painted = typeof given === 'string' ? given : given.before + given.after;
        // A text is never hashed, and its font is not read to say so.
        const decision = numeric ? decideOverflow(type, painted, columnPx, widths.metrics, besidePx) : { isHashed: false, displayText: painted };
        // `####` says nothing of where its number would stand, so it has the indent's room too.
        return { value, text, painted, filled, numeric, toggles, button, layout, indentPx: decision.isHashed ? 0 : indentPx, widths, columnPx, besidePx, widthPx, decision };
    }

    #cell(row: Row, index: number, c: number, pinned: boolean, marks: MatchMarks<Row> | undefined,
        current: number, paint: RowPaint<Row>): { readonly element: HTMLElement; readonly mark: MatchMark } {
        const { column, paintsValue } = itemAt(this.#options.columns, c);
        if (!paintsValue) {
            const mark = this.#markOf(row, c, marks, current);
            return { element: this.#contentCell(row, index, c, pinned, mark, paint), mark };
        }
        const cellPaint = this.#options.cellPaint;
        const { appearance } = paint;
        const merged = paint.merged.get(c);
        const { value, text, filled, numeric, toggles, button, layout, indentPx, widths, widthPx, decision: alone } = this.#fitOf(row, c, appearance, merged);
        const drawing = appearance?.drawingOf(c);
        const mark = this.#markOf(row, c, marks, currentIn(merged, c, current), text);
        // A text that runs over the cells beside it, or is centred across them, has the room of all of them (ADR-0874).
        const piece = paint.pieces.get(c);
        const ownPiece = piece?.of === c ? piece : undefined;
        const decision = ownPiece === undefined ? alone : { isHashed: false, displayText: ownPiece.text };
        const cell = this.#root.ownerDocument.createElement('div');
        const align = cellPaint.alignOf(row, column);
        const state = cellPaint.cellState === undefined ? 'normal' : cellPaint.cellState(row, column);
        // A null value means nothing, and its rule is not asked (ADR-0006).
        const tone = column.tone === undefined || value === null || value === undefined ? 'none' : toneOf(column, value);
        const changed = this.#changed(row, column, paint);
        const base = cellClasses({ numeric, pinned, state, align, tone, changed, mark });
        // A cell another's text runs over holds none of its own, and its Font would reach that text.
        const all = appearance?.classOf(c);
        const own = piece === undefined || ownPiece !== undefined ? all : all?.split(' ').filter(name => !name.startsWith('ex-font-') && !name.startsWith('ex-face-')).join(' ');
        cell.className = own === undefined || own === '' ? base : `${base} ${own}`;
        if (piece !== undefined) cell.classList.add('ex-overhung', ...(piece.runsOn ? ['ex-overhung-on'] : []));
        if (merged !== undefined) cell.classList.add(...mergedClasses(merged, index, c));
        writeStyle(cell, pinned ? this.#styles.pinnedCell(c) : this.#styles.cell(c));
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('id', `${this.#ids}r${index}c${c}`);
        cell.setAttribute('aria-colindex', String(c + 1));
        // A wrapped cell paints the lines its row has room for, broken by the arithmetic its row was fitted by (ADR-0872).
        const heightPx = merged === undefined ? paint.heightPx : merged.heightPx;
        // One of a Value Run whose value stands in another says it only where it has something of its own to say (ADR-0878).
        const repeated = merged === undefined ? paint.repeated.get(c) : undefined;
        const hides = repeated?.shows === false && state === 'normal' && mark === 'none' && !changed && drawing === undefined && !(toggles && paint.open !== undefined);
        if (repeated !== undefined) cell.classList.add('ex-repeated', ...(repeated.runsOn ? ['ex-repeated-on'] : []));
        const wrapped = piece === undefined ? this.#rowFitting?.linesOf(row, column.name, heightPx, merged?.declaredWidthPx) : undefined;
        // Lines, and text placed anywhere but at the top, follow the row's height, so a row holding either paints again
        // when that alone changes. One lower than the others may hold lines it shows one of.
        const linePx = widths.lines.heightPxFor(1);
        if (wrapped !== undefined || layout.vertical !== 'top' || piece !== undefined || linePx > this.#options.metrics.rowHeightPx || (this.#rowFitting !== undefined && paint.heightPx < this.#options.metrics.rowHeightPx)) paint.followsHeight = true;
        const shown = wrapped === undefined ? decision.displayText : wrapped.lines.join('\n');
        // The accessible name is the value wherever what is painted is not (ADR-0016, ADR-0033).
        if (decision.isHashed || shown !== text || filled !== undefined || hides) cell.setAttribute('aria-label', text);
        if (merged !== undefined) {
            this.#paintMerged(cell, merged, index, c, {
                shown, text, filled, isHashed: decision.isHashed, linePx, wrapped, indentPx, contentPx: widths.metrics.contentWidthPx(widthPx), metrics: widths.metrics, alignsRight: align === 'right' || (align === 'auto' && numeric),
                shiftPx: textShiftPx(layout.vertical, heightPx, linePx), appearance: this.#appearanceOf(row, column),
                iconRoomPx: drawing?.icon === undefined ? 0 : this.#options.metrics.cellIconRoomPx,
            });
        } else if (wrapped !== undefined) {
            cell.classList.add('ex-wrapped');
            cell.style.setProperty('--ex-lines-top', `${String(wrapped.topPx)}px`);
            if (widths.own !== undefined) cell.style.setProperty('--ex-line-pitch', `${String(wrapped.pitchPx)}px`);
        } else if (linePx > this.#options.metrics.rowHeightPx) {
            // A text larger than a row of the grid's height holds (ADR-0875): its line as tall as it asks for, or as its row
            // is, where it is cut above and below.
            cell.style.lineHeight = `${String(Math.min(linePx, paint.heightPx))}px`;
        }
        // What stands beside the text stands by the middle of its first line.
        if (linePx > this.#options.metrics.rowHeightPx) cell.style.setProperty('--ex-cell-line', `${String(Math.min(linePx, paint.heightPx))}px`);
        // How far below its place in a row of the grid's height the text's line stands, its button with it (ADR-0873). A
        // wrapped cell's lines are placed already, and its button stands by the first of them.
        const shiftPx = wrapped === undefined ? textShiftPx(layout.vertical, paint.heightPx, linePx) : wrapped.shiftPx;
        if (shiftPx !== 0 && merged === undefined) {
            cell.classList.add('ex-placed');
            cell.style.setProperty('--ex-cell-shift', `${String(shiftPx)}px`);
        }
        if (indentPx > 0 && merged === undefined) {
            const right = align === 'right' || (align === 'auto' && numeric);
            cell.style.setProperty(right ? '--ex-indent-right' : '--ex-indent-left', `${String(indentPx)}px`);
        }
        if (piece !== undefined) {
            cell.append(this.#overhangElement(piece, ownPiece !== undefined, row, paint.heightPx));
            if (ownPiece === undefined) paint.overhung.push({ element: cell, of: piece.of });
        } else if (merged === undefined && !hides && decision.isHashed) {
            const hashes = this.#root.ownerDocument.createElement('span');
            hashes.className = 'ex-hashes';
            hashes.textContent = decision.displayText;
            cell.append(hashes);
        } else if (filled !== undefined && merged === undefined && !hides) {
            cell.append(this.#filledText(filled, widths.metrics.contentWidthPx(widthPx), widths.metrics));
        } else if (merged === undefined && !hides) {
            cell.textContent = shown;
        }
        const { editor } = itemAt(this.#options.columns, c);
        if (editor?.kind === 'checkbox' && paint.kind === 'detail' && (value === null || value === undefined || typeof value === 'boolean')) {
            // The box stands for the text, which names the cell; a value that is no boolean is painted as its text (ADR-0850).
            cell.setAttribute('aria-label', text);
            cell.classList.add('ex-check-cell');
            cell.replaceChildren(this.#checkBox(itemAt(this.#options.columns, c), row, value, itemAt(this.#options.columns, c).header));
        }
        if (toggles) {
            cell.classList.add('ex-row-toggle-cell');
            if (paint.depth > 0) cell.style.setProperty('--ex-row-depth', String(paint.depth));
            if (paint.open !== undefined) {
                // The cell says its row's state, since it is what the reader is told of as the Focus stands in it, and is
                // named by its value alone, not by the button's words before it (ADR-0710, ADR-0033).
                cell.setAttribute('aria-expanded', String(paint.open));
                cell.setAttribute('aria-label', text);
                cell.prepend(this.#rowToggleButton(itemAt(this.#options.columns, c), paint.open, paint.toggleName ?? text));
            }
        }
        // One beside the Focus is drawn in no cell: its cell says what Alt+↓ opens (ADR-0774).
        if (button?.atFocus === true) {
            cell.setAttribute('aria-haspopup', 'dialog');
        } else if (button !== undefined) {
            // Named by its value alone, not by the button's words after it (ADR-0033, ADR-0734 section 7).
            cell.classList.add('ex-cell-button-cell');
            cell.setAttribute('aria-label', text);
            cell.append(this.#cellButtonElement(itemAt(this.#options.columns, c), button, this.#cellButtonOpenAt(row, column.name)));
        }
        if (drawing !== undefined) {
            const over = merged === undefined ? undefined
                : this.#mergedDrawingBox(merged, c, align === 'auto' ? 'left' : align, wrapped === undefined ? textShiftPx(layout.vertical, heightPx, linePx) : wrapped.shiftPx, linePx);
            if (over !== undefined) cell.append(over);
            this.#draw(cell, over ?? cell, drawing, text, decision.displayText);
        }
        this.#keepWidth(cell, c, {
            leftPx: (toggles ? this.#toggleRoomPx(column.name, row) : 0) + (merged === undefined && drawing?.icon !== undefined ? this.#options.metrics.cellIconRoomPx : 0),
            rightPx: button === undefined || button.atFocus === true ? 0 : this.#options.metrics.menuButtonBandPx, indentPx: merged === undefined ? indentPx : 0,
        });
        return { element: cell, mark };
    }

    // A box grows to hold its own padding, and one in a row pushes every cell after it out from under its header. So a cell
    // narrower than what stands beside its text has its padding cut to its width (ADR-0016's note of 2026-12-25).
    #keepWidth(cell: HTMLElement, c: number, { leftPx, rightPx, indentPx }: { readonly leftPx: number; readonly rightPx: number; readonly indentPx: number }): void {
        if (leftPx + rightPx + indentPx === 0) return;
        const widthPx = this.#styles.geometry.widthPxOf(c);
        const { cellPaddingXPx } = this.#options.metrics;
        if (leftPx + rightPx + indentPx + (2 * cellPaddingXPx) <= widthPx) return;
        const keptPx = Math.min(rightPx + cellPaddingXPx, widthPx);
        cell.style.paddingRight = `${String(keptPx)}px`;
        cell.style.paddingLeft = `${String(widthPx - keptPx)}px`;
    }

    // A cell's bar and icon (ADR-0771): the bar beneath the text, the icon at its left, or where the text would stand when
    // none is painted; and its mark, in the corner beneath the text (ADR-0775). A cell with an icon or a mark is named by its
    // value and their words, since a reader is told no drawing.
    // `over` is what they are placed in: the cell, or the box of the whole Merged Cell it is one cell of (ADR-0877).
    #draw(cell: HTMLElement, over: HTMLElement, { bar, icon, mark }: CellDrawing, text: string, shown: string): void {
        const document = this.#root.ownerDocument;
        if (bar !== undefined) {
            cell.classList.add('ex-cell-bar-cell');
            over.append(...barElements(document, bar));
        }
        if (icon !== undefined) {
            over.classList.add(shown === '' ? 'ex-cell-icon-alone' : 'ex-cell-icon-cell');
            over.append(iconElement(document, icon));
        }
        if (mark !== undefined) {
            cell.classList.add('ex-cell-mark-cell');
            over.append(markElement(document, mark));
        }
        if (icon !== undefined || mark !== undefined) {
            cell.setAttribute('aria-label', [text, icon?.label, mark?.label].filter(word => word !== undefined && word !== '').join(', '));
        }
    }

    // A text that fills its cell (ADR-0830): its two parts at the cell's two edges, and between them the repeated
    // character as many whole times as fit. How many that is the browser finds as it breaks the line, and the style
    // sheet shows the first line alone, so nothing is measured: the widths the cell was judged by are the most a glyph
    // takes, and three times what they leave room for reaches the edge in any face. A space needs none written: the
    // room between the two parts is what it would paint. Parts not `held` are painted from attributes, as a Merged Cell's
    // are in every cell of it but the first (ADR-0877).
    #filledText(text: FilledText, contentWidthPx: number, metrics: CellTextMeasure, held = true): HTMLElement {
        const make = (className: string, content: string): HTMLElement => {
            const element = this.#root.ownerDocument.createElement('span');
            element.className = className;
            if (held) element.textContent = content;
            else element.setAttribute('data-ex-text', content);
            return element;
        };
        const room = contentWidthPx - metrics.textWidthPx(text.before + text.after);
        const each = text.repeated === ' ' ? 0 : metrics.textWidthPx(text.repeated);
        const element = this.#root.ownerDocument.createElement('span');
        element.className = 'ex-filled';
        element.append(make('ex-filled-text', text.before), make('ex-filled-run', each > 0 && room > 0 ? text.repeated.repeat(Math.ceil(room / each) * 3) : ''),
            make('ex-filled-text', text.after));
        return element;
    }

    // What the drawings of a Merged Cell are placed in: the whole of it, as each of its painted cells sees it (ADR-0877 section 5).
    #mergedDrawingBox({ range, topPx, heightPx, widthPx }: MergedPiece, c: number, align: string, shiftPx: number, linePx: number): HTMLElement {
        const { geometry } = this.#styles;
        const box = this.#root.ownerDocument.createElement('span');
        box.className = 'ex-merged-drawing ex-placed';
        writeStyle(box, `left: ${String(geometry.offsetPxOf(range.leftColumn) - geometry.offsetPxOf(c))}px; top: ${String(topPx)}px; width: ${String(widthPx)}px; height: ${String(heightPx)}px; `
            + `text-align: ${align}; padding-top: ${String(shiftPx)}px; --ex-cell-shift: ${String(shiftPx)}px; --ex-cell-line: ${String(Math.min(Math.max(linePx, this.#options.metrics.rowHeightPx), heightPx))}px`);
        return box;
    }

    // One painted cell of a merge (ADR-0877 section 5): the merge's text in its whole box, moved by the distance between the two,
    // of which the cell shows the part inside itself. The merge's first cell holds the text and says how far it reaches; in any
    // other it is an attribute the stylesheet paints, as a text that runs over cells is.
    #paintMerged(cell: HTMLElement, merged: MergedPiece, index: number, c: number, look: {
        readonly shown: string; readonly text: string; readonly filled: FilledText | undefined; readonly isHashed: boolean; readonly linePx: number; readonly shiftPx: number;
        readonly indentPx: number; readonly contentPx: number; readonly metrics: CellTextMeasure;
        readonly alignsRight: boolean; readonly iconRoomPx: number; readonly wrapped: { readonly pitchPx: number; readonly topPx: number } | undefined; readonly appearance: CellAppearance | undefined;
    }): void {
        const { range, topPx, heightPx, widthPx } = merged;
        const { rowHeightPx, cellPaddingXPx } = this.#options.metrics;
        const { wrapped, linePx, indentPx, alignsRight, iconRoomPx } = look;
        const leftPx = iconRoomPx + (alignsRight ? 0 : indentPx);
        const { geometry } = this.#styles;
        const box = this.#root.ownerDocument.createElement('span');
        const font = look.appearance === undefined ? undefined : this.#appearances.styles.overhangClassFor(look.appearance);
        box.className = `ex-overhang ex-merged-text${wrapped === undefined ? '' : ' ex-merged-lines'}${look.isHashed ? ' ex-hashes' : ''}${font === undefined ? '' : ` ${font}`}`;
        // One line stands in its own height, so that nothing past it shows; lines have all the room below their first.
        const onePx = linePx > rowHeightPx ? Math.min(linePx, heightPx) : rowHeightPx;
        const downPx = wrapped === undefined ? look.shiftPx : wrapped.topPx;
        writeStyle(box, `left: ${String(geometry.offsetPxOf(range.leftColumn) - geometry.offsetPxOf(c))}px; top: ${String(topPx + downPx)}px; width: ${String(widthPx)}px; `
            + `height: ${String(wrapped === undefined ? onePx : heightPx - downPx)}px; line-height: ${String(wrapped === undefined ? onePx : wrapped.pitchPx)}px`
            + (leftPx > 0 ? `; padding-left: ${String(cellPaddingXPx + leftPx)}px` : '') + (alignsRight && indentPx > 0 ? `; padding-right: ${String(cellPaddingXPx + indentPx)}px` : ''));
        const isFirst = isFirstOf(merged, index, c);
        if (look.filled !== undefined && !look.isHashed) box.append(this.#filledText(look.filled, look.contentPx, look.metrics, isFirst));
        else if (isFirst) box.textContent = look.shown;
        else box.setAttribute('data-ex-text', look.shown);
        if (isFirst) {
            if (range.columnCount > 1) cell.setAttribute('aria-colspan', String(range.columnCount));
            if (range.rowCount > 1) cell.setAttribute('aria-rowspan', String(range.rowCount));
        } else {
            cell.setAttribute('aria-hidden', 'true');
            cell.setAttribute('aria-label', look.text);
        }
        cell.append(box);
    }

    // Whether a value cell wears the Change Highlight at the pass's time (ADR-0068): one question to the Consumer per
    // painted value cell, and none without the declaration. A mark it shows joins the row's earliest end. Keyed by the
    // row and the column painted, never by the element, so a row painted afresh asks again for what it now paints.
    #changed(row: Row, column: GridColumn<Row>, paint: RowPaint<Row>): boolean {
        const { cellChangedAt, changeHighlightDuration } = this.#options.cellPaint;
        if (cellChangedAt === undefined) return false;
        const end = changeHighlightShowingUntil(cellChangedAt(row, column.name), changeHighlightDuration, defined(paint.now, 'the pass\'s time'));
        if (end === undefined) return false;
        if (paint.highlightEnd === undefined || end < paint.highlightEnd) paint.highlightEnd = end;
        return true;
    }

    // Arms the one timer for the earliest end among the Change Highlights painted now (ADR-0068), after every pass
    // that can paint or drop a mark. With no mark painted, no timer stands. When it fires, the rows are painted
    // again, and only those whose marks ended by then are rebuilt.
    #armHighlightTimer(earliest: number | undefined): void {
        if (earliest === undefined || this.#destroyed) {
            this.#stopHighlightTimer();
            return;
        }
        if (this.#highlightTimer !== undefined && this.#highlightTimer.end === earliest) return;
        this.#stopHighlightTimer();
        const end = earliest;
        const { clock } = this.#reports;
        // An end already passed is waited for by a millisecond rather than none, so the timer never fires inside the
        // pass that armed it; a far one is waited for a day at a time, as a timer's delay is bounded.
        const wait = Math.min(Math.max(end - clock.now(), shortestHighlightWaitMs), longestHighlightWaitMs);
        const cancel = clock.setTimer(() => {
            this.#highlightTimer = undefined;
            if (this.#destroyed) return;
            // A timer can fire a moment before the clock reaches its end, and a wait cut short fires long before:
            // neither ends a mark, and the timer is armed again for what remains.
            if (clock.now() < end) {
                this.#armHighlightTimer(end);
                return;
            }
            this.#invalidate();
        }, wait);
        this.#highlightTimer = { cancel, end };
    }

    #stopHighlightTimer(): void {
        if (this.#highlightTimer === undefined) return;
        this.#highlightTimer.cancel();
        this.#highlightTimer = undefined;
    }

    // An Action or Template cell (ADR-0020): the grid's own buttons, or the Consumer's content in a slot kept
    // across the row's rebuilds. It paints no text, so nothing of it is hashed or named by a value.
    #contentCell(row: Row, index: number, c: number, pinned: boolean, mark: MatchMark, paint: RowPaint<Row>): HTMLElement {
        const resolved = itemAt(this.#options.columns, c);
        const { column, numeric, actions, template } = resolved;
        const mounted = template === undefined ? undefined : this.#templateSlot(row, resolved, template, paint);
        const cell = mounted === undefined ? this.#root.ownerDocument.createElement('div') : mounted.slot;
        const state = this.#options.cellPaint.cellState === undefined ? 'normal' : this.#options.cellPaint.cellState(row, column);
        cell.className = cellClasses({ numeric, pinned, state, align: column.align ?? 'auto', mark }); // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0006: a column that declares no alignment aligns by its type
        writeStyle(cell, pinned ? this.#styles.pinnedCell(c) : this.#styles.cell(c));
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('id', `${this.#ids}r${index}c${c}`);
        cell.setAttribute('aria-colindex', String(c + 1));
        // What the row withholds has no button (ADR-0020's note of 2026-12-10). A cell whose row carries none of the
        // actions paints nothing; where it carries some, each withheld one keeps its place, so an action stands at
        // one place down the column and a press aimed where it stood on the row above never lands on another.
        const offered = resolved.withholds ? actions.map(action => resolved.offers(row, action)) : undefined;
        if (offered === undefined || offered.includes(true)) {
            actions.forEach((action, a) => {
                cell.append(offered === undefined || itemAt(offered, a)
                    ? this.#actionButton(resolved, action, paint.chosen?.column === c && paint.chosen.action === a ? `${this.#ids}r${index}c${c}a${a}` : undefined)
                    : this.#withheldPlace(action));
            });
        }
        // A group or total row is no target of a mark, so it has no checkbox to press (ADR-0043, ADR-0024).
        if (resolved.mark && paint.kind === 'detail') {
            const box = rowMarkBox(this.#root.ownerDocument, paint.marked, this.#labelOf(markLabelIds.markRow));
            this.#markBoxes.set(box, paint.marked);
            cell.append(box);
        }
        return cell;
    }

    // One action's button (ADR-0020): the label its text, or its name where a class paints an icon. Never
    // holding the keyboard (ADR-0033, ADR-0037): out of the tab sequence, since the root is the grid's one tab
    // stop, and its press prevented. The chosen one of an Interactive cell is painted as the Focus is, and
    // carries the only id the root ever names a button by.
    #actionButton(column: ResolvedColumn<Row>, action: GridAction, chosenId: string | undefined): HTMLElement {
        const button = this.#root.ownerDocument.createElement('button');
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
        this.#actionButtons.set(button, { column, action });
        return button;
    }

    // A Cell Button (ADR-0734): a button of the grid's own at the cell's right edge, its picture the column menu's ▾,
    // ADR-0501's funnel or ADR-0500's arrows; pressed and never reached by Tab, and its press an action's (#onActionPress).
    #cellButtonElement(column: ResolvedColumn<Row>, declared: GridCellButton, open: boolean): HTMLElement {
        const button = this.#root.ownerDocument.createElement('button');
        button.type = 'button';
        button.className = 'ex-cell-button';
        button.tabIndex = -1;
        button.setAttribute('aria-label', declared.label);
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-expanded', String(open));
        if (declared.filtered === true) button.setAttribute('data-ex-filtered', '');
        if (declared.sorted !== undefined) button.setAttribute('data-ex-sorted', declared.sorted);
        button.setAttribute('data-ex-claims', 'click');
        this.#actionButtons.set(button, { column, cellButton: true });
        return button;
    }

    // The Cell Button beside the Focus (ADR-0774). Hidden from assistive technology, as every piece of its layer is: it
    // stands in no cell, and what it does is said by its cell and done by Alt+↓.
    #besideFocusElement(declared: GridCellButton): HTMLElement {
        const { row, column } = defined(this.#buttonBesideFocus(), 'the Cell Button beside the Focus');
        const button = this.#cellButtonElement(column, declared, this.#cellButtonOpenAt(row, column.column.name));
        button.setAttribute('aria-hidden', 'true');
        return button;
    }

    // Notes the cell the Cell Button beside the Focus stands for, in every pass that leaves it painted: its element is
    // kept while its place and its declaration are the same, though the row under it may be a new version of itself.
    #noteBesideFocus(...layers: readonly HTMLElement[]): void {
        const beside = this.#buttonBesideFocus();
        if (beside === undefined) return;
        const { row, cell, column } = beside;
        for (const layer of layers) {
            const button = layer.lastElementChild;
            if (button === null || !button.classList.contains('ex-cell-button-at-focus')) continue;
            this.#rowsPainted.set(button, { row, index: cell.row });
            this.#actionButtons.set(button, { column, cellButton: true });
            writeAttribute(button, 'aria-expanded', String(this.#cellButtonOpenAt(row, column.column.name)));
        }
    }

    // Whether the popover a Cell Button opened stands under this cell now (ADR-0734 section 5).
    #cellButtonOpenAt(row: Row, column: string): boolean {
        const popover = this.#popover;
        return popover?.kind === 'consumer' && popover.under !== undefined && popover.under.row === row && popover.under.column === column;
    }

    // Writes aria-expanded on the Cell Buttons painted now, as the popover one opened stands or goes: a row painted
    // later reads it as it paints (#cellButtonOpenAt).
    #markCellButtonsOpen(): void {
        for (const button of this.#root.querySelectorAll('.ex-cell-button')) {
            const stands = this.#actionButtons.get(button);
            const row = this.#pressedRowOf(button)?.row;
            if (stands === undefined || row === undefined) continue;
            writeAttribute(button, 'aria-expanded', String(this.#cellButtonOpenAt(row, stands.column.column.name)));
        }
    }

    // A cell's checkbox (ADR-0850), drawn as a row's mark is; its press is an action's (#onActionPress). Where the row takes
    // no write it is painted disabled, stands for no press, and lets one through to its cell.
    #checkBox(column: ResolvedColumn<Row>, row: Row, value: boolean | null | undefined, label: string): HTMLElement {
        const box = rowMarkBox(this.#root.ownerDocument, value === true, label);
        box.classList.add('ex-check');
        if (value === null || value === undefined) box.setAttribute('aria-checked', 'mixed');
        if (column.editable && (column.editableOf === undefined || column.editableOf(row))) this.#actionButtons.set(box, { column, checks: value !== true });
        else box.disabled = true;
        return box;
    }

    // A row's toggle (ADR-0710): a button of the grid's own as a Header Group's is, with its picture, its words and its
    // width; pressed and never reached by Tab, and its press an action's (#onActionPress).
    #rowToggleButton(column: ResolvedColumn<Row>, open: boolean, label: string): HTMLElement {
        const button = this.#root.ownerDocument.createElement('button');
        button.type = 'button';
        button.className = 'ex-row-toggle';
        button.tabIndex = -1;
        button.setAttribute('aria-expanded', String(open));
        button.setAttribute('aria-label', filledWords(this.#labelOf(open ? gridLabelIds.headerGroupCollapse : gridLabelIds.headerGroupExpand), { label }));
        button.setAttribute('data-ex-claims', 'click');
        this.#actionButtons.set(button, { column, opens: !open });
        return button;
    }

    // The place of an action its row withholds, in a cell that carries another (ADR-0020's note of 2026-12-10): as
    // wide as its button, laid out by the browser from the same label and class, and nothing else of it. Hidden, so
    // it is not painted, not pressed, a press there reaching the cell as on any empty part of it, and not in the
    // accessibility tree; it stands for no action, so no press or click finds one by it.
    #withheldPlace(action: GridAction): HTMLElement {
        const place = this.#root.ownerDocument.createElement('button');
        place.type = 'button';
        place.className = `ex-action ex-action-withheld${action.className === undefined ? '' : ` ${action.className}`}`;
        place.tabIndex = -1;
        place.disabled = true;
        place.setAttribute('aria-hidden', 'true');
        if (action.className === undefined) place.textContent = action.label;
        return place;
    }

    // The slot of a Template cell (ADR-0020): kept by its row's key and its column while it is painted, so a
    // row painted again keeps its content. Owed a mount when it is new, or its row instance or template
    // changed. A key met twice in one Window paints its content once, in the first of its rows (ADR-0140):
    // one slot cannot stand in two places.
    #templateSlot(row: Row, resolved: ResolvedColumn<Row>, template: GridTemplate<Row>, paint: RowPaint<Row>): MountedTemplate<Row> | undefined {
        let byColumn = this.#templates.get(paint.key);
        if (byColumn === undefined) {
            byColumn = new Map();
            this.#templates.set(paint.key, byColumn);
        }
        const name = resolved.column.name;
        let mounted = byColumn.get(name);
        if (mounted !== undefined && paint.used.has(mounted)) return undefined;
        if (mounted === undefined) {
            mounted = { slot: this.#root.ownerDocument.createElement('div'), template, row, column: name, cell: undefined, unmount: undefined };
            byColumn.set(name, mounted);
        } else if (mounted.template !== template || mounted.row !== row) {
            mounted.template = template;
            mounted.row = row;
            mounted.cell = undefined;
        }
        paint.used.add(mounted);
        paint.slots.push(mounted);
        return mounted;
    }
}

const columnTypes: ReadonlySet<string> = new Set(['text', 'number', 'date', 'boolean']);

/** A press let through for the drag the browser starts from it (ADR-0362): the control its default focuses, and whether
 * the focus that default made was kept from the product. */
interface LetThroughPress {
    /** What held the keyboard as it was pressed: the keys held before it are taken there, not on the control. */
    readonly from: Element | null;
    readonly control: HTMLElement | undefined;
    kept: boolean;
}

/** Whether `event` is a press the browser may start a drag from: the primary button's, on an element of the Input Root
 * marked draggable (ADR-0362). */
function startsDrag(event: Event, within: (element: Element) => boolean): boolean {
    if (!isA(event, 'MouseEvent') || event.type !== 'mousedown' || event.button !== 0) return false;
    const element = isA(event.target, 'Element') ? event.target : null;
    const draggable = element?.closest<HTMLElement>('[draggable="true"]');
    return draggable !== null && draggable !== undefined && within(draggable);
}

/** The control a press on `target` focuses by its default: the nearest focusable element around it. */
function pressedControl(target: EventTarget | null): HTMLElement | undefined {
    if (!isA(target, 'Element')) return undefined;
    const control = target.closest<HTMLElement>('input, textarea, select, button, [tabindex]');
    return control === null ? undefined : control;
}

/** The control a press let through for its drag gives the keyboard back to at its turn: the one the pressed label names,
 * as a Field List field's caption names its tick, before a focusable box around the press (ADR-0362). */
function labelledControl(target: Element): HTMLElement | undefined {
    const label = target.closest('label');
    return isA(label?.control, 'HTMLElement') ? label.control : pressedControl(target);
}

/** A cell's kind as `cellType` answered it, checked where it arrives: one that is not a kind is refused by name
 * rather than painted as some other (ADR-0050, item 6). */
function checkedType(type: ColumnType): ColumnType {
    const given: unknown = type;
    if (typeof given !== 'string' || !columnTypes.has(given)) {
        throw new TypeError(`cellType answers text, number, date or boolean, not ${String(given)} (ADR-0050, item 6).`);
    }
    return type;
}

/** A Template's answer, checked as an untyped Consumer may give it. */
function isUnmount(value: unknown): value is () => void {
    return typeof value === 'function';
}

// What takes the keyboard for an element a Consumer names, as the C# core's script finds it (boxTarget): the
// element itself when it is a control; else its first enabled text field, one with a caret, not read-only and
// not a design system's combobox; else its first enabled control, a read-only input such as that combobox among
// them, and no other input that is not a text field, nor an element taken out of the tab order.
const ownControl = 'input, textarea, select, button, a[href], [tabindex]';
const textFields = 'input:not([disabled]):not([readonly]):not([role="combobox"]):is(:not([type]), [type="text"], [type="search"], '
    + '[type="url"], [type="tel"], [type="password"]), textarea:not([disabled]):not([readonly]):not([role="combobox"])';
const otherControls = 'input[readonly]:not([disabled]):not([type="hidden"]), button:not([disabled]), select:not([disabled]), a[href], '
    + '[tabindex]:not([tabindex="-1"])';

// The keyboard to a Row Panel: its first control, or the panel itself where it has none (ADR-0876 section 6).
function enterPanel(slot: HTMLElement): void {
    const control = [...slot.querySelectorAll<HTMLElement>(tabStops)].find(each => each.tabIndex >= 0);
    (control ?? slot).focus();
}

/** What Tab may stop at in a Row Panel's contents, whose `tabIndex` then says whether it does (ADR-0876). */
const tabStops = 'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href], [tabindex]';

/** The element inside `control` that takes the keyboard for it, by the rule above: a text field found inside it
 * has its text selected. One that holds none is refused, naming `asker`. */
function keyboardTargetIn(control: HTMLElement, asker: string): { readonly target: HTMLElement; readonly field: HTMLInputElement | HTMLTextAreaElement | undefined } {
    if (control.matches(ownControl)) return { target: control, field: undefined };
    const field = control.querySelector<HTMLInputElement | HTMLTextAreaElement>(textFields);
    if (field !== null) return { target: field, field };
    const target = control.querySelector<HTMLElement>(otherControls);
    if (target === null) throw new RangeError(`${asker} is handed an element that takes no keyboard and holds no enabled control that does.`);
    return { target, field: undefined };
}

/** Whether a popup the popover's contents opened of their own is open: Escape is then the popup's (ADR-0039). */
function innerPopupOpen(popover: OpenPopover): boolean {
    if (popover.kind === 'consumer') return popover.frame.innerPopupOpen;
    if (popover.kind === 'find') return popover.panel.innerPopupOpen;
    return popover.items.innerPopupOpen || (popover.kind === 'column' && popover.panel?.innerPopupOpen === true);
}

/** A painted cell's Match Mark as a row's record of its marks writes it: nothing for none. */
function markKey(column: number, mark: MatchMark): string {
    return mark === 'none' ? '' : mark === 'current' ? `${column}*,` : `${column},`;
}

// The core's own editor, the field its edit's box is (ADR-0010): a text area where its text stands on lines (ADR-0879).
function builtInEditor(element: HTMLElement): EditorField {
    if (!isA(element, 'HTMLInputElement') && !isA(element, 'HTMLTextAreaElement')) throw new Error('Internal: the built-in Cell Editor is an input or a text area.');
    return element;
}
