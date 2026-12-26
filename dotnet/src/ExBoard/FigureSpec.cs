using System.Globalization;
using System.Text.Json;
using ExGrid;
using ExGrid.Data;

namespace ExBoard;

/// <summary>An Aggregation of a column over the rows of an input it keeps (ADR-0760).</summary>
public class FigureMeasure
{
    internal FigureMeasure(string data, string column, Aggregation aggregation, IReadOnlyList<FigureCondition> where)
    {
        Data = data;
        Column = column;
        Aggregation = aggregation;
        Where = where;
    }

    /// <summary>The input it reads.</summary>
    public string Data { get; }

    /// <summary>The column it summarises.</summary>
    public string Column { get; }

    /// <summary>How.</summary>
    public Aggregation Aggregation { get; }

    /// <summary>The rows it is over: those every condition keeps, and all of them given none.</summary>
    public IReadOnlyList<FigureCondition> Where { get; }
}

/// <summary>A figure, whole: what a part of the spec leaves out is the figure's own (ADR-0760).</summary>
public class FigurePart : FigureMeasure
{
    internal FigurePart(FigureMeasure measure, FigureMeasure? per)
        : base(measure.Data, measure.Column, measure.Aggregation, measure.Where) => Per = per;

    /// <summary>What it is divided by, or null.</summary>
    public FigureMeasure? Per { get; }
}

/// <summary>A figure another is compared with (ADR-0760).</summary>
public sealed class FigureComparison : FigurePart
{
    internal FigureComparison(FigureMeasure measure, FigureMeasure? per, string label, DifferenceTone? tone)
        : base(measure, per)
    {
        Label = label;
        Tone = tone;
    }

    /// <summary>What it is, as shown beside it.</summary>
    public string Label { get; }

    /// <summary>How the difference is toned by its sign, or null for no tone.</summary>
    public DifferenceTone? Tone { get; }
}

/// <summary>The line of a figure's history: the figure for each value of a column (ADR-0760).</summary>
public sealed class FigureTrend : FigurePart
{
    internal FigureTrend(FigureMeasure measure, FigureMeasure? per, string by, SnapshotKind kind, TrendPeriod? every)
        : base(measure, per)
    {
        By = by;
        Kind = kind;
        Every = every;
    }

    /// <summary>The column it is drawn along.</summary>
    public string By { get; }

    /// <summary>That column's kind, as its input declares it.</summary>
    public SnapshotKind Kind { get; }

    /// <summary>The period a date's positions stand for; null for another kind.</summary>
    public TrendPeriod? Every { get; }
}

/// <summary>What a Figure View's spec says (ADR-0760).</summary>
public sealed class FigureSpecReading : FigurePart
{
    internal FigureSpecReading(FigurePart figure, string format, ShapedTone? tone, IReadOnlyList<FigureComparison> compare, FigureTrend? trend)
        : base(figure, figure.Per)
    {
        Format = format;
        Tone = tone;
        Compare = compare;
        Trend = trend;
    }

    /// <summary>The Excel format code its figure, those it is compared with and their differences are written in.</summary>
    public string Format { get; }

    /// <summary>How the figure is toned by its sign, or null for no tone.</summary>
    public ShapedTone? Tone { get; }

    /// <summary>What it is compared with, in the spec's order; empty for nothing.</summary>
    public IReadOnlyList<FigureComparison> Compare { get; }

    /// <summary>The line of its history, or null.</summary>
    public FigureTrend? Trend { get; }
}

/// <summary>How a difference is toned by its sign (ADR-0760).</summary>
public enum DifferenceTone
{
    /// <summary>A rise and a fall each toned. Written <c>"sign"</c>.</summary>
    Sign,

    /// <summary>A fall alone, as a loss. Written <c>"negative"</c>.</summary>
    Negative,

    /// <summary>A rise as a loss and a fall as a gain, for a cost or an error rate. Written <c>"reversed"</c>.</summary>
    Reversed,
}

/// <summary>What a trend takes a date by (ADR-0760).</summary>
public enum TrendPeriod
{
    /// <summary>The day. Written <c>"day"</c>.</summary>
    Day,

    /// <summary>The month. Written <c>"month"</c>.</summary>
    Month,

    /// <summary>The quarter. Written <c>"quarter"</c>.</summary>
    Quarter,

    /// <summary>The year. Written <c>"year"</c>.</summary>
    Year,
}

