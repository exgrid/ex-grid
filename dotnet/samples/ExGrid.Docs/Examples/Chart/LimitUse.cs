using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>A credit limit raised in June, its use as a share of it, the exposure it is of, and a basis whose moves are in fractions of a basis point.</summary>
public static class LimitUse
{
    /// <summary>Each month's end: the exposure, the limit it is held to, and the basis.</summary>
    public static readonly (DateOnly Date, double Exposure, double Limit, double Basis)[] Months =
    [
        (new(2026, 1, 30), 4_150_000, 12_000_000, -0.00012), (new(2026, 2, 27), 5_320_000, 12_000_000, -0.00008),
        (new(2026, 3, 31), 6_050_000, 12_000_000, -0.00005), (new(2026, 4, 30), 8_410_000, 12_000_000, 0.00001),
        (new(2026, 5, 29), 9_980_000, 12_000_000, 0.00004), (new(2026, 6, 30), 9_240_000, 15_000_000, 0.00003),
        (new(2026, 7, 31), 10_760_000, 15_000_000, 0.00007), (new(2026, 8, 31), 11_890_000, 15_000_000, 0.00011),
        (new(2026, 9, 30), 12_705_000, 15_000_000, 0.00009),
    ];

    /// <summary>
    /// The share by "0%" on the left, the exposure in millions on the right, and the basis with no code, whose axis is
    /// written with the decimals its own step needs.
    /// </summary>
    public static readonly ChartDefinition Definition = new(ChartAxis.Dates("Month end") with { FormatCode = "mmm yy" },
    [
        Series("use", "Limit used", m => m.Exposure / m.Limit) with { Panel = "Limit", FormatCode = "0%" },
        Series("exposure", "Exposure", m => m.Exposure) with { Panel = "Limit", Axis = AxisSide.Right, FormatCode = "$#,##0,,\"M\"" },
        Series("basis", "Basis", m => m.Basis) with { Panel = "Basis" },
    ]);

    private static ChartSeries Series(string id, string name, Func<(DateOnly Date, double Exposure, double Limit, double Basis), double> value) =>
        ChartSeries.Of(id, name, SeriesKind.Level, Months.Select(m => new ChartPoint(m.Date.DayNumber, ChartValue.Of(value(m)))));
}
