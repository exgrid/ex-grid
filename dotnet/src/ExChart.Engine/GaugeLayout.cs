namespace ExChart.Engine;

/// <summary>
/// Where the dials of a gauge stand (ADR-0959): a dial for each name, or a ring of one, all of one size and on one scale, with the arc, the needle and the texts of each.
/// </summary>
internal static class GaugeLayout
{
    // How far below its middle a dial's arc ends, of its radius.
    private const double Foot = 0.7071067811865476;

    // A dial's hole, of its radius, and what the innermost ring goes round.
    private const double DialHole = 0.78;
    private const double RingsHole = 0.25;

    // The least of what the innermost ring goes round, of the rings' radius: as near the middle as they come to be wide enough for their names.
    private const double LeastRingsHole = 0.12;

    // How far apart in lines of text two names of rings stand at the least.
    private const double NamesApart = 0.95;

    // The most lines a dial's name is broken in, between its words.
    private const int MostNameLines = 2;

    // How much of the way from a ring to the next the ring takes.
    private const double RingShare = 0.7;

    // The least radius of a dial in lines of text, and the least a ring is thick with what parts it from the next, in CSS pixels.
    private const double LeastRadius = 2;
    private const double LeastPitch = 4;

    // How much of a dial's size the numbers around it may cost it.
    private const double BareShare = 0.75;

    // What a band beside the scale takes in lines of text, with what parts it from the arc in CSS pixels.
    private const double BandLines = 0.3;
    private const double BandGap = 2;

    // The largest a dial's value is written, in lines of the chart's text and of its hole's radius, and the steps it is made smaller by.
    private const double Largest = 4;
    private const double LargestShare = 0.55;
    private const double Smaller = 0.25;

    // How far a needle's foot lies within its arc's hole, of the arc's radius.
    private const double NeedleFoot = 0.14;

    // The least of an arc drawn for a value that is not zero, in CSS pixels.
    private const double LeastArc = 1;

    /// <summary>What a gauge is laid out from: its series, null where it is hidden, and the box all of it has.</summary>
    public sealed record Room(ChartAxis Axis, GaugeDrawing Drawing, ChartSeries? Series, IReadOnlyList<ReferenceLine> Lines, Box Box, ChartMetrics Metrics);

    private sealed record Laying(ChartSeries Series, ChartAxis Axis, IReadOnlyList<Gauges.Reading> Readings, BareScales.Scale Scale, Box Box, double LineHeight, Func<string, double> TextWidth,
        Func<double, double> TurnOf, double Beside);

    private readonly record struct Laid(IEnumerable<PlacedDial> Dials, IEnumerable<PlacedGaugeReading> Readings, IEnumerable<double> Ticks, IEnumerable<string> Notes);

    /// <summary>Lays a gauge out as it is asked for, with what the Notes say of it.</summary>
    public static (PlacedGauge Gauge, List<string> Notes) Place(Room room)
    {
        var (axis, drawing, series, lines, box, metrics) = room;
        // Three quarters of a turn, open at the foot, or on rings before the top, where their names stand.
        var (begins, ends) = drawing.As == GaugeShape.Dials ? (-0.375, 0.375) : (0, 0.75);
        if (series is not { } s || axis.Labels.Count == 0)
            return (new PlacedGauge(drawing.As, begins, ends, null, null, EquatableList<double>.Empty, EquatableList<PlacedGaugeLine>.Empty, EquatableList<PlacedDial>.Empty,
                EquatableList<PlacedGaugeReading>.Empty), []);
        var readings = Gauges.Read(axis, s);
        var scale = Gauges.ScaleOf(axis, s, drawing, readings, lines);
        double TurnOf(double value) => begins + (value - scale.From) / (scale.To - scale.From) * (ends - begins);
        var placed = scale.Lines.Select(l => new PlacedGaugeLine(l.Says, l.Of.Tone, l.Of.At is null, TurnOf(l.From), TurnOf(l.To))).ToEquatableList();
        var beside = placed.Any(l => l.Band) ? BandGap + BandLines * metrics.LineHeight : 0;
        var laying = new Laying(s, axis, readings, scale, box, metrics.LineHeight, metrics.EffectiveTextWidth, TurnOf, beside);
        var laid = drawing.As == GaugeShape.Rings ? Rings(laying) : Dials(laying);
        return (new PlacedGauge(drawing.As, begins, ends, scale is { From: < 0, To: > 0 } ? TurnOf(0) : null, s.Target is null ? null : TurnOf(1), laid.Ticks.ToEquatableList(), placed,
            laid.Dials.ToEquatableList(), laid.Readings.ToEquatableList()), [.. Gauges.Notes(axis, s, drawing, readings), .. scale.Notes, .. laid.Notes]);
    }

