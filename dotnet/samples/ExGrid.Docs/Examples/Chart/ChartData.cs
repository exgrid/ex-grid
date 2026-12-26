using System.Globalization;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Fixed sample values the chart Examples draw. Nothing here is computed from a model: an application hands its own.</summary>
public static class ChartData
{
    private static readonly DateOnly Start = new(2026, 10, 30);

    private static string Money(object v) => Convert.ToDecimal(v, CultureInfo.InvariantCulture).ToString("N2", CultureInfo.InvariantCulture);

    private static string Percent(object v) => Convert.ToDecimal(v, CultureInfo.InvariantCulture).ToString("P2", CultureInfo.InvariantCulture);

    /// <summary>An exposure profile: a hump of expected exposure over ten years, monthly, before and after a trade.</summary>
    public static IReadOnlyList<ChartSeries> Exposure()
    {
        var dates = Enumerable.Range(0, 121).Select(m => Start.AddMonths(m)).ToList();
        decimal Hump(int m, double scale) =>
            (decimal)Math.Round(scale * Math.Sin(Math.PI * m / 120.0) * (1 + 0.6 * Math.Exp(-Math.Pow((m - 36) / 18.0, 2))), 2);
        ChartSeries Series(string id, string name, string key, double scale, bool negative = false) =>
            ChartSeries.Of(id, name, SeriesKind.Level,
                dates.Select((d, m) => new ChartPoint(d.DayNumber, ChartValue.Of(negative ? -Hump(m, scale) : Hump(m, scale)))))
            with { Keys = new AppearanceKeys(key), Format = Money };
        return
        [
            Series("epe-before", "EPE · Before", "Before", 10),
            Series("epe-after", "EPE · After", "After", 7),
            Series("ene-before", "ENE · Before", "Before", 6, negative: true) with { Panel = "ENE" },
            Series("ene-after", "ENE · After", "After", 4, negative: true) with { Panel = "ENE" },
        ];
    }

    /// <summary>The tenors of a curve, in years, and their names on the axis.</summary>
    public static readonly (double Years, string Name)[] Tenors =
        [(0.5, "6M"), (1, "1Y"), (2, "2Y"), (3, "3Y"), (5, "5Y"), (7, "7Y"), (10, "10Y")];

    /// <summary>An axis of tenors in years, labelled with their names.</summary>
    public static ChartAxis TenorAxis() => ChartAxis.Numbers("Tenor") with { Named = [.. Tenors] };

    /// <summary>A hazard rate, which holds over each interval up to its tenor: drawn as steps.</summary>
    public static ChartSeries Hazard() =>
        ChartSeries.Of("hazard", "Hazard rate", SeriesKind.RateOverInterval,
            [new(0, null), new(0.5, 0.0110m), new(1, 0.0125m), new(2, 0.0150m), new(3, 0.0170m), new(5, 0.0190m), new(7, 0.0205m), new(10, 0.0210m)])
        with { Format = Percent };

    /// <summary>Zero rates quoted at the tenors, a 3Y quote missing.</summary>
    public static ChartSeries Quotes() =>
        ChartSeries.Of("zero-quoted", "Zero rate", SeriesKind.Level,
            [new(0.5, 0.0301m), new(1, 0.0312m), new(2, 0.0325m), new(3, null), new(5, 0.0342m), new(7, 0.0351m), new(10, 0.0360m)])
        with { Keys = new AppearanceKeys("Zero", null, "circle"), Format = Percent, FromZero = false };

    /// <summary>
    /// The same curve as the application's analytics evaluated it, every month: declared Interpolated, with
    /// the method of each Segment. The values are the analytics'; the chart only draws them.
    /// </summary>
    public static ChartSeries Curve() =>
        ChartSeries.Of("zero-curve", "Zero rate", SeriesKind.Level,
            Enumerable.Range(6, 115).Select(m => m / 12.0).Select(t => new ChartPoint(t, ChartValue.Of(Math.Round(0.0290 + 0.0021 * Math.Log(1 + t * 3), 5)))))
        with
        {
            Keys = new AppearanceKeys("Zero"),
            Format = Percent,
            FromZero = false,
            Interpolated = true,
            Segments = [new Segment(0.5, 2, "linear on zero rates"), new Segment(2, 10, "log-linear on discount factors")],
        };

