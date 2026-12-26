using System.Globalization;
using System.Text.Json;

namespace ExChart.Engine;

/// <summary>What a <see cref="Sketch"/> is (ADR-0942), in the order a chart offers them.</summary>
public enum SketchKind
{
    /// <summary>A line from one point to another.</summary>
    Line,

    /// <summary>A line with a head at its second end.</summary>
    Arrow,

    /// <summary>A line across the plot at a value, which is written on its axis.</summary>
    Level,

    /// <summary>A line through the plot at a position, which is written under it.</summary>
    Upright,

    /// <summary>A box between two corners.</summary>
    Area,

    /// <summary>A box between two points with the change in value between them, in percent as well, and how far apart they are.</summary>
    Measure,

    /// <summary>The levels a move is taken to turn back at, from its start to its end.</summary>
    Retracement,

    /// <summary>A text at a point.</summary>
    Note,
}

/// <summary>An end of a <see cref="Sketch"/>, in the data's terms (ADR-0942): a level's has a value alone, and an upright's a position alone.</summary>
public sealed record SketchEnd
{
    /// <summary>The position, in the axis' own values: a date's day number with its time (<see cref="ChartAxis.PositionOf(DateTime)"/>), a number, a name's place in the list.</summary>
    public double? At { get; init; }

    /// <summary>On an axis of names, the name it stands at, by which it is found wherever that name goes; the groups' before it, where the names stand in groups.</summary>
    public string? Name { get; init; }

    /// <summary>The value, on the Sketch's vertical axis.</summary>
    public double? Value { get; init; }
}

/// <summary>A mark the user has drawn on a chart (ADR-0942), in the data's terms.</summary>
/// <param name="Id">Its identity, unique in its list.</param>
/// <param name="Kind">What it is.</param>
/// <param name="From">Where it stands, or begins.</param>
public sealed record Sketch(string Id, SketchKind Kind, SketchEnd From)
{
    /// <summary>Where it ends, for a kind that has two ends; null for a level, an upright and a note.</summary>
    public SketchEnd? To { get; init; }

    /// <summary>What is written on it; required of a note.</summary>
    public string? Text { get; init; }

    /// <summary>Its tone, if any, which the theme gives a look.</summary>
    public ReferenceTone? Tone { get; init; }

    /// <summary>The panel it stands in; the one of no name unless given.</summary>
    public string Panel { get; init; } = "";

    /// <summary>The vertical axis its values are read on.</summary>
    public AxisSide Axis { get; init; } = AxisSide.Left;
}

/// <summary>What is drawn on a chart (ADR-0942), all of it, in the order it was drawn. Two of the same Sketches are equal.</summary>
/// <param name="Items">The Sketches; empty where nothing is drawn.</param>
public sealed record ChartSketches(EquatableList<Sketch> Items)
{
    /// <summary>Nothing drawn.</summary>
    public static ChartSketches None { get; } = new(EquatableList<Sketch>.Empty);

    /// <summary>These as JSON, to be kept or shared: the list the React component hands its page.</summary>
    /// <exception cref="ArgumentException">An end stands at no finite number.</exception>
    public string ToJson() => SketchWire.Json(this);

    /// <summary>
    /// What an AI is told is drawn on a chart along <paramref name="axis"/> (ADR-0966), in the order it was drawn: each Sketch by its kind, its ends as the data writes them, and
    /// its text; empty where nothing is.
    /// </summary>
    /// <param name="axis">The axis of the chart they are drawn on.</param>
    public string Say(ChartAxis axis)
    {
        ArgumentNullException.ThrowIfNull(axis);
        return Items.Count == 0 ? "" : $"Drawn on it: {string.Join("; ", Items.Select(sketch => Said(axis, sketch)))}.";
    }

    private static string Said(ChartAxis axis, Sketch sketch)
    {
        var kind = SketchWire.Camel(sketch.Kind);
        var stands = sketch.To is { } to ? $"from {End(sketch.From)} to {End(to)}" : $"at {End(sketch.From)}";
        var said = $"{(sketch.Kind is SketchKind.Arrow or SketchKind.Area or SketchKind.Upright ? "an" : "a")} {kind} {stands}";
        if (sketch.Panel != "") said += $" in panel \"{sketch.Panel}\"";
        if (sketch.Axis == AxisSide.Right) said += " on the right axis";
        if (!string.IsNullOrWhiteSpace(sketch.Text)) said += $" \"{string.Join(' ', sketch.Text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))}\"";
        return sketch.Tone is { } tone ? $"{said} ({SketchWire.Camel(tone)})" : said;

        string End(SketchEnd end)
        {
            var position = end.Name ?? (end.At is not { } at ? null : axis.Values switch
            {
                AxisValues.Dates => Moments.Text(at, Moments.ClockOf(at)),
                AxisValues.Labels when at >= 0 && at < axis.Labels.Count && at == Math.Floor(at) => axis.LabelName((int)at),
                _ => at.ToString("R", CultureInfo.InvariantCulture),
            });
            var value = end.Value?.ToString("R", CultureInfo.InvariantCulture);
            return position is null ? value ?? "" : value is null ? position : $"({position}, {value})";
        }
    }

    /// <summary>What <see cref="ToJson"/>, or the React component's page, wrote.</summary>
    /// <param name="json">The list.</param>
    /// <exception cref="JsonException">It is no JSON, or no list of Sketches; the message says which of them and why. Nothing is guessed.</exception>
    public static ChartSketches FromJson(string json)
    {
        ArgumentNullException.ThrowIfNull(json);
        using var parsed = JsonDocument.Parse(json);
        return SketchWire.Read(parsed.RootElement);
    }
}
