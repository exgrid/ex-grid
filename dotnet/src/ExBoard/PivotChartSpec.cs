using System.Text.Json;
using ExGrid.Data;
using ExPivot.Engine;

namespace ExBoard;

/// <summary>How the chart of a Board's pivot is drawn (ADR-0895), every member as its default where the Board leaves it
/// out.</summary>
/// <param name="Pivot">The id of the pivot view whose chart it is.</param>
/// <param name="Lines">Whether the figures are drawn as lines, a <c>level</c>, rather than as bars from zero.</param>
/// <param name="Stack">Whether the column Items of each value stand on top of one another.</param>
/// <param name="Down">Whether the bars lie across, their names beside them.</param>
/// <param name="ByValue">Whether the Items of a single row field stand at the dates or numbers they are, rather than by
/// name.</param>
public sealed record BoardPivotChartSpec(string Pivot, bool Lines, bool Stack, bool Down, bool ByValue);

/// <summary>The chart of one of the Board's pivots (ADR-0895): made from that pivot's report, and following it. The Board
/// writes it as a <c>chart</c> with the member <c>pivot</c>.</summary>
public sealed record BoardPivotChartView : BoardView
{
    internal BoardPivotChartView(string id, string title, BoardPivotChartSpec chart, IReadOnlyList<string> data)
        : base(id, title)
    {
        Chart = chart;
        Data = data;
    }

    /// <summary>The pivot it is the chart of, and how it is drawn.</summary>
    public BoardPivotChartSpec Chart { get; }

    /// <summary>The inputs the view reads: its pivot's one.</summary>
    public override IReadOnlyList<string> Data { get; }
}

// A chart that names a pivot in place of a Chart Spec's axis and series, read as the Script Core's pivot-chart-spec.ts reads it.
internal static class PivotChartSpec
{
    private static readonly string[] Keys = ["pivot", "kind", "stack", "down", "across"];

    // The members only a Chart Spec has: beside `pivot` they would draw figures the report does not hold.
    private static readonly string[] ChartSpecKeys = ["version", "title", "axis", "series", "notes", "surface"];

    internal static bool NamesPivot(JsonElement spec) => spec.ValueKind == JsonValueKind.Object && spec.TryGetProperty("pivot", out _);

    internal static BoardPivotChartSpec Read(JsonElement spec, string path)
    {
        foreach (var member in spec.EnumerateObject())
        {
            if (ChartSpecKeys.Contains(member.Name))
            {
                throw new BoardRefusedException($"{path}.{member.Name}", $"The chart of a pivot has no '{member.Name}': its axis and series are the pivot's. "
                    + $"Leave out '{member.Name}', or leave out 'pivot' and write a Chart Spec.");
            }
            if (!Keys.Contains(member.Name))
                throw new BoardRefusedException($"{path}.{member.Name}", $"The chart of a pivot has no member '{member.Name}'.");
        }
        if (spec.GetProperty("pivot") is not { ValueKind: JsonValueKind.String } named || named.GetString() is not { Length: > 0 } pivot)
            throw new BoardRefusedException($"{path}.pivot", "The chart of a pivot names the pivot's view, in 'pivot'.");
        return new BoardPivotChartSpec(pivot, IsSecond(spec, "kind", "amount", "level", path), Flag(spec, "stack", path), Flag(spec, "down", path),
            IsSecond(spec, "across", "names", "values", path));
    }

