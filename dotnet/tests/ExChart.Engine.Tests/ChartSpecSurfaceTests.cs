using ExChart.Engine;

namespace ExChart.Engine.Tests;

/// <summary>
/// Ticket 77: a 3D surface and a series' intervals said in a Chart Spec (ADR-0320). What the reader reads and
/// refuses is shared with @ex-grid/chart as tests/cases/chart/spec-surface.json (ADR-0370, sections 2 and 3);
/// what stays here is what a case cannot say: printing, and Chart Sources. What the tool answers is said by the cases too.
/// </summary>
public class ChartSpecSurfaceTests
{
    // An FX volatility grid as a capability would return it: a row a tenor and delta, one hole.
    private static readonly ChartData Vols = ChartData.Of(
        ("tenor", new object?[] { "1W", "1W", "1M", "1M", "1Y", "1Y" }),
        ("delta", new object?[] { 25, 50, 25, 50, 25, 50 }),
        ("vol", new object?[] { 8.1m, 7.9m, 8.4m, null, 9.0m, 8.7m }),
        ("filled", new object?[] { false, true, false, false, false, true }));

    private static IChartData? Tables(string h) => h switch
    {
        "vols" => Vols,
        _ => null,
    };

    private const string Grid = """
        { "version": 1, "title": "EURUSD volatility",
          "surface": { "data": "vols", "x": "tenor", "y": "delta", "z": "vol", "xTitle": "Tenor", "zTitle": "Volatility" },
          "notes": ["Mid quotes."] }
        """;

    [Fact] // ADR-0274: a surface's reading prints what it holds, never the definition it has not
    public void A_surface_reading_prints_without_reading_its_definition() =>
        Assert.StartsWith("ChartSpecReading { Title = EURUSD volatility, Surface = ", ChartSpec.Read(Grid, Tables).ToString());

    [Fact] // ADR-0344: a surface needs every point, which a Chart Source does not thin
    public async Task A_surface_is_not_read_through_a_chart_source()
    {
        var e = await Assert.ThrowsAsync<ChartSpecRefusedException>(() => ChartSpec.ReadAsync(Grid, _ => ChartSource.Over(Vols), 100, cancellationToken: TestContext.Current.CancellationToken));
        Assert.Equal("surface", e.Path);
    }

    // Columns whose rows would refuse any read: one position twice, and a text where a number is asked for.
    private static IChartData? Columns(string h) => h == "vols" ? ChartData.Of(("tenor", new object?[] { "1M", "1M" }), ("delta", new object?[] { "ATM", "ATM" }), ("vol", new object?[] { "high", "low" })) : null;

    [Theory] // ADR-0965: a spec checked against its columns says nothing of rows, which it does not read
    [InlineData("""{ "version": 1, "surface": { "data": "vols", "x": "tenor", "y": "delta", "z": "vol", "zTitle": "Volatility" } }""")]
    [InlineData("""{ "version": 1, "axis": { "values": "labels" }, "series": [{ "id": "v", "name": "V", "kind": "amount", "data": "vols", "x": "tenor", "y": "vol" }] }""")]
    public void A_spec_is_checked_without_its_rows(string spec)
    {
        ChartSpec.Check(spec, Columns);
        Assert.Throws<ChartSpecRefusedException>(() => ChartSpec.Read(spec, Columns));
    }

    [Theory] // ADR-0965: what no data would mend is refused as the reader refuses it
    [InlineData("""{ "version": 1, "surface": { "data": "vols", "x": "tenor", "y": "delta", "z": "price", "zTitle": "Volatility" } }""", "surface.z")]
    [InlineData("""{ "version": 1, "surface": { "data": "rates", "x": "tenor", "y": "delta", "z": "vol", "zTitle": "Volatility" } }""", "surface.data")]
    [InlineData("""{ "version": 1, "surface": { "data": "vols", "x": "tenor", "y": "delta", "z": "vol", "zTitle": "Volatility", "zScale": "cubic" } }""", "surface.zScale")]
    [InlineData("""{ "version": 1, "axis": { "values": "labels" }, "series": [{ "id": "v", "name": "V", "kind": "amount", "data": "vols", "x": "tenor", "y": "price" }] }""", "series[0].y")]
    [InlineData("""{ "version": 1, "axis": { "values": "labels" }, "series": [{ "id": "v", "name": "V", "kind": "amount", "data": "rates", "x": "tenor", "y": "vol" }] }""", "series[0].data")]
    public void A_spec_checked_against_its_columns_refuses_what_no_data_would_mend(string spec, string path) =>
        Assert.Equal(path, Assert.Throws<ChartSpecRefusedException>(() => ChartSpec.Check(spec, Columns)).Path);
}
