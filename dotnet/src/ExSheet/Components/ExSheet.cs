using System.Buffers;
using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json;
using ExGrid;
using ExGrid.Chrome;
using ExGrid.Components;
using ExGrid.Selection;
using ExGrid.Summarizing;
using ExSheet.Engine;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Rendering;
using Microsoft.JSInterop;

namespace ExSheet.Components;

/// <summary>
/// A general-purpose Excel-like sheet for Blazor, drawn by ExSheet's Script Core (ADR-0370 section 1): Blazor's
/// Framework Adapter over <c>@ex-grid/sheet</c>. The component renders one element, the Sheet's root, mounts the
/// Script Core on it, hands it its parameters as options and its documents as the JSON both engines read and write,
/// and raises the Sheet's events as <see cref="EventCallback"/>s. It holds no state of the Sheet's, draws nothing
/// inside the root and decides nothing: the Workbook, its Formulas and what each input means are the Script Core's,
/// in the browser, on both hosting models.
/// </summary>
/// <remarks>
/// <para>It replaced the Razor component drawn in .NET, under the same parameter names and defaults (ADR-0370 section 6,
/// step 3).</para>
/// <para>Not carried yet, and so not offered: the Sheet Tabs' menu and the find panel of an
/// <see cref="ISheetChrome"/>. What the Sheet knows is in the browser, so asking it is awaited: <see cref="CellFormatAtAsync(CellAddress)"/> and <see cref="LinkedTablesAsync"/>;
/// and <see cref="SetCellFormatFromFocusAsync"/>, which reads the Focus cell in one round trip and sets its change in
/// another, refuses a change whose Selection moved between them.</para>
/// </remarks>
public sealed partial class ExSheet : ComponentBase, IAsyncDisposable
{
    /// <summary>The script's address under the application's base: the package's minified Script Core and bridge.</summary>
    private const string ScriptPath = "_content/ExSheet/ex-sheet.min.js";

    [Inject] private IJSRuntime JS { get; set; } = default!;

    /// <summary>
    /// The Sheet Document to show (ADR-0048). Handing over a different document replaces the Sheet and clears the undo
    /// stack; handing back a document this component raised through <see cref="DocumentChanged"/> — as binding
    /// <c>Document</c> two ways does — changes nothing, unless a document of the Consumer's reached the Sheet after it.
    /// Null is an empty Sheet in <see cref="Culture"/>.
    /// </summary>
    [Parameter] public SheetDocument? Document { get; set; }

    /// <summary>
    /// The Workbook Document to show (ADR-0331): every Sheet behind a Sheet Tab, the one it records as shown in front.
    /// It acts as <see cref="Document"/> does, and the two are not set together.
    /// </summary>
    /// <exception cref="InvalidOperationException">Both <see cref="Document"/> and this are set.</exception>
    [Parameter] public WorkbookDocument? Workbook { get; set; }

    /// <summary>Raised after every change to the Workbook with its Workbook Document (ADR-0331). The application
    /// persists it; ExSheet never does.</summary>
    [Parameter] public EventCallback<WorkbookDocument> WorkbookChanged { get; set; }

    /// <summary>Raised after every change to the Sheet with its Sheet Document — Entries, never Values (ADR-0048) —
    /// while the Workbook holds one Sheet, before <see cref="WorkbookChanged"/>; with several, only
    /// <see cref="WorkbookChanged"/> is raised.</summary>
    [Parameter] public EventCallback<SheetDocument> DocumentChanged { get; set; }

    /// <summary>Raised after a Sheet is added, deleted, renamed, moved or copied, by the user or by an undo or redo of
    /// one, with the Sheets' names before and after (ADR-0331 §6).</summary>
    [Parameter] public EventCallback<SheetsChange> SheetsChanged { get; set; }

    /// <summary>
    /// The declared culture of a Sheet started empty: how typed constants are read and how Values are shown (ADR-0048).
    /// A document carries its own. Null is the current culture when the Sheet is created. Changing it on a live Sheet is
    /// refused by name: Entries already typed would not be read again.
    /// </summary>
    [Parameter] public CultureInfo? Culture { get; set; }

    /// <summary>How many leading columns are pinned, for every Sheet (ADR-0046). Set, it or <see cref="PinnedRowCount"/>
    /// fixes the panes: the Sheets' own Frozen Panes are still recorded and saved, but not shown, and Freeze Panes is
    /// offered to no user (ADR-0730 section 3); an axis left null then pins nothing. Null with
    /// <see cref="PinnedRowCount"/>, the default, each Sheet shows its own Frozen Panes.</summary>
    [Parameter] public int? PinnedColumnCount { get; set; }

    /// <summary>How many leading rows are pinned, for every Sheet; with <see cref="PinnedColumnCount"/>, the Consumer's
    /// panes (ADR-0730 section 3). Null, the default, leaves the rows to each Sheet's Frozen Panes unless
    /// <see cref="PinnedColumnCount"/> is set.</summary>
    [Parameter] public int? PinnedRowCount { get; set; }

    /// <summary>Every row's height, in pixels (ADR-0013/0046); a height at which Excel's rows do not fit under the
    /// browser's scroll ceiling is refused by name (SH-3).</summary>
    [Parameter] public double RowHeight { get; set; } = DefaultRowHeightPx;

    /// <summary>Every row's height, in pixels, when <see cref="RowHeight"/> is not given: Excel's at 100% zoom.</summary>
    public const double DefaultRowHeightPx = 28;

    /// <summary>The font the cells paint in, any size and any family (ADR-0630): a part given beats the Wrapper's, which
    /// beats the Density's size and the stylesheet's family. The browser measures it once per size, family and page;
    /// the columns are measured in its characters, so a column of 8.43 characters is 8.43 of its digits, measured again
    /// when a face of it loads, and <c>####</c> is judged by its widths. The size is refused where its line, 1.2 times
    /// the size, is taller than <see cref="RowHeight"/>. None unless set.</summary>
    [Parameter] public GridFont? Font { get; set; }

    /// <summary>Hears that a face of <see cref="Font"/>'s family failed to load (ADR-0630 section 4): the cells stay on
    /// the face the browser paints instead, measured.</summary>
    [Parameter] public EventCallback<GridFontProblem> OnFontProblem { get; set; }

    /// <summary>
    /// The functions the application has for the Sheet's Formulas (CONTEXT.md, Custom Function; ADR-0843), beside Excel's,
    /// each computed by a function of the application's own script. Completion lists them and the argument hint names their
    /// arguments. The Sheet is shown once their modules have loaded, and one that cannot be had fails the component by name.
    /// They are set as the Sheet is made, and stay declared through every document and file it opens; other ones given later
    /// are refused. They are code, never part of a document. None unless set.
    /// </summary>
    [Parameter] public IReadOnlyList<SheetFunction> Functions { get; set; } = [];

    /// <summary>Hears what one of <see cref="Functions"/> threw as a Formula called it, or that it answered what is no Value
    /// (ADR-0843): the Formula's cell shows <c>#VALUE!</c>, which no <c>IFERROR</c> catches. The first failure of each
    /// function is heard after the change that called it. Unheard, the browser's console shows it.</summary>
    [Parameter] public EventCallback<SheetFunctionFailure> OnFunctionFailed { get; set; }

    /// <summary>
    /// The typefaces Format Cells' Font tab and the Toolbar's <see cref="FontNameItem"/> list after the Workbook's Normal Font
    /// (ADR-0875), in place of ExSheet's own list: the names the Workbook already uses and a few that come with Windows. A
    /// browser does not say which typefaces a computer has, so an application that brings its own names them here. Any other
    /// name can still be typed into Format Cells, and what a document names is kept. None unless set.
    /// </summary>
    [Parameter] public IReadOnlyList<string>? FontNames { get; set; }

    /// <summary>
    /// How many rows and columns every Sheet holds (ADR-0460); null is Excel's 1,048,576 by 16,384. Every move stops at
    /// its edge, and a paste, a fill or an insertion that would put an Entry past it is refused by name, never cut; a
    /// spilled array that would pass it is <c>#SPILL!</c>. A document with an Entry past it is refused when it is
    /// opened, and a smaller size given later that would leave one outside, or while a cell is edited, is refused, the
    /// Sheet keeping the size it had; a smaller size taken empties the undo stack. It is the screen's, not the
    /// document's: it is not saved.
    /// </summary>
    [Parameter] public SheetSize? SheetSize { get; set; }

    // What a Wrapper's paper hands down (ADR-0030): the cells are painted in its font, so the Sheet measures its columns
    // and decides what fits in that font's widths, at its Density. Private: a cascade a Consumer never writes.
    [CascadingParameter] private GridPresentationDefaults? Presentation { get; set; }

    /// <summary>The outer height of the sheet, the Formula Bar, the toolbar and the Sheet Tabs included.</summary>
    [Parameter] public ViewportSize ViewportHeight { get; set; } = 600;

    /// <summary>The outer width of the sheet.</summary>
    [Parameter] public ViewportSize ViewportWidth { get; set; } = 800;

    /// <summary>Whether the Row Headings — the row numbers — are shown (ADR-0050).</summary>
    [Parameter] public bool ShowRowHeadings { get; set; } = true;

    /// <summary>Whether the Column Headings — the column letters — are shown (ADR-0050).</summary>
    [Parameter] public bool ShowColumnHeadings { get; set; } = true;

    /// <summary>Whether the Formula Bar with its Name Box is shown (ADR-0051).</summary>
    [Parameter] public bool ShowFormulaBar { get; set; } = true;

    /// <summary>Whether the Sheet Tabs are shown at the foot of the Sheet (ADR-0331): on by default, as in Excel.</summary>
    [Parameter] public bool ShowSheetTabs { get; set; } = true;

    /// <summary>Whether the Sheet Toolbar, Excel's Home tab's formatting commands, is shown above the Formula Bar
    /// (ADR-0100): off unless asked for.</summary>
    [Parameter] public bool ShowToolbar { get; set; }

    /// <summary>Raised with the other value when the user asks to hide or show the Sheet Toolbar with Ctrl+F1 (ADR-0100).
    /// Unbound, Ctrl+F1 is not claimed and stays the browser's.</summary>
    [Parameter] public EventCallback<bool> ShowToolbarChanged { get; set; }

    /// <summary>
    /// What the Sheet Toolbar holds, in order (ADR-0100), declared as components: <see cref="ToolbarRow"/>s
    /// of ExSheet's Toolbar Items and the Consumer's <see cref="ToolbarButton"/>s, <see cref="DefaultToolbarRow"/>, or
    /// Toolbar Items alone, which are one row. The Script Core draws them; a button's <c>OnClick</c> runs in its place in
    /// the Sheet's Input Order, and its <c>ChildContent</c> is drawn beside the Sheet's root and moved into the button.
    /// Null shows the default row.
    /// </summary>
    /// <remarks>A KeyTip on one of ExSheet's items, which carry Excel's, is refused, and so is a row without a
    /// <see cref="ToolbarRow.Label"/>; an item of the Consumer's own is a <see cref="ToolbarButton"/>, since
    /// <see cref="ToolbarItemBase"/> cannot be derived. <see cref="OpenAsync"/> and <see cref="SaveAsync"/> called from a button's
    /// <c>OnClick</c> run inside the press, as part of it. The keyboard goes back to the Sheet before <c>OnClick</c>
    /// runs, so what it opens takes it.</remarks>
    [Parameter] public RenderFragment? ToolbarContent { get; set; }

