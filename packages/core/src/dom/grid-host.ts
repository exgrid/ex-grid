// What a grid is to its parts (ADR-0350). A part of the grid, such as Find or the clipboard, is a class of its own beside
// GridView: it holds what is its own, and asks the grid for the rest here, naming the members it takes. A part never writes
// a field of the grid's: what it brings about in the grid is a call the grid answers.

import type { AutoWidth } from '../columns/auto-width';
import type { GridPasteIntent } from '../clipboard/paste-intent';
import type { ColumnRange } from '../columns/column-geometry';
import type { EditDiscardReason, EditVerdict } from '../cells/edit-intent';
import type { HeldInput, PendingCommit, GridTurn } from './pending-commit';
import type { CellAppearance } from '../cells/cell-appearance';
import type { CellPosition, GridExtent } from '../selection/cell';
import type { HeldSelection } from '../selection/held';
import type { SelectionRange } from '../selection/range';
import type { ReadableEdge } from '../paint/selection-styles';
import type { Selection } from '../selection/selection';
import type { GridSource, GridSourceState } from '../source/grid-source';
import type { RowKey } from '../source/row-key';
import type { RowRange } from '../viewport/row-range';
import type { RowHeights, RowPlacement } from '../viewport/row-heights';
import type { ViewportGeometry } from '../viewport/viewport-geometry';
import type { BrowserReports } from './browser-reports';
import type { ColumnStyles } from './column-styles';
import type { CellWidths } from './cell-widths';
import type { RowFitting } from './row-fitting';
import type { RowPanelSlots } from './row-panel-slots';
import type { CellBoxPx, VisualRect } from './menu-popover';
import type { GridMarks } from './grid-marks';
import type { GridColumn, ResolvedColumn } from './grid-column';
import type { FormulaBar } from './formula-bar';
import type { RowAppearances } from '../paint/row-appearances';
import type { EntryContext } from './column-editor';
import type { ReferenceOutlines } from './reference-outlines';
import type { ReferenceColouring } from '../cells/reference-colouring';
import type { TakenOptions } from './taken-options';
import type { HeaderBand } from './header-band';
import type { FindAndReplace } from './find-and-replace';
import type { UserWrite } from './user-writes';
import type { OpenEdit, ClientPoint } from './open-edit';
import type { OutsidePointing } from './outside-pointing';
import type { FillHandle } from './fill-handle';
import type { Copies } from './copies';
import type { EditText } from './edit-text';
import type { Pointing } from './pointing';
import type { ReferenceDrag } from './reference-drag';
import type { ColouredText } from './coloured-text';
import type { Pager } from './pager';
import type { CellMessage } from './cell-message';
import type { OrderTaken } from './order-taken';
import type { TypingAim } from './dropped-aim';
import type { ColumnDrag } from './column-drag';
import type { RowResize } from './row-resize';
import type { TouchInput } from './touch-input';
import type { Popovers } from './popovers';
import type { ColumnMenu } from './column-menu';
import type { PressedRows } from './pressed-rows';
import type { MarkPresses } from './mark-presses';
import type { RowButtons } from './row-buttons';
import type { ToggledFocus } from './toggled-focus';
import type { HeadingDrag } from './heading-drag';
import type { EdgeScroll } from './edge-scroll';
import type { Grouping } from './grouping';
import type { RowBands } from './row-bands';
import type { HoverBand } from './hover-band';
import type { Reveals } from './reveals';
import type { EditorPlace } from './editor-place';
import type { TemplateCells } from './template-cells';
import type { RowPanelKeyboard } from './row-panel-keyboard';
import type { SelectionPainter } from './selection-painter';
import type { HighlightTimer } from './highlight-timer';
import type { RowHeadings } from './row-headings';
import type { CellPainter } from './cell-painter';
import type { WordedRefusal } from './grid-refusal';
import type { GridFillIntent } from '../selection/fill-intent';

/** What a commit under way says of itself as it is placed (ADR-0380 section 3). */
export type PendingDetails<Row> =
    Pick<PendingCommit<Row>, 'controller' | 'edit' | 'phase' | 'cancelled' | 'underWay' | 'answersCancel' | 'answeredBeforeCancel'>;

