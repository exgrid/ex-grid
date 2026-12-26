using System.Text.Json;

namespace ExPivot.Engine;

/// <summary>What a Conditional Format sets on a cell where it holds (ADR-0913), at least one part. A colour is written
/// <c>#RRGGBB</c>.</summary>
public sealed record PivotConditionalLook
{
    private readonly string? _fontColour;
    private readonly string? _fill;

    /// <summary>The text's colour, or null for the cell's own.</summary>
    public string? FontColour
    {
        get => _fontColour;
        init => _fontColour = value is null ? null : PivotConditionalFormat.Colour(value, "'fontColour'");
    }

    /// <summary>Bold text.</summary>
    public bool Bold { get; init; }

    /// <summary>Italic text.</summary>
    public bool Italic { get; init; }

    /// <summary>A single underline.</summary>
    public bool Underline { get; init; }

    /// <summary>A line through the text.</summary>
    public bool Strikethrough { get; init; }

    /// <summary>The colour behind the text, or null for the cell's own.</summary>
    public string? Fill
    {
        get => _fill;
        init => _fill = value is null ? null : PivotConditionalFormat.Colour(value, "'fill'");
    }

    internal bool IsEmpty => FontColour is null && Fill is null && !Bold && !Italic && !Underline && !Strikethrough;
}

/// <summary>What the value of a <see cref="PivotScalePlace"/> is (ADR-0913).</summary>
public enum PivotScalePlaceKind
{
    /// <summary>The lowest figure.</summary>
    Min = 0,

    /// <summary>The highest figure.</summary>
    Max,

    /// <summary>A number.</summary>
    Number,

    /// <summary>That many percent of the way from the lowest figure to the highest.</summary>
    Percent,

    /// <summary>A percentile, as Excel's <c>PERCENTILE.INC</c> answers it.</summary>
    Percentile,
}

/// <summary>A place among a rule's figures (ADR-0913): the lowest or the highest, a number, a percent of the way between them, or
/// a percentile.</summary>
public sealed record PivotScalePlace
{
    private PivotScalePlace(PivotScalePlaceKind at, double value = 0)
    {
        At = at;
        Value = value == 0 ? 0 : value;
    }

    /// <summary>What <see cref="Value"/> is.</summary>
    public PivotScalePlaceKind At { get; }

    /// <summary>The number, the percent or the percentile; 0 for the lowest and the highest figure.</summary>
    public double Value { get; }

    /// <summary>The lowest figure.</summary>
    public static PivotScalePlace Min { get; } = new(PivotScalePlaceKind.Min);

    /// <summary>The highest figure.</summary>
    public static PivotScalePlace Max { get; } = new(PivotScalePlaceKind.Max);

    /// <summary>A number.</summary>
    public static PivotScalePlace Number(double value)
        => double.IsFinite(value) ? new(PivotScalePlaceKind.Number, value) : throw new ArgumentException("A place's 'value' is a finite number (ADR-0913).", nameof(value));

    /// <summary>That many percent, 0 to 100, of the way from the lowest figure to the highest.</summary>
    public static PivotScalePlace Percent(double value) => new(PivotScalePlaceKind.Percent, Share(value, "percent"));

    /// <summary>A percentile, 0 to 100.</summary>
    public static PivotScalePlace Percentile(double value) => new(PivotScalePlaceKind.Percentile, Share(value, "percentile"));

    private static double Share(double value, string at)
        => value is >= 0 and <= 100 ? value : throw new ArgumentOutOfRangeException(nameof(value), $"A place at a {at} is 0 to 100 (ADR-0913).");
}

/// <summary>A point of a Colour Scale (ADR-0913): a place, and the Fill of a figure there.</summary>
public sealed record PivotScalePoint
{
    /// <summary>A point at <paramref name="place"/>.</summary>
    /// <param name="place">Where it stands.</param>
    /// <param name="colour">The Fill there, <c>#RRGGBB</c>.</param>
    public PivotScalePoint(PivotScalePlace place, string colour)
    {
        ArgumentNullException.ThrowIfNull(place);
        Place = place;
        Colour = PivotConditionalFormat.Colour(colour, "A Colour Scale's point's 'colour'");
    }

    /// <summary>Where it stands.</summary>
    public PivotScalePlace Place { get; }

    /// <summary>The Fill there.</summary>
    public string Colour { get; }
}

