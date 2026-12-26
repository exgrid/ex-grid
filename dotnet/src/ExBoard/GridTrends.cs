using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExGrid;
using ExGrid.Data;

namespace ExBoard;

/// <summary>What a trend draws in its cells (ADR-0958).</summary>
public enum GridTrendDrawing
{
    /// <summary>A line through the numbers.</summary>
    Line,

    /// <summary>A column a number, from zero.</summary>
    Columns,

    /// <summary>Columns of one height, up or down by each number's sign.</summary>
    WinLoss,
}

/// <summary>The trend of a grid's column (ADR-0958): a small line, or small columns, beside its number.</summary>
public abstract record GridTrend
{
    private protected GridTrend(string column, GridTrendDrawing drawing)
    {
        Column = column;
        Drawing = drawing;
    }

    /// <summary>The grid's column it stands in.</summary>
    public string Column { get; }

    /// <summary>What it draws.</summary>
    public GridTrendDrawing Drawing { get; }
}

/// <summary>A trend of the figure its column shows, along a column of the input, beside each group's and the grand total's (ADR-0958).</summary>
public sealed record GridTrendAlong : GridTrend
{
    internal GridTrendAlong(string column, GridTrendDrawing drawing, string by, SnapshotKind kind, TrendPeriod? every)
        : base(column, drawing)
    {
        By = by;
        Kind = kind;
        Every = every;
    }

    /// <summary>The input's column it runs along.</summary>
    public string By { get; }

    /// <summary>That column's kind.</summary>
    public SnapshotKind Kind { get; }

    /// <summary>The period a date's places stand for; null for another kind.</summary>
    public TrendPeriod? Every { get; }
}

/// <summary>A trend of several columns of each row (ADR-0958).</summary>
public sealed record GridTrendOfColumns : GridTrend
{
    internal GridTrendOfColumns(string column, GridTrendDrawing drawing, IReadOnlyList<string> of)
        : base(column, drawing) => Of = of;

    /// <summary>The input's columns whose numbers it is of, from left to right.</summary>
    public IReadOnlyList<string> Of { get; }
}

/// <summary>
/// The <c>trend</c> of a grid's columns read, refused and said (ADR-0958). The Script Core's <c>grid-trend.ts</c>, in the same words; the
/// cells are drawn there alone, since the browser draws a Board.
/// </summary>
internal static class GridTrends
{
    /// <summary>The most columns a cell draws; a line is drawn at no more places than a key figure's.</summary>
    private const int MostColumns = 60;
    private const string OfLists = "'of' lists two or more of the input's number columns, in the order they are drawn.";
    private static readonly string[] Keys = ["by", "every", "of", "as"];

    /// <summary>A drawing as a Board writes it.</summary>
    public static string Written(GridTrendDrawing drawing) => JsonNamingPolicy.CamelCase.ConvertName(drawing.ToString());

    /// <summary><paramref name="spec"/>, a grid's, without the <c>trend</c> of its columns, as a grid's reader takes it.</summary>
    public static JsonElement Without(JsonElement spec)
    {
        if (!Columns(spec).Any(column => TrendOf(column) is not null))
            return spec;
        var written = JsonObject.Create(spec)!;
        foreach (var column in written["columns"]!.AsArray())
        {
            if (column is JsonObject one)
                one.Remove("trend");
        }
        return JsonSerializer.SerializeToElement(written);
    }

    /// <summary>The trends of <paramref name="spec"/>, a grid's standing at <paramref name="path"/>, over <paramref name="shape"/>, the input
    /// it shows; <paramref name="grid"/> and <paramref name="highlight"/> are read from it.</summary>
    public static IReadOnlyList<GridTrend> Read(JsonElement spec, GridViewSpecReading grid, IReadOnlyList<GridHighlight> highlight, DataShape shape, string path) =>
        [.. Columns(spec).SelectMany((column, i) => TrendOf(column) is { } trend
            ? new[] { ReadTrend(trend, grid.Columns[i], highlight, grid.Data, shape, $"{path}.columns[{i}].trend") } : [])];

    private static IEnumerable<JsonElement> Columns(JsonElement spec) =>
        spec.ValueKind == JsonValueKind.Object && spec.TryGetProperty("columns", out var columns) && columns.ValueKind == JsonValueKind.Array ? columns.EnumerateArray() : [];

    private static JsonElement? TrendOf(JsonElement column) => column.ValueKind == JsonValueKind.Object && column.TryGetProperty("trend", out var trend) ? trend : null;

