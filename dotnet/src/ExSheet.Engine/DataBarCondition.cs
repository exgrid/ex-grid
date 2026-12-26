namespace ExSheet.Engine;

/// <summary>Where a Data Bar's axis stands (ADR-0772), in the order Excel lists them.</summary>
public enum DataBarAxis
{
    /// <summary>Where 0 is among the numbers, drawn only where they are of both signs.</summary>
    Automatic,

    /// <summary>In the middle of the cell.</summary>
    Middle,

    /// <summary>Nowhere: negative numbers run as positive ones do.</summary>
    None,
}

/// <summary>Which way a Data Bar's positive numbers run (ADR-0772).</summary>
public enum DataBarDirection
{
    /// <summary>By context, which is left to right.</summary>
    Context,

    /// <summary>From left to right.</summary>
    LeftToRight,

    /// <summary>From right to left.</summary>
    RightToLeft,
}

/// <summary>Every number of the rule's ranges, a bar in its cell as long as it is large (CONTEXT.md, Data Bar; ADR-0772).</summary>
/// <param name="Colour">The colour of a positive number's bar.</param>
public sealed record DataBarCondition(CellColour Colour) : FormatCondition
{
    /// <summary>The end the shortest bar stands for; automatic unless given. Never <see cref="ScalePlace.Max"/>.</summary>
    public ScalePlace Min { get; init; } = ScalePlace.Auto;

    /// <summary>The end the longest bar stands for; automatic unless given. Never <see cref="ScalePlace.Min"/>.</summary>
    public ScalePlace Max { get; init; } = ScalePlace.Auto;

    /// <summary>Whether the colour thins out towards the bar's tip.</summary>
    public bool Gradient { get; init; } = true;

    /// <summary>The colour of the bar's outline; <see langword="null"/> for none.</summary>
    public CellColour? BorderColour { get; init; }

    /// <summary>The colour of a negative number's bar; <see langword="null"/> for the positive one's.</summary>
    public CellColour? NegativeColour { get; init; }

    /// <summary>The outline's colour on a negative number's bar; <see langword="null"/> for the positive one's. Only with <see cref="BorderColour"/>.</summary>
    public CellColour? NegativeBorderColour { get; init; }

    /// <summary>Where the axis stands.</summary>
    public DataBarAxis Axis { get; init; }

    /// <summary>The axis's colour; black unless given.</summary>
    public CellColour AxisColour { get; init; } = CellColour.FromRgb(0);

    /// <summary>Which way positive numbers run.</summary>
    public DataBarDirection Direction { get; init; }

    /// <summary>Whether the number is shown over the bar.</summary>
    public bool ShowsValue { get; init; } = true;

    /// <summary>The shortest bar, in percent of the room it has, from 0.</summary>
    public int MinLength { get; init; }

    /// <summary>The longest bar, in percent of the room it has, at least <see cref="MinLength"/> and at most 100.</summary>
    public int MaxLength { get; init; } = 100;

    internal override string Kind => "dataBar";

    internal override bool ReadsItsRanges => true;

    internal override IEnumerable<ScalePlace> Places => [Min, Max];

    internal override FormatCondition MapFormulas(Func<string, string> map)
    {
        var (min, max) = (Min.MapFormula(map), Max.MapFormula(map));
        return ReferenceEquals(min, Min) && ReferenceEquals(max, Max) ? this : this with { Min = min, Max = max };
    }

    internal override FormatCondition Checked()
    {
        ArgumentNullException.ThrowIfNull(Min);
        ArgumentNullException.ThrowIfNull(Max);
        if (Min.At == ScalePosition.Max || Max.At == ScalePosition.Min) throw new ArgumentException("A Data Bar's shortest bar is not the highest number's, nor its longest the lowest's.");
        Defined(Axis, nameof(Axis));
        Defined(Direction, nameof(Direction));
        foreach (var colour in new[] { Colour, AxisColour, BorderColour, NegativeColour, NegativeBorderColour })
        {
            if (colour is { IsAutomatic: true }) throw new ArgumentException("A Data Bar's colours are colours of their own.");
        }
        if (NegativeBorderColour is not null && BorderColour is null) throw new ArgumentException("A Data Bar with no outline has none on a negative number.", nameof(NegativeBorderColour));
        if (MinLength < 0 || MaxLength > 100 || MinLength > MaxLength) throw new ArgumentException("A Data Bar's lengths are percents from 0 to 100, the shortest no longer than the longest.");
        return MapFormulas(ConditionalFormat.CheckedFormula);
    }

