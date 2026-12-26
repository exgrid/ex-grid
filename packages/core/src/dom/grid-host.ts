// What a grid is to its parts (ADR-0350). A part of the grid, such as Find or the clipboard, is a class of its own beside
// GridView: it holds what is its own, and asks the grid for the rest here, naming the members it takes. A part never writes
// a field of the grid's: what it brings about in the grid is a call the grid answers. The grid handed to a part is GridView
// itself and no object between the two, because a pass reads it hundreds of times: through getters made for each grid, a
// scroll by one row took a third longer in script.

import type { GridExtent } from '../selection/cell';
import type { GridSource, GridSourceState } from '../source/grid-source';
import type { BrowserReports } from './browser-reports';
import type { RowPanelSlots } from './row-panel-slots';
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
import type { BarEditing } from './bar-editing';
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
import type { PaintedCells } from './painted-cells';
import type { ColumnWidths } from './column-widths';
import type { TextFit } from './text-fit';
import type { KeptSelection } from './kept-selection';
import type { SettledMark } from './settled-mark';
import type { WrittenAttributes } from './written-attributes';
import type { ViewportScroll } from './viewport-scroll';
import type { LayoutTold } from './layout-told';
import type { CellPlaces } from './cell-places';
import type { RootPainter } from './root-painter';
import type { ViewportPainter } from './viewport-painter';

/** What the parts of a grid ask of it. */
export interface GridHost<Row> {
    // What it stands in, what it was handed, and the order its rows stand in.

    /** The element the grid is drawn in: its bands, its scroller and its popovers. */
    readonly root: HTMLElement;
    /** The element the grid hears its input on (ADR-0240): the nearest Input Root around it, whose surfaces beside
     * the grid wait behind what the grid holds for, or its own root where none stands around it. */
    readonly inputRoot: HTMLElement;
    /** What the ids of the grid's own elements begin with, on its page alone. */
    readonly ids: string;
    /** Whether the grid was destroyed: an answer that comes after lands on nothing. */
    readonly destroyed: boolean;
    /** What the browser reports, and what it is asked to do. */
    readonly reports: BrowserReports;
    /** Whether Command is the primary key here, as on macOS, and not Control (ADR-0017). */
    readonly metaIsPrimary: boolean;
    /** The options in force, checked and resolved. */
    readonly options: TakenOptions<Row>;
    /** The options last taken are taken again, as after a face of a font has loaded. */
    retakeOptions(): void;
    /** The source in force, whose rows the grid shows (ADR-0001). */
    readonly source: GridSource<Row>;
    /** The source's state as the grid last took it in. */
    readonly state: GridSourceState<Row>;
    /** How many rows the result holds, those outside the Window included. */
    readonly totalRows: number;
    /** The grid's rows and columns, and its Merged Cells. */
    readonly extent: GridExtent;
    /** Where the column of a name stands, or none where the grid shows no such column. */
    columnNamed(name: string): number | undefined;
    /** The order the grid's own gestures are judged under: the source's Row Sequence Version carried past every
     * change of source, so a gesture taken under one source is never taken as under the next. Never handed to a
     * Consumer, who is handed the source's own, `state.rowSequenceVersion` (ADR-0142). */
    sequence(state?: GridSourceState<Row>): number;
    /** The Row Sequence Version every value handed to a Consumer carries. */
    handedVersion(): number;
    /** The order and the source the rows stand in now, for something that names them by position to be taken against. */
    orderNow(): OrderTaken;
    /** Whether the order something named a row under is still the order of the rows held now (ADR-0011). */
    stillUnder(given: OrderTaken): boolean;
    /** The words for a label: the Consumer's where it has some, the grid's own otherwise (ADR-0036). */
    labelOf(id: string): string;
    /** Whether a pass is owed: something the grid paints has changed since the last. */
    readonly passOwed: boolean;
    /** Another pass is owed: something it paints from has changed. */
    invalidate(): void;

    // Its elements, and how tall its bands are.

