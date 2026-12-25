// What a grid is to its parts (ADR-0350). A part of the grid, such as Find or the clipboard, is a class of its own beside
// GridView: it holds what is its own, and asks the grid for the rest here, naming the members it takes. A part never writes
// a field of the grid's: what it brings about in the grid is a call the grid answers.

import type { ColumnRange } from '../columns/column-geometry';
import type { CellPosition, GridExtent } from '../selection/cell';
import type { SelectionRange } from '../selection/range';
import type { ReadableEdge } from '../paint/selection-styles';
import type { GridSource, GridSourceState } from '../source/grid-source';
import type { RowRange } from '../viewport/row-range';
import type { RowPlacement } from '../viewport/row-heights';
import type { ViewportGeometry } from '../viewport/viewport-geometry';
import type { BrowserReports } from './browser-reports';
import type { ColumnStyles } from './column-styles';
import type { RowPanelSlots } from './row-panel-slots';
import type { CellBoxPx } from './menu-popover';
import type { GridMarks } from './grid-marks';
import type { FormulaBar } from './formula-bar';
import type { RowAppearances } from '../paint/row-appearances';
import type { ReferenceOutlines } from './reference-outlines';
import type { ReferenceColouring } from '../cells/reference-colouring';
import type { TakenOptions } from './taken-options';
import type { HeaderBand } from './header-band';
import type { FindAndReplace } from './find-and-replace';
import type { UserWrites } from './user-writes';
import type { OutsidePointing } from './outside-pointing';
import type { RowEdits } from './row-edits';
import type { WriteGate } from './write-gate';
import type { WriteKeys } from './write-keys';
import type { FillHandle } from './fill-handle';
import type { ErrorStep } from './error-step';
import type { Copies } from './copies';
import type { Pastes } from './pastes';
import type { LiveRegion } from './live-region';
import type { EditText } from './edit-text';
import type { Pointing } from './pointing';
import type { ReferenceDrag } from './reference-drag';
import type { EntryHelp } from './entry-help';
import type { ColouredText } from './coloured-text';
import type { Pager } from './pager';
import type { StatusLine } from './status-line';
import type { CellMessage } from './cell-message';
import type { OrderTaken } from './order-taken';
import type { ColumnDrag } from './column-drag';
import type { RowResize } from './row-resize';
import type { TouchInput } from './touch-input';
import type { Popovers } from './popovers';
import type { ColumnMenu } from './column-menu';
import type { ContextMenu } from './context-menu';
import type { PressedRows } from './pressed-rows';
import type { MarkPresses } from './mark-presses';
import type { RowButtons } from './row-buttons';
import type { HeldRowCommands } from './held-row-commands';
import type { ToggledFocus } from './toggled-focus';
import type { HeadingDrag } from './heading-drag';
import type { EdgeScroll } from './edge-scroll';
import type { FilterBands } from './filter-bands';
import type { Grouping } from './grouping';
import type { RowBands } from './row-bands';
import type { HoverBand } from './hover-band';
import type { Reveals } from './reveals';
import type { GridFonts } from './grid-fonts';
import type { EditorPlace } from './editor-place';
import type { KeyboardField } from './keyboard-field';
import type { TemplateCells } from './template-cells';
import type { RowPanelKeyboard } from './row-panel-keyboard';
import type { SelectionPainter } from './selection-painter';
import type { HighlightTimer } from './highlight-timer';
import type { RowHeadings } from './row-headings';
import type { CellPainter } from './cell-painter';
import type { RowPainter } from './row-painter';
import type { PlacedWorks } from './placed-works';
import type { HeldInputs } from './held-inputs';
import type { RowsAsked } from './rows-asked';
import type { TypingAims } from './typing-aims';
import type { InputOrder } from './input-order';
import type { HistorySteps } from './history-steps';
import type { CellEntries } from './cell-entries';
import type { VisualViewport } from './visual-viewport';
import type { EditDialogs } from './edit-dialogs';
import type { EditedRow } from './edited-row';
import type { EditCommits } from './edit-commits';
import type { CellEditor } from './cell-editor';
import type { EditorKeys } from './editor-keys';
import type { PointerPlace } from './pointer-place';
import type { KeyboardPlace } from './keyboard-place';
import type { HeaderControls } from './header-controls';
import type { FocusKeys } from './focus-keys';
import type { GridPresses } from './grid-presses';
import type { HeaderPresses } from './header-presses';
import type { RootKeys } from './root-keys';
import type { RowsInHand } from './rows-in-hand';
import type { ColumnWidths } from './column-widths';
import type { Selection } from '../selection/selection';
import type { OpenEdit } from './open-edit';
import type { PaintedCells } from './painted-cells';
import type { TextFit } from './text-fit';
import type { KeptSelection } from './kept-selection';
import type { SettledMark } from './settled-mark';

