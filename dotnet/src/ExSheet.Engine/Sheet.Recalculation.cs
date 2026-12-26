using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>
/// Recalculation (ADR-0047, ADR-0124, ADR-0125), across every Sheet of the Workbook (ADR-0331): a
/// change on one Sheet recomputes what depends on it on any Sheet, in one dependency order, and the
/// new Values are published only when the whole recalculation has completed.
/// </summary>
public sealed partial class Sheet
{
    /// <summary>The Formula cells, on any Sheet of the Workbook, that read <paramref name="address"/> of this Sheet directly.</summary>
    private IEnumerable<SheetCell> DependentsInWorkbook(CellAddress address)
    {
        foreach (var dependent in Dependents(address)) yield return new SheetCell(this, dependent);
        if (_remoteCellDependents.TryGetValue(address, out var set))
        {
            foreach (var dependent in set) yield return dependent;
        }
        foreach (var (dependent, areas) in _remoteAreaDependents)
        {
            foreach (var area in areas)
            {
                if (area.Contains(address))
                {
                    yield return dependent;
                    break;
                }
            }
        }
    }

    /// <summary>The Sheet a Reference's qualifier names: this one for none or its own name, another of the Workbook for its name; <see langword="null"/> for a name no Sheet has.</summary>
    internal Sheet? SheetNamed(string? qualifier) => IsThisSheet(qualifier) ? this : Workbook.Find(qualifier!);

    /// <summary>
    /// One recalculation of <paramref name="changed"/> on this Sheet, across the Workbook
    /// (<see cref="RecalculateWorkbook"/>). What it changed on another Sheet is reported to the
    /// Workbook, for the Workbook operation under way.
    /// </summary>
    private SheetChange Recalculate(HashSet<CellAddress> changed, SortedSet<int> rows) =>
        Recalculate([.. changed.Select(a => new SheetCell(this, a))], rows);

    /// <summary>One recalculation of cells on any Sheet of the Workbook, started from this Sheet: what it changed here.</summary>
    private SheetChange Recalculate(HashSet<SheetCell> changed, SortedSet<int> rows)
    {
        var changes = RecalculateWorkbook(Workbook, changed, this, rows);
        SheetChange? own = null;
        foreach (var (sheet, change) in changes)
        {
            if (sheet == this) own = change;
            else Workbook.Collect(sheet, change);
        }
        return own ?? SheetChange.None;
    }

