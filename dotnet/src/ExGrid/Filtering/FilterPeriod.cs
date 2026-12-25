namespace ExGrid;

/// <summary>
/// A run of days named by where a day, today, stands in it (ADR-0854): what a Date column is filtered by as "this
/// month". The name is <see cref="FilterSpec.Period"/>'s; what a source evaluates is the clauses beside it.
/// </summary>
public enum FilterPeriod
{
    /// <summary>The day itself.</summary>
    Today,

    /// <summary>The day before.</summary>
    Yesterday,

    /// <summary>The day after.</summary>
    Tomorrow,

    /// <summary>The week the day is in, from the first day of the week given.</summary>
    ThisWeek,

    /// <summary>The week before.</summary>
    LastWeek,

    /// <summary>The week after.</summary>
    NextWeek,

    /// <summary>The month the day is in, its days to come included.</summary>
    ThisMonth,

    /// <summary>The month before.</summary>
    LastMonth,

    /// <summary>The month after.</summary>
    NextMonth,

    /// <summary>The quarter the day is in: a quarter begins in January, April, July or October.</summary>
    ThisQuarter,

    /// <summary>The quarter before.</summary>
    LastQuarter,

    /// <summary>The quarter after.</summary>
    NextQuarter,

    /// <summary>The year the day is in, its days to come included.</summary>
    ThisYear,

    /// <summary>The year before.</summary>
    LastYear,

    /// <summary>The year after.</summary>
    NextYear,

    /// <summary>From January 1 to the day itself.</summary>
    YearToDate,

    /// <summary>Seven days, the day itself the last.</summary>
    Last7Days,

    /// <summary>Thirty days, the day itself the last.</summary>
    Last30Days,

    /// <summary>Ninety days, the day itself the last.</summary>
    Last90Days,

    /// <summary>From the day after its date six months before, to the day itself.</summary>
    Last6Months,

    /// <summary>From the day after its date twelve months before, to the day itself.</summary>
    Last12Months,

    /// <summary>From the day after its date twenty-four months before, to the day itself.</summary>
    Last24Months,
}

/// <summary>What each <see cref="FilterPeriod"/> is on a given day (ADR-0854), as the grid in the browser reads it.</summary>
public static class FilterPeriods
{
    /// <summary>
    /// The first day of <paramref name="period"/> and the day after its last, as they are on <paramref name="today"/>, for a
    /// week that begins on <paramref name="weekStart"/>: the bounds a <see cref="FilterSpec"/> that names the period holds, the
    /// first with <see cref="FilterOperator.GreaterThanOrEqual"/> and the second with <see cref="FilterOperator.LessThan"/>.
    /// The grid writes them again where the user's own day, week or offset makes them others.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">The period is none of the enum's, or runs past the days a
    /// <see cref="DateOnly"/> holds.</exception>
    public static (DateOnly From, DateOnly Before) Days(FilterPeriod period, DateOnly today, DayOfWeek weekStart)
    {
        var month = new DateOnly(today.Year, today.Month, 1);
        var quarter = new DateOnly(today.Year, today.Month - (today.Month - 1) % 3, 1);
        var year = new DateOnly(today.Year, 1, 1);
        (DateOnly, DateOnly) Run(int offset, int count) => (today.AddDays(offset), today.AddDays(offset + count));
        (DateOnly, DateOnly) Week(int offset) => Run(offset * 7 - (today.DayOfWeek - weekStart + 7) % 7, 7);
        static (DateOnly, DateOnly) Months(DateOnly from, int offset, int count) => (from.AddMonths(offset), from.AddMonths(offset + count));
        // AddMonths answers the month's last day where it has no such date.
        (DateOnly, DateOnly) Back(int count) => (today.AddMonths(-count).AddDays(1), today.AddDays(1));
        return period switch
        {
            FilterPeriod.Today => Run(0, 1),
            FilterPeriod.Yesterday => Run(-1, 1),
            FilterPeriod.Tomorrow => Run(1, 1),
            FilterPeriod.ThisWeek => Week(0),
            FilterPeriod.LastWeek => Week(-1),
            FilterPeriod.NextWeek => Week(1),
            FilterPeriod.ThisMonth => Months(month, 0, 1),
            FilterPeriod.LastMonth => Months(month, -1, 1),
            FilterPeriod.NextMonth => Months(month, 1, 1),
            FilterPeriod.ThisQuarter => Months(quarter, 0, 3),
            FilterPeriod.LastQuarter => Months(quarter, -3, 3),
            FilterPeriod.NextQuarter => Months(quarter, 3, 3),
            FilterPeriod.ThisYear => Months(year, 0, 12),
            FilterPeriod.LastYear => Months(year, -12, 12),
            FilterPeriod.NextYear => Months(year, 12, 12),
            FilterPeriod.YearToDate => (year, today.AddDays(1)),
            FilterPeriod.Last7Days => Run(-6, 7),
            FilterPeriod.Last30Days => Run(-29, 30),
            FilterPeriod.Last90Days => Run(-89, 90),
            FilterPeriod.Last6Months => Back(6),
            FilterPeriod.Last12Months => Back(12),
            FilterPeriod.Last24Months => Back(24),
            _ => throw new ArgumentOutOfRangeException(nameof(period), period, null),
        };
    }
}
