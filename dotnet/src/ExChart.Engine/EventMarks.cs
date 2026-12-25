using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// What happened, named above the plots (ADR-0815): what may be an Event Mark, where each one's dot and name stand in their
/// strip, and what the Notes, the summary and the files say of them.
/// </summary>
internal static class EventMarks
{
    /// <summary>Why a chart of <paramref name="series"/> on <paramref name="axis"/> cannot draw <paramref name="mark"/>, or null.</summary>
    public static string? Refusal(EventMark mark, ChartAxis axis, IReadOnlyList<ChartSeries> series)
    {
        if (string.IsNullOrWhiteSpace(mark.Name))
            return "An Event Mark does not say what happened: name it (\"Rate cut\", \"Limit raised\").";
        if (axis.Down)
            return $"'{mark.Name}' stands on a chart whose positions run down, where no strip of what happened is drawn yet: run them across, or say it in a Note.";
        var at = $"'{mark.Name}' stands at {mark.At.ToString("R", CultureInfo.InvariantCulture)}";
        if (!double.IsFinite(mark.At))
            return $"{at}, which is no position.";
        if (axis.Values == AxisValues.Dates && !Moments.IsDate(mark.At))
            return $"{at}, which is no date: a date's position is its day number, from 0001-01-01 to 9999-12-31.";
        if (axis.Values == AxisValues.Labels && !(double.IsInteger(mark.At) && mark.At >= 0 && mark.At < axis.Labels.Count))
            return $"{at}, which is not one of the axis' {axis.Labels.Count} labels: a category's position is its index among them.";
        if (mark.Series is null)
            return null;
        if (series.FirstOrDefault(s => s.Id == mark.Series) is not { } of)
            return $"'{mark.Name}' stands on the series '{mark.Series}', which the chart does not have.";
        if (of.Kind == SeriesKind.Observation)
            return $"'{mark.Name}' stands on '{of.Name}', an Observation, whose points share positions: label the point by its own name, or leave the series out.";
        return of.Thinned.Count == 0 ? null
            : $"'{mark.Name}' stands on '{of.Name}', of which its Chart Source kept only some points: the one it is about may not be among them. Leave the series out.";
    }

    /// <summary>The radius of a dot of the strip, a marker's.</summary>
    private static double Radius(double lineHeight) => lineHeight / 5;

    /// <summary>The radius of the ring around the point a mark is about, clear of the point's own marker.</summary>
    public static double RingRadius(double lineHeight) => lineHeight / 3;

    /// <summary>How far the frame around the bar a mark is about stands from the bar.</summary>
    public const double FrameGap = 2;

    /// <summary>How wide an Event Mark's text is in the tooltip before it is wrapped: never past the half of the chart the tooltip opens over.</summary>
    public static double TextWidth(double lineHeight, double chartWidth) => Math.Max(lineHeight, Math.Min(lineHeight * 18, chartWidth / 2 - 2 * lineHeight));

    // The most lines of names a strip takes.
    private const int MostRows = 3;

    /// <summary>A dot of the strip before the strip has its place down the chart; its row is the line of text its name stands on, counted up from the dots' own.</summary>
    public sealed record LaidMark(double X, IReadOnlyList<ShownEvent> Events, string? Text, int Row, bool AtRight);

    /// <summary>A strip laid out across, its height known and its place not: its dots, how many lines of names it takes, and the Event Marks whose names are not written.</summary>
    public sealed record Laid(IReadOnlyList<LaidMark> Marks, int Rows, IReadOnlyList<int> Unnamed);

    /// <summary>The height of a strip of <paramref name="rows"/> lines.</summary>
    public static double StripHeight(int rows, double lineHeight) => rows == 0 ? 0 : rows * lineHeight + lineHeight / 4;

    private static string Grouped(int count) => count.ToString("N0", CultureInfo.InvariantCulture);

    // What a dot writes, the fuller first, each with how many of its events that names.
    private static IEnumerable<(string Text, int Named)> TextsOf(IReadOnlyList<string> names)
    {
        var distinct = names.Distinct().ToList();
        if (names.Count == 1)
            return [(names[0], 1)];
        if (distinct.Count == 1)
            return [($"{names[0]} ×{Grouped(names.Count)}", names.Count)];
        var some = ($"{names[0]} +{Grouped(names.Count - 1)}", 1);
        return names.Count <= 3 ? [(string.Join(", ", names), names.Count), some] : [some];
    }

