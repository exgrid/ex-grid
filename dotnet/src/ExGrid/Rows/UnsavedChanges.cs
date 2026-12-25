using System.Runtime.CompilerServices;
using ExGrid.Cells;
using ExGrid.Columns;

namespace ExGrid.Rows;

/// <summary>A row the user has changed since it was last saved (ADR-0858).</summary>
/// <param name="Before">The row as the server is known to hold it: as it was loaded, saved, or last changed by live data.</param>
/// <param name="After">The row as the user has it.</param>
/// <param name="Overtaken">Whether live data has changed the row since the user first did, so <paramref name="Before"/> is
/// not what the user started from.</param>
public sealed record UnsavedRow<TRow>(TRow Before, TRow After, bool Overtaken);

/// <summary>What the user has changed and not saved (ADR-0858): one instance until any of it moves.</summary>
public sealed class UnsavedRows<TRow>
{
    internal UnsavedRows(IReadOnlyList<TRow> added, IReadOnlyList<UnsavedRow<TRow>> changed, IReadOnlyList<TRow> deleted, IReadOnlyList<TRow> lost)
    {
        Added = added;
        Changed = changed;
        Deleted = deleted;
        Lost = lost;
    }

    /// <summary>The rows the user added, as they stand.</summary>
    public IReadOnlyList<TRow> Added { get; }

    /// <summary>The rows the user changed.</summary>
    public IReadOnlyList<UnsavedRow<TRow>> Changed { get; }

    /// <summary>The rows the user deleted, as the server is known to hold them.</summary>
    public IReadOnlyList<TRow> Deleted { get; }

    /// <summary>The rows the user had changed that live data has since taken out, as the user had them: there is nothing
    /// left to save them to. They are told until the next <see cref="UnsavedChanges{TRow}.Saved"/> or
    /// <see cref="UnsavedChanges{TRow}.Discard"/>.</summary>
    public IReadOnlyList<TRow> Lost { get; }

    /// <summary>How many rows were added, changed and deleted.</summary>
    public int Count => Added.Count + Changed.Count + Deleted.Count;
}

/// <summary>
/// What the user has changed in a <see cref="GridSource.From{TRow}(IReadOnlyList{TRow}, Func{TRow, object}, TimeProvider?)"/>
/// source and the server has not been told yet (ADR-0858): every row they have added, changed or deleted since it was last
/// saved, whichever gesture did it. <see cref="InMemoryGridSource{TRow}.TrackUnsaved"/> makes it. Read <see cref="Current"/>
/// to save them together, hand it back to <see cref="Saved"/> once the server has them, and hand the grid
/// <see cref="CellState"/> to mark them. Two versions of a row are the same when they are equal, so a record typed back to
/// what it was is not unsaved.
/// </summary>
public sealed class UnsavedChanges<TRow>
{
    private readonly InMemoryGridSource<TRow> _source;
    private readonly object _gate;
    private readonly Func<TRow, TRow, TRow, TRow>? _rebase;
    private readonly Dictionary<object, Entry> _entries = [];
    // Each version of the user's and the server's beside it, by the instance the grid paints, so a row painted before a
    // live change is published is judged against the version it was made from.
    private readonly ConditionalWeakTable<object, Painted> _bases = [];
    private IReadOnlyList<TRow> _lost = [];
    private UnsavedRows<TRow>? _current;
    private UnsavedRows<TRow> _told;
    private long _next;

    internal UnsavedChanges(InMemoryGridSource<TRow> source, object gate, Func<TRow, TRow, TRow, TRow>? rebase)
    {
        _source = source;
        _gate = gate;
        _rebase = rebase;
        CellState = StateOver(_bases);
        _told = Read();
    }

    /// <summary>What is unsaved now: the same instance until it moves.</summary>
    public UnsavedRows<TRow> Current
    {
        get
        {
            lock (_gate)
                return Read();
        }
    }

    /// <summary>Raised after every change of <see cref="Current"/> and of <see cref="CellState"/>, on the thread the source
    /// raises <see cref="InMemoryGridSource{TRow}.StateChanged"/> on. A page that shows a count or a Save button renders
    /// again on it.</summary>
    public event Action? Changed;

    /// <summary>Marks the cells that hold a value of the user's the server has not been told of as
    /// <see cref="Cells.CellState.Modified"/>, for the grid's <c>CellState</c>: every cell of a row the user added, and in a
    /// row they changed the cells whose value is another. It is another delegate once a save has moved what the marks are
    /// made against, so the grid paints them again.</summary>
    public CellStateOf<TRow> CellState { get; private set; }

