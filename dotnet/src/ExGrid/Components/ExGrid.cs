using System.Buffers;
using System.Globalization;
using System.Text;
using System.Text.Json;
using ExGrid.Cells;
using ExGrid.Chrome;
using ExGrid.Clipboard;
using ExGrid.Columns;
using ExGrid.Components;
using ExGrid.Rows;
using ExGrid.Selection;
using ExGrid.Undo;
using ScriptFunction = global::ExGrid.Data.ScriptFunction;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Rendering;
using Microsoft.Extensions.Logging;
using Microsoft.JSInterop;

namespace ExGrid.Components;

/// <summary>
/// An Excel-like grid for Blazor, drawn by the Script Core (ADR-0350 section 7, ADR-0370 section 1): Blazor's
/// Framework Adapter over <c>@ex-grid/core</c>. The component renders one element, the grid's instance root,
/// mounts the Script Core on it, hands it its parameters as options and its source's Window as data, and raises
/// the grid's events as <see cref="EventCallback"/>s. It holds no state of the grid's, draws nothing inside the
/// root and decides nothing: keys, selection, copy and paste, the editor, the overflow decision and Auto width are
/// the Script Core's, in the browser, on both hosting models. The rows, their order and what an intent does to them
/// stay the Consumer's, in .NET, behind an <see cref="IGridSource{TRow}"/>.
/// </summary>
/// <remarks>
/// Find is the source's: Ctrl+F asks
/// <see cref="IGridSource{TRow}.FindAsync"/> where the source <see cref="IGridSource{TRow}.CanFind"/>, and is refused as
/// a Find with nothing to answer it where it does not; Replace All is <see cref="OnReplace"/>'s. The Selection Summary is
/// the source's <see cref="IGridSource{TRow}.SummarizeAsync"/> where it <see cref="IGridSource{TRow}.CanSummarize"/>, or
/// <see cref="OnSummarize"/>'s.
/// </remarks>
/// <typeparam name="TRow">The Consumer's row type.</typeparam>
public sealed partial class ExGrid<TRow> : ComponentBase, IAsyncDisposable
    where TRow : class
{
    /// <summary>The script's address under the application's base: the package's minified Script Core and bridge.</summary>
    private const string ScriptPath = "_content/ExGrid/ex-grid-core.min.js";

    [Inject] private IJSRuntime JS { get; set; } = default!;
    [Inject] private ILoggerFactory LoggerFactory { get; set; } = default!;
    private ILogger Logger => _logger ??= LoggerFactory.CreateLogger("ExGrid.Components.ExGrid");
    private ILogger? _logger;

    /// <summary>Where the rows come from (ADR-0001): the grid neither holds nor executes, and tells the source the
    /// columns, the Sort and the Filter. Exactly one of this and <see cref="Rows"/>.</summary>
    [Parameter] public IGridSource<TRow>? Source { get; set; }

    /// <summary>Rows held in memory, sorted and filtered by <see cref="GridSource.From{TRow}(IReadOnlyList{TRow})"/>,
    /// the reference semantics (ADR-0001). A new list is a new source. Exactly one of this and <see cref="Source"/>.</summary>
    [Parameter] public IReadOnlyList<TRow>? Rows { get; set; }

    /// <summary>The columns, in display order. A new list holding the same columns is the same columns (ADR-0003).</summary>
    [Parameter, EditorRequired] public IReadOnlyList<GridColumn<TRow>> Columns { get; set; } = [];

    /// <summary>The density preset the Grid Metrics resolve from (ADR-0028); the core's Compact unless set.</summary>
    [Parameter] public GridDensity? Density { get; set; }

    /// <summary>A row's height in CSS pixels, through which every geometry is computed (ADR-0013); the density's unless set.</summary>
    [Parameter] public double? RowHeight { get; set; }

    /// <summary>The header band's height in CSS pixels; the density's unless set.</summary>
    [Parameter] public double? HeaderHeight { get; set; }

    /// <summary>The Viewport's height: pixels, <see cref="ViewportSize.Stretch"/> to fill the parent (ADR-0028), or
    /// <see cref="ViewportSize.Rows"/> to be as tall as the rows (ADR-1021); the core's unless set.</summary>
    [Parameter] public ViewportSize? ViewportHeight { get; set; }

    /// <summary>The Viewport's width: pixels, or <see cref="ViewportSize.Stretch"/>; the core's unless set.</summary>
    [Parameter] public ViewportSize? ViewportWidth { get; set; }

    /// <summary>How many leading columns stay in place while the rest scroll (ADR-0007).</summary>
    [Parameter] public int PinnedColumnCount { get; set; }

    /// <summary>How many of the last columns stay at the right edge while the rest scroll (ADR-0857); none unless set. In a
    /// Viewport too narrow to leave the scrolling columns 40 pixels between the two pinned blocks, neither is held until it
    /// widens. A <c>GridViewState</c> does not carry it: keep it beside one.</summary>
    [Parameter] public int PinnedTrailingColumnCount { get; set; }

    /// <summary>How many of the result's first rows stay under the header while the rest scroll (ADR-0600): rows of
    /// the result, which a press, a drag, a copy and the keys reach as any other. The source must hand them wherever
    /// its Window stands (<see cref="IPinnedRowsSource{TRow}"/>), or they are refused by name, and so are they under a
    /// pager. Where the Viewport has less than a row of room between the bands, the rows scroll with the others
    /// until it has (ADR-0600, section 5).</summary>
    [Parameter] public int PinnedRowCount { get; set; }

    /// <summary>How many of the result's last rows stay at the Viewport's bottom edge while the rest scroll (ADR-0600):
    /// a totals row a source puts after the result, say
    /// (<see cref="GridSource.From{TRow}(IReadOnlyList{TRow}, Func{IReadOnlyList{TRow}, IReadOnlyList{TRow}})"/>). Held
    /// as <see cref="PinnedRowCount"/> is.</summary>
    [Parameter] public int PinnedTrailingRowCount { get; set; }

    /// <summary>Whether only the columns in view are drawn (ADR-0004); on unless set off.</summary>
    [Parameter] public bool VirtualiseColumns { get; set; } = true;

    /// <summary>Whether every other row is striped (UX-15).</summary>
    [Parameter] public bool StripeRows { get; set; }

    /// <summary>Whether the Focus's row is tinted (ADR-0029).</summary>
    [Parameter] public bool HighlightFocusRow { get; set; }

    /// <summary>Whether the Focus's column is tinted down its cells, beneath the Selection (ADR-0008, 2026-11-03). With
    /// <see cref="HighlightFocusRow"/> as well the two bands cross as Excel's Focus Cell does.</summary>
    [Parameter] public bool HighlightFocusColumn { get; set; }

    /// <summary>Whether the row under the pointer is tinted (ADR-0029).</summary>
    [Parameter] public bool HighlightHoverRow { get; set; }

    /// <summary>The widths the grid charges each glyph (ADR-0016), beating a Wrapper's and the Density's: a Consumer
    /// that sets the font the cells are drawn in hands that font's widths, so <c>####</c> and an Auto width are judged
    /// by the face on screen. The Density's unless set.</summary>
    [Parameter] public CellTextMetrics? CellMetrics { get; set; }

    /// <summary>The font the cells paint in, any size and any family (ADR-0630): a part given beats the Wrapper's, which
    /// beats the Density's size and the stylesheet's family. The grid has the browser measure the font's glyphs once per
    /// size, family and page, and judges <c>####</c> by what it paints. The size is held to the row and the header, and
    /// refused where its line does not fit. <see cref="CellMetrics"/> still beat the measured widths. None unless set.</summary>
    [Parameter] public GridFont? Font { get; set; }

    /// <summary>Hears that a face of <see cref="Font"/>'s family failed to load (ADR-0630 section 4): the grid stays on
    /// the face the browser paints instead, measured.</summary>
    [Parameter] public EventCallback<GridFontProblem> OnFontProblem { get; set; }

    /// <summary>What a Wrapper hands down (ADR-0030): the widths of the font its Theme sets, and the Density, hover band
    /// and Row Stripes its words map onto. Read only where the corresponding parameter was not written: an explicit
    /// parameter still wins, per value (ADR-0028).</summary>
    [CascadingParameter] public GridPresentationDefaults? Presentation { get; set; }

    /// <summary>Whether the ▾ column menu of every header is hidden (ADR-0044); for one column's alone,
    /// <see cref="GridColumn{TRow}.HideColumnMenu"/> (ADR-1030). The ▾ is also where a header marks a filtered
    /// column. Without it a <see cref="GridHeaderDisplay.Compact"/> header keeps its box as a mark
    /// (ADR-0500), and a header that has no box takes one for the funnel while its column is filtered, a mark with
    /// nothing to press: an Auto column its header decides is that much wider while the Filter names it, and a
    /// width that was set stands (ADR-0502).</summary>
    [Parameter] public bool HideColumnMenu { get; set; }

    /// <summary>How every header lays out what stands beside its label (ADR-0500):
    /// <see cref="GridHeaderDisplay.Standard"/> unless set, which is the layout an untouched grid always had. Under
    /// either, the ▾ of a filtered column is painted as a funnel (ADR-0501).
    /// <see cref="GridHeaderDisplay.Compact"/> puts the ▾ and the marks of the column's Sort and filter in one Header
    /// Box inside the cell's right padding, so a header needs less width. It moves no meaning, and is chosen apart
    /// from <see cref="Density"/>, <see cref="RowHeight"/> and <see cref="HeaderHeight"/>. Changing it on a grid in use
    /// keeps the rows, the Sort, the Filter, the Selection, an open edit and every declared width. A column whose
    /// width is Auto keeps what its values taught it and takes its header's new need in place of the old one
    /// (ADR-0016): one its header decided follows the display, one its values decided does not move.</summary>
    [Parameter] public GridHeaderDisplay HeaderDisplay { get; set; }

    /// <summary>Whether the menus leave out Copy with headers, and Ctrl+Shift+C is left to the page (ADR-0036,
    /// ADR-0005).</summary>
    [Parameter] public bool HideCopyWithHeaders { get; set; }

    /// <summary>The grid's accessible name, in the Consumer's words (ADR-0620): its root's <c>aria-label</c>, and its
    /// Keyboard Field's on a grid that edits, so a reader that tabs in hears which grid it is in. Unless set, the
    /// words <see cref="CommandLabel"/> answers for <see cref="GridLabelIds.Grid"/>, else "Grid". A blank name is
    /// refused.</summary>
    [Parameter] public string? AriaLabel { get; set; }

    /// <summary>Whether a click on a header selects its column (ADR-0050).</summary>
    [Parameter] public bool HeaderClickSelects { get; set; }

    /// <summary>Whether a paste larger than the Selection may write past it (ADR-0014). Off: it is refused.</summary>
    [Parameter] public bool PasteMaySpill { get; set; }

    /// <summary>Whether Find matches the headers too (ADR-0333); on unless set off.</summary>
    [Parameter] public bool FindsHeaders { get; set; } = true;

    /// <summary>The most cells a copy writes, past which it is refused (ADR-0005); the core's unless set.</summary>
    [Parameter] public long? CopyCellCap { get; set; }

    /// <summary>The most a paste reads, in UTF-8 bytes, past which it is refused (ADR-0005); the core's unless set.</summary>
    [Parameter] public long? PasteByteCap { get; set; }

    /// <summary>The header's groups, over the columns they name (ADR-0032).</summary>
    [Parameter] public IReadOnlyList<HeaderGroup>? HeaderGroups { get; set; }

    /// <summary>Hears the Selection each time it changes.</summary>
    [Parameter] public EventCallback<GridSelection> SelectionChanged { get; set; }

    /// <summary>
    /// Hears a Cell Editor's commit (ADR-0034): the Consumer writes the value, and the row it then shows is what the
    /// cell paints. Without it the grid edits nothing. The commit is pending until the handler completes (ADR-0380
    /// section 5): the editor stands with the text, and every input made meanwhile waits for it. A handler that calls
    /// <see cref="GridEditIntent{TRow}.Refuse"/> before it completes holds the editor open with its message, as a
    /// Reject does; the intent's <see cref="GridEditIntent{TRow}.CancellationToken"/> is cancelled when the user
    /// cancels the commit with Escape.
    /// </summary>
    [Parameter] public EventCallback<GridEditIntent<TRow>> OnEdit { get; set; }

    /// <summary>Hears a paste or a fill the grid planned (ADR-0014): the Consumer writes it. Without it the grid
    /// pastes nothing. As with <see cref="OnEdit"/>, the paste is pending until the handler completes, and one that
    /// calls <see cref="GridPasteIntent.Refuse"/> before then leaves the Selection where it was (ADR-0050 item 3).</summary>
    [Parameter] public EventCallback<GridPasteIntent> OnPaste { get; set; }

    /// <summary>
    /// Whether the fill handle is painted on a single-range Selection while no edit is open (ADR-0050, item 5): at its
    /// bottom-right, at the top-right of whole columns and at the bottom-left of whole rows. Dragged along one axis and released, it raises one <see cref="OnFill"/> intent; a target over
    /// a column that is not Editable is refused first, through <see cref="OnRefused"/>. Off unless set.
    /// </summary>
    [Parameter] public bool ShowFillHandle { get; set; }

    /// <summary>
    /// Whether the Formula Bar stands above the header (ADR-0051): the Name Box and the Focus cell's text, which edits
    /// the cell as its editor does. A Chrome draws its fields where it names <see cref="ScriptSlots.FormulaBarText"/>
    /// and <see cref="ScriptSlots.NameBox"/> (ADR-0410). Off unless set. The Name Box names no cell here yet: the
    /// Script Core asks a label of the Consumer's in the browser, which a .NET delegate cannot answer without a round
    /// trip per move, so it stays empty until the Consumer types in it.
    /// </summary>
    [Parameter] public bool ShowFormulaBar { get; set; }

    /// <summary>Shows the Group Panel (ADR-0862): a band above the header that holds the columns in <see cref="GroupedBy"/>, to
    /// drop headers on. Its height is the header row's and comes off the Viewport's. Off unless set; the column menu carries
    /// the grouping's commands either way.</summary>
    [Parameter] public bool ShowGroupPanel { get; set; }

    /// <summary>The names of the columns the rows are grouped by, outermost first, as your source groups them: none for an
    /// empty list. The grid groups nothing by it (ADR-0001). A name the grid has no column of is shown as it is. Given
    /// together with <see cref="OnGroupedByChanged"/>.</summary>
    [Parameter] public IReadOnlyList<string>? GroupedBy { get; set; }

    /// <summary>Hears the columns the user asked to group by, outermost first (ADR-0862): group your source by them
    /// (<see cref="Rows.RowGroups{TRow}.SetBy"/>) and set <see cref="GroupedBy"/> to them.</summary>
    [Parameter] public EventCallback<IReadOnlyList<string>> OnGroupedByChanged { get; set; }

    /// <summary>
    /// Shows the Search Box (ADR-0852): a band above the header with one field, whose words the rows are narrowed to.
    /// A row stays while every word is in some column the grid shows, as that column is displayed, and it meets the
    /// columns' own conditions; the source is handed them as one <see cref="GridFilter"/>, its
    /// <see cref="GridFilter.Search"/>. Its height is the header row's and comes off <see cref="ViewportHeight"/>.
    /// Off unless given; <see cref="SearchAsync"/> searches either way, for a box of your own.
    /// </summary>
    [Parameter] public bool ShowSearchBox { get; set; }

    /// <summary>
    /// Shows the Filter Row (ADR-0853): a field under each header, whose text is the column's condition. A bare text is
    /// looked for inside a text column and is the value of any other; <c>=</c>, <c>&lt;&gt;</c>, <c>&gt;</c>, <c>&gt;=</c>,
    /// <c>&lt;</c> and <c>&lt;=</c> compare. Its height is the header row's and comes off <see cref="ViewportHeight"/>.
    /// Off unless given, and with <see cref="HideHeader"/> there is none.
    /// </summary>
    [Parameter] public bool ShowFilterRow { get; set; }

    /// <summary>Shows nothing where the pointer rests on a cell or a header that is cut (ADR-0859): its whole text is shown
    /// there unless set, below it, and <see cref="CellMessageOf"/>'s sentence stands in its place where it has one.</summary>
    [Parameter] public bool HideFullText { get; set; }

    /// <summary>Says that there is nothing to show where the grid has no rows, and offers to clear a filter that left none
    /// (ADR-0859). Off unless set, because a grid handed no rows cannot tell whether they are still on their way: say so with
    /// <see cref="IGridSource{TRow}.IsLoading"/>, as a source that fetches does, and nothing is said until they are there.</summary>
    [Parameter] public bool ShowEmptyMessage { get; set; }

    /// <summary>
    /// Shows the Filter Builder (ADR-0855): a band above the header that says the conditions across columns, and whose
    /// button opens a panel to put them together with And, Or and groups. The source is handed them as its
    /// <see cref="GridFilter"/>'s <see cref="GridFilter.Where"/>. Its height is the header row's and comes off
    /// <see cref="ViewportHeight"/>; beside the Search Box the two share one band. Off unless given.
    /// </summary>
    [Parameter] public bool ShowFilterBuilder { get; set; }

    /// <summary>
    /// Every column the user can show, those shown now and those hidden (ADR-0856): the column menu then offers
    /// <em>Columns…</em>, which opens the Column Panel, where the user shows, hides and orders them in one place. Each of
    /// <see cref="Columns"/> is one of them. Set together with <see cref="OnColumnsChosen"/>.
    /// </summary>
    [Parameter] public IReadOnlyList<ColumnChoice>? ColumnChoices { get; set; }

    /// <summary>
    /// Hears Enter in the Name Box (ADR-0051): the text the user typed there. The Consumer resolves it to a position,
    /// the grid reads no address, and places the Selection and the Focus with <see cref="PlaceSelectionAsync(SelectionRange, CellPosition, int)"/>
    /// (ADR-0050, item 4). The keyboard is the grid's again as Enter is typed.
    /// </summary>
    [Parameter] public EventCallback<string> OnNameBoxEntered { get; set; }

    /// <summary>
    /// Hears a fill-handle drag, released (ADR-0050, item 5): the source, the target beside it and the direction. The
    /// Consumer writes the fill, and the rows it then shows are what the cells paint. As with <see cref="OnPaste"/>, the
    /// fill is pending until the handler completes (ADR-0380): one that calls <see cref="GridFillIntent.Refuse"/> before
    /// then leaves the Selection on the source, and otherwise it becomes the source and the target together.
    /// </summary>
    [Parameter] public EventCallback<GridFillIntent> OnFill { get; set; }

    /// <summary>Hears Delete over editable cells (ADR-0035): the Consumer clears them.</summary>
    [Parameter] public EventCallback<GridClearIntent> OnClear { get; set; }

    /// <summary>
    /// Hears the user ask for new rows (ADR-0858): Ctrl+Shift+Plus, and <i>Insert rows above</i> and <i>Insert rows
    /// below</i> on the Context Menu, which are there only while this is set. The Consumer makes the rows, puts them in its
    /// data and says so with <see cref="GridInsertRowsIntent{TRow}.Added"/>, and the grid goes to the first of them. The
    /// inputs made until the handler completes wait, so what is typed next goes into the new row.
    /// </summary>
    [Parameter] public EventCallback<GridInsertRowsIntent<TRow>> OnInsertRows { get; set; }

    /// <summary>
    /// Hears the user ask for the selected rows to go (ADR-0858): Ctrl+Minus, and <i>Delete rows</i> on the Context Menu,
    /// which is there only while this is set. The grid asks nobody whether it is meant; a Consumer that wants the user
    /// asked asks before it writes. It says so with <see cref="GridDeleteRowsIntent.Deleted"/>, and the Focus goes to the
    /// row that took the first one's place.
    /// </summary>
    [Parameter] public EventCallback<GridDeleteRowsIntent> OnDeleteRows { get; set; }

    /// <summary>Hears Ctrl+Z (ADR-0012): undo is the Consumer's.</summary>
    [Parameter] public EventCallback OnUndo { get; set; }

    /// <summary>Hears Ctrl+Y (ADR-0012): redo is the Consumer's.</summary>
    [Parameter] public EventCallback OnRedo { get; set; }

    /// <summary>
    /// The history Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z ask (ADR-0790): the <see cref="GridUndoStack"/> the source records in, or
    /// a store's own. Given one, the grid takes those keys always, save in an open Cell Editor, where they undo the typing,
    /// and says when there is nothing to undo; runs the handler of each gesture that writes as one step of it; and holds the
    /// inputs made while an answer is out. The cells a step put back are selected and brought into view where the source is
    /// an <see cref="IRestoringSource{TRow}"/>, whoever asked for the step. Not given beside <see cref="OnUndo"/> or
    /// <see cref="OnRedo"/>, whose keys these are.
    /// </summary>
    [Parameter] public IGridHistory? History { get; set; }

    /// <summary>Hears every gesture the grid refused, by kind and reason (ADR-0005, ADR-0350 section 16).</summary>
    [Parameter] public EventCallback<GridRefusal<TRow>> OnRefused { get; set; }

    /// <summary>Hears a column's width set by a drag or by Size to fit (ADR-0016): the Consumer declares it.</summary>
    [Parameter] public EventCallback<ColumnWidthChange> OnColumnWidthChanged { get; set; }

    /// <summary>
    /// Hears a Computed Column the user added, changed or removed (ADR-0894). A column's menu offers a new one while this is
    /// heard, in a form of the grid's own, and changing or removing on one there is. The grid changes nothing: hold the
    /// definitions, apply the change with <see cref="ComputedColumns.After"/>, and hand back the columns
    /// <see cref="ComputedColumns.With{TRow}"/> makes.
    /// </summary>
    [Parameter] public EventCallback<ComputedColumnChange> OnComputedColumnChanged { get; set; }

    /// <summary>Hears a row's height set by the user (ADR-0871), once per gesture: a drag on its Row Heading's lower edge,
    /// applied on release and never live, a double click there, which asks for the height the row needs, and the Context
    /// Menu's Row height… and Fit row height. On a row wholly selected it acts on every whole row selected, as in Excel.
    /// The grid changes nothing: the Consumer keeps the height, and its source names it (ADR-0870). Without it no Row
    /// Heading has a grip and the Context Menu has neither command.</summary>
    [Parameter] public EventCallback<RowHeightChange> OnRowHeightChanged { get; set; }

    /// <summary>Hears the columns' order after a header drag (ADR-0032): the Consumer reorders them.</summary>
    [Parameter] public EventCallback<IReadOnlyList<string>> OnColumnOrderChanged { get; set; }

    /// <summary>Hears the columns chosen in the Column Panel, once, when it is accepted (ADR-0856): the Consumer sets
    /// <see cref="Columns"/> and <see cref="PinnedColumnCount"/> by them. Set together with <see cref="ColumnChoices"/>.</summary>
    [Parameter] public EventCallback<ColumnsChosen> OnColumnsChosen { get; set; }

    /// <summary>Hears Hide from the column menu: the Consumer leaves the column out.</summary>
    [Parameter] public EventCallback<string> OnColumnHidden { get; set; }

    /// <summary>Hears a Header Group's toggle (ADR-0400): a press on it, or Alt+Shift+Down or Up from a cell under
    /// the group. The Consumer answers by setting <see cref="Columns"/> and the group's new
    /// <see cref="HeaderGroup.Expanded"/>; the grid adds and removes no column. Required for any group declared
    /// expanded or collapsed.</summary>
    [Parameter] public EventCallback<HeaderGroupToggle> OnHeaderGroupToggled { get; set; }

    /// <summary>Hears Pin or Unpin from the column menu: the Consumer sets <see cref="PinnedColumnCount"/>.</summary>
    [Parameter] public EventCallback<int> OnPinnedCountChanged { get; set; }

    /// <summary>Hears how many of the last columns the column menu asks to pin at the right edge (ADR-0857): the Consumer sets
    /// <see cref="PinnedTrailingColumnCount"/>. The command is left out of the menu without it.</summary>
    [Parameter] public EventCallback<int> OnPinnedTrailingCountChanged { get; set; }

    /// <summary>Hears the Cell Editor open and close.</summary>
    [Parameter] public EventCallback<bool> OnEditingChanged { get; set; }

    /// <summary>Hears an open edit discarded, with the reason (ADR-0011, ADR-0035).</summary>
    [Parameter] public EventCallback<EditDiscardReason> OnEditDiscarded { get; set; }

    /// <summary>Hears that an edit was asked for and not opened because the cell's row answered no: a key, typed text
    /// or a double click on a cell whose column is Editable and asks the row (ADR-0650 section 7, ADR-0520). The grid
    /// opens nothing and says nothing; a Consumer that shows no reason for such a cell says it here.</summary>
    [Parameter] public EventCallback<CellPosition> OnEditNotOpened { get; set; }

    /// <summary>Hears a double click on a cell that does not edit.</summary>
    [Parameter] public EventCallback<CellPosition> OnCellDoubleClick { get; set; }

    /// <summary>Hears Escape with nothing left to dismiss (DC-62): the Consumer takes the keyboard elsewhere.</summary>
    [Parameter] public EventCallback OnLeave { get; set; }

    /// <summary>Hears a commit that wrote over a value the user had not seen (ADR-0142).</summary>
    [Parameter] public EventCallback<GridOverwriteNotice> OnOverwriteNotice { get; set; }

    /// <summary>Hears an Action Column's action pressed (ADR-0020): what it does is the Consumer's.</summary>
    [Parameter] public EventCallback<GridActionEventArgs<TRow>> OnAction { get; set; }

    /// <summary>
    /// Cell Metadata, asked for by (row, column) and answered as one of the five states the grid understands
    /// (ADR-0006): a Flag's <see cref="CellState.Error"/> paints through it
    /// (ADR-0034). It is asked for each cell of each row as the row crosses to the browser, so it stays a cheap
    /// lookup. Hold it in a field and hand over a new one when the metadata changes: the delegate's identity is the
    /// change signal, and the rows the browser shows are sent again with their states.
    /// </summary>
    [Parameter] public CellStateOf<TRow>? CellState { get; set; }

    /// <summary>A cell's message, asked for by (row, column) (ADR-0034):
    /// asked of .NET at the moment a popover would open, once the Focus or the pointer has settled on the cell,
    /// never while painting (ED-17), and the popover opens once it has answered. Null means nothing opens.
    /// The message is drawn as an error's where <see cref="CellState"/> answers <c>Error</c> for the cell, and as a
    /// plain description of it otherwise, so a message meant as an error needs its cell in that state.</summary>
    [Parameter] public Func<TRow, GridColumn<TRow>, string?>? CellMessageOf { get; set; }

    /// <summary>
    /// The step to the next and the previous error cell, F8 and Shift+F8 (ADR-0381 section 3), answered as a Find
    /// step is (ADR-0055): the grid knows only the cells it paints, so where the next error stands is the
    /// Consumer's, read in the order the grid shows. <see cref="Validation.GridRuleset{TRow}.FindError"/> answers it
    /// from the rows the Source holds in that order. It is asked in its turn among the grid's events, once what the
    /// browser asked under is still the source's: a step asked under another order or another source is not handed
    /// to it, and the grid says the rows moved. The token is cancelled when the user steps again before it answers.
    /// Unset, the grid offers no step and leaves F8 to the page. It takes a <see cref="Source"/>, whose order the
    /// Consumer can read, and refuses <see cref="Rows"/>, which the grid orders out of the Consumer's sight.
    /// </summary>
    [Parameter] public Func<Validation.GridErrorStepRequest, CancellationToken, Task<Finding.GridFindResult>>? OnFindError { get; set; }

    /// <summary>
    /// The Error Count (ADR-0381 section 3's note of 2026-11-01), shown in the status line: every cell that wears
    /// Error, and how many of them the error step cannot reach, in a row the Filter hides or a column that is hidden.
    /// The grid knows only the cells it paints, so the count is the Consumer's;
    /// <see cref="Validation.GridRuleset{TRow}.CountErrors"/> answers it from the rows the Source holds in the grid's
    /// order. It is asked again whenever what it counts may have moved: another <see cref="CellState"/> or
    /// <see cref="CellMessageOf"/> (a ruleset hands new ones after each Evaluate), another source, another order or
    /// other visible columns, and an answer to an earlier question is dropped. Pressing the count steps to the next
    /// error, as F8 does, so it is set only beside <see cref="OnFindError"/>, and, like it, takes a
    /// <see cref="Source"/>.
    /// </summary>
    [Parameter] public Func<Validation.GridErrorCountRequest, CancellationToken, Task<Validation.GridErrorCount>>? OnCountErrors { get; set; }

    /// <summary>
    /// Completion and the argument hint (ADR-0051): asked with the editor's text and caret as the user types or moves
    /// the caret, in the Cell Editor and the Formula Bar alike, in its turn among the grid's events. The grid shows the
    /// answer beneath the surface typed in, unless the text has changed since it was asked: an answer for older text is
    /// dropped, never shown. ↑ and ↓ choose, Tab accepts and Escape closes the list, all in the browser; what a
    /// candidate writes is the Consumer's, the grid knows no Formula. Null, or a null answer, shows nothing.
    /// </summary>
    [Parameter] public Func<string, int, ValueTask<EditorCompletion?>>? CompleteEditorText { get; set; }

    /// <summary>
    /// Whether, in this text with the caret here, a Reference can go at the caret (ADR-0051): the Consumer's own
    /// script (ADR-0431), since the browser asks it as it decides an
    /// arrow's key. The function is called with the editor's text and the caret, and answers true or false. While it
    /// answers true in Overwrite, an arrow points instead of committing, Home points at the row's first column, and a
    /// press on a cell points in any editing state. Needs <see cref="ReferenceText"/>. Null — the default — never points.
    ///
    /// <para>The four functions of Formula entry are set as the grid is made: their modules load before the grid is
    /// mounted, so no key is decided without them, and a function first given later is refused. A module that does
    /// not load, or an export that is not a function, stands in the grid's place, named; a function that throws, or
    /// answers what its option does not take, throws an error naming it where the browser asked.</para>
    /// </summary>
    [Parameter] public ScriptFunction? PointAt { get; set; }

    /// <summary>
    /// The Reference text for a pointed range, written at the caret while pointing (ADR-0051): the Consumer's
    /// own script (ADR-0431). The function is called with
    /// the range, <c>{ topRow, leftColumn, rowCount, columnCount }</c>, and answers its text, <c>A3</c> or
    /// <c>B7:C9</c> on a Sheet. Required with <see cref="PointAt"/>.
    /// </summary>
    [Parameter] public ScriptFunction? ReferenceText { get; set; }

    /// <summary>
    /// What F4 makes of the editor's text (ADR-0051): the Consumer's own
    /// script (ADR-0431). The function is called with the text and the selection's start and end in the
    /// surface typed in, and answers the whole new text and the selection in it,
    /// <c>{ text, selectionStart, selectionEnd }</c>, or null for nothing to change. Given, F4 is taken while an edit
    /// is open, and only then.
    /// </summary>
    [Parameter] public ScriptFunction? CycleReference { get; set; }

    /// <summary>
    /// The References in the editor's text (ADR-0057): the Consumer's own
    /// script (ADR-0431), since the browser asks it as each key changes the text. The function is called
    /// with the text, and answers a list of <c>{ start, length, range }</c>, naming cells on this grid, or
    /// <c>{ start, length, key }</c>, naming what the grid does not hold, or null for none. References naming the
    /// same cells, or carrying the same key, share a colour the grid hands out; each range is outlined.
    /// </summary>
    [Parameter] public ScriptFunction? ReferencesIn { get; set; }

    /// <summary>
    /// The text a Reference is rewritten to when its Reference Outline is dragged (ADR-0480): the Consumer's own
    /// script (ADR-0431), since the browser asks it as the drag reaches each cell. The function is called with the
    /// Reference's text as it stands in the editor and the range it is to name, <c>{ topRow, leftColumn, rowCount,
    /// columnCount }</c>, and answers the Reference naming that range written as the one given was: <c>$C$1</c> for
    /// <c>$A$1</c> moved two columns. Given with <see cref="ReferencesIn"/>, every outline carries grips while an edit
    /// is open: its edges move the Reference, and a square at each corner resizes it.
    /// </summary>
    [Parameter] public ScriptFunction? MoveReference { get; set; }

    /// <summary>
    /// Tells the Consumer the colour each key <see cref="ReferencesIn"/> answered was given (ADR-0057): each key once,
    /// in order of first appearance, whenever that set changes, and an empty list when the edit ends. The
    /// Consumer outlines what a key names wherever it shows it, through a grid's
    /// <see cref="OutlinedColumns"/>.
    /// </summary>
    [Parameter] public EventCallback<IReadOnlyList<ReferenceKeyColour>> OnReferenceKeyColoursChanged { get; set; }

    /// <summary>
    /// Columns to outline, each in a colour it was told (ADR-0057): a Reference
    /// Outline over the column's body, across all its rows, with or without an edit or a Selection. A column is named
    /// as <see cref="GridColumn{TRow}.Name"/> names it; a name the grid does not show is outlined nowhere, and a column
    /// listed twice is outlined twice, the later over the earlier. Null or empty — the default — outlines nothing.
    /// </summary>
    [Parameter] public IReadOnlyList<OutlinedColumn>? OutlinedColumns { get; set; }

    /// <summary>
    /// The Chrome that fills the Script Core's slots with Razor (ADR-0410): each slot its
    /// <see cref="IGridChrome.ScriptSlots"/> names is drawn by its view overload, rendered beside the grid's root
    /// and moved into the slot by the script, which wires its controls in the browser from the attributes of
    /// <see cref="ScriptSlotAttributes"/>. Every other part is the Script Core's own, and so is every part while
    /// this is null.
    /// </summary>
    [Parameter] public IGridChrome? Chrome { get; set; }

    /// <summary>
    /// The Consumer's own Context Menu commands, after the Script Core's (ADR-0036, ADR-0421): handed the row the menu
    /// opened on, the column, and the Selection as rectangles in the version they are written in. The menu is drawn in the browser, so it asks .NET as it opens and stands once .NET has
    /// answered; what the user types meanwhile is held and reaches it then. A command's <c>Invoke</c> runs in its
    /// turn among the grid's events, and every input made after the press is held until it completes, so a menu
    /// opened next is asked of what it left. The Script Core's own commands run in the browser, ahead of these.
    /// </summary>
    [Parameter] public Func<ContextMenuContext<TRow>, IEnumerable<GridCommand>>? ContextCommands { get; set; }

    /// <summary>What the Context Menu calls each command <see cref="ContextCommands"/> answers, by its id; null for
    /// the id itself. It words those commands only: the Script Core's own keep its words.</summary>
    [Parameter] public Func<string, string?>? ContextCommandLabel { get; set; }

    /// <summary>The source the grid reads its rows from: <see cref="Source"/>, or the one it made of
    /// <see cref="Rows"/>, which orders and filters them as the user asks. Null until the parameters are first set.
    /// A Consumer's command reads the rows a Selection covers from it, in the Row Sequence Version the Selection was
    /// taken in.</summary>
    public IGridSource<TRow>? RowSource => _source;

    /// <summary>
    /// The declaration a Pointing Scope made for this grid as it registered it (ADR-0058, ADR-0430), or null — the
    /// default — for a grid in no Scope. The grid joins the Scope in the page, where the Scope's Sheets drawn by the
    /// Script Core point at it: while one points, a press on its rows or its column headers is written into that
    /// Sheet's Formula, and the grid draws the Scope's dashes and column outlines. Each row is sent with what the
    /// Scope's function reads of it as the table's row.
    ///
    /// <para>Set as the grid is made, as a Scope's grids are registered once, as the page is made: another declaration
    /// later is refused.</para>
    /// </summary>
    [Parameter] public GridPointedAt<TRow>? PointedAt { get; set; }

    private ElementReference _root;
    // The commands the last Context Menu was answered with, by the number the browser asked it under (ADR-0421).
    private (long Number, IReadOnlyList<GridCommand> Commands)? _menu;
    // The slots the script mounted for the Chrome and for Template cells, by the number it gave each (ADR-0410
    // sections 1 and 6).
    private readonly RazorSlotHolders _slots = new(static (name, context) => name switch
    {
        TemplateCellSlot.Name => TemplateCellSlot.Of(context),
        PopoverSlot.Name => PopoverSlot.Of(context),
        RowPanelSlot.Name => RowPanelSlot.Of(context),
        _ => RazorSlot.ViewOf(name, context),
    });
    private IGridChrome? _renderedChrome;
    private IJSObjectReference? _module;
    private IJSObjectReference? _grid;
    private DotNetObjectReference<ScriptBridge<TRow>>? _bridge;
    private readonly ScriptRows<TRow> _rows = new();

    /// <summary>The browser's calls into .NET, made in the order the browser made them, one too large for a message of
    /// its own among them (ADR-0005, as amended 2026-10-20).</summary>
    internal HeldCalls Calls { get; } = new();
    private readonly Dictionary<long, CancellationTokenSource> _asked = [];
    // The rows a question was answered with that the browser has yet to ask for, by the question's id (ADR-0980).
    private readonly Dictionary<long, RowsOwed<TRow>> _rowsOwed = [];
    private readonly Queue<Heard> _heard = new();
    private readonly Dictionary<long, CancellationTokenSource> _answers = [];
    // The highest answer registered yet, and the answers cancelled before their call was taken in: a held call's
    // arguments are still crossing, and the cancel that followed it is heard on arrival (ADR-0240 section 12).
    private long _answersRegistered;
    private readonly HashSet<long> _cancelledAhead = [];
    // The last numbered input that reached the grid, or that the browser said it had sent (ADR-0240 section 11).
    private long _inputsReached;
    private CellStateOf<TRow>? _sentCellState;
    private Func<TRow, GridColumn<TRow>, string?>? _sentCellMessage;
    // Moves when the Consumer hands another judgement, so the browser asks a message it shows again (ADR-0034).
    private int _judgement;
    // The declarations sent lately, by their number: a verdict is the column's as the browser held it when the
    // user committed, whatever the Consumer has declared since (ADR-0380 section 3).
    private readonly Dictionary<int, IReadOnlyList<GridColumn<TRow>>> _declared = [];
    private const int DeclarationsKept = 8;

    private IGridSource<TRow>? _source;
    private InMemoryGridSource<TRow>? _ownSource;
    private IReadOnlyList<TRow>? _ownRows;
    private int _generation;
    // The last Sort or Filter the browser asked of the source numbered _generation, by the browser's count.
    private long _queryAsked;
    private IReadOnlyList<GridColumn<TRow>>? _toldColumns;
    // The columns the number _columnsVersion names, which the rows the browser holds were read by.
    private IReadOnlyList<GridColumn<TRow>>? _numberedColumns;

    /// <summary>The rows sent before the grid has asked for any: about five screens at the Compact density.</summary>
    private const int FirstRows = 256;

    /// <summary>The part of the source's Window the browser is sent: around the rows the grid last asked for, so a
    /// source that holds every row, as <see cref="GridSource.From{TRow}(IReadOnlyList{TRow})"/> does, crosses the
    /// rows in view and a few screens either side, never the whole result on every change (ADR-0004).</summary>
    private RowRange _shown = new(0, FirstRows);

    private int _columnsVersion;
    private string? _toldCulture;
    private readonly FormatNames _formats = new();

    private string? _sentOptions;
    private bool _sourceReplaced;
    private bool _columnsChanged;
    private bool _attached;
    private bool _attaching;
    private bool _refused;
    private bool _disposed;
    private bool _stateOwed;
    private bool _stateScheduled;
    private bool _hearing;
    private bool _renderOwed = true;
    private bool _hoverSupplied;
    private bool _stripesSupplied;
    // The declaration of a Pointing Scope this grid took as it was made, which it keeps (ADR-0430).
    private GridPointedInBrowser<TRow>? _pointedAt;
    private bool _parametersSet;
    // The Consumer's functions the grid was made with, whose modules the browser loaded before it mounted the grid, and
    // why it refused them, said in the grid's place (ADR-0431). They are taken as they stand when the browser is asked to
    // load them, so a parameter set that comes before the first render may still give or take one away.
    private readonly HashSet<ScriptFunction> _scripts = [];
    private bool _scriptsAsked;
    private string? _scriptRefusal;

    /// <inheritdoc />
    public override Task SetParametersAsync(ParameterView parameters)
    {
        // A Wrapper's hover band and Row Stripes stand where these were never written (ADR-0030).
        _hoverSupplied |= parameters.TryGetValue<bool>(nameof(HighlightHoverRow), out _);
        _stripesSupplied |= parameters.TryGetValue<bool>(nameof(StripeRows), out _);
        return base.SetParametersAsync(parameters);
    }

    /// <inheritdoc />
    protected override void OnParametersSet()
    {
        if (CellMetrics is { DigitWidthPx: <= 0 } empty)
            throw new ArgumentOutOfRangeException(nameof(CellMetrics), empty, "default(CellTextMetrics) is not valid; construct it with real metrics.");
        if ((Source is null) == (Rows is null))
            throw new InvalidOperationException("ExGrid takes its rows from exactly one of Source and Rows (ADR-0350 section 16).");
        if (OnFindError is not null && Rows is not null)
        {
            throw new InvalidOperationException("OnFindError answers in the order the grid shows, which a Consumer reads from its Source, and "
                + "the grid orders Rows out of its sight: give the grid a Source, GridSource.From(rows) for rows held in memory (ADR-0381).");
        }
        if (OnCountErrors is not null && OnFindError is null)
        {
            throw new InvalidOperationException("OnCountErrors is set beside OnFindError: the Error Count counts the cells the error step visits, and "
                + "pressing it is that step (ADR-0381).");
        }
        if (History is not null && (OnUndo.HasDelegate || OnRedo.HasDelegate))
        {
            throw new InvalidOperationException("A grid given History takes no OnUndo or OnRedo: Ctrl+Z and Ctrl+Y ask the history, and one key "
                + "has one owner (ADR-0790).");
        }
        ScriptColumns.Check(Columns);
        TakeScripts();
        TakePointedAt();
        // The Consumer's popover is drawn from the page's state, which this render of the page may have changed.
        RedrawPopover();
        RedrawRowPanels();
        if (!ReferenceEquals(Chrome, _renderedChrome))
        {
            // Another Chrome draws the slots standing, and the script wires what it drew.
            _renderedChrome = Chrome;
            _slots.Redrawn();
            _renderOwed |= _slots.Any;
        }
        if (!ReferenceEquals(CellState, _sentCellState))
        {
            // Another judgement: the rows the browser shows go again, with their states (ADR-0006).
            _sentCellState = CellState;
            _stateOwed = true;
            _judgement += 1;
        }
        if (!ReferenceEquals(CellMessageOf, _sentCellMessage))
        {
            _sentCellMessage = CellMessageOf;
            _judgement += 1;
        }

        IGridSource<TRow> source;
        if (Rows is { } rows)
        {
            if (_ownSource is null || !ReferenceEquals(rows, _ownRows))
            {
                _ownSource = GridSource.From(rows);
                _ownRows = rows;
            }
            source = _ownSource;
        }
        else
        {
            source = Source!;
            _ownSource = null;
            _ownRows = null;
        }

        if (!ReferenceEquals(source, _source))
        {
            // A bundled source belongs to one circuit (ADR-0018 section 5): attached before the swap, so a refusal
            // leaves the grid bound to what it had.
            if (source is IBindsToOneCircuit bindsTo)
                bindsTo.Binding.Attach(this, SynchronizationContext.Current);
            if (_source is not null)
            {
                _source.StateChanged -= OnSourceChanged;
                LetGoOfRowFit(_source);
                (_source as IBindsToOneCircuit)?.Binding.Detach(this);
                _sourceReplaced = true;
            }
            _source = source;
            _generation += 1;
            _queryAsked = 0;
            _toldColumns = null;
            source.StateChanged += OnSourceChanged;
            // What it already says a step put back is an earlier step's, and is not shown (ADR-0790 section 3).
            _restoredSent = (source as IRestoringSource<TRow>)?.Restored;
            // A Template cell standing is drawn again under the new source, as under new columns (ADR-0020).
            _renderOwed |= _slots.Any;
        }
        TakeSurface(source);
        // One copy of the list as handed, never the Consumer's list itself: the same list changed in place and handed
        // again is another, and before it is handed again nothing of it is drawn (FN-22).
        IReadOnlyList<GridColumn<TRow>> taken = [.. Columns];
        // The source sorts and filters by the columns' values, read in .NET (ADR-0001): a new source is told the columns
        // as it is taken, and every source each declaration after.
        if (!SameColumns(_toldColumns, Columns))
        {
            source.OnColumnsChanged([.. taken.Select(column => column.Info)]);
            _toldColumns = taken;
        }
        // The name a Script Core takes the culture by, which carries a Consumer's own conventions where it has some (ADR-0511).
        var culture = global::ExGrid.Data.HeldCultures.NameOf(CultureInfo.CurrentCulture);
        var sameColumns = SameColumns(_numberedColumns, Columns);
        if (!sameColumns || culture != _toldCulture)
        {
            // Another declaration, or another culture for the formats to write in, is another number, and the rows
            // the browser holds were read by the one before (ADR-0006). A new source reading the same columns is not:
            // a row the browser holds reads the same by them (ADR-0350 section 15's note of 2026-10-30).
            _columnsVersion += 1;
            _declared[_columnsVersion] = taken;
            _declared.Remove(_columnsVersion - DeclarationsKept);
            _columnsChanged = _toldCulture is not null;
            _toldCulture = culture;
            if (!sameColumns)
            {
                _numberedColumns = taken;
                // A Template cell standing is drawn by the fragment its column now declares: the core mounts it again
                // only for another row (ADR-0020).
                _renderOwed |= _slots.Any;
            }
        }
        TellRowFit(source);
    }

    // The Consumer's functions of Formula entry, taken as the grid is made: their modules load before the grid is
    // mounted, so no key is decided without them, and one first given later is refused (ADR-0431).
    private void TakeScripts()
    {
        if (PointAt is not null && ReferenceText is null)
        {
            throw new InvalidOperationException("PointAt needs ReferenceText: pointing writes the Consumer's Reference text for the pointed range, "
                + "and the grid has no names of its own for cells (ADR-0051).");
        }
        if (!_scriptsAsked)
            return;
        foreach (var script in Scripts())
        {
            if (!_scripts.Contains(script))
            {
                throw new NotSupportedException($"The script function {script} is given after the grid was made. Its module loads before the grid is "
                    + "mounted, so that no key is decided without it: set it as the grid is made (ADR-0431).");
            }
        }
    }

    private IEnumerable<ScriptFunction> Scripts()
    {
        if (PointAt is { } pointAt)
            yield return pointAt;
        if (ReferenceText is { } referenceText)
            yield return referenceText;
        if (CycleReference is { } cycleReference)
            yield return cycleReference;
        if (ReferencesIn is { } referencesIn)
            yield return referencesIn;
        if (MoveReference is { } moveReference)
            yield return moveReference;
        foreach (var script in PaintScripts())
            yield return script;
    }

    // A Scope's declaration, taken once, as the grid is made: the browser registers it in its Scope then, and every row
    // it is sent carries what the Scope reads of it (ADR-0430).
    private void TakePointedAt()
    {
        var given = PointedAt?.InBrowser;
        if (_parametersSet)
        {
            if (!ReferenceEquals(given, _pointedAt))
            {
                throw new NotSupportedException("PointedAt is set as the grid is made, as a Pointing Scope registers its grids once, as the page is made; "
                    + "another declaration later is not taken (ADR-0430).");
            }
            return;
        }
        _parametersSet = true;
        _pointedAt = given;
    }

    /// <inheritdoc />
    protected override async Task OnParametersSetAsync()
    {
        if (_attached)
            await SendUpdateAsync();
    }

    /// <inheritdoc />
    protected override bool ShouldRender() => _renderOwed;

    /// <inheritdoc />
    protected override void BuildRenderTree(RenderTreeBuilder builder)
    {
        _renderOwed = false;
        builder.OpenElement(0, "div");
        // The element the script mounts on says it is Busy until the script has attached, which lifts it: before then
        // there is nothing to press, and a page holding several reads which have come (A11Y-20's note of 2026-10-30).
        // Constant in this tree until a refusal, so no later render writes either back over the script's own.
        if (!_refused && _scriptRefusal is null)
        {
            builder.AddAttribute(12, "data-ex-mounting", "grid");
            builder.AddAttribute(13, "aria-busy", "true");
        }
        builder.AddElementReferenceCapture(1, element => _root = element);
        if (_refused)
        {
            // The core never attached: the root is Blazor's to say why, in the Consumer's words where it gives some
            // (ADR-0123).
            builder.OpenElement(2, "div");
            builder.AddAttribute(3, "role", "alert");
            builder.AddAttribute(4, "data-ex-notice", "script");
            builder.AddContent(5, CommandLabel?.Invoke(ReloadNoticeLabelIds.Script) ?? BuiltInCommandLabels.For(ReloadNoticeLabelIds.Script));
            builder.CloseElement();
        }
        else if (_scriptRefusal is { } refusal)
        {
            // The Consumer's script could not be had: no grid is made, and the root names the function (ADR-0431).
            builder.OpenElement(7, "div");
            builder.AddAttribute(8, "role", "alert");
            builder.AddAttribute(9, "data-ex-notice", "script-function");
            builder.AddContent(10, refusal);
            builder.CloseElement();
        }
        builder.CloseElement();
        _slots.Render(builder, 11, (name, view) => view switch
        {
            TemplateCellSlot cell => TemplateFragment(cell),
            PopoverSlot popover => PopoverFragment(popover),
            RowPanelSlot panel => RowPanelFragment(panel),
            _ => RazorSlot.Fragment(Chrome, name, view),
        });
    }

    /// <inheritdoc />
    protected override async Task OnAfterRenderAsync(bool firstRender)
    {
        if (!firstRender)
        {
            await ReportSlotsAsync();
            return;
        }
        // The script this build was made with, by an address that changes with its content (ADR-0123), and refused
        // when the browser holds another version's: nothing is attached, and the root says so.
        var address = "./" + PackageStylesheet.AddressOf(Assets, ScriptPath, ScriptCoreAsset.Version);
        IJSObjectReference? module = null;
        string? stamp;
        try
        {
            module = await JS.InvokeAsync<IJSObjectReference>("import", address);
            _module = module;
            stamp = await module.InvokeAsync<string?>("stamp");
        }
        catch (JSException)
        {
            // A module that does not load, or one older than the stamp, which has no `stamp` to call.
            stamp = null;
        }
        catch (JsonException)
        {
            // An answer that is not a string is no stamp of this family's.
            stamp = null;
        }
        if (_disposed)
        {
            // Disposed while the module loaded: what DisposeAsync could not yet see is let go here.
            await ReleaseAsync(null, module);
            return;
        }
        if (module is null || stamp != ScriptCoreAsset.Stamp)
        {
            _refused = true;
            _renderOwed = true;
            StateHasChanged();
            return;
        }
        // The functions given by now are the ones the grid is made with; one first given after is refused.
        _scripts.UnionWith(Scripts());
        _scriptsAsked = true;
        if (_scripts.Count > 0)
        {
            // The Consumer's functions, loaded before the grid is mounted, so no key is decided without them (ADR-0431).
            var refusal = await module.InvokeAsync<string?>("loadScripts", ScriptsJson());
            if (_disposed)
            {
                await ReleaseAsync(null, module);
                return;
            }
            if (refusal is not null)
            {
                _scriptRefusal = refusal;
                _renderOwed = true;
                StateHasChanged();
                return;
            }
        }
        // What the attach carries is what the browser holds once it returns: anything that changes while it is on
        // its way is owed again, and sent after it, in the order it changed.
        var options = OptionsJson();
        var attach = AttachJson(options);
        _sentOptions = options;
        _sourceReplaced = false;
        _columnsChanged = false;
        _stateOwed = false;
        var bridge = DotNetObjectReference.Create(new ScriptBridge<TRow>(this));
        _bridge = bridge;
        _attaching = true;
        IJSObjectReference grid;
        try
        {
            grid = await module.InvokeAsync<IJSObjectReference>("attach", _root, bridge, attach);
        }
        catch
        {
            // Never attached: a call held as it attached is never taken, and every call after it is let through.
            Calls.Stopped();
            throw;
        }
        finally
        {
            _attaching = false;
        }
        if (_disposed)
        {
            // Disposed while it attached: the browser's grid is stopped before the object it calls is let go.
            await ReleaseAsync(grid, module);
            bridge.Dispose();
            return;
        }
        _grid = grid;
        _attached = true;
        Calls.Attached(grid);
        // A slot the grid mounted as it attached may have been drawn already, before there was a grid to hand it to.
        await ReportSlotsAsync();
        await SendUpdateAsync();
    }

    /// <summary>Places the Selection as a click leaves it (ADR-0050 item 4), if the source still says
    /// <paramref name="rowSequenceVersion"/>: true once placed, and otherwise refused through <see cref="OnRefused"/>.
    /// Several ranges are placed with <see cref="PlaceSelectionAsync(IReadOnlyList{SelectionRange}, CellPosition, int)"/>.</summary>
    public async Task<bool> PlaceSelectionAsync(SelectionRange range, CellPosition focus, int rowSequenceVersion)
    {
        var grid = _grid ?? throw new InvalidOperationException("This ExGrid is not attached: a grid not drawn places nothing.");
        // The version is judged against the source's state the browser holds: a change the Consumer made just
        // before crosses first, whatever is still waiting to send it (the spine's sixth rule).
        await SendStateAsync();
        return await grid.InvokeAsync<bool>("placeSelection", ScriptJson.Range(range), ScriptJson.Cell(focus), rowSequenceVersion);
    }

    /// <summary>
    /// Places a Selection of several ranges (ADR-0050 item 4's note of 2026-11-12), if the source still says
    /// <paramref name="rowSequenceVersion"/>: rows that meet a condition and do not stand together, say. The
    /// ranges are placed as handed, in their order, as Ctrl+clicks would have left them. Ranges that overlap are
    /// neither joined nor refused, so the Selection read back is the one placed, and the grid joins no rows that
    /// stand together: hand them as one range. Where several ranges hold <paramref name="focus"/>, the one handed
    /// last holds the Focus.
    /// </summary>
    /// <param name="ranges">The ranges, in the order Enter and Tab walk them; at least one.</param>
    /// <param name="focus">The Focus, inside one of <paramref name="ranges"/>. The grid scrolls it into view.</param>
    /// <param name="rowSequenceVersion">The Row Sequence Version the positions were written in.</param>
    /// <returns>True once placed; false when refused through <see cref="OnRefused"/>, or held by an open edit.</returns>
    /// <exception cref="ArgumentNullException"><paramref name="ranges"/> is null.</exception>
    /// <exception cref="InvalidOperationException">The grid is not attached yet.</exception>
    /// <exception cref="Microsoft.JSInterop.JSException">The browser refused the place: no range, a range reaching
    /// outside the grid, or a Focus in none of the ranges. Nothing changed.</exception>
    public async Task<bool> PlaceSelectionAsync(IReadOnlyList<SelectionRange> ranges, CellPosition focus, int rowSequenceVersion)
    {
        ArgumentNullException.ThrowIfNull(ranges);
        var grid = _grid ?? throw new InvalidOperationException("This ExGrid is not attached: a grid not drawn places nothing.");
        // The list as it was handed: the send below is awaited, and the Consumer's own may be written to meanwhile.
        var placed = ranges.Select(ScriptJson.Range).ToArray();
        // As the one-range form: the version is judged against the state the browser holds (the spine's sixth rule).
        await SendStateAsync();
        return await grid.InvokeAsync<bool>("placeSelection", placed, ScriptJson.Cell(focus), rowSequenceVersion);
    }

    /// <summary>
    /// Searches the rows for <paramref name="text"/> (ADR-0852), as the Search Box does, for a box of the Consumer's own:
    /// every word of it must be in some column the grid shows, as it is displayed. The source is handed its Filter with
    /// the Search beside the columns' own conditions; a text of no word takes the Search away. It throws where no column
    /// can be searched.
    /// </summary>
    public async Task SearchAsync(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        var grid = _grid ?? throw new InvalidOperationException("This ExGrid is not attached: a grid not drawn searches nothing.");
        await SendStateAsync();
        await grid.InvokeVoidAsync("search", text);
    }

    /// <summary>
    /// Commits the open edit, as Enter would without moving the Focus, for a press of the Consumer's own outside the grid
    /// that reads the rows: a Save (ADR-0858). It completes once the commit has landed, behind every input made before it,
    /// so <see cref="OnEdit"/> has been heard. Await it from a handler of the page's, never from one of the grid's own
    /// events, which the commit would wait behind.
    /// </summary>
    /// <returns>True with no edit open any more; false where a refusal or a Reject keeps the editor open.</returns>
    /// <exception cref="InvalidOperationException">The grid is not attached yet.</exception>
    public async Task<bool> CommitEditAsync()
    {
        var grid = _grid ?? throw new InvalidOperationException("This ExGrid is not attached: a grid not drawn commits nothing.");
        return await grid.InvokeAsync<bool>("commitEdit");
    }

    /// <summary>Hands the keyboard to the grid (ADR-0080).</summary>
    public async Task FocusAsync()
    {
        var grid = _grid ?? throw new InvalidOperationException("This ExGrid is not attached: a grid not drawn takes no keyboard.");
        await grid.InvokeVoidAsync("focus");
    }

    /// <summary>
    /// Gives the keyboard back to the grid from something of the Consumer's that held it over the grid and goes
    /// away, a dialog, a panel, a tab (DC-61, ADR-0070): to an open edit's field, else where the grid takes keys
    /// (ADR-0080). It is granted only while the keyboard is still this grid's, DOM focus inside it or on nothing,
    /// so a control or another grid the user has moved to keeps it.
    ///
    /// <para>It moves neither the Focus nor the Selection, and scrolls nothing. On Blazor Server the request lands
    /// a round trip after the call, and a press made in that time wins. Before the grid is attached, and after it
    /// is gone, it does nothing, and with the circuit gone it is dropped.</para>
    /// </summary>
    /// <returns>A task that completes once the request has been made.</returns>
    public Task ReturnKeyboardAsync() => ReturnKeyboardAsync(default);

    /// <summary>
    /// <see cref="ReturnKeyboardAsync()"/>, from a frame of the Consumer's own that holds the keyboard as it goes:
    /// it is granted while DOM focus is on <paramref name="from"/> too, so the frame gives the keyboard back
    /// before it is removed (DC-61, ADR-0070). A frame not yet drawn has no element to name, and the grid's own
    /// condition stands. Keys typed on the frame before the request lands are the frame's: this grid joins no
    /// surface to its order, so it has no keys typed on the way to hand on.
    /// </summary>
    /// <param name="from">The frame's element that holds the keyboard, or that holds the element that does.</param>
    /// <returns>A task that completes once the request has been made.</returns>
    public Task ReturnKeyboardAsync(ElementReference from)
        => InvokeAsync(async () =>
        {
            var grid = _grid;
            if (grid is null || _disposed)
                return;
            try
            {
                await grid.InvokeVoidAsync("returnKeyboard", string.IsNullOrEmpty(from.Id) ? null : from);
            }
            catch (Exception ex) when (ex is JSDisconnectedException or ObjectDisposedException or OperationCanceledException)
            {
                // The grid or the circuit is gone: there is no keyboard left to give back.
            }
        });

    /// <summary>
    /// Hands the keyboard the grid holds on to a control of the Consumer's own, a frame's first control or a
    /// dialog's Close, in place of the control's own <c>FocusAsync</c> (DC-61, ADR-0070). It is granted under
    /// <see cref="ReturnKeyboardAsync()"/>'s condition, so a press the user made before the request lands keeps
    /// the keyboard where it put it, whatever the round trip took.
    ///
    /// <para>It moves neither the Focus nor the Selection, and renders nothing. The control scrolls into view, as
    /// its own focus would have it. Before the grid is attached, and after it is gone, the control takes the
    /// keyboard by its own <c>FocusAsync</c>, as it would without the grid. A control a render removed before the
    /// request lands takes nothing, and with the circuit gone the request is dropped.</para>
    /// </summary>
    /// <param name="control">The element to hand the keyboard to. Once the grid is attached, a container names its
    /// first enabled text field, its text selected, or else its first enabled control; one holding neither is
    /// refused with a <see cref="JSException"/>, as is an element that cannot take the keyboard.</param>
    /// <exception cref="ArgumentException"><paramref name="control"/> names no element: it is not drawn yet.</exception>
    /// <returns>A task that completes once the request has been made.</returns>
    public Task HandKeyboardToAsync(ElementReference control) => HandKeyboardToAsync(control, preventScroll: false);

    /// <summary>
    /// <see cref="HandKeyboardToAsync(ElementReference)"/>, with the control taking the keyboard where it stands
    /// when <paramref name="preventScroll"/> is true: nothing scrolls to bring it into view, as
    /// <c>FocusAsync(preventScroll: true)</c> has it.
    /// </summary>
    /// <param name="control">The element to hand the keyboard to, as for <see cref="HandKeyboardToAsync(ElementReference)"/>.</param>
    /// <param name="preventScroll">Whether the control takes the keyboard without scrolling into view.</param>
    /// <returns>A task that completes once the request has been made.</returns>
    public Task HandKeyboardToAsync(ElementReference control, bool preventScroll)
        => InvokeAsync(async () =>
        {
            if (string.IsNullOrEmpty(control.Id))
                throw new ArgumentException("A control not yet drawn has no element to hand the keyboard to.", nameof(control));
            var grid = _grid;
            try
            {
                if (grid is null || _disposed)
                    await control.FocusAsync(preventScroll);
                else
                    await grid.InvokeVoidAsync("handKeyboardTo", control, preventScroll);
            }
            catch (Exception ex) when (ex is JSDisconnectedException or ObjectDisposedException or OperationCanceledException)
            {
                // The grid or the circuit is gone: there is nothing left to take the keyboard.
            }
        });

    // ---- What crosses to the browser ------------------------------------------------------------------------

    /// <summary>The script mounted slot <paramref name="id"/> for the Chrome, with its context as data (ADR-0410).</summary>
    internal void MountSlot(long id, int version, string name, string context)
    {
        if (_disposed)
            return;
        _slots.Mount(id, version, name, context);
        RenderSlots();
    }

    /// <summary>The slot <paramref name="id"/> was mounted again in place, with another context.</summary>
    internal void UpdateSlot(long id, int version, string context)
    {
        if (_disposed || !_slots.Update(id, version, context))
            return;
        RenderSlots();
    }

    /// <summary>The core took the slot <paramref name="id"/> away; the script has moved its contents back.</summary>
    internal void UnmountSlot(long id)
    {
        if (_disposed || !_slots.Unmount(id))
            return;
        RenderSlots();
    }

    // A Template cell's content: the column's fragment over the row .NET holds by the id the script sent (ADR-0020).
    // Nothing where the column no longer templates, as the core takes the slot away with it. Every slot is drawn again
    // as another mounts, so Space's request is handed on the first drawing of the data that carried it only (ADR-0037).
    private RenderFragment? TemplateFragment(TemplateCellSlot cell)
    {
        var request = cell.Drawn ? 0 : cell.FocusRequest;
        cell.Drawn = true;
        foreach (var column in TakenColumns)
        {
            if (column.Name == cell.Column)
                return column.Template is { } template ? template(new TemplateCellContext<TRow>(_rows.RowOf(cell.Row), request)) : null;
        }
        return null;
    }

    // The Row Panels open in the browser (ADR-0876), which read the page's state and are drawn again with it.
    private readonly HashSet<RowPanelContents<TRow>> _rowPanels = [];
    private Action<RowPanelContents<TRow>, bool>? _rowPanelStanding;

    private void RowPanelStanding(RowPanelContents<TRow> contents, bool standing)
    {
        if (standing)
            _rowPanels.Add(contents);
        else
            _rowPanels.Remove(contents);
    }

    // A panel whose RowPanel the page took away goes with the slot the core takes away.
    private void RedrawRowPanels()
    {
        if (RowPanel is not { } draw)
            return;
        foreach (var contents in _rowPanels)
            contents.Redraw(draw);
    }

    private RenderFragment? RowPanelFragment(RowPanelSlot panel)
    {
        if (RowPanel is not { } draw)
            return null;
        return builder =>
        {
            builder.OpenComponent<RowPanelContents<TRow>>(0);
            builder.AddComponentParameter(1, nameof(RowPanelContents<TRow>.Row), _rows.RowOf(panel.Row));
            builder.AddComponentParameter(2, nameof(RowPanelContents<TRow>.Draw), draw);
            builder.AddComponentParameter(3, nameof(RowPanelContents<TRow>.Standing), _rowPanelStanding ??= RowPanelStanding);
            builder.CloseComponent();
        };
    }

    // The panels the source has open, refused by name where nothing fills them: the reader would meet an empty room.
    private RowHeights? RowPanelHeightsOf(IGridSource<TRow> source)
    {
        var heights = (source as IRowPanelsSource)?.RowPanelHeights;
        if (heights is { End: > 0 } && RowPanel is null)
        {
            throw new InvalidOperationException($"{source.GetType().Name} has a Row Panel open under row {heights.Runs().First().Row}, and this grid was given no "
                + "RowPanel to fill it (ADR-0876).");
        }
        return heights;
    }

    private void RenderSlots()
    {
        _renderOwed = true;
        StateHasChanged();
    }

    // Each slot drawn again is handed to the script, which moves it in, or wires it for the context it now holds.
    private Task ReportSlotsAsync() => _slots.ReportAsync(_grid, () => _disposed);

    private async Task SendUpdateAsync()
    {
        var grid = _grid;
        if (grid is null || _disposed)
            return;
        var options = OptionsJson();
        var replaced = _sourceReplaced;
        var columnsChanged = _columnsChanged;
        if (!replaced && !columnsChanged && options == _sentOptions)
        {
            if (_stateOwed)
                await SendStateAsync();
            return;
        }
        _sentOptions = options;
        _sourceReplaced = false;
        _columnsChanged = false;
        // The rows go with columns that changed, read by the new columns: a row the browser holds was read by the old ones.
        var state = replaced || columnsChanged ? StateJson() : null;
        if (state is not null)
            _stateOwed = false;
        try
        {
            await grid.InvokeVoidAsync("update", Json(json =>
            {
                json.WriteStartObject();
                json.WritePropertyName("options");
                json.WriteRawValue(options);
                if (replaced)
                {
                    json.WritePropertyName("source");
                    WriteTraits(json);
                }
                if (state is not null)
                {
                    json.WritePropertyName("state");
                    json.WriteRawValue(state);
                }
                json.WriteEndObject();
            }));
        }
        // A parameter changed as the circuit closed: the page the update was for is gone (ADR-0451).
        catch (Exception ex) when (ClosingCircuit.Ended(ex, _disposed))
        {
            return;
        }
        if (_stateOwed)
            await SendStateAsync();
    }

    private void OnSourceChanged()
    {
        _stateOwed = true;
        if (_stateScheduled)
            return;
        _stateScheduled = true;
        // A source may say it changed from any thread, and many times in one handler's writes: the state is sent
        // from the component's context once what is running there now is done, so a paste of 500 rows crosses
        // as one Window.
        _ = InvokeAsync(async () =>
        {
            await Task.Yield();
            _stateScheduled = false;
            try
            {
                if (_attached)
                    await SendStateAsync();
            }
            catch (Exception ex) when (!ClosingCircuit.Ended(ex, _disposed))
            {
                await DispatchExceptionAsync(ex);
            }
        });
    }

    // The state sent after an event's handler, its reply heard on its own: a browser that refused it fails the component,
    // as a handler that throws does.
    private async Task StateSentAsync()
    {
        try
        {
            await SendStateAsync();
        }
        catch (Exception ex) when (ClosingCircuit.Ended(ex, _disposed))
        {
            // The circuit is gone, and the browser the state was for with it.
        }
        catch (Exception ex)
        {
            await DispatchExceptionAsync(ex);
        }
    }

    private async Task SendStateAsync()
    {
        var grid = _grid;
        if (grid is null || _disposed || !_stateOwed)
            return;
        _stateOwed = false;
        try
        {
            await grid.InvokeVoidAsync("state", StateJson());
        }
        // Called off by a circuit that closed after the component was disposed, the state has nobody left to reach, as
        // at disposal; every path that sends one (a source's change, a range asked, an event's handler) lets it go here.
        catch (Exception ex) when (ClosingCircuit.Ended(ex, _disposed))
        {
        }
    }

    private string AttachJson(string options) => Json(json =>
    {
        // A grid attached has been sent no heights, whatever one before it was.
        _heightsSent = default;
        _panelHeightsSent = default;
        json.WriteStartObject();
        json.WritePropertyName("options");
        json.WriteRawValue(options);
        json.WritePropertyName("source");
        WriteTraits(json);
        json.WritePropertyName("state");
        json.WriteRawValue(StateJson());
        // Across a circuit, Blazor Server's, a call larger than its hub takes would close it: the browser holds one.
        json.WriteBoolean("circuit", !OperatingSystem.IsBrowser());
        json.WriteEndObject();
    });

    private void WriteTraits(Utf8JsonWriter json)
    {
        var source = _source ?? throw new InvalidOperationException("Internal: the grid has no source.");
        json.WriteStartObject();
        json.WriteNumber("generation", _generation);
        json.WriteBoolean("rowKey", source.RowKey is not null);
        json.WriteBoolean("vouchesDistinctRows", source.VouchesDistinctRows);
        json.WriteBoolean("finds", source.CanFind);
        json.WriteBoolean("findsAll", source.CanFind && source.CanFindAll);
        // Over Rows, OnSummarize answers in place of the source the grid made (ADR-0440).
        json.WriteBoolean("summarizes", source.CanSummarize && !(Rows is not null && OnSummarize is not null));
        json.WriteBoolean("pinsRows", source is IPinnedRowsSource<TRow>);
        json.WriteBoolean("fitsRows", source is IRowFitSource<TRow>);
        json.WriteEndObject();
    }

    private string StateJson()
    {
        var source = _source ?? throw new InvalidOperationException("Internal: the grid has no source.");
        var window = source.Window;
        var from = Math.Max(source.WindowStart, _shown.Start);
        var to = Math.Min(source.WindowStart + window.Count, _shown.Start + _shown.Count);
        return _rows.Sending(sequence => Json(json =>
        {
            json.WriteStartObject();
            json.WriteNumber("seq", sequence);
            json.WriteNumber("cv", _columnsVersion);
            json.WriteStartArray("window");
            for (var at = from; at < to; at++)
                _rows.Write(json, window[at - source.WindowStart], TakenColumns, source.RowKey, Paint, _pointedAt?.TableRow);
            json.WriteEndArray();
            WriteBeyond(json, source, window);
            WritePinned(json, source, window, from, to);
            WriteGroupSpans(json, source, window, from, to);
            WriteRowHeights(json, (source as IRowHeightsSource)?.RowHeights, ref _heightsSent, "heights", "rowHeights");
            WriteRowHeights(json, RowPanelHeightsOf(source), ref _panelHeightsSent, "panels", "panelHeights");
            json.WriteNumber("windowStart", to > from ? from : source.WindowStart);
            if (source.TotalCount is { } total)
                json.WriteNumber("totalCount", total);
            else
                json.WriteNull("totalCount");
            json.WriteBoolean("loading", source.IsLoading);
            if (source.AnswerFailed)
                json.WriteBoolean("failed", true);
            json.WriteNumber("rowSequenceVersion", source.RowSequenceVersion);
            json.WriteString("query", GridViewStateJson.WriteQuery(new GridQuery(new RowRange(0, 1), source.Sorts, source.Filter)));
            json.WriteNumber("asked", _queryAsked);
            WriteRestored(json, source, window);
            WriteSurfaceState(json);
            json.WriteEndObject();
        }), new RowsRead(_columnsVersion, source.RowKey));
    }

    private string OptionsJson() => Json(json =>
    {
        json.WriteStartObject();
        json.WritePropertyName("columns");
        ScriptColumns.Write(json, TakenColumns, _formats, _toldCulture ?? throw new InvalidOperationException("Internal: options written before the parameters were set."));
        json.WriteNumber("columnsVersion", _columnsVersion);
        // The culture the component reads (ADR-0370 section 10).
        var culture = global::ExGrid.Data.HeldCultures.NameOf(CultureInfo.CurrentCulture);
        json.WriteString("locale", culture.Length == 0 ? "invariant" : culture);
        if (Density is { } density)
            json.WriteString("density", ScriptJson.Camel(density));
        if (RowHeight is { } rowHeight)
            json.WriteNumber("rowHeight", rowHeight);
        if (HeaderHeight is { } headerHeight)
            json.WriteNumber("headerHeight", headerHeight);
        if (ViewportHeight is { } height)
            WriteHeight(json, "viewportHeight", height);
        if (ViewportWidth is { } width)
            WriteSize(json, "viewportWidth", width);
        json.WriteNumber("pinnedColumnCount", PinnedColumnCount);
        json.WriteNumber("pinnedTrailingColumnCount", PinnedTrailingColumnCount);
        json.WriteNumber("pinnedRowCount", PinnedRowCount);
        json.WriteNumber("pinnedTrailingRowCount", PinnedTrailingRowCount);
        json.WriteBoolean("virtualiseColumns", VirtualiseColumns);
        // Written only where the Consumer wrote them, so a Wrapper's stand where it did not (ADR-0030).
        if (_stripesSupplied)
            json.WriteBoolean("stripeRows", StripeRows);
        json.WriteBoolean("highlightFocusRow", HighlightFocusRow);
        json.WriteBoolean("highlightFocusColumn", HighlightFocusColumn);
        if (_hoverSupplied)
            json.WriteBoolean("highlightHoverRow", HighlightHoverRow);
        if (CellMetrics is { } metrics)
            ScriptMetricsJson.WriteCellMetrics(json, "cellMetrics", metrics);
        if (Presentation is { } presentation)
            ScriptMetricsJson.WritePresentationDefaults(json, "presentationDefaults", presentation);
        if (Font is { } font)
            ScriptMetricsJson.WriteFont(json, "font", font);
        if (History is not null)
            json.WriteBoolean("history", true);
        json.WriteBoolean("hideColumnMenu", HideColumnMenu);
        json.WriteString("headerDisplay", ScriptJson.Camel(HeaderDisplay));
        json.WriteBoolean("hideCopyWithHeaders", HideCopyWithHeaders);
        if (AriaLabel is { } ariaLabel)
            json.WriteString("ariaLabel", ariaLabel);
        json.WriteBoolean("headerClickSelects", HeaderClickSelects);
        json.WriteBoolean("pasteMaySpill", PasteMaySpill);
        json.WriteBoolean("showFillHandle", ShowFillHandle);
        json.WriteBoolean("showFormulaBar", ShowFormulaBar);
        if (GroupedBy is not null != OnGroupedByChanged.HasDelegate || (ShowGroupPanel && GroupedBy is null))
        {
            throw new InvalidOperationException(
                $"{nameof(GroupedBy)} and {nameof(OnGroupedByChanged)} are given together, and {nameof(ShowGroupPanel)} only with them: a grouping nobody " +
                "hears could not be changed (ADR-0862).");
        }
        if (GroupedBy is { } groupedBy)
        {
            json.WriteBoolean("showGroupPanel", ShowGroupPanel);
            json.WriteStartArray("groupedBy");
            foreach (var name in groupedBy)
                json.WriteStringValue(name);
            json.WriteEndArray();
        }
        json.WriteBoolean("showSearchBox", ShowSearchBox);
        json.WriteBoolean("showFilterRow", ShowFilterRow);
        json.WriteBoolean("hideFullText", HideFullText);
        json.WriteBoolean("showEmptyMessage", ShowEmptyMessage);
        json.WriteBoolean("showFilterBuilder", ShowFilterBuilder);
        json.WriteBoolean("findsHeaders", FindsHeaders);
        WriteSurfaceOptions(json);
        if (CopyCellCap is { } copyCap)
            json.WriteNumber("copyCellCap", copyCap);
        if (PasteByteCap is { } pasteCap)
            json.WriteNumber("pasteByteCap", pasteCap);
        if (ColumnChoices is { } choices)
        {
            json.WriteStartArray("columnChoices");
            foreach (var choice in choices)
            {
                json.WriteStartObject();
                json.WriteString("name", choice.Name);
                if (choice.Header is { } header)
                    json.WriteString("header", header);
                json.WriteStartArray("groups");
                foreach (var label in choice.Groups)
                    json.WriteStringValue(label);
                json.WriteEndArray();
                json.WriteBoolean("required", choice.Required);
                json.WriteEndObject();
            }
            json.WriteEndArray();
        }
        if (HeaderGroups is { } groups)
        {
            json.WriteStartArray("headerGroups");
            foreach (var group in groups)
            {
                json.WriteStartObject();
                json.WriteString("label", group.Label);
                json.WriteStartArray("columns");
                foreach (var column in group.Columns)
                    json.WriteStringValue(column);
                json.WriteEndArray();
                json.WriteNumber("tier", group.Tier);
                json.WriteNumber("tierSpan", group.TierSpan);
                if (group.Id is { } id)
                    json.WriteString("id", id);
                if (group.Expanded is { } expanded)
                    json.WriteBoolean("expanded", expanded);
                if (group.HiddenMark is { } mark)
                {
                    json.WriteStartObject("hiddenMark");
                    json.WriteString("state", ScriptJson.Camel(mark.State));
                    json.WriteString("reason", mark.Reason);
                    json.WriteEndObject();
                }
                json.WriteEndObject();
            }
            json.WriteEndArray();
        }
        if (CellState is not null)
            json.WriteBoolean("cellStates", true);
        if (CellMessageOf is not null)
            json.WriteNumber("cellMessages", _judgement);
        if (OnFindError is not null)
            json.WriteBoolean("findsErrors", true);
        // The judgement's number, which moves with each one the Consumer hands, so the browser asks the count again.
        if (OnCountErrors is not null)
            json.WriteNumber("countsErrors", _judgement);
        if (CompleteEditorText is not null)
            json.WriteBoolean("completesText", true);
        if (Scripts().Any())
        {
            json.WriteStartObject("scripts");
            WriteScript(json, "pointAt", PointAt);
            WriteScript(json, "referenceText", ReferenceText);
            WriteScript(json, "cycleReference", CycleReference);
            WriteScript(json, "referencesIn", ReferencesIn);
            WriteScript(json, "moveReference", MoveReference);
            WriteSurfaceScripts(json);
            json.WriteEndObject();
        }
        if (OutlinedColumns is { Count: > 0 } outlined)
        {
            json.WriteStartArray("outlinedColumns");
            foreach (var column in outlined)
            {
                json.WriteStartObject();
                json.WriteString("column", column.Column);
                json.WriteNumber("colour", column.Colour.Place);
                json.WriteEndObject();
            }
            json.WriteEndArray();
        }
        if (ContextCommands is not null)
            json.WriteBoolean("contextCommands", true);
        if (_pointedAt is { } pointedAt)
        {
            json.WriteStartObject("pointedAt");
            json.WriteString("scope", pointedAt.Scope);
            json.WriteString("declaration", pointedAt.Declaration);
            json.WriteString("table", pointedAt.Table);
            json.WriteStartObject("tableColumns");
            foreach (var (gridColumn, tableColumn) in pointedAt.TableColumns)
                json.WriteString(gridColumn, tableColumn);
            json.WriteEndObject();
            json.WriteEndObject();
        }
        if (Chrome?.ScriptSlots is { } slots and not ScriptSlots.None)
        {
            json.WriteStartArray("razorSlots");
            foreach (var name in RazorSlot.NamesOf(slots))
                json.WriteStringValue(name);
            json.WriteEndArray();
        }
        // The stylesheets the Chrome brings, whose notices the grid's root renders beside its own (ADR-0123, ERR-11).
        if (Chrome?.Stylesheets is { Count: > 0 } stylesheets)
        {
            json.WriteStartArray("stylesheets");
            foreach (var stylesheet in stylesheets)
            {
                json.WriteStartObject();
                json.WriteString("name", stylesheet.Name);
                json.WriteString("stamp", stylesheet.Stamp);
                json.WriteEndObject();
            }
            json.WriteEndArray();
        }
        json.WriteStartArray("hears");
        foreach (var (kind, heard) in Hears())
        {
            if (heard)
                json.WriteStringValue(kind);
        }
        json.WriteEndArray();
        json.WriteEndObject();
    });

    private static void WriteScript(Utf8JsonWriter json, string name, ScriptFunction? script)
    {
        if (script is null)
            return;
        json.WritePropertyName(name);
        ScriptFunctionJson.Write(json, script);
    }

    // The functions the browser loads before it mounts the grid (ADR-0431).
    private string ScriptsJson() => Json(json =>
    {
        json.WriteStartArray();
        foreach (var script in _scripts)
            ScriptFunctionJson.Write(json, script);
        json.WriteEndArray();
    });

    private IEnumerable<(string Kind, bool Heard)> Hears()
    {
        yield return ("selectionChanged", SelectionChanged.HasDelegate);
        yield return ("edit", OnEdit.HasDelegate);
        yield return ("paste", OnPaste.HasDelegate);
        yield return ("fill", OnFill.HasDelegate);
        yield return ("clear", OnClear.HasDelegate);
        yield return ("insertRows", OnInsertRows.HasDelegate);
        yield return ("deleteRows", OnDeleteRows.HasDelegate);
        yield return ("undo", OnUndo.HasDelegate);
        yield return ("redo", OnRedo.HasDelegate);
        yield return ("refused", OnRefused.HasDelegate);
        yield return ("columnWidthChanged", OnColumnWidthChanged.HasDelegate);
        yield return ("computedColumnChanged", OnComputedColumnChanged.HasDelegate);
        yield return ("rowHeightChanged", OnRowHeightChanged.HasDelegate);
        yield return ("columnOrderChanged", OnColumnOrderChanged.HasDelegate);
        yield return ("groupedByChanged", OnGroupedByChanged.HasDelegate);
        yield return ("columnsChosen", OnColumnsChosen.HasDelegate);
        yield return ("columnHidden", OnColumnHidden.HasDelegate);
        yield return ("pinnedCountChanged", OnPinnedCountChanged.HasDelegate);
        yield return ("pinnedTrailingCountChanged", OnPinnedTrailingCountChanged.HasDelegate);
        yield return ("headerGroupToggled", OnHeaderGroupToggled.HasDelegate);
        yield return ("rowToggled", OnRowToggled.HasDelegate);
        yield return ("editingChanged", OnEditingChanged.HasDelegate);
        yield return ("editDiscarded", OnEditDiscarded.HasDelegate);
        yield return ("editNotOpened", OnEditNotOpened.HasDelegate);
        yield return ("cellDoubleClick", OnCellDoubleClick.HasDelegate);
        yield return ("leave", OnLeave.HasDelegate);
        yield return ("parentWithoutHeight", ViewportHeight is { IsStretch: true });
        yield return ("fontProblem", OnFontProblem.HasDelegate);
        yield return ("overwriteNotice", OnOverwriteNotice.HasDelegate);
        yield return ("action", OnAction.HasDelegate);
        yield return ("nameBoxEntered", OnNameBoxEntered.HasDelegate);
        yield return ("referenceKeyColoursChanged", OnReferenceKeyColoursChanged.HasDelegate);
        foreach (var heard in SurfaceHears())
            yield return heard;
    }

    private static void WriteHeight(Utf8JsonWriter json, string name, ViewportSize size)
    {
        if (!size.IsRows)
        {
            WriteSize(json, name, size);
            return;
        }
        json.WriteStartObject(name);
        json.WriteNumber("rowsUpTo", size.RowsMostPx);
        json.WriteEndObject();
    }

    private static void WriteSize(Utf8JsonWriter json, string name, ViewportSize size)
    {
        if (size.IsStretch)
            json.WriteString(name, "stretch");
        else
            json.WriteNumber(name, size.Px);
    }

    private static string Json(Action<Utf8JsonWriter> write)
    {
        var buffer = new ArrayBufferWriter<byte>();
        using (var json = new Utf8JsonWriter(buffer))
            write(json);
        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }

    private static bool SameColumns(IReadOnlyList<GridColumn<TRow>>? a, IReadOnlyList<GridColumn<TRow>> b)
    {
        if (a is null || a.Count != b.Count)
            return false;
        for (var i = 0; i < a.Count; i++)
        {
            if (!ReferenceEquals(a[i], b[i]))
                return false;
        }
        return true;
    }

    // ---- What the browser asks of .NET (ScriptBridge) -------------------------------------------------------

    /// <summary>The source a question from the browser is for, or null where the Consumer has since replaced it:
    /// what the browser asked of a source it no longer reads is not acted on.</summary>
    private IGridSource<TRow>? SourceOf(int generation) => generation == _generation && !_disposed ? _source : null;

    // The Row Key of the row an open edit follows, of the source numbered _heldGeneration, or null while none is held
    // (ADR-0440 section 5).
    private object? _heldKey;
    private int _heldGeneration;

    /// <summary>The browser names the row an open edit follows by its Row Key, or none (ADR-0440 section 5): while one
    /// is held, the state names that row past the rows sent wherever the source's Window holds it.</summary>
    internal Task HoldRowAsync(int generation, long? row)
    {
        if (SourceOf(generation) is not { } source)
            return Task.CompletedTask;
        var rowKey = source.RowKey ?? throw new InvalidOperationException("Internal: the browser held a row of a source with no Row Key.");
        _heldKey = row is { } id ? rowKey(_rows.RowOf(id)) : null;
        _heldGeneration = generation;
        // A state sent before the browser named the row may already have moved it past the rows sent, without it: the
        // state goes again, so the edit follows its row whichever of the two crossed first (the spine's sixth rule).
        if (!_attached || _heldKey is null || HeldPosition(source) is not { } at || InSlice(source, at))
            return Task.CompletedTask;
        _stateOwed = true;
        return SendStateAsync();
    }

    // Where the source's Window holds the held key, once, or null: a key held twice names no one row (ADR-0140). The rows
    // sent are looked at first, where the held row stands until an order move takes it.
    private int? HeldPosition(IGridSource<TRow> source)
    {
        if (_heldKey is not { } held || _heldGeneration != _generation || source.RowKey is not { } rowKey)
            return null;
        var window = source.Window;
        var (from, to) = SentSlice(source);
        int? found = null;
        foreach (var i in Enumerable.Range(from - source.WindowStart, to - from).Concat(Enumerable.Range(0, from - source.WindowStart))
                     .Concat(Enumerable.Range(to - source.WindowStart, source.WindowStart + window.Count - to)))
        {
            if (!Equals(rowKey(window[i]), held))
                continue;
            if (found is not null)
                return null;
            found = source.WindowStart + i;
        }
        return found;
    }

    private (int From, int To) SentSlice(IGridSource<TRow> source)
    {
        var from = Math.Max(source.WindowStart, _shown.Start);
        var to = Math.Min(source.WindowStart + source.Window.Count, _shown.Start + _shown.Count);
        return to > from ? (from, to) : (source.WindowStart, source.WindowStart);
    }

    private bool InSlice(IGridSource<TRow> source, int at)
    {
        var (from, to) = SentSlice(source);
        return at >= from && at < to;
    }

    // The Focus's position in the result while it stands outside the rows the browser asked for, of the source numbered
    // _focusGeneration, or null.
    private int? _focusAt;
    private int _focusGeneration;

    /// <summary>The browser names the Focus's position once its row is no longer among the rows it asked for, or none
    /// (ADR-0051's section of 2026-12-25): while one is held, the state names the row there past the rows sent wherever the
    /// source's Window holds it, so the Formula Bar goes on showing the cell and an edit of it is entered.</summary>
    internal Task HoldPositionAsync(int generation, int? position)
    {
        if (SourceOf(generation) is not { } source)
            return Task.CompletedTask;
        _focusAt = position;
        _focusGeneration = generation;
        // Told ahead of the range that leaves the row out, the state that answers the range names it. A row already out
        // of the rows sent goes now.
        if (!_attached || FocusBeyond(source) is null)
            return Task.CompletedTask;
        _stateOwed = true;
        return SendStateAsync();
    }

    // The Focus's position where the source's Window holds its row outside the rows sent, or null.
    private int? FocusBeyond(IGridSource<TRow> source) =>
        _focusAt is { } at && _focusGeneration == _generation && at >= source.WindowStart
        && at < source.WindowStart + source.Window.Count && !InSlice(source, at) ? at : null;

    // The rows the browser holds outside the rows sent, wherever the source's Window has them: the Focus's, and the one an
    // edit follows by its key, held once, where the commit lands (ADR-0440 section 5, LV-20). A key the Window holds twice,
    // or not at all, sends nothing, and the browser refuses the commit as RowLeftTheWindow.
    private void WriteBeyond(Utf8JsonWriter json, IGridSource<TRow> source, IReadOnlyList<TRow> window)
    {
        var focus = FocusBeyond(source);
        var held = HeldPosition(source) is { } followed && followed != focus && !InSlice(source, followed) ? followed : (int?)null;
        if (focus is null && held is null)
            return;
        json.WriteStartArray("beyond");
        foreach (var position in new[] { focus, held })
        {
            if (position is not { } at)
                continue;
            json.WriteStartObject();
            json.WriteNumber("at", at);
            json.WritePropertyName("row");
            _rows.Write(json, window[at - source.WindowStart], TakenColumns, source.RowKey, Paint, _pointedAt?.TableRow);
            json.WriteEndObject();
        }
        json.WriteEndArray();
    }

    // The Pinned Rows the browser holds, of the source numbered _pinnedGeneration (ADR-0600).
    private (int Leading, int Trailing) _pinnedRows;
    private int _pinnedGeneration;

    /// <summary>The browser holds the result's first <paramref name="leading"/> and last <paramref name="trailing"/>
    /// rows at the Viewport's edges (ADR-0600): the source is told, and the state names each of those rows past the
    /// rows sent wherever the source has it.</summary>
    internal async Task SetPinnedRowsAsync(int generation, int leading, int trailing)
    {
        if (SourceOf(generation) is not IPinnedRowsSource<TRow> source)
            return;
        _pinnedRows = (leading, trailing);
        _pinnedGeneration = generation;
        await Telling(() => source.OnPinnedRowsChanged(leading, trailing));
        _stateOwed = true;
        if (_attached)
            await SendStateAsync();
    }

    // What the browser's wrapped columns are counted by, and the source it was told to (ADR-0872): null while none wraps.
    private GridRowFitTerms? _rowFitTerms;
    private GridRowFit<TRow>? _rowFit;

    /// <summary>The browser laid out its wrapped columns, or has none (ADR-0872): the source is told, and names the heights
    /// its rows then have in its state.</summary>
    internal async Task SetRowFitAsync(int generation, JsonElement terms)
    {
        if (SourceOf(generation) is not IRowFitSource<TRow> source)
            return;
        _rowFitTerms = terms.ValueKind == JsonValueKind.Null ? null : ScriptRowFit.Read(terms);
        await Telling(() => TellRowFit((IGridSource<TRow>)source));
    }

    // Counted by the columns and the cells' marks as they stand: one declared again with another value, format or bold is
    // another fit, though the browser laid out nothing anew.
    private void TellRowFit(IGridSource<TRow> source)
    {
        // Columns declared since the browser laid them out are laid out by it again, which says so: what it said of one no
        // longer declared, or that no longer wraps, is not counted by meanwhile.
        if (source is not IRowFitSource<TRow> fitting
            || (_rowFitTerms is { } terms && !terms.Columns.All(fit => TakenColumns.Any(column => column.Name == fit.Column && column.Wrap is not null))))
        {
            return;
        }
        if (_rowFitTerms is null ? _rowFit is null : _rowFit?.CountsAs(_rowFitTerms, TakenColumns, CellAppearance) == true)
            return;
        _rowFit = _rowFitTerms is null ? null : new GridRowFit<TRow>(_rowFitTerms, TakenColumns, CellAppearance);
        fitting.OnRowFitChanged(_rowFit);
    }

    // The source may outlive the grid, or be shown by one whose columns do not wrap.
    private void LetGoOfRowFit(IGridSource<TRow> source)
    {
        _rowFitTerms = null;
        if (_rowFit is null)
            return;
        _rowFit = null;
        (source as IRowFitSource<TRow>)?.OnRowFitChanged(null);
    }

    // The Pinned Rows outside the rows sent, from the Window where it holds them and otherwise from the source's own
    // (ADR-0600). One the source has not got is not sent, and the browser paints a Placeholder for it.
    private void WritePinned(Utf8JsonWriter json, IGridSource<TRow> source, IReadOnlyList<TRow> window, int from, int to)
    {
        var (leading, trailing) = _pinnedRows;
        if (_pinnedGeneration != _generation || (leading == 0 && trailing == 0) || source.TotalCount is not { } total || total == 0)
            return;
        var first = Math.Min(leading, total);
        var last = Math.Max(first, total - trailing);
        var held = new Dictionary<int, TRow>();
        if (source is IPinnedRowsSource<TRow> pins)
        {
            foreach (var each in pins.PinnedRows)
                held[each.Position] = each.Row;
        }
        var started = false;
        foreach (var at in Enumerable.Range(0, first).Concat(Enumerable.Range(last, total - last)))
        {
            if (at >= from && at < to)
                continue;
            TRow row;
            if (at >= source.WindowStart && at < source.WindowStart + window.Count)
                row = window[at - source.WindowStart];
            else if (held.TryGetValue(at, out var found))
                row = found;
            else
                continue;
            if (!started)
            {
                json.WriteStartArray("pinned");
                started = true;
            }
            json.WriteStartObject();
            json.WriteNumber("at", at);
            json.WritePropertyName("row");
            _rows.Write(json, row, TakenColumns, source.RowKey, Paint, _pointedAt?.TableRow);
            json.WriteEndObject();
        }
        if (started)
            json.WriteEndArray();
    }

    // The groups that reach the rows sent, and the row of each that starts before them (ADR-0711): from the Window where
    // it holds it and otherwise from the source's own. One held as a Pinned Row is sent there.
    private void WriteGroupSpans(Utf8JsonWriter json, IGridSource<TRow> source, IReadOnlyList<TRow> window, int from, int to)
    {
        if ((source as IGroupSpansSource<TRow>)?.GroupSpans is not { } groups)
            return;
        json.WriteStartObject("groupSpans");
        json.WriteNumber("levels", groups.Levels);
        json.WriteStartArray("spans");
        var pinned = _pinnedGeneration == _generation ? _pinnedRows.Leading : 0;
        foreach (var span in groups.Spans)
        {
            if (span.Position >= to || span.Through < from)
                continue;
            json.WriteStartObject();
            json.WriteNumber("at", span.Position);
            json.WriteNumber("through", span.Through);
            var held = span.Position >= source.WindowStart && span.Position < source.WindowStart + window.Count
                ? window[span.Position - source.WindowStart] : span.Row;
            if (span.Position < from && span.Position >= pinned && held is not null)
            {
                json.WritePropertyName("row");
                _rows.Write(json, held, TakenColumns, source.RowKey, Paint, _pointedAt?.TableRow);
            }
            json.WriteEndObject();
        }
        json.WriteEndArray();
        json.WriteEndObject();
    }

    // What the source last said a step put back, as the browser was last told it (ADR-0790 section 3).
    private GridRestored<TRow>? _restoredSent;

    // The cells the last undo or redo put back, once for each: found here, where every row of the Window is, unless the source
    // knows them itself, and said with the Window they stand in. The columns are said by name.
    private void WriteRestored(Utf8JsonWriter json, IGridSource<TRow> source, IReadOnlyList<TRow> window)
    {
        if ((source as IRestoringSource<TRow>)?.Restored is not { } restored || ReferenceEquals(restored, _restoredSent))
            return;
        _restoredSent = restored;
        var cells = restored.Cells ?? RestoredCellFinder.Find(restored.Rows,
            [.. TakenColumns.Select(column => new RestorableColumn<TRow>(column.Name, column.Info.IsQueryable ? column.Info.Value : null, column.Editable))],
            source is InMemoryGridSource<TRow> { Tree: not null } held ? [.. window.Select(held.OwnOf)] : window, source.WindowStart);
        json.WriteStartObject("restored");
        json.WriteString("direction", ScriptJson.Camel(restored.Direction));
        json.WriteStartArray("runs");
        foreach (var run in cells.Runs)
        {
            json.WriteStartObject();
            json.WriteNumber("start", run.Start);
            json.WriteNumber("count", run.Count);
            if (run.Columns is { } names)
            {
                json.WriteStartArray("columns");
                foreach (var name in names)
                    json.WriteStringValue(name);
                json.WriteEndArray();
            }
            json.WriteEndObject();
        }
        json.WriteEndArray();
        json.WriteBoolean("hidden", cells.Hidden);
        if (restored.WentFrom is { } wentFrom)
            json.WriteNumber("wentFrom", wentFrom);
        json.WriteEndObject();
    }

    // Everything the handler of one gesture writes is one step of the history (ADR-0790 section 2). What a Consumer's own
    // history does with it is its own; that the handler ran, and ran once, is not.
    private async Task AsOneStepAsync(Func<Task> write)
    {
        if (History is not { } history)
        {
            await write();
            return;
        }
        var runs = 0;
        await history.AsOneStepAsync(() => ++runs == 1
            ? write()
            : throw new InvalidOperationException("The grid's History ran a write twice: AsOneStepAsync runs it once (ADR-0790)."));
        if (runs == 0)
            throw new InvalidOperationException("The grid's History did not run a write it was handed: AsOneStepAsync runs it (ADR-0790).");
    }

    // Ctrl+Z or Ctrl+Y asked of the history, and what became of the step as the browser says it: a refusal in the grid's
    // words, or the history's own.
    private Func<Task<string?>> PrepareStep(JsonElement payload)
    {
        var direction = ScriptJson.Member<GridStepDirection>(payload);
        return async () =>
        {
            var history = History ?? throw new InvalidOperationException("Internal: the browser asked for a step of History, which the Consumer took away.");
            var source = _source ?? throw new InvalidOperationException("Internal: the grid has no source.");
            // What a live source gathered is in the Window first, as before a commit (ADR-0142 D5): a cell a step is refused
            // over is one the user can see.
            source.PublishGathered();
            var undo = direction == GridStepDirection.Undo;
            var outcome = !(undo ? history.CanUndo : history.CanRedo) ? GridStepOutcome.Nothing
                : await (undo ? history.UndoAsync() : history.RedoAsync());
            string? words = null;
            if (outcome.Result == GridStepResult.Refused)
            {
                var (row, at) = Standing(source, outcome.Row);
                words = outcome.Message ?? RefusedWords(direction, at, outcome.Column);
                await OnRefused.InvokeAsync(new GridRefusal<TRow>.History(HistoryRefusalReason.StepRefused, direction, row, outcome.Column, outcome.Message));
            }
            return Json(json =>
            {
                json.WriteStartObject();
                json.WriteString("kind", ScriptJson.Camel(outcome.Result));
                if (words is not null)
                    json.WriteString("message", words);
                json.WriteEndObject();
            });
        };
    }

    // The row a history named, where the Window holds it, and its place in the result.
    private static (TRow? Row, int At) Standing(IGridSource<TRow> source, object? row)
    {
        var window = source.Window;
        for (var i = 0; row is not null && i < window.Count; i++)
        {
            if (ReferenceEquals(window[i], row))
                return (window[i], source.WindowStart + i);
        }
        return (null, -1);
    }

    private string RefusedWords(GridStepDirection direction, int at, string? column)
    {
        var undo = direction == GridStepDirection.Undo;
        if (column is null || Declared(column) is not { } declared)
            return WordsOf(undo ? HistoryLabelIds.UndoRefused : HistoryLabelIds.RedoRefused);
        var words = at < 0
            ? WordsOf(undo ? HistoryLabelIds.UndoRefusedColumn : HistoryLabelIds.RedoRefusedColumn)
            : WordsOf(undo ? HistoryLabelIds.UndoRefusedCell : HistoryLabelIds.RedoRefusedCell);
        return words
            .Replace(HistoryLabelIds.RowPlaceholder, (at + 1).ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal)
            .Replace(HistoryLabelIds.ColumnPlaceholder, declared.Header, StringComparison.Ordinal);
    }

    private string WordsOf(string id) => CommandLabel?.Invoke(id) ?? BuiltInCommandLabels.For(id);

    // The heights the browser was last sent, of rows and of Row Panels, and the source numbered so that they are of; the
    // version names them to it.
    private (int Generation, RowHeights? Heights, int Version) _heightsSent;
    private (int Generation, RowHeights? Heights, int Version) _panelHeightsSent;
    private int _heightsVersion;

    // The heights of the result's rows (ADR-0870), or of the panels under them (ADR-0876). They are the whole result's, so
    // they cross once: a state says which it was read under by their version, and carries them only where the browser has not
    // been sent those.
    private void WriteRowHeights(
        Utf8JsonWriter json, RowHeights? named, ref (int Generation, RowHeights? Heights, int Version) sent, string version, string runs)
    {
        if (named is not { } heights)
            return;
        if (sent.Generation == _generation && ReferenceEquals(sent.Heights, heights))
        {
            json.WriteNumber(version, sent.Version);
            return;
        }
        sent = (_generation, heights, ++_heightsVersion);
        json.WriteNumber(version, _heightsVersion);
        json.WriteStartArray(runs);
        // Three numbers a run: the rows between it and the one before, its rows, and their height.
        var end = 0;
        foreach (var run in heights.Runs())
        {
            json.WriteNumberValue(run.Row - end);
            json.WriteNumberValue(run.Count);
            json.WriteNumberValue(run.HeightPx);
            end = run.Row + run.Count;
        }
        json.WriteEndArray();
    }

    // What the grid tells its source is the Consumer's code running: what it throws fails the component as a
    // handler of Blazor's own does, so the error UI or an error boundary says so, rather than a promise the
    // browser was left with.
    internal Task SetSortsAsync(int generation, string query, long asked)
        => TellingQueryAsync(generation, asked, source => source.OnSortChanged(GridViewStateJson.ReadQuery(query).Sorts));

    internal Task SetFilterAsync(int generation, string query, long asked)
        => TellingQueryAsync(generation, asked, source => source.OnFilterChanged(GridViewStateJson.ReadQuery(query).Filter));

    // The browser holds the Sort or Filter it asked for until a state taken after .NET told the source arrives, so a
    // panel opened at once reads what was asked, never the query before it (the spine's sixth rule). The state goes
    // even where the source took the query as no change: the request it answers is in it.
    private async Task TellingQueryAsync(int generation, long asked, Action<IGridSource<TRow>> tell)
    {
        if (SourceOf(generation) is not { } source)
            return;
        await Telling(() => tell(source));
        // A source the Consumer replaced meanwhile was asked nothing by the browser yet.
        if (generation != _generation)
            return;
        // Requests are told in their turn, but one whose Consumer threw may resume after the next: the count never goes back.
        _queryAsked = Math.Max(_queryAsked, asked);
        _stateOwed = true;
        try
        {
            if (_attached)
                await SendStateAsync();
        }
        catch (Exception ex) when (ex is not JSDisconnectedException)
        {
            await DispatchExceptionAsync(ex);
        }
    }

    internal async Task NeedRangeAsync(int generation, int start, int count)
    {
        if (SourceOf(generation) is not { } source)
            return;
        try
        {
            // The rows asked for, and two times as many either side, so a page down or a fling's landing is
            // mostly in hand already; the source is told too, for a source that fetches (ADR-0001).
            var pad = 2 * Math.Max(count, 64);
            var shownStart = Math.Max(0, start - pad);
            _shown = new RowRange(shownStart, start + count + pad - shownStart);
            _stateOwed = true;
            await source.OnRangeNeededAsync(new RowRange(start, count));
            if (_attached)
                await SendStateAsync();
        }
        catch (Exception ex)
        {
            await DispatchExceptionAsync(ex);
        }
    }

    private async Task Telling(Action tell)
    {
        try
        {
            tell();
        }
        catch (Exception ex)
        {
            await DispatchExceptionAsync(ex);
        }
    }

    /// <summary>The rows the source answers for a range, a part of them now and the rest as the browser asks for more
    /// (<see cref="MoreRowsAsync"/>, ADR-0980). <paramref name="columns"/> are the only columns a copy reads, by their places
    /// in the columns numbered <paramref name="columnsVersion"/>; without them a row crosses whole and may be handed back.</summary>
    internal async Task<string> RowsAsync(int generation, long id, int start, int count, int[]? columns, int columnsVersion)
    {
        var source = SourceOf(generation) ?? throw new OperationCanceledException("The source asked was replaced.");
        using var asked = Ask(id);
        try
        {
            var rows = await source.GetRowsAsync(new RowRange(start, count), asked.Token);
            // Called off while a source that hears no cancel answered: nobody asks for the rest of these.
            asked.Token.ThrowIfCancellationRequested();
            // Places among columns replaced meanwhile name others: the browser asks again once it has the columns of now.
            if (columns is not null && columnsVersion != _columnsVersion)
                return new RowsOwed<TRow>([], TakenColumns, _columnsVersion, columns, source.RowKey).Moved();
            // Held as the source answered it, whatever the list it answered with comes to hold.
            var owed = new RowsOwed<TRow>([.. rows], TakenColumns, _columnsVersion, columns, source.RowKey);
            var part = owed.Next(_rows, _pointedAt?.TableRow);
            if (!owed.Sent)
                _rowsOwed[id] = owed;
            return part;
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The source's own failure, or a value refused as it crossed, fails the component; the browser's
            // question is answered by the same failure, so nothing waits on it.
            await DispatchExceptionAsync(ex);
            throw;
        }
        finally
        {
            _asked.Remove(id);
        }
    }

    /// <summary>The next part of the rows question <paramref name="id"/> was answered with (ADR-0980).</summary>
    internal async Task<string> MoreRowsAsync(long id)
    {
        if (!_rowsOwed.TryGetValue(id, out var owed))
            throw new OperationCanceledException("The rows asked for were called off.");
        try
        {
            var part = owed.Next(_rows, _pointedAt?.TableRow);
            if (owed.Sent)
                _rowsOwed.Remove(id);
            return part;
        }
        catch (Exception ex)
        {
            // As RowsAsync: a value refused as it crossed fails the component, and the browser's question too.
            _rowsOwed.Remove(id);
            await DispatchExceptionAsync(ex);
            throw;
        }
    }

    internal async Task<string> DistinctValuesAsync(int generation, long id, string column)
    {
        var source = SourceOf(generation) ?? throw new OperationCanceledException("The source asked was replaced.");
        using var asked = Ask(id);
        try
        {
            // A column the Consumer took away while the browser asked, before .NET heard it or while its source
            // answered, is answered as gone: the browser reads that once it has the columns that say so.
            if (Declared(column) is null)
                return Gone();
            var answer = await source.GetDistinctValuesAsync(column, asked.Token);
            if (Declared(column) is not { } declared)
                return Gone();
            return Json(json =>
            {
                json.WriteStartObject();
                json.WriteNumber("cv", _columnsVersion);
                if (answer.IsTooMany)
                {
                    json.WriteString("kind", "tooMany");
                }
                else
                {
                    json.WriteString("kind", "values");
                    json.WriteStartArray("values");
                    foreach (var value in answer.Values)
                        ScriptValues.Write(json, value, column);
                    json.WriteEndArray();
                    if (declared.Format is { } format)
                    {
                        json.WriteStartArray("texts");
                        foreach (var value in answer.Values)
                        {
                            if (value is null)
                                json.WriteNullValue();
                            else
                                json.WriteStringValue(format(value));
                        }
                        json.WriteEndArray();
                    }
                }
                json.WriteEndObject();
            });
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // As RowsAsync: the source's failure, or a format's, fails the component, and the panel's question too.
            await DispatchExceptionAsync(ex);
            throw;
        }
        finally
        {
            _asked.Remove(id);
        }
    }

    private GridColumn<TRow>? Declared(string column) => TakenColumns.FirstOrDefault(each => each.Name == column);

    // The columns as they were when last handed, copied then: a render of the grid's own reads these, never the
    // Consumer's list, which may have changed in place since (FN-22).
    private IReadOnlyList<GridColumn<TRow>> TakenColumns
        => _numberedColumns ?? throw new InvalidOperationException("Internal: the columns were read before the parameters were set.");

    private string Gone() => Json(json =>
    {
        json.WriteStartObject();
        json.WriteNumber("cv", _columnsVersion);
        json.WriteString("kind", "gone");
        json.WriteEndObject();
    });

    private CancellationTokenSource Ask(long id)
    {
        var asked = new CancellationTokenSource();
        _asked[id] = asked;
        return asked;
    }

    internal void Cancel(long id)
    {
        _rowsOwed.Remove(id);
        if (_asked.TryGetValue(id, out var asked))
            asked.Cancel();
    }

    internal long[] Release(long[] ids, long seen) => _rows.Release(ids, seen);

    /// <summary>One thing the browser handed .NET, in its turn: an event, or a question it waits on the answer to. A
    /// question <paramref name="Aside"/> is asked in its turn and answered out of it: nothing after it waits on it.</summary>
    private sealed record Heard(Func<Task<string?>> Hand, bool Answers, bool SendsState, bool Aside = false)
    {
        public TaskCompletionSource<string?> Done { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    /// <summary>Hears an event the grid raised. It is read as it arrives, so a row it names is the row the browser
    /// meant even if the browser lets that row go before the event's turn comes. Each is handed to the Consumer once
    /// the one before it was, in the order the grid raised them, whatever a handler awaits (the spine's sixth rule).
    /// What the handler wrote to the source crosses before the browser hears the event was handled, so the browser,
    /// which holds what .NET sends while an edit, a paste, a fill or a clear is being handled, takes in a Window that
    /// holds the write, never one sent before it (ADR-0142, D1). A handler that throws fails the component as a handler
    /// of Blazor's own events does, so an error boundary or the host's error UI says so. What .NET answers is an edit's,
    /// a paste's or a fill's outcome (ADR-0380 sections 3 and 5): taken, refused with the Consumer's sentence, empty for
    /// a paste or a fill, which carry none, or cancelled where the user's cancel kept it from being written. An edit, a paste or a fill whose handler
    /// failed is answered by the failure, so the browser does not take a write the Consumer never made as made.</summary>
    internal Task<string?> HeardAsync(string kind, JsonElement payload)
    {
        Func<Task<string?>> hand;
        var answers = kind is "edit" or "paste" or "fill" or "replace" or "insertRows" or "deleteRows" or "step";
        try
        {
            hand = kind switch
            {
                "edit" => PrepareEdit(payload),
                "paste" => PreparePaste(payload),
                "fill" => PrepareFill(payload),
                "insertRows" => PrepareInsertRows(payload),
                "deleteRows" => PrepareDeleteRows(payload),
                "step" => PrepareStep(payload),
                _ => PrepareSurface(kind, payload) ?? Unanswered(Prepare(kind, payload)),
            };
        }
        catch (Exception ex)
        {
            // An event .NET cannot read fails the component in its turn, as a handler's exception does.
            hand = () => Task.FromException<string?>(ex);
        }
        return InTurnAsync(new Heard(hand, answers, SendsState: true));
    }

    /// <summary>The verdict on a commit the browser numbered <paramref name="number"/> (ADR-0380 section 5), asked of
    /// the column's <see cref="GridColumn{TRow}.Validate"/> or <see cref="GridColumn{TRow}.ValidateAsync"/> as the
    /// browser held it, in the declarations numbered <paramref name="columnsVersion"/>, in its turn among the events,
    /// against the row the browser holds, and written as the core reads an Edit Verdict. A column declared without a
    /// verdict accepts; a commit the user cancelled is not judged, and its answer is not read.</summary>
    internal Task<string?> ValidateAsync(long number, int columnsVersion, long row, string column, string text)
    {
        var judged = _rows.RowOf(row);
        if (!_declared.TryGetValue(columnsVersion, out var declared))
            throw new InvalidOperationException(FormattableString.Invariant($"Internal: the browser judged a commit by columns numbered {columnsVersion}, which .NET no longer holds."));
        var judging = declared.FirstOrDefault(each => each.Name == column)
            ?? throw new InvalidOperationException($"Internal: the browser judged a commit into column '{column}', which its columns did not declare.");
        return InTurnAsync(new Heard(Answered(number, async cancelled =>
        {
            var verdict = judging switch
            {
                { Validate: { } now } => now(judged, text),
                { ValidateAsync: { } later } => await later(judged, text, cancelled),
                _ => EditVerdict.Accept,
            };
            return Json(json =>
            {
                json.WriteStartObject();
                json.WriteString("kind", ScriptJson.Camel(verdict.Kind));
                if (verdict.Message is { } message)
                    json.WriteString("message", message);
                json.WriteEndObject();
            });
        }), Answers: true, SendsState: false));
    }

    /// <summary>The choices a column's <see cref="GridColumn{TRow}.Editor"/> answers for a row (ADR-0850), asked as an edit
    /// opens on it, of the column as the browser held it, in its turn among the events, and written as a list of
    /// texts.</summary>
    internal Task<string?> ChoicesAsync(int columnsVersion, long row, string column)
    {
        var edited = _rows.RowOf(row);
        if (!_declared.TryGetValue(columnsVersion, out var declared))
            throw new InvalidOperationException(FormattableString.Invariant($"Internal: the browser asked for choices by columns numbered {columnsVersion}, which .NET no longer holds."));
        var asked = declared.FirstOrDefault(each => each.Name == column)?.Editor?.ChoicesOf
            ?? throw new InvalidOperationException($"Internal: the browser asked column '{column}' for a row's choices, which it does not answer.");
        return InTurnAsync(new Heard(async () =>
        {
            var choices = ColumnEditor<TRow>.Checked(await asked(edited));
            return Json(json =>
            {
                json.WriteStartArray();
                foreach (var choice in choices)
                    json.WriteStringValue(choice);
                json.WriteEndArray();
            });
        }, Answers: true, SendsState: false));
    }

    /// <summary>The Consumer's completion for the editor's <paramref name="text"/> and <paramref name="caret"/>
    /// (ADR-0051), asked in its turn among the events and written as the browser reads it; null where it answers
    /// nothing, or was taken away since the browser asked. The browser asks one at a time, and only its latest
    /// question once one is on its way, so typing does not queue a question per key ahead of the edit.</summary>
    internal Task<string?> CompleteAsync(string text, int caret)
        => InTurnAsync(new Heard(async () =>
        {
            if (CompleteEditorText is not { } complete || await complete(text, caret) is not { } answer)
                return null;
            return ScriptJson.Completion(answer);
        }, Answers: true, SendsState: false));

    /// <summary>A cell's message, asked as the browser's popover would open (ADR-0034), in its turn among the
    /// events: null where the Consumer has nothing to say, or no longer asks.</summary>
    internal Task<string?> MessageAsync(long row, string column)
    {
        var asked = _rows.RowOf(row);
        return InTurnAsync(new Heard(() => Task.FromResult(
            CellMessageOf is { } message && Declared(column) is { } declared ? message(asked, declared) : null),
            Answers: true, SendsState: false));
    }

    /// <summary>The Consumer's commands for the Context Menu the browser numbered <paramref name="number"/>, opened on
    /// the row it holds as <paramref name="row"/> (ADR-0421), asked in its turn among the events, and written as the
    /// browser reads them: each command's id, whether it is enabled, and its words where
    /// <see cref="ContextCommandLabel"/> gives some. They are kept until a command of theirs runs or the next menu is
    /// asked, which is the only one the browser runs a command of. A menu opened under columns, a source or an order
    /// .NET no longer holds is not handed to the Consumer, whose positions would be read against another grid: it is
    /// answered as moved, after what .NET owes the browser, and no menu stands.</summary>
    internal Task<string?> ContextCommandsAsync(long number, int generation, int columnsVersion, long row, string column, JsonElement selection, int rowSequenceVersion)
    {
        var asked = _rows.RowOf(row);
        var ranges = ScriptJson.Ranges(selection);
        return InTurnAsync(new Heard(async () =>
        {
            if (columnsVersion != _columnsVersion || SourceOf(generation) is not { } source || source.RowSequenceVersion != rowSequenceVersion)
            {
                _menu = null;
                await SendStateAsync();
                return "{\"moved\":true}";
            }
            var declared = Declared(column)
                ?? throw new InvalidOperationException($"Internal: the browser opened the Context Menu on column '{column}', which the columns do not declare.");
            var context = new ContextMenuContext<TRow>(asked, column, declared.Type, ranges, rowSequenceVersion, CloseMenu);
            var commands = ContextCommands is { } answer ? answer(context).ToList() : [];
            _menu = (number, commands);
            return Json(json =>
            {
                json.WriteStartArray();
                foreach (var command in commands)
                {
                    json.WriteStartObject();
                    json.WriteString("id", command.Id);
                    json.WriteBoolean("enabled", command.Enabled);
                    if (ContextCommandLabel?.Invoke(command.Id) is { } words)
                        json.WriteString("label", words);
                    json.WriteEndObject();
                }
                json.WriteEndArray();
            });
        }, Answers: true, SendsState: false));
    }

    // The menu is the Script Core's, closed by its own keys and presses, and by a command run.
    private static void CloseMenu() =>
        throw new NotSupportedException("The Script Core's Context Menu closes itself as a command runs; a command does not close it (ADR-0421).");

    /// <summary>Runs the command at <paramref name="index"/> of the Context Menu numbered <paramref name="number"/>,
    /// pressed in the browser (ADR-0421), in its turn among the events. What it writes to the source crosses before
    /// the browser hears it ran, so the input the browser held behind it is taken against what it left.</summary>
    internal Task<string?> RunContextCommandAsync(long number, int index) => InTurnAsync(new Heard(async () =>
    {
        if (_menu is not { } menu || menu.Number != number)
            throw new InvalidOperationException(FormattableString.Invariant($"Internal: the browser ran a command of the Context Menu numbered {number}, which is not the last one it asked."));
        if (index < 0 || index >= menu.Commands.Count)
            throw new InvalidOperationException(FormattableString.Invariant($"Internal: the browser ran command {index} of a menu of {menu.Commands.Count}."));
        var command = menu.Commands[index];
        if (!command.Enabled)
            throw new InvalidOperationException($"Internal: the browser ran the command '{command.Id}', which the Consumer answered disabled.");
        // The menu closed as the command ran: what its commands hold is let go.
        _menu = null;
        await command.Invoke();
        return null;
    }, Answers: true, SendsState: true));

    /// <summary>The error step the browser numbered <paramref name="number"/> (ADR-0381 section 3), asked of
    /// <see cref="OnFindError"/> in its turn among the events, and written as the core reads a Find result. A step
    /// asked of a source since replaced, or under another order, is not handed to the Consumer, which would read
    /// positions in an order they were not taken in: it is answered as moved, after what the source owes the browser,
    /// which the browser takes in before it says the rows moved. A step the user gave up is not asked, and neither is
    /// one asked as the Consumer took <see cref="OnFindError"/> away, which is answered as withdrawn.</summary>
    internal Task<string?> FindErrorAsync(long number, int generation, JsonElement request)
    {
        var asked = new Validation.GridErrorStepRequest
        {
            Backward = request.GetProperty("backward").GetBoolean(),
            From = ScriptJson.Present(request, "from", out var from) ? ScriptJson.Cell(from) : null,
            Columns = ScriptJson.Texts(request.GetProperty("columns")),
            RowSequenceVersion = request.GetProperty("rowSequenceVersion").GetInt32(),
        };
        return InTurnAsync(new Heard(Answered(number, async cancelled =>
        {
            // Read in its turn: the Consumer may have taken it away, or handed another, since the browser asked.
            if (OnFindError is not { } find)
                return """{"withdrawn":true}""";
            Finding.GridFindResult? found = null;
            if (SourceOf(generation) is { } source && source.RowSequenceVersion == asked.RowSequenceVersion)
            {
                found = await find(asked, cancelled);
                cancelled.ThrowIfCancellationRequested();
            }
            return await FoundJsonAsync(found);
        }), Answers: true, SendsState: false));
    }

    /// <summary>The Error Count the browser numbered <paramref name="number"/> (ADR-0381 section 3's note of
    /// 2026-11-01), asked of <see cref="OnCountErrors"/> in its turn among the events, and answered aside, as a
    /// Selection Summary is: the events after it do not wait for its answer. One asked of a source since replaced, or
    /// under another order, is not handed to the Consumer and is answered as moved; the browser asks again under what
    /// it now holds. One asked as the Consumer took <see cref="OnCountErrors"/> away is answered as withdrawn.</summary>
    internal Task<string?> CountErrorsAsync(long number, int generation, JsonElement request)
    {
        var asked = new Validation.GridErrorCountRequest
        {
            Columns = ScriptJson.Texts(request.GetProperty("columns")),
            RowSequenceVersion = request.GetProperty("rowSequenceVersion").GetInt32(),
        };
        return InTurnAsync(new Heard(Answered(number, async cancelled =>
        {
            if (OnCountErrors is not { } count)
                return """{"withdrawn":true}""";
            if (SourceOf(generation) is not { } source || source.RowSequenceVersion != asked.RowSequenceVersion)
                return """{"moved":true}""";
            var counted = await count(asked, cancelled) ?? throw new InvalidOperationException("OnCountErrors answered no count (ADR-0381).");
            cancelled.ThrowIfCancellationRequested();
            if (counted.Count < 0 || counted.Hidden < 0 || counted.Hidden > counted.Count)
                throw new InvalidOperationException($"OnCountErrors answered {counted}: a count and a hidden count no more than it, neither below zero (ADR-0381).");
            return $$"""{"count":{{counted.Count}},"hidden":{{counted.Hidden}}}""";
        }), Answers: true, SendsState: false, Aside: true));
    }

    /// <summary>The Find step the browser numbered <paramref name="number"/> (ADR-0055), asked of the source's
    /// <see cref="IGridSource{TRow}.FindAsync"/> in its turn among the events, as an error step is asked of
    /// <see cref="OnFindError"/>: one asked of a source since replaced, or under another order, is answered as moved,
    /// after what the source owes the browser. <see cref="IGridSource{TRow}.CanFind"/> is read once for each source, as
    /// it is handed to the browser.</summary>
    internal Task<string?> FindAsync(long number, int generation, JsonElement request)
    {
        var asked = new Finding.GridFindRequest
        {
            Text = ScriptJson.Text(request, "text"),
            MatchCase = request.GetProperty("matchCase").GetBoolean(),
            WholeCell = request.GetProperty("wholeCell").GetBoolean(),
            Backward = request.GetProperty("backward").GetBoolean(),
            From = ScriptJson.Present(request, "from", out var from) ? ScriptJson.Cell(from) : null,
            Scope = ScriptJson.Present(request, "scope", out var scope) ? ScriptJson.Ranges(scope) : null,
            Columns = ScriptJson.Texts(request.GetProperty("columns")),
            RowSequenceVersion = request.GetProperty("rowSequenceVersion").GetInt32(),
        };
        return InTurnAsync(new Heard(Answered(number, async cancelled =>
        {
            Finding.GridFindResult? found = null;
            if (SourceOf(generation) is { } source && source.RowSequenceVersion == asked.RowSequenceVersion)
            {
                // The browser was told CanFind once, as the source was handed over: a source that stops searching
                // while it stands is said, never answered as "none found" or as rows that moved.
                if (!source.CanFind)
                    throw new InvalidOperationException($"{source.GetType().Name} stopped answering Find (CanFind is false) after the grid was told it searches: "
                        + "ExGrid over the Script Core reads CanFind once for each source it is handed (ADR-0055).");
                found = await source.FindAsync(asked, cancelled);
                cancelled.ThrowIfCancellationRequested();
            }
            return await FoundJsonAsync(found);
        }), Answers: true, SendsState: false));
    }

    /// <summary>The page of a Find All the browser numbered <paramref name="number"/> (ADR-0470), asked of the source's
    /// <see cref="IGridSource{TRow}.FindAllAsync"/> in its turn among the events, as a Find step is: one asked of a
    /// source since replaced, or under another order, is answered as moved, after what the source owes the browser.
    /// <see cref="IGridSource{TRow}.CanFindAll"/> is read once for each source, as it is handed to the browser.</summary>
    internal Task<string?> FindAllAsync(long number, int generation, JsonElement request)
    {
        var asked = new Finding.GridFindAllRequest
        {
            Text = ScriptJson.Text(request, "text"),
            MatchCase = request.GetProperty("matchCase").GetBoolean(),
            WholeCell = request.GetProperty("wholeCell").GetBoolean(),
            Scope = ScriptJson.Present(request, "scope", out var scope) ? ScriptJson.Ranges(scope) : null,
            Columns = ScriptJson.Texts(request.GetProperty("columns")),
            RowSequenceVersion = request.GetProperty("rowSequenceVersion").GetInt32(),
            Start = request.GetProperty("start").GetInt32(),
            Count = request.GetProperty("count").GetInt32(),
        };
        return InTurnAsync(new Heard(Answered(number, async cancelled =>
        {
            Finding.GridFindAllPage? page = null;
            if (SourceOf(generation) is { } source && source.RowSequenceVersion == asked.RowSequenceVersion)
            {
                if (!source.CanFindAll)
                    throw new InvalidOperationException($"{source.GetType().Name} stopped answering Find All (CanFindAll is false) after the grid was told it "
                        + "lists every match: ExGrid over the Script Core reads CanFindAll once for each source it is handed (ADR-0470).");
                page = await source.FindAllAsync(asked, cancelled);
                cancelled.ThrowIfCancellationRequested();
            }
            if (_attached)
                await SendUpdateAsync();
            return Json(json =>
            {
                json.WriteStartObject();
                if (page is null)
                {
                    json.WriteBoolean("moved", true);
                }
                else
                {
                    json.WriteNumber("total", page.Total);
                    json.WriteNumber("rowSequenceVersion", page.RowSequenceVersion);
                    json.WriteStartArray("matches");
                    foreach (var match in page.Matches)
                    {
                        json.WriteStartObject();
                        json.WriteNumber("row", match.Row);
                        json.WriteString("column", match.Column);
                        json.WriteString("text", match.Text);
                        if (match.RowLabel is { } label)
                            json.WriteString("rowLabel", label);
                        json.WriteEndObject();
                    }
                    json.WriteEndArray();
                }
                json.WriteEndObject();
            });
        }), Answers: true, SendsState: false));
    }

    /// <summary>A step's answer as the core reads a Find result, or moved where it was not asked. The browser judges
    /// the answer against the source it holds when the answer lands: what changed before it, or while the source or
    /// the Consumer read, crosses ahead of it.</summary>
    private async Task<string?> FoundJsonAsync(Finding.GridFindResult? found)
    {
        if (_attached)
            await SendUpdateAsync();
        return Json(json =>
        {
            json.WriteStartObject();
            if (found is null)
            {
                json.WriteBoolean("moved", true);
            }
            else
            {
                json.WriteBoolean("found", found.IsFound);
                if (found.IsFound)
                {
                    json.WriteNumber("row", found.Row);
                    json.WriteString("column", found.Column);
                }
            }
            json.WriteEndObject();
        });
    }

    /// <summary>The user cancelled the commit numbered <paramref name="number"/> with Escape (ADR-0380 section 3), heard
    /// as it arrives and not in its turn, so a call whose arguments are still crossing is never asked of the Consumer
    /// (ADR-0240 section 12). One already answered is not held any more, and nothing is left to call off.</summary>
    internal void CancelAnswer(long number)
    {
        if (_answers.TryGetValue(number, out var answering))
            answering.Cancel();
        else if (number > _answersRegistered)
            _cancelledAhead.Add(number);
    }

    /// <summary>The browser's input numbered <paramref name="input"/> reached the grid, in its turn (ADR-0240 section
    /// 11). Every number the browser sent before it arrives first, over the one connection, so a number between the last
    /// that arrived and this one was sent while the Server circuit was down, and never will.</summary>
    internal void Reached(long input)
    {
        if (input <= _inputsReached)
            throw new InvalidOperationException(FormattableString.Invariant($"Internal: the browser's input {input} arrived after its input {_inputsReached}."));
        var first = _inputsReached + 1;
        _inputsReached = input;
        if (first < input)
            InputsLost(first, input - 1);
    }

    /// <summary>The browser had sent every numbered input up to <paramref name="input"/> as the user made another behind
    /// one still unanswered (ADR-0240 section 11): a number that has not arrived by now never will.</summary>
    internal void InputsSent(long input)
    {
        if (input <= _inputsReached)
            return;
        var first = _inputsReached + 1;
        _inputsReached = input;
        InputsLost(first, input);
    }

    // The inputs numbered first to last never reached the grid: void, never replayed against whatever stands now. The
    // browser ends what waits on them and tells the user, in the grid's words (KeyRefusalLabelIds.LostOnTheWay).
    private void InputsLost(long first, long last)
    {
        var words = WordsOf(KeyRefusalLabelIds.LostOnTheWay);
        _ = TellInputsLostAsync(first, last, words);
    }

    private async Task TellInputsLostAsync(long first, long last, string words)
    {
        if (_grid is not { } grid || _disposed)
            return;
        try
        {
            await grid.InvokeVoidAsync("inputsLost", first, last, words);
        }
        catch (Exception ex) when (ex is JSDisconnectedException or ObjectDisposedException or OperationCanceledException)
        {
            // The grid or the circuit is gone: nothing waits on the lost inputs any more.
        }
        catch (Exception ex)
        {
            // The browser refused the numbers: the two sides disagree on what crossed, which the error UI says.
            await DispatchExceptionAsync(ex);
        }
    }

    private static Func<Task<string?>> Unanswered(Func<Task> hand) => async () =>
    {
        await hand();
        return null;
    };

    /// <summary>An answer the browser numbered <paramref name="number"/> and waits on, registered now, as its call
    /// arrives, so the cancel the browser sends after it finds it whenever its turn comes. One the user cancelled
    /// before its turn is never asked of the Consumer, and one whose Consumer gives up on the token, as the token
    /// asks, is answered as cancelled, with <paramref name="cancelledAnswer"/>: the browser reads no answer to a question,
    /// and a write's says that nothing was written, where the cancel came too late to stop a handler that had answered
    /// is the handler's answer (ADR-0380 section 3, ED-34).</summary>
    private Func<Task<string?>> Answered(long number, Func<CancellationToken, Task<string?>> answer, string? cancelledAnswer = null)
    {
        var answering = new CancellationTokenSource();
        if (!_answers.TryAdd(number, answering))
        {
            answering.Dispose();
            throw new InvalidOperationException(FormattableString.Invariant($"Internal: the browser numbered two answers {number}."));
        }
        _answersRegistered = Math.Max(_answersRegistered, number);
        if (_cancelledAhead.Remove(number))
            answering.Cancel();
        // Answers register in the order the browser numbered them: a cancel ahead of a number below this one names a
        // call that never registered, lost on the way or answered without an answer, and none will.
        _cancelledAhead.RemoveWhere(ahead => ahead < number);
        return async () =>
        {
            try
            {
                if (answering.IsCancellationRequested)
                    return cancelledAnswer;
                return await answer(answering.Token);
            }
            catch (OperationCanceledException) when (answering.IsCancellationRequested)
            {
                return cancelledAnswer;
            }
            finally
            {
                _answers.Remove(number);
                answering.Dispose();
            }
        };
    }

    private async Task<string?> InTurnAsync(Heard heard)
    {
        await InvokeAsync(async () =>
        {
            _heard.Enqueue(heard);
            if (_hearing)
                return;
            _hearing = true;
            try
            {
                while (_heard.TryDequeue(out var next))
                {
                    if (next.Aside && !_disposed)
                    {
                        _ = AnswerAsideAsync(next);
                        continue;
                    }
                    try
                    {
                        if (_disposed)
                            continue;
                        var answer = await HandledAsEvent(next.Hand);
                        // What the handler wrote is sent before the event's answer, which the connection delivers after
                        // it, and its own reply is not waited on: an event the browser raised behind this one is handed
                        // to the Consumer now, not a round trip later, so a control of the Consumer's outside the grid,
                        // pressed after both, hears both (ADR-0240's note of 2026-10-19, RI-13).
                        if (next.SendsState && _attached)
                            _ = StateSentAsync();
                        next.Done.TrySetResult(answer);
                    }
                    catch (Exception ex) when (ClosingCircuit.Ended(ex, _disposed))
                    {
                        // The circuit is gone, and the browser that raised the event with it: nobody is left to tell
                        // (ADR-0451).
                    }
                    catch (Exception ex)
                    {
                        await DispatchExceptionAsync(ex);
                        if (next.Answers)
                            next.Done.TrySetException(ex);
                    }
                    finally
                    {
                        next.Done.TrySetResult(null);
                    }
                }
            }
            finally
            {
                _hearing = false;
            }
        });
        return await heard.Done.Task;
    }

    // A question asked in its turn, whose answer the turns after it do not wait for: a Consumer slow to answer, or one
    // that keeps answering a question the user replaced, holds no event and no later question behind it (ADR-0130).
    // Asked before this returns, so the questions and events after it are asked after it.
    private async Task AnswerAsideAsync(Heard heard)
    {
        try
        {
            heard.Done.TrySetResult(await heard.Hand());
        }
        catch (Exception ex) when (ClosingCircuit.Ended(ex, _disposed))
        {
            // The circuit is gone, and the browser that asked with it: nobody is left to answer (ADR-0451).
        }
        catch (Exception ex)
        {
            await DispatchExceptionAsync(ex);
            if (heard.Answers)
                heard.Done.TrySetException(ex);
        }
        finally
        {
            heard.Done.TrySetResult(null);
        }
    }

    // Each intent carries the token the user's cancel cancels (ADR-0380 section 3): a handler that has not written
    // when it is cancelled writes nothing.
    private Func<Task<string?>> PrepareEdit(JsonElement payload)
    {
        var row = _rows.RowOf(payload.GetProperty("row").GetInt64());
        var column = Text(payload, "column");
        var value = Text(payload, "value");
        var seen = Text(payload, "seenText");
        var replaced = Text(payload, "replacedText");
        var isRead = ScriptJson.EntryRead(payload, out var read);
        return Answered(payload.GetProperty("answer").GetInt64(), async cancelled =>
        {
            var intent = new GridEditIntent<TRow>(row, column, value)
            {
                SeenText = seen, ReplacedText = replaced, IsRead = isRead, Read = read, CancellationToken = cancelled,
            };
            await AsOneStepAsync(() => OnEdit.InvokeAsync(intent));
            return WriteAnswer(intent.RefusalMessage);
        }, WriteCancelled);
    }

    private Func<Task<string?>> PreparePaste(JsonElement payload)
    {
        var source = payload.GetProperty("source");
        var plan = new PastePlan(ScriptJson.Ranges(payload.GetProperty("targets")),
            new PasteShape(source.GetProperty("rows").GetInt32(), source.GetProperty("columns").GetInt32()));
        IReadOnlyList<IReadOnlyList<string>> values = [.. payload.GetProperty("values").EnumerateArray().Select(ScriptJson.Texts)];
        var version = payload.GetProperty("rowSequenceVersion").GetInt32();
        IReadOnlyList<IReadOnlyList<PasteFieldOrigin>> origins = [.. payload.GetProperty("origins").EnumerateArray()
            .Select(row => (IReadOnlyList<PasteFieldOrigin>)[.. row.EnumerateArray().Select(ScriptJson.Member<PasteFieldOrigin>)])];
        var fillSource = ScriptJson.Present(payload, "fillSource", out var fill) ? ScriptJson.Range(fill) : (SelectionRange?)null;
        var enteredAt = ScriptJson.Present(payload, "enteredAt", out var entered) ? ScriptJson.Cell(entered) : (CellPosition?)null;
        IReadOnlyList<IReadOnlyList<string?>>? marks = ScriptJson.Present(payload, "marks", out var marked)
            ? [.. marked.EnumerateArray().Select(ScriptJson.TextsOrNulls)] : null;
        return Answered(payload.GetProperty("answer").GetInt64(), async cancelled =>
        {
            var intent = new GridPasteIntent(plan, values, version, origins, fillSource, enteredAt, marks) { CancellationToken = cancelled };
            await AsOneStepAsync(() => OnPaste.InvokeAsync(intent));
            return WriteAnswer(intent.IsRefused ? "" : null);
        }, WriteCancelled);
    }

    private Func<Task<string?>> PrepareFill(JsonElement payload)
    {
        var source = ScriptJson.Range(payload.GetProperty("source"));
        var extension = new FillExtension(ScriptJson.Range(payload.GetProperty("target")), ScriptJson.Member<GridDirection>(payload.GetProperty("direction")));
        var version = payload.GetProperty("rowSequenceVersion").GetInt32();
        return Answered(payload.GetProperty("answer").GetInt64(), async cancelled =>
        {
            var intent = new GridFillIntent(source, extension, version) { CancellationToken = cancelled };
            await AsOneStepAsync(() => OnFill.InvokeAsync(intent));
            return WriteAnswer(intent.IsRefused ? "" : null);
        }, WriteCancelled);
    }

    // What the Consumer said it added is answered by position, read in the source as the handler leaves it: the browser
    // holds a slice of the rows, and the state that holds them crosses before this answer (ADR-0858).
    private Func<Task<string?>> PrepareInsertRows(JsonElement payload)
    {
        var beside = ScriptJson.Present(payload, "beside", out var id) ? _rows.RowOf(id.GetInt64()) : null;
        var intent = new GridInsertRowsIntent<TRow>(ScriptJson.Member<RowSide>(payload.GetProperty("side")), beside,
            payload.GetProperty("position").GetInt32(), payload.GetProperty("count").GetInt32(), payload.GetProperty("rowSequenceVersion").GetInt32());
        return async () =>
        {
            await AsOneStepAsync(() => OnInsertRows.InvokeAsync(intent));
            if (intent.AddedPlace is { } place)
                return RowsAnswer(place.Position, place.Count, place.Hidden);
            if (intent.AddedRows is not { } added)
                return null;
            var rows = new HashSet<object>(added, ReferenceEqualityComparer.Instance);
            int? first = null;
            var shown = 0;
            if (_source is { } source)
            {
                for (var i = 0; i < source.Window.Count; i++)
                {
                    if (!rows.Contains(source.Window[i]))
                        continue;
                    first ??= source.WindowStart + i;
                    shown++;
                }
                // A source that fetches may hold a row outside its Window: only one that has every row can say one is hidden.
                return first is null && source is not InMemoryGridSource<TRow>
                    ? RowsAnswer(intent.Position, rows.Count, hidden: false)
                    : RowsAnswer(first, rows.Count, source is InMemoryGridSource<TRow> && shown < rows.Count);
            }
            return null;
        };

        static string RowsAnswer(int? position, int count, bool hidden) => Json(json =>
        {
            json.WriteStartObject();
            if (position is { } at)
                json.WriteNumber("position", at);
            else
                json.WriteNull("position");
            json.WriteNumber("count", count);
            json.WriteBoolean("hidden", hidden);
            json.WriteEndObject();
        });
    }

    private Func<Task<string?>> PrepareDeleteRows(JsonElement payload)
    {
        IReadOnlyList<RowRange> ranges = [.. payload.GetProperty("ranges").EnumerateArray()
            .Select(range => new RowRange(range.GetProperty("start").GetInt32(), range.GetProperty("count").GetInt32()))];
        var intent = new GridDeleteRowsIntent(ranges, payload.GetProperty("rowSequenceVersion").GetInt32());
        return async () =>
        {
            await AsOneStepAsync(() => OnDeleteRows.InvokeAsync(intent));
            return intent.DeletedCount is not { } count ? null : Json(json =>
            {
                json.WriteStartObject();
                json.WriteNumber("count", count);
                json.WriteEndObject();
            });
        };
    }

    /// <summary>A write the user cancelled that was not handed to the Consumer, or whose handler gave up on the token:
    /// nothing was written (ADR-0380 section 3).</summary>
    private const string WriteCancelled = """{"cancelled":true}""";

    /// <summary>What an edit, a paste or a fill the Consumer heard is answered with: taken, or refused with its
    /// sentence, empty for a paste or a fill. Told apart from <see cref="WriteCancelled"/>, so the browser says which
    /// happened when the user's cancel came after the handler had answered (ADR-0380 section 3, ED-34).</summary>
    private static string WriteAnswer(string? refusal) => refusal is null
        ? """{"taken":true}"""
        : Json(json =>
        {
            json.WriteStartObject();
            json.WriteString("refused", refusal);
            json.WriteEndObject();
        });

    // A Stretch-height grid whose parent gives it no height, as the core heard it: once, until a real height arrives
    // (ADR-0028, "A parent with no height is named"). Named through the host's logger, never thrown, because a layout
    // can pass through this state.
    private Task NameAParentWithoutHeight()
    {
        Logger.LogWarning(
            "ExGrid: ViewportHeight is Stretch, but the grid's parent gives it no height, so it is only as tall as its header " +
            "and no row can be painted. Give the parent a definite height: pixels, a percentage of something definite, " +
            "a grid track, or a flex item with min-height: 0 (ADR-0028).");
        return Task.CompletedTask;
    }

    private Func<Task> Prepare(string kind, JsonElement payload)
    {
        switch (kind)
        {
            case "selectionChanged":
            {
                var selection = ScriptJson.Selection(payload);
                return () => SelectionChanged.InvokeAsync(selection);
            }
            case "clear":
            {
                var intent = new GridClearIntent(ScriptJson.Ranges(payload.GetProperty("targets")), payload.GetProperty("rowSequenceVersion").GetInt32());
                return () => AsOneStepAsync(() => OnClear.InvokeAsync(intent));
            }
            case "undo":
                return () => OnUndo.InvokeAsync();
            case "redo":
                return () => OnRedo.InvokeAsync();
            case "refused":
            {
                var refusal = RefusalOf(payload);
                return () => OnRefused.InvokeAsync(refusal);
            }
            case "columnWidthChanged":
            {
                var change = new ColumnWidthChange(Text(payload, "column"), payload.GetProperty("widthPx").GetDouble());
                return () => OnColumnWidthChanged.InvokeAsync(change);
            }
            case "computedColumnChanged":
            {
                string? format = payload.TryGetProperty("format", out var code) ? code.GetString() : null;
                ComputedColumnChange change = Text(payload, "kind") switch
                {
                    "add" => new ComputedColumnAdded(Text(payload, "header"), Text(payload, "formula"), format, Text(payload, "after")),
                    "change" => new ComputedColumnEdited(Text(payload, "name"), Text(payload, "header"), Text(payload, "formula"), format),
                    "remove" => new ComputedColumnRemoved(Text(payload, "name")),
                    var other => throw new InvalidOperationException($"Internal: the Script Core sent '{other}', which is no change to a Computed Column."),
                };
                return () => OnComputedColumnChanged.InvokeAsync(change);
            }
            case "rowHeightChanged":
            {
                var rows = payload.GetProperty("rows").EnumerateArray()
                    .Select(run => new RowRange(run.GetProperty("start").GetInt32(), run.GetProperty("count").GetInt32())).ToArray();
                double? heightPx = payload.TryGetProperty("heightPx", out var px) ? px.GetDouble() : null;
                var change = new RowHeightChange(rows, heightPx, payload.GetProperty("rowSequenceVersion").GetInt32());
                return () => OnRowHeightChanged.InvokeAsync(change);
            }
            case "columnOrderChanged":
            {
                var order = ScriptJson.Texts(payload);
                return () => OnColumnOrderChanged.InvokeAsync(order);
            }
            case "groupedByChanged":
            {
                var groupedBy = ScriptJson.Texts(payload);
                return () => OnGroupedByChanged.InvokeAsync(groupedBy);
            }
            case "columnsChosen":
            {
                var chosen = new ColumnsChosen(
                    ScriptJson.Texts(payload.GetProperty("columns")), ScriptJson.Texts(payload.GetProperty("order")), payload.GetProperty("pinnedCount").GetInt32(),
                    payload.TryGetProperty("pinnedTrailingCount", out var trailing) ? trailing.GetInt32() : 0);
                return () => OnColumnsChosen.InvokeAsync(chosen);
            }
            case "columnHidden":
            {
                var column = payload.GetString() ?? throw new InvalidOperationException("Internal: a column hidden without its name.");
                return () => OnColumnHidden.InvokeAsync(column);
            }
            case "pinnedCountChanged":
            {
                var count = payload.GetInt32();
                return () => OnPinnedCountChanged.InvokeAsync(count);
            }
            case "pinnedTrailingCountChanged":
            {
                var count = payload.GetInt32();
                return () => OnPinnedTrailingCountChanged.InvokeAsync(count);
            }
            case "headerGroupToggled":
            {
                var focusColumn = payload.TryGetProperty("focusColumn", out var named) ? named.GetString() : null;
                var toggle = new HeaderGroupToggle(Text(payload, "id"), payload.GetProperty("expanded").GetBoolean(), focusColumn);
                return () => OnHeaderGroupToggled.InvokeAsync(toggle);
            }
            case "rowToggled":
            {
                var toggle = new RowToggled<TRow>(_rows.RowOf(payload.GetProperty("row").GetInt64()), payload.GetProperty("open").GetBoolean());
                return () => OnRowToggled.InvokeAsync(toggle);
            }
            case "editingChanged":
            {
                var open = payload.GetBoolean();
                return () => OnEditingChanged.InvokeAsync(open);
            }
            case "editDiscarded":
            {
                var reason = ScriptJson.Member<EditDiscardReason>(payload);
                return () => OnEditDiscarded.InvokeAsync(reason);
            }
            case "editNotOpened":
            {
                var cell = ScriptJson.Cell(payload);
                return () => OnEditNotOpened.InvokeAsync(cell);
            }
            case "cellDoubleClick":
            {
                var cell = ScriptJson.Cell(payload);
                return () => OnCellDoubleClick.InvokeAsync(cell);
            }
            case "leave":
                return () => OnLeave.InvokeAsync();
            case "parentWithoutHeight":
                return NameAParentWithoutHeight;
            case "fontProblem":
            {
                var problem = ScriptMetricsJson.ReadFontProblem(payload);
                return () => OnFontProblem.InvokeAsync(problem);
            }
            case "overwriteNotice":
            {
                var notice = new GridOverwriteNotice(
                    ScriptJson.Cell(payload.GetProperty("cell")), Text(payload, "column"), Text(payload, "seenText"), Text(payload, "replacedText"));
                return () => OnOverwriteNotice.InvokeAsync(notice);
            }
            case "action":
            {
                var action = new GridActionEventArgs<TRow>(
                    _rows.RowOf(payload.GetProperty("row").GetInt64()), Text(payload, "column"), Text(payload, "action"));
                // Asked again of the column as it is declared now (ADR-0020's note of 2026-12-10): the browser judged
                // the press by what crossed with the row, and a rule handed over since, whose rows had not reached it
                // when the press was made, withholds the action whenever the press arrives (principle 6).
                if (Declared(action.ColumnName) is { ActionAvailable: { } available } declared
                    && declared.Actions.FirstOrDefault(each => each.Name == action.ActionName) is { } pressed
                    && !available(action.Row, pressed))
                {
                    var refusal = new GridRefusal<TRow>.Action(ActionRefusalReason.ActionWithheld, action.Row, action.ColumnName, action.ActionName);
                    return () => OnRefused.InvokeAsync(refusal);
                }
                return () => AsOneStepAsync(() => OnAction.InvokeAsync(action));
            }
            case "nameBoxEntered":
            {
                var typed = payload.GetString() ?? throw new InvalidOperationException("Internal: Enter in the Name Box without its text.");
                return () => OnNameBoxEntered.InvokeAsync(typed);
            }
            case "referenceKeyColoursChanged":
            {
                IReadOnlyList<ReferenceKeyColour> keys = [.. payload.EnumerateArray().Select(key =>
                    new ReferenceKeyColour(Text(key, "key"), ReferenceColour.Reported(key.GetProperty("colour").GetInt32())))];
                return () => OnReferenceKeyColoursChanged.InvokeAsync(keys);
            }
            default:
                throw new InvalidOperationException($"Internal: the Script Core raised '{kind}', which the adapter does not hear.");
        }
    }

    private GridRefusal<TRow> RefusalOf(JsonElement payload)
    {
        var reason = payload.GetProperty("reason");
        return Text(payload, "kind") switch
        {
            "copy" => new GridRefusal<TRow>.Copy(ScriptJson.Member<CopyRefusalReason>(reason)),
            "paste" => new GridRefusal<TRow>.Paste(ScriptJson.Member<PasteRefusalReason>(reason)),
            "commit" => new GridRefusal<TRow>.Commit(ScriptJson.Member<CommitRefusalReason>(reason), ScriptJson.Cell(payload.GetProperty("cell")), Text(payload, "column")),
            "find" => new GridRefusal<TRow>.Find(ScriptJson.Member<Finding.FindRefusalReason>(reason)),
            "mark" => new GridRefusal<TRow>.Mark(ScriptJson.Member<Rows.MarkRefusalReason>(reason)),
            "rows" => new GridRefusal<TRow>.Rows(ScriptJson.Member<RowsRefusalReason>(reason)),
            "placement" => new GridRefusal<TRow>.Placement(ScriptJson.Member<PlacementRefusalReason>(reason)),
            "action" => new GridRefusal<TRow>.Action(ScriptJson.Member<ActionRefusalReason>(reason),
                ScriptJson.Present(payload, "row", out var row) ? _rows.RowOf(row.GetInt64()) : null,
                Text(payload, "column"), Text(payload, "action")),
            "rowToggle" => new GridRefusal<TRow>.RowToggle(ScriptJson.Member<ActionRefusalReason>(reason),
                ScriptJson.Present(payload, "row", out var toggled) ? _rows.RowOf(toggled.GetInt64()) : null, Text(payload, "column")),
            var other => throw new InvalidOperationException($"Internal: the Script Core refused a gesture of the kind '{other}'."),
        };
    }

    private static string Text(JsonElement json, string name) => ScriptJson.Text(json, name);

    /// <inheritdoc />
    public async ValueTask DisposeAsync()
    {
        if (_disposed)
            return;
        _disposed = true;
        Calls.Stopped();
        if (_source is not null)
        {
            _source.StateChanged -= OnSourceChanged;
            LetGoOfRowFit(_source);
            (_source as IBindsToOneCircuit)?.Binding.Detach(this);
        }
        LetGoOfSurface();
        // A question's continuation may run inside Cancel and take itself off the list.
        foreach (var asked in _asked.Values.ToArray())
            asked.Cancel();
        _rowsOwed.Clear();
        foreach (var answering in _answers.Values.ToArray())
            answering.Cancel();
        CancelWorks();
        VoidClaims();
        // While it attaches, the grid it makes is stopped once it is made, and the bridge let go after it.
        if (_attaching)
            return;
        await ReleaseAsync(_grid, _module);
        _bridge?.Dispose();
    }

    /// <summary>Stops the browser's grid, and lets go what .NET holds of the browser.</summary>
    private static async Task ReleaseAsync(IJSObjectReference? grid, IJSObjectReference? module)
    {
        try
        {
            if (grid is not null)
            {
                await grid.InvokeVoidAsync("dispose");
                await grid.DisposeAsync();
            }
            if (module is not null)
                await module.DisposeAsync();
        }
        catch (Exception ex) when (ex is JSDisconnectedException or OperationCanceledException)
        {
            // The circuit is gone, or is closing and has called off what it had sent the browser, and the browser's
            // grid goes with it: nothing is left there to stop.
        }
    }
}
