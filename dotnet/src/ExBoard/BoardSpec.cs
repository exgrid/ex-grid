using System.Text.Json;
using ExChart.Engine;
using ExGrid;
using ExGrid.Data;
using ExPivot.Engine;

namespace ExBoard;

/// <summary>A Board read (ADR-0340): its title, inputs, views and layout.</summary>
/// <param name="Title">The Board's title, or empty when it gives none.</param>
/// <param name="Inputs">The inputs, in the order the Board declares them.</param>
/// <param name="Views">The views, in the order the Board lists them.</param>
/// <param name="Layout">The rows the views are laid out in, top to bottom.</param>
/// <param name="Links">The links, in the order the Board lists them.</param>
/// <param name="Outputs">The outputs, in the order the Board declares them.</param>
public sealed record BoardReading(string Title, IReadOnlyList<BoardInput> Inputs, IReadOnlyList<BoardView> Views, IReadOnlyList<BoardRow> Layout,
    IReadOnlyList<BoardLink> Links, IReadOnlyList<BoardOutputDeclaration> Outputs)
{
    /// <summary>The charts read and narrowed together (ADR-0932), by their views' ids, a list for each that belong together.</summary>
    public IReadOnlyList<IReadOnlyList<string>> Sync { get; init; } = [];

    /// <summary>The input named <paramref name="name"/>, or null.</summary>
    public BoardInput? Input(string name) => Inputs.FirstOrDefault(i => i.Name == name);

    /// <summary>The view whose id is <paramref name="id"/>, or null.</summary>
    public BoardView? View(string id) => Views.FirstOrDefault(v => v.Id == id);
}

/// <summary>A view of a Board: a grid, a pivot, a chart, a pivot's chart, a figure or a sheet over its inputs.</summary>
public abstract record BoardView
{
    private protected BoardView(string id, string title)
    {
        Id = id;
        Title = title;
    }

    /// <summary>The view's id, by which the layout places it.</summary>
    public string Id { get; }

    /// <summary>The view's title, or empty when it gives none.</summary>
    public string Title { get; }

    /// <summary>The inputs the view reads.</summary>
    public abstract IReadOnlyList<string> Data { get; }
}

/// <summary>A grid view (ADR-0342): its spec read against its input's declaration.</summary>
public sealed record BoardGridView : BoardView
{
    internal BoardGridView(string id, string title, GridViewSpecReading grid, IReadOnlyList<GridHighlight> highlight, IReadOnlyList<GridTrend> trends)
        : base(id, title)
    {
        Grid = grid;
        Highlight = highlight;
        Trends = trends;
    }

    /// <summary>The grid's spec.</summary>
    public GridViewSpecReading Grid { get; }

    /// <summary>What it highlights by value (ADR-0896), in the order written; empty where nothing is.</summary>
    public IReadOnlyList<GridHighlight> Highlight { get; }

    /// <summary>The small lines and columns it draws beside its numbers (ADR-0958), in its columns' order; empty where none is.</summary>
    public IReadOnlyList<GridTrend> Trends { get; }

    /// <inheritdoc />
    public override IReadOnlyList<string> Data => [Grid.Data];
}

/// <summary>A pivot view: the input it reads and its Pivot Layout (ADR-0059), every field it places
/// declared by the input.</summary>
public sealed record BoardPivotView : BoardView
{
    internal BoardPivotView(string id, string title, string data, PivotLayout layout)
        : base(id, title)
    {
        Input = data;
        Layout = layout;
    }

    /// <summary>The input the pivot reads.</summary>
    public string Input { get; }

    /// <summary>The pivot's layout.</summary>
    public PivotLayout Layout { get; }

    /// <inheritdoc />
    public override IReadOnlyList<string> Data => [Input];
}

/// <summary>A chart view: a Chart Spec whose tables are the Board's inputs (ADR-0320 as rewritten by
/// ADR-0340), kept as written and read against its inputs' data when the Board is drawn.</summary>
public sealed record BoardChartView : BoardView
{
    internal BoardChartView(string id, string title, string spec, IReadOnlyList<string> data, IReadOnlyList<BoardChartSeries> series, AxisValues? axis, ChartPeriod? shows, bool isSurface = false)
        : base(id, title)
    {
        Spec = spec;
        Data = data;
        Series = series;
        Axis = axis;
        Shows = shows;
        IsSurface = isSurface;
    }

    /// <summary>The Chart Spec, as JSON.</summary>
    public string Spec { get; }

    /// <inheritdoc />
    public override IReadOnlyList<string> Data { get; }

    /// <summary>What each of its series reads its points from: what a link that starts at the chart is held to (ADR-0936).</summary>
    public IReadOnlyList<BoardChartSeries> Series { get; }

    /// <summary>What the positions of its axis are: what charts read together share (ADR-0932). Null for one that shares none: circles, rows on several columns, the parts of a whole, flows, stages, names that edges join, dials, or names around a middle.</summary>
    public AxisValues? Axis { get; }

    /// <summary>The Chart Period it opens at, its axis' <c>shows</c> (ADR-0939); null for the whole.</summary>
    public ChartPeriod? Shows { get; }

    /// <summary>Whether it is a 3D surface or a contour map (ADR-0965), which has no series: a link may narrow it, and none starts at it.</summary>
    public bool IsSurface { get; }
}

/// <summary>A Figure View (ADR-0760): one Aggregation of one column, large, with what it is compared with.</summary>
public sealed record BoardFigureView : BoardView
{
    internal BoardFigureView(string id, string title, FigureSpecReading figure)
        : base(id, title)
    {
        Figure = figure;
        Data = FigureSpec.InputsOf(figure);
    }

    /// <summary>The figure's spec.</summary>
    public FigureSpecReading Figure { get; }

    /// <inheritdoc />
    public override IReadOnlyList<string> Data { get; }
}

/// <summary>A sheet view (ADR-0800): Sheets of Entries, Formulas among them, that read the Board's inputs by
/// name.</summary>
public sealed record BoardSheetView : BoardView
{
    internal BoardSheetView(string id, string title, string spec, SheetViewSpecReading sheet)
        : base(id, title)
    {
        Spec = spec;
        Sheet = sheet;
    }

    /// <summary>The sheet's spec, as JSON.</summary>
    public string Spec { get; }

    /// <summary>The sheet's spec, read against its inputs' declarations.</summary>
    public SheetViewSpecReading Sheet { get; }

    /// <summary>The inputs its Formulas read by name; none for a sheet that stands on its own.</summary>
    public override IReadOnlyList<string> Data => Sheet.Data;
}

/// <summary>What a series of a chart view reads its points from (ADR-0936).</summary>
/// <param name="Data">The input.</param>
/// <param name="X">The column that places its points along the axis; null for the slices of one circle, which stand at one place.</param>
public sealed record BoardChartSeries(string Data, string? X);