    /// <summary>The Selection Summary's figures (ADR-0130): Excel's Average, Count and Sum by default. The Sheet holds
    /// the choice made in the figures menu from then on; a new value handed here replaces it.</summary>
    [Parameter] public SummaryFigures SummaryFigures { get; set; } = SummaryFigures.Default;

    /// <summary>Whether the Selection Summary is shown under the Sheet (ADR-0130): on by default.</summary>
    [Parameter] public bool ShowSelectionSummary { get; set; } = true;

    /// <summary>Raised when the figures menu changes the figures shown (ADR-0130).</summary>
    [Parameter] public EventCallback<SummaryFigures> SummaryFiguresChanged { get; set; }

    /// <summary>The Selection Summary as it now stands (ADR-0130), for an application that shows the figures
    /// elsewhere. The Sheet in the browser answers it.</summary>
    [Parameter] public EventCallback<SelectionSummary> OnSelectionSummaryChanged { get; set; }

    /// <summary>Raised whenever the grid's Selection changes, as ExGrid raises it (ADR-0011/0014).</summary>
    [Parameter] public EventCallback<GridSelection> SelectionChanged { get; set; }

    /// <summary>
    /// The wording for a command id (ADR-0036): the grid's own ids and ExSheet's (<see cref="SheetCommandIds"/>), and a
    /// refusal of a copy or a paste by its id (ADR-0203). Null for an id keeps the English, and the empty string
    /// silences the announcement of a refusal. A function cannot cross to the browser, so it is asked for every id each
    /// time the parameters are set, and the words cross only when they changed.
    /// </summary>
    [Parameter] public Func<string, string?>? CommandLabel { get; set; }

    /// <summary>Whether the Context Menu offers copy with headers, and Ctrl+Shift+C copies with them (ADR-0048,
    /// ADR-0005). Off by default: a Sheet's column letters are addresses, not headers (ADR-0050 item 13).</summary>
    [Parameter] public bool AllowCopyWithHeaders { get; set; }

    /// <summary>Whether a Sheet Tab's menu offers the user Protect Sheet and Unprotect Sheet (ADR-0650 section 8). Off
    /// by default: an application hands over a Protected Sheet so that its user cannot change the Locked cells. The
    /// application itself always may, with <see cref="ProtectSheetAsync(string?)"/> and
    /// <see cref="UnprotectSheetAsync(string?)"/>.</summary>
    [Parameter] public bool AllowSheetProtection { get; set; }

    /// <summary>The Sheet's accessible name, in the Consumer's words, which its grid carries on its root and its
    /// Keyboard Field (ADR-0620). Unless set, the words <see cref="CommandLabel"/> answers for the grid's id
    /// <c>grid</c>, else "Grid". A blank name is refused.</summary>
    [Parameter] public string? AriaLabel { get; set; }

    /// <summary>Raised when <see cref="IsEditing"/> changes (ADR-0048).</summary>
    [Parameter] public EventCallback<bool> EditingChanged { get; set; }

    /// <summary>Raised when one of Excel's formatting keys is pressed while an edit is open (ADR-0071): the key changed
    /// nothing, and the Sheet's notice says why.</summary>
    [Parameter] public EventCallback<SheetRefusal> OnFormatKeyRefused { get; set; }

    /// <summary>
    /// The Pointing Scope this Sheet belongs to (ADR-0058), or null — the default — for none, held for the components drawn by the Script Core in the browser, which decides there what a press
    /// on a registered grid writes (ADR-0430). While this Sheet holds the keyboard, has an edit open and is in Point, the
    /// grids registered in the Scope and drawn by the Script Core (<c>ExGrid.Components.ExGrid</c>, given their
    /// declaration as <c>PointedAt</c>) are pointed at: a press on a cell writes <c>XLOOKUP(&lt;key&gt;,
    /// T[&lt;key column&gt;], T[&lt;column&gt;])</c> where Point writes, and a press on a column header
    /// <c>T[&lt;column&gt;]</c>; after it, the arrow keys point inside the grid pressed. A press that stands for anything
    /// else writes nothing, and is told through <see cref="OnPointingRefused"/>.
    /// </summary>
    [Parameter] public PointingScope? PointingScope { get; set; }

    /// <summary>
    /// Tells the Consumer that a press on a grid of <see cref="PointingScope"/>, or an arrow key after one, wrote
    /// nothing into the Formula being edited, and why (ADR-0058). ExSheet shows nothing
    /// of it itself: show the <see cref="PointingRefusal.Message"/> where the page tells its user things.
    /// </summary>
    [Parameter] public EventCallback<PointingRefusal> OnPointingRefused { get; set; }

    /// <summary>
    /// Tells the Consumer each Linked Table column the Formula being edited reads, and the colour its References wear
    /// in the editor (ADR-0057, ADR-0049): each column once, in order of first
    /// appearance, under the names the Consumer declared, whenever that list changes, and an empty list when the edit
    /// ends. A <see cref="PointingScope"/> outlines the columns in its own grids; for any other grid, pass the list to
    /// the grid that shows the table (ExGrid's <c>OutlinedColumns</c>), which the colour was handed out for
    /// (ADR-0431).
    /// </summary>
    [Parameter] public EventCallback<LinkedColumnColours> OnLinkedColumnColoursChanged { get; set; }

    /// <summary>
    /// The Chrome that fills slots of the Sheet with Razor (ADR-0410): each slot of the grid's its
    /// <see cref="IGridChrome.ScriptSlots"/> names, such as the Context Menu, and, for an <see cref="ISheetChrome"/>, each
    /// of the Sheet's own its <see cref="ISheetChrome.SheetScriptSlots"/> names, such as the Toolbar Items, is drawn by
    /// its view overload, rendered beside the Sheet's root and moved into the slot by the script, which wires its
    /// controls. The find panel stays the Sheet's own, with Within (ADR-0332 section 5). Null — the default — leaves every part the Script Core's own.
    /// </summary>
    [Parameter] public IGridChrome? Chrome { get; set; }

    /// <summary>A fixed Sheet Seed (ADR-0180): what <c>RAND()</c> and <c>RANDBETWEEN</c> draw from. Unless given, the
    /// Sheet chooses one whenever it opens a document.</summary>
    [Parameter] public ulong? Seed { get; set; }

    /// <summary>A fixed Sheet Day: what <c>TODAY()</c> answers whatever the clock says (ADR-0121).</summary>
    [Parameter] public DateOnly? Today { get; set; }

    /// <summary>The time zone whose day <c>TODAY()</c> and whose time of day <c>NOW()</c> answer (ADR-0121, ADR-0124);
    /// the browser's unless given.</summary>
    /// <exception cref="NotSupportedException">The zone has no IANA name the browser could know it by.</exception>
    [Parameter] public TimeZoneInfo? TimeZone { get; set; }

    /// <summary>
    /// Who is writing (ADR-0776): the name, and the account where there is one, that a Comment posted here carries and a Note is signed
    /// with. Unless given, the name is "Author" in the Sheet's language, since ExSheet knows no user. The Comments of this author are
    /// the ones the user may change in the panel, a courtesy and not a lock: whoever holds the document can change any of it.
    /// </summary>
    /// <exception cref="ArgumentException">The name is empty.</exception>
    [Parameter] public CommentAuthor? CommentAuthor { get; set; }

    /// <summary>
    /// Whether an edit is open in the grid, as the browser last told it: from the moment a cell or the Formula Bar is
    /// typed in until the edit is committed, cancelled or discarded. While it is, the commands are refused by name.
    /// </summary>
    public bool IsEditing { get; private set; }

    /// <summary>
    /// Whether there is a step to undo, as the browser last told it (ADR-0048): told as soon as an operation, an undo or a
    /// redo moves it, before the document it made is heard and before <see cref="UndoAsync"/> or <see cref="RedoAsync"/>
    /// answers, and false once a document of the Consumer's has opened, which empties the undo stack. A change to it
    /// renders nothing of its own: the Consumer reads it as it renders, as after <see cref="DocumentChanged"/>.
    /// </summary>
    public bool CanUndo { get; private set; }

    /// <summary>Whether there is an undone step to redo, told as <see cref="CanUndo"/> is.</summary>
    public bool CanRedo { get; private set; }

    // The documents the Sheet raised, by identity, each with the number of the Consumer's documents the browser had been
    // sent when it raised it. Handed back while no other document of the Consumer's has been sent since, it is the one
    // on screen and is not sent; handed back after one was, the screen has moved on, and it is sent like any other.
    private readonly ConditionalWeakTable<object, StrongBox<int>> _raised = [];
    private bool _initialised;
    private CultureInfo? _cultureParameter;
    // The culture the Sheet reads, fixed when it is created: the parameter, or the current culture then (ADR-0370
    // section 10: the locale is said once).
    private CultureInfo _culture = CultureInfo.InvariantCulture;
    // The document parameter as last set, Workbook or Document, whichever is set.
    private object? _documentParameter;
    // The document owed to the browser, as JSON, or null for an empty Sheet.
    private string? _documentJson;
    private bool _documentOwed;
    // How many of the Consumer's documents have been put on their way to the browser.
    private int _documentsSent;
    // The Workbook Documents the browser raises, each read from what changed since the one before (ADR-0370 section 1's
    // note of 2026-10-30).
    private readonly DocumentChangesReader _documentsHeard = new();

    private readonly Queue<Func<Task>> _heard = new();
    private bool _hearing;

    private ElementReference _root;
    private IJSObjectReference? _module;
    private IJSObjectReference? _sheet;

    /// <summary>The browser's calls, in the order it made them, a call too large for a circuit's message among them
    /// (ADR-0005, as amended 2026-10-28).</summary>
    internal global::ExGrid.Components.HeldCalls Calls { get; } = new();
    // The browser's Sheet once it is attached, or null once it never will be: refused, or disposed first. Never a
    // failed task, which nobody may be waiting to observe.
    private readonly TaskCompletionSource<IJSObjectReference?> _ready = new(TaskCreationOptions.RunContinuationsAsynchronously);
    // What this version's script failed with while it attached, which a command waiting on the Sheet is told.
    private Exception? _attachFailure;
    private DotNetObjectReference<ScriptBridge>? _bridge;
    private string? _sentOptions;
    // What Functions was as the Sheet was made, which it keeps.
    private string? _functionsJson;
    // Every id CommandLabel words, as the module answers them.
    private IReadOnlyList<string> _labelIds = [];
    private string? _sentWords;
    private bool _attached;
    private bool _attaching;
    private bool _refused;
    private bool _disposed;
    private bool _renderOwed = true;
    // The slots the script mounted for the Chrome, by the number it gave each (ADR-0410 section 1), and the Chrome they
    // were last drawn by.
    private readonly RazorSlotHolders _slots = new(ViewOfSlot);
    private IGridChrome? _renderedChrome;
    // What ToolbarContent declares, and whether it was rendered: once it was, it is rendered again on every set of the
    // parameters, which may change what it declares, and once more when it goes.
    private readonly ScriptToolbar _toolbar;
    private bool _toolbarRendered;

    /// <summary>A Sheet the Script Core will draw once it is rendered.</summary>
    public ExSheet() => _toolbar = new ScriptToolbar(ToolbarDeclared);

    // A row or an item declared itself, as the Sheet rendered them or as a component of the Consumer's around them
    // rendered on its own: the Sheet renders again, drawing each button's content as it now stands, and sends the
    // toolbar after it.
    private void ToolbarDeclared()
    {
        if (_disposed)
            return;
        _renderOwed = true;
        StateHasChanged();
    }

