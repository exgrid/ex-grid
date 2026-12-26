namespace ExChart.Engine;

/// <summary>
/// How a chart's names stand around a middle (ADR-0960), its Levels as shapes and its Amounts as bars, and the least their one scale holds; it goes on past either end for a
/// value that lies beyond.
/// </summary>
public sealed record PolarDrawing
{
    /// <summary>Whether each shape is filled, faintly; not by default, its area being no figure. For Levels alone.</summary>
    public bool Fill { get; init; }

    /// <summary>What the middle is; zero by default, or a round number below the values where some are below zero. For Levels alone.</summary>
    public double? From { get; init; }

    /// <summary>What the outermost ring is, as 5 for ratings out of five; a round number past the values by default.</summary>
    public double? To { get; init; }
}

/// <summary>What a polar chart draws (ADR-0960).</summary>
public enum PolarShape
{
    /// <summary>Levels, each a shape around the middle.</summary>
    Shapes,

    /// <summary>Amounts, each a bar away from it.</summary>
    Bars,
}

/// <summary>What a text of a polar chart says (ADR-0960).</summary>
public enum PolarSays
{
    /// <summary>A name.</summary>
    Name,

    /// <summary>A number of the scale.</summary>
    Scale,
}

/// <summary>A text of a polar chart (ADR-0960).</summary>
/// <param name="Text">The text, whole.</param>
/// <param name="X">Where it is written across, in CSS pixels: its start, its middle or its end.</param>
/// <param name="Y">The middle of it down.</param>
/// <param name="Anchor">What stands at <paramref name="X"/>.</param>
/// <param name="Says">What it says.</param>
public sealed record PolarText(string Text, double X, double Y, LabelAnchor Anchor, PolarSays Says);

/// <summary>A ring of the scale of a polar chart (ADR-0960).</summary>
/// <param name="Value">The value it says.</param>
/// <param name="Radius">How far from the middle it is, in CSS pixels.</param>
public readonly record struct PolarRing(double Value, double Radius);

/// <summary>A Reference Line of values on a polar chart, as a ring, or a band between two (ADR-0960).</summary>
/// <param name="Says">Its name, and where it stands, as the Notes say it.</param>
/// <param name="Tone">Its tone, or null.</param>
/// <param name="Band">Whether it is a band, and not a line.</param>
/// <param name="From">How far from the middle it begins, and where it is no band stands.</param>
/// <param name="To">How far out it ends.</param>
public sealed record PlacedPolarLine(string Says, ReferenceTone? Tone, bool Band, double From, double To);

/// <summary>What a series is at a name of a polar chart, as drawn: a Level's point, or an Amount's bar (ADR-0960).</summary>
/// <param name="SeriesId">The series.</param>
/// <param name="Position">The name, as its place on the axis.</param>
/// <param name="Point">The place of its point among the series'; null where the series has none there.</param>
/// <param name="Value">Its value; null where it is missing.</param>
/// <param name="Turn">Where around the middle it stands, in turns clockwise from the top: its name's spoke, or beside it where bars stand side by side.</param>
/// <param name="From">How far from the middle a bar begins, in CSS pixels; a point's own place; null where the value is missing.</param>
/// <param name="To">How far out it ends.</param>
/// <param name="Middle">Where its reading stands.</param>
public sealed record PlacedPolarPiece(string SeriesId, int Position, int? Point, ChartValue? Value, double Turn, double? From, double? To, StageCorner Middle);

/// <summary>The shape of a series of Levels (ADR-0960): a line through its values, or several where one is missing.</summary>
/// <param name="SeriesId">The series.</param>
/// <param name="Lines">Its lines, each from corner to corner.</param>
/// <param name="Closed">Whether its one line closes, every name having a value and there being three or more.</param>
public sealed record PlacedPolarShape(string SeriesId, EquatableList<EquatableList<StageCorner>> Lines, bool Closed);

/// <summary>A polar chart, laid out (ADR-0960), in CSS pixels.</summary>
/// <param name="As">Whether it draws Levels as shapes or Amounts as bars.</param>
/// <param name="Centre">The middle.</param>
/// <param name="Radius">How far from it the outermost ring is.</param>
/// <param name="Hole">How far from it the scale begins: at the middle for shapes, on a ring for bars.</param>
/// <param name="Spokes">Where each name's spoke is, in turns clockwise from the top.</param>
/// <param name="Straight">Whether the rings run straight from spoke to spoke, as the shapes' lines do.</param>
/// <param name="Width">How wide each bar is; 0 for shapes.</param>
/// <param name="Scale">What the scale begins at and what it ends at, as written; empty where nothing is shown.</param>
/// <param name="Rings">The rings of the scale, from the innermost.</param>
/// <param name="Lines">The Reference Lines on them.</param>
/// <param name="Texts">The names and the numbers of the rings.</param>
/// <param name="Unnamed">How many of the names have no room.</param>
/// <param name="Pieces">What every series shown is at each name: those of the first name, in the series' order, then those of the next.</param>
/// <param name="Shapes">The shapes, in the series' order; none for bars.</param>
/// <param name="Fill">Whether the closed shapes are filled.</param>
public sealed record PlacedPolar(PolarShape As, StageCorner Centre, double Radius, double Hole, EquatableList<double> Spokes, bool Straight, double Width, EquatableList<string> Scale,
    EquatableList<PolarRing> Rings, EquatableList<PlacedPolarLine> Lines, EquatableList<PolarText> Texts, int Unnamed, EquatableList<PlacedPolarPiece> Pieces,
    EquatableList<PlacedPolarShape> Shapes, bool Fill);
