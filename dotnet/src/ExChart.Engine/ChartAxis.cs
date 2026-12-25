using System.Globalization;
using Code = ExGrid.Data.FormatCode;
using ScriptFunction = global::ExGrid.Data.ScriptFunction;

namespace ExChart.Engine;

/// <summary>
/// The horizontal axis: what its positions are and how it places them (ADR-0251). The scale is
/// declared in the Chart Definition, with a default by type: dates and numbers proportional, labels
/// as categories.
/// </summary>
public sealed record ChartAxis
{
    /// <summary>What the positions are.</summary>
    public required AxisValues Values { get; init; }

    /// <summary>The axis' title.</summary>
    public string Title { get; init; } = "";

    /// <summary>How positions are placed; null takes the default for <see cref="Values"/>.</summary>
    public AxisScale? Scale { get; init; }

    /// <summary>The categories' labels in their order, for <see cref="AxisValues.Labels"/>; position i is label i.</summary>
    public IReadOnlyList<string> Labels { get; init; } = [];

    /// <summary>
    /// For each of the <see cref="Labels"/>, the names of the groups its position stands in, outermost first (ADR-0755).
    /// Neighbours that share a name have it said once under them, or beside them where the axis is <see cref="Down"/>, and
    /// a position named alone is named with its groups, <c>North America / Canada</c>. A list for every label, empty for
    /// one in no group; no list at all where none is in any.
    /// </summary>
    public IReadOnlyList<IReadOnlyList<string>> Groups { get; init; } = [];

    /// <summary>
    /// Whether each tick of a Dates axis says its own part of its date, <c>Jan</c> or <c>19</c>, with the year or the month it stands in said once under it
    /// (ADR-0946); false, the default, writes each in full, <c>2026-01</c>. Refused on any other axis and where the positions run down the side.
    /// </summary>
    public bool Grouped { get; init; }

    /// <summary>
    /// Labels for declared positions, such as "6M" at 0.5, shown in place of the number; a Number
    /// axis drawn as categories places these positions evenly, in order.
    /// </summary>
    public IReadOnlyList<(double Position, string Label)> Named { get; init; } = [];

    /// <summary>How many days a year has when an Amount per period on a Date axis is drawn per year.</summary>
    public double DaysPerYear { get; init; } = 365.25;

    /// <summary>
    /// The sessions packed (ADR-0301): each position a Price Range has is one evenly spaced slot, the
    /// days nobody traded skipped, and the title says so. By default a Dates axis is calendar time.
    /// </summary>
    public bool Packed { get; init; }

    /// <summary>
    /// Whether the positions run down the chart's left side, so that an Amount's bars lie across and each name stands
    /// beside its bar (ADR-0753); across its foot by default. It takes Amounts and Levels.
    /// </summary>
    public bool Down { get; init; }

    /// <summary>
    /// How wide the bins are that an axis of numbers is divided into, in its own units (ADR-0903); null, the default, for none. A position is then the
    /// middle of its bin, whose bar covers it from edge to edge, and is said as the bin, <c>0 – 5,000</c>. It takes Amounts, and Levels over them.
    /// <see cref="Bins"/> counts values into them.
    /// </summary>
    public double? BinWidth { get; init; }

    /// <summary>
    /// The positions that open into what is under them (ADR-0937), each a label's place in <see cref="Labels"/>; none by default. A click on a point there hands
    /// the page the position's name in <c>OnOpenedChanged</c>, and the page draws what is in it. Refused beside a heat map and circles, whose points name no
    /// one position.
    /// </summary>
    public IReadOnlyList<int> Opens { get; init; } = [];

    /// <summary>
    /// The buttons over a chart of dates that show a stretch at the end of its data (ADR-0939), in the order they stand:
    /// <c>[ChartPeriod.Months(1), ChartPeriod.YearToDate, ChartPeriod.All]</c>; none by default. Refused on an axis of anything but dates, and where one is
    /// listed twice.
    /// </summary>
    public IReadOnlyList<ChartPeriod> Periods { get; init; } = [];

    /// <summary>
    /// Whether a Navigator stands under the plots (ADR-0934): the whole drawn small, with a frame round what is shown that is dragged along it. False by
    /// default. Refused where the positions run down the side, and over circles.
    /// </summary>
    public bool Navigator { get; init; }

    /// <summary>
    /// Whether the pointer's place is written on the axes (ADR-0818): a level line at its height, with the value there in a box over the ticks of each vertical
    /// axis, and its position in one under the guide, as finely as a pixel tells them. False by default. Refused over a heat map and circles.
    /// </summary>
    public bool Crosshair { get; init; }

