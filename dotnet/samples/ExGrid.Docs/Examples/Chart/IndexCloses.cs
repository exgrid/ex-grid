using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Four years of an index's daily close, a point a weekday: too many to tell apart at a chart's width, and each there once it is zoomed.</summary>
public static class IndexCloses
{
    private static readonly DateOnly First = new(2023, 1, 2);

    /// <summary>The closes, in index points.</summary>
    public static readonly ChartDefinition Definition = new(ChartAxis.Dates("Day"),
        [ChartSeries.Of("close", "Close", SeriesKind.Level, Closes()) with { FromZero = false, FormatCode = "#,##0.0" }]);

    /// <summary>The closes up to a day, with a button for each period a reader asks for (ADR-0939).</summary>
    public static ChartDefinition Through(DateOnly last) => new(
        ChartAxis.Dates("Day") with
        {
            Periods = [ChartPeriod.Months(1), ChartPeriod.Months(3), ChartPeriod.YearToDate, ChartPeriod.Years(1), ChartPeriod.Years(5), ChartPeriod.All],
        },
        [ChartSeries.Of("close", "Close", SeriesKind.Level, Closes().Where(c => c.X <= last.DayNumber)) with { FromZero = false, FormatCode = "#,##0.0" }]);

    /// <summary>The closes with the whole of them drawn small under the plots, and a frame round what is shown (ADR-0934).</summary>
    public static readonly ChartDefinition WithNavigator = new(ChartAxis.Dates("Day") with { Navigator = true }, Definition.Series);

    /// <summary>The closes over the months or the years their ticks stand in, whichever the range shown has room for (ADR-0946).</summary>
    public static readonly ChartDefinition InGroups = new(
        ChartAxis.Dates("Day") with { Grouped = true, Navigator = true, Periods = [ChartPeriod.Months(1), ChartPeriod.Months(6), ChartPeriod.Years(1), ChartPeriod.All] },
        Definition.Series);

    /// <summary>A position of the axis as a date.</summary>
    public static string Day(double position) => DateOnly.FromDayNumber((int)position).ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);

    // A walk that is the same on every visit: a small step a day, and a fall of eleven days from 4 August 2025.
    private static IEnumerable<ChartPoint> Closes()
    {
        var (close, seed) = (3_840m, 20_230_102L);
        for (var day = First; day < new DateOnly(2027, 1, 1); day = day.AddDays(1))
        {
            if (day.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday)
                continue;
            seed = seed * 48_271 % 2_147_483_647;
            var fall = day.DayNumber - new DateOnly(2025, 8, 4).DayNumber;
            close *= 1 + (seed % 2_001 - 960) / 100_000m - (fall is >= 0 and < 15 ? 0.016m : 0);
            yield return new ChartPoint(day.DayNumber, decimal.Round(close, 1));
        }
    }
}
