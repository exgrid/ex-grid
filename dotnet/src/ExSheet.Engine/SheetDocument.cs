using System.Globalization;
using System.Text;
using System.Text.Json;
using ExSheet.Engine.Formulas;
using static ExSheet.Engine.CellFormatJson;

namespace ExSheet.Engine;

/// <summary>
/// The serialisable form of a Sheet (CONTEXT.md, ADR-0048). It records the Sheet's culture, its
/// name (ADR-0046), the Linked Tables declared on it — each one's name, column names and key, never
/// its rows (ADR-0049) — its Entries — constants already parsed, Formulas in invariant syntax — the
/// Cell Formats recorded on its columns, rows and cells (ADR-0047, ADR-0071) and the widths set on
/// its columns (ADR-0046), whether it is protected (ADR-0650), its Frozen Panes (ADR-0730), its hidden rows and columns (ADR-0731),
/// the groups of its rows and columns (ADR-0820), its Conditional Formats (ADR-0770), its Data Validations (ADR-0773), its Annotations (ADR-0776) and the heights set on its rows
/// (ADR-0873), its Merged Cells (ADR-0877), and never a Value: opening one computes every Value again. The Consumer persists it; ExSheet never does.
/// </summary>
/// <remarks>
/// The document is a format with a version. A reader meeting a version it does not know refuses
/// the document rather than guess at it (ADR-0048); so does a reader meeting anything it does not
/// understand. This engine writes version 22 and reads versions 1 to 22: version 1 recorded no
/// name and no Linked Table, and a Sheet opened from one is named <see cref="Sheet.DefaultName"/>
/// and declares none; versions 1 and 2 recorded formats on cells only, where General meant the
/// cell set nothing; versions 1 to 3 recorded no column width, and every column of a Sheet
/// opened from one is at the default width; version 4 recorded widths without saying whether the
/// user set them, and each is read as one the user set, which is what version 4 meant; version 5
/// said whether each was custom, and a custom one is read as the user's and any other as widened
/// by entry, which is what version 5 meant by them (ADR-0046, 2026-09-28); versions 2 to 6 recorded
/// no Linked Table's key, and every table of a Sheet opened from one is declared without one
/// (ADR-0049, 2026-09-30); versions 1 to 7 recorded no Font, Fill or Borders, and a Sheet opened
/// from one has none (ADR-0071, ADR-0048); versions 7 and 8 recorded a key of one column only, which
/// version 9 still writes as a name, and a key of several as a list (ADR-0058, amended 2026-10-03);
/// versions 1 to 9 recorded no protection and no Locked, and a Sheet opened from one is not protected,
/// with every cell Locked as nothing records otherwise (ADR-0650); versions 1 to 10 recorded no Frozen
/// Panes, and a Sheet opened from one has none frozen (ADR-0730); versions 1 to 11 recorded no hidden
/// row or column, and a Sheet opened from one hides none (ADR-0731); versions 1 to 12 recorded no
/// AutoFilter, and a Sheet opened from one has none (ADR-0733); versions 1 to 13 recorded no tab colour
/// and no hidden Sheet, and a Sheet opened from one has no colour and is not hidden (ADR-0735);
/// versions 1 to 14 recorded no groups of rows or columns, and a Sheet opened from one has none (ADR-0820);
/// versions 1 to 15 recorded no Conditional Format, and a Sheet opened from one has none (ADR-0770);
/// versions 1 to 16 recorded no Data Validation, and a Sheet opened from one has none (ADR-0773);
/// versions 1 to 17 recorded no Annotation, and a Sheet opened from one has none (ADR-0776);
/// versions 1 to 18 recorded no Defined Names and no Sheet Tables, and a Workbook opened from one has none (ADR-0832, ADR-0833);
/// versions 1 to 19 recorded no row height and no Text Placement, and every row of a Sheet opened from one is automatic,
/// its text at the bottom on one line (ADR-0873);
/// versions 1 to 20 recorded no Font's typeface or size and no Normal Font, and every text of a Sheet opened from one is in
/// Calibri 11, the Normal Font of a Workbook that records none (ADR-0875);
/// versions 1 to 21 recorded no Merged Cell, and a Sheet opened from one has none (ADR-0877).
/// </remarks>
public sealed class SheetDocument
{
    /// <summary>The version this engine writes.</summary>
    public const int CurrentVersion = 22;

    /// <summary>The oldest version this engine reads.</summary>
    public const int OldestReadableVersion = 1;

    internal SheetDocument(string culture, string name, IReadOnlyList<SheetDocumentTable> linkedTables, IReadOnlyList<SheetDocumentCell> cells)
    {
        Culture = culture;
        Name = name;
        LinkedTables = linkedTables;
        Cells = cells;
    }

    /// <summary>
    /// A Sheet Document built from its parts, as a reader of another format builds one (ADR-0330): a
    /// Sheet named <paramref name="name"/> holding <paramref name="cells"/> under
    /// <paramref name="culture"/>, declaring no Linked Table. The cells are recorded in row-major
    /// order whatever order they come in. Its column and row formats and its column widths are
    /// set as properties.
    /// </summary>
    /// <param name="culture">The culture its constants were read under, and its Values are shown under; one this engine knows by name.</param>
    /// <param name="name">The Sheet's name (<see cref="Sheet.IsValidName"/>).</param>
    /// <param name="cells">The cells that hold something.</param>
    /// <exception cref="ArgumentException">
    /// The culture is not one this engine knows by name, the name is not one a Sheet can have, or a
    /// cell appears twice. Nothing is guessed.
    /// </exception>
    public SheetDocument(CultureInfo culture, string name, IEnumerable<SheetDocumentCell> cells)
    {
        ArgumentNullException.ThrowIfNull(culture);
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(cells);
        CheckCulture(culture, nameof(culture));
        Sheet.CheckName(name, nameof(name));
        var list = new List<SheetDocumentCell>();
        var seen = new HashSet<CellAddress>();
        foreach (var cell in cells)
        {
            ArgumentNullException.ThrowIfNull(cell, nameof(cells));
            if (!seen.Add(cell.Address)) throw new ArgumentException($"The cell {cell.Address} appears twice.", nameof(cells));
            list.Add(cell);
        }
        list.Sort((a, b) => a.Address.CompareTo(b.Address));
        Culture = culture.Name;
        Name = name;
        LinkedTables = [];
        Cells = list;
    }

    /// <summary>Refuses a culture a document could not be opened under again: one this engine does not know by its name.</summary>
    internal static void CheckCulture(CultureInfo culture, string parameter)
    {
        // A culture that carries a Consumer's own conventions is refused by name: a document records a culture's name alone (ADR-0511 section 4).
        if (ConventionsName.Of(culture) is { } carried) CulturesWithConventions.Read(carried);
        try
        {
            ResolveCulture(culture.Name);
        }
        catch (SheetDocumentException e)
        {
            throw new ArgumentException(e.Message, parameter, e);
        }
    }

    /// <summary>The format version the document is written in: <see cref="CurrentVersion"/>, whatever version it was read from.</summary>
    public int Version => CurrentVersion;

    /// <summary>The name of the Sheet's declared culture, such as <c>en-US</c>; empty for the invariant culture.</summary>
    public string Culture { get; }

    /// <summary>The Sheet's name (ADR-0046); <see cref="Sheet.DefaultName"/> for a document read from version 1.</summary>
    public string Name { get; }

    /// <summary>
    /// The Linked Tables declared on the Sheet, in the order they were declared: names, column names
    /// and keys only (ADR-0049). A Sheet opened from the document declares them again, and their
    /// readers show <c>#GETTING_DATA</c> until the Consumer pushes a snapshot.
    /// </summary>
    public IReadOnlyList<SheetDocumentTable> LinkedTables { get; }

    /// <summary>The cells that hold something, in row-major order.</summary>
    public IReadOnlyList<SheetDocumentCell> Cells { get; }

    /// <summary>
    /// The Cell Formats recorded on whole columns, in column order, adjacent columns recorded alike
    /// as one run (ADR-0047, ADR-0071). Empty for a document read from version 1 or 2.
    /// </summary>
    public IReadOnlyList<SheetDocumentAxisFormat> Columns { get; init; } = [];

    /// <summary>
    /// The Cell Formats recorded on whole rows, in row order, adjacent rows recorded alike as one
    /// run (ADR-0047, ADR-0071). Empty for a document read from version 1 or 2.
    /// </summary>
    public IReadOnlyList<SheetDocumentAxisFormat> Rows { get; init; } = [];

    /// <summary>
    /// The widths recorded on columns, in characters, and the kind of each, in column order,
    /// adjacent columns of one width and one kind as one run (ADR-0046). A column at the default
    /// width is not recorded. Empty for a document read from versions 1 to 3; every width of a
    /// document read from version 4 is the user's.
    /// </summary>
    public IReadOnlyList<SheetDocumentColumnWidth> ColumnWidths { get; init; } = [];

    /// <summary>Whether the Sheet is protected (ADR-0650): <see langword="false"/> for a document read from versions 1 to 9.</summary>
    public bool IsProtected { get; init; }

    /// <summary>How many leading rows are frozen (ADR-0730): 0 for none, and for a document read from versions 1 to 10.</summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to a count a Sheet cannot freeze: below 0, or 1,048,576 or more.</exception>
    public int FrozenRows
    {
        get;
        init
        {
            Sheet.CheckFrozenPanes(value, 0);
            field = value;
        }
    }

    /// <summary>The rows hidden (ADR-0731): none, and none for a document read from versions 1 to 11.</summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to runs past the Sheet's 1,048,576 rows, or hiding every one of them.</exception>
    public HiddenPositions HiddenRows
    {
        get;
        init => field = CheckHidden(value, Sheet.RowCount, "rows");
    } = HiddenPositions.None;

    /// <summary>The columns hidden (ADR-0731): none, and none for a document read from versions 1 to 11.</summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to runs past the Sheet's 16,384 columns, or hiding every one of them.</exception>
    public HiddenPositions HiddenColumns
    {
        get;
        init => field = CheckHidden(value, Sheet.ColumnCount, "columns");
    } = HiddenPositions.None;

    /// <summary>The groups of the rows (ADR-0820): none, and none for a document read from versions 1 to 14.</summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to groups that run past the Sheet's rows.</exception>
    public OutlineLevels RowOutline
    {
        get;
        init => field = CheckOutline(value, Sheet.RowCount, "rows");
    } = OutlineLevels.None;

    /// <summary>The groups of the columns (ADR-0820): none, and none for a document read from versions 1 to 14.</summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to groups that run past the Sheet's columns.</exception>
    public OutlineLevels ColumnOutline
    {
        get;
        init => field = CheckOutline(value, Sheet.ColumnCount, "columns");
    } = OutlineLevels.None;

    private static OutlineLevels CheckOutline(OutlineLevels outline, int edge, string axis)
    {
        ArgumentNullException.ThrowIfNull(outline);
        return OutlineProblem(outline, edge, axis) is { } problem ? throw new ArgumentOutOfRangeException(nameof(outline), problem) : outline;
    }

    /// <summary>What is wrong with <paramref name="outline"/> on an axis of <paramref name="edge"/> positions, or <see langword="null"/> (ADR-0820).</summary>
    private static string? OutlineProblem(OutlineLevels outline, int edge, string axis) =>
        outline.Runs.Count > 0 && outline.Runs[^1].Last >= edge ? $"A Sheet has {edge} {axis}, and the groups of its {axis} run past them." : null;

    private static HiddenPositions CheckHidden(HiddenPositions hidden, int edge, string axis)
    {
        ArgumentNullException.ThrowIfNull(hidden);
        return HiddenProblem(hidden, edge, axis) is { } problem ? throw new ArgumentOutOfRangeException(nameof(hidden), problem) : hidden;
    }

    /// <summary>What is wrong with <paramref name="hidden"/> on an axis of <paramref name="edge"/> positions, or <see langword="null"/> (ADR-0731).</summary>
    private static string? HiddenProblem(HiddenPositions hidden, int edge, string axis) =>
        hidden.Runs.Count > 0 && hidden.Runs[^1].Last >= edge ? $"A Sheet has {edge} {axis}, and the hidden {axis} run past them."
        : hidden.HasAll(0, edge - 1) ? $"Every one of the Sheet's {axis} is hidden; a Sheet shows at least one."
        : null;

    /// <summary>The Sheet's AutoFilter (ADR-0733): none, and none for a document read from versions 1 to 12.</summary>
    /// <exception cref="ArgumentException">Set where <see cref="FilteredRows"/> already holds rows this AutoFilter does not filter.</exception>
    public SheetAutoFilter? AutoFilter
    {
        get;
        init => field = FilteredProblem(value, FilteredRows) is { } problem ? throw new ArgumentException(problem, nameof(value)) : value;
    }