    /** The core's half of the Settled Mark, the root's first child: what a script reads the grid's answers by
     * (ADR-0220, ADR-0230). */
    readonly stamp: HTMLElement;
    /** The element that scrolls. */
    readonly scroller: HTMLElement;
    /** The scroll content, which holds the header band and the rows. */
    readonly spacer: HTMLElement;
    /** The grid element (ADR-0610): what assistive technology reads, and holds the keyboard where the grid has no
     * Keyboard Field. */
    readonly table: HTMLElement;
    /** The header band. */
    readonly header: HeaderBand<Row>;
    /** The box the rows are painted in, which a press on a cell is aimed at. */
    readonly viewport: HTMLElement;
    /** The Viewport's rows, apart from its layers, the Keyboard Field and the Cell Editor (ADR-0610). */
    readonly rows: HTMLElement;
    /** The layer the Keyboard Field stands in, over the Focus. */
    readonly keyFieldLayer: HTMLElement;
    /** The Keyboard Field, where a key typed on a cell lands (ADR-0080). */
    readonly keyField: HTMLInputElement;
    /** The Formula Bar's band and its fields (ADR-0051). */
    readonly bar: FormulaBar;
    /** How tall the header band is with its Filter Row. */
    readonly bandHeightPx: number;
    /** How tall the header's cells' part of the header band is: the Filter Row stands under it (ADR-0853). */
    readonly headerPx: number;
    /** The rows the header stands for in the accessibility tree, ahead of the data rows (ADR-0033). */
    readonly headerRowCount: number;
    /** How tall the bands above the header are together: the Formula Bar's, the Search Box's and the Group Panel's. */
    readonly barPx: number;
    /** How tall the Formula Bar's band is, or nothing while it is off. */
    readonly formulaBarPx: number;
    /** A popover's place below the bands above the header: its `top` is counted from the root's top edge, which the
     * first of them starts. */
    underBar(style: string): string;
    /** A band of held rows hears the presses of what stands in it, as the rows' layer beneath it does (ADR-0600,
     * ADR-0020, ADR-0043). */
    listenOnBand(band: HTMLElement): void;

    // Where it stands scrolled, and what it has to show there.

    /** The Viewport as the browser told it, where it stands scrolled, and what is in view there (ADR-0013, ADR-0053). */
    readonly scroll: ViewportScroll<Row>;
    /** What the grid last laid out, and whether the browser may yet tell another box for it (ADR-0220). */
    readonly layoutTold: LayoutTold<Row>;
    /** Where a cell stands in the grid's box, and which stand first in view (ADR-0012, ADR-0734). */
    readonly places: CellPlaces<Row>;
    /** The pager (ADR-0015): the page shown, which the geometry runs over alone. */
    readonly pager: Pager<Row>;
    /** Cells brought into view, and the page that follows them (ADR-0012, ADR-0204). */
    readonly reveals: Reveals<Row>;
    /** The page scrolled while a drag's pointer rests at the grid's edge (ADR-0008). */
    readonly edgeScroll: EdgeScroll<Row>;
    /** The visual viewport, while something stands against it (ADR-0262). */
    readonly visualViewport: VisualViewport<Row>;
    /** The rows asked of the source (ADR-0001), and what waits for the Focus's among them. */
    readonly rowsAsked: RowsAsked<Row>;
    /** The rows the grid has in hand, by their place in the result (ADR-0001, ADR-0600). */
    readonly inHand: RowsInHand<Row>;
    /** How wide each column stands: what its cells and its header have needed so far (ADR-0016). */
    readonly columnWidths: ColumnWidths<Row>;
    /** How the cells' text fits: the widths it is judged by, the heights its lines ask of the rows, and what is cut
     * (ADR-0016, ADR-0872). */
    readonly textFit: TextFit<Row>;
    /** The fonts the grid and its cells are painted in, as the browser measured them (ADR-0630, ADR-0875). */
    readonly fonts: GridFonts<Row>;

    // What paints it, and what it says.

