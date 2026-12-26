using System.Globalization;

namespace ExChart.Engine;

/// <summary>One row of an order book: an order, or all of those at a price.</summary>
/// <param name="Price">The price.</param>
/// <param name="Quantity">What is bid or offered at it; null where that is not known, whose row is left out and counted.</param>
public readonly record struct DepthRow(ChartValue Price, ChartValue? Quantity);

/// <summary>
/// The depth of an order book (ADR-0944): at each price, what is bid there or higher, or offered there or lower, added up from the best one. The chart adds
/// up nothing on its own: a Consumer asks for one here, explicitly, and puts its <see cref="Series"/>, its <see cref="ReferenceLines"/> and its
/// <see cref="Note"/> into a chart whose axis is of numbers.
/// </summary>
// Held to the Script Core's market-depth.ts by the shared cases in tests/cases/chart/market-depth.json.
public sealed class MarketDepth
{
    private MarketDepth(IReadOnlyList<ChartSeries> series, IReadOnlyList<ReferenceLine> lines, string note) => (Series, ReferenceLines, Note) = (series, lines, note);

    /// <summary>The bids and the asks, each an area in stairs from zero, with the identities <c>id/bids</c> and <c>id/asks</c>; a side with no rows has none.</summary>
    public IReadOnlyList<ChartSeries> Series { get; }

    /// <summary>Where the middle between the best two prices is, where there are both.</summary>
    public IReadOnlyList<ReferenceLine> ReferenceLines { get; }

    /// <summary>What the heights are, the best prices and what is not drawn, in one line of the chart's Notes.</summary>
    public string Note { get; }

    /// <summary>The depth of the book of <paramref name="bids"/> and <paramref name="asks"/>.</summary>
    /// <param name="id">What the identities of its series begin with.</param>
    /// <param name="name">What it is called: <c>BTC-USD</c>, for <c>BTC-USD bids</c> and <c>BTC-USD asks</c>.</param>
    /// <param name="bids">What is bid, in any order; rows at one price are added up.</param>
    /// <param name="asks">What is offered.</param>
    /// <param name="within">How far from the best price of its side a price may lie and be drawn, as a share of it: 0.02 for two percent; null for every price.</param>
    /// <param name="formatCode">The Excel format code its quantities are written with, if any.</param>
    /// <exception cref="ArgumentException">A quantity is below zero, or <paramref name="within"/> is no share between 0 and 1.</exception>
    public static MarketDepth Of(string id, string name, IReadOnlyList<DepthRow> bids, IReadOnlyList<DepthRow> asks, double? within = null, string? formatCode = null)
    {
        ArgumentNullException.ThrowIfNull(id);
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(bids);
        ArgumentNullException.ThrowIfNull(asks);
        var sides = new List<Side>();
        foreach (var (isBid, rows) in new[] { (true, bids), (false, asks) })
        {
            var side = SideOf(isBid, rows, within, out var refusal);
            if (refusal is not null)
                throw new ArgumentException($"'{name}' {refusal}");
            if (side is not null)
                sides.Add(side);
        }
        return new MarketDepth(
            [.. sides.Select(side => side.Drawn(new ChartSeries { Id = $"{id}/{NameOf(side.IsBid)}", Name = $"{name} {NameOf(side.IsBid)}", Kind = SeriesKind.Level, FormatCode = formatCode }))],
            MiddleOf(sides), NoteOf(name, sides, within));
    }

    /// <summary>One side added up: what is bid or offered at each price or a better one, in the order of the prices; the best; and how many prices are further out than the ones drawn, and rows hold no quantity.</summary>
    internal sealed record Side(bool IsBid, IReadOnlyList<ChartPoint> Points, ChartValue Best, int Beyond, int Lacking)
    {
        /// <summary><paramref name="series"/> with its points, as <see cref="AsSide"/> draws a side.</summary>
        public ChartSeries Drawn(ChartSeries series) => AsSide(series, IsBid) with { Points = Points };
    }

    /// <summary>A Level as a side of a book: an area of its own from zero, each price's quantity held to the next worse one's side.</summary>
    internal static ChartSeries AsSide(ChartSeries series, bool isBid) => series with { Stack = series.Id, Held = isBid ? StepSide.Preceding : StepSide.Following };

    private static string NameOf(bool isBid) => isBid ? "bids" : "asks";