/// <summary>Where an icon after the first begins (ADR-0913): a number, a percent or a percentile.</summary>
public sealed record PivotIconStep
{
    /// <summary>An icon that begins at <paramref name="place"/>.</summary>
    /// <param name="place">A number, a percent or a percentile.</param>
    /// <param name="orEqual">False for one that begins above the place and not at it.</param>
    public PivotIconStep(PivotScalePlace place, bool orEqual = true)
    {
        ArgumentNullException.ThrowIfNull(place);
        if (place.At is PivotScalePlaceKind.Min or PivotScalePlaceKind.Max)
            throw new ArgumentException("An Icon Set's step stands at a number, a percent or a percentile (ADR-0913).", nameof(place));
        Place = place;
        OrEqual = orEqual;
    }

    /// <summary>Where it begins.</summary>
    public PivotScalePlace Place { get; }

    /// <summary>Whether it begins at the place, not only above it.</summary>
    public bool OrEqual { get; }
}

/// <summary>
/// A Conditional Format of a Value Field (ADR-0913): a rule that gives a figure of the report a look by what it is, held in the
/// Pivot Layout (<see cref="PivotValueField.ConditionalFormats"/>) as numbers and never a Formula. Immutable; equal when every
/// setting is.
/// </summary>
public abstract class PivotConditionalFormat : IEquatable<PivotConditionalFormat>
{
    private string? _text;

    private protected PivotConditionalFormat()
    {
    }

    /// <summary>Whether it is over every cell of the Value Field, the totals too, and not over the cells under no total
    /// alone.</summary>
    public bool AllCells { get; init; }

    // One text for two alike, which equality is told by.
    private string Text => _text ??= PivotConditionalFormatJson.Text(this);

    /// <inheritdoc />
    public bool Equals(PivotConditionalFormat? other) => other is not null && (ReferenceEquals(this, other) || Text == other.Text);

    /// <inheritdoc />
    public sealed override bool Equals(object? obj) => Equals(obj as PivotConditionalFormat);

    /// <inheritdoc />
    public sealed override int GetHashCode() => StringComparer.Ordinal.GetHashCode(Text);

    /// <summary>The rule as a layout's JSON writes it.</summary>
    public sealed override string ToString() => Text;

    internal static string Colour(string value, string what)
        => value is ['#', _, _, _, _, _, _] && value.AsSpan(1).IndexOfAnyExcept(HexDigits) < 0 ? value.ToUpperInvariant()
            : throw new ArgumentException($"{what} is a colour written #RRGGBB (ADR-0913).");

    private static readonly System.Buffers.SearchValues<char> HexDigits = System.Buffers.SearchValues.Create("0123456789ABCDEFabcdef");

    private protected static double Finite(double value, string what)
        => double.IsFinite(value) ? value == 0 ? 0 : value : throw new ArgumentException($"{what} is a finite number (ADR-0913).");

    private protected static PivotConditionalLook Checked(PivotConditionalLook look)
    {
        ArgumentNullException.ThrowIfNull(look);
        return !look.IsEmpty ? look
            : throw new ArgumentException("A Conditional Format's 'look' sets a part at least: a colour, bold, italic, underline, strikethrough or a Fill (ADR-0913).");
    }
}

/// <summary>Holds where the figure compares so with one number, or with two for <see cref="PivotValueComparison.Between"/> and
/// <see cref="PivotValueComparison.NotBetween"/> (ADR-0913).</summary>
public sealed class PivotCellRule : PivotConditionalFormat
{
    /// <summary>Compares each figure.</summary>
    /// <param name="comparison">One of Excel's eight; not Top 10's two.</param>
    /// <param name="operand">The number a figure is compared with.</param>
    /// <param name="look">The look where it holds.</param>
    /// <param name="operand2">The second number, for the two that take one alone.</param>
    public PivotCellRule(PivotValueComparison comparison, double operand, PivotConditionalLook look, double? operand2 = null)
    {
        if (!Enum.IsDefined(comparison) || comparison is PivotValueComparison.Top or PivotValueComparison.Bottom)
            throw new ArgumentOutOfRangeException(nameof(comparison), "Not a comparison of a Conditional Format (ADR-0913).");
        var takesTwo = comparison is PivotValueComparison.Between or PivotValueComparison.NotBetween;
        if (takesTwo != operand2 is not null)
            throw new ArgumentException($"'{PivotLayoutJson.Name(comparison)}' compares with {(takesTwo ? "two numbers" : "one number")} (ADR-0913).");
        Comparison = comparison;
        Operand = Finite(operand, "'operand'");
        Operand2 = operand2 is { } second ? Finite(second, "'operand2'") : null;
        Look = Checked(look);
    }