    /// <summary>The rows the <see cref="AutoFilter"/> leaves out (ADR-0733): none, and none without an AutoFilter. Set after <see cref="AutoFilter"/>.</summary>
    /// <exception cref="ArgumentException">Set to rows where there is no AutoFilter, or rows outside the ones below its header row.</exception>
    public HiddenPositions FilteredRows
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            field = FilteredProblem(AutoFilter, value) is { } problem ? throw new ArgumentException(problem, nameof(value)) : value;
        }
    } = HiddenPositions.None;

    /// <summary>What is wrong with <paramref name="filtered"/> as the rows <paramref name="filter"/> leaves out, or <see langword="null"/> (ADR-0733).</summary>
    private static string? FilteredProblem(SheetAutoFilter? filter, HiddenPositions filtered) =>
        filtered.IsEmpty ? null
        : filter is null ? "A Sheet with no AutoFilter has no filtered rows."
        : filtered.Runs[0].First <= filter.HeaderRow || filtered.Runs[^1].Last > filter.Range.Last.Row
            ? $"The filtered rows run outside the rows the AutoFilter over {filter.Range} filters."
            : null;

    /// <summary>The colour of the Sheet's tab (ADR-0735), <c>#RRGGBB</c> in upper case: <see langword="null"/> for none, and for a document read from versions 1 to 13.</summary>
    /// <exception cref="ArgumentException">Set to anything but <c>#RRGGBB</c> in upper case.</exception>
    public string? TabColour
    {
        get;
        init => field = value is null || IsTabColour(value) ? value : throw new ArgumentException($"'{value}' is not a tab colour: give #RRGGBB, in upper case.", nameof(value));
    }

    /// <summary>Whether the Sheet is hidden, its tab not drawn (ADR-0735): <see langword="false"/> for a document read from versions 1 to 13.</summary>
    public bool IsHidden { get; init; }

    /// <summary>The Conditional Formats, first first (ADR-0770): none, and none for a document read from versions 1 to 15.</summary>
    /// <exception cref="ArgumentNullException">Set to <see langword="null"/>, or to a list holding one.</exception>
    public IReadOnlyList<ConditionalFormat> ConditionalFormats
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            foreach (var rule in value) ArgumentNullException.ThrowIfNull(rule, nameof(value));
            field = [.. value];
        }
    } = [];

    /// <summary>
    /// The Data Validations (ADR-0773): none, and none for a document read from versions 1 to 16. A cell has at most one: of
    /// two set over one cell, the first keeps it.
    /// </summary>
    /// <exception cref="ArgumentNullException">Set to <see langword="null"/>, or to a list holding one.</exception>
    public IReadOnlyList<DataValidation> DataValidations
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            foreach (var validation in value) ArgumentNullException.ThrowIfNull(validation, nameof(value));
            field = DataValidation.WithoutOverlaps(value);
        }
    } = [];

    /// <summary>
    /// The Notes and Comment Threads on its cells, by row and then by column (ADR-0776): none, and none for a document read from
    /// versions 1 to 17. Of two set on one cell, the last stands.
    /// </summary>
    /// <exception cref="ArgumentNullException">Set to <see langword="null"/>, or to a list holding one.</exception>
    public IReadOnlyList<AnnotatedCell> Annotations
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            foreach (var cell in value) ArgumentNullException.ThrowIfNull(cell, nameof(value));
            field = ExSheet.Engine.Annotations.Of(value).List;
        }
    } = [];
    /// <summary>
    /// The Workbook's Defined Names and the Sheet's own (ADR-0832): none for a document read from versions 1 to 18, and for
    /// a Sheet of a Workbook Document, which records them once.
    /// </summary>
    /// <exception cref="ArgumentException">Set to names no Workbook can define. Nothing is guessed.</exception>
    public IReadOnlyList<DefinedName> Names
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            CheckNames(value, [Name], LinkedTables, message => new ArgumentException(message, nameof(value)));
            field = value;
        }
    } = [];

    /// <summary>The Sheet's tables (ADR-0833), in the order they were defined: none for a document read from versions 1 to 18.</summary>
    /// <exception cref="ArgumentException">Set to tables no Sheet can hold. Nothing is guessed.</exception>
    public IReadOnlyList<SheetTable> Tables
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            CheckTables([value], [], LinkedTables, message => new ArgumentException(message, nameof(value)));
            if (WhyNotMerged(MergedCells, [], [], value) is { } why) throw new ArgumentException(why, nameof(value));
            field = value;
        }
    } = [];

    /// <summary>
    /// Refuses, with <paramref name="refusal"/>, tables no Workbook of Sheets holding <paramref name="sheets"/> can hold
    /// (ADR-0833): one of a name or a range no table can have, two of one name, one named as a Defined Name or a Linked
    /// Table is, and two on one Sheet that share cells.
    /// </summary>
    internal static void CheckTables(IEnumerable<IReadOnlyList<SheetTable>> sheets, IReadOnlyList<DefinedName> names, IReadOnlyList<SheetDocumentTable> linked, Func<string, Exception> refusal)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var tables in sheets)
        {
            for (var i = 0; i < tables.Count; i++)
            {
                var table = tables[i];
                if ((SheetTables.WhyNotAName(table.Name) ?? SheetTables.WhyNotATable(table.Range, table.Columns, table.HasHeaders, table.HasTotals)) is { } why) throw refusal(why);
                if (!seen.Add(table.Name)) throw refusal($"Two tables are named '{table.Name}'.");
                if (names.Any(n => string.Equals(n.Name, table.Name, StringComparison.OrdinalIgnoreCase))) throw refusal($"'{table.Name}' is a Defined Name and a table.");
                if (linked.Any(t => string.Equals(t.Name, table.Name, StringComparison.OrdinalIgnoreCase))) throw refusal($"'{table.Name}' is a Linked Table's name.");
                if (tables.Take(i).FirstOrDefault(t => SheetTables.Overlap(t.Range, table.Range)) is { } other) throw refusal($"The tables '{other.Name}' and '{table.Name}' share cells.");
            }
        }
    }

    /// <summary>The Sheet's tables as <see cref="WriteBody"/> writes them: no header row, a totals row and each part of a style only where the table has it.</summary>
    private static void WriteSheetTables(Utf8JsonWriter json, IReadOnlyList<SheetTable> tables)
    {
        json.WriteStartArray("tables");
        foreach (var table in tables)
        {
            json.WriteStartObject();
            json.WriteString("name", table.Name);
            json.WriteString("range", table.Range.ToString());
            json.WriteStartArray("columns");
            foreach (var column in table.Columns) json.WriteStringValue(column);
            json.WriteEndArray();
            if (!table.HasHeaders) json.WriteBoolean("headers", false);
            if (table.HasTotals) json.WriteBoolean("totals", true);
            if (table.Style is { } style)
            {
                json.WriteStartObject("style");
                if (style.Name is not null) json.WriteString("name", style.Name);
                if (style.FirstColumn) json.WriteBoolean("firstColumn", true);
                if (style.LastColumn) json.WriteBoolean("lastColumn", true);
                if (style.RowStripes) json.WriteBoolean("rowStripes", true);
                if (style.ColumnStripes) json.WriteBoolean("columnStripes", true);
                json.WriteEndObject();
            }
            json.WriteEndObject();
        }
        json.WriteEndArray();
    }

    private static List<SheetTable> ReadSheetTables(JsonElement array)
    {
        if (array.ValueKind != JsonValueKind.Array) throw new SheetDocumentException("The tables are not an array.");
        return [.. array.EnumerateArray().Select(ReadSheetTable)];
    }

    private static SheetTable ReadSheetTable(JsonElement element)
    {
        if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException("A table is a JSON object.");
        string? name = null;
        CellRange? range = null;
        List<string>? columns = null;
        var hasHeaders = true;
        var hasTotals = false;
        SheetTableStyle? style = null;
        foreach (var property in element.EnumerateObject())
        {
            switch (property.Name, property.Value.ValueKind)
            {
                case ("name", JsonValueKind.String):
                    name = property.Value.GetString();
                    break;
                case ("range", JsonValueKind.String):
                    range = CellRange.TryParse(property.Value.GetString()!, out var read) ? read : throw new SheetDocumentException($"'{property.Value.GetString()}' is not a table's range.");
                    break;
                case ("columns", JsonValueKind.Array):
                    columns = [.. property.Value.EnumerateArray().Select(c => c.ValueKind == JsonValueKind.String ? c.GetString()! : throw new SheetDocumentException($"'{c.GetRawText()}' is not a column name."))];
                    break;
                case ("headers", JsonValueKind.True or JsonValueKind.False):
                    hasHeaders = property.Value.GetBoolean();
                    break;
                case ("totals", JsonValueKind.True or JsonValueKind.False):
                    hasTotals = property.Value.GetBoolean();
                    break;
                case ("style", JsonValueKind.Object):
                    style = ReadTableStyle(property.Value);
                    break;
                default:
                    throw new SheetDocumentException($"'{property.Name}' of {property.Value.GetRawText()} is not part of a table.");
            }
        }
        if (name is null || range is not { } cells || columns is null) throw new SheetDocumentException("A table records its name, its range and its columns.");
        return new SheetTable(name, cells, columns) { HasHeaders = hasHeaders, HasTotals = hasTotals, Style = style };
    }

    private static SheetTableStyle ReadTableStyle(JsonElement element)
    {
        var style = new SheetTableStyle((string?)null);
        foreach (var property in element.EnumerateObject())
        {
            style = (property.Name, property.Value.ValueKind) switch
            {
                ("name", JsonValueKind.String) => style with { Name = property.Value.GetString() },
                ("firstColumn", JsonValueKind.True or JsonValueKind.False) => style with { FirstColumn = property.Value.GetBoolean() },
                ("lastColumn", JsonValueKind.True or JsonValueKind.False) => style with { LastColumn = property.Value.GetBoolean() },
                ("rowStripes", JsonValueKind.True or JsonValueKind.False) => style with { RowStripes = property.Value.GetBoolean() },
                ("columnStripes", JsonValueKind.True or JsonValueKind.False) => style with { ColumnStripes = property.Value.GetBoolean() },
                _ => throw new SheetDocumentException($"'{property.Name}' of {property.Value.GetRawText()} is not part of a table's style."),
            };
        }
        return style;
    }

    /// <summary>
    /// Refuses, with <paramref name="refusal"/>, Defined Names no Workbook of <paramref name="sheets"/> declaring
    /// <paramref name="tables"/> can define (ADR-0832): one that is no name, one defined twice, a Linked Table's, one of a
    /// Sheet the document does not hold, one that stands for what cannot be read or for a relative Reference, and one that
    /// stands for itself.
    /// </summary>
    internal static void CheckNames(IReadOnlyList<DefinedName> names, IReadOnlyList<string> sheets, IReadOnlyList<SheetDocumentTable> tables, Func<string, Exception> refusal)
    {
        var held = new List<NameOf<string>>();
        NameOf<string>? Find(string name, string? scope) => held.Find(n => n.Scope == scope && string.Equals(n.Name, name, StringComparison.OrdinalIgnoreCase));
        string? SheetOf(string name) => sheets.FirstOrDefault(s => string.Equals(s, name, StringComparison.OrdinalIgnoreCase));
        foreach (var (name, sheet, refersTo) in names)
        {
            if (DefinedNames.WhyNotAName(name) is { } why) throw refusal(why);
            if (tables.Any(t => string.Equals(t.Name, name, StringComparison.OrdinalIgnoreCase))) throw refusal($"'{name}' is a Linked Table's name.");
            var scope = sheet is null ? null : SheetOf(sheet);
            if (sheet is not null && scope is null) throw refusal($"The Defined Name '{name}' is of the Sheet '{sheet}', which the document does not hold.");
            if (Find(name, scope) is not null) throw refusal($"The Defined Name '{name}' is defined twice.");
            Entry entry;
            try
            {
                entry = Entry.FromFormula(refersTo);
            }
            catch (FormulaSyntaxException e)
            {
                throw refusal($"What the Defined Name '{name}' stands for cannot be read: {e.Message}");
            }
            if (DefinedNames.WhyNotStoodFor(name, entry) is { } whyNot) throw refusal(whyNot);
            held.Add(new NameOf<string>(name, scope, entry));
        }
        foreach (var own in held)
        {
            var standsForItself = DefinedNames.ReadsItself(own, (name, qualifier, from) =>
            {
                var scope = qualifier is null ? from : SheetOf(qualifier);
                if (qualifier is not null && scope is null) return null;
                return (scope is null ? null : Find(name, scope)) ?? Find(name, null);
            });
            if (standsForItself) throw refusal($"The Defined Name '{own.Name}' stands for itself.");
        }
    }

    /// <summary>The Defined Names, as a Sheet Document and a Workbook Document both write them; nothing for none (version 19; ADR-0832).</summary>
    internal static void WriteNames(Utf8JsonWriter json, IReadOnlyList<DefinedName> names)
    {
        if (names.Count == 0) return;
        json.WriteStartArray("names");
        foreach (var name in names)
        {
            json.WriteStartObject();
            json.WriteString("name", name.Name);
            if (name.Sheet is not null) json.WriteString("sheet", name.Sheet);
            json.WriteString("refersTo", name.RefersTo);
            if (name.IsHidden) json.WriteBoolean("hidden", true);
            json.WriteEndObject();
        }
        json.WriteEndArray();
    }

    /// <summary>The Defined Names, as a Sheet Document and a Workbook Document both read them, each on its own: <see cref="CheckNames"/> judges them together.</summary>
    internal static List<DefinedName> ReadNames(JsonElement array)
    {
        if (array.ValueKind != JsonValueKind.Array) throw new SheetDocumentException("The Defined Names are not an array.");
        var names = new List<DefinedName>();
        foreach (var element in array.EnumerateArray())
        {
            if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException("A Defined Name is a JSON object.");
            string? name = null;
            string? sheet = null;
            string? refersTo = null;
            var hidden = false;
            foreach (var property in element.EnumerateObject())
            {
                if (property.Name == "hidden")
                {
                    hidden = property.Value.ValueKind switch
                    {
                        JsonValueKind.True => true,
                        JsonValueKind.False => false,
                        _ => throw new SheetDocumentException($"'{property.Value.GetRawText()}' does not say whether a Defined Name is hidden."),
                    };
                    continue;
                }
                if (property.Name is not ("name" or "sheet" or "refersTo")) throw new SheetDocumentException($"'{property.Name}' is not part of a Defined Name.");
                if (property.Value.ValueKind != JsonValueKind.String) throw new SheetDocumentException($"'{property.Value.GetRawText()}' is not a Defined Name's {property.Name}.");
                var text = property.Value.GetString();
                if (property.Name == "name") name = text;
                else if (property.Name == "sheet") sheet = text;
                else refersTo = text;
            }
            if (name is null || refersTo is null) throw new SheetDocumentException("A Defined Name records its name and what it stands for.");
            names.Add(new DefinedName(name, sheet, refersTo) { IsHidden = hidden });
        }
        return names;
    }

    /// <summary>The heights set by hand on rows, in points (ADR-0873): none, and none for a document read from versions 1 to 19.</summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to runs past the Sheet's 1,048,576 rows.</exception>
    public SheetRowHeights RowHeights
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            field = value.Runs.Count > 0 && value.Runs[^1].Last >= Sheet.RowCount
                ? throw new ArgumentOutOfRangeException(nameof(value), $"A Sheet has {Sheet.RowCount} rows, and the row heights run past them.")
                : value;
        }
    } = SheetRowHeights.None;

    /// <summary>The Merged Cells (ADR-0877), no covered cell of which holds an Entry or an Annotation: none, and none for a document read from versions 1 to 21. Set after <see cref="Annotations"/>.</summary>
    /// <exception cref="ArgumentException">Set to Merged Cells one of which covers a cell of the document that holds an Entry or has an Annotation, or lies over a cell of <see cref="Tables"/>.</exception>
    public MergedCells MergedCells
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            if (WhyNotMerged(value, Cells, Annotations, Tables) is { } why) throw new ArgumentException(why, nameof(value));
            field = value;
        }
    } = MergedCells.None;

    // Why a document cannot record `merged` with `cells` and `annotations`: a covered cell holds an Entry or has an Annotation, or one lies over a table.
    private static string? WhyNotMerged(MergedCells merged, IReadOnlyList<SheetDocumentCell> cells, IReadOnlyList<AnnotatedCell> annotations, IReadOnlyList<SheetTable> tables)
    {
        if (merged.IsEmpty) return null;
        if (tables.FirstOrDefault(table => merged.Touching(table.Range).Count > 0) is { } over)
            return $"The table '{over.Name}' and the Merged Cell {merged.Touching(over.Range)[0]} share cells.";
        if (cells.FirstOrDefault(cell => cell.Entry is not null && merged.IsCovered(cell.Address)) is { } covered)
            return $"{covered.Address} holds an Entry, and is covered by the Merged Cell {merged.At(covered.Address)}.";
        return annotations.FirstOrDefault(cell => merged.IsCovered(cell.Address)) is { } annotated
            ? $"{annotated.Address} has an Annotation, and is covered by the Merged Cell {merged.At(annotated.Address)}."
            : null;
    }

    /// <summary>The Normal Font of the Workbook the Sheet is of (ADR-0875): Calibri 11 for a document read from versions 1 to 20. A Workbook Document records its own (<see cref="WorkbookDocument.NormalFont"/>), and its Sheets none.</summary>
    public NormalFont NormalFont
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            field = value;
        }
    } = NormalFont.Default;

    /// <summary>Whether <paramref name="text"/> is a tab colour as a document records one: <c>#RRGGBB</c>, in upper case (ADR-0735).</summary>
    internal static bool IsTabColour(string text) =>
        text.Length == 7 && text[0] == '#' && text.AsSpan(1).IndexOfAnyExcept("0123456789ABCDEF") < 0;

    /// <summary>How many leading columns are frozen (ADR-0730): 0 for none, and for a document read from versions 1 to 10.</summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to a count a Sheet cannot freeze: below 0, or 16,384 or more.</exception>
    public int FrozenColumns
    {
        get;
        init
        {
            Sheet.CheckFrozenPanes(0, value);
            field = value;
        }
    }

    /// <summary>The document declaring <paramref name="linkedTables"/> and holding <paramref name="cells"/>, in
    /// row-major order, in place of its own, under <paramref name="normalFont"/>, with <paramref name="names"/> where given, and recording everything else it records.</summary>
    internal SheetDocument With(IReadOnlyList<SheetDocumentTable> linkedTables, IReadOnlyList<SheetDocumentCell> cells, NormalFont normalFont, IReadOnlyList<DefinedName>? names = null) =>
        new(Culture, Name, linkedTables, cells)
        {
            Columns = Columns, Rows = Rows, ColumnWidths = ColumnWidths, IsProtected = IsProtected, FrozenRows = FrozenRows, FrozenColumns = FrozenColumns,
            HiddenRows = HiddenRows, HiddenColumns = HiddenColumns, RowOutline = RowOutline, ColumnOutline = ColumnOutline, AutoFilter = AutoFilter, FilteredRows = FilteredRows,
            TabColour = TabColour, IsHidden = IsHidden, ConditionalFormats = ConditionalFormats, DataValidations = DataValidations, Annotations = Annotations, RowHeights = RowHeights, MergedCells = MergedCells, NormalFont = normalFont, Names = names ?? Names, Tables = Tables,
        };

    /// <summary>Writes the document as JSON.</summary>
    public string ToJson()
    {
        using var buffer = new MemoryStream();
        using (var json = new Utf8JsonWriter(buffer))
        {
            json.WriteStartObject();
            json.WriteNumber("version", CurrentVersion);
            json.WriteString("culture", Culture);
            json.WriteString("name", Name);
            WriteNormalFont(json, NormalFont);
            WriteTables(json, LinkedTables);
            WriteNames(json, Names);
            WriteBody(json);
            json.WriteEndObject();
        }
        return Encoding.UTF8.GetString(buffer.ToArray());
    }

    /// <summary>The Linked Tables' declarations, as a Sheet Document and a Workbook Document both write them; nothing for none.</summary>
    internal static void WriteTables(Utf8JsonWriter json, IReadOnlyList<SheetDocumentTable> tables)
    {
        if (tables.Count > 0)
        {
            json.WriteStartArray("linkedTables");
            foreach (var table in tables)
            {
                json.WriteStartObject();
                json.WriteString("name", table.Name);
                json.WriteStartArray("columns");
                foreach (var column in table.Columns) json.WriteStringValue(column);
                json.WriteEndArray();
                // One key column is written as its name, as version 7 wrote it; several as a list (version 9).
                if (table.KeyColumns.Count == 1)
                {
                    json.WriteString("key", table.KeyColumns[0]);
                }
                else if (table.KeyColumns.Count > 1)
                {
                    json.WriteStartArray("key");
                    foreach (var column in table.KeyColumns) json.WriteStringValue(column);
                    json.WriteEndArray();
                }
                json.WriteEndObject();
            }
            json.WriteEndArray();
        }
    }

    /// <summary>What a Sheet records of its own: the formats on its columns and rows, its column widths and its cells.</summary>
    internal void WriteBody(Utf8JsonWriter json)
    {
        // Written only for a Protected Sheet (version 10; ADR-0650).
        if (IsProtected) json.WriteBoolean("protected", true);
        // Written only where a pane is frozen (version 11; ADR-0730).
        if (FrozenRows > 0 || FrozenColumns > 0)
        {
            json.WriteStartObject("frozen");
            json.WriteNumber("rows", FrozenRows);
            json.WriteNumber("columns", FrozenColumns);
            json.WriteEndObject();
        }
        // Written only where a row or a column is hidden (version 12; ADR-0731).
        if (!HiddenRows.IsEmpty || !HiddenColumns.IsEmpty)
        {
            json.WriteStartObject("hidden");
            WriteRuns(json, "rows", HiddenRows, run => $"{run.First + 1}:{run.Last + 1}");
            WriteRuns(json, "columns", HiddenColumns, run => CellAddress.ColumnName(run.First) + ":" + CellAddress.ColumnName(run.Last));
            json.WriteEndObject();
        }
        // Written only where a row or a column is grouped, or a summary stands before its group (version 15; ADR-0820).
        if (!RowOutline.IsEmpty || !ColumnOutline.IsEmpty)
        {
            json.WriteStartObject("outline");
            WriteOutline(json, "rows", RowOutline, "summaryAbove", run => $"{run.First + 1}:{run.Last + 1}");
            WriteOutline(json, "columns", ColumnOutline, "summaryLeft", run => CellAddress.ColumnName(run.First) + ":" + CellAddress.ColumnName(run.Last));
            json.WriteEndObject();
        }
        if (AutoFilter is { } filter) WriteAutoFilter(json, filter, FilteredRows);
        // Written only where the tab has a colour, and where the Sheet is hidden (version 14; ADR-0735).
        if (TabColour is { } colour) json.WriteString("tabColour", colour);
        if (IsHidden) json.WriteBoolean("sheetHidden", true);
        // Written only where the Sheet has a rule (version 16; ADR-0770).
        if (ConditionalFormats.Count > 0) ConditionalFormatJson.Write(json, "conditionalFormats", ConditionalFormats);
        // Written only where the Sheet has one (version 17; ADR-0773).
        if (DataValidations.Count > 0) DataValidationJson.Write(json, "dataValidations", DataValidations);
        // Written only where the Sheet has one (version 18; ADR-0776).
        if (Annotations.Count > 0) AnnotationJson.Write(json, "annotations", Annotations);
        // Written only where the Sheet has a table (version 19; ADR-0833).
        if (Tables.Count > 0) WriteSheetTables(json, Tables);
        WriteAxis(json, "columns", Columns, run => CellAddress.ColumnName(run.First) + ":" + CellAddress.ColumnName(run.Last));
        WriteAxis(json, "rows", Rows, run => (run.First + 1).ToString(CultureInfo.InvariantCulture) + ":" + (run.Last + 1).ToString(CultureInfo.InvariantCulture));
        if (ColumnWidths.Count > 0)
        {
            json.WriteStartArray("columnWidths");
            foreach (var run in ColumnWidths)
            {
                json.WriteStartObject();
                json.WriteString("at", CellAddress.ColumnName(run.First) + ":" + CellAddress.ColumnName(run.Last));
                json.WriteNumber("width", run.Width);
                json.WriteString("kind", KindName(run.Kind));
                json.WriteEndObject();
            }
            json.WriteEndArray();
        }
        // Written only where a height is set by hand (version 20; ADR-0873).
        if (!RowHeights.IsEmpty)
        {
            json.WriteStartArray("rowHeights");
            foreach (var run in RowHeights.Runs)
            {
                json.WriteStartObject();
                json.WriteString("at", (run.First + 1).ToString(CultureInfo.InvariantCulture) + ":" + (run.Last + 1).ToString(CultureInfo.InvariantCulture));
                json.WriteNumber("height", run.Height);
                json.WriteEndObject();
            }
            json.WriteEndArray();
        }
        // Written only where cells are merged (version 22; ADR-0877).
        if (!MergedCells.IsEmpty)
        {
            json.WriteStartArray("mergedCells");
            foreach (var range in MergedCells.Ranges) json.WriteStringValue(range.ToString());
            json.WriteEndArray();
        }
        json.WriteStartArray("cells");
        foreach (var cell in Cells)
        {
            json.WriteStartObject();
            json.WriteString("at", cell.Address.ToString());
            if (cell.Entry is { } entry)
            {
                if (entry.Formula is { } formula)
                {
                    json.WriteString("formula", formula);
                    if (entry.Unread is { } unread) WriteUnread(json, unread);
                }
                else
                {
                    WriteConstant(json, entry.Constant!.Value);
                }
            }
            WriteCellFormat(json, cell.NumberFormat, cell.Alignment, cell.Font, cell.Fill, cell.Borders, cell.Locked, cell.Placement);
            json.WriteEndObject();
        }
        json.WriteEndArray();
    }

    /// <summary>
    /// What the file saved for an Unread Cell (version 19; ADR-0835): why, how it is entered unless in its cell alone, and its
    /// Values, each as a cell's constant is written.
    /// </summary>
    private static void WriteUnread(Utf8JsonWriter json, UnreadFormula unread)
    {
        json.WriteStartObject("unread");
        json.WriteString("reason", SheetWire.Camel(unread.Reason));
        if (unread.Entered != UnreadEntered.Cell) json.WriteString("entered", SheetWire.Camel(unread.Entered));
        json.WriteStartArray("values");
        foreach (var row in unread.Values)
        {
            json.WriteStartArray();
            foreach (var value in row)
            {
                json.WriteStartObject();
                if (value is { } saved) WriteConstant(json, saved);
                json.WriteEndObject();
            }
            json.WriteEndArray();
        }
        json.WriteEndArray();
        json.WriteEndObject();
    }

    /// <summary>A constant as the one property that says its kind.</summary>
    private static void WriteConstant(Utf8JsonWriter json, Value constant)
    {
        switch (constant.Kind)
        {
            case ValueKind.Number: json.WriteNumber("number", constant.Number); break;
            case ValueKind.Text: json.WriteString("text", constant.Text); break;
            case ValueKind.Boolean: json.WriteBoolean("boolean", constant.Boolean); break;
            default: json.WriteString("error", constant.Error.ToText()); break;
        }
    }

    private static void WriteAxis(Utf8JsonWriter json, string name, IReadOnlyList<SheetDocumentAxisFormat> runs, Func<SheetDocumentAxisFormat, string> at)
    {
        if (runs.Count == 0) return;
        json.WriteStartArray(name);
        foreach (var run in runs)
        {
            json.WriteStartObject();
            json.WriteString("at", at(run));
            WriteCellFormat(json, run.NumberFormat, run.Alignment, run.Font, run.Fill, run.Borders, run.Locked, run.Placement);
            json.WriteEndObject();
        }
        json.WriteEndArray();
    }

    /// <summary>
    /// The parts of a Cell Format a cell, row or column records, each only where it records one:
    /// <c>"format"</c>, <c>"align"</c>, <c>"font"</c> (an object holding only what differs from the
    /// default Font: <c>"color"</c>, <c>"bold"</c>, <c>"italic"</c>, <c>"underline"</c>,
    /// <c>"strikethrough"</c>, and its typeface's <c>"name"</c> and its <c>"size"</c>, version 21; ADR-0875), <c>"fill"</c> (<c>"none"</c> or <c>"#RRGGBB"</c>),
    /// <c>"borders"</c> (an object holding each side that has a line, as <c>"style"</c> in
    /// Excel's file's name for it and <c>"color"</c>), <c>"locked"</c> (<c>true</c> or
    /// <c>false</c>, version 10; ADR-0650) and <c>"placement"</c> (an object holding what differs
    /// from the default: <c>"vertical"</c>, <c>"wrap"</c> and <c>"indent"</c>, version 20; ADR-0873).
    /// An Automatic colour is not written.
    /// </summary>
    private static void WriteCellFormat(Utf8JsonWriter json, NumberFormat? format, HorizontalAlignment? alignment, CellFont? font, CellFill? fill, CellBorders? borders, bool? locked, TextPlacement? placement)
    {
        if (format is not null) json.WriteString(format.IsUnread ? "unreadFormat" : "format", format.Code);
        if (alignment is { } a) json.WriteString("align", AlignmentName(a));
        if (font is { } f)
        {
            json.WriteStartObject("font");
            if (!f.Colour.IsAutomatic) json.WriteString("color", ColourText(f.Colour));
            if (f.Bold) json.WriteBoolean("bold", true);
            if (f.Italic) json.WriteBoolean("italic", true);
            if (f.Underline) json.WriteBoolean("underline", true);
            if (f.Strikethrough) json.WriteBoolean("strikethrough", true);
            if (f.Name is { } name) json.WriteString("name", name);
            if (f.Size is { } size) json.WriteNumber("size", size);
            json.WriteEndObject();
        }
        if (fill is { } solid) json.WriteString("fill", solid.Colour is { } colour ? ColourText(colour) : "none");
        if (borders is { } b)
        {
            json.WriteStartObject("borders");
            WriteSide(json, "top", b.Top);
            WriteSide(json, "bottom", b.Bottom);
            WriteSide(json, "left", b.Left);
            WriteSide(json, "right", b.Right);
            json.WriteEndObject();
        }
        if (locked is { } l) json.WriteBoolean("locked", l);
        if (placement is { } p)
        {
            json.WriteStartObject("placement");
            if (p.VerticalAlignment != VerticalAlignment.Bottom) json.WriteString("vertical", p.VerticalAlignment == VerticalAlignment.Top ? "top" : "center");
            if (p.Wrap) json.WriteBoolean("wrap", true);
            if (p.Indent > 0) json.WriteNumber("indent", p.Indent);
            json.WriteEndObject();
        }
    }

    /// <summary>A Text Placement as version 20 records it: what differs from the default (ADR-0873).</summary>
    private static TextPlacement ReadPlacement(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{value}' is not a cell's text placement.");
        var placement = TextPlacement.Default;
        foreach (var property in value.EnumerateObject())
        {
            var part = property.Value;
            placement = property.Name switch
            {
                "vertical" when part.ValueKind == JsonValueKind.String && part.GetString() is "top" or "center" or "bottom" => placement with
                {
                    VerticalAlignment = part.GetString() switch { "top" => VerticalAlignment.Top, "center" => VerticalAlignment.Center, _ => VerticalAlignment.Bottom },
                },
                "wrap" when part.ValueKind is JsonValueKind.True or JsonValueKind.False => placement with { Wrap = part.GetBoolean() },
                "indent" => part.ValueKind == JsonValueKind.Number && part.TryGetInt32(out var indent) && indent is >= 0 and <= TextPlacement.MaxIndent
                    ? placement with { Indent = indent }
                    : throw new SheetDocumentException($"'{part}' is not an indent: a whole number from 0 to {TextPlacement.MaxIndent}."),
                _ => throw new SheetDocumentException($"'{property.Name}' is not part of a text placement, or not as written: its vertical alignment, whether it wraps and its indent."),
            };
        }
        return placement;
    }

    /// <summary>Locked as version 10 records it: <c>true</c> or <c>false</c> (ADR-0650).</summary>
    private static bool ReadLocked(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        _ => throw new SheetDocumentException($"'{value}' does not say whether a cell is locked."),
    };

    /// <summary>Reads a document written by <see cref="ToJson"/>.</summary>
    /// <exception cref="SheetDocumentException">
    /// The version is not one this engine reads (<see cref="OldestReadableVersion"/> to
    /// <see cref="CurrentVersion"/>), or the document holds anything its version does not define.
    /// Nothing is guessed.
    /// </exception>
    public static SheetDocument FromJson(string json)
    {
        ArgumentNullException.ThrowIfNull(json);
        JsonDocument parsed;
        try
        {
            parsed = JsonDocument.Parse(json);
        }
        catch (JsonException e)
        {
            throw new SheetDocumentException("The Sheet Document is not JSON.", e);
        }
        using (parsed)
        {
            var root = parsed.RootElement;
            if (root.ValueKind != JsonValueKind.Object) throw new SheetDocumentException("A Sheet Document is a JSON object.");

            // The version is read before anything else: a document of another version is refused
            // whatever else it holds (ADR-0048).
            if (!root.TryGetProperty("version", out var version) || version.ValueKind != JsonValueKind.Number || !version.TryGetInt32(out var number))
            {
                throw new SheetDocumentException("The Sheet Document has no version.");
            }
            if (number is < OldestReadableVersion or > CurrentVersion)
            {
                throw new SheetDocumentException($"The Sheet Document is version {number}; this engine reads versions {OldestReadableVersion} to {CurrentVersion}.") { DocumentVersion = number };
            }

            return Read(root, number, workbookCulture: null);
        }
    }

    /// <summary>
    /// Reads one Sheet of a Workbook Document (ADR-0331): its name and what it records of its own, in
    /// the Sheet Document's current version, under the Workbook's culture. The version, the culture and
    /// the Linked Tables are the Workbook's, and are refused here.
    /// </summary>
    internal static SheetDocument ReadSheetOfWorkbook(JsonElement element, string culture)
    {
        if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException("A Sheet of a Workbook Document is a JSON object.");
        return Read(element, CurrentVersion, culture);
    }

    /// <summary>Reads a Sheet Document's object, or with <paramref name="workbookCulture"/> one Sheet of a Workbook Document.</summary>
    private static SheetDocument Read(JsonElement root, int number, string? workbookCulture)
    {
        var culture = workbookCulture;
        string? name = null;
        var tables = new List<SheetDocumentTable>();
        var names = new List<DefinedName>();
        var cells = new List<SheetDocumentCell>();
        var seen = new HashSet<CellAddress>();
        var columns = new List<SheetDocumentAxisFormat>();
        var rows = new List<SheetDocumentAxisFormat>();
        var widths = new List<SheetDocumentColumnWidth>();
        var isProtected = false;
        var normalFont = NormalFont.Default;
        var frozen = (Rows: 0, Columns: 0);
        var hidden = (Rows: HiddenPositions.None, Columns: HiddenPositions.None);
        var outline = (Rows: OutlineLevels.None, Columns: OutlineLevels.None);
        (SheetAutoFilter Filter, HiddenPositions Filtered)? autoFilter = null;
        string? tabColour = null;
        var isHidden = false;
        IReadOnlyList<ConditionalFormat> conditionalFormats = [];
        IReadOnlyList<DataValidation> dataValidations = [];
        IReadOnlyList<AnnotatedCell> annotations = [];
        List<SheetTable> sheetTables = [];
        var rowHeights = SheetRowHeights.None;
        var mergedCells = MergedCells.None;
        foreach (var property in root.EnumerateObject())
        {
            switch (property.Name)
            {
                case "version" when workbookCulture is null:
                    break;
                case "culture" when workbookCulture is null:
                    culture = property.Value.ValueKind == JsonValueKind.String ? property.Value.GetString() : throw new SheetDocumentException("The culture is not a string.");
                    break;
                case "name" when number >= 2:
                    name = property.Value.ValueKind == JsonValueKind.String ? property.Value.GetString() : throw new SheetDocumentException("The name is not a string.");
                    if (!Sheet.IsValidName(name, out var why)) throw new SheetDocumentException($"'{name}' is not a Sheet's name: {why}");
                    break;
                case "normalFont" when number >= 21 && workbookCulture is null:
                    normalFont = ReadNormalFont(property.Value);
                    break;
                case "linkedTables" when number >= 2 && workbookCulture is null:
                    tables = ReadTables(property.Value, number);
                    break;
                case "names" when number >= 19 && workbookCulture is null:
                    names = ReadNames(property.Value);
                    break;
                case "tables" when number >= 19:
                    sheetTables = ReadSheetTables(property.Value);
                    break;
                case "protected" when number >= 10:
                    isProtected = property.Value.ValueKind switch
                    {
                        JsonValueKind.True => true,
                        JsonValueKind.False => false,
                        _ => throw new SheetDocumentException($"'{property.Value}' does not say whether the Sheet is protected."),
                    };
                    break;
                case "hidden" when number >= 12:
                    hidden = ReadHidden(property.Value);
                    break;
                case "outline" when number >= 15:
                    outline = ReadOutline(property.Value);
                    break;
                case "autoFilter" when number >= 13:
                    autoFilter = ReadAutoFilter(property.Value);
                    break;
                case "tabColour" when number >= 14:
                    tabColour = property.Value.ValueKind == JsonValueKind.String && IsTabColour(property.Value.GetString()!)
                        ? property.Value.GetString()
                        : throw new SheetDocumentException($"'{property.Value.GetRawText()}' is not a tab colour, #RRGGBB.");
                    break;
                case "sheetHidden" when number >= 14:
                    isHidden = property.Value.ValueKind switch
                    {
                        JsonValueKind.True => true,
                        JsonValueKind.False => false,
                        _ => throw new SheetDocumentException($"'{property.Value.GetRawText()}' does not say whether the Sheet is hidden."),
                    };
                    break;
                case "conditionalFormats" when number >= 16:
                    conditionalFormats = ConditionalFormatJson.Read(property.Value);
                    break;
                case "dataValidations" when number >= 17:
                    dataValidations = DataValidationJson.Read(property.Value);
                    break;
                case "annotations" when number >= 18:
                    annotations = AnnotationJson.Read(property.Value);
                    break;
                case "frozen" when number >= 11:
                    frozen = ReadFrozen(property.Value);
                    break;
                case "columns" when number >= 3:
                    // The whole Sheet is recorded as whole columns (A:XFD), so a column run may span every row and every column.
                    columns = ReadAxis(property.Value, "column", number, text => CellRange.TryParse(text, out var r) && r.IsWholeColumns ? (r.First.Column, r.Last.Column) : null);
                    break;
                case "rows" when number >= 3:
                    rows = ReadAxis(property.Value, "row", number, text => CellRange.TryParse(text, out var r) && r.IsWholeRows && !r.IsWholeColumns ? (r.First.Row, r.Last.Row) : null);
                    break;
                case "columnWidths" when number >= 4:
                    widths = ReadWidths(property.Value, number);
                    break;
                case "rowHeights" when number >= 20:
                    rowHeights = ReadHeights(property.Value);
                    break;
                case "mergedCells" when number >= 22:
                    mergedCells = ReadMerged(property.Value);
                    break;
                case "cells":
                    if (property.Value.ValueKind != JsonValueKind.Array) throw new SheetDocumentException("The cells are not an array.");
                    foreach (var element in property.Value.EnumerateArray())
                    {
                        var cell = ReadCell(element, number);
                        if (!seen.Add(cell.Address)) throw new SheetDocumentException($"The cell {cell.Address} appears twice.");
                        cells.Add(cell);
                    }
                    break;
                default:
                    throw new SheetDocumentException(workbookCulture is null
                        ? $"'{property.Name}' is not part of a version {number} Sheet Document."
                        : $"'{property.Name}' is not part of a Sheet of a Workbook Document.");
            }
        }
        if (culture is null) throw new SheetDocumentException("The Sheet Document records no culture.");
        if (number >= 2 && name is null) throw new SheetDocumentException(workbookCulture is null ? "The Sheet Document records no name." : "A Sheet of the Workbook Document records no name.");
        ResolveCulture(culture);
        cells.Sort((a, b) => a.Address.CompareTo(b.Address));
        CheckNames(names, [name ?? Sheet.DefaultName], tables, message => new SheetDocumentException(message));
        CheckTables([sheetTables], names, tables, message => new SheetDocumentException(message));
        if (WhyNotMerged(mergedCells, cells, annotations, sheetTables) is { } notMerged) throw new SheetDocumentException(notMerged);
        return new SheetDocument(culture, name ?? Sheet.DefaultName, tables, cells)
        {
            Columns = columns, Rows = rows, ColumnWidths = widths, IsProtected = isProtected, FrozenRows = frozen.Rows, FrozenColumns = frozen.Columns,
            HiddenRows = Checked(hidden.Rows, Sheet.RowCount, "rows"), HiddenColumns = Checked(hidden.Columns, Sheet.ColumnCount, "columns"),
            RowOutline = CheckedOutline(outline.Rows, Sheet.RowCount, "rows"), ColumnOutline = CheckedOutline(outline.Columns, Sheet.ColumnCount, "columns"),
            AutoFilter = autoFilter?.Filter, FilteredRows = autoFilter is { } read ? read.Filtered : HiddenPositions.None,
            TabColour = tabColour, IsHidden = isHidden, ConditionalFormats = conditionalFormats, DataValidations = dataValidations, Annotations = annotations, RowHeights = rowHeights, MergedCells = mergedCells, NormalFont = normalFont, Names = names, Tables = sheetTables,
        };
    }

    /// <summary>The JSON name of each AutoFilter operator, as the TypeScript engine names it (ADR-0733).</summary>
    private static readonly (AutoFilterOperator Operator, string Name)[] OperatorNames =
    [
        (AutoFilterOperator.EqualTo, "equals"), (AutoFilterOperator.NotEqualTo, "notEquals"),
        (AutoFilterOperator.GreaterThan, "greaterThan"), (AutoFilterOperator.GreaterThanOrEqual, "greaterThanOrEqual"),
        (AutoFilterOperator.LessThan, "lessThan"), (AutoFilterOperator.LessThanOrEqual, "lessThanOrEqual"),
        (AutoFilterOperator.BeginsWith, "beginsWith"), (AutoFilterOperator.EndsWith, "endsWith"),
        (AutoFilterOperator.Contains, "contains"), (AutoFilterOperator.DoesNotContain, "doesNotContain"),
    ];

    /// <summary>The JSON name of <paramref name="op"/>.</summary>
    internal static string OperatorName(AutoFilterOperator op) =>
        OperatorNames.Single(each => each.Operator == op).Name;

    /// <summary>The operator named <paramref name="name"/> in JSON, or <see langword="null"/>.</summary>
    internal static AutoFilterOperator? OperatorNamed(string name) =>
        OperatorNames.Where(each => each.Name == name).Select(each => (AutoFilterOperator?)each.Operator).SingleOrDefault();

    /// <summary>A Sheet's <c>"autoFilter"</c>: its range, its criteria by column letter, and the rows it leaves out (version 13; ADR-0733).</summary>
    private static void WriteAutoFilter(Utf8JsonWriter json, SheetAutoFilter filter, HiddenPositions filtered)
    {
        json.WriteStartObject("autoFilter");
        json.WriteString("range", filter.Range.ToString());
        if (filter.Filters)
        {
            json.WriteStartArray("columns");
            foreach (var (column, criterion) in filter.Criteria)
            {
                json.WriteStartObject();
                json.WriteString("column", CellAddress.ColumnName(column));
                switch (criterion)
                {
                    case AutoFilterValueList list:
                        json.WriteStartArray("values");
                        foreach (var text in list.Values) json.WriteStringValue(text);
                        json.WriteEndArray();
                        json.WriteBoolean("blanks", list.Blanks);
                        break;
                    case AutoFilterConditions conditions:
                        json.WriteStartArray("conditions");
                        foreach (var condition in conditions.Conditions)
                        {
                            json.WriteStartObject();
                            json.WriteString("operator", OperatorName(condition.Operator));
                            json.WriteString("operand", condition.Operand);
                            json.WriteEndObject();
                        }
                        json.WriteEndArray();
                        json.WriteString("join", conditions.Join == AutoFilterJoin.And ? "and" : "or");
                        break;
                    default:
                        throw new InvalidOperationException($"Internal: {criterion.GetType().Name} is no AutoFilter criterion.");
                }
                json.WriteEndObject();
            }
            json.WriteEndArray();
        }
        WriteRuns(json, "filtered", filtered, run => $"{run.First + 1}:{run.Last + 1}");
        json.WriteEndObject();
    }

    private static (SheetAutoFilter Filter, HiddenPositions Filtered) ReadAutoFilter(JsonElement element)
    {
        if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{element.GetRawText()}' is not an AutoFilter.");
        CellRange? range = null;
        Dictionary<int, AutoFilterCriterion>? criteria = null;
        HiddenPositions? filtered = null;
        foreach (var property in element.EnumerateObject())
        {
            if (property.Name == "range" && range is null)
            {
                if (property.Value.ValueKind != JsonValueKind.String || !CellRange.TryParse(property.Value.GetString()!, out var given)
                    || given.IsWholeColumns || given.IsWholeRows || given.RowCount < 2)
                {
                    throw new SheetDocumentException($"'{property.Value.GetRawText()}' is not an AutoFilter's range: a header row and the rows below it.");
                }
                range = given;
            }
            else if (property.Name == "columns" && criteria is null)
            {
                criteria = ReadCriteria(property.Value);
            }
            else if (property.Name == "filtered" && filtered is null)
            {
                filtered = ReadRuns(property.Value, "row", text => CellRange.TryParse(text, out var r) && r.IsWholeRows ? (r.First.Row, r.Last.Row) : null);
            }
            else
            {
                throw new SheetDocumentException($"'{property.Name}' is not part of an AutoFilter.");
            }
        }
        if (range is not { } at) throw new SheetDocumentException("An AutoFilter names its range.");
        SheetAutoFilter filter;
        try
        {
            filter = SheetAutoFilter.Of(at, criteria);
        }
        catch (ArgumentOutOfRangeException e) // a criterion outside the range is the document's fault, said as one
        {
            throw new SheetDocumentException(e.Message, e);
        }
        var rows = filtered ?? HiddenPositions.None;
        if (FilteredProblem(filter, rows) is { } problem) throw new SheetDocumentException(problem);
        return (filter, rows);
    }

    private static Dictionary<int, AutoFilterCriterion> ReadCriteria(JsonElement array)
    {
        if (array.ValueKind != JsonValueKind.Array || array.GetArrayLength() == 0) throw new SheetDocumentException("An AutoFilter's columns are not an array of criteria.");
        var criteria = new Dictionary<int, AutoFilterCriterion>();
        foreach (var item in array.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{item.GetRawText()}' is not an AutoFilter's criterion.");
            int? column = null;
            List<string>? values = null;
            bool? blanks = null;
            List<AutoFilterCondition>? conditions = null;
            AutoFilterJoin? join = null;
            foreach (var property in item.EnumerateObject())
            {
                var value = property.Value;
                if (property.Name == "column" && column is null && value.ValueKind == JsonValueKind.String)
                {
                    var letter = value.GetString()!;
                    if (!CellRange.TryParse($"{letter}:{letter}", out var whole) || !whole.IsWholeColumns || whole.First.Column != whole.Last.Column)
                    {
                        throw new SheetDocumentException($"'{letter}' is not a column.");
                    }
                    column = whole.First.Column;
                }
                else if (property.Name == "values" && values is null && value.ValueKind == JsonValueKind.Array)
                {
                    values = [.. value.EnumerateArray().Select(text => text.ValueKind == JsonValueKind.String
                        ? text.GetString()!
                        : throw new SheetDocumentException($"'{text.GetRawText()}' is not a shown text."))];
                }
                else if (property.Name == "blanks" && blanks is null && value.ValueKind is JsonValueKind.True or JsonValueKind.False)
                {
                    blanks = value.ValueKind == JsonValueKind.True;
                }
                else if (property.Name == "conditions" && conditions is null && value.ValueKind == JsonValueKind.Array && value.GetArrayLength() is >= 1 and <= 2)
                {
                    conditions = [.. value.EnumerateArray().Select(ReadCondition)];
                }
                else if (property.Name == "join" && join is null && value.ValueKind == JsonValueKind.String && value.GetString() is "and" or "or")
                {
                    join = value.GetString() == "and" ? AutoFilterJoin.And : AutoFilterJoin.Or;
                }
                else
                {
                    throw new SheetDocumentException($"'{property.Name}' is not part of an AutoFilter's criterion, or not as written.");
                }
            }
            if (column is not { } c) throw new SheetDocumentException("An AutoFilter's criterion names its column.");
            if (criteria.ContainsKey(c)) throw new SheetDocumentException($"The AutoFilter names column {CellAddress.ColumnName(c)} twice.");
            criteria[c] = (values, blanks, conditions, join) switch
            {
                ({ } v, { } b, null, null) => new AutoFilterValueList(v, b),
                (null, null, { } list, { } j) => new AutoFilterConditions(list, j),
                _ => throw new SheetDocumentException($"Column {CellAddress.ColumnName(c)}'s criterion is neither a value list with its blanks nor conditions with their join."),
            };
        }
        return criteria;
    }

    private static AutoFilterCondition ReadCondition(JsonElement element)
    {
        if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{element.GetRawText()}' is not a condition.");
        AutoFilterOperator? op = null;
        string? operand = null;
        foreach (var property in element.EnumerateObject())
        {
            if (property.Name == "operator" && op is null && property.Value.ValueKind == JsonValueKind.String)
            {
                var name = property.Value.GetString()!;
                op = OperatorNamed(name) ?? throw new SheetDocumentException($"'{name}' is no AutoFilter operator.");
            }
            else if (property.Name == "operand" && operand is null && property.Value.ValueKind == JsonValueKind.String)
            {
                operand = property.Value.GetString();
            }
            else
            {
                throw new SheetDocumentException($"'{property.Name}' is not part of a condition, or not as written.");
            }
        }
        if (op is not { } o || operand is null) throw new SheetDocumentException("A condition names its operator and its operand.");
        return new AutoFilterCondition(o, operand);
    }

    /// <summary>A Sheet's <c>"frozen"</c>: <c>rows</c> and <c>columns</c>, each a count a Sheet can freeze, at least one above 0 (ADR-0730).</summary>
    private static HiddenPositions Checked(HiddenPositions hidden, int edge, string axis) =>
        HiddenProblem(hidden, edge, axis) is { } problem ? throw new SheetDocumentException(problem) : hidden;

    private static void WriteRuns(Utf8JsonWriter json, string name, HiddenPositions hidden, Func<HiddenRun, string> at)
    {
        if (hidden.IsEmpty) return;
        json.WriteStartArray(name);
        foreach (var run in hidden.Runs) json.WriteStringValue(at(run));
        json.WriteEndArray();
    }

    /// <summary>A Sheet's <c>"hidden"</c>: <c>rows</c> as runs such as <c>"5:6"</c>, <c>columns</c> as runs such as <c>"C:D"</c>, at least one (ADR-0731).</summary>
    private static (HiddenPositions Rows, HiddenPositions Columns) ReadHidden(JsonElement element)
    {
        if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{element}' does not say which rows and columns are hidden.");
        HiddenPositions? rows = null;
        HiddenPositions? columns = null;
        foreach (var property in element.EnumerateObject())
        {
            if (property.Name == "rows" && rows is null)
            {
                rows = ReadRuns(property.Value, "row", text => CellRange.TryParse(text, out var r) && r.IsWholeRows ? (r.First.Row, r.Last.Row) : null);
            }
            else if (property.Name == "columns" && columns is null)
            {
                columns = ReadRuns(property.Value, "column", text => CellRange.TryParse(text, out var r) && r.IsWholeColumns ? (r.First.Column, r.Last.Column) : null);
            }
            else
            {
                throw new SheetDocumentException($"'{property.Name}' is not part of a Sheet's hidden rows and columns.");
            }
        }
        if (rows is null && columns is null) throw new SheetDocumentException("The hidden rows and columns name neither; a Sheet with none records none.");
        return (rows ?? HiddenPositions.None, columns ?? HiddenPositions.None);
    }

    private static OutlineLevels CheckedOutline(OutlineLevels outline, int edge, string axis) =>
        OutlineProblem(outline, edge, axis) is { } problem ? throw new SheetDocumentException(problem) : outline;

    private static void WriteOutline(Utf8JsonWriter json, string name, OutlineLevels outline, string summary, Func<OutlineRun, string> at)
    {
        if (outline.IsEmpty) return;
        json.WriteStartObject(name);
        if (outline.Runs.Count > 0)
        {
            json.WriteStartArray("levels");
            foreach (var run in outline.Runs)
            {
                json.WriteStartObject();
                json.WriteString("at", at(run));
                if (run.Level > 0) json.WriteNumber("level", run.Level);
                if (run.Collapsed) json.WriteBoolean("collapsed", true);
                json.WriteEndObject();
            }
            json.WriteEndArray();
        }
        if (outline.SummaryBefore) json.WriteBoolean(summary, true);
        json.WriteEndObject();
    }

    /// <summary>
    /// A Sheet's <c>"outline"</c>: <c>rows</c> and <c>columns</c>, at least one, each with its <c>levels</c>, runs such as
    /// <c>{"at": "2:4", "level": 1}</c> in order, and <c>summaryAbove</c> or <c>summaryLeft</c> where a summary stands before its group (ADR-0820).
    /// </summary>
    private static (OutlineLevels Rows, OutlineLevels Columns) ReadOutline(JsonElement element)
    {
        if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{element.GetRawText()}' does not say how rows and columns are grouped.");
        OutlineLevels? rows = null;
        OutlineLevels? columns = null;
        foreach (var property in element.EnumerateObject())
        {
            if (property.Name == "rows" && rows is null)
            {
                rows = ReadLevels(property.Value, "row", "summaryAbove", text => CellRange.TryParse(text, out var r) && r.IsWholeRows ? (r.First.Row, r.Last.Row) : null);
            }
            else if (property.Name == "columns" && columns is null)
            {
                columns = ReadLevels(property.Value, "column", "summaryLeft", text => CellRange.TryParse(text, out var r) && r.IsWholeColumns ? (r.First.Column, r.Last.Column) : null);
            }
            else
            {
                throw new SheetDocumentException($"'{property.Name}' is not part of the groups of a Sheet's rows and columns.");
            }
        }
        if (rows is null && columns is null) throw new SheetDocumentException("The groups name neither rows nor columns; a Sheet with none records none.");
        return (rows ?? OutlineLevels.None, columns ?? OutlineLevels.None); // an axis not recorded groups nothing
    }

    private static OutlineLevels ReadLevels(JsonElement element, string what, string summary, Func<string, (int First, int Last)?> parse)
    {
        if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{element.GetRawText()}' does not say how {what}s are grouped.");
        var runs = new List<OutlineRun>();
        var summaryBefore = false;
        foreach (var property in element.EnumerateObject())
        {
            if (property.Name == "levels" && runs.Count == 0)
            {
                if (property.Value.ValueKind != JsonValueKind.Array || property.Value.GetArrayLength() == 0) throw new SheetDocumentException($"The {what} levels are not an array of runs.");
                foreach (var item in property.Value.EnumerateArray()) runs.Add(ReadLevel(item, what, runs.Count > 0 ? runs[^1].Last : -1, parse));
            }
            else if (property.Name == summary && property.Value.ValueKind == JsonValueKind.True)
            {
                summaryBefore = true;
            }
            else
            {
                throw new SheetDocumentException($"'{property.Name}' is not part of how {what}s are grouped, or not as written.");
            }
        }
        if (runs.Count == 0 && !summaryBefore) throw new SheetDocumentException($"The groups of the {what}s hold none; a Sheet with none records none.");
        return OutlineLevels.Of(runs, summaryBefore);
    }

    private static OutlineRun ReadLevel(JsonElement item, string what, int before, Func<string, (int First, int Last)?> parse)
    {
        if (item.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{item.GetRawText()}' is not a run of {what}s and their level.");
        (int First, int Last)? at = null;
        var level = 0;
        var collapsed = false;
        foreach (var property in item.EnumerateObject())
        {
            if (property.Name == "at" && property.Value.ValueKind == JsonValueKind.String)
            {
                at = parse(property.Value.GetString()!);
            }
            else if (property.Name == "level")
            {
                if (property.Value.ValueKind != JsonValueKind.Number || !property.Value.TryGetInt32(out level) || level is < 1 or > OutlineLevels.DeepestLevel)
                    throw new SheetDocumentException($"'{property.Value.GetRawText()}' is not an outline level, 1 to 7.");
            }
            else if (property.Name == "collapsed" && property.Value.ValueKind == JsonValueKind.True)
            {
                collapsed = true;
            }
            else
            {
                throw new SheetDocumentException($"'{property.Name}' is not part of a run of {what}s and their level, or not as written.");
            }
        }
        if (at is not { } run) throw new SheetDocumentException($"'{item.GetRawText()}' does not name a {what} or a run of them.");
        if (level == 0 && !collapsed) throw new SheetDocumentException($"'{item.GetRawText()}' names neither a level nor a collapsed group.");
        if (run.First <= before) throw new SheetDocumentException($"'{item.GetRawText()}' does not come after the {what}s before it.");
        return new OutlineRun(run.First, run.Last, level, collapsed);
    }

    private static HiddenPositions ReadRuns(JsonElement array, string what, Func<string, (int First, int Last)?> parse)
    {
        if (array.ValueKind != JsonValueKind.Array || array.GetArrayLength() == 0) throw new SheetDocumentException($"The hidden {what}s are not an array of runs.");
        var runs = new List<HiddenRun>();
        foreach (var item in array.EnumerateArray())
        {
            var at = item.ValueKind == JsonValueKind.String ? parse(item.GetString()!) : null;
            if (at is not { } run) throw new SheetDocumentException($"'{item}' is not a {what} or a run of them.");
            if (runs.Count > 0 && run.First <= runs[^1].Last + 1) throw new SheetDocumentException($"'{item}' does not come after the hidden {what}s before it.");
            runs.Add(new HiddenRun(run.First, run.Last));
        }
        return HiddenPositions.Of(runs);
    }

    private static (int Rows, int Columns) ReadFrozen(JsonElement element)
    {
        if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{element}' does not say which panes are frozen.");
        int? rows = null;
        int? columns = null;
        foreach (var property in element.EnumerateObject())
        {
            var count = property.Value.ValueKind == JsonValueKind.Number && property.Value.TryGetInt32(out var whole) ? whole : -1;
            if (property.Name == "rows" && rows is null) rows = count;
            else if (property.Name == "columns" && columns is null) columns = count;
            else throw new SheetDocumentException($"'{property.Name}' is not part of a Sheet's frozen panes.");
        }
        if (rows is not { } r || columns is not { } c) throw new SheetDocumentException("The frozen panes record their rows and their columns.");
        try
        {
            Sheet.CheckFrozenPanes(r, c);
        }
        catch (ArgumentOutOfRangeException e)
        {
            throw new SheetDocumentException($"'{element.GetRawText()}' are not panes a Sheet can freeze.", e);
        }
        if (r == 0 && c == 0) throw new SheetDocumentException("The frozen panes freeze nothing; a Sheet with none records none.");
        return (r, c);
    }

    /// <summary>The Linked Tables' declarations, as a Sheet Document and a Workbook Document both read them; none declared twice.</summary>
    internal static List<SheetDocumentTable> ReadTables(JsonElement array, int version)
    {
        if (array.ValueKind != JsonValueKind.Array) throw new SheetDocumentException("The Linked Tables are not an array.");
        var tables = new List<SheetDocumentTable>();
        foreach (var element in array.EnumerateArray())
        {
            var table = ReadTable(element, version);
            if (tables.Any(t => string.Equals(t.Name, table.Name, StringComparison.OrdinalIgnoreCase)))
            {
                throw new SheetDocumentException($"The Linked Table '{table.Name}' is declared twice.");
            }
            tables.Add(table);
        }
        return tables;
    }

    internal static CultureInfo ResolveCulture(string name)
    {
        try
        {
            return CultureInfo.GetCultureInfo(name, predefinedOnly: true);
        }
        catch (CultureNotFoundException e)
        {
            throw new SheetDocumentException($"The culture '{name}' is not known here.", e);
        }
    }

    private static List<SheetDocumentAxisFormat> ReadAxis(JsonElement array, string what, int version, Func<string?, (int First, int Last)?> parse)
    {
        if (array.ValueKind != JsonValueKind.Array) throw new SheetDocumentException($"The {what} formats are not an array.");
        var runs = new List<SheetDocumentAxisFormat>();
        foreach (var element in array.EnumerateArray())
        {
            if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"A {what} format is not a JSON object.");
            (int First, int Last)? at = null;
            NumberFormat? format = null;
            HorizontalAlignment? alignment = null;
            CellFont? font = null;
            CellFill? fill = null;
            CellBorders? borders = null;
            bool? locked = null;
            TextPlacement? placement = null;
            foreach (var property in element.EnumerateObject())
            {
                switch (property.Name)
                {
                    case "at":
                        at = property.Value.ValueKind == JsonValueKind.String ? parse(property.Value.GetString()) : null;
                        if (at is null) throw new SheetDocumentException($"'{property.Value}' is not a {what} or a run of them.");
                        break;
                    case "format":
                        format = ReadFormat(property.Value);
                        break;
                    case "unreadFormat" when version >= 19:
                        format = ReadUnreadFormat(property.Value);
                        break;
                    case "align":
                        alignment = ReadAlignment(property.Value, version);
                        break;
                    case "font" when version >= 8:
                        font = ReadFont(property.Value, version);
                        break;
                    case "fill" when version >= 8:
                        fill = ReadFill(property.Value);
                        break;
                    case "borders" when version >= 8:
                        borders = ReadBorders(property.Value);
                        break;
                    case "locked" when version >= 10:
                        locked = ReadLocked(property.Value);
                        break;
                    case "placement" when version >= 20:
                        placement = ReadPlacement(property.Value);
                        break;
                    default:
                        throw new SheetDocumentException($"'{property.Name}' is not part of a version {version} {what} format.");
                }
            }
            if (at is not { } span) throw new SheetDocumentException($"A {what} format says no {what}.");
            if (format is null && alignment is null && font is null && fill is null && borders is null && locked is null && placement is null) throw new SheetDocumentException($"The {what} format at {span.First} sets nothing.");
            if (runs.Any(r => r.First <= span.Last && span.First <= r.Last)) throw new SheetDocumentException($"A {what} is formatted twice.");
            runs.Add(new SheetDocumentAxisFormat(span.First, span.Last, format, alignment, font, fill, borders) { Locked = locked, Placement = placement });
        }
        runs.Sort((a, b) => a.First.CompareTo(b.First));
        return runs;
    }

    private static List<SheetDocumentColumnWidth> ReadWidths(JsonElement array, int version)
    {
        if (array.ValueKind != JsonValueKind.Array) throw new SheetDocumentException("The column widths are not an array.");
        var runs = new List<SheetDocumentColumnWidth>();
        foreach (var element in array.EnumerateArray())
        {
            if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException("A column width is not a JSON object.");
            (int First, int Last)? at = null;
            double? width = null;
            // Version 4 recorded only widths the user set (ADR-0046).
            SheetColumnWidthKind? kind = version < 5 ? SheetColumnWidthKind.SetByUser : null;
            foreach (var property in element.EnumerateObject())
            {
                switch (property.Name)
                {
                    case "at":
                        at = property.Value.ValueKind == JsonValueKind.String && CellRange.TryParse(property.Value.GetString(), out var r) && r.IsWholeColumns
                            ? (r.First.Column, r.Last.Column)
                            : throw new SheetDocumentException($"'{property.Value}' is not a column or a run of them.");
                        break;
                    case "width":
                        width = property.Value.ValueKind == JsonValueKind.Number && property.Value.TryGetDouble(out var w) && w is > 0 and <= Sheet.MaxColumnWidth
                            ? w
                            : throw new SheetDocumentException($"'{property.Value}' is not a column's width: more than 0 and at most {Sheet.MaxColumnWidth} characters.");
                        break;
                    case "custom" when version == 5:
                        // Version 5's custom width stopped widening; any other was widened again (ADR-0046, 2026-09-28).
                        kind = property.Value.ValueKind switch
                        {
                            JsonValueKind.True => SheetColumnWidthKind.SetByUser,
                            JsonValueKind.False => SheetColumnWidthKind.WidenedByEntry,
                            _ => throw new SheetDocumentException($"'{property.Value}' does not say whether a column's width is custom."),
                        };
                        break;
                    case "kind" when version >= 6:
                        kind = property.Value.ValueKind == JsonValueKind.String && KindOf(property.Value.GetString()!) is { } named
                            ? named
                            : throw new SheetDocumentException($"'{property.Value}' is not a kind of column width: \"{KindName(SheetColumnWidthKind.WidenedByEntry)}\" or \"{KindName(SheetColumnWidthKind.SetByUser)}\".");
                        break;
                    default:
                        throw new SheetDocumentException($"'{property.Name}' is not part of a version {version} column width.");
                }
            }
            if (at is not { } span) throw new SheetDocumentException("A column width says no column.");
            if (width is not { } set) throw new SheetDocumentException($"The column width at {CellAddress.ColumnName(span.First)} gives no width.");
            if (kind is not { } recorded) throw new SheetDocumentException($"The column width at {CellAddress.ColumnName(span.First)} does not say its kind.");
            if (runs.Any(r => r.First <= span.Last && span.First <= r.Last)) throw new SheetDocumentException("A column is given a width twice.");
            runs.Add(new SheetDocumentColumnWidth(span.First, span.Last, set, recorded));
        }
        runs.Sort((a, b) => a.First.CompareTo(b.First));
        return runs;
    }

    /// <summary>A Sheet's <c>"rowHeights"</c> (version 20; ADR-0873): runs such as <c>"3:5"</c>, each with its height in points.</summary>
    private static SheetRowHeights ReadHeights(JsonElement array)
    {
        if (array.ValueKind != JsonValueKind.Array) throw new SheetDocumentException("The row heights are not an array.");
        var runs = new List<SheetRowHeightRun>();
        foreach (var element in array.EnumerateArray())
        {
            if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException("A row height is not a JSON object.");
            CellRange? at = null;
            double? height = null;
            foreach (var property in element.EnumerateObject())
            {
                switch (property.Name)
                {
                    case "at":
                        at = property.Value.ValueKind == JsonValueKind.String && CellRange.TryParse(property.Value.GetString(), out var r) && r.IsWholeRows
                            ? r
                            : throw new SheetDocumentException($"'{property.Value}' is not a row or a run of them.");
                        break;
                    case "height":
                        height = property.Value.ValueKind == JsonValueKind.Number && property.Value.TryGetDouble(out var h) && h is > 0 and <= SheetRowHeights.MaxHeight
                            ? h
                            : throw new SheetDocumentException($"'{property.Value}' is not a row's height: more than 0 and at most {SheetRowHeights.MaxHeight} points.");
                        break;
                    default:
                        throw new SheetDocumentException($"'{property.Name}' is not part of a row height.");
                }
            }
            if (at is not { } span) throw new SheetDocumentException("A row height says no row.");
            if (height is not { } set) throw new SheetDocumentException($"The row height at {span.First.Row + 1} gives no height.");
            if (runs.Any(r => r.First <= span.Last.Row && span.First.Row <= r.Last)) throw new SheetDocumentException("A row is given a height twice.");
            runs.Add(new SheetRowHeightRun(span.First.Row, span.Last.Row, set));
        }
        return SheetRowHeights.Of(runs);
    }

    /// <summary>A Sheet's <c>"mergedCells"</c> (version 22; ADR-0877): ranges of two cells or more, no two sharing one.</summary>
    private static MergedCells ReadMerged(JsonElement array)
    {
        if (array.ValueKind != JsonValueKind.Array) throw new SheetDocumentException("The Merged Cells are not an array.");
        List<CellRange> ranges = [.. array.EnumerateArray().Select(element =>
            element.ValueKind == JsonValueKind.String && CellRange.TryParse(element.GetString(), out var range) && range.CellCount > 1
                ? range
                : throw new SheetDocumentException($"'{element}' is not a Merged Cell: a range of two cells or more."))];
        if (MergedCells.Sharing(ranges) is var (a, b)) throw new SheetDocumentException($"The Merged Cells {a} and {b} share a cell.");
        return MergedCells.Of(ranges);
    }

    /// <summary>How a Sheet Document writes a width's kind.</summary>
    private static string KindName(SheetColumnWidthKind kind) => kind == SheetColumnWidthKind.SetByUser ? "setByUser" : "widenedByEntry";

    private static SheetColumnWidthKind? KindOf(string name) => name switch
    {
        "setByUser" => SheetColumnWidthKind.SetByUser,
        "widenedByEntry" => SheetColumnWidthKind.WidenedByEntry,
        _ => null,
    };

    /// <summary>A Number Format of a file the engine does not read, by its code (version 19; ADR-0835).</summary>
    private static NumberFormat ReadUnreadFormat(JsonElement value) =>
        value.ValueKind == JsonValueKind.String && !NumberFormat.TryParse(value.GetString()!, out _, out _)
            ? NumberFormat.Unread(value.GetString()!)
            : throw new SheetDocumentException($"'{value}' is not a number format this version does not read.");

    /// <summary>What a file saved for an Unread Cell of <paramref name="formula"/> (version 19; ADR-0835).</summary>
    private static Entry ReadUnread(string formula, JsonElement element)
    {
        if (element.ValueKind != JsonValueKind.Object) throw Refusal("it is no object");
        UnreadReason? reason = null;
        var entered = UnreadEntered.Cell;
        List<IReadOnlyList<Value?>>? values = null;
        foreach (var property in element.EnumerateObject())
        {
            var value = property.Value;
            switch (property.Name)
            {
                case "reason":
                    reason = Known<UnreadReason>(value) ?? throw Refusal("its reason is not one this version knows");
                    break;
                case "entered":
                    entered = Known<UnreadEntered>(value) ?? throw Refusal("it is entered in no way this version knows");
                    break;
                case "values" when value.ValueKind == JsonValueKind.Array:
                    values = [.. value.EnumerateArray().Select(ReadRow)];
                    break;
                default:
                    throw Refusal($"it has no '{property.Name}'");
            }
        }
        if (reason is not { } why || values is null) throw Refusal("it says no reason or no values");
        if (!formula.StartsWith('=')) throw Refusal($"'{formula}' is no Formula");
        try
        {
            return Entry.FromUnread(formula, new UnreadFormula(why, values, entered));
        }
        catch (ArgumentException e)
        {
            throw new SheetDocumentException(e.Message, e);
        }

        SheetDocumentException Refusal(string what) => new($"'{element}' is not what a file saved for a Formula: {what}.");

        IReadOnlyList<Value?> ReadRow(JsonElement row)
        {
            if (row.ValueKind != JsonValueKind.Array) throw Refusal("its values are not rows");
            var read = new List<Value?>();
            foreach (var cell in row.EnumerateArray())
            {
                if (cell.ValueKind != JsonValueKind.Object) throw Refusal("a value of it is none a cell holds");
                Value? held = null;
                foreach (var property in cell.EnumerateObject())
                {
                    if (held is not null) throw Refusal("a value of it is none a cell holds");
                    held = ReadConstant(property.Name, property.Value);
                }
                read.Add(held);
            }
            return read;
        }

        static T? Known<T>(JsonElement value) where T : struct, Enum
        {
            foreach (var each in Enum.GetValues<T>())
            {
                if (value.ValueKind == JsonValueKind.String && string.Equals(SheetWire.Camel(each), value.GetString(), StringComparison.Ordinal)) return each;
            }
            return null;
        }
    }

    /// <summary>A constant from the one property that says its kind.</summary>
    private static Value ReadConstant(string kind, JsonElement value) => kind switch
    {
        "number" => value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var n) && double.IsFinite(n)
            ? Value.FromNumber(n)
            : throw new SheetDocumentException($"'{value}' is not a number."),
        "text" => value.ValueKind == JsonValueKind.String
            ? Value.FromText(value.GetString()!)
            : throw new SheetDocumentException($"'{value}' is not text."),
        "boolean" => value.ValueKind is JsonValueKind.True or JsonValueKind.False
            ? Value.FromBoolean(value.GetBoolean())
            : throw new SheetDocumentException($"'{value}' is not a boolean."),
        _ => kind == "error" && value.ValueKind == JsonValueKind.String && ErrorValues.TryParseTyped(value.GetString(), out var error)
            ? Value.FromError(error)
            : throw new SheetDocumentException($"'{value}' is not an Error Value a cell can hold."),
    };

    /// <summary>The Workbook's Normal Font, written only where it is not Calibri 11 (version 21; ADR-0875).</summary>
    internal static void WriteNormalFont(Utf8JsonWriter json, NormalFont font)
    {
        if (font == NormalFont.Default) return;
        json.WriteStartObject("normalFont");
        json.WriteString("name", font.Name);
        json.WriteNumber("size", font.Size);
        json.WriteEndObject();
    }

    /// <summary>A document's <c>"normalFont"</c>: a typeface's name and a size, both of them.</summary>
    internal static NormalFont ReadNormalFont(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{value}' is not a Workbook's Normal Font.");
        string? name = null;
        double? size = null;
        foreach (var property in value.EnumerateObject())
        {
            switch (property.Name)
            {
                case "name":
                    name = ReadFontName(property.Value);
                    break;
                case "size":
                    size = ReadFontSize(property.Value);
                    break;
                default:
                    throw new SheetDocumentException($"'{property.Name}' is not part of a Normal Font: its typeface's name and its size.");
            }
        }
        return name is not null && size is { } points
            ? new NormalFont(name, points)
            : throw new SheetDocumentException("A Normal Font records its typeface's name and its size.");
    }

    private static string ReadFontName(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.String) throw new SheetDocumentException($"'{value}' is not a typeface's name.");
        var name = value.GetString()!;
        return FontParts.WhyNotAName(name) is { } why ? throw new SheetDocumentException($"'{name}' is not a typeface's name: {why}") : name;
    }

    private static double ReadFontSize(JsonElement value) =>
        value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var size) && FontParts.IsSize(size)
            ? size
            : throw new SheetDocumentException($"'{value}' is not a Font's size: a number of points from {FontParts.LeastSize} to {FontParts.LargestSize}.");

    private static CellFont ReadFont(JsonElement value, int version)
    {
        if (value.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{value}' is not a Font.");
        var font = CellFont.Default;
        foreach (var property in value.EnumerateObject())
        {
            font = property.Name switch
            {
                "color" => font with { Colour = ReadColour(property.Value) },
                "bold" => font with { Bold = ReadEmphasis(property) },
                "italic" => font with { Italic = ReadEmphasis(property) },
                "underline" => font with { Underline = ReadEmphasis(property) },
                "strikethrough" => font with { Strikethrough = ReadEmphasis(property) },
                "name" when version >= 21 => font with { Name = ReadFontName(property.Value) },
                "size" when version >= 21 => font with { Size = ReadFontSize(property.Value) },
                _ => throw new SheetDocumentException(version >= 21
                    ? $"'{property.Name}' is not part of a Font: its colour, bold, italic, a single underline, strikethrough, its typeface's name and its size."
                    : $"'{property.Name}' is not part of a Font of a version {version} Sheet Document."),
            };
        }
        return font;

        static bool ReadEmphasis(JsonProperty property) =>
            property.Value.ValueKind is JsonValueKind.True or JsonValueKind.False
                ? property.Value.GetBoolean()
                : throw new SheetDocumentException($"'{property.Value}' does not say whether a Font is {property.Name}.");
    }

    private static CellFill ReadFill(JsonElement value)
    {
        if (value.ValueKind == JsonValueKind.String)
        {
            var text = value.GetString();
            if (text == "none") return CellFill.None;
            if (CellColour.FromHex(text) is { } rgb) return CellFill.Solid(rgb);
        }
        throw new SheetDocumentException($"'{value}' is not a Fill a Sheet Document records: a Fill is \"none\" or \"#RRGGBB\", and no other kind of colour is read.");
    }

    private static CellBorders ReadBorders(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{value}' is not a cell's Borders.");
        var borders = CellBorders.None;
        foreach (var property in value.EnumerateObject())
        {
            borders = property.Name switch
            {
                "top" => borders with { Top = ReadSide(property.Name, property.Value) },
                "bottom" => borders with { Bottom = ReadSide(property.Name, property.Value) },
                "left" => borders with { Left = ReadSide(property.Name, property.Value) },
                "right" => borders with { Right = ReadSide(property.Name, property.Value) },
                _ => throw new SheetDocumentException($"'{property.Name}' is not a side of a cell: top, bottom, left or right."),
            };
        }
        return borders;
    }

    // A cell records General from version 3 on, and a cell centred across the ones after it from version 20 (ADR-0874).
    private static HorizontalAlignment ReadAlignment(JsonElement value, int version) =>
        value.ValueKind == JsonValueKind.String ? value.GetString() switch
        {
            "general" when version >= 3 => HorizontalAlignment.General,
            "left" => HorizontalAlignment.Left,
            "center" => HorizontalAlignment.Center,
            "right" => HorizontalAlignment.Right,
            "centerAcross" when version >= 20 => HorizontalAlignment.CenterAcross,
            _ => throw new SheetDocumentException($"'{value}' is not an alignment."),
        } : throw new SheetDocumentException($"'{value}' is not an alignment.");

    private static SheetDocumentTable ReadTable(JsonElement element, int version)
    {
        if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException("A Linked Table is not a JSON object.");
        string? name = null;
        List<string>? columns = null;
        List<string> key = [];
        foreach (var property in element.EnumerateObject())
        {
            var value = property.Value;
            switch (property.Name)
            {
                case "name":
                    name = value.ValueKind == JsonValueKind.String ? value.GetString() : throw new SheetDocumentException($"'{value}' is not a Linked Table's name.");
                    break;
                case "columns":
                    if (value.ValueKind != JsonValueKind.Array) throw new SheetDocumentException("A Linked Table's columns are not an array.");
                    columns = [.. value.EnumerateArray().Select(c => c.ValueKind == JsonValueKind.String ? c.GetString()! : throw new SheetDocumentException($"'{c}' is not a column name."))];
                    break;
                case "key" when version >= 7 && value.ValueKind == JsonValueKind.String:
                    key = [value.GetString()!];
                    break;
                case "key" when version >= 9 && value.ValueKind == JsonValueKind.Array:
                    key = [.. value.EnumerateArray().Select(c => c.ValueKind == JsonValueKind.String ? c.GetString()! : throw new SheetDocumentException($"'{c}' is not a Linked Table's key column."))];
                    if (key.Count < 2) throw new SheetDocumentException($"A key of several columns lists at least two; '{value}' does not.");
                    break;
                case "key" when version >= 7:
                    throw new SheetDocumentException($"'{value}' is not a Linked Table's key column.");
                default:
                    throw new SheetDocumentException($"'{property.Name}' is not part of a version {version} Linked Table's declaration.");
            }
        }
        if (name is null) throw new SheetDocumentException("A Linked Table has no name.");
        if (columns is null) throw new SheetDocumentException($"The Linked Table '{name}' has no columns.");
        if (Sheet.WhyNotALinkedTable(name, columns) is { } why) throw new SheetDocumentException(why);
        if (Sheet.WhyNotAKey(name, columns, key) is { } whyNotKey) throw new SheetDocumentException(whyNotKey);
        return new SheetDocumentTable(name, columns, key.Count == 1 ? key[0] : null) { KeyColumns = key };
    }

    private static SheetDocumentCell ReadCell(JsonElement element, int version)
    {
        if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException("A cell is not a JSON object.");
        CellAddress? address = null;
        Entry? entry = null;
        NumberFormat? format = null;
        HorizontalAlignment? alignment = null;
        CellFont? font = null;
        CellFill? fill = null;
        CellBorders? borders = null;
        bool? locked = null;
        TextPlacement? placement = null;
        foreach (var property in element.EnumerateObject())
        {
            var value = property.Value;
            switch (property.Name)
            {
                case "at":
                    if (value.ValueKind != JsonValueKind.String || !CellAddress.TryParse(value.GetString(), out var at))
                    {
                        throw new SheetDocumentException($"'{value}' is not a cell address.");
                    }
                    address = at;
                    break;
                case "number" or "text" or "boolean" or "error":
                    entry = Single(entry, Entry.FromValue(ReadConstant(property.Name, value)));
                    break;
                case "formula":
                    if (value.ValueKind != JsonValueKind.String) throw new SheetDocumentException($"'{value}' is not a Formula.");
                    if (version >= 19 && element.TryGetProperty("unread", out var unread))
                    {
                        entry = Single(entry, ReadUnread(value.GetString()!, unread));
                        break;
                    }
                    try
                    {
                        entry = Single(entry, Entry.FromFormula(value.GetString()!));
                    }
                    catch (FormulaSyntaxException e)
                    {
                        throw new SheetDocumentException(e.Message, e);
                    }
                    break;
                case "format":
                    format = ReadFormat(value);
                    // Before version 3 a cell's General was no format of its own: no level could show through it.
                    if (version < 3 && format.IsGeneral) format = null;
                    break;
                case "unreadFormat" when version >= 19:
                    format = ReadUnreadFormat(value);
                    break;
                case "unread" when version >= 19 && element.TryGetProperty("formula", out _):
                    break; // Read with its Formula.
                case "align":
                    alignment = ReadAlignment(value, version);
                    break;
                case "font" when version >= 8:
                    font = ReadFont(value, version);
                    break;
                case "fill" when version >= 8:
                    fill = ReadFill(value);
                    break;
                case "borders" when version >= 8:
                    borders = ReadBorders(value);
                    break;
                case "locked" when version >= 10:
                    locked = ReadLocked(value);
                    break;
                case "placement" when version >= 20:
                    placement = ReadPlacement(value);
                    break;
                default:
                    throw new SheetDocumentException($"'{property.Name}' is not part of a version {version} cell.");
            }
        }
        if (address is null) throw new SheetDocumentException("A cell has no address.");
        if (entry is null && format is null && alignment is null && font is null && fill is null && borders is null && locked is null && placement is null) throw new SheetDocumentException($"The cell {address} holds nothing.");
        return new SheetDocumentCell(address.Value, entry, format, alignment, font, fill, borders) { Locked = locked, Placement = placement };
    }

    private static string AlignmentName(HorizontalAlignment alignment) => alignment switch
    {
        HorizontalAlignment.General => "general",
        HorizontalAlignment.Left => "left",
        HorizontalAlignment.Center => "center",
        HorizontalAlignment.CenterAcross => "centerAcross",
        _ => "right",
    };

    private static Entry Single(Entry? existing, Entry entry) =>
        existing is null ? entry : throw new SheetDocumentException("A cell holds more than one Entry.");
}

