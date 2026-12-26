using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// An indicator along a price or a quantity (ADR-0940): a moving average, Bollinger Bands, an RSI, a MACD and the rest, each computed by one named method and
/// handed back as what a chart of it takes. The chart computes none on its own: a Consumer asks for one here, explicitly, puts its <see cref="Series"/> after
/// the one it is of and its <see cref="Note"/> among the chart's Notes. It is of a Level, an Amount or a Price Range. It has no value until as many values as
/// it is computed over stand in a row, and begins again after one that is missing; it is never computed over fewer.
/// </summary>
// The arithmetic is the Script Core's, step for step, every window summed afresh in the same order (tests/cases/chart/indicators.json).
public sealed class Indicator
{
    private Indicator(string name, IReadOnlyList<ChartSeries> series, IReadOnlyList<ReferenceLine> referenceLines, IReadOnlyDictionary<string, double> panelHeights, string note) =>
        (Name, Series, ReferenceLines, PanelHeights, PanelScales, Note) = (name, series, referenceLines, panelHeights, panelHeights.ToDictionary(p => p.Key, _ => AxisScale.Proportional), note);

    /// <summary>Its method and what it is computed over, as a dealer writes it: <c>SMA 20</c>, <c>MACD 12, 26, 9</c>.</summary>
    public string Name { get; }

    /// <summary>Its series, to stand in the chart after the one it is of: over it, or in a panel of the indicator's name.</summary>
    public IReadOnlyList<ChartSeries> Series { get; }

    /// <summary>The lines its panel is read against, such as an RSI's 30 and 70; often none.</summary>
    public IReadOnlyList<ReferenceLine> ReferenceLines { get; }

    /// <summary>How high its panel stands against the price's, by the panel's name; none for one drawn over the series.</summary>
    public IReadOnlyDictionary<string, double> PanelHeights { get; }

    /// <summary>That its panel is proportional whatever the price's axis is, by the panel's name (ADR-0964); none for one drawn over the series.</summary>
    public IReadOnlyDictionary<string, AxisScale> PanelScales { get; }

    /// <summary>How it was computed and where it has no value, in one line of the chart's Notes.</summary>
    public string Note { get; }

    /// <summary>The mean of the last <paramref name="periods"/> values, each weighed the same. The periods are the rows of the data, or the candles where a Price Range is merged to a period.</summary>
    public static Indicator SimpleAverage(ChartSeries of, int periods) => Of(of, "simpleAverage", ("periods", periods));

    /// <summary>An average that goes two parts in <paramref name="periods"/> and one of the way to each value, begun at the mean of the first <paramref name="periods"/>.</summary>
    public static Indicator ExponentialAverage(ChartSeries of, int periods) => Of(of, "exponentialAverage", ("periods", periods));

    /// <summary>The mean of the last <paramref name="periods"/> values, the latest weighed the most and each before it once less.</summary>
    public static Indicator WeightedAverage(ChartSeries of, int periods) => Of(of, "weightedAverage", ("periods", periods));

    /// <summary>The mean of the last <paramref name="periods"/> values, those in the middle weighed the most: a mean of means.</summary>
    public static Indicator TriangularAverage(ChartSeries of, int periods) => Of(of, "triangularAverage", ("periods", periods));

    /// <summary>The mean of the last <paramref name="periods"/> values in a band <paramref name="width"/> standard deviations of the same values wide on either side, the deviation divided by their number.</summary>
    public static Indicator BollingerBands(ChartSeries of, int periods = 20, double width = 2) => Of(of, "bollingerBands", ("periods", periods), ("width", width));

    /// <summary>The relative strength index: the part of the moves between values that are rises, from 0 to 100, averaged over <paramref name="periods"/> as Wilder did.</summary>
    public static Indicator Rsi(ChartSeries of, int periods = 14) => Of(of, "rsi", ("periods", periods));

    /// <summary>The <paramref name="fast"/> exponential average less the <paramref name="slow"/> one, the average of that over <paramref name="signal"/>, and the one less the other as bars.</summary>
    public static Indicator Macd(ChartSeries of, int fast = 12, int slow = 26, int signal = 9) => Of(of, "macd", ("fast", fast), ("slow", slow), ("signal", signal));