    /// <summary>Refuses the chart <paramref name="spec"/>, standing at <paramref name="path"/>, where <paramref name="pivot"/>, the
    /// view it names, is no pivot it can be the chart of.</summary>
    internal static void Check(BoardPivotChartSpec spec, string path, BoardPivotView pivot, DataShape input)
    {
        var (rows, columns, values) = (pivot.Layout.Rows, pivot.Layout.Columns, pivot.Layout.Values);
        if (values.Count == 0)
            throw new BoardRefusedException($"{path}.pivot", $"Pivot '{pivot.Id}' has no values, so its chart would show nothing.");
        if (spec.ByValue)
        {
            if (rows.Count != 1)
            {
                throw new BoardRefusedException($"{path}.across", $"Pivot '{pivot.Id}' has {(rows.Count == 0 ? "no row field" : FormattableString.Invariant($"{rows.Count} row fields"))}, "
                    + "and only one can be placed by its values: leave out 'across'.");
            }
            if (pivot.Layout.Groups.FirstOrDefault(each => each.Name == rows[0].Field) is { } group and not PivotDateGroup { Days: not null })
            {
                throw new BoardRefusedException($"{path}.across", $"Pivot '{pivot.Id}' has groups of '{group.Field}' in its rows, "
                    + "and only a run of days is placed by its value: leave out 'across'.");
            }
            if (input.TryGetColumn(BoardDiff.SourceField(pivot.Layout, rows[0].Field), out var column) && column.Kind is SnapshotKind.Text or SnapshotKind.Boolean)
            {
                throw new BoardRefusedException($"{path}.across", $"Pivot '{pivot.Id}' has '{rows[0].Field}' in its rows, a {BoardInput.NameOf(column.Kind)}, "
                    + "and only a date or a number is placed by its value: leave out 'across'.");
            }
        }
        if (!spec.Stack)
            return;
        if (spec.Lines)
            throw new BoardRefusedException($"{path}.stack", "Lines are not stacked: leave out 'stack', or draw the figures as an amount.");
        if (columns.Count == 0)
            throw new BoardRefusedException($"{path}.stack", $"Pivot '{pivot.Id}' has no columns to stack: place a field in its columns, or leave out 'stack'.");
        if (values.FirstOrDefault(value => pivot.Layout.CalculatedFields.Any(field => field.Name == value.Field)) is { } formula)
        {
            throw new BoardRefusedException($"{path}.stack", $"The calculated field '{formula.Field}' need not add up across the pivot's columns, so it is not stacked: "
                + "leave out 'stack', or use a sum or a count.");
        }
        if (values.FirstOrDefault(value => value.CustomAggregation is not null) is { CustomAggregation: { } custom } own)
        {
            throw new BoardRefusedException($"{path}.stack", $"The custom aggregation '{custom.Name}' of '{own.Field}' does not add up across the pivot's columns, so it is not stacked: "
                + "leave out 'stack', or use a sum or a count.");
        }
        if (values.FirstOrDefault(value => !Adds(value.Aggregation) || !AddsShown(value.ShowValuesAs)) is { } apart)
        {
            var shown = Adds(apart.Aggregation) ? $", shown as '{JsonNamingPolicy.CamelCase.ConvertName(apart.ShowValuesAs.ToString())}'," : "";
            throw new BoardRefusedException($"{path}.stack", $"The {apart.Aggregation} of '{apart.Field}'{shown} does not add up across the pivot's columns, so it is not stacked: "
                + "leave out 'stack', or use a sum or a count.");
        }
    }

    // What adds up across a report's columns, as a Pivot Chart stacks it (ADR-0752, section 5).
    private static bool Adds(PivotAggregation aggregation) => aggregation is PivotAggregation.Sum or PivotAggregation.Count or PivotAggregation.CountNumbers;

    private static bool AddsShown(PivotShowValuesAs shown) =>
        shown is PivotShowValuesAs.NoCalculation or PivotShowValuesAs.PercentOfGrandTotal or PivotShowValuesAs.PercentOfRowTotal;

    internal static void Write(Utf8JsonWriter json, BoardPivotChartSpec chart)
    {
        json.WriteStartObject("chart");
        json.WriteString("pivot", chart.Pivot);
        if (chart.Lines)
            json.WriteString("kind", "level");
        if (chart.Stack)
            json.WriteBoolean("stack", true);
        if (chart.Down)
            json.WriteBoolean("down", true);
        if (chart.ByValue)
            json.WriteString("across", "values");
        json.WriteEndObject();
    }

    private static bool Flag(JsonElement spec, string name, string path) => spec.TryGetProperty(name, out var value) && value.ValueKind switch
    {
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        _ => throw new BoardRefusedException($"{path}.{name}", $"'{name}' is true or false."),
    };

    // Whether an optional member says `second` rather than `first`, which it is where it is left out.
    private static bool IsSecond(JsonElement spec, string name, string first, string second, string path)
    {
        if (!spec.TryGetProperty(name, out var value))
            return false;
        var written = value.ValueKind == JsonValueKind.String ? value.GetString() : null;
        return written == second || (written == first ? false : throw new BoardRefusedException($"{path}.{name}", $"'{name}' is one of {first} and {second}."));
    }
}
