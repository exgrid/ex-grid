using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExChart.Engine;
using ExPivot.Engine;
using ExPivot.Engine.Tests.Cases;
using Xunit;

namespace ExPivot.Chart.Tests.Cases;

/// <summary>
/// The shared cases of a Pivot Chart (<c>tests/cases/pivot</c>; ADR-0752, ADR-0370 section 2), kind <c>pivotChart</c>, run
/// against ExPivot.Chart: they hold <c>@ex-grid/pivot-chart</c> to this package. Its runner is
/// <c>packages/pivot-chart/test/pivot-chart-cases.test.ts</c>, and <c>tests/cases/README.md</c> says what a file holds.
/// With <c>EXGRID_WRITE_PIVOT_CHART_CASES=1</c>, the runner writes what ExPivot.Chart answers into the source files.
/// </summary>
public class PivotChartCaseTests
{
    private static bool Writing => Environment.GetEnvironmentVariable("EXGRID_WRITE_PIVOT_CHART_CASES") == "1";

    public static TheoryData<string, string> Charts() => PivotTheories.Of("pivotChart");

    [Theory, MemberData(nameof(Charts))] // ADR-0752: a report is one chart in both packages
    public async Task Chart_made(string file, string name)
    {
        var (document, entry) = PivotCases.Find(file, name);
        var answered = await Answer(document, entry, TestContext.Current.CancellationToken);
        if (Writing)
        {
            PivotCases.Write(file, name, "expect", answered);
            return;
        }
        var expected = PivotCases.Must(entry, "expect");
        Assert.True(JsonNode.DeepEquals(expected, answered), $"expected {expected.ToJsonString()}, answered {answered.ToJsonString()}");
    }

    private static string Name<T>(T value) where T : struct, Enum => JsonNamingPolicy.CamelCase.ConvertName(value.ToString());

    private static T Read<T>(JsonNode node) where T : struct, Enum => Enum.Parse<T>((string)node!, ignoreCase: true);

    // The case's options: the chart's own, and under `valueFields` a Value Field's by its caption.
    private static PivotChartOptions OptionsOf(JsonObject document, JsonObject entry)
    {
        var locale = (string)PivotCases.Inherited(document, entry, "locale")!;
        var written = entry["options"]?.AsObject() ?? [];
        var own = written["valueFields"]?.AsObject();
        return new PivotChartOptions
        {
            Settings = PivotReportSettings.From(new PivotOptions
            {
                Culture = locale == "invariant" ? CultureInfo.InvariantCulture : CultureInfo.GetCultureInfo(locale),
                Label = PivotCases.Words(PivotCases.Inherited(document, entry, "words")),
            }),
            MaxLeaves = (int?)written["maxLeaves"],
            Kind = written["kind"] is { } kind ? Read<PivotChartKind>(kind) : PivotChartKind.Amount,
            Stack = (bool?)written["stack"] ?? false,
            Across = written["across"] is { } across ? Read<PivotChartAcross>(across) : PivotChartAcross.Names,
            Down = (bool?)written["down"] ?? false,
            ValueField = own is null ? null : field => own[field.Caption] is not { } drawn ? null : new PivotChartValueOptions
            {
                Shown = (bool?)drawn["shown"] ?? true,
                Kind = drawn["kind"] is { } fieldKind ? Read<PivotChartKind>(fieldKind) : null,
                Stack = (bool?)drawn["stack"],
                Panel = (string?)drawn["panel"],
                Axis = drawn["axis"] is { } axis ? Read<AxisSide>(axis) : AxisSide.Left,
                FromZero = (bool?)drawn["fromZero"],
            },
        };
    }

    // What the package answers to a case: the chart and the cell each point was read from, or how it was refused.
    private static async Task<JsonNode> Answer(JsonObject document, JsonObject entry, CancellationToken ct)
    {
        var bench = PivotSourceCases.Open(document, entry);
        await using var reports = PivotReportSource.From(bench.Source);
        PivotChart chart;
        try
        {
            chart = await PivotChart.ReadAsync(reports, PivotCases.Layout(PivotCases.Must(entry, "layout")), OptionsOf(document, entry), ct);
        }
        catch (PivotChartException refused)
        {
            var answer = new JsonObject { ["refused"] = Name(refused.Reason), ["saying"] = refused.Message };
            if (refused.SourceRefusal is { } source)
                answer["source"] = Name(source.Kind);
            return answer;
        }
        var axis = chart.Definition.Axis;
        return new JsonObject
        {
            ["title"] = chart.Title,
            ["axis"] = Slim(new JsonObject
            {
                ["values"] = Name(axis.Values),
                ["title"] = axis.Title,
                ["labels"] = axis.Values == AxisValues.Labels ? new JsonArray([.. axis.Labels.Select(label => (JsonNode)label)]) : null,
                ["groups"] = axis.Groups.Count > 0 ? new JsonArray([.. axis.Groups.Select(names => new JsonArray([.. names.Select(name => (JsonNode)name)]))]) : null,
                ["down"] = axis.Down ? true : null,
            }),
            ["series"] = new JsonArray([.. chart.Definition.Series.Select(series => (JsonNode)Series(chart, series))]),
            ["notes"] = new JsonArray([.. chart.Definition.Notes.Select(note => (JsonNode)note)]),
        };
    }

    private static JsonObject Series(PivotChart chart, ChartSeries series) => Slim(new JsonObject
    {
        ["id"] = series.Id,
        ["name"] = series.Name,
        ["kind"] = Name(series.Kind),
        ["panel"] = series.Panel,
        ["stack"] = series.Stack,
        ["axis"] = series.Axis == AxisSide.Right ? "right" : null,
        ["fromZero"] = series.FromZero,
        ["colour"] = series.EffectiveKeys.Colour,
        ["lineStyle"] = series.EffectiveKeys.LineStyle,
        ["code"] = series.FormatCode,
        ["points"] = new JsonArray([.. series.Points.Select(point => (JsonNode)Point(chart, series, point))]),
    });

    // A point: its position, its figure and that figure as it is written, where the series says how; and the cell it was
    // read from, its Items on each side and its value column.
    private static JsonArray Point(PivotChart chart, ChartSeries series, ChartPoint point)
    {
        var cell = chart.CellOf(series.Id, point.X) ?? throw new InvalidOperationException("The chart has a point it was not given.");
        Assert.Same(chart.Metadata.ValueColumns[cell.ValueColumn], cell.Column);
        return
        [
            point.X,
            point.Y?.ToDouble(),
            point.Y is { } y && (series.Format is not null || series.FormatCode is not null) ? series.Write(y) : null,
            string.Join(", ", cell.Row.RowPath.Concat(cell.Column.ColumnPath).Select(at => $"{at.Field}={at.Item.Value ?? "(blank)"}")),
            cell.ValueColumn,
        ];
    }

    private static JsonObject Slim(JsonObject written)
    {
        foreach (var name in written.Where(property => property.Value is null).Select(property => property.Key).ToArray())
            written.Remove(name);
        return written;
    }
}
