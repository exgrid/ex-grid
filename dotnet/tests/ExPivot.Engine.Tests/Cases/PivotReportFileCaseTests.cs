using System.Globalization;
using System.Text.Json.Nodes;
using Xunit;

namespace ExPivot.Engine.Tests.Cases;

/// <summary>
/// The shared cases of a whole report written as text (<c>tests/cases/pivot/report-files.json</c>; ADR-0886), kind
/// <c>pivotReportFile</c>: the CSV and the HTML document are held to <c>@ex-grid/pivot-engine</c>'s character for character.
/// </summary>
public class PivotReportFileCaseTests
{
    public static TheoryData<string, string> Files() => PivotTheories.Of("pivotReportFile");

    [Theory, MemberData(nameof(Files))] // ADR-0886: a report is written as CSV and as a document alike by both engines
    public async Task Report_file(string file, string name)
    {
        var (document, entry) = PivotCases.Find(file, name);
        var answered = await Answer(document, entry, TestContext.Current.CancellationToken);
        if (PivotCases.Writing)
        {
            PivotCases.Write(file, name, "expect", answered);
            return;
        }
        var expected = PivotCases.Must(entry, "expect");
        Assert.True(JsonNode.DeepEquals(expected, answered), $"expected {expected.ToJsonString()}, answered {answered.ToJsonString()}");
    }

    private static async Task<JsonNode> Answer(JsonObject document, JsonObject entry, CancellationToken ct)
    {
        var bench = PivotSourceCases.Open(document, entry);
        await using var reports = PivotReportSource.From(bench.Source);
        try
        {
            var table = await PivotReportTable.ReadAsync(reports, PivotCases.Layout(PivotCases.Must(entry, "layout")), new PivotReportTableOptions
            {
                Settings = PivotReportSettings.From(PivotCases.Options(document, entry)),
                MaxLeaves = (int?)entry["maxLeaves"],
            }, ct);
            var answer = new JsonObject();
            if (entry["csv"] is JsonArray csv)
                answer["csv"] = new JsonArray([.. csv.Select(options => (JsonNode?)table.ToCsv(Csv(options!.AsObject())))]);
            if (entry["html"] is JsonArray html)
                answer["html"] = new JsonArray([.. html.Select(options => (JsonNode?)table.ToHtml(Html(options!.AsObject())))]);
            return answer;
        }
        catch (PivotTableException refused)
        {
            return new JsonObject { ["refused"] = PivotCases.Name(refused.Refusal!.Kind), ["saying"] = refused.Message };
        }
        catch (ArgumentException)
        {
            return new JsonObject { ["refused"] = "argument" };
        }
    }

    private static PivotCsvOptions Csv(JsonObject written) => new()
    {
        Values = (string?)written["values"] == "text" ? PivotCsvValues.Text : PivotCsvValues.Number,
        Filters = (bool?)written["filters"] ?? true,
        Delimiter = ((string?)written["delimiter"] ?? ",")[0],
        SanitizeFormulas = (bool?)written["sanitizeFormulas"] ?? false,
    };

    private static PivotHtmlOptions Html(JsonObject written) => new()
    {
        Title = (string?)written["title"],
        Paper = (string?)written["paper"] is { } paper ? Enum.Parse<PivotPaper>(paper, ignoreCase: true) : null,
        Orientation = (string?)written["orientation"] == "portrait" ? PivotPaperOrientation.Portrait : PivotPaperOrientation.Landscape,
        Css = (string?)written["css"] ?? "",
    };
}