/// <summary>What a figure keeps of one column (ADR-0760): a <see cref="FigureList"/> or a <see cref="FigureRange"/>.</summary>
public abstract class FigureCondition
{
    private protected FigureCondition(string column, SnapshotKind kind)
    {
        Column = column;
        Kind = kind;
    }

    /// <summary>The column.</summary>
    public string Column { get; }

    /// <summary>The column's kind, as its input declares it.</summary>
    public SnapshotKind Kind { get; }
}

/// <summary>The rows holding one of a list of values, text compared without regard to case.</summary>
public sealed class FigureList : FigureCondition
{
    internal FigureList(string column, SnapshotKind kind, IReadOnlyList<object?> values)
        : base(column, kind) => Values = values;

    /// <summary>The values kept, null a Blank, each as the column's kind holds it.</summary>
    public IReadOnlyList<object?> Values { get; }
}

/// <summary>The rows holding a value in a range, both ends kept.</summary>
public sealed class FigureRange : FigureCondition
{
    internal FigureRange(string column, SnapshotKind kind, FigureBound? from, FigureBound? to)
        : base(column, kind)
    {
        From = from;
        To = to;
    }

    /// <summary>The least value kept, or null for no least.</summary>
    public FigureBound? From { get; }

    /// <summary>The greatest value kept, or null for no greatest; a date written without a time keeps its whole day.</summary>
    public FigureBound? To { get; }

    /// <summary>The range as rows are compared with it: a date its end writes without a time keeps its whole day, up to the
    /// next one's midnight.</summary>
    internal BoardRange Range => To switch
    {
        { Day: true, Value: DateTime day } when day < DateTime.MaxValue.Date => new BoardRange(Column, From?.Value, before: day.AddDays(1)),
        { Day: true, Value: DateTime } => new BoardRange(Column, From?.Value, DateTime.MaxValue),
        _ => new BoardRange(Column, From?.Value, To?.Value),
    };
}

/// <summary>An end of a range, kept itself.</summary>
/// <param name="Value">The value, as the column's kind holds it.</param>
/// <param name="Day">Whether it is a date written without a time, which stands for its whole day.</param>
public sealed record FigureBound(object Value, bool Day);

/// <summary>
/// A Board's Figure View read (ADR-0760): one Aggregation of one column over the rows its <c>where</c> keeps, or that
/// divided by another, the figures it is compared with, and the line of its history. The Script Core's
/// <c>figure-spec.ts</c>, which refuses the same specs in the same words.
/// </summary>
internal static class FigureSpec
{
    private static readonly string[] FigureKeys = ["data", "column", "aggregation", "per", "format", "where", "tone", "compare", "trend"];
    private static readonly string[] PerKeys = ["data", "column", "aggregation", "where"];
    private static readonly string[] CompareKeys = ["label", "data", "column", "aggregation", "per", "where", "tone"];
    private static readonly string[] TrendKeys = ["by", "every", "where"];
    private static readonly string[] RangeKeys = ["from", "to"];
    private static readonly Aggregation[] Aggregations = Enum.GetValues<Aggregation>();
    private static readonly TrendPeriod[] Periods = Enum.GetValues<TrendPeriod>();

    /// <summary>How many of a list's values are said before the rest are counted.</summary>
    private const int Listed = 5;

