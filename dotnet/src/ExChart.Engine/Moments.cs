using System.Globalization;
using System.Text.RegularExpressions;
using ExGrid.Readings;

namespace ExChart.Engine;

/// <summary>
/// How finely the positions of a Dates axis are said (ADR-0816): the coarsest that tells no position of the chart's series
/// short. A position is its day's number, and the time of that day is its fraction.
/// </summary>
public enum AxisClock
{
    /// <summary>Days: every position is a midnight, and none is written.</summary>
    Day,

    /// <summary>To the minute: <c>2026-06-11 09:30</c>.</summary>
    Minute,

    /// <summary>To the second: <c>2026-06-11 09:30:05</c>.</summary>
    Second,

    /// <summary>To the millisecond, the finest a position is held to: <c>2026-06-11 09:30:05.250</c>.</summary>
    Millisecond,
}

/// <summary>
/// The positions of a Dates axis as days and times (ADR-0816): a day number's fraction is the time of that day, to the nearest
/// millisecond, which a double at today's day numbers holds and a tick of 100 nanoseconds is lost in.
/// </summary>
internal static partial class Moments
{
    public const double MsPerDay = 86_400_000;

    // 9999-12-31, the last day a date is written of.
    private static readonly int LastDay = DateOnly.MaxValue.DayNumber;

    /// <summary>The day a position falls on and the milliseconds into it.</summary>
    public static (double Day, int Ms) Of(double position)
    {
        var day = Math.Floor(position);
        var ms = Math.Round((position - day) * MsPerDay, MidpointRounding.AwayFromZero);
        return ms == MsPerDay ? (day + 1, 0) : (day, (int)ms);
    }

    /// <summary>The position of a time, in milliseconds, on a day.</summary>
    public static double At(double day, double ms) => day + ms / MsPerDay;

    /// <summary>A position as whole milliseconds since 0001-01-01, which a double holds exactly to 9999-12-31.</summary>
    public static double Milliseconds(double position)
    {
        var (day, ms) = Of(position);
        return day * MsPerDay + ms;
    }

    /// <summary>The position <paramref name="milliseconds"/> after 0001-01-01.</summary>
    public static double AtMilliseconds(double milliseconds)
    {
        var day = Math.Floor(milliseconds / MsPerDay);
        return At(day, milliseconds - day * MsPerDay);
    }

    /// <summary>The position of a date and time, at the millisecond it falls in.</summary>
    public static double PositionOf(DateTime time) => AtMilliseconds(time.Ticks / TimeSpan.TicksPerMillisecond);

    /// <summary>Whether a time is finer than a millisecond, which no position holds.</summary>
    public static bool IsFiner(DateTime time) => time.Ticks % TimeSpan.TicksPerMillisecond != 0;

    /// <summary>Whether a position is within the dates that can be written, 0001-01-01 to 9999-12-31.</summary>
    public static bool IsDate(double position) => position >= 0 && position < LastDay + 1;

    /// <summary>The coarsest Clock that tells a position whole.</summary>
    public static AxisClock ClockOf(double position) => Of(position).Ms switch
    {
        0 => AxisClock.Day,
        var ms when ms % 60_000 == 0 => AxisClock.Minute,
        var ms when ms % 1000 == 0 => AxisClock.Second,
        _ => AxisClock.Millisecond,
    };

    /// <summary>The finer of two Clocks.</summary>
    public static AxisClock Finer(AxisClock a, AxisClock b) => a >= b ? a : b;

    /// <summary>The Clock of the series' positions, or null where they have none, as a chart checked before its rows are read.</summary>
    public static AxisClock? ClockOf(IEnumerable<ChartSeries> series)
    {
        AxisClock? clock = null;
        void Take(double x)
        {
            if (IsDate(x))
                clock = Finer(clock ?? AxisClock.Day, double.IsInteger(x) ? AxisClock.Day : ClockOf(x));
        }
        foreach (var s in series)
        {
            foreach (var x in Tasks.Held(s))
                Take(x);
            if (s.Sampler is { } sampler)
            {
                Take(sampler.From);
                Take(sampler.To);
            }
        }
        return clock;
    }

    /// <summary>A time of day written to its Clock: <c>09:30</c>, <c>09:30:05</c>, <c>09:30:05.250</c>.</summary>
    public static string TimeText(int ms, AxisClock clock) => TimeSpan.FromMilliseconds(ms).ToString(clock switch
    {
        AxisClock.Day or AxisClock.Minute => @"hh\:mm",
        AxisClock.Second => @"hh\:mm\:ss",
        _ => @"hh\:mm\:ss\.fff",
    }, CultureInfo.InvariantCulture);

    /// <summary>A day as <c>yyyy-MM-dd</c>.</summary>
    public static string DayText(double day) => DateOnly.FromDayNumber((int)day).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    /// <summary>
    /// A position written to a Clock: <c>2026-06-11</c>, <c>2026-06-11 09:30</c>. A time on 0001-01-01, the day on which .NET and
    /// Arrow hold a time without a date, is written alone.
    /// </summary>
    public static string Text(double position, AxisClock clock)
    {
        if (clock == AxisClock.Day)
            return DayText(position);
        var (day, ms) = Of(position);
        return day == 0 ? TimeText(ms, clock) : $"{DayText(day)} {TimeText(ms, clock)}";
    }

    private static readonly string[] Written =
    [
        "yyyy-MM-dd",
        .. from between in new[] { "' '", "'T'" }
           from time in new[] { "HH:mm", "HH:mm:ss", "HH:mm:ss.f", "HH:mm:ss.ff", "HH:mm:ss.fff" }
           select $"yyyy-MM-dd{between}{time}",
    ];

    /// <summary>
    /// The position of a day or a moment written <c>2026-06-11</c>, <c>2026-06-11 09:30</c>, <c>2026-06-11T09:30:05.250</c>, or null
    /// where the text is none: a zone, an offset and a time finer than a millisecond are not read past.
    /// </summary>
    public static double? Read(string? text) =>
        text is not null && DateReading.TryExact(text, Written, CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime time) ? PositionOf(time) : null;

    /// <summary>Whether a text writes a time with its zone or its offset, which no position has.</summary>
    public static bool NamesAZone(string text) => TimeWithAZone().IsMatch(text);

    [GeneratedRegex(@"T.*(?:Z|[+-][0-9]{2}:?[0-9]{2})\z", RegexOptions.CultureInvariant)]
    private static partial Regex TimeWithAZone();
}
