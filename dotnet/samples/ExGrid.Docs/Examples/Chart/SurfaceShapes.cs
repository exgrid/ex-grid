using System.Globalization;
using ExChart.Engine;
using ExGrid.Data;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Fixed surfaces for the 3D Examples of a centre, a triangle mesh and logarithmic axes.</summary>
public static class SurfaceShapes
{
    private static readonly double[] SpotShifts = [-10, -5, -2, 0, 2, 5, 10];
    private static readonly double[] VolShifts = [-4, -2, 0, 2, 4];

    /// <summary>
    /// A book's P&amp;L, in thousands, over spot and volatility shifts: short volatility and a little long
    /// spot. Coloured from zero, so a loss and a gain of the same size are equally deep.
    /// </summary>
    public static SurfaceDefinition Pnl() => new SurfaceDefinition(
        SurfaceAxis.Of("Spot shift (%)", SpotShifts) with { Scale = AxisScale.Proportional },
        SurfaceAxis.Of("Vol shift (pts)", VolShifts) with { Scale = AxisScale.Proportional },
        VolShifts.Select(v => (IReadOnlyList<ChartValue?>)SpotShifts.Select(s => (ChartValue?)ChartValue.Of(Math.Round(12 * s - 3 * s * s - 40 * v, 1))).ToArray()).ToArray(),
        "P&L (k)", v => ((double)v).ToString("#,0.0", CultureInfo.InvariantCulture))
    {
        Centre = 0,
    };

    /// <summary>
    /// The P&amp;L, in thousands, of a book short of options near the money and long of ones far from it, revalued at every percent of
    /// spot and half point of volatility: it loses most a few percent away, and less beyond.
    /// </summary>
    public static SurfaceDefinition Scenarios()
    {
        var spots = Enumerable.Range(-10, 21).Select(s => (double)s).ToArray();
        var vols = Enumerable.Range(-8, 17).Select(v => v / 2.0).ToArray();
        return new SurfaceDefinition(
            SurfaceAxis.Of("Spot shift (%)", spots) with { Scale = AxisScale.Proportional },
            SurfaceAxis.Of("Vol shift (pts)", vols) with { Scale = AxisScale.Proportional },
            vols.Select(v => (IReadOnlyList<ChartValue?>)spots.Select(s => (ChartValue?)ChartValue.Of(Math.Round(10 * s - 6 * s * s + 0.055 * s * s * s * s - (30 - 0.5 * s * s) * v, 1))).ToArray()).ToArray(),
            "P&L (k)")
        {
            Centre = 0,
            ZFormatCode = "#,##0",
        };
    }

    // The volume traded over the day at each tenor and delta, in millions: most near the money at the liquid tenors.
    private static readonly double?[][] Volumes =
    [
        [12, 35, 160, 42, 9],
        [28, 90, 410, 105, 24],
        [31, 120, 520, 140, 27],
        [18, 75, 330, 82, 15],
        [22, 84, 390, 96, 17],
        [4, 21, 95, 26, null],
        [2, 9, 40, null, 3],
        [null, 3, 18, 4, null],
    ];

    /// <summary>The volatility surface with its faces coloured by the volume traded at each point, and its lines on the floor.</summary>
    public static SurfaceDefinition Traded() => VolSurface.Quoted() with
    {
        Colour = new SurfaceColour("Volume (m)", Volumes.Select(row => (IReadOnlyList<ChartValue?>)row.Select(v => v is { } x ? (ChartValue?)ChartValue.Of(x) : null).ToArray()).ToArray()),
        FloorContours = true,
    };

