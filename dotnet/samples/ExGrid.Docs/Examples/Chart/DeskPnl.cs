using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>
/// A long table, as a query answers one: a row a month and desk, with the desk's P&amp;L to date and its plan. Credit
/// opened in April, so it has no rows before.
/// </summary>
public static class DeskPnl
{
    private static readonly DateOnly[] Months =
        [new(2026, 1, 30), new(2026, 2, 27), new(2026, 3, 31), new(2026, 4, 30), new(2026, 5, 29), new(2026, 6, 30), new(2026, 7, 31), new(2026, 8, 31), new(2026, 9, 30)];

    private static readonly (string Desk, int From, double[] Pnl, double PlanAMonth)[] Desks =
    [
        ("Rates", 0, [1_200_000, 2_900_000, 3_400_000, 5_100_000, 6_800_000, 7_100_000, 8_900_000, 10_200_000, 11_600_000], 1_250_000),
        ("FX", 0, [600_000, 900_000, 2_100_000, 1_700_000, 2_300_000, 3_900_000, 4_100_000, 4_800_000, 5_200_000], 700_000),
        ("Credit", 3, [-400_000, -900_000, 300_000, 1_100_000, 900_000, 2_000_000], 400_000),
    ];

    /// <summary>The rows, month by month: month, desk, pnl, plan.</summary>
    public static readonly IChartData Table = Make();

    private static IChartData Make()
    {
        var rows = Months.SelectMany((month, m) => Desks.Where(d => m >= d.From)
            .Select(d => (month, d.Desk, Pnl: d.Pnl[m - d.From], Plan: d.PlanAMonth * (m - d.From + 1)))).ToArray();
        return global::ExChart.Engine.ChartData.Of(
            ("month", rows.Select(r => r.month).ToArray()),
            ("desk", rows.Select(r => r.Desk).ToArray()),
            ("pnl", rows.Select(r => r.Pnl).ToArray()),
            ("plan", rows.Select(r => r.Plan).ToArray()));
    }
}
