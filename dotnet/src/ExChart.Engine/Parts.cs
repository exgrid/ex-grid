namespace ExChart.Engine;

/// <summary>Parts of a whole in a tree of names (ADR-0950): what such a chart refuses, the tree itself with what each branch comes to, and what is said of it.</summary>
internal static class Parts
{
    /// <summary>What a chart has beside its series, any of which Parts refuse.</summary>
    public readonly record struct Beside(IReadOnlyList<ReferenceLine> ReferenceLines, IReadOnlyList<EventMark> EventMarks, IReadOnlyList<AxisBreak> AxisBreaks, RoundShape? Round, HeatMap? HeatMap,
        ProfileDrawing? Profiles);

    /// <summary>A branch of the tree, or a part at the end of one.</summary>
    /// <param name="Series">The series it is in.</param>
    /// <param name="Path">Its names, its series' first.</param>
    /// <param name="Point">The place among its series' parts of the part it is, or null for a branch.</param>
    /// <param name="Points">The places of the parts in it, in the order they were handed in; its own for a part.</param>
    /// <param name="Children">What is in it, in the order it was handed in; nothing for a part.</param>
    /// <param name="Size">How large it is drawn: what its parts come to without their sign.</param>
    /// <param name="Total">What it comes to, exactly; null where a part in it has no value.</param>
    /// <param name="Lacking">How many parts in it have no value.</param>
    public sealed record Node(ChartSeries Series, IReadOnlyList<string> Path, int? Point, IReadOnlyList<int> Points, IReadOnlyList<Node> Children, double Size, ChartValue? Total, int Lacking);

    public static IReadOnlyList<ChartPart> Of(ChartSeries s) => s.Parts ?? throw new InvalidOperationException($"'{s.Id}' has no parts.");

    /// <summary>Why a chart cannot draw its Parts as asked, or null.</summary>
    public static string? Refusal(PartDrawing? drawing, ChartAxis axis, IReadOnlyList<ChartSeries> series, Beside beside)
    {
        if (series.FirstOrDefault(s => s.Kind == SeriesKind.Part) is not { } first)
            return series.FirstOrDefault(s => s.Parts is not null) is { } misplaced ? $"'{misplaced.Name}' has parts with their names in a tree, but is not a Part."
                : drawing is null || series.Count == 0 ? null : $"The chart says how its Parts are drawn, and '{series[0].Name}' is none.";
        if (series.FirstOrDefault(s => s.Kind != SeriesKind.Part) is { } other)
            return $"'{first.Name}' is a Part of a whole, and '{other.Name}' beside it is none: only parts of one whole are drawn together.";
        return AxisRefusal(first.Name, axis) ?? BesideRefusal(first.Name, beside) ?? series.Select(s => PartsRefusal(s, first, axis)).FirstOrDefault(r => r is not null);
    }

    private static string? AxisRefusal(string name, ChartAxis axis)
    {
        if (axis.Values != AxisValues.Labels)
            return $"'{name}' is a Part, whose levels are the names of a labels axis, and this chart's positions are {axis.Values.ToString().ToLowerInvariant()}.";
        if (axis.Down)
            return $"'{name}' is a Part, which stands in a tree and along no axis: it has none that runs down.";
        if (axis.Labels.Count == 0)
            return $"'{name}' is a Part and the axis names no level: it takes one name for each, the first for what a series is.";
        var names = Levels(axis);
        if (names.FindIndex(string.IsNullOrWhiteSpace) is >= 0 and var blank)
            return $"Level {blank + 1} of '{name}' has no name, and nothing else says what its names are of.";
        var seen = new HashSet<string>(StringComparer.Ordinal);
        if (names.FirstOrDefault(n => !seen.Add(n)) is { } twice)
            return $"Two levels of '{name}' are named '{twice}', and nothing else tells them apart.";
        return axis.Groups.Count > 0 || axis.Grouped ? "The levels of a Part stand in no groups: they are the groups."
            : axis.Opens.Count > 0 ? "The levels of a Part do not open: each is drawn within the one before it."
            : axis.Navigator ? "A Navigator narrows an axis, and Parts stand along none."
            : axis.Crosshair ? "A Crosshair is read against an axis up and one across, and Parts have neither." : null;
    }

    private static string? BesideRefusal(string name, Beside beside) =>
        beside.Round is { } shape ? $"'{name}' is a Part, which is drawn as a treemap or a sunburst and not as a {Round.Name(shape)}."
        : beside.HeatMap is not null ? $"'{name}' is a Part, which is drawn as a treemap or a sunburst and not as a heat map."
        : beside.Profiles is not null ? $"'{name}' is a Part, which is drawn as a treemap or a sunburst and not as Profiles are."
        : beside.ReferenceLines is [var line, ..] ? $"'{line.Name}' stands at one value of an axis, and Parts are read by their area or their angle."
        : beside.EventMarks is [var mark, ..] ? $"'{mark.Name}' happened somewhere along an axis, and Parts stand along none."
        : beside.AxisBreaks.Count > 0 ? "An axis break leaves out a stretch of an axis, and Parts have none." : null;

