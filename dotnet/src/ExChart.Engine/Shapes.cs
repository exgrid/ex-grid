namespace ExChart.Engine;

/// <summary>One place of a <see cref="DrawnBox"/>'s outline in the axis' units (ADR-0947).</summary>
/// <param name="Value">The height.</param>
/// <param name="Density">How densely the values lie there.</param>
public readonly record struct DrawnOutlinePlace(double Value, double Density);

/// <summary>One value of a <see cref="Distribution"/>'s box in pixels (ADR-0947).</summary>
/// <param name="X">Its centre across.</param>
/// <param name="Y">Its height.</param>
/// <param name="Beyond">Whether it lies beyond the whiskers.</param>
public readonly record struct PlacedDot(double X, double Y, bool Beyond);

/// <summary>
/// What is drawn about a Distribution's boxes (ADR-0947): the outline of how densely the values of each lie, and the values themselves. The Script Core lays them out
/// the same way, step for step (tests/cases/chart/outlines.json).
/// </summary>
internal static class Shapes
{
    /// <summary>The widest a box with an outline or its values is, in lines of text.</summary>
    public const double Widest = 12;

    /// <summary>The part of a place left beside each group of boxes with an outline or their values.</summary>
    public const double BesideGroups = 0.25;

    /// <summary>The narrowest half of a box there is room about for its outline and its dots, in pixels.</summary>
    public const double Narrowest = 6;

    /// <summary>Whether a series draws more than its boxes: an outline, or its values.</summary>
    public static bool Shaped(ChartSeries s) => s.Distribution is { } held && held.Boxes.Any(b => b.Outline.Count > 0 || b.Values.Count > 0);

    /// <summary>The room of an outline or of the dots about a box's middle: where it begins, how far it goes, and whether it goes one way or both.</summary>
    internal sealed record Lane(double From, double Room, int Sides);

    /// <summary>
    /// Where a series' boxes, their outlines and their dots stand about the middle of a place. An outline alone goes to both sides of a narrow box, and dots alone over
    /// one as wide as ever; both share the place, the outline before the box and the dots after it, or where the boxes lie above and below.
    /// </summary>
    public static (double Body, Lane? Outline, Lane? Dots) LanesAbout(ChartSeries s, double halfWidth, double lineHeight)
    {
        var boxes = s.Distribution is { } held && halfWidth >= Narrowest ? held.Boxes : [];
        var (outlined, dotted) = (boxes.Any(b => b.Outline.Count > 0), boxes.Any(b => b.Values.Count > 0));
        if (!outlined) return (halfWidth, null, dotted ? new Lane(0, halfWidth, 0) : null);
        var body = Math.Max(1.5, Math.Min(halfWidth / 6, lineHeight / 3));
        var beside = body + 2;
        return dotted ? (body, new Lane(-beside, halfWidth - beside, -1), new Lane(beside, halfWidth - beside, 1)) : (body, new Lane(0, halfWidth, 0), null);
    }

    /// <summary>The densest place of all the outlines of a vertical axis that share their widths.</summary>
    public static double DensestShared(IEnumerable<ChartSeries> members, AxisSide side) =>
        members.Where(s => s.Axis == side && s.Distribution?.Widths == OutlineWidths.Shared).SelectMany(Distributions.Of).SelectMany(b => b.Outline).Select(o => o.Density)
            .DefaultIfEmpty(0).Max();

    /// <summary>The corners of an outline about <paramref name="x"/>, cut at <paramref name="lo"/> and <paramref name="hi"/>: up its one side and down the other, or down the line it stands on.</summary>
    public static EquatableList<DrawnPoint> About(EquatableList<DrawnOutlinePlace> whole, double lo, double hi, double x, Lane lane, double densest, Func<double, double> y)
    {
        if (whole.Count == 0) return EquatableList<DrawnPoint>.Empty;
        var outline = Cut(whole, lo, hi);
        if (outline.Count == 0) return EquatableList<DrawnPoint>.Empty;
        var sign = lane.Sides < 0 ? -1 : 1;
        var corners = outline.ConvertAll(o => new DrawnPoint(x + lane.From + sign * lane.Room * o.Density / densest, y(o.Value)));
        var back = lane.Sides == 0 ? outline.ConvertAll(o => new DrawnPoint(x + lane.From - lane.Room * o.Density / densest, y(o.Value)))
            : [new DrawnPoint(x + lane.From, y(outline[0].Value)), new DrawnPoint(x + lane.From, y(outline[^1].Value))];
        back.Reverse();
        return corners.Concat(back).ToEquatableList();
    }

