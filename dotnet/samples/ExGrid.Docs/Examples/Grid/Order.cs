using System.Globalization;

namespace ExGrid.Docs.Examples.Grid;

/// <summary>An order being entered: a new one has only its id.</summary>
public sealed record Order(int Id, string? Instrument = null, string? Trader = null, int? Quantity = null, decimal? Price = null)
{
    private static readonly string[] Instruments = ["UST 10Y", "Bund 5Y", "Gilt 30Y", "JGB 10Y", "iTraxx Main", "CDX IG"];
    private static readonly string[] Traders = ["Ishikawa", "Novak", "Osei", "Laurent"];

    /// <summary>Twenty orders, the same on every call.</summary>
    public static Order[] Sample() => [.. Enumerable.Range(0, 20).Select(i =>
        new Order(i + 1, Instruments[i % 6], Traders[i % 4], (i % 7 + 1) * 5_000, 95 + (i * 37 % 90) / 10m))];

    /// <summary>The order with one value typed, or null where the text is not one the column holds.</summary>
    public Order? With(string column, string text) => column switch
    {
        "Instrument" => this with { Instrument = text },
        "Trader" => this with { Trader = text },
        "Quantity" when int.TryParse(text, NumberStyles.Number, CultureInfo.InvariantCulture, out var quantity) => this with { Quantity = quantity },
        "Price" when decimal.TryParse(text, NumberStyles.Number, CultureInfo.InvariantCulture, out var price) => this with { Price = price },
        _ => null,
    };
}
