using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using ExGrid.Data;
using Xunit;

namespace ExGrid.Exports.Tests;

/// <summary>
/// What the shared cases of an Export Table written to a file give a writer (<c>tests/cases/export</c>; ADR-1004): the table a
/// case writes, a refusal as a case expects it, and the answers written back. ExGrid.Data.Xlsx's case runner compiles this file
/// too, so the CSV and the <c>.xlsx</c> of one table are written from one reading of it.
/// </summary>
internal static class ExportCases
{
    private static readonly string Root = Path.Combine(AppContext.BaseDirectory, "cases", "export");

    private static readonly Lock WriteGate = new();

    /// <summary>The file and the name of every case of the files of <paramref name="kind"/>.</summary>
    public static TheoryData<string, string> Of(string kind)
    {
        var rows = new TheoryData<string, string>();
        foreach (var path in Directory.GetFiles(Root, "*.json").Order(StringComparer.Ordinal))
        {
            var document = Read(path);
            if ((string?)Must(document, "kind") != kind)
                continue;
            foreach (var entry in Must(document, "cases")!.AsArray())
                rows.Add(Path.GetFileName(path), (string)Must(entry!.AsObject(), "name")!);
        }
        return rows;
    }

    /// <summary>The case of that name.</summary>
    public static JsonObject Entry(string file, string name) => Named(Read(Path.Combine(Root, file)), name);

    /// <summary>Holds the answer to the case, or writes it into the source file.</summary>
    public static void Hold(string file, string name, JsonNode answer, bool writing)
    {
        if (writing)
        {
            Write(file, name, answer);
            return;
        }
        var expected = Must(Entry(file, name), "expect");
        Assert.True(JsonNode.DeepEquals(expected, answer), $"Expected {expected?.ToJsonString()}, answered {answer.ToJsonString()}.");
    }

    /// <summary>The key's value, which the case must write.</summary>
    public static JsonNode? Must(JsonObject written, string key) =>
        written.TryGetPropertyValue(key, out var value) ? value : throw new InvalidOperationException($"The case leaves out '{key}'.");

    /// <summary>Fails a case whose object names a key the cases do not.</summary>
    public static void Known(JsonObject written, params string[] keys)
    {
        if (written.Select(pair => pair.Key).FirstOrDefault(key => !keys.Contains(key)) is { } unknown)
            throw new InvalidOperationException($"'{unknown}' is not a key the cases name here.");
    }

    /// <summary>A row of a case's table, by its number from 1.</summary>
    public sealed record CaseRow(int Number, object?[] Values);

    /// <summary>The table a case writes.</summary>
    public static ExportTable<CaseRow> Table(JsonObject written)
    {
        Known(written, "columns", "rows", "headerTiers", "emphasised");
        CaseRow[] rows = [.. Must(written, "rows")!.AsArray().Select((row, index) => new CaseRow(index + 1, [.. row!.AsArray().Select(Value)]))];
        var columns = Must(written, "columns")!.AsArray().Select((node, at) =>
        {
            var column = node!.AsObject();
            Known(column, "name", "header", "shown");
            var shown = column["shown"]?.AsArray();
            return new ExportColumn<CaseRow>((string)Must(column, "name")!, row => row.Values[at],
                column["header"] is { } header ? Text(header) : null, shown is null ? null : row => Text(shown[row.Number - 1]!));
        }).ToArray();
        var emphasised = written["emphasised"]?.AsArray().Select(number => (int)number!).ToHashSet();
        return new ExportTable<CaseRow>(columns, rows)
        {
            HeaderTiers = [.. (written["headerTiers"]?.AsArray() ?? []).Select(tier => (IReadOnlyList<ExportHeader>)
                [.. tier!.AsArray().Select(header => new ExportHeader(Text(header![0]!), (int)header[1]!, (int)header[2]!))])],
            Emphasised = emphasised is null ? null : row => emphasised.Contains(row.Number),
        };
    }

    // A row's value as a case writes it.
    private static object? Value(JsonNode? node)
    {
        switch (node?.GetValueKind())
        {
            case null: return null;
            case JsonValueKind.True: return true;
            case JsonValueKind.False: return false;
            case JsonValueKind.Number: return (double)node;
            case JsonValueKind.String: return (string)node!;
        }
        var written = node.AsObject();
        if (written["repeat"] is { } repeated)
            return string.Concat(Enumerable.Repeat((string)repeated!, (int)Must(written, "times")!));
        var (kind, value) = written.Single();
        var text = (string)value!;
        return kind switch
        {
            "decimal" => decimal.Parse(text, CultureInfo.InvariantCulture),
            "integer" => long.Parse(text, CultureInfo.InvariantCulture),
            "double" => double.Parse(text, CultureInfo.InvariantCulture),
            "date" => DateOnly.ParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture),
            "dateTime" => DateTime.ParseExact(text, "yyyy-MM-ddTHH:mm:ss.FFFFFFF", CultureInfo.InvariantCulture),
            "offset" => DateTimeOffset.ParseExact(text, "yyyy-MM-ddTHH:mm:sszzz", CultureInfo.InvariantCulture),
            "time" => TimeOnly.ParseExact(text, "HH:mm:ss.FFFFFFF", CultureInfo.InvariantCulture),
            "utf16" => Text(node),
            _ => throw new InvalidOperationException($"'{kind}' is not a value the cases name."),
        };
    }

    // Text as a case writes it: a string, or {"utf16": …} with \uXXXX escapes for text JSON cannot hold.
    private static string Text(JsonNode node) => node is JsonObject written
        ? Regex.Replace((string)Must(written, "utf16")!, @"\\u([0-9a-fA-F]{4})", match => ((char)Convert.ToInt32(match.Groups[1].Value, 16)).ToString())
        : (string)node!;

    /// <summary>A refusal as a case expects it, or null for any other exception, which then fails the case.</summary>
    public static JsonObject? Refusal(Exception thrown) => thrown switch
    {
        ExportException refused => new JsonObject
        {
            ["refused"] = new JsonObject
            {
                ["refusal"] = JsonNamingPolicy.CamelCase.ConvertName(refused.Refusal.ToString()),
                ["row"] = refused.Row,
                ["column"] = refused.Column,
                ["message"] = refused.Message,
            },
        },
        ArgumentException => new JsonObject { ["refused"] = "argument" },
        _ => null,
    };

    private static JsonObject Read(string path) => JsonNode.Parse(File.ReadAllText(path))!.AsObject();

    private static JsonObject Named(JsonObject document, string name) =>
        Must(document, "cases")!.AsArray().Single(entry => (string?)entry!["name"] == name)!.AsObject();

    private static void Write(string file, string name, JsonNode answer)
    {
        lock (WriteGate)
        {
            var root = new DirectoryInfo(AppContext.BaseDirectory);
            while (root is not null && !File.Exists(Path.Combine(root.FullName, "tests", "cases", "README.md")))
                root = root.Parent;
            var path = Path.Combine(root?.FullName ?? throw new InvalidOperationException("The tests do not run in a checkout."), "tests", "cases", "export", file);
            var document = Read(path);
            Named(document, name)["expect"] = answer.DeepClone();
            File.WriteAllText(path, document.ToJsonString(new JsonSerializerOptions
            {
                WriteIndented = true,
                IndentSize = 2,
                Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
            }) + "\n");
        }
    }
}