    /// <summary>Reads a Figure View's spec standing at <paramref name="path"/> in a Board (<c>views[0].figure</c>),
    /// refusing by path what it cannot show.</summary>
    public static FigureSpecReading Read(JsonElement spec, string path, Func<string, DataShape?> shapes)
    {
        if (spec.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "A figure's spec is an object.");
        BoardSpec.Members(spec, FigureKeys, path, "A figure's spec");
        if (Text(spec, "data", out _) is not { } data)
            throw new BoardRefusedException($"{path}.data", "A figure names the input it reads in 'data'.");
        var shape = InputOf(data, $"{path}.data", shapes);
        if (Text(spec, "column", out _) is not { } column)
            throw new BoardRefusedException($"{path}.column", "A figure names the column it summarises in 'column'.");
        var aggregation = AggregationOf(spec, path);
        var measure = Checked(new FigureMeasure(data, column, aggregation ?? Aggregation.Sum, WhereOf(spec, path, data, shape, null).Kept), shapes, path);
        var divisor = PerOf(spec, path, measure, shapes);
        var figure = new FigurePart(measure, divisor is null ? null : Under(divisor, measure));
        var compare = ComparesOf(spec, path, figure, divisor, shapes);
        var trend = TrendOf(spec, path, figure, divisor, shapes);

        // The places are the composer's to choose wherever a figure may have some (ADR-0342).
        var format = ShapedGrid.IntegerFormat;
        if (spec.TryGetProperty("format", out var written))
        {
            if (written.ValueKind != JsonValueKind.String)
                throw new BoardRefusedException($"{path}.format", "A figure's format is an Excel format code, as text.");
            format = written.GetString()!;
            if (!FormatCode.TryParse(format, out var code, out var reason))
                throw new BoardRefusedException($"{path}.format", $"The format code \"{format}\" {reason}.");
            if (code.IsDate)
                throw new BoardRefusedException($"{path}.format", $"A figure is a number, and \"{format}\" formats dates.");
        }
        else if (compare.Prepend(figure).FirstOrDefault(one => !IsWhole(one, shapes)) is { } places)
        {
            throw new BoardRefusedException($"{path}.format", $"{NameOf(places)} needs a format, such as \"#,##0\", \"0.0%\" or \"#,##0.00\": its places are chosen for "
                + "what it says, never guessed from the type (ADR-0342).");
        }
        ShapedTone? tone = null;
        if (spec.TryGetProperty("tone", out var toned))
        {
            tone = (toned.ValueKind == JsonValueKind.String ? toned.GetString() : null) switch
            {
                "sign" => ShapedTone.Sign,
                "negative" => ShapedTone.Negative,
                _ => throw new BoardRefusedException($"{path}.tone", "A tone is \"sign\", a gain and a loss each toned, or \"negative\", a loss alone."),
            };
        }
        return new FigureSpecReading(figure, format, tone, compare, trend);
    }

    /// <summary>The inputs a figure and its parts read, in the order first named.</summary>
    public static IReadOnlyList<string> InputsOf(FigureSpecReading figure) =>
        [.. figure.Compare.Prepend<FigurePart>(figure).SelectMany(part => part.Per is { } per ? [part.Data, per.Data] : new[] { part.Data }).Distinct(StringComparer.Ordinal)];

    /// <summary>What a figure is, in words: <c>Sum of pnl</c>, or <c>Sum of profit / Sum of revenue</c>.</summary>
    public static string NameOf(FigurePart figure) => figure.Per is { } per ? $"{MeasureName(figure)} / {MeasureName(per)}" : MeasureName(figure);

    /// <summary>What a measure is, in words: <c>Sum of pnl</c>.</summary>
    public static string MeasureName(FigureMeasure measure) => $"{measure.Aggregation} of {measure.Column}";

    /// <summary>What a figure's conditions keep, in words: <c>desk: Rates, FX; day: 2026-10-01 to 2026-12-31</c>; empty
    /// for none.</summary>
    public static string WhereText(IReadOnlyList<FigureCondition> where) => string.Join("; ", where.Select(condition =>
    {
        switch (condition)
        {
            case FigureList list:
                var more = list.Values.Count - Listed;
                return $"{list.Column}: {string.Join(", ", list.Values.Take(Listed).Select(ValueText))}{(more > 0 ? string.Create(CultureInfo.InvariantCulture, $" and {more} more") : "")}";
            case FigureRange { From: null, To: { } to } range:
                return $"{range.Column}: up to {ValueText(to.Value)}";
            case FigureRange { From: { } from, To: null } range:
                return $"{range.Column}: from {ValueText(from.Value)}";
            case FigureRange { From: { } from, To: { } to } range:
                var (first, last) = (ValueText(from.Value), ValueText(to.Value));
                return first == last ? $"{range.Column}: {first}" : $"{range.Column}: {first} to {last}";
            default:
                throw new InvalidOperationException($"Internal: a condition of the type {condition.GetType().Name}.");
        }
    }));

    /// <summary>What a trend is drawn along, in words: <c>day by month</c>, or <c>lots</c>.</summary>
    public static string TrendAxis(string by, TrendPeriod? every) => every is { } period ? $"{by} by {Written(period)}" : by;

    /// <summary>A period as a Board writes it.</summary>
    public static string Written(TrendPeriod every) => JsonNamingPolicy.CamelCase.ConvertName(every.ToString());

    /// <summary>A difference's tone as a Board writes it.</summary>
    public static string Written(DifferenceTone tone) => JsonNamingPolicy.CamelCase.ConvertName(tone.ToString());

