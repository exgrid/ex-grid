using System.Globalization;
using System.Numerics;

namespace ExPivot.Engine;

/// <summary>
/// A Field Group at work (ADR-0783): the Item each value of its field belongs to, and what a group is called. A group's
/// Item is a number or a date under any culture: a range's start, a unit's number, the first of a range of days; what
/// lies outside is a step before the first group and a step after the last. The bounds of ranges are computed in decimal,
/// on the numbers as they are written, so 0.3 by 0.1 is in the range that starts at 0.3. The Script Core's
/// <c>groups/grouping.ts</c>.
/// </summary>
internal sealed class FieldGrouping
{
    private readonly Ranges? _ranges;
    private readonly Dates? _dates;

    public FieldGrouping(PivotFieldGroup group)
    {
        Group = group;
        if (group is PivotRangeGroup range)
            _ranges = new Ranges(range);
        else
            _dates = new Dates((PivotDateGroup)group);
    }

    public PivotFieldGroup Group { get; }

    /// <summary>Whether it groups numbers into ranges, and dates otherwise. A Blank and a number no one can hold are of
    /// neither, and stay the Items they are.</summary>
    public bool IsRange => _ranges is not null;

    /// <summary>Whether its Items are dates, each the first of a range of days, and not a unit's numbers.</summary>
    public bool AreDays => _dates is { AreDays: true };

    /// <summary>The Item of a finite number: its range's start.</summary>
    public double ItemOfNumber(double value) => (_ranges ?? throw new InvalidOperationException($"Internal: '{Group.Field}' is grouped by a unit of dates.")).ItemOf(value);

    /// <summary>The Item of a date: a unit's number, or the ticks of the first of a range of days
    /// (<see cref="AreDays"/>).</summary>
    public long ItemOfDate(long ticks) => (_dates ?? throw new InvalidOperationException($"Internal: '{Group.Field}' is grouped into ranges.")).ItemOf(ticks);

    /// <summary>The label of one of the group's Items, or null for one it does not make: a Blank, <c>#NUM!</c>,
    /// text.</summary>
    public string? LabelOf(ItemKey key, bool wholeNumbers, PivotOptions options)
    {
        // A bound is written with every digit it has: General would round two ranges past 10^11 to one label.
        if (_ranges is not null)
            return key.Kind == PivotItemKind.Number ? _ranges.LabelOf(key.Number, wholeNumbers, options.Culture) : null;
        return key.Kind == (AreDays ? PivotItemKind.Date : PivotItemKind.Number) ? _dates!.LabelOf(key, options) : null;
    }

    private static BigInteger FloorDivide(BigInteger a, BigInteger b)
    {
        var quotient = BigInteger.DivRem(a, b, out var remainder);
        return !remainder.IsZero && a.Sign < 0 ? quotient - 1 : quotient;
    }

    private static long FloorDivide(long a, long b) => a % b != 0 && a < 0 ? (a / b) - 1 : a / b;

    /// <summary>Every group the field has, whether or not a record is in it, from the Items its data carries (ADR-0885):
    /// each of a unit's; each range, year and range of days from the start to the end, or from the first to the last of
    /// <paramref name="keys"/> where the group names none. Null past <paramref name="limit"/>.</summary>
    public IEnumerable<ItemKey>? GroupsBetween(ItemKey[] keys, int limit)
        => _dates is not null ? _dates.Between(keys, limit)
            : _ranges!.Between(keys.Where(key => key.Kind == PivotItemKind.Number).Select(key => key.Number), limit)?.Select(ItemKey.OfNumber);

    // A number as it is written: a whole number of 10^-Scale.
    private readonly record struct Written(BigInteger Digits, int Scale)
    {
        public static Written Of(double value)
        {
            var text = value.ToString("R", CultureInfo.InvariantCulture);
            var e = text.IndexOf('E', StringComparison.Ordinal);
            var exponent = e < 0 ? 0 : int.Parse(text.AsSpan(e + 1), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture);
            var mantissa = e < 0 ? text : text[..e];
            var dot = mantissa.IndexOf('.', StringComparison.Ordinal);
            var digits = BigInteger.Parse(mantissa.Replace(".", "", StringComparison.Ordinal), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture);
            var scale = (dot < 0 ? 0 : mantissa.Length - dot - 1) - exponent;
            return scale < 0 ? new Written(digits * BigInteger.Pow(10, -scale), 0) : new Written(digits, scale);
        }

        public BigInteger At(int scale) => Digits * BigInteger.Pow(10, scale - Scale);
    }

