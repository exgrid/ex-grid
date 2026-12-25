namespace ExChart.Engine;

/// <summary>
/// Where the Stages of a chart stand (ADR-0952): a lane for each series, a bar in the middle of it at each stage as wide as its value, and a shape from each to the
/// next.
/// </summary>
internal static class StageLayout
{
    // The most of the chart's width the names beside the stages take.
    private const double NameShare = 0.3;

    // The most lines a name under a stage takes.
    private const int MostLines = 3;

    // How much of the way from a stage to the next lies between their bars, where the shares ask for no more and where none is written.
    private const double UsualJoin = 1.0 / 3;
    private const double BareJoin = 1.0 / 4;

    // What a line of text takes with the room around it, in lines.
    private const double Lined = 1.15;

    // The least a bar is wide, in CSS pixels, so that zero and what is next to nothing are seen to be there.
    private const double LeastBar = 1;

    /// <summary>What Stages are laid out from: the series drawn, and the box all of it has.</summary>
    public sealed record Room(ChartAxis Axis, StageDrawing Drawing, IReadOnlyList<ChartSeries> Visible, Box Box, ChartMetrics Metrics);

    /// <summary>Lays Stages out as they are asked for, with what the Notes say of them.</summary>
    public static (PlacedStages Stages, List<string> Notes) Place(Room room)
    {
        var (axis, drawing, visible, _, metrics) = room;
        var (lh, textWidth) = (metrics.LineHeight, metrics.EffectiveTextWidth);
        var down = axis.Down;
        var count = axis.Labels.Count;
        var runs = visible.Select(s => (Series: s, Run: Stages.In(axis, s))).ToList();
        var (names, plot, unnamed) = Named(room);
        // Along the way the stages run, and across it, where the lanes and the widths are.
        var (start, length, side, breadth) = down ? (plot.Y, plot.Height, plot.X, plot.Width) : (plot.X, plot.Width, plot.Y, plot.Height);
        var pitch = length / Math.Max(1, count);
        var shares = runs.SelectMany(r => r.Run).Where(r => r.OfBefore is not null).Select(r => Shares.Write(r.OfBefore!.Value)).ToList();
        var wanted = shares.Count == 0 ? 0 : down ? Lined * lh : shares.Max(textWidth) + lh / 2;
        var isShared = wanted > 0 && pitch - Math.Max(wanted, pitch * UsualJoin) >= lh * Lined;
        var join = isShared ? Math.Max(wanted, pitch * UsualJoin) : pitch * BareJoin;
        var thick = pitch - join;
        var between = visible.Count > 1 ? lh : 0;
        var lane = Math.Max(1, (breadth - between * (visible.Count - 1)) / Math.Max(1, visible.Count));
        var most = runs.SelectMany(r => r.Run).Select(r => r.Value?.ToDouble() ?? 0).Append(0).Max();
        StageCorner At(double along, double across) => down ? new(across, along) : new(along, across);
        // Where a stage's bar begins along the way: a pyramid's first stands at the far end.
        double PlaceOf(int stage) => start + (drawing.As == StageShape.Pyramid ? count - 1 - stage : stage) * pitch + join / 2;
        double WidthOf(ChartValue value) => Math.Max(LeastBar, most == 0 ? 0 : value.ToDouble() / most * lane);
        var unwritten = 0;
        var stages = new List<PlacedStage>();
        foreach (var (i, (s, run)) in runs.Index())
        {
            var middle = side + i * (lane + between) + lane / 2;
            foreach (var (stage, place, own, ofBefore, ofFirst) in run)
            {
                if (place is not { } point)
                    continue;
                var from = PlaceOf(stage);
                Box? bar = null;
                IEnumerable<StageCorner> corners = [];
                var texts = new List<StageText>();
                if (own is { } value)
                {
                    var wide = WidthOf(value);
                    bar = Boxed(At(from, middle - wide / 2), At(from + thick, middle + wide / 2));
                    if (stage > 0 && run[stage - 1].Value is { } before)
                        corners = Joined(PlaceOf(stage - 1), from, WidthOf(before), wide, middle);
                    if (WrittenAt(s.Write(value), from, middle, wide) is { } text) texts.Add(text);
                    else unwritten++;
                }
                if (isShared && ofBefore is { } share)
                {
                    var written = Shares.Write(share);
                    if (textWidth(written) <= (down ? lane : join) && lh <= (down ? join : lane))
                    {
                        var (x, y) = At(drawing.As == StageShape.Pyramid ? from + thick + join / 2 : from - join / 2, middle);
                        texts.Add(new StageText(written, x, y, LabelAnchor.Middle, StageSays.Share));
                    }
                }
                stages.Add(new PlacedStage(s.Id, point, stage, own, ofBefore, ofFirst, bar, corners.ToEquatableList(), At(from + thick / 2, middle), texts.ToEquatableList()));
            }
        }
        var said = stages.SelectMany(p => p.Texts).Count(t => t.Says == StageSays.Share);
        var left = shares.Count - said;
        var notes = new List<string>();
        if (said > 0) notes.Add("A percentage between two stages is the share of the earlier that got as far as the later.");
        notes.AddRange(Stages.Notes(axis, visible));
        if (unnamed > 0) notes.Add($"{Counted(unnamed, "stage")} {(unnamed == 1 ? "has" : "have")} no room for {(unnamed == 1 ? "its name" : "their names")}: point at one to read it.");
        if (unwritten > 0) notes.Add($"{Counted(unwritten, "value")} {(unwritten == 1 ? "has" : "have")} no room beside {(unwritten == 1 ? "its bar" : "their bars")}: point at one to read it.");
        if (left > 0) notes.Add($"{Counted(left, "share")} of the stage before {(left == 1 ? "has" : "have")} no room: point at a stage to read it.");
        return (new PlacedStages(drawing.As, drawing.Title, down, stages.ToEquatableList(), names), notes);

        // The shape between two bars, from the end of the one nearer to the start of the way to the beginning of the other.
        IEnumerable<StageCorner> Joined(double before, double own, double wideBefore, double wide, double middle)
        {
            var (near, far, nearWide, farWide) = before < own ? (before + thick, own, wideBefore, wide) : (own + thick, before, wide, wideBefore);
            return [At(near, middle - nearWide / 2), At(near, middle + nearWide / 2), At(far, middle + farWide / 2), At(far, middle - farWide / 2)];
        }

        // A value in the middle of its bar, or beside it, or above it where the stages run across; null where there is no room for it.
        StageText? WrittenAt(string text, double from, double middle, double wide)
        {
            var width = textWidth(text);
            var along = from + thick / 2;
            var (isIn, isBeside) = down
                ? (lh <= thick && width + lh / 2 <= wide, lh <= thick && width + lh / 2 <= (lane - wide) / 2)
                : (width + 2 <= thick && Lined * lh <= wide, width + 2 <= thick && Lined * lh <= (lane - wide) / 2);
            if (!isIn && !isBeside)
                return null;
            var (x, y) = At(along, isIn ? middle : down ? middle + wide / 2 + lh / 4 : middle - wide / 2 - Lined * lh / 2);
            return new StageText(text, x, y, isIn || !down ? LabelAnchor.Middle : LabelAnchor.Start, StageSays.Value);
        }
    }

