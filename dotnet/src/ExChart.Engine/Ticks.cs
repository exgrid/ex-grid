using System.Globalization;

namespace ExChart.Engine;

/// <summary>Where a horizontal axis puts its ticks.</summary>
public enum TickPlacement
{
    /// <summary>The default for the axis: calendar boundaries for dates, round numbers for numbers, every category.</summary>
    Auto,

    /// <summary>
    /// At calendar boundaries — years, quarters, months or days, the finest that fits, and a clock's hours, minutes and seconds
    /// where the positions have times (ADR-0816).
    /// </summary>
    Calendar,

    /// <summary>At every position some series has a point at.</summary>
    EveryPoint,

    /// <summary>At the market's tenors counted from the first date: 1M, 3M, 6M, 1Y, 2Y, 3Y, 5Y, 7Y, 10Y …</summary>
    Tenors,

    /// <summary>At the positions the axis names (<see cref="ChartAxis.Named"/>).</summary>
    Named,
}

/// <summary>How a date tick is labelled.</summary>
public enum DateLabel
{
    /// <summary>The finest format the ticks need.</summary>
    Auto,

    /// <summary>2026.</summary>
    Year,

    /// <summary>2026-10.</summary>
    YearMonth,

    /// <summary>2026-10-19.</summary>
    Date,

    /// <summary>Oct 2026.</summary>
    MonthYear,

    /// <summary>The time from the first date as a tenor: 18M, 5Y.</summary>
    Tenor,
}

/// <summary>How the horizontal axis is ticked and labelled: three independent choices.</summary>
/// <param name="Placement">Where the ticks go.</param>
/// <param name="Label">How a date tick is labelled; ignored on numbers and categories.</param>
/// <param name="Angle">The labels' angle: 0, 45 or 90 degrees, read upwards.</param>
public sealed record AxisStyle(TickPlacement Placement = TickPlacement.Auto, DateLabel Label = DateLabel.Auto, int Angle = 0)
{
    /// <summary>The default style.</summary>
    public static AxisStyle Default { get; } = new();
}

/// <summary>A tick: where it stands on the axis, and its label, or null where the label is left out so as not to touch its neighbour.</summary>
/// <param name="Position">The position, in the axis' units.</param>
/// <param name="Label">The label, or null where it was left out.</param>
public sealed record AxisTick(double Position, string? Label);

/// <summary>The ticks of an axis, laid out: every tick is drawn; a label that would touch its neighbour is left out, never overprinted.</summary>
/// <param name="Ticks">The ticks, in order.</param>
/// <param name="Depth">How far the labels reach from the axis, in pixels, so the room under it grows with the angle and the longest label.</param>
public sealed record AxisTicks(IReadOnlyList<AxisTick> Ticks, double Depth)
{
    /// <summary>How many ticks kept their label.</summary>
    public int Labelled => Ticks.Count(t => t.Label is not null);

    /// <summary>The angle the labels are written at: the one asked for, or the one at which the names under bars fit (ADR-0750).</summary>
    public int Angle { get; init; }

    /// <summary>What the labels leave unsaid and is to be named under them: the day of a time (ADR-0816), the month of a day or the year of a month (ADR-0946).</summary>
    internal AxisSpan? Under { get; init; }
}

/// <summary>Ticks and labels for both axes (ticket 04). Text is never measured: widths come from the estimate the caller hands in (ADR-0021).</summary>
public static class TickLayout
{
    private static readonly int[] TenorMonths = [1, 3, 6, 12, 24, 36, 60, 84, 120, 180, 240, 300, 360, 480, 600];

    /// <summary>A tenor in years written as the market writes it: 6M, 18M, 1Y, 2.5Y.</summary>
    public static string Tenor(double years)
    {
        var months = years * 12;
        if (Math.Abs(months - Math.Round(months)) < 1e-6)
        {
            var m = (int)Math.Round(months);
            return m % 12 == 0 ? $"{m / 12}Y" : $"{m}M";
        }
        var weeks = years * 52;
        if (years < 1.0 / 12 && Math.Abs(weeks - Math.Round(weeks)) < 1e-6) return $"{(int)Math.Round(weeks)}W";
        return years.ToString("0.##", CultureInfo.InvariantCulture) + "Y";
    }

    /// <summary>
    /// The whole decades that hold <paramref name="min"/> to <paramref name="max"/>, both above zero:
    /// the bounds a logarithmic axis is drawn between (ADR-0290).
    /// </summary>
    public static (double Min, double Max) Decades(double min, double max)
    {
        if (!(min > 0) || !(max > 0)) return (1, 10);
        var lo = Math.Pow(10, Math.Floor(Math.Log10(min) + 1e-9));
        var hi = Math.Pow(10, Math.Ceiling(Math.Log10(max) - 1e-9));
        return hi > lo ? (lo, hi) : (lo, lo * 10);
    }

