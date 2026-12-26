namespace ExChart.Engine;

/// <summary>The borders of a region (ADR-0961), under the name that a name of the axis is to be exactly.</summary>
/// <param name="Name">Its name, or an empty text for one no name can be: it is ground on every map.</param>
/// <param name="Rings">Every ring of its every polygon, a hole being a ring within another: the longitude and the latitude of a position, then of the next, in degrees.</param>
public sealed record MapOutline(string Name, IReadOnlyList<IReadOnlyList<double>> Rings);

/// <summary>A place on a map (ADR-0961), under the name that a name of the axis is to be exactly.</summary>
/// <param name="Name">Its name.</param>
/// <param name="Longitude">Its longitude in degrees, east above zero.</param>
/// <param name="Latitude">Its latitude in degrees, north above zero.</param>
public sealed record MapPlace(string Name, double Longitude, double Latitude);

/// <summary>What a map shows, in degrees (ADR-0961); over the 180th meridian where its west is more than its east.</summary>
/// <param name="West">The longitude it begins at.</param>
/// <param name="South">The latitude it begins at.</param>
/// <param name="East">The longitude it ends at.</param>
/// <param name="North">The latitude it ends at.</param>
public sealed record MapExtent(double West, double South, double East, double North);

/// <summary>
/// How a chart's names stand on a map (ADR-0961): a Level as the colour of its region, an Amount as a disc whose area is its value. It has outlines or places, or both.
/// </summary>
public sealed record MapDrawing
{
    /// <summary>The regions there are, as <see cref="MapOutlines.FromGeoJson"/> reads them: those a name of the axis is are read, and the others are ground.</summary>
    public IReadOnlyList<MapOutline> Outlines { get; init; } = [];

    /// <summary>The places there are; those no name of the axis is are not drawn.</summary>
    public IReadOnlyList<MapPlace> Places { get; init; } = [];

    /// <summary>The value a Level's colours diverge from.</summary>
    public double? Centre { get; init; }

    /// <summary>What a Level's colours are, over their bar; the series' name by default.</summary>
    public string? Title { get; init; }

    /// <summary>What the map shows; by default the regions and the places the axis has names for.</summary>
    public MapExtent? Extent { get; init; }
}

/// <summary>What an outline covers of a map (ADR-0961), in CSS pixels, each line the x and the y of a corner and then of the next.</summary>
/// <param name="Rings">Its rings, each closed; a place is in it where it is in an odd number of them.</param>
/// <param name="Borders">Its borders, where they are not its rings: a region cut at the 180th meridian has none there. Null where every ring is one.</param>
public sealed record MapShape(EquatableList<EquatableList<double>> Rings, EquatableList<EquatableList<double>>? Borders);

/// <summary>A disc whose area is a value, or a dot of a colour (ADR-0961).</summary>
/// <param name="SeriesId">Whose value it is.</param>
/// <param name="X">Its middle across, in CSS pixels.</param>
/// <param name="Y">Its middle down.</param>
/// <param name="Radius">Its radius.</param>
/// <param name="Band">The band of the Level's scale it is filled with, or null where it has its series' colour or is hollow.</param>
/// <param name="Hollow">Whether it is hollow: the Level, which would be its colour, has no value there.</param>
public sealed record PlacedMapDisc(string SeriesId, double X, double Y, double Radius, int? Band, bool Hollow);

/// <summary>A point of a series that stands at a name on a map (ADR-0961).</summary>
/// <param name="SeriesId">The series.</param>
/// <param name="Point">The place of the point among the series'.</param>
public readonly record struct MapPoint(string SeriesId, int Point);

/// <summary>A name of the axis that stands on the map (ADR-0961).</summary>
/// <param name="Position">Its place on the axis.</param>
/// <param name="Points">The points of the series shown that are there, the Level's first: it is what a click names.</param>
/// <param name="Shape">Its region, or null where it is a place alone or its region is less than a pixel.</param>
/// <param name="Area">How large the region is, in square pixels: the smaller of two that lie over one another is drawn over the other.</param>
/// <param name="Band">The band of the scale its region is filled with, or null.</param>
/// <param name="Missing">Whether its region is hatched: the Level is shown and has no value there.</param>
/// <param name="Disc">Its disc or its dot, or null.</param>
/// <param name="Middle">Where its reading stands.</param>
/// <param name="Text">Its name as written, or null where it has no room.</param>
public sealed record PlacedMapName(int Position, EquatableList<MapPoint> Points, MapShape? Shape, double Area, int? Band, bool Missing, PlacedMapDisc? Disc, NodePlace Middle, NodeText? Text);

/// <summary>A chart whose names stand on a map, laid out (ADR-0961).</summary>
/// <param name="Box">What the map is drawn within, and cut at.</param>
/// <param name="Ground">The outlines no name of the axis is, or every one where no series is shown.</param>
/// <param name="Names">The names that stand on it, in the axis' order.</param>
/// <param name="Diverging">Whether the colours diverge from a centre.</param>
public sealed record PlacedMap(Box Box, EquatableList<MapShape> Ground, EquatableList<PlacedMapName> Names, bool Diverging);
