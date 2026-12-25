using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using ExGrid.Data;
using ExSheet.Engine;

namespace ExBoard;

/// <summary>A sheet view's spec read (ADR-0800): the inputs its Formulas read by name, and its Sheets.</summary>
public sealed class SheetViewSpecReading
{
    internal SheetViewSpecReading(IReadOnlyList<string> data, IReadOnlyList<SheetSpec> sheets)
    {
        Data = data;
        Sheets = sheets;
    }

    /// <summary>The Board Inputs the sheet reads, each a Linked Table of the input's name.</summary>
    public IReadOnlyList<string> Data { get; }

    /// <summary>The Sheets, in the order their tabs stand; the first is the one shown.</summary>
    public IReadOnlyList<SheetSpec> Sheets { get; }
}

/// <summary>One Sheet a sheet view writes (ADR-0800).</summary>
public sealed class SheetSpec
{
    internal SheetSpec(string name, IReadOnlyList<SheetSpecCell> cells, IReadOnlyList<SheetSpecFormat> formats,
        IReadOnlyList<SheetSpecHighlight> highlight, IReadOnlyList<SheetSpecWidth> widths, int frozenRows, int frozenColumns)
    {
        Name = name;
        Cells = cells;
        Formats = formats;
        Highlight = highlight;
        Widths = widths;
        FrozenRows = frozenRows;
        FrozenColumns = frozenColumns;
    }

    /// <summary>Its name, on its tab and in a Reference to it.</summary>
    public string Name { get; }

    /// <summary>Its Entries, in the order written, each cell once.</summary>
    public IReadOnlyList<SheetSpecCell> Cells { get; }

    /// <summary>Its formats, in the order they are applied.</summary>
    public IReadOnlyList<SheetSpecFormat> Formats { get; }

    /// <summary>What it highlights by value, in the order written, each a Conditional Format of the Sheet (ADR-0896).</summary>
    public IReadOnlyList<SheetSpecHighlight> Highlight { get; }

    /// <summary>The widths written, in Excel's characters, each on the whole columns of its range.</summary>
    public IReadOnlyList<SheetSpecWidth> Widths { get; }

    /// <summary>How many leading rows are frozen.</summary>
    public int FrozenRows { get; }

    /// <summary>How many leading columns are frozen.</summary>
    public int FrozenColumns { get; }
}

/// <summary>One cell a sheet view writes.</summary>
public sealed class SheetSpecCell
{
    internal SheetSpecCell(CellAddress address, Entry entry, NumberFormat? dateFormat)
    {
        Address = address;
        Entry = entry;
        DateFormat = dateFormat;
    }

    /// <summary>Where it is.</summary>
    public CellAddress Address { get; }

    /// <summary>What it holds.</summary>
    public Entry Entry { get; }

    /// <summary>The Number Format a date is shown under, unless the Sheet's formats set another; null for anything
    /// else.</summary>
    public NumberFormat? DateFormat { get; }
}

/// <summary>A format a sheet view sets on a range.</summary>
public sealed class SheetSpecFormat
{
    internal SheetSpecFormat(CellRange range, CellFormatChange change)
    {
        Range = range;
        Change = change;
    }

    /// <summary>The cells, whole columns or whole rows.</summary>
    public CellRange Range { get; }

    /// <summary>What it sets; every other part is left as it is.</summary>
    public CellFormatChange Change { get; }
}

/// <summary>A width a sheet view sets on whole columns.</summary>
public sealed class SheetSpecWidth
{
    internal SheetSpecWidth(CellRange columns, double width)
    {
        Columns = columns;
        Width = width;
    }

    /// <summary>The whole columns.</summary>
    public CellRange Columns { get; }

    /// <summary>The width, in Excel's characters.</summary>
    public double Width { get; }
}

/// <summary>
/// A Board's sheet view read (ADR-0800): what an AI writes, cells by address, formats, widths and Frozen Panes, read
/// against the declarations of the Board Inputs its Formulas read by name. The Script Core's <c>sheet-view-spec.ts</c>,
/// held to the same words by the shared cases.
/// </summary>
internal static partial class SheetViewSpec
{
    /// <summary>The most cells a sheet view writes on one Sheet.</summary>
    public const int MostCells = 100_000;