    /// <summary>
    /// One recalculation: what <paramref name="changed"/> reaches and every volatile Formula of the
    /// Workbook, the moment read once (ADR-0124); then the spills laid out, Sheet by Sheet, and what
    /// their layout changed recalculated with every volatile Formula, until a layout changes nothing.
    /// It always ends on a layout, so an Anchor shows what the last layout decided: <c>#SPILL!</c>
    /// where its Spill Range is in the way.
    /// </summary>
    /// <remarks>
    /// A volatile Formula is computed again after every layout that changed something, because a
    /// Reference <c>INDIRECT</c> or <c>OFFSET</c> computes may read what the layout changed, and no
    /// Dependent says so. Each draws and reads the clock as in the first pass (ADR-0180), and an
    /// Anchor computed again with an array of the shape the layout blocked stays <c>#SPILL!</c>
    /// (<c>RecalculatePass</c>), so computing it again changes nothing and the next layout settles.
    /// A spill blocked or freed by a change is therefore two passes: every volatile Formula is
    /// computed twice. Spills that move each other take a pass for each layout that moves one.
    /// </remarks>
    /// <returns>What it changed on each Sheet it reached; <paramref name="initiator"/>'s always, with <paramref name="initiatorRows"/>.</returns>
    internal static Dictionary<Sheet, SheetChange> RecalculateWorkbook(Workbook workbook, HashSet<SheetCell> changed, Sheet initiator, SortedSet<int> initiatorRows)
    {
        // Read once, so every NOW of the Workbook in one recalculation answers the same moment.
        var moment = workbook.ReadMoment();
        foreach (var sheet in workbook.Sheets) sheet._moment = moment;
        workbook.ForgetLooks();
        var rows = workbook.Sheets.ToDictionary(s => s, s => s == initiator ? initiatorRows : []);
        var changes = workbook.Sheets.ToDictionary(s => s, _ => new List<SheetChange>());
        Add(RecalculatePass(workbook, changed, rows, withVolatile: true));
        var passes = 1;
        while (true)
        {
            var laidOut = new List<SheetCell>();
            foreach (var sheet in workbook.Sheets)
            {
                var cells = sheet.LayOutSpills();
                if (cells.Count == 0) continue;
                foreach (var address in cells) rows[sheet].Add(address.Row);
                changes[sheet].Add(new SheetChange(cells, [], [.. cells.Select(a => a.Row).Distinct().Order()]));
                laidOut.AddRange(cells.Select(a => new SheetCell(sheet, a)));
            }
            if (laidOut.Count == 0) break;
            var readers = new HashSet<SheetCell>(laidOut.SelectMany(c => c.Sheet.DependentsInWorkbook(c.Address)));
            if ((readers.Count == 0 && !workbook.Sheets.Any(s => s.HasVolatileFormulas)) || passes == MostPasses) break;
            Add(RecalculatePass(workbook, readers, rows, withVolatile: true));
            passes++;
        }
        initiator.RecalculationPasses = passes;
        return changes
            .Where(c => c.Key == initiator || c.Value.Count > 0)
            .ToDictionary(c => c.Key, c => SheetChange.Merge(c.Value));

        void Add(Dictionary<Sheet, SheetChange> pass)
        {
            foreach (var (sheet, change) in pass) changes[sheet].Add(change);
        }
    }

