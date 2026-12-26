using System.Globalization;

namespace ExGrid.Data.Xlsx;

/// <summary>
/// A worksheet's cells read into a Snapshot under a checked Schema (ADR-1002): the cells found, the header matched to the declared
/// columns, and each row's cells read into them as the sheet streams by. A read either yields a Snapshot or is refused whole.
/// </summary>
internal static class WorksheetLoad
{
    /// <summary>The names a refusal lists before it says how many more there are.</summary>
    private const int Listed = 10;

    public static async ValueTask<Snapshot> ReadAsync(SchemaPlan plan, XlsxReader workbook, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var (index, table) = plan.Table is { } name ? FindTable(workbook, name) : (FindSheet(workbook, plan.Sheet), null);
        // A table's totals row that stands among the records of a sheet read by its cells is refused, not summed twice.
        var totals = table is null ? workbook.ReadTables(index).Where(t => t.HasTotals).ToArray() : [];

        var options = workbook.Options;
        var builder = new SnapshotColumnsBuilder(new SnapshotLoadOptions { SliceBudget = options.SliceBudget, Yield = options.Yield }, cancellationToken);
        var records = new SheetRecords(plan, workbook, workbook.Sheets[index].Name, table, totals, builder);
        using (var sheet = workbook.OpenSheet(index))
        {
            while (!records.Ended && await sheet.ReadAsync().ConfigureAwait(false))
            {
                cancellationToken.ThrowIfCancellationRequested();
                foreach (var cell in sheet.Cells)
                {
                    records.Take(cell);
                    if (records.Ended)
                        break;
                }
            }
        }
        records.Finish();
        if (plan.RecordKey is { } key)
            builder.Key(key);
        return await builder.BuildAsync().ConfigureAwait(false);
    }

    private static int FindSheet(XlsxReader workbook, string? name)
    {
        var worksheets = Enumerable.Range(0, workbook.Sheets.Count).Where(i => workbook.Sheets[i].Part is not null).ToArray();
        if (name is not null)
        {
            var found = Array.FindIndex(worksheets, i => workbook.Sheets[i].Name == name);
            return found >= 0 ? worksheets[found]
                : throw new SnapshotException($"The workbook has no worksheet '{name}'; it has {List(worksheets.Select(i => workbook.Sheets[i].Name))}.");
        }
        var shown = Array.FindAll(worksheets, i => workbook.Sheets[i].Visibility == XlsxSheetVisibility.Visible);
        return shown.Length switch
        {
            1 => shown[0],
            0 => throw new SnapshotException("The workbook shows no worksheet; declare the Sheet to read."),
            _ => throw new SnapshotException($"The workbook shows {shown.Length} worksheets, {List(shown.Select(i => workbook.Sheets[i].Name))}; declare the Sheet to read."),
        };
    }

    private static (int Sheet, XlsxTableRead Table) FindTable(XlsxReader workbook, string name)
    {
        var names = new List<string>();
        for (var i = 0; i < workbook.Sheets.Count; i++)
        {
            foreach (var table in workbook.ReadTables(i))
            {
                if (table.Name == name)
                    return (i, table);
                names.Add(table.Name);
            }
        }
        throw new SnapshotException(names.Count == 0
            ? $"The workbook has no table '{name}'; it has none."
            : $"The workbook has no table '{name}'; it has {List(names)}.");
    }

    /// <summary>Names in quotes, as a sentence lists them, a long list cut short.</summary>
    private static string List(IEnumerable<string> names)
    {
        var all = names.Select(n => $"'{n}'").ToArray();
        return all.Length switch
        {
            0 => "none",
            1 => all[0],
            <= Listed => $"{string.Join(", ", all[..^1])} and {all[^1]}",
            _ => $"{string.Join(", ", all[..Listed])} and {(all.Length - Listed).ToString(CultureInfo.InvariantCulture)} more",
        };
    }

    public static string Columns(int count) => count == 1 ? "1 column" : string.Create(CultureInfo.InvariantCulture, $"{count:N0} columns");
}

/// <summary>
/// The rows of one read, taken a cell at a time in the sheet's order: the header row matched, then each row of the records read
/// into the columns once its last cell has come. The records end where the cells declared do, and otherwise at the last row that
/// shows a value; a row that shows none among them is refused, because what stands below one may be another table.
/// </summary>
internal sealed class SheetRecords
{
    private readonly SchemaPlan plan;
    private readonly string sheet;
    private readonly XlsxTableRead? table;
    private readonly XlsxTableRead[] totals;
    private readonly CellSpan span;
    private readonly CellColumn[] columns;
    private readonly int[] fieldOf;

