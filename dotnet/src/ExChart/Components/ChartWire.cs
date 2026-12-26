using System.Buffers;
using System.Globalization;
using System.Text;
using System.Text.Json;
using global::ExChart.Engine;
using global::ExGrid.Components;
using ScriptFunction = global::ExGrid.Data.ScriptFunction;

namespace ExChart.Components;

/// <summary>
/// A Chart Definition and a Surface Definition as the browser's half reads them (ADR-0370 section 1): the C# records,
/// member for member, in the Script Core's spelling (<c>packages/chart-blazor/src/wire.ts</c>), which the Script Core
/// makes into its own definitions and checks again.
/// </summary>
/// <remarks>
/// Three things in a definition are not data, and each crosses as what it answers. A value keeps the type it was
/// handed in, so a decimal 3.30 is written "3.30" where a number is "3.3"; a series, an axis or a surface may carry
/// the Consumer's Format, a .NET function; and a point may carry a Row Key, any .NET object. Every value the
/// definition holds is written here once, through its writer, and the texts that differ from the Script Core's own
/// writing cross beside it. A writer the chart would ask of a value it does not hold, a tick between the data's
/// positions or a candle's change, cannot be answered that way, and is refused by name rather than sent to answer
/// some values its own way (spine rule 1). A Row Key crosses as a JSON value, and <see cref="RowKeys"/> maps the
/// value a click hands back to the key.
/// </remarks>
internal static class ChartWire
{
    // Why the chart in the browser cannot be handed the definition's Formats, or null when it can: a Format the chart
    // would ask of a value the definition does not hold, which a .NET function cannot answer there (ADR-0420).
    internal static string? Refusal(ChartDefinition definition)
    {
        if (definition.Axis.Format is not null)
        {
            return "The chart's axis has a Format, a .NET function the chart in the browser would ask to write the position under the pointer and "
                + "a range's ends, which it cannot call (ADR-0420). Give the axis a FormatCode or a FormatScript in its place.";
        }
        foreach (var s in definition.Series)
        {
            if (s.Sampler is not null && s.Format is not null)
            {
                return $"'{s.Name}' has a Format, a .NET function the chart in the browser would ask to write the values it samples, which it does not hold, "
                    + "and cannot call (ADR-0420). Give the series a FormatCode or a FormatScript in its place.";
            }
            if (s.Format is not null && s.Kind == SeriesKind.PriceRange)
            {
                return $"'{s.Name}' has a Format, a .NET function the chart in the browser would ask to write a candle's change and a merged candle's volume, "
                    + "values it does not hold, and cannot call (ADR-0420). Give the series a FormatCode or a FormatScript in its place.";
            }
            if (s.Format is not null && s.Kind == SeriesKind.Change)
            {
                return $"'{s.Name}' has a Format, a .NET function the chart in the browser would ask to write where the walk stands, "
                    + "a value it does not hold, and cannot call (ADR-0420). Give the series a FormatCode or a FormatScript in its place.";
            }
            if (s.Format is not null && s.Stack is { } stack && definition.Series.Count(o => o.Panel == s.Panel && o.Stack == stack) > 1)
            {
                return $"'{s.Name}' has a Format, a .NET function the chart in the browser would ask to write the total of the stack '{stack}', "
                    + "a value it does not hold, and cannot call (ADR-0420). Give the stack's series a FormatCode or a FormatScript in its place.";
            }
        }
        return definition.Whole is { } whole ? Refusal(whole) : null;
    }

    /// <summary>The definition as JSON, and the Row Keys its points carry.</summary>
    /// <exception cref="NotSupportedException">The definition holds what the chart in the browser cannot be handed.</exception>
    public static (string Json, RowKeys Rows) Definition(ChartDefinition definition)
    {
        if (Refusal(definition) is { } refused)
            throw new NotSupportedException(refused);
        var held = ChartHeld.Of(definition);
        return (Definition(definition, held), held.Rows);
    }

    /// <summary>The definition as JSON, its values written by the texts <paramref name="held"/> found of them.</summary>
    internal static string Definition(ChartDefinition definition, ChartHeld held) => Json(w => WriteDefinition(w, definition, held, definition.Map?.Outlines));

    /// <summary>
    /// What came for a chart since the browser had it (ADR-0938), as JSON: each update in turn, with the texts of the values it brought to the series
    /// of <paramref name="written"/>, whose values the browser writes by them, and, with <paramref name="kept"/>, the texts of what is still held in place of
    /// all it was sent.
    /// </summary>
    internal static string Updates(ChartDefinition definition, IReadOnlyList<ChartUpdate> updates, IReadOnlySet<string> written, ChartHeld? kept) => Json(w =>
    {
        var series = definition.Series.ToDictionary(s => s.Id, StringComparer.Ordinal);
        w.WriteStartObject();
        w.WriteStartArray("each");
        foreach (var update in updates)
        {
            w.WriteStartObject();
            w.WriteStartArray("points");
            foreach (var (id, points) in update.Points)
            {
                w.WriteStartObject();
                w.WriteString("id", id);
                WritePoints(w, points);
                WriteTexts(w, "texts", !written.Contains(id) ? null
                    : Held(series[id], points).Select(v => (v.ToDouble(), series[id].Write(v))).Distinct().ToList());
                w.WriteEndObject();
            }
            w.WriteEndArray();
            w.WriteStartArray("bars");
            foreach (var (id, bars) in update.Bars)
            {
                w.WriteStartObject();
                w.WriteString("id", id);
                WriteBars(w, bars);
                w.WriteEndObject();
            }
            w.WriteEndArray();
            w.WritePropertyName("from");
            if (update.From is { } from)
                WriteNumber(w, from);
            else
                w.WriteNullValue();
            if (update.ReferenceLines is { } lines)
                WriteReferenceLines(w, lines);
            else
                w.WriteNull("referenceLines");
            if (update.EventMarks is { } marks)
                WriteEventMarks(w, marks);
            else
                w.WriteNull("eventMarks");
            if (update.Notes is { } notes)
                WriteStrings(w, "notes", notes);
            else
                w.WriteNull("notes");
            w.WriteEndObject();
        }
        w.WriteEndArray();
        if (kept is null)
        {
            w.WriteNull("texts");
        }
        else
        {
            w.WriteStartArray("texts");
            foreach (var id in written)
            {
                w.WriteStartObject();
                w.WriteString("id", id);
                WriteTexts(w, "texts", kept.TextsOf(id));
                w.WriteEndObject();
            }
            w.WriteEndArray();
        }
        w.WriteEndObject();
    });

    // `beside` are the outlines that cross beside the definition, or crossed before it, and are not written in it.
    private static void WriteDefinition(Utf8JsonWriter w, ChartDefinition definition, ChartHeld held, IReadOnlyList<MapOutline>? beside)
    {
        w.WriteStartObject();
        WriteAxis(w, definition.Axis);
        w.WriteStartArray("series");
        foreach (var s in definition.Series)
            WriteSeries(w, s, held);
        w.WriteEndArray();
        WriteReferenceLines(w, definition.ReferenceLines);
        w.WriteStartArray("axisBreaks");
        foreach (var b in definition.AxisBreaks)
        {
            w.WriteStartObject();
            w.WriteString("axis", Camel(b.Axis));
            w.WriteString("panel", b.Panel);
            w.WritePropertyName("from");
            WriteValue(w, b.From);
            w.WritePropertyName("to");
            WriteValue(w, b.To);
            w.WriteEndObject();
        }
        w.WriteEndArray();
        WriteEventMarks(w, definition.EventMarks);
        WriteLabels(w, "stackLabels", definition.StackLabels);
        w.WriteStartObject("panelHeights");
        foreach (var (name, height) in definition.PanelHeights)
            w.WriteNumber(name, height);
        w.WriteEndObject();
        w.WriteStartObject("panelScales");
        foreach (var (name, scale) in definition.PanelScales)
            w.WriteString(name, Camel(scale));
        w.WriteEndObject();
        if (definition.YScale is { } yScale)
            w.WriteString("yScale", Camel(yScale));
        else
            w.WriteNull("yScale");
        if (definition.Round is { } round)
            w.WriteString("round", Camel(round));
        else
            w.WriteNull("round");
        WriteHeatMap(w, definition.HeatMap);
        WriteProfiles(w, definition.Profiles);
        if (definition.Parts is { } drawn)
        {
            w.WriteStartObject("parts");
            w.WriteString("as", Camel(drawn.As));
            w.WriteString("title", drawn.Title);
            w.WriteEndObject();
        }
        else
            w.WriteNull("parts");
        if (definition.Flows is { } flows)
        {
            w.WriteStartObject("flows");
            w.WriteString("as", Camel(flows.As));
            w.WriteString("title", flows.Title);
            w.WriteEndObject();
        }
        else
            w.WriteNull("flows");
        if (definition.Stages is { } stages)
        {
            w.WriteStartObject("stages");
            w.WriteString("as", Camel(stages.As));
            w.WriteString("title", stages.Title);
            w.WriteEndObject();
        }
        else
            w.WriteNull("stages");
        if (definition.Gauge is { } gauge)
        {
            w.WriteStartObject("gauge");
            w.WriteString("as", Camel(gauge.As));
            WriteEnds(w, gauge.From, gauge.To);
            w.WriteEndObject();
        }
        else
            w.WriteNull("gauge");
        if (definition.Polar is { } polar)
        {
            w.WriteStartObject("polar");
            w.WriteBoolean("fill", polar.Fill);
            WriteEnds(w, polar.From, polar.To);
            w.WriteEndObject();
        }
        else
            w.WriteNull("polar");
        WriteMap(w, definition.Map, beside);
        if (definition.Nodes is { } nodes)
        {
            w.WriteStartObject("nodes");
            w.WriteString("as", Camel(nodes.As));
            w.WriteString("title", nodes.Title);
            w.WriteStartArray("edges");
            foreach (var (from, to, text) in nodes.Edges)
            {
                w.WriteStartArray();
                RowKeys.WriteWire(w, from);
                RowKeys.WriteWire(w, to);
                w.WriteStringValue(text);
                w.WriteEndArray();
            }
            w.WriteEndArray();
            w.WriteBoolean("directed", nodes.Directed);
            if (nodes.Across is { } across)
                w.WriteBoolean("across", across);
            else
                w.WriteNull("across");
            w.WriteEndObject();
        }
        else
            w.WriteNull("nodes");
        if (definition.Tasks is { } tasks)
        {
            w.WriteStartObject("tasks");
            w.WriteStartArray("links");
            foreach (var (from, to) in tasks.Links)
            {
                w.WriteStartArray();
                RowKeys.WriteWire(w, from);
                RowKeys.WriteWire(w, to);
                w.WriteEndArray();
            }
            w.WriteEndArray();
            if (tasks.Among is { } among)
                WriteStrings(w, "among", among);
            else
                w.WriteNull("among");
            w.WriteEndObject();
        }
        else
            w.WriteNull("tasks");
        w.WriteStartArray("firstKeys");
        foreach (var keys in definition.FirstKeys)
            WriteKeys(w, keys);
        w.WriteEndArray();
        WriteStrings(w, "notes", definition.Notes);
        // The chart of everything, of which this one holds a part (ADR-0934).
        if (definition.Whole is { } whole)
        {
            w.WritePropertyName("whole");
            WriteDefinition(w, whole, held.Whole ?? throw new InvalidOperationException("Internal: what the whole of a chart holds was not read."), beside);
        }
        else
            w.WriteNull("whole");
        w.WriteEndObject();
    }

