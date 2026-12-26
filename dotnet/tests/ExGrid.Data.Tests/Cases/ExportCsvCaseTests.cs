using System.Text;
using System.Text.Json.Nodes;
using ExGrid.Exports.Tests;
using Xunit;

namespace ExGrid.Data.Tests.Cases;

/// <summary>
/// The shared cases of an Export Table written as CSV (<c>tests/cases/export</c>; ADR-1004), run against ExGrid.Data: the text
/// of each file, or how the table was refused. The Script Core's runner is
/// <c>packages/data/test/export-csv-cases.test.ts</c>; <c>tests/cases/README.md</c> says what a file holds. With
/// <c>EXGRID_WRITE_DATA_CASES=1</c>, the runner writes what ExGrid.Data answers into each case of the source file.
/// </summary>
public class ExportCsvCaseTests
{
    public static TheoryData<string, string> Cases() => ExportCases.Of("exportCsv");

    [Theory, MemberData(nameof(Cases))] // ADR-1004: a case of a table written as CSV holds on ExGrid.Data
    public async Task Export_csv(string file, string name) =>
        ExportCases.Hold(file, name, await Answer(ExportCases.Entry(file, name)), CsvReadCaseTests.Writing);

    private static async Task<JsonNode> Answer(JsonObject entry)
    {
        var stream = new MemoryStream();
        try
        {
            var table = ExportCases.Table(ExportCases.Must(entry, "table")!.AsObject());
            await ExportCsv.WriteAsync(table, stream, Options(entry["options"]?.AsObject()), TestContext.Current.CancellationToken);
        }
        catch (Exception thrown) when (ExportCases.Refusal(thrown) is { } refusal)
        {
            Assert.Equal(0, stream.Length);
            return refusal;
        }
        // Decoded with its byte order mark, which a reader of text drops.
        return new JsonObject { ["text"] = new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(stream.ToArray()) };
    }

    private static ExportCsvOptions? Options(JsonObject? written)
    {
        if (written is null)
            return null;
        ExportCases.Known(written, "values", "separator", "headers", "byteOrderMark", "sanitizeFormulas");
        return new ExportCsvOptions
        {
            Values = Enum.Parse<ExportCsvValues>((string?)written["values"] ?? "value", ignoreCase: true),
            Separator = Enum.Parse<CsvSeparator>((string?)written["separator"] ?? "comma", ignoreCase: true),
            Headers = (bool?)written["headers"] ?? true,
            ByteOrderMark = (bool?)written["byteOrderMark"] ?? true,
            SanitizeFormulas = (bool?)written["sanitizeFormulas"] ?? false,
        };
    }
}