    /// <summary>
    /// A logarithmic axis' ticks between <paramref name="min"/> and <paramref name="max"/>, both above
    /// zero (ADR-0290): every 1, 2 and 5 times a power of ten across up to three decades, every power
    /// of ten across more, and every whole multiple within less than one.
    /// </summary>
    public static IReadOnlyList<double> LogSteps(double min, double max)
    {
        if (!(min > 0) || !(max > min)) return min > 0 ? [min] : [];
        var decades = Math.Log10(max / min);
        int[] multiples = decades < 1 ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : decades <= 3 ? [1, 2, 5] : [1];
        var ticks = new List<double>();
        for (var e = (int)Math.Floor(Math.Log10(min)) - 1; e <= (int)Math.Ceiling(Math.Log10(max)); e++)
            foreach (var m in multiples)
            {
                var t = Math.Round(m * Math.Pow(10, e), 12 - Math.Min(12, Math.Max(0, e)));
                if (t >= min * (1 - 1e-9) && t <= max * (1 + 1e-9)) ticks.Add(t);
            }
        return ticks;
    }

    /// <summary>
    /// Round-number ticks covering <paramref name="min"/>–<paramref name="max"/>, about
    /// <paramref name="target"/> of them, at a step of 1, 2, 2.5 or 5 times a power of ten.
    /// </summary>
    public static (double Min, double Max, double Step) Nice(double min, double max, int target = 5)
    {
        if (min == max) { var pad = min == 0 ? 1 : Math.Abs(min) / 10; min -= pad; max += pad; }
        var raw = (max - min) / Math.Max(target, 1);
        var mag = Math.Pow(10, Math.Floor(Math.Log10(raw)));
        var step = new[] { 1, 2, 2.5, 5, 10 }.Select(f => f * mag).First(s => s >= raw * (1 - 1e-9));
        return Covering(min, max, step);
    }

    /// <summary><see cref="Nice"/> for counts, none of whose ticks is a part of one (ADR-0903): a step of 1 where it would be less, and of 2
    /// where it would be 2.5, the one round step above 1 that is no whole number.</summary>
    internal static (double Min, double Max, double Step) NiceCounts(double min, double max, int target = 5)
    {
        var (_, _, step) = Nice(min, max, target);
        return Covering(min, max == min ? min + 1 : max, double.IsInteger(step) ? step : step < 1 ? 1 : 2);
    }

    private static (double Min, double Max, double Step) Covering(double lo, double hi, double step) =>
        (Math.Floor(lo / step + 1e-9) * step, Math.Ceiling(hi / step - 1e-9) * step, step);

    /// <summary>The positions of round-number ticks from <paramref name="min"/> to <paramref name="max"/> at <paramref name="step"/>.</summary>
    public static IReadOnlyList<double> Steps(double min, double max, double step)
    {
        var n = (int)Math.Round((max - min) / step);
        return Enumerable.Range(0, n + 1).Select(i => Math.Round(min + i * step, 12)).ToArray();
    }

    /// <summary>
    /// The horizontal axis' ticks over <paramref name="from"/>–<paramref name="to"/>, placed on the plot
    /// by <paramref name="map"/>, in pixels, with labels left out where they would
    /// touch. <paramref name="points"/> are the positions series have points at; <paramref name="textWidth"/>
    /// estimates a label's width and <paramref name="lineHeight"/> is a label's height, in pixels.
    /// </summary>
    public static AxisTicks Horizontal(ChartAxis axis, AxisStyle style, double from, double to, IReadOnlyCollection<double> points,
        Func<double, double> map, Func<string, double> textWidth, double lineHeight, double gap = 4) => Horizontal(axis, style, from, to, points, map, null, textWidth, lineHeight, gap);

