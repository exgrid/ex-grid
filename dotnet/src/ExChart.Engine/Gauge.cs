namespace ExChart.Engine;

/// <summary>How the names of a chart of dials stand (ADR-0959).</summary>
public enum GaugeShape
{
    /// <summary>Each on a dial of its own.</summary>
    Dials,

    /// <summary>Each a ring of one dial, the first the outermost.</summary>
    Rings,
}

/// <summary>How a series' values are read on dials (ADR-0959), and the least their scale holds; it goes on past either end for a value that lies beyond.</summary>
public sealed record GaugeDrawing
{
    /// <summary>The form; a dial a name by default.</summary>
    public GaugeShape As { get; init; }

    /// <summary>Where the scale begins; a Level's alone, and required of it. An Amount's begins at zero.</summary>
    public double? From { get; init; }

    /// <summary>
    /// Where it ends, required of a Level; for an Amount with a target a share, as 1.2 is 120%. Null, the default, for a round number past the values, and for 100% of a
    /// target.
    /// </summary>
    public double? To { get; init; }
}

/// <summary>What a text of a gauge says (ADR-0959).</summary>
public enum GaugeSays
{
    /// <summary>A name.</summary>
    Name,

    /// <summary>Its value, or its share of its target.</summary>
    Value,

    /// <summary>What stands small under that, or that there is no value.</summary>
    Under,

    /// <summary>A number of the scale.</summary>
    Scale,
}

/// <summary>A text of a gauge (ADR-0959).</summary>
/// <param name="Text">The text, whole.</param>
/// <param name="X">Where it is written across, in CSS pixels: its start, its middle or its end.</param>
/// <param name="Y">The middle of it down.</param>
/// <param name="Anchor">What stands at <paramref name="X"/>.</param>
/// <param name="Says">What it says.</param>
/// <param name="Size">How many times as large as the chart's other text it is written.</param>
public sealed record GaugeText(string Text, double X, double Y, LabelAnchor Anchor, GaugeSays Says, double Size);

/// <summary>Two circles around one middle, in CSS pixels, and what lies between them (ADR-0959).</summary>
/// <param name="Radius">The outer radius.</param>
/// <param name="Hole">The inner one.</param>
public readonly record struct GaugeRim(double Radius, double Hole);

/// <summary>A stretch of a circle, in turns clockwise from the top (ADR-0959).</summary>
/// <param name="From">Where it begins.</param>
/// <param name="To">Where it ends.</param>
public readonly record struct GaugeArc(double From, double To);

/// <summary>A dial of a gauge, with the scale written round it (ADR-0959).</summary>
/// <param name="Middle">Its middle.</param>
/// <param name="Rim">The ring its arcs are on, or that all of its rings are within.</param>
/// <param name="Bands">Where the bands of the Reference Lines stand beside it; null where there are none.</param>
/// <param name="Texts">The name over it, and the numbers of the scale there is room for.</param>
public sealed record PlacedDial(StageCorner Middle, GaugeRim Rim, GaugeRim? Bands, EquatableList<GaugeText> Texts);

/// <summary>What a gauge reads at a name, as drawn (ADR-0959).</summary>
/// <param name="SeriesId">The series.</param>
/// <param name="Position">The name, as its place on the axis.</param>
/// <param name="Point">The place of its point among the series'; null where the series has none there.</param>
/// <param name="Value">Its value; null where it is missing.</param>
/// <param name="Share">What it is of its target; null where there is no share.</param>
/// <param name="Dial">The dial it is on, as its place among them.</param>
/// <param name="Rim">The ring it is on.</param>
/// <param name="Arc">Its arc; null where nothing is drawn, or what is drawn is a needle.</param>
/// <param name="Needle">Where a Level's needle points, in turns; null where there is none.</param>
/// <param name="Middle">The middle of its arc, where the needle points, or the middle of its dial.</param>
/// <param name="Texts">Its value and what it is of, and on a ring its name, where there is room.</param>
public sealed record PlacedGaugeReading(string SeriesId, int Position, int? Point, ChartValue? Value, double? Share, int Dial, GaugeRim Rim, GaugeArc? Arc, double? Needle, StageCorner Middle,
    EquatableList<GaugeText> Texts);

/// <summary>A Reference Line on the scale of a gauge, in turns clockwise from the top (ADR-0959).</summary>
/// <param name="Says">Its name and value.</param>
/// <param name="Tone">Its tone, or null.</param>
/// <param name="Band">Whether it is a band, and not a line.</param>
/// <param name="From">Where it begins.</param>
/// <param name="To">Where it ends; where it begins for a line.</param>
public sealed record PlacedGaugeLine(string Says, ReferenceTone? Tone, bool Band, double From, double To);

/// <summary>A gauge, laid out (ADR-0959).</summary>
/// <param name="As">The form.</param>
/// <param name="Begins">Where every arc's scale begins, in turns clockwise from the top.</param>
/// <param name="Ends">Where it ends.</param>
/// <param name="Zero">Where zero is, where it is neither end of the scale; null otherwise.</param>
/// <param name="Whole">Where the whole of a target is; null for a series with none.</param>
/// <param name="Ticks">The numbers written round each dial, in turns; none where only the ends or nothing has room.</param>
/// <param name="Lines">The Reference Lines.</param>
/// <param name="Dials">The dials, one for all the rings; none where they do not fit.</param>
/// <param name="Readings">What is read at each name, in the axis' order; none where the dials do not fit.</param>
public sealed record PlacedGauge(GaugeShape As, double Begins, double Ends, double? Zero, double? Whole, EquatableList<double> Ticks, EquatableList<PlacedGaugeLine> Lines,
    EquatableList<PlacedDial> Dials, EquatableList<PlacedGaugeReading> Readings);
