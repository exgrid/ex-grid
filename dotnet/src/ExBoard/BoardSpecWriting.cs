using System.Buffers;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExGrid;
using ExGrid.Data;
using ExPivot.Engine;

namespace ExBoard;

public static partial class BoardSpec
{
    /// <summary>
    /// A Board as its JSON (ADR-0340), which <see cref="Read(string)"/> reads back to the same Board: what Blazor's
    /// Script adapter hands ExBoard's Script Core, whose reader is the TypeScript one (ADR-0370 section 1). Each part is
    /// written by the writer of what it holds: a grid's columns and View State by <see cref="GridViewStateJson"/>, a
    /// pivot's layout by <see cref="PivotLayoutJson"/>, a chart's spec as it was written, and a figure with each of its
    /// parts saying what differs from it.
    /// </summary>
    internal static string Write(BoardReading board)
    {
        ArgumentNullException.ThrowIfNull(board);
        var buffer = new ArrayBufferWriter<byte>();
        using (var json = new Utf8JsonWriter(buffer))
        {
            json.WriteStartObject();
            json.WriteNumber("version", Version);
            if (board.Title.Length > 0)
                json.WriteString("title", board.Title);
            json.WriteStartObject("inputs");
            foreach (var input in board.Inputs)
            {
                json.WritePropertyName(input.Name);
                json.WriteRawValue(input.WriteDeclaration());
            }
            json.WriteEndObject();
            json.WriteStartArray("views");
            foreach (var view in board.Views)
                WriteView(json, view);
            json.WriteEndArray();
            json.WriteStartArray("layout");
            foreach (var row in board.Layout)
            {
                json.WriteStartObject();
                json.WriteStartArray("views");
                foreach (var cell in row.Cells)
                    json.WriteStringValue(cell.View);
                json.WriteEndArray();
                json.WriteStartArray("widths");
                foreach (var cell in row.Cells)
                    json.WriteNumberValue(cell.Width);
                json.WriteEndArray();
                json.WriteNumber("height", row.Height);
                json.WriteEndObject();
            }
            json.WriteEndArray();
            json.WriteStartArray("links");
            foreach (var link in board.Links)
            {
                json.WriteStartObject();
                json.WriteString("from", link.From);
                WriteNames(json, "to", link.To);
                WriteNames(json, "on", link.On);
                if (link.By == BoardLinkBy.Filters)
                    json.WriteString("by", "filters");
                json.WriteEndObject();
            }
            json.WriteEndArray();
            // Written only where there is one, so that a Board without is read by an earlier version.
            if (board.Sync.Count > 0)
            {
                json.WriteStartArray("sync");
                foreach (var together in board.Sync)
                {
                    json.WriteStartArray();
                    foreach (var id in together)
                        json.WriteStringValue(id);
                    json.WriteEndArray();
                }
                json.WriteEndArray();
            }
            json.WriteStartObject("outputs");
            foreach (var output in board.Outputs)
            {
                json.WriteStartObject(output.Name);
                json.WriteString("from", output.From);
                if (output.Entered)
                    json.WriteBoolean("entered", true);
                else
                    WriteNames(json, "on", output.On);
                json.WriteString("confirm", output.Confirm);
                json.WriteEndObject();
            }
            json.WriteEndObject();
            json.WriteEndObject();
        }
        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }

    private static void WriteView(Utf8JsonWriter json, BoardView view)
    {
        json.WriteStartObject();
        json.WriteString("id", view.Id);
        if (view.Title.Length > 0)
            json.WriteString("title", view.Title);
        switch (view)
        {
            case BoardGridView grid:
                json.WritePropertyName("grid");
                WriteGrid(json, grid.Grid, grid.Highlight, grid.Trends);
                break;
            case BoardPivotView pivot:
                json.WriteStartObject("pivot");
                json.WriteString("data", pivot.Input);
                json.WritePropertyName("layout");
                json.WriteRawValue(PivotLayoutJson.Write(pivot.Layout));
                json.WriteEndObject();
                break;
            case BoardChartView chart:
                json.WritePropertyName("chart");
                json.WriteRawValue(chart.Spec);
                break;
            case BoardPivotChartView { Chart: var ofPivot }:
                PivotChartSpec.Write(json, ofPivot);
                break;
            case BoardFigureView figure:
                json.WritePropertyName("figure");
                WriteFigure(json, figure.Figure);
                break;
            case BoardSheetView sheet:
                json.WritePropertyName("sheet");
                json.WriteRawValue(sheet.Spec);
                break;
            default:
                throw new InvalidOperationException($"Internal: a view of the type {view.GetType().Name}.");
        }
        json.WriteEndObject();
    }