    /// <summary>The surface as JSON, and each axis' values as the browser holds them, in order.</summary>
    /// <exception cref="NotSupportedException">The surface holds what the surface in the browser cannot be handed.</exception>
    public static (string Json, SurfaceValues Values) Surface(SurfaceDefinition definition)
    {
        var x = Values(definition.X);
        var y = Values(definition.Y);
        var json = Json(w =>
        {
            w.WriteStartObject();
            if (definition.IsMesh)
            {
                w.WriteString("form", "triangles");
                w.WriteString("xTitle", definition.X.Title);
                w.WriteString("yTitle", definition.Y.Title);
                w.WriteString("xScale", Camel(definition.X.Scale));
                w.WriteString("yScale", Camel(definition.Y.Scale));
                WriteWriting(w, "xWriting", Writing(definition.X, x, placedByValue: true));
                WriteWriting(w, "yWriting", Writing(definition.Y, y, placedByValue: true));
                WriteOptional(w, "xFormatCode", NumberCode(definition.X));
                WriteOptional(w, "yFormatCode", NumberCode(definition.Y));
                WriteScript(w, "xFormatScript", definition.X.FormatScript);
                WriteScript(w, "yFormatScript", definition.Y.FormatScript);
                w.WriteStartArray("nodes");
                foreach (var n in definition.Nodes!)
                {
                    w.WriteStartArray();
                    WriteNumber(w, n.X);
                    WriteNumber(w, n.Y);
                    WriteValue(w, n.Z);
                    w.WriteEndArray();
                }
                w.WriteEndArray();
                w.WriteStartArray("triangles");
                foreach (var t in definition.Triangles!)
                {
                    w.WriteStartArray();
                    w.WriteNumberValue(t.A);
                    w.WriteNumberValue(t.B);
                    w.WriteNumberValue(t.C);
                    w.WriteEndArray();
                }
                w.WriteEndArray();
            }
            else
            {
                w.WriteString("form", "grid");
                WriteSurfaceAxis(w, "x", definition.X, x, definition.IsSampled);
                WriteSurfaceAxis(w, "y", definition.Y, y, definition.IsSampled);
                w.WriteStartArray("z");
                foreach (var row in definition.Z)
                {
                    w.WriteStartArray();
                    foreach (var v in row)
                        WriteValue(w, v);
                    w.WriteEndArray();
                }
                w.WriteEndArray();
                if (definition.Method is { } method)
                    w.WriteString("method", method);
                else
                    w.WriteNull("method");
                if (definition.Interpolated is { } interpolated)
                {
                    w.WriteStartArray("interpolated");
                    foreach (var row in interpolated)
                    {
                        w.WriteStartArray();
                        foreach (var b in row)
                            w.WriteBooleanValue(b);
                        w.WriteEndArray();
                    }
                    w.WriteEndArray();
                }
                else
                {
                    w.WriteNull("interpolated");
                }
                w.WriteBoolean("sampled", definition.IsSampled);
            }
            w.WriteString("zTitle", definition.ZTitle);
            w.WriteString("zScale", Camel(definition.ZScale));
            if (definition.Centre is { } centre)
                w.WriteNumber("centre", centre);
            else
                w.WriteNull("centre");
            w.WriteBoolean("flat", definition.Flat);
            if (definition.Contours is { } contours)
            {
                w.WriteStartArray("contours");
                foreach (var level in contours)
                    WriteNumber(w, level);
                w.WriteEndArray();
            }
            else
            {
                w.WriteNull("contours");
            }
            if (definition.Colour is { } colour)
            {
                w.WriteStartObject("colour");
                w.WriteString("title", colour.Title);
                w.WriteStartArray("values");
                foreach (var row in colour.Values)
                {
                    w.WriteStartArray();
                    foreach (var v in row)
                        WriteValue(w, v);
                    w.WriteEndArray();
                }
                w.WriteEndArray();
                WriteTexts(w, "texts", colour.FormatCode is not null || colour.FormatScript is not null ? null
                    : DifferingTexts(colour.Values.SelectMany(r => r).OfType<ChartValue>(), definition.WriteColour, () => $"the values of {colour.Title}"));
                WriteOptional(w, "formatCode", colour.FormatCode);
                WriteScript(w, "formatScript", colour.FormatScript);
                if (colour.Centre is { } about)
                    w.WriteNumber("centre", about);
                else
                    w.WriteNull("centre");
                w.WriteEndObject();
            }
            else
            {
                w.WriteNull("colour");
            }
            w.WriteBoolean("wireframe", definition.Wireframe);
            w.WriteBoolean("floorContours", definition.FloorContours);
            WriteBeside(w, definition, x, y);
            WriteSlices(w, "slices", definition.Slices, definition, new SurfaceValues(x, y));
            WriteOptional(w, "seenFrom", definition.SeenFrom is { } side ? Camel(side) : null);
            // How far the surface lies from what stands beside it is reckoned in the browser, and is no value the surface holds (ADR-0968).
            if (definition.ZFormat is not null && (definition.Compared is not null || definition.Quotes.Count > 0))
            {
                throw new NotSupportedException(
                    $"The surface's Format for {Name(definition.ZTitle, "its values")} would be asked to write how far the surface lies from "
                    + $"{(definition.Compared is { } other ? other.Title : "its quoted points")}, and the surface in the browser cannot call that .NET function (ADR-0420). "
                    + "Give the surface a ZFormatCode or a ZFormatScript in its place.");
            }
            // A mesh's slice reads between its nodes, values the surface does not hold, through the same writer.
            if (definition.ZFormat is not null && definition.IsMesh)
            {
                throw new NotSupportedException(
                    $"The surface's Format for {Name(definition.ZTitle, "its values")} would be asked to write the values a slice through its "
                    + "triangles reads between its nodes, and the surface in the browser cannot call that .NET function (ADR-0420). "
                    + "Give the surface a ZFormatCode or a ZFormatScript in its place.");
            }
            // A code is written by the Script Core's own reader, so it needs no texts (ADR-0420).
            var zTexts = definition.ZFormatCode is not null || definition.ZFormatScript is not null ? null
                : DifferingTexts(HeldZ(definition).Concat(definition.Levels.Select(l => l.Value)), definition.WriteZ, () => $"the surface's values ({Name(definition.ZTitle, "z")})");
            WriteTexts(w, "zTexts", zTexts);
            WriteOptional(w, "zFormatCode", definition.ZFormatCode);
            WriteScript(w, "zFormatScript", definition.ZFormatScript);
            WriteStrings(w, "notes", definition.Notes);
            w.WriteEndObject();
        });
        return (json, new SurfaceValues(x, y));
    }