    /// <summary>An Aggregation as a Board writes it.</summary>
    public static string Written(Aggregation aggregation) => JsonNamingPolicy.CamelCase.ConvertName(aggregation.ToString());

    private static string ValueText(object? value) => value switch
    {
        null => "(blank)",
        string text => text,
        bool flag => flag ? "true" : "false",
        double number => number.ToString("R", CultureInfo.InvariantCulture),
        decimal number => number.ToString(CultureInfo.InvariantCulture),
        long number => number.ToString(CultureInfo.InvariantCulture),
        DateTime date => BoardSpec.DayText(date),
        _ => throw new InvalidOperationException($"Internal: {value.GetType().Name} is no value a Snapshot holds."),
    };

    // The member's text, null where it is missing, empty or not text; whether it is there at all.
    private static string? Text(JsonElement spec, string member, out bool written)
    {
        written = spec.TryGetProperty(member, out var value);
        return written && value.ValueKind == JsonValueKind.String && value.GetString() is { Length: > 0 } text ? text : null;
    }

    private static DataShape InputOf(string name, string path, Func<string, DataShape?> shapes) =>
        shapes(name) ?? throw new BoardRefusedException(path, $"The figure reads input '{name}', which the Board does not declare.");

    private static Aggregation? AggregationOf(JsonElement spec, string path)
    {
        if (!spec.TryGetProperty("aggregation", out var value))
            return null;
        var named = value.ValueKind == JsonValueKind.String ? value.GetString() : null;
        foreach (var aggregation in Aggregations)
        {
            if (Written(aggregation) == named)
                return aggregation;
        }
        throw new BoardRefusedException($"{path}.aggregation", $"An aggregation is one of {string.Join(", ", Aggregations.Select(Written))}.");
    }

    // A measure whose column its input declares, and whose Aggregation the column's kind has: text, a date and a Boolean
    // are counted and are never a number (ADR-0060), so a sum of one would be a 0 nobody meant.
    private static FigureMeasure Checked(FigureMeasure measure, Func<string, DataShape?> shapes, string path)
    {
        if (!shapes(measure.Data)!.TryGetColumn(measure.Column, out var declared))
            throw new BoardRefusedException($"{path}.column", $"The figure summarises column '{measure.Column}', which input '{measure.Data}' does not declare.");
        if (!IsNumber(declared.Kind) && measure.Aggregation != Aggregation.Count)
            throw new BoardRefusedException($"{path}.aggregation", $"Column '{measure.Column}' is {BoardInput.NameOf(declared.Kind)}, and only its 'count' is a figure.");
        if (measure.Aggregation == Aggregation.Sum && declared.Computed is { IsRatio: true } ratio)
        {
            throw new BoardRefusedException($"{path}.aggregation",
                $"The figure sums '{measure.Column}', which divides by {Words.Quoted(ratio.DividesBy)}, and a sum of ratios is no figure; divide the sums instead, with 'per'.");
        }
        return measure;
    }

    internal static bool IsNumber(SnapshotKind kind) => kind is SnapshotKind.Decimal or SnapshotKind.Integer or SnapshotKind.Double;

    private static bool IsWhole(FigurePart figure, Func<string, DataShape?> shapes)
    {
        if (figure.Per is not null)
            return false;
        if (figure.Aggregation is Aggregation.Count or Aggregation.CountNumbers)
            return true;
        return shapes(figure.Data)!.TryGetColumn(figure.Column, out var declared) && declared.Kind == SnapshotKind.Integer
            && figure.Aggregation is Aggregation.Sum or Aggregation.Max or Aggregation.Min or Aggregation.Product;
    }

    /// <summary>What a part of the spec says of itself; what it leaves out is another measure's.</summary>
    private sealed record Difference(string? Data, string? Column, Aggregation? Aggregation, Where Where);

    /// <param name="Kept">The conditions written.</param>
    /// <param name="Lifted">The columns whose condition it lifts, written <c>null</c>.</param>
    private sealed record Where(IReadOnlyList<FigureCondition> Kept, IReadOnlyList<string> Lifted)
    {
        public static Where Nowhere { get; } = new([], []);
    }

