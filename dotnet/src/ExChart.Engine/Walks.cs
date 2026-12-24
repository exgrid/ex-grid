using System.Globalization;
using System.Runtime.CompilerServices;
using ExGrid.Data;

namespace ExChart.Engine;

/// <summary>The line that joins the end of a Change's bar to the start of the next, in pixels (ADR-0751).</summary>
/// <param name="From">Where it leaves the one, across.</param>
/// <param name="To">Where it meets the next, across.</param>
/// <param name="Y">Its height, where the walk stands between the two.</param>
public readonly record struct PlacedJoin(double From, double To, double Y);

/// <summary>One position of a walk (ADR-0751).</summary>
/// <param name="X">The position.</param>
/// <param name="Point">The index of the series' point.</param>
/// <param name="Part">What the point is.</param>
/// <param name="Value">The change, the total handed in, or the sum added up; null where there is none.</param>
/// <param name="Stands">Where the walk stands after it; null where a change before it has no value.</param>
/// <param name="Base">The height its bar starts at, or null where it has no bar.</param>
/// <param name="Otherwise">At a total, what the walk before it comes to, where that is another figure; null otherwise.</param>
/// <param name="Missing">The positions of the changes with no value since the last total.</param>
internal sealed record WalkStep(double X, int Point, WalkPart Part, ChartValue? Value, ChartValue? Stands, double? Base, ChartValue? Otherwise, IReadOnlyList<double> Missing);

/// <summary>
/// A Change series' walk (ADR-0751): where it stands after each of its positions, from the totals it was handed and the
/// changes between them, and what of that nobody can know. No pixel is read here; the scene places what this says. Held
/// to the Script Core's <c>walks.ts</c> by the shared cases under tests/cases/chart/.
/// </summary>
internal static class Walks
{
    // The step between 1 and the next double, as the Script Core's Number.EPSILON.
    private const double Ulp = 2.220446049250313E-16;

    private static readonly ConditionalWeakTable<ChartSeries, List<WalkStep>> Known = [];

    /// <summary>The walk of a Change series, in the order of its positions.</summary>
    public static IReadOnlyList<WalkStep> Of(ChartSeries s) => Known.GetValue(s, Walk);

    private static List<WalkStep> Walk(ChartSeries s)
    {
        var steps = new List<WalkStep>(s.Points.Count);
        var sum = new ExactTotal();
        // How far apart two figures of this run may be and still be one: what the doubles added lose.
        var (added, greatest) = (0, 0d);
        IReadOnlyList<double> missing = [];
        foreach (var (p, i) in s.Points.Select((p, i) => (p, i)).OrderBy(e => e.p.X))
        {
            ChartValue? before = missing.Count > 0 ? null : sum.Value;
            void Step(ChartValue? value, ChartValue? stands, double? from, ChartValue? otherwise) =>
                steps.Add(new WalkStep(p.X, i, p.Part, value, stands, from, otherwise, missing));
            if (p.Part == WalkPart.Sum)
            {
                Step(before, before, before is null ? null : 0, null);
                continue;
            }
            if (p.Part == WalkPart.Total)
            {
                if (p.Y is not { } total)
                {
                    Step(null, before, null, null);
                    continue;
                }
                var y = total.ToDouble();
                var apart = before is { } come && added > 0
                    && Math.Abs(come.ToDouble() - y) > (added + 1) * Ulp * Math.Max(greatest, Math.Abs(y));
                missing = [];
                Step(total, total, 0, apart ? before : null);
                sum = new ExactTotal();
                sum.Add(total);
                (added, greatest) = (0, Math.Abs(y));
                continue;
            }
            if (p.Y is not { } change)
            {
                missing = [.. missing, p.X];
                Step(null, null, null, null);
                continue;
            }
            sum.Add(change);
            added++;
            ChartValue? stands = missing.Count > 0 ? null : sum.Value;
            greatest = Math.Max(greatest, Math.Max(Math.Abs(change.ToDouble()), Math.Abs(sum.Value.ToDouble())));
            Step(change, stands, before?.ToDouble(), null);
        }
        return steps;
    }

