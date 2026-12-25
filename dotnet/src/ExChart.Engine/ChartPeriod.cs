using System.Globalization;
using System.Text.RegularExpressions;

namespace ExChart.Engine;

/// <summary>
/// A stretch counted back from the end of a chart's data (ADR-0939), such as the last three months: what a range may say in place of its two ends, and what a
/// button over a chart of dates offers (<see cref="ChartAxis.Periods"/>). Written as a text everywhere, <c>3 months</c>, <c>year to date</c>, which
/// <see cref="Parse"/> reads. Two of the same text are equal.
/// </summary>
public sealed partial record ChartPeriod
{
    private const string YearToDateText = "year to date";
    private const string AllText = "all";
    internal const string Written = "'1 month', '3 months', '5 days' or 'year to date': a number, then minute, hour, day, week, month, quarter or year, in the plural for any number but 1";

    private readonly string _text;

    private ChartPeriod(string text) => _text = text;

    /// <summary>The last <paramref name="count"/> minutes.</summary>
    public static ChartPeriod Minutes(int count) => Of(count, "minute");

    /// <summary>The last <paramref name="count"/> hours.</summary>
    public static ChartPeriod Hours(int count) => Of(count, "hour");

    /// <summary>The last <paramref name="count"/> days, a length of time and not a count of rows: five days over a weekend hold three trading days.</summary>
    public static ChartPeriod Days(int count) => Of(count, "day");

    /// <summary>The last <paramref name="count"/> weeks.</summary>
    public static ChartPeriod Weeks(int count) => Of(count, "week");

    /// <summary>The last <paramref name="count"/> months of the calendar, as <see cref="DateOnly.AddMonths"/> counts them.</summary>
    public static ChartPeriod Months(int count) => Of(count, "month");

    /// <summary>The last <paramref name="count"/> quarters, three months each.</summary>
    public static ChartPeriod Quarters(int count) => Of(count, "quarter");

    /// <summary>The last <paramref name="count"/> years.</summary>
    public static ChartPeriod Years(int count) => Of(count, "year");

    /// <summary>From 1 January of the last position's year.</summary>
    public static ChartPeriod YearToDate { get; } = new(YearToDateText);

    /// <summary>Everything there is: for a button alone, since a range that shows everything is null.</summary>
    public static ChartPeriod All { get; } = new(AllText);

    /// <summary>The period <paramref name="text"/> says, as <see cref="ToString"/> writes it.</summary>
    /// <exception cref="FormatException">It says none.</exception>
    public static ChartPeriod Parse(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        return TryParse(text, out var period) ? period : throw new FormatException($"'{text}' is no Chart Period, which is written {Written}, or 'all' for a button (ADR-0939).");
    }

    /// <summary>The period <paramref name="text"/> says; false where it says none.</summary>
    public static bool TryParse(string? text, [System.Diagnostics.CodeAnalysis.NotNullWhen(true)] out ChartPeriod? period)
    {
        period = text is YearToDateText or AllText || (text is not null && Counted().Match(text) is { Success: true } match && match.Groups["s"].Length > 0 == (match.Groups["count"].Value != "1"))
            ? new ChartPeriod(text!) : null;
        return period is not null;
    }

    /// <summary>
    /// Where the period of data that end at <paramref name="last"/> begins, both in a Dates axis' own values (a day's number, and the time as its fraction):
    /// the first position after what stands exactly one period before it, on <paramref name="clock"/>. Three months of monthly bars are so three bars.
    /// </summary>
    /// <exception cref="InvalidOperationException">It is <see cref="All"/>, which begins where the data do.</exception>
    public double StartOf(double last, AxisClock clock = AxisClock.Day)
    {
        var leftOut = LeftOutTo(last);
        return clock == AxisClock.Day ? Math.Floor(leftOut / Moments.MsPerDay) + 1 : Moments.AtMilliseconds(leftOut + 1);
    }

    /// <summary>Where the period of data that end on <paramref name="last"/> begins: a month to 24 December begins on 25 November.</summary>
    /// <exception cref="InvalidOperationException">It is <see cref="All"/>, which begins where the data do.</exception>
    public DateOnly StartOf(DateOnly last) => DateOnly.FromDayNumber((int)StartOf(last.DayNumber));

    /// <summary>The text it is written as: <c>3 months</c>, <c>year to date</c>, <c>all</c>.</summary>
    public override string ToString() => _text;

    // Where it begins in a definition of dates, and the last position it is counted from; null where it leaves nothing out, on any other axis and where the
    // definition holds no position.
    internal (double From, double To)? In(ChartDefinition definition)
    {
        if (definition.Axis.Values != AxisValues.Dates || ExtentOf(definition) is not { } extent || Moments.Milliseconds(extent.From) > LeftOutTo(extent.To)) return null;
        return (StartOf(extent.To, definition.Axis.Clock), extent.To);
    }

    private static (double From, double To)? ExtentOf(ChartDefinition definition)
    {
        var (from, to) = (double.PositiveInfinity, double.NegativeInfinity);
        foreach (var series in definition.Series)
        {
            foreach (var point in series.Points)
                (from, to) = (Math.Min(from, point.X), Math.Max(to, point.X));
            if (series.Sampler is { } sampler)
                (from, to) = (Math.Min(from, sampler.From), Math.Max(to, sampler.To));
        }
        return from > to ? null : (from, to);
    }

    // The last millisecond, counted from 0001-01-01, that it leaves out: exactly one period before the end, or the one before the year began; -1 where it
    // reaches back past the first day there is.
    private double LeftOutTo(double last)
    {
        if (_text == AllText)
            throw new InvalidOperationException("All there is begins where the data do, and is no stretch counted back from their end (ADR-0939).");
        var (day, ms) = Moments.Of(last);
        var date = DateOnly.FromDayNumber((int)day);
        if (_text == YearToDateText)
            return new DateOnly(date.Year, 1, 1).DayNumber * Moments.MsPerDay - 1;
        var match = Counted().Match(_text);
        var count = int.Parse(match.Groups["count"].ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture);
        return match.Groups["unit"].Value switch
        {
            "minute" => Back(60_000),
            "hour" => Back(3_600_000),
            "day" => Back(Moments.MsPerDay),
            "week" => Back(7 * Moments.MsPerDay),
            "month" => Months(1),
            "quarter" => Months(3),
            _ => Months(12),
        };

        double Back(double length) => Math.Max(-1, Moments.Milliseconds(last) - count * length);
        double Months(int each) => (date.Year - 1) * 12 + date.Month - 1 < count * each ? -1 : date.AddMonths(-count * each).DayNumber * Moments.MsPerDay + ms;
    }

    private static ChartPeriod Of(int count, string unit)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(count);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(count, 99_999);
        return new ChartPeriod(string.Create(CultureInfo.InvariantCulture, $"{count} {unit}{(count == 1 ? "" : "s")}"));
    }

    [GeneratedRegex(@"\A(?<count>[1-9][0-9]{0,4}) (?<unit>minute|hour|day|week|month|quarter|year)(?<s>s?)\z", RegexOptions.CultureInvariant)]
    private static partial Regex Counted();
}