/** What the parts of a grid ask of it. */
export interface GridHost<Row> {
    // What stands in it now.

    readonly root: HTMLElement;
    /** The element the grid hears its input on (ADR-0240): the nearest Input Root around it, whose surfaces beside the
     * grid wait behind what the grid holds for, or its own root where none stands around it. */
    readonly inputRoot: HTMLElement;
    /** What the browser reports, and what it is asked to do. */
    readonly reports: BrowserReports;
    /** What the ids of the grid's own elements begin with, on its page alone. */
    readonly ids: string;
    /** The element that scrolls. */
    readonly scroller: HTMLElement;
    /** Whether the grid was destroyed: an answer that comes after lands on nothing. */
    readonly destroyed: boolean;
    /** The options in force, checked and resolved. */
    readonly options: TakenOptions<Row>;
    readonly source: GridSource<Row>;
    /** The source's state as the grid last took it in. */
    readonly state: GridSourceState<Row>;
    /** The rows asked of the source (ADR-0001), and what waits for the Focus's among them. */
    readonly rowsAsked: RowsAsked<Row>;
    /** The rows the grid has in hand, by their place in the result (ADR-0001, ADR-0600). */
    readonly inHand: RowsInHand<Row>;
    /** Which rows and cells are painted now, and the one that stands for the Focus (ADR-0033). */
    readonly painted: PaintedCells<Row>;
    /** The order the grid's own gestures are judged under: the source's Row Sequence Version carried past every change of
     * source, so a gesture taken under one source is never taken as under the next. Never handed to a Consumer, who is
     * handed the source's own, `state.rowSequenceVersion` (ADR-0142). */
    sequence(state?: GridSourceState<Row>): number;
    /** The order and the source the rows stand in now, for something that names them by position to be taken against. */
    orderNow(): OrderTaken;
    /** Whether the order something named a row under is still the order of the rows held now (ADR-0011). */
    stillUnder(given: OrderTaken): boolean;
    /** The Row Sequence Version every value handed to a Consumer carries. */
    handedVersion(): number;
    /** How many rows the result holds, those outside the Window included. */
    readonly totalRows: number;
    /** The pager (ADR-0015): the page shown, which the geometry runs over alone. */
    readonly pager: Pager<Row>;
    /** The Status Line, its counts and its summary. */
    readonly statusLine: StatusLine<Row>;
    /** Under a pager, turns to the page a row stands on, the row revealed on it (ADR-0015). */
    turnPageTo(row: number): void;
    /** The grid's rows and columns, and its Merged Cells. */
    readonly extent: GridExtent;
    /** The rows the last pass resolved to paint, or none before the first. */
    readonly visible: RowRange | undefined;
    /** Whether the rows are painted as Placeholders, during a fling (ADR-0004). */
    readonly placeholderMode: boolean;
    /** Whether a pass is owed: something the grid paints has changed since the last. */
    readonly passOwed: boolean;
    /** The columns painted between the pinned ones, or none where nothing is painted. */
    readonly scrollable: ColumnRange | undefined;
    /** Whether an edit is open. */
    readonly editing: boolean;
    /** The edit that is open, or none. */
    readonly openEdit: OpenEdit<Row> | undefined;
    /** The Cell Editor: the edit that is open, and the field it is typed in (ADR-0010). */
    readonly editor: CellEditor<Row>;
    /** What a cell holds as text, and whether it takes an edit (ADR-0035, ADR-0520). */
    readonly entries: CellEntries<Row>;
    /** The open edit among the rows as they come and go (ADR-0142, ADR-0331). */
    readonly editedRow: EditedRow<Row>;
    /** What commits an edit, in its cell or over the Selection (ADR-0007). */
    readonly commits: EditCommits<Row>;
    /** The editing dialog of a touch, and its stage of choosing a Reference (ADR-0700). */
    readonly dialogs: EditDialogs<Row>;
    /** What stands under an editor while its text is typed: completion, choices, a calendar (ADR-0051, ADR-0850,
     * ADR-0851). */
    readonly help: EntryHelp<Row>;
    /** Where the Cell Editor stands over its cell, and how it looks there (ADR-0010). */
    readonly editorPlace: EditorPlace<Row>;
    /** The open edit's text, over both the surfaces it is typed in (ADR-0051). */
    readonly editText: EditText<Row>;
    /** What typing is aimed at (ADR-0142), and whether it waits for its row (ADR-0204). */
    readonly aims: TypingAims<Row>;
    /** The text of the open edit in the colours of its References (ADR-0057): the layers beneath the Cell Editor and
     * the Formula Bar's field. */
    readonly colouredText: ColouredText<Row>;
    /** The colours of the References in the open edit's text (ADR-0057), asked of the Consumer only when the text or
     * the function changed since it was last asked; none while no edit is open. */
    colouring(): ReferenceColouring;
    /** Point (ADR-0051): the outline an open edit's Reference is written by. */
    readonly point: Pointing<Row>;
    /** The References of the open edit's text, coloured and outlined (ADR-0057). */
    readonly referenceOutlines: ReferenceOutlines;
    /** A Reference Outline dragged by its grips (ADR-0480). */
    readonly referenceDrag: ReferenceDrag<Row>;
    /** The fill handle, and a Fill by touch. */
    readonly fillHandle: FillHandle<Row>;
    /** The Row Headings (ADR-0050): their width, what each says, and what the Selection marks them by. */
    readonly rowHeadings: RowHeadings<Row>;
    /** The rows as painted, and the row a press on one acts on now (ADR-0142). */
    readonly pressedRows: PressedRows<Row>;
    /** Where the column of a name stands, or none where the grid shows no such column. */
    columnNamed(name: string): number | undefined;
    /** The Row Marks (ADR-0043): who holds them, and the header's checkbox. */
    readonly rowMarks: GridMarks<Row>;
    /** Find and Replace: what is searched for, and the matches as painted (ADR-0332). */
    readonly find: FindAndReplace<Row>;
    /** The step to the next Error from the Focus, or to the one before it (ADR-0381). */
    readonly errorStep: ErrorStep<Row>;
    /** The presses on the rows' checkboxes and on the header's (ADR-0043). */
    readonly markPresses: MarkPresses<Row>;
    /** The buttons in the rows' cells: actions, toggles, Cell Buttons and checkboxes (ADR-0020, ADR-0710, ADR-0734,
     * ADR-0850). */
    readonly buttons: RowButtons<Row>;
    /** The box the rows are painted in, which a press on a cell is aimed at. */
    readonly viewport: HTMLElement;
    /** The Viewport's rows, apart from its layers, the Keyboard Field and the Cell Editor (ADR-0610). */
    readonly rows: HTMLElement;
    /** The scroll content, which holds the header band and the rows. */
    readonly spacer: HTMLElement;
    /** The grid element (ADR-0610): what assistive technology reads, and holds the keyboard where the grid has no
     * Keyboard Field. */
    readonly table: HTMLElement;
    /** The Row Panels' slots (ADR-0876). */
    readonly rowPanels: RowPanelSlots<Row>;
    /** The keyboard's way into a Row Panel and back (ADR-0876 section 6). */
    readonly panelKeyboard: RowPanelKeyboard<Row>;
    /** The Keyboard Field, where a key typed on a cell lands (ADR-0080). */
    readonly keyField: HTMLInputElement;
    /** What is typed with no edit open: the Keyboard Field, and what an IME composes in it (ADR-0080). */
    readonly typing: KeyboardField<Row>;
    /** Where the keyboard is, how it came there, and whether the next Tab leaves (ADR-0012, ADR-0080). */
    readonly keyboard: KeyboardPlace<Row>;
    /** The keys typed in the grid, heard on its root ahead of anything inside it (ADR-0010, ADR-0018). */
    readonly rootKeys: RootKeys<Row>;
    /** The Cell Editor's keys (ADR-0010). */
    readonly editorKeys: EditorKeys<Row>;
    /** What a key does from the Focus: moves it, or engages with its cell (ADR-0012, ADR-0020). */
    readonly focusKeys: FocusKeys<Row>;
    /** Whether Command is the primary key here, as on macOS, and not Control (ADR-0017). */
    readonly metaIsPrimary: boolean;
    /** The layer the Keyboard Field stands in, over the Focus. */
    readonly keyFieldLayer: HTMLElement;
    /** The header band. */
    readonly header: HeaderBand<Row>;
    /** A header's own button, and a Header Group's toggle (ADR-0911, ADR-0400). */
    readonly headerControls: HeaderControls<Row>;
    /** The Filter Row, the Search Box and the condition builder, in their bands (ADR-0852, ADR-0853). */
    readonly filterBands: FilterBands<Row>;
    /** How tall its cells' part is: the Filter Row stands under it (ADR-0853). */
    readonly headerPx: number;
    /** The rows the header stands for in the accessibility tree, ahead of the data rows (ADR-0033). */
    readonly headerRowCount: number;
    /** How tall the header band is with its Filter Row. */
    readonly bandHeightPx: number;
    /** The bands of Pinned Rows, and of the group rows held under the header (ADR-0600, ADR-0711). */
    readonly bands: RowBands<Row>;
    /** The Selection as painted over the rows, and what else the selection layers carry (ADR-0008, ADR-0206). */
    readonly layers: SelectionPainter<Row>;
    /** What paints a cell: its text or the number it does not fit, its look, and what stands beside its text. */
    readonly cells: CellPainter<Row>;
    /** The rows as painted, and what paints each again only where what it shows has changed (ADR-0003). */
    readonly rowPainter: RowPainter<Row>;
    /** What takes the Change Highlights away once their time is up (ADR-0068). */
    readonly highlights: HighlightTimer<Row>;
    /** The columns' geometry, and what places a cell by it. */
    readonly styles: ColumnStyles;
    /** How wide each column stands: what its cells and its header have needed so far (ADR-0016). */
    readonly columnWidths: ColumnWidths<Row>;
    /** How the cells' text fits: the widths it is judged by, the heights its lines ask of the rows, and what is cut
     * (ADR-0016, ADR-0872). */
    readonly textFit: TextFit<Row>;
    /** The Cell Appearances the Consumer declared, resolved to the classes a cell wears (ADR-0050). */
    readonly appearances: RowAppearances<Row>;
    /** The fonts the grid and its cells are painted in, as the browser measured them (ADR-0630, ADR-0875). */
    readonly fonts: GridFonts<Row>;
    /** How many Device Pixels a CSS pixel is, as the browser reports it (ADR-0090). */
    readonly devicePixelRatio: number | undefined;
    /** The Formula Bar's band and its fields (ADR-0051). */
    readonly bar: FormulaBar;
    /** How tall the bands above the header are together: the Formula Bar's, the Search Box's and the Group Panel's. */
    readonly barPx: number;
    /** A popover's place below the bands above the header: its `top` is counted from the root's top edge, which the
     * first of them starts. */
    underBar(style: string): string;
    /** How tall the Formula Bar's is, or nothing while it is off. */
    readonly formulaBarPx: number;
    /** Where a cell's left edge is in the Viewport's readable box: a Pinned Column's stands still, any other's moves
     * with the scroll. */
    cellLeftPx(column: number): number;
    /** What covers the scroller's box, for a scroll the browser makes by itself (ADR-0204): the header band and the
     * bands of Pinned Rows, and the Pinned Columns with the Row Headings. */
    scrollClearance(at: CellPosition | undefined, pinnedColumn: boolean): string;
    /** A cell's box in the grid's box, from the column offsets, the row's place and the scroll the grid holds: nothing
     * is measured (ADR-0734). None while no geometry is resolved. */
    cellBoxPx(row: number, column: number): CellBoxPx | undefined;
    /** Where the rows stand, or none before the first pass. */
    readonly geometry: ViewportGeometry | undefined;
    /** How far apart the rows stand (ADR-0870): every one at the grid's row height while no geometry is resolved. */
    readonly placement: RowPlacement;
    /** How far the grid is scrolled across. */
    readonly scrollLeftPx: number;
    /** How far it is scrolled down, in the content's own coordinates. */
    readonly scrollTopPx: number;
    /** Reads the scroller's offsets once more, where a write of the grid's own may have been clamped or another stands. */
    readScroll(): void;
    /** Takes the offsets a view handed back stood at, which the next resolve keeps inside the rows shown and the pass
     * writes (ADR-0331). */
    standAt(topPx: number, leftPx: number): void;
    /** How wide the Viewport shows its content, what a scrollbar takes left out. */
    readonly visibleWidthPx: number;
    /** How tall the Viewport shows its content, the header band counted in. */
    readonly visibleHeightPx: number;
    /** Whether the box still owes a paint: the browser its sizes, its ceiling or the pass that takes it in, or a fling
     * its settling. */
    readonly boxOwed: boolean;
    /** The row under the pointer, painted as hovered (ADR-0029). */
    readonly hover: HoverBand<Row>;
    /** Where a pointer event is among the cells and the headers, read from its own offsets (ADR-0012). */
    readonly pointer: PointerPlace<Row>;
    /** Presses on the grid and the drag one begins (ADR-0012, ADR-0008). */
    readonly presses: GridPresses<Row>;
    /** Presses on the header, their clicks and double clicks (ADR-0012, ADR-0050). */
    readonly headerPresses: HeaderPresses<Row>;
    /** Where the readable area begins over the painted rows, for a handle held at its edge. */
    readableEdge(visible: RowRange, geometry: ViewportGeometry): ReadableEdge;
    /** Whole columns and rows selected by their Headings, and the Size Tip (ADR-0050, ADR-0052). */
    readonly headings: HeadingDrag<Row>;
    /** A column's width or place, dragged. */
    readonly columnDrag: ColumnDrag<Row>;
    /** A band of held rows hears the presses of what stands in it, as the rows' layer beneath it does (ADR-0600,
     * ADR-0020, ADR-0043). */
    listenOnBand(band: HTMLElement): void;
    /** The Group Panel, and the columns the rows are grouped by (ADR-0862). */
    readonly grouping: Grouping<Row>;
    /** A row's height, dragged or typed (ADR-0871). */
    readonly rowResize: RowResize<Row>;
    /** Touch on the rows, which says whether touch's handles stand or the mouse's (ADR-0045, ADR-0700). */
    readonly touch: TouchInput<Row>;
    /** The page scrolled while a drag's pointer rests at the grid's edge (ADR-0008). */
    readonly edgeScroll: EdgeScroll<Row>;
    /** The visual viewport, while something stands against it (ADR-0262). */
    readonly visualViewport: VisualViewport<Row>;