    /// <summary>What each value is above the one <paramref name="periods"/> before it.</summary>
    public static Indicator Momentum(ChartSeries of, int periods = 10) => Of(of, "momentum", ("periods", periods));

    /// <summary>The change of each value from the one <paramref name="periods"/> before it, as a part of that one; none where that one is not above zero.</summary>
    public static Indicator RateOfChange(ChartSeries of, int periods = 10) => Of(of, "rateOfChange", ("periods", periods));

    /// <summary>
    /// Where the close of a Price Range stands between the lowest low and the highest high of the last <paramref name="periods"/>, from 0 to 100, averaged over
    /// <paramref name="smoothed"/>, and that over <paramref name="signal"/>.
    /// </summary>
    public static Indicator Stochastic(ChartSeries of, int periods = 14, int smoothed = 3, int signal = 3) => Of(of, "stochastic", ("periods", periods), ("smoothed", smoothed), ("signal", signal));

    /// <summary>The range of each row of a Price Range, the gap from the close before it included, averaged over <paramref name="periods"/> as Wilder did.</summary>
    public static Indicator AverageTrueRange(ChartSeries of, int periods = 14) => Of(of, "averageTrueRange", ("periods", periods));

    /// <summary>The mean price of a Price Range weighed by volume, added up from the start of each day, or from the first row where it <paramref name="neverRestarts"/>.</summary>
    public static Indicator VolumeWeightedPrice(ChartSeries of, bool neverRestarts = false) => Of(of, "volumeWeightedPrice", new Dictionary<string, double>(), neverRestarts);

    /// <summary>The volume of the rows of a Price Range that closed higher less that of those that closed lower, added up from 0.</summary>
    public static Indicator OnBalanceVolume(ChartSeries of) => Of(of, "onBalanceVolume");

    /// <summary>Each row's volume by where its close stands in its range, all of it at the high and all of it taken off at the low, added up.</summary>
    public static Indicator AccumulationDistribution(ChartSeries of) => Of(of, "accumulationDistribution");

    /// <summary>What a kind reads, and its numbers with their defaults, null where it must be said.</summary>
    internal sealed record Recipe(string Kind, bool Bars, bool Volume, IReadOnlyList<(string Name, double? Default)> Numbers);

    /// <summary>Every kind, in the order a refusal lists them.</summary>
    internal static readonly IReadOnlyList<Recipe> Recipes =
    [
        new("simpleAverage", false, false, [("periods", null)]), new("exponentialAverage", false, false, [("periods", null)]),
        new("weightedAverage", false, false, [("periods", null)]), new("triangularAverage", false, false, [("periods", null)]),
        new("bollingerBands", false, false, [("periods", 20), ("width", 2)]),
        new("rsi", false, false, [("periods", 14)]),
        new("macd", false, false, [("fast", 12), ("slow", 26), ("signal", 9)]),
        new("momentum", false, false, [("periods", 10)]),
        new("rateOfChange", false, false, [("periods", 10)]),
        new("stochastic", true, false, [("periods", 14), ("smoothed", 3), ("signal", 3)]),
        new("averageTrueRange", true, false, [("periods", 14)]),
        new("volumeWeightedPrice", true, true, []),
        new("onBalanceVolume", true, true, []),
        new("accumulationDistribution", true, true, []),
    ];

    private static Indicator Of(ChartSeries of, string kind, params ReadOnlySpan<(string Name, double Value)> numbers)
    {
        var said = new Dictionary<string, double>();
        foreach (var (name, value) in numbers)
            said[name] = value;
        return Of(of, kind, said, neverRestarts: false);
    }

    /// <summary>The indicator of <paramref name="kind"/>, the numbers left out at their defaults.</summary>
    internal static Indicator Of(ChartSeries of, string kind, IReadOnlyDictionary<string, double> numbers, bool neverRestarts)
    {
        ArgumentNullException.ThrowIfNull(of);
        return Refusal(of, kind, numbers, neverRestarts) is { } refusal ? throw new ArgumentException(refusal) : new Computing(of).Run(kind, numbers, neverRestarts);
    }

