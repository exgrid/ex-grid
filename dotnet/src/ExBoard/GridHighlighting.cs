using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExGrid;
using ExGrid.Data;

namespace ExBoard;

/// <summary>What a highlighted row or cell is said to be (ADR-0896): Excel's three presets.</summary>
public enum GridLook
{
    /// <summary>Dark red on light red.</summary>
    Bad,

    /// <summary>Dark yellow on yellow.</summary>
    Warning,

    /// <summary>Dark green on green.</summary>
    Good,
}

/// <summary>How a column's numbers are painted against one another (ADR-0896).</summary>
public enum GridPaint
{
    /// <summary>A bar in each cell, as long as its number.</summary>
    Bar,

    /// <summary>The ground from red, the lowest, over yellow up to green.</summary>
    HighGood,

    /// <summary>The ground from green, the lowest, over yellow up to red.</summary>
    LowGood,

    /// <summary>The ground from white, the lowest, up to blue.</summary>
    Strength,
}

/// <summary>One entry of a grid's <c>highlight</c> (ADR-0896): a look where its conditions hold, or a paint of whole columns.</summary>
public abstract record GridHighlight
{
    private protected GridHighlight()
    {
    }
}

/// <summary>A look on the rows its conditions hold on (ADR-0896).</summary>
public sealed record GridLookHighlight : GridHighlight
{
    internal GridLookHighlight(GridLook look, IReadOnlyList<FigureCondition> when, IReadOnlyList<string>? columns)
    {
        Look = look;
        When = when;
        Columns = columns;
    }

    /// <summary>The look.</summary>
    public GridLook Look { get; }

    /// <summary>The conditions a row meets, every one of them.</summary>
    public IReadOnlyList<FigureCondition> When { get; }

    /// <summary>The columns that take it; null for the whole row.</summary>
    public IReadOnlyList<string>? Columns { get; }
}

/// <summary>A paint of every number of its columns against the others (ADR-0896).</summary>
public sealed record GridPaintHighlight : GridHighlight
{
    internal GridPaintHighlight(GridPaint paint, IReadOnlyList<string> columns)
    {
        Paint = paint;
        Columns = columns;
    }

    /// <summary>The paint.</summary>
    public GridPaint Paint { get; }

    /// <summary>The columns it is of, numbers the grid shows.</summary>
    public IReadOnlyList<string> Columns { get; }
}

/// <summary>
/// A grid's <c>highlight</c> read, written and said (ADR-0896). The Script Core's <c>grid-highlight.ts</c>, in the same words; the
/// cells are painted there alone, since the browser draws a Board.
/// </summary>
internal static class GridHighlighting
{
    private const string OneOrTheOther = "An entry of 'highlight' has a 'look', for the rows its 'when' holds on, or a 'paint', of every number of its columns.";
    private const string ColumnsAre = "'columns' lists the columns highlighted; leave it out for the whole row.";
    private static readonly string[] Keys = ["when", "columns", "look", "paint"];

    /// <summary>A look as a Board writes it.</summary>
    public static string Written(GridLook look) => JsonNamingPolicy.CamelCase.ConvertName(look.ToString());

    /// <summary>A paint as a Board writes it.</summary>
    public static string Written(GridPaint paint) => JsonNamingPolicy.CamelCase.ConvertName(paint.ToString());

    /// <summary><paramref name="spec"/>, a grid's, without its <c>highlight</c>, as a grid's reader takes it.</summary>
    public static JsonElement Without(JsonElement spec)
    {
        if (spec.ValueKind != JsonValueKind.Object || !spec.TryGetProperty("highlight", out _))
            return spec;
        var written = JsonObject.Create(spec)!;
        written.Remove("highlight");
        return JsonSerializer.SerializeToElement(written);
    }

    /// <summary>The <c>highlight</c> of <paramref name="spec"/>, a grid's standing at <paramref name="path"/>, over
    /// <paramref name="shape"/>, the input <paramref name="grid"/> shows; empty where it writes none.</summary>
    public static IReadOnlyList<GridHighlight> Read(JsonElement spec, GridViewSpecReading grid, DataShape shape, string path)
    {
        if (!spec.TryGetProperty("highlight", out var list))
            return [];
        if (list.ValueKind != JsonValueKind.Array)
            throw new BoardRefusedException($"{path}.highlight", "A grid lists what it highlights in 'highlight', the first look that holds deciding.");
        return [.. list.EnumerateArray().Select((entry, i) => ReadEntry(entry, grid, shape, $"{path}.highlight[{i}]"))];
    }

    private static GridHighlight ReadEntry(JsonElement entry, GridViewSpecReading grid, DataShape shape, string path)
    {
        if (entry.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "An entry of 'highlight' is an object.");
        BoardSpec.Members(entry, Keys, path, "An entry of 'highlight'");
        var painted = entry.TryGetProperty("paint", out var paint);
        if (entry.TryGetProperty("look", out var look) == painted)
            throw new BoardRefusedException(path, OneOrTheOther);
        var columns = ColumnsOf(entry, grid, path);
        if (!painted)
        {
            var named = LookNamed(look, path, "row");
            var when = FigureSpec.HighlightWhere(entry, path, grid.Data, shape);
            return when.Count > 0 ? new GridLookHighlight(named, when, columns)
                : throw new BoardRefusedException($"{path}.when", "A look says which rows it falls on in 'when', by column, as a grid's 'where' does.");
        }
        var how = PaintNamed(paint, path);
        if (entry.TryGetProperty("when", out _))
            throw new BoardRefusedException($"{path}.when", "A paint shows every number against the others, so it takes no 'when'; a 'look' does.");
        if (columns is null)
            throw new BoardRefusedException($"{path}.columns", "A paint names the columns of numbers it is of in 'columns'.");
        for (var i = 0; i < columns.Count; i++)
        {
            var kind = grid.Columns.First(column => column.Column == columns[i]).Kind;
            if (kind is not (SnapshotKind.Integer or SnapshotKind.Decimal or SnapshotKind.Double))
                throw new BoardRefusedException($"{path}.columns[{i}]", $"Column '{columns[i]}' is {BoardInput.NameOf(kind)}, and a paint is of numbers.");
        }
        return new GridPaintHighlight(how, columns);
    }

