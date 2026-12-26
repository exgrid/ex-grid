using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// Another surface at the same points, laid over the first as bare lines to be compared with it (ADR-0968): yesterday's beside today's. Its values are written
/// as the first's are.
/// </summary>
public sealed record SurfaceCompared
{
    /// <summary>The surface another is compared with.</summary>
    /// <param name="title">What it is, such as "Yesterday": the tooltip, the Notes and the slice name it.</param>
    /// <param name="values">Its values in the shape of the surface's table, one row per y value; a mesh's are one row, a value per node. Null where a point has
    /// none. <see cref="SurfaceDefinition.Table"/> makes one from a function.</param>
    /// <exception cref="ChartRefusedException">It has no title.</exception>
    public SurfaceCompared(string title, IReadOnlyList<IReadOnlyList<ChartValue?>> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        if (string.IsNullOrWhiteSpace(title))
            throw new ChartRefusedException("The surface another is compared with has a title: the tooltip and the Notes name it.");
        Title = title;
        Values = values;
    }

    /// <summary>What it is.</summary>
    public string Title { get; }

    /// <summary>Its values, in the shape of the surface's table.</summary>
    public IReadOnlyList<IReadOnlyList<ChartValue?>> Values { get; }
}

/// <summary>A point the surface was made from, or is held against, drawn where it was quoted with a line to the surface (ADR-0968).</summary>
/// <param name="X">Where it stands along x: a value of the axis, or a number between two of them.</param>
/// <param name="Y">Where it stands along y, in the same way.</param>
/// <param name="Z">The value quoted.</param>
/// <param name="Name">What it is, such as its instrument, which the tooltip says; null for none.</param>
public sealed record SurfaceQuote(object X, object Y, ChartValue Z, string? Name = null);

/// <summary>A value the surface is read against, such as a limit, drawn as a line where the surface reaches it (ADR-0968).</summary>
/// <param name="Value">The value.</param>
/// <param name="Name">What it is, such as "Limit".</param>
/// <param name="Tone">Its tone, or null for none.</param>
public sealed record SurfaceLevel(ChartValue Value, string Name, ReferenceTone? Tone = null);

/// <summary>What stands beside a surface, placed on its scales and measured against it (ADR-0968).</summary>
internal static class SurfaceBeside
{
    /// <summary>A quoted point on the floor and the vertical scale, with the surface's height where it stands, or null where the surface has none there.</summary>
    public sealed record Measured(SurfaceQuote Quote, double X, double Y, double? Surface);

    /// <summary>One value less another: exactly between decimals; between two numbers, to the digits both hold, so that 12.9 less 12.7 is 0.2.</summary>
    public static ChartValue Less(ChartValue value, ChartValue from)
    {
        if (value.IsDecimal && from.IsDecimal) return ChartValue.Of((decimal)value.Value - (decimal)from.Value);
        var (a, b) = (value.ToDouble(), from.ToDouble());
        var large = Math.Max(Math.Abs(a), Math.Abs(b));
        return ChartValue.Of(large == 0 ? 0d : Math.Round(a - b, (int)Math.Min(15, Math.Max(0, 14 - Math.Ceiling(Math.Log10(large))))));
    }

    /// <summary>Whether a surface's axis spaces its values evenly, one per value, rather than by value.</summary>
    public static bool IsEven(SurfaceDefinition definition, SurfaceAxis axis) => axis.Scale == AxisScale.Categories && !definition.IsMesh && !definition.IsSampled;

    /// <summary>
    /// Where a value stands along an axis, 0 to 1, between two of its numbers in proportion on one that spaces them evenly, or null where the axis has no place
    /// for it: past its ends, or a value of another kind that it does not hold.
    /// </summary>
    public static double? Place(SurfaceAxis axis, object value, bool even)
    {
        var last = axis.Values.Count - 1;
        if (even && axis.IndexOf(value) is >= 0 and var at) return (double)at / last;
        if (!SurfaceAxis.IsNumber(value) || !axis.Values.All(SurfaceAxis.IsNumber)) return null;
        var number = Convert.ToDouble(value, CultureInfo.InvariantCulture);
        if (even)
        {
            for (var k = 0; k <= last; k++)
            {
                if (number == axis.Number(k)) return (double)k / last;
                if (k < last && (number - axis.Number(k)) * (number - axis.Number(k + 1)) < 0)
                    return (k + (number - axis.Number(k)) / (axis.Number(k + 1) - axis.Number(k))) / last;
            }
            return null;
        }
        var (min, max) = (axis.Number(0), axis.Number(last));
        return !(number >= min) || !(number <= max) ? null : !(max > min) ? 0.5
            : axis.Scale == AxisScale.Logarithmic ? Math.Log(number / min) / Math.Log(max / min) : (number - min) / (max - min);
    }

