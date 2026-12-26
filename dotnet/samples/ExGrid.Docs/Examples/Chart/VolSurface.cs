using ExChart.Engine;
using ExChart.Engine.Interpolation;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>A fixed FX volatility surface for the 3D Examples: five deltas by eight tenors, one quote missing.</summary>
public static class VolSurface
{
    /// <summary>The deltas across, as quoted.</summary>
    public static readonly string[] Deltas = ["10P", "25P", "ATM", "25C", "10C"];

    /// <summary>The tenors along, as quoted.</summary>
    public static readonly string[] Tenors = ["1W", "1M", "3M", "6M", "1Y", "2Y", "5Y", "10Y"];

    // Fixed sample quotes, in percent. 25C at 5Y has no quote, and is drawn as a hole.
    private static readonly double?[][] Quotes =
    [
        [12.89, 11.79, 11.29, 11.59, 12.39],
        [12.28, 11.17, 10.66, 10.97, 11.78],
        [11.82, 10.70, 10.18, 10.49, 11.32],
        [11.44, 10.31, 9.78, 10.10, 10.94],
        [11.22, 10.08, 9.53, 9.86, 10.73],
        [11.08, 9.92, 9.35, 9.69, 10.59],
        [11.62, 10.42, 9.80, null, 11.15],
        [12.82, 11.58, 10.92, 11.32, 12.38],
    ];

    // The quotes are in percent already: the sign is written after them, and multiplies nothing.
    private const string Percent = "0.00\"%\"";

    /// <summary>The quotes as a surface: tenors along, deltas across.</summary>
    public static SurfaceDefinition Quoted() =>
        new(SurfaceAxis.Of("Delta", Deltas), SurfaceAxis.Of("Tenor", Tenors),
            Quotes.Select(row => (IReadOnlyList<ChartValue?>)row.Select(v => v is { } x ? (ChartValue?)ChartValue.Of(x) : null).ToArray()).ToArray(),
            "Volatility") { ZFormatCode = Percent };

    /// <summary>The surface as it stood the day before: the short tenors lower, and the smile flatter to the calls.</summary>
    public static SurfaceCompared Yesterday() => new("Yesterday", Before.Select(row => (IReadOnlyList<ChartValue?>)row.Select(v => v is { } x ? (ChartValue?)ChartValue.Of(x) : null).ToArray()).ToArray());

    private static double?[][] Before => Quotes.Select((row, j) => row.Select((v, i) => v is { } x
        ? (double?)Math.Round(x + ((j < 3 ? -0.9 + 0.25 * j : 0.35) + (i > 2 ? 0.2 : -0.1)), 2) : null).ToArray()).ToArray();

    /// <summary>The surface of the day before as a capability would return it.</summary>
    public static IChartData TableBefore() => Rows(Before);

    /// <summary>The quotes as a capability would return them for a Chart Spec: a row a tenor and delta, the missing quote null.</summary>
    public static IChartData Table() => Rows(Quotes);

    private static IChartData Rows(double?[][] vols)
    {
        var rows = Tenors.SelectMany((tenor, j) => Deltas.Select((delta, i) => (tenor, delta, vols[j][i]))).ToArray();
        return global::ExChart.Engine.ChartData.Of(
            ("tenor", rows.Select(r => r.tenor).ToArray()),
            ("delta", rows.Select(r => r.delta).ToArray()),
            ("vol", rows.Select(r => (object?)r.Item3).ToArray()));
    }

    /// <summary>
    /// The quotes fitted by the page with a parabola across each tenor, by least squares, and drawn as a surface with the quotes beside it. One of them,
    /// 10P at 6M, came in from a stale page and stands off the others.
    /// </summary>
    public static SurfaceDefinition Fitted()
    {
        double[] deltas = [.. Enumerable.Range(0, 17).Select(i => 10.0 + 5 * i)];
        var came = Quotes.Select((row, j) => row.Select((v, i) => (j, i) == (3, 0) ? 12.60 : v).ToArray()).ToArray();
        return new SurfaceDefinition(
            SurfaceAxis.Of("Delta", deltas) with { Scale = AxisScale.Proportional },
            SurfaceAxis.Of("Tenor", Tenors),
            came.Select(row =>
            {
                var (a, b, c) = Parabola(row);
                return (IReadOnlyList<ChartValue?>)deltas.Select(d => (ChartValue?)ChartValue.Of(Math.Round(a + b * Away(d) + c * Away(d) * Away(d), 4))).ToArray();
            }).ToArray(),
            "Volatility", method: "a parabola across each tenor")
        {
            ZFormatCode = Percent,
            Quotes = [.. came.SelectMany((row, j) => row.SelectMany((v, i) => v is { } x ? new[] { new SurfaceQuote(DeltaValues[i], Tenors[j], ChartValue.Of(x), $"{Tenors[j]} {Deltas[i]}") } : []))],
            Levels = [new SurfaceLevel(ChartValue.Of(12.0), "Limit", ReferenceTone.Negative)],
        };
    }

    private static double Away(double delta) => (delta - 50) / 40;

    // The parabola a + bu + cu² nearest a tenor's quotes, from its three normal equations.
    private static (double A, double B, double C) Parabola(double?[] quotes)
    {
        var at = quotes.Select((v, i) => (U: Away(DeltaValues[i]), V: v)).Where(p => p.V is not null).ToArray();
        double Sum(Func<double, double> of) => at.Sum(p => of(p.U));
        double With(Func<double, double> of) => at.Sum(p => of(p.U) * p.V!.Value);
        double n = at.Length, s1 = Sum(u => u), s2 = Sum(u => u * u), s3 = Sum(u => u * u * u), s4 = Sum(u => u * u * u * u);
        double t0 = With(_ => 1), t1 = With(u => u), t2 = With(u => u * u);
        static double Det(double a, double b, double c, double d, double e, double f, double g, double h, double i) => a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
        var whole = Det(n, s1, s2, s1, s2, s3, s2, s3, s4);
        return (Det(t0, s1, s2, t1, s2, s3, t2, s3, s4) / whole, Det(n, t0, s2, s1, t1, s3, s2, t2, s4) / whole, Det(n, s1, t0, s1, s2, t1, s2, s3, t2) / whole);
    }

    private static readonly double[] DeltaValues = [10, 25, 50, 75, 90];
    private static readonly double[] TenorYears = [7 / 365.0, 1 / 12.0, 0.25, 0.5, 1, 2, 5, 10];

    /// <summary>
    /// The same quotes interpolated bilinearly by the page, with ExChart.Engine's Interpolation Helper,
    /// and handed in as a function the surface samples. The method is the page's, and is said as such.
    /// </summary>
    public static SurfaceDefinition Bilinear() =>
        SurfaceDefinition.Sampled(Interpolate.Bilinear(DeltaValues, TenorYears, Quotes), "Delta", "Years", "Volatility", samples: 13);
}