    private static string? PartsRefusal(ChartSeries s, ChartSeries first, ChartAxis axis)
    {
        if (s.Parts is not { } parts)
            return $"'{s.Name}' is a Part, handed in as its parts, each with its names and its value, not as points.";
        if (s.Panel != first.Panel)
            return $"Parts of one whole are read in one panel, and '{s.Name}' is in another than '{first.Name}'.";
        if (s.Axis == AxisSide.Right)
            return $"'{s.Name}' is a Part, which is read by its area or its angle and on no right axis.";
        var taken = s.Stack is not null ? "stands in no Stack: its series are the parts of one whole" : s.Held is not null || s.Interpolated || s.Segments.Count > 0 ? "has nothing between its parts to hold or to interpolate"
            : s.Interval is not null || s.XInterval is not null ? "has no Interval" : s.Sampler is not null ? "is parts and no function" : null;
        if (taken is not null)
            return $"'{s.Name}' is a Part, which {taken}.";
        var levels = axis.Labels.Count;
        if (parts.FirstOrDefault(p => p.Path.Count > levels - 1) is { } taller)
            return $"'{PathOf(s, taller)}' has {Counted(taller.Path.Count + 1, "name")} with its series', and the axis names {Counted(levels, "level")}.";
        for (var i = 0; i < parts.Count; i++)
            if (parts[i].Path.Any(string.IsNullOrWhiteSpace))
                return $"Part {i + 1} of '{s.Name}' has a name that is blank, and nothing else says what it is.";
        var ends = new HashSet<string>(StringComparer.Ordinal);
        foreach (var p in parts)
            if (!ends.Add(KeyOf(p.Path)))
                return $"Two parts are named '{PathOf(s, p)}', and nothing else tells them apart: add them up, or name them by one level more.";
        if (parts.FirstOrDefault(p => Enumerable.Range(0, p.Path.Count).Any(i => ends.Contains(KeyOf(p.Path.Take(i))))) is not { } under)
            return null;
        var over = parts.First(p => p.Path.Count < under.Path.Count && p.Path.SequenceEqual(under.Path.Take(p.Path.Count)));
        return $"'{PathOf(s, under)}' stands under '{PathOf(s, over)}', which has a value of its own: a branch comes to what its parts do.";
    }

    /// <summary>A path as a key no two different ones share.</summary>
    public static string KeyOf(IEnumerable<string> path) => string.Concat(path.Select(n => $"{n.Length}:{n}"));

    /// <summary>A part's names, its series' first, as the Trail writes the way into a chart (ADR-0937).</summary>
    public static string WritePath(IEnumerable<string> path) => string.Join(" › ", path);

    private static string PathOf(ChartSeries s, ChartPart part) => WritePath(part.Path.Prepend(s.Name));

    private static string Counted(int count, string what) => $"{count} {what}{(count == 1 ? "" : "s")}";

    /// <summary>The levels' names, outermost first.</summary>
    public static List<string> Levels(ChartAxis axis) => axis.Labels.Select((_, i) => axis.LabelName(i)).ToList();

    /// <summary>How a chart's Parts are drawn; null for a chart that has none.</summary>
    public static PartDrawing? Whole(PartDrawing? drawing, IReadOnlyList<ChartSeries> series) => series.All(s => s.Kind != SeriesKind.Part) ? null : drawing ?? new PartDrawing();

    /// <summary>The tree of a chart's Parts: a node for each series, in their order.</summary>
    public static List<Node> TreeOf(IEnumerable<ChartSeries> series) => series.Select(s => NodeOf(s, [s.Name], Enumerable.Range(0, Of(s).Count).ToList())).ToList();

    private static Node NodeOf(ChartSeries series, List<string> path, List<int> points)
    {
        var parts = Of(series);
        if (points is [var own] && parts[own].Path.Count == path.Count - 1)
            return parts[own].Value is { } value ? new(series, path, own, points, [], Math.Abs(value.ToDouble()), value, 0) : new(series, path, own, points, [], 0, null, 1);
        var children = points.GroupBy(i => parts[i].Path[path.Count - 1], StringComparer.Ordinal).Select(g => NodeOf(series, [.. path, g.Key], g.ToList())).ToList();
        var values = points.Select(i => parts[i].Value).OfType<ChartValue>().ToList();
        var lacking = points.Count - values.Count;
        return new(series, path, null, points, children, children.Aggregate(0.0, (sum, c) => sum + c.Size), lacking > 0 ? null : Bars.ExactSum(values), lacking);
    }