    /// <summary>Slices as the browser holds them, each value the axis' own at its place, else the value as it crosses, which the browser holds no slice
    /// at and says so.</summary>
    internal static void WriteSlices(Utf8JsonWriter w, string name, SurfaceSlices slices, SurfaceDefinition definition, SurfaceValues values)
    {
        w.WriteStartArray(name);
        foreach (var slice in slices.Items)
            WriteSlice(w, slice, definition, values);
        w.WriteEndArray();
    }

    /// <summary>One slice, as <see cref="WriteSlices"/> writes each.</summary>
    internal static void WriteSlice(Utf8JsonWriter w, SurfaceSlice slice, SurfaceDefinition definition, SurfaceValues values)
    {
        var (axis, held) = slice.Axis == SurfaceSliceAxis.X ? (definition.X, values.X) : (definition.Y, values.Y);
        w.WriteStartObject();
        w.WriteString("axis", Camel(slice.Axis));
        WritePlace(w, "value", axis, held, slice.Value);
        w.WriteEndObject();
    }

    // A value of an axis as the browser holds it there, or the number it is.
    private static void WritePlace(Utf8JsonWriter w, string name, SurfaceAxis axis, object[] held, object value)
    {
        w.WritePropertyName(name);
        var index = axis.IndexOf(value);
        if ((index >= 0 ? held[index] : SurfaceValue(axis, value)) is double number)
            WriteNumber(w, number);
        else
            w.WriteStringValue((string)(index >= 0 ? held[index] : SurfaceValue(axis, value)));
    }

    // What stands beside a surface (ADR-0968): the one it is compared with, the points it is held against and the values it is read against.
    private static void WriteBeside(Utf8JsonWriter w, SurfaceDefinition definition, object[] x, object[] y)
    {
        if (definition.Compared is { } compared)
        {
            w.WriteStartObject("compared");
            w.WriteString("title", compared.Title);
            w.WriteStartArray("values");
            foreach (var row in compared.Values)
            {
                w.WriteStartArray();
                foreach (var v in row)
                    WriteValue(w, v);
                w.WriteEndArray();
            }
            w.WriteEndArray();
            w.WriteEndObject();
        }
        else
        {
            w.WriteNull("compared");
        }
        w.WriteBoolean("difference", definition.Difference);
        w.WriteStartArray("quotes");
        foreach (var quote in definition.Quotes)
        {
            w.WriteStartObject();
            WritePlace(w, "x", definition.X, x, quote.X);
            WritePlace(w, "y", definition.Y, y, quote.Y);
            w.WritePropertyName("z");
            WriteValue(w, quote.Z);
            WriteOptional(w, "name", quote.Name);
            w.WriteEndObject();
        }
        w.WriteEndArray();
        w.WriteStartArray("levels");
        foreach (var level in definition.Levels)
        {
            w.WriteStartObject();
            w.WritePropertyName("value");
            WriteValue(w, level.Value);
            w.WriteString("name", level.Name);
            if (level.Tone is { } tone)
                w.WriteString("tone", Camel(tone));
            else
                w.WriteNull("tone");
            w.WriteEndObject();
        }
        w.WriteEndArray();
    }

    // ---- The chart ----

    private static void WriteAxis(Utf8JsonWriter w, ChartAxis axis)
    {
        w.WriteStartObject("axis");
        w.WriteString("values", Camel(axis.Values));
        w.WriteString("title", axis.Title);
        if (axis.Scale is { } scale)
            w.WriteString("scale", Camel(scale));
        else
            w.WriteNull("scale");
        WriteStrings(w, "labels", axis.Labels);
        w.WriteStartArray("groups");
        foreach (var names in axis.Groups)
        {
            w.WriteStartArray();
            foreach (var name in names) w.WriteStringValue(name);
            w.WriteEndArray();
        }
        w.WriteEndArray();
        w.WriteStartArray("named");
        foreach (var (position, label) in axis.Named)
        {
            w.WriteStartArray();
            WriteNumber(w, position);
            w.WriteStringValue(label);
            w.WriteEndArray();
        }
        w.WriteEndArray();
        w.WriteNumber("daysPerYear", axis.DaysPerYear);
        w.WriteBoolean("packed", axis.Packed);
        w.WriteBoolean("down", axis.Down);
        w.WriteStartArray("opens");
        foreach (var position in axis.Opens) w.WriteNumberValue(position);
        w.WriteEndArray();
        w.WriteStartArray("periods");
        foreach (var period in axis.Periods) w.WriteStringValue(period.ToString());
        w.WriteEndArray();
        w.WriteBoolean("navigator", axis.Navigator);
        w.WriteBoolean("crosshair", axis.Crosshair);
        w.WriteBoolean("grouped", axis.Grouped);
        if (axis.BinWidth is { } bin)
            w.WriteNumber("binWidth", bin);
        else
            w.WriteNull("binWidth");
        WriteOptional(w, "formatCode", axis.FormatCode);
        WriteScript(w, "formatScript", axis.FormatScript);
        w.WriteEndObject();
    }

    private static void WriteLabels(Utf8JsonWriter w, string name, PointLabels? labels)
    {
        if (labels is null)
        {
            w.WriteNull(name);
            return;
        }
        w.WriteStartObject(name);
        w.WriteStartArray("at");
        foreach (var at in labels.At)
            w.WriteStringValue(Camel(at));
        w.WriteEndArray();
        w.WriteStartArray("text");
        foreach (var text in labels.Text)
            w.WriteStringValue(Camel(text));
        w.WriteEndArray();
        w.WriteEndObject();
    }

    private static void WriteHeatMap(Utf8JsonWriter w, HeatMap? heat)
    {
        if (heat is null)
        {
            w.WriteNull("heatMap");
            return;
        }
        w.WriteStartObject("heatMap");
        if (heat.Centre is { } centre)
        {
            w.WritePropertyName("centre");
            WriteNumber(w, centre);
        }
        else
        {
            w.WriteNull("centre");
        }
        WriteOptional(w, "title", heat.Title);
        w.WriteEndObject();
    }

    // How the chart's Profiles are drawn, and what is said of their columns (ADR-0949).
    private static void WriteProfiles(Utf8JsonWriter w, ProfileDrawing? drawing)
    {
        if (drawing is null)
        {
            w.WriteNull("profiles");
            return;
        }
        w.WriteStartObject("profiles");
        w.WriteString("as", Camel(drawing.As));
        w.WriteStartArray("columns");
        foreach (var column in drawing.Columns)
        {
            w.WriteStartObject();
            WriteOptional(w, "formatCode", column.FormatCode);
            if (column.Names is { } names)
                WriteStrings(w, "names", names);
            else
                w.WriteNull("names");
            w.WriteBoolean("reversed", column.Reversed);
            w.WriteEndObject();
        }
        w.WriteEndArray();
        w.WriteEndObject();
    }

    private static void WriteMap(Utf8JsonWriter w, MapDrawing? map, IReadOnlyList<MapOutline>? beside)
    {
        if (map is null)
        {
            w.WriteNull("map");
            return;
        }
        w.WriteStartObject("map");
        w.WritePropertyName("outlines");
        if (map.Outlines.Count > 0 && ReferenceEquals(map.Outlines, beside))
            w.WriteNullValue();
        else
            WriteOutlines(w, map.Outlines);
        w.WriteStartArray("places");
        foreach (var (name, longitude, latitude) in map.Places)
        {
            w.WriteStartObject();
            w.WriteString("name", name);
            w.WriteNumber("longitude", longitude);
            w.WriteNumber("latitude", latitude);
            w.WriteEndObject();
        }
        w.WriteEndArray();
        if (map.Centre is { } centre)
            w.WriteNumber("centre", centre);
        else
            w.WriteNull("centre");
        WriteOptional(w, "title", map.Title);
        if (map.Extent is { } extent)
        {
            w.WriteStartObject("extent");
            w.WriteNumber("west", extent.West);
            w.WriteNumber("south", extent.South);
            w.WriteNumber("east", extent.East);
            w.WriteNumber("north", extent.North);
            w.WriteEndObject();
        }
        else
            w.WriteNull("extent");
        w.WriteEndObject();
    }

    /// <summary>The outlines of a map, each its name and then its rings: a map of the world has ten thousand positions, and none is worth a word of its own.</summary>
    internal static void WriteOutlines(Utf8JsonWriter w, IReadOnlyList<MapOutline> outlines)
    {
        w.WriteStartArray();
        foreach (var (name, rings) in outlines)
        {
            w.WriteStartArray();
            w.WriteStringValue(name);
            foreach (var ring in rings)
            {
                w.WriteStartArray();
                foreach (var degrees in ring)
                    w.WriteNumberValue(degrees);
                w.WriteEndArray();
            }
            w.WriteEndArray();
        }
        w.WriteEndArray();
    }

    private static void WriteEventMarks(Utf8JsonWriter w, IReadOnlyList<EventMark> marks)
    {
        w.WriteStartArray("eventMarks");
        foreach (var m in marks)
        {
            w.WriteStartObject();
            w.WritePropertyName("at");
            WriteNumber(w, m.At);
            w.WriteString("name", m.Name);
            WriteOptional(w, "text", m.Text);
            WriteOptional(w, "series", m.Series);
            WriteOptional(w, "tone", m.Tone is { } tone ? Camel(tone) : null);
            w.WriteEndObject();
        }
        w.WriteEndArray();
    }

