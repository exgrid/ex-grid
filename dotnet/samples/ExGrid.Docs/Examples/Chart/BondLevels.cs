using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>A year of an invented ten-year bond: its price on the left axis, and on the right the yield it is worth it at.</summary>
public static class BondLevels
{
    private const double Coupon = 4.0;
    private const int Years = 10;

    private static readonly DateOnly[] Weekdays =
        [.. Enumerable.Range(0, 364).Select(d => new DateOnly(2026, 1, 1).AddDays(d)).Where(d => d.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday))];

    /// <summary>The two lines, on an axis that asks for a Crosshair.</summary>
    public static readonly ChartDefinition Definition = new(ChartAxis.Dates() with { Crosshair = true },
    [
        Line("price", "Price", "0.00", i => Math.Round(Price(Yield(i)), 2)),
        Line("yield", "Yield", "0.00%", i => Math.Round(Yield(i), 4)) with { Axis = AxisSide.Right },
    ]);

    private static ChartSeries Line(string id, string name, string code, Func<int, double> value) =>
        ChartSeries.Of(id, name, SeriesKind.Level, Weekdays.Select((day, i) => new ChartPoint(day.DayNumber, ChartValue.Of(value(i))))) with { FormatCode = code, FromZero = false };

    // Rises into the summer and comes back, the same way every time.
    private static double Yield(int day) => 0.041 + 0.0055 * Math.Sin(day / 42.0 - 0.6) + 0.0009 * Math.Sin(day / 6.0) + 0.0003 * Math.Sin(day * 1.9);

    // What ten yearly coupons and the hundred at the end are worth at a yield.
    private static double Price(double yield) => Enumerable.Range(1, Years).Sum(year => (year == Years ? 100 + Coupon : Coupon) / Math.Pow(1 + yield, year));
}
