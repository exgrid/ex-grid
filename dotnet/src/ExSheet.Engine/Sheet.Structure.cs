using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

public sealed partial class Sheet
{
    /// <summary>
    /// Inserts <paramref name="count"/> rows at <paramref name="row"/>; what was there and below
    /// moves down, and every Reference is rewritten to keep naming the same cells (ADR-0046/0047).
    /// The new rows hold no Entries; each of their cells takes the Number Format, Alignment, Font
    /// and Fill of the cell above it, and each row those recorded on the row above, as Excel's
    /// default does (ADR-0046, ADR-0047, ADR-0071). They take none of its Borders, and every cell
    /// moves with its own four sides, so the first new row's top shows the line the row above
    /// records on its bottom, and a line on the top of the row that moved down moves with it (the
    /// twelfth Windows run, cases 10 to 12). Rows inserted at the top take nothing. A Cell Format
    /// recorded on a row moves with it, and one pushed off the bottom edge is dropped; so does a height
    /// set by hand on one, and the new rows take that of the row above them (ADR-0873). A Reference
    /// whose cells are pushed off the bottom edge is cut at it, or becomes <c>#REF!</c> when none of
    /// its cells remain, as in Excel.
    /// </summary>
    /// <exception cref="SheetRefusedException">
    /// A cell holding an Entry would be pushed off the Sheet's bottom edge. Nothing changes.
    /// </exception>
    internal SheetChange InsertRows(int row, int count = 1) => Restructure(new StructuralEdit(SheetAxis.Rows, row, count, true)).Change;

    /// <summary>
    /// Deletes <paramref name="count"/> rows from <paramref name="row"/>; what was below moves up. Every
    /// Reference is rewritten to keep naming the same cells, and one whose cells are all deleted
    /// becomes <c>#REF!</c> in the stored Formula, as in Excel (ADR-0047). Every cell moves with its
    /// own four sides, so where the two rows brought together both record a line on the edge they now
    /// share, the upper row's is shown (the twelfth Windows run, cases 6 and 9).
    /// </summary>
    internal SheetChange DeleteRows(int row, int count = 1) => Restructure(new StructuralEdit(SheetAxis.Rows, row, count, false)).Change;

    /// <summary>
    /// Inserts columns, as <see cref="InsertRows"/> does rows: each new cell takes the Number Format,
    /// Alignment, Font and Fill of the cell to its left, and each column those and the width recorded
    /// on the column to its left, as a width the user set whichever its kind, as Excel's file holds it
    /// (ADR-0046, ADR-0047, ADR-0071; the seventeenth Windows run, b10). They
    /// take none of its Borders, and every cell moves with its own four sides, so the first new
    /// column's left shows the line the column to its left records on its right (the twelfth Windows
    /// run, case 13). Columns inserted at <c>A</c> take nothing. A width set on a column moves with
    /// it, and one pushed off the right edge is dropped.
    /// </summary>
    /// <exception cref="SheetRefusedException">A cell holding an Entry would be pushed off the Sheet's right edge. Nothing changes.</exception>
    internal SheetChange InsertColumns(int column, int count = 1) => Restructure(new StructuralEdit(SheetAxis.Columns, column, count, true)).Change;

    /// <summary>
    /// Deletes columns, as <see cref="DeleteRows"/> does rows: the widths set on them go, and those to
    /// their right move left with their columns (ADR-0046). Where the two columns brought together
    /// both record a line on the edge they now share, the left column's is shown (the twelfth Windows
    /// run, case 7).
    /// </summary>
    internal SheetChange DeleteColumns(int column, int count = 1) => Restructure(new StructuralEdit(SheetAxis.Columns, column, count, false)).Change;

    /// <summary>What a structural edit did, and what undoing it needs besides the inverse edit.</summary>
    internal sealed record StructuralOutcome(
        SheetChange Change,
        IReadOnlyList<(CellAddress Address, CellState State)> Dropped,
        IReadOnlyList<(CellAddress Address, Entry Entry)> Rewritten,
        Dictionary<int, AxisFormat> RowsBefore,
        Dictionary<int, AxisFormat> ColumnsBefore,
        Dictionary<int, SheetColumnWidth> WidthsBefore,
        SheetRowHeights HeightsBefore,
        MergedCells MergedBefore,
        IReadOnlyList<(Sheet Sheet, CellAddress Address, Entry Entry)> RewrittenElsewhere,
        (int Rows, int Columns) FrozenBefore,
        (int Rows, int Columns) FrozenAfter,
        HiddenPositions HiddenBefore,
        HiddenPositions HiddenAfter,
        OutlineLevels OutlineBefore,
        AutoFilterState AutoFilterBefore,
        AutoFilterState AutoFilterAfter,
        IReadOnlyList<(Sheet Sheet, SheetRules Rules)> RulesBefore,
        HeldNames NamesBefore);