    /// <summary>Why the indicator of <paramref name="kind"/> cannot be computed of <paramref name="of"/>, or null.</summary>
    internal static string? Refusal(ChartSeries of, string kind, IReadOnlyDictionary<string, double> numbers, bool neverRestarts)
    {
        if (Recipes.FirstOrDefault(r => r.Kind == kind) is not { } recipe)
            return $"'{kind}' is no indicator; it is one of {string.Join(", ", Recipes.Select(r => r.Kind))}.";
        if (of.Kind is not (SeriesKind.Level or SeriesKind.Amount or SeriesKind.PriceRange))
            return $"'{of.Name}' is a series an indicator is not computed along: it is of a Level, an Amount or a Price Range.";
        if (of.Stack is { } stack)
            return $"'{of.Name}' stands in the stack '{stack}', where a line along it alone would be read against the others: take it out of the stack, or hand in the total as a series.";
        if (of.Sampler is not null || of.Thinned.Count > 0)
            return $"'{of.Name}' does not hold its values whole, and an indicator is computed over every one: hand it in as points.";
        if (recipe.Bars && of.Kind != SeriesKind.PriceRange)
            return $"'{kind}' reads the highs, the lows{(recipe.Volume ? ", the closes and the volumes" : " and the closes")} of a Price Range, and '{of.Name}' has one value at a position.";
        if (recipe.Volume && of.Bars.Count > 0 && of.Bars.All(b => b.Volume is null))
            return $"'{kind}' reads the volumes of a Price Range, and '{of.Name}' has none.";
        var at = new HashSet<double>();
        foreach (var p in of.Points)
            if (!at.Add(p.X))
                return $"'{of.Name}' has two values at {Text(p.X)}, and an indicator is computed along one a position.";
        foreach (var (name, standing) in recipe.Numbers)
        {
            if ((numbers.TryGetValue(name, out var said) ? said : standing) is not { } number)
                return $"'{kind}' says over how many {name} it is computed.";
            var least = Least(kind, name);
            if (name == "width" ? !(double.IsFinite(number) && number > 0) : !(number == Math.Floor(number) && number >= least && number <= MostPeriods))
                return $"{Text(number)} is no {name} of '{kind}': it is a {(name == "width" ? "number above 0" : $"whole number from {Text(least)} to {Grouped(MostPeriods)}")}.";
        }
        if (kind == "macd" && Number(recipe, numbers, "fast") is var fast && Number(recipe, numbers, "slow") is var slow && fast >= slow)
            return $"'macd' is a faster average less a slower one, and {Text(fast)} is no fewer than {Text(slow)}.";
        return kind == "volumeWeightedPrice" && !neverRestarts && of.Bars.Count > 0 && of.Bars.All(b => b.X == Math.Floor(b.X))
            ? $"'{of.Name}' has a row a day, over which a price weighed by volume that begins again each day is the row's own: let it never restart, or hand in the rows within the days."
            : null;
    }

    // No chart is read against an average of more, and each value is added up again at every position.
    private const int MostPeriods = 10_000;

    // One value is its own average, and has no spread: only what is averaged a second time may be over one.
    private static double Least(string kind, string name) => name is "smoothed" or "signal" || kind is "momentum" or "rateOfChange" ? 1 : 2;

    private static double Number(Recipe recipe, IReadOnlyDictionary<string, double> numbers, string name) =>
        numbers.TryGetValue(name, out var said) ? said : recipe.Numbers.First(n => n.Name == name).Default!.Value;

    private static string Text(double value) => value.ToString("R", CultureInfo.InvariantCulture);

    private static string Grouped(int n) => n.ToString("N0", CultureInfo.InvariantCulture);

    /// <summary>The code a price computed from a series is written with where the series says none: as many decimals as its values show, and two at least.</summary>
    internal static string PlacesCode(ChartSeries of)
    {
        var places = 2;
        foreach (var value in of.Kind == SeriesKind.PriceRange ? of.Bars.SelectMany(b => new[] { b.High, b.Low, b.Close }) : of.Points.Select(p => p.Y))
        {
            if (value is not { } held) continue;
            var text = held.ToInvariantString();
            var point = text.IndexOf('.', StringComparison.Ordinal);
            places = Math.Max(places, text.Contains('E', StringComparison.Ordinal) ? 8 : point < 0 ? 0 : Math.Min(8, text.Length - 1 - point));
        }
        return $"#,##0.{new string('0', places)}";
    }

