using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text.Json;

namespace ExChart.Engine;

/// <summary>
/// The outlines and the places of a map (ADR-0961): read from GeoJSON (RFC 7946), checked once, and held so that a chart drawn anew from the same ones checks them no more.
/// </summary>
public static class MapOutlines
{
    // How far past the end of the globe a latitude may lie, in degrees: files write 90.00000000000001.
    private const double Slack = 1e-6;

    private static readonly ConditionalWeakTable<IReadOnlyList<MapOutline>, object> Checked = [];

    /// <summary>
    /// The outlines in a GeoJSON file: a FeatureCollection whose features are Polygons and MultiPolygons, each under what its property <paramref name="name"/> says. A
    /// feature that says nothing there is ground on every map; one that has no geometry is left out.
    /// </summary>
    /// <param name="geoJson">The file's text.</param>
    /// <param name="name">The property a feature's name is read from.</param>
    /// <exception cref="ChartRefusedException">The text holds no outlines, or one that cannot be drawn.</exception>
    public static IReadOnlyList<MapOutline> FromGeoJson(string geoJson, string name = "name")
    {
        ArgumentNullException.ThrowIfNull(geoJson);
        ArgumentNullException.ThrowIfNull(name);
        using var document = Parsed(geoJson, "The outlines of a map are");
        var root = document.RootElement;
        if (TypeIn(root) != "FeatureCollection" || !root.TryGetProperty("features", out var features) || features.ValueKind != JsonValueKind.Array)
            throw new ChartRefusedException($"The outlines of a map are read from a GeoJSON FeatureCollection, and this is {TypeOf(root)}.{(TypeIn(root) == "Topology" ? " TopoJSON is made GeoJSON by its own feature()." : "")}");
        var named = features.GetArrayLength() == 0;
        var properties = new List<string>();
        var outlines = new List<MapOutline>();
        foreach (var (i, feature) in features.EnumerateArray().Index())
        {
            var which = $"Feature {i + 1}";
            if (feature.ValueKind != JsonValueKind.Object)
                throw new ChartRefusedException($"{which} of the map's outlines is no GeoJSON object.");
            var text = "";
            if (feature.TryGetProperty("properties", out var own) && own.ValueKind == JsonValueKind.Object)
                foreach (var property in own.EnumerateObject())
                {
                    if (!properties.Contains(property.Name))
                        properties.Add(property.Name);
                    if (property.Name == name)
                        text = property.Value.ValueKind switch
                        {
                            JsonValueKind.String => property.Value.GetString()!,
                            JsonValueKind.Number => Written(property.Value.GetDouble()),
                            _ => "",
                        };
                }
            named |= text.Length > 0;
            if (feature.TryGetProperty("geometry", out var geometry) && geometry.ValueKind != JsonValueKind.Null)
                outlines.Add(new(text, RingsOf(geometry, text.Length == 0 ? which : $"{which}, '{text}',")));
        }
        if (!named)
            throw new ChartRefusedException($"No feature of the map's outlines has a name in the property '{name}'.{(properties.Count == 0 ? "" : $" Their properties are {string.Join(", ", properties.Select(p => $"'{p}'"))}.")}");
        return Held(outlines);
    }

    /// <summary>The outlines, checked, their rings as they are drawn; the same list where they were before.</summary>
    internal static IReadOnlyList<MapOutline> Held(IReadOnlyList<MapOutline> outlines)
    {
        if (Checked.TryGetValue(outlines, out _))
            return outlines;
        var names = new HashSet<string>();
        var held = outlines.Select(outline =>
        {
            var (name, rings) = outline;
            if (!names.Add(name) && name.Length > 0)
                throw new ChartRefusedException($"Two outlines of the map are named '{name}', and a value stands on one. Leave the name out where a region has none of its own.");
            var called = name.Length == 0 ? "An outline without a name" : $"The outline of '{name}'";
            if (rings.Count == 0)
                throw new ChartRefusedException($"{called} has no ring.");
            var own = rings.SelectMany(ring => CutAtTheEnd(RingOf(ring, called))).ToEquatableList();
            if (own.Count == 0)
                throw new ChartRefusedException($"{called} has no area.");
            if (own.Max(ring => Math.Abs(TurnOf(ring))) > 0.5)
                throw new ChartRefusedException($"{called} takes up more than half the globe: an outline is a region's, and the sea is what lies between them.");
            return new MapOutline(name, own);
        }).ToEquatableList();
        Checked.Add(held, held);
        return held;
    }