/** What the parts of a grid ask of it. */
export interface GridHost<Row> {
    // What stands in it now.

    readonly root: HTMLElement;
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
    /** The order the grid's own gestures are judged under: the source's Row Sequence Version carried past every change of
     * source, so a gesture taken under one source is never taken as under the next. Never handed to a Consumer, who is
     * handed the source's own, `state.rowSequenceVersion` (ADR-0142). */
    sequence(): number;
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
    /** Under a pager, turns to the page a row stands on, the row revealed on it (ADR-0015). */
    turnPageTo(row: number): void;
    /** The grid's rows and columns, and its Merged Cells. */
    readonly extent: GridExtent;
    /** The names of the columns the grid last reconciled with. A handler may have handed over others since, which
     * `options` holds. */
    readonly columnNames: readonly string[];
    /** The rows the last pass resolved to paint, or none before the first. */
    readonly visible: RowRange | undefined;
    /** Whether the rows are painted as Placeholders, during a fling (ADR-0004). */
    readonly placeholderMode: boolean;
    /** The columns painted between the pinned ones, or none where nothing is painted. */
    readonly scrollable: ColumnRange | undefined;
    /** Whether an edit is open. */
    readonly editing: boolean;
    /** Whether an edit may open on a cell now: its column Editable, its row in hand and answering yes (ADR-0035,
     * ADR-0520). */
    isEditableCell(at: CellPosition): boolean;
    /** Whether typing can open an edit here at all: some column edits and somebody hears the intent (ADR-0080). A grid
     * where neither holds is display-only, and keeps the keyboard on its root. */
    readonly canEdit: boolean;
    /** Whether a column takes an edit in a row, which the Window holds or the source named beyond it. */
    editsIn(at: number, row: Row): boolean;
    /** Whether an edit of the cell is typed; a cell painted as a checkbox opens no editor (ADR-0850). */
    typesInto(at: CellPosition): boolean;
    /** Whether typing on a cell opens an edit, now or once its row is there: what the Keyboard Field takes text by. */
    takesTyping(at: CellPosition): boolean;
    /** Opens an edit on a cell, as it was reached: typed over or in its text, and in its cell, the Formula Bar or a
     * dialog. */
    startEdit(at: CellPosition, mode: OpenEdit<Row>['mode'], opening: string, surface?: OpenEdit<Row>['surface'], onOwnText?: boolean, framed?: boolean): void;
    /** Tells the Consumer that an edit was asked for on a cell whose column is Editable and whose row answers no
     * (ADR-0650). */
    tellEditNotOpened(at: CellPosition): void;
    /** Whether typing now is aimed at a Selection the rows or the source took away since it was painted: it is thrown
     * away, and the Consumer hears so once (ADR-0142). */
    discardedAim(): boolean;
    /** The edit that is open, or none. */
    readonly openEdit: OpenEdit<Row> | undefined;
    /** Where the Cell Editor stands over its cell, and how it looks there (ADR-0010). */
    readonly editorPlace: EditorPlace<Row>;
    /** Whether an edit is away: opened among rows another set has replaced (ADR-0331 §5). */
    away(edit: OpenEdit<Row>): boolean;
    /** The open edit's text, over both the surfaces it is typed in (ADR-0051). */
    readonly editText: EditText<Row>;
    /** The text of the open edit in the colours of its References (ADR-0057): the layers beneath the Cell Editor and
     * the Formula Bar's field. */
    readonly colouredText: ColouredText<Row>;
    /** The colours of the References in the open edit's text (ADR-0057), asked of the Consumer only when the text or
     * the function changed since it was last asked; none while no edit is open. */
    colouring(): ReferenceColouring;
    /** Whether a cell's text, opened as `text`, is edited on lines (ADR-0879). */
    editedOnLines(row: Row, given: ResolvedColumn<Row>, text: string): boolean;
    /** Point (ADR-0051): the outline an open edit's Reference is written by. */
    readonly point: Pointing<Row>;
    /** The References of the open edit's text, coloured and outlined (ADR-0057). */
    readonly referenceOutlines: ReferenceOutlines;
    /** A Reference Outline dragged by its grips (ADR-0480). */
    readonly referenceDrag: ReferenceDrag<Row>;
    /** The fill handle, and a Fill by touch. */
    readonly fillHandle: FillHandle<Row>;
    /** The row at a position, where the Window holds it or the source hands it as a Pinned Row, or none. */
    rowAt(row: number): { readonly row: Row } | undefined;
    /** The row at a position of the result, in the Window or among the rows the source names beyond it (ADR-0440
     * section 5): for the Formula Bar and an open edit, which may stand on a row not shown. */
    heldRowAt(row: number): { readonly row: Row } | undefined;
    /** Whether a row is among those painted now, its data in hand. */
    rowIsPainted(row: number): boolean;
    /** Whether a cell is in the DOM now: its row painted with its data, and its column pinned or in the horizontal
     * slice, never mid-fling, when the scrollable cells are skipped (ADR-0004, ADR-0033). */
    cellIsPainted(position: CellPosition): boolean;
    /** Where the Window holds the row with this key now, looked for first at `near`; none for a key met more than once,
     * which names no row (ADR-0140). */
    positionOfKey(key: RowKey, near: number): number | undefined;
    /** The row in hand that answers for a cell: its own, or a Merged Cell's first row, held beyond the Window
     * (ADR-0877). */
    rowOf(at: CellPosition): { readonly row: Row } | undefined;
    /** The cells the cell at a position takes: its own, or those of the Merged Cell it is part of (ADR-0877). */
    spanOf(at: CellPosition): SelectionRange;
    /** The number the grid's words name a row by (ADR-0731): the Consumer's, else its place in the order, from 1. */
    rowNumberOf(index: number): number;
    /** That number as the words hold it. */
    rowNumbered(index: number): string;
    /** What the Row Heading at a position says; none where no headings stand (ADR-0050, item 1). */
    headingOf(index: number): string | undefined;
    /** The Row Headings (ADR-0050): their width, what each says, and what the Selection marks them by. */
    readonly rowHeadings: RowHeadings<Row>;
    /** The rows as painted, and the row a press on one acts on now (ADR-0142). */
    readonly pressedRows: PressedRows<Row>;
    /** Where the column of a name stands, or none where the grid shows no such column. */
    columnNamed(name: string): number | undefined;
    /** The id a painted cell carries, by which the Focus is announced (ADR-0033). */
    cellId(position: CellPosition): string;
    /** The painted cell that stands for the Focus to assistive technology: its own, or, on a Merged Cell whose first
     * cell is scrolled away, the first of its cells on screen (ADR-0877 section 5). */
    cellNaming(focus: CellPosition): CellPosition | undefined;
    /** The Row Marks (ADR-0043): who holds them, and the header's checkbox. */
    readonly rowMarks: GridMarks<Row>;
    /** Find and Replace: what is searched for, and the matches as painted (ADR-0332). */
    readonly find: FindAndReplace<Row>;
    /** The presses on the rows' checkboxes and on the header's (ADR-0043). */
    readonly markPresses: MarkPresses<Row>;
    /** The buttons in the rows' cells: actions, toggles, Cell Buttons and checkboxes (ADR-0020, ADR-0710, ADR-0734,
     * ADR-0850). */
    readonly buttons: RowButtons<Row>;
    /** The room a cell's icon takes beside its text (ADR-0771), or none. */
    cellIconRoomPx(row: Row, column: GridColumn<Row>): number;
    /** The room a row's toggle takes in its column's cells (ADR-0710): kept in every one of them, as wide as a Header
     * Group's, and as much again for each level its row stands in (ADR-0860). */
    toggleRoomPx(column: string, row: Row): number;
    /** The box the rows are painted in, which a press on a cell is aimed at. */
    readonly viewport: HTMLElement;
    /** The scroll content, which holds the header band and the rows. */
    readonly spacer: HTMLElement;
    /** The Row Panels' slots (ADR-0876). */
    readonly rowPanels: RowPanelSlots<Row>;
    /** The keyboard's way into a Row Panel and back (ADR-0876 section 6). */
    readonly panelKeyboard: RowPanelKeyboard<Row>;
    /** The heights of the Row Panels open now (ADR-0876). Their room is painted only where something fills it: a grid
     * given no `rowPanel` would show the reader a gap that says nothing. */
    rowPanelHeightsNow(): RowHeights | undefined;
    /** The Keyboard Field, where a key typed on a cell lands (ADR-0080). */
    readonly keyField: HTMLInputElement;
    /** The layer the Keyboard Field stands in, over the Focus. */
    readonly keyFieldLayer: HTMLElement;
    /** The header band. */
    readonly header: HeaderBand<Row>;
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
    /** What takes the Change Highlights away once their time is up (ADR-0068). */
    readonly highlights: HighlightTimer<Row>;
    /** The columns' geometry, and what places a cell by it. */
    readonly styles: ColumnStyles;
    /** The Cell Appearances the Consumer declared, resolved to the classes a cell wears (ADR-0050). */
    readonly appearances: RowAppearances<Row>;
    /** A cell's appearance as the Consumer answers it, checked, for a cell asked about by itself. */
    appearanceOf(row: Row, column: GridColumn<Row>): CellAppearance | undefined;
    /** The widths a cell's text is judged by, made as the grid took its options. */
    readonly widths: CellWidths;
    /** The same, for a row to be painted again when they are others (ADR-0003). */
    readonly cellWidths: CellWidths | undefined;
    /** The Auto widths as resolved, one for each column (ADR-0004). */
    readonly autoWidths: readonly AutoWidth[];
    /** A column's width as a double click on its grip fits it, from the rows painted (ADR-0016). */
    fittedPx(index: number): number;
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
    /** The heights the source names, kept to what a grid can scroll where they were counted from its text (ADR-0872,
     * ADR-0870). */
    rowHeightsNow(): RowHeights | undefined;
    /** The wrapped columns laid out by the options in force (ADR-0872), or none while no column wraps. */
    readonly rowFitting: RowFitting<Row> | undefined;
    /** How far the grid is scrolled across. */
    readonly scrollLeftPx: number;
    /** How far it is scrolled down, in the content's own coordinates. */
    readonly scrollTopPx: number;
    /** Reads the scroller's offsets once more, where a write of the grid's own may have been clamped or another stands. */
    readScroll(): void;
    /** How wide the Viewport shows its content, what a scrollbar takes left out. */
    readonly visibleWidthPx: number;
    /** How tall the Viewport shows its content, the header band counted in. */
    readonly visibleHeightPx: number;
    /** The cell under a pointer on the rows, by arithmetic on its offsets (ADR-0012), or none. */
    cellUnder(event: MouseEvent): CellPosition | undefined;
    /** The cell at a pair of offsets into the Viewport. */
    cellAt(x: number, y: number): CellPosition | undefined;
    /** The row under the pointer, painted as hovered (ADR-0029). */
    readonly hover: HoverBand<Row>;
    /** Where a pointer on the rows is in the content's coordinates, or none. */
    pointOf(event: MouseEvent): { readonly x: number; readonly y: number } | undefined;
    /** Where a pointer on the Viewport stands in its readable box, down from the top of the rows; none with no rows
     * painted to read it against. */
    viewportYOf(event: MouseEvent): number | undefined;
    /** Where the readable area begins over the painted rows, for a handle held at its edge. */
    readableEdge(visible: RowRange, geometry: ViewportGeometry): ReadableEdge;
    /** Whether a pointer on the rows or the header is over the Row Headings' strip, which names no column (ADR-0050). */
    inRowHeadings(at: { readonly offsetX: number }): boolean;
    /** The column under a pointer on the header, whatever tier it is in: none in the corner, or past the last column. */
    columnUnderHeader(event: MouseEvent): number | undefined;
    /** The column whose own header is under a pointer on the header: none under a Header Group's rectangle (ADR-0032). */
    headerColumnAt(event: MouseEvent): number | undefined;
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
    /** The click that ends a gesture on the header is its tail, which has been answered: it sorts nothing. */
    consumeClick(): void;
    /** A press anywhere in the instance: it ends a handle the column's menu stood, unless it is on it (ADR-0700
     * section 10). */
    contactAt(target: EventTarget | null): void;
    /** Whether a press on the grid was handed to what points at it from outside, and means nothing here (ADR-0058). */
    tookPress(): boolean;
    /** Whether a press adds to the Selection or takes out of it (ADR-0012): Ctrl, or Meta where Meta is Command, and
     * never with Shift. */
    toggles(event: MouseEvent): boolean;
    /** Whether the grid is pointed at from outside now, when a press opens nothing of its own (ADR-0058). */
    pointedAtNow(): boolean;
    /** Whether an event is on what holds the keyboard with no edit open: the grid's own, never a control's inside it. */
    onGridKeyboard(target: EventTarget | null): boolean;
    /** Whether the keyboard is this grid's: DOM focus inside this root and not in a grid nested in it, or on nothing;
     * or, while the keyboard is moving, where it is going. */
    keyboardHere(toward?: Element): boolean;
    /** Puts the keyboard where the grid holds it with no edit open (ADR-0080, ADR-0610). */
    takeKeyboard(): void;
    /** The editor takes the keyboard once it is painted, while the keyboard is this grid's: on opening, with the caret
     * placed at the end of its text by the core, never left where the browser puts it (ADR-0010). The request waits
     * while the Keyboard Field composes, or a key the IME took there is still being told (ADR-0080); `toward` is where
     * the keyboard is going when the field is being left. */
    focusEditor(toward?: Element): void;
    /** The keyboard came to a field of the grid's own beside the rows, such as the Name Box or the Search Box: an open
     * edit is committed in place, or, held by a Reject or a refusal, takes the keyboard back (ADR-0051, ADR-0034). */
    fieldFocused(): void;
    /** Tab is the grid's again: the user has come back to it (ADR-0012). */
    keepTab(): void;
    /** Space on the Focus's cell: fires its action, checks its checkbox, enters its content or opens its edit
     * (ADR-0020, ADR-0037). */
    engage(): void;
    /** The Context Menu's Copy, with the headers or without (ADR-0005). */
    copyCommand(withHeaders: boolean): void;
    /** Begins or ends a drag of the pointer. The end of one ends what every part of the grid was dragging. */
    setDragging(dragging: boolean): void;
    /** Whether a drag of the pointer runs. */
    readonly dragging: boolean;
    /** Touch on the rows, which says whether touch's handles stand or the mouse's (ADR-0045, ADR-0700). */
    readonly touch: TouchInput<Row>;
    /** The row the drag under way began on, which alone it reads among the group rows held (ADR-0711); none while no
     * drag is. */
    readonly draggedFrom: number | undefined;
    /** The page scrolled while a drag's pointer rests at the grid's edge (ADR-0008). */
    readonly edgeScroll: EdgeScroll<Row>;
    /** The visual viewport, while something stands against it (ADR-0262). */
    readonly visualViewport: VisualRect | undefined;
    /** Something placed against the visual viewport stands: its moves are heard from here on. */
    hearVisualViewport(): void;
    /** Such a thing went: once none stands, it is heard no more. */
    releaseVisualViewport(): void;