    /// <summary>How a figure is compared.</summary>
    public PivotValueComparison Comparison { get; }

    /// <summary>The number it is compared with.</summary>
    public double Operand { get; }

    /// <summary>The second number, or null where the comparison takes one.</summary>
    public double? Operand2 { get; }

    /// <summary>The look where it holds.</summary>
    public PivotConditionalLook Look { get; }
}

/// <summary>Holds where the figure is among the highest, or the lowest, of the rule's figures (ADR-0913).</summary>
public sealed class PivotTopRule : PivotConditionalFormat
{
    /// <summary>The highest figures.</summary>
    /// <param name="count">How many, 1 to 1000, or what percent of them, 1 to 100.</param>
    /// <param name="look">The look where it holds.</param>
    /// <param name="percent">Whether <paramref name="count"/> is a percent of the figures.</param>
    /// <param name="bottom">Whether it is the lowest figures.</param>
    public PivotTopRule(int count, PivotConditionalLook look, bool percent = false, bool bottom = false)
    {
        var most = percent ? 100 : 1000;
        if (count < 1 || count > most)
            throw new ArgumentOutOfRangeException(nameof(count), $"'count' is a whole number from 1 to {most} (ADR-0913).");
        Count = count;
        Look = Checked(look);
        Percent = percent;
        Bottom = bottom;
    }

    /// <summary>How many figures, or what percent of them.</summary>
    public int Count { get; }

    /// <summary>Whether <see cref="Count"/> is a percent of the figures.</summary>
    public bool Percent { get; }

    /// <summary>Whether it is the lowest figures.</summary>
    public bool Bottom { get; }

    /// <summary>The look where it holds.</summary>
    public PivotConditionalLook Look { get; }
}

/// <summary>Holds where the figure is above, or below, the average of the rule's figures (ADR-0913).</summary>
public sealed class PivotAverageRule : PivotConditionalFormat
{
    /// <summary>The figures above the average.</summary>
    /// <param name="look">The look where it holds.</param>
    /// <param name="below">Whether it is the figures below the average.</param>
    /// <param name="orEqual">Whether a figure equal to the average is one of them.</param>
    public PivotAverageRule(PivotConditionalLook look, bool below = false, bool orEqual = false)
    {
        Look = Checked(look);
        Below = below;
        OrEqual = orEqual;
    }

    /// <summary>Whether it is the figures below the average.</summary>
    public bool Below { get; }

    /// <summary>Whether a figure equal to the average is one of them.</summary>
    public bool OrEqual { get; }

    /// <summary>The look where it holds.</summary>
    public PivotConditionalLook Look { get; }
}

/// <summary>Holds where the cell shows an Error Value (ADR-0913).</summary>
public sealed class PivotErrorRule : PivotConditionalFormat
{
    /// <summary>The cells that show an Error Value.</summary>
    /// <param name="look">The look where it holds.</param>
    public PivotErrorRule(PivotConditionalLook look) => Look = Checked(look);

    /// <summary>The look where it holds.</summary>
    public PivotConditionalLook Look { get; }
}

/// <summary>A Fill on every figure, between the colours of two or three points (ADR-0913).</summary>
public sealed class PivotColourScaleRule : PivotConditionalFormat
{
    /// <summary>A Colour Scale of the points given, the lowest first.</summary>
    /// <param name="points">Two points or three.</param>
    public PivotColourScaleRule(IReadOnlyList<PivotScalePoint> points)
    {
        ArgumentNullException.ThrowIfNull(points);
        if (points.Count is < 2 or > 3)
            throw new ArgumentException("A Colour Scale has two points or three (ADR-0913).");
        if (points.Where((point, i) => (point.Place.At == PivotScalePlaceKind.Min && i > 0) || (point.Place.At == PivotScalePlaceKind.Max && i < points.Count - 1)).Any())
            throw new ArgumentException("A Colour Scale's lowest figure is its first point, and its highest the last (ADR-0913).");
        Points = [.. points];
    }