    /// <summary>The numbers of a field in ranges: range <c>index</c> starts <c>index</c> widths from the start, at the
    /// double nearest the decimal that is.</summary>
    private sealed class Ranges
    {
        // Up to here a double counts ranges one by one, and tells each range's start from the next.
        private const double Countable = 2251799813685248; // 2^51
        private const double WholeLimit = 1e15;

        private readonly double _from;
        private readonly double? _start;
        private readonly double? _end;
        private readonly double _width;
        private readonly Written _exactFrom;
        private readonly Written _exactWidth;
        private readonly int _scale;

        // Whether every start is a whole number a double computes exactly.
        private readonly bool _whole;
        private readonly System.Collections.Concurrent.ConcurrentDictionary<double, double> _starts = new();

        // The range the end stands in, which is the last one.
        private readonly double? _last;

        public Ranges(PivotRangeGroup group)
        {
            _start = group.Start;
            _end = group.End;
            _width = group.Width;
            // With no start the ranges stand at whole numbers of widths, from 0 (ADR-0783).
            _from = group.Start ?? 0;
            _exactFrom = Written.Of(_from);
            _exactWidth = Written.Of(_width);
            _scale = Math.Max(_exactFrom.Scale, _exactWidth.Scale);
            _whole = IsWhole(_width) && IsWhole(_from) && _width < WholeLimit && Math.Abs(_from) < WholeLimit;
            if (_end is { } end)
            {
                var index = IndexOf(end);
                // An end that would start a range of its own is in the one before it, unless it is the start too.
                _last = StartOf(index) == end && !(_start is not null && index == 0) ? index - 1 : index;
            }
        }

        // Where a range starts.
        private double StartOf(double index) => _starts.GetOrAdd(index, static (at, ranges) => double.Parse(
            (ranges._exactFrom.At(ranges._scale) + (new BigInteger(at) * ranges._exactWidth.At(ranges._scale))).ToString(CultureInfo.InvariantCulture)
                + "E-" + ranges._scale.ToString(CultureInfo.InvariantCulture),
            NumberStyles.Float, CultureInfo.InvariantCulture), this);

        // The range a number is in: the last one that starts at it or below it.
        private double IndexOf(double value)
        {
            var guess = Math.Floor((value - _from) / _width);
            if (Math.Abs(guess) >= Countable)
            {
                var number = Written.Of(value);
                var scale = Math.Max(number.Scale, _scale);
                // By its text, to the nearest double: a BigInteger's own conversion cuts off what a double has no digits for.
                return double.Parse(FloorDivide(number.At(scale) - _exactFrom.At(scale), _exactWidth.At(scale)).ToString(CultureInfo.InvariantCulture), CultureInfo.InvariantCulture);
            }
            var index = guess;
            while (StartOf(index) > value)
                index--;
            while (StartOf(index + 1) <= value)
                index++;
            return index;
        }

        public double ItemOf(double value)
        {
            if (value < _start)
                return StartOf(-1);
            if (_last is { } last && value > _end)
                return StartOf(last + 1);
            if (_whole && Math.Abs(value) < WholeLimit)
            {
                var whole = Math.Floor((value - _from) / _width);
                return _from + ((whole > _last ? _last.Value : whole) * _width);
            }
            var index = IndexOf(value);
            return StartOf(index > _last ? _last.Value : index);
        }