    // The row at hand: its cells by their column, each beside the row it was seen in, so that no row clears the one before.
    private XlsxCell[] cells = new XlsxCell[16];
    private int[] seenIn = new int[16];
    private int row = -1;
    private int lastInRow = -1;
    private bool shows;

    private bool headerPending;
    private int nextRow = -1;
    private int widest;
    private int rows;

    public SheetRecords(SchemaPlan plan, XlsxReader workbook, string sheet, XlsxTableRead? table, XlsxTableRead[] totals, SnapshotColumnsBuilder builder)
    {
        this.plan = plan;
        this.sheet = sheet;
        this.table = table;
        this.totals = totals;
        Array.Fill(seenIn, -1);
        fieldOf = new int[plan.Columns.Length];
        var reading = new CellReading(workbook);
        columns = [.. plan.Columns.Select((c, i) => CellColumn.Of(c, plan.BlankTexts[i], builder, reading))];
        if (table is not null)
        {
            span = new CellSpan(table.FirstRow + (table.HasHeaders ? 1 : 0), table.FirstColumn, table.LastRow - (table.HasTotals ? 1 : 0), table.LastColumn);
            nextRow = span.FirstRow;
            Match([.. table.Columns]);
            Ended = span.LastRow < span.FirstRow;
            return;
        }
        span = plan.Range ?? new CellSpan(0, 0, XlsxCellReference.MaxRows - 1, XlsxCellReference.MaxColumns - 1);
        if (plan.Range is not null)
            nextRow = span.FirstRow;
        headerPending = plan.HasHeader;
        if (!plan.HasHeader)
        {
            for (var c = 0; c < fieldOf.Length; c++)
                fieldOf[c] = plan.Columns[c].Position ?? c;
        }
    }

    /// <summary>Whether the cells declared have all come by.</summary>
    public bool Ended { get; private set; }

    /// <summary>Takes the sheet's next cell.</summary>
    public void Take(in XlsxCell cell)
    {
        if (cell.Row != row)
        {
            EndRow();
            if (cell.Row > span.LastRow)
            {
                Ended = true;
                return;
            }
            row = cell.Row;
        }
        if (cell.Row < span.FirstRow || cell.Column < span.FirstColumn || cell.Column > span.LastColumn)
            return;
        if (Shows(cell))
        {
            shows = true;
            lastInRow = cell.Column - span.FirstColumn;
        }
        var at = cell.Column - span.FirstColumn;
        if (at >= cells.Length)
        {
            var before = seenIn.Length;
            Array.Resize(ref cells, Math.Max(at + 1, before * 2));
            Array.Resize(ref seenIn, cells.Length);
            Array.Fill(seenIn, -1, before, seenIn.Length - before);
        }
        cells[at] = cell;
        seenIn[at] = row;
    }

    /// <summary>Ends the read once the sheet has.</summary>
    public void Finish()
    {
        EndRow();
        if (headerPending)
            throw new SnapshotException(plan.Range is null ? $"The worksheet '{sheet}' is empty." : $"The cells declared of '{sheet}' are empty.");
        // A position past every value there is reads as a column of Blanks, which no one declared.
        if (table is not null || widest == 0)
            return;
        for (var c = 0; c < fieldOf.Length; c++)
        {
            if (fieldOf[c] >= widest)
                throw new SnapshotException(null, plan.Columns[c].Name, $"it is declared at position {fieldOf[c]}, but the cells read have {WorksheetLoad.Columns(widest)}.");
        }
    }

    /// <summary>Whether the cell shows a value: a Formula that gives an empty text shows none, and one with no saved Value may.</summary>
    private static bool Shows(in XlsxCell cell)
        => CellColumn.TextOf(cell) is { } text ? text.Length > 0 : cell.Value is not null || cell.Formula is not null;