    // A figure as a Board writes it (ADR-0760). A part's input, column and aggregation are written whether or not they are
    // the figure's, and its conditions as they stand beside those of what it is a part of, so that it reads back the same.
    private static void WriteFigure(Utf8JsonWriter json, FigureSpecReading figure)
    {
        json.WriteStartObject();
        WriteMeasure(json, figure, null);
        WritePer(json, figure);
        json.WriteString("format", figure.Format);
        if (figure.Tone is { } tone)
            json.WriteString("tone", tone == ShapedTone.Sign ? "sign" : "negative");
        if (figure.Compare.Count > 0)
        {
            json.WriteStartArray("compare");
            foreach (var one in figure.Compare)
            {
                json.WriteStartObject();
                json.WriteString("label", one.Label);
                WriteMeasure(json, one, figure);
                WritePer(json, one);
                if (one.Tone is { } toned)
                    json.WriteString("tone", FigureSpec.Written(toned));
                json.WriteEndObject();
            }
            json.WriteEndArray();
        }
        if (figure.Trend is { } trend)
        {
            json.WriteStartObject("trend");
            json.WriteString("by", trend.By);
            if (trend.Every is { } every)
                json.WriteString("every", FigureSpec.Written(every));
            WriteWhere(json, trend, figure);
            json.WriteEndObject();
        }
        json.WriteEndObject();
    }

    private static void WritePer(Utf8JsonWriter json, FigurePart part)
    {
        if (part.Per is not { } per)
            return;
        json.WriteStartObject("per");
        WriteMeasure(json, per, part);
        json.WriteEndObject();
    }

    private static void WriteMeasure(Utf8JsonWriter json, FigureMeasure measure, FigureMeasure? beside)
    {
        json.WriteString("data", measure.Data);
        json.WriteString("column", measure.Column);
        json.WriteString("aggregation", FigureSpec.Written(measure.Aggregation));
        WriteWhere(json, measure, beside);
    }

    // The conditions of a measure beside another over the same input: one it took from the other is the other's own object
    // and is left out, so that it is taken again, and one it does not have is lifted, as null.
    private static void WriteWhere(Utf8JsonWriter json, FigureMeasure measure, FigureMeasure? beside)
    {
        IReadOnlyList<FigureCondition> standing = beside is not null && beside.Data == measure.Data ? beside.Where : [];
        var lifted = standing.Where(c => !measure.Where.Any(own => own.Column == c.Column)).ToList();
        var own = measure.Where.Where(c => !standing.Any(s => ReferenceEquals(s, c))).ToList();
        if (lifted.Count + own.Count == 0)
            return;
        WriteConditions(json, "where", lifted, own);
    }

    private static void WriteConditions(Utf8JsonWriter json, string member, IReadOnlyList<FigureCondition> lifted, IReadOnlyList<FigureCondition> own)
    {
        json.WriteStartObject(member);
        foreach (var condition in lifted)
            json.WriteNull(condition.Column);
        foreach (var condition in own)
        {
            json.WritePropertyName(condition.Column);
            switch (condition)
            {
                case FigureList list:
                    json.WriteStartArray();
                    foreach (var value in list.Values)
                        WriteValue(json, value, day: false);
                    json.WriteEndArray();
                    break;
                case FigureRange range:
                    json.WriteStartObject();
                    if (range.From is { } from)
                    {
                        json.WritePropertyName("from");
                        WriteValue(json, from.Value, from.Day);
                    }
                    if (range.To is { } to)
                    {
                        json.WritePropertyName("to");
                        WriteValue(json, to.Value, to.Day);
                    }
                    json.WriteEndObject();
                    break;
                default:
                    throw new InvalidOperationException($"Internal: a condition of the type {condition.GetType().Name}.");
            }
        }
        json.WriteEndObject();
    }

    // A value as data written in JSON writes one of its kind (ADR-0341): a decimal and an integer as text, which the
    // browser reads exactly where a JSON number would pass through a double.
    private static void WriteValue(Utf8JsonWriter json, object? value, bool day)
    {
        switch (value)
        {
            case null:
                json.WriteNullValue();
                break;
            case string text:
                json.WriteStringValue(text);
                break;
            case bool flag:
                json.WriteBooleanValue(flag);
                break;
            case decimal number:
                json.WriteStringValue(number.ToString(CultureInfo.InvariantCulture));
                break;
            case long number:
                json.WriteStringValue(number.ToString(CultureInfo.InvariantCulture));
                break;
            case double number when double.IsFinite(number):
                json.WriteNumberValue(number);
                break;
            case double number:
                json.WriteStringValue(double.IsNaN(number) ? "NaN" : number > 0 ? "Infinity" : "-Infinity");
                break;
            case DateTime date:
                json.WriteStringValue(date.ToString(day ? "yyyy-MM-dd" : "yyyy-MM-ddTHH:mm:ss.fffffff", CultureInfo.InvariantCulture));
                break;
            default:
                throw new InvalidOperationException($"Internal: {value.GetType().Name} is no value a Snapshot holds.");
        }
    }

