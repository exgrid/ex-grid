using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Xunit;
using static ExGrid.Data.Xlsx.Tests.Fixtures;

namespace ExGrid.Data.Xlsx.Tests.Cases;

/// <summary>
/// The shared cases of a worksheet read into a Snapshot (<c>tests/cases/xlsx-snapshot</c>; ADR-1002), run against
/// ExGrid.Data.Xlsx: a workbook, a Schema, and the Snapshot the read makes or how it was refused, worded alike on both sides. Their
/// other runner is <c>packages/data-xlsx/test/xlsx-snapshot-cases.test.ts</c>, and <c>tests/cases/README.md</c> says what a case
/// holds. With <c>EXGRID_WRITE_XLSX_CASES=1</c>, this one writes what ExGrid.Data.Xlsx answers into the source files.
/// </summary>
public class XlsxSnapshotCaseTests
{
    private static readonly string Root = Path.Combine(AppContext.BaseDirectory, "cases", "xlsx-snapshot");

    private static readonly Lock WriteGate = new();

    public static TheoryData<string, string> Cases()
    {
        var rows = new TheoryData<string, string>();
        foreach (var path in Directory.GetFiles(Root, "*.json").Order(StringComparer.Ordinal))
        {
            var document = JsonNode.Parse(File.ReadAllText(path))!;
            if ((string?)document["kind"] != "xlsxSnapshot")
                throw new InvalidOperationException($"{Path.GetFileName(path)} is of no kind this runner reads.");
            foreach (var entry in document["cases"]!.AsArray())
                rows.Add(Path.GetFileName(path), (string)entry!["name"]!);
        }
        return rows;
    }

    [Theory, MemberData(nameof(Cases))] // ADR-1002: a worksheet read into a Snapshot holds on ExGrid.Data.Xlsx
    public async Task Xlsx_snapshot(string file, string name)
    {
        var entry = JsonNode.Parse(File.ReadAllText(Path.Combine(Root, file)))!["cases"]!.AsArray().Single(c => (string?)c!["name"] == name)!.AsObject();
        XlsxCaseTests.Known(entry, "name", "schema", "workbook", "file", "options", "expect");
        var bytes = entry["file"] is JsonObject other ? XlsxCaseTests.FileOf(other) : Workbook(entry["workbook"]!.AsObject());
        var answer = await Answer(entry, bytes);
        if (Environment.GetEnvironmentVariable("EXGRID_WRITE_XLSX_CASES") == "1")
        {
            Write(file, name, answer);
            return;
        }
        Assert.True(entry.TryGetPropertyValue("expect", out var expected), "The case has no answer: write it with EXGRID_WRITE_XLSX_CASES=1.");
        Assert.True(JsonNode.DeepEquals(expected, answer), $"Expected {expected?.ToJsonString() ?? "null"}, answered {answer.ToJsonString()}.");
    }

    private static async Task<JsonNode> Answer(JsonObject entry, byte[] bytes)
    {
        var given = entry["options"]?.AsObject() ?? [];
        XlsxCaseTests.Known(given, "maxCells", "password");
        var options = new XlsxReadOptions
        {
            MaxCells = given["maxCells"] is { } cells ? (long)cells : XlsxReadOptions.DefaultMaxCells,
            Password = (string?)given["password"],
        };
        try
        {
            return SnapshotAnswer(await Schema(entry["schema"]!.AsObject()).ReadAsync(new MemoryStream(bytes, writable: false), options, Token));
        }
        catch (SnapshotException refused)
        {
            return new JsonObject { ["refused"] = new JsonObject { ["message"] = refused.Message, ["row"] = refused.Row, ["column"] = refused.Column } };
        }
        catch (XlsxException refused)
        {
            var reason = refused.Reason.ToString();
            return new JsonObject { ["file"] = new JsonObject { ["reason"] = char.ToLowerInvariant(reason[0]) + reason[1..], ["message"] = refused.Message } };
        }
        catch (ArgumentException refused)
        {
            return new JsonObject { ["schema"] = refused.Message.Replace(" (Parameter 'schema')", "", StringComparison.Ordinal) };
        }
    }