    private static GridTrend ReadTrend(JsonElement trend, ShapedColumn shown, IReadOnlyList<GridHighlight> highlight, string data, DataShape shape, string path)
    {
        var column = shown.Column;
        if (trend.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "A column's trend is an object.");
        BoardSpec.Members(trend, Keys, path, "A column's trend");
        var along = trend.TryGetProperty("by", out var named);
        if (trend.TryGetProperty("of", out var of) == along)
            throw new BoardRefusedException(path, "A column's trend runs along a column of the input, 'by', or is of several columns of each row, 'of'.");
        var drawing = DrawingOf(trend, path);
        if (!along)
        {
            if (trend.TryGetProperty("every", out _))
                throw new BoardRefusedException($"{path}.every", "'every' groups the dates a trend runs along, and this one is of columns.");
            if (!IsNumber(shown.Kind))
                throw new BoardRefusedException(path, $"Column '{column}' is {BoardInput.NameOf(shown.Kind)}, and a trend of a row's columns stands beside a number.");
            if (highlight.Any(entry => entry is GridPaintHighlight { Paint: GridPaint.Bar } bar && bar.Columns.Contains(column, StringComparer.Ordinal)))
                throw new BoardRefusedException(path, $"Column '{column}' is painted with a bar, and a cell with a trend as well could be read as neither.");
            return new GridTrendOfColumns(column, drawing, ColumnsOf(of, drawing, shown, data, shape, $"{path}.of"));
        }
        if (named.ValueKind != JsonValueKind.String || named.GetString() is not { Length: > 0 } by)
            throw new BoardRefusedException($"{path}.by", "A trend names the column it is drawn along in 'by'.");
        if (!shape.TryGetColumn(by, out var declared))
            throw new BoardRefusedException($"{path}.by", $"The trend is drawn along column '{by}', which input '{data}' does not declare.");
        if (declared.Entered is not null || declared.Computed is not null)
        {
            throw new BoardRefusedException($"{path}.by",
                $"Column '{by}' is {(declared.Entered is null ? "computed by the Board" : "filled in by the user")}, and a trend is drawn along a column of the data, whose places stay.");
        }
        var every = FigureSpec.EveryOf(trend, path, by, declared.Kind);
        if (shown.Aggregation is null)
        {
            throw new BoardRefusedException(path, $"Column '{column}' has no aggregation, and a trend along '{by}' is of the figure each group and the grand total show; "
                + "one of a row's own columns names them in 'of'.");
        }
        return new GridTrendAlong(column, drawing, by, declared.Kind, every);
    }

    private static GridTrendDrawing DrawingOf(JsonElement trend, string path)
    {
        if (!trend.TryGetProperty("as", out var written))
            return GridTrendDrawing.Line;
        foreach (var one in Enum.GetValues<GridTrendDrawing>())
        {
            if (written.ValueKind == JsonValueKind.String && written.GetString() == Written(one))
                return one;
        }
        throw new BoardRefusedException($"{path}.as", "A trend is drawn as \"line\", \"columns\", a column a number from zero, or \"winLoss\", columns of one height by sign.");
    }

