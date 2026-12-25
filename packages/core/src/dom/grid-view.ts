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
import { builtInCommandLabel } from '../chrome/command-labels';
import { reloadNoticeLabelIds } from '../chrome/command-ids';
import type { GridTurn } from './pending-commit';
import { defined } from '../must';
import { canonicalKey } from '../keys/grid-keys';
import { cell as cellPosition, type CellPosition, type GridExtent } from '../selection/cell';
import type { SelectionRange } from '../selection/range';
import type { GridSource, GridSourceState } from '../source/grid-source';
import { filterSearching, searchesEqual } from '../source/filters';
import { refuseRepeatedRows } from '../source/distinct-rows';
import type { BrowserReports } from './browser-reports';
import { RowPanelSlots } from './row-panel-slots';
import { GridMarks } from './grid-marks';
import { searchedColumnsOf } from './grid-column';
import { FormulaBar } from './formula-bar';
import { RowAppearances } from '../paint/row-appearances';
import type { GridPopoverContext, GridPopoverPlace } from './consumer-popover';
import { ReferenceOutlines } from './reference-outlines';
import { writeStyle } from './own-styles';
import type { ReferenceColouring } from '../cells/reference-colouring';
import type { GridViewRead, ViewPlace, GridOptions } from './grid-options';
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
import { rowsBoxOf, RowBands } from './row-bands';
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
import { CellPainter } from './cell-painter';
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
import { RowsInHand } from './rows-in-hand';
import { PaintedCells } from './painted-cells';
import { ColumnWidths } from './column-widths';
import { TextFit } from './text-fit';
import { KeptSelection } from './kept-selection';
import { SettledMark } from './settled-mark';
import { WrittenAttributes } from './written-attributes';
import { ReloadNotices } from './reload-notices';
import { ViewportScroll } from './viewport-scroll';
import { LayoutTold } from './layout-told';
import { CellPlaces } from './cell-places';
import { PeriodTurns } from './period-turns';
import { RootPainter } from './root-painter';
import { ViewportPainter } from './viewport-painter';