    /// <summary>
    /// The same, <paramref name="sessions"/> being those of an axis that spaces dates evenly, or the bars and candles of one that does not, where a tick
    /// stands at the first of its step and a step with none has no tick (ADR-0816, ADR-0946); null on any other.
    /// </summary>
    internal static AxisTicks Horizontal(ChartAxis axis, AxisStyle style, double from, double to, IReadOnlyCollection<double> points,
        Func<double, double> map, Sessions? sessions, Func<string, double> textWidth, double lineHeight, double gap)
    {
        AxisSpan? under = null;
        // A style that names how dates are written says it for every tick, and times without a date are of no day (ADR-0946).
        var grouped = axis.Grouped && style.Label == DateLabel.Auto && !TimesAlone(from, to);
        // Two short numbers side by side need more between them than two dates do.
        var room = new TickRoom(sessions is { Half: null } ? RoomOf(sessions.Shown, map) : Math.Abs(map(to + HalfOf(sessions)) - map(from - HalfOf(sessions))), textWidth, grouped ? Math.Max(gap, lineHeight / 2) : gap);
        bool IsNamedUnder(AxisSpan span) => AreNamedUnder(span, from, to, map, sessions, room);
        var placement = style.Placement == TickPlacement.Auto
            ? axis.Values switch
            {
                AxisValues.Dates => TickPlacement.Calendar,
                AxisValues.Labels => TickPlacement.EveryPoint,
                _ => axis.Named.Count > 0 ? TickPlacement.Named : TickPlacement.Calendar,
            }
            : style.Placement;

        var ticks = new List<(double X, string Label)>();
        if (axis.EffectiveScale == AxisScale.Logarithmic && from > 0)
        {
            foreach (var x in LogSteps(from, to)) ticks.Add((x, axis.Format is { } format ? format(x) : TickWriting.Write(x, TickWriting.OfTick(x), axis.CheckedCode)));
        }
        else if (axis.Values == AxisValues.Labels)
        {
            for (var i = 0; i < axis.Labels.Count; i++) ticks.Add((i, axis.Labels[i]));
        }
        else if (placement == TickPlacement.Named)
        {
            ticks.AddRange(axis.Named.Where(n => n.Position >= from && n.Position <= to).Select(n => (n.Position, n.Label)));
        }
        else if (axis.Values == AxisValues.Dates && from == to && (placement is TickPlacement.Calendar or TickPlacement.EveryPoint))
        {
            // One date alone has no step and no room under it: it says all of itself.
            ticks.Add((from, style.Label == DateLabel.Auto ? axis.WritePoint(from) : OwnLabel(style.Label, from, from, Unit.Day, AxisClock.Day)));
        }
        else if (placement == TickPlacement.EveryPoint)
        {
            var xs = points.Where(x => x >= from && x <= to).Distinct().Order().ToList();
            var digits = TickWriting.Between(axis.Values == AxisValues.Numbers ? xs : []);
            var unit = grouped && xs.Count > 1 ? Coarser(UnitOf(axis.Clock), UnitApart(xs.Zip(xs.Skip(1), (a, b) => b - a).Min())) : UnitOf(axis.Clock);
            var over = SpanOver(unit);
            var parted = grouped && (over is null or AxisSpan.Day || IsNamedUnder(over.Value));
            if (parted)
                under = over;
            else if (axis is { Values: AxisValues.Dates, Clock: not AxisClock.Day } && style.Label == DateLabel.Auto)
                under = !(axis.CodeWritesTicks && WritesDay(axis)) && !TimesAlone(from, to) ? AxisSpan.Day : null;
            ticks.AddRange(xs.Select(x => (x, axis.Values == AxisValues.Numbers ? NumberLabel(axis, x, digits)
                : parted ? PartLabel(x, unit, axis.Clock) : LabelOf(axis, style, x, from, UnitOf(axis.Clock), axis.Clock))));
        }
        else if (placement == TickPlacement.Tenors)
        {
            foreach (var m in TenorMonths)
            {
                var x = axis.Values == AxisValues.Dates ? DateOnly.FromDayNumber((int)from).AddMonths(m).DayNumber : from + m / 12.0;
                if (x <= to) ticks.Add((x, axis.Values == AxisValues.Dates && style.Label != DateLabel.Tenor && style.Label != DateLabel.Auto ? LabelOf(axis, style, x, from, Unit.Day, AxisClock.Day) : Tenor(m / 12.0)));
            }
        }
        else if (axis.Values == AxisValues.Dates)
        {
            var coded = axis.CodeWritesTicks && style.Label == DateLabel.Auto && !grouped ? CodedCalendar(axis, from, to, sessions, room) : null;
            var (unit, standing) = coded ?? OwnCalendar(axis, style.Label, from, to, sessions, room, grouped ? IsNamedUnder : null);
            if (OfClock(unit))
                under = style.Label == DateLabel.Auto && !(coded is not null && WritesDay(axis)) && !TimesAlone(from, to) ? AxisSpan.Day : null;
            else if (grouped)
                under = SpanOver(unit);
            // A tick at a session says the session's own time, and one of a clock's step what the step has.
            var clock = sessions is not null ? axis.Clock : ClockOf(unit);
            foreach (var x in standing) ticks.Add((x, coded is not null ? axis.WriteTick(x) : grouped ? PartLabel(x, unit, clock) : OwnLabel(style.Label, x, from, unit, clock)));
            // The first bar of a month whose rest is not there gives way to the next month's.
            if (sessions is { Half: not null } && ticks is [var first, var second, ..] && Math.Abs(map(second.X) - map(first.X)) < (textWidth(first.Label) + textWidth(second.Label)) / 2 + room.Gap)
                ticks.RemoveAt(0);
        }
        else
        {
            var (lo, hi, step) = Nice(from, to, 6);
            var digits = TickWriting.OfStep(step, from, to);
            foreach (var x in Steps(lo, hi, step).Where(x => x >= from - 1e-9 && x <= to + 1e-9))
                ticks.Add((x, TickWriting.Write(x, digits, axis.CheckedCode)));
        }
        return Fit(ticks, style.Angle, map, textWidth, lineHeight, room.Gap) with { Under = under };
    }

