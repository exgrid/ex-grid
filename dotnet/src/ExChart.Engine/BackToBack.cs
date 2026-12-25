using System.Globalization;
using ExGrid.Data;

namespace ExChart.Engine;

/// <summary>
/// Bars that stand back to back (ADR-0955): the Amounts of a panel, some of them mirrored, so that their bars run the other way from zero while their
/// values stay as they are. Held to the Script Core's <c>back-to-back.ts</c> by the shared cases under tests/cases/chart/.
/// </summary>
internal static class BackToBack
{
    /// <summary>The series with what the others of their panels make of them: in a panel that has a mirrored Amount, every one stands back to back.</summary>
    public static IReadOnlyList<ChartSeries> Of(IReadOnlyList<ChartSeries> series)
    {
        var panels = series.Where(s => s.Mirrored).Select(s => s.Panel).ToHashSet(StringComparer.Ordinal);
        // One handed back from another definition says what that one made of it.
        return series.All(s => s.BackToBack == panels.Contains(s.Panel)) ? series : series.Select(s => s with { BackToBack = panels.Contains(s.Panel) }).ToEquatableList();
    }

    /// <summary>How far an Amount's value reaches from zero and which way, in the axis' own units; null for one that has no bar, a value below zero back to back.</summary>
    public static double? Reach(ChartSeries s, double value) => s.BackToBack && value < 0 ? null : s.Mirrored ? 0 - value : value; // never "-0"

    /// <summary>What an axis writes at a value: how long a bar is, on either side of zero, where its bars stand back to back.</summary>
    public static double Written(VerticalAxis axis, double value) => axis.BackToBack ? Math.Abs(value) : value;

    /// <summary>Why bars cannot stand back to back, or null.</summary>
    public static string? Refusal(IReadOnlyList<ChartSeries> series)
    {
        if (series.FirstOrDefault(s => s.Mirrored && s.Kind != SeriesKind.Amount) is { } wrong)
            return $"'{wrong.Name}' is mirrored, but is not an Amount: only bars run the other way from zero.";
        foreach (var s in series.Where(s => s.BackToBack))
        {
            var members = series.Where(o => o.Panel == s.Panel).ToList();
            if (s.Kind != SeriesKind.Amount)
                return $"'{s.Name}' is not an Amount, and stands with '{members.First(o => o.Mirrored).Name}', which is mirrored: only bars stand back to back. Put it in a panel of its own.";
            if (members.Find(o => o.Axis != s.Axis) is { } other)
            {
                var (left, right) = s.Axis == AxisSide.Left ? (s, other) : (other, s);
                return $"'{left.Name}' is on the left axis and '{right.Name}' on the right, and their bars stand back to back: both sides have one scale.";
            }
            if (s.Target is { } target)
                return $"'{s.Name}' is read against a target, {target.Name}, and stands back to back: a target is drawn on bars that all run one way.";
        }
        return null;
    }

    /// <summary>What a panel's Notes say of the values that have no bar because its bars stand back to back.</summary>
    public static IEnumerable<string> Notes(IEnumerable<ChartSeries> members, double from, double to)
    {
        foreach (var s in members.Where(s => s.BackToBack))
            if (s.Points.Count(p => p.Y is { } y && y.ToDouble() < 0 && p.X >= from && p.X <= to) is > 0 and var count)
                yield return $"{s.Name}: {(count == 1 ? "1 value below zero is" : $"{count.ToString("N0", CultureInfo.InvariantCulture)} values below zero are")} not drawn; {(count == 1 ? "it" : "they")} would lie on the other side.";
    }
}
