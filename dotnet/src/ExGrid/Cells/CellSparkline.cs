using System.Globalization;
using System.Text;

namespace ExGrid.Cells;

/// <summary>What a <see cref="CellSparkline"/> draws of a row's numbers (ADR-0956).</summary>
public enum CellSparklineKind
{
    /// <summary>A line through the numbers.</summary>
    Line = 0,

    /// <summary>A column a number, from zero.</summary>
    Columns,

    /// <summary>A column of one height, up or down by each number's sign; none for a zero.</summary>
    WinLoss,
}

/// <summary>
/// The colours of the numbers that stand out in a <see cref="CellSparkline"/> (ADR-0956): a dot on a line, a column in that
/// colour otherwise. Each is null for none.
/// </summary>
public sealed record CellSparklineMarks
{
    /// <summary>The first number's.</summary>
    public RgbColour? First { get; init; }

    /// <summary>The last number's.</summary>
    public RgbColour? Last { get; init; }

    /// <summary>The lowest number's, the first of them where several are.</summary>
    public RgbColour? Lowest { get; init; }

    /// <summary>The highest number's, the first of them where several are.</summary>
    public RgbColour? Highest { get; init; }
}

/// <summary>How <see cref="CellSparkline.Of"/> draws (ADR-0956).</summary>
/// <param name="Label">What it says, in the Consumer's words: a reader is told it after the cell's value. Never empty.</param>
/// <param name="Colour">The colour of its line or its columns.</param>
public sealed record CellSparklineOptions(string Label, RgbColour Colour)
{
    /// <summary>What it draws; a line unless given.</summary>
    public CellSparklineKind Kind { get; init; }

    /// <summary>The colour of a column below zero, or null for <see cref="Colour"/>. A line has none.</summary>
    public RgbColour? NegativeColour { get; init; }

    /// <summary>The number at the cell's bottom, or null for the lowest of the numbers; never above zero for columns. Give it, and
    /// <see cref="High"/>, to compare one row's drawing with another's.</summary>
    public double? Low { get; init; }

    /// <summary>The number at the cell's top, or null for the highest of the numbers; never below zero for columns.</summary>
    public double? High { get; init; }

    /// <summary>The colours of the numbers that stand out, or null for none.</summary>
    public CellSparklineMarks? Marks { get; init; }

    /// <summary>The colour of a line at zero, drawn where zero lies within the scale, or null for none.</summary>
    public RgbColour? AxisColour { get; init; }

    /// <summary>How thick a line is, in CSS pixels, or null for 1.5. Columns have none.</summary>
    public double? LineWidth { get; init; }

    /// <summary>Its width in CSS pixels, which the cell's text keeps out of, or null for the whole cell, behind the text.</summary>
    public double? WidthPx { get; init; }
}

/// <summary>
/// A Cell Sparkline (<c>CONTEXT.md</c>; ADR-0956): a small chart in one cell, over its Fill and its <see cref="CellBar"/>:
/// stretched over the whole cell, behind its text, or in a <see cref="WidthPx"/> of its own at the cell's left, where the text
/// keeps out from under it. <see cref="Of"/> makes one from numbers.
/// </summary>
public sealed record CellSparkline
{
    // More numbers than a cell's pixels tell apart.
    private const int Most = 200;
    private const double Side = 100;

    private readonly double? _widthPx;

