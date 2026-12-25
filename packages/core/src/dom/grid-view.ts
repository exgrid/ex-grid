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
import { AutoWidth } from '../columns/auto-width';
import { builtInCommandLabel } from '../chrome/command-labels';
import { gridLabelIds, reloadNoticeLabelIds } from '../chrome/command-ids';
import type { GridFilter } from '../query/filter';
import { ColumnGeometry, type ColumnRange } from '../columns/column-geometry';
import { textFor } from '../cells/display-text';
import type { GridTurn } from './pending-commit';
import type { GridMetrics, GridHeaderDisplay } from '../grid-metrics';
import type { CellAppearance } from '../cells/cell-appearance';
import { defined, itemAt } from '../must';
import { canonicalKey } from '../keys/grid-keys';
import { cell as cellPosition, sameCell, type CellPosition, type GridExtent } from '../selection/cell';
import { HeldSelection } from '../selection/held';
import type { MergedRanges } from '../selection/merged-ranges';
import { bottomRow, rightColumn, selectionRange, type SelectionRange } from '../selection/range';
import type { ReadableEdge } from '../paint/selection-styles';
import { Selection } from '../selection/selection';
import type { GridSource, GridSourceState } from '../source/grid-source';
import { filterSearching, filtersEqual, searchesEqual, specsEqual } from '../source/filters';
import { refuseRepeatedRows } from '../source/distinct-rows';
import { rowRange, type RowRange } from '../viewport/row-range';
import { ViewportBox } from '../viewport/viewport-box';
import { PageGeometry } from '../viewport/page-geometry';
import { GroupSpanIndex } from '../viewport/group-spans';
import { EvenRows, rowOffsetsOf, type RowHeights, type RowPlacement } from '../viewport/row-heights';
import { ViewportGeometry } from '../viewport/viewport-geometry';
import { settleDelayMs, type BrowserReports, type ViewportReport } from './browser-reports';
import { measuredTextStyle } from '../columns/measured-font';
import { sameItems } from '../same-items';
import { emptyLabelIds } from '../chrome/empty-words';
import { ColumnStyles } from './column-styles';
import { mergedRowOf } from './merged-paint';
import { CellWidths } from './cell-widths';
import { LineMetrics, RowFitting } from './row-fitting';
import { RowPanelSlots } from './row-panel-slots';
import type { CellBoxPx } from './menu-popover';
import { ShownSlot, type GridLoadingIndicatorSlotContext } from './grid-chrome';
import { GridMarks } from './grid-marks';
import { searchedColumnsOf, type GridColumn, type ResolvedColumn } from './grid-column';
import { stylesheetName, stylesheetStamp } from './shipped-stylesheet';
import type { GridHeaderButton, GridHeaderPlace } from './header-button';
import { EmptyMessage } from './empty-message';
import { conditionsOf, mapFilterSpecs } from '../query/filter-group';
import { FormulaBar } from './formula-bar';
import { checkedAppearance, RowAppearances } from '../paint/row-appearances';
import type { GridPopoverContext, GridPopoverPlace } from './consumer-popover';
import { isBlank } from '../query/query-engine';
import { periodCondition } from '../chrome/period-condition';
import { ReferenceOutlines } from './reference-outlines';
import { writeStyle } from './own-styles';
import type { ReferenceColouring } from '../cells/reference-colouring';
import type { ViewportSize, GridViewRead, ViewPlace, GridOptions } from './grid-options';
import { depthOf } from './row-toggles';
import { noPinnedRows, headerRowsOf, bandHeightPxOf, takenOptions, type TakenOptions, type OptionsTaker } from './taken-options';
import type { GridHost } from './grid-host';
import { HeaderBand } from './header-band';
import { FindAndReplace } from './find-and-replace';
import { UserWrites } from './user-writes';
import { OutsidePointing } from './outside-pointing';
import { RowEdits } from './row-edits';
import { WriteGate } from './write-gate';
import { WriteKeys } from './write-keys';
import { FillHandle } from './fill-handle';
import { ErrorStep } from './error-step';
import { Copies } from './copies';
import { Pastes } from './pastes';
import { LiveRegion } from './live-region';
import { EditText } from './edit-text';
import { Pointing } from './pointing';
import { ReferenceDrag } from './reference-drag';
import { EntryHelp } from './entry-help';
import { ColouredText } from './coloured-text';
import { Pager } from './pager';
import { StatusLine } from './status-line';
import { CellMessage } from './cell-message';
import type { OrderTaken } from './order-taken';
import { ColumnDrag } from './column-drag';
import { RowResize } from './row-resize';
import { TouchInput } from './touch-input';
import { Popovers } from './popovers';
import { ColumnMenu } from './column-menu';
import { ContextMenu } from './context-menu';
import { PressedRows } from './pressed-rows';
import { MarkPresses } from './mark-presses';
import { RowButtons } from './row-buttons';
import { HeldRowCommands } from './held-row-commands';
import { ToggledFocus } from './toggled-focus';
import { HeadingDrag } from './heading-drag';
import { EdgeScroll } from './edge-scroll';
import { BarEditing } from './bar-editing';
import { FilterBands } from './filter-bands';
import { Grouping } from './grouping';
import { ChosenColumns } from './chosen-columns';
import { rowsBoxOf, RowBands, type RowBand } from './row-bands';
import { HoverBand } from './hover-band';
import { Reveals } from './reveals';
import { GridFonts } from './grid-fonts';
import { EditorPlace } from './editor-place';
import { KeyboardField } from './keyboard-field';
import { TemplateCells } from './template-cells';
import { RowPanelKeyboard } from './row-panel-keyboard';
import { SelectionPainter } from './selection-painter';
import { HighlightTimer } from './highlight-timer';
import { RowHeadings } from './row-headings';
import { CellPainter, besideTextPx } from './cell-painter';
import { RowPainter } from './row-painter';
import { gridInputRoot } from './input-root';
import { PlacedWorks } from './placed-works';
import { HeldInputs } from './held-inputs';
import { RowsAsked } from './rows-asked';
import { TypingAims } from './typing-aims';
import { InputOrder } from './input-order';
import { HistorySteps } from './history-steps';
import { CellEntries } from './cell-entries';
import { VisualViewport } from './visual-viewport';
import { EditDialogs } from './edit-dialogs';
import { EditedRow } from './edited-row';
import { EditCommits } from './edit-commits';
import { CellEditor } from './cell-editor';
import { EditorKeys } from './editor-keys';
import { PointerPlace } from './pointer-place';
import { KeyboardPlace } from './keyboard-place';
import { HeaderControls } from './header-controls';
import { FocusKeys } from './focus-keys';
import { GridPresses } from './grid-presses';
import { HeaderPresses } from './header-presses';
import { RootKeys } from './root-keys';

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

// How often a grid filtered by a period looks whether the day has turned, at the longest: a timer for the midnight alone
// is late by as long as the machine slept (ADR-0854).
const dayTurnCheckMs = 600_000;

/**
 * The heights the Layout Ceiling's probes are declared at (ADR-0053). Chrome and Safari lay the first out at the tallest
 * they can, which is the ceiling. Firefox lays an element over 2^30 / 60 px (17,895,697) out at nothing, and lets a sticky
 * element, as the header is, go half as far down: the ceiling there is half of the tallest of the others laid out. The
 * second is for a page at its own size, the third and the fourth for one whose own CSS zoom is up to 2 and up to 4.
 */
const tallestProbePx = 33_554_432;
const lowerProbesPx: readonly number[] = Object.freeze([16_777_216, 8_388_608, 4_194_304]);

/** What each instance's ids begin with, so two grids on a page never share one (ADR-0018). */
let instances = 0;

/** The row at the top edge of the view, and how far into it the edge is. */
interface TopShown {
    readonly row: number;
    readonly intoPx: number;
}