    /// <summary>The measure <paramref name="difference"/> is beside <paramref name="measure"/>. Over the same input the
    /// measure's conditions stand but on the columns it names; over another, whose columns are its own, none does
    /// (ADR-0760, section 4).</summary>
    private static FigureMeasure Under(Difference difference, FigureMeasure measure)
    {
        var data = difference.Data ?? measure.Data;
        var where = difference.Where;
        var standing = data == measure.Data
            ? measure.Where.Where(c => !where.Lifted.Contains(c.Column) && !where.Kept.Any(k => k.Column == c.Column))
            : [];
        return new FigureMeasure(data, difference.Column ?? measure.Column, difference.Aggregation ?? measure.Aggregation, [.. standing, .. where.Kept]);
    }

    private static Difference DifferenceOf(JsonElement spec, string path, string noun, FigureMeasure measure, Func<string, DataShape?> shapes)
    {
        var data = Text(spec, "data", out var written);
        if (written && data is null)
            throw new BoardRefusedException($"{path}.data", $"{noun} over another input names it in 'data'.");
        var input = data ?? measure.Data;
        var shape = InputOf(input, $"{path}.data", shapes);
        var column = Text(spec, "column", out written);
        if (written && column is null)
            throw new BoardRefusedException($"{path}.column", $"{noun} of another column names it in 'column'.");
        var difference = new Difference(data, column, AggregationOf(spec, path), WhereOf(spec, path, input, shape, input == measure.Data ? measure.Where : []));
        Checked(Under(difference, measure), shapes, path);
        return difference;
    }

    private static bool Differs(Difference difference, FigureMeasure measure) =>
        (difference.Data is { } data && data != measure.Data) || difference.Column is not null || difference.Aggregation is not null
            || difference.Where.Kept.Count > 0 || difference.Where.Lifted.Count > 0;

    private static Difference? PerOf(JsonElement spec, string at, FigureMeasure measure, Func<string, DataShape?> shapes)
    {
        if (!spec.TryGetProperty("per", out var per))
            return null;
        var path = $"{at}.per";
        const string noun = "A figure's 'per'";
        if (per.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, $"{noun}, what it is divided by, is an object.");
        BoardSpec.Members(per, PerKeys, path, noun);
        var difference = DifferenceOf(per, path, noun, measure, shapes);
        if (!Differs(difference, measure))
            throw new BoardRefusedException(path, $"{noun} says what differs from the figure: its 'column', 'aggregation', 'where' or 'data'.");
        return difference;
    }

    private static List<FigureComparison> ComparesOf(JsonElement spec, string at, FigurePart figure, Difference? divisor, Func<string, DataShape?> shapes)
    {
        if (!spec.TryGetProperty("compare", out var compare))
            return [];
        var path = $"{at}.compare";
        if (compare.ValueKind != JsonValueKind.Array)
            return [CompareOf(compare, path, figure, divisor, shapes)];
        if (compare.GetArrayLength() == 0)
            throw new BoardRefusedException(path, "The list of comparisons is empty.");
        return [.. compare.EnumerateArray().Select((one, i) => CompareOf(one, $"{path}[{i}]", figure, divisor, shapes))];
    }

    private static FigureComparison CompareOf(JsonElement compare, string path, FigurePart figure, Difference? divisor, Func<string, DataShape?> shapes)
    {
        const string noun = "A comparison";
        if (compare.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, $"{noun} is an object, or a list of them.");
        BoardSpec.Members(compare, CompareKeys, path, noun);
        if (Text(compare, "label", out _) is not { } label)
            throw new BoardRefusedException($"{path}.label", "A comparison says what it is with, such as Budget, in 'label'.");
        var difference = DifferenceOf(compare, path, noun, figure, shapes);
        var measure = Under(difference, figure);
        var own = PerOf(compare, path, measure, shapes);
        if (own is null && !Differs(difference, figure))
            throw new BoardRefusedException(path, $"{noun} says what differs from the figure: its 'column', 'aggregation', 'per', 'where' or 'data'.");
        // The same figure over other rows is divided as the figure is; one of another column or input is a figure of its own.
        var per = own ?? (difference.Column is null && measure.Data == figure.Data ? divisor : null);
        DifferenceTone? tone = null;
        if (compare.TryGetProperty("tone", out var toned))
        {
            tone = (toned.ValueKind == JsonValueKind.String ? toned.GetString() : null) switch
            {
                "sign" => DifferenceTone.Sign,
                "negative" => DifferenceTone.Negative,
                "reversed" => DifferenceTone.Reversed,
                _ => throw new BoardRefusedException($"{path}.tone",
                    "A comparison's tone is \"sign\", a rise and a fall each toned, \"negative\", a fall alone, or \"reversed\", a rise as a loss and a fall as a gain."),
            };
        }
        return new FigureComparison(measure, per is null ? null : Under(per, measure), label, tone);
    }