    /** A pass's painting, from the root's own attributes to each part's (ADR-0027, ADR-0033). */
    readonly rootPainter: RootPainter<Row>;
    /** The rows' box and what stands in it beside them: the layers, the Keyboard Field, the Cell Editor and the bands
     * (ADR-0008, ADR-0600). */
    readonly viewportPainter: ViewportPainter<Row>;
    /** The rows as painted, and what paints each again only where what it shows has changed (ADR-0003). */
    readonly rowPainter: RowPainter<Row>;
    /** What paints a cell: its text or the number it does not fit, its look, and what stands beside its text. */
    readonly cells: CellPainter<Row>;
    /** The content a Consumer's templates mount in cells (ADR-0020). */
    readonly templateCells: TemplateCells<Row>;
    /** The Row Panels' slots (ADR-0876). */
    readonly rowPanels: RowPanelSlots<Row>;
    /** The bands of Pinned Rows, and of the group rows held under the header (ADR-0600, ADR-0711). */
    readonly bands: RowBands<Row>;
    /** The Selection as painted over the rows, and what else the selection layers carry (ADR-0008, ADR-0206). */
    readonly layers: SelectionPainter<Row>;
    /** What takes the Change Highlights away once their time is up (ADR-0068). */
    readonly highlights: HighlightTimer<Row>;
    /** The row under the pointer, painted as hovered (ADR-0029). */
    readonly hover: HoverBand<Row>;
    /** The Cell Appearances the Consumer declared, resolved to the classes a cell wears (ADR-0050). */
    readonly appearances: RowAppearances<Row>;
    /** The attributes the passes write on the elements the grid keeps, each only where its value changed (ADR-0003). */
    readonly attributes: WrittenAttributes;
    /** Which rows and cells are painted now, and the one that stands for the Focus (ADR-0033). */
    readonly painted: PaintedCells<Row>;
    /** The Row Headings (ADR-0050): their width, what each says, and what the Selection marks them by. */
    readonly rowHeadings: RowHeadings<Row>;
    /** The Filter Row, the Search Box and the condition builder, in their bands (ADR-0852, ADR-0853). */
    readonly filterBands: FilterBands<Row>;
    /** The Status Line after the rows, its counts and its summary (ADR-0014, ADR-0043, ADR-0130, ADR-0381). */
    readonly statusLine: StatusLine<Row>;
    /** What is said at a cell in a tooltip of its own (ADR-0034, ADR-0583). */
    readonly message: CellMessage<Row>;
    /** What the grid says to an assistive technology (ADR-0033). */
    readonly live: LiveRegion<Row>;
    /** The Settled Mark: on the page while the grid owes it nothing (ADR-0220). */
    readonly settled: SettledMark<Row>;

    // The Selection, and the pointer and the keys that move it.

    /** The Selection, kept only while the positions it is written in stand (ADR-0011), and the views read of it
     * (ADR-0331). */
    readonly kept: KeptSelection<Row>;
    /** The Focus a toggle remembers for the columns or the rows that answer it (ADR-0011, ADR-0710). */
    readonly toggledFocus: ToggledFocus<Row>;
    /** Find and Replace: what is searched for, and the matches as painted (ADR-0055, ADR-0332, ADR-0333). */
    readonly find: FindAndReplace<Row>;
    /** The step to the next Error from the Focus, or to the one before it (ADR-0381). */
    readonly errorStep: ErrorStep<Row>;
    /** Where a pointer event is among the cells and the headers, read from its own offsets (ADR-0012). */
    readonly pointer: PointerPlace<Row>;
    /** Touch on the rows, which says whether touch's handles stand or the mouse's (ADR-0045, ADR-0260, ADR-0700). */
    readonly touch: TouchInput<Row>;
    /** Presses on the grid and the drag one begins (ADR-0012, ADR-0008). */
    readonly presses: GridPresses<Row>;
    /** The rows as painted, and the row a press on one acts on now (ADR-0142). */
    readonly pressedRows: PressedRows<Row>;
    /** The buttons in the rows' cells: actions, toggles, Cell Buttons and checkboxes (ADR-0020, ADR-0710, ADR-0734,
     * ADR-0850). */
    readonly buttons: RowButtons<Row>;
    /** The Row Marks (ADR-0043): who holds them, and the header's checkbox. */
    readonly rowMarks: GridMarks<Row>;
    /** The presses on the rows' checkboxes and on the header's (ADR-0043). */
    readonly markPresses: MarkPresses<Row>;
    /** Presses on the header, their clicks and double clicks (ADR-0012, ADR-0050). */
    readonly headerPresses: HeaderPresses<Row>;
    /** A header's own button, and a Header Group's toggle (ADR-0911, ADR-0400). */
    readonly headerControls: HeaderControls<Row>;
    /** Whole columns and rows selected by their Headings, and the Size Tip (ADR-0050, ADR-0052). */
    readonly headings: HeadingDrag<Row>;
    /** A column's width or place, dragged (ADR-0011, ADR-0016, ADR-0032, ADR-0700 section 10, ADR-0862). */
    readonly columnDrag: ColumnDrag<Row>;
    /** A row's height, dragged or typed (ADR-0871). */
    readonly rowResize: RowResize<Row>;
    /** The Group Panel, and the columns the rows are grouped by (ADR-0862). */
    readonly grouping: Grouping<Row>;
    /** Where the keyboard is, how it came there, and whether the next Tab leaves (ADR-0012, ADR-0080). */
    readonly keyboard: KeyboardPlace<Row>;
    /** The keyboard's way into a Row Panel and back (ADR-0876 section 6). */
    readonly panelKeyboard: RowPanelKeyboard<Row>;
    /** The keys typed in the grid, heard on its root ahead of anything inside it (ADR-0010, ADR-0018). */
    readonly rootKeys: RootKeys<Row>;
    /** What a key does from the Focus: moves it, or engages with its cell (ADR-0012, ADR-0020). */
    readonly focusKeys: FocusKeys<Row>;
    /** What stands over the grid, one at a time: a menu, the find panel, a frame (ADR-0040). */
    readonly popovers: Popovers<Row>;
    /** A column's menu: its commands and its filter (ADR-0010, ADR-0044). */
    readonly columnMenu: ColumnMenu<Row>;
    /** The Context Menu (ADR-0036, ADR-0039, ADR-0040). */
    readonly contextMenu: ContextMenu<Row>;
    /** Opens the Column Panel (ADR-0856): an open edit is committed first, and the panel does not open where it could
     * not be. */
    openColumnPanel(): boolean;

