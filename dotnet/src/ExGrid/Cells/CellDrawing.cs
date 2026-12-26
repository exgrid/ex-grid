namespace ExGrid.Cells;

/// <summary>The end towards which a <see cref="CellBar"/>'s colour thins out into the cell's ground (ADR-0771).</summary>
public enum CellBarFade
{
    /// <summary>Neither: one solid colour.</summary>
    None = 0,

    /// <summary>The left end.</summary>
    Left,

    /// <summary>The right end.</summary>
    Right,
}

/// <summary>
/// The dashed line a <see cref="CellBar"/> grows from (ADR-0771), from the top of the cell to its bottom.
/// </summary>
public sealed record CellBarAxis
{
    /// <summary>A line at <paramref name="at"/> of the cell's width from its left edge, 0 to 1.</summary>
    /// <exception cref="ArgumentOutOfRangeException"><paramref name="at"/> is not 0 to 1.</exception>
    public CellBarAxis(double at, RgbColour colour = default)
    {
        At = CellBar.Share(at, nameof(at));
        Colour = colour;
    }

    /// <summary>Where it stands, as a share of the cell's width from its left edge.</summary>
    public double At { get; }

    /// <summary>Its colour; black unless given.</summary>
    public RgbColour Colour { get; }
}

/// <summary>
/// A Cell Bar (<c>CONTEXT.md</c>; ADR-0771): a band behind one cell's text, from one share of the cell's width to
/// another. It lies over the cell's Fill and beneath its text, and takes no room from the text. The grid draws it and does
/// not know what its length means.
/// </summary>
public sealed record CellBar
{
    /// <summary>A bar from <paramref name="from"/> to <paramref name="to"/>, shares of the cell's width from its left edge, 0
    /// to 1. Where the two are equal the bar has no length, and only its axis is drawn.</summary>
    /// <exception cref="ArgumentOutOfRangeException">An end is not 0 to 1, or <paramref name="to"/> is less than
    /// <paramref name="from"/>.</exception>
    public CellBar(double from, double to, RgbColour colour)
    {
        From = Share(from, nameof(from));
        To = Share(to, nameof(to));
        ArgumentOutOfRangeException.ThrowIfLessThan(to, from);
        Colour = colour;
    }

    /// <summary>Where it begins, as a share of the cell's width from its left edge.</summary>
    public double From { get; }

    /// <summary>Where it ends, as <see cref="From"/> is given.</summary>
    public double To { get; }

    /// <summary>Its colour.</summary>
    public RgbColour Colour { get; }

    /// <summary>The end towards which its colour thins out into the cell's ground; one solid colour unless given.</summary>
    public CellBarFade Fade { get; init; }

    /// <summary>Its outline's colour, or null for no outline.</summary>
    public RgbColour? BorderColour { get; init; }

    /// <summary>The line it grows from, or null for none.</summary>
    public CellBarAxis? Axis { get; init; }

    internal static double Share(double value, string name) => value is >= 0 and <= 1
        ? value
        : throw new ArgumentOutOfRangeException(name, value, "A share of the cell's width is 0 to 1 (ADR-0771).");
}

/// <summary>One shape of a <see cref="CellIcon"/> (ADR-0771), in a box of 16 by 16, or of a <see cref="CellSparkline"/>
/// (ADR-0956), in its box of 100 by 100.</summary>
public sealed record CellIconPath
{
    /// <summary>The shape <paramref name="data"/> draws, an SVG path's <c>d</c>.</summary>
    /// <exception cref="ArgumentException"><paramref name="data"/> is empty.</exception>
    public CellIconPath(string data)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(data);
        Data = data;
    }

    /// <summary>The shape, as an SVG path's <c>d</c>.</summary>
    public string Data { get; }

    /// <summary>The colour inside it. With neither this nor <see cref="Stroke"/> it is filled in the text's colour.</summary>
    public RgbColour? Fill { get; init; }

    /// <summary>The colour of its line, or null for no line.</summary>
    public RgbColour? Stroke { get; init; }

    /// <summary>How thick its line is, in the box's units, and in a <see cref="CellSparkline"/> in CSS pixels; 1 unless
    /// given.</summary>
    /// <exception cref="ArgumentOutOfRangeException">The value is not a finite number above 0.</exception>
    public double StrokeWidth
    {
        get;
        init => field = value > 0 && double.IsFinite(value)
            ? value
            : throw new ArgumentOutOfRangeException(nameof(value), value, "An icon's line is thicker than nothing (ADR-0771).");
    } = 1;
}

/// <summary>
/// A Cell Icon (<c>CONTEXT.md</c>; ADR-0771): a small drawing at the left of one cell's text, which keeps out from under it.
/// A cell that paints no text shows it where the text would stand.
/// </summary>
public sealed record CellIcon
{
    /// <summary>An icon of <paramref name="paths"/>, drawn in their order, that says <paramref name="label"/>.</summary>
    /// <param name="label">What it says, in the Consumer's words: a reader is told it after the cell's value.</param>
    /// <param name="paths">Its shapes, one at least.</param>
    /// <exception cref="ArgumentException"><paramref name="label"/> or <paramref name="paths"/> is empty.</exception>
    public CellIcon(string label, params IEnumerable<CellIconPath> paths)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(label);
        ArgumentNullException.ThrowIfNull(paths);
        Label = label;
        Paths = [.. paths];
        if (Paths.Count == 0)
            throw new ArgumentException("A Cell Icon has a path at least (ADR-0771).", nameof(paths));
    }

    /// <summary>What it says, in the Consumer's words.</summary>
    public string Label { get; }

    /// <summary>Its shapes, drawn in their order.</summary>
    public IReadOnlyList<CellIconPath> Paths { get; }
}

/// <summary>
/// A Cell Mark (<c>CONTEXT.md</c>; ADR-0775): a small triangle in the top-right corner of one cell, which says that there is
/// more to be known about the cell than it shows. It takes no room from the text. What it is about is not the grid's: a
/// Consumer's cell message answers a sentence for it, as for any cell.
/// </summary>
public sealed record CellMark
{
    /// <summary>A mark in <paramref name="colour"/> that says <paramref name="label"/>.</summary>
    /// <param name="label">What it says, in the Consumer's words: a reader is told it after the cell's value.</param>
    /// <param name="colour">Its colour.</param>
    /// <exception cref="ArgumentException"><paramref name="label"/> is empty.</exception>
    public CellMark(string label, RgbColour colour)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(label);
        Label = label;
        Colour = colour;
    }

    /// <summary>What it says, in the Consumer's words.</summary>
    public string Label { get; }

    /// <summary>Its colour.</summary>
    public RgbColour Colour { get; }
}