    // The Selection, and what is brought into view.

    readonly selection: Selection;
    /** The Selection, kept only while the positions it is written in stand (ADR-0011), and the views read of it
     * (ADR-0331). */
    readonly kept: KeptSelection<Row>;
    /** Whether any rectangle of a Selection meets the painted rows and, on them, a pinned column or the painted slice
     * of the others. Before the first pass nothing is known to be out of view. */
    selectionInView(ranges: readonly SelectionRange[]): boolean;
    /** The Focus a toggle remembers for the columns or the rows that answer it (ADR-0011, ADR-0710). */
    readonly toggledFocus: ToggledFocus<Row>;
    /** Where the first key places the Focus while nothing is selected (ADR-0012): the first cell in view, or none. */
    firstVisibleCell(): CellPosition | undefined;
    /** The first column on screen, which the Focus lands in when a Row Heading is pressed, so the Viewport does not
     * move for it (KB-9). */
    readonly firstVisibleColumn: number;
    /** The row the Focus lands on when a Column Heading is pressed: the first on screen, so the Viewport does not move
     * (KB-9). */
    readonly firstVisibleRow: number;
    /** Scrolls the model to these offsets, the slice resolved there, for the next pass to write with the rows it
     * paints. Whether it moved. */
    stepScroll(topPx: number, leftPx: number): boolean;
    /** Cells brought into view, and the page that follows them (ADR-0012, ADR-0204). */
    readonly reveals: Reveals<Row>;

