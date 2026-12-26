using ExGrid.Cells;
using ExGrid.Undo;

namespace ExGrid;

/// <summary>
/// <c>GridSource.From</c>: everything is in hand, so the Window is the whole
/// filtered-and-sorted result and nothing is ever loading (ADR-0001).
///
/// Columns reach the source at bind time through <see cref="OnColumnsChanged"/> — the
/// markup column declaration stays the single source of truth (ADR-0023). Until they
/// arrive the Window is the input order unchanged, and a sort or filter change is
/// refused: it cannot happen through the grid, so it is a Consumer bug.
///
/// A refused change leaves the source exactly as it was: every change is computed
/// first and committed only on success.
///
/// <para><b>Given a Row Key, it takes live data</b> (ADR-0141): a Change Batch through
/// <see cref="Apply(GridChangeBatch{TRow})"/>, or a whole new list paired by key through
/// <see cref="ReplaceAll(IReadOnlyList{TRow})"/>. The changes are gathered on the source's clock and reach the grid at
/// most once every <see cref="GatherInterval"/>, from the newest version, never half a batch; the
/// result is brought up to date incrementally, equal to a whole requery; the Row Sequence Version
/// moves exactly when the result's sequence moved; the source names its rows by the key
/// (<see cref="RowKey"/>), vouches that no Window holds a row twice, and answers the Change
/// Highlight (<see cref="CellChangedAt"/>). Without a key it is the source it always was.</para>
///
/// <para><b>Threads.</b> A change may be applied on any thread, and the gathering timer fires on
/// the clock's. Every change is checked and taken in under one lock, and the Window and version the
/// grid reads are replaced together on the context the source was built on — on Blazor, the
/// renderer's — which is where the grid reads them; where there is none, as on WebAssembly or in a
/// test, they are replaced on the thread that applies them. The grid's own calls (a sort, a filter,
/// <see cref="ReplaceRow"/>, <see cref="PublishGathered"/>) arrive on that context.</para>
/// </summary>
public sealed class InMemoryGridSource<TRow> : IGridSource<TRow>, IPinnedRowsSource<TRow>, IGroupSpansSource<TRow>, IRestoringSource<TRow>, IRowFitSource<TRow>, IRowPanelsSource, IBindsToOneCircuit
{
    CircuitBinding IBindsToOneCircuit.Binding { get; } = new();

    // Replaced by another array only where the user's own rows are added or taken out (ADR-0858).
    private TRow[] _rows;
    private IReadOnlyList<ColumnInfo<TRow>>? _columns;
    // The rows put after the result, from it (ADR-0600, section 7), and the result without them: what the Query, a
    // change and an edit are compared with. The Window is this and the trailing rows.
    private readonly Func<IReadOnlyList<TRow>, IReadOnlyList<TRow>>? _trailingRows;
    private IReadOnlyList<TRow> _result = [];
    // The grouping (ADR-0710) or the tree (ADR-0861), the tree again as itself, and beside each row of the Window before the trailing rows, what a row the grouping made
    // stands for, null for a row of the data.
    private readonly Rows.IRowArranger<TRow>? _arranger;
    private readonly Rows.RowTreeArranger<TRow>? _tree;
    // The trailing rows of the Windows made under a grouping, which stand under no group (ADR-0860). Weak, as what a group
    // row stands for is.
    private readonly System.Runtime.CompilerServices.ConditionalWeakTable<object, object> _trailed = new();
    private IReadOnlyList<Rows.MadeRow?> _madeFor = [];
    // What the grid paints of each row of the Window that its instance does not say, where a tree is shown.
    private IReadOnlyList<int>? _signs;

    // ---- Live data, under a Row Key (ADR-0141). All null or empty without one. ----------------

    private readonly Func<TRow, object>? _key;
    private readonly KeyedRows<TRow>? _keyed;
    private readonly ChangeGatherer? _gatherer;
    private readonly CellChangeTimes<TRow>? _changeTimes;
    // Where the Window and the version are replaced: the context the source was built on, where
    // the grid reads them (see the summary).
    private readonly SynchronizationContext? _context;
    private readonly object _gate = new();
    // The rows changed since the Window was last computed, by key: the version it was computed
    // from, recorded at the first change. What the next publication pairs with what is held then.
    private readonly Dictionary<object, Pending> _pending = new();
    // The Window as an array, and each row's place in the base order beside it: what the
    // incremental requery merges into.
    private TRow[] _window = [];
    private long[] _windowOrdinals = [];
    // A publication decided on and not yet run: changes arriving meanwhile go with it.
    private bool _publishing;
    // A whole new list put the base in another order since the Window was last computed (D7): the
    // Window's ordinals are of the order before, and the next publication requeries whole.
    private bool _reordered;
    // Moves with every change to which rows are held, their order and what stands under what, and with no other: a step that
    // places rows is planned over it (ADR-0790 section 6).
    private long _shape;

    internal InMemoryGridSource(
        IReadOnlyList<TRow> rows, Func<IReadOnlyList<TRow>, IReadOnlyList<TRow>>? trailingRows = null, Rows.GridRowGrouping<TRow>? grouping = null)
    {
        _trailingRows = trailingRows;
        (_arranger, Groups) = Grouped(grouping);
        // Snapshot: the base stays immutable even if the Consumer mutates the list it
        // passed in, so the Window and the version diff baseline cannot drift silently. A row is told from
        // every other by its instance, so a null row, or one instance handed twice, is refused here, and no
        // Window this source hands over holds a row twice (ADR-0003, ADR-0141).
        DistinctRows.Refuse(rows, nameof(rows));
        _rows = rows.ToArray();
        Show(_rows, Arranged(_rows, [], []));
        Marks = new Rows.InMemoryRowMarks<TRow>(this, _rows);
        RowPanels = PanelsOf();
    }

    internal InMemoryGridSource(
        IReadOnlyList<TRow> rows, Func<TRow, object> rowKey, TimeProvider clock, Func<IReadOnlyList<TRow>, IReadOnlyList<TRow>>? trailingRows = null,
        Rows.GridRowGrouping<TRow>? grouping = null, Rows.GridRowTree<TRow>? tree = null)
    {
        _key = rowKey;
        _trailingRows = trailingRows;
        (_arranger, Groups) = Grouped(grouping);
        if (tree is not null)
        {
            _arranger = _tree = new Rows.RowTreeArranger<TRow>(tree, rowKey);
            Tree = new Rows.RowTree<TRow>(_tree, Rearrange);
        }
        // Keys are checked before anything is kept: a repeated or null key is refused by name.
        _keyed = new KeyedRows<TRow>(rows, rowKey);
        _rows = [];
        (_window, _windowOrdinals) = _keyed.Snapshot();
        Show(_window, Arranged(_window, [], []));
        _context = SynchronizationContext.Current;
        _gatherer = new ChangeGatherer(clock, OnGatherDue);
        _changeTimes = new CellChangeTimes<TRow>(rowKey, clock);
        Marks = new Rows.InMemoryRowMarks<TRow>(this);
        RowPanels = PanelsOf();
    }

    /// <summary>The groups of this source's rows, and which are open (ADR-0710); null for a source made without a
    /// grouping.</summary>
    public Rows.RowGroups<TRow>? Groups { get; }

    /// <summary>The tree of this source's rows, and which are open (ADR-0861); null for a source made without one.</summary>
    public Rows.RowTree<TRow>? Tree { get; }

    /// <summary>The Row Marks of this source (ADR-0043): kept per row of the base, by
    /// identity, and carried across <see cref="ReplaceRow"/>. What a Mark Column bound to
    /// this source reads and reports to. Under a Row Key they are kept by key, and follow a
    /// row through its versions (ADR-0140).</summary>
    public Rows.InMemoryRowMarks<TRow> Marks { get; }

    Rows.IRowMarks<TRow>? IGridSource<TRow>.Marks => Marks;

    /// <summary>What the user has changed in this source and not saved (ADR-0858); null until
    /// <see cref="TrackUnsaved"/> is called.</summary>
    public Rows.UnsavedChanges<TRow>? Unsaved { get; private set; }

    /// <summary>
    /// Keeps, from now on, what the user changes and has not saved (ADR-0858): every <see cref="ReplaceRow"/>, Replace All,
    /// insertion and <see cref="DeleteRows"/>, so the changes can be saved together, marked in the grid and put back. Live
    /// changes are the server's and are not unsaved. Needs a Row Key, and is called once, before the user's first change.
    /// </summary>
    /// <param name="rebase">Makes one row where live data has changed a row the user has changed too: the user's version, the
    /// version it was made from, and the server's newest, which it answers with the user's own values in it, as in
    /// <c>(mine, start, theirs) => theirs with { Price = mine.Price == start.Price ? theirs.Price : mine.Price }</c>. Answer
    /// the server's row itself where nothing of the user's is left. It is called under the source's lock, so it reads
    /// nothing but the rows. Null is for a source without live data: a live change that meets the user's is then refused,
    /// with an <see cref="InvalidOperationException"/>, rather than either being lost.</param>
    /// <exception cref="InvalidOperationException">The source was given no Row Key, or tracks already.</exception>
    public Rows.UnsavedChanges<TRow> TrackUnsaved(Func<TRow, TRow, TRow, TRow>? rebase = null)
    {
        if (_keyed is null)
            throw NoKey(nameof(TrackUnsaved));
        if (Unsaved is not null)
            throw new InvalidOperationException("This source tracks what is unsaved already: read Unsaved (ADR-0858).");
        return Unsaved = new Rows.UnsavedChanges<TRow>(this, _gate, rebase);
    }

    internal object KeyOfRow(TRow row) => _keyed!.KeyOf(row, "The row");

    /// <summary>Puts rows back as one change of the user's own (ADR-0858): <paramref name="plan"/> is read under the lock,
    /// and <paramref name="taken"/> called under it once the change is in.</summary>
    internal void PutBack(Func<Rows.UnsavedChanges<TRow>.PutBackPlan> plan, Action taken)
    {
        var keyed = _keyed!;
        bool raise;
        // Putting everything back is the user's own change too, and one step of their history (ADR-0790).
        RowsWrite<TRow>[] writes = [];
        lock (_gate)
        {
            var (changed, removed, restored) = plan();
            var change = new ChangePlan([.. restored.Select(row => (row.Key, row.Row))], changed, removed, []);
            if (restored.Count > 0)
                change = change with { Order = OrderPutBack(OrderedKeys(keyed).Where(key => !removed.Contains(key)), restored) };
            var gone = Recording && removed.Count > 0 ? RunsHeld(keyed, [.. removed]) : [];
            var pairs = changed.ConvertAll(row => new Finding.GridReplacedRow<TRow>(HeldUnder(keyed, row.Key), row.Row));
            Fold(keyed, change, byUser: true);
            var back = Recording && restored.Count > 0 ? RunsHeld(keyed, [.. restored.Select(row => row.Key)]) : [];
            writes = [new RowsWrite<TRow>.Moved(false, gone), new RowsWrite<TRow>.Replaced(pairs), new RowsWrite<TRow>.Moved(true, back)];
            taken();
            raise = PublishPending();
        }
        Published(raise);
        Record(writes);
    }

    private static TRow HeldUnder(KeyedRows<TRow> keyed, object key) => keyed.TryGet(key, out var row, out _)
        ? row
        : throw new InvalidOperationException($"Internal: the Row Key '{key}' is not held.");

    /// <summary>The runs the rows under these keys make among the rows held.</summary>
    private static List<RowRun<TRow>> RunsHeld(KeyedRows<TRow> keyed, HashSet<object> keys) =>
        StepDraft<TRow>.RunsOf(OrderedKeys(keyed), keys, key => HeldUnder(keyed, key), key => key);

    /// <summary>Puts deleted keys back where they stood: each after the key it followed, once that one is there, the last
    /// deleted first.</summary>
    private static object[] OrderPutBack(IEnumerable<object> held, List<(object Key, TRow Row, object? After)> restored)
    {
        var order = held.ToList();
        var waiting = restored;
        while (waiting.Count > 0)
        {
            var left = new List<(object Key, TRow Row, object? After)>();
            foreach (var row in waiting)
            {
                var at = row.After is null ? 0 : order.IndexOf(row.After) + 1;
                if (row.After is not null && at == 0)
                    left.Add(row);
                else
                    order.Insert(at, row.Key);
            }
            if (left.Count == waiting.Count)
            {
                // What they followed is gone for good: they come back at the end.
                order.AddRange(left.Select(row => row.Key).Reverse());
                break;
            }
            waiting = left;
        }
        return [.. order];
    }

    /// <summary>The keys held, in the source's order.</summary>
    private static List<object> OrderedKeys(KeyedRows<TRow> keyed) => [.. keyed.Snapshot().Rows.Select(row => keyed.KeyOf(row, "The row"))];

    /// <summary>The Row Key this source was given (ADR-0140/0141), or null for none. The grid
    /// pairs a row's next version with the one it painted by it.</summary>
    public Func<TRow, object>? RowKey => _key;

    /// <summary>True: the source refuses a repeated or null key, or without one a null row or an
    /// instance handed twice, at construction and in every change, so no Window it hands over holds a
    /// row twice, and the grid need not check (ADR-0003, ADR-0141).</summary>
    public bool VouchesDistinctRows => true;

    /// <summary>
    /// The Change Highlight of this source (ADR-0141, on ADR-0067's rules), to hand to the grid's
    /// <c>CellChangedAt</c>; null without a Row Key, which pairs nothing. One delegate for the
    /// source's life, so only a row with a new instance asks again (LV-9).
    /// <list type="bullet">
    /// <item>A cell is marked when a changed row's painted text differs from its previous
    /// version's; a change the format hides is not marked.</item>
    /// <item>Every cell of a row that appears in the result is marked.</item>
    /// <item>A sort, a filter or a column change marks nothing; neither does the Consumer's own
    /// edit through <see cref="ReplaceRow"/>.</item>
    /// </list>
    /// The painted text is <see cref="ColumnInfo{TRow}.TextOf"/>: the column's <c>Format</c>, as the
    /// grid paints a value cell. <b>A grid's <c>PaintedText</c> declaration is not seen here</b>
    /// (ADR-0050): a source compares what the columns say, and a cell whose painted text a
    /// declaration of the grid's alone changes is marked by the values beneath it. Nothing is
    /// compared until this is first read. A change time is kept for
    /// <see cref="ChangeTimesKeptFor"/>.
    /// </summary>
    public CellChangeOf<TRow>? CellChangedAt => _changeTimes?.Delegate;

