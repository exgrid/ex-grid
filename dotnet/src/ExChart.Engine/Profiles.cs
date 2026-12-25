using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// Rows read on several columns (ADR-0949): what such a chart refuses, the scale each column has, and where the scales, the lines and the plots of every two
/// columns stand.
/// </summary>
internal static class Profiles
{
    /// <summary>What a chart has beside its series, any of which Profiles refuse.</summary>
    public readonly record struct Beside(IReadOnlyList<ReferenceLine> ReferenceLines, IReadOnlyList<EventMark> EventMarks, IReadOnlyList<AxisBreak> AxisBreaks, RoundShape? Round, HeatMap? HeatMap);

    /// <summary>What a chart of Profiles is laid out from: the series its scales are of, those drawn, and the box the whole of it has, its names and its ticks included.</summary>
    public sealed record Room(ChartAxis Axis, ProfileDrawing Drawing, IReadOnlyList<ChartSeries> All, IReadOnlyList<ChartSeries> Visible, Box Box, ChartMetrics Metrics);

    /// <summary>Profiles laid out, with the plots a pointer is over, one over all the scales or one for every two columns, and what the Notes say of what did not fit.</summary>
    public sealed record Laid(PlacedProfiles Profiles, List<Box> Plots, List<string> Notes);

    // The most round steps a scale is given; fewer where their labels would touch.
    private const int MostSteps = 5;

    // The least a plot of the matrix is high and wide, in lines of text.
    private const double LeastPlot = 2.5;

    // The least two scales stand apart, in lines of text.
    private const double LeastApart = 2;

    public static IReadOnlyList<ChartProfile> Of(ChartSeries s) => s.Profiles ?? throw new InvalidOperationException($"'{s.Id}' has no rows.");

    /// <summary>Why a chart cannot draw its Profiles as asked, or null.</summary>
    public static string? Refusal(ProfileDrawing? drawing, ChartAxis axis, IReadOnlyList<ChartSeries> series, Beside beside)
    {
        if (series.FirstOrDefault(s => s.Kind == SeriesKind.Profile) is not { } first)
            return series.FirstOrDefault(s => s.Profiles is not null) is { } misplaced ? $"'{misplaced.Name}' has rows with a value for each column, but is not a Profile."
                : drawing is null || series.Count == 0 ? null : $"The chart says how its Profiles are drawn, and '{series[0].Name}' is none.";
        if (series.FirstOrDefault(s => s.Kind != SeriesKind.Profile) is { } other)
            return $"'{first.Name}' is a Profile, which stands on a scale for each column, and '{other.Name}' beside it has no such value.";
        return AxisRefusal(first.Name, axis) ?? BesideRefusal(first.Name, beside) ?? ColumnsRefusal(drawing, axis)
            ?? series.Select(s => RowsRefusal(s, first, axis, drawing)).FirstOrDefault(r => r is not null);
    }

    private static string? AxisRefusal(string name, ChartAxis axis)
    {
        if (axis.Values != AxisValues.Labels)
            return $"'{name}' is a Profile, whose columns are the names of a labels axis, and this chart's positions are {axis.Values.ToString().ToLowerInvariant()}.";
        if (axis.Down)
            return $"'{name}' is a Profile, whose scales stand side by side: the axis of its columns runs across.";
        if (axis.Labels.Count < 2)
            return $"'{name}' is a Profile on {(axis.Labels.Count == 0 ? "no column" : "one column")}: it takes two or more, whose values are read together.";
        var names = Names(axis);
        if (names.FindIndex(string.IsNullOrWhiteSpace) is >= 0 and var blank)
            return $"Column {blank + 1} of '{name}' has no name, and nothing else says what its scale is of.";
        if (Twice(names) is { } twice)
            return $"Two columns of '{name}' are named '{twice}', and nothing else tells their scales apart.";
        return axis.Groups.Count > 0 || axis.Grouped ? "The columns of a Profile stand in no groups: each has a scale of its own."
            : axis.Opens.Count > 0 ? "The columns of a Profile do not open: a click is on a row, which stands on every one."
            : axis.Navigator ? "A Navigator narrows an axis, and the columns of a Profile are read all together."
            : axis.Crosshair ? "A Crosshair is read against one axis up and one across, and a Profile has a scale for each column." : null;
    }