    // One row of what an indicator is computed over; a figure that is missing leaves the row with none of them.
    private readonly record struct Row(double X, double? Close, double? High = null, double? Low = null, double? Volume = null);

    // One line of an indicator, or its bars, and how it is looked at where that is not the series' own.
    private sealed record Part(string Key, string Name, double?[] Values, string? FormatCode = null, bool? FromZero = null, SeriesKind Kind = SeriesKind.Level);

    private sealed class Computing
    {
        private const string FirstLacks = "the first row lacks a figure";

        // A price is read before what is computed from it, so its panel stands twice as high.
        private const double PanelHeight = 0.5;

        private readonly ChartSeries _of;
        private readonly Row[] _rows;
        private readonly double?[] _closes;
        // What the note calls the values and the rows, and the code a price is written with where the series says none.
        private readonly string _values, _candles;
        private readonly Lazy<string> _places;

        public Computing(ChartSeries of)
        {
            _of = of;
            _rows = RowsOf(of);
            _closes = Array.ConvertAll(_rows, r => r.Close);
            var merged = of.MergeTo is { } period and not CandlePeriod.Row ? $"{PriceRanges.Name(period).ToLowerInvariant()} " : "";
            _values = of.Kind == SeriesKind.PriceRange ? $"{merged}closes" : "values";
            _candles = merged.Length == 0 ? "rows" : $"{merged}candles";
            _places = new Lazy<string>(() => PlacesCode(of));
        }

