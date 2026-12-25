namespace ExGrid.Undo;

/// <summary>A column as the cells a step put back are found by.</summary>
/// <param name="Name">The column's name.</param>
/// <param name="Value">The column's value, or null for one that has none.</param>
/// <param name="Editable">Whether the column declares that it is edited, by some rows or by all.</param>
/// <typeparam name="TRow">The row type.</typeparam>
internal readonly record struct RestorableColumn<TRow>(string Name, Func<TRow, object?>? Value, bool Editable);

/// <summary>Where what a step put back stands (ADR-0790 section 3), as the Script Core's <c>restoredCells</c> finds it, by
/// position and column name.</summary>
internal static class RestoredCellFinder
{
    private sealed class Growing(int top, int left, int count)
    {
        public int Top { get; } = top;

        public int Left { get; } = left;

        public int Count { get; } = count;

        public int Bottom { get; set; } = top;
    }

    /// <summary>
    /// The cells of <paramref name="rows"/> a step changed, by where they stand in a Window: of the Editable columns the ones
    /// whose value differs, so a figure computed from what was put back is not selected beside it; in a row where none does,
    /// whatever else differs; and a row that came back, whole.
    /// </summary>
    public static GridRestoredCells Find<TRow>(
        IReadOnlyList<GridRestoredRow<TRow>> rows, IReadOnlyList<RestorableColumn<TRow>> columns, IReadOnlyList<TRow> window, int windowStart)
    {
        var standing = new Dictionary<object, GridRestoredRow<TRow>>(ReferenceEqualityComparer.Instance);
        foreach (var row in rows)
        {
            if (row.After is { } after)
                standing[after] = row;
        }
        var hidden = false;
        var found = 0;
        var ranges = new List<Growing>();
        // The ranges that end on the row before, by their columns: one whose row below changed in the same columns grows.
        var above = new Dictionary<(int Left, int Count), Growing>();
        for (var at = 0; at < window.Count && found < standing.Count; at++)
        {
            if (window[at] is not { } row || !standing.TryGetValue(row, out var restored))
                continue;
            found++;
            var position = windowStart + at;
            var runs = RunsOf(restored.Before, row, columns);
            hidden |= runs.Count == 0;
            var now = new Dictionary<(int Left, int Count), Growing>();
            foreach (var (left, count) in runs)
            {
                if (above.TryGetValue((left, count), out var grown) && grown.Bottom == position - 1)
                {
                    grown.Bottom = position;
                }
                else
                {
                    grown = new Growing(position, left, count);
                    ranges.Add(grown);
                }
                now[(left, count)] = grown;
            }
            above = now;
        }
        // The names of each run of columns once, however many rows have it.
        var names = new Dictionary<(int Left, int Count), string[]>();
        return new GridRestoredCells(
            [.. ranges.Select(range =>
            {
                if (!names.TryGetValue((range.Left, range.Count), out var named))
                    names[(range.Left, range.Count)] = named = [.. columns.Skip(range.Left).Take(range.Count).Select(column => column.Name)];
                return new GridRestoredRun(range.Top, range.Bottom - range.Top + 1, named);
            })],
            hidden || found < standing.Count);
    }

    // The runs of neighbouring columns a step changed in one row.
    private static List<(int Left, int Count)> RunsOf<TRow>(TRow? before, TRow after, IReadOnlyList<RestorableColumn<TRow>> columns)
    {
        if (before is null)
            return [(0, columns.Count)];
        var differs = columns.Select(column => column.Value is { } value && !SameCell(value(before), value(after))).ToArray();
        var editable = differs.Where((is_, at) => is_ && columns[at].Editable).Any();
        var runs = new List<(int Left, int Count)>();
        for (var at = 0; at < differs.Length; at++)
        {
            if (!differs[at] || (editable && !columns[at].Editable))
                continue;
            if (runs.Count > 0 && runs[^1].Left + runs[^1].Count == at)
                runs[^1] = (runs[^1].Left, runs[^1].Count + 1);
            else
                runs.Add((at, 1));
        }
        return runs;
    }

    /// <summary>Whether two values are one cell's value: equal, or both a Blank.</summary>
    public static bool SameCell(object? a, object? b) => Equals(a, b);

    /// <summary>The first column whose cell two versions of a row do not share.</summary>
    public static string? ColumnThatDiffers<TRow>(IReadOnlyList<ColumnInfo<TRow>> columns, TRow a, TRow b)
    {
        foreach (var column in columns)
        {
            if (column.IsQueryable && !SameCell(column.Value(a), column.Value(b)))
                return column.Name;
        }
        return null;
    }

    /// <summary>The first column whose cell stands in the way of putting <paramref name="to"/> back over
    /// <paramref name="now"/>: one the step changed that no longer holds what the step wrote.</summary>
    public static string? ColumnInTheWay<TRow>(IReadOnlyList<ColumnInfo<TRow>> columns, TRow now, TRow from, TRow to)
    {
        foreach (var column in columns)
        {
            if (column.IsQueryable && !SameCell(column.Value(from), column.Value(to)) && !SameCell(column.Value(now), column.Value(from)))
                return column.Name;
        }
        return null;
    }
}
