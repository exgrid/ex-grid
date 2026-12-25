using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExPivot.Engine;
using ExPivot.Engine.Tests.Cases;
using Xunit;

namespace ExPivot.Xlsx.Tests.Cases;

/// <summary>
/// The shared cases of a Pivot Report written to .xlsx (<c>tests/cases/pivot</c>; ADR-0640, ADR-0370 section 2), kinds
/// <c>pivotXlsx</c>, <c>pivotTableXlsx</c> (ADR-0889) and <c>pivotXlsxFormat</c>, run against ExPivot.Xlsx. A writer of .xlsx has no differential run, so
/// these cases are what holds <c>@ex-grid/pivot-xlsx</c> to this package; its runner is
/// <c>packages/pivot-xlsx/test/pivot-xlsx-cases.test.ts</c>, and <c>tests/cases/README.md</c> says what a file holds.
/// With <c>EXGRID_WRITE_PIVOT_XLSX_CASES=1</c>, the runner writes what ExPivot.Xlsx answers into the source files.
/// </summary>
public class PivotXlsxCaseTests
{
    private static bool Writing => Environment.GetEnvironmentVariable("EXGRID_WRITE_PIVOT_XLSX_CASES") == "1";

    // The parts of the file a case's answer holds: the others say nothing of the report.
    private static readonly string[] Held = ["xl/styles.xml", "xl/sharedStrings.xml", "xl/worksheets/sheet1.xml"];

    public static TheoryData<string, string> Reports() => PivotTheories.Of("pivotXlsx");

    // The parts of a PivotTable's file a case's answer holds where it names none.
    private static readonly string[] PivotTable = ["xl/pivotCache/pivotCacheDefinition1.xml", "xl/pivotTables/pivotTable1.xml"];

    public static TheoryData<string, string> PivotTables() => PivotTheories.Of("pivotTableXlsx");

    public static TheoryData<string, string> Formats() => PivotTheories.Of("pivotXlsxFormat");

    [Theory, MemberData(nameof(Reports))] // ADR-0640: a report is written to .xlsx alike by both packages
    public async Task Report_written(string file, string name)
    {
        var (document, entry) = PivotCases.Find(file, name);
        Judge(file, name, entry, await Answer(document, entry, TestContext.Current.CancellationToken));
    }

    [Theory, MemberData(nameof(PivotTables))] // ADR-0889: a report is written as a PivotTable of Excel alike by both packages
    public async Task Pivot_table_written(string file, string name)
    {
        var (document, entry) = PivotCases.Find(file, name);
        Judge(file, name, entry, await PivotTableAnswer(document, entry, TestContext.Current.CancellationToken));
    }

    [Theory, MemberData(nameof(Formats))] // ADR-0640 §5: a .NET number format has the same Excel format code in both packages
    public void Format_code(string file, string name)
    {
        var (document, entry) = PivotCases.Find(file, name);
        var numbers = Culture((string)PivotCases.Inherited(document, entry, "locale")!).NumberFormat;
        var codes = new JsonArray([.. PivotCases.Must(entry, "formats").AsArray().Select(format => (JsonNode?)ExcelFormatCode.Of((string)format!, numbers))]);
        Judge(file, name, entry, codes);
    }

    private static void Judge(string file, string name, JsonObject entry, JsonNode answered)
    {
        if (Writing)
        {
            PivotCases.Write(file, name, "expect", answered);
            return;
        }
        var expected = PivotCases.Must(entry, "expect");
        Assert.True(JsonNode.DeepEquals(expected, answered), $"expected {expected.ToJsonString()}, answered {answered.ToJsonString()}");
    }

    // The family's culture a case names: invariant, or a Held Culture by its name.
    private static CultureInfo Culture(string locale)
        => ExGrid.Data.HeldCultures.Of(locale == "invariant" ? CultureInfo.InvariantCulture : CultureInfo.GetCultureInfo(locale));

