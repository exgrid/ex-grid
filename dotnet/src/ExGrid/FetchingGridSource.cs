using System.Runtime.ExceptionServices;
using ExGrid.Undo;

namespace ExGrid;

/// <summary>
/// <c>GridSource.Fetch</c>: the bundled Grid Source for a result that lives somewhere
/// else (ADR-0025). It holds one Window at a time, asks for the next one when the grid
/// says it needs rows, and takes on the three things ADR-0001 left to "the Consumer, or
/// GridSource" — read-ahead, coalescing while scrolling, and discarding an answer that
/// arrived after the question changed.
///
/// <para>It fetches the first page itself. The grid cannot ask for rows in a result it
/// has been told is empty — "nothing to show is not a range" (ADR-0001) — so a source
/// that starts with nothing has to break its own cold start.</para>
///
/// <para><b>Given a Row Key, it hears that the data moved on</b> (ADR-0141): the Consumer calls
/// <see cref="NotifyChanged()"/> however it learns it — SignalR, polling, a message bus — and the
/// source reads its Window again, gathered on the source's clock by the rules
/// <c>GridSource.From</c> gathers by. It pairs every answer's rows with the ones it painted by
/// key and marks the cells whose painted text changed (<see cref="CellChangedAt"/>); it refuses an
/// answer that repeats a key, by name, and so vouches that no Window holds a row twice. Only the
/// server knows whether the order of the whole result moved: an answer may carry the server's
/// order token (<see cref="GridPage{TRow}.OrderToken"/>), and the Row Sequence Version moves when
/// it differs from the previous answer's, and with every change when the server sends none.</para>
///
/// <para><b>A write under live data</b> (ADR-0141/0142, D5; LV-16). Before it handles a write, the
/// grid asks its source to put out what it has gathered (<see cref="IGridSource{TRow}.PublishGathered"/>).
/// This source has nothing it could put out without waiting: what it waits for is an answer from
/// the server, so it keeps the interface's default, and does nothing. A write is therefore made on
/// the rows of the last answer, and its Edit Intent carries the row the grid painted. Whether the
/// server's data moved under the write — a row changed upstream since that answer — is the
/// Consumer's server's to judge when it takes the write (ADR-0141).</para>
/// </summary>
public sealed class FetchingGridSource<TRow> : IGridSource<TRow>, IPinnedRowsSource<TRow>, IRestoringSource<TRow>, IRowHeightsSource, IRowPanelsSource, IDisposable, IBindsToOneCircuit, Data.IShapedSource
{
    CircuitBinding IBindsToOneCircuit.Binding { get; } = new();

    /// <summary>How many rows the first fetch asks for, before the grid has said how
    /// tall it is. Wide enough for an ordinary Viewport; the grid's own request replaces
    /// it as soon as one arrives.</summary>
    internal const int DefaultPageRows = 100;

    private readonly Func<GridQuery, CancellationToken, ValueTask<GridPage<TRow>>> _fetch;
    private readonly int _readAheadRows;
    private readonly Func<string, GridFilter?, CancellationToken, Task<Chrome.DistinctValues>>? _distinctValues;
    private readonly Func<Finding.GridFindRequest, GridFilter?, IReadOnlyList<SortSpec>, CancellationToken, Task<Finding.GridFindResult>>? _find;
    private readonly Func<Finding.GridFindAllRequest, GridFilter?, IReadOnlyList<SortSpec>, CancellationToken, Task<Finding.GridFindAllPage>>? _findAll;
    private readonly Func<Summarizing.GridSummaryRequest, GridFilter?, IReadOnlyList<SortSpec>, CancellationToken, Task<Summarizing.GridSummaryResult>>? _summarize;

    // Captured where the source is constructed — the Consumer's component, so Blazor's
    // dispatcher. It is where a failure nobody subscribed to is rethrown, since the task
    // that failed may be one nobody awaited (see StartDetached).
    private readonly SynchronizationContext? _context = SynchronizationContext.Current;

    private CancellationTokenSource? _cancellation;
    private RowRange? _inFlight;
    // The rows the grid last said it needs of the question in flight: what its answer has to reach. A range
    // asked again that widens to the one in flight joins it, and its need is the one the answer is held to.
    private RowRange? _inFlightNeeded;
    private bool _disposed;
    private Task _current = Task.CompletedTask;
    private int _generation;
    private int _pageRows = DefaultPageRows;
    private bool _started;

    // ---- Live data, under a Row Key (ADR-0141). Null or idle without one. ---------------------

    private readonly Func<TRow, object>? _key;
    private readonly ChangeGatherer? _gatherer;
    private readonly CellChangeTimes<TRow>? _changeTimes;
    // The columns the grid paints by: what the painted text of a row is read from.
    private IReadOnlyList<ColumnInfo<TRow>> _columns = [];
    // The data moved on, and no question asked since carries it.
    private bool _changeWaiting;
    // Whether the question in flight was asked after the data moved on, so its answer carries it.
    private bool _inFlightCarries;
    // A question that carried a change failed: nothing asks again on its own (ADR-0025), and the next question
    // asked, a scroll's or a notice's, carries the change, since its answer shows it.
    private bool _changeUnshown;
    // The order token of the last answer, and whether an answer has landed since the last restart:
    // what the next answer's token is compared with.
    private string? _orderToken;
    private bool _answered;
    // The rows the grid last said it needs: what a Window read again must still reach.
    private RowRange? _lastNeeded;
    // The notices heard, counted; how many the carrying question in flight was asked after; how many
    // an answer that landed has carried; and the last notice that named no added keys (0 for none).
    // What the Change Highlight of an answer takes a row not painted before to be (D6).
    private long _notices;
    private long _noticesAsked;
    private long _noticesShown;
    private long _lastNameless;
    // The keys named as added, each with the last notice that named it, not yet let go: a carrying
    // answer that lands applies them all, and lets go of the ones its question was asked after.
    private Dictionary<object, long>? _named;

    // ---- The user's own writes (ADR-0790 section 8). -----------------------------------------------------------
    // The step whose cells the next answer to land says: every question asked meanwhile is asked of its fetch.
    private Restoring? _restoring;
    // The rows the user wrote, by Row Key, until an answer that carries the write lands: not marked as changed.
    private readonly HashSet<object> _written = [];
    // Who waits for an answer asked from now on to land, or to fail.
    private List<TaskCompletionSource> _reading = [];

    /// <summary>A step the server took, until an answer that says what it put back lands.</summary>
    private sealed record Restoring(GridStepDirection Direction, Func<GridQuery, CancellationToken, ValueTask<GridRestoredPage<TRow>>> Fetch);

    // ---- Pinned Rows (ADR-0600). ------------------------------------------------------------------------------
    // The counts the grid asked for, and the epoch the Pinned Rows held were read in: a restart, an answer that moved
    // the order or the total, or one that carried a change of data starts another, and a Pinned Row read in an earlier
    // one is neither kept nor taken. The ranges asked for in this epoch and not yet answered, by their start.
    private (int Leading, int Trailing) _pinnedCounts;
    private int _pinnedEpoch;
    private readonly HashSet<int> _pinnedAsked = [];
    private IReadOnlyList<GridPinnedRow<TRow>> _pinnedRows = [];

