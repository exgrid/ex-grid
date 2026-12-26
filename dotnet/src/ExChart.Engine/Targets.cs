using System.Globalization;

namespace ExChart.Engine;

/// <summary>What an Amount is read against at one position (ADR-0909).</summary>
/// <param name="X">The position, one the series has a point at.</param>
/// <param name="Value">The target there, or null where there is none.</param>
public sealed record TargetValue(double X, ChartValue? Value);

/// <summary>What the bars of an Amount are read against (ADR-0909), such as each desk's limit: a line across each bar.</summary>
/// <param name="Name">What its values are, such as "Limit" or "Budget", which the Notes and the tooltip say.</param>
/// <param name="Values">Its value at each position, one a position, in any order.</param>
public sealed record SeriesTarget(string Name, IReadOnlyList<TargetValue> Values);

/// <summary>The line across an Amount's bar at its target, in pixels (ADR-0909).</summary>
/// <param name="X">Its centre across, its bar's.</param>
/// <param name="HalfWidth">Half its length, more than half its bar's width.</param>
/// <param name="Y">The target's height.</param>
/// <param name="Position">The position it stands at.</param>
public sealed record PlacedTarget(double X, double HalfWidth, double Y, double Position);

/// <summary>What an Amount's bars are read against (ADR-0909): what a target may hold, what the Notes say of it, and how much of it a value is.</summary>
internal static class Targets
{
    /// <summary>How much of its place a bar with a target takes: the target's line runs across all of it.</summary>
    public const double MeasureShare = 0.6;

    /// <summary>Why a series cannot be read against its target, or null where it can, or has none.</summary>
    public static string? Refusal(ChartSeries s, ChartAxis axis)
    {
        if (s.Target is not { } target) return null;
        if (string.IsNullOrWhiteSpace(target.Name))
            return $"'{s.Name}' has a target with no name: say what its values are, such as Limit or Budget.";
        if (s.Kind != SeriesKind.Amount)
            return $"'{s.Name}' has a target, {target.Name}, which belongs to an Amount: a bar is read against it.";
        if (s.Stack is { } stack)
            return $"'{s.Name}' has a target, {target.Name}, and stands in the stack '{stack}', where a bar ends where the others put it: a target belongs to an Amount that stands alone.";
        if (axis.BinWidth is not null)
            return $"'{s.Name}' has a target, {target.Name}, and stands in bins, whose bars are counts: a target belongs to an Amount of a position.";
        var xs = s.Points.Select(p => p.X).ToHashSet();
        var seen = new HashSet<double>();
        foreach (var (x, _) in target.Values)
        {
            if (!xs.Contains(x))
                return $"'{s.Name}' has a {target.Name} at {axis.Write(x)}, where it has no point: give it one, whose value may be missing.";
            if (!seen.Add(x))
                return $"'{s.Name}' has two values of {target.Name} at {axis.Write(x)}.";
        }
        return null;
    }

    /// <summary>What the lines across the bars of a panel are, once for all the series whose targets have one name, and how many bars have none; or, where
    /// there is no room to draw them, that they are not.</summary>
    public static IEnumerable<string> Notes(IEnumerable<ChartSeries> members, double from, double to, bool fits, bool down)
    {
        var held = new List<(string Name, List<string> Of, int Lacking)>();
        foreach (var s in members)
        {
            var inRange = s.Points.Where(p => p.X >= from && p.X <= to).ToList();
            if (s.Target is not { } target || inRange.Count == 0) continue;
            var against = target.Values.Where(t => t.Value is not null).Select(t => t.X).ToHashSet();
            var lacking = inRange.Count(p => p.Y is not null && !against.Contains(p.X));
            var same = held.FindIndex(h => h.Name == target.Name);
            if (same < 0)
                held.Add((target.Name, [s.Name], lacking));
            else
            {
                held[same].Of.Add(s.Name);
                held[same] = held[same] with { Lacking = held[same].Lacking + lacking };
            }
        }
        return held.Select(h => $"{Distributions.Listed(h.Of)}: " + (fits
            ? $"the line across a bar is its {h.Name}{(h.Lacking == 0 ? "" : h.Lacking == 1 ? "; 1 bar has none" : $"; {h.Lacking.ToString(CultureInfo.InvariantCulture)} bars have none")}."
            : $"the bars are too narrow to draw {h.Name} across; narrow the range or {(down ? "make the chart taller" : "widen the chart")}."));
    }

    /// <summary>What the tooltip says beside <paramref name="value"/>, the value of a series at <paramref name="x"/>: how much of the target it is where both
    /// are above zero, and the target.</summary>
    public static string? Against(ChartSeries s, double x, ChartValue? value)
    {
        if (s.Target is not { } target) return null;
        if (target.Values.FirstOrDefault(t => t.X == x)?.Value is not { } at) return $"no {target.Name}";
        var said = $"{target.Name} {s.Write(at)}";
        return value is { } own && own.ToDouble() > 0 && at.ToDouble() > 0 ? $"{Reached(own.ToDouble() / at.ToDouble())} of {said}" : said;
    }

    /// <summary>A share that may pass the whole, never written as the whole where it is not.</summary>
    internal static string Reached(double share) => share is > 1 and < 1.0005 ? ">100%" : Shares.Write(share);
}