    // More panes than this leave no room for the rest of the sheet in any view a Board lays out.
    private const int MostFrozenRows = 20;
    private const int MostFrozenColumns = 10;

    private static readonly string[] SpecKeys = ["data", "sheets"];
    private static readonly string[] SheetKeys = ["name", "cells", "formats", "highlight", "widths", "frozen"];
    private static readonly string[] TextKeys = ["text"];
    private static readonly string[] FrozenKeys = ["rows", "columns"];
    private static readonly string[] FormatKeys = ["range", "number", "align", "bold", "italic", "underline", "strikethrough", "colour", "fill", "borders"];

    private static readonly (string Name, HorizontalAlignment Alignment)[] Alignments =
    [
        ("general", HorizontalAlignment.General), ("left", HorizontalAlignment.Left), ("center", HorizontalAlignment.Center), ("right", HorizontalAlignment.Right),
    ];

    private static readonly string[] Edges = ["top", "bottom", "left", "right", "insideHorizontal", "insideVertical"];

    private static readonly (string Name, BorderLineStyle Style)[] LineStyles =
    [
        ("thin", BorderLineStyle.Thin), ("medium", BorderLineStyle.Medium), ("thick", BorderLineStyle.Thick), ("double", BorderLineStyle.Double),
        ("dotted", BorderLineStyle.Dotted), ("dashed", BorderLineStyle.Dashed),
    ];

    private static readonly NumberFormat IsoDate = NumberFormat.Parse("yyyy-mm-dd");
    private static readonly NumberFormat IsoDateTime = NumberFormat.Parse("yyyy-mm-dd hh:mm");
    private static readonly NumberFormat IsoDateTimeSeconds = NumberFormat.Parse("yyyy-mm-dd hh:mm:ss");

    /// <summary>What a Formula of one Sheet may name: the Sheets the view writes, and the inputs its <c>data</c>
    /// lists.</summary>
    private sealed record Scope(string Sheet, IReadOnlyList<string> Sheets, IReadOnlyList<string> Data, Func<string, DataShape?> Inputs)
    {
        public DataShape ShapeOf(string name) => Inputs(name) ?? throw new InvalidOperationException($"Internal: input '{name}' was checked and is missing.");
    }

    /// <summary>
    /// Reads <paramref name="spec"/>, standing at <paramref name="path"/> in a Board (<c>views[0].sheet</c>), taking each
    /// input's shape from <paramref name="inputs"/>, which answers null for an input the Board does not declare.
    /// </summary>
    /// <exception cref="BoardRefusedException">The spec is refused, by ADR-0800's list, naming the path.</exception>
    public static SheetViewSpecReading Read(JsonElement spec, string path, Func<string, DataShape?> inputs)
    {
        if (spec.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "A sheet's spec is an object.");
        BoardSpec.Members(spec, SpecKeys, path, "A sheet's spec");
        var data = ReadData(spec, inputs, $"{path}.data");
        if (!spec.TryGetProperty("sheets", out var list) || list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0)
            throw new BoardRefusedException($"{path}.sheets", "A sheet view lists its Sheets in 'sheets', one at least.");
        // Every Sheet's name before any cell, since a Formula of one may read a Sheet written after it.
        var names = new List<string>();
        var written = new List<(JsonElement Sheet, string Name, string Path)>();
        foreach (var sheet in list.EnumerateArray())
        {
            var at = $"{path}.sheets[{written.Count}]";
            if (sheet.ValueKind != JsonValueKind.Object)
                throw new BoardRefusedException(at, "A Sheet is an object.");
            BoardSpec.Members(sheet, SheetKeys, at, "A Sheet");
            if (!sheet.TryGetProperty("name", out var named) || named.ValueKind != JsonValueKind.String)
                throw new BoardRefusedException($"{at}.name", "A Sheet has a name, in 'name'.");
            var name = named.GetString()!;
            if (!Sheet.IsValidName(name, out _))
            {
                throw new BoardRefusedException($"{at}.name",
                    $"'{name}' is not a name a Sheet can have: 1 to 31 characters, none of : \\ / ? * [ ] among them, no ' at either end, and not History.");
            }
            if (names.Exists(other => SameName(other, name)))
                throw new BoardRefusedException($"{at}.name", $"Two Sheets are named '{name}'.");
            names.Add(name);
            written.Add((sheet, name, at));
        }
        var sheets = written.Select(one =>
        {
            var (frozenRows, frozenColumns) = ReadFrozen(one.Sheet, $"{one.Path}.frozen");
            var scope = new Scope(one.Name, names, data, inputs);
            return new SheetSpec(one.Name,
                ReadCells(one.Sheet, scope, $"{one.Path}.cells"),
                ReadFormats(one.Sheet, $"{one.Path}.formats"),
                SheetHighlighting.Read(one.Sheet, one.Name, $"{one.Path}.highlight", RangeOf, (text, path) =>
                {
                    var entry = FormulaOf(text, path);
                    CheckFormula(entry, scope, path);
                    return entry;
                }),
                ReadWidths(one.Sheet, $"{one.Path}.widths"),
                frozenRows, frozenColumns);
        }).ToList();
        return new SheetViewSpecReading(data, sheets);
    }

