using ExChart.Engine;

namespace ExChart.Engine.Tests;

// What the Chart Spec reader reads and refuses is shared with @ex-grid/chart (ADR-0370, sections 2 and 3):
// tests/cases/chart/spec*.json, run by Cases/ChartCaseTests.cs. What stays here is what a case cannot say.
public class ChartSpecTests
{
    [Fact] // ADR-0251: a decimal or a whole number read from a column stays exact, which a case's numbers do not show
    public void A_decimal_or_an_integer_read_from_a_column_stays_exact()
    {
        var table = ChartData.Of(("bucket", new object?[] { "1Y", "5Y" }), ("dv01", new object?[] { 1.25m, -2 }));
        var reading = ChartSpec.Read("""
            { "version": 1, "axis": { "values": "labels" },
              "series": [ { "id": "d", "name": "DV01", "kind": "level", "data": "risk", "x": "bucket", "y": "dv01" } ] }
            """, h => table);
        var points = reading.Definition.Series[0].Points;
        Assert.True(points[0].Y!.Value.IsDecimal);
        Assert.Equal("1.25", points[0].Y!.Value.ToInvariantString());
        Assert.True(points[1].Y!.Value.IsDecimal); // an integer is exact
    }

    [Fact] // ADR-0811: one decimal written two ways is one value of a split, which a case cannot write
    public void A_decimal_written_two_ways_is_one_value_of_a_split()
    {
        var table = ChartData.Of(("x", new object?[] { 1, 1, 2 }), ("y", new object?[] { 1, 2, 3 }), ("strike", new object?[] { 1.0m, 1.05m, 1.00m }));
        var reading = ChartSpec.Read("""
            { "version": 1, "axis": { "values": "numbers" },
              "series": [ { "id": "d", "name": "D", "kind": "level", "data": "smile", "x": "x", "y": "y", "split": "strike" } ] }
            """, h => table);
        Assert.Equal([("1", 2), ("1.05", 1)], reading.Definition.Series.Select(s => (s.Name, s.Points.Count)));
    }

    [Fact] // ADR-0320: a reference table refuses columns of different lengths
    public void A_table_refuses_columns_of_different_lengths() =>
        Assert.Throws<ArgumentException>(() => ChartData.Of(("a", new object?[] { 1 }), ("b", new object?[] { 1, 2 })));
}

