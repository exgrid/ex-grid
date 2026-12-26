using System.Globalization;
using System.Text.Json.Nodes;
using ExGrid;
using ExGrid.Data;
using ExSheet.Engine;

namespace ExBoard.Tests.Cases;

/// <summary>
/// The shared Board cases (<c>tests/cases/board</c>, kind <c>boardSpec</c>; ADR-0340, ADR-0370 section 3), run against
/// ExBoard's reader: a Board read, held to what the case says it holds, or its refusal, path and words. The Script
/// Core's runner is <c>packages/board/test/board-spec-cases.test.ts</c>; <c>tests/cases/README.md</c> says what a file
/// holds.
/// </summary>
public class BoardSpecCaseTests
{
    private static readonly string Root = Path.Combine(AppContext.BaseDirectory, "cases", "board");

    public static TheoryData<string, string> Cases()
    {
        var rows = new TheoryData<string, string>();
        foreach (var path in Directory.GetFiles(Root, "*.json").Order(StringComparer.Ordinal))
        {
            var document = Read(path);
            if ((string?)document["kind"] != "boardSpec")
                continue;
            foreach (var entry in document["cases"]!.AsArray())
                rows.Add(Path.GetFileName(path), (string)entry!["name"]!);
        }
        return rows;
    }

    [Theory, MemberData(nameof(Cases))] // ADR-0340: a Board case holds on ExBoard's reader
    public void Board_spec(string file, string name)
    {
        var entry = Read(Path.Combine(Root, file))["cases"]!.AsArray().Single(c => (string?)c!["name"] == name)!.AsObject();
        BoardReading board;
        try
        {
            board = BoardSpec.Read((string)entry["read"]!);
        }
        catch (BoardRefusedException refused)
        {
            var expected = entry["refused"]?.AsObject() ?? throw new InvalidOperationException($"Refused unexpectedly at '{refused.Path}': {refused.Message}");
            Assert.Equal((string)expected["path"]!, refused.Path);
            if (expected["saying"] is { } saying)
                Assert.StartsWith(saying.GetValue<string>(), refused.Message, StringComparison.Ordinal);
            else
                Assert.Equal((string)expected["message"]!, refused.Message);
            return;
        }
        Assert.False(entry.ContainsKey("refused"), "Expected a refusal; the Board was read.");
        var held = Summary(board);
        var keys = entry.ContainsKey("expect") ? null : new[] { "links", "outputs", "sync" }.Where(entry.ContainsKey).ToArray();
        Assert.True(keys is null || keys.Length > 0, "The case says neither what it expects nor what it refuses.");
        foreach (var key in keys ?? [])
            Assert.True(JsonNode.DeepEquals(entry[key], held[key]), $"{key}: expected {entry[key]!.ToJsonString()}, read {held[key]!.ToJsonString()}.");
        if (keys is null)
            Assert.True(JsonNode.DeepEquals(entry["expect"], held), $"Expected {entry["expect"]!.ToJsonString()}, read {held.ToJsonString()}.");
        BoardSpecWritingTests.AssertWrittenWhole(board);
    }

    private static JsonArray Names(IEnumerable<string> names) => new([.. names.Select(n => (JsonNode)n)]);

    /// <summary>What a Board holds, as tests/cases/README.md writes it under boardSpec.</summary>
    private static JsonObject Summary(BoardReading board)
    {
        var shown = Whole(board);
        if (board.Sync.Count > 0)
            shown["sync"] = new JsonArray([.. board.Sync.Select(together => (JsonNode)Names(together))]);
        return shown;
    }

    private static JsonObject Whole(BoardReading board) => new()
    {
        ["title"] = board.Title,
        ["inputs"] = new JsonArray([.. board.Inputs.Select(i =>
        {
            var input = new JsonObject
            {
                ["name"] = i.Name,
                ["columns"] = new JsonArray([.. i.Columns.Select(c => (JsonNode)new JsonObject { ["name"] = c.Name, ["type"] = BoardInput.NameOf(c.Kind) })]),
            };
            if (i.Computed.Count > 0)
            {
                input["computed"] = new JsonArray([.. i.Computed.Select(c => (JsonNode)new JsonObject
                {
                    ["name"] = c.Name, ["formula"] = c.Formula, ["type"] = BoardInput.NameOf(c.Kind),
                })]);
            }
            return (JsonNode)input;
        })]),
        ["views"] = new JsonArray([.. board.Views.Select(View)]),
        ["layout"] = new JsonArray([.. board.Layout.Select(r => (JsonNode)new JsonObject
        {
            ["cells"] = new JsonArray([.. r.Cells.Select(c => (JsonNode)new JsonArray(c.View, c.Width))]),
            ["height"] = r.Height,
        })]),
        ["links"] = new JsonArray([.. board.Links.Select(l =>
        {
            var link = new JsonObject { ["from"] = l.From, ["to"] = Names(l.To), ["on"] = Names(l.On) };
            if (l.By == BoardLinkBy.Filters)
                link["by"] = "filters";
            return (JsonNode)link;
        })]),
        ["outputs"] = new JsonArray([.. board.Outputs.Select(o =>
        {
            var shown = new JsonObject { ["name"] = o.Name, ["from"] = o.From, ["on"] = Names(o.On), ["confirm"] = o.Confirm };
            if (o.Entered)
                shown["entered"] = true;
            return (JsonNode)shown;
        })]),
    };