    /// <summary>CVA by bucket, the buckets widening from quarters to years: an amount per period, drawn per year.</summary>
    public static ChartSeries CvaByBucket() =>
        ChartSeries.Of("cva", "CVA", SeriesKind.AmountPerPeriod,
            [new(0, null), new(0.25, 300m), new(0.5, 290m), new(1, 560m), new(2, 1_050m), new(3, 980m), new(5, 1_800m), new(10, 3_900m)])
        with { Format = Money };

    /// <summary>Six trading desks, the bars' names.</summary>
    public static readonly string[] Desks = ["Rates", "FX", "Credit", "Equities", "Commodities", "XVA"];

    /// <summary>One amount a name, in USD millions: a null is one that has not reported, and draws no bar.</summary>
    private static ChartSeries Amounts(string id, string name, decimal?[] values) =>
        ChartSeries.Of(id, name, SeriesKind.Amount, values.Select((v, i) => new ChartPoint(i, v is { } held ? ChartValue.Of(held) : null)))
        with { FormatCode = "#,##0.0" };

    /// <summary>The month's P&amp;L beside its budget, two amounts a desk.</summary>
    public static IReadOnlyList<ChartSeries> ActualAndBudget() =>
    [
        Amounts("actual", "Actual", [18.4m, 9.2m, -6.3m, 12.7m, 4.1m, -2.5m]),
        Amounts("budget", "Budget", [15.0m, 10.0m, 5.0m, 11.0m, 6.0m, 0.0m]),
    ];

    /// <summary>What the same P&amp;L came from, stacked: Commodities' vega is missing, so that stack has no total.</summary>
    public static IReadOnlyList<ChartSeries> Explained() =>
    [
        Amounts("carry", "Carry", [5.2m, 1.1m, 3.4m, 0.6m, 0.9m, 1.2m]) with { Stack = "P&L" },
        Amounts("delta", "Delta", [9.8m, 6.4m, -11.2m, 8.9m, 3.2m, -4.6m]) with { Stack = "P&L" },
        Amounts("vega", "Vega", [3.4m, 1.7m, 1.5m, 3.2m, null, 0.9m]) with { Stack = "P&L" },
    ];

    /// <summary>What is outstanding in each currency, by product, in USD billions.</summary>
    public static IReadOnlyList<ChartSeries> NotionalByCurrency() =>
    [
        Amounts("swaps", "Swaps", [820m, 640m, 310m, 280m, 120m]) with { Stack = "Notional", FormatCode = "#,##0" },
        Amounts("options", "Options", [410m, 280m, 150m, 110m, 35m]) with { Stack = "Notional", FormatCode = "#,##0" },
        Amounts("futures", "Futures", [260m, 190m, 95m, 40m, 20m]) with { Stack = "Notional", FormatCode = "#,##0" },
    ];

    /// <summary>The currencies, the bars' names.</summary>
    public static readonly string[] Currencies = ["USD", "EUR", "GBP", "JPY", "CHF"];

    /// <summary>Three figures of each desk, a panel each.</summary>
    public static IReadOnlyList<ChartSeries> FiguresByDesk() =>
    [
        Amounts("pnl", "P&L", [18.4m, 9.2m, -6.3m, 12.7m, 4.1m, -2.5m]) with { Panel = "P&L" },
        Amounts("var", "VaR", [6.1m, 3.2m, 4.8m, 5.5m, 2.2m, 1.4m]) with { Panel = "VaR" },
        Amounts("notional", "Notional", [1840m, 960m, 420m, 610m, 300m, 220m]) with { Panel = "Notional", FormatCode = "#,##0" },
    ];

    /// <summary>From one day's value of a book to the next, the steps' names.</summary>
    public static readonly string[] ExplainSteps = ["Yesterday", "Trades", "Delta", "Gamma", "Vega", "Theta", "Today"];

    /// <summary>What moved the book's value, in USD millions, between two values handed in: the steps leave 1.5 unexplained.</summary>
    public static ChartSeries NpvExplain() =>
        ChartSeries.Of("npv", "NPV", SeriesKind.Change,
        [
            new(0, 100.0m) { Part = WalkPart.Total },
            new(1, 9.5m), new(2, 14.2m), new(3, 3.1m), new(4, -8.4m), new(5, -5.2m),
            new(6, 114.7m) { Part = WalkPart.Total },
        ])
        with { FormatCode = "#,##0.0" };