        public Indicator Run(string kind, IReadOnlyDictionary<string, double> numbers, bool neverRestarts)
        {
            var recipe = Recipes.First(r => r.Kind == kind);
            double Real(string name) => Number(recipe, numbers, name);
            int Whole(string name) => (int)Real(name);
            var n = recipe.Numbers.Any(r => r.Name == "periods") ? Whole("periods") : 0;
            switch (kind)
            {
                case "simpleAverage" or "exponentialAverage" or "weightedAverage" or "triangularAverage":
                {
                    var (s, values, how) = Average(kind, n);
                    return Over($"{s} {n}", $"{s.ToLowerInvariant()}-{n}", values, how, n);
                }
                case "bollingerBands":
                {
                    var width = Real("width");
                    var middle = Weighed(_closes, Evenly(n));
                    var spread = Windowed(_closes, n, held =>
                    {
                        var mean = held.Aggregate(0.0, (sum, v) => sum + v) / n;
                        return Math.Sqrt(held.Aggregate(0.0, (sum, v) => sum + (v - mean) * (v - mean)) / n);
                    });
                    var (lower, upper) = (Both(middle, spread, (mean, deviation) => mean - width * deviation), Both(middle, spread, (mean, deviation) => mean + width * deviation));
                    return Over($"Bollinger {n}, {Text(width)}", $"bollinger-{n}-{Text(width)}", middle,
                        $"is the mean of the last {n} {_values}, in a band {Text(width)} standard deviations of the same {n}, divided by {n}, on either side", n,
                        interval: new SeriesInterval($"±{Text(width)}σ", [.. _rows.Select((r, i) => new IntervalBound(r.X, lower[i], upper[i])).Skip(Begins(lower))], IntervalStyle.Band));
                }
                case "rsi":
                {
                    var moves = Both(_closes, Earlier(_closes, 1), (value, before) => value - before);
                    var rises = Begun(Array.ConvertAll(moves, m => m is { } move ? Math.Max(move, 0) : (double?)null), n, Wilder(n));
                    var falls = Begun(Array.ConvertAll(moves, m => m is { } move ? Math.Max(-move, 0) : (double?)null), n, Wilder(n));
                    return Apart($"RSI {n}", [OutOf100($"rsi-{n}", $"RSI {n}", Both(rises, falls, (rise, fall) => rise + fall == 0 ? null : 100 * rise / (rise + fall)))],
                        $"is the part of the moves between {_values} that are rises, from 0 to 100, each side averaged over {n} as Wilder did", n + 1, Levels($"RSI {n}", 30, 70), "the values do not move");
                }
                case "macd":
                {
                    var (fast, slow, signal) = (Whole("fast"), Whole("slow"), Whole("signal"));
                    var line = Both(Begun(_closes, fast, Exponential(fast)), Begun(_closes, slow, Exponential(slow)), (quick, late) => quick - late);
                    var averaged = Begun(line, signal, Exponential(signal));
                    var (name, key) = ($"MACD {fast}, {slow}, {signal}", $"macd-{fast}-{slow}-{signal}");
                    return Apart(name,
                        [
                            new Part(key, name, line), new Part($"{key}-signal", $"Signal {signal}", averaged),
                            new Part($"{key}-difference", "MACD less signal", Both(line, averaged, (value, mean) => value - mean), Kind: SeriesKind.Amount),
                        ], $"is EMA {fast} less EMA {slow} of the {_values}, its signal EMA {signal} of that, and its bars the one less the other; each EMA is begun at the mean of its first values", slow);
                }
                case "momentum":
                    return Apart($"Momentum {n}", [new Part($"momentum-{n}", $"Momentum {n}", Both(_closes, Earlier(_closes, n), (value, before) => value - before))],
                        $"is each of the {_values} less the one {n} before it", n + 1);
                case "rateOfChange":
                {
                    var before = Earlier(_closes, n);
                    // A change from zero or from below it is no part of it that a reader would read the right way round.
                    var none = Both(_closes, before, (_, from) => from > 0 ? null : from).Count(v => v is not null);
                    return Apart($"ROC {n}", [new Part($"roc-{n}", $"ROC {n}", Both(_closes, before, (value, from) => from > 0 ? (value - from) / from : null), "0.0%")],
                        $"is the change of each of the {_values} from the one {n} before it, as a part of that one{(none == 0 ? "" : $", and has no value at {Grouped(none)}, where that is not above zero")}", n + 1,
                        still: "the values it is measured from are not above zero");
                }
                case "stochastic":
                {
                    var (smoothed, signal) = (Whole("smoothed"), Whole("signal"));
                    var lowest = Windowed(Array.ConvertAll(_rows, r => r.Low), n, held => held.Min());
                    var range = Both(Windowed(Array.ConvertAll(_rows, r => r.High), n, held => held.Max()), lowest, (high, low) => high == low ? null : high - low);
                    var k = Weighed(Both(Both(_closes, lowest, (value, low) => value - low), range, (above, whole) => 100 * above / whole), Evenly(smoothed));
                    var (name, key) = ($"Stochastic {n}, {smoothed}, {signal}", $"stochastic-{n}-{smoothed}-{signal}");
                    return Apart(name, [OutOf100(key, $"%K {n}, {smoothed}", k), OutOf100($"{key}-signal", $"%D {signal}", Weighed(k, Evenly(signal)))],
                        $"is where the close stands between the lowest low and the highest high of the last {n} {_candles}, from 0 to 100, averaged over {smoothed} (%K), and that over {signal} (%D)",
                        n + smoothed - 1, Levels(name, 20, 80), "the prices do not move");
                }
                case "averageTrueRange":
                {
                    var before = Earlier(_closes, 1);
                    var ranges = _rows.Select((r, i) => r is not { High: { } high, Low: { } low } ? (double?)null
                        : before[i] is { } close ? Math.Max(high - low, Math.Max(Math.Abs(high - close), Math.Abs(low - close))) : high - low).ToArray();
                    return Apart($"ATR {n}", [new Part($"atr-{n}", $"ATR {n}", Begun(ranges, n, Wilder(n)), FromZero: false)],
                        $"is the range of each of the {_candles}, the gap from the close before it included, averaged over {n} as Wilder did", n);
                }
                case "volumeWeightedPrice":
                    return Over(neverRestarts ? "Anchored VWAP" : "VWAP", neverRestarts ? "vwap-anchored" : "vwap", WeighedByVolume(neverRestarts),
                        $"is the mean of high, low and close weighed by volume, added up from {(neverRestarts ? "the first row" : "the start of each day")}", 0, addsUp: true);
                case "onBalanceVolume":
                {
                    var before = Earlier(_closes, 1);
                    return AddedUp("OBV", "obv", (r, i) => r is { Close: { } close, Volume: { } volume } && (i == 0 ? close : before[i]) is { } from
                            ? close > from ? volume : close < from ? -volume : 0 : null,
                        "adds the volume where the close is above the one before it and takes it off where it is below, from 0 at the first row");
                }
                default:
                    return AddedUp("A/D", "ad", (r, _) => r is { High: { } h, Low: { } l, Close: { } c, Volume: { } v } ? h == l ? 0 : (c - l - (h - c)) / (h - l) * v : null,
                        "adds each row's volume by where its close stands in its range, from all of it at the high to all of it taken off at the low");
            }
        }