        /// <summary>Every range from the start, or the first of <paramref name="items"/>, to the end, or the last of
        /// them, by its start (ADR-0885); null past <paramref name="limit"/>. What is outside the start and the end makes
        /// none.</summary>
        public IEnumerable<double>? Between(IEnumerable<double> items, int limit)
        {
            var inside = items.Where(item => !(item < _start) && !(_last is { } last && item > StartOf(last))).Select(IndexOf).ToArray();
            var from = _start is not null ? 0 : inside.Length > 0 ? inside.Min() : (double?)null;
            var to = _last ?? (inside.Length > 0 ? inside.Max() : null);
            if (from is not { } first || to is not { } final || final < first)
                return [];
            return final - first >= limit ? null : Enumerable.Range(0, (int)(final - first) + 1).Select(i => StartOf(first + i));
        }

        /// <summary><c>0-9</c>, <c>&lt;0</c>, <c>&gt;100</c>, by the range's start; <c>0-10</c> where a number of the field
        /// is not whole.</summary>
        public string LabelOf(double item, bool wholeNumbers, CultureInfo culture)
        {
            string Text(double value) => value.ToString(culture);
            if (_start is { } start && item < start)
                return "<" + Text(start);
            if (_end is { } end && _last is { } last && item == StartOf(last + 1))
                return ">" + Text(end);
            var index = IndexOf(item);
            // Not where a range starts, which no grouping answers: shown as the number it is.
            if (StartOf(index) != item)
                return Text(item);
            var next = StartOf(index + 1);
            var high = _end is { } ends && next >= ends ? ends : wholeNumbers && IsWhole(_width) && IsWhole(_from) ? next - 1 : next;
            return high <= item ? Text(item) : $"{Text(item)}-{Text(high)}";
        }
    }

    internal static bool IsWhole(double value) => Math.Floor(value) == value;

    /// <summary>The dates of a field in one of their units, or in ranges of days.</summary>
    private sealed class Dates(PivotDateGroup group)
    {
        private readonly long? _start = group.Start?.Ticks;
        private readonly long? _end = group.End?.Ticks;

        // The first day of the first range of days: the start's, or Monday 1 January 1.
        private readonly long _from = group.Start is { } start ? start.Ticks / TimeSpan.TicksPerDay : 0;

        public bool AreDays => group.Days is not null;

        // What a unit's numbers lie between: one below the first and one past the last name what is outside.
        private (int Below, int Above) Limits => group.Unit switch
        {
            PivotDateUnit.Year => (0, 10_000),
            PivotDateUnit.Quarter => (0, 5),
            PivotDateUnit.Month => (0, 13),
            PivotDateUnit.Day => (0, 367),
            PivotDateUnit.Hour => (-1, 24),
            _ => (-1, 60),
        };

        public long ItemOf(long ticks)
        {
            var before = ticks < _start;
            var after = _end is { } end && ticks >= PivotDateGroup.PastEnd(end);
            if (group.Days is { } days)
            {
                if (before)
                    return (_from - days) * TimeSpan.TicksPerDay;
                return (after ? After(days) : _from + (FloorDivide((ticks / TimeSpan.TicksPerDay) - _from, days) * days)) * TimeSpan.TicksPerDay;
            }
            return before ? Limits.Below : after ? Limits.Above : NumberIn(group.Unit, new DateTime(ticks));
        }

