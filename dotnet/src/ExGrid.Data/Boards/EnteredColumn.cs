using ExGrid.Data.Storage;

namespace ExGrid.Data;

/// <summary>
/// An Entered Column (ADR-0806): a column of a Board Input that no source holds and the user fills in, kept beside the
/// data under the key that names each of its rows (<see cref="BoardInput.Key"/>). A value of the data is never changed:
/// one the user tries others of is the column this one <see cref="StartsAs"/>.
/// </summary>
public sealed class EnteredColumn
{
    /// <summary>A column named <paramref name="name"/>, whose values are of <paramref name="kind"/>. What it says of the
    /// input's other columns is checked by the input it is given to.</summary>
    /// <param name="name">The column's name, one of the input's from here on.</param>
    /// <param name="kind">The kind of its values.</param>
    /// <param name="choices">The only values it takes, for a text column; <see langword="null"/> for one that takes any.</param>
    /// <param name="startsAs">The input's column of the same kind whose value stands in each row until the user writes
    /// another; <see langword="null"/> for a column that starts Blank.</param>
    /// <param name="ask">The question an AI answers for each row (ADR-0893); <see langword="null"/> for a column the user alone fills in.</param>
    /// <param name="reads">The input's own columns the AI is shown of a row; with <paramref name="ask"/>.</param>
    public EnteredColumn(string name, SnapshotKind kind, IEnumerable<string>? choices = null, string? startsAs = null,
        string? ask = null, IEnumerable<string>? reads = null)
    {
        ArgumentNullException.ThrowIfNull(name);
        if (!Enum.IsDefined(kind))
            throw new ArgumentOutOfRangeException(nameof(kind), kind, $"Column '{name}' has no kind a Snapshot holds.");
        Name = name;
        Kind = kind;
        Choices = choices?.ToArray().AsReadOnly();
        StartsAs = startsAs;
        Ask = ask;
        _readsGiven = reads is not null;
        Reads = (reads ?? []).ToArray().AsReadOnly();
    }

    private readonly bool _readsGiven;

    /// <summary>The column's name, one of the input's from here on.</summary>
    public string Name { get; }

    /// <summary>The kind of its values.</summary>
    public SnapshotKind Kind { get; }

    /// <summary>The only values a text column takes, or <see langword="null"/> for one that takes any.</summary>
    public IReadOnlyList<string>? Choices { get; }

    /// <summary>The input's column of the same kind whose value stands in each row until the user writes another, or
    /// <see langword="null"/> for a column that starts Blank.</summary>
    public string? StartsAs { get; }

    /// <summary>For an AI Column (ADR-0893), the question an AI answers for each row; <see langword="null"/> for a column the user
    /// alone fills in.</summary>
    public string? Ask { get; }

    /// <summary>The input's own columns the AI is shown of a row to answer <see cref="Ask"/>; empty without one.</summary>
    public IReadOnlyList<string> Reads { get; }