    private static FigureTrend? TrendOf(JsonElement spec, string at, FigurePart figure, Difference? divisor, Func<string, DataShape?> shapes)
    {
        if (!spec.TryGetProperty("trend", out var trend))
            return null;
        var path = $"{at}.trend";
        if (trend.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "A figure's trend is an object.");
        BoardSpec.Members(trend, TrendKeys, path, "A figure's trend");
        if (Text(trend, "by", out _) is not { } by)
            throw new BoardRefusedException($"{path}.by", "A trend names the column it is drawn along in 'by'.");
        var measure = Under(new Difference(null, null, null, WhereOf(trend, path, figure.Data, InputOf(figure.Data, at, shapes), figure.Where)), figure);
        var per = divisor is null ? null : Under(divisor, measure);
        var kinds = new List<SnapshotKind>();
        foreach (var input in per is null ? [measure.Data] : new[] { measure.Data, per.Data })
        {
            if (!InputOf(input, at, shapes).TryGetColumn(by, out var declared))
                throw new BoardRefusedException($"{path}.by", $"The trend is drawn along column '{by}', which input '{input}' does not declare.");
            kinds.Add(declared.Kind);
        }
        var kind = kinds[0];
        if (kinds.Any(one => one != kind))
            throw new BoardRefusedException($"{path}.by", $"The trend is drawn along column '{by}', which the figure's inputs declare as {string.Join(" and ", kinds.Select(BoardInput.NameOf))}.");
        return new FigureTrend(measure, per, by, kind, EveryOf(trend, path, by, kind));
    }

    /// <summary>What <paramref name="trend"/>, standing at <paramref name="path"/>, takes the column <paramref name="by"/> it runs along by: a
    /// date's period, the day unless written, and null for a number or a text.</summary>
    public static TrendPeriod? EveryOf(JsonElement trend, string path, string by, SnapshotKind kind)
    {
        if (kind == SnapshotKind.Boolean)
            throw new BoardRefusedException($"{path}.by", $"Column '{by}' is boolean, and a trend is drawn along a date, a number or text.");
        if (!trend.TryGetProperty("every", out var written))
            return kind == SnapshotKind.Date ? TrendPeriod.Day : null;
        var at = Array.FindIndex(Periods, one => written.ValueKind == JsonValueKind.String && Written(one) == written.GetString());
        if (at < 0)
            throw new BoardRefusedException($"{path}.every", $"A trend's 'every' is one of {string.Join(", ", Periods.Select(Written))}.");
        return kind == SnapshotKind.Date ? Periods[at] : throw new BoardRefusedException($"{path}.every", $"Column '{by}' is {BoardInput.NameOf(kind)}, and 'every' groups dates.");
    }

    // The conditions `where` writes, and the columns whose condition among `lifts` it lifts, written null; the figure's
    // own has none to lift, `lifts` null.
    private static Where WhereOf(JsonElement spec, string at, string data, DataShape shape, IReadOnlyList<FigureCondition>? lifts, string of = "figure")
    {
        var memberName = of == "look" ? "when" : "where";
        if (!spec.TryGetProperty(memberName, out var where))
            return Where.Nowhere;
        var path = $"{at}.{memberName}";
        if (where.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, $"A {of}'s '{memberName}' is an object of columns, each with the values or the range it keeps.");
        var kept = new List<FigureCondition>();
        var lifted = new List<string>();
        foreach (var member in where.EnumerateObject())
        {
            var (name, written) = (member.Name, member.Value);
            if (!shape.TryGetColumn(name, out var declared))
                throw new BoardRefusedException($"{path}.{name}", $"The {of} keeps rows by column '{name}', which input '{data}' does not declare.");
            var kind = declared.Kind;
            if (written.ValueKind == JsonValueKind.Null && lifts is not null)
            {
                if (!lifts.Any(condition => condition.Column == name))
                    throw new BoardRefusedException($"{path}.{name}", $"A null lifts the figure's condition on a column, and it has none on '{name}'.");
                lifted.Add(name);
            }
            else if (written.ValueKind == JsonValueKind.Array)
            {
                if (kind == SnapshotKind.Date)
                {
                    throw new BoardRefusedException($"{path}.{name}",
                        $"Column '{name}' is a date and is kept by a range, {{\"from\": …, \"to\": …}}, both ends included; one day is from it to it.");
                }
                if (written.GetArrayLength() == 0)
                    throw new BoardRefusedException($"{path}.{name}", $"The list of values kept of column '{name}' is empty, so no row would be.");
                kept.Add(new FigureList(name, kind, [.. written.EnumerateArray().Select((value, i) =>
                    value.ValueKind == JsonValueKind.Null ? null : ValueOf(value, name, kind, $"{path}.{name}[{i}]"))]));
            }
            else
            {
                kept.Add(RangeOf(written, name, kind, path));
            }
        }
        return new Where(kept, lifted);
    }