    // What the labels of a unit leave unsaid where they stand in groups (ADR-0946).
    private static AxisSpan? SpanOver(Unit unit) => unit switch { < Unit.Day => AxisSpan.Day, Unit.Day => AxisSpan.Month, Unit.Year => null, _ => AxisSpan.Year };

    // A tick's own part of its date, which what stands under it makes whole: `19`, `Oct`, or a time.
    private static string PartLabel(double x, Unit unit, AxisClock clock)
    {
        if (OfClock(unit) || unit == Unit.Year) return OwnLabel(DateLabel.Auto, x, x, unit, clock);
        var date = DateOnly.FromDayNumber((int)x);
        return unit == Unit.Day ? date.Day.ToString(CultureInfo.InvariantCulture) : date.ToString("MMM", CultureInfo.InvariantCulture);
    }

    // Whether the months or the years under the ticks have the room for their names (ADR-0946).
    private static bool AreNamedUnder(AxisSpan span, double from, double to, Func<double, double> map, Sessions? sessions, TickRoom room) =>
        AxisSpans.AreNamed(AxisSpans.Lines(span, from, to, map, sessions, map(from - HalfOf(sessions)), room.Plot), room.TextWidth, room.Gap);

    private static double HalfOf(Sessions? sessions) => sessions?.Half ?? 0;

    /// <summary>Keeps each label whose footprint along the axis clears the last kept one's; every tick stays.</summary>
    internal static AxisTicks Fit(IReadOnlyList<(double X, string Label)> ticks, int angle, Func<double, double> map, Func<string, double> textWidth, double lineHeight, double gap)
    {
        var rad = angle * Math.PI / 180;
        var result = new List<AxisTick>(ticks.Count);
        var lastEnd = double.NegativeInfinity;
        var depth = 0.0;
        foreach (var (x, label) in ticks)
        {
            var w = textWidth(label);
            // Along the axis a label at an angle takes its height's share, not its width's; read
            // upwards, it is anchored at its tick, so its footprint starts there.
            var along = w * Math.Cos(rad) + lineHeight * Math.Sin(rad);
            var px = map(x);
            var start = angle == 0 ? px - along / 2 : px - lineHeight * Math.Sin(rad) / 2;
            if (start >= lastEnd + gap)
            {
                result.Add(new AxisTick(x, label));
                lastEnd = start + along;
                depth = Math.Max(depth, w * Math.Sin(rad) + lineHeight * Math.Cos(rad));
            }
            else
            {
                result.Add(new AxisTick(x, null));
            }
        }
        return new AxisTicks(result, depth) { Angle = angle };
    }

    /// <summary>
    /// The names under bars (ADR-0750): each category's, written at the first of the asked angle, 45 and 90 degrees at
    /// which every one of them stands clear of its neighbours and inside the chart, <paramref name="width"/> across. A
    /// name at an angle reaches at most <paramref name="deepest"/> down, cut where it would reach further. Where even
    /// upright names do not fit, those that would touch are left out, which <see cref="AxisTicks.Labelled"/> counts.
    /// </summary>
    internal static AxisTicks Names(IReadOnlyList<(double Position, string Name)> names, int asked, Func<double, double> map, Func<string, double> textWidth,
        double lineHeight, double width, double deepest, double gap = 4)
    {
        int[] angles = asked < 45 ? [asked, 45] : asked < 90 ? [asked] : [];
        foreach (var angle in angles)
        {
            var (sin, cos) = (Math.Sin(angle * Math.PI / 180), Math.Cos(angle * Math.PI / 180));
            var end = double.NegativeInfinity;
            var depth = 0d;
            var ticks = new List<AxisTick>(names.Count);
            foreach (var (position, name) in names)
            {
                var x = map(position);
                // A slanted name is cut where it would reach too far down or past the chart's left edge, unless it
                // would keep more of itself upright.
                var length = angle == 0 ? double.PositiveInfinity : Math.Min(deepest / sin, (x - lineHeight * sin / 2) / cos);
                if (length < deepest && textWidth(name) > length) break;
                var label = Cut(name, length, textWidth);
                var w = textWidth(label);
                // Slanted names lie side by side, so what keeps them apart is their height across the slant.
                var start = angle == 0 ? x - w / 2 : x - lineHeight / sin;
                if (start < end || (angle == 0 && (start < 0 || x + w / 2 > width))) break;
                end = angle == 0 ? x + w / 2 + gap : x;
                depth = Math.Max(depth, w * sin + lineHeight * cos);
                ticks.Add(new AxisTick(position, label));
            }
            if (ticks.Count == names.Count)
                return new AxisTicks(ticks, depth) { Angle = angle };
        }
        return Fit(names.Select(n => (n.Position, Cut(n.Name, deepest, textWidth))).ToList(), 90, map, textWidth, lineHeight, 0);
    }