/// <summary>One cell of a Sheet Document: where it is, its Entry and its own Cell Format. Never its Value (ADR-0048).</summary>
/// <param name="Address">Where the cell is.</param>
/// <param name="Entry">What the user put into it; <see langword="null"/> for a cell that holds only a Cell Format.</param>
/// <param name="NumberFormat">The Number Format the cell records itself; <see langword="null"/> when it takes its row's or column's (ADR-0047).</param>
/// <param name="Alignment">The horizontal alignment the cell records itself; <see langword="null"/> when it takes its row's or column's (ADR-0047).</param>
/// <param name="Font">The Font the cell records itself; <see langword="null"/> when it takes its row's or column's (ADR-0071).</param>
/// <param name="Fill">The Fill the cell records itself; <see langword="null"/> when it takes its row's or column's (ADR-0071).</param>
/// <param name="Borders">The four sides the cell records itself; <see langword="null"/> when it takes its row's or column's (ADR-0071).</param>
public sealed record SheetDocumentCell(CellAddress Address, Entry? Entry, NumberFormat? NumberFormat, HorizontalAlignment? Alignment, CellFont? Font, CellFill? Fill, CellBorders? Borders)
{
    /// <summary>Locked as the cell records it itself; <see langword="null"/> when it takes its row's or column's (ADR-0650).</summary>
    public bool? Locked { get; init; }

