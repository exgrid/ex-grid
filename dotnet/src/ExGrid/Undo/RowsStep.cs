using System.Runtime.InteropServices;
using ExGrid.Finding;

namespace ExGrid.Undo;

/// <summary>Neighbouring rows added or deleted together, with what stood on either side, by which they go back: a Row Key,
/// or without one the row itself, and null for the edge of the source's order.</summary>
internal sealed record RowRun<TRow>(List<TRow> Rows, object? After, object? Before);

/// <summary>One write of a step's to a source's rows (ADR-0790 section 5).</summary>
internal abstract record RowsWrite<TRow>
{
    private RowsWrite()
    {
    }

    /// <summary>Rows replaced.</summary>
    internal sealed record Replaced(List<GridReplacedRow<TRow>> Pairs) : RowsWrite<TRow>;

    /// <summary>Rows of the user's own added, or deleted (ADR-0858).</summary>
    internal sealed record Moved(bool Added, List<RowRun<TRow>> Runs) : RowsWrite<TRow>;
}

/// <summary>What a step is worked out over: the source's rows as they stood in one moment. A row's name is its Row Key, or
/// without one the row itself.</summary>
/// <param name="Columns">The columns the Query reads.</param>
/// <param name="KeyOf">The Row Key, null for a source without one.</param>
/// <param name="Held">The rows held of those the step names, by their names.</param>
/// <param name="Names">The names of every row held, in the source's order; null where the step adds and deletes none.</param>
/// <param name="PutBack">The first row with what differs between the second and the third as the third has it; null where that
/// cannot be done.</param>
/// <param name="BroughtBack">A row that comes back, under its name, as it is now: what live data made of it while it was out,
/// where the source knows.</param>
internal sealed record StepRows<TRow>(
    IReadOnlyList<ColumnInfo<TRow>> Columns,
    Func<TRow, object>? KeyOf,
    Dictionary<object, TRow> Held,
    List<object>? Names,
    Func<TRow, TRow, TRow, TRow?> PutBack,
    Func<object, TRow, TRow> BroughtBack);

/// <summary>A row a step touches: whether the source holds it and as what, and whether it is to hold it and as what.</summary>
internal readonly record struct StepRow<TRow>(object Name, bool Had, TRow Before, bool Has, TRow After);

/// <summary>What a step does to a source's rows, worked out whole before any of it is done.</summary>
/// <param name="Rows">The rows it touches.</param>
/// <param name="Names">The names in the order the step leaves them; null where it adds and takes out none.</param>
/// <param name="Placed">Whether rows go in, so that the order is more than the one held with rows taken out.</param>
/// <param name="Writes">The step's writes as the other direction takes them: the rows as they really stand and stood.</param>
/// <param name="Restored">What it puts back.</param>
internal sealed record StepPlan<TRow>(
    List<StepRow<TRow>> Rows, List<object>? Names, bool Placed, List<RowsWrite<TRow>> Writes, GridRestored<TRow> Restored);

/// <summary>A source's rows as a step is making them (ADR-0790 section 6), as the Script Core's <c>planStep</c> works them
/// out.</summary>
internal sealed class StepDraft<TRow>
{
    private readonly record struct Entry(bool Had, TRow Before, bool Has, TRow After);

    private readonly StepRows<TRow> _source;
    private readonly Dictionary<object, Entry> _rows;
    // The names in the order the step touched them, so what it puts back is said in it.
    private readonly List<object> _touched = [];
    // Without a Row Key, the name of a row under each instance the step puts in its place.
    private readonly Dictionary<object, object> _named = new(ReferenceEqualityComparer.Instance);
    private readonly HashSet<object> _placed;
    private List<object>? _names;

    private StepDraft(StepRows<TRow> source)
    {
        _source = source;
        _rows = new(Comparer);
        _placed = new(Comparer);
    }

    private IEqualityComparer<object>? Comparer => _source.KeyOf is null ? ReferenceEqualityComparer.Instance : null;