    /// <summary>The points, the lowest first.</summary>
    public IReadOnlyList<PivotScalePoint> Points { get; }
}

/// <summary>A bar on every figure, as long as it is large (ADR-0913).</summary>
public sealed class PivotDataBarRule : PivotConditionalFormat
{
    private readonly PivotScalePlace? _min;
    private readonly PivotScalePlace? _max;
    private readonly string? _negativeColour;

    /// <summary>Bars of a colour.</summary>
    /// <param name="colour">The colour, <c>#RRGGBB</c>.</param>
    public PivotDataBarRule(string colour)
    {
        ArgumentNullException.ThrowIfNull(colour);
        BarColour = Colour(colour, "'colour'");
    }

    /// <summary>The colour of the bar.</summary>
    public string BarColour { get; }

    /// <summary>The colour of a negative figure's bar, or null for the positive one's.</summary>
    public string? NegativeColour
    {
        get => _negativeColour;
        init => _negativeColour = value is null ? null : Colour(value, "'negativeColour'");
    }

    /// <summary>Whether the bar thins out towards its tip; it does unless false.</summary>
    public bool Gradient { get; init; } = true;

    /// <summary>The end the shortest bar stands for, or null for the lowest figure or 0, whichever is lower. Never the highest
    /// figure.</summary>
    public PivotScalePlace? Min
    {
        get => _min;
        init => _min = value?.At == PivotScalePlaceKind.Max ? throw WrongEnd() : value;
    }

    /// <summary>The end the longest bar stands for, or null for the highest figure or 0, whichever is higher. Never the lowest
    /// figure.</summary>
    public PivotScalePlace? Max
    {
        get => _max;
        init => _max = value?.At == PivotScalePlaceKind.Min ? throw WrongEnd() : value;
    }

    /// <summary>Whether the figure is shown over the bar; it is unless false.</summary>
    public bool ShowsValue { get; init; } = true;

    private static ArgumentException WrongEnd() => new("A Data Bar's shortest bar is not the highest figure's, nor its longest the lowest's (ADR-0913).");
}

/// <summary>An icon on every figure, by the step it has reached (ADR-0913).</summary>
public sealed class PivotIconSetRule : PivotConditionalFormat
{
    internal static readonly string[] Sets =
    [
        "3Arrows", "3ArrowsGray", "3Flags", "3TrafficLights1", "3TrafficLights2", "3Signs", "3Symbols", "3Symbols2",
        "4Arrows", "4ArrowsGray", "4RedToBlack", "4Rating", "4TrafficLights",
        "5Arrows", "5ArrowsGray", "5Rating", "5Quarters",
        "3Stars", "3Triangles", "5Boxes",
    ];

    /// <summary>The icons of a set.</summary>
    /// <param name="set">The icon set, by the name Excel's file gives it: <c>3Arrows</c>, <c>5Quarters</c>.</param>
    /// <param name="steps">Where each icon after the first begins, the second's first; equal parts of 100 percent when left out,
    /// as Excel starts.</param>
    public PivotIconSetRule(string set, IReadOnlyList<PivotIconStep>? steps = null)
    {
        ArgumentNullException.ThrowIfNull(set);
        if (!Sets.Contains(set))
            throw new ArgumentException($"'{set}' is not an icon set (ADR-0913).");
        Set = set;
        var count = set[0] - '0';
        if (steps is not null && steps.Count != count - 1)
            throw new ArgumentException($"An Icon Set of {count} icons has {count - 1} steps (ADR-0913).");
        Steps = steps is not null ? [.. steps]
            : [.. Enumerable.Range(1, count - 1).Select(i => new PivotIconStep(PivotScalePlace.Percent(Math.Floor((100.0 * i / count) + 0.5))))];
    }

    /// <summary>The icon sets, by the names Excel's file gives them; each begins with how many icons it has.</summary>
    public static IReadOnlyList<string> IconSets { get; } = System.Array.AsReadOnly(Sets);

    /// <summary>The icon set.</summary>
    public string Set { get; }

    /// <summary>Where each icon after the first begins, the lowest figures having the first.</summary>
    public IReadOnlyList<PivotIconStep> Steps { get; }

    /// <summary>Whether the highest figures take the set's first icon.</summary>
    public bool Reversed { get; init; }

