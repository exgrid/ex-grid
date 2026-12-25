using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// A price in another form (ADR-0943): averaged candles, bricks, or columns of X and O, each made by one named method from the rows of a series and handed
/// back as what a chart of it takes. The chart makes none on its own: a Consumer asks for one here, explicitly, puts its <see cref="Series"/> in the place of
/// the one it is of and its <see cref="Note"/> among the chart's Notes. Bricks and columns stand on a packed axis.
/// </summary>
// The arithmetic is the Script Core's, step for step (tests/cases/chart/price-forms.json).
public sealed class PriceForm
{
    private PriceForm(ChartSeries series, string note) => (Series, Note) = (series, note);

    /// <summary>What it is called, as its series is: <c>Index (Renko 500)</c>.</summary>
    public string Name => Series.Name;

    /// <summary>Its series, to stand in the place of the one it is of; bricks and columns on an axis that is <see cref="ChartAxis.Packed"/>.</summary>
    public ChartSeries Series { get; }

    /// <summary>How it was made, in one line of the chart's Notes.</summary>
    public string Note { get; }

    /// <summary>
    /// Candles averaged with the ones before them: each closes at the mean of its row's open, high, low and close, and opens in the middle of the body before
    /// it, so neither is a price that was traded.
    /// </summary>
    /// <param name="of">A Price Range with opens.</param>
    /// <exception cref="ArgumentException"><paramref name="of"/> cannot be drawn so.</exception>
    public static PriceForm HeikinAshi(ChartSeries of) => Of(of, new("heikinAshi"));

    /// <summary>A brick for each whole box the closes move, from one multiple of it to the next; a turn takes a close a whole brick past the last one's other end.</summary>
    /// <param name="of">A Price Range, a Level or an Amount.</param>
    /// <param name="box">How much of the price a brick is; null for a round number chosen from the data, which the note says.</param>
    /// <exception cref="ArgumentException"><paramref name="of"/> cannot be drawn so, or <paramref name="box"/> is none.</exception>
    public static PriceForm Renko(ChartSeries of, ChartValue? box = null) => Of(of, new("renko", box));

    /// <summary>A column of X for a rise and one of O for a fall, a mark for each whole box, and a new column where the price turns by several of them.</summary>
    /// <param name="of">A Price Range, a Level or an Amount.</param>
    /// <param name="box">How much of the price a mark is; null for a round number chosen from the data, which the note says.</param>
    /// <param name="reversal">How many boxes a turn is, from 2 to 20.</param>
    /// <param name="read">What it reads; null for the highs and the lows of a Price Range, and the values of any other.</param>
    /// <exception cref="ArgumentException"><paramref name="of"/> cannot be drawn so, or <paramref name="box"/> or <paramref name="reversal"/> is none.</exception>
    public static PriceForm PointAndFigure(ChartSeries of, ChartValue? box = null, int reversal = 3, FigureReading? read = null) => Of(of, new("pointAndFigure", box, reversal, read));

    /// <summary>What a form is asked for by: its kind and its numbers, those left out null.</summary>
    internal sealed record Rule(string Kind, ChartValue? Box = null, double? Reversal = null, FigureReading? Read = null);

    /// <summary>Every kind, in the order a refusal lists them.</summary>
    internal static readonly IReadOnlyList<string> Kinds = ["heikinAshi", "renko", "pointAndFigure"];

    // No chart is read with more, and each is a mark.
    private const int MostBoxes = 10_000;

    // A turn of one box puts an X and an O in one column, which is another chart.
    private const int LeastTurn = 2, MostTurn = 20;

    // A row of what a form is made from; one that lacks a figure is none.
    private sealed record Row(double X, ChartValue? Open, ChartValue High, ChartValue Low, ChartValue Close, ChartValue? Volume);

    // A run of boxes in multiples of the box: from where to where.
    private sealed record Run(double X, double From, double To)
    {
        public double To { get; set; } = To;
    }

    // The runs, and how many bricks or marks they are, counted no further than past the most a chart is read with.
    private sealed record Drawn(string Key, string Form, BoxShape As, List<Run> Runs, double Count, string Says, string None);

    /// <summary><paramref name="of"/> in the form <paramref name="rule"/> asks for.</summary>
    internal static PriceForm Of(ChartSeries of, Rule rule)
    {
        ArgumentNullException.ThrowIfNull(of);
        return TryOf(of, rule, out var refusal) ?? throw new ArgumentException(refusal);
    }