    /// <summary>
    /// The bar <paramref name="number"/> has between the ends <paramref name="low"/> and <paramref name="high"/> (ADR-0772
    /// section 2), or <see langword="null"/> where the ends stand the wrong way round.
    /// </summary>
    internal ShownDataBar? Placed(double number, double low, double high)
    {
        if (low > high) return null;
        // Ends too far apart for a number to say how far: half of each has the same shares.
        if (double.IsPositiveInfinity(high - low)) return Placed(number / 2, low / 2, high / 2);
        // Where the axis stands, which side of it the bar runs to, and the bar's share of that side.
        var axis = 0.0;
        var isLeft = false;
        double share;
        if (Axis == DataBarAxis.None)
        {
            share = ShareOf(number, low, high);
        }
        else if (Axis == DataBarAxis.Middle)
        {
            axis = 0.5;
            isLeft = number < 0;
            share = ShareOf(Math.Abs(number), 0, Math.Max(Math.Abs(low), Math.Abs(high)));
        }
        else if (low < 0 && high > 0)
        {
            axis = -low / (high - low);
            isLeft = number < 0;
            share = isLeft ? ShareOf(-number, 0, -low) : ShareOf(number, 0, high);
        }
        else
        {
            isLeft = low < 0;
            axis = isLeft ? 1 : 0;
            share = isLeft ? ShareOf(-number, -high, -low) : ShareOf(number, low, high);
        }
        var isAxisDrawn = Axis == DataBarAxis.Middle || (Axis == DataBarAxis.Automatic && low < 0 && high > 0);
        var room = isLeft ? axis : 1 - axis;
        var length = room * (MinLength + ((MaxLength - MinLength) * share)) / 100;
        // Rounding may end the longest bar a hair past the cell, which the grid refuses (ADR-0771): it ends at the edge.
        var (from, to) = isLeft ? (Math.Max(0, axis - length), axis) : (axis, Math.Min(1, axis + length));
        var isMirrored = Direction == DataBarDirection.RightToLeft;
        var isNegative = number < 0;
        return new ShownDataBar(
            isMirrored ? 1 - to : from,
            isMirrored ? 1 - from : to,
            isNegative && NegativeColour is { } negative ? negative : Colour,
            !Gradient ? DataBarFade.None : isLeft == isMirrored ? DataBarFade.Right : DataBarFade.Left,
            isNegative && NegativeBorderColour is { } outline ? outline : BorderColour,
            isAxisDrawn ? isMirrored ? 1 - axis : axis : null,
            AxisColour);
    }

    /// <summary>How far a number is from one to another, 0 to 1. Where the two are one number it is the whole way, and 0 none of it.</summary>
    private static double ShareOf(double number, double from, double to) =>
        to <= from ? number == 0 ? 0 : 1 : Math.Clamp((number - from) / (to - from), 0, 1);
}

/// <summary>Which end a bar's colour thins out towards: its tip (ADR-0772).</summary>
public enum DataBarFade
{
    /// <summary>Neither: the bar is solid.</summary>
    None,

    /// <summary>Its left end.</summary>
    Left,

    /// <summary>Its right end.</summary>
    Right,
}

/// <summary>A bar one cell shows (ADR-0772), its places shares of the cell's width from its left edge, 0 to 1.</summary>
/// <param name="From">Its left end.</param>
/// <param name="To">Its right end; equal to <paramref name="From"/> for a bar of no length.</param>
/// <param name="Colour">Its colour.</param>
/// <param name="Fade">Which end its colour thins out towards.</param>
/// <param name="BorderColour">Its outline's colour, or <see langword="null"/> for none.</param>
/// <param name="Axis">Where its axis stands, or <see langword="null"/> where none is drawn.</param>
/// <param name="AxisColour">The axis's colour.</param>
public sealed record ShownDataBar(double From, double To, CellColour Colour, DataBarFade Fade, CellColour? BorderColour, double? Axis, CellColour AxisColour);