    /// <summary>The Text Placement the cell records itself; <see langword="null"/> when it takes its row's or column's (ADR-0873).</summary>
    public TextPlacement? Placement { get; init; }
}

/// <summary>
/// A Cell Format recorded on whole columns or whole rows, as a Sheet Document records it: one
/// entry for a run of adjacent columns (rows) recorded alike, never one per cell (ADR-0047,
/// ADR-0071).
/// </summary>
/// <param name="First">The first column (row) of the run, from 0.</param>
/// <param name="Last">The last column (row) of the run.</param>
/// <param name="NumberFormat">The Number Format recorded on them, or <see langword="null"/>.</param>
/// <param name="Alignment">The horizontal alignment recorded on them, or <see langword="null"/>.</param>
/// <param name="Font">The Font recorded on them, or <see langword="null"/>.</param>
/// <param name="Fill">The Fill recorded on them, or <see langword="null"/>.</param>
/// <param name="Borders">The four sides recorded on them, or <see langword="null"/>.</param>
public sealed record SheetDocumentAxisFormat(int First, int Last, NumberFormat? NumberFormat, HorizontalAlignment? Alignment, CellFont? Font, CellFill? Fill, CellBorders? Borders)
{
    /// <summary>Locked as recorded on them, or <see langword="null"/> (ADR-0650).</summary>
    public bool? Locked { get; init; }