    private static StageCorner On(StageCorner middle, double radius, double turn) => new(middle.X + radius * Math.Sin(2 * Math.PI * turn), middle.Y - radius * Math.Cos(2 * Math.PI * turn));

    // The numbers of the scale, each beside the place it says on a circle.
    private static List<GaugeText> Around(Laying laying, IEnumerable<BareScales.Tick> ticks, StageCorner middle, double radius)
    {
        var lh = laying.LineHeight;
        return ticks.Select(tick =>
        {
            var (across, down) = On(default, 1, laying.TurnOf(tick.Value));
            var anchor = Math.Abs(across) < 0.2 ? LabelAnchor.Middle : across > 0 ? LabelAnchor.Start : LabelAnchor.End;
            return new GaugeText(tick.Text, middle.X + across * (radius + laying.Beside + lh * 0.3), middle.Y + down * (radius + laying.Beside + lh * 0.6), anchor, GaugeSays.Scale, 1);
        }).ToList();
    }

    // Whether no two texts, each beside the one before, touch.
    private static bool AreApart(Laying laying, List<GaugeText> texts)
    {
        var (lh, textWidth) = (laying.LineHeight, laying.TextWidth);
        double LeftOf(GaugeText t) => t.X - (t.Anchor == LabelAnchor.Start ? 0 : textWidth(t.Text) / (t.Anchor == LabelAnchor.End ? 1 : 2));
        return texts.Zip(texts.Skip(1)).All(pair =>
        {
            var (before, own) = pair;
            var gap = Math.Max(LeftOf(own), LeftOf(before)) - Math.Min(LeftOf(own) + textWidth(own.Text), LeftOf(before) + textWidth(before.Text));
            return Math.Abs(own.Y - before.Y) >= lh || gap >= lh / 2;
        });
    }

    private static GaugeRim? BandsOf(Laying laying, double radius) => laying.Beside == 0 ? null : new GaugeRim(radius + BandGap + BandLines * laying.LineHeight, radius + BandGap);

    // What is read at a name, its arc or its needle on `rim`.
    private static PlacedGaugeReading Placed(Laying laying, Gauges.Reading reading, int dial, GaugeRim rim, StageCorner centre, IEnumerable<GaugeText> texts)
    {
        var s = laying.Series;
        var isPlace = s.Kind == SeriesKind.Level;
        var mid = (rim.Radius + rim.Hole) / 2;
        double? to = reading.At is { } at ? laying.TurnOf(at) : null;
        var zero = laying.TurnOf(0);
        // What is next to nothing is seen to be there.
        var length = to is not { } end || reading.At == 0 ? 0 : Math.Max(Math.Abs(end - zero), LeastArc / (2 * Math.PI * mid));
        GaugeArc? arc = isPlace || length == 0 ? null : to < zero ? new(zero - length, zero) : new(zero, zero + length);
        var stands = arc is { } own ? (own.From + own.To) / 2 : isPlace ? to : null;
        return new PlacedGaugeReading(s.Id, reading.Position, reading.Point, reading.Value, reading.Share, dial, rim, arc, isPlace ? to : null, stands is { } turn ? On(centre, mid, turn) : centre,
            texts.ToEquatableList());
    }

    // A line of what stands in the middle of a dial, by how far under that middle its own is.
    private readonly record struct MiddleLine(string Text, double Down, double Size, GaugeSays Says);

    // What stands in the middle of a dial, and whether that is all there is to say.
    private readonly record struct Middle(List<MiddleLine> Lines, bool IsWhole);