    /// <summary>
    /// Writes a position, as the column the positions came from writes it (ADR-0250). Null writes a
    /// date as <c>yyyy-MM-dd</c>, a label as itself, a named position by its name and a number
    /// invariantly.
    /// </summary>
    public Func<double, string>? Format { get; init; }

    /// <summary>
    /// An Excel number format code in the invariant spelling that writes every position (ADR-0420): each
    /// tick, the position under the pointer and a range's ends, a date code on a Dates axis and a number code
    /// on a Numbers axis, written invariantly. It stands where a <see cref="Format"/> would, and is what a
    /// chart drawn in the browser takes, where no .NET function can be called. A code the reader does not
    /// read, one beside a <see cref="Format"/>, and one on a Labels axis are refused as the definition is checked.
    /// </summary>
    public string? FormatCode
    {
        get => _formatCode;
        init => (_formatCode, _code, CodeRefusal) = ChartCodes.Read(value);
    }

    private readonly string? _formatCode;
    private readonly Code? _code;

    /// <summary>
    /// A function of the Consumer's own script that writes every position (ADR-0420 section 3), for what a
    /// <see cref="FormatCode"/> cannot say: each tick, the position under the pointer and a range's ends, a date's as
    /// its day number. Only a chart drawn in the browser calls it; one beside a <see cref="Format"/> or a
    /// <see cref="FormatCode"/> is refused as the definition is checked.
    /// </summary>
    public ScriptFunction? FormatScript { get; init; }

    // Why FormatCode cannot be read, a phrase completing "the format code …"; null when it can or there is none.
    internal string? CodeRefusal { get; private init; }

    // The code, refused by name where it cannot be read, so that no writing falls back to the axis' own (spine rule 1).
    private Code? ReadCode => (CodeRefusal, _formatCode) is ({ } refusal, { } code) ? throw new ChartRefusedException(ChartCodes.AxisRefusal(code, refusal)) : _code;

    /// <summary>Whether <see cref="Format"/> or <see cref="FormatCode"/> writes the positions, in place of the axis' own writing.</summary>
    internal bool Writes => Format is not null || ReadCode is not null;

    // Whether FormatCode writes the ticks, which a Format, written for the values a column holds, leaves to the
    // axis' own labels (ADR-0420).
    internal bool CodeWritesTicks => ReadCode is not null;

    // FormatCode, refused by name where it cannot be read.
    internal string? CheckedCode => ReadCode is null ? null : FormatCode;

    /// <summary>
    /// How finely a Dates axis' positions are said, which a <see cref="ChartDefinition"/> finds from those of its series (ADR-0816);
    /// <see cref="AxisClock.Day"/> on an axis no definition has taken, and on any other.
    /// </summary>
    public AxisClock Clock { get; private init; }

    /// <summary>
    /// Whether a position said alone is written in full, since <see cref="FormatCode"/> writes two of the chart's positions alike
    /// (ADR-0816).
    /// </summary>
    internal bool SaysInFull { get; private init; }

    // Whether FormatCode writes dates; null when there is none.
    internal bool? CodeWritesDates => ReadCode?.IsDate;

    /// <summary>
    /// Writes <paramref name="position"/>, said alone, through <see cref="Format"/> or <see cref="FormatCode"/>, or in full where
    /// the code writes two of the chart's positions alike (ADR-0816); one on an axis divided into bins as its bin, <c>0 – 5,000</c> (ADR-0903).
    /// </summary>
    public string Write(double position) => BinWidth is { } width && Named.All(n => n.Position != position)
        ? $"{WritePoint(Bins.Edges(position, width).From)} – {WritePoint(Bins.Edges(position, width).To)}" : WritePoint(position);

    // The stretch from one position to another: `a – b`, or in bins from the first one's lower edge to the last one's upper (ADR-0903).
    internal string WriteSpan(double from, double to) => BinWidth is { } width
        ? $"{WritePoint(Bins.Edges(from, width).From)} – {WritePoint(Bins.Edges(to, width).To)}" : $"{Write(from)} – {Write(to)}";