    // What the grid says and shows.

    /** The words for a label: the Consumer's where it has some, the grid's own otherwise (ADR-0036). */
    labelOf(id: string): string;
    /** What is said at a cell in a tooltip of its own (ADR-0034, ADR-0583). */
    readonly message: CellMessage<Row>;
    /** What the grid says to an assistive technology (ADR-0033). */
    readonly live: LiveRegion<Row>;
    /** The Settled Mark: on the page while the grid owes it nothing (ADR-0220). */
    readonly settled: SettledMark<Row>;
    /** Another pass is owed: something it paints from has changed. */
    invalidate(): void;
    /** Writes an attribute only when it changed, so an unchanged pass touches nothing. */
    write(element: HTMLElement, key: string, name: string, value: string | undefined): void;
    /** Works out anew what the Viewport shows, from the box, the offset and the page as they stand. */
    resolve(): void;
    /** The options last taken are taken again, as after a face of a font has loaded. */
    retakeOptions(): void;
    /** Another page is shown from its top (ADR-0015): the offset is written with the rows the next pass paints. */
    showFromTop(): void;
    /** Stands a band in its place at the root's foot, where it is not: the loading indicator, the pager, the status line. */
    standAtFoot(band: HTMLElement): void;
    /** The References are asked again of the edit's text as it now stands, where it changed (ADR-0057). */
    askReferences(): void;
    /** What stands over the grid, one at a time: a menu, the find panel, a frame (ADR-0040). */
    readonly popovers: Popovers<Row>;
    /** A column's menu: its commands and its filter (ADR-0010, ADR-0044). */
    readonly columnMenu: ColumnMenu<Row>;
    /** The Context Menu (ADR-0036). */
    readonly contextMenu: ContextMenu<Row>;
    /** Opens the Column Panel (ADR-0856): an open edit is committed first, and the panel does not open where it could
     * not be. */
    openColumnPanel(): boolean;