    /// <summary>Whether <paramref name="edit"/> would be refused, and why; nothing changes either way.</summary>
    internal SheetRefusal? CheckStructural(StructuralEdit edit)
    {
        edit.Validate();
        foreach (var table in Workbook.Held.Tables)
        {
            if (table.Sheet == this && SheetTables.WhyNotRestructured(table, edit) is { } why) return new SheetRefusal(SheetRefusalReason.TableKeepsRows, why);
        }
        if (!edit.IsInsert) return null;
        foreach (var cell in _cells.Values)
        {
            // Only an Entry stops an insertion, as in Excel: a Cell Format pushed off is dropped, and a
            // Reference pushed off is cut at the edge or made #REF! (StructuralEdit.Map).
            if (cell.Entry is not null && edit.Move(cell.Address) is null)
            {
                return new SheetRefusal(SheetRefusalReason.EntriesWouldLeaveSheet,
                    $"{Capitalise(edit.Describe())} would push {cell.Address}, which holds an Entry, off the Sheet.");
            }
        }
        // Nor is what somebody wrote about a cell dropped without a word (ADR-0776 section 2).
        foreach (var cell in _annotations.List)
        {
            if (edit.Move(cell.Address) is null)
            {
                return new SheetRefusal(SheetRefusalReason.EntriesWouldLeaveSheet,
                    $"{Capitalise(edit.Describe())} would push {cell.Address}, which has a note or a comment, off the Sheet.");
            }
        }
        return null;
    }

    /// <summary>
    /// Gives each cell of the inserted rows (columns) the Cell Format of the cell above (to the left
    /// of) the insertion, every part of it but its Borders — never its Entry (ADR-0046, ADR-0071;
    /// the twelfth Windows run, cases 11 to 13).
    /// </summary>
    private void FormatInserted(StructuralEdit edit, List<Cell> moved)
    {
        var rows = edit.Axis == SheetAxis.Rows;
        foreach (var source in moved)
        {
            if ((rows ? source.Address.Row : source.Address.Column) != edit.Start - 1) continue;
            for (var i = 0; i < edit.Count; i++)
            {
                var at = rows ? new CellAddress(edit.Start + i, source.Address.Column) : new CellAddress(source.Address.Row, edit.Start + i);
                var cell = new Cell(at);
                cell.TakeFormatOf(source);
                cell.Borders = null;
                if (cell.IsFormatted) _cells[at] = cell;
            }
        }
    }

    private static string Capitalise(string text) => char.ToUpperInvariant(text[0]) + text[1..];