    /// <summary>
    /// Recomputes the changed cells and everything that depends on them, on any Sheet, in dependency
    /// order, into a staging set; a cycle, and everything downstream of one, is <c>#CIRC!</c>
    /// (ADR-0047). Only when every Value is computed are they published.
    /// </summary>
    /// <returns>What the pass changed on each Sheet it reached, and on every Sheet holding rows in <paramref name="rows"/>.</returns>
    private static Dictionary<Sheet, SheetChange> RecalculatePass(Workbook workbook, HashSet<SheetCell> changed, Dictionary<Sheet, SortedSet<int>> rows, bool withVolatile)
    {
        // 1. Everything the change can reach, and every volatile Formula, whatever the change (ADR-0124).
        var dirty = new HashSet<SheetCell>(changed);
        if (withVolatile)
        {
            foreach (var sheet in workbook.Sheets) dirty.UnionWith(sheet.VolatileCells());
        }
        var queue = new Queue<SheetCell>(dirty);
        while (queue.Count > 0)
        {
            var next = queue.Dequeue();
            foreach (var dependent in next.Sheet.DependentsInWorkbook(next.Address))
            {
                if (dirty.Add(dependent)) queue.Enqueue(dependent);
            }
        }

        var staged = workbook.Sheets.ToDictionary(s => s, _ => new Dictionary<CellAddress, Value?>());
        var arrays = workbook.Sheets.ToDictionary(s => s, _ => new Dictionary<CellAddress, ValueArray?>());
        var recalculated = workbook.Sheets.ToDictionary(s => s, _ => new List<CellAddress>());
        var formulas = new HashSet<SheetCell>();
        foreach (var target in dirty)
        {
            var cell = target.Sheet._cells.GetValueOrDefault(target.Address);
            var entry = cell?.Entry;
            if (entry?.Parsed is not null) formulas.Add(target);
            // A spilled cell with no Entry keeps its Value: the spill's layout gives it, after the
            // pass. One typed into takes its Entry's, and the layout then finds it in the way (ADR-0125).
            else if (entry is not null || cell?.SpilledFrom is null) staged[target.Sheet][target.Address] = entry?.Constant;
        }

        // 2. Dependency order among the Formulas to recompute (Kahn). What never becomes ready
        //    is in a cycle or downstream of one.
        var edges = new Dictionary<SheetCell, List<SheetCell>>();
        var waiting = formulas.ToDictionary(f => f, _ => 0);
        foreach (var precedent in formulas)
        {
            var targets = new List<SheetCell>();
            foreach (var dependent in precedent.Sheet.DependentsInWorkbook(precedent.Address).Distinct())
            {
                if (!formulas.Contains(dependent)) continue;
                targets.Add(dependent);
                waiting[dependent]++;
            }
            edges[precedent] = targets;
        }

        // A Reference a volatile function computes is read as it stands after this recalculation:
        // a cell this recalculation has still to compute is computed first, on demand, and a
        // Formula that reaches itself that way is #CIRC! (ADR-0124). What such a Reference reads is
        // tainted as a named one is (Taint): a Formula that met a cycle is #CIRC!, one that met a
        // waiting cell waits, and one that met a refused cell is refused, whatever it computes — a
        // function that passes over or counts an Error Value included (ADR-0047, ADR-0049; 2026-10-12,
        // decided with the user: a refusal is never caught, anywhere). Each Sheet is read through a
        // reader of its own, and what any of them meets is met by the Formula being computed.
        var inProgress = new HashSet<SheetCell>();
        var reads = new ReadState();
        // What stands on an Unread Cell's Value is followed only where the Workbook holds one (ADR-0835).
        var holdsUnread = workbook.Sheets.Any(s => s._unreadCells.Count > 0);
        var unread = workbook.Sheets.ToDictionary(s => s, _ => new Dictionary<CellAddress, bool>());
        var readers = new Dictionary<Sheet, (StagedReader Reader, Evaluator Evaluator)>();
        foreach (var sheet in workbook.Sheets)
        {
            var reader = new StagedReader(
                sheet, staged[sheet], address => formulas.Contains(new SheetCell(sheet, address)) ? Compute(new SheetCell(sheet, address)) : null,
                arrays[sheet], reads, holdsUnread ? unread[sheet] : null, name => workbook.Find(name) is { } other ? readers[other].Reader : null,
                (first, last) => workbook.Span(first, last) is { } span ? [.. span.Select(s => readers[s].Reader)] : null);
            readers[sheet] = (reader, new Evaluator(reader, sheet.Culture));
        }
        var ready = new Queue<SheetCell>(waiting.Where(w => w.Value == 0).Select(w => w.Key));
        while (ready.Count > 0)
        {
            var target = ready.Dequeue();
            if (!staged[target.Sheet].ContainsKey(target.Address)) Compute(target);
            foreach (var dependent in edges[target])
            {
                if (--waiting[dependent] == 0) ready.Enqueue(dependent);
            }
        }
        foreach (var (target, count) in waiting)
        {
            if (count > 0)
            {
                if (!staged[target.Sheet].ContainsKey(target.Address)) recalculated[target.Sheet].Add(target.Address);
                staged[target.Sheet][target.Address] = Value.FromError(ErrorValue.Circ);
            }
        }

        // 3. Publish, all at once.
        var result = new Dictionary<Sheet, SheetChange>();
        foreach (var sheet in workbook.Sheets)
        {
            var change = sheet.Publish(staged[sheet], arrays[sheet], recalculated[sheet], rows[sheet], unread[sheet]);
            if (change is not null) result[sheet] = change;
        }
        return result;

        // One Formula, once: in dependency order from the loop above, or first, on demand, when a
        // computed Reference reads it before its turn.
        Value? Compute(SheetCell target)
        {
            var (sheet, address) = target;
            var sheetStaged = staged[sheet];
            if (sheetStaged.TryGetValue(address, out var done)) return done;
            if (!inProgress.Add(target)) return Value.FromError(ErrorValue.Circ);
            var (reader, evaluator) = readers[sheet];
            var anchor = sheet._cells[address];
            var node = sheet.Computed(address, anchor.Entry!.Parsed!);
            var outer = evaluator.Self;
            evaluator.Self = address;
            // The outer Formula's reads so far are its own; this one's start from none.
            var outerMet = reads.Met;
            var outerMetRefusal = reads.MetRefusal;
            var outerMetUnread = reads.MetUnread;
            reads.Met = null;
            reads.MetRefusal = false;
            reads.MetUnread = false;
            Value value;
            if (sheet.Taint(node, reader) is { } tainted)
            {
                value = tainted;
                arrays[sheet][address] = null;
            }
            else
            {
                // A result of more than one Value spills (ADR-0125): the anchor holds the array, and
                // shows its first Value until the layout after the pass says whether it spills. An
                // array of the shape the last layout blocked shows #SPILL! still: only an obstacle
                // moving changes that, and the layout after the pass is what sees one move. Computed
                // again unchanged — a volatile Formula read again after a layout — the Anchor then
                // changes nothing, and the recalculation settles (RecalculateWorkbook).
                var computed = sheet.HeldCustomResult(address) ?? evaluator.EvaluateResult(node);
                var array = Evaluator.IsMulti(computed) ? evaluator.ToArray(computed) : null;
                var scalar = array is null ? evaluator.ScalarOf(computed) : null;
                if (reads.Met is { } met)
                {
                    // A computed Reference met a cycle or a waiting cell: tainted as Taint taints.
                    value = Value.FromError(met);
                    arrays[sheet][address] = null;
                }
                else if (reads.MetRefusal)
                {
                    // A computed Reference read a refused cell, or a Linked Table's column holding a
                    // refusal: refused, as Taint refuses a Formula that names one.
                    value = Value.Refusal;
                    arrays[sheet][address] = null;
                }
                else
                {
                    arrays[sheet][address] = array;
                    value = array is null ? scalar ?? Value.FromNumber(0)
                        : StillBlocked(anchor, array) ? Value.FromError(ErrorValue.Spill)
                        : array[0, 0] ?? Value.FromNumber(0);
                }
            }
            // A refused Anchor whose array's shape its text settles spills refusals over that shape, so that
            // each cell of it reads as refused (2026-10-13, decided with the user); where the shape could
            // depend on a Value, nothing spills (KnownShape).
            if (value.IsRefused && KnownShape.Of(node, r => sheet.SheetNamed(r.SheetName) is not null, name => workbook.CustomFunctionNamed(name) is not null) is { } shape && (shape.Rows > 1 || shape.Columns > 1))
            {
                var refusals = new ValueArray(shape.Rows, shape.Columns);
                for (var r = 0; r < shape.Rows; r++)
                {
                    for (var c = 0; c < shape.Columns; c++) refusals[r, c] = Value.Refusal;
                }
                arrays[sheet][address] = refusals;
                if (StillBlocked(anchor, refusals)) value = Value.FromError(ErrorValue.Spill);
            }
            reads.Met = outerMet;
            reads.MetRefusal = outerMetRefusal;
            unread[sheet][address] = reads.MetUnread;
            reads.MetUnread = outerMetUnread;
            evaluator.Self = outer;
            inProgress.Remove(target);
            sheetStaged[address] = value;
            recalculated[sheet].Add(address);
            return value;
        }

        static bool StillBlocked(Cell anchor, ValueArray array) =>
            anchor.SpillBlocked && anchor.Array is { } laidOut && laidOut.Rows == array.Rows && laidOut.Columns == array.Columns;
    }