    /// <summary>Checks the columns the user fills in against the input's <paramref name="columns"/> and the
    /// <paramref name="key"/> that names a row. <paramref name="refused"/> makes the exception of a refusal, from the path
    /// under the declaration of what was refused, and the message.</summary>
    internal static void Check(string input, IReadOnlyList<DataShapeColumn> columns, IReadOnlyList<string> key, IReadOnlyList<EnteredColumn> list,
        Func<string, string, Exception> refused)
    {
        var declared = columns.ToDictionary(column => column.Name, column => column.Kind, StringComparer.Ordinal);
        if (list.Count == 0)
        {
            if (key.Count > 0)
                throw refused("key", $"Input '{input}' names its rows by a key, and has no column for the user to fill in.");
            return;
        }
        if (key.Count == 0)
            throw refused("key", $"Input '{input}' has columns the user fills in, and no key: name the columns whose values together name one row, in 'key'.");
        for (var i = 0; i < key.Count; i++)
        {
            var name = key[i];
            if (!declared.TryGetValue(name, out var kind))
                throw refused($"key[{i}]", $"The key of input '{input}' names column '{name}', which it does not declare.");
            if (kind == SnapshotKind.Double)
                throw refused($"key[{i}]", $"The key of input '{input}' names column '{name}', a double, which names no row exactly.");
            if (key.Take(i).Contains(name, StringComparer.Ordinal))
                throw refused($"key[{i}]", $"The key of input '{input}' names column '{name}' twice.");
        }
        var names = new HashSet<string>(StringComparer.Ordinal);
        for (var i = 0; i < list.Count; i++)
        {
            var at = $"entered[{i}]";
            var (name, kind) = (list[i].Name, list[i].Kind);
            if (name.Length == 0)
                throw refused($"{at}.name", $"A column of input '{input}' the user fills in has no name.");
            if (declared.ContainsKey(name))
                throw refused($"{at}.name", $"The user fills in column '{name}' of input '{input}', which it also declares; give it a name of its own, and \"startsAs\" to start from the data's.");
            if (!names.Add(name))
                throw refused($"{at}.name", $"The user fills in column '{name}' of input '{input}' twice.");
            if (list[i].Choices is { } choices)
            {
                if (kind != SnapshotKind.Text)
                    throw refused($"{at}.choices", $"Column '{name}' is {BoardInput.NameOf(kind)}, and only text has choices.");
                if (choices.Count == 0 || choices.Contains("", StringComparer.Ordinal))
                    throw refused($"{at}.choices", $"The choices of column '{name}' are texts, one at least.");
                var met = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                if (choices.FirstOrDefault(choice => !met.Add(choice)) is { } twice)
                    throw refused($"{at}.choices", $"The choices of column '{name}' hold '{twice}' twice.");
            }
            if (list[i].StartsAs is { } startsAs)
            {
                if (!declared.TryGetValue(startsAs, out var from))
                    throw refused($"{at}.startsAs", $"Column '{name}' starts as column '{startsAs}', which input '{input}' does not declare.");
                if (from != kind)
                {
                    throw refused($"{at}.startsAs",
                        $"Column '{name}' is {BoardInput.NameOf(kind)} and starts as column '{startsAs}', which is {BoardInput.NameOf(from)}; both are of one kind.");
                }
            }
            if (list[i].Ask is not { } ask)
            {
                if (list[i]._readsGiven)
                    throw refused($"{at}.reads", $"Column '{name}' reads columns and asks nothing of them: write the question in 'ask'.");
                continue;
            }
            if (string.IsNullOrWhiteSpace(ask))
                throw refused($"{at}.ask", $"Column '{name}' asks nothing: write the question an AI answers for each row.");
            if (list[i].StartsAs is not null)
                throw refused($"{at}.ask", $"Column '{name}' is answered by an AI, so it starts as no other column.");
            var reads = list[i].Reads;
            if (reads.Count == 0)
                throw refused($"{at}.reads", $"Column '{name}' is answered by an AI: name the columns it reads of each row, in 'reads'.");
            for (var r = 0; r < reads.Count; r++)
            {
                if (!declared.ContainsKey(reads[r]))
                    throw refused($"{at}.reads", $"Column '{name}' reads column '{reads[r]}', which input '{input}' does not declare.");
                if (reads.Take(r).Contains(reads[r], StringComparer.Ordinal))
                    throw refused($"{at}.reads", $"Column '{name}' reads column '{reads[r]}' twice.");
            }
        }
    }

    /// <summary>The column's data beside <paramref name="snapshot"/>'s: <paramref name="values"/>, one for each of its rows
    /// in their order, laid out over its segments; and its texts, for a text column.</summary>
    internal (ColumnData[] Slices, TextStore? Store, int Texts) Over(Snapshot snapshot, IReadOnlyList<object?> values)
    {
        // A row a Change Batch wrote is stored after the ones it stands among; one no longer held stays Blank.
        var placed = Array.ConvertAll(snapshot.Segments, segment => new object?[segment.Length]);
        var rows = snapshot.Rows;
        for (var i = 0; i < rows.Count; i++)
            placed[rows[i].Slice][rows[i].Offset] = values[i];
        var texts = Kind == SnapshotKind.Text ? new TextInterner() : null;
        ColumnWriter writer = Kind switch
        {
            SnapshotKind.Text => new TextColumnWriter(texts),
            SnapshotKind.Decimal => new DecimalColumnWriter(),
            SnapshotKind.Double => new DoubleColumnWriter(),
            SnapshotKind.Integer => new IntegerColumnWriter(),
            SnapshotKind.Date => new DateColumnWriter(),
            _ => new BooleanColumnWriter(),
        };
        var slices = new ColumnData[placed.Length];
        for (var s = 0; s < placed.Length; s++)
        {
            writer.Begin(placed[s].Length, placed[s].Length);
            foreach (var value in placed[s])
                Add(writer, value);
            slices[s] = writer.Seal();
        }
        return (slices, texts?.ToStore(), texts?.Count ?? 0);
    }

    private void Add(ColumnWriter writer, object? value)
    {
        Span<int> bits = stackalloc int[4];
        switch (writer, value)
        {
            case (_, null): writer.AddBlank(); break;
            case (TextColumnWriter to, string text): to.Add(text); break;
            case (DecimalColumnWriter to, decimal number): to.Add(number, bits); break;
            case (DoubleColumnWriter to, double number): to.Add(number); break;
            case (IntegerColumnWriter to, long number): to.Add(number); break;
            case (DateColumnWriter to, DateTime date): to.Add(date.Ticks); break;
            case (BooleanColumnWriter to, bool flag): to.Add(flag); break;
            default: throw new ArgumentException($"Column '{Name}' is {BoardInput.NameOf(Kind)}, and is given a {value.GetType().Name}.", nameof(value));
        }
    }
}