    internal FetchingGridSource(
        Func<GridQuery, CancellationToken, ValueTask<GridPage<TRow>>> fetch,
        int readAheadRows,
        Func<string, GridFilter?, CancellationToken, Task<Chrome.DistinctValues>>? distinctValues = null,
        Rows.RowMarkAdapter<TRow>? marks = null,
        Func<Finding.GridFindRequest, GridFilter?, IReadOnlyList<SortSpec>, CancellationToken, Task<Finding.GridFindResult>>? find = null,
        Func<Summarizing.GridSummaryRequest, GridFilter?, IReadOnlyList<SortSpec>, CancellationToken, Task<Summarizing.GridSummaryResult>>? summarize = null,
        Func<TRow, object>? rowKey = null,
        TimeProvider? clock = null,
        Func<Finding.GridFindAllRequest, GridFilter?, IReadOnlyList<SortSpec>, CancellationToken, Task<Finding.GridFindAllPage>>? findAll = null)
    {
        ArgumentNullException.ThrowIfNull(fetch);
        if (findAll is not null && find is null)
            throw new ArgumentException("A Find All is offered beside a Find: give find with findAll (ADR-0470 §1).", nameof(findAll));
        ArgumentOutOfRangeException.ThrowIfNegative(readAheadRows);
        // The Row Mark adapter's key is a Row Key (ADR-0140): one value names a row for its marks,
        // for a source and for the grid. Two different ones would let the marks follow one key and
        // the grid pair rows by another, so both given and not the same is refused.
        if (rowKey is not null && marks is not null && !ReferenceEquals(rowKey, marks.Key))
        {
            throw new ArgumentException(
                "A Row Key and a Row Mark adapter with a key of its own were both given. The adapter's key is the " +
                "Row Key (ADR-0140): give it once, as the adapter's, or hand the same delegate to both.", nameof(rowKey));
        }
        _fetch = fetch;
        _readAheadRows = readAheadRows;
        _distinctValues = distinctValues;
        _find = find;
        _findAll = findAll;
        _summarize = summarize;
        Marks = marks is null ? null : new Rows.FetchingRowMarks<TRow>(this, marks);
        _key = rowKey ?? marks?.Key;
        if (_key is not null)
        {
            var time = clock ?? TimeProvider.System;
            _gatherer = new ChangeGatherer(time, OnGatherDue);
            _changeTimes = new CellChangeTimes<TRow>(_key, time);
        }
    }

    /// <summary>The Row Key this source names its rows by (ADR-0140/0141): the one it was given, or
    /// its Row Mark adapter's; null for none. The grid pairs a row's next version with the one it
    /// painted by it.</summary>
    public Func<TRow, object>? RowKey => _key;

    /// <summary>
    /// How the server answers the shape of what it holds, before any row (ADR-0341): its columns'
    /// names and kinds, as an Arrow schema says them (<c>SnapshotArrow.ReadShapeAsync</c>). Set before the source is bound; null for a
    /// source that says none, which a Board Input refuses to bind.
    /// </summary>
    public Func<CancellationToken, ValueTask<Data.DataShape>>? Shape { get; set; }

    /// <inheritdoc />
    public async ValueTask<Data.DataShape?> ShapeAsync(CancellationToken cancellationToken = default)
        => Shape is { } shape ? await shape(cancellationToken).ConfigureAwait(false) : null;

    /// <summary>True under a Row Key: every answer is checked for a repeated or null key and refused
    /// by name, so no Window this source hands over holds a row twice (ADR-0141).</summary>
    public bool VouchesDistinctRows => _key is not null;

    /// <summary>
    /// The Change Highlight of this source (ADR-0141, on ADR-0067's rules), to hand to the grid's
    /// <c>CellChangedAt</c>; null without a Row Key. One delegate for the source's life.
    /// <list type="bullet">
    /// <item>Every answer's rows are paired by key with the rows the source painted before it, and
    /// a cell is marked when its painted text differs — the column's <c>Format</c>, as the grid
    /// paints a value cell; a change the format hides is not marked.</item>
    /// <item>On an answer that carries a change of data, a row not painted before under a key the
    /// Consumer named as added (<see cref="NotifyChanged(IEnumerable{object})"/>) is marked whole,
    /// wherever it stands; one painted before is compared as any other. When every notice heard
    /// since the last answer that carried a change named its added keys, a row under a key none
    /// named came into view by moving, and is not marked (D6).</item>
    /// <item>When a notice named nothing (<see cref="NotifyChanged()"/>), the source guesses: a row
    /// not painted before is marked whole where it cannot have come into view by moving — between
    /// two rows painted before, or past an end of the result that the Window painted before also
    /// reached. A row at an edge of the Window may have slid in from beyond it as rows were added or
    /// removed elsewhere, and the source cannot tell that from a row that appeared, so it does not
    /// mark it: a mark never appears on a value that did not change (ADR-0067). Naming the added
    /// keys is what marks a row booked at an edge.</item>
    /// <item>A scroll, a sort or a filter marks nothing new: a sort or a filter drops the Window, and
    /// nothing is left to pair with.</item>
    /// </list>
    /// A grid's <c>PaintedText</c> declaration is not seen here: a source compares what the columns
    /// say. A change time is kept for <see cref="ChangeTimesKeptFor"/>, by key, so a mark comes back
    /// with its row when the grid scrolls away and back.
    /// </summary>
    public Cells.CellChangeOf<TRow>? CellChangedAt => _changeTimes?.Delegate;

    /// <summary>How long a cell's change time is kept for <see cref="CellChangedAt"/>: one minute
    /// unless set; set it to at least the grid's <c>ChangeHighlightDuration</c>. A fetching source
    /// never learns that a row it painted was removed — it only stops painting it — so this bound is
    /// what keeps its memory to the rows that changed lately. Refused without a Row Key.</summary>
    public TimeSpan ChangeTimesKeptFor
    {
        get => _changeTimes?.KeptFor ?? CellChangeTimes<TRow>.DefaultKeptFor;
        set => (_changeTimes ?? throw NoKey(nameof(ChangeTimesKeptFor))).KeptFor = value;
    }

    /// <summary>The shortest time between two reads of the Window for data that moved on
    /// (ADR-0141/0067): 250 ms unless set. Zero reads it for every notice, one question at a time.
    /// Negative is refused, and so is setting it without a Row Key.</summary>
    public TimeSpan GatherInterval
    {
        get => _gatherer?.Interval ?? ChangeGatherer.DefaultInterval;
        set
        {
            var gatherer = _gatherer ?? throw NoKey(nameof(GatherInterval));
            ArgumentOutOfRangeException.ThrowIfLessThan(value, TimeSpan.Zero);
            // The gatherer is the source's context's alone (ChangeGatherer): the interval is set
            // there too, and a setter on another thread only posts it.
            OnContext(() =>
            {
                gatherer.Interval = value;
                if (_changeWaiting && !_disposed && gatherer.ShouldAskNow(busy: _inFlight is not null))
                    AskForChange();
            });
        }
    }

    /// <summary>
    /// The Consumer says that the data behind this source moved on (ADR-0141, LV-8), however it
    /// learned it. The source reads its Window again: at once when the data has been quiet for
    /// <see cref="GatherInterval"/>, else once at the interval's end for every notice that arrived
    /// within it. A question already out is never cancelled for it; the change is read when that
    /// one lands. A question for newer data does not raise <see cref="IsLoading"/>: four reads a
    /// second would flicker the loading indication over data that is still the newest the grid has
    /// (as ExPivot's, ADR-0067). May be called on any thread.
    /// </summary>
    /// <remarks>Says nothing of which keys were added, so a row the read shows that was not painted
    /// before is guessed at (see <see cref="CellChangedAt"/>); <see cref="NotifyChanged(IEnumerable{object})"/>
    /// says which.</remarks>
    /// <exception cref="InvalidOperationException">The source was given no Row Key, so it could not
    /// pair what it reads again with what it painted.</exception>
    public void NotifyChanged()
    {
        var gatherer = _gatherer ?? throw NoKey(nameof(NotifyChanged));
        Heard(gatherer, null);
    }

