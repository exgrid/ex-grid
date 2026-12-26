using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Two years of an invented index's sessions, and what may be computed along them.</summary>
public static class IndexIndicators
{
    private static readonly ChartSeries Index = ChartSeries.Candles("index", "Index",
        IndexSessions.All.Select(s => new PriceBar(s.Date.DayNumber, s.Open, s.High, s.Low, s.Close, s.Volume))) with { FormatCode = "#,##0.00" };

    /// <summary>Each indicator the page offers, computed over all two years however few of them are shown.</summary>
    public static readonly IReadOnlyList<Indicator> All =
    [
        Indicator.SimpleAverage(Index, 25), Indicator.ExponentialAverage(Index, 75), Indicator.BollingerBands(Index),
        Indicator.Rsi(Index), Indicator.Macd(Index), Indicator.Stochastic(Index), Indicator.AverageTrueRange(Index), Indicator.OnBalanceVolume(Index),
    ];

    /// <summary>The names of those a page opens with.</summary>
    public static readonly IReadOnlyCollection<string> AtFirst = ["SMA 25", "Bollinger 20, 2", "RSI 14", "MACD 12, 26, 9"];

    /// <summary>The index with the indicators chosen: their series after it, their lines, and their notes.</summary>
    public static ChartDefinition Chart(IReadOnlyCollection<string> chosen)
    {
        var shown = All.Where(i => chosen.Contains(i.Name)).ToList();
        return new ChartDefinition(ChartAxis.Dates("Date") with { Packed = true }, [Index, .. shown.SelectMany(i => i.Series)], [.. shown.Select(i => i.Note)])
        {
            ReferenceLines = [.. shown.SelectMany(i => i.ReferenceLines)],
            PanelHeights = shown.SelectMany(i => i.PanelHeights).ToDictionary(),
            PanelScales = shown.SelectMany(i => i.PanelScales).ToDictionary(),
            // What lies over the index keeps its colour, whichever of the others are chosen.
            FirstKeys = [Index.EffectiveKeys, .. All.SelectMany(i => i.Series).Where(s => s.Panel == Index.Panel).Select(s => s.EffectiveKeys)],
        };
    }
}
