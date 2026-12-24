namespace ExChart.Engine;

/// <summary>An axis group, laid out: its line, and its name beside it (ADR-0755).</summary>
/// <param name="Level">How many groups it stands in itself: 0 for an outermost one.</param>
/// <param name="Name">Its name.</param>
/// <param name="Label">Its name as written, cut with <c>…</c> where there is no room for all of it, or null where there is none.</param>
/// <param name="Start">Where its first position starts along the axis, in pixels.</param>
/// <param name="End">Where its last position ends.</param>
/// <param name="Away">How far its line stands from the plot's edge, in pixels: below it, or left of it where the positions run down.</param>
public sealed record PlacedGroup(int Level, string Name, string? Label, double Start, double End, double Away);

// Neighbouring positions whose groups have the same names down to `Level`; `First` and `Last` count the positions shown.
internal sealed record AxisGroup(int Level, string Name, int First, int Last);

// The groups the positions of a labels axis stand in, whose names are said once under them (ADR-0755).
internal static class AxisGroups
{
    // The groups of the positions shown, the outermost level first and each level in the axis' order.
    public static List<AxisGroup> Of(ChartAxis axis, IReadOnlyList<double> positions)
    {
        var stands = axis.Groups.Count == 0 ? [] : positions.Select(position => axis.Groups[(int)position]).ToList();
        var groups = new List<AxisGroup>();
        var levels = stands.Select(names => names.Count).DefaultIfEmpty(0).Max();
        for (var level = 0; level < levels; level++)
        {
            var first = 0;
            for (var i = 1; i <= stands.Count; i++)
            {
                var names = stands[first];
                if (i < stands.Count && names.Count > level && stands[i].Count > level
                    && names.Take(level + 1).SequenceEqual(stands[i].Take(level + 1), StringComparer.Ordinal))
                    continue;
                if (names.Count > level) groups.Add(new AxisGroup(level, names[level], first, i - 1));
                first = i;
            }
        }
        return groups;
    }

    // How many levels of groups there are.
    public static int Levels(List<AxisGroup> groups) => groups.Select(group => group.Level + 1).DefaultIfEmpty(0).Max();

    // The widest each of `widths` may be for all of them to come to `room`: the widest give way first, to one another's width.
    public static List<double> ShareRoom(List<double> widths, double room)
    {
        var left = room;
        var sharing = widths.Count;
        var cap = 0d;
        foreach (var width in widths.Order())
        {
            cap = Math.Max(0, left / sharing);
            if (width > cap) break;
            left -= width;
            sharing--;
            cap = width;
        }
        return widths.Select(width => Math.Min(width, cap)).ToList();
    }

    // The days under their times (ADR-0816): each day between `from` and `to` on a line as long as the part of it that is shown, from `map` or, where
    // dates are spaced evenly, over its `sessions`. A day's name that does not fit under its line is left out, since a cut one names no day.
    public static EquatableList<PlacedGroup> PlaceDays(double from, double to, Func<double, double> map, double[]? sessions, double start, double length,
        Func<string, double> textWidth, double away, double gap)
    {
        var days = new List<(double Day, double Start, double End)>();
        if (sessions is null)
        {
            var last = Moments.Of(to);
            // A range that ends at midnight ends with the day before it.
            for (var day = Moments.Of(from).Day; day < last.Day || (day == last.Day && (last.Ms > 0 || days.Count == 0)); day++)
                days.Add((day, Math.Max(start, map(day)), Math.Min(start + length, map(day + 1))));
        }
        else
        {
            var slot = length / Math.Max(1, sessions.Length);
            for (var i = 0; i < sessions.Length; i++)
            {
                var day = Moments.Of(sessions[i]).Day;
                var at = start + i * slot;
                if (days.Count > 0 && days[^1].Day == day) days[^1] = days[^1] with { End = at + slot };
                else days.Add((day, at, at + slot));
            }
        }
        return days.Select(d =>
        {
            var name = Moments.DayText(d.Day);
            return new PlacedGroup(0, name, textWidth(name) + gap <= d.End - d.Start ? name : null, d.Start, d.End, away);
        }).ToEquatableList();
    }

    // The groups where they stand on an axis whose first position starts at `start` and whose every position is `slot`
    // long; `room` says how far a group's line stands from the plot and how wide its name may be, or null for no room.
    public static EquatableList<PlacedGroup> Place(List<AxisGroup> groups, double start, double slot, Func<string, double> textWidth,
        Func<int, double, (double Away, double? Widest)> room) => groups.Select(group =>
        {
            var (away, widest) = room(group.Level, (group.Last + 1 - group.First) * slot);
            var written = widest is { } most ? TickLayout.Cut(group.Name, most, textWidth) : null;
            if (written is not null && textWidth(written) > widest) written = null;
            return new PlacedGroup(group.Level, group.Name, written, start + group.First * slot, start + (group.Last + 1) * slot, away);
        }).ToEquatableList();
}
