namespace ExChart.Engine;

/// <summary>The form Flows are drawn in (ADR-0951, ADR-0953).</summary>
public enum FlowShape
{
    /// <summary>A Sankey diagram: bands from column to column.</summary>
    Sankey,

    /// <summary>A chord diagram: ribbons across a ring of names, for flows both ways.</summary>
    Chord,
}

/// <summary>How the Flows of a chart are drawn, and what their values are (ADR-0951).</summary>
public sealed record FlowDrawing
{
    /// <summary>The form; a Sankey diagram by default.</summary>
    public FlowShape As { get; init; }

    /// <summary>What the values are, which the tooltip, the files and the summary say, such as <c>Notional (USD m)</c>. <c>Value</c> by default.</summary>
    public string Title { get; init; } = Flows.Untitled;
}

/// <summary>A Flow: a value that goes from one name of the chart's axis to another (ADR-0951).</summary>
/// <param name="From">The name it comes from: a label of the axis, or, where two columns hold the same one, the label with its group, <c>Region / Japan</c>.</param>
/// <param name="To">The name it goes to.</param>
/// <param name="Value">Its value; null where it has none.</param>
/// <param name="Row">Its Row Key, which a click and a selection carry; null for one known by its place among the series' flows alone.</param>
public sealed record ChartFlow(string From, string To, ChartValue? Value, object? Row = null);

/// <summary>One side of a Node: what comes in, or what goes out (ADR-0951).</summary>
/// <param name="Total">What it comes to, exactly; null where a flow there has no value or one below zero, and for a side with no flow.</param>
/// <param name="Count">How many flows it has.</param>
/// <param name="Lacking">How many of them have no value, or one below zero.</param>
public sealed record FlowSide(ChartValue? Total, int Count, int Lacking);

/// <summary>A place a band passes: its upper edge there, in CSS pixels (ADR-0951).</summary>
/// <param name="X">Across.</param>
/// <param name="Y">Down.</param>
public readonly record struct FlowStop(double X, double Y);

/// <summary>A stretch of a ring, in turns clockwise from its top (ADR-0953).</summary>
/// <param name="From">Where it begins.</param>
/// <param name="To">Where it ends.</param>
public readonly record struct RingStretch(double From, double To);

/// <summary>A flow as a chord diagram draws it (ADR-0953): a ribbon from the arc of the name it leaves to an arrow on the arc of the one it reaches.</summary>
/// <param name="Leaves">The stretch of the ring it leaves, as long as its value.</param>
/// <param name="Arrives">The stretch it reaches, as long.</param>
/// <param name="Radius">How far the ring's inner edge is from its middle, in CSS pixels.</param>
/// <param name="Head">How far short of the ring its arrow begins.</param>
/// <param name="BendOut">How far from the middle its first side is drawn, from where <paramref name="Leaves"/> ends to where <paramref name="Arrives"/> begins: each goes straight in from the ring, and straight out to it.</param>
/// <param name="BendBack">How far from it the other is, from where <paramref name="Arrives"/> ends back to where <paramref name="Leaves"/> begins.</param>
public sealed record FlowRibbon(RingStretch Leaves, RingStretch Arrives, double Radius, double Head, double BendOut, double BendBack);

/// <summary>A flow as drawn (ADR-0951): a band of one height from its first stop to its last, or in a chord diagram a ribbon across the ring (ADR-0953).</summary>
/// <param name="SeriesId">The series it is in.</param>
/// <param name="Point">Its place among its series' flows.</param>
/// <param name="From">The Node it runs from, as its place among those drawn.</param>
/// <param name="To">The Node it runs to.</param>
/// <param name="Value">Its value.</param>
/// <param name="Height">How high it is, or how wide a ribbon is at both its ends, measured along the ring.</param>
/// <param name="Stops">
/// Its stops, none in a chord diagram: two for each time it goes from a column to the next: it curves from the first of the two to the second, and runs level from there to the next two, past
/// the Nodes of a column it does not stop at.
/// </param>
/// <param name="Ribbon">Its ribbon in a chord diagram; null in a Sankey diagram.</param>
public sealed record PlacedFlow(string SeriesId, int Point, int From, int To, ChartValue Value, double Height, EquatableList<FlowStop> Stops, FlowRibbon? Ribbon);

/// <summary>A text of a chart of Flows: a line of a Node's name, what it comes to, or a column's name (ADR-0951).</summary>
/// <param name="Text">The text, whole.</param>
/// <param name="X">Where it starts or ends across, in CSS pixels.</param>
/// <param name="Y">The middle of it down.</param>
/// <param name="Anchor">What stands at <paramref name="X"/>.</param>
/// <param name="IsName">Whether it is a name, and not a value.</param>
public sealed record FlowText(string Text, double X, double Y, LabelAnchor Anchor, bool IsName);

/// <summary>A Node as drawn: a name flows run between (ADR-0951).</summary>
/// <param name="Node">Its place among the axis' names.</param>
/// <param name="Column">The column it stands in, from 0; 0 in a chord diagram, which has none.</param>
/// <param name="ComesIn">What comes into it, those of the hidden series included.</param>
/// <param name="GoesOut">What goes out of it.</param>
/// <param name="Box">Its bar in a Sankey diagram; null in a chord diagram.</param>
/// <param name="Arc">Its arc in a chord diagram; null in a Sankey diagram.</param>
/// <param name="Texts">Its name, and in a Sankey diagram what it comes to; nothing where there is no room.</param>
public sealed record PlacedFlowNode(int Node, int Column, FlowSide ComesIn, FlowSide GoesOut, Box? Box, PartArc? Arc, EquatableList<FlowText> Texts);

/// <summary>A chart of Flows, laid out (ADR-0951).</summary>
/// <param name="As">The form.</param>
/// <param name="Title">What the values are.</param>
/// <param name="Nodes">The Nodes a drawn flow meets, column by column from the top, or clockwise around the ring.</param>
/// <param name="Flows">The flows drawn, in the order they leave their Nodes.</param>
/// <param name="Heads">The columns' names over them, where the axis' groups say them and there is room.</param>
/// <param name="Centre">The middle of the ring, or null in a Sankey diagram and where none is drawn.</param>
public sealed record PlacedFlows(FlowShape As, string Title, EquatableList<PlacedFlowNode> Nodes, EquatableList<PlacedFlow> Flows, EquatableList<FlowText> Heads, PartCentre? Centre);
