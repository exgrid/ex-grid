using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using ExGrid.Exports.Tests;
using Xunit;

namespace ExGrid.Data.Xlsx.Tests.Cases;

/// <summary>
/// The shared cases of an Export Table written as <c>.xlsx</c> (<c>tests/cases/export</c>; ADR-1004), run against
/// ExGrid.Data.Xlsx: the styles, the texts and the sheet of each file, and its Table where it has one, or how the table was
/// refused. The Script Core's runner is <c>packages/data-xlsx/test/export-xlsx-cases.test.ts</c>; <c>tests/cases/README.md</c>
/// says what a file holds. With <c>EXGRID_WRITE_XLSX_CASES=1</c>, the runner writes what ExGrid.Data.Xlsx answers into each
/// case of the source file.
/// </summary>
public partial class ExportXlsxCaseTests
{
    public static TheoryData<string, string> Cases() => ExportCases.Of("exportXlsx");

    [Theory, MemberData(nameof(Cases))] // ADR-1004: a case of a table written as .xlsx holds on ExGrid.Data.Xlsx
    public async Task Export_xlsx(string file, string name) =>
        ExportCases.Hold(file, name, await Answer(ExportCases.Entry(file, name)), Environment.GetEnvironmentVariable("EXGRID_WRITE_XLSX_CASES") == "1");

    private static async Task<JsonNode> Answer(JsonObject entry)
    {
        var stream = new MemoryStream();
        try
        {
            var table = ExportCases.Table(ExportCases.Must(entry, "table")!.AsObject());
            await ExportXlsx.WriteAsync(table, stream, Options(entry["options"]?.AsObject()), TestContext.Current.CancellationToken);
        }
        catch (Exception thrown) when (ExportCases.Refusal(thrown) is { } refusal)
        {
            return refusal;
        }
        // The other parts of the file say nothing of the table.
        return new JsonObject
        {
            ["parts"] = new JsonArray([.. XlsxCaseTests.PartsOf(stream.ToArray()).Where(part => Held().IsMatch((string)part![0]!)).Select(part => part!.DeepClone())]),
        };
    }

    private static ExportXlsxOptions? Options(JsonObject? written)
    {
        if (written is null)
            return null;
        ExportCases.Known(written, "sheetName", "numberFormats", "tableName");
        return new ExportXlsxOptions
        {
            SheetName = (string?)written["sheetName"] ?? "Sheet1",
            NumberFormats = written["numberFormats"]?.AsObject().ToDictionary(pair => pair.Key, pair => (string)pair.Value!),
            TableName = (string?)written["tableName"],
        };
    }

    [GeneratedRegex(@"^xl/(?:styles|sharedStrings|worksheets/sheet1|tables/table1)\.xml$")]
    private static partial Regex Held();
}
