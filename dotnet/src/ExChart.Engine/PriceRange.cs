using System.Globalization;
using System.Runtime.CompilerServices;

namespace ExChart.Engine;

/// <summary>
/// One row of a Price Range (ADR-0300): a period's open, high, low and close at its position, and
/// optionally its volume. A row missing any of the four is a gap at its position; a series whose rows
/// all have no open is drawn as High-Low-Close bars.
/// </summary>
/// <param name="X">The period's position: on a Dates axis, its day number, with its time where it has one.</param>
/// <param name="Open">The first price of the period, or null.</param>
/// <param name="High">The highest price of the period, or null.</param>
/// <param name="Low">The lowest price of the period, or null.</param>
/// <param name="Close">The last price of the period, or null.</param>
/// <param name="Volume">The quantity traded in the period, or null.</param>
public readonly record struct PriceBar(double X, ChartValue? Open, ChartValue? High, ChartValue? Low, ChartValue? Close, ChartValue? Volume = null);

/// <summary>
/// A series' Interval (ADR-0303): a lower and an upper bound at its points, handed in by the Consumer,
/// with what they mean. ExChart computes no width.
/// </summary>
/// <param name="Meaning">What the interval is — "95% CI", "±1σ", "Bid–Ask" — shown in the legend, the
/// tooltip, the Notes and the CSV; required.</param>
/// <param name="Bounds">The bounds at the series' positions; a position may be left out, or have a
/// bound missing, and then has no interval.</param>
/// <param name="Style">Whiskers or a band.</param>
public sealed record SeriesInterval(string Meaning, IReadOnlyList<IntervalBound> Bounds, IntervalStyle Style = IntervalStyle.Whiskers);

/// <summary>An Interval's bounds at one position of its series.</summary>
/// <param name="X">The position: one of the series' points.</param>
/// <param name="Lower">The lower bound, or null.</param>
/// <param name="Upper">The upper bound, or null.</param>
public readonly record struct IntervalBound(double X, ChartValue? Lower, ChartValue? Upper);

/// <summary>A candle as drawn, in the data's units: one row, or a merged candle standing for several (ADR-0302).</summary>
/// <param name="From">The first position it stands for.</param>
/// <param name="To">The last.</param>
/// <param name="X">Where it is centred.</param>
/// <param name="Open">Its open, or null for a High-Low-Close bar.</param>
/// <param name="High">Its high.</param>
/// <param name="Low">Its low.</param>
/// <param name="Close">Its close.</param>
/// <param name="Volume">Its volume, or null.</param>
/// <param name="Rows">How many rows it stands for.</param>
public readonly record struct DrawnCandle(double From, double To, double X, double? Open, double High, double Low, double Close, double? Volume, int Rows)
{
    /// <summary>Rising: its close above its own open, drawn hollow (ADR-0300).</summary>
    public bool Rising => Open is { } o && Close > o;

    /// <summary>Unchanged: its close equal to its own open, drawn as one horizontal line.</summary>
    public bool Unchanged => Open is { } o && Close == o;
}

/// <summary>A whisker as drawn: a point's interval.</summary>
/// <param name="X">The point's position.</param>
/// <param name="Lower">Its lower bound.</param>
/// <param name="Upper">Its upper bound.</param>
public readonly record struct DrawnWhisker(double X, double Lower, double Upper);

internal static class PriceRanges
{
    private const double Minute = 60_000;

    /// <summary>The periods candles merge into, finest first, after a candle a row. The enum's own order is the order its members were added in.</summary>
    internal static readonly CandlePeriod[] Periods =
    [
        CandlePeriod.Row, CandlePeriod.Minute, CandlePeriod.FiveMinutes, CandlePeriod.FifteenMinutes, CandlePeriod.HalfHour, CandlePeriod.Hour, CandlePeriod.FourHours,
        CandlePeriod.Day, CandlePeriod.Week, CandlePeriod.Month, CandlePeriod.Quarter, CandlePeriod.Year,
    ];

    // A period's length in milliseconds, the longest where it varies.
    private static double Length(CandlePeriod period) => period switch
    {
        CandlePeriod.Minute => Minute,
        CandlePeriod.FiveMinutes => 5 * Minute,
        CandlePeriod.FifteenMinutes => 15 * Minute,
        CandlePeriod.HalfHour => 30 * Minute,
        CandlePeriod.Hour => 60 * Minute,
        CandlePeriod.FourHours => 240 * Minute,
        CandlePeriod.Day => Moments.MsPerDay,
        CandlePeriod.Week => 7 * Moments.MsPerDay,
        CandlePeriod.Month => 31 * Moments.MsPerDay,
        CandlePeriod.Quarter => 92 * Moments.MsPerDay,
        CandlePeriod.Year => 366 * Moments.MsPerDay,
        _ => throw new ArgumentOutOfRangeException(nameof(period), period, "Not a period candles merge into."),
    };