        /// <summary>Every group of the unit, or, for years and ranges of days, every one from the start, or the first of
        /// <paramref name="keys"/>, to the end, or the last of them (ADR-0885); null past <paramref name="limit"/>.</summary>
        public IEnumerable<ItemKey>? Between(ItemKey[] keys, int limit)
        {
            var (below, above) = Limits;
            if (group.Days is not { } days)
            {
                if (group.Unit != PivotDateUnit.Year)
                    return PivotNoDataItems.Numbers(below + 1, above - 1);
                var years = keys.Where(key => key.Kind == PivotItemKind.Number && key.Number > below && key.Number < above).Select(key => (int)key.Number).ToArray();
                var first = _start is { } start ? new DateTime(start).Year : years.Length > 0 ? years.Min() : (int?)null;
                var final = _end is { } end ? new DateTime(end).Year : years.Length > 0 ? years.Max() : (int?)null;
                return first is null || final is null ? [] : PivotNoDataItems.Numbers(first.Value, final.Value);
            }
            long PlaceOf(long ticks) => FloorDivide((ticks / TimeSpan.TicksPerDay) - _from, days);
            var lastPlace = _end is { } ends ? PlaceOf(ends) : (long?)null;
            var inside = keys.Where(key => key.Kind == PivotItemKind.Date).Select(key => PlaceOf(key.Ticks))
                .Where(place => !(_start is not null && place < 0) && !(place > lastPlace)).ToArray();
            var from = _start is not null ? 0 : inside.Length > 0 ? inside.Min() : (long?)null;
            var to = lastPlace ?? (inside.Length > 0 ? inside.Max() : null);
            if (from is not { } firstPlace || to is not { } finalPlace || finalPlace < firstPlace)
                return [];
            return finalPlace - firstPlace >= limit ? null
                : Enumerable.Range(0, (int)(finalPlace - firstPlace) + 1).Select(i => ItemKey.OfDate(new DateTime((_from + ((firstPlace + i) * days)) * TimeSpan.TicksPerDay)));
        }

        // The first day past the range of days the end stands in.
        private long After(int days) => _from + ((FloorDivide((_end!.Value / TimeSpan.TicksPerDay) - _from, days) + 1) * days);

        public string? LabelOf(ItemKey key, PivotOptions options)
        {
            string Day(long ticks) => new DateTime(ticks).ToString(ticks % TimeSpan.TicksPerDay == 0 ? "d" : "G", options.Culture);
            if (group.Days is { } days)
            {
                if (_start is { } start && key.Ticks < _from * TimeSpan.TicksPerDay)
                    return "<" + Day(start);
                if (_end is { } end && key.Ticks == After(days) * TimeSpan.TicksPerDay)
                    return ">" + Day(end);
                var last = key.Ticks + ((days - 1) * TimeSpan.TicksPerDay);
                var high = _end is { } to && last > to / TimeSpan.TicksPerDay * TimeSpan.TicksPerDay ? to / TimeSpan.TicksPerDay * TimeSpan.TicksPerDay : last;
                return high == key.Ticks ? Day(key.Ticks) : $"{Day(key.Ticks)} - {Day(high)}";
            }
            var (below, above) = Limits;
            if (_start is { } first && key.Number == below)
                return "<" + Day(first);
            if (_end is { } final && key.Number == above)
                return ">" + Day(final);
            // A number the unit has none of, which no grouping answers, is shown as it is.
            if (!IsWhole(key.Number) || key.Number <= below || key.Number >= above)
                return null;
            var number = (int)key.Number;
            switch (group.Unit)
            {
                case PivotDateUnit.Year: return PivotDateWords.Label(PivotDatePart.Year, number, options);
                case PivotDateUnit.Quarter: return PivotDateWords.Label(PivotDatePart.Quarter, number, options);
                case PivotDateUnit.Month: return PivotDateWords.Label(PivotDatePart.Month, number, options);
                case PivotDateUnit.Day:
                    var day = LeapYear.AddDays(number - 1);
                    return PivotDateWords.DayLabel(day.Month, day.Day, options);
                case PivotDateUnit.Hour: return PivotDateWords.HourLabel(number, options);
                default: return PivotDateWords.SixtiethLabel(group.Unit == PivotDateUnit.Minute ? PivotDateWords.Minute : PivotDateWords.Second, number, options);
            }
        }

        // The first day of a leap year: a day of the year is counted as in one, so that a date has one number in every
        // year, 61 for 1 March (ADR-0783).
        private static readonly DateTime LeapYear = new(2000, 1, 1);

        private static int NumberIn(PivotDateUnit unit, DateTime date) => unit switch
        {
            PivotDateUnit.Year => date.Year,
            PivotDateUnit.Quarter => ((date.Month - 1) / 3) + 1,
            PivotDateUnit.Month => date.Month,
            PivotDateUnit.Day => new DateTime(2000, date.Month, date.Day).DayOfYear,
            PivotDateUnit.Hour => date.Hour,
            PivotDateUnit.Minute => date.Minute,
            _ => date.Second,
        };
    }
}