    /// <summary>A drawing of <paramref name="paths"/>, drawn in their order, that says <paramref name="label"/>.</summary>
    /// <param name="label">What it says, in the Consumer's words: a reader is told it after the cell's value.</param>
    /// <param name="paths">Its shapes, one at least, in a box of 100 by 100 that is stretched over its place in the cell. A line
    /// keeps its thickness in CSS pixels however the box is stretched, and has round ends, so one of no length is a round
    /// dot.</param>
    /// <exception cref="ArgumentException"><paramref name="label"/> or <paramref name="paths"/> is empty.</exception>
    public CellSparkline(string label, params IEnumerable<CellIconPath> paths)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(label);
        ArgumentNullException.ThrowIfNull(paths);
        Label = label;
        Paths = [.. paths];
        if (Paths.Count == 0)
            throw new ArgumentException("A Cell Sparkline has a path at least (ADR-0956).", nameof(paths));
    }

    /// <summary>What it says, in the Consumer's words.</summary>
    public string Label { get; }

    /// <summary>Its shapes, drawn in their order.</summary>
    public IReadOnlyList<CellIconPath> Paths { get; }

    /// <summary>Its width in CSS pixels, which the cell's text keeps out of and an Auto width gives room, or null where it is
    /// stretched over the cell and takes no room.</summary>
    /// <exception cref="ArgumentOutOfRangeException">The value is not a finite number greater than 0.</exception>
    public double? WidthPx
    {
        get => _widthPx;
        init => _widthPx = value is null or (> 0 and < double.PositiveInfinity)
            ? value
            : throw new ArgumentOutOfRangeException(nameof(value), value, "A Cell Sparkline's own width is a number of pixels greater than 0 (ADR-0956).");
    }

    /// <summary>
    /// A Cell Sparkline of <paramref name="values"/> (ADR-0956), in their order from left to right, null where one is missing: a
    /// gap, never a zero and never joined over. Null where there is no number at all.
    /// </summary>
    /// <remarks>
    /// A line lies between its own lowest and highest number unless <see cref="CellSparklineOptions.Low"/> and
    /// <see cref="CellSparklineOptions.High"/> are given, so two rows drawn without them show their shapes and are not to be
    /// compared by height. Columns stand on zero, whatever ends are given.
    /// </remarks>
    /// <param name="values">The numbers.</param>
    /// <param name="options">How they are drawn.</param>
    /// <exception cref="ArgumentOutOfRangeException">A number is not finite or lies outside the ends given, there are more
    /// than 200 columns, or an option does not belong to the kind.</exception>
    public static CellSparkline? Of(IEnumerable<double?> values, CellSparklineOptions options)
    {
        ArgumentNullException.ThrowIfNull(values);
        ArgumentNullException.ThrowIfNull(options);
        var points = new List<Point>();
        var count = 0;
        foreach (var value in values)
        {
            if (value is { } number)
            {
                points.Add(double.IsFinite(number)
                    ? new Point(count, number)
                    : throw new ArgumentOutOfRangeException(nameof(values), value, $"A Cell Sparkline is drawn of finite numbers, null where one is missing, and number {count} is none (ADR-0956)."));
            }
            count++;
        }
        if (points.Count == 0)
            return null;
        var paths = options.Kind == CellSparklineKind.Line ? Line(count, points, options) : Columns(count, points, options);
        return new CellSparkline(options.Label, paths) { WidthPx = options.WidthPx };
    }

    // The path of a line through the numbers, its dots after it.
    private static List<CellIconPath> Line(int count, List<Point> points, CellSparklineOptions options)
    {
        if (options.NegativeColour is not null)
            throw new ArgumentOutOfRangeException(nameof(options), "A line of a Cell Sparkline has one colour: NegativeColour is for columns (ADR-0956).");
        var scale = Scale.Of(points, options, holdsZero: false);
        var width = options.LineWidth ?? 1.5;
        double X(int at) => count == 1 ? Side / 2 : Place((double)at / (count - 1) * Side);

        // Where a number is missing the line breaks: the runs are of all the numbers, and only then thinned.
        var runs = new Dictionary<int, int>(points.Count);
        for (var i = 0; i < points.Count; i++)
            runs[points[i].At] = i > 0 && points[i - 1].At == points[i].At - 1 ? runs[points[i].At - 1] : points[i].At;
        var before = -1;
        var path = new StringBuilder();
        foreach (var (at, value) in Thinned(count, points))
        {
            var run = runs[at];
            path.Append(CultureInfo.InvariantCulture, $"{(run == before ? 'L' : 'M')}{X(at)} {scale.Y(value)}");
            if (run != before)
                path.Append("h0");
            before = run;
        }

        var paths = Axis(scale, options.AxisColour);
        paths.Add(new CellIconPath(path.ToString()) { Stroke = options.Colour, StrokeWidth = width });
        var marks = Marked(points, options.Marks);
        foreach (var (at, value) in points)
        {
            if (marks.TryGetValue(at, out var colour))
                paths.Add(new CellIconPath(string.Create(CultureInfo.InvariantCulture, $"M{X(at)} {scale.Y(value)}h0")) { Stroke = colour, StrokeWidth = width * 3 });
        }
        return paths;
    }

    // The columns, a path a colour.
    private static List<CellIconPath> Columns(int count, List<Point> points, CellSparklineOptions options)
    {
        if (count > Most)
            throw new ArgumentOutOfRangeException(nameof(options), $"A Cell Sparkline draws {Most} columns at the most, and {count} numbers have no pixel each: draw a line (ADR-0956).");
        if (options.LineWidth is not null)
            throw new ArgumentOutOfRangeException(nameof(options), "The columns of a Cell Sparkline have no line: LineWidth is a line's (ADR-0956).");
        var winLoss = options.Kind == CellSparklineKind.WinLoss;
        if (winLoss && (options.Low is not null || options.High is not null))
            throw new ArgumentOutOfRangeException(nameof(options), "A win or a loss is of one height, so its Cell Sparkline takes no ends of a scale (ADR-0956).");
        var scale = winLoss ? new Scale(-1, 1) : Scale.Of(points, options, holdsZero: true);
        double Y(double value) => scale.IsFlat ? Side : scale.Y(value);
        var zero = Y(0);
        var marks = Marked(points, options.Marks);
        var drawn = new List<(RgbColour Colour, StringBuilder Path)>();
        foreach (var (at, value) in points)
        {
            var top = Y(winLoss ? Math.Sign(value) : value);
            if (top == zero)
                continue;
            var colour = marks.TryGetValue(at, out var own) ? own : value < 0 ? options.NegativeColour ?? options.Colour : options.Colour;
            var held = drawn.Find(entry => entry.Colour == colour).Path;
            if (held is null)
                drawn.Add((colour, held = new StringBuilder()));
            held.Append(CultureInfo.InvariantCulture, $"M{Place((at + 0.1) / count * Side)} {zero}V{top}H{Place((at + 0.9) / count * Side)}V{zero}Z");
        }

        var paths = Axis(scale, options.AxisColour);
        paths.AddRange(drawn.Select(entry => new CellIconPath(entry.Path.ToString()) { Fill = entry.Colour }));
        // Numbers that are all zero have a column nowhere, and are told by the line they stand on.
        if (paths.Count == 0)
            paths.Add(new CellIconPath(string.Create(CultureInfo.InvariantCulture, $"M0 {zero}H{Side}")) { Stroke = options.Colour });
        return paths;
    }

    private static List<CellIconPath> Axis(Scale scale, RgbColour? colour) => colour is { } own && scale.Low <= 0 && scale.High >= 0
        ? [new CellIconPath(string.Create(CultureInfo.InvariantCulture, $"M0 {(scale.IsFlat ? Side : scale.Y(0))}H{Side}")) { Stroke = own }]
        : [];

    // The numbers that are marked and their colours: where two marks fall on one, the first and the last give way to the
    // lowest and the highest.
    private static Dictionary<int, RgbColour> Marked(List<Point> points, CellSparklineMarks? marks)
    {
        var colours = new Dictionary<int, RgbColour>();
        if (marks?.First is { } first)
            colours[points[0].At] = first;
        if (marks?.Last is { } last)
            colours[points[^1].At] = last;
        if (marks?.Lowest is { } lowest)
            colours[points.MinBy(point => point.Value).At] = lowest;
        if (marks?.Highest is { } highest)
            colours[points.MaxBy(point => point.Value).At] = highest;
        return colours;
    }

    // The numbers a line is drawn through: all of them, or of each hundredth of its length the lowest and the highest, in
    // their order, so that no spike is lost.
    private static IEnumerable<Point> Thinned(int count, List<Point> points) => count <= Most
        ? points
        : points.GroupBy(point => (int)((long)point.At * (Most / 2) / count))
            .SelectMany(part => new[] { part.MinBy(point => point.Value), part.MaxBy(point => point.Value) }.Distinct().OrderBy(point => point.At));

    // Hundredths of the box's units, as both engines write them.
    private static double Place(double value) => Math.Floor(value * 100 + 0.5) / 100;

    private readonly record struct Point(int At, double Value);

    private readonly record struct Scale(double Low, double High)
    {
        public bool IsFlat => Low == High;

        // The lowest number at the bottom of the box and the highest at its top; numbers that are all one lie in its middle.
        public double Y(double value) => IsFlat ? Side / 2 : Place((1 - (value / 2 - Low / 2) / (High / 2 - Low / 2)) * Side);

        public static Scale Of(List<Point> points, CellSparklineOptions options, bool holdsZero)
        {
            if (options is { Low: { } given } && !double.IsFinite(given) || options is { High: { } end } && !double.IsFinite(end))
                throw new ArgumentOutOfRangeException(nameof(options), "The ends of a Cell Sparkline's scale are finite numbers (ADR-0956).");
            var (least, greatest) = (points.Min(point => point.Value), points.Max(point => point.Value));
            if (least < options.Low || greatest > options.High)
                throw new ArgumentOutOfRangeException(nameof(options), string.Create(CultureInfo.InvariantCulture, $"A Cell Sparkline's numbers run from {least} to {greatest}, outside the ends given: it would draw a number where it does not stand (ADR-0956)."));
            var (low, high) = (options.Low ?? least, options.High ?? greatest);
            return holdsZero ? new Scale(Math.Min(0, low), Math.Max(0, high)) : new Scale(low, high);
        }
    }
}