// The source's state, its Window checked for a row that stands twice, a null row or a null key, unless the source
// vouches that it holds none (ADR-0141): a new Window is walked whole, once, and a Window the grid already checked is not.
function checkedState<Row>(source: GridSource<Row>, previous: GridSourceState<Row> | undefined): GridSourceState<Row> {
    const state = source.snapshot();
    if (source.vouchesDistinctRows !== true && state.window !== previous?.window) {
        refuseRepeatedRows(state.window, state.windowStart, source.rowKey);
    }
    return state;
}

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
    readonly #stamp: HTMLElement;
    // What says to reload a page whose stylesheets are another version's (ADR-0123).
    readonly #notices: ReloadNotices;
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
    // The Row Marks (ADR-0043): who holds them, the header's checkbox and the count; every painted row's
    // checkbox, with whether it was painted marked; and a press on one, from its mousedown until its click, with
    // the row it was painted in, or on the header's, with the order and source it was made under (MK-9).
    readonly #rowMarks: GridMarks<Row>;
    readonly #keyFieldLayer: HTMLElement;
    readonly #keyField: HTMLInputElement;
    // The Row Panels' slots, and the row whose panel F6 asked the keyboard into, until the pass that paints it (ADR-0876).
    readonly #rowPanels: RowPanelSlots<Row>;
    // The options last taken, which a face of the grid's font loading takes again (ADR-0630 section 4); the report that
    // asked, while they are taken again for it; and what hears the document's fonts, while the grid has a `font`.
    #lastOptions: GridOptions<Row> | undefined;
    // The Formula Bar's band (ADR-0051), made once and in the root while it is shown.
    readonly #bar: FormulaBar;
    readonly #appearances = new RowAppearances<Row>();
    // The References coloured and outlined (ADR-0057): the colouring, the columns and the key colours.
    readonly #referenceOutlines = new ReferenceOutlines();

    // The Settled Mark (ADR-0220).
    #passOwed = false;
    #destroyed = false;

    // What the grid's parts ask of it.
    static #hostOf<Row>(view: GridView<Row>): GridHost<Row> {
        return {
            get root() { return view.#root; },
            get inputRoot() { return view.#inputRoot; },
            get ids() { return view.#ids; },
            get destroyed() { return view.#destroyed; },
            get reports() { return view.#reports; },
            get metaIsPrimary() { return view.#metaIsPrimary; },
            get options() { return view.#options; },
            retakeOptions: () => { view.#retakeOptions(); },
            get source() { return view.#source; },
            get state() { return view.#state; },
            get totalRows() { return view.#totalRows; },
            get extent() { return view.#extent; },
            columnNamed: name => view.#columnNamed(name),
            sequence: state => view.#sequence(state),
            handedVersion: () => view.#handedVersion(),
            orderNow: () => view.#orderNow(),
            stillUnder: given => view.#stillUnder(given),
            labelOf: id => view.#labelOf(id),
            get passOwed() { return view.#passOwed; },
            invalidate: () => { view.#invalidate(); },
            get stamp() { return view.#stamp; },
            get scroller() { return view.#scroller; },
            get spacer() { return view.#spacer; },
            get table() { return view.#table; },
            get header() { return view.#header; },
            get viewport() { return view.#viewport; },
            get rows() { return view.#rows; },
            get keyFieldLayer() { return view.#keyFieldLayer; },
            get keyField() { return view.#keyField; },
            get bar() { return view.#bar; },
            get bandHeightPx() { return view.#bandHeightPx; },
            get headerPx() { return view.#headerPx; },
            get headerRowCount() { return view.#headerRowCount; },
            get barPx() { return view.#barPx; },
            get formulaBarPx() { return view.#formulaBarPx; },
            underBar: style => view.#underBar(style),
            listenOnBand: band => { view.#listenOnBand(band); },
            get scroll() { return view.#scroll; },
            get layoutTold() { return view.#layoutTold; },
            get places() { return view.#places; },
            get pager() { return view.#pager; },
            get reveals() { return view.#reveals; },
            get edgeScroll() { return view.#edgeScroll; },
            get visualViewport() { return view.#visualViewport; },
            get rowsAsked() { return view.#rowsAsked; },
            get inHand() { return view.#inHand; },
            get columnWidths() { return view.#columnWidths; },
            get textFit() { return view.#textFit; },
            get fonts() { return view.#fonts; },
            get rootPainter() { return view.#rootPainter; },
            get viewportPainter() { return view.#viewportPainter; },
            get rowPainter() { return view.#rowPainter; },
            get cells() { return view.#cells; },
            get templateCells() { return view.#templateCells; },
            get rowPanels() { return view.#rowPanels; },
            get bands() { return view.#bands; },
            get layers() { return view.#layers; },
            get highlights() { return view.#highlights; },
            get hover() { return view.#hover; },
            get appearances() { return view.#appearances; },
            get attributes() { return view.#attributes; },
            get painted() { return view.#painted; },
            get rowHeadings() { return view.#rowHeadings; },
            get filterBands() { return view.#filterBands; },
            get statusLine() { return view.#statusLine; },
            get message() { return view.#message; },
            get live() { return view.#live; },
            get settled() { return view.#settled; },
            get kept() { return view.#kept; },
            get toggledFocus() { return view.#toggledFocus; },
            get find() { return view.#find; },
            get errorStep() { return view.#errorStep; },
            get pointer() { return view.#pointer; },
            get touch() { return view.#touch; },
            get presses() { return view.#presses; },
            get pressedRows() { return view.#pressedRows; },
            get buttons() { return view.#buttons; },
            get rowMarks() { return view.#rowMarks; },
            get markPresses() { return view.#markPresses; },
            get headerPresses() { return view.#headerPresses; },
            get headerControls() { return view.#headerControls; },
            get headings() { return view.#headings; },
            get columnDrag() { return view.#columnDrag; },
            get rowResize() { return view.#rowResize; },
            get grouping() { return view.#grouping; },
            get keyboard() { return view.#keyboard; },
            get panelKeyboard() { return view.#panelKeyboard; },
            get rootKeys() { return view.#rootKeys; },
            get focusKeys() { return view.#focusKeys; },
            get popovers() { return view.#popovers; },
            get columnMenu() { return view.#columnMenu; },
            get contextMenu() { return view.#contextMenu; },
            openColumnPanel: () => view.openColumnPanel(),
            get editor() { return view.#editor; },
            get editorPlace() { return view.#editorPlace; },
            get editorKeys() { return view.#editorKeys; },
            get editText() { return view.#editText; },
            get typing() { return view.#typing; },
            get entries() { return view.#entries; },
            get editedRow() { return view.#editedRow; },
            get commits() { return view.#commits; },
            get dialogs() { return view.#dialogs; },
            get help() { return view.#help; },
            get barEditing() { return view.#barEditing; },
            get colouredText() { return view.#colouredText; },
            colouring: () => view.#colouring(),
            askReferences: () => { view.#askReferences(); },
            get point() { return view.#point; },
            get pointed() { return view.#pointed; },
            get referenceOutlines() { return view.#referenceOutlines; },
            get referenceDrag() { return view.#referenceDrag; },
            get gate() { return view.#gate; },
            get userWrites() { return view.#userWrites; },
            get writeKeys() { return view.#writeKeys; },
            get fillHandle() { return view.#fillHandle; },
            get rowEdits() { return view.#rowEdits; },
            get copies() { return view.#copies; },
            get pastes() { return view.#pastes; },
            get inputOrder() { return view.#inputOrder; },
            get heldInputs() { return view.#heldInputs; },
            get heldCommands() { return view.#heldCommands; },
            get works() { return view.#works; },
            get aims() { return view.#aims; },
            get history() { return view.#history; },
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
    // The rows the grid has in hand, by their place in the result (ADR-0001, ADR-0600).
    readonly #inHand = new RowsInHand<Row>(this.#host);
    // Which rows and cells are painted now, and the one that stands for the Focus (ADR-0033).
    readonly #painted = new PaintedCells<Row>(this.#host);
    // How wide each column stands: what its cells and its header have needed so far (ADR-0016).
    readonly #columnWidths = new ColumnWidths<Row>(this.#host);
    // How the cells' text fits: the widths it is judged by, the rows its lines ask for, and what is cut (ADR-0016, ADR-0872).
    readonly #textFit = new TextFit<Row>(this.#host);
    // The Selection, kept only while the positions it is written in stand (ADR-0011), and the views read of it (ADR-0331).
    readonly #kept = new KeptSelection<Row>(this.#host);
    // The attributes the passes write on the elements the grid keeps (ADR-0003).
    readonly #attributes = new WrittenAttributes();
    // The Settled Mark: on the page while the grid owes it nothing (ADR-0220).
    readonly #settled = new SettledMark<Row>(this.#host);
    // The Viewport as the browser told it, where it stands scrolled, and what is in view there (ADR-0013, ADR-0053).
    readonly #scroll = new ViewportScroll<Row>(this.#host);
    // What the grid last laid out, and whether the browser may yet tell another box for it (ADR-0220).
    readonly #layoutTold = new LayoutTold<Row>(this.#host);
    // Where a cell stands in the grid's box, and which stand first in view (ADR-0012, ADR-0734).
    readonly #places = new CellPlaces<Row>(this.#host);
    // The periods in the Filter, asked for again as the day turns (ADR-0854).
    readonly #periods = new PeriodTurns<Row>(this.#host);
    // A pass's painting, from the root's own attributes to each part's (ADR-0027, ADR-0033).
    readonly #rootPainter: RootPainter<Row>;
    // The rows' box and what stands in it beside them: the layers, the Keyboard Field, the Cell Editor and the bands (ADR-0008, ADR-0600).
    readonly #viewportPainter = new ViewportPainter<Row>(this.#host);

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
        this.#notices = new ReloadNotices(doc);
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
        this.#rootPainter = new RootPainter<Row>(this.#host);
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
        root.replaceChildren(stamp, this.#notices.element, this.#scroller, this.#live.element, probe);
        this.#metaIsPrimary = reports.metaIsPrimary();

        // A first pass that throws leaves nothing listening either: there is no handle to stop it with.
        let drawn = false;
        try {
            this.#commit(taken, undefined);
            this.#wordNotices();
            this.#hear(this.#scroller, 'scroll', () => { this.#scroll.read(); }, { passive: true });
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
            this.#stops.push(reports.observeViewport(this.#scroller, report => { this.#scroll.hearBox(report); }));
            this.#stops.push(reports.observeCeiling(tallest, lower, ceilingPx => { this.#scroll.hearCeiling(ceilingPx); }, () => { this.#invalidate(); }));
            this.#stops.push(reports.observeDevicePixel(root, ratio => { this.#scroll.hearDevicePixel(ratio); }));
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
        this.#wordNotices();
        this.#invalidate();
    }

    // The options last taken, taken again.
    #retakeOptions(): void {
        this.update(defined(this.#lastOptions, 'the options last taken'));
    }

    // The stylesheets' notices say the Consumer's words where `commandLabel` has some, as the C# core's do. Called after
    // `#commit`, which takes the `commandLabel` it asks.
    #wordNotices(): void {
        const brought = this.#options.chrome?.stylesheets;
        this.#notices.word(this.#labelOf(reloadNoticeLabelIds.stylesheet), brought === undefined ? [] : brought);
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
        return this.#kept.place(ranges, focus, rowSequenceVersion);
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
        this.#settled.tellDrawn();
        this.#scroll.giveUp();
        this.#live.dropOwed();
        this.#layoutTold.giveUp();
        this.#reveals.giveUp();
        this.#periods.giveUp();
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
        this.#textFit.letGo();
        this.#rowsAsked.letGoOfPosition();
        this.#rowMarks.destroy();
        this.#statusLine.dispose();
        this.#help.dispose();
        this.#message.dispose();
        this.#rootPainter.dispose();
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
        return { autoWidths: this.#columnWidths.autoWidths, measuredFont: key => this.#fonts.measured(key), measuredLineFont: key => this.#fonts.measuredLine(key) };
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
            this.#textFit.letGo();
            this.#rowsAsked.letGoOfPosition();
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
        this.#columnWidths.optionsTaken(taken, was);
        // Another row height, a Density or a RowHeight, keeps the first row shown at the top, never the pixel offset,
        // which would show other rows (VZ-11, ADR-0028); under a pager the row is placed within its page (VZ-13).
        if (was !== undefined && taken.metrics.rowHeightPx !== was.metrics.rowHeightPx && this.#scroll.visible !== undefined && taken.pageSize === was.pageSize) {
            this.#scroll.bringToTop(this.#scroll.visible.start);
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
        if (taken.pageSize !== was?.pageSize) this.#scroll.bringToTop(this.#pager.resized(was?.pageSize));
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
        this.#periods.renew();
        this.#textFit.fit(source, taken);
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
        this.#periods.renew();
    };

    #invalidate(): void {
        if (this.#destroyed) return;
        this.#settled.show(false);
        if (this.#passOwed) return;
        this.#passOwed = true;
        queueMicrotask(() => {
            this.#passOwed = false;
            if (!this.#destroyed) this.#pass();
        });
    }

    #pass(): void {
        this.#kept.reconcile();
        this.#scroll.resolve();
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
        this.#rootPainter.paint();
        this.#layoutTold.look();
        this.#scroll.write(revealed);
        this.#editor.focus();
        this.#colouredText.gate();
        this.#rowsAsked.tellPosition();
        this.#rowsAsked.ask();
        this.#rowsAsked.look();
        this.#kept.raise();
        this.#referenceOutlines.tellKeys(this.#colouring(), this.#options.referenceOutlines.onReferenceKeyColoursChanged);
        this.#point.tellOwed();
        this.#statusLine.ask();
        this.#settled.look();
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

    get #totalRows(): number {
        return this.#state.totalCount ?? this.#state.windowStart + this.#state.window.length;
    }

    // ---- The Selection, the keys and the press (ADR-0011, ADR-0012, ADR-0052) ----------------------------

    get #extent(): GridExtent {
        const { mergedCells } = this.#state;
        const extent = { rowCount: this.#totalRows, columnCount: this.#options.columns.length };
        return mergedCells === undefined || mergedCells.isEmpty ? extent : { ...extent, mergedCells };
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
        return this.#kept.read();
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
        this.#kept.showRead(view, rowSequenceVersion, place);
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
        this.#kept.showUnread(rowSequenceVersion, place);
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

    // What the built-in menu calls a command: the Consumer's words where it has some, the built-in English
    // otherwise, and the id for a command neither knows (ADR-0036).
    #labelOf(id: string): string {
        const words = this.#options.commandLabel?.(id);
        if (words !== undefined && typeof words !== 'string') {
            throw new TypeError(`commandLabel answered ${typeof words} for '${id}': it answers a command's words, or undefined for the built-in ones.`);
        }
        return words ?? builtInCommandLabel(id);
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
            this.#kept.reconcile();
            const focus = place === 'besideFocus' ? this.#kept.selection.focus : undefined;
            return focus === undefined ? {} : { beside: this.#places.boxPxOf(focus.row, focus.column) };
        });
    }

    /** Holds the Settled Mark until the answer is called, once (ADR-0410 section 5). */
    holdSettled(): () => void {
        if (this.#destroyed) throw new Error('This grid was destroyed.');
        return this.#settled.hold();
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

    #columnNamed(name: string): number | undefined {
        const index = this.#options.columns.findIndex(({ column }) => column.name === name);
        return index < 0 ? undefined : index;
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
}