    /// <summary>What undoing or redoing <paramref name="writes"/> would do, or why it cannot be done: a row the step names
    /// stands otherwise than the step left it, and nothing can put the two together.</summary>
    public static (StepPlan<TRow>? Plan, GridStepOutcome? Refusal) Plan(StepRows<TRow> source, IReadOnlyList<RowsWrite<TRow>> writes, GridStepDirection direction)
    {
        var undo = direction == GridStepDirection.Undo;
        var draft = new StepDraft<TRow>(source);
        var taken = new List<RowsWrite<TRow>>(writes.Count);
        for (var i = 0; i < writes.Count; i++)
        {
            var (write, refusal) = writes[undo ? writes.Count - 1 - i : i] switch
            {
                RowsWrite<TRow>.Replaced replaced => draft.Replace(replaced.Pairs, undo),
                RowsWrite<TRow>.Moved moved when moved.Added == undo => draft.TakeOut(moved),
                RowsWrite<TRow>.Moved moved => draft.BringBack(moved),
                var other => throw new InvalidOperationException($"Internal: {other} is no write of a step."),
            };
            if (write is null)
                return (null, refusal);
            taken.Add(write);
        }
        if (undo)
            taken.Reverse();
        return (draft.Planned(direction, taken), null);
    }

    /// <summary>The runs the picked rows make in an order, by the names of both.</summary>
    /// <param name="names">The order.</param>
    /// <param name="picked">The names picked.</param>
    /// <param name="rowOf">The row under a name.</param>
    /// <param name="sideOf">What a neighbour is remembered by: a Row Key is, and without one the row standing there.</param>
    public static List<RowRun<TRow>> RunsOf(IReadOnlyList<object> names, IReadOnlySet<object> picked, Func<object, TRow> rowOf, Func<object, object> sideOf)
    {
        var runs = new List<RowRun<TRow>>();
        var open = false;
        for (var at = 0; at < names.Count; at++)
        {
            if (!picked.Contains(names[at]))
            {
                if (open)
                    runs[^1] = runs[^1] with { Before = sideOf(names[at]) };
                open = false;
                continue;
            }
            if (!open)
                runs.Add(new RowRun<TRow>([], at == 0 ? null : sideOf(names[at - 1]), null));
            open = true;
            runs[^1].Rows.Add(rowOf(names[at]));
        }
        return runs;
    }

    private (RowsWrite<TRow>?, GridStepOutcome?) Replace(List<GridReplacedRow<TRow>> pairs, bool undo)
    {
        var taken = new List<GridReplacedRow<TRow>>(pairs.Count);
        for (var i = 0; i < pairs.Count; i++)
        {
            var pair = pairs[undo ? pairs.Count - 1 - i : i];
            var (from, to) = undo ? (pair.After, pair.Before) : (pair.Before, pair.After);
            var name = NameOf(from);
            if (!TryNow(name, out var now))
                return (null, GridStepOutcome.Refused());
            var put = Same(now, from) ? to : _source.PutBack(now, from, to);
            if (put is null)
                return (null, GridStepOutcome.Refused(now, RestoredCellFinder.ColumnInTheWay(_source.Columns, now, from, to)));
            Set(name, true, put);
            // What the other direction starts from and goes back to: the rows as they really stand and stood.
            taken.Add(undo ? new(put, now) : new(now, put));
        }
        if (undo)
            taken.Reverse();
        return (new RowsWrite<TRow>.Replaced(taken), null);
    }

    private (RowsWrite<TRow>?, GridStepOutcome?) TakeOut(RowsWrite<TRow>.Moved write)
    {
        var gone = new HashSet<object>(Comparer);
        foreach (var from in write.Runs.SelectMany(run => run.Rows))
        {
            var name = NameOf(from);
            if (!TryNow(name, out var now))
                return (null, GridStepOutcome.Refused());
            // Taken out only as the step left it: a cell another has changed since would go unseen with the row.
            if (!Same(now, from) && RestoredCellFinder.ColumnThatDiffers(_source.Columns, now, from) is { } other)
                return (null, GridStepOutcome.Refused(now, other));
            gone.Add(name);
        }
        var names = Order();
        var runs = RunsOf(names, gone, Now, SideOf);
        _names = names.FindAll(name => !gone.Contains(name));
        foreach (var name in gone)
            Set(name, false, default!);
        return (write with { Runs = runs }, null);
    }