    // ---- The inputs read ----

    private static List<string> ReadData(JsonElement spec, Func<string, DataShape?> inputs, string path)
    {
        var data = new List<string>();
        if (!spec.TryGetProperty("data", out var list))
            return data;
        if (list.ValueKind != JsonValueKind.Array)
            throw new BoardRefusedException(path, "A sheet lists the inputs its Formulas read in 'data'.");
        foreach (var item in list.EnumerateArray())
        {
            var at = $"{path}[{data.Count}]";
            if (item.ValueKind != JsonValueKind.String || item.GetString() is not { Length: > 0 } name)
                throw new BoardRefusedException(at, "An input is named by text.");
            var shape = inputs(name) ?? throw new BoardRefusedException(at, $"The sheet reads input '{name}', which the Board does not declare.");
            if (data.Contains(name))
                throw new BoardRefusedException(at, $"Input '{name}' is named twice.");
            // A Formula reads a table and its columns without regard to case, as Excel does.
            if (data.Find(other => SameName(other, name)) is { } alike)
                throw new BoardRefusedException(at, $"Inputs '{alike}' and '{name}' differ only in case, and a Formula reads a table without regard to it.");
            if (!IsTableName(name))
            {
                throw new BoardRefusedException(at,
                    $"Input '{name}' is not named as a table a Formula can read: a letter or _ first, then letters, digits, _ and ., and not a cell's address.");
            }
            var columns = shape.Columns.Select(column => column.Name).ToList();
            for (var c = 0; c < columns.Count; c++)
            {
                var column = columns[c];
                if (columns.Take(c).FirstOrDefault(other => SameName(other, column)) is { } twin)
                {
                    throw new BoardRefusedException(at,
                        $"Input '{name}' declares columns '{twin}' and '{column}', which differ only in case, and a Formula reads a column without regard to it.");
                }
            }
            data.Add(name);
        }
        return data;
    }

    // Whether `name` is one a Linked Table can have: the engine's own check, asked of a Workbook of no Entry.
    private static bool IsTableName(string name)
    {
        try
        {
            new Workbook(CultureInfo.InvariantCulture).DeclareLinkedTable(name, ["x"]);
            return true;
        }
        catch (ArgumentException)
        {
            // A name the engine refuses is the answer asked for.
            return false;
        }
    }

