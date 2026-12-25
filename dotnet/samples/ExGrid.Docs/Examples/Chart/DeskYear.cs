using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Twelve desks' P&amp;L to date over the weeks of 2026, whose lines cross all year.</summary>
public static class DeskYear
{
    /// <summary>A desk: its P&amp;L to date at each week's end, in USD millions, where it stands and its worst week.</summary>
    public sealed record Desk(string Id, string Name, double[] Pnl)
    {
        public double Now => Pnl[^1];

        public double WorstWeek => Pnl.Zip(Pnl.Skip(1), (before, after) => after - before).Min();
    }

    private static readonly DateOnly[] Weeks = [.. Enumerable.Range(0, 51).Select(i => new DateOnly(2026, 1, 9).AddDays(7 * i))];

    /// <summary>The desks, in no order.</summary>
    public static readonly Desk[] Desks =
    [
        .. new[] { "Rates", "Credit", "FX", "Equities", "Commodities", "Emerging", "Mortgages", "Funding", "Volatility", "Macro", "Swaps", "Munis" }
            .Select((name, i) => new Desk(name.ToLowerInvariant(), name, [.. Weeks.Select((_, x) => Pnl(i, x))])),
    ];

    /// <summary>A line a desk.</summary>
    public static readonly ChartDefinition Definition = new(ChartAxis.Dates(),
    [
        .. Desks.Select(desk => ChartSeries.Of(desk.Id, desk.Name, SeriesKind.Level,
            Weeks.Zip(desk.Pnl, (week, pnl) => new ChartPoint(week.DayNumber, ChartValue.Of(pnl)))) with { FormatCode = "0.0" }),
    ]);

    // Wanders the same way every time, and starts the year at nothing.
    private static double Pnl(int desk, int week)
    {
        double At(int x) => 9 * Math.Sin(x / (6 + desk * 0.7) + desk * 1.9) + (desk % 5 - 2) * x / 9.0 + 2 * Math.Sin(x * 0.9 + desk);
        return Math.Round(At(week) - At(0), 1);
    }
}