    /// <summary>
    /// <see cref="NotifyChanged()"/>, naming the Row Keys of the rows the Consumer knows were added
    /// as the data moved on — a trade booked — and so that no other key was (ADR-0141, D6; LV-9). A
    /// row under a named key that the read shows, not painted before, is marked whole wherever it
    /// lands in the Window, an edge included; a row under a key no notice named came into the Window
    /// by moving, and is not marked whole. An empty list says that nothing was added. Names are
    /// gathered with the notices, and a read applies every name heard before it lands; a name the
    /// read that carries it does not show is let go, so a scroll or a later read that brings the row
    /// into view marks nothing. May be called on any thread.
    /// </summary>
    /// <param name="addedKeys">The Row Keys added, as the source's Row Key names them; none null.</param>
    /// <exception cref="InvalidOperationException">The source was given no Row Key.</exception>
    /// <exception cref="ArgumentException">A key is null; nothing is heard.</exception>
    public void NotifyChanged(IEnumerable<object> addedKeys)
    {
        ArgumentNullException.ThrowIfNull(addedKeys);
        var gatherer = _gatherer ?? throw NoKey(nameof(NotifyChanged));
        // Taken now, on the caller's thread: the Consumer's collection may change once this returns.
        var keys = addedKeys.ToArray();
        for (var i = 0; i < keys.Length; i++)
        {
            if (keys[i] is null)
            {
                throw new ArgumentException(
                    $"Added key {i} is null. A Row Key names a row, and no row is named by nothing (ADR-0140); nothing " +
                    "was heard.", nameof(addedKeys));
            }
        }
        Heard(gatherer, keys);
    }

    /// <summary>A notice, with the keys it names as added or null for none named, taken on the
    /// source's context.</summary>
    private void Heard(ChangeGatherer gatherer, object[]? addedKeys)
    {
        if (_disposed)
            return;
        OnContext(() =>
        {
            if (_disposed)
                return;
            _notices++;
            if (addedKeys is null)
            {
                _lastNameless = _notices;
            }
            else
            {
                _named ??= new Dictionary<object, long>();
                foreach (var key in addedKeys)
                    _named[key] = _notices;
            }
            _changeWaiting = true;
            if (gatherer.ShouldAskNow(busy: _inFlight is not null))
                AskForChange();
        });
    }

    /// <summary>
    /// The server has taken a write of the user's own, an edit or a paste (ADR-0790 section 8): the source reads its Window
    /// again now, without gathering, and the task ends once the answer is on the grid. Await it in the handler of
    /// <c>OnEdit</c>, and the typed value stands until the new row is there, never the old one in between.
    /// <para>A read that fails is a failed fetch, as any is (<see cref="FetchFailed"/>, <see cref="LastError"/>), and the task
    /// ends all the same: the server has the write, so an edit that waits for this has not failed. A question that supersedes
    /// the read, a scroll's or a Sort's, is asked after the write as well, and its answer ends the task. May be called on any
    /// thread.</para>
    /// </summary>
    /// <remarks>Under a Row Key, the cells the user wrote are marked by <see cref="CellChangedAt"/> as anybody's are;
    /// <see cref="ReadAgainAsync(IEnumerable{object})"/> says whose rows they are.</remarks>
    public Task ReadAgainAsync() => ReadNowAsync(null);

    /// <summary><see cref="ReadAgainAsync()"/>, naming the rows the user wrote by Row Key: their cells are not marked by
    /// <see cref="CellChangedAt"/>, which is for changes somebody else made.</summary>
    /// <param name="writtenKeys">The Row Keys of the rows written, as the source's Row Key names them; none null.</param>
    /// <exception cref="InvalidOperationException">The source was given no Row Key.</exception>
    /// <exception cref="ArgumentException">A key is null; nothing is read.</exception>
    public Task ReadAgainAsync(IEnumerable<object> writtenKeys)
    {
        ArgumentNullException.ThrowIfNull(writtenKeys);
        if (_key is null)
            throw NoKey(nameof(ReadAgainAsync));
        // Taken now, on the caller's thread: the Consumer's collection may change once this returns.
        var keys = writtenKeys.ToArray();
        for (var i = 0; i < keys.Length; i++)
        {
            if (keys[i] is null)
                throw new ArgumentException($"Written key {i} is null. A Row Key names a row, and no row is named by nothing (ADR-0140).", nameof(writtenKeys));
        }
        return ReadNowAsync(() => _written.UnionWith(keys));
    }

    /// <summary>
    /// The server has taken an undo or a redo (ADR-0790 section 8): the source reads its Window again now through
    /// <paramref name="fetch"/>, which answers as the source's own does and says beside the page where the cells the step put
    /// back stand. The grid then selects them, brings the first into view, however far away it is, and says how many there
    /// are.
    /// <para>Only the server can say that: the row may be a hundred thousand rows away, or have moved under the Sort with the
    /// value it got back. It is asked with the page, in one question, so the two cannot disagree; and where another question
    /// supersedes it before it is answered, a scroll's or a Sort's, that one is asked of <paramref name="fetch"/> as well.
    /// So <paramref name="fetch"/> only reads: it may be called more than once, and the write is made before.</para>
    /// <para>Call it last in the undo and the redo of a step handed to <c>GridUndoStack.Record</c>, and await it: the grid
    /// holds the keys pressed meanwhile until the row it went to has been read too. The task ends as <see cref="ReadAgainAsync()"/>'s does, a
    /// read that fails included, and the grid then says that the step was taken without showing where. The rows the cells
    /// stand in are not marked by <see cref="CellChangedAt"/>. May be called on any thread.</para>
    /// </summary>
    /// <param name="direction">Which way the step went.</param>
    /// <param name="fetch">Answers a <see cref="GridQuery"/> with the page and what the step put back in the same result.</param>
    public Task ReadRestoredAsync(GridStepDirection direction, Func<GridQuery, CancellationToken, ValueTask<GridRestoredPage<TRow>>> fetch)
    {
        ArgumentNullException.ThrowIfNull(fetch);
        if (!Enum.IsDefined(direction))
            throw new ArgumentOutOfRangeException(nameof(direction), direction, "A step is an undo or a redo (ADR-0790).");
        return ReadNowAsync(() => _restoring = new Restoring(direction, fetch));
    }

    // Reads the Window again for the user's own write: ended once a question asked from now on has landed or failed.
    // Nothing is shown before the first question, nor after the source is disposed, so there is nothing to read again.
    private Task ReadNowAsync(Action? first)
    {
        var read = new TaskCompletionSource();
        OnContext(() =>
        {
            if (!_started || _disposed)
            {
                read.SetResult();
                return;
            }
            first?.Invoke();
            _reading.Add(read);
            // The question carries the change, whatever the gatherer waits for. One already out was asked before the
            // write, so it is asked again: the rows a scroll waits for are still the ones the grid needs.
            _changeWaiting = true;
            if (_inFlight is { } asked)
                StartDetached(asked, _inFlightNeeded ?? throw new InvalidOperationException("Internal: a question is out with no rows needed of it."), quiet: true);
            else
                AskForChange();
        });
        return read.Task;
    }

    /// <inheritdoc/>
    public GridRestored<TRow>? Restored { get; private set; }

    private static InvalidOperationException NoKey(string member) => new(
        $"{member} needs a Row Key, and this source was given none: GridSource.Fetch(..., rowKey: ...) takes one, or a " +
        "Row Mark adapter's key serves. Without one, rows read again cannot be paired with the rows painted (ADR-0141).");

    /// <summary>Runs on the context this source was built on — where its state is kept, as every
    /// answer's continuation already is — or here when there is none or this is it.</summary>
    private void OnContext(Action action)
    {
        if (_context is null || ReferenceEquals(SynchronizationContext.Current, _context))
            action();
        else
            _context.Post(static state => ((Action)state!)(), action);
    }