    // An outline cut where its axis was narrowed, straight between two places.
    private static List<DrawnOutlinePlace> Cut(EquatableList<DrawnOutlinePlace> outline, double lo, double hi)
    {
        IEnumerable<DrawnOutlinePlace> At(double value)
        {
            var i = 0;
            while (i < outline.Count && outline[i].Value <= value) i++;
            if (i == 0 || i == outline.Count) yield break;
            var (a, b) = (outline[i - 1], outline[i]);
            yield return new(value, a.Density + (b.Density - a.Density) * (value - a.Value) / (b.Value - a.Value));
        }
        var (first, last) = (outline[0], outline[^1]);
        IEnumerable<DrawnOutlinePlace> begins = first.Value > lo ? [] : first.Value == lo ? [first] : At(lo);
        IEnumerable<DrawnOutlinePlace> ends = last.Value < hi ? [] : last.Value == hi ? [last] : At(hi);
        return [.. begins, .. outline.Where(o => o.Value > lo && o.Value < hi), .. ends];
    }

    /// <summary>The radius of the dot a value of a box is.</summary>
    public static double DotRadius(double lineHeight) => lineHeight / 9;

    /// <summary>
    /// The values of a box as dots, each at its own height and in the nearest lane to the middle where it touches none. Where they need more lanes than there is room
    /// for, the lanes stand closer, all of them alike, so that the swarm keeps its form. Those on one device pixel are one dot.
    /// </summary>
    public static (EquatableList<PlacedDot> Dots, bool Crowded) Swarm(IReadOnlyList<(double Y, bool Beyond)> values, double x, Lane lane, double lineHeight, double dpr)
    {
        if (values.Count == 0) return (EquatableList<PlacedDot>.Empty, false);
        var r = DotRadius(lineHeight);
        var apart = 2 * r + 0.5;
        var lanes = LanesOf(values.Select(v => v.Y).ToArray(), apart);
        var both = lane.Sides == 0;
        // How many lanes from the first one a lane is: to one side, or 1, -1, 2, -2 to both.
        int Away(int own) => !both ? own : own % 2 == 1 ? (own + 1) / 2 : -own / 2;
        var most = lanes.Max(own => Math.Abs(Away(own)));
        var free = Math.Max(0, lane.Room - (both ? r : 2 * r));
        var pitch = most * apart <= free ? apart : free / most;
        var pixels = new HashSet<(double, double, bool)>();
        return (values.Select((v, i) => new PlacedDot(x + lane.From + (both ? 0 : r) + pitch * Away(lanes[i]), v.Y, v.Beyond))
            .Where(dot => pixels.Add((Math.Floor(dot.X * dpr), Math.Floor(dot.Y * dpr), dot.Beyond))).ToEquatableList(), pitch < apart);
    }

    /// <summary>The lane each of some heights takes, from 0: two in one lane are at least <paramref name="apart"/> from each other. The heights go all one way.</summary>
    public static int[] LanesOf(IReadOnlyList<double> heights, double apart)
    {
        var lanes = new int[heights.Count];
        // The lanes free again, the lowest first, and the first of those before this one that may still be too near.
        var free = new PriorityQueue<int, int>();
        var (near, used) = (0, 0);
        for (var i = 0; i < heights.Count; i++)
        {
            for (; near < i && Math.Abs(heights[i] - heights[near]) >= apart; near++) free.Enqueue(lanes[near], lanes[near]);
            lanes[i] = free.Count > 0 ? free.Dequeue() : used;
            used = Math.Max(used, lanes[i] + 1);
        }
        return lanes;
    }
}