    // A name cut to `length` pixels, `…` saying so. A letter written with a surrogate pair is never halved.
    internal static string Cut(string name, double length, Func<string, double> textWidth)
    {
        if (textWidth(name) <= length) return name;
        var letters = name.EnumerateRunes().ToList();
        string Kept(int n) => string.Concat(letters.Take(n)).TrimEnd() + "…";
        var kept = letters.Count;
        while (kept > 1 && textWidth(Kept(kept)) > length) kept--;
        return Kept(kept);
    }

    internal enum Unit { Millisecond, Second, Minute, Hour, Day, Month, Quarter, Year }

    internal readonly record struct CalendarStep(Unit Kind, int Every);

    // The plot's length along the axis, and how wide a label is estimated to be, in pixels.
    private readonly record struct TickRoom(double Plot, Func<string, double> TextWidth, double Gap);

    // A step's unit, and where its ticks stand.
    private sealed record Calendar(Unit Unit, List<double> Standing);

    // A clock's steps, each a whole number of times in the unit above it, then the calendar's.
    private static readonly CalendarStep[] CalendarSteps =
    [
        .. StepsOf(Unit.Millisecond, 1, 2, 5, 10, 20, 50, 100, 200, 500), .. StepsOf(Unit.Second, 1, 2, 5, 10, 15, 30), .. StepsOf(Unit.Minute, 1, 2, 5, 10, 15, 30),
        .. StepsOf(Unit.Hour, 1, 2, 3, 6, 12), .. StepsOf(Unit.Day, 1, 2, 7), .. StepsOf(Unit.Month, 1), .. StepsOf(Unit.Quarter, 1), .. StepsOf(Unit.Month, 6),
        .. StepsOf(Unit.Year, 1, 2, 5, 10, 25, 50),
    ];

    private static IEnumerable<CalendarStep> StepsOf(Unit kind, params int[] every) => every.Select(n => new CalendarStep(kind, n));

    private static bool OfClock(Unit unit) => unit < Unit.Day;

    // A step within the day, in milliseconds.
    private static double LengthOf(CalendarStep step) => step.Every * step.Kind switch
    {
        Unit.Millisecond => 1d,
        Unit.Second => 1000,
        Unit.Minute => 60_000,
        Unit.Hour => 3_600_000,
        _ => throw new InvalidOperationException("Internal: a step of a day or more has no one length."),
    };

    // The unit no tick is finer than, for the positions' Clock.
    private static Unit UnitOf(AxisClock clock) => clock switch
    {
        AxisClock.Day => Unit.Day,
        AxisClock.Minute => Unit.Minute,
        AxisClock.Second => Unit.Second,
        _ => Unit.Millisecond,
    };

    private static Unit Coarser(Unit a, Unit b) => (Unit)Math.Max((int)a, (int)b);

    // What tells positions from one another where at least so many days lie between any two: a bar of a month is said by its month, whichever of its days it stands at.
    private static Unit UnitApart(double days) => days >= 365 ? Unit.Year : days >= 28 ? Unit.Month : Unit.Millisecond;

    private static Unit ApartOf(Sessions? sessions) => sessions is { Half: { } half, Shown.Length: > 1 } ? UnitApart(2 * half) : Unit.Millisecond;

    // The Clock a tick of a step within the day is written to.
    private static AxisClock ClockOf(Unit unit) => unit switch
    {
        Unit.Second => AxisClock.Second,
        Unit.Millisecond => AxisClock.Millisecond,
        _ => AxisClock.Minute,
    };

    // Whether every position is a time without a date, held on 0001-01-01 (ADR-0816).
    private static bool TimesAlone(double from, double to) => from >= 0 && to < 1;

    // The finest step whose labels, at their usual width, fit side by side across the plot, and none finer than the positions' Clock. `isNamedUnder` is there where
    // the labels stand in groups: then they are each their own part of a date, and a step is taken only where what stands under it is named (ADR-0946).
    private static Calendar OwnCalendar(ChartAxis axis, DateLabel label, double from, double to, Sessions? sessions, TickRoom room, Func<AxisSpan, bool>? isNamedUnder)
    {
        double Width(Unit unit) => room.TextWidth(unit switch
        {
            Unit.Year => "2026",
            Unit.Day => isNamedUnder is null ? "2026-10-19" : "30",
            // A tick at a session says the session's own time.
            _ when OfClock(unit) => Moments.TimeText(0, sessions is not null ? axis.Clock : ClockOf(unit)),
            _ => isNamedUnder is null ? "2026-10" : "May",
        });
        // Times without a date have no day to be ticked at.
        var steps = TimesAlone(from, to) && axis.Clock != AxisClock.Day ? CalendarSteps.Where(s => OfClock(s.Kind)).ToArray() : CalendarSteps;
        return FinestThatFits(steps, Coarser(label == DateLabel.Auto ? UnitOf(axis.Clock) : Unit.Day, ApartOf(sessions)), from, to, sessions, room, Width, isNamedUnder)
            ?? new Calendar(steps[^1].Kind, StandingAt(from, to, steps[^1], sessions, double.PositiveInfinity));
    }