    /// <summary>Says the server holds these: what <see cref="Current"/> answered as the save began. What the user has
    /// changed since stays unsaved, against the versions saved now.</summary>
    /// <param name="taken">What was saved.</param>
    public void Saved(UnsavedRows<TRow> taken)
    {
        ArgumentNullException.ThrowIfNull(taken);
        lock (_gate)
        {
            foreach (var row in taken.Added)
                SavedAs(row, false, default!);
            foreach (var (before, after, _) in taken.Changed)
                SavedAs(after, true, before);
            foreach (var row in taken.Deleted)
            {
                var key = _source.KeyOfRow(row);
                if (!_entries.TryGetValue(key, out var entry))
                    continue;
                // Added again under its key since: the server has none now.
                if (entry.HasMine)
                    Keep(key, entry with { HasBase = false, Base = default! });
                else
                    _entries.Remove(key);
            }
            _lost = [.. _lost.Where(row => !taken.Lost.Any(told => ReferenceEquals(told, row)))];
            _current = null;
            CellState = StateOver(_bases);
        }
        Tell();
    }

    /// <summary>Puts every row back as the server is known to hold it, as one change: the rows added go, those deleted come
    /// back where they stood, and those changed are as they were.</summary>
    public void Discard()
    {
        _source.PutBack(() =>
        {
            var entries = InOrder().ToList();
            return new PutBackPlan(
                [.. entries.Where(e => e.Value.HasBase && e.Value.HasMine).Select(e => (e.Key, e.Value.Base))],
                [.. entries.Where(e => !e.Value.HasBase && e.Value.HasMine).Select(e => e.Key)],
                [.. entries.Where(e => e.Value.HasBase && !e.Value.HasMine).Select(e => (e.Key, e.Value.Base, e.Value.After)).Reverse()]);
        }, () =>
        {
            _entries.Clear();
            _lost = [];
            _current = null;
        });
        Tell();
    }

    // ---- What the source tells it, all under the source's lock. ----------------

    /// <summary>The rows as they were before the user's changes: the last deleted first.</summary>
    internal sealed record PutBackPlan(
        List<(object Key, TRow Row)> Changed, List<object> Removed, List<(object Key, TRow Row, object? After)> Restored);

    /// <summary>The user replaced a row.</summary>
    internal void Edited(object key, TRow before, TRow after)
    {
        Hold(key, _entries.TryGetValue(key, out var entry)
            ? entry with { HasMine = true, Mine = after }
            : new Entry(_next++, true, before, true, after, null, false));
    }

    /// <summary>The user added a row.</summary>
    internal void Inserted(object key, TRow row)
    {
        Hold(key, _entries.TryGetValue(key, out var entry)
            ? entry with { HasMine = true, Mine = row, After = null }
            : new Entry(_next++, false, default!, true, row, null, false));
    }

    /// <summary>Whether a row is here only because the user added it: no place to remember another row's by.</summary>
    internal bool IsAdded(object key) => _entries.TryGetValue(key, out var entry) && !entry.HasBase;

    /// <summary>The user deleted a row, which stood after the one under <paramref name="after"/>. A row the server was never
    /// told of is kept as neither: a save under way may be telling it.</summary>
    internal void Deleted(object key, TRow row, object? after)
    {
        _entries[key] = _entries.TryGetValue(key, out var entry)
            ? entry with { At = _next++, HasMine = false, Mine = default!, After = after, Start = entry.Base }
            : new Entry(_next++, true, row, false, default!, after, false) { Start = row };
        _current = null;
    }

    /// <summary>How often live data has changed a row the user had deleted: what a step planned over one is judged by as it is
    /// written.</summary>
    internal long DeletedMoved { get; private set; }

    /// <summary>What live data has made of a row since the user deleted it: the server's version then, and its newest; null
    /// where there is nothing newer.</summary>
    internal (TRow Start, TRow Newest)? NewerThanDeleted(object key)
        => _entries.TryGetValue(key, out var entry) && entry is { HasBase: true, HasMine: false, Start: not null } && !ReferenceEquals(entry.Start, entry.Base)
            ? (entry.Start, entry.Base)
            : null;

    /// <summary>A row deleted in a step, as undoing the step brings it back: the server's newest version with what was the
    /// user's own in it on top (ADR-0790 section 6). It asks the Consumer's function, so not under the source's lock.</summary>
    internal TRow BroughtBack(TRow row, (TRow Start, TRow Newest) newer)
        => Same(row, newer.Start) ? newer.Newest : Merged(row, newer.Start, newer.Newest);