    /// <summary>Whether the figure is shown beside the icon; it is unless false.</summary>
    public bool ShowsValue { get; init; } = true;
}

/// <summary>A Conditional Format as a Pivot Layout's JSON writes it (ADR-0913), the Script Core's
/// <c>layout/conditional-format.ts</c> member for member.</summary>
internal static class PivotConditionalFormatJson
{
    private static readonly string[] Places = ["min", "max", "number", "percent", "percentile"];

    public static string Text(PivotConditionalFormat rule)
    {
        using var buffer = new MemoryStream();
        using (var json = new Utf8JsonWriter(buffer))
            Write(json, rule);
        return System.Text.Encoding.UTF8.GetString(buffer.ToArray());
    }

    public static void Write(Utf8JsonWriter json, PivotConditionalFormat rule)
    {
        json.WriteStartObject();
        switch (rule)
        {
            case PivotCellRule cell:
                json.WriteString("kind", "cell");
                json.WriteString("comparison", PivotLayoutJson.Name(cell.Comparison));
                json.WriteNumber("operand", cell.Operand);
                if (cell.Operand2 is { } second)
                    json.WriteNumber("operand2", second);
                WriteLook(json, cell.Look);
                break;
            case PivotTopRule top:
                json.WriteString("kind", "top");
                json.WriteNumber("count", top.Count);
                WriteIf(json, "percent", top.Percent, true);
                WriteIf(json, "bottom", top.Bottom, true);
                WriteLook(json, top.Look);
                break;
            case PivotAverageRule average:
                json.WriteString("kind", "average");
                WriteIf(json, "below", average.Below, true);
                WriteIf(json, "orEqual", average.OrEqual, true);
                WriteLook(json, average.Look);
                break;
            case PivotErrorRule error:
                json.WriteString("kind", "error");
                WriteLook(json, error.Look);
                break;
            case PivotColourScaleRule scale:
                json.WriteString("kind", "colourScale");
                json.WriteStartArray("points");
                foreach (var point in scale.Points)
                {
                    json.WriteStartObject();
                    WritePlace(json, point.Place);
                    json.WriteString("colour", point.Colour);
                    json.WriteEndObject();
                }
                json.WriteEndArray();
                break;
            case PivotDataBarRule bar:
                json.WriteString("kind", "dataBar");
                json.WriteString("colour", bar.BarColour);
                if (bar.NegativeColour is not null)
                    json.WriteString("negativeColour", bar.NegativeColour);
                WriteIf(json, "gradient", !bar.Gradient, false);
                WriteEnd(json, "min", bar.Min);
                WriteEnd(json, "max", bar.Max);
                WriteIf(json, "showsValue", !bar.ShowsValue, false);
                break;
            case PivotIconSetRule icons:
                json.WriteString("kind", "iconSet");
                json.WriteString("set", icons.Set);
                json.WriteStartArray("steps");
                foreach (var step in icons.Steps)
                {
                    json.WriteStartObject();
                    WritePlace(json, step.Place);
                    WriteIf(json, "orEqual", !step.OrEqual, false);
                    json.WriteEndObject();
                }
                json.WriteEndArray();
                WriteIf(json, "reversed", icons.Reversed, true);
                WriteIf(json, "showsValue", !icons.ShowsValue, false);
                break;
            default:
                throw new ArgumentException($"Internal: {rule.GetType().Name} is not a Conditional Format this writer knows.", nameof(rule));
        }
        if (rule.AllCells)
            json.WriteString("cells", "all");
        json.WriteEndObject();
    }

    private static void WriteIf(Utf8JsonWriter json, string name, bool isWritten, bool value)
    {
        if (isWritten)
            json.WriteBoolean(name, value);
    }

    private static void WriteLook(Utf8JsonWriter json, PivotConditionalLook look)
    {
        json.WriteStartObject("look");
        if (look.FontColour is not null)
            json.WriteString("fontColour", look.FontColour);
        WriteIf(json, "bold", look.Bold, true);
        WriteIf(json, "italic", look.Italic, true);
        WriteIf(json, "underline", look.Underline, true);
        WriteIf(json, "strikethrough", look.Strikethrough, true);
        if (look.Fill is not null)
            json.WriteString("fill", look.Fill);
        json.WriteEndObject();
    }

