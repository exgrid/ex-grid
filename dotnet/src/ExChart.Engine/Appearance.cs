namespace ExChart.Engine;

/// <summary>
/// The look a series' Appearance Keys chose (ADR-0256): slot numbers the stylesheet's Visual Tokens
/// say the look of, never a colour or a pattern.
/// </summary>
/// <param name="Colour">The colour slot, from 0.</param>
/// <param name="LineStyle">The line-style slot, from 0 (solid).</param>
/// <param name="Marker">The marker shape, from 0 (<see cref="MarkerShape.Circle"/>).</param>
public readonly record struct SeriesLook(int Colour, int LineStyle, int Marker)
{
    /// <summary>The marker's shape.</summary>
    public MarkerShape Shape => (MarkerShape)(Marker % Appearance.Markers);
}

/// <summary>The shapes a marker key chooses from, in order.</summary>
public enum MarkerShape
{
    /// <summary>A circle.</summary>
    Circle,

    /// <summary>A square.</summary>
    Square,

    /// <summary>A diamond.</summary>
    Diamond,

    /// <summary>A triangle, point up.</summary>
    Triangle,
}

/// <summary>
/// Chooses each series' look from its Appearance Keys (ADR-0256). A key takes the next slot the first
/// time any series of the definition names it, hidden series included, so the same key keeps the same
/// look when another series is hidden, filtered or added after it. The keys the definition puts first
/// (<see cref="ChartDefinition.FirstKeys"/>) take theirs before any (ADR-0936).
/// </summary>
public static class Appearance
{
    /// <summary>The line-style slots the stylesheet defines: solid, dashed, dotted, dash-dot.</summary>
    public const int LineStyles = 4;

    /// <summary>The marker shapes there are.</summary>
    public const int Markers = 4;

    /// <summary>The colour slots the stylesheet defines unless a theme declares more.</summary>
    public const int DefaultColourSlots = 10;

    /// <summary>The line patterns by name, in their slots' order: a line-style key that is one of them takes its slot (ADR-0811).</summary>
    internal static readonly string[] LinePatterns = ["solid", "dashed", "dotted", "dashDotted"];

    /// <summary>The marker shapes by name, in their slots' order: a marker key that is one of them takes its slot (ADR-0811).</summary>
    internal static readonly string[] MarkerShapes = ["circle", "square", "diamond", "triangle"];

    /// <summary>
    /// Each series' look by its identity, and whether more colour keys than <paramref name="colourSlots"/>
    /// made colours repeat. A line-style key or a marker key that is a pattern's or a shape's own name
    /// (<c>dashed</c>, <c>square</c>) takes that one, and any other the next. A series that sets no line-style key is
    /// solid; one that sets no marker key takes a circle.
    /// </summary>
    public static (IReadOnlyDictionary<string, SeriesLook> Looks, bool ColoursRepeat) Of(ChartDefinition definition, int colourSlots = DefaultColourSlots)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentOutOfRangeException.ThrowIfLessThan(colourSlots, 1);
        var colours = new Dictionary<string, int>();
        var lines = new Dictionary<string, int>();
        var markers = new Dictionary<string, int>();
        static int Slot(Dictionary<string, int> table, string key) =>
            table.TryGetValue(key, out var i) ? i : table[key] = table.Count;
        static int NamedSlot(string[] names, Dictionary<string, int> table, string key) =>
            Array.IndexOf(names, key) is var named and >= 0 ? named : Slot(table, key) % names.Length;
        SeriesLook LookOf(AppearanceKeys k) => new(
            Slot(colours, k.Colour) % colourSlots,
            k.LineStyle is { } l ? NamedSlot(LinePatterns, lines, l) : 0,
            k.Marker is { } m ? NamedSlot(MarkerShapes, markers, m) : 0);
        foreach (var k in definition.FirstKeys)
            LookOf(k);
        var looks = new Dictionary<string, SeriesLook>();
        foreach (var s in definition.Series)
            looks[s.Id] = LookOf(s.EffectiveKeys);
        // Two keys of its own series in one slot: a key it only put first is drawn nowhere.
        return (looks, definition.Series.Select(s => s.EffectiveKeys.Colour).Distinct().Count() > looks.Values.Select(l => l.Colour).Distinct().Count());
    }
}

/// <summary>Where the legend sits (ADR-0271).</summary>
public enum LegendPosition
{
    /// <summary>Above each panel's plot.</summary>
    Top,

    /// <summary>Below it; under the horizontal axis for the last panel.</summary>
    Bottom,

    /// <summary>Left of the plots.</summary>
    Left,

    /// <summary>Right of the plots.</summary>
    Right,

    /// <summary>No legend.</summary>
    None,
}

/// <summary>How the legend is aligned along its side.</summary>
public enum LegendAlign
{
    /// <summary>At the start: left, or top.</summary>
    Start,

    /// <summary>Centred.</summary>
    Centre,

    /// <summary>At the end: right, or bottom.</summary>
    End,
}

/// <summary>The Consumer's placement of the legend: a side and an alignment, never a pixel offset (ADR-0271).</summary>
/// <param name="Position">The side.</param>
/// <param name="Align">The alignment along it.</param>
public sealed record LegendPlacement(LegendPosition Position = LegendPosition.Top, LegendAlign Align = LegendAlign.Start)
{
    /// <summary>Top, at the start.</summary>
    public static LegendPlacement Default { get; } = new();
}

/// <summary>One legend entry, laid out.</summary>
/// <param name="Id">The key a click hides it by: the series' identity, which for quotes and their Interpolated curve is the quotes' and hides both (ADR-0257).</param>
/// <param name="Name">Its name.</param>
/// <param name="Look">Its look, which hiding does not change.</param>
/// <param name="Hidden">Whether it is hidden, which fades the entry.</param>
/// <param name="Box">Where the entry sits, swatch first.</param>
public sealed record LegendEntry(string Id, string Name, SeriesLook Look, bool Hidden, Box Box)
{
    /// <summary>Its Series Kind, which says whether its swatch is a line or a bar's box (ADR-0750).</summary>
    public SeriesKind Kind { get; init; }

    /// <summary>Whether it is a Level that stands in a Stack, whose swatch is an area's (ADR-0900).</summary>
    public bool Stacked { get; init; }

    /// <summary>Whether it is of Spans whose ends have names, whose swatch is an open and a filled circle (ADR-0908).</summary>
    public bool Paired { get; init; }

    /// <summary>Whether its lines take their colour from a column and none is drawn in its own (ADR-0949), whose swatch has none either: it would be read as a value of the key.</summary>
    public bool ByColour { get; init; }

    /// <summary>Whether it is of marks nothing joins, whose swatch is the marker alone: Observations (ADR-0290), unless their Interpolated curve shares the entry (ADR-0257).</summary>
    public bool Unjoined { get; init; }

    /// <summary>Whether it is of Levels whose line has no marker on its points, whose swatch is the line alone (ADR-0256).</summary>
    public bool Unmarked { get; init; }
}

/// <summary>What a way of filling a Change's bar means, said once beside a panel's legend and never a button (ADR-0751).</summary>
/// <param name="Role">Which of its bars: a <see cref="BarRole.Rise"/>, hollow; a <see cref="BarRole.Fall"/>, half filled; a <see cref="BarRole.Total"/>, solid.</param>
/// <param name="Name">The word: Increase, Decrease or Total.</param>
/// <param name="Look">The look of the panel's only Change, or null where it has several, whose key is in the text's colour.</param>
/// <param name="Box">Where it sits, swatch first.</param>
public sealed record ChangeKeyEntry(BarRole Role, string Name, SeriesLook? Look, Box Box);
