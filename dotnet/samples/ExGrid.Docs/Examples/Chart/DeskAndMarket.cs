using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>What a desk made and what the market did, two charts of their own: the P&amp;L a day, and the volatility each Friday.</summary>
public static class DeskAndMarket
{
    private static readonly DateOnly Start = new(2026, 9, 1);

    private static readonly DateOnly[] Weekdays =
        [.. Enumerable.Range(0, 114).Select(d => Start.AddDays(d)).Where(d => d.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday))];

    /// <summary>A bar a weekday, in USD millions.</summary>
    public static readonly ChartDefinition Pnl = new(ChartAxis.Dates("Day") with { FormatCode = "d mmm" },
        [ChartSeries.Of("pnl", "P&L", SeriesKind.Amount, Weekdays.Select((day, i) => new ChartPoint(day.DayNumber, Made(day, i)))) with { FormatCode = "0.0\"M\"" }]);

    /// <summary>A point a Friday, in per cent a year.</summary>
    public static readonly ChartDefinition Volatility = new(ChartAxis.Dates("Week ending") with { FormatCode = "d mmm" },
        [ChartSeries.Of("vol", "Implied volatility", SeriesKind.Level,
            Weekdays.Where(day => day.DayOfWeek == DayOfWeek.Friday).Select(day => new ChartPoint(day.DayNumber, Implied(day)))) with
        {
            FormatCode = "0.0%", FromZero = false, Keys = new AppearanceKeys("Volatility", null, "circle"),
        }]);

    // The market broke on 5 November and took three weeks to calm down; the desk was short of volatility.
    private static decimal Shock(DateOnly day) => day.DayNumber - new DateOnly(2026, 11, 5).DayNumber is >= 0 and var since ? Math.Max(0, 21 - since) / 21m : 0;

    private static decimal Made(DateOnly day, int i) => (((i * 37) % 23) - 9) * 0.12m - Shock(day) * (i % 3 == 0 ? 1.1m : 3.6m);

    private static decimal Implied(DateOnly day) => 0.142m + ((day.DayNumber / 7 * 5) % 7) * 0.0021m + Shock(day) * 0.118m;
}