    // How a series' rows stand in time, in milliseconds: when its day opens, how near its nearest rows are, and the greatest step they all stand on.
    private sealed record RowClock(double Open, double Nearest, double Step);

    private static readonly ConditionalWeakTable<ChartSeries, RowClock> Clocks = [];

    // A day opens at the earliest time of day any row has, to the quarter of an hour: 09:30 in New York, 09:15 in Mumbai, midnight where the
    // market never closes. The rows are the whole series', so narrowing the range moves no candle's edges.
    private static RowClock ClockOf(ChartSeries s) => Clocks.GetValue(s, static s =>
    {
        var hasOpen = HasOpen(s);
        double open = Moments.MsPerDay, nearest = 0, step = 0;
        double? before = null;
        foreach (var b in s.Bars)
        {
            if (!Whole(b, hasOpen)) continue;
            var at = Moments.Milliseconds(b.X);
            open = Math.Min(open, Moments.Of(b.X).Ms);
            if (before is { } last && at > last)
            {
                nearest = nearest == 0 ? at - last : Math.Min(nearest, at - last);
                step = CommonStep(step, at - last);
            }
            before = at;
        }
        return new RowClock(Math.Floor(open / (15 * Minute)) * 15 * Minute, nearest, step);
    });

    private static double CommonStep(double a, double b) => b == 0 ? a : CommonStep(b, a % b);

    /// <summary>
    /// Whether a series' rows make candles of a period (ADR-0302): it is no shorter than what lies between them, and one within the day is
    /// whole rows long, since two rows of ten minutes and then one are no candles of a quarter of an hour.
    /// </summary>
    internal static bool Makes(ChartSeries s, CandlePeriod period)
    {
        if (period == CandlePeriod.Row) return true;
        var clock = ClockOf(s);
        var length = Length(period);
        return length >= clock.Nearest && (length >= Moments.MsPerDay || clock.Step == 0 || length % clock.Step == 0);
    }

    /// <summary>How far apart a series' nearest rows are, as the Notes say it: "10 minutes".</summary>
    internal static string Apart(ChartSeries s)
    {
        var nearest = ClockOf(s).Nearest;
        (double Length, string Name)[] units = [(Moments.MsPerDay, "day"), (60 * Minute, "hour"), (Minute, "minute"), (1_000, "second"), (1, "millisecond")];
        var (length, name) = units.First(u => nearest % u.Length == 0);
        var count = nearest / length;
        return $"{count.ToString(CultureInfo.InvariantCulture)} {name}{(count == 1 ? "" : "s")}";
    }

    // The start of the period a position of a series falls in: the row itself, the period's first moment in its day, or its first day.
    internal static double PeriodStart(ChartSeries s, double x, CandlePeriod period)
    {
        if (period == CandlePeriod.Row) return x;
        var (day, ms) = Moments.Of(x);
        var length = Length(period);
        if (length < Moments.MsPerDay)
        {
            var open = ClockOf(s).Open;
            return Moments.At(day, open + Math.Floor((ms - open) / length) * length);
        }
        var d = DateOnly.FromDayNumber((int)day);
        return period switch
        {
            CandlePeriod.Week => d.DayNumber - ((int)d.DayOfWeek + 6) % 7,
            CandlePeriod.Month => new DateOnly(d.Year, d.Month, 1).DayNumber,
            CandlePeriod.Quarter => new DateOnly(d.Year, (d.Month - 1) / 3 * 3 + 1, 1).DayNumber,
            CandlePeriod.Year => new DateOnly(d.Year, 1, 1).DayNumber,
            _ => d.DayNumber,
        };
    }

    internal static string Name(CandlePeriod period) => period switch
    {
        CandlePeriod.Minute => "1-minute",
        CandlePeriod.FiveMinutes => "5-minute",
        CandlePeriod.FifteenMinutes => "15-minute",
        CandlePeriod.HalfHour => "30-minute",
        CandlePeriod.Hour => "Hourly",
        CandlePeriod.FourHours => "4-hour",
        CandlePeriod.Day => "Daily",
        CandlePeriod.Week => "Weekly",
        CandlePeriod.Month => "Monthly",
        CandlePeriod.Quarter => "Quarterly",
        CandlePeriod.Year => "Yearly",
        _ => "Rows",
    };

    /// <summary>The rows that make a candle: all four (or, with no open column, three) present.</summary>
    internal static bool Whole(PriceBar b, bool hasOpen) =>
        b.High is not null && b.Low is not null && b.Close is not null && (!hasOpen || b.Open is not null);

    internal static bool HasOpen(ChartSeries s) => HasOpen(s.Bars);