    internal static JsonObject SnapshotAnswer(Snapshot snapshot) => new()
    {
        ["rows"] = snapshot.RowCount,
        ["recordKey"] = snapshot.RecordKey?.Name,
        ["columns"] = new JsonArray([.. snapshot.Columns.Select(column => (JsonNode)new JsonObject
        {
            ["name"] = column.Name,
            ["caption"] = column.Caption,
            ["kind"] = column.Kind.ToString().ToLowerInvariant(),
            ["values"] = new JsonArray([.. snapshot.Rows.Select(row => Value(snapshot.ValueAt(row, column)))]),
        })]),
    };

    /// <summary>A value as a case writes it: a Decimal and an Integer as text, so that JSON keeps every digit, and a Date as ISO 8601.</summary>
    private static JsonNode? Value(object? value) => value switch
    {
        null => null,
        string text => text,
        decimal number => number.ToString(CultureInfo.InvariantCulture),
        long whole => whole.ToString(CultureInfo.InvariantCulture),
        double number => number,
        bool truth => truth,
        DateTime date => date.ToString(date.TimeOfDay == TimeSpan.Zero ? "yyyy-MM-dd" : "yyyy-MM-ddTHH:mm:ss.FFFFFFF", CultureInfo.InvariantCulture),
        _ => throw new InvalidOperationException($"{value.GetType()} is not a value a Snapshot holds."),
    };

    private static XlsxSchema Schema(JsonObject written)
    {
        XlsxCaseTests.Known(written, "columns", "sheet", "table", "range", "hasHeader", "blankText", "recordKey");
        var schema = new XlsxSchema([.. written["columns"]!.AsArray().Select(node =>
        {
            var column = node!.AsObject();
            XlsxCaseTests.Known(column, "name", "kind", "header", "position", "caption", "blankText");
            return new XlsxSchemaColumn((string)column["name"]!, Enum.Parse<SnapshotKind>((string)column["kind"]!, ignoreCase: true))
            {
                Header = (string?)column["header"],
                Position = (int?)column["position"],
                Caption = (string?)column["caption"],
                BlankText = Texts(column["blankText"]),
            };
        })])
        {
            Sheet = (string?)written["sheet"],
            Table = (string?)written["table"],
            Range = (string?)written["range"],
            BlankText = Texts(written["blankText"]),
            RecordKey = (string?)written["recordKey"],
        };
        return written["hasHeader"] is { } has ? schema with { HasHeader = (bool)has } : schema;
    }

    private static string[]? Texts(JsonNode? node) => node?.AsArray().Select(t => (string)t!).ToArray();

