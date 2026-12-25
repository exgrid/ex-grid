namespace ExSheet.Engine.Formulas;

/// <summary>A Sheet Table as the Workbook holds it. Never changed in place.</summary>
/// <param name="Id">What tells it from another whatever it is named, through every change of it.</param>
/// <param name="Sheet">The Sheet it is on.</param>
/// <param name="Table">What it holds.</param>
internal sealed record HeldTable(object Id, Sheet Sheet, SheetTable Table)
{
    public string Name => Table.Name;

    public CellRange Range => Table.Range;

    public IReadOnlyList<string> Columns => Table.Columns;

    /// <summary>Whether it is on <paramref name="sheet"/> and holds <paramref name="address"/>.</summary>
    public bool Holds(Sheet? sheet, CellAddress? address) => sheet == Sheet && address is { } at && Range.Contains(at);

    public bool IsNamed(string name) => string.Equals(Name, name, StringComparison.OrdinalIgnoreCase);
}

/// <summary>What a Workbook defines for its Formulas to read by name. Never changed in place.</summary>
/// <param name="Names">The Defined Names, in Excel's order: by name, without regard to case.</param>
/// <param name="Tables">The Sheet Tables, in the order they were defined.</param>
internal sealed record HeldNames(IReadOnlyList<NameOf<Sheet>> Names, IReadOnlyList<HeldTable> Tables)
{
    public static HeldNames None { get; } = new([], []);
}

/// <summary>How a table follows its Sheet, and the cells a structured reference reads of it (CONTEXT.md, Sheet Table; ADR-0833).</summary>
internal static class SheetTables
{
    /// <summary><see cref="SheetTable.WhyNotAName"/>.</summary>
    public static string? WhyNotAName(string name)
    {
        if (name.Contains('?', StringComparison.Ordinal)) return $"'{name}' cannot be a table's name: it holds a ?.";
        var why = DefinedNames.WhyNotAName(name)?.Replace("Defined Name", "table's name", StringComparison.Ordinal);
        return why;
    }