    /// <summary>
    /// The gamma of a book of three barrier options over spot and time to expiry, as the page's own function, sampled at 101 places each way.
    /// </summary>
    public static SurfaceDefinition Gamma() => SurfaceDefinition.Sampled("sampled from the closed form",
        90, 110, 5, 60, (spot, days) => ChartValue.Of(Peak(spot, days, 95, 1.4) - 1.7 * Peak(spot, days, 100, 1) + 1.1 * Peak(spot, days, 106, 1.2)),
        "Spot", "Days to expiry", "Gamma", samples: 101) with
    {
        Centre = 0,
        ZFormatCode = "0.00",
    };

    // A peak at a strike, narrower and higher as its expiry comes nearer.
    private static double Peak(double spot, double days, double strike, double size)
    {
        var width = 0.55 * Math.Sqrt(days);
        var away = (spot - strike) / width;
        return size * Math.Exp(-away * away / 2) / width;
    }

    /// <summary>
    /// A field on the page's own triangles: a lattice on the unit square with its inner nodes moved off
    /// it, each cell cut along an alternating diagonal, and one cell left out of the domain.
    /// </summary>
    public static SurfaceDefinition Field()
    {
        var nodes = new List<SurfaceNode>();
        for (var j = 0; j <= 6; j++)
            for (var i = 0; i <= 6; i++)
            {
                var inner = i is > 0 and < 6 && j is > 0 and < 6;
                var x = Math.Round(i / 6.0 + (inner ? 0.03 * ((i + 2 * j) % 3 - 1) : 0), 4);
                var y = Math.Round(j / 6.0 + (inner ? 0.03 * ((2 * i + j) % 3 - 1) : 0), 4);
                // + 0.0 writes a rounded -0 as 0: one value, written one way.
                nodes.Add(new SurfaceNode(x, y, ChartValue.Of(Math.Round(Math.Sin(Math.PI * x) * Math.Cos(Math.PI * y), 4) + 0.0)));
            }
        var triangles = new List<SurfaceTriangle>();
        for (var j = 0; j < 6; j++)
            for (var i = 0; i < 6; i++)
            {
                if (i == 2 && j == 2) continue; // the domain's hole
                int a = j * 7 + i, b = a + 1, c = a + 8, d = a + 7;
                if ((i + j) % 2 == 0) { triangles.Add(new(a, b, c)); triangles.Add(new(a, c, d)); }
                else { triangles.Add(new(a, b, d)); triangles.Add(new(b, c, d)); }
            }
        return SurfaceDefinition.FromTriangles(nodes, triangles, "x", "y", "u",
            xFormatCode: "0.000", yFormatCode: "0.000");
    }

    private static readonly double[] Years = [7 / 365.0, 1 / 12.0, 0.25, 0.5, 1, 2, 5, 10];

    // Asked in the browser for each expiry and each tick, by the site's js/chart-formats.js.
    private static readonly ScriptFunction QuotedTenor = ScriptFunction.Of("./js/chart-formats.js", "quotedTenor");

    /// <summary>
    /// Total implied variance, σ²T, over deltas and expiries: the expiries placed by the logarithm of their
    /// years and written as quoted by the site's script, which writes the ticks between them too, and the variance,
    /// which spans three decades, on a logarithmic scale.
    /// </summary>
    public static SurfaceDefinition Variance()
    {
        var vol = VolSurface.Quoted();
        var z = Years.Select((t, j) => (IReadOnlyList<ChartValue?>)Enumerable.Range(0, VolSurface.Deltas.Length)
            .Select(i => vol.At(i, j) is { } q ? (ChartValue?)ChartValue.Of(Math.Round(q.ToDouble() * q.ToDouble() / 10_000 * t, 6)) : null).ToArray()).ToArray();
        return new SurfaceDefinition(
            SurfaceAxis.Of("Delta", VolSurface.Deltas),
            SurfaceAxis.Of("Expiry", Years) with { Scale = AxisScale.Logarithmic, FormatScript = QuotedTenor },
            z, "Total variance", v => ((double)v).ToString("0.#####", CultureInfo.InvariantCulture))
        {
            ZScale = AxisScale.Logarithmic,
        };
    }
}