    /// <summary>What a Change Batch does to the rows here, where the user has changed some of those it names, and what to
    /// keep once it has been taken.</summary>
    internal (GridChangeBatch<TRow> Taken, Action Commit) RebasedBatch(GridChangeBatch<TRow> batch)
    {
        if (_entries.Count == 0)
            return (batch, static () => { });
        var commits = new List<Action>();
        var added = new List<TRow>();
        var changed = new List<TRow>();
        foreach (var row in batch.Added)
        {
            // A row the source shows under a key the server is adding is the user's own, saved and come back.
            if (!_entries.TryGetValue(_source.KeyOfRow(row), out var entry) || (entry.HasBase && entry.HasMine))
                added.Add(row);
            else if (Rebased(row, entry, commits) is (true, var merged) && !ReferenceEquals(merged, entry.Mine))
                changed.Add(merged);
        }
        foreach (var row in batch.Changed)
        {
            if (!_entries.TryGetValue(_source.KeyOfRow(row), out var entry))
                changed.Add(row);
            else if (Rebased(row, entry, commits) is (true, var merged) && !ReferenceEquals(merged, entry.Mine))
                changed.Add(merged);
        }
        var removed = new List<object>();
        foreach (var key in batch.RemovedKeys)
        {
            if (!_entries.TryGetValue(key, out var entry))
            {
                removed.Add(key);
                continue;
            }
            commits.Add(() => Lose(key, entry));
            if (entry.HasMine)
                removed.Add(key);
        }
        return (new GridChangeBatch<TRow>(added, changed, removed), () => Commit(commits));
    }

    /// <summary>What a whole new list does: the server's rows, with the user's changes on top. <paramref name="held"/> is
    /// the order here now.</summary>
    internal (IReadOnlyList<TRow> Taken, Action Commit) RebasedList(IReadOnlyList<TRow> rows, IReadOnlyList<object> held)
    {
        if (_entries.Count == 0)
            return (rows, static () => { });
        var commits = new List<Action>();
        var listed = new HashSet<object>();
        var taken = new List<TRow>(rows.Count);
        foreach (var row in rows)
        {
            var key = _source.KeyOfRow(row);
            listed.Add(key);
            if (!_entries.TryGetValue(key, out var entry))
                taken.Add(row);
            else if (entry.HasBase && ReferenceEquals(entry.Base, row))
            {
                if (entry.HasMine)
                    taken.Add(entry.Mine);
            }
            else if (Rebased(row, entry, commits) is (true, var merged))
                taken.Add(merged);
        }
        var own = new Dictionary<object, TRow>();
        foreach (var (key, entry) in InOrder())
        {
            if (listed.Contains(key))
                continue;
            // Not in the server's list because it was never told of it: it stays, where it stood.
            if (!entry.HasBase && entry.HasMine)
                own.Add(key, entry.Mine);
            else
                commits.Add(() => Lose(key, entry));
        }
        return (own.Count == 0 ? taken : WithOwn(taken, own, held), () => Commit(commits));
    }

    /// <summary>Outside the lock: tells the listeners, where anything moved since they were last told.</summary>
    internal void Tell()
    {
        lock (_gate)
        {
            var now = Read();
            if (ReferenceEquals(now, _told))
                return;
            _told = now;
        }
        Changed?.Invoke();
    }

    /// <summary>Whether <see cref="Tell"/> has something to tell.</summary>
    internal bool Owes => !ReferenceEquals(Read(), _told);

    private UnsavedRows<TRow> Read()
    {
        if (_current is not null)
            return _current;
        var added = new List<TRow>();
        var changed = new List<UnsavedRow<TRow>>();
        var deleted = new List<TRow>();
        foreach (var (_, entry) in InOrder())
        {
            if (!entry.HasMine)
            {
                if (entry.HasBase)
                    deleted.Add(entry.Base);
            }
            else if (!entry.HasBase)
                added.Add(entry.Mine);
            else if (!Same(entry.Base, entry.Mine))
                changed.Add(new UnsavedRow<TRow>(entry.Base, entry.Mine, entry.Overtaken));
        }
        return _current = new UnsavedRows<TRow>(added.AsReadOnly(), changed.AsReadOnly(), deleted.AsReadOnly(), _lost);
    }

    private IEnumerable<KeyValuePair<object, Entry>> InOrder() => _entries.OrderBy(static e => e.Value.At);

    private void SavedAs(TRow row, bool hadBase, TRow before)
    {
        var key = _source.KeyOfRow(row);
        // Live data that brought the saved row back has said so already.
        if (!_entries.TryGetValue(key, out var entry))
            return;
        // Live data may have moved the row while the save was under way: what was saved then stands on top of it.
        var at = !entry.HasBase || (hadBase && ReferenceEquals(entry.Base, before)) ? row
            : hadBase ? Merged(row, before, entry.Base) : entry.Base;
        Keep(key, entry with { HasBase = true, Base = at });
    }