    /// <summary>The look <paramref name="written"/> names, in an entry at <paramref name="path"/> whose looks fall on a
    /// <paramref name="what"/>, a row or a cell.</summary>
    public static GridLook LookNamed(JsonElement written, string path, string what) => Named<GridLook>(written, Written)
        ?? throw new BoardRefusedException($"{path}.look", $"A look is \"bad\", \"warning\" or \"good\": what the {what} is, and never a colour.");

    /// <summary>The paint <paramref name="written"/> names, in an entry at <paramref name="path"/>.</summary>
    public static GridPaint PaintNamed(JsonElement written, string path) => Named<GridPaint>(written, Written)
        ?? throw new BoardRefusedException($"{path}.paint", "A paint is \"bar\", \"highGood\", red up to green, \"lowGood\", green up to red, or \"strength\", white up to blue.");

    private static T? Named<T>(JsonElement written, Func<T, string> name)
        where T : struct, Enum
    {
        if (written.ValueKind != JsonValueKind.String)
            return null;
        var text = written.GetString();
        foreach (var one in Enum.GetValues<T>())
        {
            if (name(one) == text)
                return one;
        }
        return null;
    }

    private static IReadOnlyList<string>? ColumnsOf(JsonElement entry, GridViewSpecReading grid, string path)
    {
        if (!entry.TryGetProperty("columns", out var list))
            return null;
        if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0)
            throw new BoardRefusedException($"{path}.columns", ColumnsAre);
        return [.. list.EnumerateArray().Select((written, i) =>
        {
            if (written.ValueKind != JsonValueKind.String)
                throw new BoardRefusedException($"{path}.columns[{i}]", ColumnsAre);
            var name = written.GetString()!;
            return grid.Columns.Any(column => column.Column == name) ? name
                : throw new BoardRefusedException($"{path}.columns[{i}]", $"The grid highlights column '{name}', which it does not show.");
        })];
    }

    /// <summary>Refuses, under <paramref name="path"/>, a paint in a grid whose rows are held on a server: the lowest and the highest
    /// number of them all are not in the page the grid holds.</summary>
    public static void CheckUnpainted(IReadOnlyList<GridHighlight> highlight, string input, string path)
    {
        for (var i = 0; i < highlight.Count; i++)
        {
            if (highlight[i] is GridPaintHighlight)
            {
                throw new BoardRefusedException($"{path}.highlight[{i}].paint",
                    $"Input '{input}' is held on a server, whose rows a grid reads a page at a time, so it does not know the lowest and the highest to paint between; a 'look' with a limit says it of each row.");
            }
        }
    }

    /// <summary>What <paramref name="highlight"/> does, in words, each look with how many of the rows it falls on;
    /// <paramref name="snapshot"/> null where they are held on a server.</summary>
    public static IEnumerable<string> Said(IReadOnlyList<GridHighlight> highlight, Func<string, string> header, Snapshot? snapshot) => highlight.Select(entry =>
    {
        switch (entry)
        {
            case GridPaintHighlight paint:
                return $"{Words.And(paint.Columns.Select(header))} {Painted(paint.Paint)}";
            case GridLookHighlight look:
                var where = look.Columns is null ? "the whole row" : Words.And(look.Columns.Select(header));
                var held = snapshot is null ? "" : $" ({Held(RowsHeld(look.When, snapshot), snapshot.RowCount)})";
                return $"{where} marked {Written(look.Look)} where {FigureSpec.WhereText(look.When)}{held}";
            default:
                throw new InvalidOperationException($"Internal: an entry of the type {entry.GetType().Name}.");
        }
    });

    /// <summary>What a paint does to its cells, in words.</summary>
    public static string Painted(GridPaint paint) => paint switch
    {
        GridPaint.Bar => "with a bar in each cell",
        GridPaint.HighGood => "coloured from red, the lowest, up to green",
        GridPaint.LowGood => "coloured from green, the lowest, up to red",
        GridPaint.Strength => "coloured from white, the lowest, up to blue",
        _ => throw new InvalidOperationException($"Internal: '{paint}' is no paint."),
    };

    // A look on no row, and one on nearly all, is how a limit written the wrong way round is seen.
    private static string Held(int rows, int all) =>
        rows == 0 ? $"none of {Words.Count(all, "row")}" : string.Create(CultureInfo.InvariantCulture, $"{rows:N0} of {Words.Count(all, "row")}");

    private static int RowsHeld(IReadOnlyList<FigureCondition> when, Snapshot snapshot)
    {
        var tests = when.Select(condition => (Column: snapshot[condition.Column], Keeps: Figure.KeeperOf(condition))).ToList();
        return snapshot.Rows.Count(row => tests.All(test => test.Keeps(snapshot.ValueAt(row, test.Column))));
    }
}