    /// <summary><paramref name="of"/> in the form <paramref name="rule"/> asks for, or null and why it cannot be drawn so.</summary>
    internal static PriceForm? TryOf(ChartSeries of, Rule rule, out string? refusal)
    {
        refusal = Refusal(of, rule);
        if (refusal is not null) return null;
        var rows = RowsOf(of);
        return rule.Kind == "heikinAshi" ? Averaged(of, rows) : InBoxes(of, rows.OfType<Row>().ToList(), rows.Count, rule, out refusal);
    }

    // Why `of` cannot be drawn in the form `rule` asks for, before a row of it is read; or null.
    private static string? Refusal(ChartSeries of, Rule rule)
    {
        if (!Kinds.Contains(rule.Kind))
            return $"'{rule.Kind}' is no form of a price; it is one of {string.Join(", ", Kinds)}.";
        if (of.Kind is not (SeriesKind.PriceRange or SeriesKind.Level or SeriesKind.Amount))
            return $"'{of.Name}' is a series with no prices to draw in another form: it is of a Price Range, a Level or an Amount.";
        if (of.InBoxes is not null)
            return $"'{of.Name}' is drawn in boxes already, and its rows are no longer prices at their dates.";
        if (of.Stack is { } stack)
            return $"'{of.Name}' stands in the stack '{stack}', where its own values are not drawn from zero: take it out of the stack.";
        if (of.Sampler is not null || of.Thinned.Count > 0)
            return $"'{of.Name}' does not hold its values whole, and a form is made from every one: hand it in as rows.";
        // What is said at one of its rows would be left out, since a form has rows of its own.
        if ((of.Interval is not null ? "an interval" : of.Forecasts.Count > 0 ? "a forecast" : of.Segments.Count > 0 ? "a named part" : of.Details.Count > 0 ? "columns for its tooltip" : null) is { } beside)
            return $"'{of.Name}' has {beside}, and another form of its price has no row to say it at: leave it out.";
        if (rule.Kind == "heikinAshi")
            return of.Kind == SeriesKind.PriceRange && (of.Bars.Count == 0 || PriceRanges.HasOpen(of)) ? null
                : $"'heikinAshi' averages opens, highs, lows and closes, and '{of.Name}' has {(of.Kind == SeriesKind.PriceRange ? "no opens" : "one value at a position")}.";
        if (rule.Kind == "pointAndFigure")
        {
            if (rule.Reversal is { } reversal && !(reversal == Math.Floor(reversal) && reversal is >= LeastTurn and <= MostTurn))
                return $"{reversal.ToString("R", CultureInfo.InvariantCulture)} is no turn of 'pointAndFigure': it is a whole number of boxes from {LeastTurn} to {MostTurn}.";
            if (rule.Read == FigureReading.HighLow && of.Kind != SeriesKind.PriceRange)
                return $"'pointAndFigure' reads the highs and the lows of a Price Range, and '{of.Name}' has one value at a position: read its closes.";
        }
        return rule.Box is { } box && !(box.ToDouble() > 0) ? $"{box} is no box of '{rule.Kind}': it is a number above 0." : null;
    }

    // What a form is made from, in order: the rows of the data, or the candles a Price Range is merged to, each at its last row.
    private static List<Row?> RowsOf(ChartSeries of)
    {
        if (of.Kind != SeriesKind.PriceRange)
            return [.. of.Points.OrderBy(p => p.X).Select(p => p.Y is { } y ? new Row(p.X, null, y, y, y, null) : null)];
        if (of.MergeTo is { } period and not CandlePeriod.Row)
            return [.. PriceRanges.Candles(of, double.NegativeInfinity, double.PositiveInfinity, period).Select(c => new Row(c.To, c.Open, c.High, c.Low, c.Close, c.Volume))];
        var hasOpen = PriceRanges.HasOpen(of);
        return [.. of.Bars.Select(b => PriceRanges.Whole(b, hasOpen) && b is { High: { } high, Low: { } low, Close: { } close } ? new Row(b.X, b.Open, high, low, close, b.Volume) : null)];
    }

    // What stands in the place of `of`, looked at as it is.
    private static ChartSeries Formed(ChartSeries of, string key, string form, IEnumerable<PriceBar> bars) =>
        ChartSeries.Candles($"{of.Id}/{key}", $"{of.Name} ({form})", bars.ToArray()) with
        {
            Panel = of.Panel, Axis = of.Axis, Keys = of.EffectiveKeys, FromZero = of.Kind == SeriesKind.PriceRange && of.ReachesZero, PointLabels = of.PointLabels,
        };