    /// <summary>What all the Parts of a chart come to, those of the hidden series included.</summary>
    public static PartWhole WholeOf(IReadOnlyList<Node> tree, IReadOnlyList<ChartSeries> series)
    {
        var values = series.SelectMany(Of).Select(p => p.Value).OfType<ChartValue>().ToList();
        var count = series.Sum(s => Of(s).Count);
        var size = tree.Aggregate(0.0, (sum, n) => sum + n.Size);
        var mixed = values.Any(v => v.ToDouble() > 0) && values.Any(v => v.ToDouble() < 0);
        return new(size, values.Count < count ? null : Bars.ExactSum(values), count, count - values.Count, mixed ? UndrawnParts.Mixed : size > 0 ? null : UndrawnParts.Empty);
    }

    /// <summary>Writes a value of the whole: as every series writes its own where they agree, and with every digit otherwise.</summary>
    public static string WriteWhole(IReadOnlyList<ChartSeries> series, ChartValue value) =>
        series is [var first, ..] && series.All(s => s.FormatCode == first.FormatCode && s.Format == first.Format && s.FormatScript == first.FormatScript) ? first.Write(value) : value.ToInvariantString();

    /// <summary>The share one thing is of another it is in, written, or null where there is none to be a share of.</summary>
    public static string? ShareOf(double size, int lacking, double wholeSize, int wholeLacking) => lacking > 0 || wholeLacking > 0 || wholeSize == 0 ? null : Shares.Write(size / wholeSize);

    /// <summary>What the Notes say of a tree before anything of it is laid out: why nothing is drawn, and the parts that cannot be.</summary>
    public static IEnumerable<string> TreeNotes(PartWhole whole, IReadOnlyList<ChartSeries> visible)
    {
        var (_, _, count, lacking, undrawn) = whole;
        var without = $"{(lacking == 1 ? "1 part has" : $"{lacking} parts have")} no value";
        if (undrawn is not null)
        {
            yield return undrawn == UndrawnParts.Mixed ? "Nothing is drawn: values of both signs stand in the whole, and no area or angle says one. Size by a magnitude, and colour by the value."
                : count == 0 ? "There are no parts." : lacking == count ? "No part has a value." : "Every part that has a value is zero: there is nothing to draw.";
            if (lacking > 0 && lacking < count)
                yield return $"{without}.";
            yield break;
        }
        if (lacking > 0)
            yield return $"{without} and {(lacking == 1 ? "is" : "are")} not drawn: nothing {(lacking == 1 ? "it is" : "they are")} in has a total or a share.";
        var zero = visible.SelectMany(Of).Count(p => p.Value is { } v && v.ToDouble() == 0);
        if (zero > 0)
            yield return $"{(zero == 1 ? "1 part is" : $"{zero} parts are")} zero and {(zero == 1 ? "has" : "have")} nothing to draw.";
    }

    /// <summary>What the Notes say of the parts drawn that have no value to colour them by.</summary>
    public static IEnumerable<string> UncolouredNotes(IEnumerable<ChartSeries> visible) => visible.Where(s => s.ColourBy is not null).SelectMany(s =>
    {
        var missing = Of(s).Where((p, i) => s.ColourBy!.Values[i] is null && p.Value is { } v && v.ToDouble() != 0).Count();
        return missing == 0 ? Array.Empty<string>() : [$"{s.Name}: {(missing == 1 ? "1 part has" : $"{missing} parts have")} no {s.ColourBy!.Title}: outlined, and not coloured."];
    });

    /// <summary>A chart of Parts as the summary says it: its levels, what it comes to, each branch of the first level, and the largest part.</summary>
    public static List<string> Said(ChartAxis axis, PartDrawing drawing, IReadOnlyList<ChartSeries> all, IReadOnlySet<string> visible)
    {
        var tree = TreeOf(all);
        var whole = WholeOf(tree, all);
        var said = new List<string>
        {
            $"{drawing.Title} by {string.Join(", ", Levels(axis))}: {Counted(whole.Count, "part")}{(whole.Total is not { } total || whole.Undrawn is not null ? "" : $", {WriteWhole(all, total)} in all")}.",
        };
        if (whole.Undrawn is not null)
            return said;
        string? Share(Node n) => ShareOf(n.Size, n.Lacking, whole.Size, whole.Lacking);
        var shown = tree.Where(n => visible.Contains(n.Series.Id)).ToList();
        foreach (var n in shown)
            said.Add($"{n.Series.Name}: {Counted(n.Points.Count, "part")}, {(n.Total is not { } own ? $"{(n.Lacking == 1 ? "one" : n.Lacking)} without a value, so no total" : $"{n.Series.Write(own)}{(Share(n) is { } share ? $", {share}" : "")}")}.");
        static IEnumerable<Node> Leaves(Node n) => n.Point is null ? n.Children.SelectMany(Leaves) : n.Size > 0 ? [n] : [];
        var leaves = shown.SelectMany(Leaves).ToList();
        if (leaves.Count > 1)
        {
            var largest = leaves.MaxBy(n => n.Size)!;
            said.Add($"The largest part is {WritePath(largest.Path)}, {(largest.Total is { } own ? largest.Series.Write(own) : "without a value")}{(Share(largest) is { } share ? $", {share}" : "")}.");
        }
        return said;
    }
}