    private void EndRow()
    {
        if (!shows)
            return;
        shows = false;
        widest = Math.Max(widest, lastInRow + 1);
        if (headerPending)
        {
            if (nextRow >= 0 && row != nextRow)
                throw new SnapshotException($"The header row, row {Number(nextRow)} of '{sheet}', is empty.");
            Match(Header());
            headerPending = false;
            nextRow = row + 1;
            return;
        }
        if (nextRow >= 0 && row != nextRow)
            throw new SnapshotException($"Row {Number(nextRow)} of '{sheet}' is empty and row {Number(row)} below it is not, so where the records end cannot be told; delete the empty rows, or declare a Range that ends above them.");
        nextRow = row + 1;
        if (Array.Find(totals, t => t.LastRow == row && Array.Exists(fieldOf, f => f + span.FirstColumn >= t.FirstColumn && f + span.FirstColumn <= t.LastColumn)) is { } summed)
            throw new SnapshotException($"Row {Number(row)} of '{sheet}' is the totals row of the table '{summed.Name}', which is no record; read the Table by its name, or declare a Range that ends above the row.");

        for (var c = 0; c < columns.Length; c++)
        {
            var at = fieldOf[c];
            if (at >= cells.Length || seenIn[at] != row)
                columns[c].AppendBlank();
            else if (columns[c].Append(cells[at]) is { } reason)
                throw new SnapshotException(rows + 1L, plan.Columns[c].Name, $"{reason} (cell {cells[at].Reference} of '{sheet}').");
        }
        rows++;
    }

    /// <summary>The header row's texts, each at its place: a text or a boolean as written, a number by its digits, and null for a cell
    /// that holds nothing a header can be matched by.</summary>
    private string?[] Header()
    {
        var header = new string?[lastInRow + 1];
        for (var at = 0; at < header.Length; at++)
        {
            if (seenIn[at] != row)
                continue;
            var cell = cells[at];
            header[at] = CellColumn.TextOf(cell) is { } text ? (text.Length == 0 ? null : text)
                : cell is { Type: XlsxCellType.Number, Value: { } written } && double.TryParse(written, NumberStyles.Float, CultureInfo.InvariantCulture, out var number)
                    ? CellReading.NumberText(written, number)
                : null;
        }
        return header;
    }

    /// <summary>Matches the declared columns to the header: by position where one is declared, and by the exact header otherwise.</summary>
    private void Match(string?[] header)
    {
        var where = table is null ? $"(row {Number(row)} of '{sheet}')" : $"(the table '{table.Name}')";
        var missing = new List<XlsxSchemaColumn>();
        for (var c = 0; c < fieldOf.Length; c++)
        {
            var column = plan.Columns[c];
            if (column.Position is { } at)
            {
                if (table is not null && at >= header.Length)
                    throw new SnapshotException(null, column.Name, $"it is declared at position {at}, but the table '{table.Name}' has {WorksheetLoad.Columns(header.Length)}.");
                fieldOf[c] = at;
                continue;
            }
            var wanted = column.MatchedHeader;
            var found = Array.IndexOf(header, wanted);
            if (found < 0)
            {
                missing.Add(column);
                continue;
            }
            var times = header.Count(h => h == wanted);
            if (times > 1)
            {
                throw new SnapshotException(null, column.Name,
                    $"the header holds '{wanted}' {(times == 2 ? "twice" : $"{times} times")}, so which column it is cannot be told; declare its Position {where}.");
            }
            fieldOf[c] = found;
        }
        if (missing.Count > 0)
            throw Missing(missing, header, where);
    }

    private static SnapshotException Missing(List<XlsxSchemaColumn> missing, string?[] header, string where)
    {
        var column = missing[0];
        var wanted = column.MatchedHeader;
        var reason = wanted == column.Name ? "it is missing from the header" : $"its header, '{wanted}', is missing from the header row";
        if (missing.Count > 1)
        {
            var others = missing.Skip(1).Select(c => $"'{c.Name}'").ToList();
            reason += others.Count == 1 ? $", and so is {others[0]}" : $", and so are {string.Join(", ", others.SkipLast(1))} and {others[^1]}";
        }
        var near = Array.Find(header, h => h is not null && string.Equals(h.Trim(), wanted.Trim(), StringComparison.OrdinalIgnoreCase));
        if (near is not null)
            reason += $"; the header has '{near}'";
        return new SnapshotException(null, column.Name, $"{reason} {where}.");
    }

    /// <summary>A row's number as Excel shows it beside the row.</summary>
    private static string Number(int row) => (row + 1).ToString(CultureInfo.InvariantCulture);
}
