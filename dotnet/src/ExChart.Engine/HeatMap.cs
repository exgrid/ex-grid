namespace ExChart.Engine;

/// <summary>How a chart reads its series by colour (ADR-0906): each a row, each of its values a cell.</summary>
public sealed record HeatMap
{
    /// <summary>The value the colours diverge from, both sides alike: zero for a P&amp;L or a correlation. Without one they run from low to high.</summary>
    public double? Centre { get; init; }

    /// <summary>What the colours are, written over the colour bar: <c>P&amp;L (USD m)</c>.</summary>
    public string? Title { get; init; }
}

/// <summary>A row of a heat map: one series (ADR-0906).</summary>
/// <param name="SeriesId">The series.</param>
/// <param name="Name">Its name as written beside the plot, cut where it is long, or null where it would touch the one above it.</param>
/// <param name="Y">Its top in CSS pixels.</param>
/// <param name="Height">Its height.</param>
public readonly record struct HeatRow(string SeriesId, string? Name, double Y, double Height);

/// <summary>A column of a heat map: one position, or as many as share a device pixel (ADR-0906).</summary>
/// <param name="From">The first position in it.</param>
/// <param name="To">The last.</param>
/// <param name="X">Its left in CSS pixels.</param>
/// <param name="Width">Its width.</param>
public readonly record struct HeatColumn(double From, double To, double X, double Width);

/// <summary>A cell of a heat map: the value a series has in a column (ADR-0906).</summary>
/// <param name="Point">The index of the series' point it shows, or -1 where the series has no value there.</param>
/// <param name="Band">The band of the scale it is filled with, low to high, or null where there is no value.</param>
/// <param name="Count">How many values it holds: more than one where the column is of several positions.</param>
/// <param name="Label">The value written in it, or null.</param>
public readonly record struct HeatCell(int Point, int? Band, int Count, string? Label);

/// <summary>Which end of a colour bar's title stands at <see cref="HeatKey.TitleX"/>.</summary>
public enum HeatTitleAnchor
{
    /// <summary>It starts there.</summary>
    Start,

    /// <summary>It ends there, wider than the column the bar stands in.</summary>
    End,
}

/// <summary>The colour bar a heat map is read on (ADR-0906).</summary>
/// <param name="Title">What the colours are, or null where nothing says.</param>
/// <param name="TitleX">Where the title stands, over the bar.</param>
/// <param name="TitleAnchor">Which end of the title stands there.</param>
/// <param name="From">The value at the foot of the lowest band.</param>
/// <param name="To">The value at the head of the highest band.</param>
/// <param name="Ticks">Its ticks, the centre always among them when it diverges.</param>
/// <param name="Box">The bar's box in CSS pixels.</param>
public sealed record HeatKey(string? Title, double TitleX, HeatTitleAnchor TitleAnchor, double From, double To, EquatableList<KeyTick> Ticks, Box Box)
{
    /// <summary>How many bands it is drawn in, low to high.</summary>
    public int Bands => PointScales.BandCount;
}

/// <summary>A chart read by colour, laid out (ADR-0906).</summary>
/// <param name="Rows">Its rows, top to bottom; none where they do not fit.</param>
/// <param name="Columns">Its columns, left to right.</param>
/// <param name="Cells">Its cells, row by row: that of the row <c>r</c> and the column <c>c</c> stands at <c>r * Columns.Count + c</c>.</param>
/// <param name="Diverging">Whether the colours diverge from a centre, which the middle band holds.</param>
/// <param name="Parted">Whether a pixel of the background stands between two cells, and a line is drawn through one that has no value.</param>
/// <param name="Key">The colour bar, or null where no series has a value.</param>
public sealed record PlacedHeatMap(EquatableList<HeatRow> Rows, EquatableList<HeatColumn> Columns, EquatableList<HeatCell> Cells, bool Diverging, bool Parted, HeatKey? Key);

/// <summary>
/// A chart read by colour (ADR-0906): what it refuses, the one scale of colours all its cells are read on, and where its rows, its columns and its
/// cells stand. Held to the Script Core's <c>heat-map.ts</c> by the shared cases under tests/cases/chart/.
/// </summary>
internal static class HeatMaps
{
    // The least a cell is wide and high, in pixels, for a pixel of the background between it and the next, and for a line through one that has no value.
    private const double LeastParted = 6;

    // The least a row is high, in pixels: two in one would be a row nobody has.
    private const double LeastRow = 2;