    /// <summary>
    /// Publishes what a pass computed on this Sheet: the Anchors' arrays, then every staged Value.
    /// <see langword="null"/> when the pass neither reached the Sheet nor holds rows for it.
    /// </summary>
    private SheetChange? Publish(
        Dictionary<CellAddress, Value?> staged, Dictionary<CellAddress, ValueArray?> arrays, List<CellAddress> recalculated, SortedSet<int> rows,
        Dictionary<CellAddress, bool> unread)
    {
        if (staged.Count == 0 && arrays.Count == 0 && recalculated.Count == 0 && rows.Count == 0) return null;
        foreach (var (address, array) in arrays)
        {
            if (_cells.GetValueOrDefault(address) is { } anchor)
            {
                anchor.Array = array;
                if (array is null) anchor.SpillBlocked = false;
            }
        }
        var valueChanges = new List<CellAddress>();
        // A mark that comes or goes is painted again whatever the Value did (ADR-0835).
        foreach (var (address, reads) in unread)
        {
            if (_cells.GetValueOrDefault(address) is not { } cell || cell.ReadsUnread == reads) continue;
            cell.ReadsUnread = reads;
            // A result of one Value is shown in one row.
            for (var r = 0; r < (cell.Array?.Rows ?? 1); r++) rows.Add(address.Row + r);
        }
        foreach (var (address, value) in staged)
        {
            var cell = _cells.GetValueOrDefault(address);
            var old = cell?.Value;
            if (cell is not null)
            {
                cell.Value = value;
                if (cell.IsEmpty) _cells.Remove(address);
            }
            if (!Value.Unchanged(old, value))
            {
                valueChanges.Add(address);
                rows.Add(address.Row);
            }
        }
        valueChanges.Sort();
        recalculated.Sort();
        return new SheetChange(valueChanges, recalculated, [.. rows]);
    }

