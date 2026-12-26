using System.Globalization;
using System.Numerics;
using System.Runtime.CompilerServices;

namespace ExChart.Engine;

/// <summary>The boxes a Price Range is drawn in (ADR-0943): each of its rows is a run of them, from its open to its close, all one way.</summary>
/// <param name="Size">How much of the price one box is; above zero.</param>
/// <param name="As">What a run of them is drawn as.</param>
public sealed record PriceBoxes(ChartValue Size, BoxShape As);

/// <summary>What a run of boxes is drawn as (ADR-0943).</summary>
public enum BoxShape
{
    /// <summary>Bricks, each past the corner of the last (Renko).</summary>
    Bricks,

    /// <summary>A column of X for a rise and of O for a fall (Point and Figure).</summary>
    Columns,
}

/// <summary>What a Price Range drawn in boxes draws of a run, in pixels (ADR-0943): a brick, an X or an O, or a bar for a whole column where those would be too small.</summary>
/// <param name="Shape">Its shape.</param>
/// <param name="X">Its centre across.</param>
/// <param name="HalfWidth">Half its width.</param>
/// <param name="TopY">Its top's height.</param>
/// <param name="FootY">Its foot's.</param>
/// <param name="Rising">Whether its run rises.</param>
/// <param name="Position">The position of its run.</param>
public readonly record struct PlacedBrick(BrickShape Shape, double X, double HalfWidth, double TopY, double FootY, bool Rising, double Position);

/// <summary>The shape of one brick or mark of a run of boxes (ADR-0943).</summary>
public enum BrickShape
{
    /// <summary>A bar, hollow where it rises and filled where it falls.</summary>
    Bar,

    /// <summary>An X, for a rise.</summary>
    X,

    /// <summary>An O, for a fall.</summary>
    O,
}

/// <summary>The boxes of one size, on whose multiples prices are counted, exactly in the decimals they were handed in with (ADR-0943).</summary>
// The arithmetic is the Script Core's `Boxes` (packages/chart/src/price-boxes.ts); both are held to tests/cases/chart/price-forms.json.
internal sealed class Boxes(ChartValue size)
{
    private readonly Digits _digits = Digits.Of(size);

    /// <summary>The last multiple at or below a price.</summary>
    public double Below(ChartValue price)
    {
        var (a, b) = Over(price);
        return (double)Floor(a, b);
    }

    /// <summary>The first multiple at or above a price.</summary>
    public double Above(ChartValue price)
    {
        var (a, b) = Over(price);
        return (double)-Floor(-a, b);
    }

    /// <summary>The multiple nearest a price; the higher of two that are as near.</summary>
    public double Nearest(ChartValue price)
    {
        var (a, b) = Over(price);
        return (double)Floor(2 * a + b, 2 * b);
    }