    private static void WriteKeys(Utf8JsonWriter w, AppearanceKeys keys)
    {
        w.WriteStartObject();
        w.WriteString("colour", keys.Colour);
        WriteOptional(w, "lineStyle", keys.LineStyle);
        WriteOptional(w, "marker", keys.Marker);
        w.WriteEndObject();
    }

    private static void WriteReferenceLines(Utf8JsonWriter w, IReadOnlyList<ReferenceLine> lines)
    {
        w.WriteStartArray("referenceLines");
        foreach (var l in lines)
        {
            w.WriteStartObject();
            w.WriteString("name", l.Name);
            w.WritePropertyName("at");
            WriteValue(w, l.At);
            w.WritePropertyName("from");
            WriteValue(w, l.From);
            w.WritePropertyName("to");
            WriteValue(w, l.To);
            w.WriteString("axis", Camel(l.Axis));
            WriteOptional(w, "panel", l.Panel);
            WriteOptional(w, "tone", l.Tone is { } tone ? Camel(tone) : null);
            w.WriteBoolean("reach", l.Reach);
            WriteOptional(w, "method", l.Method);
            w.WriteEndObject();
        }
        w.WriteEndArray();
    }

    private static void WriteSeries(Utf8JsonWriter w, ChartSeries s, ChartHeld held)
    {
        w.WriteStartObject();
        w.WriteString("id", s.Id);
        w.WriteString("name", s.Name);
        w.WriteString("kind", Camel(s.Kind));
        w.WriteString("step", Camel(s.Step));
        WriteOptional(w, "held", s.Held is { } until ? Camel(until) : null);
        w.WriteString("axis", Camel(s.Axis));
        w.WriteString("panel", s.Panel);
        WriteOptional(w, "stack", s.Stack);
        w.WriteBoolean("share", s.Share);
        w.WriteBoolean("mirrored", s.Mirrored);
        WriteOptional(w, "formatCode", s.FormatCode);
        WriteScript(w, "formatScript", s.FormatScript);
        w.WritePropertyName("keys");
        if (s.Keys is { } keys)
            WriteKeys(w, keys);
        else
            w.WriteNullValue();
        if (s.FromZero is { } fromZero)
            w.WriteBoolean("fromZero", fromZero);
        else
            w.WriteNull("fromZero");
        w.WriteBoolean("interpolated", s.Interpolated);
        w.WriteStartArray("segments");
        foreach (var g in s.Segments)
        {
            w.WriteStartObject();
            w.WritePropertyName("from");
            WriteNumber(w, g.From);
            w.WritePropertyName("to");
            WriteNumber(w, g.To);
            w.WriteString("method", g.Method);
            w.WriteBoolean("extrapolated", g.Extrapolated);
            w.WriteEndObject();
        }
        w.WriteEndArray();
        w.WriteStartArray("forecasts");
        foreach (var f in s.Forecasts)
        {
            w.WriteStartObject();
            w.WritePropertyName("from");
            WriteNumber(w, f.From);
            w.WritePropertyName("to");
            WriteNumber(w, f.To);
            w.WriteString("meaning", f.Meaning);
            w.WriteEndObject();
        }
        w.WriteEndArray();
        WriteLabels(w, "pointLabels", s.PointLabels);
        WriteSampler(w, s);

        // A Price Range's points are its closes, a Distribution's its medians and a Span series' where each ends, which the browser makes from its rows, its boxes or its
        // Spans, as C# does; and a Profile's, a Part's, a Flow's, a Node's or a task's say where it stands among its series' own.
        var bars = s.Kind == SeriesKind.PriceRange;
        var made = bars || s.Distribution is not null || s.Spans is not null || s.Profiles is not null || s.Parts is not null || s.Flows is not null || s.Nodes is not null || s.Tasks is not null;
        WritePoints(w, made ? [] : s.Points);

        if (s.ColourBy is { } colour)
        {
            w.WriteStartObject("colourBy");
            w.WriteString("title", colour.Title);
            WriteValues(w, "values", colour.Values);
            if (colour.Centre is { } centre)
                w.WriteNumber("centre", centre);
            else
                w.WriteNull("centre");
            w.WriteEndObject();
        }
        else
        {
            w.WriteNull("colourBy");
        }
        if (s.SizeBy is { } size)
        {
            w.WriteStartObject("sizeBy");
            w.WriteString("title", size.Title);
            WriteValues(w, "values", size.Values);
            w.WriteEndObject();
        }
        else
        {
            w.WriteNull("sizeBy");
        }
        w.WriteStartArray("details");
        foreach (var d in s.Details)
        {
            w.WriteStartObject();
            w.WriteString("title", d.Title);
            w.WriteStartArray("values");
            foreach (var v in d.Values)
                WriteOptionalValue(w, v);
            w.WriteEndArray();
            w.WriteEndObject();
        }
        w.WriteEndArray();
        w.WriteStartArray("edges");
        foreach (var e in s.Edges)
        {
            w.WriteStartArray();
            RowKeys.WriteWire(w, e.From);
            RowKeys.WriteWire(w, e.To);
            w.WriteEndArray();
        }
        w.WriteEndArray();
        if (bars)
        {
            WriteBars(w, s.Bars);
        }
        else
        {
            w.WriteNull("bars");
        }
        WriteDistribution(w, s.Distribution);
        WriteSpans(w, s);
        WriteRows(w, s.Profiles);
        WriteTree(w, s.Parts);
        WriteFlows(w, s.Flows);
        WriteNodes(w, s.Nodes);
        WriteTasks(w, s.Tasks);
        if (s.MergeTo is { } mergeTo)
            w.WriteString("mergeTo", Camel(mergeTo));
        else
            w.WriteNull("mergeTo");
        if (s.InBoxes is { } boxes)
        {
            w.WriteStartObject("inBoxes");
            w.WritePropertyName("size");
            WriteValue(w, boxes.Size);
            w.WriteString("as", Camel(boxes.As));
            w.WriteEndObject();
        }
        else
        {
            w.WriteNull("inBoxes");
        }
        WriteTarget(w, s.Target);
        WriteInterval(w, "interval", s.Interval);
        WriteInterval(w, "xInterval", s.XInterval);
        w.WriteStartArray("thinned");
        foreach (var t in s.Thinned)
        {
            w.WriteStartArray();
            WriteNumber(w, t.From);
            WriteNumber(w, t.To);
            WriteNumber(w, t.Min);
            WriteNumber(w, t.Max);
            w.WriteNumberValue(t.Count);
            w.WriteEndArray();
        }
        w.WriteEndArray();
        WriteTexts(w, "texts", held.TextsOf(s.Id));
        w.WriteEndObject();
    }

    // Points as columns: `x` and `y` one entry a point, and the others where any point has one.
    private static void WritePoints(Utf8JsonWriter w, IReadOnlyList<ChartPoint> points)
    {
        w.WriteStartArray("x");
        foreach (var p in points)
            WriteNumber(w, p.X);
        w.WriteEndArray();
        w.WriteStartArray("y");
        foreach (var p in points)
            WriteValue(w, p.Y);
        w.WriteEndArray();
        if (points.Any(p => p.Name is not null))
        {
            w.WriteStartArray("names");
            foreach (var p in points)
                WriteOptionalValue(w, p.Name);
            w.WriteEndArray();
        }
        else
        {
            w.WriteNull("names");
        }
        if (points.Any(p => p.Row is not null))
        {
            w.WriteStartArray("rows");
            foreach (var p in points)
            {
                if (p.Row is { } row)
                    RowKeys.WriteWire(w, row);
                else
                    w.WriteNullValue();
            }
            w.WriteEndArray();
        }
        else
        {
            w.WriteNull("rows");
        }
        if (points.Any(p => p.Part != WalkPart.Change))
        {
            w.WriteStartArray("parts");
            foreach (var p in points)
                w.WriteStringValue(Camel(p.Part));
            w.WriteEndArray();
        }
        else
        {
            w.WriteNull("parts");
        }
    }

    private static void WriteBars(Utf8JsonWriter w, IReadOnlyList<PriceBar> bars)
    {
        w.WriteStartArray("bars");
        foreach (var b in bars)
        {
            w.WriteStartArray();
            WriteNumber(w, b.X);
            WriteValue(w, b.Open);
            WriteValue(w, b.High);
            WriteValue(w, b.Low);
            WriteValue(w, b.Close);
            WriteValue(w, b.Volume);
            w.WriteEndArray();
        }
        w.WriteEndArray();
    }