    private static bool SameName(string a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

    // ---- The cells ----

    private static List<SheetSpecCell> ReadCells(JsonElement sheet, Scope scope, string path)
    {
        if (!sheet.TryGetProperty("cells", out var cells) || cells.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "A Sheet writes its cells by address in 'cells', an object.");
        var written = new Dictionary<CellAddress, string>();
        var read = new List<SheetSpecCell>();
        foreach (var member in cells.EnumerateObject())
        {
            var key = member.Name;
            var at = $"{path}.{key}";
            var range = RangeOf(key, at);
            var value = member.Value;
            void Write(SheetSpecCell? held)
            {
                if (held is null)
                    return;
                if (written.TryGetValue(held.Address, out var before))
                    throw new BoardRefusedException(at, $"'{key}' writes cell {held.Address}, which '{before}' writes too; each cell is written once.");
                if (written.Count == MostCells)
                    throw new BoardRefusedException(at, TooMany);
                written[held.Address] = key;
                read.Add(held);
            }
            if (value.ValueKind == JsonValueKind.Array)
            {
                ReadBlock(value, range, at, (address, one, where) => Write(CellOf(address, one, where, scope)));
                continue;
            }
            if (range.IsWholeColumns || range.IsWholeRows)
                throw new BoardRefusedException(at, $"'{key}' is whole columns or rows; cells are written by a range that ends, such as A1:A20.");
            if (range.CellCount > MostCells)
                throw new BoardRefusedException(at, TooMany);
            var first = CellOf(range.First, value, at, scope)
                ?? throw new BoardRefusedException(at, $"'{key}' is given null; a cell left empty is not written.");
            // As Ctrl+Enter writes a selection: the Entry as it stands in the first cell, its relative References moved in
            // the others.
            foreach (var address in range.Cells())
                Write(new SheetSpecCell(address, first.Entry.MovedBy(address.Row - range.First.Row, address.Column - range.First.Column), first.DateFormat));
        }
        return read;
    }

    private static string TooMany => $"A Board writes at most {MostCells.ToString(CultureInfo.InvariantCulture)} cells on one Sheet.";

    private static void ReadBlock(JsonElement rows, CellRange range, string path, Action<CellAddress, JsonElement, string> write)
    {
        if (rows.GetArrayLength() == 0)
            throw new BoardRefusedException(path, "A block is an array of rows, each an array of cells.");
        var first = range.First;
        var shaped = range.CellCount > 1;
        if (shaped && rows.GetArrayLength() != range.RowCount)
        {
            throw new BoardRefusedException(path, string.Create(CultureInfo.InvariantCulture,
                $"The block has {rows.GetArrayLength()} rows, and {range} has {range.RowCount}; name its first cell alone, {first}, to let it take what it needs."));
        }
        var r = 0;
        foreach (var row in rows.EnumerateArray())
        {
            var at = $"{path}[{r}]";
            if (row.ValueKind != JsonValueKind.Array)
                throw new BoardRefusedException(at, "A row of a block is an array of cells.");
            if (shaped && row.GetArrayLength() != range.ColumnCount)
            {
                throw new BoardRefusedException(at, string.Create(CultureInfo.InvariantCulture,
                    $"The row has {row.GetArrayLength()} cells, and {range} has {range.ColumnCount} columns; name the block's first cell alone, {first}, to let it take what it needs."));
            }
            var c = 0;
            foreach (var value in row.EnumerateArray())
            {
                var (line, column) = (first.Row + r, first.Column + c);
                if (line >= Sheet.RowCount || column >= Sheet.ColumnCount)
                    throw new BoardRefusedException($"{at}[{c}]", "The block runs past the edge of the Sheet.");
                write(new CellAddress(line, column), value, $"{at}[{c}]");
                c++;
            }
            r++;
        }
    }

    // Text that a reader of the sheet would take for a number and a total would pass over (ADR-0800).
    [GeneratedRegex(@"\A[\p{Zs}\t\r\n]*(?:\(\p{Zs}*)?[-+]?\p{Zs}*[$€£¥]?\p{Zs}*[-+]?(?:[0-9][0-9,]*(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][-+]?[0-9]+)?\p{Zs}*%?\p{Zs}*\)?[\p{Zs}\t\r\n]*\z", RegexOptions.CultureInvariant)]
    private static partial Regex NumberLike();

    [GeneratedRegex(@"\A([0-9]{4})-([0-9]{2})-([0-9]{2})(?:T([0-9]{2}):([0-9]{2})(?::([0-9]{2}))?)?\z", RegexOptions.CultureInvariant)]
    private static partial Regex IsoText();

    /// <summary>Whether a Board's cell holding <paramref name="text"/> holds it as text: no Formula, no date and nothing
    /// that reads as a number.</summary>
    public static bool ReadsAsText(string text) => !text.StartsWith('=') && !IsoText().IsMatch(text) && !NumberLike().IsMatch(text);

    // What one cell holds, by JSON's type; null for null, a cell left empty.
    private static SheetSpecCell? CellOf(CellAddress address, JsonElement value, string path, Scope scope)
    {
        SheetSpecCell Constant(Value held, NumberFormat? dateFormat = null) => new(address, Entry.FromValue(held), dateFormat);
        switch (value.ValueKind)
        {
            case JsonValueKind.Null:
                return null;
            case JsonValueKind.True:
            case JsonValueKind.False:
                return Constant(Value.FromBoolean(value.GetBoolean()));
            case JsonValueKind.Number:
                return Constant(Value.FromNumber(NumberOf(value, path)));
            case JsonValueKind.Object:
                BoardSpec.Members(value, TextKeys, path, "A cell's object");
                if (!value.TryGetProperty("text", out var held) || held.ValueKind != JsonValueKind.String)
                    throw new BoardRefusedException(path, "A cell's object is {\"text\": \"…\"}, text whatever it looks like.");
                return Constant(Value.FromText(held.GetString()!));
            case JsonValueKind.String:
                break;
            default:
                throw new BoardRefusedException(path, "A cell is a number, text, a boolean, or null; an array of rows is a block, written at its first cell's address.");
        }
        var text = value.GetString()!;
        if (text.StartsWith('='))
        {
            var entry = FormulaOf(text, path);
            CheckFormula(entry, scope, path);
            return new SheetSpecCell(address, entry, null);
        }
        if (IsoText().Match(text) is { Success: true } date)
        {
            int Part(int group) => int.Parse(date.Groups[group].ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture);
            var timed = date.Groups[4].Success;
            var toTheSecond = date.Groups[6].Success;
            var (hour, minute, second) = (timed ? Part(4) : 0, timed ? Part(5) : 0, toTheSecond ? Part(6) : 0);
            if (DateSerial.FromDate(Part(1), Part(2), Part(3)) is not { } serial || hour > 23 || minute > 59 || second > 59)
                throw new BoardRefusedException(path, $"'{text}' is not a date a sheet holds, 1900-01-01 to 9999-12-31; write {{\"text\": \"{text}\"}} for the text itself.");
            return Constant(Value.FromNumber(serial + (hour * 3600 + minute * 60 + second) / 86400d), !timed ? IsoDate : toTheSecond ? IsoDateTimeSeconds : IsoDateTime);
        }
        if (NumberLike().IsMatch(text))
        {
            throw new BoardRefusedException(path,
                $"'{text}' is text that reads as a number, which a total would pass over: write the number itself, or {{\"text\": \"{text}\"}} for text.");
        }
        return Constant(Value.FromText(text));
    }

    // A number as a sheet holds it, or refused where it holds more digits than a sheet's numbers do (ADR-0800).
    private static double NumberOf(JsonElement value, string path)
    {
        var raw = value.GetRawText();
        var exponent = raw.AsSpan().IndexOfAny('e', 'E');
        var mantissa = (exponent < 0 ? raw : raw[..exponent]).Replace("-", "", StringComparison.Ordinal).Replace(".", "", StringComparison.Ordinal).Trim('0');
        if (mantissa.Length > 15)
            throw new BoardRefusedException(path, $"{raw} has more than fifteen digits, which a sheet's numbers do not hold; write {{\"text\": \"{raw}\"}} for an id.");
        return value.TryGetDouble(out var number) && double.IsFinite(number)
            ? number
            : throw new BoardRefusedException(path, $"{raw} is past the largest number a sheet holds.");
    }

    private static Entry FormulaOf(string text, string path)
    {
        try
        {
            return Entry.Parse(text, CultureInfo.InvariantCulture) ?? throw new InvalidOperationException("Internal: a Formula was read as no Entry.");
        }
        catch (FormulaSyntaxException e)
        {
            throw new BoardRefusedException(path, $"The Formula {text} cannot be read: {e.Message}");
        }
    }

    // Whatever the data, a Formula naming what is not there answers #NAME? or #REF!: refused now, by what it names.
    private static void CheckFormula(Entry entry, Scope scope, string path)
    {
        if (entry.Formula is not { } formula)
            return;
        var data = scope.Data;
        if (entry.UndeclaredFunctions is [var unknown, ..])
            throw new BoardRefusedException(path, $"The Formula {formula} calls {unknown}, which ExSheet does not have.");
        if (entry.UnboundNames is [var unbound, ..])
        {
            throw data.FirstOrDefault(name => SameName(name, unbound)) is { } whole
                ? new BoardRefusedException(path,
                    $"The Formula {formula} reads '{unbound}' whole; a Formula reads one column of an input, such as {whole}[{scope.ShapeOf(whole).Columns[0].Name}].")
                : new BoardRefusedException(path, $"The Formula {formula} reads '{unbound}', which names nothing; text is written in double quotes.");
        }
        if (entry.SheetNames.FirstOrDefault(name => !scope.Sheets.Any(other => SameName(other, name))) is { } missing)
            throw new BoardRefusedException(path, $"The Formula {formula} reads Sheet '{missing}', which the view does not write.");
        foreach (var reference in FormulaEntry.References(formula, scope.Sheet))
        {
            if (reference.LinkedColumn is not { } read)
                continue;
            var table = data.FirstOrDefault(name => SameName(name, read.Table))
                ?? throw new BoardRefusedException(path, $"The Formula {formula} reads '{read.Table}', which the sheet's 'data' does not name.");
            if (!scope.ShapeOf(table).Columns.Any(column => SameName(column.Name, read.Column)))
                throw new BoardRefusedException(path, $"The Formula {formula} reads column '{read.Column}', which input '{table}' does not declare.");
        }
    }

    // ---- The formats, the widths and the Frozen Panes ----

    private static List<SheetSpecFormat> ReadFormats(JsonElement sheet, string path)
    {
        var formats = new List<SheetSpecFormat>();
        if (!sheet.TryGetProperty("formats", out var list))
            return formats;
        if (list.ValueKind != JsonValueKind.Array)
            throw new BoardRefusedException(path, "A Sheet lists its formats, in the order they are applied, in 'formats'.");
        foreach (var format in list.EnumerateArray())
        {
            var at = $"{path}[{formats.Count}]";
            if (format.ValueKind != JsonValueKind.Object)
                throw new BoardRefusedException(at, "A format is an object.");
            BoardSpec.Members(format, FormatKeys, at, "A format");
            if (!format.TryGetProperty("range", out var written) || written.ValueKind != JsonValueKind.String)
                throw new BoardRefusedException($"{at}.range", "A format names the cells it is set on in 'range', such as A3:D3, or B:D for whole columns.");
            var range = RangeOf(written.GetString()!, $"{at}.range");
            var change = new CellFormatChange
            {
                NumberFormat = NumberFormatOf(format, at),
                Alignment = AlignmentOf(format, at),
                Bold = EmphasisOf(format, "bold", at),
                Italic = EmphasisOf(format, "italic", at),
                Underline = EmphasisOf(format, "underline", at),
                Strikethrough = EmphasisOf(format, "strikethrough", at),
                FontColour = ColourOf(format, "colour", at),
                Fill = ColourOf(format, "fill", at) is { } fill ? CellFill.Solid(fill) : null,
                Borders = BordersOf(format, at),
            };
            if (change.IsEmpty)
                throw new BoardRefusedException(at, "The format sets nothing on its cells.");
            formats.Add(new SheetSpecFormat(range, change));
        }
        return formats;
    }

    private static NumberFormat? NumberFormatOf(JsonElement format, string path)
    {
        if (!format.TryGetProperty("number", out var code))
            return null;
        if (code.ValueKind != JsonValueKind.String)
            throw new BoardRefusedException($"{path}.number", "A number format is an Excel format code, such as '#,##0.00'.");
        return NumberFormat.TryParse(code.GetString()!, out var read, out var reason)
            ? read
            : throw new BoardRefusedException($"{path}.number", $"The number format '{code.GetString()}' is not supported: {reason}");
    }

    private static HorizontalAlignment? AlignmentOf(JsonElement format, string path)
    {
        if (!format.TryGetProperty("align", out var align))
            return null;
        foreach (var (name, alignment) in Alignments)
        {
            if (align.ValueKind == JsonValueKind.String && align.ValueEquals(name))
                return alignment;
        }
        throw new BoardRefusedException($"{path}.align", $"'align' is one of {string.Join(", ", Alignments.Select(a => a.Name))}.");
    }

    private static bool? EmphasisOf(JsonElement format, string name, string path)
    {
        if (!format.TryGetProperty(name, out var value))
            return null;
        return value.ValueKind is JsonValueKind.True or JsonValueKind.False
            ? value.GetBoolean()
            : throw new BoardRefusedException($"{path}.{name}", $"'{name}' is true or false.");
    }

    [GeneratedRegex(@"\A#[0-9A-Fa-f]{6}\z", RegexOptions.CultureInvariant)]
    private static partial Regex ColourText();

    private static CellColour? ColourOf(JsonElement format, string name, string path)
    {
        if (!format.TryGetProperty(name, out var value))
            return null;
        return value.ValueKind == JsonValueKind.String && value.GetString() is { } text && ColourText().IsMatch(text)
            ? CellColour.FromRgb(int.Parse(text.AsSpan(1), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture))
            : throw new BoardRefusedException($"{path}.{name}", $"'{name}' is a colour written #RRGGBB.");
    }

    private static BorderChange? BordersOf(JsonElement format, string path)
    {
        if (!format.TryGetProperty("borders", out var borders))
            return null;
        var at = $"{path}.borders";
        var refusal = $"'borders' is an object of the edges to draw, of {string.Join(", ", Edges)}.";
        if (borders.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(at, refusal);
        BoardSpec.Members(borders, Edges, at, "'borders'");
        BorderLine? Line(string edge)
        {
            if (!borders.TryGetProperty(edge, out var style))
                return null;
            foreach (var (name, known) in LineStyles)
            {
                if (style.ValueKind == JsonValueKind.String && style.ValueEquals(name))
                    return new BorderLine(known);
            }
            throw new BoardRefusedException($"{at}.{edge}", $"A border's line is one of {string.Join(", ", LineStyles.Select(s => s.Name))}.");
        }
        var change = new BorderChange
        {
            Top = Line("top"),
            Bottom = Line("bottom"),
            Left = Line("left"),
            Right = Line("right"),
            InsideHorizontal = Line("insideHorizontal"),
            InsideVertical = Line("insideVertical"),
        };
        return change == new BorderChange() ? throw new BoardRefusedException(at, refusal) : change;
    }

    private static List<SheetSpecWidth> ReadWidths(JsonElement sheet, string path)
    {
        var taken = new List<SheetSpecWidth>();
        if (!sheet.TryGetProperty("widths", out var widths))
            return taken;
        if (widths.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "A Sheet's widths are an object, a width in characters by column, such as {\"A\": 18, \"B:D\": 12}.");
        foreach (var member in widths.EnumerateObject())
        {
            var key = member.Name;
            var at = $"{path}.{key}";
            if (!CellRange.TryParse(key.Contains(':') ? key : $"{key}:{key}", out var columns) || !columns.IsWholeColumns)
                throw new BoardRefusedException(at, $"'{key}' is not a column or columns, such as A or B:D.");
            if (member.Value.ValueKind != JsonValueKind.Number || !member.Value.TryGetDouble(out var width) || !(width > 0 && width <= Sheet.MaxColumnWidth))
            {
                throw new BoardRefusedException(at,
                    string.Create(CultureInfo.InvariantCulture, $"A width is a number of characters, more than 0 and at most {Sheet.MaxColumnWidth}."));
            }
            if (taken.Find(one => one.Columns.First.Column <= columns.Last.Column && columns.First.Column <= one.Columns.Last.Column) is { } twice)
                throw new BoardRefusedException(at, $"'{key}' sets a width that {Named(twice.Columns)} sets too; each column has one.");
            taken.Add(new SheetSpecWidth(columns, width));
        }
        return taken;
    }

    private static string Named(CellRange columns)
    {
        var (first, last) = (CellAddress.ColumnName(columns.First.Column), CellAddress.ColumnName(columns.Last.Column));
        return first == last ? $"'{first}'" : $"'{first}:{last}'";
    }

    private static (int Rows, int Columns) ReadFrozen(JsonElement sheet, string path)
    {
        if (!sheet.TryGetProperty("frozen", out var frozen))
            return (0, 0);
        if (frozen.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "'frozen' holds how many leading 'rows' and 'columns' stay in sight.");
        BoardSpec.Members(frozen, FrozenKeys, path, "'frozen'");
        int Count(string name, int most)
        {
            if (!frozen.TryGetProperty(name, out var value))
                return 0;
            return value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var read) && read >= 0 && read <= most
                ? read
                : throw new BoardRefusedException($"{path}.{name}", string.Create(CultureInfo.InvariantCulture, $"'{name}' is a whole number from 0 to {most}."));
        }
        return (Count("rows", MostFrozenRows), Count("columns", MostFrozenColumns));
    }

    private static CellRange RangeOf(string text, string path) => CellRange.TryParse(text, out var range)
        ? range
        : throw new BoardRefusedException(path, $"'{text}' is not a cell or a range, such as A1 or B2:D9.");
}