    // The Selection, and what is brought into view.

    readonly selection: Selection;
    /** Whether any rectangle of a Selection meets the painted rows and, on them, a pinned column or the painted slice
     * of the others. Before the first pass nothing is known to be out of view. */
    selectionInView(ranges: readonly SelectionRange[]): boolean;
    /** The Selection with the order its positions are written under. */
    readonly held: HeldSelection;
    /** Drops the Selection where the positions it is written in no longer mean what they meant (ADR-0011): read before a
     * gesture starts from it. */
    reconcileSelection(): void;
    /** The Focus a toggle remembers for the columns or the rows that answer it (ADR-0011, ADR-0710). */
    readonly toggledFocus: ToggledFocus<Row>;
    /** Why the Selection a write would be aimed at went, while nothing has taken its place (ADR-0011), or none. */
    readonly aimDropped: EditDiscardReason | undefined;
    /** What typing begun now is aimed at: the Selections dropped so far, and the last that no paint has shown yet. */
    aimNow(): TypingAim;
    /** Text typed whole opens Overwrite on the Focus, aimed at what was painted as it began: a Selection dropped since,
     * or dropped before it and not yet painted then, throws the text away (ADR-0142). */
    typeAimed(text: string, aim: TypingAim | undefined): void;
    /** Where the first key places the Focus while nothing is selected (ADR-0012): the first cell in view, or none. */
    firstVisibleCell(): CellPosition | undefined;
    /** The first column on screen, which the Focus lands in when a Row Heading is pressed, so the Viewport does not
     * move for it (KB-9). */
    readonly firstVisibleColumn: number;
    /** The row the Focus lands on when a Column Heading is pressed: the first on screen, so the Viewport does not move
     * (KB-9). */
    readonly firstVisibleRow: number;
    /** Takes a gesture's Selection; whether it changed anything. */
    apply(next: Selection): boolean;
    /** One cell selected and brought into view, where the rows it was found among have just been taken in. */
    focusAt(target: CellPosition): void;
    /** Scrolls the model to these offsets, the slice resolved there, for the next pass to write with the rows it
     * paints. Whether it moved. */
    stepScroll(topPx: number, leftPx: number): boolean;
    /** Cells brought into view, and the page that follows them (ADR-0012, ADR-0204). */
    readonly reveals: Reveals<Row>;