    /// <summary>The price at a multiple, a decimal where the size is one and the price is no greater than one holds.</summary>
    public ChartValue At(double count)
    {
        var text = $"{(_digits.Whole * new BigInteger(count)).ToString(CultureInfo.InvariantCulture)}E-{_digits.Places.ToString(CultureInfo.InvariantCulture)}";
        return size.IsDecimal && decimal.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var exact) ? exact
            : double.Parse(text, NumberStyles.Float, CultureInfo.InvariantCulture);
    }

    // A price and the box in the last decimal of either.
    private (BigInteger Price, BigInteger Box) Over(ChartValue price)
    {
        var held = Digits.Of(price);
        var places = Math.Max(held.Places, _digits.Places);
        return (held.Whole * BigInteger.Pow(10, places - held.Places), _digits.Whole * BigInteger.Pow(10, places - _digits.Places));
    }

    private static BigInteger Floor(BigInteger a, BigInteger b)
    {
        var whole = BigInteger.DivRem(a, b, out var rest);
        return rest.Sign < 0 ? whole - 1 : whole;
    }

    // A value as a whole number of the last decimal of it.
    private readonly record struct Digits(BigInteger Whole, int Places)
    {
        public static Digits Of(ChartValue value)
        {
            var text = value.ToInvariantString();
            var e = text.IndexOf('E', StringComparison.Ordinal);
            var (digits, exponent) = e < 0 ? (text, 0) : (text[..e], int.Parse(text.AsSpan(e + 1), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture));
            var point = digits.IndexOf('.', StringComparison.Ordinal);
            var places = (point < 0 ? 0 : digits.Length - 1 - point) - exponent;
            var whole = BigInteger.Parse(point < 0 ? digits : digits.Remove(point, 1), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture);
            return places >= 0 ? new(whole, places) : new(whole * BigInteger.Pow(10, -places), 0);
        }
    }

    /// <summary>How many boxes a run goes, whichever way.</summary>
    public static int In(ChartValue size, double open, double close) => (int)Math.Round(Math.Abs(close - open) / size.ToDouble(), MidpointRounding.AwayFromZero);

    /// <summary>Why a chart's prices cannot be drawn in boxes, or null where none are or they can (ADR-0943).</summary>
    public static string? Refusal(ChartAxis axis, IReadOnlyList<ChartSeries> series)
    {
        foreach (var s in series)
        {
            if (s.InBoxes is not { Size: var size }) continue;
            if (s.Kind != SeriesKind.PriceRange)
                return $"'{s.Name}' is drawn in boxes, which the rows of a Price Range are.";
            if (!(size.ToDouble() > 0))
                return $"'{s.Name}' is drawn in boxes of {size}: a box is above zero.";
            if (!axis.Packed)
                return $"'{s.Name}' is drawn in boxes, which are no stretches of time: they stand on a packed axis.";
            if (s.MergeTo is not null)
                return $"'{s.Name}' is drawn in boxes, and fixes a candle period: boxes do not merge.";
            if (series.FirstOrDefault(o => !ReferenceEquals(o, s) && o.Kind == SeriesKind.PriceRange) is { } other)
                return $"'{s.Name}' is drawn in boxes, and '{other.Name}' beside it is a Price Range too: each would want places of its own along the axis.";
            foreach (var bar in s.Bars)
                if (RowRefusal(s, axis, size, bar) is { } refusal)
                    return refusal;
        }
        return null;
    }

    // What stands in the way of a row being a run of boxes.
    private static string? RowRefusal(ChartSeries s, ChartAxis axis, ChartValue size, PriceBar bar)
    {
        var row = $"'{s.Name}', the row of {axis.Write(bar.X)}";
        if (bar is not { Open: { } open, High: { } high, Low: { } low, Close: { } close })
            return $"{row}: a run of boxes has an open, a high, a low and a close, and this one lacks a figure.";
        if (bar.Volume is not null)
            return $"{row}: a run of boxes has no volume to draw, since a box is not a stretch of time.";
        var (from, to) = (open.ToDouble(), close.ToDouble());
        if (from == to)
            return $"{row}: a run of boxes from {open} to {close} goes neither up nor down.";
        if (high.ToDouble() != Math.Max(from, to) || low.ToDouble() != Math.Min(from, to))
            return $"{row}: a run of boxes reaches no further than its open and its close, and this one from {low} to {high}.";
        // A run need not stand on multiples itself.
        var (boxes, @long) = (new Boxes(size), Bars.ExactSum([close, open.Negated]));
        return boxes.Below(@long) == boxes.Above(@long) ? null : $"{row}: from {open} to {close} is no whole number of boxes of {size}.";
    }

    /// <summary>How many places along the axis each position takes: one for each brick of its run, and one for any other.</summary>
    public static Func<double, int> PlacesTaken(IReadOnlyList<ChartSeries> series) =>
        series.FirstOrDefault(s => s.InBoxes?.As == BoxShape.Bricks) is { InBoxes.Size: var size } bricks
            ? Taken.GetValue(bricks, s => new(s.Bars.Where(b => b is { Open: not null, Close: not null }).ToDictionary(b => b.X, b => In(size, b.Open!.Value.ToDouble(), b.Close!.Value.ToDouble())))).At
            : _ => 1;

    private static readonly ConditionalWeakTable<ChartSeries, Runs> Taken = [];

    private sealed class Runs(Dictionary<double, int> places)
    {
        public int At(double position) => places.GetValueOrDefault(position, 1);
    }
}

/// <summary>The categories in range, in order, each with the places it takes along the axis: one, or one for each of its bricks (ADR-0943).</summary>
internal sealed class Slots
{
    private readonly Dictionary<double, (int From, int To)> _rooms = [];

    public Slots(IReadOnlyList<double> positions, Func<double, int> placesAt)
    {
        Positions = positions;
        foreach (var x in positions)
        {
            var to = Places + placesAt(x);
            _rooms.Add(x, (Places, to));
            Places = to;
        }
    }

    /// <summary>The positions, in order.</summary>
    public IReadOnlyList<double> Positions { get; }

    /// <summary>How many places they take together.</summary>
    public int Places { get; }

    /// <summary>How many places a position takes; none for one that is not among them.</summary>
    public int WidthOf(double position) => _rooms.TryGetValue(position, out var room) ? room.To - room.From : 0;

    /// <summary>From where to where a position stands, in places from the first; null for one that is not among them.</summary>
    public (int From, int To)? RoomOf(double position) => _rooms.TryGetValue(position, out var room) ? room : null;
}
