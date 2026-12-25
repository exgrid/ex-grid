using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>The Workbook's Sheet Tables (ADR-0833): how each follows what is done to its Sheet, and the Formulas that read it.</summary>
public sealed partial class Workbook
{
    /// <summary>
    /// The Sheet Table named <paramref name="name"/>, without regard to case, and the Sheet it is on; <see langword="null"/>
    /// where none is named so. Define and change one through <see cref="Do(string, SheetEdit)"/>.
    /// </summary>
    /// <param name="name">The table's name.</param>
    public (Sheet Sheet, SheetTable Table)? FindTable(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        return TableNamed(name) is { } held ? (held.Sheet, held.Table) : null;
    }

    internal HeldTable? TableNamed(string name) => _held.Tables.FirstOrDefault(t => t.IsNamed(name));

    /// <summary>The table named <paramref name="name"/>, or for no name the one that holds <paramref name="at"/> on <paramref name="sheet"/>.</summary>
    internal HeldTable? TableRead(string name, Sheet? sheet, CellAddress? at) =>
        name.Length > 0 ? TableNamed(name) : _held.Tables.FirstOrDefault(t => t.Holds(sheet, at));

    /// <summary><paramref name="name"/> with the first number from 2 after it that no table, Defined Name or Linked Table has.</summary>
    private string FreeTableName(string name)
    {
        for (var n = 2; ; n++)
        {
            var free = name + n.ToString(System.Globalization.CultureInfo.InvariantCulture);
            if (TableNamed(free) is null && !LinkedStates.ContainsKey(free) && !IsDefined(free)) return free;
        }
    }