    // The server's newest version of a row the user has changed, as this source should hold it: none for a row the user has
    // deleted, whose deletion now is of the newest version.
    private (bool Held, TRow Row) Rebased(TRow theirs, Entry entry, List<Action> commits)
    {
        var key = _source.KeyOfRow(theirs);
        if (!entry.HasMine)
        {
            commits.Add(() =>
            {
                _entries[key] = entry with { HasBase = true, Base = theirs, Overtaken = true };
                DeletedMoved++;
            });
            return (false, default!);
        }
        // A row the server had not been told of has no version the two were made from: the user's stands, against the server's.
        var merged = entry.HasBase ? Merged(entry.Mine, entry.Base, theirs) : entry.Mine;
        var row = Same(merged, theirs) ? theirs : merged;
        commits.Add(() =>
        {
            Keep(key, entry with
            {
                HasBase = true, Base = theirs, Mine = row, After = null,
                Overtaken = entry.Overtaken || (entry.HasBase && !Same(entry.Base, theirs)),
            });
            if (ReferenceEquals(row, entry.Mine))
                CellState = StateOver(_bases);
        });
        return (true, row);
    }

    // One row of the two, asked of the Consumer's function only where both have moved from the version they share.
    private TRow Merged(TRow mine, TRow start, TRow theirs)
    {
        if (Same(mine, theirs))
            return theirs;
        if (Same(start, theirs))
            return mine;
        return _rebase is null
            ? throw new InvalidOperationException(
                $"Live data changed the row under the Row Key '{_source.KeyOfRow(theirs)}', which the user has unsaved changes in, and " +
                "nothing says how to put the two together. Give TrackUnsaved a function that makes one row of them (ADR-0858).")
            : _rebase(mine, start, theirs);
    }

    private void Commit(List<Action> commits)
    {
        foreach (var commit in commits)
            commit();
        if (commits.Count > 0)
            _current = null;
    }

    // Live data took the row out: nothing is left to save the user's version to, and it is told rather than dropped.
    private void Lose(object key, Entry entry)
    {
        _entries.Remove(key);
        if (entry.HasMine)
            _lost = [.. _lost, entry.Mine];
    }

    // The user's own rows back in a list of the server's, each after the nearest row it stood after that is still there.
    private List<TRow> WithOwn(List<TRow> taken, Dictionary<object, TRow> own, IReadOnlyList<object> held)
    {
        var keys = taken.ConvertAll(_source.KeyOfRow);
        var present = keys.ToHashSet();
        var first = new List<TRow>();
        var following = new Dictionary<object, List<TRow>>();
        object? last = null;
        foreach (var key in held)
        {
            if (own.TryGetValue(key, out var row))
            {
                if (last is null)
                    first.Add(row);
                else if (following.TryGetValue(last, out var after))
                    after.Add(row);
                else
                    following.Add(last, [row]);
            }
            else if (present.Contains(key))
                last = key;
        }
        var all = new List<TRow>(first);
        for (var i = 0; i < taken.Count; i++)
        {
            all.Add(taken[i]);
            if (following.TryGetValue(keys[i], out var after))
                all.AddRange(after);
        }
        return all;
    }

    // Keeps a row's two versions, or lets it go where the server holds the user's.
    private void Keep(object key, Entry entry)
    {
        Hold(key, entry);
        if (entry.HasBase && entry.HasMine && Same(entry.Base, entry.Mine))
            _entries.Remove(key);
    }

    // Keeps a row's two versions, one the user has typed back to what it was as well: a save under way may be telling the
    // server of the version between.
    private void Hold(object key, Entry entry)
    {
        _entries[key] = entry;
        if (entry.HasMine)
            _bases.AddOrUpdate(entry.Mine!, new Painted(entry.HasBase, entry.Base));
        _current = null;
    }

    private static bool Same(TRow a, TRow b) => EqualityComparer<TRow>.Default.Equals(a, b);

    // Another delegate over the same marks each time, since what a row painted already is judged against has moved.
    private CellStateOf<TRow> StateOver(ConditionalWeakTable<object, Painted> bases) => (row, column) =>
    {
        // A tree's parent is shown with other figures than the row held, which is the one the user changed (ADR-0861).
        var own = _source.OwnOf(row);
        return !bases.TryGetValue(own!, out var painted) ? Cells.CellState.Normal
            : !painted.HasBase ? Cells.CellState.Modified
            : Equals(column.Value(painted.Base), column.Value(own)) ? Cells.CellState.Normal : Cells.CellState.Modified;
    };

    /// <summary>A row's two versions: no base for a row the server has not been told of, none of the user's for one deleted,
    /// which remembers the key of the row that stood before it. <paramref name="At"/> says the order they came in.</summary>
    private sealed record Entry(long At, bool HasBase, TRow Base, bool HasMine, TRow Mine, object? After, bool Overtaken)
    {
        /// <summary>For a deleted row, the server's version when the user deleted it.</summary>
        public TRow Start { get; init; } = default!;
    }

    private sealed record Painted(bool HasBase, TRow Base);
}