    private static void WritePlace(Utf8JsonWriter json, PivotScalePlace place)
    {
        json.WriteString("at", Places[(int)place.At]);
        if (place.At is not (PivotScalePlaceKind.Min or PivotScalePlaceKind.Max))
            json.WriteNumber("value", place.Value);
    }

    private static void WriteEnd(Utf8JsonWriter json, string name, PivotScalePlace? place)
    {
        if (place is null)
            return;
        json.WriteStartObject(name);
        WritePlace(json, place);
        json.WriteEndObject();
    }

    /// <summary>A rule read back; one this reader cannot judge whole is refused with a <see cref="FormatException"/>.</summary>
    public static PivotConditionalFormat Read(JsonElement json)
    {
        try
        {
            return ReadRule(json);
        }
        catch (ArgumentException error)
        {
            throw new FormatException($"'conditionalFormats' cannot be: {PivotLayoutJson.Sentence(error)}", error);
        }
    }

    private static PivotConditionalFormat ReadRule(JsonElement json)
    {
        Object(json, "A Conditional Format");
        var kind = Text(json, "kind");
        var all = Text(json, "cells") switch
        {
            null or "items" => json.TryGetProperty("cells", out var cells) && cells.ValueKind != JsonValueKind.String ? throw Cells() : false,
            "all" => true,
            _ => throw Cells(),
        };
        void Members(params string[] names) => Only(json, ["kind", "cells", .. names], $"A Conditional Format of kind '{kind}'");
        switch (kind)
        {
            case "cell":
            {
                Members("comparison", "operand", "operand2", "look");
                var name = Text(json, "comparison");
                PivotValueComparison? comparison = null;
                foreach (var candidate in Enum.GetValues<PivotValueComparison>())
                {
                    if (candidate is not (PivotValueComparison.Top or PivotValueComparison.Bottom) && PivotLayoutJson.Name(candidate) == name)
                        comparison = candidate;
                }
                if (comparison is not { } known)
                    throw new ArgumentException($"'{name ?? "undefined"}' is not a comparison of a Conditional Format (ADR-0913).");
                double? second = json.TryGetProperty("operand2", out _) ? Number(json, "operand2", "'operand2'") : null;
                return new PivotCellRule(known, Number(json, "operand", "'operand'"), Look(json), second) { AllCells = all };
            }
            case "top":
            {
                Members("count", "percent", "bottom", "look");
                var percent = Flag(json, "percent", false);
                var count = Number(json, "count", "'count'");
                return count == Math.Floor(count) && Math.Abs(count) <= 1000
                    ? new PivotTopRule((int)count, Look(json), percent, Flag(json, "bottom", false)) { AllCells = all }
                    : throw new ArgumentException($"'count' is a whole number from 1 to {(percent ? 100 : 1000)} (ADR-0913).");
            }
            case "average":
                Members("below", "orEqual", "look");
                return new PivotAverageRule(Look(json), Flag(json, "below", false), Flag(json, "orEqual", false)) { AllCells = all };
            case "error":
                Members("look");
                return new PivotErrorRule(Look(json)) { AllCells = all };
            case "colourScale":
                Members("points");
                return new PivotColourScaleRule(json.TryGetProperty("points", out var points) && points.ValueKind == JsonValueKind.Array
                    ? [.. points.EnumerateArray().Select(ReadPoint)]
                    : []) { AllCells = all };
            case "dataBar":
                Members("colour", "negativeColour", "gradient", "min", "max", "showsValue");
                return new PivotDataBarRule(ReadColour(json, "colour", "'colour'"))
                {
                    NegativeColour = json.TryGetProperty("negativeColour", out _) ? ReadColour(json, "negativeColour", "'negativeColour'") : null,
                    Gradient = Flag(json, "gradient", true),
                    Min = ReadEnd(json, "min"),
                    Max = ReadEnd(json, "max"),
                    ShowsValue = Flag(json, "showsValue", true),
                    AllCells = all,
                };
            case "iconSet":
            {
                Members("set", "steps", "reversed", "showsValue");
                var set = Text(json, "set") ?? "undefined";
                IReadOnlyList<PivotIconStep>? steps = !json.TryGetProperty("steps", out var given) ? null
                    : given.ValueKind == JsonValueKind.Array ? [.. given.EnumerateArray().Select(ReadStep)] : [];
                return new PivotIconSetRule(set, steps) { Reversed = Flag(json, "reversed", false), ShowsValue = Flag(json, "showsValue", true), AllCells = all };
            }
            default:
                throw new ArgumentException($"'{kind ?? "undefined"}' is not a kind of Conditional Format (ADR-0913).");
        }
    }