    /// <summary>
    /// How long the source keeps a cell's change time for <see cref="CellChangedAt"/>: one minute
    /// unless set. A time older than this answers nothing, so set it to at least the grid's
    /// <c>ChangeHighlightDuration</c>. Bounding it is what keeps the memory of a source whose rows
    /// all change in the end to the rows that changed lately. Set without a Row Key, it is refused:
    /// nothing is paired, so nothing is kept.
    /// </summary>
    public TimeSpan ChangeTimesKeptFor
    {
        get => _changeTimes?.KeptFor ?? CellChangeTimes<TRow>.DefaultKeptFor;
        set => (_changeTimes ?? throw NoKey(nameof(ChangeTimesKeptFor))).KeptFor = value;
    }

    /// <summary>
    /// The shortest time between two live changes reaching the grid (ADR-0141/0067): 250 ms unless
    /// set. The first change after a quiet interval reaches it at once; the changes within an
    /// interval reach it as one, at the interval's end, from the newest version. Zero passes every
    /// change as it comes. Negative is refused, and so is setting it without a Row Key, where there
    /// is nothing to gather.
    /// </summary>
    public TimeSpan GatherInterval
    {
        get => _gatherer?.Interval ?? ChangeGatherer.DefaultInterval;
        set
        {
            var gatherer = _gatherer ?? throw NoKey(nameof(GatherInterval));
            bool ask;
            lock (_gate)
            {
                gatherer.Interval = value;
                ask = Decide();
            }
            if (ask)
                Dispatch();
        }
    }

    /// <summary>The whole result: the rows under the Filter and Sorts in force, or the
    /// input order until the columns arrive (ADR-0023).</summary>
    public IReadOnlyList<TRow> Window { get; private set; } = [];