/// <summary>A row of a Board's layout: its views, left to right, each with its share of the row's
/// width, and the height their data is drawn at.</summary>
/// <param name="Cells">The views in the row.</param>
/// <param name="Height">The height, in CSS pixels, of each view's data: a grid's or a pivot's viewport,
/// a chart's stage, a sheet with its Formula Bar. A view's title and a chart's toolbar stand above it, and a Figure View is as tall as its text
/// (ADR-0760).</param>
public sealed record BoardRow(IReadOnlyList<BoardCell> Cells, double Height);

/// <summary>A view's place in a row.</summary>
/// <param name="View">The view's id.</param>
/// <param name="Width">Its share of the row's width, a whole number from 1: views of widths 2 and 1
/// take two thirds and one third.</param>
public sealed record BoardCell(string View, int Width);

/// <summary>
/// The Board's JSON (ADR-0340), as an AI writes it once and a workflow runs it again and again:
/// <code>
/// {"version": 1, "title": "Desk P&amp;L",
///  "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, …]}},
///  "views": [{"id": "blotter", "title": "Trades", "grid": {…}},
///            {"id": "byDesk", "pivot": {"data": "trades", "layout": {…}}},
///            {"id": "curve", "chart": {…}}, {"id": "total", "figure": {…}}],
///  "layout": [{"views": ["total"]}, {"views": ["blotter", "byDesk"], "widths": [2, 1], "height": 360}, {"views": ["curve"]}],
///  "links": [{"from": "blotter", "to": ["byDesk", "curve"], "on": ["desk"]}],
///  "sync": [["curve", "volatility"]],
///  "outputs": {"chosen": {"from": "blotter", "on": ["tradeId"], "confirm": "Book these trades"}}}
/// </code>
/// A grid is <see cref="GridViewSpec"/>'s spec, a pivot names its input and holds a
/// <see cref="PivotLayoutJson"/> layout, a chart is a Chart Spec whose series name inputs in their
/// <c>data</c>, a figure is one Aggregation of a column shown large (<see cref="FigureSpecReading"/>, ADR-0760), and a
/// sheet writes cells by address, its Formulas reading inputs by name (<see cref="SheetViewSpecReading"/>, ADR-0800).
/// The layout is rows of views, never free placement, and every view stands in it once.
/// <para>What reading refuses, with a <see cref="BoardRefusedException"/> naming the path and the reason
/// in one sentence: text that is not JSON, or a member written twice; a version missing, or other than
/// <see cref="Version"/>; a member the Board does not have; an input's declaration
/// (<see cref="BoardInput.Read"/>); a view with no id, an id twice, or other than one of grid, pivot,
/// chart, figure and sheet; a view naming an input the Board does not declare, or a column or field the input does not
/// declare; a pivot layout its reader refuses; a Chart Spec its reader refuses when read against the
/// declarations, a column they do not declare included; a sheet's spec ADR-0800's list refuses; and a layout that places a view twice, leaves one out,
/// names one that is not there, or gives widths or heights that are no widths or heights; and a link
/// (<see cref="BoardLink"/>) from a view that is not a grid or a pivot, on a field a pivot does not place
/// in its rows or columns, to a view that is not there, to its own
/// view or one that narrows it, on a column its views' inputs do not all declare of one kind; charts read together that are
/// fewer than two, are no charts drawn along an axis, stand in two lists, or whose axes hold other values; a pivot that sums a
/// column dividing by another (ADR-0802); and an
/// output (<see cref="BoardOutputDeclaration"/>) from a view that is not a grid, on a column its input
/// does not declare or computes, or with no confirm action to raise it.</para>
/// </summary>
public static partial class BoardSpec
{
    /// <summary>The version of the Board this reader reads.</summary>
    public const int Version = 1;

    /// <summary>A row's height when the layout gives none, in CSS pixels.</summary>
    public const double DefaultRowHeight = 320;

    private static readonly string[] RootKeys = ["version", "title", "inputs", "views", "layout", "links", "outputs", "sync"];
    private static readonly string[] OutputKeys = ["from", "on", "entered", "confirm"];
    private static readonly string[] LinkKeys = ["from", "to", "on", "by"];
    private static readonly string[] ViewKeys = ["id", "title", "grid", "pivot", "chart", "figure", "sheet"];
    private static readonly string[] Kinds = ["grid", "pivot", "chart", "figure", "sheet"];
    private static readonly string[] PivotKeys = ["data", "layout"];
    private static readonly string[] RowKeys = ["views", "widths", "height"];