    /// <inheritdoc />
    protected override void OnParametersSet()
    {
        if (ToolbarContent is not null || _toolbarRendered)
            _renderOwed = true;
        if (!ReferenceEquals(Chrome, _renderedChrome))
        {
            // Another Chrome draws the slots standing, and the script wires what it drew.
            _renderedChrome = Chrome;
            _slots.Redrawn();
            _renderOwed |= _slots.Any;
        }
        // The refusal is worded through CommandLabel, which may have changed (ADR-0203).
        if (_refused)
            _renderOwed = true;
        if (Document is not null && Workbook is not null)
        {
            throw new InvalidOperationException(
                "Document and Workbook are both set. A Sheet Document opens as a Workbook of one Sheet; hand over one or the other (ADR-0331).");
        }
        object? document = Workbook is not null ? Workbook : Document;
        if (!_initialised)
        {
            _initialised = true;
            _cultureParameter = Culture;
            _culture = Culture ?? CultureInfo.CurrentCulture;
            RefuseConventions(_culture);
            _functionsJson = FunctionsJson();
            _documentParameter = document;
            _documentJson = JsonOf(document);
            _documentOwed = document is not null;
            return;
        }
        if (!Equals(Culture, _cultureParameter))
        {
            throw new InvalidOperationException(
                "The Sheet's culture is its own, recorded in its document: Entries already typed were read under it (ADR-0048). " +
                "To show a Sheet under another culture, hand over a Sheet Document declaring that culture.");
        }
        if (FunctionsJson() != _functionsJson)
        {
            throw new InvalidOperationException(
                "The Sheet's Functions are set as it is made, once their modules have loaded: hand over the same ones, or make the Sheet again with an @key (ADR-0843).");
        }
        if (ReferenceEquals(document, _documentParameter))
            return;
        _documentParameter = document;
        var onScreen = document is not null && _raised.TryGetValue(document, out var sentThen) && sentThen.Value == _documentsSent;
        if (onScreen)
        {
            // The parameter is the Sheet on screen: a document of the Consumer's still owed is superseded by it.
            _documentOwed = false;
            return;
        }
        // Null after a document opens an empty Sheet.
        _documentJson = JsonOf(document);
        _documentOwed = true;
    }

    // The Custom Functions as the browser declares them, null for none.
    private string? FunctionsJson()
    {
        ArgumentNullException.ThrowIfNull(Functions);
        if (Functions.Count == 0)
            return null;
        if (CustomFunction.ProblemOf(Functions.Select(f => (f.Name, f.Arguments, f.Repeats))) is { } problem)
            throw new ArgumentException(problem, nameof(Functions));
        return Json(json =>
        {
            json.WriteStartArray();
            foreach (var function in Functions)
            {
                json.WriteStartObject();
                json.WriteString("name", function.Name);
                json.WriteString("description", function.Description);
                json.WriteStartArray("arguments");
                foreach (var argument in function.Arguments)
                {
                    json.WriteStartObject();
                    json.WriteString("name", argument.Name);
                    json.WriteString("takes", Camel(argument.Takes));
                    json.WriteBoolean("optional", argument.Optional);
                    json.WriteBoolean("takesErrors", argument.TakesErrors);
                    json.WriteStartArray("values");
                    foreach (var value in argument.Values)
                    {
                        json.WriteStartObject();
                        json.WriteString("value", value.Value);
                        json.WriteString("text", value.Text);
                        json.WriteEndObject();
                    }
                    json.WriteEndArray();
                    json.WriteEndObject();
                }
                json.WriteEndArray();
                json.WriteBoolean("repeats", function.Repeats);
                json.WriteBoolean("volatile", function.Volatile);
                json.WritePropertyName("script");
                global::ExGrid.Components.ScriptFunctionJson.Write(json, function.Script);
                json.WriteEndObject();
            }
            json.WriteEndArray();
        });
    }