    /// <summary>The quoted points the surface has a place for.</summary>
    public static IReadOnlyList<(SurfaceQuote Quote, double X, double Y)> Placed(SurfaceDefinition definition) =>
        [.. definition.Quotes.Select(q => (q, Place(definition.X, q.X, IsEven(definition, definition.X)), Place(definition.Y, q.Y, IsEven(definition, definition.Y))))
            .Where(q => q.Item2 is not null && q.Item3 is not null).Select(q => (q.q, q.Item2!.Value, q.Item3!.Value))];

    /// <summary>The quoted points the surface has a place for, each with the surface's height where it stands: linear on the faces as they are drawn.</summary>
    public static IReadOnlyList<Measured> Measure(SurfaceDefinition definition)
    {
        var placed = Placed(definition);
        if (placed.Count == 0) return [];
        var mesh = SurfaceMesh.Of(definition);
        return [.. placed.Select(q => new Measured(q.Quote, q.X, q.Y, HeightAt(mesh, q.X, q.Y)))];
    }

    // The surface's height at a place on its floor: on the face that holds it, a cell being four triangles about its middle; at a point that stands on no face,
    // the point's own; null where there is none.
    private static double? HeightAt(SurfaceMesh mesh, double x, double y)
    {
        const double near = 1e-9;
        foreach (var face in mesh.Faces)
        {
            var at = face.Corners.Select(k => (mesh.Nodes[k].X, mesh.Nodes[k].Y, Z: mesh.Nodes[k].Z!.Value)).ToArray();
            if (x < at.Min(p => p.X) - near || x > at.Max(p => p.X) + near || y < at.Min(p => p.Y) - near || y > at.Max(p => p.Y) + near) continue;
            var middle = (X: at.Average(p => p.X), Y: at.Average(p => p.Y), Z: at.Average(p => p.Z));
            var triangles = at.Length == 3 ? [(at[0], at[1], at[2])] : at.Select((p, i) => (p, at[(i + 1) % at.Length], middle)).ToArray();
            foreach (var (p, q, r) in triangles)
            {
                var area = (q.X - p.X) * (r.Y - p.Y) - (r.X - p.X) * (q.Y - p.Y);
                var ofQ = ((x - p.X) * (r.Y - p.Y) - (r.X - p.X) * (y - p.Y)) / area;
                var ofR = ((q.X - p.X) * (y - p.Y) - (x - p.X) * (q.Y - p.Y)) / area;
                if (ofQ >= -near && ofR >= -near && ofQ + ofR <= 1 + near) return p.Z + ofQ * (q.Z - p.Z) + ofR * (r.Z - p.Z);
            }
        }
        return mesh.Nodes.FirstOrDefault(n => n.Z is not null && Math.Abs(n.X - x) <= near && Math.Abs(n.Y - y) <= near)?.Z;
    }

    /// <summary>
    /// What stands beside the surface and what it comes to, in words: how far it lies from the one it is compared with, the quoted point farthest off it, and
    /// how much of it lies above each of its levels.
    /// </summary>
    public static string Said(SurfaceDefinition definition)
    {
        var said = "";
        if (definition.Compared is { } compared)
        {
            var others = compared.Values.SelectMany(row => row).ToArray();
            var pairs = Enumerable.Range(0, definition.NodeCount).Where(k => definition.Node(k).Z is not null && others[k] is not null)
                .Select(k => (Own: definition.Node(k).Z!.Value, Other: others[k]!.Value)).ToArray();
            var (lo, hi) = (pairs.MinBy(p => Less(p.Own, p.Other).ToDouble()), pairs.MaxBy(p => Less(p.Own, p.Other).ToDouble()));
            said += $" Its difference from {compared.Title} runs from {definition.WriteDifference(lo.Own, lo.Other)} to {definition.WriteDifference(hi.Own, hi.Other)}.";
        }
        if (definition.Quotes.Count > 0)
        {
            var quotes = Measure(definition);
            var off = quotes.Where(q => q.Surface is not null).Select(q => (q.Quote, Stands: definition.ValueAt(q.Surface!.Value))).ToArray();
            said += $" {quotes.Count} quoted {(quotes.Count == 1 ? "point stands" : "points stand")} beside it";
            if (off.Length > 0)
            {
                var (quote, stands) = off.MaxBy(o => Math.Abs(Less(o.Quote.Z, o.Stands).ToDouble()));
                var name = string.IsNullOrWhiteSpace(quote.Name) ? "" : $"{quote.Name}, ";
                said += $", the farthest off, {name}at {SurfaceMesh.Label(definition.X, "x")} {definition.X.Write(quote.X)} and {SurfaceMesh.Label(definition.Y, "y")} {definition.Y.Write(quote.Y)}, by {definition.WriteDifference(quote.Z, stands)}";
            }
            said += ".";
        }
        var present = definition.Present().ToArray();
        foreach (var level in definition.Levels)
        {
            var above = present.Count(v => v.ToDouble() > level.Value.ToDouble());
            said += $" {above} of {present.Length} points {(above == 1 ? "lies" : "lie")} above {level.Name}, {definition.WriteZ(level.Value)}.";
        }
        return said;
    }
}