    /// <summary>Reads <paramref name="json"/>.</summary>
    /// <exception cref="BoardRefusedException">The Board cannot be drawn; the message says where and why.</exception>
    public static BoardReading Read(string json)
    {
        ArgumentNullException.ThrowIfNull(json);
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(json, new JsonDocumentOptions { AllowDuplicateProperties = false });
        }
        catch (JsonException e)
        {
            throw new BoardRefusedException("", $"The Board is not JSON: {e.Message}");
        }
        using (document)
            return Read(document.RootElement);
    }

    /// <summary>
    /// A Chart Spec as a Board of one view (ADR-0320 as rewritten by ADR-0340, Q4), as <c>draw_chart</c>
    /// draws it while an AI composes: each Data Handle the spec names becomes an input declared with the
    /// shape of the table the host holds for it, and the spec is the Board's one view, <see cref="ChartViewId"/>.
    /// Bind it with each handle's Snapshot under the handle's name. The spec is read first as the tool reads
    /// it, so a handle the host does not know, or a spec the tool refuses, is refused with the spec's own path.
    /// </summary>
    /// <param name="chartSpec">The Chart Spec, as <c>draw_chart</c> takes it.</param>
    /// <param name="tables">The shape of each table the host holds, by its Data Handle.</param>
    /// <exception cref="BoardRefusedException">The spec cannot be drawn; the path is the spec's own.</exception>
    public static BoardReading OfChart(string chartSpec, IReadOnlyDictionary<string, DataShape> tables)
    {
        ArgumentNullException.ThrowIfNull(chartSpec);
        ArgumentNullException.ThrowIfNull(tables);
        var named = new List<string>();
        try
        {
            ChartSpec.Check(chartSpec, handle =>
            {
                if (!tables.TryGetValue(handle, out var shape))
                    return null;
                if (!named.Contains(handle))
                    named.Add(handle);
                return new DeclaredColumns(shape);
            });
        }
        catch (ChartSpecRefusedException e)
        {
            throw new BoardRefusedException(e.Path, e.Message);
        }
        var buffer = new System.Buffers.ArrayBufferWriter<byte>();
        using (var json = new Utf8JsonWriter(buffer))
        {
            json.WriteStartObject();
            json.WriteNumber("version", Version);
            json.WriteStartObject("inputs");
            foreach (var handle in named)
            {
                json.WriteStartObject(handle);
                json.WriteStartArray("columns");
                foreach (var column in tables[handle].Columns)
                {
                    json.WriteStartObject();
                    json.WriteString("name", column.Name);
                    json.WriteString("type", BoardInput.NameOf(column.Kind));
                    json.WriteEndObject();
                }
                json.WriteEndArray();
                json.WriteEndObject();
            }
            json.WriteEndObject();
            json.WriteStartArray("views");
            json.WriteStartObject();
            json.WriteString("id", ChartViewId);
            json.WritePropertyName("chart");
            json.WriteRawValue(chartSpec);
            json.WriteEndObject();
            json.WriteEndArray();
            json.WriteStartArray("layout");
            json.WriteStartObject();
            json.WriteStartArray("views");
            json.WriteStringValue(ChartViewId);
            json.WriteEndArray();
            json.WriteEndObject();
            json.WriteEndArray();
            json.WriteEndObject();
        }
        try
        {
            return Read(System.Text.Encoding.UTF8.GetString(buffer.WrittenSpan));
        }
        catch (BoardRefusedException e)
        {
            // Anything else is in the inputs made from the host's tables, which the spec does not write. A
            // DataShape already holds only what an input declares, so this is a guard, not a path taken.
            throw e.Path.StartsWith(ChartPath, StringComparison.Ordinal)
                ? new BoardRefusedException(e.Path[ChartPath.Length..].TrimStart('.'), e.Message)
                : new BoardRefusedException("", $"A table the spec names cannot be a Board Input: {e.Message}");
        }
    }

    /// <summary>The id of the one view of a Board <see cref="OfChart"/> makes.</summary>
    public const string ChartViewId = "chart";

    private const string ChartPath = "views[0].chart";

    private static BoardReading Read(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException("", "A Board is a JSON object.");
        // The version first: a Board of another version is told so, not about a member it may have.
        if (!root.TryGetProperty("version", out var version) || version.ValueKind != JsonValueKind.Number)
            throw new BoardRefusedException("version", $"A Board says its version; this reader reads version {Version}.");
        if (!version.TryGetInt32(out var number) || number != Version)
            throw new BoardRefusedException("version", $"The Board is version {version.GetRawText()}, and this reader reads version {Version} only.");
        Members(root, RootKeys, "", "The Board");
        var title = OptionalText(root, "title", "title", "The Board's title");

        if (!root.TryGetProperty("inputs", out var inputsValue) || inputsValue.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException("inputs", "A Board declares its inputs, by name, in 'inputs'.");
        var inputs = new List<BoardInput>();
        foreach (var input in inputsValue.EnumerateObject())
            inputs.Add(BoardInput.Read(input.Name, input.Value, $"inputs.{input.Name}"));
        // A sheet can stand on its own; every other view shows data (ADR-0800).
        if (inputs.Count == 0 && !(root.TryGetProperty("views", out var alone) && alone.ValueKind == JsonValueKind.Array && alone.GetArrayLength() > 0
            && alone.EnumerateArray().All(view => view.ValueKind == JsonValueKind.Object && view.TryGetProperty("sheet", out _))))
        {
            throw new BoardRefusedException("inputs", "A Board declares at least one input, unless every view is a sheet.");
        }
        DataShape? Shape(string name) => inputs.FirstOrDefault(i => i.Name == name)?.Shape;

        if (!root.TryGetProperty("views", out var viewsValue) || viewsValue.ValueKind != JsonValueKind.Array || viewsValue.GetArrayLength() == 0)
            throw new BoardRefusedException("views", "A Board lists its views in 'views'.");
        var views = new List<BoardView>();
        var i = 0;
        foreach (var view in viewsValue.EnumerateArray())
        {
            var read = ReadView(view, $"views[{i++}]", Shape);
            if (views.Any(v => v.Id == read.Id))
                throw new BoardRefusedException($"views[{i - 1}].id", $"Two views have the id '{read.Id}'.");
            views.Add(read);
        }
        // A pivot may stand after its chart, so a chart is read against it once every view is (ADR-0895).
        for (var v = 0; v < views.Count; v++)
        {
            if (views[v] is not BoardPivotChartView { Chart: var chart } view)
                continue;
            var at = $"views[{v}].chart";
            var named = views.FirstOrDefault(one => one.Id == chart.Pivot)
                ?? throw new BoardRefusedException($"{at}.pivot", $"The chart is of pivot '{chart.Pivot}', which the Board does not have.");
            if (named is not BoardPivotView pivot)
                throw new BoardRefusedException($"{at}.pivot", $"The chart is of view '{chart.Pivot}', a {KindOf(named)}; it names a pivot.");
            PivotChartSpec.Check(chart, at, pivot, Shape(pivot.Input)!);
            views[v] = new BoardPivotChartView(view.Id, view.Title, chart, pivot.Data);
        }

        var layout = ReadLayout(root, views);
        var links = ReadLinks(root, views, Shape);
        return new BoardReading(title, inputs, views, layout, links, ReadOutputs(root, views, inputs)) { Sync = ReadSync(root, views) };
    }

    // The charts read together (ADR-0932), each held to the first of its list.
    private static List<IReadOnlyList<string>> ReadSync(JsonElement root, List<BoardView> views)
    {
        var sync = new List<IReadOnlyList<string>>();
        if (!root.TryGetProperty("sync", out var list))
            return sync;
        if (list.ValueKind != JsonValueKind.Array)
            throw new BoardRefusedException("sync", "A Board lists the charts read together in 'sync', a list of views for each that belong together.");
        const string few = "Charts are read together two or more at a time: a list names at least two views.";
        var placed = new HashSet<string>(StringComparer.Ordinal);
        var s = 0;
        foreach (var together in list.EnumerateArray())
        {
            var path = $"sync[{s++}]";
            var ids = Names(together, path, few);
            if (ids.Count < 2)
                throw new BoardRefusedException(path, few);
            BoardChartView? first = null;
            for (var i = 0; i < ids.Count; i++)
            {
                var (id, at) = (ids[i], $"{path}[{i}]");
                var view = views.FirstOrDefault(v => v.Id == id) ?? throw new BoardRefusedException(at, $"The list names view '{id}', which the Board does not have.");
                if (view is BoardPivotChartView)
                    throw new BoardRefusedException(at, $"The list names view '{id}', the chart of a pivot, which is read with no other chart.");
                if (view is not BoardChartView chart)
                    throw new BoardRefusedException(at, $"The list names view '{id}', a {KindOf(view)}; charts are read together, and no other view.");
                if (chart.IsSurface)
                    throw new BoardRefusedException(at, $"The list names view '{id}', a 3D surface, which is read with no other chart.");
                if (chart.Axis is null)
                    throw new BoardRefusedException(at, $"The list names view '{id}', whose chart is read along no axis.");
                if (!placed.Add(id))
                    throw new BoardRefusedException(at, $"View '{id}' stands in another list already; a chart is read with those of one list.");
                first ??= chart;
                if (chart.Axis != first.Axis)
                    throw new BoardRefusedException(at, $"View '{id}' is along {Along(chart)} and view '{first.Id}' along {Along(first)}; charts read together have axes that hold the same.");
                if (chart.Shows != first.Shows)
                    throw new BoardRefusedException(at, $"View '{id}' opens at {OpensAt(chart)} and view '{first.Id}' at {OpensAt(first)}; charts read together show one range, so each says the same 'axis.shows'.");
            }
            sync.Add(ids);
        }
        return sync;
    }

    private static string OpensAt(BoardChartView chart) => chart.Shows is { } shows ? $"\"{shows}\"" : "the whole";

    private static string Along(BoardChartView chart) => chart.Axis switch
    {
        AxisValues.Dates => "dates",
        AxisValues.Numbers => "numbers",
        AxisValues.Labels => "labels",
        _ => throw new InvalidOperationException($"Internal: chart '{chart.Id}' is along no axis."),
    };

    private static List<BoardOutputDeclaration> ReadOutputs(JsonElement root, List<BoardView> views, IReadOnlyList<BoardInput> inputs)
    {
        var outputs = new List<BoardOutputDeclaration>();
        if (!root.TryGetProperty("outputs", out var list))
            return outputs;
        if (list.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException("outputs", "A Board declares its outputs, by name, in 'outputs'.");
        foreach (var member in list.EnumerateObject())
        {
            var path = $"outputs.{member.Name}";
            var output = member.Value;
            if (member.Name.Length == 0)
                throw new BoardRefusedException("outputs", "An output has a name.");
            if (output.ValueKind != JsonValueKind.Object)
                throw new BoardRefusedException(path, "An output is an object.");
            Members(output, OutputKeys, path, "An output");
            if (!output.TryGetProperty("from", out var fromValue) || fromValue.ValueKind != JsonValueKind.String || fromValue.GetString() is not { Length: > 0 } fromId)
                throw new BoardRefusedException($"{path}.from", "An output names the view whose selection it hands on, in 'from'.");
            var from = views.FirstOrDefault(v => v.Id == fromId)
                ?? throw new BoardRefusedException($"{path}.from", $"Output '{member.Name}' is taken from view '{fromId}', which the Board does not have.");
            if (from is not BoardGridView grid)
                throw new BoardRefusedException($"{path}.from", $"Output '{member.Name}' is taken from view '{fromId}', a {KindOf(from)}; an output is taken from a grid's selected rows.");
            var input = inputs.First(one => one.Name == grid.Grid.Data);
            var entered = output.TryGetProperty("entered", out var enteredValue);
            if (entered && enteredValue.ValueKind != JsonValueKind.True)
                throw new BoardRefusedException($"{path}.entered", "'entered' is true, for an output of what the user filled in, or left out.");
            if (entered && output.TryGetProperty("on", out _))
                throw new BoardRefusedException($"{path}.on", $"Output '{member.Name}' hands on what the user filled in, by the input's key, and names no columns of its own.");
            if (entered && input.Entered.Count == 0)
                throw new BoardRefusedException($"{path}.entered", $"Output '{member.Name}' hands on what the user filled in, and input '{input.Name}' has no column to fill in; list them in its 'entered'.");
            var on = entered ? [.. input.Key, .. input.Entered.Select(column => column.Name)]
                : Names(output, "on", $"{path}.on", "An output names the columns whose values it hands on, in 'on'.");
            var declared = input.Shape;
            for (var c = 0; c < on.Count; c++)
            {
                if (!declared.TryGetColumn(on[c], out var handed))
                    throw new BoardRefusedException($"{path}.on[{c}]", $"Output '{member.Name}' hands on column '{on[c]}', which input '{grid.Grid.Data}' does not declare.");
                // A workflow looks the rows up in its own data, which has no such column (ADR-0802).
                if (handed.Computed is not null)
                    throw new BoardRefusedException($"{path}.on[{c}]", $"Output '{member.Name}' hands on column '{on[c]}', which the Board computes and the workflow's data does not have.");
                if (handed.Entered is not null && !entered)
                {
                    throw new BoardRefusedException($"{path}.on[{c}]", $"Output '{member.Name}' hands on column '{on[c]}' of the rows selected, which the user fills in and the workflow's data does not have; "
                        + "an output with \"entered\": true hands on every row filled in.");
                }
            }
            // Raised only by a confirm the Board declares, never by a selection on the way (Q6).
            if (!output.TryGetProperty("confirm", out var confirm) || confirm.ValueKind != JsonValueKind.String || confirm.GetString() is not { Length: > 0 } label)
                throw new BoardRefusedException($"{path}.confirm", $"Output '{member.Name}' is raised by a confirm action, whose label is its 'confirm'.");
            outputs.Add(new BoardOutputDeclaration(member.Name, fromId, on, label) { Entered = entered });
        }
        return outputs;
    }

    private static List<BoardLink> ReadLinks(JsonElement root, List<BoardView> views, Func<string, DataShape?> shape)
    {
        var links = new List<BoardLink>();
        if (!root.TryGetProperty("links", out var list))
            return links;
        if (list.ValueKind != JsonValueKind.Array)
            throw new BoardRefusedException("links", "A Board lists its links in 'links'.");
        var l = 0;
        foreach (var link in list.EnumerateArray())
        {
            var path = $"links[{l++}]";
            if (link.ValueKind != JsonValueKind.Object)
                throw new BoardRefusedException(path, "A link is an object.");
            Members(link, LinkKeys, path, "A link");
            if (!link.TryGetProperty("from", out var fromValue) || fromValue.ValueKind != JsonValueKind.String || fromValue.GetString() is not { Length: > 0 } fromId)
                throw new BoardRefusedException($"{path}.from", "A link names the view whose selection narrows in 'from'.");
            var from = views.FirstOrDefault(v => v.Id == fromId)
                ?? throw new BoardRefusedException($"{path}.from", $"The link starts at view '{fromId}', which the Board does not have.");
            if (from is BoardPivotChartView)
                throw new BoardRefusedException($"{path}.from", $"The link starts at view '{fromId}', the chart of a pivot; start it at the pivot, whose selected cells narrow.");
            if (from is not (BoardGridView or BoardPivotView or BoardChartView))
                throw new BoardRefusedException($"{path}.from", $"The link starts at view '{fromId}', a {KindOf(from)}; a link starts at a grid, whose selected rows narrow, a pivot, whose selected cells do, or a chart, whose selected points do.");
            if (from is BoardChartView { IsSurface: true })
                throw new BoardRefusedException($"{path}.from", $"The link starts at view '{fromId}', a 3D surface, whose points are not selected; a link may narrow it, and starts at another view.");
            // A point of any of a chart's series may be selected, so each one's input says every column compared (ADR-0936).
            var selectedIn = from is BoardChartView chart ? [.. chart.Series.Select(s => s.Data).Distinct(StringComparer.Ordinal)] : from.Data;
            var fromData = selectedIn[0];

            var by = !link.TryGetProperty("by", out var narrows) ? BoardLinkBy.Selection
                : (narrows.ValueKind == JsonValueKind.String ? narrows.GetString() : null) switch
                {
                    "selection" => BoardLinkBy.Selection,
                    "filters" => BoardLinkBy.Filters,
                    _ => throw new BoardRefusedException($"{path}.by", "A link narrows by 'selection', the view's own unless it says otherwise, or by 'filters', a pivot's."),
                };
            if (by == BoardLinkBy.Filters && from is not BoardPivotView)
                throw new BoardRefusedException($"{path}.by", $"The link narrows by the filters of view '{fromId}', a {KindOf(from)}; only a pivot's filters narrow other views.");

            var to = Names(link, "to", $"{path}.to", "A link names the views it narrows, in 'to'.");
            for (var t = 0; t < to.Count; t++)
            {
                if (to[t] == fromId)
                    throw new BoardRefusedException($"{path}.to[{t}]", $"The link narrows its own view '{fromId}'; a view's selection narrows other views.");
                if (!views.Any(v => v.Id == to[t]))
                    throw new BoardRefusedException($"{path}.to[{t}]", $"The link narrows view '{to[t]}', which the Board does not have.");
                if (views.First(v => v.Id == to[t]) is BoardPivotChartView { Chart.Pivot: var ofPivot })
                {
                    throw new BoardRefusedException($"{path}.to[{t}]", $"The link narrows view '{to[t]}', the chart of pivot '{ofPivot}', which follows it: "
                        + $"{(ofPivot == fromId ? "a pivot's own selection does not narrow it" : $"name '{ofPivot}' instead")}.");
                }
            }

            var on = Names(link, "on", $"{path}.on", "A link names the columns it compares, in 'on'.");
            var fromShape = shape(fromData)!;
            for (var c = 0; c < on.Count; c++)
            {
                if (!fromShape.TryGetColumn(on[c], out var kind))
                    throw new BoardRefusedException($"{path}.on[{c}]", $"The link compares column '{on[c]}', which input '{fromData}' of view '{fromId}' does not declare.");
                // A pivot's cell names the Items of its rows and columns, never of a value or a filter:
                // a link on one would narrow by nothing the cell says (ADR-0340, Q5). A link by filters reads
                // whole rows, so any column does.
                if (by == BoardLinkBy.Selection && from is BoardPivotView fromPivot && !fromPivot.Layout.Rows.Concat(fromPivot.Layout.Columns).Any(f => BoardDiff.SourceField(fromPivot.Layout, f.Field) == on[c]))
                {
                    throw new BoardRefusedException($"{path}.on[{c}]", $"The link compares field '{on[c]}', which pivot '{fromId}' does not place in its rows or columns; "
                        + "a pivot's cell names the items of its rows and columns.");
                }
                foreach (var target in to.Prepend(fromId))
                {
                    foreach (var data in target == fromId ? selectedIn.Skip(1) : views.First(v => v.Id == target).Data)
                    {
                        if (!shape(data)!.TryGetColumn(on[c], out var other))
                            throw new BoardRefusedException($"{path}.on[{c}]", $"The link compares column '{on[c]}', which input '{data}' of view '{target}' does not declare.");
                        if (other.Kind != kind.Kind)
                        {
                            throw new BoardRefusedException($"{path}.on[{c}]", $"The link compares column '{on[c]}', a {BoardInput.NameOf(kind.Kind)} in input "
                                + $"'{fromData}' and a {BoardInput.NameOf(other.Kind)} in input '{data}'; a value is compared only with one of its kind.");
                        }
                    }
                }
            }
            links.Add(new BoardLink(fromId, to, on) { By = by });

            // Links run one way: a view narrowed, directly or along other links, by the view it would
            // narrow would drop its own selection each time it narrowed, and never settle.
            foreach (var target in to)
            {
                if (Reaches(links, target, fromId))
                    throw new BoardRefusedException($"{path}.to", $"The link narrows view '{target}', which already narrows view '{fromId}'; links run one way.");
            }
        }
        return links;
    }

    private static bool Reaches(List<BoardLink> links, string from, string to)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var next = new Stack<string>([from]);
        while (next.TryPop(out var at))
        {
            if (at == to)
                return true;
            if (!seen.Add(at))
                continue;
            foreach (var link in links.Where(k => k.From == at))
            {
                foreach (var target in link.To)
                    next.Push(target);
            }
        }
        return false;
    }

    private static List<string> Names(JsonElement owner, string member, string path, string missing)
    {
        if (!owner.TryGetProperty(member, out var list))
            throw new BoardRefusedException(path, missing);
        return Names(list, path, missing);
    }

    private static List<string> Names(JsonElement list, string path, string missing)
    {
        if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0)
            throw new BoardRefusedException(path, missing);
        var names = new List<string>();
        var i = 0;
        foreach (var item in list.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String || item.GetString() is not { Length: > 0 } name)
                throw new BoardRefusedException($"{path}[{i}]", "A name is text.");
            if (names.Contains(name))
                throw new BoardRefusedException($"{path}[{i}]", $"'{name}' is named twice.");
            names.Add(name);
            i++;
        }
        return names;
    }

    internal static string KindOf(BoardView view) => view switch
    {
        BoardGridView => "grid",
        BoardPivotView => "pivot",
        BoardChartView or BoardPivotChartView => "chart",
        BoardFigureView => "figure",
        BoardSheetView => "sheet",
        _ => throw new InvalidOperationException($"Internal: a view of the type {view.GetType().Name}."),
    };

    private static BoardView ReadView(JsonElement view, string path, Func<string, DataShape?> shape)
    {
        if (view.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "A view is an object.");
        Members(view, ViewKeys, path, "A view");
        if (!view.TryGetProperty("id", out var idValue) || idValue.ValueKind != JsonValueKind.String || idValue.GetString() is not { Length: > 0 } id)
            throw new BoardRefusedException($"{path}.id", "A view has an id, by which the layout places it.");
        var title = OptionalText(view, "title", $"{path}.title", $"View '{id}''s title");
        var kinds = Kinds.Where(k => view.TryGetProperty(k, out _)).ToArray();
        if (kinds.Length != 1)
            throw new BoardRefusedException(path, $"View '{id}' is one of grid, pivot, chart, figure and sheet{(kinds.Length == 0 ? "" : $", not {string.Join(" and ", kinds)}")}.");
        var at = $"{path}.{kinds[0]}";
        var spec = view.GetProperty(kinds[0]);
        return kinds[0] switch
        {
            "grid" => ReadGrid(id, title, spec, at, shape),
            "pivot" => ReadPivot(id, title, spec, at, shape),
            "figure" => new BoardFigureView(id, title, FigureSpec.Read(spec, at, shape)),
            "sheet" => new BoardSheetView(id, title, spec.GetRawText(), SheetViewSpec.Read(spec, at, shape)),
            // Its input is its pivot's, which may stand after it: filled in once every view is read.
            _ when PivotChartSpec.NamesPivot(spec) => new BoardPivotChartView(id, title, PivotChartSpec.Read(spec, at), []),
            _ => ReadChart(id, title, spec, at, shape),
        };
    }

    private static BoardGridView ReadGrid(string id, string title, JsonElement spec, string path, Func<string, DataShape?> shape)
    {
        var grid = GridViewSpec.Read(GridTrends.Without(GridHighlighting.Without(GridWhere.AsFilter(spec, shape, path))), shape, path);
        var input = shape(grid.Data)!;
        var highlight = GridHighlighting.Read(spec, grid, input, path);
        return new BoardGridView(id, title, grid, highlight, GridTrends.Read(spec, grid, highlight, input, path));
    }

    private static BoardPivotView ReadPivot(string id, string title, JsonElement spec, string path, Func<string, DataShape?> shape)
    {
        if (spec.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "A pivot's spec is an object.");
        Members(spec, PivotKeys, path, "A pivot's spec");
        var data = Input(spec, path, shape, out var declared);
        if (!spec.TryGetProperty("layout", out var layoutValue) || layoutValue.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException($"{path}.layout", "A pivot holds its Pivot Layout in 'layout'.");
        PivotLayout layout;
        try
        {
            layout = PivotLayoutJson.Read(layoutValue.GetRawText());
        }
        catch (Exception e) when (e is FormatException or JsonException or ArgumentException or NotSupportedException)
        {
            throw new BoardRefusedException($"{path}.layout", $"The pivot's layout cannot be read: {e.Message}");
        }
        foreach (var group in layout.Groups)
        {
            if (!declared.TryGetColumn(group.Field, out var column))
                throw new BoardRefusedException($"{path}.layout", $"The pivot groups field '{group.Field}', which input '{data}' does not declare.");
            var taken = group is PivotRangeGroup ? column.Kind is SnapshotKind.Decimal or SnapshotKind.Double or SnapshotKind.Integer : column.Kind == SnapshotKind.Date;
            if (!taken)
            {
                throw new BoardRefusedException($"{path}.layout", $"The pivot groups field '{group.Field}' {(group is PivotRangeGroup ? "in ranges of numbers" : "by a unit of dates")}, "
                    + $"which input '{data}' declares {BoardInput.NameOf(column.Kind)}.");
            }
            if (group.Name != group.Field && declared.TryGetColumn(group.Name, out _))
            {
                throw new BoardRefusedException($"{path}.layout", $"The pivot groups field '{group.Field}' as '{group.Name}', which is a column of input '{data}'; "
                    + "a group takes the name of its own field, or one no column has.");
            }
        }
        var calculated = CalculatedReads(layout, declared, data, $"{path}.layout");
        var placed = layout.Filters.Concat(layout.Rows).Concat(layout.Columns).Select(f => BoardDiff.SourceField(layout, f.Field))
            .Concat(layout.Values.Select(v => v.Field).Where(name => !calculated.ContainsKey(name)));
        foreach (var field in placed)
        {
            if (!declared.TryGetColumn(field, out _))
                throw new BoardRefusedException($"{path}.layout", $"The pivot places field '{field}', which input '{data}' does not declare.");
        }
        CheckLayout(layout, declared, $"{path}.layout");
        // Written by whoever wrote the Board: a user who drops a ratio on Values sees `Sum of margin`, said for what it
        // is (ADR-0802).
        var reads = layout.Values.SelectMany((value, i) => calculated.TryGetValue(value.Field, out var sums) ? sums.Select(read => (Field: read, Aggregation: PivotAggregation.Sum))
            : value.CustomAggregation is not { } custom ? [(value.Field, value.Aggregation)]
            : custom.Expression.Reads(value.Field).Select(read => declared.TryGetColumn(read.Field, out _) ? read
                : throw new BoardRefusedException($"{path}.layout.values[{i}].customAggregation", $"The custom aggregation '{custom.Name}' reads '{read.Field}', which input '{data}' does not declare.")));
        foreach (var (field, _) in reads.ToList().Where(read => read.Aggregation == PivotAggregation.Sum))
        {
            if (declared.TryGetColumn(field, out var summed) && summed.Computed is { IsRatio: true } ratio)
            {
                throw new BoardRefusedException($"{path}.layout", $"The pivot sums '{field}', which divides by {Words.Quoted(ratio.DividesBy)}, and a sum of ratios is no figure; "
                    + "a grid grouped by the same columns shows it with \"ratioOfSums\".");
            }
        }
        foreach (var value in layout.Values)
        {
            if (value.ShowValuesAs.TakesBaseField() && value.BaseField is { } baseField && !declared.TryGetColumn(BoardDiff.SourceField(layout, baseField), out _))
                throw new BoardRefusedException($"{path}.layout", $"The pivot is calculated in the Base Field '{baseField}', which input '{data}' does not declare.");
        }
        return new BoardPivotView(id, title, data, layout);
    }

    // The calculated fields of a pivot's layout, each with the columns it sums (ADR-0914): what the engine would throw for
    // once it computes is refused here by its path.
    private static Dictionary<string, IReadOnlyList<string>> CalculatedReads(PivotLayout layout, DataShape input, string data, string path)
    {
        var reads = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal);
        for (var i = 0; i < layout.CalculatedFields.Count; i++)
        {
            var (name, at) = (layout.CalculatedFields[i].Name, $"{path}.calculatedFields[{i}]");
            if (input.Columns.Any(column => string.Equals(column.Name, name, StringComparison.OrdinalIgnoreCase)))
                throw new BoardRefusedException(at, $"The calculated field '{name}' has the name of a column of input '{data}'; name it otherwise.");
            if (layout.Groups.Any(group => string.Equals(group.Name, name, StringComparison.OrdinalIgnoreCase)))
                throw new BoardRefusedException(at, $"The calculated field '{name}' has the name of a group; name it otherwise.");
            IReadOnlyList<string> fields;
            try
            {
                fields = layout.CalculatedFieldReads(name);
            }
            catch (InvalidOperationException e)
            {
                throw new BoardRefusedException(at, e.Message);
            }
            if (fields.FirstOrDefault(field => !input.TryGetColumn(field, out _)) is { } unknown)
                throw new BoardRefusedException(at, $"The calculated field '{name}' reads '{unknown}', which input '{data}' does not declare.");
            reads.Add(name, fields);
        }
        foreach (var (area, fields) in new[] { ("filters", layout.Filters), ("rows", layout.Rows), ("columns", layout.Columns) })
        {
            for (var i = 0; i < fields.Count; i++)
            {
                if (reads.ContainsKey(fields[i].Field))
                    throw new BoardRefusedException($"{path}.{area}[{i}]", $"The pivot places the calculated field '{fields[i].Field}' in {area}; one stands in values only.");
            }
        }
        for (var i = 0; i < layout.Values.Count; i++)
        {
            var value = layout.Values[i];
            if (reads.ContainsKey(value.Field) && (value.Aggregation != PivotAggregation.Sum || value.CustomAggregation is not null))
            {
                throw new BoardRefusedException($"{path}.values[{i}]", $"The calculated field '{value.Field}' is summarised by {value.CustomAggregation?.Name ?? value.Aggregation.ToString()}; "
                    + "a calculated field takes sum alone.");
            }
        }
        return reads;
    }

    // What a Pivot Layout's own reader leaves to the engine, which throws for it once it computes (ADR-0060, ADR-0061,
    // ADR-0641): here each is refused by its path, for the model that wrote it to correct.
    private static void CheckLayout(PivotLayout layout, DataShape input, string path)
    {
        var held = layout.Values.Count == 0 ? "no values" : Words.Count(layout.Values.Count, "value");
        var placed = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (area, fields) in new[] { ("filters", layout.Filters), ("rows", layout.Rows), ("columns", layout.Columns) })
        {
            for (var i = 0; i < fields.Count; i++)
            {
                var (placement, field, at) = (fields[i], fields[i].Field, $"{path}.{area}[{i}]");
                if (placed.TryGetValue(field, out var other))
                    throw new BoardRefusedException(at, $"The pivot places '{field}' in {(other == area ? $"{area} twice" : $"both {other} and {area}")}; a field stands in one place.");
                placed.Add(field, area);
                if (placement.Sort.ByValue is { } byValue && byValue >= layout.Values.Count)
                    throw new BoardRefusedException($"{at}.sort.byValue", $"Field '{field}' is sorted by value {byValue}, counted from 0, and the pivot has {held}.");
                if (area == "filters" && (placement.LabelFilter is not null || placement.ValueFilter is not null))
                {
                    throw new BoardRefusedException($"{at}.{(placement.LabelFilter is null ? "valueFilter" : "labelFilter")}",
                        $"Field '{field}' stands in filters, which narrow by hiddenItems or a dateFilter; a row or a column field carries a label or a value filter.");
                }
                if (placement.ValueFilter is { } filter && filter.Value >= layout.Values.Count)
                    throw new BoardRefusedException($"{at}.valueFilter.value", $"Field '{field}' is filtered by value {filter.Value}, counted from 0, and the pivot has {held}.");
                var dates = input.TryGetColumn(field, out var column) && column.Kind == SnapshotKind.Date && layout.Groups.All(group => group.Name != field);
                if (placement.DateFilter is not null && !dates)
                    throw new BoardRefusedException($"{at}.dateFilter", $"Field '{field}' carries a dateFilter, which only a column of dates carries, and not in groups.");
                if (placement.Slicer is { } slicer and not PivotSlicer.Buttons && !dates)
                {
                    throw new BoardRefusedException($"{at}.slicer", $"Field '{field}' has a timeline of {JsonNamingPolicy.CamelCase.ConvertName(slicer.ToString())}, which only a column of dates has, and not in groups; "
                        + "\"slicer\": \"buttons\" is a button for each item.");
                }
            }
        }
        var columns = input.Columns.Select(column => column.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var captions = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < layout.Values.Count; i++)
        {
            if (layout.Values[i] is not { Caption: { } caption, Field: var field })
                continue;
            var at = $"{path}.values[{i}].caption";
            if (caption.Length == 0)
                throw new BoardRefusedException(at, $"The value of '{field}' has an empty caption; leave it out for Excel's own, such as Sum of {field}.");
            if (columns.Contains(caption))
                throw new BoardRefusedException(at, $"The value of '{field}' is captioned '{caption}', which is a column's name; caption it otherwise, such as Total {caption}.");
            if (layout.CalculatedFields.Any(calculated => string.Equals(calculated.Name, caption, StringComparison.OrdinalIgnoreCase)))
                throw new BoardRefusedException(at, $"The value of '{field}' is captioned '{caption}', which is a calculated field's name; caption it otherwise, such as Total {caption}.");
            if (!captions.Add(caption))
                throw new BoardRefusedException(at, $"Two values are captioned '{caption}'.");
        }
    }

    private static BoardChartView ReadChart(string id, string title, JsonElement spec, string path, Func<string, DataShape?> shape)
    {
        if (spec.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "A chart is a Chart Spec, an object.");
        // The inputs its series, their targets, its lines and its events name are checked first, so that one the Board does not declare is said
        // in the Board's words; the rest is the Chart Spec's reader's, below.
        var data = new List<string>();
        var raw = spec.GetRawText();
        IChartData? Declared(string name) => shape(name) is { } declared ? new DeclaredColumns(declared) : null;
        if (spec.TryGetProperty("surface", out var surface))
        {
            // A surface stands on the rows' own grid, which a declaration has none of: its columns are checked, and its rows once they are bound (ADR-0965).
            if (surface.ValueKind == JsonValueKind.Object)
            {
                CheckChartData(surface, $"{path}.surface", shape, data);
                if (surface.TryGetProperty("triangles", out var triangles) && triangles.ValueKind == JsonValueKind.Object)
                    CheckChartData(triangles, $"{path}.surface.triangles", shape, data);
            }
            InBoard(path, () =>
            {
                ChartSpec.Check(raw, Declared);
                return true;
            });
            return new BoardChartView(id, title, raw, data, [], null, null, isSurface: true);
        }
        if (spec.TryGetProperty("series", out var series) && series.ValueKind == JsonValueKind.Array)
        {
            var i = 0;
            foreach (var one in series.EnumerateArray())
            {
                var at = $"{path}.series[{i++}]";
                if (one.ValueKind != JsonValueKind.Object)
                    continue;
                CheckChartData(one, at, shape, data);
                foreach (var key in new[] { "edges", "links" })
                    if (one.TryGetProperty(key, out var joins) && joins.ValueKind == JsonValueKind.Object)
                        CheckChartData(joins, $"{at}.{key}", shape, data);
                if (one.TryGetProperty("target", out var target) && target.ValueKind == JsonValueKind.Object && target.TryGetProperty("data", out _))
                    CheckChartData(target, $"{at}.target", shape, data);
            }
        }
        if (spec.TryGetProperty("referenceLines", out var lines) && lines.ValueKind == JsonValueKind.Array)
        {
            var i = 0;
            foreach (var line in lines.EnumerateArray())
            {
                var at = $"{path}.referenceLines[{i++}]";
                foreach (var end in line.ValueKind == JsonValueKind.Object ? new[] { "at", "from", "to" } : [])
                    if (line.TryGetProperty(end, out var value) && value.ValueKind == JsonValueKind.Object)
                        CheckChartData(value, $"{at}.{end}", shape, data);
            }
        }
        if (spec.TryGetProperty("eventMarks", out var events) && events.ValueKind == JsonValueKind.Array)
        {
            var i = 0;
            foreach (var mark in events.EnumerateArray())
            {
                var at = $"{path}.eventMarks[{i++}]";
                if (mark.ValueKind == JsonValueKind.Object && mark.TryGetProperty("data", out _))
                    CheckChartData(mark, at, shape, data);
            }
        }
        if (spec.TryGetProperty("map", out var map) && map.ValueKind == JsonValueKind.Object)
            foreach (var key in new[] { "outlines", "places" })
                if (map.TryGetProperty(key, out var table) && table.ValueKind == JsonValueKind.Object)
                    CheckChartData(table, $"{path}.map.{key}", shape, data);
        // Read once against the declarations alone, with no rows, so that a series naming a column its
        // input does not declare, or a spec its reader refuses, is refused now, by path, with the rest of
        // the Board, not when data is first bound (ADR-0320 as rewritten by ADR-0340, Q4).
        var shows = InBoard(path, () => ChartSpec.Read(raw, Declared)).Shows;
        // Each has its input, and every one but the slices of one circle and the row of one dial its x: the reader has refused any that lacks them.
        var reads = new List<BoardChartSeries>();
        // A task stands where it begins (ADR-0962).
        foreach (var one in series.EnumerateArray())
            reads.Add(new BoardChartSeries(one.GetProperty("data").GetString()!, one.TryGetProperty(one.GetProperty("kind").GetString() == "task" ? "from" : "x", out var x) ? x.GetString() : null));
        var isAlong = !new[] { "round", "gauge", "polar", "map" }.Any(shape => spec.TryGetProperty(shape, out _)) && !series.EnumerateArray().Any(one => one.GetProperty("kind").GetString() is "profile" or "part" or "flow" or "stage" or "node");
        AxisValues? axis = !isAlong ? null : spec.GetProperty("axis").GetProperty("values").GetString() switch
        {
            "dates" => AxisValues.Dates,
            "numbers" => AxisValues.Numbers,
            "labels" => AxisValues.Labels,
            var other => throw new InvalidOperationException($"Internal: a chart read along '{other}'."),
        };
        return new BoardChartView(id, title, raw, data, reads.AsReadOnly(), axis, shows);
    }

    // Why nothing is drawn on the chart of a spec that says nothing of it (ADR-0966): what the reader refuses of the same spec with an empty `sketches`; null where a user may draw.
    internal static string? DrawingRefusal(string spec, Func<string, DataShape> shape)
    {
        try
        {
            ChartSpec.Read($"{{\"sketches\":[],{spec.TrimStart()[1..]}", name => new DeclaredColumns(shape(name)));
            return null;
        }
        catch (ChartSpecRefusedException e)
        {
            return e.Message;
        }
    }

    // What the Chart Spec's reader refuses, refused by the Board where the spec stands in it.
    private static T InBoard<T>(string path, Func<T> read)
    {
        try
        {
            return read();
        }
        catch (ChartSpecRefusedException e)
        {
            throw new BoardRefusedException(e.Path.Length == 0 ? path : $"{path}.{e.Path}", e.Message);
        }
    }

    // An input's declared columns as a table of no rows.
    private sealed class DeclaredColumns(DataShape shape) : IChartData
    {
        public IReadOnlyList<string> Columns { get; } = [.. shape.Columns.Select(c => c.Name)];

        public int RowCount => 0;

        public object? Value(string column, int row) => throw new ArgumentOutOfRangeException(nameof(row), "A declaration holds no rows.");
    }

    private static void CheckChartData(JsonElement owner, string path, Func<string, DataShape?> shape, List<string> data)
    {
        if (!owner.TryGetProperty("data", out var value) || value.ValueKind != JsonValueKind.String)
            return;
        var name = value.GetString()!;
        if (shape(name) is null)
            throw new BoardRefusedException($"{path}.data", $"The chart reads input '{name}', which the Board does not declare.");
        if (!data.Contains(name))
            data.Add(name);
    }

    private static string Input(JsonElement spec, string path, Func<string, DataShape?> shape, out DataShape declared)
    {
        if (!spec.TryGetProperty("data", out var value) || value.ValueKind != JsonValueKind.String || value.GetString() is not { Length: > 0 } data)
            throw new BoardRefusedException($"{path}.data", "A view names the input it reads in 'data'.");
        declared = shape(data) ?? throw new BoardRefusedException($"{path}.data", $"The view reads input '{data}', which the Board does not declare.");
        return data;
    }

    private static List<BoardRow> ReadLayout(JsonElement root, List<BoardView> views)
    {
        if (!root.TryGetProperty("layout", out var layout) || layout.ValueKind != JsonValueKind.Array || layout.GetArrayLength() == 0)
            throw new BoardRefusedException("layout", "A Board lays its views out in rows, in 'layout'.");
        var rows = new List<BoardRow>();
        var placed = new HashSet<string>(StringComparer.Ordinal);
        var r = 0;
        foreach (var row in layout.EnumerateArray())
        {
            var path = $"layout[{r++}]";
            if (row.ValueKind != JsonValueKind.Object)
                throw new BoardRefusedException(path, "A row of the layout is an object.");
            Members(row, RowKeys, path, "A row of the layout");
            if (!row.TryGetProperty("views", out var ids) || ids.ValueKind != JsonValueKind.Array || ids.GetArrayLength() == 0)
                throw new BoardRefusedException($"{path}.views", "A row lists its views, left to right, in 'views'.");
            var names = new List<string>();
            var k = 0;
            foreach (var id in ids.EnumerateArray())
            {
                var at = $"{path}.views[{k++}]";
                if (id.ValueKind != JsonValueKind.String || id.GetString() is not { } name)
                    throw new BoardRefusedException(at, "A row names a view by its id.");
                if (!views.Any(v => v.Id == name))
                    throw new BoardRefusedException(at, $"The layout places view '{name}', which the Board does not have.");
                if (!placed.Add(name))
                    throw new BoardRefusedException(at, $"The layout places view '{name}' twice; a view stands in one place.");
                names.Add(name);
            }
            var widths = Enumerable.Repeat(1, names.Count).ToArray();
            if (row.TryGetProperty("widths", out var widthsValue))
            {
                if (widthsValue.ValueKind != JsonValueKind.Array || widthsValue.GetArrayLength() != names.Count)
                    throw new BoardRefusedException($"{path}.widths", $"A row gives one width per view; this row has {names.Count}.");
                var w = 0;
                foreach (var width in widthsValue.EnumerateArray())
                {
                    if (width.ValueKind != JsonValueKind.Number || !width.TryGetInt32(out var share) || share is < 1 or > 12)
                        throw new BoardRefusedException($"{path}.widths[{w}]", "A width is a whole number from 1 to 12, the view's share of the row.");
                    widths[w++] = share;
                }
            }
            var height = DefaultRowHeight;
            if (row.TryGetProperty("height", out var heightValue))
            {
                if (heightValue.ValueKind != JsonValueKind.Number || !heightValue.TryGetDouble(out height) || !double.IsFinite(height) || height is < 80 or > 4000)
                    throw new BoardRefusedException($"{path}.height", "A row's height is a number of CSS pixels from 80 to 4000.");
            }
            rows.Add(new BoardRow([.. names.Select((n, i) => new BoardCell(n, widths[i]))], height));
        }
        foreach (var view in views)
        {
            if (!placed.Contains(view.Id))
                throw new BoardRefusedException("layout", $"The layout leaves out view '{view.Id}'; every view stands in it once.");
        }
        return rows;
    }

    internal static void Members(JsonElement element, string[] keys, string path, string what)
    {
        foreach (var member in element.EnumerateObject())
        {
            if (Array.IndexOf(keys, member.Name) < 0)
                throw new BoardRefusedException(path.Length == 0 ? member.Name : $"{path}.{member.Name}", $"{what} has no member '{member.Name}'.");
        }
    }

    private static string OptionalText(JsonElement element, string member, string path, string what)
    {
        if (!element.TryGetProperty(member, out var value))
            return "";
        if (value.ValueKind != JsonValueKind.String)
            throw new BoardRefusedException(path, $"{what} is text.");
        return value.GetString()!;
    }
}