    // The finest step the axis' code tells apart, so no two ticks read alike, whose labels fit as wide as the code writes a long date (ADR-0420);
    // a code of the time alone takes no step of a day or more. Null where that leaves no tick to write (ADR-0816).
    private static Calendar? CodedCalendar(ChartAxis axis, double from, double to, Sessions? sessions, TickRoom room)
    {
        var parts = PartsWritten(axis.WriteTick);
        if (FinestOf(parts) is not { } written)
            throw new InvalidOperationException("Internal: a code that tells no dates apart was not refused.");
        var steps = WritesDate(parts) ? CalendarSteps : CalendarSteps.Where(s => OfClock(s.Kind)).ToArray();
        var width = room.TextWidth(axis.WriteTick(WidestDay));
        var found = FinestThatFits(steps, Coarser(Coarser(UnitOf(axis.Clock), written), ApartOf(sessions)), from, to, sessions, room, _ => width);
        return found is { Standing.Count: > 0 } ? found : null;
    }

    private static Calendar? FinestThatFits(CalendarStep[] steps, Unit finest, double from, double to, Sessions? sessions, TickRoom room, Func<Unit, double> width,
        Func<AxisSpan, bool>? isNamedUnder = null)
    {
        // A step within the day needs the room for each day's name under it (ADR-0816).
        var days = sessions is not { Half: null } ? to - from : sessions.Shown.Select(x => Moments.Of(x).Day).Distinct().Count();
        var named = Math.Floor(from) == Math.Floor(to) || room.Plot / days >= room.TextWidth("2026-10-19") + room.Gap;
        foreach (var s in steps)
        {
            if (s.Kind < finest || (OfClock(s.Kind) && !named)) continue;
            var label = width(s.Kind) + room.Gap;
            var standing = StandingAt(from, to, s, sessions, room.Plot / label);
            if (room.Plot / Math.Max(1, standing.Count) < label) continue;
            if (isNamedUnder is null || OfClock(s.Kind) || SpanOver(s.Kind) is not { } span || isNamedUnder(span)) return new Calendar(s.Kind, standing);
        }
        return null;
    }

    // A day whose names are the longest a code writes: a Wednesday in September, in the evening.
    private static readonly double WidestDay = new DateOnly(2026, 9, 30).DayNumber + 22 / 24d;

    /// <summary>The parts of a moment a date code writes.</summary>
    [Flags]
    internal enum DateParts { None = 0, Millisecond = 1, Second = 2, Minute = 4, Hour = 8, Weekday = 16, Day = 32, Month = 64, Year = 128 }

    /// <summary>
    /// The parts of a moment a date code tells apart (ADR-0420, ADR-0816), found by writing moments that differ in one of them alone.
    /// A weekday's name is no day, since it comes again in a week, and a clock of twelve hours without its half is no hour.
    /// </summary>
    internal static DateParts PartsWritten(Func<double, string> write)
    {
        var moment = new DateTime(2001, 2, 3, 4, 5, 6, 7);
        var text = write(Moments.PositionOf(moment));
        bool Tells(params DateTime[] others) => others.All(other => write(Moments.PositionOf(other)) != text);
        var parts = (Tells(moment.AddYears(1)) ? DateParts.Year : 0) | (Tells(moment.AddMonths(1)) ? DateParts.Month : 0)
            | (Tells(moment.AddDays(1), moment.AddDays(7)) ? DateParts.Day : 0) | (Tells(moment.AddHours(1), moment.AddHours(12)) ? DateParts.Hour : 0)
            | (Tells(moment.AddMinutes(1)) ? DateParts.Minute : 0) | (Tells(moment.AddSeconds(1)) ? DateParts.Second : 0)
            | (Tells(moment.AddMilliseconds(1)) ? DateParts.Millisecond : 0);
        return !parts.HasFlag(DateParts.Day) && Tells(moment.AddDays(1)) ? parts | DateParts.Weekday : parts;
    }

    /// <summary>Whether a code writes anything of the date: a day, its weekday, a month or a year.</summary>
    internal static bool WritesDate(DateParts parts) => (parts & (DateParts.Day | DateParts.Weekday | DateParts.Month | DateParts.Year)) != 0;