    /// <summary>
    /// A Formula that reads a cell in a cycle is <c>#CIRC!</c> whatever it computes; one that reads
    /// a waiting cell, or calls <c>TODAY</c> before the Sheet Day is known, or draws before the Sheet
    /// has a seed, waits (ADR-0047, ADR-0049, ADR-0121, ADR-0180); and one that reads a refused cell,
    /// or a Linked Table's column that holds a refusal, is refused (<see cref="Value.Refusal"/>; 2026-10-12,
    /// decided with the user: a refusal is never caught, anywhere). None can be caught by <c>IFERROR</c>.
    /// As for a cycle, a Formula reads what its text names, whether or not the branch naming it is
    /// taken: <c>=IF(TRUE,1,B1)</c> over a refused B1 is refused. A cycle comes before a wait, and a wait
    /// before a refusal: the data on its way may change what the Formula is. A cell another Sheet
    /// holds taints as one of this Sheet's does (ADR-0331).
    /// </summary>
    private Value? Taint(Node node, StagedReader reader)
    {
        var taint = Waits(node) ? Tainted.Waits : ReadsRefusingTable(node) ? Tainted.Refused : Tainted.No;
        foreach (var reference in node.References)
        {
            // A 3D Reference reads its rectangle on every Sheet of its span (ADR-0331 §7).
            IEnumerable<ICellReader> targets = reference.IsThreeD
                ? reader.ResolveSpan(reference.SheetName!, reference.LastSheetName!) ?? []
                : reader.Resolve(reference.SheetName) is { } one ? [one] : [];
            foreach (var target in targets.OfType<StagedReader>()) taint = Worse(taint, TaintOfArea(target, reference.Area));
            if (taint == Tainted.Cycle) break;
        }
        return taint switch
        {
            Tainted.Cycle => Value.FromError(ErrorValue.Circ),
            Tainted.Waits => Value.FromError(ErrorValue.GettingData),
            Tainted.Refused => Value.Refusal,
            _ => null,
        };
    }

    /// <summary>What a Formula that reads a cell takes from it, whatever it computes, the least first.</summary>
    internal enum Tainted
    {
        No,
        Refused,
        Waits,
        Cycle,
    }

    /// <summary>The one of two a Formula that takes both shows: a cycle comes before a wait, and a wait before a refusal.</summary>
    private static Tainted Worse(Tainted a, Tainted b) => a > b ? a : b;

