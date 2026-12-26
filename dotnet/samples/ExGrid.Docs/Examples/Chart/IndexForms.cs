using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Two years of an invented index's sessions, as candles and in the other forms a price is drawn in.</summary>
public static class IndexForms
{
    private static readonly ChartSeries Index = ChartSeries.Candles("index", "Index",
        IndexSessions.All.Select(s => new PriceBar(s.Date.DayNumber, s.Open, s.High, s.Low, s.Close))) with { FormatCode = "#,##0" };

    /// <summary>The forms the page offers.</summary>
    public static readonly IReadOnlyList<string> Names = ["Candles", "Heikin-Ashi", "Renko", "Point and Figure"];

    /// <summary>The boxes it offers for bricks and columns; null for the one chosen from the data.</summary>
    public static readonly IReadOnlyList<decimal?> Boxes = [null, 250, 500, 1_000];

    /// <summary>Whether a form is made of boxes, and so takes one.</summary>
    public static bool TakesABox(string name) => name is "Renko" or "Point and Figure";

    /// <summary>The index in one of the forms: the form's series in the place of its own, and the form's note.</summary>
    public static ChartDefinition Chart(string name, decimal? box)
    {
        ChartValue? size = box is { } said ? said : null;
        var form = name switch
        {
            "Heikin-Ashi" => PriceForm.HeikinAshi(Index),
            "Renko" => PriceForm.Renko(Index, size),
            "Point and Figure" => PriceForm.PointAndFigure(Index, size, reversal: 3),
            _ => null,
        };
        return new ChartDefinition(ChartAxis.Dates("Date") with { Packed = true, Navigator = true }, [form?.Series ?? Index], form is null ? [] : [form.Note]);
    }

    /// <summary>What is shown at first: the last six months of candles, and all two years of bricks and columns, which leave out what does not move.</summary>
    public static ChartRange? Range(string name) => TakesABox(name) ? null : ChartRange.Last(ChartPeriod.Months(6));
}