    private static bool WritesDay(ChartAxis axis) => PartsWritten(axis.WriteTick).HasFlag(DateParts.Day);

    // The finest unit a code writes, or null where it writes none.
    private static Unit? FinestOf(DateParts parts) =>
        parts.HasFlag(DateParts.Millisecond) ? Unit.Millisecond
        : parts.HasFlag(DateParts.Second) ? Unit.Second
        : parts.HasFlag(DateParts.Minute) ? Unit.Minute
        : parts.HasFlag(DateParts.Hour) ? Unit.Hour
        : (parts & (DateParts.Day | DateParts.Weekday)) != 0 ? Unit.Day
        : parts.HasFlag(DateParts.Month) ? Unit.Month
        : parts.HasFlag(DateParts.Year) ? Unit.Year : null;

    // The plot's length under evenly spaced sessions: from the first to the last, and half a slot at either end. The range itself may end
    // where no session stands. One session has the room for any name.
    private static double RoomOf(double[] shown, Func<double, double> map)
    {
        var slots = shown.Length - 1;
        return slots < 1 ? double.PositiveInfinity : Math.Abs(map(shown[slots]) - map(shown[0])) * shown.Length / slots;
    }

    // Where a step's ticks stand, at least as many as are too many where there are more than `most`. On an axis that spaces dates evenly each is
    // the first session of its step, and a step with none has no tick: Monday's is not Saturday's (ADR-0816).
    private static List<double> StandingAt(double from, double to, CalendarStep step, Sessions? sessions, double most)
    {
        if (sessions is { Half: { } half }) return StandingAtBars(from, to, step, sessions, half, most);
        // Every other day is every other day that traded, or a weekend would leave two side by side.
        if (sessions is not null && step is { Kind: Unit.Day, Every: < 7 })
            return FirstSessions(sessions, Moments.MsPerDay, double.PositiveInfinity).Where((_, i) => i % step.Every == 0).ToList();
        if (!OfClock(step.Kind))
        {
            if (sessions is null) return CalendarTicks(from, to, step);
            // Packed sessions begin at an open, not at midnight, and the day it opens is shown whole.
            var open = FirstSessions(sessions, Moments.MsPerDay, 1) is [var first, ..] ? first : to;
            var starts = CalendarTicks(Math.Min(from, Math.Floor(open)), to, step);
            var held = new List<double>();
            for (var i = 0; i < starts.Count; i++)
            {
                var at = AxisSpans.LowerBound(sessions.Shown, starts[i]);
                if (at < sessions.Shown.Length && !(i + 1 < starts.Count && sessions.Shown[at] >= starts[i + 1])) held.Add(sessions.Shown[at]);
            }
            return held;
        }
        var length = LengthOf(step);
        if (sessions is not null) return FirstSessions(sessions, length, most);
        var ticks = new List<double>();
        var end = Moments.Milliseconds(to);
        for (var ms = Math.Ceiling(Moments.Milliseconds(from) / length) * length; ms <= end && ticks.Count <= most; ms += length)
            ticks.Add(Moments.AtMilliseconds(ms));
        return ticks;
    }

    // Where the ticks of an axis in proportion to time stand among its bars (ADR-0946): each at the first bar of its step, and at the step's own start where it has none and
    // no bar lies there. A step the range starts in the middle of has none.
    private static List<double> StandingAtBars(double from, double to, CalendarStep step, Sessions sessions, double half, double most)
    {
        if (OfClock(step.Kind)) return StandingWithin(from, to, LengthOf(step), sessions, half, most);
        var shown = sessions.Shown;
        // A step of days is counted from the range's first, and a longer one from the month or the year the first bar is of, where the bars lie so far apart.
        var day = DateOnly.FromDayNumber((int)Math.Floor(from));
        var first = ApartOf(sessions) switch { Unit.Year => new DateOnly(day.Year, 1, 1), Unit.Month => new DateOnly(day.Year, day.Month, 1), _ => day };
        var starts = CalendarTicks(first.DayNumber, to, step);
        var held = new List<double>();
        for (var i = 0; i < starts.Count; i++)
        {
            var start = starts[i];
            var at = AxisSpans.LowerBound(shown, start);
            var last = at > 0 ? shown[at - 1] : double.NegativeInfinity;
            var bar = at < shown.Length ? shown[at] : double.PositiveInfinity;
            if (bar < (i + 1 < starts.Count ? starts[i + 1] : double.PositiveInfinity))
            {
                if (!(sessions.Before >= start)) held.Add(bar);
            }
            else if (start >= from && start - last > half && bar - start > half)
            {
                held.Add(start);
            }
        }
        return held;
    }

