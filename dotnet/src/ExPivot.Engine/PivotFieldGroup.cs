using System.Globalization;

namespace ExPivot.Engine;

/// <summary>A unit dates are grouped by (ADR-0783), Excel's seven, the largest first.</summary>
public enum PivotDateUnit
{
    /// <summary>The year: <c>2026</c>.</summary>
    Year = 0,

    /// <summary>The quarter of the year: <c>Qtr3</c>.</summary>
    Quarter,

    /// <summary>The month of the year: <c>Sep</c>.</summary>
    Month,

    /// <summary>The day of the year: <c>1-Sep</c>. With a number of days it is a range of dates.</summary>
    Day,

    /// <summary>The hour of the day: <c>3 PM</c>.</summary>
    Hour,

    /// <summary>The minute of the hour: <c>:05</c>.</summary>
    Minute,

    /// <summary>The second of the minute: <c>:05</c>.</summary>
    Second,
}

/// <summary>
/// A Field Group (ADR-0783): Excel's Group…, held in the Pivot Layout (<see cref="PivotLayout.Groups"/>). A field of
/// numbers in ranges (<see cref="PivotRangeGroup"/>), or a field of dates in one of its units
/// (<see cref="PivotDateGroup"/>), under a name the layout places as it places a field: the field's own name, which then
/// has the groups for Items, or another, which stands beside it. Immutable; equal when every setting is.
/// </summary>
public abstract class PivotFieldGroup : IEquatable<PivotFieldGroup>
{
    private protected PivotFieldGroup(string field, string? name)
    {
        if (string.IsNullOrEmpty(field))
            throw new ArgumentException("A Field Group names the field it groups (ADR-0783).", nameof(field));
        if (name is { Length: 0 })
            throw new ArgumentException($"The group of '{field}' has a name, or leaves it out for the field's own (ADR-0783).", nameof(name));
        Field = field;
        Name = name ?? field;
    }

    /// <summary>What the layout places the group by.</summary>
    public string Name { get; }

    /// <summary>The source's field whose values it groups.</summary>
    public string Field { get; }

    // The grouping at work, made once: its bounds are computed as it is first used.
    private FieldGrouping? _grouping;

    internal FieldGrouping Grouping => _grouping ??= new FieldGrouping(this);

    /// <inheritdoc />
    public abstract bool Equals(PivotFieldGroup? other);

    /// <inheritdoc />
    public sealed override bool Equals(object? obj) => Equals(obj as PivotFieldGroup);

    /// <inheritdoc />
    public abstract override int GetHashCode();
}

/// <summary>A field of numbers in ranges of one width: <c>0-9</c>, <c>10-19</c> (ADR-0783).</summary>
public sealed class PivotRangeGroup : PivotFieldGroup
{
    private const double MostRanges = 1e15;

    /// <summary>Groups the numbers of <paramref name="field"/>.</summary>
    /// <param name="field">The source's field.</param>
    /// <param name="width">How wide a range is, above 0.</param>
    /// <param name="start">Where the first range starts; a number below it is in <c>&lt;start</c>. Null for no start: the
    /// ranges stand at whole numbers of widths.</param>
    /// <param name="end">Where the last range ends, itself in it; a number above it is in <c>&gt;end</c>. Null for no
    /// end.</param>
    /// <param name="name">What the layout places the group by; the field's own name when left out.</param>
    public PivotRangeGroup(string field, double width, double? start = null, double? end = null, string? name = null)
        : base(field, name)
    {
        Width = Finite(width, "The width of the ranges", field, nameof(width));
        if (Width <= 0)
            throw new ArgumentOutOfRangeException(nameof(width), $"The ranges of '{field}' are wider than 0, not {Text(Width)} (ADR-0783).");
        Start = start is { } first ? Finite(first, "The start", field, nameof(start)) : null;
        End = end is { } last ? Finite(last, "The end", field, nameof(end)) : null;
        if (End < Start)
            throw new ArgumentOutOfRangeException(nameof(end), $"The ranges of '{field}' end at {Text(End.Value)}, before they start at {Text(Start.Value)} (ADR-0783).");
        foreach (var bound in new[] { Start, End })
        {
            if (bound is { } at && Math.Abs(at) / Width > MostRanges)
                throw new ArgumentOutOfRangeException(nameof(width), $"Ranges of {Text(Width)} are too narrow for '{field}' at {Text(at)}: a number that large does not tell one from the next (ADR-0783).");
        }
    }

    /// <summary>How wide a range is.</summary>
    public double Width { get; }

    /// <summary>Where the first range starts, or null for no start.</summary>
    public double? Start { get; }

    /// <summary>Where the last range ends, itself in it, or null for no end.</summary>
    public double? End { get; }

    /// <inheritdoc />
    public override bool Equals(PivotFieldGroup? other)
        => other is PivotRangeGroup range && Name == range.Name && Field == range.Field && Width == range.Width && Start == range.Start && End == range.End;