        private (string Short, double?[] Values, string How) Average(string kind, int n)
        {
            var last = $"is the mean of the last {n} {_values}";
            return kind switch
            {
                "simpleAverage" => ("SMA", Weighed(_closes, Evenly(n)), last),
                "weightedAverage" => ("WMA", Weighed(_closes, [.. Enumerable.Range(1, n).Select(i => (double)i)]), $"{last}, the latest weighed {n} times and the earliest once"),
                "triangularAverage" => ("TMA", Weighed(_closes, [.. Enumerable.Range(0, n).Select(i => (double)Math.Min(i + 1, n - i))]), $"{last}, the middle weighed most and the ends once"),
                _ => ("EMA", Begun(_closes, n, Exponential(n)), $"goes 2/{n + 1} of the way from itself to each of the {_values}, begun at the mean of the first {n}"),
            };
        }

        private double?[] WeighedByVolume(bool neverRestarts)
        {
            var (traded, volume, day, lost) = (0.0, 0.0, double.NaN, false);
            return Array.ConvertAll(_rows, r =>
            {
                if (!neverRestarts && Math.Floor(r.X) != day)
                    (traded, volume, day, lost) = (0, 0, Math.Floor(r.X), false);
                if (r is { High: { } h, Low: { } l, Close: { } c, Volume: { } v })
                {
                    traded += (h + l + c) / 3 * v;
                    volume += v;
                }
                else
                    lost = true;
                return lost || volume == 0 ? (double?)null : traded / volume;
            });
        }

        // What each row adds, added up along the axis until a row that lacks a figure.
        private Indicator AddedUp(string name, string key, Func<Row, int, double?> of, string how)
        {
            double? sum = 0;
            return Apart(name, [new Part(key, name, _rows.Select((r, i) => sum += of(r, i)).ToArray(), "#,##0", false)], how, 0, addsUp: true);
        }

        // A line on the axis the series is read on.
        private Indicator Over(string name, string key, double?[] values, string how, int needs, SeriesInterval? interval = null, bool addsUp = false) =>
            new(name, [Line(new Part(key, name, values)) with { Panel = _of.Panel, Axis = _of.Axis, FromZero = _of.ReachesZero, Interval = interval }], [], new Dictionary<string, double>(), NoteOf(name, how, values, needs, FirstLacks, addsUp));

        // Lines, and bars, in a panel of the indicator's own.
        private Indicator Apart(string name, IReadOnlyList<Part> parts, string how, int needs, IReadOnlyList<ReferenceLine>? lines = null, string still = FirstLacks, bool addsUp = false) =>
            new(name, [.. parts.Select(p => Line(p) with { Panel = name })], lines ?? [], new Dictionary<string, double> { [name] = PanelHeight }, NoteOf(name, how, parts[0].Values, needs, still, addsUp));

        // Where the first value of a column stands: past its end where it has none.
        private static int Begins(double?[] values) => values.TakeWhile(v => v is null).Count();

        private ChartSeries Line(Part p)
        {
            // What it needs before its first value is no gap in it, so its points begin there.
            var line = ChartSeries.Of($"{_of.Id}/{p.Key}", p.Name, p.Kind, _rows.Select((r, i) => new ChartPoint(r.X, p.Values[i])).Skip(Begins(p.Values))) with
            {
                FromZero = p.FromZero,
                // What is computed from a forecast is one too (ADR-0812).
                Forecasts = _of.Forecasts,
            };
            return p.FormatCode is { } code ? line with { FormatCode = code }
                : _of.Format is not null || _of.FormatScript is not null ? line with { Format = _of.Format, FormatScript = _of.FormatScript }
                : line with { FormatCode = _of.FormatCode ?? _places.Value };
        }