    /// <summary>Whether a Formula waits for a Linked Table's rows, the Sheet Day, the moment or the seed.</summary>
    private bool Waits(Node node) => ReadsWaitingTable(node) || WaitsForToday(node) || WaitsForNow(node) || WaitsForSeed(node);

    private static Tainted TaintOfArea(StagedReader target, Area area)
    {
        var taint = Tainted.No;
        foreach (var address in target.Sheet.CellsIn(area))
        {
            if (target.Read(address) is not { IsError: true } value) continue;
            if (value.Error == ErrorValue.Circ) return Tainted.Cycle;
            taint = Worse(taint, value.Error == ErrorValue.GettingData ? Tainted.Waits : value.IsRefused ? Tainted.Refused : Tainted.No);
        }
        return taint;
    }

    /// <summary>
    /// What the reads made for the Formula being computed have met, whichever Sheet they read: the
    /// recalculation sets it aside for each Formula it computes on demand.
    /// </summary>
    internal sealed class ReadState
    {
        /// <summary>
        /// The worst a read has met while the Formula being computed was evaluated: <c>#CIRC!</c> for a
        /// cell in a cycle, or one still being computed; else <c>#GETTING_DATA</c> for a waiting cell;
        /// else <see langword="null"/>. The recalculation taints the Formula's Value with it, as
        /// <c>Taint</c> taints a named cell's.
        /// </summary>
        public ErrorValue? Met { get; set; }

        /// <summary>
        /// Whether a read has met a refusal (<see cref="Value.Refusal"/>) while the Formula being computed
        /// was evaluated: a refused cell, or a Linked Table's column that holds one. The recalculation
        /// refuses the Formula with it, as <c>Taint</c> refuses one whose text names a refused cell.
        /// </summary>
        public bool MetRefusal { get; set; }

        /// <summary>Whether a read has met a Value an Unread Cell gave, directly or through others (ADR-0835).</summary>
        public bool MetUnread { get; set; }
    }