    private bool IsDefined(string name) => _held.Names.Any(n => string.Equals(n.Name, name, StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// Why no table can be <paramref name="table"/>, or <see langword="null"/> when one can: its name is no table's, or
    /// something else has it, its range is no table's, or it shares cells with another table, a Merged Cell or an array's.
    /// <paramref name="replacing"/> is the table whose place it takes.
    /// </summary>
    internal string? WhyNotTable(HeldTable table, HeldTable? replacing = null)
    {
        var name = table.Name;
        if (SheetTables.WhyNotAName(name) is { } why) return why;
        var others = _held.Tables.Where(t => !ReferenceEquals(t, replacing)).ToList();
        if (others.Exists(t => t.IsNamed(name))) return $"A table of the Workbook is already named '{name}'.";
        if (IsDefined(name)) return $"'{name}' is a Defined Name of the Workbook.";
        if (LinkedStates.ContainsKey(name)) return $"'{name}' is a Linked Table's name.";
        if (SheetTables.WhyNotATable(table.Range, table.Columns, table.Table.HasHeaders, table.Table.HasTotals) is { } whyNot) return whyNot;
        if (others.Find(t => t.Sheet == table.Sheet && SheetTables.Overlap(t.Range, table.Range)) is { } other) return $"{table.Range} shares cells with the table '{other.Name}'.";
        if (table.Sheet.MergedCells.Touching(table.Range) is [var merged, ..]) return $"{table.Range} holds a part of the Merged Cell {merged}, which a table does not (ADR-0877).";
        return table.Sheet.HoldsSpill(table.Range) ? $"{table.Range} holds a Formula's array, which a table does not." : null;
    }

    /// <summary>What the Sheet Tables did of their own after an operation.</summary>
    internal sealed record TablesFollowed(SheetChange Change, Func<SheetChange> Undo, Func<SheetChange> Redo);

    /// <summary>How many blank rows below a table, and blank columns beside it, an edit may type into.</summary>
    internal readonly record struct TableRoom(int Rows, int Columns);

    /// <summary>
    /// Does <paramref name="operation"/>, <paramref name="edit"/> on <paramref name="sheet"/>, and what the Sheet Tables then
    /// do of their own: a column named again by its header cell, the Formulas that read a column or a table that has gone
    /// rewritten, and a row or a column typed beside a table taken into it.
    /// </summary>
    internal (T Done, TablesFollowed? Followed) FollowingTables<T>(Sheet sheet, SheetEdit edit, Func<T> operation)
    {
        var before = _held;
        var room = edit.TypesEntries && !sheet.IsProtected
            ? before.Tables.Where(t => t.Sheet == sheet).ToDictionary(t => t.Id, t => sheet.RoomBeside(t, edit.Ranges)) : [];
        var done = operation();
        return (done, before.Tables.Count == 0 && _held.Tables.Count == 0 ? null : Follow(sheet, before, room, edit.InsertedRows));
    }

    /// <summary>The cells an operation writes beside its own, and what each then records.</summary>
    private sealed class TableWrites
    {
        private readonly Dictionary<Sheet, Dictionary<CellAddress, CellState>> _bySheet = [];

        public int Count => _bySheet.Count;

        public CellState StateAt(Sheet sheet, CellAddress address) =>
            _bySheet.TryGetValue(sheet, out var cells) && cells.TryGetValue(address, out var state) ? state : sheet.RecordedAt(address);

        public Entry? EntryAt(Sheet sheet, CellAddress address) => StateAt(sheet, address).Entry;

        public void Write(Sheet sheet, CellAddress address, CellState state)
        {
            if (!_bySheet.TryGetValue(sheet, out var cells)) _bySheet[sheet] = cells = [];
            cells[address] = state;
        }

        public void WriteEntry(Sheet sheet, CellAddress address, Entry? entry) => Write(sheet, address, StateAt(sheet, address) with { Entry = entry });

        public List<(Sheet Sheet, List<(CellAddress Address, CellState State)> Before, List<(CellAddress Address, CellState State)> After)> Taken() =>
            [.. _bySheet.Select(p => (p.Key, p.Key.Record(p.Value.Keys), p.Value.Select(c => (c.Key, c.Value)).ToList()))];
    }

    private TablesFollowed? Follow(Sheet sheet, HeldNames before, Dictionary<object, TableRoom> room, (int First, int Last)? insertedRows)
    {
        var from = _sheets.Contains(sheet) ? sheet : _sheets[0];
        var now = _held;
        var writes = new TableWrites();
        var filters = new List<(Sheet Sheet, AutoFilterState Before, AutoFilterState After)>();
        var renamed = new Dictionary<object, Dictionary<string, string>>();
        var tables = new List<HeldTable>();
        foreach (var table in now.Tables)
        {
            if (table.Sheet != sheet)
            {
                tables.Add(table);
                continue;
            }
            var next = room.TryGetValue(table.Id, out var beside) ? GrownInto(table, beside) : table;
            var columns = SheetTables.NamedByHeader(next.Columns, next.Columns);
            if (next.Table.HasHeaders)
            {
                var header = next.Range.First;
                columns = SheetTables.NamedByHeader([.. next.Columns.Select((_, i) => sheet.HeaderText(new CellAddress(header.Row, header.Column + i)))], next.Columns);
                var names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                for (var i = 0; i < columns.Count; i++)
                {
                    var was = next.Columns[i];
                    if (was.Length > 0 && was != columns[i]) names[was] = columns[i];
                    var address = new CellAddress(header.Row, header.Column + i);
                    var entry = Entry.FromValue(Value.FromText(columns[i]));
                    if (!entry.Equals(sheet.GetEntry(address))) writes.WriteEntry(sheet, address, entry);
                }
                if (names.Count > 0) renamed[next.Id] = names;
            }
            if (!columns.SequenceEqual(next.Columns)) next = next with { Table = next.Table with { Columns = columns } };
            // The rows it took in, and the rows inserted inside it, hold each column's own Formula.
            var last = SheetTables.DataRows(next.Table).Last;
            var lastBefore = SheetTables.DataRows(table.Table).Last;
            if (last > lastBefore) FillColumns(next, lastBefore + 1, last, formats: true, writes);
            else if (insertedRows is { } rows) FillColumns(next, rows.First, rows.Last, formats: false, writes);
            var filter = sheet.CurrentAutoFilterState;
            if (next.Range != table.Range && filter.Filter is { } held && held.Range == SheetTables.FilterRange(table.Table))
            {
                filters.Add((sheet, filter, filter with { Filter = SheetAutoFilter.Of(SheetTables.FilterRange(next.Table), held.Criteria) }));
            }
            tables.Add(next);
        }
        var after = tables.Where((t, i) => !ReferenceEquals(t, now.Tables[i])).Any() ? now with { Tables = tables } : now;
        var gone = before.Tables.Where(t => !after.Tables.Any(h => ReferenceEquals(h.Id, t.Id))).Select(t => t.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        gone.ExceptWith(after.Tables.Select(t => t.Name));
        if (gone.Count > 0 || renamed.Count > 0)
        {
            after = SpellTables(after, writes, (reference, on, address) =>
            {
                if (gone.Contains(reference.Table)) return ErrorValue.Ref.ToText();
                var table = after.Tables.FirstOrDefault(t => reference.Table.Length > 0 ? t.IsNamed(reference.Table) : t.Holds(on, address));
                return table is not null && renamed.TryGetValue(table.Id, out var names) ? reference.Of(reference.Table, column => names.GetValueOrDefault(column, column)).Write() : null;
            }, (name, _) => gone.Contains(name) ? ErrorValue.Ref.ToText() : null);
        }
        if (ReferenceEquals(after, now) && writes.Count == 0 && filters.Count == 0) return null;
        var cells = writes.Taken();
        return new TablesFollowed(Put(after, redo: true), () => Put(now, redo: false), () => Put(after, redo: true));

        SheetChange Put(HeldNames names, bool redo)
        {
            foreach (var filter in filters) filter.Sheet.SetAutoFilterState(redo ? filter.After : filter.Before);
            var changes = new List<SheetChange> { SetNames(from, names) };
            foreach (var each in cells)
            {
                var change = each.Sheet.Restore(redo ? each.After : each.Before);
                if (each.Sheet == from) changes.Add(change);
                else Collect(each.Sheet, change);
            }
            var merged = SheetChange.Merge(changes);
            if (from == sheet) return merged;
            Collect(from, merged);
            return SheetChange.None;
        }
    }

    /// <summary>The table with the rows typed below it and the columns typed beside its header taken in, as Excel takes them (ADR-0833).</summary>
    private HeldTable GrownInto(HeldTable table, TableRoom room)
    {
        var sheet = table.Sheet;
        var (first, last) = (table.Range.First, table.Range.Last);
        bool Free(CellRange range) => !_held.Tables.Any(t => !ReferenceEquals(t, table) && t.Sheet == sheet && SheetTables.Overlap(t.Range, range))
            && sheet.MergedCells.Touching(range).Count == 0 && !sheet.HoldsSpill(range);
        CellRange Row(int at) => new(new CellAddress(at, first.Column), new CellAddress(at, last.Column));
        CellRange Column(int at) => new(new CellAddress(first.Row, at), new CellAddress(last.Row, at));
        var rows = 0;
        // A row of Formulas alone is a total typed under the table: taken in, it would be counted in itself.
        while (rows < room.Rows && Row(last.Row + rows + 1) is var row && sheet.HoldsConstant(row) && Free(row)) rows++;
        if (rows > 0) return table with { Table = table.Table with { Range = new CellRange(first, new CellAddress(last.Row + rows, last.Column)) } };
        var columns = 0;
        while (columns < room.Columns && new CellAddress(first.Row, last.Column + columns + 1) is var header && sheet.HoldsConstant(new CellRange(header, header)) && Free(Column(header.Column))) columns++;
        return columns == 0 ? table : table with
        {
            Table = table.Table with { Range = new CellRange(first, new CellAddress(last.Row, last.Column + columns)), Columns = [.. table.Columns, .. Enumerable.Repeat("", columns)] },
        };
    }

    /// <summary>Fills rows new to a table with the Formula every other row of a column holds, moved as a copy moves it, and with its row's format where they came from below.</summary>
    private static void FillColumns(HeldTable table, int firstNew, int lastNew, bool formats, TableWrites writes)
    {
        var (from, to) = SheetTables.DataRows(table.Table);
        var sheet = table.Sheet;
        if (firstNew < from || lastNew > to || to - from == lastNew - firstNew) return;
        var model = firstNew > from ? from : lastNew + 1;
        var beside = firstNew > from ? firstNew - 1 : lastNew + 1;
        for (var column = table.Range.First.Column; column <= table.Range.Last.Column; column++)
        {
            var formula = sheet.GetEntry(new CellAddress(model, column)) is { IsFormula: true } held ? held : null;
            for (var row = from; row <= to && formula is not null; row++)
            {
                if ((row < firstNew || row > lastNew) && !formula.MovedBy(row - model, 0).Equals(sheet.GetEntry(new CellAddress(row, column)))) formula = null;
            }
            for (var row = firstNew; row <= lastNew; row++)
            {
                var address = new CellAddress(row, column);
                var recorded = sheet.RecordedAt(address);
                var state = formats && !sheet.IsFormatted(address) ? sheet.RecordedAt(new CellAddress(beside, column)) with { Entry = recorded.Entry } : recorded;
                if (state.Entry is null) state = state with { Entry = formula?.MovedBy(row - model, 0) };
                if (state != recorded) writes.Write(sheet, address, state);
            }
        }
    }

    /// <summary>
    /// The names of <paramref name="held"/>, and every Formula, with each structured reference spelled as
    /// <paramref name="spell"/> spells it for the cell that reads it, and each name nothing binds as <paramref name="bare"/>
    /// does; each Formula that changes goes to <paramref name="writes"/>.
    /// </summary>
    private HeldNames SpellTables(HeldNames held, TableWrites writes, Func<StructuredReference, Sheet?, CellAddress?, string?> spell, Func<string, Sheet?, string?> bare)
    {
        foreach (var sheet in _sheets)
        {
            foreach (var (address, _) in sheet.FormulaEntries().ToList())
            {
                if (writes.EntryAt(sheet, address) is not { } entry) continue;
                var spelled = entry.Respelled(reference => spell(reference, sheet, address), name => bare(name, sheet));
                if (!ReferenceEquals(spelled, entry)) writes.WriteEntry(sheet, address, spelled);
            }
        }
        var names = held.Names.Select(n => n.RefersTo.Respelled(reference => spell(reference, null, null), name => bare(name, null)) is var refersTo && ReferenceEquals(refersTo, n.RefersTo) ? n : n with { RefersTo = refersTo }).ToList();
        return names.Where((n, i) => !ReferenceEquals(n, held.Names[i])).Any() ? held with { Names = names } : held;
    }

    /// <summary>
    /// Holds <paramref name="table"/> in the place of <paramref name="was"/> — a table defined, named anew, or, for
    /// <see langword="null"/>, made a range again — with the Formulas that read it by name spelled for it.
    /// </summary>
    internal TablesFollowed SetTable(Sheet sheet, HeldTable? was, HeldTable? table)
    {
        var before = _held;
        var after = before with
        {
            Tables = was is null ? (table is null ? before.Tables : [.. before.Tables, table])
                : [.. before.Tables.SelectMany(t => !ReferenceEquals(t, was) ? [t] : table is null ? Array.Empty<HeldTable>() : [table])],
        };
        var writes = new TableWrites();
        if (was is not null && table?.Name != was.Name)
        {
            after = SpellTables(after, writes,
                (reference, on, address) => !(reference.Table.Length > 0 ? was.IsNamed(reference.Table) : was.Holds(on, address)) ? null
                    : table is null ? AsCells(reference, on, address) : reference.Of(reference.Table.Length == 0 ? "" : table.Name).Write(),
                (name, on) => !was.IsNamed(name) ? null : table is null ? AsCells(new StructuredReference(name, null, null, null), on, null) : table.Name);
        }
        var cells = writes.Taken();
        return new TablesFollowed(Put(after, redo: true), () => Put(before, redo: false), () => Put(after, redo: true));

        // Made a range again, what read it reads its cells, as Excel's Convert to Range leaves them.
        string AsCells(StructuredReference reference, Sheet? on, CellAddress? address)
        {
            var read = SheetTables.CellsOf(was, reference, on, address?.Row);
            if (read.Range is not { } range) return (read.Error ?? ErrorValue.Ref).ToText();
            var written = SheetTables.Absolute(range, on == was.Sheet ? null : was.Sheet.Name);
            var text = new System.Text.StringBuilder();
            (reference.Rows == TableRows.ThisRow ? written with { Row1Absolute = false, Row2Absolute = false } : written).WriteTo(text);
            return text.ToString();
        }

        SheetChange Put(HeldNames names, bool redo)
        {
            sheet.CountChange();
            var changes = new List<SheetChange> { SetNames(sheet, names) };
            foreach (var each in cells)
            {
                var change = each.Sheet.Restore(redo ? each.After : each.Before);
                if (each.Sheet == sheet) changes.Add(change);
                else Collect(each.Sheet, change);
            }
            return SheetChange.Merge(changes);
        }
    }

    /// <summary>Holds the tables a document records on <paramref name="sheet"/>.</summary>
    /// <exception cref="ArgumentException">One is no table the Workbook can hold, or its header cells do not hold its columns' names. Nothing is guessed.</exception>
    internal void OpenTables(Sheet sheet, SheetDocument document)
    {
        if (document.Tables.Count == 0) return;
        var texts = document.Cells.Where(c => c.Entry is not null).ToDictionary(c => c.Address, c => c.Entry!.Constant);
        foreach (var table in document.Tables)
        {
            var held = new HeldTable(new object(), sheet, table);
            if (WhyNotTable(held) is { } why) throw new ArgumentException(why, nameof(document));
            for (var i = 0; table.HasHeaders && i < table.Columns.Count; i++)
            {
                var address = new CellAddress(table.Range.First.Row, table.Range.First.Column + i);
                if (texts.GetValueOrDefault(address) is not { Kind: ValueKind.Text } text || text.Text != table.Columns[i])
                {
                    throw new ArgumentException($"The table '{table.Name}' names a column '{table.Columns[i]}', which its header cell does not hold.", nameof(document));
                }
            }
            _held = _held with { Tables = [.. _held.Tables, held] };
        }
    }

    /// <summary>Gives a copy of a Sheet tables of its own, each named as Excel names one, which the copy's Formulas read (ADR-0833).</summary>
    private void CopyTables(Sheet source, Sheet copy)
    {
        var own = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var table in _held.Tables.Where(t => t.Sheet == source).ToList())
        {
            var named = own[table.Name] = FreeTableName(table.Name);
            _held = _held with { Tables = [.. _held.Tables, new HeldTable(new object(), copy, table.Table with { Name = named })] };
        }
        if (own.Count == 0) return;
        foreach (var (address, entry) in copy.FormulaEntries().ToList())
        {
            copy.ReplaceEntry(address, entry.Respelled(r => own.TryGetValue(r.Table, out var named) ? r.Of(named).Write() : null, own.GetValueOrDefault));
        }
    }
}