    // A grid as a Board writes it: each column's header and format beside the width and pinning its View State holds,
    // and the View State's sorts and filter, as its own writer writes them.
    private static void WriteGrid(Utf8JsonWriter json, GridViewSpecReading grid, IReadOnlyList<GridHighlight> highlight, IReadOnlyList<GridTrend> trends)
    {
        var state = JsonNode.Parse(GridViewStateJson.Write(grid.ViewState)) as JsonObject
            ?? throw new InvalidOperationException("Internal: the View State's writer wrote no object.");
        var shown = Member(state, "columns").AsArray();
        if (shown.Count != grid.Columns.Count)
            throw new InvalidOperationException($"Internal: a grid of {grid.Columns.Count} columns holds a View State of {shown.Count}.");
        json.WriteStartObject();
        json.WriteString("data", grid.Data);
        json.WriteStartArray("columns");
        for (var i = 0; i < grid.Columns.Count; i++)
        {
            var column = grid.Columns[i];
            var held = shown[i] as JsonObject ?? throw new InvalidOperationException($"Internal: the View State's writer wrote column {i} as no object.");
            if ((string?)held["column"] != column.Column)
                throw new InvalidOperationException($"Internal: a grid's column {i} is '{column.Column}', and its View State's '{held["column"]}'.");
            json.WriteStartObject();
            json.WriteString("column", column.Column);
            json.WriteString("header", column.Header);
            if (column.Format is { } format)
                json.WriteString("format", format);
            if (column.Tone is { } tone)
                json.WriteString("tone", tone == ShapedTone.Sign ? "sign" : "negative");
            if (column.Aggregation is { } aggregation)
                json.WriteString("aggregation", GridAggregations.Written(aggregation));
            if (trends.FirstOrDefault(trend => trend.Column == column.Column) is { } drawn)
                WriteTrend(json, drawn);
            json.WritePropertyName("width");
            Member(held, "width").WriteTo(json);
            json.WritePropertyName("pinned");
            Member(held, "pinned").WriteTo(json);
            json.WriteEndObject();
        }
        json.WriteEndArray();
        json.WritePropertyName("sorts");
        Member(state, "sorts").WriteTo(json);
        if (state["filter"] is { } filter)
        {
            json.WritePropertyName("filter");
            filter.WriteTo(json);
        }
        if (grid.GroupBy.Count > 0)
        {
            WriteNames(json, "groupBy", grid.GroupBy);
            json.WriteNumber("openLevels", grid.OpenLevels);
        }
        // Written where a column has an aggregation, since the row is there then unless the Board leaves it out.
        if (grid.Columns.Any(column => column.Aggregation is not null))
            json.WriteBoolean("grandTotalRow", grid.GrandTotalRow);
        if (highlight.Count > 0)
        {
            json.WriteStartArray("highlight");
            foreach (var entry in highlight)
                WriteHighlight(json, entry);
            json.WriteEndArray();
        }
        json.WriteEndObject();
    }

    private static void WriteTrend(Utf8JsonWriter json, GridTrend trend)
    {
        json.WriteStartObject("trend");
        switch (trend)
        {
            case GridTrendAlong along:
                json.WriteString("by", along.By);
                if (along.Every is { } every)
                    json.WriteString("every", FigureSpec.Written(every));
                break;
            case GridTrendOfColumns { Of: var of }:
                WriteNames(json, "of", of);
                break;
            default:
                throw new InvalidOperationException($"Internal: a trend of the type {trend.GetType().Name}.");
        }
        json.WriteString("as", GridTrends.Written(trend.Drawing));
        json.WriteEndObject();
    }

    private static void WriteHighlight(Utf8JsonWriter json, GridHighlight entry)
    {
        json.WriteStartObject();
        switch (entry)
        {
            case GridLookHighlight look:
                WriteConditions(json, "when", [], look.When);
                if (look.Columns is { } columns)
                    WriteNames(json, "columns", columns);
                json.WriteString("look", GridHighlighting.Written(look.Look));
                break;
            case GridPaintHighlight paint:
                WriteNames(json, "columns", paint.Columns);
                json.WriteString("paint", GridHighlighting.Written(paint.Paint));
                break;
            default:
                throw new InvalidOperationException($"Internal: an entry of the type {entry.GetType().Name}.");
        }
        json.WriteEndObject();
    }

    private static JsonNode Member(JsonObject owner, string name) =>
        owner[name] ?? throw new InvalidOperationException($"Internal: the View State's writer wrote no '{name}'.");

    private static void WriteNames(Utf8JsonWriter json, string member, IReadOnlyList<string> names)
    {
        json.WriteStartArray(member);
        foreach (var name in names)
            json.WriteStringValue(name);
        json.WriteEndArray();
    }
}