    // What the package answers to a case: the report's counts, the formats not carried and the parts written, or how
    // it was refused.
    private static async Task<JsonNode> Answer(JsonObject document, JsonObject entry, CancellationToken ct)
    {
        var bench = PivotSourceCases.Open(document, entry);
        await using var reports = PivotReportSource.From(bench.Source);
        var options = new PivotXlsxOptions { Settings = Settings(document, entry), MaxLeaves = (int?)entry["maxLeaves"] };
        if (entry["sheetName"] is { } sheetName)
            options = options with { SheetName = (string)sheetName! };
        return await Written(async stream =>
        {
            var written = await PivotReportXlsxWriter.WriteAsync(reports, PivotCases.Layout(PivotCases.Must(entry, "layout")), stream, options, ct);
            return new JsonObject
            {
                ["rowCount"] = written.RowCount,
                ["columnCount"] = written.ColumnCount,
                ["notCarried"] = Formats(written.NotCarried),
                ["parts"] = PartsOf(stream.ToArray(), Held),
            };
        });
    }

    private static async Task<JsonNode> PivotTableAnswer(JsonObject document, JsonObject entry, CancellationToken ct)
    {
        var bench = PivotSourceCases.Open(document, entry);
        await using var reports = PivotReportSource.From(bench.Source);
        var options = new PivotTableXlsxOptions { Settings = Settings(document, entry), MaxLeaves = (int?)entry["maxLeaves"] };
        if (entry["dataSheetName"] is { } dataSheetName)
            options = options with { DataSheetName = (string)dataSheetName! };
        var holds = entry["holds"]?.AsArray().Select(part => (string)part!).ToArray() ?? PivotTable;
        return await Written(async stream =>
        {
            var written = await PivotTableXlsxWriter.WriteAsync(reports, PivotCases.Layout(PivotCases.Must(entry, "layout")), stream, options, ct);
            return new JsonObject
            {
                ["rowCount"] = written.RowCount,
                ["columnCount"] = written.ColumnCount,
                ["recordCount"] = written.RecordCount,
                ["notCarried"] = Formats(written.NotCarried),
                ["fieldsNotCarried"] = new JsonArray([.. written.FieldsNotCarried.Select(field => (JsonNode)new JsonObject { ["field"] = field.Field, ["what"] = Name(field.What) })]),
                ["parts"] = PartsOf(stream.ToArray(), holds),
            };
        });
    }

    private static PivotReportSettings Settings(JsonObject document, JsonObject entry)
    {
        var locale = (string)PivotCases.Inherited(document, entry, "locale")!;
        return PivotReportSettings.From(new PivotOptions
        {
            Culture = locale == "invariant" ? CultureInfo.InvariantCulture : CultureInfo.GetCultureInfo(locale),
            Label = PivotCases.Words(PivotCases.Inherited(document, entry, "words")),
        });
    }

    private static JsonArray Formats(IReadOnlyList<PivotXlsxNotCarried> fields) => new([.. fields.Select(field => (JsonNode)new JsonObject
    {
        ["valueField"] = field.ValueField, ["caption"] = field.Caption, ["format"] = field.Format,
    })]);

    // What a write answered, or how it was refused, nothing reaching the stream.
    private static async Task<JsonNode> Written(Func<MemoryStream, Task<JsonNode>> write)
    {
        using var stream = new MemoryStream();
        try
        {
            return await write(stream);
        }
        catch (PivotXlsxException refused)
        {
            Assert.Equal(0, stream.Length);
            var answer = new JsonObject { ["refused"] = Name(refused.Reason), ["saying"] = refused.Message };
            if (refused.SourceRefusal is { } source)
                answer["source"] = Name(source.Kind);
            return answer;
        }
        catch (ArgumentException thrown)
        {
            Assert.Equal(0, stream.Length);
            return PivotCases.Refusal(thrown);
        }
    }

    private static string Name<T>(T value) where T : struct, Enum => JsonNamingPolicy.CamelCase.ConvertName(value.ToString());

    // Each held part of the zip, in its order, as text with its line endings made one.
    internal static JsonArray PartsOf(byte[] file, string[] held)
    {
        using var zip = new ZipArchive(new MemoryStream(file), ZipArchiveMode.Read);
        return new JsonArray([.. zip.Entries.Where(e => held.Contains(e.FullName)).Select(e =>
        {
            using var reader = new StreamReader(e.Open(), Encoding.UTF8);
            return (JsonNode)new JsonArray(e.FullName, reader.ReadToEnd().ReplaceLineEndings("\n"));
        })]);
    }
}