    /// <param name="edit">The insertion or deletion.</param>
    /// <param name="formatInserted">
    /// Whether inserted rows or columns take the Cell Format of the one before them (ADR-0046). An
    /// undo's inverse insertion does not: it puts back what was deleted, exactly.
    /// </param>
    internal StructuralOutcome Restructure(StructuralEdit edit, bool formatInserted = true)
    {
        if (CheckStructural(edit) is { } refusal) throw new SheetRefusedException(refusal);
        CountChange();

        var before = Snapshot();
        var shownBefore = ShownSnapshot();
        var rowsBefore = new Dictionary<int, AxisFormat>(_rowFormats);
        var columnsBefore = new Dictionary<int, AxisFormat>(_columnFormats);
        var widthsBefore = ColumnWidthsNow();
        var heightsBefore = RowHeights;
        var mergedBefore = MergedCells;
        var frozenBefore = (FrozenRows, FrozenColumns);
        var hiddenBefore = edit.Axis == Formulas.SheetAxis.Rows ? HiddenRows : HiddenColumns;
        var outlineBefore = edit.Axis == Formulas.SheetAxis.Rows ? RowOutline : ColumnOutline;
        var autoFilterBefore = CurrentAutoFilterState;
        var rulesBefore = RestructureRules(edit);
        var dropped = new List<(CellAddress, CellState)>();
        var rewritten = new List<(CellAddress, Entry)>();
        var moved = new List<Cell>();
        var dirty = new HashSet<CellAddress>();
        foreach (var cell in _cells.Values)
        {
            // A spilled Value is its Anchor's to lay out again from wherever the Anchor moves (ADR-0125).
            if (cell.Entry is null && cell.SpilledFrom is not null && !cell.IsFormatted) continue;
            if (edit.Move(cell.Address) is not { } to)
            {
                dropped.Add((cell.Address, before[cell.Address]));
                continue;
            }
            var entry = cell.Entry;
            // ROW() and COLUMN() read their own cell's place, which a move changes without a word of the Formula's.
            if (entry?.Parsed is { } own && to != cell.Address && ReadsOwnPlace(Computed(cell.Address, own))) dirty.Add(to);
            // What a Defined Name stands for may have moved underneath it (ADR-0832).
            if (_nameReaders.Contains(cell.Address)) dirty.Add(to);
            if (entry?.Parsed is { } parsed)
            {
                var mapped = ReferenceRewriter.Rewrite(entry, r => edit.Map(r, this));
                if (!ReferenceEquals(mapped, entry))
                {
                    rewritten.Add((cell.Address, entry));
                    dirty.Add(to);
                }
                else if (parsed.References.Any(r => edit.Reaches(r, this) || Workbook.Spans(r, this)))
                {
                    // A:A kept its text, but what it covers moved underneath it; so did what a 3D Reference
                    // spanning this Sheet reads here, which Excel never rewrites (ADR-0331 §7).
                    dirty.Add(to);
                }
                entry = mapped;
            }
            var movedCell = new Cell(to) { Entry = entry, Value = entry is null ? null : cell.Value, ReadsUnread = cell.ReadsUnread };
            if (cell.Array is not null) dirty.Add(to);
            movedCell.TakeFormatOf(cell);
            moved.Add(movedCell);
        }

        var namesBefore = Workbook.Held;
        var elsewhere = RewriteElsewhere(edit);
        var names = Workbook.MapNames(r => r.SheetName is { } qualifier && IsThisSheet(qualifier) ? edit.Map(r, this) : r);
        Workbook.HoldNames(names.Tables.Any(t => t.Sheet == this)
            ? names with { Tables = [.. names.Tables.Select(t => t.Sheet == this ? SheetTables.Restructured(t, edit) : t).OfType<HeldTable>()] } : names);
        var elsewhereBefore = elsewhere.Rewritten.Select(r => r.Sheet).Distinct().ToDictionary(o => o, o => o.Snapshot());

        _cells.Clear();
        foreach (var cell in moved) _cells[cell.Address] = cell;
        if (edit.IsInsert && formatInserted && edit.Start > 0) FormatInserted(edit, moved);
        ShiftAxisFormats(edit, formatInserted);
        ShiftColumnWidths(edit, formatInserted);
        var resized = PutRowHeights(HeightsAfter(edit, formatInserted));
        MergedCells = MergedAfter(edit);
        var frozenAfter = FrozenAfter(edit);
        (FrozenRows, FrozenColumns) = frozenAfter;
        var hiddenAfter = HiddenAfter(edit);
        SetHidden(edit.Axis, hiddenAfter);
        SetOutline(edit.Axis, OutlineAfter(edit));
        var autoFilterAfter = AutoFilterAfter(edit);
        SetAutoFilterState(autoFilterAfter);
        RebuildDependencies();
        foreach (var (other, address, entry, _) in elsewhere.Rewritten) other.Reregister(address, entry);
        foreach (var other in Workbook.Sheets.Where(o => o != this)) elsewhere.Dirty.UnionWith(other.RebindNames());
        var changed = dirty.Select(a => new SheetCell(this, a)).ToHashSet();
        changed.UnionWith(elsewhere.Dirty);
        // A volatile Formula is recalculated whatever the change, an insertion's or a deletion's
        // included, though nothing it names moved: INDIRECT's text names the same place (ADR-0124).
        var recalculated = changed.Count == 0 && !Workbook.Sheets.Any(s => s.HasVolatileFormulas) ? [] : Recalculate(changed, []).Recalculated;
        // The Formulas rewritten on another Sheet changed there, whatever their Values did.
        foreach (var (other, snapshot) in elsewhereBefore) Workbook.Collect(other, other.Diff(snapshot, []));
        // Rows and columns moved: two cells' sides meet on a new edge, from cells that may hold nothing.
        var change = SheetChange.Merge([Diff(before, recalculated, shownBefore), new SheetChange([], [], [], WidthsChangedSince(widthsBefore)), resized,
            MergedCells.Equals(mergedBefore) ? SheetChange.None : SheetChange.CellsMerged])
            .ReformattingUnnamedRows();
        return new StructuralOutcome(change, dropped, rewritten, rowsBefore, columnsBefore, widthsBefore, heightsBefore, mergedBefore,
            [.. elsewhere.Rewritten.Select(r => (r.Sheet, r.Address, r.Before))], frozenBefore, frozenAfter, hiddenBefore, hiddenAfter, outlineBefore, autoFilterBefore, autoFilterAfter, rulesBefore, namesBefore);
    }