    private static string? BesideRefusal(string name, Beside beside) =>
        beside.Round is { } shape ? $"'{name}' is a Profile, which is drawn as lines or as a matrix and not as a {Round.Name(shape)}."
        : beside.HeatMap is not null ? $"'{name}' is a Profile, which is drawn as lines or as a matrix and not by colour."
        : beside.ReferenceLines is [var line, ..] ? $"'{line.Name}' stands at one value of one axis, and a Profile has a scale for each column."
        : beside.EventMarks is [var mark, ..] ? $"'{mark.Name}' happened somewhere along an axis, and the columns of a Profile are none."
        : beside.AxisBreaks.Count > 0 ? "An axis break leaves out a stretch of one axis, and a Profile has a scale for each column." : null;

    private static string? ColumnsRefusal(ProfileDrawing? drawing, ChartAxis axis)
    {
        if (drawing is null || drawing.Columns.Count == 0)
            return null;
        if (drawing.Columns.Count != axis.Labels.Count)
            return $"The chart has {Counted(axis.Labels.Count, "column")} and says how {drawing.Columns.Count} are drawn: say it for each, in the order of their names.";
        return drawing.Columns.Select((c, i) => ColumnRefusal(c, axis.LabelName(i))).FirstOrDefault(r => r is not null);
    }

    private static string? ColumnRefusal(ProfileColumn c, string column)
    {
        if (c.Names is { } names)
            return c.FormatCode is not null ? $"'{column}' holds names, which are written as they are: the format code \"{c.FormatCode}\" has nothing to write."
                : names.Count == 0 ? $"'{column}' is a column of names, and is given none."
                : Twice(names) is { } twice ? $"'{column}' names '{twice}' twice, and a value is one place among its names." : null;
        return c.FormatCode is null ? null : CodeRefusal(column, c.FormatCode);
    }

    /// <summary>Why a column's values cannot be written with a format code, or null.</summary>
    public static string? CodeRefusal(string column, string formatCode)
    {
        var (_, read, refusal) = ChartCodes.Read(formatCode);
        return refusal is not null ? $"The format code \"{formatCode}\" of '{column}' {refusal}."
            : read is { IsDate: true } ? $"The format code \"{formatCode}\" of '{column}' writes dates, and its values are numbers." : null;
    }

    private static string? RowsRefusal(ChartSeries s, ChartSeries first, ChartAxis axis, ProfileDrawing? drawing)
    {
        if (s.Profiles is not { } profiles)
            return $"'{s.Name}' is a Profile, handed in as its rows, each with a value for every column, not as points.";
        if (s.Panel != first.Panel)
            return $"Profiles are read in one panel, and '{s.Name}' is in another than '{first.Name}'.";
        if (s.Axis == AxisSide.Right)
            return $"'{s.Name}' is a Profile, which has a scale for each column and reads on no right axis.";
        if (s.Format is not null || s.FormatCode is not null || s.FormatScript is not null)
            return $"'{s.Name}' is a Profile, whose columns are each written their own way: say the format code on the column.";
        var taken = s.Stack is not null ? "stands in no Stack" : s.Held is not null || s.Interpolated || s.Segments.Count > 0 ? "has nothing between its columns to hold or to interpolate"
            : s.Interval is not null || s.XInterval is not null ? "has no Interval" : s.Sampler is not null ? "is rows and no function" : null;
        if (taken is not null)
            return $"'{s.Name}' is a Profile, which {taken}.";
        for (var i = 0; i < profiles.Count; i++)
        {
            var values = profiles[i].Values;
            var row = profiles[i].Name ?? $"row {i + 1}";
            if (values.Count != axis.Labels.Count)
                return $"'{s.Name}' has {Counted(values.Count, "value")} in {row} and {Counted(axis.Labels.Count, "column")}: a row has one for each, and null where it has none.";
            for (var c = 0; c < values.Count; c++)
            {
                if (values[c] is not { } v || drawing is null || drawing.Columns.Count == 0 || drawing.Columns[c].Names is not { } names)
                    continue;
                var at = v.ToDouble();
                if (!(at == Math.Floor(at) && at >= 0 && at < names.Count))
                    return $"'{s.Name}' has {v.ToInvariantString()} for '{axis.LabelName(c)}' in {row}, which holds one of {Counted(names.Count, "name")}: a value is a place among them, from 0.";
            }
        }
        return null;
    }

    private static List<string> Names(ChartAxis axis) => axis.Labels.Select((_, i) => axis.LabelName(i)).ToList();