    /// <summary>The gathering timer fired, on the clock's thread.</summary>
    private void OnGatherDue() => OnContext(() =>
    {
        _gatherer!.Fired();
        if (_changeWaiting && !_disposed && _gatherer.ShouldAskNow(busy: _inFlight is not null))
            AskForChange();
    });

    /// <summary>Reads the Window again for data that moved on: the range the Window was asked as —
    /// wider than what came back when the result ended inside it, so a row added at the end comes
    /// into view — or the first page when there is no Window. Before the cold start there is nothing
    /// to read again: the first fetch reads the data as it is then.</summary>
    private void AskForChange()
    {
        if (!_started || _disposed)
            return;
        var wanted = _windowAsked ?? new RowRange(0, _pageRows);
        var needed = _lastNeeded is { } last && last.Start >= wanted.Start && last.Start < wanted.Start + wanted.Count
            ? last
            : new RowRange(wanted.Start, 1);
        StartDetached(wanted, needed, quiet: true);
    }

    // The range the question that brought the Window asked for; null while there is no Window.
    private RowRange? _windowAsked;

    /// <summary>The Row Marks of this source, when it was given a
    /// <see cref="Rows.RowMarkAdapter{TRow}"/> — or null, and a Mark Column bound to it is
    /// refused by name (ADR-0043): the source receives new instances with every answer and
    /// cannot count beyond its Window, so without the Consumer's key and server it could
    /// only guess.</summary>
    public Rows.FetchingRowMarks<TRow>? Marks { get; }

    Rows.IRowMarks<TRow>? IGridSource<TRow>.Marks => Marks;

    /// <summary>The rows of the last answer that landed. Empty before the first answer,
    /// and again after a Sort or Filter change until the new query's first page lands.</summary>
    public IReadOnlyList<TRow> Window { get; private set; } = [];

    /// <summary>The position of <see cref="Window"/>[0] in the whole result, as the last
    /// answer reported it (ADR-0001).</summary>
    public int WindowStart { get; private set; }

    /// <summary>The heights of the result's rows as the server last named them (<see cref="GridPage{TRow}.RowHeights"/>,
    /// ADR-0870): null until an answer names some, and again once the Query, the order or the total moves and the answer
    /// that says so names none.</summary>
    public RowHeights? RowHeights { get; private set; }

    /// <summary>The rows a Row Panel is open under, each with its panel's height, as the server last named them
    /// (<see cref="GridPage{TRow}.RowPanelHeights"/>, ADR-0876), held and dropped as <see cref="RowHeights"/> is.</summary>
    public RowHeights? RowPanelHeights { get; private set; }

    /// <summary>Zero rather than null until the first answer: null would claim this empty
    /// Window <em>is</em> the whole result, and a later non-zero start would contradict
    /// it (ADR-0001).</summary>
    public int? TotalCount { get; private set; } = 0;

    /// <summary>Whether a fetch is in flight: set when one starts, cleared when the
    /// answer the source is waiting for lands or fails (ADR-0001).</summary>
    public bool IsLoading { get; private set; }

    /// <summary>Bumped by a Sort or Filter change, and by an answer whose total is smaller
    /// than the last one's — the positions then name different rows. Scrolling to another
    /// slice of the same query is not a reorder, and dropping the selection for it would
    /// make a long selection impossible to build (ADR-0011).</summary>
    public int RowSequenceVersion { get; private set; }

    /// <summary>The Sort in force, outermost first; empty for the server's own order. A
    /// copy of the list last handed to <see cref="OnSortChanged"/>.</summary>
    public IReadOnlyList<SortSpec> Sorts { get; private set; } = [];

    /// <summary>The Filter in force, or null for none — a structural copy of the one last
    /// handed to <see cref="OnFilterChanged"/>, so the Consumer's own collections behind
    /// it can change without reaching this (ADR-0023).</summary>
    public GridFilter? Filter { get; private set; }

    /// <summary>The last failure, kept so a Consumer can show it without subscribing.
    /// Cleared by the next answer that lands.</summary>
    public Exception? LastError { get; private set; }

    bool IGridSource<TRow>.AnswerFailed => LastError is not null;

    /// <summary>Raised when something the grid paints moved: a fetch started or failed,
    /// an answer landed, or a Sort or Filter change dropped the Window.</summary>
    public event Action? StateChanged;

    /// <summary>
    /// Raised when a fetch fails. <b>With no subscriber the exception is rethrown</b> —
    /// on the awaiting grid when the grid asked, and otherwise on the synchronization
    /// context this source was created on, so it reaches the host's error path. A failed
    /// fetch that vanished would leave the previous rows on screen looking current, which
    /// is the one outcome this component refuses.
    /// </summary>
    public event Action<Exception>? FetchFailed;

    /// <summary>The columns are the grid's declaration, not part of the query: a server
    /// is asked for a range under a Sort and a Filter, and answers with rows. Bind time is
    /// what this is used for — it is when the first page is worth fetching.</summary>
    public void OnColumnsChanged(IReadOnlyList<ColumnInfo<TRow>> columns)
    {
        ArgumentNullException.ThrowIfNull(columns);
        // Kept for the Change Highlight, which compares the text the columns paint; a new
        // declaration marks nothing by itself (ADR-0067).
        _columns = columns.ToArray();
        if (_started || _disposed)
            return;
        _started = true;
        var first = new RowRange(0, _pageRows);
        StartDetached(first, first);
        Recount();
    }

    /// <summary>The counts depend on the Filter and on what the server holds; asked for
    /// again, detached, whenever either may have moved. A failure surfaces as a fetch's
    /// does, and the counts stay unknown rather than stale.</summary>
    private void Recount()
    {
        if (Marks is not null && !_disposed)
            _ = SurfaceAsync(RecountReportingAsync(Marks));
    }

    // A failed count is reported the way a failed fetch is: to FetchFailed when someone
    // listens, rethrown on the source's context when nobody does.
    private async Task RecountReportingAsync(Rows.FetchingRowMarks<TRow> marks)
    {
        try
        {
            await marks.RecountAsync().ConfigureAwait(true);
        }
        catch (Exception ex)
        {
            // In the catch body, never a filter: a throwing handler inside a filter is
            // swallowed by the runtime.
            if (!TryReportFailure(ex))
                throw;
        }
    }

    /// <summary>A failure of the Consumer's own server met while keeping the marks,
    /// reported as a failed fetch is: held in <see cref="LastError"/> and handed to
    /// <see cref="FetchFailed"/>. False when nobody listens, and the caller rethrows —
    /// the failure must reach the host rather than vanish (ADR-0025).</summary>
    internal bool TryReportFailure(Exception error)
    {
        if (_disposed || FetchFailed is not { } handler)
            return false;
        LastError = error;
        _marksFailure = error;
        StateChanged?.Invoke();
        handler(error);
        return true;
    }

    // The failure the marks last reported, so the marks' next success can clear it — and
    // only it: a failed fetch stays until an answer lands, as it always has.
    private Exception? _marksFailure;

    /// <summary>The failure the marks last reported, or null.</summary>
    internal Exception? MarksFailure => _marksFailure;

    /// <summary>A marking went through: the failure the marks had reported when it
    /// began no longer describes the source, and a Consumer showing
    /// <see cref="LastError"/> would go on saying it is failing while everything works.
    /// Only that one — a failure reported while this marking was still counting is newer
    /// than its success, and stands.</summary>
    internal void ClearMarksFailure(Exception? seenAtStart)
    {
        if (seenAtStart is null || !ReferenceEquals(_marksFailure, seenAtStart))
            return;
        _marksFailure = null;
        if (ReferenceEquals(LastError, seenAtStart))
        {
            LastError = null;
            StateChanged?.Invoke();
        }
    }

