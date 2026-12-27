using System.Text;
using ExChart;
using ExChart.Engine;
using ExGrid.Data;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>A CSV read under a Schema and drawn by a Chart Spec, with nothing converted between them.</summary>
public static class YieldsCsv
{
    /// <summary>A file as a user would choose one with Blazor's <c>InputFile</c>: sample yields in percent, with no 2-year on the 17th.</summary>
    public const string File = """
        Day,2Y,10Y
        2026-12-14,3.512,3.944
        2026-12-15,3.498,3.951
        2026-12-16,3.527,3.987
        2026-12-17,,4.012
        2026-12-18,3.561,4.034
        2026-12-21,3.549,4.021
        2026-12-22,3.534,3.998
        2026-12-23,3.518,3.976
        2026-12-24,3.522,3.981

        """;

    /// <summary>The size the chart is drawn and answered at.</summary>
    public static readonly ChartMetrics Size = new(720, 300);

    // The columns this application knows, declared: nothing is guessed.
    private static readonly CsvSchema Schema = new(
    [
        new CsvColumn("Day", SnapshotKind.Date),
        new CsvColumn("2Y", SnapshotKind.Decimal),
        new CsvColumn("10Y", SnapshotKind.Decimal),
    ]);

    // As an AI writes it: the file is named by its Data Handle, and the spec holds none of its numbers.
    private const string Spec = """
        {
          "version": 1,
          "axis": { "values": "dates", "title": "Day" },
          "series": [
            { "id": "2y", "name": "2-year", "kind": "level", "data": "yields", "x": "Day", "y": "2Y", "fromZero": false },
            { "id": "10y", "name": "10-year", "kind": "level", "data": "yields", "x": "Day", "y": "10Y", "fromZero": false }
          ]
        }
        """;

    /// <summary>The chart of a file, or why the file or the spec was refused.</summary>
    public static async Task<ChartSpecAnswer> DrawAsync(string csv)
    {
        try
        {
            var snapshot = await Schema.ReadAsync(new MemoryStream(Encoding.UTF8.GetBytes(csv)));
            // The Snapshot is the spec's table as it is: its dates need no conversion.
            var table = new SnapshotChartData(snapshot);
            return ChartSpec.Answer(Spec, handle => handle == "yields" ? table : null, Size);
        }
        catch (SnapshotException refused)
        {
            return new ChartSpecAnswer(false, refused.Message, null);
        }
    }
}