    private static JsonNode View(BoardView view)
    {
        var shown = new JsonObject { ["id"] = view.Id, ["kind"] = view is BoardPivotChartView ? "pivotChart" : BoardSpec.KindOf(view), ["title"] = view.Title, ["data"] = Names(view.Data) };
        switch (view)
        {
            case BoardGridView grid:
                shown["columns"] = new JsonArray([.. grid.Grid.Columns.Select(c =>
                {
                    var column = new JsonObject { ["column"] = c.Column, ["kind"] = BoardInput.NameOf(c.Kind), ["header"] = c.Header, ["format"] = c.Format };
                    if (c.Tone is { } tone)
                        column["tone"] = tone == ShapedTone.Sign ? "sign" : "negative";
                    if (c.Aggregation is { } aggregation)
                        column["aggregation"] = GridAggregations.Written(aggregation);
                    if (c.Computed is { } computed)
                        column["computed"] = computed.Formula;
                    return (JsonNode)column;
                })]);
                if (grid.Grid.GroupBy.Count > 0)
                    shown["groupBy"] = Names(grid.Grid.GroupBy);
                if (grid.Grid.OpenLevels > 0)
                    shown["openLevels"] = grid.Grid.OpenLevels;
                if (grid.Grid.GrandTotalRow)
                    shown["grandTotalRow"] = true;
                break;
            case BoardPivotView pivot:
                shown["rows"] = Names(pivot.Layout.Rows.Select(f => f.Field));
                shown["columns"] = Names(pivot.Layout.Columns.Select(f => f.Field));
                shown["values"] = Names(pivot.Layout.Values.Select(f => f.Field));
                break;
            case BoardPivotChartView { Chart: var chart }:
                shown["chart"] = new JsonObject
                {
                    ["pivot"] = chart.Pivot, ["kind"] = chart.Lines ? "level" : "amount", ["stack"] = chart.Stack, ["down"] = chart.Down, ["across"] = chart.ByValue ? "values" : "names",
                };
                break;
            case BoardFigureView figure:
                shown["figure"] = Figure(figure.Figure);
                break;
            case BoardSheetView sheet:
                shown["sheets"] = Sheets(sheet.Sheet);
                break;
        }
        return shown;
    }

    internal static JsonArray Sheets(SheetViewSpecReading read) => new([.. read.Sheets.Select(sheet => (JsonNode)new JsonObject
    {
        ["name"] = sheet.Name,
        ["cells"] = new JsonObject(sheet.Cells.Select(cell => KeyValuePair.Create(cell.Address.ToString(), (JsonNode?)Holds(cell.Entry)))),
        ["dates"] = new JsonObject(sheet.Cells.Where(cell => cell.DateFormat is not null)
            .Select(cell => KeyValuePair.Create(cell.Address.ToString(), (JsonNode?)cell.DateFormat!.Code))),
        ["formats"] = Names(sheet.Formats.Select(format => format.Range.ToString())),
        ["widths"] = new JsonArray([.. sheet.Widths.Select(one => (JsonNode)new JsonArray(one.Columns.ToString(), one.Width))]),
        ["frozen"] = new JsonArray(sheet.FrozenRows, sheet.FrozenColumns),
    })]);

    // A Formula as its text, and a constant as itself, its text apart from a Formula's.
    private static JsonNode Holds(Entry entry) => entry.Constant is not { } constant ? entry.Formula! : constant.Kind switch
    {
        ValueKind.Text => new JsonObject { ["text"] = constant.Text },
        ValueKind.Boolean => constant.Boolean,
        ValueKind.Number => constant.Number,
        _ => throw new InvalidOperationException(entry.ToString()),
    };

    internal static JsonObject Figure(FigureSpecReading figure)
    {
        var shown = Part(figure);
        shown["format"] = figure.Format;
        if (figure.Tone is { } tone)
            shown["tone"] = tone == ShapedTone.Sign ? "sign" : "negative";
        shown["compare"] = new JsonArray([.. figure.Compare.Select(one =>
        {
            var compared = Part(one);
            compared["label"] = one.Label;
            if (one.Tone is { } toned)
                compared["tone"] = FigureSpec.Written(toned);
            return (JsonNode)compared;
        })]);
        if (figure.Trend is { } trend)
        {
            var line = Part(trend);
            line["by"] = trend.By;
            if (trend.Every is { } every)
                line["every"] = FigureSpec.Written(every);
            shown["trend"] = line;
        }
        return shown;
    }

    private static JsonObject Part(FigurePart part)
    {
        var shown = Measure(part);
        if (part.Per is { } per)
            shown["per"] = Measure(per);
        return shown;
    }

    private static JsonObject Measure(FigureMeasure measure) => new()
    {
        ["data"] = measure.Data,
        ["column"] = measure.Column,
        ["aggregation"] = FigureSpec.Written(measure.Aggregation),
        ["where"] = new JsonArray([.. measure.Where.Select(condition =>
        {
            var kept = new JsonObject { ["column"] = condition.Column };
            if (condition is FigureList list)
                kept["values"] = new JsonArray([.. list.Values.Select(Cell)]);
            if (condition is FigureRange { From: { } from })
                kept["from"] = Bound(from);
            if (condition is FigureRange { To: { } to })
                kept["to"] = Bound(to);
            return (JsonNode)kept;
        })]),
    };

    private static JsonNode? Bound(FigureBound bound) => bound.Day ? new JsonObject { ["day"] = Cell(bound.Value) } : Cell(bound.Value);

    // A value as a boardInput case writes one of its kind.
    private static JsonNode? Cell(object? value) => value switch
    {
        null => null,
        string text => text,
        bool flag => flag,
        double number => number,
        long number => number,
        decimal number => BoardSpec.Canonical(number),
        DateTime date => date.ToString("yyyy-MM-ddTHH:mm:ss.FFFFFFF", CultureInfo.InvariantCulture),
        _ => throw new InvalidOperationException(value.GetType().Name),
    };

    private static JsonObject Read(string path) => JsonNode.Parse(File.ReadAllText(path))!.AsObject();
}