    // What stands in the middle of the dials, all of one size: the largest at which everything has room, what is small in one line or in two, or else at which every
    // value has, or else as large as the other text. What has no room at that size is left out.
    private static List<Middle> Middles(List<Gauges.Words> words, double within, Laying laying)
    {
        var (lh, textWidth) = (laying.LineHeight, laying.TextWidth);
        // A value that is missing is said in words, which are no size of the others'.
        List<MiddleLine> LinesOf(Gauges.Words own, double asked, bool isParted)
        {
            var size = own.Lack == Gauges.NoValue ? 1 : asked;
            IReadOnlyList<string> under = own.Small.Count == 0 || isParted ? own.Small : [string.Join(" ", own.Small)];
            var top = -(size + under.Count) * lh / 2;
            return [new(own.Large, top + size * lh / 2, size, own.Lack == Gauges.NoValue ? GaugeSays.Under : GaugeSays.Value),
                .. under.Select((text, i) => new MiddleLine(text, top + (size + i + 0.5) * lh, 1, GaugeSays.Under))];
        }
        bool Fits(MiddleLine line) => double.Hypot(line.Size * textWidth(line.Text) / 2, Math.Abs(line.Down) + 0.4 * line.Size * lh) <= within;
        var most = Math.Max(1, Math.Min(Largest, Math.Floor(within * LargestShare / lh / Smaller) * Smaller));
        for (var size = most; size >= 1; size -= Smaller)
            foreach (var isParted in new[] { false, true })
            {
                var all = words.Select(own => LinesOf(own, size, isParted)).ToList();
                if (all.TrueForAll(lines => lines.TrueForAll(Fits)))
                    return all.ConvertAll(lines => new Middle(lines, true));
            }
        var bare = most;
        while (bare > 1 && !words.TrueForAll(own => Fits(new(own.Large, 0, bare, GaugeSays.Value))))
            bare -= Smaller;
        return words.ConvertAll(own =>
        {
            if (new[] { false, true }.Select(isParted => LinesOf(own, bare, isParted)).FirstOrDefault(lines => lines.TrueForAll(Fits)) is { } whole)
                return new Middle(whole, true);
            if (own.Lack is not { } lack)
            {
                var alone = LinesOf(own with { Small = [] }, bare, false).FindAll(Fits);
                return new Middle(alone, own.Small.Count == 0 && alone.Count > 0);
            }
            var said = new string[][] { [lack], lack.Split(' ') }
                .Select(texts => texts.Select((text, i) => new MiddleLine(text, (i + 0.5 - texts.Length / 2.0) * lh, 1, GaugeSays.Under)).ToList())
                .FirstOrDefault(lines => lines.TrueForAll(Fits));
            return new Middle(said ?? [], said is not null && lack == Gauges.NoValue);
        });
    }

    private static IEnumerable<string> Counted(int unnamed, int unwritten, string on)
    {
        if (unnamed > 0)
            yield return $"{(unnamed == 1 ? "1 name has" : $"{unnamed} names have")} no room: point at {(unnamed == 1 ? $"its {on}" : "one")} to read it.";
        if (unwritten > 0)
            yield return $"{(unwritten == 1 ? "1 value has" : $"{unwritten} values have")} no room to be written whole: point at {(unwritten == 1 ? $"its {on}" : "one")} to read it.";
    }

    private readonly record struct Grid(int Columns, double Radius, double Width, double Height);

    // How the dials stand where a name may have so many lines: their grid, the height over each for its name, and the lines of each name, or null where it does not fit.
    private readonly record struct DialsPlan(Grid Grid, bool IsNumbered, double Head, List<List<string>?> Names);