    // The open edit, and the References of its text.

    /** The Cell Editor: the edit that is open, and the field it is typed in (ADR-0010). */
    readonly editor: CellEditor<Row>;
    /** Where the Cell Editor stands over its cell, and how it looks there (ADR-0010). */
    readonly editorPlace: EditorPlace<Row>;
    /** The Cell Editor's keys (ADR-0010). */
    readonly editorKeys: EditorKeys<Row>;
    /** The open edit's text, over both the surfaces it is typed in (ADR-0051). */
    readonly editText: EditText<Row>;
    /** What is typed with no edit open: the Keyboard Field, and what an IME composes in it (ADR-0080). */
    readonly typing: KeyboardField<Row>;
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
    /** What the Formula Bar shows of the Focus, and the edit typed in it (ADR-0051). */
    readonly barEditing: BarEditing<Row>;
    /** The text of the open edit in the colours of its References (ADR-0057): the layers beneath the Cell Editor and
     * the Formula Bar's field. */
    readonly colouredText: ColouredText<Row>;
    /** The colours of the References in the open edit's text (ADR-0057), asked of the Consumer only when the text or
     * the function changed since it was last asked; none while no edit is open. */
    colouring(): ReferenceColouring;
    /** The References are asked again of the edit's text as it now stands, where it changed (ADR-0057). */
    askReferences(): void;
    /** Point (ADR-0051): the outline an open edit's Reference is written by. */
    readonly point: Pointing<Row>;
    /** Pointed at from outside (ADR-0058). */
    readonly pointed: OutsidePointing<Row>;
    /** The References of the open edit's text, coloured and outlined (ADR-0057). */
    readonly referenceOutlines: ReferenceOutlines;
    /** A Reference Outline dragged by its grips (ADR-0480). */
    readonly referenceDrag: ReferenceDrag<Row>;

    // What writes, whichever gesture makes it.

    /** What a write goes through, whichever gesture raised it (ADR-0035, ADR-0380, ADR-0520, ADR-0790). */
    readonly gate: WriteGate<Row>;
    /** The user's own writes, which count as seen for the Overwrite Notice (ADR-0142, D1). */
    readonly userWrites: UserWrites<Row>;
    /** Delete and the fill keys (ADR-0054, ADR-0035). */
    readonly writeKeys: WriteKeys<Row>;
    /** The fill handle (ADR-0050, item 5), and a Fill by touch (ADR-0700 section 11). */
    readonly fillHandle: FillHandle<Row>;
    /** Rows asked for and rows asked away (ADR-0858). */
    readonly rowEdits: RowEdits<Row>;
    /** The copies made from the grid (ADR-0005), and the one outlined (ADR-0170). */
    readonly copies: Copies<Row>;
    /** Pastes into the grid (ADR-0014, ADR-0035). */
    readonly pastes: Pastes<Row>;

    // The Input Order (ADR-0240): what waits behind an answer that is out, and in what turn.

    /** The Input Order: what answer is out, and the inputs held behind it. */
    readonly inputOrder: InputOrder<Row>;
    /** What takes a held input again at its turn, where it lands then (ADR-0380 section 3). */
    readonly heldInputs: HeldInputs<Row>;
    /** The clicks on a row's buttons and checkboxes held behind earlier input (ADR-0240's note of 2026-10-19). */
    readonly heldCommands: HeldRowCommands<Row>;
    /** The Consumer's work in the Input Order, and the grid's own (ADR-0240 section 6). */
    readonly works: PlacedWorks<Row>;
    /** What typing is aimed at (ADR-0142), and whether it waits for its row (ADR-0204). */
    readonly aims: TypingAims<Row>;
    /** Undo and redo through the history a grid is given (ADR-0790). */
    readonly history: HistorySteps<Row>;
}
