namespace ExGrid.Cells;

/// <summary>One point of a <see cref="CellColourScale"/> (ADR-0957).</summary>
/// <param name="At">The number it stands at.</param>
/// <param name="Colour">The colour of that number.</param>
public readonly record struct CellColourPoint(double At, RgbColour Colour);

/// <summary>
/// A scale of colours over numbers (ADR-0957): a number's paint is a cell's Fill, as far between the colours of the two points
/// around it as the number is between them, and the text colour, black or white, that reads better on it. The grid never
/// calls it.
/// </summary>
/// <remarks>
/// The points are the Consumer's. A grid holds the rows it shows, so the lowest and the highest of a column are worked out over
/// the source, once, and named here. An instance does not change, and any number of threads may ask it.
/// </remarks>
public sealed class CellColourScale
{
    private readonly CellColourPoint[] _points;

    /// <summary>A scale of <paramref name="points"/>, two at least, their numbers ascending.</summary>
    /// <exception cref="ArgumentOutOfRangeException">There are fewer than two points, one stands at a number that is not
    /// finite, or they do not ascend.</exception>
    public CellColourScale(params IEnumerable<CellColourPoint> points)
    {
        ArgumentNullException.ThrowIfNull(points);
        _points = [.. points];
        if (_points.Length < 2)
            throw new ArgumentOutOfRangeException(nameof(points), "A scale of colours has two points at least (ADR-0957).");
        for (var i = 0; i < _points.Length; i++)
        {
            if (!double.IsFinite(_points[i].At))
                throw new ArgumentOutOfRangeException(nameof(points), "A point of a scale of colours stands at a finite number (ADR-0957).");
            if (i > 0 && _points[i - 1].At >= _points[i].At)
                throw new ArgumentOutOfRangeException(nameof(points), "The points of a scale of colours ascend, no two at one number (ADR-0957).");
        }
    }

    /// <summary>
    /// What a cell of <paramref name="value"/> is painted with: its <see cref="CellAppearance.Fill"/> and the
    /// <see cref="CellAppearance.FontColour"/> that reads on it. Beyond the first and the last point it is that point's
    /// colour, and a missing number, null, has neither.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException"><paramref name="value"/> is not finite.</exception>
    public CellAppearance Of(double? value)
    {
        if (value is not { } number)
            return new CellAppearance();
        if (!double.IsFinite(number))
            throw new ArgumentOutOfRangeException(nameof(value), value, "A scale of colours is asked for a finite number, or for a missing one (ADR-0957).");
        var fill = ColourAt(number);
        return new CellAppearance { Fill = fill, FontColour = TextOn(fill.Rgb) };
    }

    // As a Sheet's colour scale mixes (ADR-0770), so that a number has one colour in both.
    private RgbColour ColourAt(double value)
    {
        var above = Array.FindIndex(_points, point => value <= point.At);
        if (above == 0)
            return _points[0].Colour;
        if (above < 0)
            return _points[^1].Colour;
        var (low, high) = (_points[above - 1], _points[above]);
        var share = Math.Clamp((value - low.At) / (high.At - low.At), 0, 1);
        int Part(int shift)
        {
            var (start, end) = (low.Colour.Rgb >> shift & 0xFF, high.Colour.Rgb >> shift & 0xFF);
            return (int)Math.Floor(start + (end - start) * share + 0.5) << shift;
        }
        return RgbColour.FromRgb(Part(16) | Part(8) | Part(0));
    }

    // Black's contrast to a ground is (L + 0.05) / 0.05 and white's is 1.05 / (L + 0.05), by WCAG 2: the greater of the two.
    private static RgbColour TextOn(int fill)
    {
        var light = 0.2126 * Light(fill >> 16 & 0xFF) + 0.7152 * Light(fill >> 8 & 0xFF) + 0.0722 * Light(fill & 0xFF) + 0.05;
        return light * light >= 0.05 * 1.05 ? RgbColour.Black : RgbColour.FromRgb(0xFFFFFF);
    }

    private static double Light(int part)
    {
        var share = part / 255.0;
        return share <= 0.04045 ? share / 12.92 : Math.Pow((share + 0.055) / 1.055, 2.4);
    }
}