    // The first name said a second time, or null.
    private static string? Twice(IReadOnlyList<string> names)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        return names.FirstOrDefault(n => !seen.Add(n));
    }

    private static string Counted(int count, string what) => $"{count} {what}{(count == 1 ? "" : "s")}";

    /// <summary>How a chart's Profiles are drawn, every column said; null for a chart that has none.</summary>
    public static ProfileDrawing? Whole(ProfileDrawing? drawing, ChartAxis axis, IReadOnlyList<ChartSeries> series) =>
        series.All(s => s.Kind != SeriesKind.Profile) ? null
        : (drawing ?? new ProfileDrawing()) is var own && own.Columns.Count > 0 ? own : own with { Columns = axis.Labels.Select(_ => new ProfileColumn()).ToArray() };

    /// <summary>A value of a column as the tooltip and the summary write it.</summary>
    public static string Write(ProfileColumn column, ChartValue value) =>
        column.Names is { } names ? names[(int)value.ToDouble()]
        : ChartCodes.Read(column.FormatCode).Read is { } code ? code.Format(value.Value, CultureInfo.InvariantCulture) : value.ToInvariantString();

    /// <summary>What a series is coloured by, with the values of every series coloured by the same column: one colour is then one value, whichever series a row is of.</summary>
    public static PointColour? WholeColour(ChartSeries s, IReadOnlyList<ChartSeries> all) =>
        s.ColourBy is { } c ? c with { Values = all.Where(o => o.ColourBy is { } own && own.Title == c.Title && own.Centre == c.Centre).SelectMany(o => o.ColourBy!.Values).ToArray() } : null;

    /// <summary>What the colours of every series run over that takes them from a column: one scale for all that read the same.</summary>
    public static EquatableList<ProfileColours> ColoursOf(IReadOnlyList<ChartSeries> all) => all.Where(s => s.ColourBy is not null).Select(s =>
    {
        var (from, to) = PointScales.Run(WholeColour(s, all)!);
        return new ProfileColours(s.Id, from, to);
    }).ToEquatableList();

    /// <summary>The band of the colour a row has (ADR-0320), and whether it has no value to colour it by; no band where the colour is the series' own.</summary>
    public static Func<int, (int? Band, bool Uncoloured)> BandsOf(IEnumerable<ProfileColours> colours, ChartSeries s)
    {
        if (s.ColourBy is not { } colour)
            return _ => (null, false);
        var own = colours.First(c => c.SeriesId == s.Id);
        return point => colour.Values[point] is { } value ? (PointScales.Band(colour, (own.From, own.To), value.ToDouble()), false) : (null, true);
    }

    /// <summary>The scale of each column, over the values of every series, hidden or not. <paramref name="room"/> says how many round steps a column's labels have room for.</summary>
    private static EquatableList<ProfileScale> ScalesOf(Room of, double room) => of.Drawing.Columns.Select((column, i) =>
    {
        var name = of.Axis.LabelName(i);
        ProfileScale Scale(double from, double to, IEnumerable<(double, string)> ticks) => column.Reversed ? new(name, to, from, ticks.ToEquatableList()) : new(name, from, to, ticks.ToEquatableList());
        // Half a place is kept at each end, as beside the first and the last of any axis' names.
        if (column.Names is { } names)
            return Scale(-0.5, names.Count - 0.5, names.Select((n, k) => ((double)k, n)));
        var values = of.All.SelectMany(Of).Select(p => p.Values[i]).OfType<ChartValue>().Select(v => v.ToDouble()).ToList();
        if (values.Count == 0)
            return Scale(0, 1, []);
        var (min, max, step) = StepsWithin(values.Min(), values.Max(), room);
        var digits = TickWriting.OfStep(step, min, max);
        return Scale(min, max, TickLayout.Steps(min, max, step).Select(v => (v, TickWriting.Write(v, digits, column.FormatCode))));
    }).ToEquatableList();

    // As many round steps as there is room for, or the fewest there are.
    private static (double Min, double Max, double Step) StepsWithin(double lo, double hi, double room)
    {
        for (var count = MostSteps; ; count--)
        {
            var n = TickLayout.Nice(lo, hi, count);
            if (count == 1 || (n.Max - n.Min) / n.Step <= room) return n;
        }
    }

    /// <summary>Lays Profiles out as they are asked for.</summary>
    public static Laid Place(Room room) => room.Drawing.As == ProfileShape.Matrix ? Matrix(room) : Lines(room);

    private static Laid Unplaced(Room room, EquatableList<ProfileScale> scales, Box plot, string note) =>
        new(new PlacedProfiles(room.Drawing.As, scales, EquatableList<PlacedScale>.Empty, EquatableList<ProfileTitle>.Empty, ColoursOf(room.All), EquatableList<PlacedProfile>.Empty,
            EquatableList<(int, int)>.Empty), [plot], [note]);

    // A name in at most `most` lines no wider than `width`, the last cut where there is more.
    private static List<string> TitleLines(string name, double width, int most, Func<string, double> textWidth)
    {
        var lines = WrappedText.Of(name, width, textWidth);
        return lines.Count <= most ? lines : [.. lines.Take(most - 1), TickLayout.Cut(string.Join(' ', lines.Skip(most - 1)), width, textWidth)];
    }

    // The ticks of a scale from `start` to `end`, before any label is left out, in the order they stand down or across the chart.
    private static List<(double Value, double At, string Label)> TicksAlong(ProfileScale scale, double start, double end) =>
        scale.Ticks.Select(t => (t.Value, start + scale.ShareOf(t.Value) * (end - start), t.Label)).OrderBy(t => t.Item2).ToList();

    private static Laid Lines(Room room)
    {
        var (axis, drawing, all, visible, box, metrics) = room;
        var lh = metrics.LineHeight;
        var textWidth = metrics.EffectiveTextWidth;
        var count = drawing.Columns.Count;
        // A name takes a column's share of the width, in two lines at most.
        var usual = box.Width / count - lh / 2;
        List<List<string>> LinesIn(double width) => Names(axis).ConvertAll(name => TitleLines(name, Math.Max(width, 1), 2, textWidth));
        var usually = LinesIn(usual);
        var top = box.Y + (usually.Max(l => l.Count) + 0.5) * lh;
        var height = Math.Max(1, box.Y + box.Height - lh / 2 - top);
        var foot = top + height;
        var scales = ScalesOf(room, height / (1.5 * lh));
        double Half(int i) => usually[i].Select(textWidth).DefaultIfEmpty(0).Max() / 2;
        var beside = scales[0].Ticks.Select(t => textWidth(t.Label)).DefaultIfEmpty(0).Max() + lh / 2;
        var left = Math.Max(beside, Half(0));
        var right = Math.Max(Half(count - 1), lh / 2);
        var apart = (box.Width - left - right) / (count - 1);
        if (apart < LeastApart * lh)
            return Unplaced(room, scales, new Box(box.X, top, box.Width, height), $"The {count} columns do not fit side by side; show fewer or make the chart wider.");
        var names = LinesIn(Math.Min(usual, apart - lh / 2));
        double X(int i) => box.X + left + i * apart;
        var notes = new List<string>();
        var placed = scales.Select((scale, column) =>
        {
            // From the scale's foot up, in the order they stand.
            var rising = TicksAlong(scale, foot, top).AsEnumerable().Reverse().ToList();
            var fitted = TickLayout.Fit(rising.Select((t, i) => ((double)i, t.Label)).ToList(), 0, i => -rising[(int)i].At, _ => lh, lh, 0);
            if (drawing.Columns[column].Names is not null && fitted.Labelled < rising.Count)
                notes.Add(Unnamed(scale.Name, rising.Count - fitted.Labelled, rising.Count));
            return new PlacedScale(column, false, X(column), foot, top, rising.Select((t, i) => (t.Value, t.At, fitted.Ticks[i].Label)).ToEquatableList());
        }).ToEquatableList();
        var colours = ColoursOf(all);
        var lines = visible.SelectMany(s => LinesOf(s, scales, placed, colours, metrics.DevicePixelRatio)).ToEquatableList();
        var titles = names.Select((own, i) => new ProfileTitle(own.ToEquatableList(), X(i), top - (own.Count - 0.5) * lh - lh / 2)).ToEquatableList();
        return new Laid(new PlacedProfiles(ProfileShape.Lines, scales, placed, titles, colours, lines, EquatableList<(int, int)>.Empty),
            [new Box(X(0) - lh / 2, top, apart * (count - 1) + lh, height)], notes);
    }

    private static string Unnamed(string column, int left, int all) => $"{left} of {all} names do not fit beside the scale of {column}; the tooltip says each.";

    // The lines of a series' rows. Those on the same device pixels at every scale are one, in the colour of the first; those of two bands stay apart, being two answers.
    private static List<PlacedProfile> LinesOf(ChartSeries s, EquatableList<ProfileScale> scales, EquatableList<PlacedScale> placed, EquatableList<ProfileColours> colours, double dpr)
    {
        var kept = new List<PlacedProfile>();
        var at = new Dictionary<string, int>(StringComparer.Ordinal);
        var bandOf = BandsOf(colours, s);
        var rows = Of(s);
        for (var point = 0; point < rows.Count; point++)
        {
            var values = rows[point].Values;
            if (values.All(v => v is null)) continue;
            var heights = values.Select((v, i) => v is { } own ? placed[i].Start + scales[i].ShareOf(own.ToDouble()) * (placed[i].End - placed[i].Start) : (double?)null).ToEquatableList();
            var (band, uncoloured) = bandOf(point);
            var place = $"{band}{uncoloured};{string.Join(',', heights.Select(y => y is { } own ? Math.Floor(own * dpr).ToString(CultureInfo.InvariantCulture) : ""))}";
            if (at.TryGetValue(place, out var i))
                kept[i] = kept[i] with { Count = kept[i].Count + 1 };
            else
            {
                at[place] = kept.Count;
                kept.Add(new PlacedProfile(s.Id, point, 1, band, uncoloured, heights));
            }
        }
        return kept;
    }

    private static Laid Matrix(Room room)
    {
        var (_, drawing, all, _, box, metrics) = room;
        var lh = metrics.LineHeight;
        var textWidth = metrics.EffectiveTextWidth;
        var count = drawing.Columns.Count;
        var gap = lh / 2;
        var under = 1.5 * lh;
        var high = (box.Height - under - gap * (count - 1)) / count;
        var scales = ScalesOf(room, Math.Min(4, high / (1.5 * lh)));
        var left = scales.SelectMany(s => s.Ticks).Select(t => textWidth(t.Label)).DefaultIfEmpty(0).Max() + lh / 2;
        var right = scales[count - 1].Ticks.Select(t => textWidth(t.Label)).DefaultIfEmpty(0).Max() / 2;
        var wide = (box.Width - left - right - gap * (count - 1)) / count;
        if (Math.Min(high, wide) < LeastPlot * lh)
            return Unplaced(room, scales, box, $"The plots of {count} columns do not fit; show fewer or make the chart larger.");
        double X(int column) => box.X + left + column * (wide + gap);
        double Y(int column) => box.Y + column * (high + gap);
        var pairs = Enumerable.Range(0, count).SelectMany(up => Enumerable.Range(0, count).Where(across => across != up).Select(across => (Across: across, Up: up))).ToEquatableList();
        // The labels of one side stand clear of one another whichever scale they are of.
        List<PlacedScale> Side(Func<int, (double Start, double End)> along, double stands, bool lies, Func<string, double> width, double between)
        {
            var ticks = scales.SelectMany((s, column) => TicksAlong(s, along(column).Start, along(column).End).Select(t => (Column: column, t.Value, t.At, t.Label))).ToList();
            var labels = TickLayout.Fit(ticks.Select((t, i) => ((double)i, t.Label)).ToList(), 0, i => ticks[(int)i].At, width, lh, between).Ticks;
            var written = ticks.Zip(labels, (t, l) => (t.Column, Tick: (t.Value, t.At, l.Label))).ToLookup(t => t.Column, t => t.Tick);
            return scales.Select((_, column) => new PlacedScale(column, lies, stands, along(column).Start, along(column).End, written[column].ToEquatableList())).ToList();
        }
        var standing = Side(i => (Y(i) + high, Y(i)), box.X + left, false, _ => lh, 0);
        var lying = Side(i => (X(i), X(i) + wide), box.Y + box.Height - under, true, textWidth, lh / 3);
        var notes = drawing.Columns.Select((c, i) => (c.Names, Name: scales[i].Name, Left: Math.Max(standing[i].Ticks.Count(t => t.Label is null), lying[i].Ticks.Count(t => t.Label is null))))
            .Where(c => c is { Names: not null, Left: > 0 }).Select(c => Unnamed(c.Name, c.Left, c.Names!.Count)).ToList();
        var titles = scales.Select((s, i) =>
        {
            var lines = TitleLines(s.Name, wide - lh / 2, Math.Max(1, (int)Math.Floor(high / lh)), textWidth);
            return new ProfileTitle(lines.ToEquatableList(), X(i) + wide / 2, Y(i) + high / 2 - (lines.Count - 1) * lh / 2);
        }).ToEquatableList();
        return new Laid(new PlacedProfiles(ProfileShape.Matrix, scales, standing.Concat(lying).ToEquatableList(), titles, ColoursOf(all), EquatableList<PlacedProfile>.Empty, pairs),
            pairs.Select(p => new Box(X(p.Across), Y(p.Up), wide, high)).ToList(), notes);
    }

    /// <summary>The marks of a series in a plot of a matrix: a dot for each row that has both values.</summary>
    public static IEnumerable<DrawnMarker> Dots(PlacedProfiles profiles, int panel, Box plot, ChartSeries s, double lineHeight)
    {
        var (across, up) = profiles.Pairs[panel];
        var bandOf = BandsOf(profiles.Colours, s);
        // A scatter's radius, or less where the plot is small.
        var radius = Math.Max(1.5, Math.Min(lineHeight / 5, Math.Min(plot.Width, plot.Height) / 30));
        return Of(s).Select((row, point) => (row.Values, point)).Where(r => r.Values[across] is not null && r.Values[up] is not null).Select(r =>
        {
            var (band, uncoloured) = bandOf(r.point);
            return new DrawnMarker(plot.X + profiles.Scales[across].ShareOf(r.Values[across]!.Value.ToDouble()) * plot.Width,
                plot.Y + (1 - profiles.Scales[up].ShareOf(r.Values[up]!.Value.ToDouble())) * plot.Height, !uncoloured) { Point = r.point, Radius = radius, Band = band };
        });
    }

    /// <summary>Where a line is first on a scale: the place the keys and a tap know it by.</summary>
    public static (double X, double Y) StartOf(PlacedProfiles profiles, PlacedProfile line)
    {
        var first = line.Heights.TakeWhile(y => y is null).Count();
        return (profiles.Placed[first].At, line.Heights[first]!.Value);
    }

    /// <summary>What the Notes say of the rows that lack a column, of the scales that are reversed, and of the rows with no value to colour them by.</summary>
    public static IEnumerable<string> Notes(PlacedProfiles profiles, ProfileDrawing drawing, IReadOnlyList<ChartSeries> visible)
    {
        var lines = profiles.As == ProfileShape.Lines;
        var rows = visible.SelectMany(Of).ToList();
        for (var i = 0; i < profiles.Scales.Count; i++)
        {
            var name = profiles.Scales[i].Name;
            var lacking = rows.Count(p => p.Values[i] is null);
            if (lacking > 0)
                yield return lacking == rows.Count ? $"No row has a value for {name}."
                    : $"{(lacking == 1 ? "1 row has" : $"{lacking} rows have")} no value for {name}: {(lines ? lacking == 1 ? "its line is broken there" : "their lines are broken there" : lacking == 1 ? "it has no dot in its plots" : "they have no dot in its plots")}.";
            if (drawing.Columns[i].Reversed)
                yield return $"The scale of {name} runs the other way: {drawing.Columns[i].Names?[0] ?? "its least"} is at the top{(lines ? "" : " and at the right")}.";
        }
        foreach (var s in visible)
        {
            if (s.ColourBy is not { } colour) continue;
            var missing = Of(s).Where((p, i) => colour.Values[i] is null && p.Values.Any(v => v is not null)).Count();
            if (missing > 0)
                yield return $"{s.Name}: {(missing == 1 ? "1 row has" : $"{missing} rows have")} no {colour.Title}, drawn {(lines ? "in grey" : missing == 1 ? "as an outline" : "as outlines")}.";
        }
    }

    /// <summary>The columns of a chart of Profiles and what each holds, as the summary says them.</summary>
    public static IEnumerable<string> Said(PlacedProfiles profiles, ProfileDrawing drawing, IReadOnlyList<ChartSeries> visible)
    {
        var rows = visible.SelectMany(Of).ToList();
        return profiles.Scales.Select((scale, i) =>
        {
            var held = rows.Select(p => p.Values[i]).OfType<ChartValue>().ToList();
            if (held.Count == 0) return $"{scale.Name} has no value.";
            var from = Write(drawing.Columns[i], held.MinBy(v => v.ToDouble()));
            var to = Write(drawing.Columns[i], held.MaxBy(v => v.ToDouble()));
            return $"{scale.Name} {(from == to ? from : $"{from} to {to}")}{(held.Count == rows.Count ? "" : $", {rows.Count - held.Count} without a value")}.";
        });
    }
}