    /// <summary>Everything is in hand, so the Pinned Rows are in the Window wherever the Viewport stands, and nothing
    /// is fetched for them (ADR-0600, section 6). Counts below 0 are refused.</summary>
    /// <param name="leading">How many of the result's first rows the grid holds.</param>
    /// <param name="trailing">How many of the result's last rows the grid holds.</param>
    public void OnPinnedRowsChanged(int leading, int trailing)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(leading);
        ArgumentOutOfRangeException.ThrowIfNegative(trailing);
    }

    /// <summary>None: the Window holds every Pinned Row (ADR-0600).</summary>
    public IReadOnlyList<GridPinnedRow<TRow>> PinnedRows => [];

    /// <summary>How far each open group of a grouped source, or each open row of a tree, reaches, so the grid holds its row while
    /// its rows scroll by; null without either, or where it holds none (ADR-0711).</summary>
    public GridGroupSpans<TRow>? GroupSpans { get; private set; }

    private Func<TRow, double?>? _rowHeightOf;
    // The heights last answered, and the Window they were answered for: null while they are owed.
    private RowHeights? _rowHeights;
    private IReadOnlyList<TRow>? _heightsOf;

    /// <summary>
    /// The height of a row that is not the grid's row height, in CSS pixels, and null for one that is (ADR-0870), which
    /// where a column wraps is the height its text takes (ADR-0872); null, as it is unless set, where no row has one of its
    /// own. Asked of every row of the result each time the result
    /// changes, the group, subtotal and trailing rows among them, so the grid knows where each row stands without painting
    /// it. Heights kept beside the rows, one the user dragged, say, are asked again by <see cref="RowHeightsChanged"/>.
    /// Setting it asks every row, and raises <see cref="StateChanged"/>.
    /// </summary>
    public Func<TRow, double?>? RowHeightOf
    {
        get => _rowHeightOf;
        set
        {
            if (ReferenceEquals(_rowHeightOf, value))
                return;
            _rowHeightOf = value;
            _heightsOf = null;
            StateChanged?.Invoke();
        }
    }

    /// <summary>The heights of the rows of the result (ADR-0870): what <see cref="RowHeightOf"/> answers, and for a row it
    /// answers nothing for, what the text of its wrapped cells takes (ADR-0872); null where neither is asked. The same
    /// instance while no height has changed.</summary>
    public RowHeights? RowHeights
    {
        get
        {
            var (own, fitted) = (_rowHeightOf, _fitted);
            if (own is null && fitted is null)
                return null;
            var window = Window;
            if (!ReferenceEquals(_heightsOf, window))
            {
                fitted?.LetGo(BaseCount(), BaseRows, window);
                var heights = global::ExGrid.RowHeights.OfRows(window.Count, at => own?.Invoke(window[at]) ?? fitted?.HeightOf(window[at]));
                if (!heights.Equals(_rowHeights))
                    _rowHeights = heights;
                _heightsOf = window;
            }
            return _rowHeights;
        }
    }

    // What the grid's wrapped columns ask of each row, and what was counted (ADR-0872); null where none wraps.
    private FittedHeights? _fitted;

    /// <summary>Every row is in hand, so each is as tall as the text of its wrapped cells takes (ADR-0872), unless
    /// <see cref="RowHeightOf"/> answers a height of its own for it. A row's text is counted once, and again when the row, a
    /// wrapped column or its width changes.</summary>
    /// <param name="fit">What a row's height is counted by, or null for nothing.</param>
    public void OnRowFitChanged(GridRowFit<TRow>? fit)
    {
        if (ReferenceEquals(fit, _fitted?.Fit))
            return;
        var before = RowHeights;
        _fitted = fit is null ? null : new FittedHeights(fit);
        _heightsOf = null;
        if (!ReferenceEquals(before, RowHeights))
            StateChanged?.Invoke();
    }

    // The height each row's text takes, counted once for each row: a row that changed is another instance (ADR-0003), and
    // one that is a value is counted each time. The rows a Filter hides are kept, since it may show them again.
    private sealed class FittedHeights(GridRowFit<TRow> fit)
    {
        private const int LeastKept = 4096;

        private Dictionary<object, double?> _heights = new(ReferenceEqualityComparer.Instance);

        internal GridRowFit<TRow> Fit => fit;

        // Lets go the rows no longer in hand, as soon as they are as many as the rows that are: a live source's old versions, and
        // the group rows of arrangements before.
        internal void LetGo(int inHandCount, Func<IReadOnlyList<TRow>> inHand, IReadOnlyList<TRow> window)
        {
            if (_heights.Count <= Math.Max(LeastKept, 2 * ((long)inHandCount + window.Count)))
                return;
            var held = new Dictionary<object, double?>(inHandCount, ReferenceEqualityComparer.Instance);
            foreach (var row in inHand().Concat(window))
            {
                if (row is not null && _heights.TryGetValue(row, out var height))
                    held.TryAdd(row, height);
            }
            _heights = held;
        }

        internal double? HeightOf(TRow row)
        {
            if (typeof(TRow).IsValueType || row is null)
                return fit.HeightOf(row);
            if (!_heights.TryGetValue(row, out var height))
                _heights.Add(row, height = fit.HeightOf(row));
            return height;
        }
    }

    /// <summary>Asks <see cref="RowHeightOf"/> again for every row of the result (ADR-0870): call it when a height kept beside
    /// the rows changed. The grid keeps the row at its top edge where it is; the rows, their order and the Selection
    /// stand. Refused while <see cref="RowHeightOf"/> is not set.</summary>
    public void RowHeightsChanged()
    {
        if (_rowHeightOf is null)
            throw new InvalidOperationException("RowHeightOf is not set, so no row of this source has a height of its own to ask again (ADR-0870).");
        var before = RowHeights;
        _heightsOf = null;
        if (!ReferenceEquals(before, RowHeights))
            StateChanged?.Invoke();
    }

    /// <summary>
    /// How tall the Row Panel under a row is once it is open, in CSS pixels, and null for a row with none to open (ADR-0876);
    /// null, as it is unless set, where no row has one. Said and never measured: contents taller than it scroll in it. Asked of
    /// this source's rows alone, never of a group, a subtotal or a trailing row, and again for every panel open by
    /// <see cref="Rows.RowPanels{TRow}.HeightsChanged"/>. The grid's <c>RowPanel</c> fills the panels, and <see cref="RowPanels"/> says
    /// which are open. Refused on a source without a Row Key.
    /// </summary>
    public Func<TRow, double?>? RowPanelHeightOf
    {
        get => RowPanels.HeightOf;
        set
        {
            if (!ReferenceEquals(RowPanels.HeightOf, value))
                RowPanels.Take(value);
        }
    }

    /// <summary>Which Row Panels of this source are open (ADR-0876); none while <see cref="RowPanelHeightOf"/> is not
    /// set.</summary>
    public Rows.RowPanels<TRow> RowPanels { get; }

    /// <summary>The rows of the result whose panel is open, each with its panel's height (ADR-0876); null while there are none.
    /// The same instance while none has changed.</summary>
    public RowHeights? RowPanelHeights => RowPanels.Over(Window);

    private Rows.RowPanels<TRow> PanelsOf() => new(_key, Holds, BaseRows, () => Window, () => StateChanged?.Invoke());

    private bool Holds(object key)
    {
        lock (_gate)
            return _keyed is not null && _keyed.Holds(key);
    }

    /// <summary>Always 0: everything is in hand, so the Window is the whole result and
    /// starts at its beginning (ADR-0001).</summary>
    public int WindowStart => 0;

    /// <summary>Post-filter count — what feeds the pager (ADR-0015). Stated rather than
    /// left null even though the Window is the whole result: a Consumer reading it for a
    /// count display should not have to know that convention.</summary>
    public int? TotalCount => Window.Count;

    /// <summary>The Sort in force, outermost first; empty for the input order. A copy of
    /// the list last applied.</summary>
    public IReadOnlyList<SortSpec> Sorts { get; private set; } = [];

    /// <summary>The Filter in force, or null for none — a structural copy of the one last
    /// applied, so the Consumer's own collections behind it can change without reaching
    /// this (ADR-0023).</summary>
    public GridFilter? Filter { get; private set; }

    /// <summary>Always false: everything is in hand, so no answer is ever in flight.</summary>
    public bool IsLoading => false;

    /// <summary>
    /// Identifies the order of the rows, not their values. Bumped only when the visible
    /// sequence actually differs after a change — a no-op change must not clear the
    /// selection (ADR-0011). Under a Row Key the sequence is of keys: a row replaced by a new
    /// instance under its key stands where it stood (ADR-0141, LV-7).
    /// </summary>
    public int RowSequenceVersion { get; private set; }

    /// <summary>Raised after a change the grid paints is applied — a new Sort or Filter,
    /// a moved sequence, a replaced row, live changes reaching the grid; the binding layer
    /// repushes from here. A no-op raises nothing.</summary>
    public event Action? StateChanged;

    // ---- Undo (ADR-0790) -------------------------------------------------------------------------

    /// <summary>
    /// The undo stack this source records the user's writes in (ADR-0790): what <see cref="ReplaceRow"/>,
    /// <see cref="ReplaceRows"/>,
    /// <see cref="Replace(Finding.GridReplaceRequest, Func{TRow, string, string, Finding.GridReplaceWrite{TRow}}, Func{TRow, string, string}, IReadOnlyList{GridColumn{TRow}})"/>,
    /// <see cref="InsertRows"/> and the like, <see cref="DeleteRows"/> and the Unsaved Changes' <c>Discard</c> write. Null, unless set, for none. Give the grid the same one. Live data, a Change Batch or a new list, is never
    /// recorded. An application whose store owns the rows and has a history of its own sets none here.
    /// </summary>
    public GridUndoStack? History { get; set; }

    /// <summary>
    /// Puts back a row that a live change has replaced since the step (ADR-0790 section 6): given the row as it stands now,
    /// and as the step found it and left it, answers the row now with what differs between those two as it should be, a
    /// new instance, or null where that cannot be done, and the step is refused. The arguments are <c>now</c>, <c>from</c>
    /// and <c>to</c>, and what is put back is <c>to</c>'s. Answer null too where <c>now</c> no longer holds what the step wrote,
    /// <c>from</c>'s value: nothing else checks it, and the undo would take back somebody else's change unseen. Unless set,
    /// a step over a row that a live change has replaced is refused. It may be asked more than once for one step, and only
    /// answers: it writes nothing.
    /// </summary>
    public Func<TRow, TRow, TRow, TRow?>? RestoreRow { get; set; }

    /// <summary>Raised for each step of <see cref="History"/> that was undone or redone in this source, once the stack has
    /// moved, with the rows as they stood and stand: where an application that saves each edit saves its undo (ADR-0790
    /// section 7).</summary>
    public event Action<GridRestored<TRow>>? RowsRestored;

    /// <summary>What the last undo or redo put back, which the grid selects, brings into view and says (ADR-0790); null
    /// while there has been none.</summary>
    public GridRestored<TRow>? Restored { get; private set; }

    /// <summary>Takes the grid's columns and requeries under the Filter and Sorts in
    /// force. The same columns again are a no-op, and new ones raise
    /// <see cref="StateChanged"/> only when the visible sequence moved — the grid pushed
    /// them, so it already knows.</summary>
    public void OnColumnsChanged(IReadOnlyList<ColumnInfo<TRow>> columns)
    {
        ArgumentNullException.ThrowIfNull(columns);
        Commit(columns, Filter, Sorts);
    }

    /// <summary>Applies a new Sort by requerying, bumping
    /// <see cref="RowSequenceVersion"/> only when the visible sequence actually moved. An
    /// equal list is a no-op; before the columns have arrived the change is refused
    /// (ADR-0023).</summary>
    public void OnSortChanged(IReadOnlyList<SortSpec> sorts)
    {
        ArgumentNullException.ThrowIfNull(sorts);
        RequireColumns();
        Commit(_columns!, Filter, sorts);
    }

    /// <summary>Applies a new Filter by requerying, bumping
    /// <see cref="RowSequenceVersion"/> only when the visible sequence actually moved. An
    /// equal Filter is a no-op; before the columns have arrived the change is refused
    /// (ADR-0023).</summary>
    public void OnFilterChanged(GridFilter? filter)
    {
        RequireColumns();
        Commit(_columns!, filter, Sorts);
    }

    /// <summary>
    /// The Consumer's half of an Edit Intent (ADR-0007), provided by the library so
    /// nobody hand-writes it wrong: the edited row is replaced by a <b>new
    /// instance</b> — identity, not mutation, is the change signal (ADR-0003) — and
    /// the result requeries under the Filter and Sorts in force. The Row Sequence
    /// Version moves only when the visible sequence actually changed (an edit to the
    /// sorted column can move the row; ADR-0011 then drops the selection, correctly),
    /// so an ordinary value edit keeps the selection and the continuous-entry flow.
    ///
    /// <para>Under a Row Key it is a user's own edit, and it is not gathered (ADR-0141): it
    /// reaches the grid at once, bringing the live changes gathered so far with it, and it marks
    /// nothing of its own. <paramref name="row"/> must be the version the source holds under its
    /// key; one a live change has replaced since is refused by name rather than written over, since
    /// a replacement built from it would quietly undo that change. The replacement keeps the key.</para>
    /// </summary>
    public void ReplaceRow(TRow row, TRow replacement)
    {
        ArgumentNullException.ThrowIfNull(row);
        ArgumentNullException.ThrowIfNull(replacement);
        if (ReferenceEquals(row, replacement))
        {
            throw new ArgumentException(
                "The replacement is the same instance as the row. An in-place rewrite does not reach the " +
                "screen — hand over a new instance; identity is the change signal (ADR-0003/0007).",
                nameof(replacement));
        }
        if (_keyed is not null)
        {
            ReplaceKeyedRow(row, replacement);
            Record(new RowsWrite<TRow>.Replaced([new(row, replacement)]));
            return;
        }
        // Located by identity, never by value: with record rows, value equality would
        // land the edit on the first value-equal duplicate — the wrong row — and let a
        // stale equal instance pass the refusal below (ADR-0003/0007).
        var index = -1;
        for (var i = 0; i < _rows.Length; i++)
        {
            if (ReferenceEquals(_rows[i], row))
            {
                index = i;
                break;
            }
        }
        if (index < 0)
        {
            throw new ArgumentException(
                "The row is not in this source. An Edit Intent carries the instance the grid painted; a " +
                "different or stale instance cannot be resolved onto the base (ADR-0007).", nameof(row));
        }
        for (var i = 0; i < _rows.Length; i++)
        {
            if (ReferenceEquals(_rows[i], replacement))
                throw DistinctRows.Repeated(i, index, nameof(replacement));
        }
        RequireColumns();

        ArrangedRows? arranged = null;
        if (_arranger is not null)
        {
            // Made on a copy, before anything is taken in: a function of the Consumer's that throws leaves the row as it was.
            var staged = (TRow[])_rows.Clone();
            staged[index] = replacement;
            arranged = Arranged(GridQueryEngine.Apply(staged, _columns!, Filter, Sorts), _columns!, Sorts);
        }
        _rows[index] = replacement;
        Marks.Replaced(index, row, replacement);
        var next = GridQueryEngine.Apply(_rows, _columns!, Filter, Sorts);
        var sequenceChanged = next.Count != _result.Count;
        if (!sequenceChanged)
        {
            // The sequence compares by identity, with the one edit mapped across: at
            // the edited row's position, the old instance standing where the new one
            // now stands is the same sequence, not a reorder.
            for (var i = 0; i < next.Count; i++)
            {
                var same = ReferenceEquals(next[i], _result[i])
                    || (ReferenceEquals(next[i], replacement) && ReferenceEquals(_result[i], row));
                if (!same)
                {
                    sequenceChanged = true;
                    break;
                }
            }
        }
        if (sequenceChanged && _arranger is null)
            RowSequenceVersion++;
        Show(next, arranged, new Dictionary<object, object>(ReferenceEqualityComparer.Instance) { [replacement] = row });
        StateChanged?.Invoke();
        Record(new RowsWrite<TRow>.Replaced([new(row, replacement)]));
    }

    /// <summary>
    /// Several rows replaced as one change, each as <see cref="ReplaceRow"/> replaces one (ADR-0790): one requery, one move
    /// of the Row Sequence Version at most, and one step of <see cref="History"/>. A paste, a fill or a Delete writes its
    /// rows so. Every row is checked before any is taken in, and one that is refused, or named twice, leaves them all as
    /// they were.
    /// </summary>
    /// <param name="changes">Each row as this source holds it, and the new instance that takes its place.</param>
    /// <exception cref="ArgumentException">A replacement is the row itself, a row is named twice, or a row is not held by
    /// this source, or no longer in that version.</exception>
    public void ReplaceRows(IReadOnlyList<Finding.GridReplacedRow<TRow>> changes)
    {
        ArgumentNullException.ThrowIfNull(changes);
        var named = new HashSet<object>(ReferenceEqualityComparer.Instance);
        foreach (var (before, after) in changes)
        {
            if (before is null || after is null)
                throw new ArgumentException("A change replaces a row by a row, and one of the two is null.", nameof(changes));
            if (ReferenceEquals(before, after))
            {
                throw new ArgumentException(
                    "A replacement is the same instance as its row. An in-place rewrite does not reach the screen: hand over " +
                    "a new instance; identity is the change signal (ADR-0003/0007).", nameof(changes));
            }
            if (!named.Add(before))
                throw new ArgumentException("A row is replaced twice in one change: hand over the last replacement alone (ADR-0790).", nameof(changes));
        }
        if (changes.Count == 0)
            return;
        if (!TryReplaceRows(changes))
        {
            throw new ArgumentException(
                "A row changed since this version of it was taken: a live change replaced it, or it is not in this source. A " +
                "replacement built from it would quietly undo that change, so nothing was written (ADR-0141/0142); build the " +
                "edits on the rows as the source holds them now.", nameof(changes));
        }
        Record(new RowsWrite<TRow>.Replaced([.. changes]));
    }

    /// <summary>
    /// Adds the user's own rows at the end of the source's order (ADR-0858), as one change: one requery, one move of the Row
    /// Sequence Version at most. A Sort in force places them by their values, and a Filter that leaves them out does not
    /// show them. Under a Row Key they reach the grid at once, with the live changes gathered so far, and the Change
    /// Highlight marks nothing of them. A row or a key the source already holds is refused by name, and nothing is added.
    /// </summary>
    /// <param name="rows">The rows to add, in their order.</param>
    /// <exception cref="ArgumentException">The rows are refused; the message says why.</exception>
    public void InsertRows(IReadOnlyList<TRow> rows) => Insert(rows, default, 0);

    /// <summary>Adds the user's own rows before a row this source holds, in the source's own order, as
    /// <see cref="InsertRows"/> adds them at the end (ADR-0858).</summary>
    /// <param name="rows">The rows to add, in their order.</param>
    /// <param name="beside">The row they come before; null, as in a source with no rows, puts them at the end.</param>
    /// <exception cref="ArgumentException">The rows or the neighbour are refused; the message says why.</exception>
    public void InsertRowsBefore(IReadOnlyList<TRow> rows, TRow? beside) => Insert(rows, beside, 0);

    /// <summary>Adds the user's own rows after a row this source holds, in the source's own order, as
    /// <see cref="InsertRows"/> adds them at the end (ADR-0858).</summary>
    /// <param name="rows">The rows to add, in their order.</param>
    /// <param name="beside">The row they come after; null, as in a source with no rows, puts them at the end.</param>
    /// <exception cref="ArgumentException">The rows or the neighbour are refused; the message says why.</exception>
    public void InsertRowsAfter(IReadOnlyList<TRow> rows, TRow? beside) => Insert(rows, beside, 1);

    private void Insert(IReadOnlyList<TRow> rows, TRow? beside, int step)
    {
        ArgumentNullException.ThrowIfNull(rows);
        if (rows.Count == 0)
            return;
        if (_keyed is { } keyed)
        {
            bool raise;
            List<RowRun<TRow>>? runs;
            lock (_gate)
            {
                var plan = PlanOf(keyed, new GridChangeBatch<TRow>(rows, [], []));
                if (beside is not null)
                {
                    // At the end is where a row added goes already; elsewhere the keys say the order.
                    var named = HeldKey(keyed, beside, nameof(beside));
                    var keys = OrderedKeys(keyed);
                    keys.InsertRange(keys.IndexOf(named) + step, plan.Added.Select(added => added.Key));
                    plan = plan with { Order = [.. keys] };
                }
                raise = TakeOwn(keyed, plan);
                runs = Recording ? RunsHeld(keyed, [.. plan.Added.Select(added => added.Key)]) : null;
            }
            Published(raise);
            if (runs is not null)
                Record(new RowsWrite<TRow>.Moved(true, runs));
            return;
        }
        var at = beside is null ? _rows.Length : IndexOf(beside, nameof(beside)) + step;
        Rearrange([.. _rows[..at], .. rows, .. _rows[at..]], nameof(rows));
        Record(new RowsWrite<TRow>.Moved(true, RunsAmong(rows)));
    }

    // Without a Row Key a row is its own name.
    private List<RowRun<TRow>> RunsAmong(IReadOnlyList<TRow> rows) => StepDraft<TRow>.RunsOf(
        [.. _rows.Cast<object>()], new HashSet<object>(rows.Cast<object>(), ReferenceEqualityComparer.Instance), row => (TRow)row, row => row);

    /// <summary>
    /// Takes the user's own rows out (ADR-0858), each the instance the grid painted, as one change. One that is not in this
    /// source, an earlier version of a row a live change has replaced, or one named twice, is refused by name and nothing
    /// is taken out: the user pressed Delete over what they saw, and it is no longer that.
    /// </summary>
    /// <param name="rows">The rows to take out.</param>
    /// <exception cref="ArgumentException">A row is refused; the message says why.</exception>
    public void DeleteRows(IReadOnlyList<TRow> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        if (rows.Count == 0)
            return;
        var gone = new HashSet<TRow>(rows, RowIdentity.Instance);
        if (gone.Count != rows.Count)
            throw new ArgumentException("A row is deleted twice in one change (ADR-0858).", nameof(rows));
        if (_keyed is { } keyed)
        {
            bool raise;
            List<RowRun<TRow>>? runs;
            lock (_gate)
            {
                var removed = rows.Select(row => HeldKey(keyed, row, nameof(rows))).ToList();
                var keys = new HashSet<object>(removed);
                if (keys.Count != removed.Count)
                    throw new ArgumentException("A row is deleted twice in one change (ADR-0858).", nameof(rows));
                runs = Recording ? RunsHeld(keyed, keys) : null;
                raise = TakeOwn(keyed, new ChangePlan([], [], removed, []));
            }
            Published(raise);
            if (runs is not null)
                Record(new RowsWrite<TRow>.Moved(false, runs));
            return;
        }
        foreach (var row in rows)
            IndexOf(row, nameof(rows));
        var stood = RunsAmong(rows);
        Rearrange([.. _rows.Where(row => !gone.Contains(row))], nameof(rows));
        Record(new RowsWrite<TRow>.Moved(false, stood));
    }

    /// <summary>Under the lock: takes in a checked change of the user's own, at once and with whatever was gathered
    /// (ADR-0141), and tells the Unsaved Changes of it (ADR-0858). <paramref name="restored"/> is what it puts back, where it
    /// is an undo or a redo. True when the grid has something new to hear.</summary>
    private bool TakeOwn(KeyedRows<TRow> keyed, ChangePlan plan, GridRestored<TRow>? restored = null)
    {
        if (Unsaved is not { } unsaved)
        {
            Fold(keyed, plan, byUser: true);
        }
        else
        {
            var edited = plan.Changed.ConvertAll(change => HeldUnder(keyed, change.Key));
            var order = plan.Removed.Count == 0 ? [] : OrderedKeys(keyed);
            var gone = plan.Removed.ToDictionary(key => key, key => HeldUnder(keyed, key));
            Fold(keyed, plan, byUser: true);
            TrackDeleted(unsaved, order, gone);
            for (var i = 0; i < edited.Count; i++)
                unsaved.Edited(plan.Changed[i].Key, edited[i], plan.Changed[i].Row);
            foreach (var (key, row) in plan.Added)
                unsaved.Inserted(key, row);
        }
        Restored = restored is null ? Restored : WhereFrom(restored);
        // Rows that a Filter hides change nothing the grid paints, and the user is still told of an undo.
        return PublishPending() | restored is not null;
    }

    // What a step put back, with where the rows it took out stood where there is nothing else of it to show: the grid takes the
    // Focus there, as after a deletion (ADR-0858). Asked while the Window is still the one they stand in.
    private GridRestored<TRow> WhereFrom(GridRestored<TRow> restored)
    {
        if (restored.Rows.Any(row => row.After is not null))
            return restored;
        object NameOf(TRow row) => _key is { } key ? key(row) : row!;
        var went = new HashSet<object>(restored.Rows.Select(row => NameOf(row.Before!)), _key is null ? ReferenceEqualityComparer.Instance : null);
        for (var at = 0; at < Window.Count; at++)
        {
            if (went.Contains(NameOf(Window[at])))
                return new GridRestored<TRow>(restored.Direction, restored.Rows) { WentFrom = at };
        }
        return restored;
    }

    /// <summary>Tells the Unsaved Changes of rows deleted, in the source's order, so those deleted together come back in it.</summary>
    private static void TrackDeleted(Rows.UnsavedChanges<TRow> unsaved, List<object> order, Dictionary<object, TRow> taken)
    {
        object? last = null;
        foreach (var key in order)
        {
            var added = unsaved.IsAdded(key);
            if (taken.TryGetValue(key, out var row))
                unsaved.Deleted(key, row, last);
            if (!added)
                last = key;
        }
    }

    /// <summary>
    /// This source's own rows at these positions of the result, each once and from top to bottom: what a Delete Rows Intent
    /// names (ADR-0858). A group row, a subtotal row and a trailing row are not its own, and are left out. The positions
    /// are read under <paramref name="rowSequenceVersion"/>, and refused where the order has moved since.
    /// </summary>
    /// <param name="ranges">The positions.</param>
    /// <param name="rowSequenceVersion">The order they are written in.</param>
    /// <exception cref="ArgumentOutOfRangeException">The order has moved since.</exception>
    public IReadOnlyList<TRow> OwnRowsAt(IReadOnlyList<RowRange> ranges, int rowSequenceVersion)
    {
        ArgumentNullException.ThrowIfNull(ranges);
        if (RowSequenceVersion != rowSequenceVersion)
        {
            throw new ArgumentOutOfRangeException(nameof(rowSequenceVersion), rowSequenceVersion,
                $"The positions were read under the Row Sequence Version {rowSequenceVersion} and this source is at " +
                $"{RowSequenceVersion}: they name other rows now (ADR-0011, ADR-0858).");
        }
        var own = _arranger is null ? _result.Count : _madeFor.Count;
        var named = new SortedSet<int>();
        foreach (var range in ranges)
        {
            for (var at = range.Start; at < Math.Min((long)range.Start + range.Count, own); at++)
            {
                if (_arranger is null || _madeFor[at] is null)
                    named.Add(at);
            }
        }
        return [.. named.Select(at => OwnOf(Window[at]))];
    }

    /// <summary>The row of this source a painted row stands for: what a tree's <c>ParentRow</c> made stands for the row it was
    /// made of (ADR-0861), and any other row for itself.</summary>
    internal TRow OwnOf(TRow row) => _tree is { } tree && tree.IsMade(row, out var of) ? of : row;

    /// <summary>The key of a row this source holds, in this version of it.</summary>
    private object HeldKey(KeyedRows<TRow> keyed, TRow row, string paramName)
    {
        var own = OwnOf(row);
        var key = keyed.KeyOf(own, "The row");
        if (keyed.TryGet(key, out var held, out _) && ReferenceEquals(held, own))
            return key;
        throw new ArgumentException(
            $"The row under the Row Key '{key}' is not this version of it in this source: a live change replaced it, or took it " +
            "out. Nothing was written (ADR-0141, ADR-0858).", paramName);
    }

    /// <summary>Where a row stands in the source's order, without a Row Key: by identity, as an edit finds it.</summary>
    private int IndexOf(TRow row, string paramName)
    {
        for (var i = 0; i < _rows.Length; i++)
        {
            if (ReferenceEquals(_rows[i], row))
                return i;
        }
        throw new ArgumentException("The row is not in this source, or is an earlier version of one that is. Nothing was written (ADR-0858).", paramName);
    }

    /// <summary>Without a Row Key, the rows as the user's own insertion or deletion leaves them, or a step that takes one back,
    /// with the rows it changed beside, requeried once.</summary>
    private void Rearrange(TRow[] rows, string paramName, IReadOnlyList<Finding.GridReplacedRow<TRow>>? changes = null, GridRestored<TRow>? restored = null)
    {
        DistinctRows.Refuse(rows, paramName);
        var columns = _columns ?? [];
        var next = GridQueryEngine.Apply(rows, columns, Filter, Sorts);
        var arranged = Arranged(next, columns, Sorts);
        // What each new instance stands for, so the sequence compares as one edit per row.
        var stoodFor = new Dictionary<object, object>(ReferenceEqualityComparer.Instance);
        foreach (var (before, after) in changes ?? [])
        {
            Marks.Replaced(IndexOf(before, paramName), before, after);
            stoodFor[after!] = before!;
        }
        var moved = !next.Select(row => stoodFor.TryGetValue(row!, out var was) ? was : row).SequenceEqual(_result.Cast<object?>(), ReferenceEqualityComparer.Instance);
        Restored = restored is null ? Restored : WhereFrom(restored);
        _rows = rows;
        // Rows none of which the Query shows change no figure the grid reads, and nobody is told.
        var shown = moved || stoodFor.Count > 0;
        if (shown)
        {
            if (moved && _arranger is null)
                RowSequenceVersion++;
            Show(next, arranged, stoodFor);
        }
        Marks.Rearranged(rows);
        if (shown || restored is not null)
            StateChanged?.Invoke();
        Marks.AnnounceRemovals();
    }

    /// <summary>
    /// Applies a Change Batch whole (ADR-0141, LV-3): the rows it changes, found by their Row Key,
    /// each keep the place in the base order of the row they replace; the rows it adds go at the
    /// end; the keys it removes leave. A key that repeats — within the batch, or an added key the
    /// source already holds — a changed or removed key the source does not hold, a null key, a
    /// changed row that is the instance already held, or a row whose values the Query in force
    /// refuses, refuses the whole batch by name, and nothing of it is applied.
    ///
    /// <para>It is gathered: the first change after a quiet <see cref="GatherInterval"/> reaches the
    /// grid at once, and the changes after it within the interval reach it as one at its end, from
    /// the newest version (LV-6). The grid never sees half a batch. May be called on any
    /// thread.</para>
    /// </summary>
    /// <exception cref="InvalidOperationException">The source was given no Row Key.</exception>
    /// <exception cref="ArgumentException">The batch is refused; the message names the key.</exception>
    public void Apply(GridChangeBatch<TRow> batch)
    {
        ArgumentNullException.ThrowIfNull(batch);
        var keyed = _keyed ?? throw NoKey(nameof(Apply));
        bool ask;
        lock (_gate)
        {
            var (taken, commit) = Unsaved?.RebasedBatch(batch) ?? (batch, static () => { });
            var plan = PlanOf(keyed, taken);
            ask = Take(keyed, plan, commit);
        }
        if (ask)
            Dispatch();
    }

    /// <summary>
    /// Applies a Change Batch that an application's own store made for the user (ADR-0790 section 4), checked as
    /// <see cref="Apply(GridChangeBatch{TRow})"/> checks one. It is not gathered and marks nothing, as a row given to
    /// <see cref="ReplaceRow"/> is not and does not, and after an undo or a redo the grid selects the cells it put back. It
    /// is not recorded in <see cref="History"/>: the store has it. Called on the grid's own context, as
    /// <see cref="ReplaceRow"/> is.
    /// </summary>
    /// <param name="batch">The batch.</param>
    /// <param name="by">Whose the change is.</param>
    /// <exception cref="InvalidOperationException">The source was given no Row Key.</exception>
    /// <exception cref="ArgumentException">The batch is refused; the message names the key.</exception>
    public void Apply(GridChangeBatch<TRow> batch, GridChangeBy by)
    {
        ArgumentNullException.ThrowIfNull(batch);
        TakeIn(_keyed ?? throw NoKey(nameof(Apply)), keyed => PlanOf(keyed, batch), by);
    }

    /// <summary>
    /// Takes a whole new list, paired with the rows held by Row Key (ADR-0141, LV-4), as ag-grid
    /// takes new <c>rowData</c> under <c>getRowId</c>: a new key is a row added, a key missing is a
    /// row removed, a different instance under a key is a row changed, and the same instance is a
    /// row unchanged. Pairing compares references, never values, so it reads no value of any row. A
    /// key that repeats in the list, or a null one, refuses the list by name.
    ///
    /// <para><b>The source's own order follows the list</b> (D7 of 2026-10-06), as ag-grid's does
    /// under <c>getRowId</c>: a reload whose rows come back in a new order is shown in that order,
    /// and under a Sort their ties fall in it. The Row Sequence Version moves when the result's
    /// sequence of keys moved, and only then: a new order a Sort does not show moves nothing and
    /// raises nothing. A list in the base order, with the rows it adds after the rows held, is
    /// exactly the Change Batch that says the same, its result and version included; a list in
    /// another order is requeried whole when it is published, which the result does not show
    /// (ADR-0023). It is gathered like a batch, and a new order marks nothing, as a sort does
    /// not.</para>
    /// </summary>
    /// <exception cref="InvalidOperationException">The source was given no Row Key.</exception>
    public void ReplaceAll(IReadOnlyList<TRow> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var keyed = _keyed ?? throw NoKey(nameof(ReplaceAll));
        bool ask;
        lock (_gate)
        {
            var (taken, commit) = Unsaved?.RebasedList(rows, OrderedKeys(keyed)) ?? (rows, static () => { });
            var plan = PairWithHeld(keyed, taken);
            ask = Take(keyed, plan, commit);
        }
        if (ask)
            Dispatch();
    }

    /// <summary>
    /// Takes a whole new list from an application whose store owns the rows, and says whose the change is: the user's own
    /// write, or the undo or redo of one (ADR-0790 section 4). Paired as
    /// <see cref="ReplaceAll(IReadOnlyList{TRow})"/> pairs it, and taken as
    /// <see cref="Apply(GridChangeBatch{TRow}, GridChangeBy)"/> takes a batch: at once, without a Change Highlight, and
    /// after an undo or a redo the grid selects the cells it put back.
    /// </summary>
    /// <param name="rows">The store's rows as they stand.</param>
    /// <param name="by">Whose the change is.</param>
    /// <exception cref="InvalidOperationException">The source was given no Row Key.</exception>
    public void ReplaceAll(IReadOnlyList<TRow> rows, GridChangeBy by)
    {
        ArgumentNullException.ThrowIfNull(rows);
        TakeIn(_keyed ?? throw NoKey(nameof(ReplaceAll)), keyed => PairWithHeld(keyed, rows), by);
    }

    // Takes in what the user did through the application's own store: at once, with whatever was gathered.
    private void TakeIn(KeyedRows<TRow> keyed, Func<KeyedRows<TRow>, ChangePlan> planned, GridChangeBy by)
    {
        if (!Enum.IsDefined(by))
            throw new ArgumentOutOfRangeException(nameof(by), by, "A change is by the user, an undo or a redo (ADR-0790).");
        bool raise;
        lock (_gate)
        {
            var plan = planned(keyed);
            if (plan.IsEmpty)
                return;
            raise = TakeOwn(keyed, plan, by == GridChangeBy.User ? null : new(by == GridChangeBy.Undo ? GridStepDirection.Undo : GridStepDirection.Redo,
            [
                .. plan.Changed.Select(change => new GridRestoredRow<TRow>(HeldUnder(keyed, change.Key), change.Row)),
                .. plan.Added.Select(added => new GridRestoredRow<TRow>(default, added.Row)),
                .. plan.Removed.Select(key => new GridRestoredRow<TRow>(HeldUnder(keyed, key), default)),
            ]));
        }
        Published(raise);
    }

    /// <summary>Everything was pushed up front, so a Range Request needs no answer — a
    /// range beyond the data is legal (requests race with data updates), and ignoring
    /// it is the answer (ADR-0001). A malformed range never gets here: the
    /// <see cref="RowRange"/> constructor refuses it.</summary>
    public Task OnRangeNeededAsync(RowRange range) => Task.CompletedTask;

    /// <summary>
    /// Past this many distinct values the answer is TooMany (ADR-0009): the panel
    /// degrades to a search-and-condition form, which is Excel's own shape for a large
    /// domain. Provisional the way ADR-0004's thresholds are.
    /// </summary>
    internal const int DistinctValueCap = 1000;

    /// <summary>
    /// The reference semantics of the value list (ADR-0009): distinct values of the
    /// column under all applied filters except its own, in order of first appearance.
    /// Blanks appear as a null entry, so the panel can offer them (ADR-0023).
    /// </summary>
    public Task<Chrome.DistinctValues> GetDistinctValuesAsync(string column, CancellationToken cancellationToken)
    {
        ArgumentException.ThrowIfNullOrEmpty(column);
        RequireColumns();
        var info = _columns!.FirstOrDefault(c => c.Name == column)
            ?? throw new InvalidOperationException($"No column is named '{column}'.");

        var all = BaseRows();
        var others = GridFilters.Without(Filter, column);
        var rows = others is null ? all : GridQueryEngine.Apply(all, _columns!, others, []);

        var seen = new HashSet<object?>();
        var values = new List<object?>();
        foreach (var row in rows)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var value = info.Value(row);
            if (seen.Add(value))
            {
                values.Add(value);
                if (values.Count > DistinctValueCap)
                    return Task.FromResult(Chrome.DistinctValues.TooMany);
            }
        }
        return Task.FromResult(Chrome.DistinctValues.Of(values));
    }

    /// <summary>Always: every row is in hand (ADR-0055).</summary>
    public bool CanFind => true;

    /// <summary>
    /// The reference Find (ADR-0055): <see cref="Finding.GridFind.Step{TRow}"/> over the
    /// current result, matching each column's displayed text as the grid handed it over in
    /// <see cref="ColumnInfo{TRow}.TextOf(TRow)"/>. A column this source was not told about, or one
    /// with no text of its own, is skipped. A request read under another version is answered
    /// anyway: the grid discards it by the version, which is the one place that knows.
    /// </summary>
    public Task<Finding.GridFindResult> FindAsync(Finding.GridFindRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        cancellationToken.ThrowIfCancellationRequested();
        var columns = _columns ?? [];
        return Task.FromResult(Finding.GridFind.Step(Window, request, name =>
        {
            foreach (var column in columns)
            {
                if (column.Name == name)
                    return column.IsQueryable ? column.TextOf : null;
            }
            return null;
        }));
    }

    /// <summary>Always: every row is in hand (ADR-0470).</summary>
    public bool CanFindAll => true;

    /// <summary>What a Find All's list calls a row, in place of its position (ADR-0470 §3): a trade's id, say. Null
    /// names each row by its position in the order shown.</summary>
    public Func<TRow, string>? FindAllRowLabel { get; set; }

    // The last Find All's matches, kept while the result, the columns and the question stand, so a list scrolled
    // through is walked once (ADR-0470 §2).
    private (string Key, IReadOnlyList<TRow> Window, object Columns, Func<TRow, string>? Label, Finding.GridFindAllMatches<TRow> Matches)? _findAll;

    /// <summary>
    /// The reference Find All (ADR-0470): <see cref="Finding.GridFindAll.Matches{TRow}"/> over the current result,
    /// matching each column's displayed text as <see cref="FindAsync"/> does. The matches are found once for a question
    /// and read a page at a time while the result stands. A request read under another version is answered anyway,
    /// under this source's: the grid discards it by the version.
    /// </summary>
    public Task<Finding.GridFindAllPage> FindAllAsync(Finding.GridFindAllRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        cancellationToken.ThrowIfCancellationRequested();
        var columns = _columns ?? [];
        var window = Window;
        var key = string.Join("\u0001", [request.Text, request.MatchCase ? "1" : "0", request.WholeCell ? "1" : "0",
            string.Join(",", request.Scope?.Select(range => $"{range.TopRow}:{range.LeftColumn}:{range.RowCount}:{range.ColumnCount}") ?? ["all"]),
            .. request.Columns]);
        if (_findAll is not { } held || held.Key != key || !ReferenceEquals(held.Window, window) || !ReferenceEquals(held.Columns, columns)
            || held.Label != FindAllRowLabel)
        {
            held = (key, window, columns, FindAllRowLabel, Finding.GridFindAll.Matches(window, request, name =>
            {
                foreach (var column in columns)
                {
                    if (column.Name == name)
                        return column.IsQueryable ? column.TextOf : null;
                }
                return null;
            }, FindAllRowLabel));
            _findAll = held;
        }
        return Task.FromResult(held.Matches.Page(request.Start, request.Count, RowSequenceVersion));
    }

    /// <summary>
    /// The reference Replace All (ADR-0332 §3), for the grid's <c>OnReplace</c>:
    /// <see cref="Finding.GridReplace.Plan{TRow}(System.Collections.Generic.IReadOnlyList{TRow}, int, Finding.GridReplaceRequest, System.Func{string, System.Func{TRow, string}}, System.Func{TRow, string, string, Finding.GridReplaceWrite{TRow}}, System.Func{TRow, string, bool})"/> over the current result, and, when every match can
    /// be written, the rewritten rows applied as one change — one requery, one move of the Row
    /// Sequence Version at most, the user's own write under a Row Key as <see cref="ReplaceRow"/> is.
    /// When any match cannot be written, nothing is applied and the answer names every such cell. A
    /// request read under another version than this source's plans nothing, and the grid refuses the
    /// answer as the order having moved. Keep the answer's <see cref="Finding.GridReplaceAnswer{TRow}.Changes"/>
    /// as one step of your undo stack, and hand the grid its <see cref="Finding.GridReplaceAnswer{TRow}.Result"/>.
    /// </summary>
    /// <param name="request">The grid's Replace Request.</param>
    /// <param name="write">Your write of one cell: the row as written so far, the column's name and
    /// the replaced entry, answered with a new instance holding it or a refusal in your words — the
    /// same write your <c>OnEdit</c> makes of an Edit Intent. It must only plan; this source applies.</param>
    /// <param name="entryOf">The entry a cell's editor opens with, where you pass the grid an
    /// <c>EditorTextOf</c>: the row and the column's name, answered with the entry, or null for the
    /// default. Null: every entry is what the editor opens with by default, the column's displayed
    /// text (<see cref="ColumnInfo{TRow}.TextOf(TRow)"/>) but a <see cref="double"/> in a column with
    /// no Format whole, so a Replace never writes the 15 digits it shows back over the value.</param>
    public Finding.GridReplaceAnswer<TRow> Replace(
        Finding.GridReplaceRequest request,
        Func<TRow, string, string, Finding.GridReplaceWrite<TRow>> write,
        Func<TRow, string, string?>? entryOf = null) =>
        Replace(request, write, entryOf, editable: null);

    /// <summary>
    /// <see cref="Replace(Finding.GridReplaceRequest, Func{TRow, string, string, Finding.GridReplaceWrite{TRow}}, Func{TRow, string, string}?)"/>
    /// for a grid some column of which asks the row whether a cell takes a write (ADR-0520 section 5): the
    /// grid's columns are read for each one's <see cref="GridColumn{TRow}.EditableWhen"/>, by its name. A
    /// match whose row answers no refuses the whole Replace All, naming the cell.
    /// </summary>
    /// <param name="request">The grid's Replace Request.</param>
    /// <param name="write">Your write of one cell, as the other overload's.</param>
    /// <param name="entryOf">The entry a cell's editor opens with, or null for the default.</param>
    /// <param name="editableColumns">The columns you gave the grid.</param>
    public Finding.GridReplaceAnswer<TRow> Replace(
        Finding.GridReplaceRequest request,
        Func<TRow, string, string, Finding.GridReplaceWrite<TRow>> write,
        Func<TRow, string, string?>? entryOf,
        IReadOnlyList<GridColumn<TRow>> editableColumns)
    {
        ArgumentNullException.ThrowIfNull(editableColumns);
        return Replace(request, write, entryOf, (row, name) =>
        {
            foreach (var column in editableColumns)
            {
                if (column.Name == name)
                    return column.Editable && (column.EditableWhen is not { } editableWhen || editableWhen(row));
            }
            throw new ArgumentException(
                $"Column '{name}' is not among the columns Replace was given: they are the columns the grid holds (ADR-0520).", nameof(editableColumns));
        });
    }

    private Finding.GridReplaceAnswer<TRow> Replace(
        Finding.GridReplaceRequest request,
        Func<TRow, string, string, Finding.GridReplaceWrite<TRow>> write,
        Func<TRow, string, string?>? entryOf,
        Func<TRow, string, bool>? editable)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(write);
        var columns = _columns ?? [];
        // The result and its version read together, as one state of this source.
        IReadOnlyList<TRow> rows;
        int version;
        var made = new HashSet<object>(ReferenceEqualityComparer.Instance);
        // A parent of a tree is planned on as the row held, under what ParentRow shows of it: a cell that shows another value than
        // the row's own is a figure of the rows under it, which no write reaches (ADR-0861).
        var shownFor = new Dictionary<object, TRow>(ReferenceEqualityComparer.Instance);
        lock (_gate)
        {
            // Over the result only: the trailing rows are not this source's, and no write reaches them (ADR-0600).
            // Under a grouping, over the rows shown, whose positions the request and its answer name: a row the grouping made
            // has no entry, which nothing matches, and a closed group's rows are not there to be found (ADR-0710).
            rows = _arranger is null ? _result : Window.Take(_madeFor.Count).ToArray();
            for (var i = 0; i < _madeFor.Count; i++)
            {
                if (_madeFor[i] is not null)
                    made.Add(rows[i]!);
            }
            if (_tree is { } tree)
            {
                rows = rows.Select(shown =>
                {
                    if (tree.IsMade(shown, out var own))
                        shownFor[own!] = shown;
                    return own;
                }).ToArray();
            }
            version = RowSequenceVersion;
        }
        var answer = Finding.GridReplace.Plan(rows, version, request, name =>
        {
            foreach (var column in columns)
            {
                if (column.Name != name)
                    continue;
                if (!column.IsQueryable)
                    return null;
                if (entryOf is null && made.Count == 0 && shownFor.Count == 0)
                    return column.EntryOf;
                return row => made.Contains(row!) || (shownFor.TryGetValue(row!, out var shown) && column.EntryOf(shown) != column.EntryOf(row)) ? "" : entryOf?.Invoke(row, name) ?? column.EntryOf(row);
            }
            return null;
        }, write, editable);
        // A row changed under the plan, by a change taken in while the Consumer's write planned:
        // nothing is applied, and the answer is under no version the request was read in, which the
        // grid refuses as the order having moved rather than write over the newer row.
        if (answer.Changes.Count > 0 && !TryReplaceRows(answer.Changes))
            return new(Finding.GridReplaceResult.Replaced(0, ~request.RowSequenceVersion), []);
        Record(new RowsWrite<TRow>.Replaced([.. answer.Changes]));
        return answer;
    }

    /// <summary>Applies rewritten rows, a Replace All's, a paste's or a step's, as one change (ADR-0332 §3, ADR-0790):
    /// each by identity, as <see cref="ReplaceRow"/> places one, every one checked before any is taken in, and the result
    /// requeried once. False, with nothing applied, when a row under a Row Key is no longer the version planned on.
    /// <paramref name="restored"/> is what the change puts back, where it is an undo or a redo.</summary>
    private bool TryReplaceRows(IReadOnlyList<Finding.GridReplacedRow<TRow>> changes, GridRestored<TRow>? restored = null)
    {
        RequireColumns();
        if (_keyed is { } keyed)
        {
            bool raise;
            lock (_gate)
            {
                var changed = new List<(object Key, TRow Row)>(changes.Count);
                var replacements = new List<TRow>(changes.Count);
                foreach (var (row, replacement) in changes)
                {
                    var key = keyed.KeyOf(row, "The row");
                    if (!keyed.TryGet(key, out var held, out _) || !ReferenceEquals(held, row))
                        return false;
                    if (!Equals(keyed.KeyOf(replacement, "The replacement"), key))
                    {
                        throw new ArgumentException(
                            $"A replacement changes the Row Key '{key}'. A Row Key stays the same when a row's data changes (ADR-0140).",
                            nameof(changes));
                    }
                    changed.Add((key, replacement));
                    replacements.Add(replacement);
                }
                CheckValues(replacements);
                raise = TakeOwn(keyed, new ChangePlan([], changed, [], []), restored);
            }
            Published(raise);
            return true;
        }

        var index = new Dictionary<object, int>(_rows.Length, ReferenceEqualityComparer.Instance);
        for (var i = 0; i < _rows.Length; i++)
            index.TryAdd(_rows[i]!, i);
        var at = new int[changes.Count];
        for (var i = 0; i < changes.Count; i++)
        {
            if (!index.TryGetValue(changes[i].Before!, out at[i]))
            {
                throw new ArgumentException(
                    "A rewritten row is not in this source, or is an earlier version of one that is: the rows of one change are " +
                    "rewritten from those this source holds (ADR-0332, ADR-0790).",
                    nameof(changes));
            }
        }
        // Checked before anything is written: a replacement that is another row the source still holds would stand
        // twice (ADR-0003).
        var staged = (TRow[])_rows.Clone();
        for (var i = 0; i < changes.Count; i++)
            staged[at[i]] = changes[i].After;
        DistinctRows.Refuse(staged, nameof(changes));
        var arranged = _arranger is null ? null : Arranged(GridQueryEngine.Apply(staged, _columns!, Filter, Sorts), _columns!, Sorts);
        // What each new instance stands for, so the sequence compares as one edit per row.
        var stoodFor = new Dictionary<object, object>(changes.Count, ReferenceEqualityComparer.Instance);
        for (var i = 0; i < changes.Count; i++)
        {
            var (row, replacement) = changes[i];
            _rows[at[i]] = replacement;
            Marks.Replaced(at[i], row, replacement);
            stoodFor[replacement!] = row!;
        }
        var next = GridQueryEngine.Apply(_rows, _columns!, Filter, Sorts);
        var sequenceChanged = next.Count != _result.Count;
        for (var i = 0; !sequenceChanged && i < next.Count; i++)
        {
            var was = stoodFor.TryGetValue(next[i]!, out var old) ? old : next[i];
            sequenceChanged = !ReferenceEquals(was, _result[i]);
        }
        if (sequenceChanged && _arranger is null)
            RowSequenceVersion++;
        Restored = restored ?? Restored;
        Show(next, arranged, stoodFor);
        StateChanged?.Invoke();
        return true;
    }

    private bool Recording => History is { Records: true };

    // The user's own write, recorded as a step, or as part of the one being made: this source's rows are one part of a step
    // however many writes made it, so a paste written row by row is undone in one requery (ADR-0790 section 5).
    private void Record(params ReadOnlySpan<RowsWrite<TRow>> writes)
    {
        if (History is not { Records: true } history)
            return;
        var part = history.OpenParts.OfType<RowsPart>().FirstOrDefault(open => ReferenceEquals(open.Owner, this));
        var made = part ?? new RowsPart(this);
        foreach (var write in writes)
            made.Add(write);
        if (part is null && !made.IsEmpty)
            history.RecordPart(made);
    }

    // What undoing or redoing the rows of a step would write, or why it cannot be done (ADR-0790 section 6), and the shape of
    // the rows it was planned on.
    private (StepPlan<TRow>? Plan, GridStepOutcome? Refusal, long Shape) PlanStep(IReadOnlyList<RowsWrite<TRow>> writes, GridStepDirection direction)
    {
        // The rows as they stand are read together, and RestoreRow is asked once the lock is let go: it is the Consumer's, and
        // one that waits for another thread's change would hold that change up for good. What arrives meanwhile is found as the
        // step is written, and planned over (RowsPart.TakeAsync).
        var (standing, shape) = StandingUnder(writes);
        var (plan, refusal) = StepDraft<TRow>.Plan(standing, writes, direction);
        if (plan is null || _tree is not { } tree || _keyed is not { } keyed
            || plan.Rows.All(row => row.Had && row.Has && Equals(tree.ParentOf(row.Before), tree.ParentOf(row.After))))
        {
            return (plan, refusal, shape);
        }
        // In a tree a row goes with what stands under it, and comes back under its parent (ADR-0861): a live change may have
        // put a row under one that would go, or taken away the one a row would come back to.
        lock (_gate)
        {
            if (shape != Shape)
                return (plan, null, shape);
            var now = plan.Rows.ToDictionary(row => row.Name);
            var rows = (plan.Names ?? OrderedKeys(keyed)).ConvertAll(key => now.TryGetValue(key, out var row) ? row.After : HeldUnder(keyed, key));
            if (!tree.TryWithoutParent(rows, out var alone))
                return (plan, null, shape);
            return (null, keyed.TryGet(keyed.KeyOf(alone, "The row"), out var held, out _) ? GridStepOutcome.Refused(held) : GridStepOutcome.Refused(), shape);
        }
    }

    // What a step is worked out over, as one state of this source: the rows it holds of those the step names, and where the
    // step adds or deletes any, every row's name in order.
    private (StepRows<TRow> Rows, long Shape) StandingUnder(IReadOnlyList<RowsWrite<TRow>> writes)
    {
        var named = writes.SelectMany(write => write switch
        {
            RowsWrite<TRow>.Replaced replaced => replaced.Pairs.SelectMany(pair => new[] { pair.Before, pair.After }),
            RowsWrite<TRow>.Moved moved => moved.Runs.SelectMany(run => run.Rows),
            _ => throw new InvalidOperationException($"Internal: {write} is no write of a step."),
        });
        var ordered = writes.Any(write => write is RowsWrite<TRow>.Moved);
        var columns = _columns ?? [];
        if (_keyed is not { } keyed)
        {
            var all = new HashSet<object>(_rows.Cast<object>(), ReferenceEqualityComparer.Instance);
            var rows = new Dictionary<object, TRow>(ReferenceEqualityComparer.Instance);
            foreach (var row in named)
            {
                if (all.Contains(row!))
                    rows[row!] = row;
            }
            return (new(columns, null, rows, ordered ? [.. _rows.Cast<object>()] : null, PutBack, static (_, row) => row), 0);
        }
        var held = new Dictionary<object, TRow>();
        var newer = new Dictionary<object, (TRow Start, TRow Newest)>();
        var keys = named.Select(row => keyed.KeyOf(row, "The row")).ToList();
        lock (_gate)
        {
            foreach (var key in keys)
            {
                if (keyed.TryGet(key, out var row, out _))
                    held[key] = row;
                if (Unsaved?.NewerThanDeleted(key) is { } moved)
                    newer[key] = moved;
            }
            return (new(columns, row => keyed.KeyOf(row, "The row"), held, ordered ? OrderedKeys(keyed) : null, PutBack,
                (key, row) => newer.TryGetValue(key, out var since) ? Unsaved!.BroughtBack(row, since) : row), Shape);
        }
    }

    // Moves with every row that comes or goes, and with every live change to a row the user has deleted: what a step that puts
    // rows in was planned over (ADR-0790 section 6).
    private long Shape => _shape + (Unsaved?.DeletedMoved ?? 0);

    // Writes a step as it was planned, as one change. False, with nothing written, where a live change arrived on another thread
    // since: over a row the step writes, or over the order it places rows in.
    private bool TryTakeStep(StepPlan<TRow> plan, long shape, GridRestored<TRow>? restored)
    {
        List<Finding.GridReplacedRow<TRow>> changes = [.. plan.Rows.Where(row => row.Had && row.Has).Select(row => new Finding.GridReplacedRow<TRow>(row.Before, row.After))];
        if (_keyed is not { } keyed)
        {
            if (plan.Names is not { } names)
                return TryReplaceRows(changes, restored);
            var now = plan.Rows.ToDictionary(row => row.Name, row => row.After, ReferenceEqualityComparer.Instance);
            Rearrange([.. names.Select(name => now.TryGetValue(name, out var after) ? after : (TRow)name)], nameof(plan), changes, restored);
            return true;
        }
        bool raise;
        lock (_gate)
        {
            if (shape != Shape && (plan.Names is not null || _tree is not null))
                return false;
            foreach (var row in plan.Rows)
            {
                var had = keyed.TryGet(row.Name, out var held, out _);
                if (had != row.Had || (had && !StepDraft<TRow>.Same(held, row.Before)))
                    return false;
            }
            CheckValues([.. plan.Rows.Where(row => row.Has).Select(row => row.After)]);
            var change = new ChangePlan(
                [.. plan.Rows.Where(row => !row.Had).Select(row => (row.Name, row.After))],
                [.. plan.Rows.Where(row => row.Had && row.Has).Select(row => (row.Name, row.After))],
                [.. plan.Rows.Where(row => !row.Has).Select(row => row.Name)],
                []);
            raise = TakeOwn(keyed, plan.Placed ? change with { Order = [.. plan.Names!] } : change, restored);
        }
        Published(raise);
        return true;
    }

    private TRow? PutBack(TRow now, TRow from, TRow to)
    {
        if (RestoreRow is not { } restore)
            return default;
        var put = restore(now, from, to);
        if (put is not null && ReferenceEquals(put, now))
        {
            throw new InvalidOperationException(
                "RestoreRow answered the row it was given. A row put back is a new instance, since identity is what says a row " +
                "changed (ADR-0003, ADR-0790); answer null where it cannot be put back.");
        }
        return put;
    }

    /// <summary>The rows this source wrote in one step, as the undo stack holds them (ADR-0790 section 5).</summary>
    private sealed class RowsPart(InMemoryGridSource<TRow> owner) : IStepPart
    {
        private List<RowsWrite<TRow>> _writes = [];
        // The pairs being gathered, the last write while it is one of rows replaced, and where the pair that ends in a row stands
        // among them: a row written twice in one step is one pair. Let go at a row added or deleted, and once the step is made.
        private List<Finding.GridReplacedRow<TRow>>? _pairs;
        private readonly Dictionary<object, int> _endingIn = new(ReferenceEqualityComparer.Instance);

        public InMemoryGridSource<TRow> Owner => owner;

        public bool IsEmpty => _writes.Count == 0;

        public void Add(RowsWrite<TRow> write)
        {
            if (write is RowsWrite<TRow>.Moved { Runs.Count: > 0 })
            {
                Sealed();
                _writes.Add(write);
            }
            if (write is not RowsWrite<TRow>.Replaced { Pairs: { Count: > 0 } changes })
                return;
            if (_pairs is null)
                _writes.Add(new RowsWrite<TRow>.Replaced(_pairs = []));
            foreach (var change in changes)
            {
                if (_endingIn.Remove(change.Before!, out var at))
                {
                    _pairs[at] = _pairs[at] with { After = change.After };
                }
                else
                {
                    at = _pairs.Count;
                    _pairs.Add(change);
                }
                _endingIn[change.After!] = at;
            }
        }

        public void Sealed()
        {
            _pairs = null;
            _endingIn.Clear();
            _endingIn.TrimExcess();
        }

        public GridStepOutcome? Check(GridStepDirection direction) => owner.PlanStep(_writes, direction).Refusal;

        public ValueTask<PartTaken> TakeAsync(GridStepDirection direction, bool puttingBack)
        {
            // Planned again as it is taken: a part taken before it may have written to this source, or been waited for
            // while a live change arrived, and one may still arrive on another thread between the plan and the write.
            while (true)
            {
                var (plan, refusal, shape) = owner.PlanStep(_writes, direction);
                if (plan is null)
                    return new(new PartTaken(refusal));
                if (!owner.TryTakeStep(plan, shape, puttingBack ? null : plan.Restored))
                    continue;
                _writes = plan.Writes;
                return new(new PartTaken(null, () => owner.RowsRestored?.Invoke(plan.Restored)));
            }
        }
    }

    /// <summary>Always: every row is in hand (ADR-0130).</summary>
    public bool CanSummarize => true;

    /// <summary>
    /// The reference Selection Summary (ADR-0130): <see cref="Summarizing.GridSummary.Of{TRow}"/> over
    /// the current result, reading each column's value accessor. A column this source was not told
    /// about, or one with no value (an Action Column), is blank. It never declines, at any size. A
    /// request read under another version is answered anyway: the grid discards it by the version.
    /// </summary>
    public Task<Summarizing.GridSummaryResult> SummarizeAsync(Summarizing.GridSummaryRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        cancellationToken.ThrowIfCancellationRequested();
        var columns = _columns ?? [];
        return Task.FromResult(Summarizing.GridSummary.Of(Window, request, name =>
        {
            foreach (var column in columns)
            {
                if (column.Name == name)
                    return column.IsQueryable ? column.Value : null;
            }
            return null;
        }));
    }

    /// <summary>Everything is in hand, so a copy beyond the Window cannot arise — but
    /// the answer is honest anyway: the slice of the current result, clamped to what
    /// exists (ADR-0005).</summary>
    public Task<IReadOnlyList<TRow>> GetRowsAsync(RowRange range, CancellationToken cancellationToken)
    {
        var window = Window;
        var start = Math.Min(range.Start, window.Count);
        var count = Math.Min(range.Count, window.Count - start);
        var rows = new TRow[count];
        for (var i = 0; i < count; i++)
            rows[i] = window[start + i];
        return Task.FromResult<IReadOnlyList<TRow>>(rows);
    }

    private void RequireColumns()
    {
        if (_columns is null)
            throw new InvalidOperationException(
                "Columns have not been received yet; call OnColumnsChanged first. " +
                "Bound to an ExGrid, this cannot happen — the grid pushes its columns at bind time.");
    }

    private static InvalidOperationException NoKey(string member) => new(
        $"{member} needs a Row Key, and this source was given none: GridSource.From(rows, rowKey) takes live data, " +
        "and pairs a row's versions by the key (ADR-0141).");

    /// <summary>The rows the base holds, in base order.</summary>
    private IReadOnlyList<TRow> BaseRows()
    {
        if (_keyed is null)
            return _rows;
        lock (_gate)
            return _keyed.Snapshot().Rows;
    }

    /// <summary>How many rows the base holds.</summary>
    private int BaseCount()
    {
        if (_keyed is null)
            return _rows.Length;
        lock (_gate)
            return _keyed.Count;
    }

    private void Commit(
        IReadOnlyList<ColumnInfo<TRow>> columns,
        GridFilter? filter,
        IReadOnlyList<SortSpec> sorts)
    {
        // A byte-identical repush changes nothing — no recompute, no event. Without
        // this, a binding layer that repushes on every render and re-renders on
        // StateChanged would spin (ADR-0023's no-op principle, applied to the commit).
        // Columns compare element-wise, never by list reference: _columns is a snapshot
        // (a different instance by construction), while ColumnInfo's record equality —
        // name, type, and the accessor delegate's identity — is exactly what "the same
        // columns repushed" means for a grid that caches its column objects (ADR-0003).
        var sortsChanged = !sorts.SequenceEqual(Sorts);
        var filterChanged = !GridFilters.Equal(filter, Filter);
        var columnsChanged = _columns is null || !columns.SequenceEqual(_columns);
        if (!sortsChanged && !filterChanged && !columnsChanged)
            return;

        if (_keyed is not null)
        {
            CommitKeyed(_keyed, columns, filter, sorts, sortsChanged || filterChanged);
            return;
        }

        // Compute first — a refusal from the engine must leave the source usable.
        var next = GridQueryEngine.Apply(_rows, columns, filter, sorts);
        var arranged = Arranged(next, columns, sorts);

        // Snapshot everything, for the same reason the constructor snapshots the rows: a
        // Consumer reusing and mutating its collections must not desync the stored query
        // from the Window it was applied to, nor be replayed by the next unrelated
        // change. The filter's read-only interfaces are typically backed by the
        // Consumer's live Dictionary/List, so it is copied structurally too.
        _columns = columns.ToArray();
        Filter = GridFilters.Snapshot(filter);
        Sorts = sorts.ToArray();
        var sequenceChanged = !next.SequenceEqual(_result);
        if (sequenceChanged && _arranger is null)
            RowSequenceVersion++;
        // Under a grouping, columns read otherwise can order the groups otherwise over a result that did not move.
        var shown = Show(next, arranged);
        if (_arranger is not null)
            sequenceChanged = shown;
        // Notify only when something observable moved. Columns alone carry no event:
        // the grid pushed them, so it already knows.
        if (sequenceChanged || sortsChanged || filterChanged)
            StateChanged?.Invoke();
    }

    // ---- Live data (ADR-0141) ------------------------------------------------------------------

    /// <summary>A row changed since the Window was last computed: the version it was computed
    /// from, if the base held one then. <c>MarkAgainst</c> is the version just before the
    /// Consumer's own edit (<see cref="ReplaceRow"/>): the Change Highlight compares up to it, so
    /// the edit marks nothing of its own.</summary>
    private sealed class Pending(bool hadOld, TRow old, long oldOrdinal)
    {
        public bool HadOld { get; } = hadOld;

        public TRow Old { get; } = old;

        public long OldOrdinal { get; } = oldOrdinal;

        public bool ByUser { get; set; }

        public TRow MarkAgainst { get; set; } = default!;
    }

    /// <summary>What a batch or a list does, checked whole before any of it is taken in. A list
    /// that puts the rows in another order than a batch would also carries its keys in its order
    /// (D7).</summary>
    private sealed record ChangePlan(
        List<(object Key, TRow Row)> Added,
        List<(object Key, TRow Row)> Changed,
        List<object> Removed,
        List<TRow> Checked)
    {
        public object[]? Order { get; init; }

        public bool IsEmpty => Added.Count == 0 && Changed.Count == 0 && Removed.Count == 0 && Order is null;
    }

    /// <summary>Checks a batch against what is held, all of it, before anything is taken in
    /// (LV-3): a refusal leaves the source exactly as it was.</summary>
    private ChangePlan PlanOf(KeyedRows<TRow> keyed, GridChangeBatch<TRow> batch)
    {
        var plan = new ChangePlan([], [], [], []);
        var seen = new HashSet<object>();
        void Once(object key, string where)
        {
            if (!seen.Add(key))
            {
                throw new ArgumentException(
                    $"The Change Batch names the Row Key '{key}' more than once ({where}). A batch says one thing " +
                    "of each row; nothing of it was applied (ADR-0141).", nameof(batch));
            }
        }
        for (var i = 0; i < batch.RemovedKeys.Count; i++)
        {
            var key = batch.RemovedKeys[i];
            Once(key, $"removed key {i}");
            if (!keyed.Holds(key))
            {
                throw new ArgumentException(
                    $"The Change Batch removes the Row Key '{key}', and this source holds no row under it. " +
                    "Nothing of the batch was applied (ADR-0141).", nameof(batch));
            }
            plan.Removed.Add(key);
        }
        for (var i = 0; i < batch.Changed.Count; i++)
        {
            var row = batch.Changed[i];
            var key = keyed.KeyOf(row, $"Changed row {i}");
            Once(key, $"changed row {i}");
            if (!keyed.TryGet(key, out var held, out _))
            {
                throw new ArgumentException(
                    $"The Change Batch changes the row under the Row Key '{key}', and this source holds no row under " +
                    "it; a new row is added, not changed. Nothing of the batch was applied (ADR-0141).", nameof(batch));
            }
            if (ReferenceEquals(held, row))
            {
                throw new ArgumentException(
                    $"The Change Batch changes the row under the Row Key '{key}' to the instance already held. A row " +
                    "rewritten in place does not reach the screen; a change is a new instance (ADR-0003/0141). " +
                    "Nothing of the batch was applied.", nameof(batch));
            }
            plan.Changed.Add((key, row));
            plan.Checked.Add(row);
        }
        for (var i = 0; i < batch.Added.Count; i++)
        {
            var row = batch.Added[i];
            var key = keyed.KeyOf(row, $"Added row {i}");
            Once(key, $"added row {i}");
            if (keyed.Holds(key))
            {
                throw new ArgumentException(
                    $"The Change Batch adds a row under the Row Key '{key}', which this source already holds; two rows " +
                    "under one key would be painted as one (ADR-0140). A new version is a changed row. Nothing of the " +
                    "batch was applied (ADR-0141).", nameof(batch));
            }
            plan.Added.Add((key, row));
            plan.Checked.Add(row);
        }
        CheckValues(plan.Checked);
        return plan;
    }

    /// <summary>A whole new list, paired with what is held by key (LV-4), and whether its order is
    /// the one the batch that says the same would give — the rows held in the base order, the rows
    /// added after them all (D7).</summary>
    private ChangePlan PairWithHeld(KeyedRows<TRow> keyed, IReadOnlyList<TRow> rows)
    {
        var plan = new ChangePlan([], [], [], []);
        var listed = new Dictionary<object, int>(rows.Count);
        var keys = new object[rows.Count];
        var lastOrdinal = -1L;
        var addedBefore = false;
        var reordered = false;
        for (var i = 0; i < rows.Count; i++)
        {
            var row = rows[i] ?? throw new ArgumentException($"Row {i} of the list is null.", nameof(rows));
            var key = keys[i] = keyed.KeyOf(row, $"Row {i} of the list");
            if (!listed.TryAdd(key, i))
            {
                throw new ArgumentException(
                    $"Rows {listed[key]} and {i} of the list both have the Row Key '{key}'; two rows under one key " +
                    "would be painted as one (ADR-0140). Nothing of the list was taken (ADR-0141).", nameof(rows));
            }
            if (!keyed.TryGet(key, out var held, out var ordinal))
            {
                plan.Added.Add((key, row));
                plan.Checked.Add(row);
                addedBefore = true;
                continue;
            }
            // A row held that stands before one it followed in the base, or after a row added.
            reordered |= addedBefore || ordinal < lastOrdinal;
            lastOrdinal = ordinal;
            if (!ReferenceEquals(held, row))
            {
                plan.Changed.Add((key, row));
                plan.Checked.Add(row);
            }
        }
        if (reordered)
            plan = plan with { Order = keys };
        // Every held key the list names is either kept or changed; when fewer are named than are
        // held, the rest are removed.
        if (listed.Count - plan.Added.Count < keyed.Count)
        {
            foreach (var row in keyed.Snapshot().Rows)
            {
                var key = keyed.KeyOf(row, "A row held");
                if (!listed.ContainsKey(key))
                    plan.Removed.Add(key);
            }
        }
        CheckValues(plan.Checked);
        return plan;
    }

    /// <summary>The new rows' values, held to the Query in force as a requery would hold them: a
    /// value whose type contradicts its column's declaration is refused now, by name, rather than
    /// when the change reaches the grid (ADR-0023).</summary>
    private void CheckValues(List<TRow> rows)
    {
        if (_columns is not null && rows.Count > 0)
            GridQueryEngine.ApplyPositions(rows, _columns, Filter, Sorts);
    }

    // Refuses a plan whose rows would be no tree, before anything is taken in (ADR-0861): a removed parent leaves with its
    // children or not at all. Rows whose places do not move are not read again, so a tick of figures costs what it did. True
    // where any does.
    private bool CheckTree(KeyedRows<TRow> keyed, ChangePlan plan)
    {
        if (_tree is not { } tree)
            return false;
        var now = new Dictionary<object, TRow>();
        var moved = plan.Added.Count > 0 || plan.Removed.Count > 0;
        foreach (var (key, row) in plan.Changed)
        {
            now[key] = row;
            moved = moved || (keyed.TryGet(key, out var held, out _) && !Equals(tree.ParentOf(held), tree.ParentOf(row)));
        }
        if (!moved)
            return false;
        var gone = new HashSet<object>(plan.Removed);
        var rows = new List<TRow>();
        foreach (var row in keyed.Snapshot().Rows)
        {
            var key = keyed.KeyOf(row, "A row held");
            if (!gone.Contains(key))
                rows.Add(now.TryGetValue(key, out var newer) ? newer : row);
        }
        rows.AddRange(plan.Added.Select(added => added.Row));
        tree.Check(rows);
        return true;
    }

    /// <summary>Takes a checked plan in: the base moves to the newest version, and each key it
    /// touches remembers the version the Window was computed from.</summary>
    private void Fold(KeyedRows<TRow> keyed, ChangePlan plan, bool byUser)
    {
        if (CheckTree(keyed, plan) || plan.Added.Count > 0 || plan.Removed.Count > 0 || plan.Order is not null)
            _shape++;
        foreach (var key in plan.Removed)
        {
            Remember(keyed, key);
            keyed.Remove(key);
        }
        foreach (var (key, row) in plan.Changed)
        {
            var pending = Remember(keyed, key);
            if (byUser)
            {
                pending.ByUser = true;
                keyed.TryGet(key, out var before, out _);
                pending.MarkAgainst = before;
            }
            keyed.Change(key, row);
        }
        foreach (var (key, row) in plan.Added)
        {
            var pending = Remember(keyed, key);
            if (byUser)
            {
                // The user's own row comes in unmarked, as an edit of theirs does (ADR-0067).
                pending.ByUser = true;
                pending.MarkAgainst = row;
            }
            keyed.Add(key, row);
        }
        if (plan.Order is { } order)
        {
            // The list's order is the base's now (D7). The rows take new ordinals, so the next
            // publication cannot place them among the Window by the old ones: it requeries whole.
            keyed.Reorder(order);
            _reordered = true;
        }
    }

    /// <summary>Under the lock: takes a live change in, and answers whether to publish now. One that leaves every row as it
    /// is, because it brought back what the user has here already, may still have moved what is unsaved.</summary>
    private bool Take(KeyedRows<TRow> keyed, ChangePlan plan, Action commit)
    {
        if (!plan.IsEmpty)
        {
            // What is unsaved moves once the change is taken in: one that would leave no tree is refused here (ADR-0861).
            Fold(keyed, plan, byUser: false);
            commit();
            return Decide();
        }
        commit();
        if (_publishing || Unsaved is not { Owes: true })
            return false;
        _publishing = true;
        return true;
    }

    private Pending Remember(KeyedRows<TRow> keyed, object key)
    {
        if (!_pending.TryGetValue(key, out var pending))
        {
            pending = keyed.TryGet(key, out var row, out var ordinal)
                ? new Pending(true, row, ordinal)
                : new Pending(false, default!, -1);
            _pending.Add(key, pending);
        }
        return pending;
    }

    /// <summary>Under the lock: whether the changes waiting should be published now. When so, the
    /// publication is taken on, and changes arriving before it runs go with it.</summary>
    private bool Decide()
    {
        if ((_pending.Count == 0 && !_reordered) || !_gatherer!.ShouldAskNow(busy: _publishing))
            return false;
        _publishing = true;
        return true;
    }

    /// <summary>Publishes on the source's context, or here when there is none or this is it.</summary>
    private void Dispatch()
    {
        if (_context is null || ReferenceEquals(SynchronizationContext.Current, _context))
            PublishDecided();
        else
            _context.Post(static state => ((InMemoryGridSource<TRow>)state!).PublishDecided(), this);
    }

    /// <summary>The gathering timer fired, on the clock's thread.</summary>
    private void OnGatherDue()
    {
        bool ask;
        lock (_gate)
        {
            _gatherer!.Fired();
            ask = Decide();
        }
        if (ask)
            Dispatch();
    }

    /// <summary>The publication <see cref="Decide"/> took on. Another publication may have run
    /// before it — <see cref="PublishGathered"/>, a user's edit, a new Query — and taken its changes
    /// with it; it then does nothing, rather than publish early whatever was gathered since, before
    /// the interval from that publication is up (principle 6: the outcome does not depend on which
    /// of the two ran first).</summary>
    private void PublishDecided()
    {
        bool raise;
        lock (_gate)
        {
            if (!_publishing)
                return;
            raise = PublishPending();
        }
        Published(raise);
    }

    /// <summary>
    /// Puts out at once the live changes gathered and not yet published (ADR-0141/0142, LV-16), so
    /// the Window is the newest version this source holds: the grid calls it just before it judges a
    /// write, and a <see cref="ReplaceRow"/> built on the row it then reads is taken; and again as the
    /// handler of the write intent it raised completes, so a write the Consumer handed this source
    /// through <see cref="Apply(GridChangeBatch{TRow})"/> or <see cref="ReplaceAll(IReadOnlyList{TRow})"/>, and this
    /// source gathered, is put out before the next gesture is handled (ADR-0142, D1). It is a
    /// publication like the one at an interval's end: the next live change waits
    /// <see cref="GatherInterval"/> from it, and the publication that interval would have made has
    /// nothing left to make. Nothing gathered, or no Row Key, and it does nothing.
    ///
    /// <para><b>It raises <see cref="StateChanged"/> when it put something out</b>, as every
    /// publication does, and never when it did not. The judgement: a publication without its event
    /// would leave every other listener — a second grid bound to this source, a Consumer's status
    /// line — on the version before it for good, since nothing is left for the interval's end to
    /// publish. The grid that called it reads the Window itself straight after, so the event is
    /// redundant for that grid, and it costs no repaint of every row: its rows render on a new
    /// instance (ADR-0003), so only the rows the publication replaced render, once, in the render
    /// the write causes anyway. A grid may also ignore the event it raises while it calls this, as it
    /// ignores the events of the column push it makes itself.</para>
    ///
    /// <para>Called by the grid on its own context, as its other calls are; like
    /// <see cref="ReplaceRow"/>, it publishes on the thread that calls it, under the source's
    /// lock.</para>
    /// </summary>
    public void PublishGathered()
    {
        if (_keyed is null)
            return;
        bool raise;
        lock (_gate)
            raise = PublishPending();
        Published(raise);
    }

    /// <summary>
    /// Under the lock: the Window brought up to the newest version from the changes gathered, by
    /// the incremental requery; the version moved when the sequence did (LV-7); the Change
    /// Highlight recorded (LV-9). True when the grid has something new to paint. Every publication
    /// takes the one decided on with it (<see cref="PublishDecided"/>), and the wait armed for the
    /// interval's end has nothing left to wait for.
    /// </summary>
    private bool PublishPending()
    {
        _publishing = false;
        if (_pending.Count == 0 && !_reordered)
            return false;
        _gatherer!.Disarm();
        var keyed = _keyed!;
        var changes = new List<RowChange<TRow>>(_pending.Count);
        var pendings = new List<Pending>(_pending.Count);
        foreach (var (key, pending) in _pending)
        {
            var hasNew = keyed.TryGet(key, out var row, out var ordinal);
            // Changed and changed back, or added and removed again, within one gathering: nothing
            // to show.
            if (pending.HadOld ? hasNew && ReferenceEquals(pending.Old, row) && pending.OldOrdinal == ordinal : !hasNew)
                continue;
            changes.Add(new RowChange<TRow>(key, pending.HadOld, pending.Old, pending.OldOrdinal, hasNew, row, ordinal));
            pendings.Add(pending);
        }
        _pending.Clear();
        _gatherer!.Shown();
        // A removed row's mark goes when its removal is shown, here, on the context where the grid
        // reads the marks: Fold may run on any thread, and the marks' set has no lock of its own.
        // A key removed and added again within one gathering is a changed row, and keeps its mark.
        foreach (var change in changes)
        {
            if (!change.HasNew)
                Marks.Removed(change.Key);
        }
        var reordered = _reordered;
        _reordered = false;
        if (changes.Count == 0 && !reordered)
            return false;

        var outcome = LiveRequery.Apply(
            _window, _windowOrdinals, changes, _columns ?? [], Filter, Sorts, keyed.Count, keyed.Snapshot, reordered);
        var arranged = Arranged(outcome.Result, _columns ?? [], Sorts);
        RecordChanges(changes, pendings, outcome);

        var windowChanged = !ReferenceEquals(outcome.Result, _window);
        if (outcome.Moved && _arranger is null)
            RowSequenceVersion++;
        _window = outcome.Result;
        _windowOrdinals = outcome.Ordinals;
        var shown = Show(_window, arranged);
        Marks.RowsChanged();
        return _arranger is null ? windowChanged || outcome.Moved : shown;
    }

    /// <summary>The Change Highlight of one publication (ADR-0141/0067, LV-9): a row that stood in
    /// the result and still does is compared cell by cell; one that was not in it and now is has
    /// appeared, and every cell is marked; a key removed is forgotten.</summary>
    private void RecordChanges(List<RowChange<TRow>> changes, List<Pending> pendings, LiveRequeryOutcome<TRow> outcome)
    {
        var times = _changeTimes!;
        if (!times.Wanted)
            return;
        var pairs = new List<(object Key, TRow Old, TRow New)>();
        var appeared = new List<object>();
        var removed = new List<object>();
        for (var j = 0; j < changes.Count; j++)
        {
            var change = changes[j];
            if (!change.HasNew)
            {
                removed.Add(change.Key);
                continue;
            }
            if (outcome.NewIndex[j] < 0)
                continue;
            var pending = pendings[j];
            if (outcome.OldIndex[j] >= 0)
                pairs.Add((change.Key, change.Old, pending.ByUser ? pending.MarkAgainst : change.New));
            else if (!pending.ByUser)
                appeared.Add(change.Key);
        }
        times.Record(_columns ?? [], pairs, appeared, removed);
    }

    /// <summary>The Consumer's own edit under a Row Key: not gathered, so it reaches the grid at
    /// once with whatever was gathered.</summary>
    private void ReplaceKeyedRow(TRow row, TRow replacement)
    {
        var keyed = _keyed!;
        bool raise;
        lock (_gate)
        {
            var key = keyed.KeyOf(row, "The row");
            if (_tree is { } tree && tree.IsMade(row, out _))
            {
                throw new ArgumentException(
                    $"The row under the Row Key '{key}' is what the tree's ParentRow made, with figures from the rows under it. An edit built " +
                    "on it would write them into the data as the row's own: build it on the row held, Tree.NodeOf(row).Row (ADR-0861).", nameof(row));
            }
            if (!keyed.TryGet(key, out var held, out _))
            {
                throw new ArgumentException(
                    $"The row is not in this source: it holds no row under the Row Key '{key}'. An Edit Intent carries " +
                    "the instance the grid painted (ADR-0007/0141).", nameof(row));
            }
            if (!ReferenceEquals(held, row))
            {
                throw new ArgumentException(
                    $"The row under the Row Key '{key}' changed since this version of it was taken: a live change " +
                    "replaced it. A replacement built from it would quietly undo that change, so it is refused " +
                    "(ADR-0141/0142); build the edit on the row as the source holds it now.", nameof(row));
            }
            var replacementKey = keyed.KeyOf(replacement, "The replacement");
            if (!Equals(replacementKey, key))
            {
                throw new ArgumentException(
                    $"The replacement has the Row Key '{replacementKey}', and the row it replaces '{key}'. A Row Key " +
                    "stays the same when a row's data changes (ADR-0140); a row under another key is a row removed " +
                    "and a row added, a Change Batch.", nameof(replacement));
            }
            RequireColumns();
            CheckValues([replacement]);
            raise = TakeOwn(keyed, new ChangePlan([], [(key, replacement)], [], []));
        }
        Published(raise);
    }

    /// <summary>
    /// A new Query under a Row Key: the changes gathered so far are published first, under the Query
    /// they were gathered under, so their cells are marked; then the result is requeried whole under
    /// the new one, which marks nothing (ADR-0067). The version moves when the result's sequence of
    /// keys differs from the one the grid had.
    /// </summary>
    private void CommitKeyed(
        KeyedRows<TRow> keyed,
        IReadOnlyList<ColumnInfo<TRow>> columns,
        GridFilter? filter,
        IReadOnlyList<SortSpec> sorts,
        bool queryChanged)
    {
        bool raise;
        lock (_gate)
        {
            // What the grid has: the comparison is with it, whatever the gathered changes did on
            // the way, since the grid sees this whole commit as one change.
            var before = _window;
            var version = RowSequenceVersion;
            var (shownBefore, madeBefore, spansBefore, signsBefore) = (Window, _madeFor, GroupSpans, _signs);
            // Compute first — a refusal from the engine must leave the source usable.
            var (rows, ordinals) = keyed.Snapshot();
            var positions = GridQueryEngine.ApplyPositions(rows, columns, filter, sorts);

            var next = new TRow[positions.Length];
            var nextOrdinals = new long[positions.Length];
            for (var i = 0; i < positions.Length; i++)
            {
                next[i] = rows[positions[i]];
                nextOrdinals[i] = ordinals[positions[i]];
            }
            var arranged = Arranged(next, columns, sorts);
            PublishPending();
            // A tree answers for the arrangement made last, which a publication just before this one is.
            if (_tree is not null)
                arranged = Arranged(next, columns, sorts);
            _columns = columns.ToArray();
            Filter = GridFilters.Snapshot(filter);
            Sorts = sorts.ToArray();
            var sequenceChanged = !SameKeys(before, next);
            RowSequenceVersion = sequenceChanged && _arranger is null ? version + 1 : version;
            var windowChanged = !SameRows(before, next);
            // An unchanged result keeps its instance, so the grid has nothing new to take; its
            // ordinals are the same rows' either way.
            _window = windowChanged ? next : before;
            _windowOrdinals = nextOrdinals;
            if (_arranger is not null)
                (Window, _madeFor, GroupSpans, _signs) = (shownBefore, madeBefore, spansBefore, signsBefore);
            var shown = Show(_window, arranged);
            if (_arranger is not null)
                windowChanged = shown;
            // Notify only when something observable moved. Columns alone carry no event: the grid
            // pushed them, so it already knows.
            raise = (sequenceChanged && _arranger is null) || queryChanged || windowChanged;
        }
        Published(raise);
    }

    // The Window over `result`: the result, then the rows the trailing function puts after it, each checked to be a row
    // of its own (ADR-0600, section 7). Under a Row Key the trailing rows are named by their keys, and the Row Sequence
    // Version moves when those move; without one, a trailing row asked for again is the row at its place changed, and
    // only their count moves it.
    // Under a grouping the Window was made by Arranged, and the version is counted here, by what the grid is shown: a change
    // that stays inside a closed group moves no row the user can see. True when the grid has something new to paint.
    private bool Show(IReadOnlyList<TRow> result, ArrangedRows? arranged, IReadOnlyDictionary<object, object>? stoodFor = null)
    {
        if (arranged is not null)
        {
            _result = result;
            var (before, madeBefore) = (Window, _madeFor);
            _madeFor = arranged.MadeFor;
            var signs = _signs;
            _signs = arranged.Signs;
            if (before.SequenceEqual(arranged.Window, RowIdentity.Instance) && (signs is null ? arranged.Signs is null : arranged.Signs is not null && signs.SequenceEqual(arranged.Signs)))
                return false;
            Window = arranged.Window;
            GroupSpans = arranged.Spans;
            if (WindowMoved(before, madeBefore, arranged, stoodFor))
                RowSequenceVersion++;
            return true;
        }
        var wasTrailing = Window.Count - _result.Count;
        var previous = Window;
        var previousResultCount = _result.Count;
        _result = result;
        if (_trailingRows is not { } trailing)
        {
            Window = result;
            return true;
        }
        var after = TrailingOf(trailing, result);
        if (after.Count == 0)
        {
            Window = result;
        }
        else
        {
            var window = new TRow[result.Count + after.Count];
            for (var i = 0; i < result.Count; i++)
                window[i] = result[i];
            for (var i = 0; i < after.Count; i++)
                window[result.Count + i] = after[i];
            if (_key is { } key)
                RefuseRepeatedKeys(window, key);
            else
                DistinctRows.Refuse(window, "trailingRows");
            Window = window;
        }
        var trailingMoved = after.Count != wasTrailing;
        if (!trailingMoved && _key is { } rowKey)
        {
            for (var i = 0; i < after.Count && !trailingMoved; i++)
                trailingMoved = !Equals(rowKey(previous[previousResultCount + i]), rowKey(after[i]));
        }
        // A caller that moved the version for the result as well has moved it twice, which the grid reads as once: the
        // order moved.
        if (trailingMoved)
            RowSequenceVersion++;
        return true;
    }

    private static IReadOnlyList<TRow> TrailingOf(Func<IReadOnlyList<TRow>, IReadOnlyList<TRow>> trailing, IReadOnlyList<TRow> result)
        => trailing(result) ?? throw new InvalidOperationException(
            "The trailing rows function answered null. It answers the rows to put after the result, or an empty list for none (ADR-0600).");

    // ---- Row Groups (ADR-0710) -------------------------------------------------------------------

    private sealed record ArrangedRows(TRow[] Window, IReadOnlyList<Rows.MadeRow?> MadeFor, GridGroupSpans<TRow>? Spans, IReadOnlyList<int>? Signs);

    private sealed class RowIdentity : IEqualityComparer<TRow>
    {
        public static readonly RowIdentity Instance = new();

        public bool Equals(TRow? x, TRow? y) => ReferenceEquals(x, y);

        public int GetHashCode(TRow obj) => System.Runtime.CompilerServices.RuntimeHelpers.GetHashCode(obj);
    }

    private (Rows.IRowArranger<TRow>?, Rows.RowGroups<TRow>?) Grouped(Rows.GridRowGrouping<TRow>? grouping)
    {
        if (grouping is null)
            return (null, null);
        var arranger = new Rows.RowGroupArranger<TRow>(grouping);
        return (arranger, new Rows.RowGroups<TRow>(arranger, Rearrange, row => _trailed.TryGetValue(row!, out _)));
    }

    // Opens or closes a row, or groups otherwise, over the result as it was last shown: nothing gathered is put out by it. A
    // Consumer's function that throws leaves what was open as it was.
    private void Rearrange(Action making)
    {
        bool shown;
        lock (_gate)
        {
            var undo = _arranger!.Held();
            try
            {
                making();
                shown = Show(_result, Arranged(_result, _columns ?? [], Sorts, again: true));
            }
            catch
            {
                undo();
                throw;
            }
        }
        if (shown)
            StateChanged?.Invoke();
    }

    // Under a grouping or a tree, the Window over a result about to be shown, made before anything of the change is taken in: the
    // Consumer's functions run here, and one that throws, or a Sort their rows refuse, leaves the source as it was.
    private ArrangedRows? Arranged(IReadOnlyList<TRow> result, IReadOnlyList<ColumnInfo<TRow>> columns, IReadOnlyList<SortSpec> sorts, bool again = false)
    {
        if (_arranger is null)
            return null;
        var (rows, madeFor, spans, left, signs) = _arranger.Arrange(result, _tree is null || again ? null : _keyed!.Snapshot().Rows, columns, sorts);
        if (_trailingRows is { } trailing)
        {
            var after = TrailingOf(trailing, left);
            rows.AddRange(after);
            foreach (var row in after)
                _trailed.TryAdd(row!, row!);
        }
        if (_key is { } key)
            RefuseRepeatedKeys(rows, key);
        else
            DistinctRows.Refuse(rows, "grouping");
        return new ArrangedRows([.. rows], madeFor, spans, signs);
    }

    // Whether two Windows of a grouped source differ in more than their rows' versions. A row the grouping made is the same
    // row while it stands for the same group; a row of the data by its Row Key, or without one by its instance, an edit's
    // replacement standing for the row it replaced; and a trailing row by its Row Key, or without one by its place.
    private bool WindowMoved(
        IReadOnlyList<TRow> before, IReadOnlyList<Rows.MadeRow?> madeBefore, ArrangedRows now, IReadOnlyDictionary<object, object>? stoodFor)
    {
        if (before.Count != now.Window.Length || madeBefore.Count != now.MadeFor.Count)
            return true;
        for (var i = 0; i < now.Window.Length; i++)
        {
            var (was, row) = (before[i], now.Window[i]);
            if (ReferenceEquals(was, row))
                continue;
            var grouped = i < now.MadeFor.Count;
            if (grouped && (now.MadeFor[i] is not null || madeBefore[i] is not null))
            {
                if (!Equals(now.MadeFor[i], madeBefore[i]))
                    return true;
            }
            else if (_key is { } key)
            {
                if (!Equals(key(was), key(row)))
                    return true;
            }
            else if (grouped && !(stoodFor is not null && stoodFor.TryGetValue(row!, out var stood) && ReferenceEquals(stood, was)))
            {
                return true;
            }
        }
        return false;
    }

    private static void RefuseRepeatedKeys(IReadOnlyList<TRow> window, Func<TRow, object> rowKey)
    {
        var seen = new Dictionary<object, int>();
        for (var i = 0; i < window.Count; i++)
        {
            var row = window[i] ?? throw DistinctRows.Missing(i, "trailingRows");
            var key = rowKey(row) ?? throw new ArgumentException(
                $"The row at position {i} has a null Row Key. A Row Key names a row, and no row is named by nothing (ADR-0140).", "trailingRows");
            if (seen.TryGetValue(key, out var first))
            {
                throw new ArgumentException(
                    $"The rows at positions {first} and {i} both have the Row Key '{key}', so the grid could not tell the two apart (ADR-0140, ADR-0600).",
                    "trailingRows");
            }
            seen[key] = i;
        }
    }

    private bool SameKeys(TRow[] a, TRow[] b)
    {
        if (a.Length != b.Length)
            return false;
        for (var i = 0; i < a.Length; i++)
        {
            if (!ReferenceEquals(a[i], b[i]) && !Equals(_key!(a[i]), _key!(b[i])))
                return false;
        }
        return true;
    }

    private static bool SameRows(TRow[] a, TRow[] b)
    {
        if (a.Length != b.Length)
            return false;
        for (var i = 0; i < a.Length; i++)
        {
            if (!ReferenceEquals(a[i], b[i]))
                return false;
        }
        return true;
    }

    // ---- What the marks need of a keyed source --------------------------------------------------

    /// <summary>A row's Row Key, or null where it has none.</summary>
    internal object? KeyOrNull(TRow row) => row is null ? null : _key?.Invoke(row);

    /// <summary>The version of the row under <paramref name="key"/> that the grid shows: until a
    /// gathered change is published, the one before it, so the marks read what the Window holds.</summary>
    internal bool TryGetShown(object key, out TRow row)
    {
        if (_keyed is null)
        {
            row = default!;
            return false;
        }
        lock (_gate)
        {
            if (_pending.TryGetValue(key, out var pending))
            {
                row = pending.Old;
                return pending.HadOld;
            }
            return _keyed.TryGet(key, out row, out _);
        }
    }

    /// <summary>Outside the lock, after a publication: the grid hears the new state when there is
    /// one, the marks' own listeners a mark that went with its row, and those of the Unsaved Changes
    /// what moved of them.</summary>
    private void Published(bool raise)
    {
        if (raise)
            StateChanged?.Invoke();
        Marks.AnnounceRemovals();
        Unsaved?.Tell();
    }

    /// <summary>The rows held now, in base order.</summary>
    internal IReadOnlyList<TRow> HeldRows() => BaseRows();
}
