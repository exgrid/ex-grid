using System.Globalization;
using System.Text.Json;
using ExGrid.Cells;
using Xunit;

namespace ExGrid.Tests.Cases;

/// <summary>
/// The drawing made of a row's numbers (<c>tests/cases/cells</c>, kind <c>cellSparkline</c>; ADR-0956) and the paint of a number
/// on a scale of colours (kind <c>cellColourScale</c>; ADR-0957), run against <see cref="CellSparkline.Of"/> and
/// <see cref="CellColourScale.Of"/>.
/// </summary>
public class CellSparklineCaseTests
{
    private const string Area = "cells";

    public static TheoryData<string, string> Sparklines() => SharedCases.Of(Area, "cellSparkline");

    public static TheoryData<string, string> ColourScales() => SharedCases.Of(Area, "cellColourScale");

    [Theory, MemberData(nameof(Sparklines))] // ADR-0956: a small chart is one drawing on both engines
    public void Sparkline(string file, string name)
    {
        var (_, entry) = SharedCases.Find(Area, file, name);
        var (values, options) = (Values(entry), Options(entry.GetProperty("options")));
        if (entry.TryGetProperty("refused", out _))
        {
            Assert.Throws<ArgumentOutOfRangeException>(() => CellSparkline.Of(values, options));
            return;
        }
        var drawn = CellSparkline.Of(values, options);
        if (entry.TryGetProperty("none", out _))
        {
            Assert.Null(drawn);
            return;
        }
        Assert.NotNull(drawn);
        Assert.Equal((options.Label, options.WidthPx), (drawn.Label, drawn.WidthPx));
        if (entry.TryGetProperty("is", out var paths))
        {
            Assert.Equal(paths.EnumerateArray().Select(PathOf), drawn.Paths);
            return;
        }
        var path = Assert.Single(drawn.Paths).Data;
        Assert.Equal(entry.GetProperty("points").GetInt32(), path.Count(letter => letter is 'M' or 'L'));
        Assert.Contains(entry.GetProperty("holds").GetString()!, path, StringComparison.Ordinal);
    }

    [Theory, MemberData(nameof(ColourScales))] // ADR-0957: a number has one colour on both engines
    public void ColourScale(string file, string name)
    {
        var (_, entry) = SharedCases.Find(Area, file, name);
        CellColourScale Make() => new(entry.GetProperty("points").EnumerateArray().Select(point => new CellColourPoint(Number(point.GetProperty("at")), Colour(point.GetProperty("colour")))));
        if (entry.TryGetProperty("refused", out _))
        {
            Assert.Throws<ArgumentOutOfRangeException>(() =>
            {
                var made = Make();
                if (entry.TryGetProperty("asked", out var asked))
                    made.Of(Number(asked));
            });
            return;
        }
        var scale = Make();
        foreach (var answer in entry.GetProperty("of").EnumerateArray())
        {
            var painted = scale.Of(answer[0].ValueKind == JsonValueKind.Null ? null : Number(answer[0]));
            Assert.Equal(answer[1].ValueKind == JsonValueKind.Null ? new CellAppearance() : new CellAppearance { Fill = Colour(answer[1]), FontColour = Colour(answer[2]) }, painted);
        }
    }

    private static double Number(JsonElement written) =>
        written.ValueKind == JsonValueKind.String ? double.Parse(written.GetString()!, CultureInfo.InvariantCulture) : written.GetDouble();

    private static RgbColour Colour(JsonElement written) => RgbColour.FromRgb(int.Parse(written.GetString()!.AsSpan(1), NumberStyles.HexNumber, CultureInfo.InvariantCulture));

    private static CellIconPath PathOf(JsonElement path)
    {
        var data = path.GetProperty("d").GetString()!;
        return path.TryGetProperty("fill", out var fill)
            ? new CellIconPath(data) { Fill = Colour(fill) }
            : new CellIconPath(data) { Stroke = Colour(path.GetProperty("stroke")), StrokeWidth = path.GetProperty("strokeWidth").GetDouble() };
    }

    private static double?[] Values(JsonElement entry)
    {
        if (entry.TryGetProperty("values", out var values))
            return [.. values.EnumerateArray().Select(value => value.ValueKind == JsonValueKind.Null ? (double?)null : Number(value))];
        var many = new double?[entry.GetProperty("zeros").GetInt32()];
        Array.Fill(many, 0);
        foreach (var other in entry.GetProperty("but").EnumerateObject())
            many[int.Parse(other.Name, CultureInfo.InvariantCulture)] = other.Value.GetDouble();
        return many;
    }

    private static CellSparklineOptions Options(JsonElement written)
    {
        var options = new CellSparklineOptions(written.GetProperty("label").GetString()!, Colour(written.GetProperty("colour")));
        foreach (var option in written.EnumerateObject())
        {
            options = option.Name switch
            {
                "label" or "colour" => options,
                "kind" => options with { Kind = Enum.Parse<CellSparklineKind>(option.Value.GetString()!, ignoreCase: true) },
                "negativeColour" => options with { NegativeColour = Colour(option.Value) },
                "axisColour" => options with { AxisColour = Colour(option.Value) },
                "low" => options with { Low = Number(option.Value) },
                "high" => options with { High = Number(option.Value) },
                "lineWidth" => options with { LineWidth = Number(option.Value) },
                "widthPx" => options with { WidthPx = Number(option.Value) },
                "marks" => options with { Marks = Marks(option.Value) },
                _ => throw new InvalidOperationException($"\"{option.Name}\" is not an option a case names."),
            };
        }
        return options;
    }

    private static CellSparklineMarks Marks(JsonElement written)
    {
        RgbColour? Of(string name) => written.TryGetProperty(name, out var colour) ? Colour(colour) : null;
        return new() { First = Of("first"), Last = Of("last"), Lowest = Of("lowest"), Highest = Of("highest") };
    }
}
