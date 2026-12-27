using System.Globalization;
using System.Text;
using System.Text.Json;
using ExChart.Engine;
using global::ExGrid.Data;
using Xunit;

namespace ExChart.Components.Tests.Cases;

/// <summary>
/// The shared cases of a Snapshot read as a Chart Spec's table (<c>tests/cases/chart-snapshot</c>; ADR-0322), run against
/// <see cref="SnapshotChartData"/>. Vitest runs the same file against <c>snapshotChartData</c> of <c>@ex-grid/chart</c>
/// (<c>packages/chart/test/snapshot-chart-cases.test.ts</c>); <c>tests/cases/README.md</c> says what it holds.
/// </summary>
public class SnapshotChartCaseTests
{
    private static readonly string File = Path.Combine(AppContext.BaseDirectory, "cases", "chart-snapshot", "snapshot.json");

    public static TheoryData<string> Cases()
    {
        var rows = new TheoryData<string>();
        foreach (var entry in Read())
            rows.Add(entry.GetProperty("name").GetString()!);
        return rows;
    }

    [Theory, MemberData(nameof(Cases))] // ADR-0322: a file read into a Snapshot is a Chart Spec's table as it is
    public async Task A_snapshot_is_read_as_a_table(string name)
    {
        var entry = Read().Single(c => c.GetProperty("name").GetString() == name);
        var schema = new CsvSchema(entry.GetProperty("schema").GetProperty("columns").EnumerateArray()
            .Select(c => new CsvColumn(c.GetProperty("name").GetString()!, Enum.Parse<SnapshotKind>(c.GetProperty("kind").GetString()!, ignoreCase: true)))
            .ToArray());
        using var file = new MemoryStream(Encoding.UTF8.GetBytes(entry.GetProperty("csv").GetString()!));
        var data = new SnapshotChartData(await schema.ReadAsync(file, cancellationToken: TestContext.Current.CancellationToken));

        if (entry.TryGetProperty("table", out var table))
        {
            Assert.Equal(table.GetProperty("version").GetString(), data.Version.ToString(CultureInfo.InvariantCulture));
            Assert.Equal(table.GetProperty("columns").EnumerateArray().Select(c => c.GetString()), data.Columns);
            Assert.Equal(table.GetProperty("rows").GetInt32(), data.RowCount);
            foreach (var column in table.GetProperty("values").EnumerateObject())
                Assert.Equal(column.Value.EnumerateArray().Select(v => v.GetRawText()), Enumerable.Range(0, data.RowCount).Select(row => Written(data.Value(column.Name, row))));
            return;
        }
        var answered = ChartSpec.Answer(entry.GetProperty("spec").GetString()!, handle => handle == "rates" ? data : null);
        var answer = entry.GetProperty("answer");
        Assert.Equal(answer.GetProperty("text").GetString(), answered.Text);
        Assert.Equal(answer.GetProperty("accepted").GetBoolean(), answered.Accepted);
    }

    // A value as a case writes it: as JSON, a decimal without the zeros its scale keeps.
    private static string Written(object? value) => value switch
    {
        null => "null",
        DateTime at => $"\"{at.ToString(at.TimeOfDay == TimeSpan.Zero ? "yyyy-MM-dd" : "yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture)}\"",
        decimal number => $"\"{number.ToString("0.############################", CultureInfo.InvariantCulture)}\"",
        long number => $"\"{number.ToString(CultureInfo.InvariantCulture)}\"",
        double or bool or string => JsonSerializer.Serialize(value),
        _ => throw new InvalidOperationException($"A Snapshot handed a chart a {value.GetType()}."),
    };

    private static List<JsonElement> Read()
    {
        using var document = JsonDocument.Parse(System.IO.File.ReadAllText(File));
        var root = document.RootElement.Clone();
        if (root.GetProperty("kind").GetString() != "chartSnapshot")
            throw new InvalidOperationException("chart-snapshot/snapshot.json is of another kind than this runner reads.");
        return [.. root.GetProperty("cases").EnumerateArray()];
    }
}