    /// <summary>
    /// What an insertion or deletion on this Sheet does to the Formulas of the Workbook's other Sheets
    /// (ADR-0331, ADR-0046: the engine belongs to the workbook): every Reference qualified with this
    /// Sheet's name is rewritten as one of its own would be. Nothing changes yet: the rewritten Entries,
    /// each with the one it replaces, and every Formula whose References reach the edit, to recalculate.
    /// </summary>
    private (List<(Sheet Sheet, CellAddress Address, Entry Entry, Entry Before)> Rewritten, HashSet<SheetCell> Dirty) RewriteElsewhere(StructuralEdit edit)
    {
        var rewritten = new List<(Sheet, CellAddress, Entry, Entry)>();
        var dirty = new HashSet<SheetCell>();
        bool Mine(Reference r) => r.SheetName is { } qualifier && IsThisSheet(qualifier);
        foreach (var other in Workbook.Sheets)
        {
            if (other == this) continue;
            foreach (var (address, entry) in other.FormulaEntries())
            {
                if (!entry.Formula!.Contains('!', StringComparison.Ordinal)) continue;
                var mapped = ReferenceRewriter.Rewrite(entry, r => Mine(r) ? edit.Map(r, this) : r);
                if (!ReferenceEquals(mapped, entry))
                {
                    rewritten.Add((other, address, mapped, entry));
                    dirty.Add(new SheetCell(other, address));
                }
                else if (entry.Parsed!.References.Any(r => (Mine(r) && edit.Reaches(r, this)) || Workbook.Spans(r, this)))
                {
                    // Sheet1!A:A kept its text, but what it covers moved underneath it; so did what a 3D Reference
                    // spanning this Sheet reads here, which Excel never rewrites (ADR-0331 §7).
                    dirty.Add(new SheetCell(other, address));
                }
            }
        }
        return (rewritten, dirty);
    }

    /// <summary>Puts a rewritten Formula in a cell of this Sheet, its References registered again; nothing is recalculated.</summary>
    private void Reregister(CellAddress address, Entry entry)
    {
        var cell = _cells[address];
        if (cell.Entry?.Parsed is { } old) Unregister(address, old);
        cell.Entry = entry;
        if (entry.Parsed is { } parsed) Register(address, parsed);
    }

    /// <summary>
    /// Puts back, on the Workbook's other Sheets, the Formulas an insertion or deletion on this Sheet
    /// rewrote, exactly as they were, and recalculates them: what it changed here.
    /// </summary>
    private SheetChange PutBackElsewhere(IReadOnlyList<(Sheet Sheet, CellAddress Address, Entry Entry)> rewritten)
    {
        if (rewritten.Count == 0) return SheetChange.None;
        var before = rewritten.Select(r => r.Sheet).Distinct().ToDictionary(o => o, o => o.Snapshot());
        foreach (var (other, address, entry) in rewritten) other.Reregister(address, entry);
        var change = Recalculate([.. rewritten.Select(r => new SheetCell(r.Sheet, r.Address))], []);
        foreach (var (other, snapshot) in before) Workbook.Collect(other, other.Diff(snapshot, []));
        return change;
    }

    /// <summary>Whether a Formula calls <c>ROW()</c> or <c>COLUMN()</c> with no argument, or takes one Value with <c>@</c>: its Value follows its own cell's place.</summary>
    private static bool ReadsOwnPlace(Formulas.Node formula) =>
        formula.Calls.Any(call => call.Function is not null && call.Name is "ROW" or "COLUMN" && call.Arguments.Count == 0) || Formulas.Node.TakesOneByPlace(formula);
}
