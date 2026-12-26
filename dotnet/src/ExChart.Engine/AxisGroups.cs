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

    // The days under their times (ADR-0816), the months under their days or the years under their months (ADR-0946): each between `from` and `to` on a line as long
    // as the part of it that is shown. A name that does not fit under its line is left out, since a cut one names no day.
    public static EquatableList<PlacedGroup> PlaceSpans(AxisSpan span, double from, double to, Func<double, double> map, Sessions? sessions, double start, double length,
        Func<string, double> textWidth, double away, double gap) =>
        AxisSpans.Lines(span, from, to, map, sessions, start, length)
            .Select(s => new PlacedGroup(0, s.Name, textWidth(s.Name) + gap <= s.End - s.Start ? s.Name : null, s.Start, s.End, away)).ToEquatableList();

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