    // A series sampled from one of the family's own curves crosses as what the curve was made from, and the Script Core
    // makes the same curve again, held to the shared cases (ADR-0420 section 4). The sampler is that curve's when it is
    // the curve's own ValueAt, which delegate equality tells without reading the function. Any other function is the
    // Consumer's, which the chart in the browser would ask at every pixel and cannot call.
    private static void WriteSampler(Utf8JsonWriter w, ChartSeries s)
    {
        if (s.Sampler is not { } sampler)
        {
            w.WriteNull("sampler");
            return;
        }
        w.WriteStartObject("sampler");
        w.WritePropertyName("from");
        WriteNumber(w, sampler.From);
        w.WritePropertyName("to");
        WriteNumber(w, sampler.To);
        w.WriteStartObject("madeFrom");
        if (sampler.Script is { } script)
        {
            // The Consumer's own script, which the browser imports and asks (ADR-0420 section 3).
            w.WriteString("kind", "script");
            w.WriteString("module", script.Module);
            w.WriteString("export", script.Export);
            w.WriteEndObject();
            w.WriteEndObject();
            return;
        }
        switch (sampler.ValueAt.Target)
        {
            case Engine.Interpolation.Interpolant1D curve when sampler.ValueAt.Equals(new Func<double, ChartValue?>(curve.ValueAt)) && curve.Xs.Count > 0:
                // Only Interpolate's methods give a curve its points, and a curve given another method loses them.
                w.WriteString("kind", curve.Method switch
                {
                    "linear" => "linear",
                    "natural cubic spline" => "naturalCubicSpline",
                    var method => throw new InvalidOperationException($"Internal: the interpolation \"{method}\" has no twin in the Script Core."),
                });
                w.WriteStartArray("xs");
                foreach (var x in curve.Xs)
                    WriteNumber(w, x);
                w.WriteEndArray();
                w.WriteStartArray("ys");
                foreach (var y in curve.Ys)
                    WriteNumber(w, y);
                w.WriteEndArray();
                break;
            case Engine.Fitting.FittedCurve curve when sampler.ValueAt.Equals(new Func<double, ChartValue?>(curve.ValueAt)):
                w.WriteString("kind", "fit");
                w.WriteString("method", curve.Method);
                w.WriteStartArray("coefficients");
                foreach (var c in curve.Coefficients)
                    WriteNumber(w, c);
                w.WriteEndArray();
                w.WritePropertyName("rSquared");
                WriteNumber(w, curve.RSquared);
                w.WriteNumber("count", curve.Count);
                w.WritePropertyName("from");
                WriteNumber(w, curve.From);
                w.WritePropertyName("to");
                WriteNumber(w, curve.To);
                w.WriteString("space", Camel(curve.Space));
                break;
            default:
                throw new NotSupportedException(
                    $"'{s.Name}' is sampled from a .NET function, which the chart in the browser would ask for a value at every pixel and cannot call "
                    + "(ADR-0420). Make it with ExChart.Engine.Interpolation.Interpolate or ExChart.Engine.Fitting.Fit, whose curves the chart makes "
                    + "again from what they were made from, sample a ScriptFunction of your own script, or hand it in as its points.");
        }
        w.WriteEndObject();
        w.WriteEndObject();
    }

    // A function of the Consumer's own script, which the browser imports from its module and calls (ADR-0420 section 3).
    private static void WriteScript(Utf8JsonWriter w, string name, ScriptFunction? script)
    {
        if (script is null)
        {
            w.WriteNull(name);
            return;
        }
        w.WritePropertyName(name);
        ScriptFunctionJson.Write(w, script);
    }

    // Every value a series other than a Price Range holds that the chart writes through the series: its points', its bounds',
    // its boxes', its Spans' with how far it is between them, and what it is read against with how far it is from it.
    internal static IEnumerable<ChartValue> Held(ChartSeries s)
    {
        foreach (var v in Held(s, s.Points))
            yield return v;
        if (s.Interval is { } interval)
            foreach (var b in interval.Bounds)
                foreach (var v in new[] { b.Lower, b.Upper })
                    if (v is { } held) yield return held;
        if (s.Distribution is { } distribution)
            foreach (var b in distribution.Boxes)
                foreach (var v in b.Beyond.Select(v => (ChartValue?)v).Concat([b.Low, b.LowerQuartile, b.UpperQuartile, b.High, b.Mean]))
                    if (v is { } figure) yield return figure;
        foreach (var b in s.Spans ?? [])
            foreach (var v in new[] { b.From, b.To, b.Difference })
                if (v is { } said) yield return said;
    }

    /// <summary>Those of <paramref name="points"/> of the series: their own values, and what they are read against with how far they are from it.</summary>
    internal static IEnumerable<ChartValue> Held(ChartSeries s, IReadOnlyList<ChartPoint> points)
    {
        foreach (var p in points)
            if (p.Y is { } y) yield return y;
        if (s.Target is not { } target) yield break;
        var against = target.Values.ToDictionary(t => t.X, t => t.Value);
        foreach (var p in points)
            foreach (var v in new[] { against.GetValueOrDefault(p.X), new ChartSpan(p.X, against.GetValueOrDefault(p.X), p.Y).Difference })
                if (v is { } read) yield return read;
    }

    // What an Amount's bars are read against (ADR-0909).
    private static void WriteTarget(Utf8JsonWriter w, SeriesTarget? target)
    {
        if (target is null)
        {
            w.WriteNull("target");
            return;
        }
        w.WriteStartObject("target");
        w.WriteString("name", target.Name);
        w.WriteStartArray("values");
        foreach (var (x, value) in target.Values)
        {
            w.WriteStartArray();
            WriteNumber(w, x);
            WriteValue(w, value);
            w.WriteEndArray();
        }
        w.WriteEndArray();
        w.WriteEndObject();
    }

    // A Span series' two values at each position, and what its ends are called (ADR-0908).
    private static void WriteSpans(Utf8JsonWriter w, ChartSeries s)
    {
        if (s.Spans is { } spans)
        {
            w.WriteStartArray("spans");
            foreach (var b in spans)
            {
                w.WriteStartArray();
                WriteNumber(w, b.X);
                WriteValue(w, b.From);
                WriteValue(w, b.To);
                w.WriteEndArray();
            }
            w.WriteEndArray();
        }
        else
            w.WriteNull("spans");
        if (s.Ends is { } ends)
        {
            w.WriteStartArray("ends");
            w.WriteStringValue(ends.From);
            w.WriteStringValue(ends.To);
            w.WriteEndArray();
        }
        else
            w.WriteNull("ends");
    }

    // The flows of a Flow series (ADR-0951), each as the names it runs between, its value and its Row Key.
    private static void WriteFlows(Utf8JsonWriter w, IReadOnlyList<ChartFlow>? flows)
    {
        if (flows is null)
        {
            w.WriteNull("flows");
            return;
        }
        w.WriteStartArray("flows");
        foreach (var (from, to, value, row) in flows)
        {
            w.WriteStartArray();
            w.WriteStringValue(from);
            w.WriteStringValue(to);
            WriteValue(w, value);
            if (row is null)
                w.WriteNullValue();
            else
                RowKeys.WriteWire(w, row);
            w.WriteEndArray();
        }
        w.WriteEndArray();
    }

    // The Nodes of a series of them (ADR-0954), each as its name, what it says beside that, its value and its Row Key.
    private static void WriteNodes(Utf8JsonWriter w, IReadOnlyList<ChartNode>? nodes)
    {
        if (nodes is null)
        {
            w.WriteNull("nodes");
            return;
        }
        w.WriteStartArray("nodes");
        foreach (var (name, detail, value, row) in nodes)
        {
            w.WriteStartArray();
            w.WriteStringValue(name);
            w.WriteStringValue(detail);
            WriteValue(w, value);
            if (row is null)
                w.WriteNullValue();
            else
                RowKeys.WriteWire(w, row);
            w.WriteEndArray();
        }
        w.WriteEndArray();
    }

    // The tasks of a series of them (ADR-0962), each as its row's name, from when to when, whether it is a milestone, how much of it is done, what is written in it, its
    // heading and its Row Key.
    private static void WriteTasks(Utf8JsonWriter w, IReadOnlyList<ChartTask>? tasks)
    {
        if (tasks is null)
        {
            w.WriteNull("tasks");
            return;
        }
        w.WriteStartArray("tasks");
        foreach (var task in tasks)
        {
            w.WriteStartArray();
            w.WriteStringValue(task.Name);
            WriteNumber(w, task.From);
            if (task.To is { } to)
                WriteNumber(w, to);
            else
                w.WriteNullValue();
            w.WriteBooleanValue(task.Milestone);
            if (task.Done is { } done)
                WriteNumber(w, done);
            else
                w.WriteNullValue();
            w.WriteStringValue(task.Label);
            w.WriteStringValue(task.Group);
            if (task.Row is { } row)
                RowKeys.WriteWire(w, row);
            else
                w.WriteNullValue();
            w.WriteEndArray();
        }
        w.WriteEndArray();
    }

    // The parts of a Part series (ADR-0950), each as its names under the series, its value and its Row Key. Their member is "tree": "parts" is a Change's.
    private static void WriteTree(Utf8JsonWriter w, IReadOnlyList<ChartPart>? parts)
    {
        if (parts is null)
        {
            w.WriteNull("tree");
            return;
        }
        w.WriteStartArray("tree");
        foreach (var (path, value, row) in parts)
        {
            w.WriteStartArray();
            w.WriteStartArray();
            foreach (var name in path)
                w.WriteStringValue(name);
            w.WriteEndArray();
            WriteValue(w, value);
            if (row is null)
                w.WriteNullValue();
            else
                RowKeys.WriteWire(w, row);
            w.WriteEndArray();
        }
        w.WriteEndArray();
    }

