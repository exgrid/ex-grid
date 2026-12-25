namespace ExChart.Engine;

/// <summary>What the Flows of a chart are (ADR-0951).</summary>
public sealed record FlowDrawing
{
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

/// <summary>A flow as drawn (ADR-0951): a band of one height from its first stop to its last.</summary>
/// <param name="SeriesId">The series it is in.</param>
/// <param name="Point">Its place among its series' flows.</param>
/// <param name="From">The Node it runs from, as its place among those drawn.</param>
/// <param name="To">The Node it runs to.</param>
/// <param name="Value">Its value.</param>
/// <param name="Height">How high it is.</param>
/// <param name="Stops">
/// Its stops, two for each time it goes from a column to the next: it curves from the first of the two to the second, and runs level from there to the next two, past
/// the Nodes of a column it does not stop at.
/// </param>
public sealed record PlacedFlow(string SeriesId, int Point, int From, int To, ChartValue Value, double Height, EquatableList<FlowStop> Stops);

/// <summary>A text of a chart of Flows: a line of a Node's name, what it comes to, or a column's name (ADR-0951).</summary>
/// <param name="Text">The text, whole.</param>
/// <param name="X">Where it starts or ends across, in CSS pixels.</param>
/// <param name="Y">The middle of it down.</param>
/// <param name="Anchor">What stands at <paramref name="X"/>.</param>
/// <param name="IsName">Whether it is a name, and not a value.</param>
public sealed record FlowText(string Text, double X, double Y, LabelAnchor Anchor, bool IsName);

/// <summary>A Node as drawn: a name flows run between (ADR-0951).</summary>
/// <param name="Node">Its place among the axis' names.</param>
/// <param name="Column">The column it stands in, from 0.</param>
/// <param name="ComesIn">What comes into it, those of the hidden series included.</param>
/// <param name="GoesOut">What goes out of it.</param>
/// <param name="Box">Its bar.</param>
/// <param name="Texts">Its name, and what it comes to; nothing where there is no room.</param>
public sealed record PlacedFlowNode(int Node, int Column, FlowSide ComesIn, FlowSide GoesOut, Box Box, EquatableList<FlowText> Texts);

/// <summary>A chart of Flows, laid out (ADR-0951).</summary>
/// <param name="Title">What the values are.</param>
/// <param name="Nodes">The Nodes a drawn flow meets, column by column from the top.</param>
/// <param name="Flows">The flows drawn, in the order they leave their Nodes.</param>
/// <param name="Heads">The columns' names over them, where the axis' groups say them and there is room.</param>
public sealed record PlacedFlows(string Title, EquatableList<PlacedFlowNode> Nodes, EquatableList<PlacedFlow> Flows, EquatableList<FlowText> Heads);
