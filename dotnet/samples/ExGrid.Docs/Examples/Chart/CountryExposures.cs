using System.Text.Json;
using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>What stands on a map: what a book holds by country and how that has changed, and the sales of offices around the world.</summary>
public static class CountryExposures
{
    // A file of the application's own. Natural Earth's borders are in the public domain.
    private static readonly string Countries = Read("countries.geojson");

    // Read once, for every chart that stands on them.
    private static readonly IReadOnlyList<MapOutline> Outlines = MapOutlines.FromGeoJson(Countries, name: "name");

    // The change over a year in percent, and what is held in millions. Norway's bonds were bought this year.
    private static readonly (string Country, decimal? Change, decimal? Held)[] Holdings =
    [
        ("Germany", 2.4m, 410), ("France", 1.1m, 335), ("Italy", -1.8m, 260), ("Spain", 0.6m, 180), ("Portugal", -0.4m, 35), ("Switzerland", 3.1m, 295), ("Austria", 0.9m, 60), ("Belgium", -0.7m, 55),
        ("Netherlands", 1.9m, 170), ("Luxembourg", 2.8m, 120), ("Poland", -2.9m, 90), ("Czechia", -1.2m, 30), ("Hungary", -3.6m, 25), ("Greece", -2.2m, 20), ("Denmark", 1.4m, 75), ("Sweden", 0.3m, 110),
        ("Norway", null, 85), ("Finland", -0.9m, 40), ("Ireland", 2.1m, 65), ("United Kingdom", 1.6m, 390),
    ];

    private static readonly (string City, double Longitude, double Latitude, decimal Sales)[] Offices =
    [
        ("London", -0.13, 51.51, 84), ("Zürich", 8.54, 47.37, 36), ("Dubai", 55.27, 25.20, 18), ("Mumbai", 72.88, 19.08, 22), ("Singapore", 103.82, 1.35, 57), ("Hong Kong", 114.17, 22.32, 49),
        ("Tokyo", 139.69, 35.69, 63), ("Sydney", 151.21, -33.87, 14), ("New York", -74.01, 40.71, 120), ("Chicago", -87.63, 41.88, 45), ("São Paulo", -46.63, -23.55, 19), ("Johannesburg", 28.05, -26.20, 8),
    ];

    /// <summary>The holdings, a row a country.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("country", Holdings.Select(object? (h) => h.Country).ToArray()), ("change", Holdings.Select(object? (h) => h.Change).ToArray()), ("held", Holdings.Select(object? (h) => h.Held).ToArray()));

    /// <summary>The borders as a table, for a Chart Spec: a row a country, its outline the GeoJSON geometry as it stands in the file.</summary>
    public static readonly IChartData Borders = AsTable(Countries);

    /// <summary>The change of each country as its colour and, where asked for, what is held there as a disc on it.</summary>
    public static ChartDefinition ByCountry(bool held) => new(new ChartAxis { Values = AxisValues.Labels, Labels = [.. Holdings.Select(h => h.Country)], Title = "Country" },
    [
        ChartSeries.Of("change", "Change in %", SeriesKind.Level, [.. Holdings.Select((h, x) => new ChartPoint(x, h.Change) { Row = h.Country })]) with { FormatCode = "0.0" },
        .. held ? [ChartSeries.Of("held", "Held, EUR m", SeriesKind.Amount, [.. Holdings.Select((h, x) => new ChartPoint(x, h.Held) { Row = h.Country })]) with { FormatCode = "#,##0" }] : Array.Empty<ChartSeries>(),
    ])
    {
        Map = new MapDrawing { Outlines = Outlines, Centre = 0 },
    };

    /// <summary>What each office sold, at its place on the globe.</summary>
    public static readonly ChartDefinition ByOffice = new(new ChartAxis { Values = AxisValues.Labels, Labels = [.. Offices.Select(o => o.City)], Title = "Office" },
        [ChartSeries.Of("sales", "Sales, USD m", SeriesKind.Amount, [.. Offices.Select((o, x) => new ChartPoint(x, o.Sales) { Row = o.City })]) with { FormatCode = "#,##0" }])
    {
        Map = new MapDrawing { Outlines = Outlines, Places = [.. Offices.Select(o => new MapPlace(o.City, o.Longitude, o.Latitude))] },
    };

    /// <summary>What is said of the countries chosen: how much of the book they are.</summary>
    public static string Say(ChartSelection selection)
    {
        var chosen = Holdings.Where(h => selection.Points.Any(p => h.Country.Equals(p.Row))).ToList();
        return chosen.Count == 0 ? "Click a country to see how much of the book it is, and Ctrl+click another to add it."
            : $"{string.Join(", ", chosen.Select(h => h.Country))}: {chosen.Sum(h => h.Held):#,##0} of {Holdings.Sum(h => h.Held):#,##0} million, {chosen.Sum(h => h.Held) / Holdings.Sum(h => h.Held):0.0%} of the book.";
    }

    private static string Read(string file)
    {
        using var stream = typeof(CountryExposures).Assembly.GetManifestResourceStream(file) ?? throw new InvalidOperationException($"{file} is not in the application.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    private static IChartData AsTable(string geoJson)
    {
        using var file = JsonDocument.Parse(geoJson);
        var features = file.RootElement.GetProperty("features").EnumerateArray().ToList();
        return global::ExChart.Engine.ChartData.Of(
            ("name", features.Select(object? (f) => f.GetProperty("properties").GetProperty("name").GetString()).ToArray()), ("outline", features.Select(object? (f) => f.GetProperty("geometry").GetRawText()).ToArray()));
    }
}