    // The rows of a Profile series (ADR-0949), each as its values, its name and its Row Key.
    private static void WriteRows(Utf8JsonWriter w, IReadOnlyList<ChartProfile>? profiles)
    {
        if (profiles is null)
        {
            w.WriteNull("profiles");
            return;
        }
        w.WriteStartArray("profiles");
        foreach (var (values, name, row) in profiles)
        {
            w.WriteStartArray();
            w.WriteStartArray();
            foreach (var v in values)
                WriteValue(w, v);
            w.WriteEndArray();
            WriteOptionalValue(w, name);
            if (row is null)
                w.WriteNullValue();
            else
                RowKeys.WriteWire(w, row);
            w.WriteEndArray();
        }
        w.WriteEndArray();
    }

    // A Distribution's boxes and what they say (ADR-0907), each box as its position, its five figures, its mean, its count, the values beyond its whiskers, its outline and its values.
    private static void WriteDistribution(Utf8JsonWriter w, Distribution? distribution)
    {
        if (distribution is null)
        {
            w.WriteNull("distribution");
            return;
        }
        w.WriteStartObject("distribution");
        w.WriteString("whiskers", distribution.Whiskers);
        w.WriteString("quartiles", distribution.Quartiles);
        w.WriteNumber("missing", distribution.Missing);
        w.WriteString("density", distribution.Density);
        w.WriteString("widths", distribution.Widths == OutlineWidths.Shared ? "shared" : "each");
        w.WriteStartArray("boxes");
        foreach (var b in distribution.Boxes)
        {
            w.WriteStartArray();
            WriteNumber(w, b.X);
            foreach (var v in new[] { b.Low, b.LowerQuartile, b.Median, b.UpperQuartile, b.High, b.Mean })
                WriteValue(w, v);
            if (b.Count is { } count)
                w.WriteNumberValue(count);
            else
                w.WriteNullValue();
            w.WriteStartArray();
            foreach (var v in b.Beyond)
                WriteValue(w, v);
            w.WriteEndArray();
            // Its outline and its values (ADR-0947), each empty for a box without.
            w.WriteStartArray();
            foreach (var o in b.Outline)
            {
                w.WriteStartArray();
                WriteValue(w, o.Value);
                w.WriteNumberValue(o.Density);
                w.WriteEndArray();
            }
            w.WriteEndArray();
            w.WriteStartArray();
            foreach (var v in b.Values)
                WriteValue(w, v);
            w.WriteEndArray();
            w.WriteEndArray();
        }
        w.WriteEndArray();
        w.WriteEndObject();
    }

    private static void WriteInterval(Utf8JsonWriter w, string name, SeriesInterval? interval)
    {
        if (interval is null)
        {
            w.WriteNull(name);
            return;
        }
        w.WriteStartObject(name);
        w.WriteString("meaning", interval.Meaning);
        w.WriteString("style", Camel(interval.Style));
        w.WriteStartArray("bounds");
        foreach (var b in interval.Bounds)
        {
            w.WriteStartArray();
            WriteNumber(w, b.X);
            WriteValue(w, b.Lower);
            WriteValue(w, b.Upper);
            w.WriteEndArray();
        }
        w.WriteEndArray();
        w.WriteEndObject();
    }

    /// <summary>
    /// The texts a writer gives the values it is asked for, where they differ from the Script Core's own writing of the
    /// number, which is <c>R</c>'s; null where none differs. Two values that cross as one number but are written
    /// differently, a decimal 3.3 and 3.30, are refused: the browser could not tell which to write.
    /// </summary>
    private static List<(double Value, string Text)>? DifferingTexts(IEnumerable<ChartValue> values, Func<ChartValue, string> write, Func<string> what) =>
        Texts(values, write, what).Where(t => !IsOwn(t)).Select(t => (t.Key, t.Value)).ToList() is { Count: > 0 } texts ? texts : null;

    /// <summary>Whether the Script Core writes the value with this text itself.</summary>
    internal static bool IsOwn(KeyValuePair<double, string> written) => written.Value == Own(written.Key);

    /// <summary>The text each value is written with, by the number the browser holds it as.</summary>
    /// <exception cref="NotSupportedException">One number would have two texts.</exception>
    internal static Dictionary<double, string> Texts(IEnumerable<ChartValue> values, Func<ChartValue, string> write, Func<string> what)
    {
        var texts = new Dictionary<double, string>();
        foreach (var value in values)
        {
            var (number, text) = (value.ToDouble(), write(value));
            if (!texts.TryAdd(number, text) && texts[number] != text)
            {
                throw new NotSupportedException(
                    $"{what()} writes the value {Own(number)} both as \"{texts[number]}\" and as \"{text}\": the chart in the browser holds both as one number "
                    + "and could not say which to write (ADR-0370 section 1).");
            }
        }
        return texts;
    }

    private static void WriteTexts(Utf8JsonWriter w, string name, IReadOnlyList<(double Value, string Text)>? texts)
    {
        if (texts is null)
        {
            w.WriteNull(name);
            return;
        }
        w.WriteStartArray(name);
        foreach (var (value, text) in texts)
        {
            w.WriteStartArray();
            WriteNumber(w, value);
            w.WriteStringValue(text);
            w.WriteEndArray();
        }
        w.WriteEndArray();
    }

    // ---- The surface ----

    // Every value a surface holds: its nodes' on a mesh, its grid's otherwise.
    private static IEnumerable<ChartValue> HeldZ(SurfaceDefinition definition) =>
        definition.Nodes is { } nodes ? nodes.Select(n => n.Z).OfType<ChartValue>() : definition.Z.SelectMany(r => r).OfType<ChartValue>();

    // Each axis value as the browser holds it. Two values the axis holds apart, such as 1 and 1.0m or two dates its Format
    // writes alike, would be one value in the browser, which could not tell which a slice is at: refused by name.
    private static object[] Values(SurfaceAxis axis)
    {
        object[] values = [.. axis.Values.Select(v => SurfaceValue(axis, v))];
        var seen = new Dictionary<object, int>();
        for (var i = 0; i < values.Length; i++)
        {
            if (seen.TryGetValue(values[i], out var before))
            {
                throw new NotSupportedException(
                    $"The surface's axis {Name(axis.Title, "")} holds {Describe(axis.Values[before])} and {Describe(axis.Values[i])}, which the surface in the "
                    + $"browser holds as one value, {Convert.ToString(values[i], CultureInfo.InvariantCulture)} (ADR-0370 section 1). Give the axis values "
                    + "of one type that its Format writes apart.");
            }
            seen[values[i]] = i;
        }
        return values;
    }

    private static string Describe(object value) => $"{Convert.ToString(value, CultureInfo.InvariantCulture)} ({value.GetType().Name})";

    /// <summary>A surface axis' value as the browser holds it: a number for a number, else the text the axis writes it as.</summary>
    internal static object SurfaceValue(SurfaceAxis axis, object value) =>
        IsNumber(value) ? Convert.ToDouble(value, CultureInfo.InvariantCulture) : axis.Write(value);

    private static void WriteSurfaceAxis(Utf8JsonWriter w, string name, SurfaceAxis axis, object[] values, bool sampled)
    {
        w.WriteStartObject(name);
        w.WriteString("title", axis.Title);
        w.WriteStartArray("values");
        foreach (var v in values)
        {
            if (v is double d)
                WriteNumber(w, d);
            else
                w.WriteStringValue((string)v);
        }
        w.WriteEndArray();
        w.WriteString("scale", Camel(axis.Scale));
        WriteWriting(w, "writing", Writing(axis, values, placedByValue: axis.Scale != AxisScale.Categories || sampled));
        WriteOptional(w, "formatCode", NumberCode(axis));
        WriteScript(w, "formatScript", axis.FormatScript);
        w.WriteEndObject();
    }

    // A surface axis' number code, which crosses as itself for the Script Core's reader (ADR-0420). A date code's axis
    // crosses as the texts it writes its dates with, which are the values the browser holds.
    private static string? NumberCode(SurfaceAxis axis) =>
        axis.FormatCode is { } code && axis.Values.Count > 0 && IsNumber(axis.Values[0]) ? code : null;

    /// <summary>
    /// How an axis writes its values: as the Script Core does (null); plainly (<c>plain</c>); or by the text of every
    /// value, where any differs from the Script Core's own, the browser writing a tick between them plainly, as C# writes
    /// a tick on an axis with no Format. An axis placed by value, or a mesh's, writes the ticks between its values through
    /// its Format, which the browser cannot call: it crosses only when that Format writes plainly at its values and at
    /// every tick it could be asked for, as a sampled surface's axis does, and is refused by name otherwise.
    /// </summary>
    private static object? Writing(SurfaceAxis axis, object[] values, bool placedByValue)
    {
        // A code or the Consumer's script writes every value in the browser.
        if (NumberCode(axis) is not null || axis.FormatScript is not null)
            return null;
        if (axis.Format is not null && placedByValue)
        {
            if (WritesPlainly(axis, values))
                return "plain";
            throw new NotSupportedException(
                $"The surface's axis {Name(axis.Title, "")} has a Format, which would be asked to write the ticks between its values, and the surface in "
                + "the browser cannot call that .NET function (ADR-0420). Give the axis a FormatCode or a FormatScript in its place, or space it evenly as categories.");
        }
        var texts = new List<(object Value, string Text)>(values.Length);
        var differs = false;
        for (var i = 0; i < values.Length; i++)
        {
            var text = axis.Write(i);
            differs |= text != (values[i] is double d ? Own(d) : (string)values[i]);
            texts.Add((values[i], text));
        }
        return differs ? texts : null;
    }