    // The Input Order (ADR-0240): what waits behind an answer that is out, and in what turn.

    /** The Input Order: what answer is out, and the inputs held behind it. */
    readonly inputOrder: InputOrder<Row>;
    /** What takes a held input again at its turn, where it lands then (ADR-0380 section 3). */
    readonly heldInputs: HeldInputs<Row>;
    /** The clicks on a row's buttons and checkboxes held behind earlier input (ADR-0240's note of 2026-10-19). */
    readonly heldCommands: HeldRowCommands<Row>;
    /** The Consumer's work in the Input Order, and the grid's own (ADR-0240 section 6). */
    readonly works: PlacedWorks<Row>;
    /** Undo and redo through the history a grid is given (ADR-0790). */
    readonly history: HistorySteps<Row>;

    // What a write goes through, whichever gesture makes it.

    /** What a write goes through, whichever gesture raised it (ADR-0035, ADR-0380, ADR-0520, ADR-0790). */
    readonly gate: WriteGate<Row>;
    /** The user's own writes, which count as seen for the Overwrite Notice (ADR-0142, D1). */
    readonly userWrites: UserWrites<Row>;
    /** Delete and the fill keys (ADR-0054, ADR-0035). */
    readonly writeKeys: WriteKeys<Row>;
    /** Rows asked for and rows asked away (ADR-0858). */
    readonly rowEdits: RowEdits<Row>;
    /** The copies made from the grid (ADR-0005), and the one outlined (ADR-0170). */
    readonly copies: Copies<Row>;
    /** Pastes into the grid (ADR-0014, ADR-0035). */
    readonly pastes: Pastes<Row>;
    /** Pointed at from outside (ADR-0058). */
    readonly pointed: OutsidePointing<Row>;
    /** The content a Consumer's templates mount in cells (ADR-0020). */
    readonly templateCells: TemplateCells<Row>;
}