    /// <summary>The Text Placement recorded on them, or <see langword="null"/> (ADR-0873).</summary>
    public TextPlacement? Placement { get; init; }

    /// <summary>The level each row (column) of the run records.</summary>
    internal AxisFormat Level => new(NumberFormat, Alignment, Font, Fill, Borders, Locked, Placement);
}

/// <summary>
/// A width recorded on columns, as a Sheet Document records it: one entry for a run of adjacent
/// columns of one width and one kind (ADR-0046). A column at the default width has none.
/// </summary>
/// <param name="First">The first column of the run, from 0.</param>
/// <param name="Last">The last column of the run.</param>
/// <param name="Width">The width, in characters of the default font (Excel's unit, ADR-0047).</param>
/// <param name="Kind">What recorded it (<see cref="SheetColumnWidth.Kind"/>): the user, or an entry that widened the columns, which a longer entry widens again (ADR-0046, 2026-09-28).</param>
public sealed record SheetDocumentColumnWidth(int First, int Last, double Width, SheetColumnWidthKind Kind = SheetColumnWidthKind.SetByUser)
{
    /// <summary>Whether Excel's file marks the width custom (<see cref="SheetColumnWidth.IsCustom"/>): every recorded width is.</summary>
    public bool IsCustom => true;
}

/// <summary>A Linked Table's declaration as a Sheet Document records it: its name, its column names and its key, never its rows (ADR-0049).</summary>
/// <param name="Name">The name Formulas read it by.</param>
/// <param name="Columns">The column names, in order.</param>
/// <param name="Key">
/// The key column, one of <paramref name="Columns"/>, when the key is one column; <see langword="null"/>
/// for a table declared without one, for every table of a document read from versions 2 to 6
/// (ADR-0049, 2026-09-30), and for a key of several columns, which <see cref="KeyColumns"/> names.
/// </param>
public sealed record SheetDocumentTable(string Name, IReadOnlyList<string> Columns, string? Key = null)
{
    /// <summary>The key's columns: one, several for a key of several columns (version 9; ADR-0058, amended 2026-10-03), or none.</summary>
    public IReadOnlyList<string> KeyColumns { get; init; } = Key is null ? [] : [Key];
}

/// <summary>A Sheet Document that cannot be read: an unknown version, or anything the version does not define (ADR-0048).</summary>
public sealed class SheetDocumentException : FormatException
{
    /// <summary>Creates the refusal.</summary>
    public SheetDocumentException(string message)
        : base(message)
    {
    }

    /// <summary>Creates the refusal, with what caused it.</summary>
    public SheetDocumentException(string message, Exception inner)
        : base(message, inner)
    {
    }

    /// <summary>The version the document declared, when that is why it was refused.</summary>
    public int? DocumentVersion { get; init; }
}