    internal static bool HasOpen(IEnumerable<PriceBar> bars) => bars.Any(b => b.Open is not null);

    /// <summary>How many candles of <paramref name="period"/> the rows of a range make, counted no further than <paramref name="most"/>.</summary>
    internal static int Count(ChartSeries s, double from, double to, CandlePeriod period, int most)
    {
        var hasOpen = HasOpen(s);
        var count = 0;
        double? last = null;
        foreach (var b in s.Bars)
        {
            if (b.X < from || b.X > to || !Whole(b, hasOpen)) continue;
            var start = PeriodStart(s, b.X, period);
            if (start == last) continue;
            last = start;
            if (++count >= most) break;
        }
        return count;
    }

    internal static List<DrawnCandle> Candles(ChartSeries s, double from, double to, CandlePeriod period)
    {
        var hasOpen = HasOpen(s);
        var rows = s.Bars.Where(b => b.X >= from && b.X <= to && Whole(b, hasOpen)).ToList();
        var candles = new List<DrawnCandle>();
        foreach (var g in rows.GroupBy(b => PeriodStart(s, b.X, period)))
        {
            var bars = g.ToList();
            var first = bars[0];
            var last = bars[^1];
            var volumes = bars.Where(b => b.Volume is not null).ToList();
            candles.Add(new DrawnCandle(first.X, last.X, period == CandlePeriod.Row ? first.X : (first.X + last.X) / 2,
                hasOpen ? first.Open!.Value.ToDouble() : null,
                bars.Max(b => b.High!.Value.ToDouble()), bars.Min(b => b.Low!.Value.ToDouble()), last.Close!.Value.ToDouble(),
                volumes.Count > 0 ? volumes.Sum(b => b.Volume!.Value.ToDouble()) : null, bars.Count));
        }
        return candles;
    }

    // The refusal of a row whose values disagree (ADR-0300): named by its row and its values.
    internal static string? Disagreement(ChartSeries s, ChartAxis axis, PriceBar b)
    {
        if (b.High is not { } hv || b.Low is not { } lv || b.Close is not { } cv) return null;
        double h = hv.ToDouble(), l = lv.ToDouble(), c = cv.ToDouble();
        string Row() => $"'{s.Name}', the row of {axis.Write(b.X)}";
        string W(ChartValue v) => s.Write(v);
        if (b.Open is { } ov)
        {
            var o = ov.ToDouble();
            if (h < o) return $"{Row()}: high {W(hv)} is below open {W(ov)}.";
            if (l > o) return $"{Row()}: low {W(lv)} is above open {W(ov)}.";
        }
        if (h < c) return $"{Row()}: high {W(hv)} is below close {W(cv)}.";
        if (l > c) return $"{Row()}: low {W(lv)} is above close {W(cv)}.";
        if (h < l) return $"{Row()}: high {W(hv)} is below low {W(lv)}.";
        return null;
    }

    internal static string Percent(double change, double previous) =>
        previous == 0 ? "" : $" ({(change >= 0 ? "+" : "")}{(change / previous).ToString("0.00%", CultureInfo.InvariantCulture)})";
}

/// <summary>A candle in pixels (ADR-0300).</summary>
/// <param name="X">Its centre.</param>
/// <param name="HalfWidth">Half its body's width.</param>
/// <param name="OpenY">The height of its open, or null for a High-Low-Close bar.</param>
/// <param name="HighY">The height of its high.</param>
/// <param name="LowY">The height of its low.</param>
/// <param name="CloseY">The height of its close.</param>
/// <param name="Rising">Its close above its own open: drawn hollow.</param>
/// <param name="Unchanged">Its close equal to its own open: one horizontal line.</param>
/// <param name="Rows">How many rows it stands for.</param>
/// <param name="From">The first position it stands for.</param>
/// <param name="To">The last.</param>
public readonly record struct PlacedCandle(double X, double HalfWidth, double? OpenY, double HighY, double LowY, double CloseY, bool Rising, bool Unchanged, int Rows, double From, double To);

/// <summary>A volume bar in pixels, following its candle (ADR-0300).</summary>
/// <param name="X">Its centre.</param>
/// <param name="HalfWidth">Half its width.</param>
/// <param name="TopY">The height of its volume.</param>
/// <param name="BaseY">The height of zero.</param>
/// <param name="Rising">Its candle rising: drawn hollow.</param>
/// <param name="Unchanged">Its candle unchanged.</param>
/// <param name="Rows">How many rows it stands for.</param>
/// <param name="From">The first position it stands for.</param>
/// <param name="To">The last.</param>
public readonly record struct PlacedVolume(double X, double HalfWidth, double TopY, double BaseY, bool Rising, bool Unchanged, int Rows, double From, double To);