    /// <summary>Takes a new Sort. A list equal to the one in force is a no-op; any other
    /// drops the Window, bumps <see cref="RowSequenceVersion"/> and fetches the first page
    /// under the new query (ADR-0025).</summary>
    public void OnSortChanged(IReadOnlyList<SortSpec> sorts)
    {
        ArgumentNullException.ThrowIfNull(sorts);
        // A disposed source fetches nothing more (ADR-0025): a grid tearing down that resets its Sort after
        // the Consumer disposed the source would otherwise send a question nobody can call off.
        if (_disposed || sorts.SequenceEqual(Sorts))
            return;
        Sorts = sorts.ToArray();
        Restart();
    }

    /// <summary>Takes a new Filter, compared structurally. An equal one is a no-op; any
    /// other drops the Window, bumps <see cref="RowSequenceVersion"/> and fetches the
    /// first page under the new query (ADR-0025).</summary>
    public void OnFilterChanged(GridFilter? filter)
    {
        // Structurally, and stored as a copy: a Consumer's GridFilter is typically backed
        // by its own live Dictionary and List, so comparing or keeping it by reference
        // makes a mutation look like nothing and a re-hand look like a change — both
        // wrong, and both silent (ADR-0023).
        if (_disposed || GridFilters.Equal(filter, Filter))
            return;
        Filter = GridFilters.Snapshot(filter);
        Restart();
    }

    /// <summary>
    /// The query's meaning changed outside its sort and filter: the fetch reads state of the Consumer's
    /// own that has changed, such as a Board's narrowing (ADR-0343). Drops the Window, bumps
    /// <see cref="RowSequenceVersion"/>, so the grid drops its selection (ADR-0011), and fetches the
    /// first page again, as a new sort does (ADR-0025). Not for data that moved on under the same
    /// query, which is <see cref="NotifyChanged()"/>.
    /// </summary>
    public void Requery()
    {
        if (_disposed)
            return;
        Restart();
    }

    /// <summary>
    /// The grid needs these rows. A range the Window already covers asks nothing;
    /// otherwise the range widened by the read-ahead is fetched and supersedes whatever
    /// was in flight — unless it is that same range, whose fetch is handed back rather
    /// than restarted (ADR-0025). Awaiting the task carries a failure to the grid when
    /// nobody handles <see cref="FetchFailed"/>.
    /// </summary>
    public Task OnRangeNeededAsync(RowRange range)
    {
        // The grid asks for what is on screen, so this is also how the source learns how
        // tall the Viewport is — what a restart should fetch to fill it.
        _pageRows = Math.Max(_pageRows, range.Count);
        _started = true;
        _lastNeeded = range;

        if (_disposed || Covers(range))
            return Task.CompletedTask;

        var wanted = Expand(range);
        // The same range again while it is still in flight: hand back the fetch already
        // running rather than cancelling it and asking for exactly the same thing.
        // Awaiting it is also what carries a failure to the grid.
        if (_inFlight == wanted)
        {
            _inFlightNeeded = range;
            return _current;
        }

        // Both ranges travel together: the widened one is what the server is asked for,
        // and the unwidened one is what the answer has to cover. Judging the answer by
        // the widened start accepts a page that reaches none of the rows the grid needs.
        return Start(wanted, range);
    }

    private bool Covers(RowRange range)
        => range.Start >= WindowStart && range.Start + range.Count <= WindowStart + Window.Count;

    private RowRange Expand(RowRange range)
    {
        var start = Math.Max(0, range.Start - _readAheadRows);
        var end = range.Start + range.Count + _readAheadRows;
        if (TotalCount is > 0 and var total)
            end = Math.Min(end, total);
        return new RowRange(start, Math.Max(1, end - start));
    }

    /// <summary>
    /// A Sort or Filter change invalidates everything: the rows, their order and the
    /// total, which the new query has not counted yet. The Window is dropped rather than
    /// left standing — under a new filter the old rows are simply the wrong ones — and
    /// the first page is fetched from the top, because with nothing on screen the grid
    /// has no range to ask for.
    /// </summary>
    private void Restart()
    {
        // A restart IS the first fetch as far as the cold start is concerned. Left unset,
        // a Consumer that restores a saved sort before the grid binds gets this fetch and
        // then a second identical one from OnColumnsChanged, which cancels the first: a
        // wasted round trip and a loading flash on every page that pre-seeds a query.
        _started = true;
        RowSequenceVersion++;
        StartPinnedEpoch();
        Window = [];
        WindowStart = 0;
        TotalCount = 0;
        RowHeights = null;
        RowPanelHeights = null;
        // A new query's first answer is compared with no order token: the restart has moved the
        // version already.
        _orderToken = null;
        _answered = false;
        _windowAsked = null;
        // Notified whatever the loading flag was doing. The Window, the total and the
        // order's version have all moved, and none of that depends on whether a fetch
        // happened to be in flight — which, while the user is scrolling, it usually is.
        // Left to the loading flip, a filter change lands invisibly: the old rows stay on
        // screen under the new filter, with a selection ADR-0011 says must be dropped.
        var first = new RowRange(0, _pageRows);
        StartDetached(first, first, notify: true);
        Recount();
    }

    private void StartDetached(RowRange wanted, RowRange needed, bool notify = false, bool quiet = false)
        => _ = SurfaceAsync(Start(wanted, needed, notify, quiet));

    /// <param name="wanted">The range the server is asked for.</param>
    /// <param name="needed">The range its answer has to reach.</param>
    /// <param name="notify">Raise <see cref="StateChanged"/> whatever the loading flag does.</param>
    /// <param name="quiet">A read of the Window for data that moved on: it does not raise
    /// <see cref="IsLoading"/> (see <see cref="NotifyChanged()"/>).</param>
    private Task Start(RowRange wanted, RowRange needed, bool notify = false, bool quiet = false)
    {
        // The previous answer can no longer be the truth, so it is cancelled and, if it
        // arrives anyway, discarded by generation below. Cancelling is a courtesy to the
        // server; the generation check is what makes it correct.
        // Cancelled but not disposed here: the superseded fetch still holds this token,
        // and a delegate that registers on it would meet an ObjectDisposedException for a
        // reason it could not see. Each run disposes its own.
        _cancellation?.Cancel();
        var cancellation = new CancellationTokenSource();
        _cancellation = cancellation;
        // Any question asked after the data moved on answers with the newer data, so it carries
        // the change — a scroll or a sort as much as a read of the Window for it (ADR-0067: a
        // user's gesture supersedes a question for newer data, and its own question brings the
        // change). One that supersedes a question that carried it carries it on.
        var carries = _changeWaiting || _changeUnshown || (_inFlightCarries && _inFlight is not null);
        _inFlightCarries = carries;
        _changeUnshown = false;
        // Every notice heard so far is carried by it: what its landing lets go of (D6).
        if (carries)
            _noticesAsked = _notices;
        _inFlight = wanted;
        var generation = ++_generation;
        if (_changeWaiting)
        {
            _changeWaiting = false;
            _gatherer?.Disarm();
        }
        // Only when it actually flips: a second range asked for while the first is still
        // in flight moves nothing the grid paints, and an event for it would repaint
        // every row for nothing (ADR-0023's no-op principle).
        var wasLoading = IsLoading;
        if (!quiet)
            IsLoading = true;
        _inFlightNeeded = needed;
        // Set going before anyone hears of it: a handler that asks for another range meanwhile — a render
        // StateHasChanged completes at once — supersedes this question, and must find its own in flight
        // once it returns, not this one.
        var run = RunAsync(wanted, generation, cancellation, carries);
        _current = run;
        if (notify || (!quiet && !wasLoading))
            StateChanged?.Invoke();
        return run;
    }