/** The stretch half of the root's style (ADR-0028, "Which element takes the box"). */
function stretchRootStyle(width: ViewportSize, height: ViewportSize): string {
    if (height !== 'stretch') return width === 'stretch' ? '; min-width: 0' : '';
    return width === 'stretch'
        ? '; display: flex; flex-direction: column; height: 100%; flex: 1 1 auto; min-height: 0; min-width: 0'
        : '; display: flex; flex-direction: column; height: 100%; flex: 1 1 auto; min-height: 0';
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
    // The Row Marks (ADR-0043): who holds them, the header's checkbox and the count; every painted row's
    // checkbox, with whether it was painted marked; and a press on one, from its mousedown until its click, with
    // the row it was painted in, or on the header's, with the order and source it was made under (MK-9).
    readonly #rowMarks: GridMarks<Row>;
    // The next look at whether the day has turned under a period, and the Filter whose bounds were last asked for again.
    #cancelDayTurn: (() => void) | undefined;
    #staleFilter: GridFilter | undefined;
    readonly #keyFieldLayer: HTMLElement;
    readonly #keyField: HTMLInputElement;
    // The Chrome's loadingIndicator slot, at the root's foot while the Chrome has one (ADR-0390).
    readonly #loadingSlot: ShownSlot<GridLoadingIndicatorSlotContext>;
    #held = HeldSelection.empty(0);
    // The source the held Selection was last reconciled with, to tell another source from a moved order.
    #heldSource: GridSource<Row> | undefined;
    #columnNames: readonly string[] = [];
    // The Selection the Consumer last heard.
    #raised: Selection = Selection.empty;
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
    readonly #written = new Map<string, string>();
    #layoutId = 0;
    #paintId = 0;
    #layoutStyles: ColumnStyles | undefined;
    #visibleWidthPx = 0;
    #visibleHeightPx = 0;
    // The Row Panels' slots, and the row whose panel F6 asked the keyboard into, until the pass that paints it (ADR-0876).
    readonly #rowPanels: RowPanelSlots<Row>;
    // Whether the Consumer has heard that a stretched height has no parent height (ADR-0028).
    #namedParentWithoutHeight = false;
    // The options last taken, which a face of the grid's font loading takes again (ADR-0630 section 4); the report that
    // asked, while they are taken again for it; and what hears the document's fonts, while the grid has a `font`.
    #lastOptions: GridOptions<Row> | undefined;
    // The Formula Bar's band (ADR-0051), made once and in the root while it is shown.
    readonly #bar: FormulaBar;
    readonly #empty = new EmptyMessage();
    readonly #appearances = new RowAppearances<Row>();
    // The wrapped columns' lines (ADR-0872), the source last told of them, and the heights in force where the rows it
    // fitted stand past what a grid can scroll.
    #rowFitting: RowFitting<Row> | undefined;
    #rowFitToldTo: GridSource<Row> | undefined;
    // The widths each cell's text is judged and broken over lines by, an editor's included (ADR-0872, ADR-0879, ADR-0875),
    // and the fonts the cells have named that were read, which the grid hears load.
    #cellWidths: CellWidths | undefined;
    // The merges found to lie inside the rows and columns there were (ADR-0877).
    #mergedChecked: { readonly mergedCells: MergedRanges; readonly rows: number; readonly columns: number } | undefined;
    // The cells merged when the Selection was last fitted to them.
    #mergedReconciled: MergedRanges | undefined;
    #cappedHeights: { readonly named: RowHeights; readonly fitting: RowFitting<Row>; readonly total: number; readonly bandPx: number; readonly panels: RowHeights | undefined; readonly heights: RowHeights } | undefined;
    // The Row Headings (ADR-0050, item 1): the width the column geometry was made with, and the one style string every heading and the
    // corner are painted with: a new string only when the width moves, so a row compares it without painting.
    #leadPx = 0;
    #scrollOwed = false;
    // The views this grid read (readView), each holding the grid's own Selection and the set of rows it was read of; the
    // one handed back to be shown when the grid takes the version it names, in place of the empty Selection a new
    // version leaves (ADR-0331). A view of rows never shown (showNewView) brings a set of its own.
    readonly #viewsRead = new WeakMap<GridViewRead, { readonly selection: Selection; readonly set: number }>();
    #viewAhead: {
        readonly selection: Selection | ViewPlace | undefined; readonly set: number | undefined;
        readonly version: number; readonly topPx: number; readonly leftPx: number;
    } | undefined;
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
    // The References coloured and outlined (ADR-0057): the colouring, the columns and the key colours.
    readonly #referenceOutlines = new ReferenceOutlines();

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
            get inputRoot() { return view.#inputRoot; },
            get reports() { return view.#reports; },
            get ids() { return view.#ids; },
            get scroller() { return view.#scroller; },
            get destroyed() { return view.#destroyed; },
            get options() { return view.#options; },
            get source() { return view.#source; },
            get state() { return view.#state; },
            get rowsAsked() { return view.#rowsAsked; },
            rowInHand: at => view.#rowInHand(at),
            sequence: state => view.#sequence(state),
            orderNow: () => view.#orderNow(),
            get rowSetAhead() { return view.#viewAhead?.set; },
            stillUnder: given => view.#stillUnder(given),
            handedVersion: () => view.#handedVersion(),
            get totalRows() { return view.#totalRows; },
            get pager() { return view.#pager; },
            get statusLine() { return view.#statusLine; },
            turnPageTo: row => { view.#turnPageTo(row); },
            get extent() { return view.#extent; },
            get columnNames() { return view.#columnNames; },
            get visible() { return view.#visible; },
            get placeholderMode() { return view.#placeholderMode; },
            get passOwed() { return view.#passOwed; },
            get scrollable() { return view.#scrollable; },
            get editing() { return view.#editor.open !== undefined; },
            get openEdit() { return view.#editor.open; },
            get editor() { return view.#editor; },
            get entries() { return view.#entries; },
            get editedRow() { return view.#editedRow; },
            get commits() { return view.#commits; },
            get dialogs() { return view.#dialogs; },
            get help() { return view.#help; },
            get editorPlace() { return view.#editorPlace; },
            get editText() { return view.#editText; },
            get aims() { return view.#aims; },
            get colouredText() { return view.#colouredText; },
            colouring: () => view.#colouring(),
            get point() { return view.#point; },
            get referenceOutlines() { return view.#referenceOutlines; },
            get referenceDrag() { return view.#referenceDrag; },
            get fillHandle() { return view.#fillHandle; },
            rowAt: row => view.#rowAt(row),
            heldRowAt: row => view.#heldRowAt(row),
            rowIsPainted: row => view.#rowIsPainted(row),
            cellIsPainted: position => view.#cellIsPainted(position),
            rowOf: at => view.#rowOf(at),
            spanOf: at => view.#spanOf(at),
            rowNumberOf: index => view.#rowNumberOf(index),
            rowNumbered: index => view.#rowNumbered(index),
            get rowHeadings() { return view.#rowHeadings; },
            get pressedRows() { return view.#pressedRows; },
            columnNamed: name => view.#columnNamed(name),
            cellId: position => view.#cellId(position),
            cellNaming: focus => view.#cellNaming(focus),
            get rowMarks() { return view.#rowMarks; },
            get find() { return view.#find; },
            get errorStep() { return view.#errorStep; },
            get markPresses() { return view.#markPresses; },
            get buttons() { return view.#buttons; },
            cellIconRoomPx: (row, column) => view.#cellIconRoomPx(row, column),
            toggleRoomPx: (column, row) => view.#toggleRoomPx(column, row),
            get viewport() { return view.#viewport; },
            get rows() { return view.#rows; },
            get spacer() { return view.#spacer; },
            get table() { return view.#table; },
            get rowPanels() { return view.#rowPanels; },
            get panelKeyboard() { return view.#panelKeyboard; },
            rowPanelHeightsNow: () => view.#rowPanelHeightsNow(),
            get keyField() { return view.#keyField; },
            get typing() { return view.#typing; },
            get keyboard() { return view.#keyboard; },
            get rootKeys() { return view.#rootKeys; },
            get editorKeys() { return view.#editorKeys; },
            get focusKeys() { return view.#focusKeys; },
            get metaIsPrimary() { return view.#metaIsPrimary; },
            get keyFieldLayer() { return view.#keyFieldLayer; },
            get header() { return view.#header; },
            get headerControls() { return view.#headerControls; },
            get filterBands() { return view.#filterBands; },
            get headerPx() { return view.#headerPx; },
            get headerRowCount() { return view.#headerRowCount; },
            get bandHeightPx() { return view.#bandHeightPx; },
            get bands() { return view.#bands; },
            get layers() { return view.#layers; },
            get cells() { return view.#cells; },
            get highlights() { return view.#highlights; },
            get styles() { return view.#styles; },
            get appearances() { return view.#appearances; },
            appearanceOf: (row, column) => view.#appearanceOf(row, column),
            get widths() { return view.#widths; },
            get cellWidths() { return view.#cellWidths; },
            get autoWidths() { return view.#autoWidths; },
            fittedPx: index => view.#fittedPx(index),
            get devicePixelRatio() { return view.#devicePixelRatio; },
            get bar() { return view.#bar; },
            get barPx() { return view.#barPx; },
            underBar: style => view.#underBar(style),
            get formulaBarPx() { return view.#formulaBarPx; },
            cellLeftPx: column => view.#cellLeftPx(column),
            scrollClearance: (at, pinnedColumn) => view.#scrollClearance(at, pinnedColumn),
            cellBoxPx: (row, column) => view.#cellBoxPx(row, column),
            get geometry() { return view.#geometry; },
            get placement() { return view.#placement; },
            rowHeightsNow: () => view.#rowHeightsNow(),
            get rowFitting() { return view.#rowFitting; },
            get scrollLeftPx() { return view.#scrollLeftPx; },
            get scrollTopPx() { return view.#scrollTopPx; },
            readScroll: () => { view.#onScroll(); },
            get visibleWidthPx() { return view.#visibleWidthPx; },
            get visibleHeightPx() { return view.#visibleHeightPx; },
            get hover() { return view.#hover; },
            get pointer() { return view.#pointer; },
            get presses() { return view.#presses; },
            get headerPresses() { return view.#headerPresses; },
            readableEdge: (visible, geometry) => view.#readableEdge(visible, geometry),
            get headings() { return view.#headings; },
            get columnDrag() { return view.#columnDrag; },
            listenOnBand: band => { view.#listenOnBand(band); },
            get grouping() { return view.#grouping; },
            get rowResize() { return view.#rowResize; },
            get touch() { return view.#touch; },
            get edgeScroll() { return view.#edgeScroll; },
            get visualViewport() { return view.#visualViewport; },
            get selection() { return view.#held.selection; },
            selectionInView: ranges => view.#selectionInView(ranges),
            get held() { return view.#held; },
            reconcileSelection: () => { view.#reconcileSelection(); },
            get toggledFocus() { return view.#toggledFocus; },
            firstVisibleCell: () => view.#firstVisibleCell(),
            get firstVisibleColumn() { return view.#firstVisibleColumn; },
            get firstVisibleRow() { return view.#firstVisibleRow; },
            apply: next => view.#apply(next),
            focusAt: target => { view.#focusAt(target); },
            stepScroll: (topPx, leftPx) => view.#stepScroll(topPx, leftPx),
            get reveals() { return view.#reveals; },
            labelOf: id => view.#labelOf(id),
            get message() { return view.#message; },
            get live() { return view.#live; },
            invalidate: () => { view.#invalidate(); },
            write: (element, key, name, value) => { view.#write(element, key, name, value); },
            resolve: () => { view.#resolve(); },
            retakeOptions: () => { view.#retakeOptions(); },
            showFromTop: () => { view.#showFromTop(); },
            standAtFoot: band => { view.#standAtFoot(band); },
            askReferences: () => { view.#askReferences(); },
            get popovers() { return view.#popovers; },
            get columnMenu() { return view.#columnMenu; },
            get contextMenu() { return view.#contextMenu; },
            openColumnPanel: () => view.openColumnPanel(),
            get slotsOwed() { return view.#settledHolds > 0; },
            slotsDrawn: () => view.#slotsDrawn(),
            get inputOrder() { return view.#inputOrder; },
            get heldInputs() { return view.#heldInputs; },
            get heldCommands() { return view.#heldCommands; },
            get works() { return view.#works; },
            get history() { return view.#history; },
            showSettled: settled => { view.#showSettled(settled); },
            lookSettled: () => { view.#lookSettled(); },
            cutText: target => view.#cutText(target),
            get gate() { return view.#gate; },
            get userWrites() { return view.#userWrites; },
            get writeKeys() { return view.#writeKeys; },
            get rowEdits() { return view.#rowEdits; },
            get copies() { return view.#copies; },
            get pastes() { return view.#pastes; },
            get pointed() { return view.#pointed; },
            get templateCells() { return view.#templateCells; },
        };
    }

    // What the grid says to an assistive technology (ADR-0033).
    readonly #live: LiveRegion<Row>;
    // Find and Replace (ADR-0055, ADR-0332, ADR-0333).
    readonly #find = new FindAndReplace<Row>(this.#host);
    // The user's own writes count as seen, for the Overwrite Notice (ADR-0142, D1).
    readonly #userWrites = new UserWrites<Row>(this.#host);
    // Pointed at from outside (ADR-0058).
    readonly #pointed = new OutsidePointing<Row>(this.#host);
    // Rows added and deleted (ADR-0858).
    readonly #rowEdits = new RowEdits<Row>(this.#host);
    // What a write goes through, whichever gesture raised it (ADR-0035, ADR-0380, ADR-0520, ADR-0790).
    readonly #gate = new WriteGate<Row>(this.#host);
    // Delete and the fill keys (ADR-0054, ADR-0035).
    readonly #writeKeys = new WriteKeys<Row>(this.#host);
    // The fill handle (ADR-0050, item 5), and the Fill by touch (ADR-0700 section 11).
    readonly #fillHandle = new FillHandle<Row>(this.#host);
    // The error step (ADR-0381 section 3).
    readonly #errorStep = new ErrorStep<Row>(this.#host);
    // The copies made from the grid (ADR-0005), and the one outlined (ADR-0170).
    readonly #copies = new Copies<Row>(this.#host);
    // The pager (ADR-0015).
    readonly #pager: Pager<Row>;
    // Pastes into the grid (ADR-0014, ADR-0035).
    readonly #pastes = new Pastes<Row>(this.#host);
    // The open edit's text, over both the surfaces it is typed in (ADR-0051).
    readonly #editText = new EditText<Row>(this.#host);
    // Point (ADR-0051): the outline an open edit's Reference is written by.
    readonly #point = new Pointing<Row>(this.#host);
    // A Reference dragged by its outline (ADR-0480).
    readonly #referenceDrag = new ReferenceDrag<Row>(this.#host);
    // What stands under an editor while its text is typed: completion, choices, a calendar (ADR-0051, ADR-0850, ADR-0851).
    readonly #help: EntryHelp<Row>;
    // The text of the open edit in the colours of its References (ADR-0057): the layers beneath the Cell Editor and the Formula Bar's field.
    readonly #colouredText = new ColouredText<Row>(this.#host);
    // The status line after the rows (ADR-0014, ADR-0043, ADR-0130, ADR-0381).
    readonly #statusLine: StatusLine<Row>;
    // What is said at a cell in a tooltip of its own (ADR-0034, ADR-0583).
    readonly #message: CellMessage<Row>;
    // A column's width or place, dragged (ADR-0011, ADR-0016, ADR-0032, ADR-0700 section 10, ADR-0862).
    readonly #columnDrag = new ColumnDrag<Row>(this.#host);
    // A row's height by its heading's lower edge (ADR-0871).
    readonly #rowResize = new RowResize<Row>(this.#host);
    // Touch on the rows, and the Selection Handle (ADR-0260, ADR-0700).
    readonly #touch: TouchInput<Row>;
    // What stands over the grid, one at a time: a menu, the find panel, a frame (ADR-0040).
    readonly #popovers = new Popovers<Row>(this.#host);
    // A column's menu: its commands and its filter (ADR-0010, ADR-0044).
    readonly #columnMenu = new ColumnMenu<Row>(this.#host);
    // The Context Menu (ADR-0036, ADR-0039, ADR-0040).
    readonly #contextMenu = new ContextMenu<Row>(this.#host);
    // The rows as painted, and the row a press on one acts on now (ADR-0142).
    readonly #pressedRows = new PressedRows<Row>(this.#host);
    // The presses on the rows' checkboxes and on the header's (ADR-0043).
    readonly #markPresses = new MarkPresses<Row>(this.#host);
    // The buttons in the rows' cells: actions, toggles, Cell Buttons and checkboxes (ADR-0020, ADR-0710, ADR-0734, ADR-0850).
    readonly #buttons = new RowButtons<Row>(this.#host);
    // The clicks on a row's buttons and checkboxes held behind earlier input (ADR-0240).
    readonly #heldCommands = new HeldRowCommands<Row>(this.#host);
    // The Focus a toggle remembers for the columns or the rows that answer it (ADR-0011, ADR-0710).
    readonly #toggledFocus = new ToggledFocus<Row>(this.#host);
    // Whole columns and rows selected by their Headings, and the Size Tip (ADR-0050, ADR-0052).
    readonly #headings = new HeadingDrag<Row>(this.#host);
    // The page scrolled while a drag's pointer rests at the grid's edge (ADR-0008).
    readonly #edgeScroll = new EdgeScroll<Row>(this.#host);
    // What the Formula Bar shows of the Focus, and the edit typed in it (ADR-0051).
    readonly #barEditing = new BarEditing<Row>(this.#host);
    // The Search Box, the Filter Row and the conditions across columns (ADR-0852, ADR-0853, ADR-0855).
    readonly #filterBands: FilterBands<Row>;
    // The Group Panel, and the columns the rows are grouped by (ADR-0862).
    readonly #grouping: Grouping<Row>;
    // The Column Panel, where the user chooses the columns shown (ADR-0856).
    readonly #chosenColumns = new ChosenColumns<Row>(this.#host);
    // The row the pointer is over (ADR-0029).
    readonly #hover = new HoverBand<Row>(this.#host);
    // Cells brought into view, and the page that follows them (ADR-0012, ADR-0204).
    readonly #reveals = new Reveals<Row>(this.#host);
    // The fonts the grid and its cells are painted in, as the browser measured them (ADR-0630, ADR-0875).
    readonly #fonts = new GridFonts<Row>(this.#host);
    // Where the Cell Editor stands over its cell, and how it looks there (ADR-0010).
    readonly #editorPlace: EditorPlace<Row>;
    // What is typed with no edit open: the Keyboard Field, and what an IME composes in it (ADR-0080).
    readonly #typing = new KeyboardField<Row>(this.#host);
    // The content a Consumer's templates mount in cells (ADR-0020).
    readonly #templateCells = new TemplateCells<Row>(this.#host);
    // The keyboard's way into a Row Panel and back (ADR-0876 section 6).
    readonly #panelKeyboard = new RowPanelKeyboard<Row>(this.#host);
    // The bands of Pinned Rows, and of the group rows held under the header (ADR-0600, ADR-0711).
    readonly #bands: RowBands<Row>;
    // The Selection as painted over the rows, and what else the selection layers carry (ADR-0008, ADR-0206).
    readonly #layers: SelectionPainter<Row>;
    // What takes the Change Highlights away once their time is up (ADR-0068).
    readonly #highlights = new HighlightTimer<Row>(this.#host);
    // The Row Headings (ADR-0050): their width, what each says, and what the Selection marks them by.
    readonly #rowHeadings = new RowHeadings<Row>(this.#host);
    // What paints a cell: its text or the number it does not fit, its look, and what stands beside its text.
    readonly #cells = new CellPainter<Row>(this.#host);
    // The rows as painted, and what paints each again only where what it shows has changed (ADR-0003).
    readonly #rowPainter = new RowPainter<Row>(this.#host);
    // The Consumer's work in the Input Order, and the grid's own (ADR-0240 section 6).
    readonly #works = new PlacedWorks<Row>(this.#host);
    // What takes a held input again at its turn, where it lands then (ADR-0380 section 3).
    readonly #heldInputs = new HeldInputs<Row>(this.#host);
    // The rows asked of the source (ADR-0001), and what waits for the Focus's among them.
    readonly #rowsAsked = new RowsAsked<Row>(this.#host);
    // What typing is aimed at (ADR-0142), and whether it waits for its row (ADR-0204).
    readonly #aims = new TypingAims<Row>(this.#host);
    // The Input Order (ADR-0240): what answer is out, and the inputs held behind it.
    readonly #inputOrder = new InputOrder<Row>(this.#host);
    // Undo and redo (ADR-0790): a step asked of the history, and what it put back shown.
    readonly #history = new HistorySteps<Row>(this.#host);
    // What a cell holds as text, and whether it takes an edit (ADR-0035, ADR-0520).
    readonly #entries = new CellEntries<Row>(this.#host);
    // The visual viewport, heard while a frame placed against it stands (ADR-0262).
    readonly #visualViewport = new VisualViewport<Row>(this.#host);
    // The editing dialog of a touch, and its stage of choosing a Reference (ADR-0700).
    readonly #dialogs = new EditDialogs<Row>(this.#host);
    // The open edit among the rows as they come and go (ADR-0142, ADR-0331).
    readonly #editedRow = new EditedRow<Row>(this.#host);
    // What commits an edit, in its cell or over the Selection (ADR-0007).
    readonly #commits = new EditCommits<Row>(this.#host);
    // The Cell Editor: the edit that is open, and the field it is typed in (ADR-0010).
    readonly #editor = new CellEditor<Row>(this.#host);
    // The Cell Editor's keys (ADR-0010).
    readonly #editorKeys = new EditorKeys<Row>(this.#host);
    // Where a pointer event is among the cells and the headers, read from its own offsets (ADR-0012).
    readonly #pointer = new PointerPlace<Row>(this.#host);
    // Where the keyboard is, how it came there, and whether the next Tab leaves (ADR-0012, ADR-0080).
    readonly #keyboard = new KeyboardPlace<Row>(this.#host);
    // A header's own button, and a Header Group's toggle (ADR-0911, ADR-0400).
    readonly #headerControls = new HeaderControls<Row>(this.#host);
    // What a key does from the Focus: moves it, or engages with its cell (ADR-0012, ADR-0020).
    readonly #focusKeys = new FocusKeys<Row>(this.#host);
    // Presses on the grid and the drag one begins (ADR-0012, ADR-0008).
    readonly #presses = new GridPresses<Row>(this.#host);
    // Presses on the header, their clicks and double clicks (ADR-0012, ADR-0050).
    readonly #headerPresses = new HeaderPresses<Row>(this.#host);
    // The keys typed in the grid, heard on its root ahead of anything inside it (ADR-0010, ADR-0018).
    readonly #rootKeys = new RootKeys<Row>(this.#host);

    constructor(root: HTMLElement, options: GridOptions<Row>, reports: BrowserReports) {
        this.#root = root;
        this.#inputRoot = gridInputRoot(root);
        this.#reports = reports;
        this.#live = new LiveRegion<Row>(this.#host);
        this.#touch = new TouchInput<Row>(this.#host);
        instances += 1;
        this.#ids = `ex${instances}-`;
        const doc = root.ownerDocument;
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
            this.#statusLine.marksChanged();
            this.#invalidate();
        });
        this.#header = new HeaderBand(doc, `${this.#ids}header`, {
            labelOf: id => this.#labelOf(id), buttonAt: place => this.#headerControls.buttonAt(place), markBox: this.#rowMarks.headerBox,
        });
        this.#viewport = element('div', { class: 'ex-viewport', 'data-ex-claims': 'contextmenu' });
        this.#rows = rowsBoxOf(doc, `${this.#ids}rows`);
        // The selection layers (ADR-0008, ADR-0206) are the Viewport's first children, so they ride its translation and
        // pass under the pinned cells.
        this.#layers = new SelectionPainter<Row>(this.#host);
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
        this.#editorPlace = new EditorPlace<Row>(this.#host);
        this.#bands = new RowBands<Row>(this.#host);
        // The message a Reject or a refusal holds the editor with (ADR-0034): a tooltip outside the scroller,
        // which the editor is described by. Not a live region: the root's says it once.
        this.#message = new CellMessage<Row>(this.#host);
        this.#loadingSlot = new ShownSlot('loadingIndicator', element('div', { class: 'ex-loading-indicator' }));
        // The completion list and hint, beneath the surface typed in, outside the scroller as the message is (ADR-0051).
        this.#help = new EntryHelp<Row>(this.#host);
        this.#rowPanels = new RowPanelSlots(doc);
        this.#pager = new Pager<Row>(this.#host);
        this.#statusLine = new StatusLine<Row>(this.#host);
        this.#bar = new FormulaBar(doc, this.#barEditing.hooks, { text: undefined, nameBox: undefined });
        this.#grouping = new Grouping<Row>(this.#host);
        // A caret moved in the bar's text, as in the editor's (ADR-0051), and the events the coloured text follows,
        // heard on the band whichever field stands in it.
        this.#bar.band.addEventListener('keyup', this.#barEditing.onCaret);
        this.#bar.band.addEventListener('mouseup', this.#barEditing.onCaret);
        this.#bar.band.addEventListener('compositionend', this.#editText.onComposed);
        this.#colouredText.hear(this.#bar.band);
        this.#filterBands = new FilterBands<Row>(this.#host);
        this.#spacer.append(this.#table, this.#header.element, this.#viewport);
        this.#scroller.append(this.#spacer);
        const probe = element('div', { class: 'ex-ceiling-probe', 'aria-hidden': 'true' });
        const ofHeight = (height: number): HTMLElement => element('div', { style: `position: absolute; top: 0; width: 1px; height: ${height}px` });
        const [tallest, lower] = [ofHeight(tallestProbePx), lowerProbesPx.map(ofHeight)];
        probe.append(tallest, ...lower);
        root.replaceChildren(stamp, notice, this.#scroller, this.#live.element, probe);
        this.#styles = new ColumnStyles(new ColumnGeometry({ widthsPx: [], pinnedCount: 0, viewportWidthPx: 1 }));
        this.#metaIsPrimary = reports.metaIsPrimary();

        // A first pass that throws leaves nothing listening either: there is no handle to stop it with.
        let drawn = false;
        try {
            this.#commit(taken, undefined);
            this.#wordNotice();
            this.#hear(this.#scroller, 'scroll', () => { this.#onScroll(); }, { passive: true });
            this.#inputOrder.hear();
            // The keys, heard on the root in the capture phase, ahead of anything inside it (ADR-0018).
            this.#hear(root, 'keydown', this.#rootKeys.onKeyDown, true);
            this.#hear(this.#viewport, 'mousedown', this.#presses.onPress);
            // A press the browser aimed at the scroll content itself, before the grid painted at a scroll it had not
            // reported yet (PointerPlace.pointOf). The rows' box and the header bubble through here and are answered by their own.
            this.#hear(this.#spacer, 'mousedown', this.#presses.onContentPress);
            this.#hear(this.#viewport, 'mouseup', this.#presses.onRelease);
            this.#hear(this.#viewport, 'mousedown', this.#buttons.onPress);
            this.#hear(this.#viewport, 'click', this.#buttons.onClick);
            this.#hear(this.#viewport, 'mousedown', this.#markPresses.onPress);
            this.#hear(this.#viewport, 'click', this.#markPresses.onClick);
            this.#hear(this.#viewport, 'dblclick', this.#presses.onDoubleClick);
            this.#hear(this.#viewport, 'contextmenu', this.#contextMenu.onContextMenu);
            this.#touch.attach();
            for (const band of this.#bands.all) this.#listenOnBand(band.element);
            this.#hear(root, 'mousedown', this.#presses.onRootPress, true);
            this.#hear(root, 'mouseup', this.#presses.onRootRelease, true);
            this.#hear(root, 'focus', this.#keyboard.onFocused, true);
            this.#hear(keyField, 'input', this.#typing.onInput);
            this.#hear(keyField, 'compositionstart', this.#typing.onComposing);
            this.#hear(keyField, 'compositionend', this.#typing.onComposed);
            this.#hear(root, 'keyup', this.#keyboard.onKeyUp, true);
            this.#hear(this.#header.element, 'mousedown', this.#headerPresses.onPress);
            this.#hear(this.#header.element, 'click', this.#headerPresses.onClick);
            this.#hear(this.#header.element, 'dblclick', this.#headerPresses.onDoubleClick);
            this.#hear(root, 'focusout', this.#keyboard.onLeft);
            // The browser's own copy command fires the copy event on the root that holds the keyboard; Ctrl+C is
            // never a key of the grid's, which would prevent the very command that fires it (ADR-0005).
            this.#hear(root, 'copy', this.#copies.onCopy);
            this.#hear(root, 'paste', this.#pastes.onPaste);
            this.#stops.push(
                () => { this.#touch.detach(); },
                () => { this.#inputOrder.stopHearing(); },
                () => { this.#presses.stopHearingDrag(); },
                () => { this.#columnDrag.end(); },
                () => { this.#rowResize.end(); },
                () => { root.removeEventListener('mousemove', this.#hover.onMove); },
                () => { root.removeEventListener('mouseleave', this.#hover.drop); },
            );
            // Each report is held as it begins, after what takes the listeners back: one that refuses the root,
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
            this.#stops.push(this.#copies.watch());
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

    // The options last taken, taken again.
    #retakeOptions(): void {
        this.update(defined(this.#lastOptions, 'the options last taken'));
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
        this.#inputOrder.count();
        this.#invalidate();
        // The Consumer's call is answered here: a commit pending makes it false, and nothing takes it again.
        if (!this.#commits.commit(false)) return false;
        // A menu standing at the old place closes, and a drag ends, so its next move does not reshape the place
        // from the old anchor.
        this.#popovers.close(true);
        this.#presses.setDragging(false);
        this.#buttons.leaveCell();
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
            this.#reveals.show(target);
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
        if (this.#editor.open !== undefined) throw new Error('A match is placed with no edit open: a Find step never lands over one (ADR-0332).');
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
        this.#inputOrder.count();
        this.#invalidate();
        return true;
    }

    /** Stops hearing everything and empties the root. */
    destroy(): void {
        if (this.#destroyed) return;
        this.#destroyed = true;
        this.#fonts.forget();
        for (const drawn of this.#heldDrawn.splice(0)) drawn();
        this.#cancelSettle?.();
        this.#live.dropOwed();
        this.#cancelBoxTold?.();
        this.#reveals.giveUp();
        this.#cancelDayTurn?.();
        this.#edgeScroll.stop();
        this.#highlights.stop();
        this.#copies.giveUp();
        this.#writeKeys.abandon();
        this.#errorStep.giveUp();
        this.#find.giveUpStep();
        this.#inputOrder.giveUp();
        this.#rowsAsked.look();
        this.#heldCommands.forget();
        this.#heldInputs.giveUp();
        this.#works.giveUp();
        this.#editor.giveUp();
        this.#point.end();
        this.#point.tell();
        // A declaration this grid answered for is answered no more: its steps find no grid.
        this.#pointed.bind(undefined);
        // The keys go with the edit: a Consumer outlining a table's column for them hears that none is read (ADR-0057).
        this.#referenceOutlines.tellKeys(this.#colouring(), this.#options.referenceOutlines.onReferenceKeyColoursChanged);
        this.#colouredText.dispose();
        this.#rowPainter.dispose();
        // What the opener's closed throws is thrown once the rest of the grid has gone.
        const failed = this.#popovers.dispose();
        for (const stop of this.#stops) stop();
        // A frame that stood against the visual viewport went with the grid: it is heard no more (ADR-0262, RT-15).
        this.#fillHandle.forget();
        this.#visualViewport.forget();
        this.#unsubscribe?.();
        this.#letGoOfRowFit();
        this.#letGoOfPosition();
        this.#rowMarks.destroy();
        this.#statusLine.dispose();
        this.#help.dispose();
        this.#message.dispose();
        this.#loadingSlot.hide();
        this.#bar.dispose();
        this.#filterBands.dispose();
        // Every Template cell's content is taken away with the grid (ADR-0020).
        this.#templateCells.dispose();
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
        return { autoWidths: this.#autoWidths, measuredFont: key => this.#fonts.measured(key), measuredLineFont: key => this.#fonts.measuredLine(key) };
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
        if (search === undefined || shown.length === 0 || !searchesEqual(search, { ...search, columns: this.#filterBands.searched })) return;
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
            this.#history.begin(this.#state.restored);
            this.#sequenceOffset = shown === undefined ? 0 : shown + 1 - this.#state.rowSequenceVersion;
            this.#rowsAsked.forget();
            this.#userWrites.takenIn(window, windowStart);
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
            this.#rowPainter.forget();
        }
        this.#rowMarks.bind(taken.marks, taken.rowKind);
        if (taken.pageSize !== was?.pageSize) {
            this.#topRowOwed = this.#pager.resized(was?.pageSize);
            this.#viewScrollUnclamped = true;
        }
        // A Placeholder wears its stripe too, and is painted again with it.
        if (taken.stripeRows !== was?.stripeRows) this.#rowPainter.forgetPlaceholders();
        // A handle taken away takes its drag with it: nothing it reached is raised, and the rest of the gesture is
        // no selection drag either.
        if (!taken.showFillHandle && this.#fillHandle.dragging) this.#presses.setDragging(false);
        if (taken.highlightHoverRow !== (was?.highlightHoverRow === true)) {
            // Heard only while the band is on: off, a pointer crossing the grid costs nothing (ADR-0021's fifth
            // entry, which the Script Core keeps as its own rule).
            if (taken.highlightHoverRow) {
                this.#root.addEventListener('mousemove', this.#hover.onMove);
                this.#root.addEventListener('mouseleave', this.#hover.drop);
            } else {
                this.#root.removeEventListener('mousemove', this.#hover.onMove);
                this.#root.removeEventListener('mouseleave', this.#hover.drop);
                this.#hover.forget();
            }
        }
        this.#message.optionsTaken(was);
        if (taken.onRowHeightChanged === undefined) this.#rowResize.end();
        this.#fonts.hearOf(taken);
        this.#toggledFocus.forgetUnheard(taken);
        // A Placeholder wears its position's heading, and is painted again with new labels.
        if (taken.rowHeadings !== was?.rowHeadings || taken.rowHeadingGaps !== was?.rowHeadingGaps) this.#rowPainter.forgetPlaceholders();
        if (taken.summaryFigures !== was?.summaryFigures) this.#statusLine.figuresHandedBack();
        this.#point.review();
        if (taken.completeEditorText === undefined && was?.completeEditorText !== undefined) this.#help.close();
        this.#pointed.bind(taken.pointedAt);
        this.#find.reviewPanel();
        this.#chosenColumns.review();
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
            line: taken.lineFont?.metrics ?? LineMetrics.known(cellMetrics, taken.measuredFont), read: this.#fonts.measuredCell,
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
    #sequence(state: GridSourceState<Row> = this.#state): number {
        return state.rowSequenceVersion + this.#sequenceOffset;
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
        this.#history.takeIn(this.#state.restored);
        this.#heldCommands.noteRowsLeft();
        this.#statusLine.rowsHanded(previous);
        this.#userWrites.takenIn(window, windowStart);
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

    #onScroll(): void {
        // Read when the repaint yields to a scroll the user makes meanwhile (ADR-0012).
        if (this.#reveals.repainting) return;
        // The offsets the browser holds, read on the scroll it reports, and at a press before it is reported
        // (GridPresses.onRootPress): the one read this grid makes.
        const held = this.#scroller.scrollTop;
        const left = this.#scroller.scrollLeft;
        // Where the browser put an offset the grid wrote before it told the Layout Ceiling is not a scroll: the grid
        // still means the offset it wrote. Any other offset is somebody's, and stands (ADR-0053).
        if (held !== this.#landedUntoldPx) this.#landedUntoldPx = undefined;
        const top = this.#landedUntoldPx === undefined ? held : this.#scrollTopPx;
        if (top === this.#scrollTopPx && left === this.#scrollLeftPx) return;
        this.#reveals.scrolledAway();
        this.#aims.follow();
        // A pointer at rest is over another cell now: the rest is waited for again from the next movement (ADR-0034).
        this.#message.dropRest();
        // The rows moved under a still pointer: the band would stand on a row the pointer is no longer over. It
        // goes, and the next movement brings it back. Panning sideways moves no row under it.
        if (top !== this.#scrollTopPx) this.#hover.drop();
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
        const revealed = this.#reveals.stage();
        this.#reveals.stageFollow();
        // The cell a message is settled on is asked about the row this pass paints at it, before the paint, so the
        // message that stands is never taken down and put back for a read. The Consumer's answer may throw: the rows
        // are painted all the same, and the failure is the Consumer's to hear.
        try {
            this.#message.follow();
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
        if (revealed || this.#movedOverCeiling) this.#reveals.repaintAfter(this.#scrollTopPx, this.#scrollLeftPx);
        this.#movedOverCeiling = false;
        this.#editor.focus();
        this.#colouredText.gate();
        this.#tellHeldPosition();
        this.#rowsAsked.ask();
        this.#rowsAsked.look();
        this.#raiseSelection();
        this.#referenceOutlines.tellKeys(this.#colouring(), this.#options.referenceOutlines.onReferenceKeyColoursChanged);
        this.#point.tellOwed();
        this.#statusLine.ask();
        this.#lookSettled();
    }

    // Settled while nothing is owed: no pass, no fling's settle, no announcement, no reveal's repaint and
    // no page follow, and the browser has told the box and the ceiling (ADR-0220). A follow armed while the box
    // holds no row waits on the browser to grow the box, which nothing the grid does brings, so it is not owed.
    #lookSettled(): void {
        this.#showSettled(!this.#passOwed && this.#cancelSettle === undefined && !this.#live.owes
            && this.#cancelBoxTold === undefined && !this.#filterBands.waits
            && !this.#reveals.underWay
            && !this.#copies.writing && this.#viewportReport !== undefined && this.#ceilingPx !== undefined
            && !this.#ceilingUnpainted
            && !this.#popovers.fetching
            && !this.#find.out && !this.#errorStep.out && !this.#statusLine.countingErrors && !this.#inputOrder.answerOut
            && !this.#message.owed && this.#settledHolds === 0);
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
        return this.#grouping.topPx + (this.#options.grouping?.shown === true ? this.#options.metrics.headerHeightPx : 0);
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

    // Another page is shown from its top (ADR-0015): the offset is written with the rows the pass paints, and the
    // pointer's band and rest go with the rows that moved from under it.
    #showFromTop(): void {
        this.#scrollTopPx = 0;
        this.#scrollOwed = true;
        this.#hover.forget();
        this.#message.dropRest();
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
        if (visibleHeightPx < this.#visibleHeightPx) this.#popovers.boxShrunk(visibleHeightPx);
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
            this.#bands.hold([]);
            this.#scrollable = undefined;
            this.#geometry = undefined;
            this.#resolveColumnGeometry(visibleWidthPx);
            return;
        }
        // The rows share the scroll content with the header band, so they get what it leaves, under the
        // ceiling less the band (ADR-0013, ADR-0053). Under a pager the arithmetic runs over the page alone: the
        // scrollbar spans the page, and the page's edge is where a drag stops (ADR-0015).
        const size = this.#options.pageSize;
        this.#pager.keepInResult();
        const { firstRow } = this.#pager;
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
        this.#bands.hold(geometry.heldGroupRowsAt(this.#scrollTopPx));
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
            togglePx: this.#toggleRoomPx(column.name, row), buttonPx: this.#buttons.roomPx(row, resolved), iconPx: this.#cellIconRoomPx(row, column),
            indentPx: this.#options.cellPaint.indentPxOf(row, column, this.#options.cellPaint.layoutOf(row, column)),
        });
    }

    // What the header of the column at `index` needs now (ADR-0016): its label and what stands beside it under the
    // grid's Header Display, and a box for the funnel while the Filter names the column, charged only to a header
    // that has no box already (ADR-0500, ADR-0502). Read from what the grid is told, never from a layout.
    #headerNeedPx(index: number): number {
        const { column, header } = itemAt(this.#options.columns, index);
        return this.#options.metrics.headerRequiredPx({
            label: header, menuButton: !this.#options.hideColumnMenu || this.#headerControls.buttonAt({ column: column.name }) !== undefined, sortable: column.queryable !== false, display: this.#options.headerDisplay,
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
        const leadPx = this.#rowHeadings.widthPx();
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
        if (this.#rowHeadings.restyle(leadPx)) this.#rowPainter.forgetPlaceholders();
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
        this.#toggledFocus.review(was);
        this.#held = columnsMoved ? HeldSelection.empty(version) : this.#held.under(version);
        const kept = columnsMoved ? this.#toggledFocus.afterColumns(names) : this.#toggledFocus.afterRows();
        if (kept !== undefined) this.#held = HeldSelection.of(version, Selection.empty.click(kept, this.#extent));
        // A view handed ahead is taken with the version it names, so the Selection and the version arrive together
        // and nothing between them meets an empty one (ADR-0331). One that does not fit the rows shown is not.
        const ahead = this.#viewAhead;
        if (ahead !== undefined && ahead.version === this.#handedVersion()) {
            this.#viewAhead = undefined;
            this.#editedRow.showSet(ahead.set, left);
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
                    this.#reveals.show(shown.focus);
                }
            }
            // The offsets come back either way: the browser keeps them inside the rows shown.
            this.#scrollTopPx = ahead.topPx;
            this.#scrollLeftPx = ahead.leftPx;
            this.#scrollOwed = true;
            this.#viewScrollUnclamped = true;
        }
        this.#rowEdits.takenIn(was, columnsMoved);
        this.#history.show(was);
        // Cells merged or unmerged under a Selection that stands: its ranges hold whole merges again (ADR-0877).
        const { mergedCells } = this.#state;
        if (mergedCells !== this.#mergedReconciled || ahead !== undefined) {
            this.#mergedReconciled = mergedCells;
            this.#held = this.#held.with(this.#held.selection.refitted(this.#extent));
        }
        if (!was.isEmpty && this.#held.selection.isEmpty) {
            this.#aims.lost({
                focus: columnsMoved ? undefined : was.focus,
                reason: this.#source === this.#heldSource ? 'orderMoved' : 'sourceChanged',
                chosenAction: columnsMoved || was.focus === undefined ? undefined : this.#buttons.chosenAt(was.focus),
                told: false,
            });
        }
        this.#heldSource = this.#source;
        this.#columnNames = names;
        this.#popovers.reconcile(columnsMoved);
        this.#editedRow.reconcile();
        // The Copied Range is written in the same coordinates and dropped on the same triggers; it also goes
        // when a copied cell the Window holds comes to read otherwise (ADR-0170).
        this.#copies.reviewOutline();
    }

    // Takes a gesture's Selection; whether it changed anything.
    #apply(next: Selection): boolean {
        this.#aims.taken();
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
        if (before === undefined ? focus !== undefined : focus === undefined || !sameCell(before, focus)) this.#message.focusMoved(focus);
        this.#live.follow(selection);
        this.#options.onSelectionChanged?.(selection);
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

    // The room a Cell Icon takes from its cell's text (ADR-0771 section 3).
    #cellIconRoomPx(row: Row, column: GridColumn<Row>): number {
        return this.#options.cellPaint.cellAppearance?.(row, column).icon === undefined ? 0 : this.#options.metrics.cellIconRoomPx;
    }

    // The whole text of a cell painted cut or as `####`, or of a header whose label is cut, by the widths the grid decides
    // both from, never by a measurement (ADR-0016, ADR-0021): an estimate errs wide, so a text that is cut is never missed.
    #cutText(target: CellPosition | { readonly header: number }): string | undefined {
        if ('header' in target) {
            const column = this.#options.columns[target.header];
            return column !== undefined && this.#headerNeedPx(target.header) > this.#styles.geometry.declaredWidthPxOf(target.header) ? column.header : undefined;
        }
        const row = this.#placeholderMode && this.#bands.bandOf(target.row) === undefined ? undefined : this.#rowAt(target.row)?.row;
        const column = this.#options.columns[target.column];
        const geometry = this.#geometry;
        if (row === undefined || column === undefined || geometry === undefined || !column.paintsValue || column.editor?.kind === 'checkbox') return undefined;
        // A wrapped cell is cut where its text has more lines than its row has room for (ADR-0872).
        const merged = mergedRowOf(this.#state.mergedCells, target.row, { start: target.column, count: 1 }, this.#styles.geometry, this.#placement).pieces.get(target.column);
        const lines = this.#rowFitting?.linesOf(row, column.column.name, merged?.heightPx ?? geometry.heightPxOf(target.row), merged?.declaredWidthPx);
        if (lines !== undefined) return lines.cut ? textFor(column.column, column.column.value(row)) : undefined;
        // A text that runs over the cells beside it is cut where they end too, and is read over any of them (ADR-0874).
        const piece = this.#rowPainter.overhangs(row, target.row, { start: target.column, count: 1 }).get(target.column);
        if (piece !== undefined) {
            const { column: of } = itemAt(this.#options.columns, piece.of);
            return piece.isCut ? textFor(of, of.value(row)) : undefined;
        }
        const { text, painted, decision, widths, columnPx, besidePx } = this.#cells.fitOf(row, target.column, this.#rowPainter.at(target.row)?.look.appearance, merged);
        return text !== '' && (decision.isHashed || widths.metrics.estimatePx(painted) + besidePx > columnPx) ? text : undefined;
    }

    // The row an edit on a cell would be of: none while the rows fly past, but for a Pinned Row's (ADR-0004, ADR-0600).
    #rowInHand(at: CellPosition): { readonly row: Row } | undefined {
        return this.#placeholderMode && this.#bands.bandOf(at.row) === undefined ? undefined : this.#rowOf(at);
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

    // The cell a key pressed with nothing selected starts at: the first on screen (ADR-0012), in the first
    // Pinned Column, or the first scrollable column painted; with neither, there is no column at all.
    #firstVisibleCell(): CellPosition | undefined {
        const visible = this.#visible;
        if (visible === undefined) return undefined;
        const scrollable = this.#scrollable;
        return cellPosition(visible.start, this.#styles.geometry.pinnedCount > 0 || scrollable === undefined ? 0 : scrollable.start);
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
        return this.#works.inOrder(handling);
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
        return this.#works.cancellableInOrder(handling, cancelledTooLate);
    }

    /**
     * Writes `text` into the open edit as Point writes a Reference, for a press a Consumer took outside the grid
     * (ADR-0058). See the handle's `writePointedText`.
     */
    writePointedText(text: string): boolean {
        return this.#point.writeFromOutside(text);
    }

    /** Takes back the text `writePointedText` wrote last, while it still stands (ADR-0058). See the handle's. */
    takeBackPointedText(): boolean {
        return this.#point.takeBackFromOutside();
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
        this.#viewsRead.set(view, { selection, set: this.#editedRow.set });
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
        const edit = this.#editor.open;
        return edit === undefined ? undefined : this.#editText.of(edit);
    }

    /** Hands the keyboard to the grid: to the field an open edit is typed in, else to where the grid takes keys
     * (ADR-0080). For a Consumer's own control beside the grid, such as a Sheet's tabs, that gives it back. */
    focus(): void {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        this.#keyboard.focus();
    }

    /** Says `sentence` in the live region as a refusal of the grid's own is said (ADR-0033, ADR-0240 section 11). */
    announce(sentence: string): void {
        if (typeof sentence !== 'string') throw new TypeError('announce is handed the sentence to say.');
        if (this.#destroyed) return;
        this.#live.sayRefusal(sentence);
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
        if (!this.#destroyed) this.#keyboard.comeBack(from);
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
        this.#keyboard.handTo(control, options?.preventScroll === true);
    }

    /**
     * Searches the rows for `text` (ADR-0852): the source is handed its Filter with a Search of the words over the
     * columns the grid shows, every column's own condition kept. A text of no word takes the Search away.
     */
    search(text: string): void {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        this.#filterBands.search(text);
    }

    /** Commits the open edit in its place in the Input Order, and answers once it has landed (ADR-0858 section 5). */
    async commitEdit(): Promise<boolean> {
        const placed = (): Promise<void> => this.inOrder(() => undefined);
        // One commit at a time: one the user has made already, or work of the Consumer's, lands first.
        await placed();
        this.#commits.commit(false);
        await placed();
        return this.#editor.open === undefined;
    }

    /**
     * Opens the Column Panel (ADR-0856), as the column menu's `Columns…` does: an open edit is committed first. False where the
     * edit could not be, and the panel does not open. Throws where no `columnChoices` are declared.
     */
    openColumnPanel(): boolean {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        const declared = this.#options.columnPanel;
        if (declared === undefined) throw new Error('The Column Panel shows the columns a grid could show: declare columnChoices and onColumnsChosen (ADR-0856).');
        return this.#chosenColumns.open(declared);
    }

    // One cell selected and brought into view, where the rows it was found among have just been taken in.
    #focusAt(target: CellPosition): void {
        this.#held = HeldSelection.of(this.#sequence(), Selection.empty.click(target, this.#extent));
        this.#reveals.show(target);
    }

    // Under a pager a row may stand on another page, which is turned to with the row revealed on it, as a key that reveals
    // the Focus does (ADR-0015).
    #turnPageTo(row: number): void {
        if (!this.#pager.show(row)) return;
        this.#scrollTopPx = defined(this.#geometry, 'the geometry a page turn resolves').scrollTopToReveal(row, 0);
        this.#resolve();
        this.#invalidate();
    }

    // A cell's left edge in the Viewport's readable box, as the C# core's CellCorner reads it: a Pinned
    // Column's stands still, any other's moves with the scroll.
    #cellLeftPx(column: number): number {
        const columns = this.#styles.geometry;
        return columns.offsetPxOf(column) + columns.heldShiftPx(column, this.#scrollLeftPx) - this.#scrollLeftPx;
    }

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
        // Checked as a script may hand it, whatever its type says.
        const where: unknown = place;
        if (where !== 'grid' && where !== 'besideFocus') throw new TypeError("A Consumer's popover's place is 'grid' or 'besideFocus' (ADR-0776).");
        return this.#popovers.openConsumers(content, label, closed, () => {
            this.#reconcileSelection();
            const focus = place === 'besideFocus' ? this.#held.selection.focus : undefined;
            return focus === undefined ? {} : { beside: this.#cellBoxPx(focus.row, focus.column) };
        });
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
        if (this.#popovers.closeConsumers()) this.#inputOrder.answer();
    }

    #orderNow(): OrderTaken {
        return { sequence: this.#sequence(), source: this.#source };
    }

    // Whether the order something named a row under is still the order of the rows held now (ADR-0011).
    #stillUnder({ sequence, source }: OrderTaken): boolean {
        return sequence === this.#sequence() && source === this.#source;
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

    #columnNamed(name: string): number | undefined {
        const index = this.#options.columns.findIndex(({ column }) => column.name === name);
        return index < 0 ? undefined : index;
    }

    // The row the Focus lands on when a Column Heading is pressed: the first on screen, so the Viewport
    // does not move for a press on the header (KB-9).
    get #firstVisibleRow(): number {
        return this.#visible?.start ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- KB-9: with no row painted the Focus goes on the first row, as the C# core puts it
    }

    // The column the Focus lands in when a Row Heading is pressed: the first on screen, so the Viewport does not
    // move for a press on the band (KB-9).
    get #firstVisibleColumn(): number {
        return this.#firstVisibleCell()?.column ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- KB-9: with no row painted the Focus goes on the first column, as the C# core puts it
    }

    // The model scrolled a step, which the next pass writes with the rows it paints there, and the slice resolved at it.
    // Whether it moved.
    #stepScroll(topPx: number, leftPx: number): boolean {
        if (topPx === this.#scrollTopPx && leftPx === this.#scrollLeftPx) return false;
        this.#scrollTopPx = topPx;
        this.#scrollLeftPx = leftPx;
        this.#scrollOwed = true;
        this.#resolve();
        return true;
    }

    #cellId(position: CellPosition): string {
        return `${this.#ids}r${position.row}c${position.column}`;
    }

    // Whether a cell is in the DOM now: its row painted with its data, and its column pinned or in the
    // horizontal slice, never mid-fling, when the scrollable cells are skipped (ADR-0004, ADR-0033).
    // Whether a row is among those painted now, its data in hand: the first half of `#cellIsPainted`.
    #rowIsPainted(row: number): boolean {
        // A Pinned Row is painted in its band whenever it is in hand (ADR-0600).
        if (this.#bands.bandOf(row) !== undefined) return this.#rowAt(row) !== undefined;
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

    // The colours of the References in the open edit's text (ADR-0057), asked of the Consumer only when the text or
    // the function changed since it was last asked; none while no edit is open.
    #colouring(): ReferenceColouring {
        return this.#referenceOutlines.colouring(this.#editor.open === undefined ? undefined : this.#editText.of(this.#editor.open), this.#options.referenceOutlines.referencesIn);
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

    // How far apart the rows stand (ADR-0870): every one at the grid's row height while no geometry is resolved.
    get #placement(): RowPlacement {
        return this.#geometry?.rows ?? new EvenRows(this.#options.metrics.rowHeightPx);
    }

    // A band of Pinned Rows lets every press through to the rows' layer beneath it, but an action's button or a row's
    // checkbox in it takes its own, as it does among the scrolling rows (ADR-0600, ADR-0020, ADR-0043).
    #listenOnBand(band: HTMLElement): void {
        this.#hear(band, 'mousedown', this.#buttons.onPress);
        this.#hear(band, 'click', this.#buttons.onClick);
        this.#hear(band, 'mousedown', this.#markPresses.onPress);
        this.#hear(band, 'click', this.#markPresses.onClick);
        this.#hear(band, 'mouseup', this.#presses.onRelease);
        // A Reference Outline's grip drawn in a band (ADR-0480): the press answers only a grip there.
        this.#hear(band, 'mousedown', this.#presses.onPress);
        // A Row Heading's grip in it is double-clicked, and opens the Context Menu, as one in the rows does (ADR-0871).
        this.#hear(band, 'dblclick', this.#presses.onDoubleClick);
        this.#hear(band, 'contextmenu', this.#contextMenu.onContextMenu);
    }

    // Hears an event on an element of the grid's until the grid is destroyed.
    #hear<K extends keyof HTMLElementEventMap>(element: HTMLElement, kind: K, heard: (event: HTMLElementEventMap[K]) => void,
        options?: boolean | AddEventListenerOptions): void {
        element.addEventListener(kind, heard, options);
        this.#stops.push(() => { element.removeEventListener(kind, heard, options); });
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
        this.#aims.painted();
        const metrics = this.#options.metrics;
        const geometry = this.#styles.geometry;
        const root = this.#root;
        // ex-loading while rows are on their way, and ex-editing while the Cell Editor stands (ADR-0029).
        this.#write(root, 'root', 'class',
            `ex-grid${this.#state.loading ? ' ex-loading' : ''}${this.#editor.open === undefined ? '' : ' ex-editing'}${this.#pointed.now() ? ' ex-pointed-at' : ''}`
            + (this.#inputOrder.underWay ? ' ex-pasting' : ''));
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
        this.#write(root, 'root', 'data-ex-reveal', String(this.#reveals.counts.revealed));
        this.#write(root, 'root', 'data-ex-follow', String(this.#reveals.counts.followed));
        const focus = this.#held.selection.focus;
        this.#write(root, 'root', 'data-ex-follow-focus', focus === undefined ? undefined : this.#cellId(focus));
        // The element holding the keyboard carries it: the Keyboard Field on a grid that edits, which is then
        // the one tab stop, and the grid element otherwise (ADR-0080, ADR-0610).
        const keyFieldShown = this.#entries.canEdit;
        // Interactive over several actions, it names the chosen button, which assistive technology reads by the
        // label every action carries, as it would under real focus (ADR-0037).
        const choice = this.#buttons.choice();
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
        this.#write(this.#stamp, 'stamp', 'data-ex-answered', String(this.#inputOrder.answered));
        // Whether an Escape on the root would leave the grid now: not while it would leave an Interactive cell
        // or peel the Copied Range (ADR-0230 section 1, ADR-0037, ADR-0170).
        // Cancellable work placed is what an Escape cancels, named by the latest placed (ADR-0240 section 12); under
        // way, the root is busy and painted as a paste under way is.
        const placedWork = this.#works.cancellable;
        this.#write(this.#stamp, 'stamp', 'data-ex-work-placed', placedWork === undefined ? undefined : String(placedWork.id));
        this.#write(root, 'root', 'data-ex-work', this.#works.underWay === undefined ? undefined : String(this.#works.underWay.id));
        this.#write(root, 'root', 'aria-busy', this.#works.underWay === undefined && !this.#inputOrder.underWay ? undefined : 'true');
        this.#write(this.#stamp, 'stamp', 'data-ex-escape-leaves',
            choice === undefined && this.#copies.outline === undefined && this.#editor.open === undefined && this.#popovers.kind === undefined && placedWork === undefined ? '' : undefined);
        const scrollHeightPx = this.#geometry?.scrollHeightPx ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0013: a Viewport with no room for a row scrolls nothing
        this.#write(this.#scroller, 'scroller', 'style', this.#scrollerStyle() + this.#scrollPadding());
        // The height through a custom property, whose value the CSSOM keeps as written: a length declared outright reads
        // back to six significant figures (22369362px as 2.23694e+07px), and the harness reads the height declared
        // against the Layout Ceiling (ADR-0053, ADR-0590).
        this.#write(this.#spacer, 'spacer', 'style',
            `width: ${geometry.totalWidthPx}px; --ex-spacer-height: ${this.#bandHeightPx + scrollHeightPx}px; height: var(--ex-spacer-height)`);
        this.#find.followFocus();
        this.#paintHeader();
        this.#filterBands.paintRow();
        this.#paintViewport();
        this.#pager.paint();
        this.#statusLine.paint();
        this.#message.paint();
        this.#rowResize.paint();
        this.#headings.paintTip();
        this.#paintLoading();
        this.#paintEmpty();
        this.#barEditing.paint();
        this.#grouping.paint();
        this.#filterBands.paint();
        this.#help.paint();
        this.#popovers.place();
        this.#columnDrag.placeHandle();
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
        this.#standAtFoot(box);
    }

    // Stands a band in its place at the root's foot, where it is not: the Chrome's loading indicator, the pager and the
    // status line, and the live region after them all (ADR-0010, ADR-0014, ADR-0015).
    #standAtFoot(band: HTMLElement): void {
        const bands: readonly HTMLElement[] = [this.#loadingSlot.element, this.#pager.element, this.#statusLine.element];
        const before = bands.slice(bands.indexOf(band) + 1).find(other => other.parentNode === this.#root) ?? this.#live.element;
        if (band.nextSibling !== before) this.#root.insertBefore(band, before);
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

    // Whether any rectangle meets the painted rows and, on them, a pinned column or the painted slice of the others.
    // Before the first pass nothing is known to be out of view, and nothing is said.
    #selectionInView(ranges: readonly SelectionRange[]): boolean {
        const visible = this.#visible;
        if (visible === undefined) return true;
        const { pinnedCount, pinnedTrailingCount, firstTrailing } = this.#styles.geometry;
        const scrollable = this.#scrollable;
        // The rows of the bands of Pinned Rows are painted wherever the others stand (ADR-0600).
        const painted = [visible, this.#bands.rowsOf(this.#bands.top), this.#bands.rowsOf(this.#bands.bottom), ...this.#bands.heldRows.map(row => rowRange(row, 1))].flatMap(rows => (rows === undefined ? [] : [rows]));
        return ranges.some(range => painted.some(rows => range.topRow < rows.start + rows.count && bottomRow(range) >= rows.start)
            && (range.leftColumn < pinnedCount || (pinnedTrailingCount > 0 && rightColumn(range) >= firstTrailing)
                || (scrollable !== undefined && range.leftColumn < scrollable.start + scrollable.count && rightColumn(range) >= scrollable.start)));
    }

    /** Whether anything can answer a Selection Summary (ADR-0130): `onSummarize`, or a source that summarises.
     * False: no figure ever appears. */
    get canSummarize(): boolean {
        return this.#statusLine.canSummarize;
    }

    /**
     * Tells the grid that the values under the selection may have moved where it cannot see them, a change outside
     * the Window or a recalculation (ADR-0130): the figures clear at once and the question is asked again. Nothing
     * happens while no figure stands or is being asked for.
     */
    refreshSummary(): void {
        this.#statusLine.refreshSummary();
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
        const held = at !== undefined && this.#bands.bandOf(at.row) !== undefined;
        const top = this.#bandHeightPx + (held || geometry === undefined ? 0
            : geometry.leadingBandPx + (at === undefined ? 0 : geometry.groupRowsClearancePx(at.row)));
        const bottom = held || geometry === undefined ? 0 : geometry.trailingBandPx;
        const { pinnedWidthPx, pinnedTrailingWidthPx } = this.#styles.geometry;
        return `${top}px ${pinnedColumn ? 0 : pinnedTrailingWidthPx}px ${bottom}px ${pinnedColumn ? 0 : pinnedWidthPx}px`;
    }

    // The scroller declares it as its scroll padding only while the Cell Editor stands, which is when a caret is
    // revealed in it. At any other time it would have the browser scroll the rows for a control of the header's, or
    // of a Pinned Column's, that took the keyboard: both are held in place, inside what the padding calls covered.
    // With no edit open the Keyboard Field carries its own, as a scroll margin (KeyboardField).
    #scrollPadding(): string {
        const edit = this.#editor.open;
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
            cornerStyle: this.#rowHeadings.style, selection: this.#held.selection, extent: this.#extent, matches: this.#find.headerMatches(),
        });
    }

    #paintViewport(): void {
        const viewport = this.#viewport;
        if (this.#layoutStyles !== this.#styles) {
            this.#layoutStyles = this.#styles;
            this.#layoutId += 1;
        }
        // The rows a band holds are painted there and not here, and keep their room in the slice, so the rows' layer
        // still spans the readable area and every press on it is read where it was made (ADR-0600).
        const topRows = this.#bands.rowsOf(this.#bands.top);
        const bottomRows = this.#bands.rowsOf(this.#bands.bottom);
        this.#placeRowsLayer(topRows, bottomRows);
        this.#bands.place(topRows, bottomRows);
        this.#write(viewport, 'viewport', 'data-ex-first-row', this.#visible === undefined ? undefined : String(this.#visible.start));
        this.#write(viewport, 'viewport', 'data-ex-sequence', String(this.#handedVersion()));
        this.#write(viewport, 'viewport', 'data-ex-layout', String(this.#layoutId));

        const layers = this.#layers.paint();
        // The Keyboard Field first, then the selection layers, then the Cell Editor, then the rows, as the C#
        // core's markup stands them (ADR-0080, ADR-0010). The field and the editor stand in the band of a Pinned Row
        // they are over, and so does each band's own selection layers and Heading Mark (ADR-0600).
        const field = this.#entries.canEdit ? [this.#typing.paint()] : [];
        const editor = this.#editorPlace.paint();
        const fieldBand = this.#typing.band;
        const editorBand = this.#editorPlace.band;
        // The Row Headings' Heading Mark stands above them and below the editor, as the C# core stands it.
        const rowMarks = this.#layers.paintRowMarks();
        // Each container holds its layers and then its rows' box, which holds the rows and nothing else: the grid element
        // owns the boxes, and so none of what stands beside the rows (ADR-0610).
        const viewportChildren: HTMLElement[] = [...(fieldBand === undefined ? field : []), ...layers, ...rowMarks, ...(editorBand === undefined ? editor : []), this.#rows];
        const bandChildren = (band: RowBand, held: RowRange | undefined): HTMLElement[] => held === undefined ? [] : [
            ...(fieldBand === band ? field : []), ...this.#layers.paintBand(band, held), ...this.#layers.paintBandRowMarks(band, held),
            ...(editorBand === band ? editor : []), band.rows,
        ];
        const topChildren = bandChildren(this.#bands.top, topRows);
        const bottomChildren = bandChildren(this.#bands.bottom, bottomRows);
        const heldBands = this.#bands.heldNow.map((band, place) => ({ band, children: bandChildren(band, rowRange(itemAt(this.#bands.heldRows, place), 1)) }));
        const doc = viewport.ownerDocument;
        // A control of a Template cell's content holding the keyboard: a row painted again moves its slot,
        // which takes DOM focus off it, so it is given back once the rows stand (ADR-0020).
        const active = doc.activeElement;
        const edit = this.#editor.open;
        const slotHeld = isA(active, 'HTMLElement') && active !== this.#keyField && (edit === undefined || !this.#editText.holds(edit, active))
            && (viewport.contains(active) || this.#bands.all.some(band => band.element.contains(active))) ? active : undefined;
        const rows = this.#rowPainter.paint(topRows, bottomRows);
        // Set from the closures below, which the compiler's narrowing does not follow, so held in an object.
        const repaint = { owed: rows.changed };
        // In order, moving only what is out of place, so a row that stays is not touched (ADR-0003). A
        // selection layer coming or going paints no cell.
        const isLayer = (node: ChildNode): boolean =>
            this.#layers.isLayer(node) || node === this.#keyFieldLayer || node === this.#editorPlace.pinned || node === this.#editor.open?.element || this.#colouredText.isLayer(node)
            || node === this.#rows || this.#rowHeadings.isMarker(node) || this.#bands.all.some(band => node === band.editorPinned || node === band.rows);
        if (field.length === 0) {
            // A grid that stopped editing hands the keyboard to its grid element as the field goes, or DOM focus would
            // fall to the page (ADR-0080, ADR-0610). Taken once the field is gone, which the element's focus would hand on.
            const held = doc.activeElement === this.#keyField;
            this.#keyFieldLayer.remove();
            // A composition the field took with it is over, whether or not the browser says so.
            this.#typing.gone();
            if (held) this.#table.focus({ preventScroll: true });
        }
        // Moving a focused field blurs it: the editor taken into or out of the pinned anchor keeps the keyboard.
        const editing = this.#editor.open;
        const editorHeld = editing !== undefined && isA(doc.activeElement, 'HTMLElement') && this.#editText.holds(editing, doc.activeElement)
            ? doc.activeElement : undefined;
        if (!editor.includes(this.#editorPlace.pinned)) this.#editorPlace.pinned.remove();
        for (const band of this.#bands.all) if (!editor.includes(band.editorPinned)) band.editorPinned.remove();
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
        arrange(this.#bands.top.rows, rows.top);
        arrange(this.#bands.bottom.rows, rows.bottom);
        for (const [place, { band }] of heldBands.entries()) arrange(band.rows, itemAt(rows.held, place));
        arrange(this.#rows, rows.scrolling);
        arrange(this.#bands.top.element, topChildren);
        arrange(this.#bands.bottom.element, bottomChildren);
        for (const { band, children } of heldBands) arrange(band.element, children);
        arrange(viewport, viewportChildren);
        // What the grid element owns, in the order the rows are read: the header, then each box that stands (ADR-0610).
        // Only elements in the DOM are named, so the reference never points at a missing id (ADR-0033).
        const owned = [this.#header.element, this.#filterBands.rowElement, this.#bands.top.rows, ...heldBands.map(held => held.band.rows), this.#rows, this.#bands.bottom.rows].filter(box => box.isConnected && this.#spacer.contains(box));
        this.#write(this.#table, 'table', 'aria-owns', owned.map(box => box.id).join(' '));
        if (fieldHeld && field.length > 0 && doc.activeElement !== this.#keyField) this.#keyField.focus({ preventScroll: true });
        if (editorHeld !== undefined && doc.activeElement !== editorHeld) editorHeld.focus({ preventScroll: true });
        if (repaint.owed) this.#paintId += 1;
        this.#write(viewport, 'viewport', 'data-ex-paint', String(this.#paintId));
        this.#pressedRows.paintingUnder(this.#orderNow());
        this.#templateCells.mountOwed(rows.used);
        this.#rowPanels.settle();
        this.#panelKeyboard.enterOwed();
        // Given back once the content stands: a control mounted again in its place is a new one, and the keyboard
        // it held comes back to the grid rather than falling to the page.
        if (slotHeld !== undefined && doc.activeElement !== slotHeld) {
            if (slotHeld.isConnected) slotHeld.focus({ preventScroll: true });
            else if (!this.#root.contains(doc.activeElement)) this.#keyboard.take();
        }
    }

    // The layer the scrolling rows ride: placed from the offset the slice is painted at, on the nearest Device Pixel (ADR-0053,
    // DC-59), with the room the held rows leave in the slice.
    #placeRowsLayer(topRows: RowRange | undefined, bottomRows: RowRange | undefined): void {
        const visible = this.#visible;
        const geometry = this.#geometry;
        const topPx = geometry === undefined || visible === undefined ? 0 : geometry.paintedTopPxOf(visible.start, this.#scrollTopPx);
        // The stylesheet's default is one header tier; tiers move where the rows begin, so the band's height
        // travels inline (ADR-0032).
        const transform = `transform: translateY(round(nearest, ${topPx}px, var(--ex-dp, 1px)))`;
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
        this.#write(this.#viewport, 'viewport', 'style', (this.#options.headerLayout.tierCount === 0 && !this.#options.hideHeader && !this.#options.showFilterRow
            ? transform : `top: ${this.#bandHeightPx}px; ${transform}`) + room);
        this.#write(this.#rows, 'rows', 'style', keptAbove === 0 || visible === undefined ? undefined : `margin-top: ${placement.spanPx(visible.start, visible.start + keptAbove)}px`);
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
                this.#keyboard.take();
                this.#invalidate();
            },
        });
        if (appeared) this.#live.say(said);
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
}