    // What the grid says and shows.

    /** The words for a label: the Consumer's where it has some, the grid's own otherwise (ADR-0036). */
    labelOf(id: string): string;
    /** A sentence said in the live region: a refusal's, or a held edit's (A11Y-15, A11Y-16). */
    sayRefusal(words: string): void;
    /** Refuses a copy or a write by name: said in the live region, and told to the Consumer (ADR-0005, ADR-0203).
     * `column` is the column its words name, and with `row` the cell (ADR-0520). */
    refuse(refusal: WordedRefusal, column?: number, row?: number): void;
    /** Any other sentence said in the live region. */
    say(sentence: string): void;
    /** What is said at a cell in a tooltip of its own (ADR-0034, ADR-0583). */
    readonly message: CellMessage<Row>;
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
    /** The values summed may have moved: the next pass clears the Selection Summary and asks again (ADR-0130). */
    askSummaryAgain(): void;
    /** What follows an edit's text typed, or given back by its history: pointing ends, and the References and the
     * completion are asked again (ADR-0051, ADR-0057). */
    afterTyping(edit: OpenEdit<Row>): void;
    /** Text was typed in the cell, and the bar shows it as well (ADR-0051). `event` is the field's input, none where
     * the core typed the text itself, as it does what the Keyboard Field carried. */
    readonly editorTyped: (event?: Event) => void;
    /** The caret moved in a field the open edit is typed in: its history's run ends, and Point and the completion act
     * where it stands (ADR-0051). */
    readonly caretMoved: (event: Event) => void;
    /** The References are asked again of the edit's text as it now stands, where it changed (ADR-0057). */
    askReferences(): void;
    /** Shows or hides the coloured text over the surface the edit is typed in, as its text now stands (ADR-0057). */
    gateReferenceTexts(): void;
    /** Hands the edit's text and caret to the Consumer for its list and its hint (ADR-0051). */
    requestCompletion(edit: OpenEdit<Row>, listed?: boolean, caret?: number): void;
    /** Takes the list and the hint down, and any answer still on its way with them. */
    closeCompletion(): void;
    /** Holds the editor open (ADR-0034, ADR-0142): the typing and the keyboard stay in it, and the Consumer's sentence,
     * where there is one, is shown at it and said. */
    holdEdit(edit: OpenEdit<Row>, message: string | undefined): void;
    /** What stands over the grid, one at a time: a menu, the find panel, a frame (ADR-0040). */
    readonly popovers: Popovers<Row>;
    /** A column's menu: its commands and its filter (ADR-0010, ADR-0044). */
    readonly columnMenu: ColumnMenu<Row>;
    /** The find panel has gone from where it stood. */
    findPanelGone(): void;
    /** Opens the Context Menu on a cell, at a place in the Viewport's readable box (ADR-0036). */
    openContextMenu(cell: CellPosition, leftPx: number, topPx: number, client?: ClientPoint): void;
    /** Opens the Column Panel (ADR-0856): an open edit is committed first, and the panel does not open where it could
     * not be. */
    openColumnPanel(): boolean;
    /** A control in a Chrome slot takes the keyboard (ADR-0390): `owed` where the grid owes it a focus, which it then
     * has wherever the keyboard stands. */
    takeChromeFocus(control: HTMLElement, preventScroll: boolean, owed: boolean): void;
    /** Whether a Framework Adapter still owes the page a slot's contents, drawn a round trip away (ADR-0410 section 5). */
    readonly slotsOwed: boolean;
    /** Answers once every slot's contents stand, or the grid goes. */
    slotsDrawn(): Promise<void>;

