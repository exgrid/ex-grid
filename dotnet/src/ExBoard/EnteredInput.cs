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

    // What an AI answered, by its column and the row's position, a Blank where the row does not tell; what the user wrote stands
    // over it (ADR-0893).
    private readonly Dictionary<string, SortedDictionary<int, object?>> _answered = new(StringComparer.Ordinal);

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
        foreach (var column in input.Entered.Where(column => column.Ask is not null))
        {
            var answers = _answered[column.Name] = [];
            var moved = 0;
            foreach (var answer in change?.Answered.GetValueOrDefault(column.Name) ?? [])
            {
                if (at.TryGetValue([.. answer.Key], out var position) && RowDigest.Of(column, host, position) == answer.Of)
                    answers[position] = answer.Value;
                else
                    moved++;
            }
            if (moved > 0)
                dropped.Add($"inputs.{input.Name}: {Words.Count(moved, "answer")} of an AI in column '{column.Name}' {(moved == 1 ? "was" : "were")} to another question, or of a row that has changed or gone.");
        }
        Snapshot = input.WithEntered(host, input.Entered.ToDictionary(column => column.Name, column => Values(column, host), StringComparer.Ordinal));
        if (_rows.Count == 0 && _answered.Values.All(answers => answers.Count == 0))
            return;
        var keys = input.Key.Select(name => host[name]).ToArray();
        var lines = _rows.Select(row => new BoardEnteredRow([.. keys.Select(column => host.ValueAt(host.Rows[row.Key], column))], row.Value)).ToList();
        var answered = input.Entered.Where(column => _answered.TryGetValue(column.Name, out var held) && held.Count > 0).ToDictionary(column => column.Name,
            column => (IReadOnlyList<BoardAnswer>)[.. _answered[column.Name].Select(answer =>
                new BoardAnswer([.. keys.Select(key => host.ValueAt(host.Rows[answer.Key], key))], answer.Value, RowDigest.Of(column, host, answer.Key)))], StringComparer.Ordinal);
        var named = lines.SelectMany(row => row.Values.Keys).Concat(input.Key).Concat(answered.Keys);
        Change = new BoardEnteredChange(input.Key, BoardDiff.KindsOf(input.Shape, named), lines, answered);
    }

    /// <summary>The host's Snapshot with the Entered Columns after its own.</summary>
    public Snapshot Snapshot { get; }

    /// <summary>What the user filled in, by the rows' keys and in the data's order; null where nothing is.</summary>
    public BoardEnteredChange? Change { get; }

    /// <summary>The rows the user filled anything in, by their positions, in the data's order.</summary>
    public IReadOnlyList<int> Positions => [.. _rows.Keys];

    /// <summary>Whether the user wrote <paramref name="column"/> in the row at <paramref name="row"/>.</summary>
    public bool Has(int row, string column) => _rows.TryGetValue(row, out var values) && values.ContainsKey(column);

    /// <summary>Whether what stands in <paramref name="column"/> of the row at <paramref name="row"/> is an AI's, and no person has
    /// written over it.</summary>
    public bool IsFromAi(int row, string column) => _answered.TryGetValue(column, out var answers) && answers.GetValueOrDefault(row) is not null && !Has(row, column);

    /// <summary>How many rows an AI has answered of <paramref name="column"/>, one that does not tell included.</summary>
    public int AnsweredCount(string column) => _answered[column].Count;

    /// <summary>The rows that hold anything the user or an AI wrote, by their positions, in the data's order.</summary>
    public IReadOnlyList<int> Filled =>
        [.. _rows.Keys.Concat(_answered.Values.SelectMany(answers => answers.Where(answer => answer.Value is not null).Select(answer => answer.Key))).Distinct().Order()];

    private IReadOnlyList<object?> Values(EnteredColumn column, Snapshot host)
    {
        var values = new object?[host.RowCount];
        if (column.StartsAs is { } startsAs)
        {
            var from = host[startsAs];
            for (var i = 0; i < values.Length; i++)
                values[i] = host.ValueAt(host.Rows[i], from);
        }
        foreach (var (row, value) in _answered.TryGetValue(column.Name, out var answers) ? answers : [])
            values[row] = value;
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