// What the tool answers the AI is said by the shared cases too, which hold it beside each reading and refusal.
public class ChartSpecToolTests
{
    [Fact] // ADR-0320: the tool definition's schema says exactly what the reader reads
    public void The_schema_names_what_the_reader_reads()
    {
        using var schema = System.Text.Json.JsonDocument.Parse(ChartSpec.Tool.InputSchema);
        var root = schema.RootElement;
        string[] Keys(System.Text.Json.JsonElement o) => o.GetProperty("properties").EnumerateObject().Select(p => p.Name).Order().ToArray();
        Assert.Equal(ChartSpec.RootKeys.Order(), Keys(root));
        Assert.Equal(ChartSpec.AxisKeys.Order(), Keys(root.GetProperty("$defs").GetProperty("axis")));
        Assert.Equal(ChartSpec.SeriesKeys.Order(), Keys(root.GetProperty("$defs").GetProperty("series")));
        // The colour of a part says one thing more than any other's (ADR-0950).
        Assert.Equal(ChartSpec.PartColourKeys.Order(), Keys(root.GetProperty("$defs").GetProperty("colour")));
        Assert.Equal(ChartSpec.ColourKeys.Append("adds").Order(), ChartSpec.PartColourKeys.Order());
        Assert.Equal(ChartSpec.LevelKeys.Order(),
            Keys(root.GetProperty("$defs").GetProperty("series").GetProperty("properties").GetProperty("levels").GetProperty("items").GetProperty("anyOf")[1]));
        Assert.Equal(ChartSpec.SizeKeys.Order(), Keys(root.GetProperty("$defs").GetProperty("size")));
        // An Edge between Nodes says one thing more than one between points (ADR-0954).
        Assert.Equal(ChartSpec.NodeEdgeKeys.Order(), Keys(root.GetProperty("$defs").GetProperty("edges")));
        Assert.Equal(ChartSpec.EdgeKeys.Append("text").Order(), ChartSpec.NodeEdgeKeys.Order());
        Assert.Equal(ChartSpec.GaugeKeys.Order(), Keys(root.GetProperty("properties").GetProperty("gauge").GetProperty("anyOf")[1]));
        Assert.Equal(ChartSpec.PolarKeys.Order(), Keys(root.GetProperty("properties").GetProperty("polar")));
        var map = root.GetProperty("properties").GetProperty("map");
        Assert.Equal(ChartSpec.MapKeys.Order(), Keys(map));
        Assert.Equal(ChartSpec.OutlineTableKeys.Order(), Keys(map.GetProperty("properties").GetProperty("outlines")));
        Assert.Equal(ChartSpec.PlaceTableKeys.Order(), Keys(map.GetProperty("properties").GetProperty("places")));
        var series = root.GetProperty("$defs").GetProperty("series").GetProperty("properties");
        Assert.Equal(ChartSpec.DoneKeys.Order(), Keys(series.GetProperty("done").GetProperty("anyOf")[1]));
        Assert.Equal(ChartSpec.EdgeKeys.Order(), Keys(series.GetProperty("links")));
        Assert.Equal(ChartSpec.ForecastKeys.Order(), Keys(root.GetProperty("$defs").GetProperty("forecast")));
        Assert.Equal(ChartSpec.PointLabelKeys.Order(), Keys(root.GetProperty("$defs").GetProperty("pointLabels")));
        Assert.Equal(ChartSpec.ReferenceLineKeys.Order(), Keys(root.GetProperty("$defs").GetProperty("referenceLine")));
        var cell = root.GetProperty("$defs").GetProperty("lineValue").GetProperty("anyOf")[1];
        Assert.Equal(ChartSpec.CellKeys.Order(), Keys(cell));
        Assert.Equal(ChartSpec.WhereKeys.Order(), Keys(root.GetProperty("$defs").GetProperty("where")));
        var events = root.GetProperty("$defs").GetProperty("eventMark").GetProperty("anyOf");
        Assert.Equal(ChartSpec.EventRowKeys.Order(), Keys(events[0]));
        Assert.Equal(ChartSpec.EventKeys.Order(), Keys(events[1]));
        Assert.False(root.GetProperty("additionalProperties").GetBoolean());
        Assert.Equal(ChartSpec.KindNames.Order(),
            root.GetProperty("$defs").GetProperty("series").GetProperty("properties").GetProperty("kind").GetProperty("enum").EnumerateArray().Select(e => e.GetString()!).Order());
        Assert.Equal(ChartSpec.Version, root.GetProperty("properties").GetProperty("version").GetProperty("const").GetInt32());
        Assert.Equal(ChartSpec.IntervalKeys.Order(), Keys(root.GetProperty("$defs").GetProperty("interval")));
        Assert.Equal(ChartSpec.SurfaceKeys.Order(), Keys(root.GetProperty("$defs").GetProperty("surface")));
        Assert.Equal(ChartSpec.TriangleKeys.Order(), Keys(root.GetProperty("$defs").GetProperty("triangles")));
        Assert.Equal(["version"], root.GetProperty("required").EnumerateArray().Select(e => e.GetString()!));
        // A spec draws series on an axis, or a surface (ticket 77).
        Assert.Equal([["axis", "series"], ["surface"]], root.GetProperty("oneOf").EnumerateArray()
            .Select(o => o.GetProperty("required").EnumerateArray().Select(e => e.GetString()!).ToArray()));
        Assert.Equal("draw_chart", ChartSpec.Tool.Name);
        Assert.Contains("Data Handle", ChartSpec.Tool.Description);
    }

    [Fact] // ADR-0723: the schema is put together from two files, and holds every definition it refers to and no other
    public void The_schema_holds_every_definition_it_refers_to_and_no_other()
    {
        var referred = System.Text.RegularExpressions.Regex.Matches(ChartSpec.Tool.InputSchema, """
            "\$ref":"#/\$defs/(\w+)"
            """).Select(match => match.Groups[1].Value).Distinct();
        using var schema = System.Text.Json.JsonDocument.Parse(ChartSpec.Tool.InputSchema);
        Assert.Equal(schema.RootElement.GetProperty("$defs").EnumerateObject().Select(d => d.Name).Order(StringComparer.Ordinal), referred.Order(StringComparer.Ordinal));
    }
}

// The tree of ADR-0321, its nodes and edges, is read by the shared cases of tests/cases/chart/spec-edges.json, and what its
// tooltip and its table say by reading.json and csv.json.
