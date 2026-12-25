namespace ExGrid.Docs.Examples.Grid;

/// <summary>An order on a desk's ticket. A filled one takes no more changes to whether it is live.</summary>
public sealed record DeskOrder(int Id, string Instrument, string? Side, string? Venue, int? Quantity, decimal? Limit, bool? Live, bool Filled = false)
{
    /// <summary>The venues that trade an instrument.</summary>
    public IReadOnlyList<string> Venues => Instrument switch
    {
        "ES Mar" or "SPX Dec" => ["CBOE", "CME"],
        "Bund 5Y" or "Gilt 30Y" => ["BGC", "Eurex", "Tradeweb"],
        _ => ["Bloomberg", "BrokerTec", "MarketAxess", "Tradeweb"],
    };

    /// <summary>Eight orders, the same on every call.</summary>
    public static List<DeskOrder> Sample() =>
    [
        new(1, "UST 10Y", "Buy", "BrokerTec", 5_000, 98.52m, true),
        new(2, "Bund 5Y", "Sell", "Eurex", 2_500, 101.07m, false),
        new(3, "Gilt 30Y", "Buy", "Tradeweb", 1_200, 87.4m, false, Filled: true),
        new(4, "ES Mar", "Sell short", "CME", 300, 6012.25m, true),
        new(5, "CDX IG", "Buy to cover", "Bloomberg", 3_000, 52.1m, true),
        new(6, "SPX Dec", null, null, null, null, null),
        new(7, "UST 2Y", null, null, null, null, null),
        new(8, "JGB 10Y", null, null, null, null, null),
    ];
}
