using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>One of the file's Excel Tables, judged.</summary>
/// <param name="File">The table as the file holds it.</param>
/// <param name="Sheet">The index of the sheet it is on.</param>
/// <param name="Table">The Sheet Table it is carried as.</param>
internal sealed record FileTable(XlsxTableRead File, int Sheet, SheetTable Table)
{
    /// <summary>Why it is not carried, as a clause that follows its name; null while it is.</summary>
    public string? WhyNot { get; set; }
}

/// <summary>An Excel Table a Formula reads that is not carried, and why, as a clause.</summary>
internal sealed record TableLeftOut(string Name, string WhyNot);

/// <summary>Where a Formula stands, as a refusal names it.</summary>
internal sealed record FormulaPlace(string? Sheet, string? Cell, string? Held);

/// <summary>
/// A workbook's Excel Tables (ADR-0330 §4, ADR-0833): each carried as a Sheet Table, or left out with the reason, which a
/// Formula that reads it is refused with.
/// </summary>
internal sealed class FileTables
{
    private readonly List<FileTable> all = [];

    /// <summary>The tables a Formula read, with the place of the first that did.</summary>
    private readonly List<(FileTable Table, FormulaPlace Place)> read = [];

    /// <summary>Reads and judges the tables of every worksheet at <paramref name="sheets"/>.</summary>
    public FileTables(XlsxReader reader, IEnumerable<int> sheets)
    {
        foreach (var sheet in sheets)
        {
            foreach (var file in reader.ReadTables(sheet))
            {
                var range = new CellRange(new CellAddress(file.FirstRow, file.FirstColumn), new CellAddress(file.LastRow, file.LastColumn));
                var table = new SheetTable(file.Name, range, file.Columns)
                {
                    HasHeaders = file.HasHeaders, HasTotals = file.HasTotals,
                    Style = file.Style is { } s ? new SheetTableStyle(s.Name) { FirstColumn = s.FirstColumn, LastColumn = s.LastColumn, RowStripes = s.RowStripes, ColumnStripes = s.ColumnStripes } : null,
                };
                all.Add(new FileTable(file, sheet, table) { WhyNot = WhyNotCarried(table, sheet, [.. all.Where(t => t.WhyNot is null)], reader.DefinedNames) });
            }
        }
    }

    /// <summary>The table named <paramref name="name"/>; one left out only where none carried is.</summary>
    public FileTable? Find(string name) => First(all.Where(t => string.Equals(t.Table.Name, name, StringComparison.OrdinalIgnoreCase)));

    /// <summary>The table that holds the cell; one left out only where none carried does.</summary>
    public FileTable? At(int sheet, CellAddress cell) => First(all.Where(t => t.Sheet == sheet && t.Table.Range.Contains(cell)));

    /// <summary>The tables on the sheet at <paramref name="sheet"/>, in the file's order.</summary>
    public IReadOnlyList<FileTable> On(int sheet) => [.. all.Where(t => t.Sheet == sheet)];

    /// <summary>
    /// The first table a Formula, or a name, reads that is not carried, or null; every other it reads is recorded as read at
    /// <paramref name="place"/>.
    /// </summary>
    public TableLeftOut? RefusedIn(Entry entry, FormulaPlace place)
    {
        var named = entry.TableReferences.Select(r => r.Table).Where(name => name.Length > 0).ToList();
        foreach (var name in named.Concat(entry.UnboundNames))
        {
            if (Find(name) is not { } table)
            {
                if (named.Contains(name)) return new TableLeftOut(name, "the file holds no such Table");
                continue;
            }
            if (table.WhyNot is { } whyNot) return new TableLeftOut(table.Table.Name, whyNot);
            if (!read.Any(r => ReferenceEquals(r.Table, table))) read.Add((table, place));
        }
        return null;
    }

