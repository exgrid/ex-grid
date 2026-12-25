namespace ExChart.Engine;

/// <summary>The form Nodes are drawn in (ADR-0954).</summary>
public enum NodeShape
{
    /// <summary>Boxes under the one above them, as in an org chart: one at the most is above each.</summary>
    Tree,

    /// <summary>Dots, those that Edges join near one another: any may be joined to any.</summary>
    Network,
}

/// <summary>What joins two Nodes (ADR-0954): in a tree, that the second stands under the first.</summary>
/// <param name="From">The Node it starts at: its Row Key, or its name where it has none.</param>
/// <param name="To">The Node it ends at.</param>
/// <param name="Text">What is written beside it where there is room, such as the share owned: <c>60%</c>; null where it says nothing.</param>
public sealed record NodeEdge(object From, object To, string? Text = null);

/// <summary>How the Nodes of a chart are drawn, and what joins them (ADR-0954).</summary>
public sealed record NodeDrawing
{
    /// <summary>The form; a tree by default.</summary>
    public NodeShape As { get; init; }

    /// <summary>What the Nodes' values are, which the tooltip, the files and the summary say, such as <c>Exposure (USD m)</c>. <c>Value</c> by default.</summary>
    public string Title { get; init; } = Flows.Untitled;

    /// <summary>What joins them; in a tree in the order those under one Node stand. None by default.</summary>
    public IReadOnlyList<NodeEdge> Edges { get; init; } = [];

    /// <summary>Whether an Edge of a network has a direction, and so ends in an arrow. Not by default; a tree says it by its places.</summary>
    public bool Directed { get; init; }

    /// <summary>Whether a tree runs across the page, from left to right, or down it; null, the default, takes the first in which every word is whole.</summary>
    public bool? Across { get; init; }
}

/// <summary>A Node: one thing by its name (ADR-0954).</summary>
/// <param name="Name">Its name.</param>
/// <param name="Detail">A second line under it, such as a role or a country; null for none.</param>
/// <param name="Value">Its value: written in its box in a tree, and its dot's area in a network; null where it has none.</param>
/// <param name="Row">Its Row Key, by which an Edge names it and which a click and a selection carry; null for one known by its name.</param>
public sealed record ChartNode(string Name, string? Detail = null, ChartValue? Value = null, object? Row = null);

/// <summary>A place on the chart, in CSS pixels (ADR-0954).</summary>
/// <param name="X">How far across it is.</param>
/// <param name="Y">How far down it is.</param>
public readonly record struct NodePlace(double X, double Y);

/// <summary>What a text of a chart of Nodes says (ADR-0954).</summary>
public enum NodeSays
{
    /// <summary>A line of a Node's name.</summary>
    Name,

    /// <summary>A line of its second line.</summary>
    Detail,

    /// <summary>Its value.</summary>
    Value,

    /// <summary>What an Edge says.</summary>
    Edge,
}

/// <summary>A text of a chart of Nodes: a line of a Node's name, its second line or its value, or what an Edge says (ADR-0954).</summary>
/// <param name="Text">The text, whole.</param>
/// <param name="X">Where it is written across, in CSS pixels: its start, its middle or its end.</param>
/// <param name="Y">The middle of it down.</param>
/// <param name="Anchor">What stands at <paramref name="X"/>.</param>
/// <param name="Says">What it says.</param>
public sealed record NodeText(string Text, double X, double Y, LabelAnchor Anchor, NodeSays Says);

/// <summary>A Node as drawn (ADR-0954).</summary>
/// <param name="SeriesId">The series it is in.</param>
/// <param name="Point">Its place among its series' Nodes.</param>
/// <param name="Node">Its place among all the chart's Nodes.</param>
/// <param name="Box">Its box; null where it is a dot.</param>
/// <param name="Middle">The middle of it.</param>
/// <param name="Radius">Its dot's radius in CSS pixels; null where it is a box.</param>
/// <param name="Hollow">Whether its dot is a ring, having no value where others have one.</param>
/// <param name="Texts">What is written in its box or beside its dot.</param>
public sealed record PlacedNode(string SeriesId, int Point, int Node, Box? Box, NodePlace Middle, double? Radius, bool Hollow, EquatableList<NodeText> Texts);

/// <summary>An Edge as drawn (ADR-0954).</summary>
/// <param name="From">The Node it starts at, as its place among those drawn.</param>
/// <param name="To">The Node it ends at.</param>
/// <param name="Text">What it says; null where it says nothing.</param>
/// <param name="Line">The corners of its line, from the Node it starts at.</param>
/// <param name="Arrow">The corners of the arrow it ends in; none where it has no direction.</param>
public sealed record PlacedNodeEdge(int From, int To, string? Text, EquatableList<NodePlace> Line, EquatableList<NodePlace> Arrow);

/// <summary>A chart of Nodes, laid out (ADR-0954).</summary>
/// <param name="As">The form.</param>
/// <param name="Title">What the Nodes' values are.</param>
/// <param name="Directed">Whether an Edge has a direction.</param>
/// <param name="Across">Whether a tree runs across the page; not in a network.</param>
/// <param name="Nodes">The Nodes drawn, series by series.</param>
/// <param name="Edges">The Edges drawn, in their own order.</param>
/// <param name="Texts">What is written beside the Edges.</param>
public sealed record PlacedNodes(NodeShape As, string Title, bool Directed, bool Across, EquatableList<PlacedNode> Nodes, EquatableList<PlacedNodeEdge> Edges, EquatableList<NodeText> Texts);
