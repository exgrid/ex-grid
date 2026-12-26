namespace ExChart.Engine;

/// <summary>How a chart of Parts is drawn (ADR-0950).</summary>
public enum PartShape
{
    /// <summary>Rectangles within rectangles, each as large as its value.</summary>
    Treemap,

    /// <summary>A ring for each level, each arc as long as its value.</summary>
    Sunburst,
}

/// <summary>How the Parts of a chart are drawn, and what their values are (ADR-0950).</summary>
public sealed record PartDrawing
{
    /// <summary>The form; a treemap by default.</summary>
    public PartShape As { get; init; }

    /// <summary>What the values are, which the tooltip, the files and the summary say, such as <c>Market value (USD)</c>. <c>Value</c> by default.</summary>
    public string Title { get; init; } = "Value";
}

/// <summary>A Part: a value, and its names at the levels after the first, which its series is (ADR-0950).</summary>
/// <param name="Path">Its names at the levels after the first, outermost first; fewer than there are for one that ends early, none for a series that is one part itself.</param>
/// <param name="Value">Its value; null where it has none.</param>
/// <param name="Row">Its Row Key, which a click and a selection carry; null for one known by its place among the series' parts alone.</param>
public sealed record ChartPart(IReadOnlyList<string> Path, ChartValue? Value, object? Row = null);

/// <summary>Why nothing of a whole can be drawn (ADR-0950).</summary>
public enum UndrawnParts
{
    /// <summary>No part has a value other than zero.</summary>
    Empty,

    /// <summary>Values of both signs stand in it.</summary>
    Mixed,
}

/// <summary>What the whole of a chart's Parts is, the hidden series included (ADR-0950).</summary>
/// <param name="Size">How large it is drawn: every part's value without its sign.</param>
/// <param name="Total">What it comes to, exactly; null where a part has no value.</param>
/// <param name="Count">How many parts it has.</param>
/// <param name="Lacking">How many of them have no value.</param>
/// <param name="Undrawn">Why nothing of it can be drawn, or null.</param>
public sealed record PartWhole(double Size, ChartValue? Total, int Count, int Lacking, UndrawnParts? Undrawn);

/// <summary>A text of a Part: a line of its name, or what it comes to (ADR-0950).</summary>
/// <param name="Text">The text, whole.</param>
/// <param name="X">Where it is written across, in CSS pixels: its start in a rectangle, its end for what a strip comes to, its middle in an arc.</param>
/// <param name="Y">The middle of it down.</param>
/// <param name="Anchor">What stands at <paramref name="X"/>.</param>
/// <param name="Angle">How far it is turned about that place, in degrees clockwise.</param>
/// <param name="IsName">Whether it is of the name, or the total in the hole of the rings, which stands out as one.</param>
public sealed record PartText(string Text, double X, double Y, LabelAnchor Anchor, double Angle, bool IsName);

/// <summary>An arc of a ring: a part of a sunburst (ADR-0950), or a name of a chord diagram (ADR-0953).</summary>
/// <param name="From">Where it begins, in turns clockwise from the top.</param>
/// <param name="To">Where it ends.</param>
/// <param name="Inner">Its inner radius, in CSS pixels.</param>
/// <param name="Outer">Its outer radius.</param>
public sealed record PartArc(double From, double To, double Inner, double Outer);

/// <summary>A Part as drawn, or a branch of them (ADR-0950).</summary>
/// <param name="SeriesId">The series it is in.</param>
/// <param name="Path">Its names, its series' first.</param>
/// <param name="Point">Its place among the parts of its series, or null for a branch.</param>
/// <param name="Points">The places of the parts in it; its own for a part.</param>
/// <param name="Total">What it comes to; null where a part in it has no value.</param>
/// <param name="Lacking">How many parts in it have no value.</param>
/// <param name="Size">How large it is, against the whole's own <see cref="PartWhole.Size"/>.</param>
/// <param name="Band">The band of its colour's scale, or null for its series' own colour, for a branch, and for a part that has no value to colour it by.</param>
/// <param name="Uncoloured">Whether its series takes its colours from a column and it has none: a branch, or a part with no value there.</param>
/// <param name="Box">Its rectangle in a treemap; null in a sunburst.</param>
/// <param name="Strip">The strip with a branch's name at the top of its rectangle, or null where it has none.</param>
/// <param name="Arc">Its arc in a sunburst; null in a treemap.</param>
/// <param name="Texts">What is written in it: its name, and what it comes to.</param>
public sealed record PlacedPart(string SeriesId, EquatableList<string> Path, int? Point, EquatableList<int> Points, ChartValue? Total, int Lacking, double Size, int? Band, bool Uncoloured,
    Box? Box, Box? Strip, PartArc? Arc, EquatableList<PartText> Texts);

/// <summary>A chart of Parts, laid out (ADR-0950).</summary>
/// <param name="As">The form.</param>
/// <param name="Levels">The levels' names, outermost first.</param>
/// <param name="Title">What the values are.</param>
/// <param name="Whole">What the whole comes to, the hidden series included.</param>
/// <param name="Nodes">The branches and the parts drawn, each branch before what is in it.</param>
/// <param name="Colours">What the colours of each series coloured from a column run over.</param>
/// <param name="Centre">The middle of the rings, or null in a treemap and where none is drawn.</param>
/// <param name="Texts">What is written in the hole of the rings: what the values are and what they come to.</param>
public sealed record PlacedParts(PartShape As, EquatableList<string> Levels, string Title, PartWhole Whole, EquatableList<PlacedPart> Nodes, EquatableList<ProfileColours> Colours,
    PartCentre? Centre, EquatableList<PartText> Texts);

/// <summary>The middle of a sunburst's rings (ADR-0950), or of a chord diagram's (ADR-0953), in CSS pixels.</summary>
/// <param name="X">Across.</param>
/// <param name="Y">Down.</param>
public readonly record struct PartCentre(double X, double Y);