    private static string Counted(int count, string what) => $"{count} {what}{(count == 1 ? "" : "s")}";

    private static Box Boxed(StageCorner a, StageCorner b) => new(a.X, a.Y, b.X - a.X, b.Y - a.Y);

    // The names of the stages, beside them or under them, with what is left of the chart for the stages, and how many have no room.
    private static (EquatableList<StageText> Names, Box Plot, int Unnamed) Named(Room room)
    {
        var (axis, drawing, _, box, metrics) = room;
        var (lh, textWidth) = (metrics.LineHeight, metrics.EffectiveTextWidth);
        var down = axis.Down;
        var count = axis.Labels.Count;
        var pitch = (down ? box.Height : box.Width) / Math.Max(1, count);
        var width = down ? box.Width * NameShare : pitch - lh / 2;
        var most = down ? (int)Math.Floor(pitch / lh) : MostLines;
        var lines = Enumerable.Range(0, count).Select(stage => WrappedText.WholeWords(axis.LabelName(stage), width, textWidth) is { } own && own.Count <= most ? own : null).ToList();
        var written = lines.OfType<List<string>>().ToList();
        var taken = written.Count == 0 ? 0 : down ? written.SelectMany(own => own).Max(textWidth) + lh / 2 : written.Max(own => own.Count) * lh + lh / 4;
        var plot = down ? new Box(box.X + taken, box.Y, Math.Max(1, box.Width - taken), box.Height) : new Box(box.X, box.Y, box.Width, Math.Max(1, box.Height - taken));
        var names = lines.SelectMany((own, stage) =>
        {
            var middle = ((drawing.As == StageShape.Pyramid ? count - 1 - stage : stage) + 0.5) * pitch;
            return (own ?? []).Select((text, i) => down
                ? new StageText(text, plot.X - lh / 2, box.Y + middle + (i - (own!.Count - 1) / 2.0) * lh, LabelAnchor.End, StageSays.Name)
                : new StageText(text, box.X + middle, plot.Y + plot.Height + lh / 4 + (i + 0.5) * lh, LabelAnchor.Middle, StageSays.Name));
        });
        return (names.ToEquatableList(), plot, count - written.Count);
    }
}