    // The same for a step of so many milliseconds, which may be far shorter than the bars are apart: the starts that lie under a bar are passed over at once.
    private static List<double> StandingWithin(double from, double to, double length, Sessions sessions, double half, double most)
    {
        // Whole milliseconds, which a position's fraction of a day is a little off.
        var bars = Array.ConvertAll(sessions.Shown, Moments.Milliseconds);
        var (first, end, room) = (Moments.Milliseconds(from), Moments.Milliseconds(to), Math.Round(2 * half * Moments.MsPerDay) / 2);
        double StepOf(double ms) => Math.Floor(ms / length) * length;
        var ticks = new List<double>();
        for (var start = StepOf(first); start <= end && ticks.Count <= most;)
        {
            var at = AxisSpans.LowerBound(bars, start);
            var last = at > 0 ? bars[at - 1] : double.NegativeInfinity;
            var bar = at < bars.Length ? bars[at] : double.PositiveInfinity;
            if (bar < start + length)
            {
                if (sessions.Before is not { } before || Moments.Milliseconds(before) < start) ticks.Add(sessions.Shown[at]);
                start += length;
            }
            else if (start - last <= room || bar - start <= room)
            {
                start = Math.Max(start + length, StepOf(bar - start <= room ? bar : last + room));
            }
            else
            {
                if (start >= first) ticks.Add(Moments.AtMilliseconds(start));
                start += length;
            }
        }
        return ticks;
    }

    // The first session of each step of so many milliseconds, at most one more than `most`. The step the range starts in the middle of has
    // none, as across a proportional axis; the data's own first step has, at the open.
    private static List<double> FirstSessions(Sessions sessions, double length, double most)
    {
        var ticks = new List<double>();
        var before = sessions.Before is { } earlier ? Math.Floor(Moments.Milliseconds(earlier) / length) : double.NegativeInfinity;
        foreach (var x in sessions.Shown)
        {
            var at = Math.Floor(Moments.Milliseconds(x) / length);
            if (!(at > before) || ticks.Count > most) continue;
            ticks.Add(x);
            before = at;
        }
        return ticks;
    }

    internal static List<double> CalendarTicks(double from, double to, CalendarStep step)
    {
        var start = DateOnly.FromDayNumber((int)Math.Ceiling(from));
        var end = DateOnly.FromDayNumber((int)Math.Floor(to));
        var d = step.Kind switch
        {
            Unit.Day => start,
            Unit.Year => new DateOnly(start.Year, 1, 1),
            _ => new DateOnly(start.Year, 1, 1),
        };
        var result = new List<double>();
        while (d <= end)
        {
            var on = step.Kind switch
            {
                Unit.Day => true,
                Unit.Month => d.Day == 1 && (d.Month - 1) % step.Every == 0,
                Unit.Quarter => d.Day == 1 && (d.Month - 1) % 3 == 0,
                _ => d.Day == 1 && d.Month == 1 && d.Year % step.Every == 0,
            };
            if (on && d >= start) result.Add(d.DayNumber);
            d = step.Kind switch
            {
                Unit.Day => d.AddDays(step.Every),
                Unit.Year => d.AddYears(1),
                _ => d.AddMonths(1),
            };
        }
        return result;
    }

    // A number axis' label: the name declared for the position, or the position as a tick (ADR-0810).
    private static string NumberLabel(ChartAxis axis, double x, TickDigits digits) =>
        axis.Named.FirstOrDefault(n => n.Position == x).Label ?? TickWriting.Write(x, digits, axis.CheckedCode);

    // A code writes a date tick, unless the axis' style names how date ticks are labelled (ADR-0420).
    private static string LabelOf(ChartAxis axis, AxisStyle style, double x, double first, Unit unit, AxisClock clock) =>
        axis.CodeWritesTicks && style.Label == DateLabel.Auto ? axis.WriteTick(x) : OwnLabel(style.Label, x, first, unit, clock);

    private static string OwnLabel(DateLabel style, double x, double first, Unit unit, AxisClock clock)
    {
        if (style == DateLabel.Auto && OfClock(unit))
            return Moments.TimeText(Moments.Of(x).Ms, clock);
        var d = DateOnly.FromDayNumber((int)x);
        var label = style == DateLabel.Auto
            ? unit switch { Unit.Year => DateLabel.Year, Unit.Day => DateLabel.Date, _ => DateLabel.YearMonth }
            : style;
        return label switch
        {
            DateLabel.Year => d.ToString("yyyy", CultureInfo.InvariantCulture),
            DateLabel.YearMonth => d.ToString("yyyy-MM", CultureInfo.InvariantCulture),
            DateLabel.MonthYear => d.ToString("MMM yyyy", CultureInfo.InvariantCulture),
            DateLabel.Tenor => Tenor(MonthsBetween(DateOnly.FromDayNumber((int)first), d) / 12.0),
            _ => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        };
    }

    private static int MonthsBetween(DateOnly a, DateOnly b) => (b.Year - a.Year) * 12 + b.Month - a.Month;
}
