using ExChart.Engine;

namespace ExChart;

/// <summary>
/// The range of the horizontal axis the user narrowed the chart to (ADR-0273), in the axis' own
/// values — a date's day number, a number, a category's index — never in pixels (ADR-0272). A null
/// end is the data's own. Two that say one <see cref="Period"/> are equal, whatever it came to when each was raised.
/// </summary>
/// <param name="From">The first position shown, or null for the data's first.</param>
/// <param name="To">The last position shown, or null for the data's last.</param>
/// <param name="YFrom">The lowest value the left axis shows, which a rectangle dragged across a scatter narrows (ADR-0290); null for the data's.</param>
/// <param name="YTo">The highest, or null for the data's.</param>
public sealed record ChartRange(double? From, double? To, double? YFrom = null, double? YTo = null)
{
    /// <summary>
    /// A stretch at the end of the data, such as <c>ChartPeriod.Months(3)</c> (ADR-0939), on an axis of dates: the chart then shows from where that begins to
    /// where the data end, and counts it again as they change. <see cref="From"/> beside it says what it came to when it was raised, and is read again from the
    /// period. On any other axis it says nothing. Null, the default, for a range of two ends.
    /// </summary>
    /// <exception cref="ArgumentException">Set to <see cref="ChartPeriod.All"/>: a range that shows everything is null.</exception>
    public ChartPeriod? Period
    {
        get;
        init => field = value != ChartPeriod.All ? value : throw new ArgumentException("A range that shows everything there is is null, and says no period (ADR-0939).", nameof(value));
    }

    /// <summary>The last stretch of the data, such as three months, wherever they end.</summary>
    public static ChartRange Last(ChartPeriod period) => new(null, null) { Period = period };

    /// <summary>A range of dates.</summary>
    public static ChartRange Dates(DateOnly? from, DateOnly? to) => new(from?.DayNumber, to?.DayNumber);

    /// <summary>A range of dates and times (ADR-0816), on the clock the chart's positions are on.</summary>
    public static ChartRange Times(DateTime? from, DateTime? to) =>
        new(from is { } start ? ChartAxis.PositionOf(start) : null, to is { } end ? ChartAxis.PositionOf(end) : null);

    /// <summary>Whether <paramref name="other"/> is the same range: the same ends, or the same <see cref="Period"/>.</summary>
    public bool Equals(ChartRange? other) =>
        other is not null && Period == other.Period && (Period is not null || (From == other.From && To == other.To)) && YFrom == other.YFrom && YTo == other.YTo;

    /// <inheritdoc />
    public override int GetHashCode() => Period is { } period ? HashCode.Combine(period, YFrom, YTo) : HashCode.Combine(From, To, YFrom, YTo);
}

/// <summary>A series the user hid or showed from the legend (ADR-0271, ADR-0272).</summary>
/// <param name="Key">The legend entry's key: the series' identity, as the Chart Definition gives it, which for quotes and their Interpolated curve is the quotes' and hides both (ADR-0257).</param>
/// <param name="Hidden">Whether it is now hidden.</param>
public sealed record SeriesVisibility(string Key, bool Hidden);

/// <summary>
/// What zooms a chart about the pointer beside its keys (ADR-0933). Whatever is chosen, <c>+</c> and <c>-</c> zoom about the position read, Shift with an
/// arrow moves a narrowed chart along, and so does a drag along the names under its plots.
/// </summary>
public enum ChartZoom
{
    /// <summary>The wheel with Ctrl or Cmd held, and two fingers. A plain wheel, and one finger up or down, scroll the page.</summary>
    WithCtrl,

    /// <summary>The plain wheel too, for a chart that is the page: the page is not scrolled from it.</summary>
    Wheel,

    /// <summary>Neither: the wheel and two fingers are left to the browser.</summary>
    None,
}

/// <summary>A click on a point of a chart (ADR-0258, M3-Q6): the series nearest the pointer, at the position clicked.</summary>
/// <param name="SeriesId">The series' identity, as the Chart Definition gives it.</param>
/// <param name="Position">The position clicked, in the axis' own values.</param>
/// <param name="Row">The Row Key of an Observation's point clicked, as its <see cref="ExChart.Engine.ChartPoint.Row"/> gives it (ADR-0290); null otherwise.</param>
public sealed record ChartPointClick(string SeriesId, double Position, object? Row = null);

/// <summary>A point of a chart the user selected (ADR-0935): a series' point at a position, and, where the point has one, its Row Key.</summary>
/// <param name="SeriesId">The series' identity, as the Chart Definition gives it.</param>
/// <param name="Position">Where the point stands, in the axis' own values: a date's day number, a number, a name's place in the list.</param>
/// <param name="Row">The Row Key of the point, as its <see cref="ExChart.Engine.ChartPoint.Row"/> gives it (ADR-0290); null for one without.</param>
public sealed record SelectedPoint(string SeriesId, double Position, object? Row = null);

/// <summary>The points selected on a chart (ADR-0935), all of them, in the order of the definition's series and points. Two of the same points are equal.</summary>
/// <param name="Points">The points; empty where none is selected.</param>
public sealed record ChartSelection(EquatableList<SelectedPoint> Points)
{
    /// <summary>No point selected.</summary>
    public static ChartSelection None { get; } = new(EquatableList<SelectedPoint>.Empty);
}