    // Whether the axis writes its values, and every tick between them it could be asked for, as SurfaceMesh.Plain does.
    private static bool WritesPlainly(SurfaceAxis axis, object[] values)
    {
        if (values.Length == 0 || values.Any(v => v is not double))
            return false;
        for (var i = 0; i < values.Length; i++)
        {
            if (axis.Write(i) != Plain((double)values[i]))
                return false;
        }
        var min = values.Min(v => (double)v);
        var max = values.Max(v => (double)v);
        return Ticks(min, max).All(t => axis.WriteTick(t) == Plain(t));
    }

    // The positions a tick may stand at between min and max: multiples of 1, 2, 2.5 and 5 at the range's magnitude and
    // three finer, and on a logarithmic axis 1, 2 and 5 of each decade.
    private static IEnumerable<double> Ticks(double min, double max)
    {
        yield return min;
        yield return max;
        if (!(max > min) || !double.IsFinite(max - min))
            yield break;
        var top = Math.Floor(Math.Log10(max - min));
        for (var k = top - 3; k <= top; k++)
        {
            foreach (var m in (double[])[1, 2, 2.5, 5])
            {
                var step = m * Math.Pow(10, k);
                for (var j = Math.Ceiling(min / step); j * step <= max; j++)
                    yield return j * step;
            }
        }
        if (min > 0)
        {
            for (var d = Math.Floor(Math.Log10(min)); d <= Math.Ceiling(Math.Log10(max)); d++)
            {
                foreach (var m in (double[])[1, 2, 5])
                {
                    var t = m * Math.Pow(10, d);
                    if (t >= min && t <= max)
                        yield return t;
                }
            }
        }
    }

    private static void WriteWriting(Utf8JsonWriter w, string name, object? writing)
    {
        switch (writing)
        {
            case null:
                w.WriteNull(name);
                break;
            case string tag:
                w.WriteString(name, tag);
                break;
            case List<(object Value, string Text)> texts:
                w.WriteStartArray(name);
                foreach (var (value, text) in texts)
                {
                    w.WriteStartArray();
                    if (value is double d)
                        WriteNumber(w, d);
                    else
                        w.WriteStringValue((string)value);
                    w.WriteStringValue(text);
                    w.WriteEndArray();
                }
                w.WriteEndArray();
                break;
            default:
                throw new InvalidOperationException($"Internal: an axis' writing is a {writing.GetType().Name}.");
        }
    }

    // C#'s SurfaceMesh.Plain, the writing a sampled surface's axis takes, and the Script Core's tickText.
    private static string Plain(double value) =>
        value != 0 && Math.Abs(value) < 1e-4 ? value.ToString("G3", CultureInfo.InvariantCulture) : value.ToString("0.####", CultureInfo.InvariantCulture);

    private static bool IsNumber(object? value) =>
        value is double or float or decimal or int or long or short or byte or sbyte or uint or ulong or ushort;

    private static string Name(string title, string fallback) => string.IsNullOrWhiteSpace(title) ? fallback : title;

    // ---- JSON ----

    /// <summary>The Script Core's own writing of a number, as C#'s <c>R</c> writes it.</summary>
    private static string Own(double value) => value.ToString("R", CultureInfo.InvariantCulture);

    /// <summary>The points selected, by series, as the bridge reads them (ADR-0935): each series' positions, and its points' Row Keys where one has any.</summary>
    /// <exception cref="ArgumentException">A point stands at no position.</exception>
    internal static void Selection(Utf8JsonWriter w, string name, ChartSelection selection)
    {
        w.WriteStartArray(name);
        foreach (var series in selection.Points.GroupBy(p => p.SeriesId, StringComparer.Ordinal))
        {
            w.WriteStartObject();
            w.WriteString("id", series.Key);
            w.WriteStartArray("positions");
            foreach (var point in series)
            {
                if (!double.IsFinite(point.Position))
                    throw new ArgumentException($"A selected point of '{series.Key}' stands at {point.Position}, which is no position (ADR-0935).", nameof(selection));
                w.WriteNumberValue(point.Position);
            }
            w.WriteEndArray();
            if (series.Any(p => p.Row is not null))
            {
                w.WriteStartArray("rows");
                foreach (var point in series)
                {
                    if (point.Row is { } row)
                        RowKeys.WriteWire(w, row);
                    else
                        w.WriteNullValue();
                }
                w.WriteEndArray();
            }
            else
            {
                w.WriteNull("rows");
            }
            w.WriteEndObject();
        }
        w.WriteEndArray();
    }

    /// <summary>The points the browser raised as selected, their Row Keys the ones the definition's points were handed in with.</summary>
    /// <param name="json">What the browser wrote.</param>
    /// <param name="keys">The Row Keys of the definition it was drawn from.</param>
    /// <param name="reaches">Where the chart was updated since, whether a series may still hold a point at a position: those let go of are left out (ADR-0938).
    /// Null where it was drawn from the definition as it is.</param>
    internal static IEnumerable<SelectedPoint> SelectedPoints(JsonElement json, RowKeys keys, Func<string, double, bool>? reaches)
    {
        foreach (var series in json.EnumerateArray())
        {
            var id = series.GetProperty("id").GetString() ?? throw new InvalidOperationException("Internal: the Script Core sent null for a series.");
            var rows = series.GetProperty("rows") is { ValueKind: JsonValueKind.Array } held ? held : (JsonElement?)null;
            var i = 0;
            foreach (var position in series.GetProperty("positions").EnumerateArray())
            {
                var at = position.GetDouble();
                object? key = null;
                var isHeld = rows is not { } row || keys.TryRead(row[i], out key);
                i++;
                if (!isHeld && reaches is null)
                    throw new InvalidOperationException($"Internal: the chart handed back the Row Key {rows!.Value[i - 1].GetRawText()}, which no point of its definition carries.");
                if (isHeld && (reaches is null || reaches(id, at)))
                    yield return new SelectedPoint(id, at, key);
            }
        }
    }

    // The ends asked for of a scale that no axis has, of which either may be left out.
    private static void WriteEnds(Utf8JsonWriter w, double? from, double? to)
    {
        foreach (var (name, end) in new[] { ("from", from), ("to", to) })
        {
            w.WritePropertyName(name);
            if (end is { } at)
                WriteNumber(w, at);
            else
                w.WriteNullValue();
        }
    }

    /// <summary>A number, or the name of one JSON cannot hold.</summary>
    internal static void WriteNumber(Utf8JsonWriter w, double value)
    {
        if (double.IsFinite(value))
            w.WriteNumberValue(value);
        else
            w.WriteStringValue(double.IsNaN(value) ? "NaN" : value > 0 ? "Infinity" : "-Infinity");
    }

    private static void WriteValue(Utf8JsonWriter w, ChartValue? value)
    {
        if (value is { } v)
            WriteNumber(w, v.ToDouble());
        else
            w.WriteNullValue();
    }

    private static void WriteValues(Utf8JsonWriter w, string name, IReadOnlyList<ChartValue?> values)
    {
        w.WriteStartArray(name);
        foreach (var v in values)
            WriteValue(w, v);
        w.WriteEndArray();
    }

    private static void WriteStrings(Utf8JsonWriter w, string name, IEnumerable<string> values)
    {
        w.WriteStartArray(name);
        foreach (var v in values)
            w.WriteStringValue(v);
        w.WriteEndArray();
    }

    private static void WriteOptional(Utf8JsonWriter w, string name, string? value)
    {
        if (value is null)
            w.WriteNull(name);
        else
            w.WriteString(name, value);
    }

    private static void WriteOptionalValue(Utf8JsonWriter w, string? value)
    {
        if (value is null)
            w.WriteNullValue();
        else
            w.WriteStringValue(value);
    }

    /// <summary>The member the script names as <see cref="Camel{TEnum}"/> writes it; a name that is no member, or a
    /// number, is the script's defect, said by name.</summary>
    internal static TEnum Member<TEnum>(string text) where TEnum : struct, Enum =>
        Enum.TryParse<TEnum>(text, ignoreCase: true, out var member) && Enum.IsDefined(member) && Camel(member) == text
            ? member
            : throw new InvalidOperationException($"Internal: the script sent '{text}', which is no {typeof(TEnum).Name}.");

    /// <summary>An enum member as the Script Core spells it: <c>AmountPerPeriod</c> is <c>amountPerPeriod</c>. A value
    /// that names no member is refused here, rather than sent as a number the browser would refuse later.</summary>
    internal static string Camel<TEnum>(TEnum value) where TEnum : struct, Enum
    {
        if (!Enum.IsDefined(value))
            throw new ArgumentOutOfRangeException(nameof(value), value, $"{value} is not a {typeof(TEnum).Name}.");
        var name = value.ToString();
        return string.Concat(char.ToLowerInvariant(name[0]).ToString(), name.AsSpan(1));
    }

