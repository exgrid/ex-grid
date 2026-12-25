namespace ExChart.Engine;

/// <summary>Where positions of the globe stand on a plane, right and down, the globe's radius being 1 (ADR-0961).</summary>
/// <param name="Middle">The meridian and the parallel it is drawn about; an azimuthal projection's middle, and null for the whole globe.</param>
/// <param name="At">Where a position stands.</param>
internal sealed record Projection((double Longitude, double Latitude)? Middle, Func<double, double, (double X, double Y)> At);

/// <summary>The projections a map is drawn on (ADR-0961), on which every area is true.</summary>
internal static class Projections
{
    // The Equal Earth projection's own.
    private const double A1 = 1.340264;
    private const double A2 = -0.081106;
    private const double A3 = 0.000893;
    private const double A4 = 0.003796;
    private static readonly double Half3 = Math.Sqrt(3) / 2;

    /// <summary>The Equal Earth projection of Šavrič, Patterson and Jenny (2018), about the meridian of Greenwich.</summary>
    public static Projection EqualEarth { get; } = new(null, (longitude, latitude) =>
    {
        var t = Math.Asin(Half3 * Math.Sin(Radians(latitude)));
        var (t2, t6) = (t * t, t * t * t * t * t * t);
        return (Radians(longitude) * Math.Cos(t) / (Half3 * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2))), -t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2)));
    });

    private static double Radians(double degrees) => degrees * Math.PI / 180;

    /// <summary>The cosine of the angle between a position and the middle an azimuthal projection is drawn about.</summary>
    public static double Nearness((double Longitude, double Latitude) middle, double longitude, double latitude)
    {
        var (f0, f) = (Radians(middle.Latitude), Radians(latitude));
        return Math.Sin(f0) * Math.Sin(f) + Math.Cos(f0) * Math.Cos(f) * Math.Cos(Radians(longitude - middle.Longitude));
    }

    /// <summary>Lambert's azimuthal equal-area projection about <paramref name="middle"/>.</summary>
    public static Projection Azimuthal((double Longitude, double Latitude) middle)
    {
        var (l0, f0) = (Radians(middle.Longitude), Radians(middle.Latitude));
        var (sin0, cos0) = (Math.Sin(f0), Math.Cos(f0));
        return new(middle, (longitude, latitude) =>
        {
            var (l, f) = (Radians(longitude) - l0, Radians(latitude));
            var (sin, cos, along) = (Math.Sin(f), Math.Cos(f), Math.Cos(l));
            // The point opposite the middle is all of the edge, and stands at none of it.
            var k = Math.Sqrt(2 / Math.Max(1e-12, 1 + sin0 * sin + cos0 * cos * along));
            return (k * cos * Math.Sin(l), -k * (cos0 * sin - sin0 * cos * along));
        });
    }
}