    private async Task RunAsync(
        RowRange wanted, int generation, CancellationTokenSource cancellation, bool carries)
    {
        // Those who waited for this answer, told last, once everything here says so. One who asks to be told meanwhile
        // waits for the question it set going.
        List<TaskCompletionSource> reading = [];
        try
        {
            var query = new GridQuery(wanted, Sorts, Filter);
            var restoring = _restoring;
            var step = restoring is null ? null : await restoring.Fetch(query, cancellation.Token).ConfigureAwait(true);
            var page = restoring is null ? await _fetch(query, cancellation.Token).ConfigureAwait(true) : step?.Page;
            // Late and superseded: a newer question has been asked, and this answer is to
            // the old one. Applying it would put rows on screen that nothing asked for —
            // the failure ADR-0001 names when it hands stale-answer discarding to the
            // source.
            if (generation != _generation || _disposed)
                return;
            (reading, _reading) = (_reading, []);
            ArgumentNullException.ThrowIfNull(page);
            Apply(_inFlightNeeded ?? throw new InvalidOperationException("Internal: an answer landed with no rows needed of it."), page, carries,
                restoring is null || step is null ? null : new GridRestored<TRow>(restoring.Direction, [], step.Restored) { WentFrom = step.WentFrom });
            _windowAsked = wanted;
            Landed(carries);
        }
        catch (OperationCanceledException) when (generation != _generation)
        {
            // Our own cancellation, already superseded. Nothing to report.
        }
        catch (Exception ex)
        {
            if (generation != _generation || _disposed)
                return;
            reading.AddRange(_reading);
            _reading = [];
            _inFlight = null;
            _inFlightNeeded = null;
            // A step whose cells could not be read is not shown later, when the user is doing something else.
            _restoring = null;
            IsLoading = false;
            LastError = ex;
            // Set before anyone hears: a handler that scrolls meanwhile asks the question that carries it.
            if (carries)
                _changeUnshown = true;
            StateChanged?.Invoke();
            // A change of data that could not be shown reached the screen as far as gathering is
            // concerned (ADR-0067): the next read waits the interval from here. Nothing retries
            // it on its own (ADR-0025); the next notice or scroll asks again, and carries it.
            Landed(carries);
            if (FetchFailed is { } handler)
            {
                handler(ex);
                return;
            }

            throw;
        }
        finally
        {
            // Each run owns its own token source and disposes it here, once every
            // awaiting continuation is through with it — never at the moment it is
            // superseded, where the fetch it belongs to is still holding the token.
            // Cleared first if it is still the current one, so the next Start does not
            // reach for a source this line has just disposed.
            if (ReferenceEquals(_cancellation, cancellation))
                _cancellation = null;
            cancellation.Dispose();
            foreach (var read in reading)
                read.SetResult();
        }
    }

    /// <param name="asked">The rows the grid needs, which the answer has to reach.</param>
    /// <param name="page">The answer.</param>
    /// <param name="carries">Whether the question was asked after the data moved on.</param>
    /// <param name="restored">What a step put back, where the answer says so.</param>
    private void Apply(RowRange asked, GridPage<TRow> page, bool carries, GridRestored<TRow>? restored)
    {
        // A server free to clamp is not free to answer somewhere else: a page that does
        // not reach the row that was asked for leaves the Viewport on Placeholders, and
        // the grid asks again — for the same range, and gets the same answer. Refused by
        // name rather than spun on. Answering short because the result shrank past the
        // asked-for position is legitimate, and says so by its own total.
        if (page.Start > asked.Start
            || (asked.Start < page.TotalCount && page.Start + page.Rows.Count <= asked.Start))
        {
            throw new InvalidOperationException(
                $"The grid needs {asked.Count} rows at {asked.Start} and the answer is {page.Rows.Count} rows " +
                $"at {page.Start} of {page.TotalCount}, which does not reach it. A source may answer with fewer " +
                "rows than the read-ahead asked for, or with none when the result has shrunk past that " +
                "position, but the rows the grid is about to paint have to be in it (ADR-0025). A server that " +
                "caps its pages below the read-ahead window will trip this.");
        }
        // Under a Row Key the answer is checked before anything of it is taken: a key that repeats,
        // or a null one, is refused by name (ADR-0141), which is what lets the source vouch.
        var keys = _key is null ? null : KeysOf(page);

        // A result that shrank means the positions mean something else — row 900 is a
        // different row, or no row at all — so the selection goes, exactly as it does for
        // a reorder (ADR-0011). Growing is safe: existing positions still name the same
        // rows.
        var moved = TotalCount is int previous && page.TotalCount < previous;
        // Only the server knows whether the order of the whole result moved (ADR-0141): its order
        // token says so when it sends one, and a server that sends none is taken to have moved it
        // with every change. Comparing the Window alone would miss a row cancelled after it.
        if (_answered)
        {
            if ((page.OrderToken is not null || _orderToken is not null)
                && !string.Equals(page.OrderToken, _orderToken, StringComparison.Ordinal))
            {
                moved = true;
            }
            if (carries && page.OrderToken is null)
                moved = true;
        }
        if (moved)
            RowSequenceVersion++;
        if (keys is not null)
            RecordChanges(page, keys, carries, restored?.Cells);
        if (carries)
        {
            LetGoOfNotices();
            _written.Clear();
        }
        if (restored is not null)
        {
            Restored = restored;
            _restoring = null;
        }
        _orderToken = page.OrderToken;
        _answered = true;

        var totalMoved = TotalCount != page.TotalCount;
        // The Pinned Rows held stand while the order, the total and the data stand; otherwise they are read again.
        if (moved || carries || totalMoved)
            StartPinnedEpoch();
        _inFlight = null;
        _inFlightNeeded = null;
        IsLoading = false;
        LastError = null;
        Window = page.Rows;
        WindowStart = page.Start;
        TotalCount = page.TotalCount;
        // The heights held stand while the order and the total do, where a page names none (ADR-0870).
        if (page.RowHeights is not null ? !page.RowHeights.Equals(RowHeights) : moved || totalMoved)
            RowHeights = page.RowHeights;
        if (page.RowPanelHeights is not null ? !page.RowPanelHeights.Equals(RowPanelHeights) : moved || totalMoved)
            RowPanelHeights = page.RowPanelHeights;
        FetchPinned();
        StateChanged?.Invoke();
        // A result that grew or shrank changed what the counts are made of.
        if (totalMoved)
            Recount();
    }