    /// <summary>The bars of a walk: a change from where it stood before to where it stands after, a total from zero.</summary>
    public static IReadOnlyList<DrawnBar> Bars(ChartSeries s) => Of(s)
        .Where(step => step.Base is not null && step.Stands is not null)
        .Select(step =>
        {
            var (from, end) = (step.Base!.Value, step.Stands!.Value.ToDouble());
            var role = step.Part != WalkPart.Change ? BarRole.Total : end > from ? BarRole.Rise : end < from ? BarRole.Fall : BarRole.Unchanged;
            return new DrawnBar(step.X, from, end, step.Point, role);
        }).ToList();

    /// <summary>Why a Change cannot be drawn as a walk, or null when it can.</summary>
    public static string? Refusal(ChartSeries s, ChartAxis axis)
    {
        if (s.Kind != SeriesKind.Change)
        {
            var marked = s.Points.Where(p => p.Part != WalkPart.Change).Take(1).ToList();
            return marked is [var part]
                ? $"'{s.Name}' marks {axis.Write(part.X)} as a {(part.Part == WalkPart.Total ? "total" : "sum")}, which is a part of a walk: only a Change has one."
                : null;
        }
        if (s.Segments.Count > 0 || s.Interpolated)
            return $"'{s.Name}' is a Change, which is drawn as bars: it is not interpolated and has no segments.";
        if (s.Keys is { } keys && (keys.Marker ?? keys.LineStyle) is not null)
        {
            var (key, chosen) = keys.Marker is null ? ("line-style", "line") : ("marker", "marker");
            return $"'{s.Name}' is a Change, whose bars rise and fall by their fill: a {key} key has no {chosen} to choose.";
        }
        var seen = new HashSet<double>();
        foreach (var p in s.Points)
        {
            if (!double.IsFinite(p.X))
                return $"'{s.Name}' has a change at {p.X.ToString(CultureInfo.InvariantCulture)}, which is no position.";
            if (!seen.Add(p.X))
                return $"'{s.Name}' has two values at {axis.Write(p.X)}: a walk takes one step at a position.";
            if (p.Part == WalkPart.Sum && p.Y is not null)
                return $"'{s.Name}' has a value at {axis.Write(p.X)}, which the chart is asked to add up: hand it in as a total, or with no value.";
        }
        // Past a double's range the walk's figures would not be numbers, whichever way they are added.
        return double.IsFinite(s.Points.Sum(p => p.Y is { } y ? Math.Abs(y.ToDouble()) : 0)) ? null
            : $"'{s.Name}' adds up to more than a number holds.";
    }

    /// <summary>
    /// What a walk must say of itself between two positions: a total the changes do not come to, and where a change
    /// without a value leaves it unknown.
    /// </summary>
    public static IEnumerable<string> Notes(ChartSeries s, ChartAxis axis, double from, double to)
    {
        var walk = Of(s);
        for (var i = 0; i < walk.Count; i++)
        {
            var step = walk[i];
            if (step is { Otherwise: { } otherwise, Value: { } total } && step.X >= from && step.X <= to)
                yield return $"{s.Name}: the changes bring it to {s.Write(otherwise)} at {axis.Write(step.X)}, and its total there is {s.Write(total)}.";
            // Said once a run, at its last missing change.
            var next = walk.Skip(i + 1).FirstOrDefault(n => (n.Part == WalkPart.Total && n.Value is not null) || (n.Part == WalkPart.Change && n.Value is null));
            if (step.Part != WalkPart.Change || step.Value is not null || next?.Part == WalkPart.Change)
                continue;
            if (step.Missing[0] <= to && (next is null || next.X >= from))
                yield return $"{s.Name}: {Lacking(axis, step.Missing)}, so where it stands is not known {(next is null ? "after that" : $"until {axis.Write(next.X)}")}.";
        }
    }

    /// <summary>The changes with no value, as a sentence says them.</summary>
    public static string Lacking(ChartAxis axis, IReadOnlyList<double> missing) =>
        missing.Count == 1 ? $"no value at {axis.Write(missing[0])}" : $"no value at {missing.Count} positions";
}