    // A place on the axis said alone, as Write says a position: on one divided into bins the place itself, and not the bin it is the middle of (ADR-0903).
    internal string WritePoint(double position) => Format is { } f ? f(position) : ReadCode is { } code && !SaysInFull ? ChartCodes.WritePosition(code, Values, position) : Values switch
    {
        AxisValues.Dates => Moments.Text(position, Clock),
        AxisValues.Labels => position >= 0 && position < Labels.Count && position == Math.Floor(position) ? LabelName((int)position) : position.ToString("R", CultureInfo.InvariantCulture),
        _ => Named.FirstOrDefault(n => n.Position == position).Label ?? position.ToString("R", CultureInfo.InvariantCulture),
    };

    // A position as a tick is written: through FormatCode where the axis has one, whatever the code leaves out (ADR-0420).
    internal string WriteTick(double position) => Format is null && ReadCode is { } code ? ChartCodes.WritePosition(code, Values, position) : WritePoint(position);

    // A position the data need not hold, an Event Mark's or a Reference Line's: as the axis writes it, but a date in full where the axis writes
    // the day beside it, or the minute beside a time, the same, as `mmm yyyy` and `d mmm` do. A time the chart's days do not have is said (ADR-0816).
    internal string WritePlace(double at)
    {
        if (Values != AxisValues.Dates) return WritePoint(at);
        var clock = Moments.Finer(Clock, Moments.ClockOf(at));
        var inFull = Moments.Text(at, clock);
        if (!Writes) return inFull;
        var written = Write(at);
        double[] beside = clock == AxisClock.Day ? [1] : [1, 1d / (clock == AxisClock.Minute ? 1440 : clock == AxisClock.Second ? 86_400 : 86_400_000)];
        return beside.SelectMany(step => new[] { at - step, at + step }).Any(x => Moments.IsDate(x) && Write(x) == written) ? inFull : written;
    }

    // Where a position the data need not hold stands: on an axis of whole days a time stands at its day, where that day's point is (ADR-0816).
    internal double StandsAt(double at) => Values == AxisValues.Dates && Clock == AxisClock.Day ? Moments.Of(at).Day : at;

    // The axis with the Clock of the chart's positions, and whether its code tells them apart (ADR-0816).
    internal ChartAxis Timed(IReadOnlyList<ChartSeries> series)
    {
        if (Values != AxisValues.Dates) return this;
        var clock = Moments.ClockOf(series) ?? AxisClock.Day;
        var saysInFull = CodeRefusal is null && ReadCode is { } code && !TellsApart(code, series.SelectMany(s => s.Points).Select(p => p.X).Where(Moments.IsDate).ToHashSet());
        return clock == Clock && saysInFull == SaysInFull ? this : this with { Clock = clock, SaysInFull = saysInFull };
    }

    // Whether a code writes no two of the positions alike, found from which parts of a moment it writes, so that a long series is not written out.
    private static bool TellsApart(Code code, HashSet<double> positions)
    {
        if (!code.IsDate) return true;
        var parts = TickLayout.PartsWritten(x => ChartCodes.WritePosition(code, AxisValues.Dates, x));
        int Written(TickLayout.DateParts part, int value) => parts.HasFlag(part) ? value : 0;
        var written = new HashSet<(int Year, int Month, int Day, int Weekday, TimeSpan Time)>();
        foreach (var x in positions)
        {
            var (day, ms) = Moments.Of(x);
            var date = DateOnly.FromDayNumber((int)day);
            var time = TimeSpan.FromMilliseconds(ms);
            written.Add((Written(TickLayout.DateParts.Year, date.Year), Written(TickLayout.DateParts.Month, date.Month), Written(TickLayout.DateParts.Day, date.Day),
                Written(TickLayout.DateParts.Weekday, (int)date.DayOfWeek),
                new TimeSpan(0, Written(TickLayout.DateParts.Hour, time.Hours), Written(TickLayout.DateParts.Minute, time.Minutes),
                    Written(TickLayout.DateParts.Second, time.Seconds), Written(TickLayout.DateParts.Millisecond, time.Milliseconds))));
        }
        return written.Count == positions.Count;
    }

    /// <summary>The position of a date on a Dates axis: its day number (ADR-0251).</summary>
    public static double PositionOf(DateOnly date) => date.DayNumber;

    /// <summary>
    /// The position of a date and time on a Dates axis: its day number, with the time of that day as its fraction, to the millisecond
    /// (ADR-0816). A position has no zone: whose clock it is, the Consumer chooses before, and <see cref="DateTime.Kind"/> is not read.
    /// </summary>
    public static double PositionOf(DateTime time) => Moments.PositionOf(time);