    // The prices' own format where they have one; otherwise a code, which `edited` may change.
    private static ChartSeries Written(ChartSeries of, ChartSeries formed, Func<string, string> edited) =>
        of.Format is not null || of.FormatScript is not null ? formed with { Format = of.Format, FormatScript = of.FormatScript }
            : formed with { FormatCode = edited(of.FormatCode ?? Indicator.PlacesCode(of)) };

    private static string Grouped(int n) => n.ToString("N0", CultureInfo.InvariantCulture);

    private static string Lacking(int count, string then) => count == 0 ? "" : $" {Grouped(count)} {(count == 1 ? "row lacks" : "rows lack")} a figure, and {then}.";

    private static string ReadFrom(ChartSeries of, string what) => of.MergeTo is { } period and not CandlePeriod.Row ? $"{PriceRanges.Name(period).ToLowerInvariant()} {what}" : what;

    private static PriceForm Averaged(ChartSeries of, List<Row?> rows)
    {
        (double Open, double Close)? before = null;
        var bars = rows.Select((row, i) =>
        {
            if (row is not { Open: { } first })
            {
                before = null;
                return new PriceBar(of.Bars[i].X, null, null, null, null);
            }
            var (o, h, l, c) = (first.ToDouble(), row.High.ToDouble(), row.Low.ToDouble(), row.Close.ToDouble());
            var close = (o + h + l + c) / 4;
            var open = before is var (body, end) ? (body + end) / 2 : (o + c) / 2;
            before = (open, close);
            return new PriceBar(row.X, open, Math.Max(h, Math.Max(open, close)), Math.Min(l, Math.Min(open, close)), close, row.Volume);
        }).ToList();
        var series = Written(of, Formed(of, "heikin-ashi", "Heikin-Ashi", bars), code => code);
        return new(series, $"{series.Name}: each close is the mean of the open, high, low and close of its {ReadFrom(of, "row")}, and each open the middle of the body before it, so neither is a price that was traded.{Lacking(rows.Count(r => r is null), "it begins again after one")}");
    }