    private static ArgumentException Cells() => new("A Conditional Format's 'cells' is 'items' or 'all' (ADR-0913).");

    private static PivotConditionalLook Look(JsonElement json)
    {
        const string what = "A Conditional Format's 'look'";
        if (!json.TryGetProperty("look", out var look))
            throw new ArgumentException($"{what} is an object (ADR-0913).");
        Object(look, what);
        Only(look, ["fontColour", "bold", "italic", "underline", "strikethrough", "fill"], what);
        return new PivotConditionalLook
        {
            FontColour = look.TryGetProperty("fontColour", out _) ? ReadColour(look, "fontColour", "'fontColour'") : null,
            Bold = Flag(look, "bold", false),
            Italic = Flag(look, "italic", false),
            Underline = Flag(look, "underline", false),
            Strikethrough = Flag(look, "strikethrough", false),
            Fill = look.TryGetProperty("fill", out _) ? ReadColour(look, "fill", "'fill'") : null,
        };
    }

    private static PivotScalePoint ReadPoint(JsonElement json)
    {
        const string what = "A Colour Scale's point";
        Object(json, what);
        Only(json, ["at", "value", "colour"], what);
        return new PivotScalePoint(ReadPlace(json, what), ReadColour(json, "colour", $"{what}'s 'colour'"));
    }

    private static PivotIconStep ReadStep(JsonElement json)
    {
        const string what = "An Icon Set's step";
        Object(json, what);
        Only(json, ["at", "value", "orEqual"], what);
        return new PivotIconStep(ReadPlace(json, what), Flag(json, "orEqual", true));
    }

    private static PivotScalePlace? ReadEnd(JsonElement json, string name)
    {
        const string what = "A Data Bar's end";
        if (!json.TryGetProperty(name, out var end))
            return null;
        Object(end, what);
        Only(end, ["at", "value"], what);
        return ReadPlace(end, what);
    }

    private static PivotScalePlace ReadPlace(JsonElement json, string what)
    {
        var at = Text(json, "at");
        if (at is "min" or "max")
        {
            return json.TryGetProperty("value", out _) ? throw new ArgumentException($"{what} at '{at}' has no 'value' (ADR-0913).")
                : at == "min" ? PivotScalePlace.Min : PivotScalePlace.Max;
        }
        if (at is not ("number" or "percent" or "percentile"))
            throw new ArgumentException($"{what} stands at min, max, a number, a percent or a percentile (ADR-0913).");
        var value = Number(json, "value", $"{what}'s 'value'");
        if (at == "number")
            return PivotScalePlace.Number(value);
        if (value is < 0 or > 100)
            throw new ArgumentException($"{what} at a {at} is 0 to 100 (ADR-0913).");
        return at == "percent" ? PivotScalePlace.Percent(value) : PivotScalePlace.Percentile(value);
    }

    private static void Object(JsonElement json, string what)
    {
        if (json.ValueKind != JsonValueKind.Object)
            throw new ArgumentException($"{what} is an object (ADR-0913).");
    }

    // A member nobody reads would be a rule quietly less than what was asked for.
    private static void Only(JsonElement json, string[] names, string what)
    {
        foreach (var member in json.EnumerateObject())
        {
            if (!names.Contains(member.Name))
                throw new ArgumentException($"{what} has no '{member.Name}' (ADR-0913).");
        }
    }

    private static string? Text(JsonElement json, string name)
        => json.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static string ReadColour(JsonElement json, string name, string what)
        => PivotConditionalFormat.Colour(Text(json, name) ?? "", what);

    private static double Number(JsonElement json, string name, string what)
        => json.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && double.IsFinite(value.GetDouble()) ? value.GetDouble()
            : throw new ArgumentException($"{what} is a finite number (ADR-0913).");

    private static bool Flag(JsonElement json, string name, bool usual)
        => !json.TryGetProperty(name, out var value) ? usual
            : value.ValueKind is JsonValueKind.True or JsonValueKind.False ? value.GetBoolean()
            : throw new ArgumentException($"'{name}' is true or false (ADR-0913).");
}