        // What it is, and where it has no value: `needs` is how many values in a row it is computed over, and `still` why there is none where they are there.
        private string NoteOf(string name, string how, double?[] values, int needs, string still, bool addsUp)
        {
            if (values.All(v => v is null))
            {
                var held = Longest(_closes);
                return held >= Math.Max(needs, 1) ? $"{name} has no value: {still}."
                    : $"{name} has no value: it needs {Grouped(Math.Max(needs, 1))} {_values} in a row, and there {(held == 1 ? "is" : "are")} {Grouped(held)}.";
            }
            var lacking = _rows.Count(r => r.Close is null || (addsUp && r.Volume is null));
            return $"{name} {how}.{(lacking == 0 ? "" : $" {Grouped(lacking)} {(lacking == 1 ? "row lacks" : "rows lack")} a figure, and {(addsUp ? "nothing is added up after one" : "it begins again after one")}.")}";
        }

        private static Part OutOf100(string key, string name, double?[] values) => new(key, name, values, "0.0", false);

        private static ReferenceLine[] Levels(string panel, double low, double high) =>
            [new ReferenceLine("Overbought") { At = high, Panel = panel }, new ReferenceLine("Oversold") { At = low, Panel = panel }];

        private static double[] Evenly(int n) => [.. Enumerable.Repeat(1.0, n)];

        private static Func<double, double, double> Exponential(int n) => (before, value) => before + 2.0 / (n + 1) * (value - before);

        private static Func<double, double, double> Wilder(int n) => (before, value) => (before * (n - 1) + value) / n;

        // What `of` makes of two columns' values where both are there.
        private static double?[] Both(double?[] a, double?[] b, Func<double, double, double?> of) => [.. a.Select((v, i) => v is { } x && b[i] is { } y ? of(x, y) : null)];

        // The value `n` before each, where none between them is missing.
        private static double?[] Earlier(double?[] values, int n) => Windowed(values, n + 1, held => held.Peek());

        // What `of` makes of the last `n` values at each position, where all of them are there.
        private static double?[] Windowed(double?[] values, int n, Func<Queue<double>, double> of)
        {
            var run = new Queue<double>();
            return Array.ConvertAll(values, v =>
            {
                if (v is not { } value)
                {
                    run.Clear();
                    return (double?)null;
                }
                run.Enqueue(value);
                if (run.Count > n) run.Dequeue();
                return run.Count < n ? null : of(run);
            });
        }

        private static double?[] Weighed(double?[] values, double[] weights)
        {
            var whole = weights.Sum();
            return Windowed(values, weights.Length, held =>
            {
                var (sum, i) = (0.0, 0);
                foreach (var v in held) sum += v * weights[i++];
                return sum / whole;
            });
        }

        // An average each value moves on from where it was, begun at the mean of the first `n` in a row.
        private static double?[] Begun(double?[] values, int n, Func<double, double, double> next)
        {
            var (held, sum, average) = (0, 0.0, 0.0);
            return Array.ConvertAll(values, v =>
            {
                if (v is not { } value)
                {
                    (held, sum) = (0, 0);
                    return (double?)null;
                }
                held++;
                if (held <= n)
                {
                    sum += value;
                    average = sum / n;
                }
                else
                    average = next(average, value);
                return held < n ? null : average;
            });
        }

        private static int Longest(double?[] values)
        {
            var (most, run) = (0, 0);
            foreach (var v in values)
            {
                run = v is null ? 0 : run + 1;
                most = Math.Max(most, run);
            }
            return most;
        }

        // What an indicator is computed over, in order: the rows of the data, or the candles a Price Range is merged to, each at its last row.
        private static Row[] RowsOf(ChartSeries of)
        {
            if (of.Kind != SeriesKind.PriceRange)
                return [.. of.Points.OrderBy(p => p.X).Select(p => new Row(p.X, p.Y?.ToDouble()))];
            if (of.MergeTo is { } period and not CandlePeriod.Row)
                return [.. PriceRanges.Candles(of, double.NegativeInfinity, double.PositiveInfinity, period).Select(c => new Row(c.To, c.Close, c.High, c.Low, c.Volume))];
            var hasOpen = PriceRanges.HasOpen(of);
            return [.. of.Bars.Select(b => PriceRanges.Whole(b, hasOpen) ? new Row(b.X, b.Close?.ToDouble(), b.High?.ToDouble(), b.Low?.ToDouble(), b.Volume?.ToDouble()) : new Row(b.X, null))];
        }
    }
}