    /// <summary>The places, checked, each longitude within the globe.</summary>
    internal static IReadOnlyList<MapPlace> HeldPlaces(IReadOnlyList<MapPlace> places)
    {
        var names = new HashSet<string>();
        return places.Select(place =>
        {
            var (name, longitude, latitude) = place;
            if (!names.Add(name))
                throw new ChartRefusedException($"Two places of the map are named '{name}', and a value stands at one.");
            CheckPosition(longitude, latitude, $"The place '{name}'");
            return Math.Abs(longitude) <= 180 ? place : place with { Longitude = longitude - Math.Sign(longitude) * 360 };
        }).ToEquatableList();
    }

    /// <summary>The rings of the GeoJSON geometry in <paramref name="text"/>; <paramref name="which"/> names it in a refusal.</summary>
    internal static IReadOnlyList<IReadOnlyList<double>> RingsIn(string text, string which)
    {
        using var document = Parsed(text, $"{which} is a region's outline in");
        return RingsOf(document.RootElement, which);
    }

    private static string Written(double value) => value.ToString(CultureInfo.InvariantCulture);

    // A ring without the position that closes it, which is the first again.
    private static IReadOnlyList<double> RingOf(IReadOnlyList<double> ring, string called)
    {
        if (ring.Count % 2 != 0)
            throw new ChartRefusedException($"{called} has a ring of {ring.Count} numbers: a longitude and a latitude for each position are an even number.");
        for (var i = 0; i < ring.Count; i += 2)
            CheckPosition(ring[i], ring[i + 1], called);
        var closed = ring.Count >= 4 && ring[0] == ring[^2] && ring[1] == ring[^1];
        var own = closed ? ring.Take(ring.Count - 2).ToArray() : ring;
        return own.Count >= 6 ? own : throw new ChartRefusedException($"{called} has a ring of fewer than three positions.");
    }

    private static void CheckPosition(double longitude, double latitude, string called)
    {
        if (!(Math.Abs(longitude) <= 360 && Math.Abs(latitude) <= 90 + Slack))
            throw new ChartRefusedException($"{called} has the position {Written(longitude)}, {Written(latitude)}: a latitude is from -90 to 90 degrees, and a longitude from -180 to 180 or a turn past it. A file in metres is to be written in degrees first (WGS 84).");
    }

    // The rings a ring is between the two ends of the globe, longitudes of -180 and 180. RFC 7946 has a file cut a region there, and many do not: they go on past 180, or from 179 to
    // -179, which is two degrees and not 358. Along a pole, where every longitude is one place, an edge is as long as it says.
    private static IEnumerable<EquatableList<double>> CutAtTheEnd(IReadOnlyList<double> ring)
    {
        var whole = new List<double>(ring.Count + 4);
        double turn = 0;
        for (var i = 0; i <= ring.Count; i += 2)
        {
            var at = i % ring.Count;
            var (longitude, latitude) = (ring[at], Math.Clamp(ring[at + 1], -90, 90));
            if (i > 0)
            {
                var (before, beside) = (ring[i - 2], ring[i - 1]);
                var alongPole = Math.Abs(latitude) >= 90 && Math.Abs(beside) >= 90;
                turn += alongPole || Math.Abs(longitude - before) <= 180 ? 0 : longitude > before ? -360 : 360;
            }
            // 180 and then -180 are one place, and one corner.
            if (i == 0 || longitude + turn != whole[^2] || latitude != whole[^1])
                whole.AddRange([longitude + turn, latitude]);
        }
        // All the way around, a ring has a pole within it, and is closed along that.
        if (turn != 0)
        {
            var pole = whole.Where((_, i) => i % 2 == 1).Sum() < 0 ? -90 : 90;
            whole.AddRange([whole[^2], pole, whole[0], pole]);
        }
        else
            whole.RemoveRange(whole.Count - 2, 2);
        var longitudes = whole.Where((_, i) => i % 2 == 0).ToList();
        var (west, east) = (longitudes.Min(), longitudes.Max());
        for (var end = 360 * Math.Floor((west + 180) / 360) - 180; end < east; end += 360)
        {
            var own = west >= end && east <= end + 360 ? whole : Beyond(Beyond(whole, end, 1), end + 360, -1);
            var shifted = end + 180;
            if (own.Count >= 6)
                yield return own.Select((v, i) => i % 2 == 0 ? v - shifted : v).ToEquatableList();
        }
    }