    /// <inheritdoc />
    public override int GetHashCode() => HashCode.Combine(Name, Field, Width, Start, End);

    /// <summary><c>Age by 10 from 0 to 100</c>.</summary>
    public override string ToString()
        => $"{Field} by {Text(Width)}{(Start is { } start ? $" from {Text(start)}" : "")}{(End is { } end ? $" to {Text(end)}" : "")}{(Name == Field ? "" : $" as {Name}")}";

    private static double Finite(double value, string what, string field, string parameter)
        => double.IsFinite(value) ? value == 0 ? 0 : value
            : throw new ArgumentException($"{what} of '{field}' is a finite number, not {(double.IsNaN(value) ? "NaN" : value > 0 ? "Infinity" : "-Infinity")} (ADR-0783).", parameter);

    private static string Text(double number) => PivotLayoutJson.NumberText(number);
}

/// <summary>A field of dates in one of its units: its months, or its weeks (ADR-0783).</summary>
public sealed class PivotDateGroup : PivotFieldGroup
{
    /// <summary>The most days a group of days holds, as Excel's.</summary>
    public const int MostDays = 32_767;

    /// <summary>Groups the dates of <paramref name="field"/>.</summary>
    /// <param name="field">The source's field.</param>
    /// <param name="unit">The unit.</param>
    /// <param name="days">For <see cref="PivotDateUnit.Day"/>, how many days a group holds: 7 for weeks, counted from the
    /// start, or from a Monday where there is none. Null, or 1, for each day of the year.</param>
    /// <param name="start">The first date grouped; one before it is in <c>&lt;1/1/2026</c>. Null for no start.</param>
    /// <param name="end">The last date grouped, the whole of its day where it is a midnight; one after it is in
    /// <c>&gt;12/31/2026</c>. Null for no end.</param>
    /// <param name="name">What the layout places the group by; the field's own name when left out.</param>
    public PivotDateGroup(string field, PivotDateUnit unit, int? days = null, DateTime? start = null, DateTime? end = null, string? name = null)
        : base(field, name)
    {
        if (!Enum.IsDefined(unit))
            throw new ArgumentOutOfRangeException(nameof(unit), $"'{unit}' is not a unit dates are grouped by (ADR-0783).");
        Unit = unit;
        Days = days == 1 ? null : days;
        if (Days is { } count)
        {
            if (unit != PivotDateUnit.Day)
                throw new ArgumentException(NoDays(unit, field), nameof(days));
            if (count is < 1 or > MostDays)
                throw new ArgumentOutOfRangeException(nameof(days), DaysProblem(count.ToString(CultureInfo.InvariantCulture)));
        }
        Start = start is { } first ? new DateTime(first.Ticks) : null;
        End = end is { } last ? new DateTime(last.Ticks) : null;
        if (End < Start)
            throw new ArgumentOutOfRangeException(nameof(end), $"The groups of '{field}' end at {DateText(End.Value)}, before they start at {DateText(Start.Value)} (ADR-0783).");
        // What lies outside ranges of days is named by the day a step before the first and a step after the last.
        if (Days is { } step && ((Start is { } from && from.Ticks / TimeSpan.TicksPerDay < step)
            || (End is { } to && (to.Ticks / TimeSpan.TicksPerDay) + (2L * step) > DateTime.MaxValue.Ticks / TimeSpan.TicksPerDay)))
            throw new ArgumentOutOfRangeException(nameof(days), $"The groups of {step.ToString(CultureInfo.InvariantCulture)} days of '{field}' leave no room in the calendar before their start or after their end (ADR-0783).");
    }

    /// <summary>The unit.</summary>
    public PivotDateUnit Unit { get; }

    /// <summary>How many days a group holds, from 2, or null for a unit by itself.</summary>
    public int? Days { get; }

    /// <summary>The first date grouped, or null for no start.</summary>
    public DateTime? Start { get; }

    /// <summary>The last date grouped, the whole of its day where it is a midnight, or null for no end.</summary>
    public DateTime? End { get; }

    /// <inheritdoc />
    public override bool Equals(PivotFieldGroup? other)
        => other is PivotDateGroup date && Name == date.Name && Field == date.Field && Unit == date.Unit && Days == date.Days && Start == date.Start && End == date.End;

    /// <inheritdoc />
    public override int GetHashCode() => HashCode.Combine(Name, Field, Unit, Days, Start, End);

    /// <summary><c>Date by month from 2026-01-01</c>.</summary>
    public override string ToString()
        => $"{Field} by {UnitName(Unit)}{(Days is { } days ? $" ({days.ToString(CultureInfo.InvariantCulture)})" : "")}{(Start is { } start ? $" from {DateText(start)}" : "")}"
            + $"{(End is { } end ? $" to {DateText(end)}" : "")}{(Name == Field ? "" : $" as {Name}")}";

    internal static string NoDays(PivotDateUnit unit, string field) => $"The {UnitName(unit)} of '{field}' has no number of days; the unit day has (ADR-0783).";