    // A labels axis' position named alone, with the groups it stands in before it (ADR-0755).
    internal string LabelName(int index) => Groups.Count == 0 ? Labels[index] : string.Join(" / ", Groups[index].Append(Labels[index]));

    // Refuses groups that do not say where each label stands (ADR-0755).
    internal void CheckGroups()
    {
        if (Groups.Count == 0) return;
        if (Values != AxisValues.Labels)
            throw new ChartRefusedException($"The axis places {(Values == AxisValues.Dates ? "dates" : "numbers")}, which stand in no groups: only a labels axis takes them.");
        if (Groups.Count != Labels.Count)
            throw new ChartRefusedException($"The axis has {Labels.Count} label{(Labels.Count == 1 ? "" : "s")} and groups for {Groups.Count}: each label needs the names of its own groups, an empty list where it stands in none.");
    }

    // Refuses positions said to open that a click could not name (ADR-0937).
    internal void CheckOpens()
    {
        if (Opens.Count == 0) return;
        if (Values != AxisValues.Labels)
            throw new ChartRefusedException($"The axis places {(Values == AxisValues.Dates ? "dates" : "numbers")}, and only a label opens into what is under it: a period is gone into by narrowing the range.");
        foreach (var at in Opens)
            if (at < 0 || at >= Labels.Count)
                throw new ChartRefusedException($"The axis has {Labels.Count} label{(Labels.Count == 1 ? "" : "s")} and says position {at} opens: each is a label's place among them, from 0.");
    }

    // Refuses buttons for a stretch of time where there is none to count, and one no button could be told by (ADR-0939).
    internal void CheckPeriods()
    {
        if (Periods.Count > 0 && Values != AxisValues.Dates)
            throw new ChartRefusedException($"The axis places {(Values == AxisValues.Labels ? "labels" : "numbers")}, and a period is counted back over dates: only a dates axis offers any.");
        if (Periods.GroupBy(p => p).FirstOrDefault(p => p.Count() > 1) is { Key: var twice })
            throw new ChartRefusedException($"The axis offers the period '{twice}' twice.");
    }

    // Why this axis takes no Navigator (ADR-0934), or null where it does or asks for none.
    internal static string? NavigatorRefusal(bool navigator, bool down, RoundShape? round) =>
        !navigator ? null
        : down ? "A Navigator lies under the plots, and these positions run down their side."
        : round is not null ? "A Navigator narrows an axis, and circles have none."
        : null;

    // Why this axis takes no Crosshair (ADR-0818), or null where it does or asks for none.
    internal static string? CrosshairRefusal(bool crosshair, RoundShape? round, HeatMap? heat) =>
        !crosshair ? null
        : round is not null ? "A Crosshair is read against axes, and circles have none."
        : heat is not null ? "A Crosshair is read against an axis of values, and the values of a heat map are colours."
        : null;

    // Why the ticks of an axis stand in no groups of dates (ADR-0946), or null where they do or are not asked to.
    internal static string? GroupedRefusal(bool grouped, AxisValues values, bool down, RoundShape? round) =>
        !grouped ? null
        : values == AxisValues.Labels ? "Grouped ticks stand in the years and months of their dates, and the axis places labels: its groups are named by the labels' own."
        : values == AxisValues.Numbers ? "Grouped ticks stand in the years and months of their dates, and the axis places numbers."
        : down ? "Grouped ticks have their years and months under them, and these positions run down the side: each date is written in full there."
        : round is not null ? "Grouped ticks stand along an axis, and circles have none."
        : null;

    /// <summary>The scale, defaults applied.</summary>
    public AxisScale EffectiveScale => Scale ?? (Values == AxisValues.Labels ? AxisScale.Categories : AxisScale.Proportional);

    /// <summary>An axis of dates.</summary>
    public static ChartAxis Dates(string title = "") => new() { Values = AxisValues.Dates, Title = title };

    /// <summary>An axis of numbers.</summary>
    public static ChartAxis Numbers(string title = "") => new() { Values = AxisValues.Numbers, Title = title };

    /// <summary>An axis of labels in a declared order.</summary>
    public static ChartAxis Categories(IReadOnlyList<string> labels, string title = "") =>
        new() { Values = AxisValues.Labels, Labels = labels, Title = title };

    /// <summary>The length in years of the interval between two positions, which an Amount per period is divided by.</summary>
    internal double Years(double from, double to) => Values switch
    {
        AxisValues.Dates => (to - from) / DaysPerYear,
        AxisValues.Numbers => to - from,
        _ => throw new InvalidOperationException("A category axis has no length."),
    };
}
