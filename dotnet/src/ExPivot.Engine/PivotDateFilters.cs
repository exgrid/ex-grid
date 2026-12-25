namespace ExPivot.Engine;

/// <summary>
/// Whether a date Item passes a Date Filter (ADR-0882). An Item and an operand are compared as
/// calendar days, whatever time an Item carries, and what a period such as last month means is read
/// from one day, which the report's options say or the machine's clock does.
/// </summary>
internal static class PivotDateFilters
{
    /// <summary>The day the periods of a report are told from: the one its options say, or the
    /// machine's own.</summary>
    public static DateOnly TodayOf(PivotOptions options) => options.Today ?? DateOnly.FromDateTime(DateTime.Now);

    /// <summary>The first and the last day of a period told from <paramref name="today"/>, or null
    /// for a comparison that reads no clock. A week starts on Sunday, as Excel's does.</summary>
    public static (DateOnly From, DateOnly To)? PeriodOf(PivotDateComparison comparison, DateOnly today)
    {
        (DateOnly, DateOnly) Days(int from, int to) => (today.AddDays(from), today.AddDays(to));
        (DateOnly, DateOnly) Week(int weeks) => Days(weeks * 7 - (int)today.DayOfWeek, weeks * 7 - (int)today.DayOfWeek + 6);
        (DateOnly, DateOnly) Months(DateOnly first, int count) => (first, first.AddMonths(count).AddDays(-1));
        var month = new DateOnly(today.Year, today.Month, 1);
        var quarter = month.AddMonths(-((today.Month - 1) % 3));
        var year = new DateOnly(today.Year, 1, 1);
        return comparison switch
        {
            PivotDateComparison.Tomorrow => Days(1, 1),
            PivotDateComparison.Today => Days(0, 0),
            PivotDateComparison.Yesterday => Days(-1, -1),
            PivotDateComparison.NextWeek => Week(1),
            PivotDateComparison.ThisWeek => Week(0),
            PivotDateComparison.LastWeek => Week(-1),
            PivotDateComparison.NextMonth => Months(month.AddMonths(1), 1),
            PivotDateComparison.ThisMonth => Months(month, 1),
            PivotDateComparison.LastMonth => Months(month.AddMonths(-1), 1),
            PivotDateComparison.NextQuarter => Months(quarter.AddMonths(3), 3),
            PivotDateComparison.ThisQuarter => Months(quarter, 3),
            PivotDateComparison.LastQuarter => Months(quarter.AddMonths(-3), 3),
            PivotDateComparison.NextYear => Months(year.AddYears(1), 12),
            PivotDateComparison.ThisYear => Months(year, 12),
            PivotDateComparison.LastYear => Months(year.AddYears(-1), 12),
            PivotDateComparison.YearToDate => (year, today),
            _ => null,
        };
    }

    /// <summary>Whether a filter's days move with the clock.</summary>
    public static bool ReadsToday(PivotDateFilter? filter)
        => filter is not null && PeriodOf(filter.Comparison, new DateOnly(2000, 1, 1)) is not null;

    /// <summary>Whether an Item passes <paramref name="filter"/> on the day <paramref name="today"/>.
    /// <c>(blank)</c>, and an Item that is no date, passes a negation alone.</summary>
    public static bool Passes(PivotDateFilter filter, PivotItemKey item, DateOnly today)
    {
        var comparison = filter.Comparison;
        if (item.Kind != PivotItemKind.Date)
            return comparison is PivotDateComparison.DoesNotEqual or PivotDateComparison.NotBetween;
        var day = DateOnly.FromDateTime(item.DateValue);
        if (PeriodOf(comparison, today) is { } period)
            return day >= period.From && day <= period.To;
        if (comparison >= PivotDateComparison.January)
            return day.Month == comparison - PivotDateComparison.January + 1;
        if (comparison >= PivotDateComparison.Quarter1)
            return (day.Month + 2) / 3 == comparison - PivotDateComparison.Quarter1 + 1;
        var value = filter.Value ?? throw new InvalidOperationException($"Internal: a Date Filter that is {PivotLayoutJson.Name(comparison)} names no day.");
        return comparison switch
        {
            PivotDateComparison.Equals => day == value,
            PivotDateComparison.DoesNotEqual => day != value,
            PivotDateComparison.Before => day < value,
            PivotDateComparison.BeforeOrEqual => day <= value,
            PivotDateComparison.After => day > value,
            PivotDateComparison.AfterOrEqual => day >= value,
            PivotDateComparison.Between => day >= value && day <= filter.Value2,
            PivotDateComparison.NotBetween => !(day >= value && day <= filter.Value2),
            _ => throw new ArgumentOutOfRangeException(nameof(filter), comparison, "Unknown Date Filter comparison."),
        };
    }
}