    /// <summary>
    /// Lays the dots and names of <paramref name="shown"/> out over the plot's width, in at most a quarter of the chart's
    /// <paramref name="height"/>: each name beside its own dot, or on a line above, where it lies over no other name, no dot and no
    /// other name's line. Of the orders tried it keeps the one that leaves out the fewest, on the fewest lines.
    /// </summary>
    public static Laid Lay(IReadOnlyList<ShownEvent> shown, IReadOnlyList<EventMark> marks, double left, double width, double lineHeight, Func<string, double> textWidth, double height)
    {
        var groups = new List<List<ShownEvent>>();
        foreach (var s in shown)
            if (groups.Count > 0 && s.X - groups[^1][0].X < lineHeight / 2)
                groups[^1].Add(s);
            else
                groups.Add([s]);
        if (groups.Count == 0)
            return new([], 0, []);
        var most = Math.Min(MostRows, Math.Max(1, (int)Math.Floor(height / 4 / lineHeight)));
        // From the latest or from the earliest, and each on every line to one side of its dot before the other, or on both sides of a
        // line before the next. No one of them leaves out the fewest every time.
        Laid? best = null;
        foreach (var (latestFirst, sideFirst) in new[] { (true, true), (true, false), (false, true), (false, false) })
        {
            var laid = LayGroups(groups, marks, left, width, lineHeight, textWidth, most, latestFirst, sideFirst);
            if (best is null || laid.Unnamed.Count < best.Unnamed.Count || (laid.Unnamed.Count == best.Unnamed.Count && laid.Rows < best.Rows))
                best = laid;
        }
        return best!;
    }

    private static Laid LayGroups(List<List<ShownEvent>> groups, IReadOnlyList<EventMark> marks, double plotLeft, double plotWidth, double lineHeight, Func<string, double> textWidth,
        int most, bool latestFirst, bool sideFirst)
    {
        var r = Radius(lineHeight);
        // How far a name stands from its own dot or line, from another's, and from another name.
        var (gap, apart, between) = (lineHeight / 4, lineHeight * 0.4, lineHeight * 0.75);
        var (first, last) = (plotLeft - 0.01, plotLeft + plotWidth + 0.01);
        var at = groups.Select(g => g[0].X).ToList();
        var texts = Enumerable.Range(0, most).Select(_ => new List<(double Left, double Right)>()).ToList();
        // The lines up to the names placed above the dots, each with the line of text it ends on.
        var poles = new List<(double X, int Row)>();
        bool[] sides = latestFirst ? [true, false] : [false, true];
        var rows = Enumerable.Range(0, most).ToList();
        var spots = (sideFirst ? sides.SelectMany(side => rows.Select(row => (Row: row, AtRight: side))) : rows.SelectMany(row => sides.Select(side => (Row: row, AtRight: side)))).ToList();

        (int Row, bool AtRight)? Place(int i, double width)
        {
            var x = at[i];
            foreach (var (row, atRight) in spots)
            {
                var left = atRight ? x + r + gap : x - r - gap - width;
                var right = left + width;
                var clear = left >= first && right <= last
                    && texts[row].All(t => (t.Right + between <= left && t.Right + apart <= x - r) || (t.Left >= right + between && t.Left >= x + r + apart))
                    && (row == 0 ? Enumerable.Range(0, at.Count).All(j => j == i || at[j] + r + apart <= left || at[j] - r >= right + apart)
                        : poles.All(p => p.Row < row || p.X + apart <= left || p.X >= right + apart))
                    // Its own line up may cross no name on the way.
                    && texts.Take(row).Skip(1).All(line => line.All(t => t.Right + apart <= x || t.Left >= x + apart));
                if (!clear)
                    continue;
                texts[row].Add((left, right));
                if (row > 0)
                    poles.Add((x, row));
                return (row, atRight);
            }
            return null;
        }

        var laid = groups.Select(g => new LaidMark(g[0].X, g, null, 0, true)).ToList();
        var named = new int[groups.Count];
        foreach (var i in latestFirst ? Enumerable.Range(0, groups.Count).Reverse() : Enumerable.Range(0, groups.Count))
            foreach (var (text, count) in TextsOf(groups[i].Select(e => marks[e.Event].Name).ToList()))
                if (Place(i, textWidth(text)) is { } found)
                {
                    laid[i] = laid[i] with { Text = text, Row = found.Row, AtRight = found.AtRight };
                    named[i] = count;
                    break;
                }
        return new(laid, 1 + laid.Max(m => m.Row), groups.SelectMany((g, i) => g.Skip(named[i]).Select(e => e.Event)).ToList());
    }

