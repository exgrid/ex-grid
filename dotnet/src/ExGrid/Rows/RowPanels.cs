namespace ExGrid.Rows;

/// <summary>
/// Which Row Panels of an in-memory source are open (ADR-0876), reached through
/// <see cref="InMemoryGridSource{TRow}.RowPanels"/>. What is open is held by Row Key, so it outlives a Sort, a Filter and a row's
/// next version. Called where the grid's own calls arrive, on the context the source was built on.
/// </summary>
/// <typeparam name="TRow">The row type.</typeparam>
public sealed class RowPanels<TRow>
{
    private readonly Func<TRow, object>? _rowKey;
    private readonly Func<object, bool> _holds;
    private readonly Func<IReadOnlyList<TRow>> _rows;
    private readonly Func<IReadOnlyList<TRow>> _window;
    private readonly Action _changed;
    private HashSet<object> _open = [];

    // The heights last answered, and what they were answered for: null while they are owed.
    private RowHeights? _heights;
    private IReadOnlyList<TRow>? _heightsOf;

    /// <param name="rowKey">The source's Row Key, or null for a source given none, which opens no panel.</param>
    /// <param name="holds">Whether the source holds a row of its own under a key.</param>
    /// <param name="rows">Every row of the source, whatever the Filter.</param>
    /// <param name="window">The source's Window as it stands.</param>
    /// <param name="changed">Raises the source's change.</param>
    internal RowPanels(
        Func<TRow, object>? rowKey, Func<object, bool> holds, Func<IReadOnlyList<TRow>> rows, Func<IReadOnlyList<TRow>> window, Action changed)
    {
        _rowKey = rowKey;
        _holds = holds;
        _rows = rows;
        _window = window;
        _changed = changed;
        IsOpen = OpenOf;
    }

    /// <summary>What <see cref="InMemoryGridSource{TRow}.RowPanelHeightOf"/> is set to.</summary>
    internal Func<TRow, double?>? HeightOf { get; private set; }

    /// <summary>Whether the panel under a row is open, and null for a row that has none, a group, a subtotal or a trailing row
    /// among them. One delegate for the source's life, to hand to the grid as its <c>RowOpen</c>.</summary>
    public Func<TRow, bool?> IsOpen { get; }

    /// <summary>Opens or closes the panel under a row; one already so changes nothing. The row at the grid's top edge stays
    /// where it is, and so does the Selection. A row that has no panel is refused by name.</summary>
    public void SetOpen(TRow row, bool open)
    {
        ArgumentNullException.ThrowIfNull(row);
        var key = Key(nameof(SetOpen))(row);
        if (OpenOf(row) is not { } was)
        {
            throw new ArgumentException($"The row under the Row Key {key} has no panel to open: it is none of this source's rows, or RowPanelHeightOf answers "
                + "null for it (ADR-0876).", nameof(row));
        }
        if (was == open)
            return;
        var keys = new HashSet<object>(_open);
        if (open)
            keys.Add(key);
        else
            keys.Remove(key);
        Show(keys);
    }

    /// <summary>Opens the panel under every row of the source that has one, those the Filter leaves out among them.</summary>
    public void OpenAll()
    {
        var keyOf = Key(nameof(OpenAll));
        var keys = new HashSet<object>(_open);
        foreach (var row in _rows())
        {
            if (HeightOf?.Invoke(row) is not null)
                keys.Add(keyOf(row));
        }
        Show(keys);
    }

    /// <summary>Closes them all.</summary>
    public void CloseAll() => Show([]);

    /// <summary>The Row Keys whose panels are open, for a page that keeps them: those of rows filtered out or gone among
    /// them.</summary>
    public IReadOnlyCollection<object> OpenKeys => [.. _open];

    /// <summary>Opens the panels under these Row Keys and closes every other. A key the source holds no row under yet is
    /// kept.</summary>
    public void SetOpenKeys(IEnumerable<object> keys)
    {
        ArgumentNullException.ThrowIfNull(keys);
        _ = Key(nameof(SetOpenKeys));
        Show([.. keys]);
    }

    /// <summary>Asks <see cref="InMemoryGridSource{TRow}.RowPanelHeightOf"/> again for every panel open: call it when a height kept
    /// beside the rows changed.</summary>
    public void HeightsChanged() => Show(_open);

    /// <summary>Takes another answer of how tall each panel is.</summary>
    internal void Take(Func<TRow, double?>? heightOf)
    {
        if (heightOf is not null)
            _ = Key(nameof(InMemoryGridSource<TRow>.RowPanelHeightOf));
        var before = HeightOf;
        HeightOf = heightOf;
        try
        {
            Show(_open);
        }
        catch
        {
            HeightOf = before;
            throw;
        }
    }

    /// <summary>The heights of the panels open under a Window's rows, or null while there are none.</summary>
    internal RowHeights? Over(IReadOnlyList<TRow> window)
    {
        if (ReferenceEquals(_heightsOf, window))
            return _heights;
        var heights = Read(window);
        _heightsOf = window;
        return _heights = heights is not null && heights.Equals(_heights) ? _heights : heights;
    }

    private RowHeights? Read(IReadOnlyList<TRow> window)
    {
        if (_rowKey is null || HeightOf is null || _open.Count == 0)
            return null;
        var runs = new List<RowHeightRun>();
        // Few are open as a rule, so the walk ends at the last of them.
        var left = _open.Count;
        for (var position = 0; position < window.Count && left > 0; position++)
        {
            var row = window[position];
            var key = _rowKey(row);
            if (!_open.Contains(key) || !_holds(key))
                continue;
            left--;
            if (HeightOf(row) is { } heightPx)
                runs.Add(new RowHeightRun(position, heightPx));
        }
        return runs.Count == 0 ? null : RowHeights.Of(runs);
    }

    private bool? OpenOf(TRow row)
    {
        if (_rowKey is null || HeightOf is null || row is null)
            return null;
        var key = _rowKey(row);
        return _holds(key) && HeightOf(row) is not null ? _open.Contains(key) : null;
    }

    // What was open stands where the Consumer's function throws, or a height it answers is refused.
    private void Show(HashSet<object> keys)
    {
        var before = Over(_window());
        var (open, heightsOf) = (_open, _heightsOf);
        _open = keys;
        _heightsOf = null;
        RowHeights? now;
        try
        {
            now = Over(_window());
        }
        catch
        {
            (_open, _heightsOf) = (open, heightsOf);
            throw;
        }
        if (!ReferenceEquals(before, now))
            _changed();
    }

    private Func<TRow, object> Key(string member) => _rowKey ?? throw new InvalidOperationException(
        $"{member} needs a Row Key, and this source was given none: what is open is kept by it, and without one a row's next version is another row, "
        + "whose panel is closed. GridSource.From(rows, rowKey) takes one (ADR-0876, ADR-0140).");
}
