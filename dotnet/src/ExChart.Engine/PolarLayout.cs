namespace ExChart.Engine;

/// <summary>
/// Where a polar chart draws its names and its values (ADR-0960): a spoke for each name, clockwise from the top, the rings of the one scale they share, and on them the shapes
/// of Levels or the bars of Amounts.
/// </summary>
internal static class PolarLayout
{
    // How far a name stands from the outermost ring, in lines of text.
    private const double NameGap = 0.55;

    // How far a ring's number stands from the spoke it is written beside, in lines of text.
    private const double NumberGap = 0.35;

    // How far within the ring the bars stand on its number is, in lines of text.
    private const double WithinLines = 0.75;

    // The least between two rings, in lines of text, for each to have its number, and the most steps the scale is read in.
    private const double RingLines = 1.3;
    private const int MostSteps = 5;

    // The ring the bars stand on, of the outermost one's radius.
    private const double HoleShare = 0.3;

    // What the bars at one name take of the ring they stand on, and one of them of its own place there.
    private const double NameShare = 0.8;
    private const double BarShare = 0.92;

    // The widest a bar is, of the outermost ring's radius, and the narrowest, in CSS pixels.
    private const double WidestShare = 0.14;
    private const double Narrowest = 1;

    /// <summary>What a polar chart is laid out from: its series, those of them that are shown, and the box all of it has.</summary>
    public sealed record Room(ChartAxis Axis, PolarDrawing Drawing, IReadOnlyList<ChartSeries> All, IReadOnlyList<ChartSeries> Visible, IReadOnlyList<ReferenceLine> Lines, Box Box,
        ChartMetrics Metrics);

    /// <summary>Lays the names of a chart out around a middle, and what its series are at them, with what the Notes say of it.</summary>
    public static (PlacedPolar Polar, List<string> Notes) Place(Room room)
    {
        var (axis, drawing, all, visible, lines, box, metrics) = room;
        var (lh, textWidth) = (metrics.LineHeight, (Func<string, double>)metrics.EffectiveTextWidth);
        var drawn = all.Any(s => s.Kind == SeriesKind.Amount) ? PolarShape.Bars : PolarShape.Shapes;
        var count = axis.Labels.Count;
        var centre = new StageCorner(box.X + box.Width / 2, box.Y + box.Height / 2);
        var nothing = new PlacedPolar(drawn, centre, 0, 0, EquatableList<double>.Empty, drawn == PolarShape.Shapes, 0, new(["", ""]), EquatableList<PolarRing>.Empty,
            EquatableList<PlacedPolarLine>.Empty, EquatableList<PolarText>.Empty, 0, EquatableList<PlacedPolarPiece>.Empty, EquatableList<PlacedPolarShape>.Empty, false);
        if (visible.Count == 0 || count == 0)
            return (nothing, []);
        var readings = Polars.Read(axis, visible, all);
        var names = axis.Labels.Select((name, i) => NamesAround.In(name, (double)i / count, 1, box.Width, textWidth)).ToList();
        var radius = NamesAround.RadiusWithin(names, box, lh, NameGap * lh);
        var hole = drawn == PolarShape.Bars ? radius * HoleShare : 0;
        var (width, laneOf) = Lanes(visible, count, radius, hole);
        double AwayOn(BareScales.Scale own, double value) => hole + (value - own.From) / (own.To - own.From) * (radius - hole);
        // A ring's number stands beside the first spoke, on which the first of every shape's corners stands, or between the bars of the last name and of the first, that of the ring they
        // stand on clear of their feet; inside the chart.
        List<PolarText> NumbersOf(BareScales.Scale own) => own.Ticks.Select((tick, i) =>
        {
            var (x, y) = On(centre, drawn == PolarShape.Bars && i == 0 ? Math.Max(0, hole - WithinLines * lh) : AwayOn(own, tick.Value), drawn == PolarShape.Bars ? -0.5 / count : 0);
            var wide = textWidth(tick.Text);
            return drawn == PolarShape.Bars ? new PolarText(tick.Text, Math.Max(box.X + wide / 2, x), y, LabelAnchor.Middle, PolarSays.Scale)
                : new PolarText(tick.Text, Math.Max(box.X + wide, x - NumberGap * lh), y, LabelAnchor.End, PolarSays.Scale);
        }).ToList();
        bool IsRoomy(List<PolarText> numbers) => numbers.Zip(numbers.Skip(1)).All(pair =>
        {
            var (before, own) = pair;
            return Math.Abs(own.Y - before.Y) >= RingLines * lh || drawn == PolarShape.Bars && Math.Abs(own.X - before.X) >= (textWidth(own.Text) + textWidth(before.Text) + lh) / 2;
        });
        // In as many steps as leave room for a number at each ring.
        BareScales.Scale ScaleIn(int steps) => Polars.ScaleOf(axis, visible, all, readings, drawing, lines, steps);
        var steps = MostSteps;
        while (steps > 1 && !IsRoomy(NumbersOf(ScaleIn(steps))))
            steps--;
        var scale = ScaleIn(steps);
        double AwayAt(double value) => AwayOn(scale, value);
        var notes = Polars.Notes(axis, visible, drawn, readings, scale).Concat(scale.Notes).ToList();
        var ends = new EquatableList<string>([scale.Ticks[0].Text, scale.Ticks[^1].Text]);
        if (radius < 2 * lh || drawn == PolarShape.Bars && width < Narrowest)
        {
            notes.Add($"{(drawn == PolarShape.Bars ? "The bars do" : "The chart does")} not fit around a middle; make the chart larger.");
            return (nothing with { Scale = ends }, notes);
        }
        var rings = scale.Ticks.Select(t => new PolarRing(t.Value, AwayAt(t.Value))).ToList();
        if (scale is { From: < 0, To: > 0 } && scale.Ticks.All(t => t.Value != 0))
            rings.Add(new PolarRing(0, AwayAt(0)));
        var written = NumbersOf(scale);
        var taken = written.Select(t => new Box(t.X - textWidth(t.Text) / (t.Anchor == LabelAnchor.Middle ? 2 : 1), t.Y - lh / 2, textWidth(t.Text), lh));
        var named = NamesAround.Place(names, (centre.X, centre.Y), radius, box, lh, NameGap * lh, taken);
        var unnamed = axis.Labels.Where((name, i) => !string.IsNullOrWhiteSpace(name) && named[i].Count == 0).Count();
        if (unnamed > 0)
            notes.Add($"{(unnamed == 1 ? "1 name has" : $"{unnamed} names have")} no room: point at {(unnamed == 1 ? "its spoke" : "a spoke")} to read it.");
        var pieces = Enumerable.Range(0, count).SelectMany(position => visible.Select(s =>
        {
            var reading = readings[s.Id][position];
            var turn = names[position].Turn + laneOf(s);
            var (from, to) = (reading.Base is { } a ? AwayAt(a) : (double?)null, reading.End is { } b ? AwayAt(b) : (double?)null);
            // The reading of a name that has no value stands half way out.
            return new PlacedPolarPiece(s.Id, position, reading.Point, reading.Value, turn, from, to, On(centre, from is { } low && to is { } high ? (low + high) / 2 : (hole + radius) / 2, turn));
        })).ToList();
        return (new PlacedPolar(drawn, centre, radius, hole, names.Select(n => n.Turn).ToEquatableList(), drawn == PolarShape.Shapes && count > 2, width, ends,
            rings.Where(r => r.Radius > 0).OrderBy(r => r.Radius).ToEquatableList(),
            scale.Lines.Select(l => new PlacedPolarLine(l.Says, l.Of.Tone, l.Of.At is null, AwayAt(l.From), AwayAt(l.To))).ToEquatableList(),
            written.Concat(named.SelectMany(own => own).Select(t => new PolarText(t.Says, t.X, t.Y, t.Anchor, PolarSays.Name))).ToEquatableList(), unnamed, pieces.ToEquatableList(),
            drawn == PolarShape.Bars ? EquatableList<PlacedPolarShape>.Empty : visible.Select(s => ShapeOf(s.Id, pieces.FindAll(p => p.SeriesId == s.Id))).ToEquatableList(), drawing.Fill), notes);
    }