    /// <summary>
    /// The grid holds the result's first <paramref name="leading"/> and last <paramref name="trailing"/> rows at the
    /// Viewport's edges (ADR-0600): the source fetches the ones its Window does not hold, under the Sort and Filter in
    /// force, and hands them in <see cref="PinnedRows"/> wherever the Window stands. They are read again when the
    /// order or the total moves, or the data moved on, and until they land the grid paints Placeholders for them. An
    /// answer whose total is not the Window's is not taken: its rows would stand at positions the Window does not
    /// agree with. Counts below 0 are refused.
    /// </summary>
    /// <param name="leading">How many of the result's first rows the grid holds.</param>
    /// <param name="trailing">How many of the result's last rows the grid holds.</param>
    public void OnPinnedRowsChanged(int leading, int trailing)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(leading);
        ArgumentOutOfRangeException.ThrowIfNegative(trailing);
        if (_pinnedCounts == (leading, trailing))
            return;
        _pinnedCounts = (leading, trailing);
        StartPinnedEpoch();
        if (!_answered)
            return;
        FetchPinned();
        StateChanged?.Invoke();
    }

    /// <summary>The Pinned Rows fetched for the Sort, Filter and data in force that the Window may not hold, each at
    /// its place in the result (ADR-0600).</summary>
    public IReadOnlyList<GridPinnedRow<TRow>> PinnedRows => _pinnedRows;

    private void StartPinnedEpoch()
    {
        _pinnedEpoch++;
        _pinnedAsked.Clear();
        _pinnedRows = [];
    }

    // The ranges of Pinned Rows the Window does not hold and none holds yet, fetched once each in this epoch.
    private void FetchPinned()
    {
        var (leading, trailing) = _pinnedCounts;
        if ((leading == 0 && trailing == 0) || TotalCount is not { } total || total == 0 || _disposed)
            return;
        var first = Math.Min(leading, total);
        var last = Math.Max(first, total - trailing);
        foreach (var range in new[] { new RowRange(0, Math.Max(first, 1)), new RowRange(last, Math.Max(total - last, 1)) })
        {
            var wanted = range.Start == 0 ? first : total - last;
            if (wanted == 0 || _pinnedAsked.Contains(range.Start))
                continue;
            var missing = false;
            for (var at = range.Start; at < range.Start + range.Count && !missing; at++)
                missing = !(at >= WindowStart && at < WindowStart + Window.Count) && !_pinnedRows.Any(each => each.Position == at);
            if (!missing)
                continue;
            _pinnedAsked.Add(range.Start);
            _ = SurfaceAsync(FetchPinnedAsync(range, _pinnedEpoch, total));
        }
    }

    private async Task FetchPinnedAsync(RowRange range, int epoch, int total)
    {
        GridPage<TRow> page;
        try
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            page = await _fetch(new GridQuery(range, Sorts, Filter), CancellationToken.None).ConfigureAwait(true);
            ArgumentNullException.ThrowIfNull(page);
        }
        catch (Exception ex)
        {
            if (epoch != _pinnedEpoch || _disposed)
                return;
            _pinnedAsked.Remove(range.Start);
            LastError = ex;
            StateChanged?.Invoke();
            if (FetchFailed is { } handler)
            {
                handler(ex);
                return;
            }
            throw;
        }
        // Late: the order, the total or the data moved since it was asked, and the rows it holds may stand elsewhere.
        if (epoch != _pinnedEpoch || _disposed || page.TotalCount != total || TotalCount != total)
            return;
        if (page.Start > range.Start || (range.Start < page.TotalCount && page.Start + page.Rows.Count <= range.Start))
        {
            throw new InvalidOperationException(
                $"The grid holds {range.Count} Pinned Rows at {range.Start} and the answer is {page.Rows.Count} rows at {page.Start} " +
                $"of {page.TotalCount}, which does not reach them (ADR-0600, ADR-0025).");
        }
        if (_key is not null)
            KeysOf(page);
        var added = new List<GridPinnedRow<TRow>>();
        for (var i = 0; i < page.Rows.Count; i++)
        {
            var position = page.Start + i;
            if (position >= range.Start && position < range.Start + range.Count)
                added.Add(new GridPinnedRow<TRow>(position, page.Rows[i]));
        }
        _pinnedRows = [.. _pinnedRows.Where(each => !added.Any(other => other.Position == each.Position)), .. added];
        StateChanged?.Invoke();
    }

    /// <summary>A question landed — answered, refused or failed. One that carried a change of data
    /// brought it to the screen, or found it unshowable, and the next read waits
    /// <see cref="GatherInterval"/> from here; a change that arrived meanwhile is asked for then.</summary>
    private void Landed(bool carried)
    {
        if (_gatherer is not { } gatherer || _disposed)
            return;
        if (carried)
            gatherer.Shown();
        if (_changeWaiting && _inFlight is null && gatherer.ShouldAskNow())
            AskForChange();
    }

    /// <summary>Each row's Row Key, in order, refused by name when one repeats or is null.</summary>
    private object[] KeysOf(GridPage<TRow> page)
    {
        var keys = new object[page.Rows.Count];
        var seen = new Dictionary<object, int>(keys.Length);
        for (var i = 0; i < keys.Length; i++)
        {
            var key = _key!(page.Rows[i]) ?? throw new InvalidOperationException(
                $"Row {page.Start + i} of the answer has a null Row Key. A Row Key names a row, and no row is named by " +
                "nothing (ADR-0140/0141).");
            if (!seen.TryAdd(key, i))
            {
                throw new InvalidOperationException(
                    $"Rows {page.Start + seen[key]} and {page.Start + i} of the answer both have the Row Key '{key}'. Two " +
                    "rows under one key would be painted as one, so the answer is refused (ADR-0140/0141).");
            }
            keys[i] = key;
        }
        return keys;
    }

    /// <summary>
    /// The Change Highlight of one answer (ADR-0141/0067): its rows paired by key with the Window
    /// it replaces, and the cells whose painted text differs marked; on an answer that carries a
    /// change of data, a row not painted before marked whole where it cannot have slid into view
    /// (see <see cref="CellChangedAt"/>). The rows the user wrote, and the ones a step put
    /// <paramref name="restored"/> cells back in, are nobody else's change, and are not marked.
    /// </summary>
    private void RecordChanges(GridPage<TRow> page, object[] keys, bool carries, GridRestoredCells? restored)
    {
        if (_changeTimes is not { Wanted: true } times || Window.Count == 0)
            return;
        var painted = new Dictionary<object, TRow>(Window.Count);
        foreach (var row in Window)
        {
            if (row is not null && _key!(row) is { } key)
                painted.TryAdd(key, row);
        }
        var pairs = new List<(object Key, TRow Old, TRow New)>();
        var appeared = new List<object>();
        var own = carries ? new HashSet<object>(_written) : [];
        foreach (var put in restored?.Runs ?? [])
        {
            for (var at = Math.Max(put.Start - page.Start, 0); at < Math.Min(put.Start - page.Start + put.Count, keys.Length); at++)
                own.Add(keys[at]);
        }
        // Whether the Window painted before reached an end of the result: nothing could slide in
        // past that end, so a row there was not painted because it was not there.
        var reachedTop = WindowStart == 0 && page.Start == 0;
        var reachedBottom = WindowStart + Window.Count == TotalCount && page.Start + page.Rows.Count == page.TotalCount;
        // What a row not painted before is taken to be (D6). Named as added by a notice heard before
        // this answer landed: it appeared, wherever it stands. Otherwise it is guessed at only when a
        // notice heard since the last carrying answer named nothing — the Consumer did not say what was
        // added; when every such notice named its keys, a key none named came into view by moving.
        var named = carries ? _named : null;
        var guess = carries && _lastNameless > _noticesShown;
        var run = -1;
        for (var i = 0; i <= keys.Length; i++)
        {
            if (i < keys.Length && !painted.ContainsKey(keys[i]))
            {
                if (named is not null && named.ContainsKey(keys[i]))
                    appeared.Add(keys[i]);
                if (run < 0)
                    run = i;
                continue;
            }
            if (i < keys.Length)
            {
                // A row painted before is compared, named as added or not: the screen showed it before
                // and after, as GridSource.From compares a key removed and added again within one
                // gathering, so both bundled sources mark the same (ADR-0141). A judgement of D6's build.
                var old = painted[keys[i]];
                if (!ReferenceEquals(old, page.Rows[i]) && !own.Contains(keys[i]))
                    pairs.Add((keys[i], old, page.Rows[i]));
            }
            if (run >= 0)
            {
                // A run of rows not painted before, from run to i - 1, and whether rows painted before
                // stand on both sides of it, or an end of the result both Windows reached. Its named
                // rows are marked already.
                var above = run > 0 || reachedTop;
                var below = i < keys.Length || reachedBottom;
                if (guess && above && below)
                {
                    for (var j = run; j < i; j++)
                    {
                        if (named is null || !named.ContainsKey(keys[j]))
                            appeared.Add(keys[j]);
                    }
                }
                run = -1;
            }
        }
        appeared.RemoveAll(own.Contains);
        times.Record(_columns, pairs, appeared, []);
    }

    /// <summary>A carrying answer landed: the notices its question was asked after are shown, and
    /// the names they gave are let go. Names heard while it was out stay for the next read, which
    /// shows them if this answer did not (D6).</summary>
    private void LetGoOfNotices()
    {
        _noticesShown = Math.Max(_noticesShown, _noticesAsked);
        if (_named is null)
            return;
        List<object>? shown = null;
        foreach (var (key, heard) in _named)
        {
            if (heard <= _noticesShown)
                (shown ??= []).Add(key);
        }
        if (shown is null)
            return;
        if (shown.Count == _named.Count)
        {
            _named = null;
            return;
        }
        foreach (var key in shown)
            _named.Remove(key);
    }

    /// <summary>
    /// Watches a fetch nobody awaited — the cold start and a restart are the source's
    /// own. A failure there still has to reach the host rather than sit in an unobserved
    /// task, so with no <see cref="FetchFailed"/> subscriber it is rethrown on the
    /// context this source was created on. <see cref="LastError"/> holds it either way.
    /// </summary>
    private async Task SurfaceAsync(Task fetch)
    {
        if (_context is null)
        {
            // Nowhere to rethrow to — a source built in a DI service or a static
            // initialiser has no dispatcher. Left faulted rather than swallowed, so
            // .NET's unobserved-exception path can still report it; LastError holds it
            // either way. ADR-0025 says such a source must subscribe to FetchFailed.
            await fetch.ConfigureAwait(false);
            return;
        }

        try
        {
            await fetch.ConfigureAwait(true);
        }
        catch (Exception ex)
        {
            _context.Post(static state => ExceptionDispatchInfo.Capture((Exception)state!).Throw(), ex);
        }
    }

    /// <summary>
    /// Rows for a copy beyond the Window (ADR-0005): a one-off fetch under the Sort and
    /// Filter in force, bypassing the Window, the coalescing and the generations — this
    /// answer is handed straight to the copy and stored nowhere, so it cannot go stale
    /// in the way a painted Window can.
    /// </summary>
    public async Task<IReadOnlyList<TRow>> GetRowsAsync(RowRange range, CancellationToken cancellationToken)
        => (await FetchRangeAsync(range, cancellationToken).ConfigureAwait(true)).Rows;

    /// <summary>
    /// The rows of one range, trimmed to it, with the total the answer reported — which is
    /// what tells a result that shrank under the range (its positions now name other rows)
    /// from a server that answered short (ADR-0025).
    /// </summary>
    internal async Task<(IReadOnlyList<TRow> Rows, int TotalCount)> FetchRangeAsync(
        RowRange range, CancellationToken cancellationToken)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        var page = await _fetch(new GridQuery(range, Sorts, Filter), cancellationToken).ConfigureAwait(true);
        ArgumentNullException.ThrowIfNull(page);
        // Trimmed to the asked range: a server free to widen its page is not free to
        // make the caller guess which of its rows were the ones asked for.
        var skip = range.Start - page.Start;
        if (skip < 0 || skip > page.Rows.Count)
            return ([], page.TotalCount);
        var count = Math.Min(range.Count, page.Rows.Count - skip);
        var rows = new TRow[count];
        for (var i = 0; i < count; i++)
            rows[i] = page.Rows[skip + i];
        return (rows, page.TotalCount);
    }

    /// <summary>
    /// The value list, answered by the Consumer's own delegate — a server DISTINCT
    /// with the other columns' conditions applied (ADR-0009). Handed the Filter with
    /// this column's own spec already removed. Without a delegate the honest answer
    /// is TooMany: the panel degrades to condition mode rather than enumerating a
    /// result the source cannot see.
    /// </summary>
    public Task<Chrome.DistinctValues> GetDistinctValuesAsync(string column, CancellationToken cancellationToken)
    {
        ArgumentException.ThrowIfNullOrEmpty(column);
        ObjectDisposedException.ThrowIf(_disposed, this);
        if (_distinctValues is null)
            return Task.FromResult(Chrome.DistinctValues.TooMany);

        return _distinctValues(column, GridFilters.Without(Filter, column), cancellationToken);
    }

    /// <summary>Whether a <c>find</c> delegate was given (ADR-0055).</summary>
    public bool CanFind => _find is not null;

    /// <summary>
    /// A Find step, answered by the <c>find</c> delegate against the Filter and Sorts in force
    /// (ADR-0055). The position it answers is in that order; the grid discards it if the order
    /// has moved since the request was read.
    /// </summary>
    public Task<Finding.GridFindResult> FindAsync(Finding.GridFindRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        ObjectDisposedException.ThrowIf(_disposed, this);
        if (_find is null)
            throw new NotSupportedException("This source was given no find delegate: CanFind is false (ADR-0055).");
        return _find(request, Filter, Sorts, cancellationToken);
    }

    /// <summary>Whether a <c>findAll</c> delegate was given (ADR-0470).</summary>
    public bool CanFindAll => _findAll is not null;

    /// <summary>
    /// A page of a Find All, answered by the <c>findAll</c> delegate against the Filter and Sorts in force (ADR-0470),
    /// with the exact count. The positions it answers are in that order; the grid drops the list if the order has moved
    /// since the request was read.
    /// </summary>
    public Task<Finding.GridFindAllPage> FindAllAsync(Finding.GridFindAllRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        ObjectDisposedException.ThrowIf(_disposed, this);
        if (_findAll is null)
            throw new NotSupportedException("This source was given no findAll delegate: CanFindAll is false (ADR-0470).");
        return _findAll(request, Filter, Sorts, cancellationToken);
    }

    /// <summary>Whether a <c>summarize</c> delegate was given (ADR-0130).</summary>
    public bool CanSummarize => _summarize is not null;

    /// <summary>
    /// A Selection Summary, answered by the <c>summarize</c> delegate against the Filter and Sorts in
    /// force (ADR-0130). It must answer as <see cref="Summarizing.GridSummary.Of{TRow}"/> would over
    /// that result, or decline; the grid shows nothing of an answer read under another order.
    /// </summary>
    public Task<Summarizing.GridSummaryResult> SummarizeAsync(Summarizing.GridSummaryRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        ObjectDisposedException.ThrowIf(_disposed, this);
        if (_summarize is null)
            throw new NotSupportedException("This source was given no summarize delegate: CanSummarize is false (ADR-0130).");
        return _summarize(request, Filter, Sorts, cancellationToken);
    }

    /// <summary>
    /// Stops fetching and lets go of what is in flight. The grid does not own its Source
    /// — the Consumer built it, so the Consumer disposes it (ADR-0025). Left undisposed,
    /// a fetch outstanding at teardown goes on running and goes on raising
    /// <see cref="StateChanged"/> at whoever is still listening.
    /// </summary>
    public void Dispose()
    {
        if (_disposed)
            return;
        _disposed = true;
        _cancellation?.Cancel();
        // A read waiting for the interval's end is not asked for.
        _gatherer?.Disarm();
        // No answer reaches anyone now, so nothing is waited for: a step of the history would otherwise never end.
        _restoring = null;
        var reading = _reading;
        _reading = [];
        foreach (var read in reading)
            read.SetResult();
    }
}
