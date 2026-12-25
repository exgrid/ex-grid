using System.Globalization;
using ExGrid.Data;

namespace ExBoard;

/// <summary>What the user filled in on a bound Board (ADR-0806): the rows of an input known by its key, the values written
/// beside them, and the Snapshot the views read, which holds both. The Script Core's <c>EnteredInput</c>, but for the
/// entering, which is the browser's.</summary>
internal sealed class EnteredInput
{
    // What is written in each row, by its position there; a row with nothing written is not held.
    private readonly SortedDictionary<int, IReadOnlyDictionary<string, object>> _rows = [];

    /// <summary><paramref name="input"/> over the Snapshot it is bound to, with what <paramref name="change"/>, already fitted
    /// to the input, holds for the rows still there; how many are not is told to <paramref name="dropped"/>.</summary>
    /// <exception cref="BoardRefusedException">Two rows have one key, or a row has a Blank in its key.</exception>
    public EnteredInput(BoardInput input, Snapshot host, BoardEnteredChange? change, List<string> dropped)
    {
        var at = PositionsByKey(input, host);
        var gone = 0;
        foreach (var row in change?.Rows ?? [])
        {
            if (at.TryGetValue([.. row.Key], out var position))
                _rows[position] = row.Values;
            else
                gone++;
        }
        if (gone > 0)
            dropped.Add($"inputs.{input.Name}: {Words.Count(gone, "row")} the user filled in {(gone == 1 ? "is" : "are")} no longer in the data.");
        Snapshot = input.WithEntered(host, input.Entered.ToDictionary(column => column.Name, column => Values(column, host), StringComparer.Ordinal));
        if (_rows.Count == 0)
            return;
        var keys = input.Key.Select(name => host[name]).ToArray();
        var lines = _rows.Select(row => new BoardEnteredRow([.. keys.Select(column => host.ValueAt(host.Rows[row.Key], column))], row.Value)).ToList();
        var named = lines.SelectMany(row => row.Values.Keys).Concat(input.Key);
        Change = new BoardEnteredChange(input.Key, BoardDiff.KindsOf(input.Shape, named), lines);
    }

    /// <summary>The host's Snapshot with the Entered Columns after its own.</summary>
    public Snapshot Snapshot { get; }

    /// <summary>What the user filled in, by the rows' keys and in the data's order; null where nothing is.</summary>
    public BoardEnteredChange? Change { get; }

    /// <summary>The rows the user filled anything in, by their positions, in the data's order.</summary>
    public IReadOnlyList<int> Positions => [.. _rows.Keys];

    /// <summary>Whether the user wrote <paramref name="column"/> in the row at <paramref name="row"/>.</summary>
    public bool Has(int row, string column) => _rows.TryGetValue(row, out var values) && values.ContainsKey(column);

    private IReadOnlyList<object?> Values(EnteredColumn column, Snapshot host)
    {
        var values = new object?[host.RowCount];
        if (column.StartsAs is { } startsAs)
        {
            var from = host[startsAs];
            for (var i = 0; i < values.Length; i++)
                values[i] = host.ValueAt(host.Rows[i], from);
        }
        foreach (var (row, written) in _rows)
        {
            if (written.TryGetValue(column.Name, out var value))
                values[row] = value;
        }
        return values;
    }

    // Each row's position by its key. What the user fills in is kept by it, so one that names two rows, or none, is refused.
    private static Dictionary<object?[], int> PositionsByKey(BoardInput input, Snapshot host)
    {
        var keys = input.Key.Select(name => host[name]).ToArray();
        var at = new Dictionary<object?[], int>(LinkCondition.TupleComparer.Instance);
        var named = input.Key.Count == 1 ? $"column '{input.Key[0]}'" : $"columns {Words.Quoted(input.Key)}";
        for (var row = 0; row < host.RowCount; row++)
        {
            object?[] key = [.. keys.Select(column => host.ValueAt(host.Rows[row], column))];
            if (Array.IndexOf(key, null) >= 0)
            {
                throw new BoardRefusedException($"inputs.{input.Name}", string.Create(CultureInfo.InvariantCulture,
                    $"Row {row + 1:N0} of input '{input.Name}' has a Blank in its key, {named}, so what the user fills in would belong to no row."));
            }
            if (!at.TryAdd(key, row))
            {
                throw new BoardRefusedException($"inputs.{input.Name}", string.Create(CultureInfo.InvariantCulture,
                    $"Rows {at[key] + 1:N0} and {row + 1:N0} of input '{input.Name}' have the same key, {named}, so what the user fills in would belong to either: name the columns whose values together are one row's."));
            }
        }
        return at;
    }
}