    private static StageCorner On(StageCorner middle, double radius, double turn) => new(middle.X + radius * Math.Sin(2 * Math.PI * turn), middle.Y - radius * Math.Cos(2 * Math.PI * turn));

    // The places the bars of one name have side by side on the ring they stand on, each turned to its own place, so that every one is as long as the rings say: how wide a bar is, and how
    // far beside its name's spoke a series stands, in turns.
    private static (double Width, Func<ChartSeries, double> LaneOf) Lanes(IReadOnlyList<ChartSeries> visible, int names, double radius, double hole)
    {
        if (hole == 0)
            return (0, _ => 0);
        var (places, count) = Bars.PlacesOf(visible);
        var around = 2 * Math.PI * hole;
        var lane = Math.Min(NameShare / names / count, WidestShare * radius / around);
        return (lane * around * (count == 1 ? 1 : BarShare), s => (places[s.Id] - (count - 1) / 2.0) * lane);
    }

    // A line from each value to the next one around, and from the last to the first; where one is missing, it stops on either side of it.
    private static PlacedPolarShape ShapeOf(string seriesId, List<PlacedPolarPiece> own)
    {
        var missing = own.FindIndex(p => p.To is null);
        if (missing < 0)
            return new PlacedPolarShape(seriesId, own.Count < 2 ? EquatableList<EquatableList<StageCorner>>.Empty : new([own.Select(p => p.Middle).ToEquatableList()]), own.Count > 2);
        var lines = new List<List<StageCorner>> { new() };
        foreach (var piece in own.Skip(missing).Concat(own.Take(missing)))
            if (piece.To is null)
                lines.Add([]);
            else
                lines[^1].Add(piece.Middle);
        return new PlacedPolarShape(seriesId, lines.Where(l => l.Count > 1).Select(l => l.ToEquatableList()).ToEquatableList(), false);
    }
}