    // The Input Order (ADR-0240): what waits behind an answer that is out, and in what turn.

    /** An input was answered (ADR-0220). */
    readonly answer: () => void;
    /** The same for a Chrome slot's contents, which may call back twice for one input: it is counted once. */
    readonly answerInput: () => void;
    /** Shows or takes away the Settled Mark (ADR-0220). */
    showSettled(settled: boolean): void;
    /** Something the grid was not settled without has ended: whether it is settled now is looked at. */
    lookSettled(): void;
    /** Takes `step` behind the inputs held so far, where an answer is out; false where none is, and the caller takes it
     * now (ADR-0240 section 3). */
    stepInTurn(step: () => void): boolean;
    /** The step to the next Error from the Focus, or to the one before it, F8's (ADR-0381 section 3). */
    stepToError(backward: boolean): void;
    /** A step's answer is out (ADR-0451): the inputs made meanwhile wait until it has landed, and an Escape cancels it. */
    pendStep(landed: PromiseLike<void>, stepping: AbortController, cancelled: () => void): void;
    /** A commit's answer is out (ADR-0380 section 3): the inputs made meanwhile wait for it. `answered` takes it, against
     * the rows as they stand then, and says whether the commit landed; its gesture is then taken again where `retake`
     * allows. `failed` takes back what an answer that failed leaves. */
    pend<T>(answer: PromiseLike<T>, pending: PendingDetails<Row>, retake: boolean, answered: (value: T) => boolean, failed?: () => void): void;
    /** Whether an answer is out that a commit waits for (ADR-0380 section 3). */
    readonly answerOut: boolean;
    /** Whether what is pending is painted and said as under way: a paste or a fill the Consumer still writes. */
    readonly pendingUnderWay: boolean;
    /** Runs what a held turn asks, the turn being what an answer it has to wait for takes again. */
    retakenAs<Answer>(turn: HeldInput, run: () => Answer): Answer;
    /** Whether the answer out takes this turn again once it lands. */
    pendingOn(turn: HeldInput): boolean;
    /** Runs work that no input of the grid's made in its place in the Input Order (ADR-0240 section 6). */
    inOrder(handling: (turn: GridTurn) => void | PromiseLike<void>): Promise<void>;
    /** Runs work of the grid's own in its place in the Input Order: at once where nothing is pending, else after the
     * inputs held so far. */
    placeWork(work: () => void | PromiseLike<void>): void;
    /** Commits the open edit (ADR-0007). True once no edit stands; `retake` is false where no gesture of the user's is
     * to be taken again as the commit lands. */
    commitEdit(retake?: boolean, judged?: { readonly verdict: EditVerdict; readonly controller: AbortController }): boolean;
    /** Commits an open edit before a click on a row's button or checkbox, as any click away does. False where a Reject,
     * a refusal or an answer still out holds the edit: the click then means nothing more, or waits for that answer. */
    answerRowCommand(): boolean;
    /** A commit the user cancelled while its answer was out (ADR-0380 section 3): the editor stays, and the cancel is
     * said and raised. */
    commitCancelled(edit: OpenEdit<Row>, column: string): void;

