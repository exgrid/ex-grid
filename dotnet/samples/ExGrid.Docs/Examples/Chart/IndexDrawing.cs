using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Half a year of an invented index's sessions, and what somebody has already drawn on them.</summary>
public static class IndexDrawing
{
    private static readonly PriceBar[] Bars =
        [.. IndexSessions.All.TakeLast(120).Select(s => new PriceBar(s.Date.DayNumber, s.Open, s.High, s.Low, s.Close))];

    /// <summary>The sessions, packed: a weekend takes no room.</summary>
    public static readonly ChartDefinition Definition = new(ChartAxis.Dates("Date") with { Packed = true },
        [ChartSeries.Candles("index", "Index", Bars) with { FormatCode = "#,##0.00" }]);

    /// <summary>What the page opens with: the first eight weeks of the climb from the lowest day measured, and a question at the day of October that fell the most.</summary>
    public static ChartSketches AtFirst()
    {
        var low = Bars.MinBy(b => b.Low!.Value.ToDouble())!;
        var high = Bars.Where(b => b.X > low.X && b.X < low.X + 56).MaxBy(b => b.High!.Value.ToDouble())!;
        var fall = Bars.Where(b => DateOnly.FromDayNumber((int)b.X).Month == 10).MinBy(b => b.Close!.Value.ToDouble() - b.Open!.Value.ToDouble())!;
        return new ChartSketches(new Sketch[]
        {
            new("1", SketchKind.Measure, At(low.X, low.Low)) { To = At(high.X, high.High) },
            new("2", SketchKind.Note, At(fall.X, fall.High)) { Text = "What happened here?", Tone = ReferenceTone.Negative },
        }.ToEquatableList());
    }

    private static SketchEnd At(double day, ChartValue? price) => new() { At = day, Value = price!.Value.ToDouble() };
}