    // A dial for each name, in as many columns as make them the largest.
    private static Laid Dials(Laying laying)
    {
        var (s, axis, readings, scale, box, lh, textWidth, turnOf, beside) = laying;
        var count = readings.Count;
        var names = readings.Select(r => axis.LabelName(r.Position)).ToList();
        var isNameless = names.TrueForAll(string.IsNullOrWhiteSpace);
        var under = 1.25 * lh;
        Grid GridOf(double head, double side, double pole)
        {
            var best = new Grid(1, double.NegativeInfinity, 1, 1);
            // The most columns first, so that dials as large in one row as in two stand in one.
            for (var columns = count; columns > 0; columns--)
            {
                var rows = (count + columns - 1) / columns;
                var width = (box.Width - lh * (columns - 1)) / columns;
                var height = (box.Height - lh * (rows - 1)) / rows;
                var radius = Math.Min(width / 2 - side - beside, (height - head - pole - under - beside) / (1 + Foot));
                if (radius > best.Radius)
                    best = new Grid(columns, radius, width, height);
            }
            return best;
        }
        var inner = scale.Ticks.Skip(1).SkipLast(1).ToList();
        DialsPlan Planned(int mostLines)
        {
            var over = isNameless ? 0 : (mostLines + 0.25) * lh;
            var bare = GridOf(over, 0, 0);
            var numbered = GridOf(over, inner.Select(t => textWidth(t.Text)).Append(0).Max() + lh / 2, lh);
            var areNumbered = inner.Count > 0 && numbered.Radius >= Math.Max(LeastRadius * lh, bare.Radius * BareShare) && AreApart(laying, Around(laying, inner, default, numbered.Radius));
            var grid = areNumbered ? numbered : bare;
            return new(grid, areNumbered, over, names.ConvertAll(name => WrappedText.WholeWords(name, grid.Width, textWidth) is { } fits && fits.Count <= mostLines ? fits : null));
        }
        // Every name in one line, or in two where that writes more of them.
        var (inOne, inTwo) = (Planned(1), Planned(MostNameLines));
        static int Missing(DialsPlan plan) => plan.Names.Count(name => name is null);
        var ((across, r, wide, high), isNumbered, head, written) = inTwo.Grid.Radius >= LeastRadius * lh && Missing(inTwo) < Missing(inOne) ? inTwo : inOne;
        if (r < LeastRadius * lh)
            return new Laid([], [], [], [$"{(count == 1 ? "The dial does" : $"The {count} dials do")} not fit; widen the chart or make it taller."]);
        var rim = new GaugeRim(r, r * DialHole);
        var pole = isNumbered ? lh : 0;
        // The two ends of the scale, under the ends of the arc.
        var endAt = (r + rim.Hole) / 2 * Foot;
        var (low, top) = (scale.Ticks[0].Text, scale.Ticks[^1].Text);
        var isEnded = (textWidth(low) + textWidth(top)) / 2 + lh / 2 <= 2 * endAt && endAt + Math.Max(textWidth(low), textWidth(top)) / 2 <= wide / 2 + lh / 4;
        var words = readings.Select(reading => Gauges.WordsOf(s, reading)).ToList();
        // Within the hole, and clear of the foot of a needle.
        var middles = Middles(words, rim.Hole - (s.Kind == SeriesKind.Level ? r * NeedleFoot : 0) - lh / 4, laying);
        var (unnamed, unwritten) = (0, 0);
        var (dials, read) = (new List<PlacedDial>(), new List<PlacedGaugeReading>());
        foreach (var (i, reading) in readings.Index())
        {
            var x = box.X + i % across * (wide + lh) + wide / 2;
            // Dials that leave height over stand in the middle of it.
            var y = box.Y + i / across * (high + lh) + Math.Max(0, high - head - pole - under - beside - r * (1 + Foot)) / 2;
            var middle = new StageCorner(x, y + head + pole + beside + r);
            var ends = middle.Y + r * Foot + lh * 0.7;
            var name = written[i];
            unnamed += name is null ? 1 : 0;
            unwritten += middles[i].IsWhole ? 0 : 1;
            var texts = new List<GaugeText>();
            // The last line of each next to its dial.
            if (name is not null)
                texts.AddRange(name.Select((line, at) => new GaugeText(line, x, y + head - (name.Count - at - 0.25) * lh, LabelAnchor.Middle, GaugeSays.Name, 1)));
            if (isEnded)
                texts.AddRange([new(low, x - endAt, ends, LabelAnchor.Middle, GaugeSays.Scale, 1), new(top, x + endAt, ends, LabelAnchor.Middle, GaugeSays.Scale, 1)]);
            if (isNumbered)
                texts.AddRange(Around(laying, inner, middle, r));
            dials.Add(new PlacedDial(middle, rim, BandsOf(laying, r), texts.ToEquatableList()));
            read.Add(Placed(laying, reading, i, rim, middle, middles[i].Lines.Select(line =>
                new GaugeText(line.Text, x, middle.Y + line.Down, LabelAnchor.Middle, line.Says, line.Size))));
        }
        return new Laid(dials, read, isNumbered ? inner.Select(t => turnOf(t.Value)) : [],
            [.. isEnded ? Array.Empty<string>() : [$"The scale of {(count == 1 ? "the" : "each")} dial runs from {low} to {top}."], .. Counted(unnamed, unwritten, "dial")]);
    }

