using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Stands in for a price feed: an invented price that moves four times in each of its minutes.</summary>
public sealed class PriceFeed
{
    private const int TicksAMinute = 4;
    private static readonly DateTime Open = new(2026, 6, 11, 8, 52, 0);

    private int _ticks = 90 * TicksAMinute - 1;

    /// <summary>The hour and a half before the feed is listened to, a price a minute.</summary>
    public IEnumerable<ChartPoint> SoFar() => Enumerable.Range(0, 90).Select(minute => At(minute * TicksAMinute + TicksAMinute - 1));

    /// <summary>The next price: of the minute under way, or the first of the one after it.</summary>
    public ChartPoint Next() => At(++_ticks);

    private static ChartPoint At(int tick) => new(ChartAxis.PositionOf(Open.AddMinutes(tick / TicksAMinute)), Price(tick / (double)TicksAMinute));

    // In whole cents, held as the decimals they are: 101.50 keeps its nought.
    private static decimal Price(double at) =>
        (int)Math.Round(100 * (101.2 + 0.9 * Math.Sin(at / 17) + 0.35 * Math.Sin(at / 4.3) + 0.12 * Math.Sin(at * 2.7))) * 0.01m;
}