    private static string? JsonOf(object? document) => document switch
    {
        null => null,
        WorkbookDocument workbook => workbook.ToJson(),
        SheetDocument sheet => sheet.ToJson(),
        _ => throw new InvalidOperationException($"Internal: a document of the type {document.GetType().Name}."),
    };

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
        if (!_refused)
        {
            builder.AddAttribute(7, "data-ex-mounting", "sheet");
            builder.AddAttribute(8, "aria-busy", "true");
        }
        builder.AddElementReferenceCapture(1, element => _root = element);
        if (_refused)
        {
            // The Script Core never attached: the root is Blazor's to say why, in the built-in words (ADR-0123).
            builder.OpenElement(2, "div");
            builder.AddAttribute(3, "role", "alert");
            builder.AddAttribute(4, "data-ex-notice", "script");
            // The Consumer's words first; null keeps the English (ADR-0203).
            builder.AddContent(5, CommandLabel?.Invoke(ReloadNoticeLabelIds.Script) ?? BuiltInCommandLabels.For(ReloadNoticeLabelIds.Script));
            builder.CloseElement();
        }
        builder.CloseElement();
        _slots.Render(builder, 6, (name, view) => view is ToolbarContentView content
            ? _toolbar.Button(content.Button)?.ChildContent
            : SheetRazorSlot.Fragment(Chrome, name, view));
        // The toolbar's rows and items declare themselves and draw nothing: the Script Core draws the toolbar.
        _toolbarRendered = ToolbarContent is not null;
        if (ToolbarContent is { } toolbar)
        {
            builder.OpenComponent<ScriptToolbarHost>(20);
            builder.AddComponentParameter(21, nameof(ScriptToolbarHost.Toolbar), _toolbar);
            builder.AddComponentParameter(22, nameof(ScriptToolbarHost.Content), toolbar);
            builder.CloseComponent();
        }
    }

    // A slot's view: a ToolbarButton's ChildContent, which the Consumer's markup draws, by the button's number; else the
    // Chrome's, for one of its slots.
    private static object ViewOfSlot(string name, string context) => name == ToolbarContentView.SlotName
        ? ToolbarContentView.Of(context)
        : SheetRazorSlot.ViewOf(name, context);

    /// <inheritdoc />
    protected override async Task OnAfterRenderAsync(bool firstRender)
    {
        if (!firstRender)
        {
            await ReportSlotsAsync();
            // What the toolbar's rows and items declared as they rendered, after the parameters were sent.
            if (_attached && _toolbarRendered)
                await SendUpdateAsync();
            return;
        }
        // The script this build was made with, by an address that changes with its content (ADR-0123), and refused
        // when the browser holds another version's: nothing is attached, and the root says so.
        var address = "./" + AddressOf(Assets, ScriptPath, ScriptCoreAsset.Version);
        IJSObjectReference? module = null;
        string? stamp;
        try
        {
            module = await JS.InvokeAsync<IJSObjectReference>("import", address);
            _module = module;
            stamp = await module.InvokeAsync<string?>("stamp");
        }
        catch (Exception ex) when (ex is JSException or JSDisconnectedException or ObjectDisposedException or OperationCanceledException)
        {
            // A module that does not load, by a fault of the page's or of the circuit's, or one older than the stamp,
            // which has no `stamp` to call: refused as another version's is (ADR-0123), so a command waiting is told.
            stamp = null;
        }
        catch (JsonException)
        {
            // An answer that is not a string is no stamp of this family's.
            stamp = null;
        }
        if (_disposed)
        {
            await ReleaseAsync(null, module);
            return;
        }
        if (module is null || stamp != ScriptCoreAsset.Stamp)
        {
            _module = null;
            await ReleaseAsync(null, module);
            _refused = true;
            _ready.TrySetResult(null);
            _renderOwed = true;
            StateHasChanged();
            return;
        }
        try
        {
            await AttachAsync(module);
        }
        catch (Exception ex) when (!_disposed)
        {
            // This version's script, failing for a reason of its own — a document or an option it refused: a command
            // waiting on the Sheet is told so, and the component fails with it.
            _attachFailure = ex;
            _ready.TrySetResult(null);
            throw;
        }
    }

    private async Task AttachAsync(IJSObjectReference module)
    {
        // The ids CommandLabel is asked for, as this version's module names them.
        _labelIds = await module.InvokeAsync<string[]>("labelIds");
        if (_disposed)
        {
            await ReleaseAsync(null, module);
            return;
        }
        // What the attach carries is what the browser holds once it returns: anything that changes while it is on its
        // way is owed again, and sent after it, in the order it changed.
        var options = OptionsJson();
        var words = WordsJson();
        if (_documentOwed)
            _documentsSent += 1;
        var attach = AttachJson(options, _documentOwed ? _documentJson : null, words);
        _sentOptions = options;
        _sentWords = words;
        _documentOwed = false;
        var bridge = DotNetObjectReference.Create(new ScriptBridge(this));
        _bridge = bridge;
        _attaching = true;
        IJSObjectReference sheet;
        try
        {
            sheet = await module.InvokeAsync<IJSObjectReference>(_functionsJson is null ? "attach" : "attachWithFunctions", _root, bridge, attach);
        }
        catch (Exception) when (_disposed)
        {
            // Disposed while it attached, and the attach failed with it, as it does when the circuit closes.
            Calls.Stopped();
            await ReleaseAsync(null, module);
            bridge.Dispose();
            return;
        }
        catch (Exception)
        {
            // Refused by the Sheet itself: nothing of the browser's is held for a Sheet that never opened.
            Calls.Stopped();
            _module = null;
            _bridge = null;
            await ReleaseAsync(null, module);
            bridge.Dispose();
            throw;
        }
        finally
        {
            _attaching = false;
        }
        if (_disposed)
        {
            await ReleaseAsync(sheet, module);
            bridge.Dispose();
            return;
        }
        _sheet = sheet;
        _attached = true;
        Calls.Attached(sheet);
        // A slot the Sheet's grid mounted as it attached may have been drawn already, before there was a Sheet to hand
        // it to.
        await ReportSlotsAsync();
        await SendUpdateAsync();
        _ready.TrySetResult(sheet);
    }

    // The parameters, a document of the Consumer's and the words, whichever changed since the browser last heard them.
    private async Task SendUpdateAsync()
    {
        var sheet = _sheet;
        if (sheet is null || _disposed)
            return;
        var options = OptionsJson();
        var words = WordsJson();
        var wordsMoved = words != _sentWords;
        if (options == _sentOptions && !_documentOwed && !wordsMoved)
            return;
        _sentOptions = options;
        _sentWords = words;
        var documentOwed = _documentOwed;
        if (documentOwed)
            _documentsSent += 1;
        var update = Json(json =>
        {
            json.WriteStartObject();
            json.WritePropertyName("options");
            json.WriteRawValue(options);
            if (documentOwed)
            {
                WriteDocument(json, _documentJson);
                json.WriteNumber("documentsSent", _documentsSent);
            }
            if (wordsMoved)
            {
                json.WritePropertyName("words");
                json.WriteRawValue(words);
            }
            json.WriteEndObject();
        });
        _documentOwed = false;
        try
        {
            await sheet.InvokeVoidAsync("update", update);
        }
        // A parameter changed as the circuit closed: the page the update was for is gone (ADR-0451).
        catch (Exception ex) when (ClosingCircuit.Ended(ex, _disposed))
        {
        }
    }

    private string AttachJson(string options, string? document, string words) => Json(json =>
    {
        json.WriteStartObject();
        json.WritePropertyName("options");
        json.WriteRawValue(options);
        WriteDocument(json, document);
        json.WriteNumber("documentsSent", _documentsSent);
        json.WritePropertyName("words");
        json.WriteRawValue(words);
        if (_functionsJson is { } functions)
        {
            json.WritePropertyName("functions");
            json.WriteRawValue(functions);
        }
        // Across a circuit, Blazor Server's, a message larger than its hub takes would close it: the browser holds one.
        json.WriteBoolean("circuit", !OperatingSystem.IsBrowser());
        json.WriteEndObject();
    });

    /// <summary>Refuses a culture that carries a Consumer's own conventions, by name, as both Sheet engines do
    /// (ADR-0511 section 4): the Sheet would be told the culture's name alone, and show the Culture Table's.</summary>
    private static void RefuseConventions(CultureInfo culture)
    {
        var name = global::ExGrid.Data.HeldCultures.NameOf(culture);
        if (name != culture.Name)
            throw new NotSupportedException($"The culture '{name}' carries a Consumer's own conventions, which a Sheet does not read yet (ADR-0511, section 4).");
    }

    private static void WriteDocument(Utf8JsonWriter json, string? document)
    {
        if (document is null)
            json.WriteNull("document");
        else
            json.WriteString("document", document);
    }

    // Each word the Consumer gives, asked here, since a .NET function cannot cross (ADR-0370 section 10); null keeps
    // the English.
    private string WordsJson() => Json(json =>
    {
        if (CommandLabel is not { } label)
        {
            json.WriteNullValue();
            return;
        }
        json.WriteStartObject();
        foreach (var id in _labelIds)
        {
            if (label(id) is { } word)
                json.WriteString(id, word);
        }
        json.WriteEndObject();
    });

    private string OptionsJson() => Json(json =>
    {
        json.WriteStartObject();
        // The culture the component read when the Sheet was created (ADR-0370 section 10).
        var culture = _culture.Name;
        json.WriteString("locale", culture.Length == 0 ? "invariant" : culture);
        json.WriteBoolean("showFormulaBar", ShowFormulaBar);
        // Sent only when set: a count sent fixes the panes (ADR-0730 section 3).
        if (PinnedColumnCount is { } pinnedColumns)
            json.WriteNumber("pinnedColumnCount", pinnedColumns);
        if (PinnedRowCount is { } pinnedRows)
            json.WriteNumber("pinnedRowCount", pinnedRows);
        json.WriteBoolean("showRowHeadings", ShowRowHeadings);
        json.WriteBoolean("showColumnHeadings", ShowColumnHeadings);
        json.WriteBoolean("showSheetTabs", ShowSheetTabs);
        json.WriteBoolean("showToolbar", ShowToolbar);
        json.WriteBoolean("showSelectionSummary", ShowSelectionSummary);
        json.WriteStartArray("summaryFigures");
        foreach (var figure in FiguresOf(SummaryFigures))
            json.WriteStringValue(figure);
        json.WriteEndArray();
        json.WriteBoolean("allowCopyWithHeaders", AllowCopyWithHeaders);
        json.WriteBoolean("allowSheetProtection", AllowSheetProtection);
        if (AriaLabel is { } ariaLabel)
            json.WriteString("ariaLabel", ariaLabel);
        json.WriteNumber("rowHeight", RowHeight);
        if (SheetSize is { } size)
        {
            json.WriteStartObject("sheetSize");
            json.WriteNumber("rows", size.Rows);
            json.WriteNumber("columns", size.Columns);
            json.WriteEndObject();
        }
        if (Presentation is { } presentation)
            ScriptMetricsJson.WritePresentationDefaults(json, "presentationDefaults", presentation);
        if (Font is { } font)
            ScriptMetricsJson.WriteFont(json, "font", font);
        if (FontNames is { } fontNames)
        {
            json.WriteStartArray("fontNames");
            foreach (var name in fontNames)
                json.WriteStringValue(name);
            json.WriteEndArray();
        }
        WriteSize(json, "viewportWidth", ViewportWidth);
        WriteSize(json, "viewportHeight", ViewportHeight);
        if (Today is { } today)
        {
            json.WriteStartObject("today");
            json.WriteNumber("year", today.Year);
            json.WriteNumber("month", today.Month);
            json.WriteNumber("day", today.Day);
            json.WriteEndObject();
        }
        if (TimeZone is { } zone)
            json.WriteString("timeZone", IanaNameOf(zone));
        if (CommentAuthor is { } author)
        {
            if (string.IsNullOrWhiteSpace(author.Name))
                throw new ArgumentException("A Sheet's CommentAuthor has a name (ADR-0776); leave the parameter out where nobody is named.", nameof(CommentAuthor));
            json.WriteStartObject("commentAuthor");
            json.WriteString("name", author.Name);
            if (author.UserId is { } userId)
                json.WriteString("userId", userId);
            if (author.ProviderId is { } providerId)
                json.WriteString("providerId", providerId);
            json.WriteEndObject();
        }
        if (Seed is { } seed)
            json.WriteString("seed", seed.ToString(CultureInfo.InvariantCulture));
        // The Scope by its name in the page, where the browser holds it (ADR-0430).
        if (PointingScope is { } scope)
            json.WriteString("pointingScope", scope.Id);
        // What ToolbarContent declares; the default row where it declares nothing.
        if (ToolbarContent is not null && _toolbar.Any)
            _toolbar.Write(json);
        // The slots the Chrome fills with Razor: the grid's, but the find panel, a Sheet's being its own (ADR-0332
        // section 5), and the Cell Editor and the Formula Bar's text, whose own fields colour a formula's References
        // (ADR-0057), which a field drawn in the slot would show plain; and the Sheet's.
        var gridSlots = Chrome is { } chrome ? chrome.ScriptSlots & ~(ScriptSlots.FindPanel | ScriptSlots.CellEditor | ScriptSlots.FormulaBarText) : ScriptSlots.None;
        var sheetSlots = Chrome is ISheetChrome sheetChrome ? sheetChrome.SheetScriptSlots : SheetScriptSlots.None;
        if (gridSlots != ScriptSlots.None || sheetSlots != SheetScriptSlots.None)
        {
            json.WriteStartArray("razorSlots");
            foreach (var name in RazorSlot.NamesOf(gridSlots).Concat(SheetRazorSlot.NamesOf(sheetSlots)))
                json.WriteStringValue(name);
            json.WriteEndArray();
        }
        // The stylesheets the Chrome brings, whose notices the Sheet's grid renders beside ExGrid's own (ADR-0123, ERR-11).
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
        if (WorkbookChanged.HasDelegate)
            json.WriteStringValue("workbookChanged");
        if (DocumentChanged.HasDelegate)
            json.WriteStringValue("documentChanged");
        if (SheetsChanged.HasDelegate)
            json.WriteStringValue("sheetsChanged");
        if (ShowToolbarChanged.HasDelegate)
            json.WriteStringValue("showToolbarChanged");
        if (SummaryFiguresChanged.HasDelegate)
            json.WriteStringValue("summaryFiguresChanged");
        if (SelectionChanged.HasDelegate)
            json.WriteStringValue("selectionChanged");
        if (OnSelectionSummaryChanged.HasDelegate)
            json.WriteStringValue("selectionSummaryChanged");
        if (OnFormatKeyRefused.HasDelegate)
            json.WriteStringValue("formatKeyRefused");
        if (OnPointingRefused.HasDelegate)
            json.WriteStringValue("pointingRefused");
        if (OnLinkedColumnColoursChanged.HasDelegate)
            json.WriteStringValue("linkedColumnColoursChanged");
        if (OnFontProblem.HasDelegate)
            json.WriteStringValue("fontProblem");
        if (OnFunctionFailed.HasDelegate)
            json.WriteStringValue("functionFailed");
        json.WriteEndArray();
        json.WriteEndObject();
    });

    // The figures in the order Excel's status bar shows them, as the Script Core spells them.
    private static IEnumerable<string> FiguresOf(SummaryFigures figures)
    {
        if ((figures & ~SummaryFigures.All) != 0)
            throw new ArgumentOutOfRangeException(nameof(figures), figures, $"{figures} names a figure the Selection Summary does not have (ADR-0130).");
        return SummaryFigureOrder.Each.Where(figure => figures.HasFlag(figure)).Select(Camel);
    }

    // One figure as the Script Core spells it, refused when it names a set of figures or none.
    private static SummaryFigures Figure(string camel)
        => Member<SummaryFigures>(camel) is var figure && SummaryFigureOrder.Each.Contains(figure)
            ? figure
            : throw new InvalidOperationException($"Internal: the Script Core named the figure '{camel}'.");

    private static SummaryFigures FiguresFrom(JsonElement json)
    {
        var figures = SummaryFigures.None;
        foreach (var figure in json.EnumerateArray())
            figures |= Figure(Text(figure));
        return figures;
    }

    // A Selection Summary as the browser writes it: its status, the question and the answer, an exact figure as its
    // decimal's digits. Read as Blazor's ExPivot reads its own, but for the columns, which are the Sheet's letters
    // always: the browser checks that and sends none, so 16,384 names do not cross on every selection.
    private SelectionSummary SummaryOf(JsonElement json)
    {
        var status = Member<SelectionSummaryStatus>(Text(json.GetProperty("status")));
        var request = json.GetProperty("request");
        var result = json.GetProperty("result");
        return new SelectionSummary(status,
            request.ValueKind == JsonValueKind.Null ? null : SummaryRequestOf(request),
            result.ValueKind == JsonValueKind.Null ? null : SummaryResultOf(result));
    }

    // The Sheet's columns by their ids, A to XFD, as the Sheet's grid names them: made the first time a
    // summary is heard, and only then. A Sheet Size of fewer columns names the first of them (ADR-0460).
    private static IReadOnlyList<string>? _letters;

    private static IReadOnlyList<string> Letters
        => _letters ??= Array.AsReadOnly(Enumerable.Range(0, Sheet.ColumnCount).Select(CellAddress.ColumnName).ToArray());

    // The first letters for a Sheet Size's columns, made once per count heard rather than on every summary.
    private IReadOnlyList<string>? _sizedLetters;

    private IReadOnlyList<string> LettersUpTo(int count)
    {
        if (count == Letters.Count) return Letters;
        if (_sizedLetters?.Count != count) _sizedLetters = Array.AsReadOnly(Letters.Take(count).ToArray());
        return _sizedLetters;
    }

    private GridSummaryRequest SummaryRequestOf(JsonElement json)
    {
        var focus = json.GetProperty("focus");
        return new GridSummaryRequest
        {
            Ranges = [.. json.GetProperty("ranges").EnumerateArray().Select(range => new SelectionRange(
                range.GetProperty("topRow").GetInt32(), range.GetProperty("leftColumn").GetInt32(),
                range.GetProperty("rowCount").GetInt32(), range.GetProperty("columnCount").GetInt32()))],
            Columns = LettersUpTo(json.GetProperty("columnCount").GetInt32()),
            RowSequenceVersion = json.GetProperty("rowSequenceVersion").GetInt32(),
            Figures = FiguresFrom(json.GetProperty("figures")),
            Focus = focus.ValueKind == JsonValueKind.Null ? null : new CellPosition(focus.GetProperty("row").GetInt32(), focus.GetProperty("column").GetInt32()),
        };
    }

    private static GridSummaryResult SummaryResultOf(JsonElement json)
    {
        if (json.TryGetProperty("reason", out var reason))
            return GridSummaryResult.Declined(Text(reason));
        var figures = new Dictionary<SummaryFigures, ExGrid.Data.AggregateResult>();
        foreach (var figure in json.GetProperty("figures").EnumerateObject())
            figures[Figure(figure.Name)] = AggregateOf(figure.Value);
        var texts = new Dictionary<SummaryFigures, string>();
        foreach (var text in json.GetProperty("texts").EnumerateObject())
            texts[Figure(text.Name)] = Text(text.Value);
        return GridSummaryResult.Answered(figures, texts);
    }

    // A figure's answer: nothing, an error, an exact decimal written as its digits, or a double.
    private static ExGrid.Data.AggregateResult AggregateOf(JsonElement json) => Text(json.GetProperty("kind")) switch
    {
        "empty" => ExGrid.Data.AggregateResult.Empty,
        "error" => ExGrid.Data.AggregateResult.Of(Member<ExGrid.Data.AggregateError>(Text(json.GetProperty("error")))),
        "number" when json.TryGetProperty("exact", out var exact) => ExGrid.Data.AggregateResult.Of(decimal.Parse(Text(exact), NumberStyles.Number, CultureInfo.InvariantCulture)),
        "number" => ExGrid.Data.AggregateResult.Of(json.GetProperty("number").GetDouble()),
        var kind => throw new InvalidOperationException($"Internal: the Script Core answered a figure of the kind '{kind}'."),
    };

    // The zone as the browser knows it: by its IANA name, which a Windows zone is converted to.
    private static string IanaNameOf(TimeZoneInfo zone)
    {
        if (zone.HasIanaId)
            return zone.Id;
        if (TimeZoneInfo.TryConvertWindowsIdToIanaId(zone.Id, out var iana))
            return iana;
        throw new NotSupportedException($"The time zone '{zone.Id}' has no IANA name, which is how the browser knows a zone (ADR-0121).");
    }

    // The Sheet's events, handed to the Consumer one at a time in the order the browser raised them: a handler that
    // awaits finishes before the next is called. What a handler throws fails the component, as Blazor's own do.
    internal Task HeardAsync(string kind, JsonElement payload) => InvokeAsync(() => HearAsync(Prepared(kind, payload)));

    /// <summary>
    /// The Consumer's <see cref="ToolbarButton"/> numbered <paramref name="number"/> was pressed (ADR-0100): its
    /// <c>OnClick</c> runs, and the Sheet's inputs made after the press wait until it has (ADR-0240 section 6). A
    /// refusal of a command it runs is said in the Sheet's notice; anything else it throws fails the component, as a handler's exception does. A button gone since
    /// the press does nothing. The browser numbers the press <paramref name="press"/>: a file the <c>OnClick</c> opens
    /// or saves is opened or saved inside the press's turn, as part of it.
    /// </summary>
    internal Task ToolbarPressedAsync(int number, int press) => InvokeAsync(() => PressAsync(number, press));

    // The press of a ToolbarButton whose OnClick this flow runs in, while it runs: a flow it started that outlives it
    // carries an ended press, and is free.
    private static readonly AsyncLocal<Press?> PressingOn = new();

    private sealed class Press(ExSheet sheet, int number)
    {
        public ExSheet Sheet { get; } = sheet;
        public int Number { get; } = number;
        public bool Ended { get; set; }
    }

    /// <summary>
    /// The number of this Sheet's press whose <c>OnClick</c> the caller runs in, while it runs, or null: work placed in
    /// the browser's Input Order from there runs inside the press's turn, as part of it (ADR-0240 section 6), where its own place would wait for the press it belongs to.
    /// </summary>
    private int? PressCalledFrom() =>
        PressingOn.Value is { Ended: false } press && ReferenceEquals(press.Sheet, this) ? press.Number : null;

    private async Task PressAsync(int number, int pressed)
    {
        if (_disposed || _toolbar.Button(number) is not { } button)
            return;
        var press = new Press(this, pressed);
        PressingOn.Value = press;
        try
        {
            await button.OnClick.InvokeAsync();
        }
        catch (SheetRefusedException refused)
        {
            // Disposed meanwhile, there is no notice left to say it in.
            if (!_disposed && _sheet is { } sheet)
                await sheet.InvokeVoidAsync("tell", refused.Refusal.Message);
        }
        catch (Exception ex) when (!_disposed)
        {
            await DispatchExceptionAsync(ex);
        }
        finally
        {
            press.Ended = true;
        }
    }

    /// <summary>The script mounted slot <paramref name="id"/> for the Chrome, with its context as data (ADR-0410).</summary>
    internal void MountSlot(long id, int version, string name, string context)
    {
        if (_disposed)
            return;
        _slots.Mount(id, version, name, context);
        RenderSlots();
    }

    /// <summary>The slot <paramref name="id"/> was mounted again in place, or its context changed.</summary>
    internal void UpdateSlot(long id, int version, string context)
    {
        if (_disposed || !_slots.Update(id, version, context))
            return;
        RenderSlots();
    }

    /// <summary>The Sheet's grid took the slot <paramref name="id"/> away; the script has moved its contents back.</summary>
    internal void UnmountSlot(long id)
    {
        if (_disposed || !_slots.Unmount(id))
            return;
        RenderSlots();
    }

    private void RenderSlots()
    {
        _renderOwed = true;
        StateHasChanged();
    }

    // Each slot drawn again is handed to the script, which moves it in, or wires it for the context it now holds.
    private Task ReportSlotsAsync() => _slots.ReportAsync(_sheet, () => _disposed);

    // Read in the component's turn, against the parameters as they stand when the event arrives.
    private Func<Task> Prepared(string kind, JsonElement payload)
    {
        try
        {
            return Prepare(kind, payload);
        }
        catch (Exception ex)
        {
            // An event .NET cannot read fails the component in its turn, as a handler's exception does.
            return () => Task.FromException(ex);
        }
    }

    private async Task HearAsync(Func<Task> hand)
    {
        _heard.Enqueue(hand);
        if (_hearing)
            return;
        _hearing = true;
        try
        {
            while (_heard.TryDequeue(out var next))
            {
                if (_disposed)
                    continue;
                try
                {
                    await next();
                }
                catch (Exception ex)
                {
                    await DispatchExceptionAsync(ex);
                }
            }
        }
        finally
        {
            _hearing = false;
        }
    }

    private Func<Task> Prepare(string kind, JsonElement payload)
    {
        switch (kind)
        {
            case "workbookChanged":
            {
                // The ones on screen as soon as they are read, unless a document of the Consumer's reached the browser
                // after them.
                var sentThen = payload.GetProperty("documentsSent").GetInt32();
                // Only what changed crosses, read against the Workbook read before, in the order the browser raised them
                // (ADR-0370 section 1's note of 2026-10-30). Nothing crosses of one neither raised, and the next is whole.
                var raisesSheet = payload.GetProperty("sheet").GetBoolean();
                var raisesWorkbook = payload.GetProperty("workbook").GetBoolean();
                var changes = payload.GetProperty("changes");
                if ((raisesSheet || raisesWorkbook) != (changes.ValueKind == JsonValueKind.String))
                    throw new InvalidOperationException("Internal: the Script Core raised a document it did not hand, or handed one it did not raise.");
                var raised = changes.ValueKind == JsonValueKind.String ? _documentsHeard.Read(Text(changes)) : null;
                var sheet = raisesSheet ? raised?.ToSheetDocument() : null;
                var workbook = raisesWorkbook ? raised : null;
                if (sheet is not null)
                    _raised.AddOrUpdate(sheet, new StrongBox<int>(sentThen));
                if (workbook is not null)
                    _raised.AddOrUpdate(workbook, new StrongBox<int>(sentThen));
                return async () =>
                {
                    if (sheet is not null)
                        await DocumentChanged.InvokeAsync(sheet);
                    if (workbook is not null)
                        await WorkbookChanged.InvokeAsync(workbook);
                };
            }
            case "sheetsChanged":
            {
                var change = new SheetsChange(Names(payload.GetProperty("before")), Names(payload.GetProperty("after")), Text(payload.GetProperty("shown")));
                return () => SheetsChanged.InvokeAsync(change);
            }
            case "showToolbarChanged":
            {
                var shown = payload.GetBoolean();
                return () => ShowToolbarChanged.InvokeAsync(shown);
            }
            case "summaryFiguresChanged":
            {
                var figures = FiguresFrom(payload);
                return () => SummaryFiguresChanged.InvokeAsync(figures);
            }
            case "selectionChanged":
            {
                var selection = Selection(payload);
                return () => SelectionChanged.InvokeAsync(selection);
            }
            case "selectionSummaryChanged":
            {
                var summary = SummaryOf(payload);
                return () => OnSelectionSummaryChanged.InvokeAsync(summary);
            }
            case "historyChanged":
            {
                // Taken as soon as it is read, not in the handlers' turn, so a command whose answer the browser sent after
                // it finds it taken, however long a handler ahead of it awaits.
                CanUndo = payload.GetProperty("canUndo").GetBoolean();
                CanRedo = payload.GetProperty("canRedo").GetBoolean();
                return () => Task.CompletedTask;
            }
            case "editingChanged":
            {
                var open = payload.GetBoolean();
                return () =>
                {
                    IsEditing = open;
                    return EditingChanged.InvokeAsync(open);
                };
            }
            case "formatKeyRefused":
            {
                var refusal = Refusal(payload);
                return () => OnFormatKeyRefused.InvokeAsync(refusal);
            }
            case "pointingRefused":
            {
                var refusal = new PointingRefusal(Member<PointingRefusalReason>(Text(payload.GetProperty("reason"))), Text(payload.GetProperty("message")));
                return () => OnPointingRefused.InvokeAsync(refusal);
            }
            case "fontProblem":
            {
                var problem = ScriptMetricsJson.ReadFontProblem(payload);
                return () => OnFontProblem.InvokeAsync(problem);
            }
            case "functionFailed":
            {
                var failure = new SheetFunctionFailure(
                    Text(payload.GetProperty("name")), Text(payload.GetProperty("sheet")), CellAddress.Parse(Text(payload.GetProperty("cell"))), Text(payload.GetProperty("message")));
                return () => OnFunctionFailed.InvokeAsync(failure);
            }
            case "linkedColumnColoursChanged":
            {
                var columns = new LinkedColumnColours(payload.EnumerateArray().Select(told => new LinkedColumnColour(
                    new LinkedTableColumn(Text(told.GetProperty("table")), Text(told.GetProperty("column"))),
                    global::ExGrid.Cells.ReferenceColour.Reported(told.GetProperty("colour").GetInt32()))));
                return () => OnLinkedColumnColoursChanged.InvokeAsync(columns);
            }
            default:
                throw new InvalidOperationException($"Internal: the Script Core raised an event of the kind '{kind}'.");
        }
    }

    /// <summary>
    /// Undoes the latest operation, on whichever Sheet it was done, and shows that Sheet with the range it changed
    /// selected, as Excel's undo does (ADR-0048, ADR-0331 §3). Answers false when there is nothing to undo.
    /// </summary>
    /// <exception cref="SheetRefusedException">An edit is open; nothing changed.</exception>
    public Task<bool> UndoAsync() => CommandAsync("undo");

    /// <summary>Redoes the operation undone last, and shows and selects what it changed as <see cref="UndoAsync"/> does.
    /// Answers false when there is nothing to redo.</summary>
    /// <exception cref="SheetRefusedException">An edit is open; nothing changed.</exception>
    public Task<bool> RedoAsync() => CommandAsync("redo");

    /// <summary>
    /// Opens Format Cells over the Selection the grid holds when the command runs, from the Consumer's own button
    /// (ADR-0071): OK sets the parts the user touched as one undo step, and Cancel or Escape sets nothing. Answers false
    /// when nothing is selected.
    /// </summary>
    /// <exception cref="SheetRefusedException">An edit is open; nothing opened.</exception>
    public Task<bool> OpenFormatCellsAsync() => CommandAsync("openFormatCells");

    /// <summary>
    /// Protects a Sheet (ADR-0650): the Sheet named, or with no name the only Sheet of the Workbook. A Protected Sheet
    /// refuses, whole, every write that covers a Locked cell, and every change to a format, a column's width and its
    /// rows and columns. It is no step on the undo stack, which is emptied, and the document is raised. Answers whether
    /// it changed anything; false where the Sheet was protected already.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so.</exception>
    /// <exception cref="SheetRefusedException">An edit is open, or the Workbook holds several Sheets and none is named
    /// (<see cref="SheetRefusalReason.SheetNotNamed"/>); nothing changed.</exception>
    public async Task<bool> ProtectSheetAsync(string? sheet = null) => (await AnswerAsync("protect", sheet, true)).GetBoolean();

    /// <summary>Takes a Sheet's protection off (ADR-0650), as <see cref="ProtectSheetAsync(string?)"/> puts it on.
    /// Answers whether it changed anything.</summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so.</exception>
    /// <exception cref="SheetRefusedException">An edit is open, or the Workbook holds several Sheets and none is named
    /// (<see cref="SheetRefusalReason.SheetNotNamed"/>); nothing changed.</exception>
    public async Task<bool> UnprotectSheetAsync(string? sheet = null) => (await AnswerAsync("protect", sheet, false)).GetBoolean();

    /// <summary>
    /// Freezes a Sheet's panes (ADR-0730): its first <paramref name="rows"/> rows and first <paramref name="columns"/>
    /// columns stay in view, as Excel's Freeze Panes keeps them; 0 and 0 unfreezes. The Sheet named, or with no name
    /// the only Sheet of the Workbook, as <see cref="ProtectSheetAsync(string?)"/> names it. The panes are recorded in
    /// the Sheet Document and the <c>.xlsx</c>; the Sheet shown takes them at once, unless
    /// <see cref="PinnedRowCount"/> or <see cref="PinnedColumnCount"/> fix them. It is no step on the undo stack, which
    /// stays as it is, and the document is raised. Answers whether it changed anything.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so, or a count is negative or
    /// reaches the Sheet's last row or column.</exception>
    /// <exception cref="SheetRefusedException">An edit is open, or the Workbook holds several Sheets and none is named
    /// (<see cref="SheetRefusalReason.SheetNotNamed"/>); nothing changed.</exception>
    public async Task<bool> FreezePanesAsync(int rows, int columns, string? sheet = null) =>
        (await AnswerAsync("freeze", sheet, rows, columns)).GetBoolean();

    /// <summary>
    /// Hides <paramref name="count"/> rows from <paramref name="start"/> (0-based) on a Sheet (ADR-0731), as Excel's Hide
    /// on the Row Heading does: rows hidden already among them stay hidden. The Sheet named, or with no name the only
    /// Sheet of the Workbook, as <see cref="ProtectSheetAsync(string?)"/> names it. The rows are recorded in the Sheet
    /// Document and the <c>.xlsx</c>; on the Sheet shown the grid shows the rows that are left, with the Selection mapped
    /// to them. It is no step on the undo stack, which stays as it is, and the document is raised. Answers whether it
    /// changed anything.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so, the rows are not a run of the
    /// Sheet's, or they would leave none of its rows shown; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">An edit is open, the Workbook holds several Sheets and none is named
    /// (<see cref="SheetRefusalReason.SheetNotNamed"/>), or the Sheet is protected
    /// (<see cref="SheetRefusalReason.SheetProtected"/>); nothing changed.</exception>
    public async Task<bool> HideRowsAsync(int start, int count, string? sheet = null) =>
        (await AnswerAsync("hide", sheet, true, true, start, count)).GetBoolean();

    /// <summary>Shows the rows hidden among <paramref name="count"/> rows from <paramref name="start"/> on a Sheet
    /// (ADR-0731): Excel's Unhide; as <see cref="HideRowsAsync(int, int, string?)"/>.</summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so, or the rows are not a run of
    /// the Sheet's; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">An edit is open, the Workbook holds several Sheets and none is named, or
    /// the Sheet is protected; nothing changed.</exception>
    public async Task<bool> UnhideRowsAsync(int start, int count, string? sheet = null) =>
        (await AnswerAsync("hide", sheet, true, false, start, count)).GetBoolean();

    /// <summary>Hides <paramref name="count"/> columns from <paramref name="start"/> (0-based) on a Sheet (ADR-0731); as
    /// <see cref="HideRowsAsync(int, int, string?)"/>.</summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so, the columns are not a run of
    /// the Sheet's, or they would leave none of its columns shown; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">An edit is open, the Workbook holds several Sheets and none is named, or
    /// the Sheet is protected; nothing changed.</exception>
    public async Task<bool> HideColumnsAsync(int start, int count, string? sheet = null) =>
        (await AnswerAsync("hide", sheet, false, true, start, count)).GetBoolean();

    /// <summary>Shows the columns hidden among <paramref name="count"/> columns from <paramref name="start"/> on a Sheet
    /// (ADR-0731); as <see cref="UnhideRowsAsync(int, int, string?)"/>.</summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so, or the columns are not a run
    /// of the Sheet's; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">An edit is open, the Workbook holds several Sheets and none is named, or
    /// the Sheet is protected; nothing changed.</exception>
    public async Task<bool> UnhideColumnsAsync(int start, int count, string? sheet = null) =>
        (await AnswerAsync("hide", sheet, false, false, start, count)).GetBoolean();

    /// <summary>
    /// Gives a Sheet's tab the colour <paramref name="colour"/>, <c>#RRGGBB</c> in either case, or takes it away when
    /// <see langword="null"/> (ADR-0735): Excel's Tab Color. The Sheet named, or with no name the only Sheet of the
    /// Workbook, as <see cref="HideRowsAsync(int, int, string?)"/> names it. The colour is recorded in the Sheet Document
    /// and the <c>.xlsx</c>. It is no step on the undo stack, and the document is raised. Answers whether it changed
    /// anything.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so, or the colour is not
    /// <c>#RRGGBB</c>; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">An edit is open, or the Workbook holds several Sheets and none is named;
    /// nothing changed.</exception>
    public async Task<bool> SetTabColourAsync(string? colour, string? sheet = null) =>
        (await AnswerAsync("tabs", sheet, "colour", colour)).GetBoolean();

    /// <summary>
    /// Hides the Sheet named <paramref name="sheet"/> (ADR-0735): its tab is not drawn, Ctrl+PageUp and Ctrl+PageDown pass
    /// over it, and Find does not look in it; its cells, and every Formula reading them, are as they were. Where it was
    /// shown, the next Sheet not hidden is shown, or the one before where none is. It is recorded in the Sheet Document
    /// and the <c>.xlsx</c>. It is no step on the undo stack, and the document is raised. Answers whether it changed
    /// anything.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">An edit is open, or it is the only Sheet shown
    /// (<see cref="SheetRefusalReason.LastSheet"/>); nothing changed.</exception>
    public async Task<bool> HideSheetAsync(string sheet)
    {
        ArgumentNullException.ThrowIfNull(sheet);
        return (await AnswerAsync("tabs", sheet, "hide", null)).GetBoolean();
    }

    /// <summary>Shows again the Sheet named <paramref name="sheet"/>, hidden by <see cref="HideSheetAsync(string)"/>
    /// (ADR-0735): its tab is drawn in its place, and the Sheet shown stays as it is. As
    /// <see cref="HideSheetAsync(string)"/>.</summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">An edit is open; nothing changed.</exception>
    public async Task<bool> UnhideSheetAsync(string sheet)
    {
        ArgumentNullException.ThrowIfNull(sheet);
        return (await AnswerAsync("tabs", sheet, "unhide", null)).GetBoolean();
    }

    /// <summary>
    /// Gives a Sheet an AutoFilter over <paramref name="range"/> (ADR-0733), its first row the header with a button in each
    /// of its cells, and no criterion; or takes it away, every row it filtered shown, when <paramref name="range"/> is
    /// <see langword="null"/>. The Sheet named, or with no name the only Sheet of the Workbook, as
    /// <see cref="HideRowsAsync(int, int, string?)"/> names it. The AutoFilter is recorded in the Sheet Document and the
    /// <c>.xlsx</c>. It is no step on the undo stack, and the document is raised. Answers whether it changed anything.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so, or the range is one row, whole
    /// rows or whole columns; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">An edit is open, the Workbook holds several Sheets and none is named, or
    /// the Sheet is protected; nothing changed.</exception>
    public async Task<bool> SetAutoFilterAsync(CellRange? range, string? sheet = null) =>
        (await AnswerAsync("autoFilter", sheet, "set", range?.ToString(), 0, null)).GetBoolean();

    /// <summary>Takes a Sheet's AutoFilter away, every row it filtered shown (ADR-0733); as
    /// <see cref="SetAutoFilterAsync(CellRange?, string?)"/> with no range.</summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">As <see cref="SetAutoFilterAsync(CellRange?, string?)"/>.</exception>
    public async Task<bool> ClearAutoFilterAsync(string? sheet = null) =>
        (await AnswerAsync("autoFilter", sheet, "set", null, 0, null)).GetBoolean();

    /// <summary>
    /// Sets <paramref name="criterion"/> on the AutoFilter's column <paramref name="column"/> (0-based on the Sheet), or
    /// takes the column's away when <see langword="null"/>, and filters the AutoFilter's rows again by every criterion it
    /// holds (ADR-0733 sections 2 and 3), as the column's OK does. A number in a condition's operand is read in the Sheet's
    /// culture. As <see cref="SetAutoFilterAsync(CellRange?, string?)"/>.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet is named so, the Sheet has no AutoFilter, or the column is
    /// outside it; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">As <see cref="SetAutoFilterAsync(CellRange?, string?)"/>.</exception>
    public async Task<bool> FilterColumnAsync(int column, AutoFilterCriterion? criterion, string? sheet = null) =>
        (await AnswerAsync("autoFilter", sheet, "column", null, column, criterion is null ? null : CriterionJson(criterion))).GetBoolean();

    /// <summary>Filters the AutoFilter's rows again by the criteria it holds (ADR-0733 section 3): Excel's Reapply, which
    /// an edit does not do. As <see cref="SetAutoFilterAsync(CellRange?, string?)"/>.</summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet is named so, or the Sheet has no AutoFilter; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">As <see cref="SetAutoFilterAsync(CellRange?, string?)"/>.</exception>
    public async Task<bool> ReapplyAutoFilterAsync(string? sheet = null) =>
        (await AnswerAsync("autoFilter", sheet, "reapply", null, 0, null)).GetBoolean();

    // A criterion as the Script Core's engine takes it (ADR-0733): its own shape, the operators by its names.
    private static string CriterionJson(AutoFilterCriterion criterion) => criterion switch
    {
        AutoFilterValueList list => System.Text.Json.JsonSerializer.Serialize(new { kind = "values", values = list.Values, blanks = list.Blanks }),
        AutoFilterConditions conditions => System.Text.Json.JsonSerializer.Serialize(new
        {
            kind = "conditions",
            conditions = conditions.Conditions.Select(c => new { @operator = OperatorJson(c.Operator), operand = c.Operand }),
            join = conditions.Join == AutoFilterJoin.And ? "and" : "or",
        }),
        _ => throw new InvalidOperationException($"Internal: a criterion of kind {criterion.GetType().Name} is not written."),
    };

    private static string OperatorJson(AutoFilterOperator op) => op switch
    {
        AutoFilterOperator.EqualTo => "equals",
        AutoFilterOperator.NotEqualTo => "notEquals",
        AutoFilterOperator.GreaterThan => "greaterThan",
        AutoFilterOperator.GreaterThanOrEqual => "greaterThanOrEqual",
        AutoFilterOperator.LessThan => "lessThan",
        AutoFilterOperator.LessThanOrEqual => "lessThanOrEqual",
        AutoFilterOperator.BeginsWith => "beginsWith",
        AutoFilterOperator.EndsWith => "endsWith",
        AutoFilterOperator.Contains => "contains",
        AutoFilterOperator.DoesNotContain => "doesNotContain",
        _ => throw new ArgumentOutOfRangeException(nameof(op), op, "Not an AutoFilter operator."),
    };

    /// <summary>
    /// A Consumer command: does <paramref name="edit"/> as one operation on the user's undo stack, in its place in the
    /// order (ADR-0048), and raises <see cref="DocumentChanged"/>. It names no Sheet, so it is taken only while the
    /// Workbook holds one; with several, name the Sheet with <see cref="DoAsync(string, SheetEdit)"/> (ADR-0331 §6).
    /// The edit crosses to the browser as <see cref="SheetWire"/> writes it, and the Sheet there does it.
    /// </summary>
    /// <exception cref="SheetRefusedException">The Sheet refuses the operation, an edit is open
    /// (<see cref="IsEditing"/>), or the Workbook holds several Sheets
    /// (<see cref="SheetRefusalReason.SheetNotNamed"/>); nothing changed.</exception>
    /// <exception cref="FormulaSyntaxException">A typed Formula cannot be read; nothing changed.</exception>
    public Task DoAsync(SheetEdit edit)
    {
        ArgumentNullException.ThrowIfNull(edit);
        return AnswerAsync("do", null, SheetWire.Write(edit));
    }

    /// <summary>
    /// Does <paramref name="edit"/> on the Sheet named <paramref name="sheet"/>, as one operation on the user's undo stack
    /// (ADR-0331 §6), as <see cref="DoAsync(SheetEdit)"/> does it on the one Sheet. The Sheet shown stays shown, unless
    /// the edit makes or moves a Sheet as Excel's tab commands do.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so.</exception>
    /// <exception cref="SheetRefusedException">The Sheet refuses the operation, or an edit is open; nothing changed.</exception>
    /// <exception cref="FormulaSyntaxException">A typed Formula cannot be read; nothing changed.</exception>
    public Task DoAsync(string sheet, SheetEdit edit)
    {
        ArgumentNullException.ThrowIfNull(sheet);
        ArgumentNullException.ThrowIfNull(edit);
        return AnswerAsync("do", sheet, SheetWire.Write(edit));
    }

    /// <summary>
    /// Sets the parts of a Cell Format that <paramref name="change"/> names on the Selection as the grid holds it when
    /// the command runs, as one operation on the undo stack, and widens as the formatting keys do (ADR-0071, ADR-0048):
    /// done by the Sheet in the browser. Answers false when
    /// nothing is selected.
    /// </summary>
    /// <exception cref="ArgumentException">The change sets no part of a Cell Format.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The change's alignment is not one.</exception>
    /// <exception cref="SheetRefusedException">An edit is open (<see cref="IsEditing"/>); nothing changed.</exception>
    public async Task<bool> SetCellFormatAsync(CellFormatChange change)
    {
        Check(change, nameof(change));
        return (await AnswerAsync("setCellFormat", SheetWire.Write(change))).GetBoolean();
    }

    /// <summary>
    /// Sets on the Selection a change made from the Focus cell's Cell Format as it shows when the command runs, as a
    /// toggle key reads it (ADR-0071, ADR-0100): Bold on over a Focus cell that is not bold, off over one that is. It
    /// widens as Excel's Home tab buttons do. Answers
    /// false when nothing is selected, and then <paramref name="change"/> is not called.
    /// </summary>
    /// <remarks>
    /// The Focus cell is read from the browser, the change made here, and set in the browser: two round trips, between
    /// which the user can move the Selection or change the Focus cell's format. The change is then refused, and the
    /// Sheet's notice says so: set where the Selection now stands, or over a format it was not made from, it would look
    /// right and be wrong — a toggle would go the other way (ADR-0100, decided 2026-10-28). Inside a
    /// <see cref="ToolbarButton"/>'s <c>OnClick</c>, which holds the Sheet's Input Order, nothing the user does comes
    /// between them.
    /// </remarks>
    /// <param name="change">The change, made from the Focus cell's Cell Format.</param>
    /// <exception cref="ArgumentException">The change it makes sets no part of a Cell Format.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The change's alignment is not one.</exception>
    /// <exception cref="SheetRefusedException">An edit is open (<see cref="SheetRefusalReason.EditIsOpen"/>), and then
    /// <paramref name="change"/> is not called; the
    /// Selection or the Sheet shown moved (<see cref="SheetRefusalReason.SelectionMoved"/>), or the Focus cell's Cell
    /// Format changed (<see cref="SheetRefusalReason.FocusFormatChanged"/>) after it was read; nothing changed.</exception>
    public async Task<bool> SetCellFormatFromFocusAsync(Func<CellFormat, CellFormatChange> change)
    {
        ArgumentNullException.ThrowIfNull(change);
        var read = await AnswerAsync("readFocusFormat");
        if (read.ValueKind == JsonValueKind.Null)
            return false;
        var reading = read.GetProperty("reading").GetInt32();
        CellFormatChange made;
        try
        {
            made = change(SheetWire.ReadCellFormat(Text(read.GetProperty("format"))));
            Check(made, nameof(change));
        }
        catch
        {
            // The reading is let go, and what the change threw is the caller's, as it was thrown.
            await LetGoOfReadingAsync(reading);
            throw;
        }
        return (await AnswerAsync("setCellFormatFrom", reading, SheetWire.Write(made))).GetBoolean();
    }

    // A reading whose change was never made, let go of in the browser. Never thrown over what the change threw: once the
    // component or the circuit is gone, so is the browser's Sheet, and every reading it held with it.
    private async Task LetGoOfReadingAsync(int reading)
    {
        if (_disposed)
            return;
        try
        {
            var sheet = await ReadyAsync();
            await sheet.InvokeVoidAsync("forgetFocusFormat", reading);
        }
        catch (JSDisconnectedException)
        {
            // The circuit is gone, and the Sheet that held the reading with it.
        }
        catch (ObjectDisposedException) when (_disposed)
        {
            // Disposed while it was let go of: the Sheet let go of every reading as it stopped.
        }
    }

    // What both commands that set a change refuse in it, before anything crosses.
    private static void Check(CellFormatChange change, string parameter)
    {
        ArgumentNullException.ThrowIfNull(change, parameter);
        if (change.IsEmpty) throw new ArgumentException("The change sets no part of a Cell Format.", parameter);
        if (change.Alignment is { } alignment && !Enum.IsDefined(alignment))
            throw new ArgumentOutOfRangeException(parameter, alignment, "Not an alignment.");
    }

    /// <summary>
    /// Sets the Number Format of the Selection; <see langword="null"/> is General. A shorthand for
    /// <see cref="SetCellFormatAsync"/> with a change that names the Number Format alone (ADR-0071).
    /// </summary>
    /// <exception cref="SheetRefusedException">An edit is open (<see cref="IsEditing"/>); nothing changed.</exception>
    public Task<bool> SetNumberFormatAsync(NumberFormat? format) =>
        SetCellFormatAsync(new CellFormatChange { NumberFormat = format ?? NumberFormat.General });

    /// <summary>
    /// Sets the horizontal alignment of the Selection. A shorthand for <see cref="SetCellFormatAsync"/> with a change
    /// that names the Alignment alone (ADR-0071).
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">The alignment is not one.</exception>
    /// <exception cref="SheetRefusedException">An edit is open (<see cref="IsEditing"/>); nothing changed.</exception>
    public Task<bool> SetAlignmentAsync(HorizontalAlignment alignment) =>
        SetCellFormatAsync(new CellFormatChange { Alignment = alignment });

    /// <summary>
    /// The Cell Format of the cell at <paramref name="address"/> as it shows (ADR-0071): each part the cell's own, else
    /// its row's, else its column's, else the part's default, and each Border side the edge as shown. It is a read, so
    /// it answers while an edit is open too. The address names no Sheet, so it is read only while the Workbook holds
    /// one; with several, name the Sheet with <see cref="CellFormatAtAsync(string, CellAddress)"/> (ADR-0331 §6).
    /// </summary>
    /// <exception cref="SheetRefusedException">The Workbook holds several Sheets (<see cref="SheetRefusalReason.SheetNotNamed"/>).</exception>
    public async Task<CellFormat> CellFormatAtAsync(CellAddress address)
        => SheetWire.ReadCellFormat(Text(await AnswerAsync("cellFormatAt", null, address.ToString())));

    /// <summary>The Cell Format of the cell at <paramref name="address"/> on the Sheet named <paramref name="sheet"/>, as it shows (ADR-0071, ADR-0331 §6).</summary>
    /// <exception cref="ArgumentOutOfRangeException">No Sheet of the Workbook is named so.</exception>
    public async Task<CellFormat> CellFormatAtAsync(string sheet, CellAddress address)
    {
        ArgumentNullException.ThrowIfNull(sheet);
        return SheetWire.ReadCellFormat(Text(await AnswerAsync("cellFormatAt", sheet, address.ToString())));
    }

    /// <summary>
    /// The Linked Tables declared on the Workbook, in the order they were declared (ADR-0049): each one's name, columns
    /// and key, whether it is waiting for a snapshot, and how many rows the last one held.
    /// </summary>
    public async Task<IReadOnlyList<LinkedTable>> LinkedTablesAsync()
    {
        var sheet = await ReadyAsync();
        var tables = await AskAsync(sheet, "linkedTables");
        return [.. tables.EnumerateArray().Select(table =>
        {
            IReadOnlyList<string> key = Names(table.GetProperty("keyColumns"));
            return new LinkedTable(Text(table.GetProperty("name")), Names(table.GetProperty("columns")), table.GetProperty("isWaiting").GetBoolean(),
                table.GetProperty("rowCount").GetInt32(), key.Count == 1 ? key[0] : null) { KeyColumns = key };
        })];
    }

    /// <summary>
    /// Declares a Linked Table by name, columns and key, before any of its rows arrive (ADR-0049): Formulas naming it show <c>#GETTING_DATA</c> until the first
    /// snapshot is pushed, and the declaration is recorded in the Sheet Document. It is the Consumer's data, not a
    /// user's operation, so it is no step on the undo stack.
    /// </summary>
    /// <param name="name">The name Formulas read the table by.</param>
    /// <param name="columns">The column names, in order.</param>
    /// <param name="key">The key column, one of <paramref name="columns"/>, or <see langword="null"/> for none.</param>
    /// <exception cref="ArgumentException">The name or the columns are not ones a structured reference can name, or the key is not one of the columns.</exception>
    public Task DeclareLinkedTableAsync(string name, IReadOnlyList<string> columns, string? key = null) =>
        DeclareLinkedTableAsync(name, columns, key is null ? (IReadOnlyList<string>)[] : [key]);

    /// <summary>
    /// Declares a Linked Table whose rows are told apart by the Values of several columns together (ADR-0058); an empty
    /// list declares no key. Otherwise as the overload that takes one key column.
    /// </summary>
    /// <param name="name">The name Formulas read it by.</param>
    /// <param name="columns">The column names, in order.</param>
    /// <param name="key">The key's columns, each one of <paramref name="columns"/>, none twice.</param>
    /// <exception cref="ArgumentException">The name or the columns are not ones a structured reference can name, or a key column is not one of the columns, or is named twice.</exception>
    public Task DeclareLinkedTableAsync(string name, IReadOnlyList<string> columns, IReadOnlyList<string> key)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(columns);
        ArgumentNullException.ThrowIfNull(key);
        return AnswerAsync("declareLinkedTable", name, columns, key);
    }

    /// <summary>
    /// Replaces a Linked Table's data with a whole snapshot, in one step (ADR-0049): no recalculation sees part of one snapshot and part of another, nothing is
    /// raised through <see cref="DocumentChanged"/>, and nothing goes on the undo stack. The rows cross to the browser
    /// as <see cref="SheetWire.WriteRows"/> writes them.
    /// </summary>
    /// <param name="name">The declared table's name.</param>
    /// <param name="rows">The rows, each holding one Value per declared column, in order; null is a blank.</param>
    /// <exception cref="InvalidOperationException">No table of that name is declared.</exception>
    /// <exception cref="RepeatedKeyException">The table was declared with a key, and a key repeats in the snapshot: the
    /// table waits again, and every Formula that reads it shows <c>#GETTING_DATA</c> before the refusal is thrown.</exception>
    /// <exception cref="ArgumentException">A row does not have one Value per column, or holds a Value that is not data.</exception>
    public Task PushLinkedTableAsync(string name, IEnumerable<IReadOnlyList<Value?>> rows)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(rows);
        return AnswerAsync("pushLinkedTable", name, SheetWire.WriteRows(rows));
    }

    /// <summary>
    /// Recalculates the Formulas that call the <see cref="Functions"/> named, and what reads them (ADR-0843): asked once the
    /// data a function answered <c>#GETTING_DATA</c> for has come, or what it reads has changed. It is no step on the undo
    /// stack, and <see cref="WorkbookChanged"/> hears nothing.
    /// </summary>
    /// <param name="names">The functions' names, without regard to case.</param>
    /// <exception cref="ArgumentOutOfRangeException">A name is not declared; nothing changed.</exception>
    public Task RecalculateFunctionsAsync(params IReadOnlyList<string> names)
    {
        ArgumentNullException.ThrowIfNull(names);
        return AnswerAsync("recalculateFunctions", [names]);
    }

    /// <summary>The Sheet as it stands, as a Sheet Document: Entries, never Values (ADR-0048).</summary>
    /// <exception cref="InvalidOperationException">The Workbook holds several Sheets, which a Sheet Document cannot
    /// record (ADR-0331): <see cref="ToWorkbookDocumentAsync"/> records them.</exception>
    public async Task<SheetDocument> ToDocumentAsync()
    {
        var documents = await DocumentsAsync();
        return documents.GetProperty("sheet") is { ValueKind: JsonValueKind.String } sheet
            ? SheetDocument.FromJson(Text(sheet))
            : throw new InvalidOperationException("The Workbook holds several Sheets, which a Sheet Document cannot record; ToWorkbookDocumentAsync records them (ADR-0331).");
    }

    /// <summary>The Workbook as it stands, as a Workbook Document: every Sheet in order, the Sheet shown, never a Value
    /// (ADR-0331).</summary>
    public async Task<WorkbookDocument> ToWorkbookDocumentAsync()
        => WorkbookDocument.FromJson(Text((await DocumentsAsync()).GetProperty("workbook")));

    private async Task<JsonElement> DocumentsAsync()
    {
        var sheet = await ReadyAsync();
        return await AskAsync(sheet, "documents");
    }

    private async Task<bool> CommandAsync(string command) => (await AnswerAsync(command)).GetBoolean();

    // A command, in its place behind the parameters sent before it: the browser takes the calls in the order they are
    // made. A refusal, and what else the Sheet threw at the caller, cross as data, and are thrown here as the engine threw them.
    private async Task<JsonElement> AnswerAsync(string command, params object?[] args)
    {
        var sheet = await ReadyAsync();
        return Answered(await AskAsync(sheet, command, args));
    }

    // What the browser answers: in the answer itself, or held when it is too large for a message of its own. Asked
    // under the circuit's timeout, unless a token is given, which none cuts short.
    private Task<JsonElement> AskAsync(IJSObjectReference sheet, string method, params object?[] args)
        => TakenAsync(sheet, sheet.InvokeAsync<JsonElement>(method, args));

    private Task<JsonElement> AskAsync(IJSObjectReference sheet, string method, CancellationToken cancel, object?[] args)
        => TakenAsync(sheet, sheet.InvokeAsync<JsonElement>(method, cancel, args));

    private async Task<JsonElement> TakenAsync(IJSObjectReference sheet, ValueTask<JsonElement> answer)
    {
        var crossed = await answer;
        if (!global::ExGrid.Components.HeldCalls.IsHeld(crossed))
            return crossed;
        try
        {
            return await global::ExGrid.Components.HeldCalls.TakeAsync(sheet, crossed);
        }
        catch (JSException) when (_disposed)
        {
            // Disposed between the answer and its taking: the browser let go of what it held.
            throw new ObjectDisposedException(GetType().Name);
        }
    }

    private static JsonElement Answered(JsonElement answer)
    {
        if (answer.TryGetProperty("refused", out var refused))
            throw new SheetRefusedException(Refusal(refused));
        if (answer.TryGetProperty("thrown", out var thrown))
            throw Thrown(thrown);
        return answer.GetProperty("done");
    }

    // An error the Sheet threw, as the C# engine throws the same (tests/cases/README.md: the kinds both engines refuse alike).
    private static Exception Thrown(JsonElement json)
    {
        var message = Text(json.GetProperty("message"));
        return Text(json.GetProperty("kind")) switch
        {
            "argument" => new ArgumentException(message),
            "outOfRange" => new ArgumentOutOfRangeException(null, message),
            "invalidOperation" => new InvalidOperationException(message),
            "formulaSyntax" => new FormulaSyntaxException(Text(json.GetProperty("formula")), json.GetProperty("position").GetInt32(), Text(json.GetProperty("reason"))),
            "repeatedKey" => SheetWire.ReadRepeatedKey(Text(json.GetProperty("repeatedKey"))),
            "sheetDocument" => new SheetDocumentException(message)
            {
                DocumentVersion = json.GetProperty("documentVersion") is { ValueKind: JsonValueKind.Number } version ? version.GetInt32() : null,
            },
            var kind => new InvalidOperationException($"Internal: the Script Core threw an error of the kind '{kind}': {message}"),
        };
    }

    // The browser's Sheet, once it is attached: a command made before waits for it, and one made after the component
    // is disposed, or once the script was refused, is refused.
    private async Task<IJSObjectReference> ReadyAsync()
    {
        var sheet = await _ready.Task;
        ObjectDisposedException.ThrowIf(_disposed, this);
        if (sheet is null && _attachFailure is { } failure)
            throw new InvalidOperationException("The Sheet did not open in the browser, so nothing was run: " + failure.Message, failure);
        return sheet ?? throw new InvalidOperationException(
            "The browser holds another version's ExSheet script, so the Sheet did not open; reloading the page loads this version's (ADR-0123).");
    }

    private static SheetRefusal Refusal(JsonElement json)
        => new(Member<SheetRefusalReason>(Text(json.GetProperty("reason"))), Text(json.GetProperty("message")))
        {
            Cell = json.TryGetProperty("cell", out var cell) && cell.ValueKind == JsonValueKind.String ? CellAddress.Parse(Text(cell)) : null,
        };

    private static string[] Names(JsonElement json) => [.. json.EnumerateArray().Select(Text)];

    // A Selection as the browser writes it: its ranges, its Focus, and which range holds it; no range for none.
    private static GridSelection Selection(JsonElement json)
    {
        var ranges = json.GetProperty("ranges").EnumerateArray().Select(range => new SelectionRange(
            range.GetProperty("topRow").GetInt32(), range.GetProperty("leftColumn").GetInt32(),
            range.GetProperty("rowCount").GetInt32(), range.GetProperty("columnCount").GetInt32())).ToArray();
        if (ranges.Length == 0)
            return GridSelection.Empty;
        var focus = json.GetProperty("focus");
        return GridSelection.Reported(
            ranges, new CellPosition(focus.GetProperty("row").GetInt32(), focus.GetProperty("column").GetInt32()), json.GetProperty("focusRangeIndex").GetInt32());
    }

    private static string Text(JsonElement json) => json.GetString() ?? throw new InvalidOperationException("Internal: the Script Core sent null for a text.");

    private static void WriteSize(Utf8JsonWriter json, string name, ViewportSize size)
    {
        if (size.IsStretch)
            json.WriteString(name, "stretch");
        else
            json.WriteNumber(name, size.Px);
    }

    // An enum member as the Script Core spells it: `NumericalCount` is `numericalCount`.
    private static string Camel<TEnum>(TEnum value) where TEnum : struct, Enum
    {
        var name = value.ToString();
        return string.Concat(char.ToLowerInvariant(name[0]).ToString(), name.AsSpan(1));
    }

    // The member the Script Core spelt, refused when it names none.
    private static TEnum Member<TEnum>(string camel) where TEnum : struct, Enum
        => Enum.TryParse<TEnum>(camel, ignoreCase: true, out var value) && Enum.IsDefined(value) && Camel(value) == camel
            ? value
            : throw new InvalidOperationException($"Internal: the Script Core sent '{camel}', which is no {typeof(TEnum).Name}.");

    private static string Json(Action<Utf8JsonWriter> write)
    {
        var buffer = new ArrayBufferWriter<byte>();
        using (var json = new Utf8JsonWriter(buffer))
            write(json);
        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }

    // The address a package's file is asked for at (ADR-0123), as ExGrid's PackageStylesheet gives it: the host's
    // fingerprinted address where it knows one, else the path with the version as `?v=`. Written again here rather than
    // taken from ExGrid's internals, which no package of the family reads (ADR-0201).
    private static string AddressOf(ResourceAssetCollection assets, string path, string version)
    {
        var fingerprinted = assets[path];
        return fingerprinted != path ? fingerprinted : $"{path}?v={version}";
    }

    /// <inheritdoc />
    public async ValueTask DisposeAsync()
    {
        if (_disposed)
            return;
        _disposed = true;
        _ready.TrySetResult(null);
        Calls.Stopped();
        // An opening under way reads no further, and lands nowhere.
        foreach (var opening in _openings.Values)
            opening.Cancel.Cancel();
        // While it attaches, the Sheet it makes is stopped once it is made, and the bridge let go after it.
        if (_attaching)
            return;
        await ReleaseAsync(_sheet, _module);
        _bridge?.Dispose();
    }

    /// <summary>Stops the browser's Sheet, and lets go what .NET holds of the browser.</summary>
    private static async Task ReleaseAsync(IJSObjectReference? sheet, IJSObjectReference? module)
    {
        try
        {
            if (sheet is not null)
            {
                await sheet.InvokeVoidAsync("dispose");
                await sheet.DisposeAsync();
            }
            if (module is not null)
                await module.DisposeAsync();
        }
        catch (Exception ex) when (ex is JSDisconnectedException or OperationCanceledException)
        {
            // The circuit is gone, or is closing and has called off what it had sent the browser, and the browser's
            // Sheet goes with it: nothing is left there to stop.
        }
    }
}