    /// <summary>What a grid's <c>where</c> keeps (ADR-0807), read as a figure's is; empty where it writes none.</summary>
    internal static IReadOnlyList<FigureCondition> GridWhere(JsonElement spec, string at, string data, DataShape shape) =>
        WhereOf(spec, at, data, shape, null, "grid").Kept;

    /// <summary>What a look's <c>when</c> holds on (ADR-0896), read as a grid's <c>where</c> is; empty where it writes none.</summary>
    internal static IReadOnlyList<FigureCondition> HighlightWhere(JsonElement spec, string at, string data, DataShape shape) =>
        WhereOf(spec, at, data, shape, null, "look").Kept;

    private static FigureRange RangeOf(JsonElement written, string name, SnapshotKind kind, string path)
    {
        var ranged = IsNumber(kind) || kind == SnapshotKind.Date;
        if (written.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException($"{path}.{name}", $"What is kept of column '{name}' is a list of values{(ranged ? ", or a range, {\"from\": …, \"to\": …}" : "")}.");
        if (!ranged)
            throw new BoardRefusedException($"{path}.{name}", $"Column '{name}' is {BoardInput.NameOf(kind)} and is kept by a list of values; a number or a date takes a range.");
        BoardSpec.Members(written, RangeKeys, $"{path}.{name}", $"The range of column '{name}'");
        var (from, to) = (EndOf(written, "from", name, kind, path), EndOf(written, "to", name, kind, path));
        if (from is null && to is null)
            throw new BoardRefusedException($"{path}.{name}", $"The range of column '{name}' has a 'from', a 'to' or both.");
        var range = new FigureRange(name, kind, from, to);
        if (from is not null && to is not null && !range.Range.Keeps(from.Value))
            throw new BoardRefusedException($"{path}.{name}", $"No value lies from {ValueText(from.Value)} to {ValueText(to.Value)}.");
        return range;
    }

    private static FigureBound? EndOf(JsonElement range, string end, string column, SnapshotKind kind, string path)
    {
        if (!range.TryGetProperty(end, out var written))
            return null;
        var at = $"{path}.{column}.{end}";
        if (written.ValueKind == JsonValueKind.Null)
            throw new BoardRefusedException(at, $"The range of column '{column}' leaves out '{end}' where it has none; it is not null.");
        var value = ValueOf(written, column, kind, at);
        if (value is double number && !double.IsFinite(number))
            throw new BoardRefusedException(at, $"The range of column '{column}' ends at a number or a date.");
        return new FigureBound(value, value is DateTime && written.GetString()!.Length == "yyyy-MM-dd".Length);
    }

    // A value written for a column, read by its declared kind as data written in JSON is (ADR-0341): through the reader of
    // that data, so that a figure and a table never read one spelling two ways.
    private static object ValueOf(JsonElement value, string column, SnapshotKind kind, string path)
    {
        var input = new BoardInput("where", [new DataShapeColumn(column, kind)]);
        try
        {
            var read = input.FromJson($"[{{{JsonSerializer.Serialize(column)}:{value.GetRawText()}}}]");
            return read.ValueAt(read.Rows[0], read.Columns[0]) ?? throw new InvalidOperationException($"Internal: a value written for column '{column}' was read as a Blank.");
        }
        catch (BoardRefusedException refused)
        {
            var said = $"Input 'where', row 1, column '{column}': ";
            if (!refused.Message.StartsWith(said, StringComparison.Ordinal))
                throw;
            throw new BoardRefusedException(path, $"Column '{column}': {refused.Message[said.Length..]}");
        }
    }
}