    /// <summary>The desks, and after them the firm they make up.</summary>
    public static readonly string[] DesksAndFirm = [.. Desks, "Firm"];

    /// <summary>Each desk's P&amp;L as its step to the firm's, which the chart adds up.</summary>
    public static ChartSeries DesksToFirm() =>
        ChartSeries.Of("pnl", "P&L", SeriesKind.Change,
        [
            new(0, 18.4m), new(1, 9.2m), new(2, -6.3m), new(3, 12.7m), new(4, 4.1m), new(5, -2.5m),
            new(6, null) { Part = WalkPart.Sum },
        ])
        with { FormatCode = "#,##0.0" };

    /// <summary>Twelve counterparties, the greatest exposure first.</summary>
    public static readonly string[] Counterparties =
    [
        "Northern Reserve Bank", "Harbour Pension Fund", "Alder Insurance Group", "Sable Energy Trading",
        "Kestrel Shipping Lines", "Meridian Clearing House", "Union of Municipal Lenders", "Lark Aviation Leasing",
        "Granite Infrastructure Partners", "Tidewater Utilities", "Orchard Food Holdings", "Willow Real Estate Trust",
    ];

    /// <summary>Five quarters of months: each month's own name, and the year and the quarter it stands in.</summary>
    public static readonly (string Year, string Quarter, string Month)[] Months =
    [
        ("2025", "Q4", "Oct"), ("2025", "Q4", "Nov"), ("2025", "Q4", "Dec"),
        ("2026", "Q1", "Jan"), ("2026", "Q1", "Feb"), ("2026", "Q1", "Mar"),
        ("2026", "Q2", "Apr"), ("2026", "Q2", "May"), ("2026", "Q2", "Jun"),
        ("2026", "Q3", "Jul"), ("2026", "Q3", "Aug"), ("2026", "Q3", "Sep"),
        ("2026", "Q4", "Oct"), ("2026", "Q4", "Nov"), ("2026", "Q4", "Dec"),
    ];

    /// <summary>One amount a month, in USD millions.</summary>
    public static IReadOnlyList<ChartSeries> PnlByMonth() =>
        [Amounts("pnl", "P&L", [6.1m, 3.3m, 1.2m, 2.9m, 4.8m, 5.5m, -3.1m, -0.9m, 2.4m, 3.7m, 4.9m, 1.8m, 0.4m, 5.2m, 6.6m])];

    /// <summary>The books, and the desk each belongs to: Treasury is a book of no desk.</summary>
    public static readonly (string? Desk, string Book)[] Books =
    [
        ("Rates", "USD Swaps"), ("Rates", "EUR Swaps"), ("Rates", "Inflation"),
        ("Credit", "Investment Grade"), ("Credit", "High Yield"), ("Credit", "Emerging Markets"),
        ("FX", "Spot and Forwards"), ("FX", "Options"),
        (null, "Treasury"),
    ];

    /// <summary>One amount a book beside its budget, in USD millions.</summary>
    public static IReadOnlyList<ChartSeries> PnlByBook() =>
    [
        Amounts("actual", "Actual", [9.8m, 6.4m, 2.2m, 3.1m, -8.2m, -1.2m, 5.6m, 3.6m, 1.4m]),
        Amounts("budget", "Budget", [7.0m, 6.0m, 2.0m, 2.5m, 1.5m, 1.0m, 6.0m, 4.0m, 1.0m]),
    ];

    /// <summary>What each counterparty owes beside the collateral held against it, in USD millions.</summary>
    public static IReadOnlyList<ChartSeries> ExposureAndCollateral() =>
    [
        Amounts("exposure", "Exposure", [412m, 388m, 351m, 340m, 322m, 298m, 271m, 254m, 231m, 214m, 190m, 174m]) with { FormatCode = "#,##0" },
        Amounts("collateral", "Collateral", [380m, 120m, 300m, 340m, 90m, 298m, 0m, 60m, 45m, 200m, 25m, 110m]) with { FormatCode = "#,##0" },
    ];
}