    /// <summary>Why a chart cannot be read by colour as asked, or null.</summary>
    public static string? Refusal(HeatMap heat, ChartAxis axis, IReadOnlyList<ChartSeries> series, IReadOnlyList<ReferenceLine> lines, IReadOnlyList<EventMark> marks, RoundShape? round)
    {
        if (round is { } shape)
            return $"A heat map and a {Round.Name(shape)} are two ways to draw one chart: ask for one.";
        if (heat.Centre is { } centre && !double.IsFinite(centre))
            return "The value a heat map's colours diverge from is a finite number.";
        if (axis.Down)
            return "A heat map's rows are its series, so its positions run across.";
        if (axis.Opens.Count > 0)
            return "A heat map's positions do not open: a cell stands in a row and a column, and nothing says which of them a click goes into.";
        if (axis.EffectiveScale == AxisScale.Logarithmic)
            return "A heat map's columns are each a step of the axis' own units, which a logarithmic axis draws ever narrower.";
        foreach (var s in series)
        {
            if (NotACell(s) is { } problem)
                return $"'{s.Name}' {problem}";
            if (s.Panel != series[0].Panel)
                return $"A heat map is one panel's, and '{s.Name}' is in another than '{series[0].Name}'.";
        }
        if (lines.Count > 0)
            return $"A heat map has no height for '{lines[0].Name}' to stand at.";
        return marks.Count == 0 ? null : $"A heat map draws no Event Marks, and this chart has '{marks[0].Name}'.";
    }

    // Why a series is no row of colours.
    private static string? NotACell(ChartSeries s)
    {
        if (s.Kind is not (SeriesKind.Level or SeriesKind.Amount))
            return "is neither a Level nor an Amount: a cell of a heat map holds one value at one position.";
        if (s.Held is not null)
            return "holds its value between its points: a cell of a heat map holds the value at one position.";
        if (s.Stack is { } stack)
            return $"is in the stack '{stack}', and colours do not add up: a heat map takes its series without one.";
        if (s.Mirrored)
            return "is mirrored, and a colour has no other side.";
        if (s.Axis == AxisSide.Right)
            return "reads on the right axis, and a heat map has one scale, its colours'.";
        if (s.Sampler is not null)
            return "is a function: the cells of a heat map are values handed in as points.";
        if (s.Interpolated || s.Segments.Count > 0)
            return "is interpolated or has segments: a cell of a heat map holds a value and not a curve between two.";
        if (s.Interval is not null)
            return "has an interval, which a colour cannot show.";
        if (s.Target is { } target)
            return $"is read against a target, {target.Name}, and a colour has no height to read one against.";
        if (s.Forecasts.Count > 0)
            return "has a Forecast Part, which a heat map does not tell apart from a value.";
        return s.Thinned.Count == 0 ? null : "was thinned by its Chart Source, which left out rows a heat map draws a cell for.";
    }

    /// <summary>The colours of a chart: every value of every series, whether it is shown or not, so that no cell changes its colour as others go.</summary>
    /// <param name="Colour">The values and their centre, as a marker's colours are read (ADR-0320).</param>
    /// <param name="Run">The run its bands cover, or null where no series has a value.</param>
    public sealed record Scale(PointColour Colour, (double From, double To)? Run);

    /// <summary>The scale <paramref name="heat"/> reads <paramref name="series"/> on.</summary>
    public static Scale ScaleOf(HeatMap heat, IReadOnlyList<ChartSeries> series)
    {
        var values = series.SelectMany(s => s.Points).Select(p => p.Y).Where(y => y is not null).ToList();
        var colour = new PointColour(heat.Title ?? "", values) { Centre = heat.Centre };
        return new Scale(colour, values.Count == 0 ? null : PointScales.Run(colour));
    }

    /// <summary>The ticks of the colour bar of <paramref name="run"/> in <paramref name="box"/>, no more than their labels have room for, written through <paramref name="code"/>.</summary>
    public static EquatableList<KeyTick> Ticks((double From, double To) run, double? centre, Box box, double lineHeight, string? code) =>
        PointScales.BarTicks(run, centre, box, Math.Min(5, Math.Max(1, (int)Math.Floor(box.Height / (lineHeight * 1.5)))), code);

    /// <summary>The step two positions of a chart are apart, or null where it has fewer than two: of every series, so that hiding one widens no column.</summary>
    public static double? StepOf(IReadOnlyList<ChartSeries> series) => Bars.NarrowestGap(series.SelectMany(s => s.Points).Select(p => p.X));

    /// <summary>Where a heat map's columns stand.</summary>
    /// <param name="Positions">The positions in range that a shown series has, in order; every one of an axis of names.</param>
    /// <param name="Categories">Whether they are spaced evenly, each in a slot of its own.</param>
    /// <param name="BinWidth">The width of a bin, where the axis is divided into them.</param>
    /// <param name="Step">The step two positions are apart.</param>
    /// <param name="Map">Where a position stands.</param>
    /// <param name="Plot">The plot.</param>
    /// <param name="Dpr">The device pixels in one of the page's.</param>
    public sealed record Span(IReadOnlyList<double> Positions, bool Categories, double? BinWidth, double? Step, Func<double, double> Map, Box Plot, double Dpr);

    private static double OnPixel(double x, double dpr) => Math.Floor(x * dpr + 0.5) / dpr;