    /// <summary>One side of a book added up from its best price; null where nothing is on it, or where it cannot be, which <paramref name="refusal"/> says.</summary>
    internal static Side? SideOf(bool isBid, IReadOnlyList<DepthRow> rows, double? within, out string? refusal)
    {
        refusal = null;
        if (within is { } share && !(share > 0 && share < 1))
        {
            refusal = $"is drawn within {share.ToString("R", CultureInfo.InvariantCulture)} of the best price: it is a share of it between 0 and 1, such as 0.02 for two percent.";
            return null;
        }
        var at = new Dictionary<double, (ChartValue Price, List<ChartValue> Quantities)>();
        var lacking = 0;
        foreach (var (price, held) in rows)
        {
            if (held is not { } quantity)
            {
                lacking++;
                continue;
            }
            if (quantity.ToDouble() < 0)
            {
                refusal = $"has {quantity.ToInvariantString()} in its {NameOf(isBid)} at {price.ToInvariantString()}: a quantity is not below zero, and the side is not said by its sign.";
                return null;
            }
            // A price whose orders are gone is sent with nothing at it.
            if (quantity.ToDouble() == 0)
                continue;
            if (!at.TryGetValue(price.ToDouble(), out var own))
                at[price.ToDouble()] = own = (price, []);
            own.Quantities.Add(quantity);
        }
        if (at.Count == 0)
            return null;
        var prices = (isBid ? at.Keys.OrderDescending() : at.Keys.Order()).ToList();
        var best = prices[0];
        // A hair beyond, so that a price that lies at the very end as it is written is not lost to a rounding.
        var reach = within is { } of ? Math.Abs(best) * of * (1 + 1e-12) : double.PositiveInfinity;
        var running = new ExactTotal();
        var points = new List<ChartPoint>();
        foreach (var x in prices.TakeWhile(p => Math.Abs(p - best) <= reach))
        {
            foreach (var q in at[x].Quantities)
                running.Add(q);
            points.Add(new ChartPoint(x, running.Value));
        }
        var beyond = prices.Count - points.Count;
        if (isBid)
            points.Reverse();
        return new Side(isBid, points, at[best].Price, beyond, lacking);
    }

    /// <summary>The line in the middle between the best bid and the best ask, where there are both.</summary>
    internal static IReadOnlyList<ReferenceLine> MiddleOf(IReadOnlyList<Side> sides)
    {
        if (BestOf(sides) is not ({ } bid, { } ask))
            return [];
        var at = Bars.ExactSum([bid, ask]).ToDouble() / 2;
        return [new ReferenceLine($"Middle {ChartValue.Of(at).ToInvariantString()}") { At = at, Axis = ReferenceAxis.Positions }];
    }

    private static (ChartValue? Bid, ChartValue? Ask) BestOf(IReadOnlyList<Side> sides) => (sides.FirstOrDefault(s => s.IsBid)?.Best, sides.FirstOrDefault(s => !s.IsBid)?.Best);

    /// <summary>What the Notes say of a book's depth, whose sides are <paramref name="sides"/>.</summary>
    internal static string NoteOf(string name, IReadOnlyList<Side> sides, double? within)
    {
        var (bid, ask) = BestOf(sides);
        if (sides.Count == 0)
            return $"{name}: nothing is bid or offered.";
        var parts = new List<string>
        {
            $"{name}: at each price, what is {(ask is null ? "bid at it or higher" : bid is null ? "offered at it or lower" : "bid at it or higher, or offered at it or lower")}, added up from the best one.",
        };
        if (bid is { } b && ask is { } a)
        {
            var spread = Bars.ExactSum([a, b.Negated]);
            var apart = spread.ToDouble();
            parts.Add($"Best bid {b.ToInvariantString()}, best ask {a.ToInvariantString()}, {(apart > 0 ? $"spread {spread.ToInvariantString()}" : apart == 0 ? "with no spread between them" : "which is lower: the book is crossed")}.");
        }
        else
            parts.Add(bid is { } alone ? $"Best bid {alone.ToInvariantString()}, and nothing is offered." : $"Best ask {ask!.Value.ToInvariantString()}, and nothing is bid.");
        var beyond = sides.Sum(s => s.Beyond);
        if (beyond > 0 && within is { } share)
            parts.Add($"Not drawn: {(beyond == 1 ? "1 price" : $"{Grouped(beyond)} prices")} further than {(share * 100).ToString("0.####", CultureInfo.InvariantCulture)}% from the best.");
        var lacking = sides.Sum(s => s.Lacking);
        if (lacking > 0)
            parts.Add($"Left out: {(lacking == 1 ? "1 row" : $"{Grouped(lacking)} rows")} with no quantity.");
        return string.Join(" ", parts);
    }

    private static string Grouped(int n) => n.ToString("N0", CultureInfo.InvariantCulture);
}