    private (RowsWrite<TRow>?, GridStepOutcome?) BringBack(RowsWrite<TRow>.Moved write)
    {
        var back = new HashSet<object>(Comparer);
        foreach (var row in write.Runs.SelectMany(run => run.Rows))
        {
            var name = NameOf(row);
            if (TryNow(name, out var now))
                return (null, GridStepOutcome.Refused(now));
            back.Add(name);
        }
        var names = Order();
        var at = new Dictionary<object, int>(Comparer);
        foreach (var side in write.Runs.SelectMany(run => new[] { run.After, run.Before }).OfType<object>())
            at[NameOfSide(side)] = -1;
        for (var i = 0; i < names.Count; i++)
        {
            if (at.ContainsKey(names[i]))
                at[names[i]] = i;
        }
        // After the row they stood after, or where that one has gone since before the one they stood before. Where both have,
        // rows that stood first come first, and any others last.
        var coming = new Dictionary<int, List<object>>();
        foreach (var (rows, after, before) in write.Runs)
        {
            var above = after is null ? -1 : at[NameOfSide(after)];
            var below = before is null ? -1 : at[NameOfSide(before)];
            var place = above >= 0 ? above + 1 : below >= 0 ? below : after is null ? 0 : names.Count;
            CollectionsMarshal.GetValueRefOrAddDefault(coming, place, out _) ??= [];
            foreach (var row in rows)
            {
                var name = NameOf(row);
                Set(name, true, _source.BroughtBack(name, row));
                _placed.Add(name);
                coming[place].Add(name);
            }
        }
        var next = new List<object>(names.Count + back.Count);
        for (var i = 0; i <= names.Count; i++)
        {
            if (coming.TryGetValue(i, out var here))
                next.AddRange(here);
            if (i < names.Count)
                next.Add(names[i]);
        }
        _names = next;
        return (write with { Runs = RunsOf(next, back, Now, SideOf) }, null);
    }

    private StepPlan<TRow> Planned(GridStepDirection direction, List<RowsWrite<TRow>> writes)
    {
        var rows = new List<StepRow<TRow>>();
        var restored = new List<GridRestoredRow<TRow>>();
        foreach (var name in _touched)
        {
            var (had, before, has, after) = _rows[name];
            if (had == has && (!has || Same(before, after)))
            {
                // Taken out and put in elsewhere as it was: a row moved, which is shown whole.
                if (has && _placed.Contains(name))
                    restored.Add(new(default, after));
                continue;
            }
            rows.Add(new(name, had, before, has, after));
            restored.Add(new(had ? before : default, has ? after : default));
        }
        return new StepPlan<TRow>(rows, _names, _placed.Count > 0, writes, new GridRestored<TRow>(direction, restored));
    }

    private object NameOf(TRow row) => _source.KeyOf is { } key ? key(row) : NameOfSide(row!);

    private object NameOfSide(object side) => _named.TryGetValue(side, out var name) ? name : side;

    private object SideOf(object name) => _source.KeyOf is null ? Now(name)! : name;

    private bool TryNow(object name, out TRow row)
    {
        if (!_rows.TryGetValue(name, out var entry))
            return _source.Held.TryGetValue(name, out row!);
        row = entry.After;
        return entry.Has;
    }

    // Without a Row Key every name but those the step touches is the row itself.
    private TRow Now(object name) => TryNow(name, out var row) ? row
        : _source.KeyOf is null && name is TRow self ? self
        : throw new InvalidOperationException($"Internal: the order names '{name}', which the step was not handed.");

    private void Set(object name, bool has, TRow row)
    {
        if (_rows.TryGetValue(name, out var entry))
        {
            _rows[name] = entry with { Has = has, After = row };
        }
        else
        {
            var had = _source.Held.TryGetValue(name, out var before);
            _rows.Add(name, new Entry(had, before!, has, row));
            _touched.Add(name);
        }
        if (_source.KeyOf is null && has)
            _named[row!] = name;
    }

    private List<object> Order() =>
        _names ??= _source.Names ?? throw new InvalidOperationException("Internal: a step that adds or deletes rows was handed no order.");

    /// <summary>Whether two are one version of a row: one instance, or for a value type one value.</summary>
    public static bool Same(TRow a, TRow b) => typeof(TRow).IsValueType ? EqualityComparer<TRow>.Default.Equals(a, b) : ReferenceEquals(a, b);
}