    /// <summary>The columns of a heat map, their edges on the device's pixels: one a position, or one a pixel where the positions are more.</summary>
    public static List<HeatColumn> Columns(Span span)
    {
        var (positions, categories, binWidth, step, map, plot, dpr) = span;
        var slot = plot.Width / Math.Max(1, positions.Count);
        (double Left, double Right) Edges(int i)
        {
            var x = positions[i];
            if (categories)
                return (plot.X + i * slot, plot.X + (i + 1) * slot);
            if (binWidth is { } bin)
            {
                var (from, to) = Bins.Edges(x, bin);
                return (map(from), map(to));
            }
            if (step is not { } apart || positions.Count == 1)
                return (plot.X, plot.X + plot.Width);
            // Two less than two steps apart meet in the middle, so months of 28 and 31 days leave nothing between them.
            double Reach(double gap) => gap < 2 * apart ? gap / 2 : apart / 2;
            return (map(x - (i == 0 ? apart / 2 : Reach(x - positions[i - 1]))), map(x + (i == positions.Count - 1 ? apart / 2 : Reach(positions[i + 1] - x))));
        }
        var all = positions.Select((x, i) => (X: x, Edges: Edges(i))).ToList();
        if (all.TrueForAll(c => (c.Edges.Right - c.Edges.Left) * dpr >= 1))
            return all.ConvertAll(c =>
            {
                var start = OnPixel(c.Edges.Left, dpr);
                return new HeatColumn(c.X, c.X, start, OnPixel(c.Edges.Right, dpr) - start);
            });
        var columns = new List<(double From, double To, double Pixel)>();
        foreach (var (x, (left, right)) in all)
        {
            var pixel = Math.Floor(((left + right) / 2 - plot.X) * dpr);
            if (columns.Count > 0 && columns[^1].Pixel == pixel)
                columns[^1] = columns[^1] with { To = x };
            else
                columns.Add((x, x, pixel));
        }
        return columns.ConvertAll(c => new HeatColumn(c.From, c.To, plot.X + c.Pixel / dpr, 1 / dpr));
    }

    /// <summary>The tops and the bottoms of <paramref name="count"/> rows on <paramref name="plot"/>, on the device's pixels, or null where they do not fit.</summary>
    public static List<(double Top, double Bottom)>? Rows(int count, Box plot, double dpr)
    {
        var height = plot.Height / Math.Max(1, count);
        return height < LeastRow ? null : Enumerable.Range(0, count).Select(i => (OnPixel(plot.Y + i * height, dpr), OnPixel(plot.Y + (i + 1) * height, dpr))).ToList();
    }

    /// <summary>Whether cells are large enough for a pixel of the background between them.</summary>
    public static bool Parted(List<(double Top, double Bottom)> rows, List<HeatColumn> columns) =>
        rows.TrueForAll(r => r.Bottom - r.Top >= LeastParted) && columns.TrueForAll(c => c.Width >= LeastParted);

    /// <summary>The cells of one series in <paramref name="columns"/>: of the values one holds, the highest, or the one farthest from the centre.</summary>
    public static List<HeatCell> Cells(ChartSeries s, List<HeatColumn> columns, Scale scale)
    {
        double Rank(double value) => scale.Colour.Centre is { } centre ? Math.Abs(value - centre) : value;
        // An Amount's points stand in any order.
        var points = s.Points.Select((p, i) => (p.X, p.Y, Point: i));
        var ordered = (Bars.Drawn(s) ? points.OrderBy(p => p.X) : points).ToList();
        var next = 0;
        return columns.ConvertAll(column =>
        {
            (int Point, double Value)? shown = null;
            var count = 0;
            for (; next < ordered.Count && ordered[next].X <= column.To; next++)
            {
                if (ordered[next].X < column.From || ordered[next].Y is not { } y)
                    continue;
                var value = y.ToDouble();
                count++;
                if (shown is not { } so || Rank(value) > Rank(so.Value))
                    shown = (ordered[next].Point, value);
            }
            return shown is { } held && scale.Run is { } run ? new HeatCell(held.Point, PointScales.Band(scale.Colour, run, held.Value), count, null) : new HeatCell(-1, null, 0, null);
        });
    }

    /// <summary>
    /// The index in <see cref="PlacedHeatMap.Cells"/> of the cell the pixel <paramref name="x"/>, <paramref name="y"/> is in, or -1; where
    /// <paramref name="nearest"/>, of the nearest column's however far it is, as a drag that crosses a gap reaches.
    /// </summary>
    public static int CellAt(PlacedHeatMap heat, double x, double y, bool nearest)
    {
        var (rows, columns) = (heat.Rows, heat.Columns);
        var row = rows.TakeWhile(r => y >= r.Y + r.Height).Count();
        if (row == rows.Count)
            row = nearest ? rows.Count - 1 : -1;
        if (row < 0 || columns.Count == 0 || (!nearest && y < rows[row].Y))
            return -1;
        double Away(HeatColumn c) => Math.Max(0, Math.Max(c.X - x, x - c.X - c.Width));
        var best = Enumerable.Range(0, columns.Count).MinBy(c => Away(columns[c]));
        return nearest || Away(columns[best]) == 0 ? row * columns.Count + best : -1;
    }
}