    internal static string Json(Action<Utf8JsonWriter> write)
    {
        var buffer = new ArrayBufferWriter<byte>();
        using (var json = new Utf8JsonWriter(buffer))
            write(json);
        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }
}

/// <summary>
/// What a chart holds that the browser holds as less than it is: the Row Key behind each value a click hands back, and the text .NET writes each value with,
/// which is refused where one number would have two (ADR-0370 section 1).
/// </summary>
internal sealed class ChartHeld
{
    // Each series' values with their texts, where the browser writes any by them, and those of the others too: a value that came may be the first.
    private readonly Dictionary<string, Dictionary<double, string>> _texts = new(StringComparer.Ordinal);

    private ChartHeld(RowKeys rows, IReadOnlySet<string>? written) => (Rows, Written) = (rows, written ?? new HashSet<string>(StringComparer.Ordinal));

    /// <summary>The Row Keys the points carry.</summary>
    public RowKeys Rows { get; }

    /// <summary>The series whose values the browser writes by the texts it is sent.</summary>
    public IReadOnlySet<string> Written { get; }

    /// <summary>What the <see cref="ChartDefinition.Whole"/> of the chart holds; null where it has none.</summary>
    public ChartHeld? Whole { get; private init; }

    /// <summary>What <paramref name="definition"/> holds.</summary>
    /// <exception cref="NotSupportedException">The browser would hold two of its values, or two of its Row Keys, as one.</exception>
    public static ChartHeld Of(ChartDefinition definition) => Of(definition, new RowKeys());

    /// <summary>What <paramref name="definition"/> holds where the browser writes the series of <paramref name="written"/> by texts and no other: null where another needs it.</summary>
    public static ChartHeld? Of(ChartDefinition definition, IReadOnlySet<string> written)
    {
        var held = new ChartHeld(new RowKeys(), written);
        held.Read(definition);
        return held._texts.All(s => written.Contains(s.Key) || s.Value.All(ChartWire.IsOwn)) ? held : null;
    }

    private static ChartHeld Of(ChartDefinition definition, RowKeys rows)
    {
        var read = new ChartHeld(rows, null);
        read.Read(definition);
        // A series of decimals is written by its texts from the start, though none differs yet: the next that comes may keep a zero at its end. Not an Amount per
        // period, whose amount a year the browser computes, and would then write as a value.
        var written = definition.Series.Where(s => read._texts.TryGetValue(s.Id, out var texts)
            && (s.Format is not null || !texts.All(ChartWire.IsOwn) || (s.Kind != SeriesKind.AmountPerPeriod && s.Points.Any(p => p.Y is { IsDecimal: true }))));
        var held = new ChartHeld(rows, written.Select(s => s.Id).ToHashSet(StringComparer.Ordinal)) { Whole = definition.Whole is { } whole ? Of(whole, rows) : null };
        foreach (var (id, texts) in read._texts)
            held._texts[id] = texts;
        return held;
    }

    private void Read(ChartDefinition definition)
    {
        foreach (var s in definition.Series)
        {
            foreach (var p in s.Points)
                if (p.Row is { } row)
                    Rows.Take(row, s.Name);
            foreach (var e in s.Edges)
            {
                Rows.Take(e.From, s.Name);
                Rows.Take(e.To, s.Name);
            }
            if (HasTexts(s))
                _texts[s.Id] = ChartWire.Texts(ChartWire.Held(s), s.Write, () => $"'{s.Name}'");
        }
    }

    // A Price Range's change and a merged candle's volume are values the chart computes, which a text of a held value
    // equal to them would write: its values are written as the Script Core writes numbers, or by its code
    // (ADR-0370 section 1). A code is written by the Script Core's own reader, so it needs no texts either (ADR-0420).
    private static bool HasTexts(ChartSeries s) => s.Kind != SeriesKind.PriceRange && s.FormatCode is null && s.FormatScript is null;

    /// <summary>The texts the browser writes a series' values by, those it would write otherwise alone; null for a series it writes itself.</summary>
    public IReadOnlyList<(double Value, string Text)>? TextsOf(string series) =>
        Written.Contains(series) ? _texts[series].Where(t => !ChartWire.IsOwn(t)).Select(t => (t.Key, t.Value)).ToList() : null;

    /// <summary>
    /// Adds what <paramref name="updates"/> brought to <paramref name="definition"/>. False where a value or a Row Key would be held as one with another, which
    /// may have been let go of since, where the browser has to be sent texts it was not told of, and where most of what is held has been let go of.
    /// </summary>
    public bool Takes(ChartDefinition definition, IReadOnlyList<ChartUpdate> updates)
    {
        var series = definition.Series.ToDictionary(s => s.Id, StringComparer.Ordinal);
        foreach (var (id, points) in updates.SelectMany(u => u.Points))
        {
            var s = series[id];
            foreach (var p in points)
                if (p.Row is { } row && !Rows.TryTake(row))
                    return false;
            if (!HasTexts(s))
                continue;
            var texts = _texts[id];
            foreach (var value in ChartWire.Held(s, points))
            {
                var (number, text) = (value.ToDouble(), s.Write(value));
                if (!texts.TryAdd(number, text) && texts[number] != text)
                    return false;
                if (!Written.Contains(id) && !ChartWire.IsOwn(new(number, text)))
                    return false;
            }
            // A value, what it is read against and how far it is from it.
            if (texts.Count > 2 * 3 * s.Points.Count + 1024)
                return false;
        }
        return Rows.Count <= 2 * definition.Series.Sum(s => s.Points.Count + 2 * s.Edges.Count) + 1024;
    }
}

/// <summary>
/// The Row Keys a definition's points carry, by the JSON value each crosses as: text for text, a number for a number,
/// a Boolean for a Boolean, and any other key as the text it is written as in a sentence, invariantly, as the tooltip
/// names a node by it. A click hands the value back, and the key is found by it. Two keys that would cross as one value
/// are refused: a click on either could not say which it was.
/// </summary>
internal sealed class RowKeys
{
    private readonly Dictionary<(char Kind, object Value), object> _keys = [];

    /// <summary>How many are held.</summary>
    public int Count => _keys.Count;

    /// <summary>Holds the Row Key of a point of the series named <paramref name="series"/>.</summary>
    /// <exception cref="NotSupportedException">The browser would hold it as one with another held already.</exception>
    public void Take(object key, string series)
    {
        if (!TryTake(key))
        {
            throw new NotSupportedException(
                $"'{series}' has the Row Keys {Describe(_keys[WireOf(key)])} and {Describe(key)}, which the chart in the browser holds as one value; a click on either "
                + "could not say which it was (ADR-0370 section 1). Give the rows keys that are text or numbers, or a key whose ToString writes each apart.");
        }
    }

    /// <summary>Holds a Row Key; false, and nothing held, where the browser would hold it as one with another.</summary>
    public bool TryTake(object key)
    {
        var wire = WireOf(key);
        if (_keys.TryGetValue(wire, out var before) && !Equals(before, key))
            return false;
        _keys[wire] = key;
        return true;
    }

    /// <summary>Writes <paramref name="key"/> as the value it crosses as.</summary>
    public static void WriteWire(Utf8JsonWriter w, object key) => WriteWire(w, WireOf(key));

    private static void WriteWire(Utf8JsonWriter w, (char Kind, object Value) wire)
    {
        switch (wire.Kind)
        {
            case 's': w.WriteStringValue((string)wire.Value); break;
            case 'n': ChartWire.WriteNumber(w, (double)wire.Value); break;
            case 'b': w.WriteBooleanValue((bool)wire.Value); break;
            default: throw new InvalidOperationException($"Internal: a Row Key of the kind '{wire.Kind}'.");
        }
    }

    /// <summary>The key a click handed back, null for none; false where it is held no longer.</summary>
    public bool TryRead(JsonElement json, out object? key)
    {
        (char, object) wire = json.ValueKind switch
        {
            JsonValueKind.Null or JsonValueKind.Undefined => default,
            JsonValueKind.String => ('s', json.GetString()!),
            JsonValueKind.Number => ('n', json.GetDouble()),
            JsonValueKind.True => ('b', true),
            JsonValueKind.False => ('b', false),
            _ => throw new InvalidOperationException($"Internal: the chart handed back a Row Key of the kind {json.ValueKind}."),
        };
        key = null;
        return wire == default || _keys.TryGetValue(wire, out key);
    }

    private static (char Kind, object Value) WireOf(object key) => key switch
    {
        string text => ('s', text),
        bool flag => ('b', flag),
        double or float or decimal or int or long or short or byte or sbyte or uint or ulong or ushort => ('n', Convert.ToDouble(key, CultureInfo.InvariantCulture)),
        _ => ('s', Convert.ToString(key, CultureInfo.InvariantCulture)
            ?? throw new NotSupportedException($"A Row Key of the type {key.GetType().Name} writes itself as nothing, which the chart in the browser cannot hold.")),
    };

    private static string Describe(object key) => $"{Convert.ToString(key, CultureInfo.InvariantCulture)} ({key.GetType().Name})";
}

/// <summary>A surface's axis values as the browser holds them, in order, by which a slice it hands back is read.</summary>
internal sealed record SurfaceValues(object[] X, object[] Y);
