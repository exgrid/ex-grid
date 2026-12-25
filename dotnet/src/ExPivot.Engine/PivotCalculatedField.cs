using System.Runtime.CompilerServices;

namespace ExPivot.Engine;

/// <summary>
/// A calculated field of a layout (ADR-0914): it stands in Values, and computes its formula over the sums of each cell's
/// own records.
/// </summary>
public sealed record PivotCalculatedField
{
    /// <summary>A calculated field called <paramref name="name"/>, on one line, which computes
    /// <paramref name="formula"/>.</summary>
    /// <exception cref="ArgumentException">The name is none, or the formula cannot be read, which the message says why.</exception>
    public PivotCalculatedField(string name, string formula)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(formula);
        if (string.IsNullOrWhiteSpace(name) || name.AsSpan().IndexOfAny("\r\n\t") >= 0)
            throw new ArgumentException("A calculated field has a name, on one line (ADR-0914).");
        try
        {
            Expression = PivotFormula.Read(formula);
        }
        catch (PivotFormulaException error)
        {
            throw new ArgumentException($"The formula of the calculated field '{name}' is refused: {error.Message} (ADR-0914).", error);
        }
        Name = name;
        Formula = formula;
    }

    /// <summary>What it is called; a Value Field places it by this name.</summary>
    public string Name { get; }

    /// <summary>Its formula, beginning with <c>=</c>, each field in it by its name: <c>=Profit/Revenue</c>.</summary>
    public string Formula { get; }

    // What the formula says, the calculated fields it reads still named.
    internal PivotExpression Expression { get; }

    /// <inheritdoc />
    public bool Equals(PivotCalculatedField? other) => other is not null && Name == other.Name && Formula == other.Formula;

    /// <inheritdoc />
    public override int GetHashCode() => HashCode.Combine(Name, Formula);
}

/// <summary>What a layout's calculated fields compute, each one it reads written out in its place (ADR-0914).</summary>
internal static class PivotCalculatedFields
{
    // The most parts a formula comes to once every calculated field it reads is written out: a guard on the time a cell takes.
    private const int MostParts = 1000;

    private sealed record WrittenOut(PivotExpression? Expression, int Size, string? Problem);

    private static readonly ConditionalWeakTable<IReadOnlyList<PivotCalculatedField>, Dictionary<string, WrittenOut>> Known = [];

    /// <summary>The list as a layout holds it: its own, with no two of one name.</summary>
    public static IReadOnlyList<PivotCalculatedField> Checked(IReadOnlyList<PivotCalculatedField> fields)
    {
        if (fields.Count == 0)
            return [];
        var taken = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var field in fields)
        {
            if (!taken.Add(field.Name))
                throw new ArgumentException($"Two calculated fields are named '{field.Name}' (ADR-0914).");
        }
        return fields.ToArray();
    }

    public static PivotCalculatedField? Named(this IReadOnlyList<PivotCalculatedField> fields, string name)
    {
        foreach (var field in fields)
        {
            if (field.Name == name)
                return field;
        }
        return null;
    }

    /// <summary>Why a calculated field cannot be computed whatever fields there are, or null.</summary>
    public static string? Problem(IReadOnlyList<PivotCalculatedField> fields, string name) => WriteOut(fields)[name].Problem;

    /// <summary>The fields of the source a calculated field reads, itself or through another, each once.</summary>
    public static IEnumerable<string> Reads(IReadOnlyList<PivotCalculatedField> fields, string name)
        => WriteOut(fields)[name].Expression?.Reads(name).Select(read => read.Field).Distinct(StringComparer.Ordinal) ?? [];

    /// <summary>What a Value Field computes in place of an Aggregation: its Custom Aggregation's expression, or its
    /// calculated field's formula; null for an Aggregation.</summary>
    public static PivotExpression? ComputedBy(PivotLayout layout, PivotValueField value)
    {
        if (value.CustomAggregation is { } custom)
            return custom.Expression;
        if (layout.CalculatedFields.Count == 0 || layout.CalculatedFields.Named(value.Field) is null)
            return null;
        var written = WriteOut(layout.CalculatedFields)[value.Field];
        return written.Expression ?? throw new InvalidOperationException(written.Problem);
    }

    /// <summary>The Aggregations a Value Field is computed from: its own, or each what it computes reads.</summary>
    public static IEnumerable<(string Field, PivotAggregation Aggregation)> ReadsOf(PivotLayout layout, PivotValueField value)
        => ComputedBy(layout, value)?.Reads(value.Field) ?? [(value.Field, value.Aggregation)];

    /// <summary>Whether a layout says what a reader of version 8 cannot: a calculated field, or an operation it brought.</summary>
    public static bool Says(PivotLayout layout)
        => layout.CalculatedFields.Count > 0 || layout.Values.Any(value => value.CustomAggregation is { } custom && custom.Expression.UsesLaterOperations);

    /// <summary>The fields a report's captions are told apart from, the calculated ones among them.</summary>
    public static IReadOnlyDictionary<string, PivotFieldInfo> With(IReadOnlyDictionary<string, PivotFieldInfo> fields, PivotLayout layout)
    {
        if (layout.CalculatedFields.Count == 0)
            return fields;
        var all = new Dictionary<string, PivotFieldInfo>(fields, StringComparer.Ordinal);
        foreach (var field in layout.CalculatedFields)
            all.TryAdd(field.Name, new PivotFieldInfo(field.Name, field.Name, PivotFieldType.Number));
        return all;
    }

    private static Dictionary<string, WrittenOut> WriteOut(IReadOnlyList<PivotCalculatedField> fields) => Known.GetValue(fields, static fields =>
    {
        var done = new Dictionary<string, WrittenOut>(StringComparer.Ordinal);
        foreach (var field in fields)
            Visit(fields, field, [], done);
        return done;
    });

    private static WrittenOut Visit(IReadOnlyList<PivotCalculatedField> fields, PivotCalculatedField field, string[] above, Dictionary<string, WrittenOut> done)
    {
        if (done.TryGetValue(field.Name, out var held))
            return held;
        var ring = Array.IndexOf(above, field.Name);
        if (ring >= 0)
            return new(null, 0, $"The calculated field '{field.Name}' reads itself: {string.Join(", ", above[ring..].Append(field.Name))} (ADR-0914).");
        string? problem = null;
        var size = field.Expression.Size;
        foreach (var (read, _) in field.Expression.Reads(field.Name))
        {
            if (problem is not null || fields.Named(read) is not { } other)
                continue;
            var inner = Visit(fields, other, [.. above, field.Name], done);
            problem = inner.Problem;
            size += inner.Size - 1;
        }
        if (problem is null && size > MostParts)
            problem = $"The calculated field '{field.Name}' comes to over {MostParts} parts with those it reads (ADR-0914).";
        var whole = problem is null ? field.Expression.WithReads(read => done.TryGetValue(read, out var inner) ? inner.Expression : null) : null;
        if (whole?.Depth > PivotExpression.Deepest)
            problem = $"The calculated field '{field.Name}' nests over 32 deep with those it reads (ADR-0914).";
        return done[field.Name] = problem is null ? new(whole, size, null) : new(null, 0, problem);
    }
}