    /// <summary>The strip in its place, its foot at <paramref name="foot"/>.</summary>
    public static EventStrip Place(Laid laid, IReadOnlyList<EventMark> marks, double left, double width, double foot, double lineHeight)
    {
        var away = Radius(lineHeight) + lineHeight / 4;
        var height = StripHeight(laid.Rows, lineHeight);
        double Line(int row) => foot - lineHeight / 8 - lineHeight / 2 - row * lineHeight;
        return new(new Box(left, foot - height, width, height), laid.Marks.Select(m => new PlacedEventMark(m.X, Line(0), m.Events.ToEquatableList(), ToneOf(m.Events.Select(e => marks[e.Event])),
            m.Text is null ? null : new ReferenceLabel(m.Text, m.AtRight ? m.X + away : m.X - away, Line(m.Row), m.AtRight ? LabelAnchor.Start : LabelAnchor.End),
            m.Text is null || m.Row == 0 ? null : Line(m.Row))).ToEquatableList());
    }

    /// <summary>The tone several Event Marks share, or null.</summary>
    private static ReferenceTone? ToneOf(IEnumerable<EventMark> marks)
    {
        var tones = marks.Select(m => m.Tone).Distinct().ToList();
        return tones.Count == 1 ? tones[0] : null;
    }

    /// <summary>
    /// A line to draw down from the strip: through every panel, or to the height a series holds there. One whose dot has no name is
    /// not drawn, so the lines are as few as the names.
    /// </summary>
    public sealed record Stem(double X, ReferenceTone? Tone, ChartSeries? Of, double At, double Height, bool Named);

    /// <summary>
    /// What a strip's dots draw: a line for the marks of a dot that are about no series, and a point for each the others are about. A
    /// mark whose series holds no value there is drawn as one about none, and is answered in <c>Afloat</c>.
    /// </summary>
    public static (List<Stem> Stems, List<int> Afloat) Asked(IReadOnlyList<LaidMark> dots, ChartDefinition definition,
        Func<double, double> placeOf, Func<ChartSeries, double, double?> heightOf)
    {
        var stems = new List<Stem>();
        var afloat = new List<int>();
        foreach (var dot in dots)
        {
            var through = new List<ShownEvent>();
            var points = new List<((string, double) Key, double X, List<EventMark> Own, ChartSeries Of, double At, double Height)>();
            foreach (var e in dot.Events)
            {
                var mark = definition.EventMarks[e.Event];
                var of = definition.Series.FirstOrDefault(s => s.Id == mark.Series);
                var at = placeOf(mark.At);
                if (of is null || heightOf(of, at) is not { } height)
                {
                    through.Add(e);
                    if (of is not null)
                        afloat.Add(e.Event);
                    continue;
                }
                // Two marks half a pixel apart end at one ring.
                var key = (of.Id, Math.Floor(e.X * 2));
                var known = points.FindIndex(p => p.Key == key);
                if (known < 0)
                    points.Add((key, e.X, [mark], of, at, height));
                else
                    points[known].Own.Add(mark);
            }
            var named = dot.Text is not null;
            if (through.Count > 0)
                stems.Add(new(through[0].X, ToneOf(through.Select(e => definition.EventMarks[e.Event])), null, 0, 0, named));
            stems.AddRange(points.Select(p => new Stem(p.X, ToneOf(p.Own), p.Of, p.At, p.Height, named)));
        }
        return (stems, afloat);
    }