    private static PriceForm? InBoxes(ChartSeries of, List<Row> rows, int all, Rule rule, out string? refusal)
    {
        refusal = null;
        if ((rule.Box ?? ChosenBox(rows)) is not { } box)
        {
            refusal = $"'{of.Name}' does not move, so no box can be chosen from it: name one.";
            return null;
        }
        var boxes = new Boxes(box);
        var size = box.ToInvariantString();
        var drawn = rule.Kind == "renko" ? BricksOf(of, rows, boxes, size) : ColumnsOf(of, rows, boxes, size, rule);
        if (drawn.Count > MostBoxes)
        {
            refusal = $"A box of {size} makes more than {Grouped(MostBoxes)} {(rule.Kind == "renko" ? "bricks" : "marks")} of '{of.Name}', which no chart is read with: take a larger one.";
            return null;
        }
        var bars = drawn.Runs.Select(r => new PriceBar(r.X, boxes.At(r.From), boxes.At(Math.Max(r.From, r.To)), boxes.At(Math.Min(r.From, r.To)), boxes.At(r.To)));
        // An edge of a box is written with the decimals the box has, whatever the prices' own code leaves out.
        var series = Written(of, Formed(of, drawn.Key, drawn.Form, bars), code => TickWriting.WithPlaces(code, new(TickWriting.PlacesOf(box.ToDouble()), 0))) with { InBoxes = new(box, drawn.As) };
        return new(series, $"{series.Name}: {drawn.Says}.{(drawn.Runs.Count == 0 ? $" {drawn.None}." : "")}{(rule.Box is null ? $" The box of {size} was chosen from the data, near a row's usual range or a fortieth of the whole; name one to keep it as the data grows." : "")}{(rows.Any(r => r.Volume is not null) ? " Its volumes are not drawn, since a box is no stretch of time." : "")}{Lacking(all - rows.Count, "it is passed over")}");
    }

    private static Drawn BricksOf(ChartSeries of, List<Row> rows, Boxes boxes, string size)
    {
        var runs = new List<Run>();
        // The last brick's top and foot, which are one while there is none.
        var (top, foot, count) = rows.Count == 0 ? (0, 0, 0) : (boxes.Nearest(rows[0].Close), boxes.Nearest(rows[0].Close), 0.0);
        foreach (var row in rows)
        {
            var (below, above) = (boxes.Below(row.Close), boxes.Above(row.Close));
            if (below > top)
            {
                runs.Add(new(row.X, top, below));
                count += below - top;
                (top, foot) = (below, below - 1);
            }
            else if (above < foot)
            {
                runs.Add(new(row.X, foot, above));
                count += foot - above;
                (top, foot) = (above + 1, above);
            }
            if (count > MostBoxes) break;
        }
        var closes = ReadFrom(of, of.Kind == SeriesKind.PriceRange ? "closes" : "values");
        return new("renko", $"Renko {size}", BoxShape.Bricks, runs, count,
            $"a brick is a move of the {closes} from one multiple of {size} to the next, and a turn takes a whole brick past the last brick's other end", $"No {closes} have moved so far yet");
    }

    private static Drawn ColumnsOf(ChartSeries of, List<Row> rows, Boxes boxes, string size, Rule rule)
    {
        var reversal = rule.Reversal ?? 3;
        var read = rule.Read ?? (of.Kind == SeriesKind.PriceRange ? FigureReading.HighLow : FigureReading.Close);
        var runs = new List<Run>();
        var (top, foot, count) = (double.NegativeInfinity, double.PositiveInfinity, 0.0);
        void Begin(double x, double from, double to)
        {
            runs.Add(new(x, from, to));
            count += Math.Abs(to - from) + 1;
        }
        foreach (var row in rows)
        {
            var (reached, fell) = read == FigureReading.Close ? (boxes.Below(row.Close), boxes.Above(row.Close)) : (boxes.Below(row.High), boxes.Above(row.Low));
            if (runs.Count == 0)
            {
                // The first column begins once the price has moved by a turn, the way it moved last.
                var (rises, falls) = (reached - Math.Min(foot, fell) >= reversal, Math.Max(top, reached) - fell >= reversal);
                (top, foot) = (Math.Max(top, reached), Math.Min(foot, fell));
                if (rises && (!falls || 2 * row.Close.ToDouble() >= row.High.ToDouble() + row.Low.ToDouble()))
                    Begin(row.X, foot + 1, reached);
                else if (falls)
                    Begin(row.X, top - 1, fell);
            }
            else
            {
                var run = runs[^1];
                var rising = run.To > run.From;
                if (rising ? reached > run.To : fell < run.To)
                {
                    var to = rising ? reached : fell;
                    count += Math.Abs(to - run.To);
                    run.To = to;
                }
                else if (rising && fell <= run.To - reversal)
                    Begin(row.X, run.To - 1, fell);
                else if (!rising && reached >= run.To + reversal)
                    Begin(row.X, run.To + 1, reached);
            }
            if (count > MostBoxes) break;
        }
        var values = ReadFrom(of, read == FigureReading.HighLow ? "highs and lows" : of.Kind == SeriesKind.PriceRange ? "closes" : "values");
        var turn = reversal.ToString("R", CultureInfo.InvariantCulture);
        return new("point-and-figure", $"Point and Figure {size} × {turn}", BoxShape.Columns, runs, count,
            $"an X is a rise to the next multiple of {size} and an O a fall to it, read from {values}, and a new column takes a turn of {turn} boxes", "The price has not moved by a turn yet");
    }

    // The round number nearest the larger of a row's mean true range and a fortieth of the whole range, which keeps ten years to a chart's width;
    // null where they do not move.
    private static ChartValue? ChosenBox(List<Row> rows)
    {
        double sum = 0, highest = double.NegativeInfinity, lowest = double.PositiveInfinity;
        double? before = null;
        foreach (var row in rows)
        {
            var (high, low) = (row.High.ToDouble(), row.Low.ToDouble());
            sum += before is { } close ? Math.Max(high, close) - Math.Min(low, close) : high - low;
            (highest, lowest, before) = (Math.Max(highest, high), Math.Min(lowest, low), row.Close.ToDouble());
        }
        var wanted = rows.Count == 0 ? 0 : Math.Max(sum / rows.Count, (highest - lowest) / 40);
        if (!(wanted > 0))
            return null;
        var power = (int)Math.Floor(Math.Log10(wanted));
        var round = from e in new[] { -1, 0, 1 } from m in new[] { 1, 2, 5 } select double.Parse($"{m}E{(power + e).ToString(CultureInfo.InvariantCulture)}", NumberStyles.Float, CultureInfo.InvariantCulture);
        return round.Aggregate((near, r) => Math.Abs(r - wanted) <= Math.Abs(near - wanted) ? r : near);
    }
}

/// <summary>What a Point and Figure chart reads of a price (ADR-0943).</summary>
public enum FigureReading
{
    /// <summary>The highs, and where they do not carry a column on or turn it, the lows; the other way round in a fall.</summary>
    HighLow,

    /// <summary>The closes alone.</summary>
    Close,
}