    private static IReadOnlyList<string> ColumnsOf(JsonElement list, GridTrendDrawing drawing, ShapedColumn shown, string data, DataShape shape, string path)
    {
        if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() < 2)
            throw new BoardRefusedException(path, OfLists);
        var names = new List<string>();
        foreach (var written in list.EnumerateArray())
        {
            var at = $"{path}[{names.Count}]";
            if (written.ValueKind != JsonValueKind.String)
                throw new BoardRefusedException(at, OfLists);
            var name = written.GetString()!;
            if (!shape.TryGetColumn(name, out var declared))
                throw new BoardRefusedException(at, $"The trend is of column '{name}', which input '{data}' does not declare.");
            if (!IsNumber(declared.Kind))
                throw new BoardRefusedException(at, $"Column '{name}' is {BoardInput.NameOf(declared.Kind)}, and a trend is of numbers.");
            if (names.Contains(name, StringComparer.Ordinal))
                throw new BoardRefusedException(at, $"The trend is of column '{name}' twice.");
            // What a group's row draws of it is the figure this column shows, which must have a meaning for that one too.
            if (shown.Aggregation is { } aggregation)
                CheckAggregated(name, aggregation, data, shape, at);
            names.Add(name);
        }
        CheckCount(names.Count, drawing, path, string.Create(CultureInfo.InvariantCulture, $"The trend is of {names.Count:N0} columns"), drawing == GridTrendDrawing.Line ? "draw a chart" : "draw a line");
        return names.AsReadOnly();
    }

    // Refused in the words a grid refuses an aggregation in, by the grid's own reader.
    private static void CheckAggregated(string name, ShapedAggregation aggregation, string data, DataShape shape, string at)
    {
        var column = new JsonObject { ["column"] = name, ["format"] = "0", ["aggregation"] = GridAggregations.Written(aggregation) };
        var spec = JsonSerializer.SerializeToElement(new JsonObject { ["data"] = data, ["columns"] = new JsonArray(column) });
        try
        {
            GridViewSpec.Read(spec, _ => shape, "");
        }
        catch (BoardRefusedException refused)
        {
            throw new BoardRefusedException(at, refused.Message);
        }
    }

    private static bool IsNumber(SnapshotKind kind) => kind is SnapshotKind.Integer or SnapshotKind.Decimal or SnapshotKind.Double;

    private static void CheckCount(int places, GridTrendDrawing drawing, string path, string what, string instead)
    {
        var line = drawing == GridTrendDrawing.Line;
        var most = line ? Figure.TrendPositions : MostColumns;
        if (places <= most)
            return;
        var limit = line ? string.Create(CultureInfo.InvariantCulture, $"a line in a cell is drawn at no more than {most:N0}") : $"a cell draws no more than {most} columns";
        throw new BoardRefusedException(path, $"{what}, and {limit}: {instead}.");
    }

    // How many places a trend runs along: each value of its column, or each period, the Snapshot has rows of.
    private static int PlacesOf(GridTrendAlong trend, Snapshot snapshot)
    {
        var by = snapshot[trend.By];
        var places = new TrendPlaces(trend.Every);
        return snapshot.Rows.Select(row => places.Of(snapshot.ValueAt(row, by))?.Key).Where(key => key is not null).Distinct().Count();
    }

    /// <summary>Refuses, under <paramref name="path"/>, a grid's trend along a column of <paramref name="snapshot"/> with more places than a cell
    /// can show.</summary>
    public static void CheckPlaces(IReadOnlyList<GridTrend> trends, GridViewSpecReading grid, Snapshot snapshot, string path)
    {
        foreach (var trend in trends.OfType<GridTrendAlong>())
        {
            var places = PlacesOf(trend, snapshot);
            var at = grid.Columns.TakeWhile(column => column.Column != trend.Column).Count();
            CheckCount(places, trend.Drawing, $"{path}.columns[{at}].trend", $"Column '{trend.By}' has {Words.Count(places, trend.Every is { } every ? FigureSpec.Written(every) : "value")}",
                trend.Every is { } period && period != TrendPeriod.Year ? "group its dates by a longer 'every', or draw a chart" : "draw a chart");
        }
    }

    /// <summary>What <paramref name="trends"/> draw, in words, each with how many places it is drawn at; <paramref name="snapshot"/> null where the
    /// rows are held on a server.</summary>
    public static IEnumerable<string> Said(IReadOnlyList<GridTrend> trends, GridViewSpecReading grid, Func<string, string> header, Snapshot? snapshot) => trends.Select(trend =>
    {
        var drawing = trend.Drawing switch
        {
            GridTrendDrawing.Line => "a line",
            GridTrendDrawing.Columns => "columns",
            GridTrendDrawing.WinLoss => "wins and losses",
            _ => throw new InvalidOperationException($"Internal: '{trend.Drawing}' is no drawing."),
        };
        // Columns of one height have no scale.
        var scale = trend.Drawing == GridTrendDrawing.WinLoss ? "" : ", each row on a scale of its own";
        switch (trend)
        {
            case GridTrendOfColumns { Of: var of }:
                // A row that stands for others draws the column's own Aggregation of each, where it has one.
                var made = grid.GroupBy.Count > 0 || grid.GrandTotalRow;
                var rows = made && grid.Columns.First(column => column.Column == trend.Column).Aggregation is null ? "each row of the data" : "each row";
                return $"{header(trend.Column)} with {drawing} over {(of.Count > 3 ? $"{of[0]} to {of[^1]}" : Words.And(of))} in {rows} ({Words.Count(of.Count, "place")}{scale})";
            case GridTrendAlong along:
                var beside = Words.And([.. grid.GroupBy.Count == 0 ? Array.Empty<string>() : ["each group's figure"], .. grid.GrandTotalRow ? new[] { "the grand total" } : []]);
                var places = PlacesOf(along, snapshot ?? throw new InvalidOperationException("Internal: a trend is figured over rows held on a server."));
                return $"{header(trend.Column)} with {drawing} over {FigureSpec.TrendAxis(along.By, along.Every)} beside {beside} ({Words.Count(places, "place")}{scale})";
            default:
                throw new InvalidOperationException($"Internal: a trend of the type {trend.GetType().Name}.");
        }
    });
}