    internal static string DaysProblem(string days) => $"A group of days holds from 1 to 32767 of them, not {days} (ADR-0783).";

    internal static string UnitName(PivotDateUnit unit) => unit switch
    {
        PivotDateUnit.Year => "year",
        PivotDateUnit.Quarter => "quarter",
        PivotDateUnit.Month => "month",
        PivotDateUnit.Day => "day",
        PivotDateUnit.Hour => "hour",
        PivotDateUnit.Minute => "minute",
        PivotDateUnit.Second => "second",
        _ => throw new ArgumentOutOfRangeException(nameof(unit), unit, "Unknown PivotDateUnit."),
    };

    /// <summary>A group's date as a layout writes it: the day alone at midnight.</summary>
    internal static string DateText(DateTime date)
        => date.ToString(date.TimeOfDay == TimeSpan.Zero ? "yyyy-MM-dd" : "yyyy-MM-dd'T'HH:mm:ss.FFFFFFF", CultureInfo.InvariantCulture);

    /// <summary>A group's date read back from <see cref="DateText"/>'s text, the day alone or with a time.</summary>
    /// <param name="text">The text.</param>
    /// <param name="what">What it is, for a refusal: <c>The start</c>.</param>
    /// <param name="field">The field grouped.</param>
    /// <exception cref="ArgumentException">It is no date.</exception>
    internal static DateTime DateOf(string text, string what, string field)
        => DateReading.TryExact(text.Length == 10 ? text + "T00:00:00" : text, PivotItemKey.DateFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime date)
            ? date
            : throw new ArgumentException($"{what} of '{field}' is a date, 2026-01-31 or 2026-01-31T09:00:00, not '{text}' (ADR-0783).");

    /// <summary>The first moment past a group's end: the day after an end that is a midnight, the tick after one that is
    /// not.</summary>
    internal static long PastEnd(long end) => end + (end % TimeSpan.TicksPerDay == 0 ? TimeSpan.TicksPerDay : 1);
}

/// <summary>What a list of Field Groups holds to, and how a name is read among them (ADR-0783).</summary>
internal static class PivotFieldGroups
{
    /// <summary>A layout's or a question's groups, copied and checked together: two of one name, a field in two ranges, in
    /// ranges and units at once, in one unit twice, or in units with two starts or two ends, is refused by name.</summary>
    /// <exception cref="ArgumentException">The groups contradict each other.</exception>
    public static PivotFieldGroup[] Checked(IReadOnlyList<PivotFieldGroup>? groups, string parameter)
    {
        var copy = PivotQuery.Copy(groups, parameter);
        var named = new HashSet<string>(StringComparer.Ordinal);
        var first = new Dictionary<string, PivotFieldGroup>(StringComparer.Ordinal);
        var units = new HashSet<(PivotDateUnit, string)>();
        foreach (var group in copy)
        {
            if (!named.Add(group.Name))
                throw new ArgumentException($"Two Field Groups are named '{group.Name}'; a layout could not say which it places (ADR-0783).", parameter);
            if (!first.TryAdd(group.Field, group))
            {
                if (group is not PivotDateGroup date || first[group.Field] is not PivotDateGroup held)
                    throw new ArgumentException($"'{group.Field}' is grouped into ranges, and once more; a field has one grouping (ADR-0783).", parameter);
                if (held.Start != date.Start || held.End != date.End)
                    throw new ArgumentException($"The units of '{group.Field}' share one start and one end (ADR-0783).", parameter);
            }
            if (group is PivotDateGroup unit && !units.Add((unit.Unit, unit.Field)))
                throw new ArgumentException($"'{group.Field}' is grouped by {PivotDateGroup.UnitName(unit.Unit)} twice (ADR-0783).", parameter);
        }
        return copy;
    }

    /// <summary>The group placed under a name, or null where the name is a field's own.</summary>
    public static PivotFieldGroup? Named(this IReadOnlyList<PivotFieldGroup> groups, string name)
    {
        foreach (var group in groups)
        {
            if (group.Name == name)
                return group;
        }
        return null;
    }

    /// <summary>Whether two placed names stand for the same Items: neither a group, or one group.</summary>
    public static bool Same(string name, IReadOnlyList<PivotFieldGroup> one, IReadOnlyList<PivotFieldGroup> other) => Equals(one.Named(name), other.Named(name));

    /// <summary>The fields a layout with these groups can place: <paramref name="fields"/> in their order, a grouped one in
    /// its groups, and each group with a name of its own after the field it groups.</summary>
    public static IReadOnlyList<PivotField> Under(IReadOnlyList<PivotField> fields, IReadOnlyList<PivotFieldGroup> groups)
        => groups.Count == 0 ? fields : fields.SelectMany(field =>
        {
            var its = groups.Where(group => group.Field == field.Name).ToArray();
            var inPlace = Array.Find(its, group => group.Name == field.Name);
            return its.Where(group => group != inPlace).Select(group => field.In(group)).Prepend(inPlace is null ? field : field.In(inPlace));
        }).ToArray();
}
