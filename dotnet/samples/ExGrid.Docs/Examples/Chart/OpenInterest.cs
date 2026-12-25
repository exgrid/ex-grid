using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>How many options on an index are open at each strike, puts on one side of zero and calls on the other, and how far each input moves the value of a swap.</summary>
public static class OpenInterest
{
    private static readonly double[] Strikes = [5600, 5700, 5800, 5900, 6000, 6100, 6200, 6300, 6400, 6500];

    // Contracts open at each strike, by side and month of expiry.
    private static readonly (string Side, string Expiry, int[] Contracts)[] Open =
    [
        ("Put", "January", [8200, 11900, 17400, 21600, 26300, 14100, 6200, 2100, 700, 300]),
        ("Put", "March", [9700, 10800, 12600, 13900, 15200, 8400, 4100, 1900, 800, 400]),
        ("Call", "January", [200, 600, 1700, 4900, 13800, 19700, 24500, 18300, 12900, 7600]),
        ("Call", "March", [400, 900, 2100, 4300, 9600, 11800, 14700, 13100, 10900, 8800]),
    ];

    /// <summary>The same as a query gives it, a row a strike and side: every count is as it is, and none is below zero.</summary>
    public static readonly IChartData Table = MakeTable();

    /// <summary>The chart: the puts are mirrored, so their bars run the other way from zero.</summary>
    public static ChartDefinition Chart(bool byExpiry, bool across) => new(
        ChartAxis.Numbers("Strike") with { Down = !across },
        byExpiry
            ? [.. Open.Select(o => Side(o.Side, $"{o.Side}s, {o.Expiry}", i => o.Contracts[i]) with { Stack = o.Side })]
            : [.. new[] { "Put", "Call" }.Select(side => Side(side, $"{side}s", i => At(side, i)) with { PointLabels = new([LabelAt.All]) })]);

    private static readonly (string Input, decimal Low, decimal High)[] Inputs =
    [
        ("Swap curve, 10 bp", 9.1m, -8.8m), ("Counterparty's spread, 25 bp", 3.4m, -3.6m), ("Recovery rate, 10 points", -1.6m, 1.9m), ("Volatility, 1 point", 1.1m, -1.2m), ("Basis, 5 bp", -0.4m, 0.4m),
    ];

    /// <summary>A tornado chart: what the value would be with each input lowered and raised, the one that moves it most first.</summary>
    public static readonly ChartDefinition Tornado = new(ChartAxis.Categories([.. Inputs.Select(i => i.Input)]) with { Down = true },
    [
        ChartSeries.Between("value", "Value", Inputs.Select((input, x) => new ChartSpan(x, Today + input.Low, Today + input.High)), new("input lowered", "input raised")) with { FormatCode = "0.0" },
    ])
    {
        ReferenceLines = [new("Today") { At = (double)Today }],
    };

    private const decimal Today = 41.5m;

    /// <summary>What is said of the strikes whose bars are chosen.</summary>
    public static string Say(ChartSelection selection)
    {
        var strikes = selection.Points.Select(p => Array.FindIndex(Strikes, s => s.Equals(p.Row))).Where(i => i >= 0).Distinct().Order().ToList();
        return strikes.Count == 0 ? "Click a bar to compare the two sides at its strike." : string.Join(" ", strikes.Select(Compared));
    }

    private static string Compared(int i)
    {
        var (puts, calls) = (At("Put", i), At("Call", i));
        return $"At {Strikes[i]:#,##0} there are {puts:#,##0} puts and {calls:#,##0} calls open, " + (puts > calls ? $"{(double)puts / calls:0.0} puts to a call." : $"{(double)calls / puts:0.0} calls to a put.");
    }

    private static ChartSeries Side(string side, string name, Func<int, int> contracts) =>
        ChartSeries.Of(name, name, SeriesKind.Amount, Strikes.Select((strike, i) => new ChartPoint(strike, contracts(i)) { Row = strike })) with { FormatCode = "#,##0", Mirrored = side == "Put" };

    private static int At(string side, int strike) => Open.Where(o => o.Side == side).Sum(o => o.Contracts[strike]);

    private static IChartData MakeTable()
    {
        var rows = Strikes.SelectMany((strike, i) => new[] { "Put", "Call" }.Select(side => (Strike: strike, Side: side, Contracts: At(side, i)))).ToArray();
        return global::ExChart.Engine.ChartData.Of(
            ("strike", rows.Select(r => (object?)r.Strike).ToArray()),
            ("side", rows.Select(r => (object?)r.Side).ToArray()),
            ("contracts", rows.Select(r => (object?)r.Contracts).ToArray()));
    }
}
