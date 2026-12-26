using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Three tables read by colour: what moves with what, which desk earned when, and at which hour of the week the fills come.</summary>
public static class DeskHeat
{
    private static readonly string[] Factors = ["USD rates", "EUR rates", "Credit", "Equities", "FX", "Oil"];

    // The half of the matrix under its diagonal; the other half mirrors it.
    private static readonly decimal[][] Under = [[0.82m], [-0.31m, -0.24m], [-0.18m, -0.09m, 0.67m], [0.44m, 0.12m, -0.52m, -0.38m], [0.06m, 0.11m, 0.35m, 0.29m, -0.47m]];

    /// <summary>How the daily moves of six risk factors go together: a row a factor, its correlation written in each cell, parted at zero.</summary>
    public static readonly ChartDefinition Correlations = new(ChartAxis.Categories(Factors),
        [.. Factors.Select((name, row) => ChartSeries.Of(name, name, SeriesKind.Level, [.. Factors.Select((_, column) => new ChartPoint(column, ChartValue.Of(Correlation(row, column))))]) with
        {
            FormatCode = "0.00", PointLabels = new([LabelAt.All]),
        })])
    {
        HeatMap = new HeatMap { Centre = 0, Title = "Correlation" },
    };

    private static decimal Correlation(int a, int b) => a == b ? 1 : Under[Math.Max(a, b) - 1][Math.Min(a, b)];

    private static readonly DateOnly[] Months =
    [
        new(2025, 12, 31), new(2026, 1, 30), new(2026, 2, 27), new(2026, 3, 31), new(2026, 4, 30), new(2026, 5, 29), new(2026, 6, 30), new(2026, 7, 31), new(2026, 8, 31), new(2026, 9, 30), new(2026, 10, 30), new(2026, 11, 30),
    ];

    // In thousands of dollars. Digital assets opened in April and has no figure before.
    private static readonly (string Desk, int?[] Earned)[] Desks =
    [
        ("Rates", [1240, 1710, 480, 1690, 1730, 310, 1820, 1290, 1400, 960, 2110, 1480]),
        ("Credit", [610, 220, -1380, -940, 350, 780, 640, 120, -260, 540, 910, 700]),
        ("FX options", [330, 610, 290, 1210, -410, 590, 1620, 210, 680, 430, -150, 520]),
        ("FX spot", [180, 240, 390, 510, 120, 60, 280, 330, 90, 210, 170, 260]),
        ("Equity derivatives", [-720, 940, -1910, -2240, 1180, 1430, 870, 1020, -640, 1310, 1890, 1150]),
        ("Commodities", [450, -180, 760, 1520, 1880, -930, 240, -510, 610, 380, -290, 170]),
        ("Repo", [90, 110, 140, 260, 130, 120, 150, 110, 100, 190, 140, 120]),
        ("Digital assets", [null, null, null, null, -340, 620, -880, 1050, -1240, 290, 1730, -460]),
    ];

    /// <summary>What each desk earned in each month, as a query answers it: a row a desk and month, and none for a desk that was not there yet.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("month", Rows.Select(r => r.Month).ToArray()),
        ("desk", Rows.Select(r => r.Desk).ToArray()),
        ("pnl", Rows.Select(r => r.Pnl).ToArray()));

    private static IEnumerable<(DateOnly Month, string Desk, decimal Pnl)> Rows =>
        Desks.SelectMany(d => Months.Zip(d.Earned).Where(m => m.Second is not null).Select(m => (m.First, d.Desk, m.Second!.Value * 1000m)));

    /// <summary>The same as a chart, in millions of dollars: a row a desk, blue where it earned and red where it lost, as deep on either side.</summary>
    public static readonly ChartDefinition Earned = new(ChartAxis.Dates("Month end"),
        [.. Desks.Select(d => ChartSeries.Of(d.Desk, d.Desk, SeriesKind.Amount,
            [.. Months.Zip(d.Earned).Where(m => m.Second is not null).Select(m => new ChartPoint(m.First.DayNumber, ChartValue.Of(m.Second!.Value / 1000m)))]) with
        {
            FormatCode = "0.0", PointLabels = new([LabelAt.All]),
        })])
    {
        HeatMap = new HeatMap { Centre = 0, Title = "P&L, USD m" },
    };

    private static readonly (string Day, int[] Fills)[] Week =
    [
        ("Monday", [12, 48, 96, 71, 55, 38, 82, 141, 118, 67, 29]), ("Tuesday", [15, 62, 104, 80, 58, 41, 95, 168, 133, 72, 25]), ("Wednesday", [14, 59, 112, 84, 60, 47, 101, 214, 187, 90, 31]),
        ("Thursday", [18, 66, 109, 79, 63, 44, 99, 176, 140, 75, 27]), ("Friday", [11, 51, 88, 64, 49, 33, 131, 193, 92, 40, 9]),
    ];

    /// <summary>How many fills came in each hour of the week: no value to part at, so one hue, the deeper the more.</summary>
    public static readonly ChartDefinition Fills = new(ChartAxis.Numbers("Hour, London"),
        [.. Week.Select(d => ChartSeries.Of(d.Day, d.Day, SeriesKind.Amount, [.. d.Fills.Select((n, i) => new ChartPoint(8 + i, ChartValue.Of((decimal)n)))]) with { FormatCode = "#,##0" })])
    {
        HeatMap = new HeatMap { Title = "Fills" },
    };
}