    internal sealed class StagedReader(
        Sheet sheet,
        Dictionary<CellAddress, Value?> staged,
        Func<CellAddress, Value?> onDemand,
        Dictionary<CellAddress, ValueArray?> arrays,
        ReadState reads,
        Dictionary<CellAddress, bool>? unread,
        Func<string, StagedReader?> other,
        Func<string, string, IReadOnlyList<ICellReader>?> span) : ICellReader
    {
        /// <summary>The Sheet this reader reads.</summary>
        public Sheet Sheet => sheet;

        /// <summary>A cell as this recalculation leaves it: staged, or computed now when it is still to be (ADR-0124), or as it stood.</summary>
        public Value? Read(CellAddress address)
        {
            var value = staged.TryGetValue(address, out var stagedValue) ? stagedValue
                : onDemand(address) is { } computed ? computed
                : sheet.GetValue(address);
            if (value is { IsError: true, Error: ErrorValue.Circ or ErrorValue.GettingData } met && reads.Met != ErrorValue.Circ) reads.Met = met.Error;
            if (value is { IsRefused: true }) reads.MetRefusal = true;
            if (unread is not null && value is not null && !reads.MetUnread) reads.MetUnread = StandsOnUnread(address, unread);
            return value;
        }

        /// <summary>Whether a cell shows an Unread Cell's Value, or one computed from it: its own Formula's, or that of the array that fills it.</summary>
        private bool StandsOnUnread(CellAddress address, Dictionary<CellAddress, bool> stands)
        {
            var cell = sheet._cells.GetValueOrDefault(address);
            if (cell?.SpilledFrom is { } anchor) cell = sheet._cells.GetValueOrDefault(anchor);
            if (cell?.Entry is not { IsFormula: true } entry) return false;
            return entry.Unread is not null || (stands.TryGetValue(cell.Address, out var reached) ? reached : cell.ReadsUnread);
        }

        public IEnumerable<CellAddress> NonBlankIn(Area area) =>
            sheet.CellsIn(area).Where(a => Read(a) is not null).Order();

        public bool IsRowHidden(int row) => sheet.HiddenRows.Has(row);

        public bool IsRowFiltered(int row) => sheet.FilteredRows.Has(row);

        /// <summary>
        /// A Linked Table's column. One a Formula names waits before it is evaluated (<c>Taint</c>);
        /// one <c>INDIRECT</c>'s text names is met here, and waits the same way (ADR-0049, ADR-0124).
        /// </summary>
        public Operand TableColumn(string table, string column)
        {
            var read = sheet.TableColumn(table, column);
            if (read.IsError && read.Scalar!.Value.Error == ErrorValue.GettingData && reads.Met != ErrorValue.Circ) reads.Met = ErrorValue.GettingData;
            if (sheet.ColumnHoldsRefusal(table, column)) reads.MetRefusal = true;
            return read;
        }

        public bool IsLinkedTable(string name) => sheet.LinkedStates.ContainsKey(name);

        public (string Sheet, SheetTables.Cells Cells)? SheetTableCells(StructuredReference reference) =>
            sheet.Workbook.TableNamed(reference.Table) is { } table ? (table.Sheet.Name, SheetTables.CellsOf(table, reference, null, null)) : null;

        public Node? FormulaAt(CellAddress address)
        {
            if (sheet._cells.GetValueOrDefault(address) is not { } cell) return null;
            if (cell.Entry is { } entry) return entry.Parsed;
            return cell.SpilledFrom is { } anchor ? sheet._cells.GetValueOrDefault(anchor)?.Entry?.Parsed : null;
        }

        public string? OwnFormulaAt(CellAddress address) => sheet._cells.GetValueOrDefault(address)?.Entry?.Formula;

        public DeclaredCustomFunction? CustomFunction(string name) => sheet.Workbook.CustomFunctionNamed(name);

        public bool TryRunCustom(DeclaredCustomFunction custom, CustomFunctionCall call, out CustomFunctionResult answer, out Exception? thrown) =>
            sheet.Workbook.TryRunCustom(custom, call, out answer, out thrown);

        public void CustomFailed(DeclaredCustomFunction custom, CellAddress? cell, Exception error) =>
            sheet.Workbook.CustomFailed(new CustomFunctionFailure(custom.Name, sheet.Name, cell!.Value, error));

        public void Waits()
        {
            if (reads.Met != ErrorValue.Circ) reads.Met = ErrorValue.GettingData;
        }

        public ICellReader? Resolve(string? sheetName) =>
            sheet.IsThisSheet(sheetName) ? this : other(sheetName!);

        public IReadOnlyList<ICellReader>? ResolveSpan(string first, string last) => span(first, last);

        public DateOnly? Today => sheet.Today;

        public DateTime? Now => sheet._moment;

        public ulong? Draw(CellAddress cell, int place) => sheet.Draw(cell, place);

        /// <summary>
        /// The Anchor's array as this pass computed it, or as it stood. Whether it spills is the last
        /// layout's answer; a layout that changes it changes the Anchor's Value, which recalculates
        /// whatever reads <c>A1#</c> (ADR-0125). A blank reads as the 0 its spilled cell shows.
        /// </summary>
        public Operand Spill(CellAddress anchor)
        {
            Read(anchor);
            var cell = sheet._cells.GetValueOrDefault(anchor);
            ValueArray? array = null;
            if (arrays.TryGetValue(anchor, out var computed)) array = computed;
            else if (cell is not null) array = cell.Array;
            if (array is null || cell is null || cell.SpillBlocked) return Operand.Of(ErrorValue.Ref);
            var shown = new ValueArray(array.Rows, array.Columns);
            for (var r = 0; r < array.Rows; r++)
            {
                for (var c = 0; c < array.Columns; c++) shown[r, c] = array[r, c] ?? Value.FromNumber(0);
            }
            return Operand.OfSpillRange(shown);
        }
    }
}