    // What a write goes through, whichever gesture makes it.

    /** The text a cell paints, which a write is told it saw and replaced (ADR-0142). */
    paintedTextAt(at: CellPosition): string;
    /** The whole text of a cell painted cut or as `####`, or of a header whose label is cut, by the widths the grid
     * decides both from: none where nothing is cut (ADR-0016, ADR-0859). */
    cutText(target: CellPosition | { readonly header: number }): string | undefined;
    /** The text an edit of a cell opens on: the Consumer's where it declares one, as a Sheet's Entry (ADR-0051). */
    openingTextAt(at: CellPosition): string;
    /** What reading an entry needs of the grid, among `choices` where its column declares some (ADR-0850). */
    entryContext(choices: readonly string[] | undefined): EntryContext;
    /** A column's verdict on `text` for `row` (ADR-0034), or none yet: answered with a promise, the commit is pending, and
     * `again` takes it up with the verdict once it comes (ADR-0380). */
    verdictOf(column: ResolvedColumn<Row>, row: Row, text: string, controller: AbortController,
        pending: Pick<PendingCommit<Row>, 'edit' | 'cancelled'>, retake: boolean, again: (verdict: EditVerdict) => boolean): EditVerdict | undefined;
    /** The Selection a write key is aimed at, judged on the newest rows the source holds, or none once the key is
     * answered. */
    writeTarget(): Selection | undefined;
    /** Whether a write heard by `heard` may land in a column (ADR-0035). */
    columnTakes(column: number, heard: unknown): boolean;
    /** Whether somebody hears a write of this kind, and some column takes one. */
    hasTaker(heard: ((intent: never) => unknown) | undefined): boolean;
    /** The Context Menu's Paste (ADR-0700 section 5). */
    pasteCommand(): Promise<void>;
    /** The copies made from the grid (ADR-0005), and the one outlined (ADR-0170). */
    readonly copies: Copies<Row>;
    /** Delete's clear, for a phone that has no key for it (ADR-0700 section 14). */
    clearSelected(): void;
    /** Asks for as many rows as the Selection covers, above it or below. */
    insertRows(side: 'above' | 'below'): void;
    /** Asks for the rows the Selection covers to go. */
    deleteRows(): void;
    /** The cells a write would land on, asked of their rows (ADR-0520): `then` raises it, and does not run for a write
     * refused here. */
    askTargetRows(targets: readonly SelectionRange[], edit: OpenEdit<Row> | undefined, then: () => void, cancelled?: () => void): void;
    /** Gives up a fill whose rows are still asked for, and says so: a write raised after it stands (the spine's sixth
     * rule). */
    supersedeFill(): void;
    /** Notes a write of the user's own before the Consumer hears it, so the change it brings counts as seen (ADR-0142, D1). */
    noteUserWrite(targets: readonly SelectionRange[]): UserWrite;
    /** The Consumer has answered such a write: one `refused`, or whose handler threw, is taken back. */
    userWriteAnswered(write: UserWrite, refused: boolean): void;
    /** A write of the user's own is followed no further, and an editor that awaited it awaits it no more: where the
     * write settled, it reads its cell again. */
    awaitNoMore(write: UserWrite, settled: boolean): void;
    /** Hears a Consumer's handler: `answered` ends the time to refuse in at once, told whether the handler threw. Where the
     * handler answers with a promise that is handed back, and the caller ends it once it settles (ADR-0380 section 2). */
    heardNow(hear: () => unknown, answered: (failed: boolean) => void): PromiseLike<unknown> | undefined;
    /** Ends the time to refuse an intent in: what the source gathered while the Consumer wrote is put out (D5), and the
     * user's write is taken back where it was refused, cancelled or its handler failed. */
    intentAnswered(intent: { seal(): void; readonly refused: boolean }, written: UserWrite, failed: boolean): void;
    /** Everything `write` writes is one step of the history, where the source has a way to say so (ADR-0790). */
    asOneStep<T>(write: () => T): T;
    /** Raises a paste's or a fill's intent, which `hear` hands to the Consumer: a write of the user's own over
     * `targets`. `landed` runs once the Consumer has answered, now or later, refused or not. */
    raiseWrite(intent: GridPasteIntent | GridFillIntent, controller: AbortController, targets: readonly SelectionRange[], hear: () => unknown, landed: () => void): void;
    /** Pointed at from outside (ADR-0058). */
    readonly pointed: OutsidePointing<Row>;
    /** The content a Consumer's templates mount in cells (ADR-0020). */
    readonly templateCells: TemplateCells<Row>;
}