    /// <summary>The height <paramref name="s"/> stands at where <paramref name="x"/> is, in its own values: a candle's high, a step's over its interval; null where it holds none.</summary>
    public static double? HeightAt(ChartSeries s, ChartAxis axis, IReadOnlyList<DrawnCandle> candles, double x)
    {
        if (s.Kind == SeriesKind.PriceRange)
            return candles.Where(c => c.From <= x && x <= c.To).Select(c => (double?)c.High).FirstOrDefault();
        // Its bars' points may be handed in any order (ADR-0750), and one of a walk with no bar holds none (ADR-0751).
        if (s.Kind == SeriesKind.Distribution)
            return Distributions.Of(s).Find(b => b.X == x)?.High;
        if (s.Kind == SeriesKind.Span)
            return Spans.Of(s).Find(b => b.X == x)?.Reach.High;
        if (s.Kind == SeriesKind.Amount)
            return s.Points.Where(p => p.X == x).Select(p => p.Y).FirstOrDefault()?.ToDouble();
        if (s.Kind == SeriesKind.Change)
            return Walks.Of(s).FirstOrDefault(step => step.X == x && step.Base is not null)?.Stands?.ToDouble();
        if (s.Sampler is { } f)
            return x < f.From || x > f.To ? null : f.ValueAt(x)?.ToDouble();
        if (s.Held is not null)
            return Held.ValueAt(s, x)?.ToDouble();
        var points = s.Points;
        // The first point at or after x.
        var i = 0;
        for (var high = points.Count; i < high;)
        {
            var mid = (i + high) / 2;
            if (points[mid].X < x) i = mid + 1;
            else high = mid;
        }
        var stepped = s.Kind is SeriesKind.RateOverInterval or SeriesKind.AmountPerPeriod;
        // A step that follows its point holds from the last point at or before x.
        if (stepped && s.Step == StepSide.Following && !(i < points.Count && points[i].X == x))
            i--;
        if (i < 0 || i >= points.Count || points[i].Y is not { } y)
            return null;
        var inside = stepped && (s.Step == StepSide.Preceding ? i > 0 : i < points.Count - 1);
        // A step's point at the data's edge has no interval, and stands at its own position alone.
        return inside ? SeriesDrawing.Height(s, axis, i) : points[i].X == x ? y.ToDouble() : null;
    }

    /// <summary>An Event Mark's position as it is read: as a place is, and a number with every digit it has.</summary>
    public static string Position(ChartAxis axis, double at) =>
        axis is { Values: AxisValues.Numbers, CheckedCode: { } code } ? TickWriting.Write(at, TickWriting.OfTick(at), code) : axis.WritePlace(at);

    /// <summary>What an Event Mark says of itself: its name and its position.</summary>
    private static string Say(EventMark mark, ChartAxis axis) => $"{mark.Name} at {Position(axis, mark.At)}";

    /// <summary>What the Notes say of a chart's Event Marks: those outside the range, those whose series holds no value there, and those with no room for their names.</summary>
    public static IEnumerable<string> Notes(IReadOnlyList<EventMark> marks, ChartAxis axis, IReadOnlyList<int> outside, IReadOnlyList<int> afloat, IReadOnlyList<int> unnamed)
    {
        // Up to three are named, and more are counted.
        string Some(IReadOnlyList<int> events) => events.Count <= 3 ? string.Join(", ", events.Select(i => Say(marks[i], axis))) : $"{Grouped(events.Count)} of {Grouped(marks.Count)}";
        if (outside.Count > 0)
            yield return $"Events outside the range drawn: {Some(outside)}.";
        if (afloat.Count > 0)
            yield return $"Events drawn on no point, their series holding no value there: {Some(afloat)}.";
        if (unnamed.Count > 0)
            yield return $"Events with no room for their names: {Some(unnamed)}.";
    }

    /// <summary>What the summary says of the Event Marks the chart shows, for a screen reader, up to ten one by one, or null where it shows none.</summary>
    public static string? Summary(ChartDefinition definition, EventStrip? strip)
    {
        var shown = strip is null ? [] : strip.Marks.SelectMany(m => m.Events).Select(e => definition.EventMarks[e.Event]).ToList();
        if (shown.Count == 0)
            return null;
        var said = shown.Take(10).Select(m =>
        {
            var on = m.Series is null ? null : definition.Series.FirstOrDefault(s => s.Id == m.Series);
            return $"{Say(m, definition.Axis)}{(on is null ? "" : $" on {on.Name}")}{(m.Text is null ? "" : $": {m.Text.Trim().TrimEnd('.')}")}";
        }).ToList();
        var more = shown.Count - said.Count;
        return $"{Grouped(shown.Count)} {(shown.Count == 1 ? "event" : "events")}: {string.Join("; ", said)}{(more == 0 ? "" : $"; and {Grouped(more)} more")}.";
    }

    /// <summary>An Event Mark as a field of a file writes it: its name, and its text after it.</summary>
    public static string Write(EventMark mark) => mark.Text is null ? mark.Name : $"{mark.Name}: {mark.Text}";
}