    /// <summary><see cref="SheetTable.WhyNotATable"/>.</summary>
    public static string? WhyNotATable(CellRange range, IReadOnlyList<string> columns, bool hasHeaders, bool hasTotals)
    {
        if (range.IsWholeColumns || range.IsWholeRows) return $"A table is a rectangle of cells, and {range} is whole rows or columns.";
        if (range.RowCount < 1 + (hasHeaders ? 1 : 0) + (hasTotals ? 1 : 0)) return $"A table has a row of data beside its header and its totals, and {range} has none.";
        if (columns.Count != range.ColumnCount) return $"A table over {range} has {range.ColumnCount} columns, not {columns.Count}.";
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var column in columns)
        {
            if (string.IsNullOrEmpty(column)) return "A table's column has a name.";
            if (!seen.Add(column)) return $"A table cannot have two columns named '{column}'.";
        }
        return null;
    }

    /// <summary>The first and the last row of the table's data.</summary>
    public static (int First, int Last) DataRows(SheetTable table) =>
        (table.Range.First.Row + (table.HasHeaders ? 1 : 0), table.Range.Last.Row - (table.HasTotals ? 1 : 0));

    /// <summary>The cells an AutoFilter over the table filters: all but its totals row.</summary>
    public static CellRange FilterRange(SheetTable table) =>
        new(table.Range.First, new CellAddress(table.Range.Last.Row - (table.HasTotals ? 1 : 0), table.Range.Last.Column));

    /// <summary>Whether two ranges share a cell.</summary>
    public static bool Overlap(CellRange a, CellRange b) =>
        a.First.Row <= b.Last.Row && b.First.Row <= a.Last.Row && a.First.Column <= b.Last.Column && b.First.Column <= a.Last.Column;

    /// <summary>
    /// The columns' names as the header's <paramref name="texts"/> leave them, as Excel names them: a text kept, one another
    /// column has without regard to case with the first number from 2 that tells it apart, and a blank <c>Column</c> with
    /// the first number free. A column whose text is the one it has in <paramref name="held"/> keeps it before any that changes.
    /// </summary>
    public static List<string> NamedByHeader(IReadOnlyList<string?> texts, IReadOnlyList<string> held)
    {
        var taken = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var kept = texts.Select((text, i) => !string.IsNullOrEmpty(text) && i < held.Count && string.Equals(text, held[i], StringComparison.Ordinal) && taken.Add(text)).ToList();
        return [.. texts.Select((text, i) =>
        {
            if (kept[i]) return text!;
            var name = string.IsNullOrEmpty(text) ? Free("Column", 1) : taken.Contains(text) ? Free(text, 2) : text;
            taken.Add(name);
            return name;
        })];

        string Free(string stem, int from)
        {
            for (var n = from; ; n++)
            {
                var name = stem + n.ToString(System.Globalization.CultureInfo.InvariantCulture);
                if (!taken.Contains(name)) return name;
            }
        }
    }

    /// <summary>Why <paramref name="edit"/> cannot be done to the table's Sheet: it would leave the table without its header or a row of data.</summary>
    public static string? WhyNotRestructured(HeldTable table, StructuralEdit edit)
    {
        if (edit.IsInsert || edit.Axis != SheetAxis.Rows) return null;
        var end = edit.Start + edit.Count - 1;
        var (first, last) = (table.Range.First.Row, table.Range.Last.Row);
        if (edit.Start <= first && end >= last) return null;
        if (table.Table.HasHeaders && edit.Start <= first && end >= first) return $"The table '{table.Name}' keeps its header row: delete the whole table, or make it a range first.";
        var (from, to) = DataRows(table.Table);
        return edit.Start <= from && end >= to ? $"The table '{table.Name}' keeps a row of data: delete the whole table, or make it a range first." : null;
    }

    /// <summary>The table as rows or columns inserted or deleted on its Sheet leave it, an inserted column unnamed; <see langword="null"/> where it is deleted whole.</summary>
    public static HeldTable? Restructured(HeldTable table, StructuralEdit edit)
    {
        var (first, last) = (table.Range.First, table.Range.Last);
        if (edit.Map(Absolute(table.Range, null), table.Sheet) is not { } moved) return null;
        var range = new CellRange(new CellAddress(moved.Row1, moved.Column1), new CellAddress(moved.Row2, moved.Column2));
        if (edit.Axis == SheetAxis.Rows)
        {
            var totalsGone = !edit.IsInsert && table.Table.HasTotals && edit.Move(last) is null;
            return range == table.Range && !totalsGone ? table : table with { Table = table.Table with { Range = range, HasTotals = table.Table.HasTotals && !totalsGone } };
        }
        var columns = table.Columns.ToList();
        if (edit.IsInsert)
        {
            if (edit.Start > first.Column && edit.Start <= last.Column) columns.InsertRange(edit.Start - first.Column, Enumerable.Repeat("", edit.Count));
        }
        else
        {
            columns = [.. columns.Where((_, i) => edit.Move(new CellAddress(first.Row, first.Column + i)) is not null)];
        }
        return range == table.Range && columns.Count == table.Columns.Count ? table : table with { Table = table.Table with { Range = range, Columns = [.. columns.Take(range.ColumnCount)] } };
    }

    /// <summary>Where a table's column named <paramref name="name"/> stands among its columns, without regard to case; -1 for none.</summary>
    public static int ColumnIndexOf(HeldTable table, string name)
    {
        for (var i = 0; i < table.Columns.Count; i++)
        {
            if (string.Equals(table.Columns[i], name, StringComparison.OrdinalIgnoreCase)) return i;
        }
        return -1;
    }

    /// <summary>What a structured reference reads of a table: <paramref name="Range"/>, else the Error Value, else, both <see langword="null"/>, a refusal.</summary>
    internal readonly record struct Cells(CellRange? Range, ErrorValue? Error)
    {
        public bool IsRefused => Range is null && Error is null;
    }

    /// <summary>
    /// The cells <paramref name="reference"/> reads of <paramref name="table"/> for a Formula on <paramref name="sheet"/> in
    /// <paramref name="row"/> (0-based), as an Excel Table answers it. Refused where Excel's answer is not known: the row of
    /// a Formula on another Sheet.
    /// </summary>
    public static Cells CellsOf(HeldTable table, StructuredReference reference, Sheet? sheet, int? row)
    {
        var range = table.Range;
        var (left, right) = (range.First.Column, range.Last.Column);
        if (reference.Column is { } column)
        {
            var a = ColumnIndexOf(table, column);
            var b = reference.LastColumn is { } to ? ColumnIndexOf(table, to) : a;
            if (a < 0 || b < 0) return new Cells(null, ErrorValue.Ref);
            (left, right) = (range.First.Column + Math.Min(a, b), range.First.Column + Math.Max(a, b));
        }
        var (hasHeaders, hasTotals) = (table.Table.HasHeaders, table.Table.HasTotals);
        var (first, last) = DataRows(table.Table);
        return reference.Rows switch
        {
            null or TableRows.Data => Rows(first, last),
            TableRows.All => Rows(range.First.Row, range.Last.Row),
            TableRows.Headers => hasHeaders ? Rows(range.First.Row, range.First.Row) : new Cells(null, ErrorValue.Ref),
            TableRows.Totals => hasTotals ? Rows(range.Last.Row, range.Last.Row) : new Cells(null, ErrorValue.Ref),
            TableRows.HeadersAndData => hasHeaders ? Rows(range.First.Row, last) : new Cells(null, ErrorValue.Ref),
            TableRows.DataAndTotals => hasTotals ? Rows(first, range.Last.Row) : new Cells(null, ErrorValue.Ref),
            _ => sheet != table.Sheet || row is not { } at ? new Cells(null, null)
                : at < first || at > last ? new Cells(null, ErrorValue.Value) : Rows(at, at),
        };

        Cells Rows(int top, int bottom) => new(new CellRange(new CellAddress(top, left), new CellAddress(bottom, right)), null);
    }

    /// <summary>What the engine computes in the place of <paramref name="reference"/>: the cells it reads, as a Reference that names its Sheet.</summary>
    public static Node NodeOf(HeldTable table, StructuredReference reference, Sheet? sheet, int? row)
    {
        var cells = CellsOf(table, reference, sheet, row);
        if (cells.IsRefused) return ErrorNode.Refusal;
        return cells.Range is { } range ? new ReferenceNode(Absolute(range, table.Sheet.Name)) : new ErrorNode(cells.Error!.Value);
    }

    /// <summary>A range as an absolute Reference on the Sheet named <paramref name="sheetName"/>.</summary>
    public static Reference Absolute(CellRange range, string? sheetName) =>
        range.First == range.Last
            ? new Reference(sheetName, ReferenceShape.Cell, range.First.Row, range.First.Column, range.First.Row, range.First.Column, true, true, true, true)
            : Reference.Rectangle(sheetName, range.First.Row, range.First.Column, range.Last.Row, range.Last.Column, true, true, true, true);
}