    // A ring of one dial for each name, the first the outermost, its name and its value before where it begins.
    private static Laid Rings(Laying laying)
    {
        var (s, axis, readings, scale, box, lh, textWidth, turnOf, beside) = laying;
        var count = readings.Count;
        double RadiusWith(IReadOnlyList<BareScales.Tick> numbers) => Math.Min(box.Width / 2 - numbers.Max(t => textWidth(t.Text)) - lh / 2, box.Height / 2 - lh * 1.1) - beside;
        IReadOnlyList<BareScales.Tick> ends = [scale.Ticks[0], scale.Ticks[^1]];
        var whole = RadiusWith(scale.Ticks);
        var isNumbered = whole >= RadiusWith(ends) * BareShare && AreApart(laying, Around(laying, scale.Ticks, default, whole));
        var numbers = isNumbered ? scale.Ticks : ends;
        var radius = RadiusWith(numbers);
        // Rings that leave no room for a name each at their start come nearer the middle, where that gives it to them.
        var named = radius - count * lh * NamesApart;
        var hole = named >= radius * LeastRingsHole ? Math.Min(radius * RingsHole, named) : radius * RingsHole;
        var pitch = (radius - hole) / count;
        if (radius < LeastRadius * lh || pitch < LeastPitch)
            return new Laid([], [], [], [$"{(count == 1 ? "The ring does" : $"The {count} rings do")} not fit; widen the chart or make it taller."]);
        var middle = new StageCorner(box.X + box.Width / 2, box.Y + box.Height / 2);
        var words = readings.Select(reading => Gauges.WordsOf(s, reading)).Select(own => own.Lack ?? own.Large).ToList();
        var valuesWide = words.Max(textWidth);
        var (valueAt, nameAt) = (middle.X - lh * 0.4, middle.X - lh * 0.9 - valuesWide);
        var isValued = pitch >= lh * NamesApart - 1e-9 && valueAt - valuesWide >= box.X;
        var unnamed = 0;
        var read = new List<PlacedGaugeReading>();
        foreach (var (i, reading) in readings.Index())
        {
            var outer = radius - (i + (1 - RingShare) / 2) * pitch;
            var y = middle.Y - outer + pitch * RingShare / 2;
            var name = axis.LabelName(reading.Position);
            var isNamed = isValued && nameAt - textWidth(name) >= box.X;
            unnamed += isNamed ? 0 : 1;
            var texts = new List<GaugeText>();
            if (isNamed && !string.IsNullOrWhiteSpace(name))
                texts.Add(new(name, nameAt, y, LabelAnchor.End, GaugeSays.Name, 1));
            if (isValued)
                texts.Add(new(words[i], valueAt, y, LabelAnchor.End, reading.At is null ? GaugeSays.Under : GaugeSays.Value, 1));
            read.Add(Placed(laying, reading, 0, new GaugeRim(outer, outer - pitch * RingShare), middle, texts));
        }
        return new Laid([new PlacedDial(middle, new GaugeRim(radius, hole), BandsOf(laying, radius), Around(laying, numbers, middle, radius).ToEquatableList())], read,
            isNumbered ? scale.Ticks.Skip(1).SkipLast(1).Select(t => turnOf(t.Value)) : [], Counted(unnamed, isValued ? 0 : count, "ring"));
    }
}