    /// <summary>The workbook a case writes sheet by sheet: its cell formats, a number format each, its worksheets and their tables.</summary>
    private static byte[] Workbook(JsonObject given)
    {
        XlsxCaseTests.Known(given, "sheets", "formats", "date1904");
        var parts = new List<(string, string)>();
        var sheets = new StringBuilder();
        var sheetRels = new StringBuilder();
        var tables = 0;
        var number = 0;
        foreach (var sheet in given["sheets"]!.AsArray().Select(s => s!.AsObject()))
        {
            XlsxCaseTests.Known(sheet, "name", "data", "state", "tail", "tables");
            number++;
            var state = (string?)sheet["state"] is { } hidden ? $" state=\"{hidden}\"" : "";
            sheets.Append($"""<sheet name="{(string)sheet["name"]!}" sheetId="{number}"{state} r:id="rId{number}"/>""");
            sheetRels.Append($"""<Relationship Id="rId{number}" Type="{Rel}/worksheet" Target="worksheets/sheet{number}.xml"/>""");
            parts.Add(($"xl/worksheets/sheet{number}.xml", Sheet(XlsxCaseTests.Text(sheet["data"]!), "", (string?)sheet["tail"] ?? "")));
            if (sheet["tables"] is not JsonArray declared)
                continue;
            var tableRels = new StringBuilder();
            foreach (var table in declared.Select(t => t!.AsObject()))
            {
                XlsxCaseTests.Known(table, "name", "ref", "columns", "headers", "totals");
                tables++;
                tableRels.Append($"""<Relationship Id="rId{tables}" Type="{Rel}/table" Target="../tables/table{tables}.xml"/>""");
                var rows = ((bool?)table["headers"] == false ? " headerRowCount=\"0\"" : "") + ((bool?)table["totals"] == true ? " totalsRowCount=\"1\"" : "");
                var columns = string.Concat(table["columns"]!.AsArray().Select((c, i) => $"""<tableColumn id="{i + 1}" name="{(string)c!}"/>"""));
                parts.Add(($"xl/tables/table{tables}.xml",
                    $"""<table xmlns="{Main}" id="{tables}" name="{(string)table["name"]!}" displayName="{(string)table["name"]!}" ref="{(string)table["ref"]!}"{rows}><tableColumns count="{table["columns"]!.AsArray().Count}">{columns}</tableColumns></table>"""));
            }
            parts.Add(($"xl/worksheets/_rels/sheet{number}.xml.rels", $"""<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{tableRels}</Relationships>"""));
        }
        if (given["formats"] is JsonArray formats)
        {
            // Each a built-in format's id, or a code of its own.
            var codes = formats.Select((f, i) => f!.GetValueKind() == JsonValueKind.String ? $"""<numFmt numFmtId="{200 + i}" formatCode="{(string)f!}"/>""" : "").Where(f => f.Length > 0).ToArray();
            var cellFormats = string.Concat(formats.Select((f, i) => $"""<xf numFmtId="{(f!.GetValueKind() == JsonValueKind.String ? 200 + i : (int)f!)}" fontId="0" fillId="0" borderId="0"/>"""));
            parts.Add(("xl/styles.xml", $"""<styleSheet xmlns="{Main}"><numFmts count="{codes.Length}">{string.Concat(codes)}</numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellXfs count="{formats.Count}">{cellFormats}</cellXfs></styleSheet>"""));
            sheetRels.Append($"""<Relationship Id="rIdStyles" Type="{Rel}/styles" Target="styles.xml"/>""");
        }
        var types = string.Concat(Enumerable.Range(2, Math.Max(0, number - 1)).Select(i => $"""<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>"""));
        return Zip([
            ("[Content_Types].xml", ContentTypes(extra: types)),
            ("_rels/.rels", RootRels),
            ("xl/workbook.xml", WorkbookXml(sheets.ToString(), (bool?)given["date1904"] == true ? "<workbookPr date1904=\"1\"/>" : "")),
            ("xl/_rels/workbook.xml.rels", $"""<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{sheetRels}</Relationships>"""),
            .. parts]);
    }

    private static void Write(string file, string name, JsonNode answer)
    {
        lock (WriteGate)
        {
            var path = Path.Combine(SourceRoot(), file);
            var document = JsonNode.Parse(File.ReadAllText(path))!;
            document["cases"]!.AsArray().Single(c => (string?)c!["name"] == name)!.AsObject()["expect"] = answer.DeepClone();
            File.WriteAllText(path, document.ToJsonString(new JsonSerializerOptions
            {
                WriteIndented = true,
                IndentSize = 2,
                Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
            }) + "\n");
        }
    }

    private static string SourceRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "dotnet", "ExGrid.slnx")))
                return Path.Combine(dir.FullName, "tests", "cases", "xlsx-snapshot");
        }
        throw new InvalidOperationException("The repository holding dotnet/ExGrid.slnx is not above the test's directory.");
    }
}