    /// <summary>Leaves out the tables of the sheet at <paramref name="sheet"/> whose header cells do not hold their columns' names, which its cells say.</summary>
    public void JudgeHeaders(int sheet, IReadOnlyList<SheetDocumentCell> cells)
    {
        var open = all.Where(t => t.Sheet == sheet && t is { WhyNot: null, Table.HasHeaders: true }).ToList();
        if (open.Count == 0) return;
        var rows = open.Select(t => t.Table.Range.First.Row).ToHashSet();
        var texts = new Dictionary<CellAddress, string>();
        foreach (var cell in cells)
        {
            if (rows.Contains(cell.Address.Row) && cell.Entry?.Constant is { Kind: ValueKind.Text } text) texts[cell.Address] = text.Text;
        }
        foreach (var judged in open)
        {
            var first = judged.Table.Range.First;
            for (var i = 0; i < judged.Table.Columns.Count; i++)
            {
                var at = new CellAddress(first.Row, first.Column + i);
                if (texts.GetValueOrDefault(at) == judged.Table.Columns[i]) continue;
                judged.WhyNot = $"its header cell {at} does not hold the name of its column '{judged.Table.Columns[i]}'";
                break;
            }
        }
    }

    /// <summary>The first table left out that a Formula had been read as reading, and where; null for none.</summary>
    public (TableLeftOut Table, FormulaPlace Place)? ReadAndLeftOut
    {
        get
        {
            foreach (var (table, place) in read)
            {
                if (table.WhyNot is { } whyNot) return (new TableLeftOut(table.Table.Name, whyNot), place);
            }
            return null;
        }
    }

    /// <summary>
    /// The AutoFilter a Sheet opens with: the worksheet's own, or, as a Sheet has one, that of its first table that filters, or
    /// of its first table that shows its buttons. <paramref name="others"/> are the tables whose own is not carried.
    /// </summary>
    public static XlsxAutoFilterRead? ChosenFilter(XlsxAutoFilterRead? own, IEnumerable<FileTable> tables, out IReadOnlyList<FileTable> others)
    {
        var filtering = tables.Where(t => t.File.AutoFilter is not null).ToList();
        others = filtering;
        if (own is not null) return own;
        var chosen = filtering.FirstOrDefault(t => t.File.AutoFilter is { Filter.Columns.Count: > 0 } or { NotRead.Count: > 0 }) ?? filtering.FirstOrDefault();
        others = [.. filtering.Where(t => !ReferenceEquals(t, chosen))];
        return chosen?.File.AutoFilter;
    }

    /// <summary>Whether a Sheet's AutoFilter is the one over <paramref name="table"/>'s header and its rows of data, never its totals row, which a file keeps in the table.</summary>
    public static bool IsFilterOf(SheetAutoFilter filter, SheetTable table) =>
        table.HasHeaders && filter.Range == new CellRange(table.Range.First, new CellAddress(table.Range.Last.Row - (table.HasTotals ? 1 : 0), table.Range.Last.Column));

    /// <summary>Whether two ranges share a cell.</summary>
    public static bool ShareCells(CellRange a, CellRange b) =>
        a.First.Row <= b.Last.Row && b.First.Row <= a.Last.Row && a.First.Column <= b.Last.Column && b.First.Column <= a.Last.Column;

    private static FileTable? First(IEnumerable<FileTable> found)
    {
        var tables = found.ToList();
        return tables.Find(t => t.WhyNot is null) ?? tables.FirstOrDefault();
    }

    private static string? WhyNotCarried(SheetTable table, int sheet, List<FileTable> carried, IReadOnlyList<XlsxDefinedName> names)
    {
        if (SheetTable.WhyNotAName(table.Name) is not null) return "its name is not one ExSheet gives a table";
        if (names.Any(n => string.Equals(n.Name, table.Name, StringComparison.OrdinalIgnoreCase))) return "a defined name of the workbook has its name";
        if (carried.Exists(t => string.Equals(t.Table.Name, table.Name, StringComparison.OrdinalIgnoreCase))) return "another table has its name";
        if (SheetTable.WhyNotATable(table.Range, table.Columns, table.HasHeaders, table.HasTotals) is not null) return "its columns and rows are not ones a table has";
        return carried.Find(t => t.Sheet == sheet && ShareCells(t.Table.Range, table.Range)) is { } other ? $"it shares cells with the table '{other.Table.Name}'" : null;
    }
}