    // What of a ring lies on one side of a meridian (Sutherland and Hodgman): east of it where `side` is 1, and west where it is -1.
    private static List<double> Beyond(List<double> ring, double meridian, int side)
    {
        var own = new List<double>();
        for (var i = 0; i < ring.Count; i += 2)
        {
            var last = i == 0 ? ring.Count - 2 : i - 2;
            var (ax, ay, bx, by) = (ring[last], ring[last + 1], ring[i], ring[i + 1]);
            var (from, to) = ((ax - meridian) * side, (bx - meridian) * side);
            // A corner on the meridian itself is the ring's own, and no crossing of it.
            if (from * to < 0)
                own.AddRange([meridian, ay + (by - ay) * from / (from - to)]);
            if (to >= 0)
                own.AddRange([bx, by]);
        }
        return own;
    }

    /// <summary>
    /// The share of the globe a ring takes up, below zero where it runs clockwise. On the longitude against the sine of the latitude every area is true.
    /// </summary>
    internal static double TurnOf(IReadOnlyList<double> ring)
    {
        double twice = 0;
        var (x, y) = (ring[^2], Sine(ring[^1]));
        for (var i = 0; i < ring.Count; i += 2)
        {
            var (nextX, nextY) = (ring[i], Sine(ring[i + 1]));
            twice += x * nextY - nextX * y;
            (x, y) = (nextX, nextY);
        }
        return twice / 1440;
    }

    private static double Sine(double degrees) => Math.Sin(degrees * Math.PI / 180);

    // What `text` holds as JSON; `what` says of what it is, in a refusal.
    private static JsonDocument Parsed(string text, string what)
    {
        try
        {
            return JsonDocument.Parse(text);
        }
        catch (JsonException)
        {
            throw new ChartRefusedException($"{what} GeoJSON, and this text is no JSON.");
        }
    }

    private static string? TypeIn(JsonElement value) =>
        value.ValueKind == JsonValueKind.Object && value.TryGetProperty("type", out var type) && type.ValueKind == JsonValueKind.String ? type.GetString() : null;

    private static string TypeOf(JsonElement value) => TypeIn(value) is { } type ? $"a {type}" : "no GeoJSON object";

    // The rings of a Polygon or a MultiPolygon; `which` names it in a refusal.
    private static List<IReadOnlyList<double>> RingsOf(JsonElement geometry, string which)
    {
        var type = TypeIn(geometry);
        if (type is not ("Polygon" or "MultiPolygon") || !geometry.TryGetProperty("coordinates", out var coordinates) || coordinates.ValueKind != JsonValueKind.Array)
            throw new ChartRefusedException($"{which} is {TypeOf(geometry)}, and an outline is a Polygon or a MultiPolygon.");
        var rings = new List<IReadOnlyList<double>>();
        foreach (var polygon in type == "Polygon" ? [coordinates] : coordinates.EnumerateArray().ToList())
            foreach (var ring in ListIn(polygon, which))
            {
                var own = new List<double>();
                foreach (var position in ListIn(ring, which))
                {
                    if (ListIn(position, which).Take(2).ToList() is not [{ ValueKind: JsonValueKind.Number } longitude, { ValueKind: JsonValueKind.Number } latitude])
                        throw new ChartRefusedException($"{which} has a position that is no longitude and latitude.");
                    own.Add(longitude.GetDouble());
                    own.Add(latitude.GetDouble());
                }
                rings.Add(own);
            }
        return rings;
    }

    private static JsonElement.ArrayEnumerator ListIn(JsonElement value, string which) => value.ValueKind == JsonValueKind.Array ? value.EnumerateArray()
        : throw new ChartRefusedException($"{which} has no list where GeoJSON has its polygons, its rings and its positions.");
}
