using System.Globalization;

namespace ExSheet.Engine;

/// <summary>
/// The Sheets ExSheet holds, in order, under one culture, with one dependency graph across them
/// (CONTEXT.md, ADR-0331). A Formula on one Sheet reads another's cells by qualifying a Reference
/// with its name (<c>=Sheet2!A1</c>), and a change on any Sheet recalculates what depends on it on
/// every Sheet, publishing the new Values only when that whole recalculation has completed
/// (ADR-0047). Linked Tables are declared on the Workbook, and read from any of its Sheets.
/// </summary>
/// <remarks>Not thread-safe: one Workbook is changed and read from one thread at a time.</remarks>
public sealed partial class Workbook
{
    private readonly List<Sheet> _sheets = [];

    /// <summary>What a Workbook operation under way has changed on the Sheets it did not start on; <see langword="null"/> when none is under way.</summary>
    private Dictionary<Sheet, List<SheetChange>>? _collected;

    /// <summary>Whether the Workbook operation under way has changed which Sheets the Workbook holds, their order or their names.</summary>
    private bool _reshaped;

    /// <summary>
    /// How many Sheets the Workbook has made since it was created or opened, which numbers a new Sheet
    /// (<see cref="NextSheetNumber"/>), as Excel's count does: an opened one has made none, as Excel's opened
    /// workbook has not (a document records no count, as an <c>.xlsx</c> records none). A new one has made the
    /// Sheets it starts with, as Excel's new workbook has made its Sheet1; that a Workbook created with other
    /// names has made those is ExSheet's reading, which no run has asked.
    /// </summary>
    private int _sheetsMade;

    /// <summary>
    /// Creates a Workbook of empty Sheets named <paramref name="sheetNames"/>, in that order, whose
    /// constants are read and whose Values are shown under <paramref name="culture"/> (ADR-0048).
    /// </summary>
    /// <exception cref="ArgumentException">
    /// No name is given, a name is not one a Sheet can have (<see cref="Sheet.IsValidName"/>), or two
    /// names are the same without regard to case, as Excel compares them.
    /// </exception>
    public Workbook(CultureInfo culture, IEnumerable<string> sheetNames)
    {
        ArgumentNullException.ThrowIfNull(culture);
        ArgumentNullException.ThrowIfNull(sheetNames);
        Culture = CultureInfo.ReadOnly(HeldCulture.Of(culture));
        foreach (var name in sheetNames)
        {
            ArgumentNullException.ThrowIfNull(name, nameof(sheetNames));
            Sheet.CheckName(name, nameof(sheetNames));
            if (Find(name) is not null) throw new ArgumentException($"Two Sheets cannot both be named '{name}'.", nameof(sheetNames));
            _sheets.Add(new Sheet(this, name));
        }
        if (_sheets.Count == 0) throw new ArgumentException("A Workbook holds at least one Sheet.", nameof(sheetNames));
        _shown = _sheets[0];
        _sheetsMade = _sheets.Count;
    }

    /// <summary>
    /// Creates a Workbook of one empty Sheet, <c>Sheet1</c>, whose constants are read and whose Values
    /// are shown under <paramref name="culture"/> (ADR-0048, ADR-0331).
    /// </summary>
    public Workbook(CultureInfo culture)
        : this(culture, [Sheet.DefaultName])
    {
    }

    /// <summary>The Workbook of one Sheet a Sheet created on its own belongs to.</summary>
    internal Workbook(Sheet only)
    {
        Culture = only.Culture;
        _sheets.Add(only);
        _shown = only;
        _sheetsMade = 1;
    }

    /// <summary>
    /// Opens a Workbook Document: a Workbook in the document's culture, with its Sheets in order, the
    /// Sheet it shows shown, its Linked Tables declared and waiting for their first snapshot, and each
    /// Sheet's Entries, Cell Formats and column widths, with every Value computed again (ADR-0048,
    /// ADR-0049, ADR-0331). The culture of the thread that opens it plays no part.
    /// </summary>
    public static Workbook Open(WorkbookDocument document)
    {
        ArgumentNullException.ThrowIfNull(document);
        var workbook = new Workbook(SheetDocument.ResolveCulture(document.Culture), document.Sheets.Select(s => s.Name));
        workbook.NormalFont = document.NormalFont;
        // Declared before any Formula is computed: a reader shows #GETTING_DATA, never #NAME? (ADR-0049).
        foreach (var table in document.LinkedTables) workbook._sheets[0].Declare(table.Name, table.Columns, table.KeyColumns);
        for (var i = 0; i < document.Sheets.Count; i++) workbook._sheets[i].OpenFormats(document.Sheets[i]);
        workbook.OpenNames(document.Names);
        for (var i = 0; i < document.Sheets.Count; i++) workbook.OpenTables(workbook._sheets[i], document.Sheets[i]);
        for (var i = 0; i < document.Sheets.Count; i++) workbook._sheets[i].OpenEntries(document.Sheets[i]);
        workbook._shown = workbook.Find(document.Shown)!;
        workbook.Opened();
        return workbook;
    }

    /// <summary>
    /// Opens a Sheet Document as a Workbook of that one Sheet: its culture, its name, its Linked Tables
    /// declared and waiting for their first snapshot, and its Entries, Cell Formats and column widths,
    /// with every Value computed again (ADR-0048, ADR-0049, ADR-0331). The culture of the thread that
    /// opens it plays no part.
    /// </summary>
    public static Workbook Open(SheetDocument document) => Sheet.Open(document).Workbook;

    /// <summary>
    /// The Sheet named <paramref name="sheet"/> as a Sheet Document: the Workbook's culture, the Sheet's
    /// name, the Linked Tables' declarations, its Entries, the Cell Formats recorded on its columns, rows
    /// and cells, and the widths set on its columns — never its Values, nor a table's rows (ADR-0046,
    /// ADR-0047, ADR-0048, ADR-0049, ADR-0071). A Reference to another Sheet is kept as it is written,
    /// so opened on its own it reads <c>#REF!</c>.
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    public SheetDocument ToDocument(string sheet) => Named(sheet).ToDocument();

    /// <summary>
    /// The Workbook as a Workbook Document: its culture, the Sheet shown, its Linked Tables'
    /// declarations, and each Sheet as <see cref="Sheet.ToDocument()"/> records one, in order — never a
    /// Value, nor a table's rows (ADR-0331).
    /// </summary>
    public WorkbookDocument ToDocument() =>
        new(Culture.Name, _shown.Name, _sheets[0].TableDeclarations, [.. _sheets.Select(s => s.ToDocument([]))], Names) { NormalFont = NormalFont };

    private Sheet _shown;

    /// <summary>
    /// The Sheet shown: the one whose tab is selected (ADR-0331). Showing another Sheet changes nothing
    /// a step records; the Workbook Document records which Sheet is shown.
    /// </summary>
    /// <exception cref="ArgumentException">The Sheet is not one of this Workbook's, or it is hidden (ADR-0735).</exception>
    public Sheet Shown
    {
        get => _shown;
        set
        {
            ArgumentNullException.ThrowIfNull(value);
            if (!_sheets.Contains(value)) throw new ArgumentException("The Sheet is not one of this Workbook's.", nameof(value));
            _shown = value.IsHidden ? throw new ArgumentException($"The Sheet '{value.Name}' is hidden, and a hidden Sheet is not shown (ADR-0735).", nameof(value)) : value;
        }
    }

    /// <summary>The Workbook's declared culture, which every one of its Sheets reads and shows under (ADR-0048, ADR-0331).</summary>
    public CultureInfo Culture { get; }

    /// <summary>
    /// The typeface and the size of text whose Font names neither (<c>CONTEXT.md</c>, Normal Font; ADR-0875): Calibri 11, unless
    /// the document the Workbook was opened from says otherwise.
    /// </summary>
    public NormalFont NormalFont { get; internal set; } = NormalFont.Default;

    /// <summary>
    /// The Sheets, in the order their tabs stand. Change one through <see cref="Do(string, SheetEdit)"/>: a change made on
    /// the Sheet itself recalculates the whole Workbook too, but reports only what it changed on that Sheet.
    /// </summary>
    public IReadOnlyList<Sheet> Sheets => _sheets;

    /// <summary>The Sheet named <paramref name="name"/>, without regard to case, as a Reference's qualifier names one; <see langword="null"/> when none is.</summary>
    public Sheet? Find(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        foreach (var sheet in _sheets)
        {
            if (string.Equals(sheet.Name, name, StringComparison.OrdinalIgnoreCase)) return sheet;
        }
        return null;
    }

    /// <summary>The Linked Tables declared, in the order they were first declared (ADR-0049).</summary>
    public IReadOnlyList<LinkedTable> LinkedTables => _sheets[0].LinkedTables;

    /// <summary>
    /// The current snapshot of the Linked Table named <paramref name="name"/>, without regard to case, column by column in
    /// the order the columns are declared, each holding one Value per row (<see langword="null"/> for a blank), as its Formulas
    /// read it; <see langword="null"/> while it waits (<see cref="LinkedTable.IsWaiting"/>). It is the snapshot as it stands,
    /// read only, and is not changed by a later one, which replaces it whole. A file written from the Workbook writes it
    /// (ADR-0330 §6).
    /// </summary>
    /// <param name="name">The declared table's name.</param>
    /// <exception cref="InvalidOperationException">No table of that name is declared.</exception>
    public IReadOnlyList<IReadOnlyList<Value?>>? LinkedTableColumns(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        if (!LinkedStates.TryGetValue(name, out var table)) throw new InvalidOperationException($"No Linked Table named '{name}' is declared.");
        return table.Data is { } data ? Array.AsReadOnly(data) : null;
    }

    /// <summary>The Linked Tables' state, which every Sheet of the Workbook reads (ADR-0331).</summary>
    internal Dictionary<string, Sheet.TableState> LinkedStates { get; } = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// Does <paramref name="edit"/> on the Sheet named <paramref name="sheet"/> as one operation, and
    /// returns the step that undoes it (ADR-0048, ADR-0331). A refused or unreadable operation
    /// changes nothing and returns no step.
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    /// <exception cref="SheetRefusedException">The Sheet refuses the operation (<see cref="Check"/> says why).</exception>
    /// <exception cref="FormulaSyntaxException">A typed Formula cannot be read.</exception>
    /// <exception cref="ArgumentOutOfRangeException">A Sheet is moved or copied to a place the Workbook does not have.</exception>
    public WorkbookStep Do(string sheet, SheetEdit edit)
    {
        var target = Named(sheet);
        ArgumentNullException.ThrowIfNull(edit);
        if (edit is SheetEdit.WorkbookEdit sheetsEdit)
        {
            if (sheetsEdit.Check(this, target) is { } refusal) throw new SheetRefusedException(refusal);
            SheetEdit.WorkbookEdit.Done? done = null;
            var change = Collecting(() =>
            {
                var (result, followed) = FollowingTables(target, edit, () => sheetsEdit.Apply(this, target));
                done = result;
                if (followed is null) return (result.Sheet, result.Change);
                done = result with
                {
                    Undo = () => AsOneChange(() =>
                    {
                        Collect(target, followed.Undo());
                        return result.Undo();
                    }),
                    Redo = () => AsOneChange(() =>
                    {
                        var again = result.Redo();
                        Collect(target, followed.Redo());
                        return again;
                    }),
                };
                Collect(target, followed.Change);
                return (result.Sheet, result.Change);
            });
            return new WorkbookStep(done!.Sheet, change, () => Collecting(done.Sheet, done.Undo), () => Collecting(done.Sheet, done.Redo), []);
        }
        SheetStep? step = null;
        var made = Collecting(target, () => (step = target.Do(edit)).Change);
        return new WorkbookStep(target, made, () => Collecting(target, step!.Undo), () => Collecting(target, step!.Redo), edit.Ranges);
    }

    /// <summary>
    /// Does several edits, each on the Sheet it names, as one operation, and returns the one step that
    /// undoes them all (ADR-0048, ADR-0331 §3): a Replace All over the Workbook (ADR-0332 §5) is one step
    /// on the undo stack and one change (ADR-0180), however many Sheets it writes on. The edits are done in
    /// the order given and undone in the reverse. Every edit is checked before any is done, and one that
    /// cannot be done — refused, or a typed Formula that cannot be read — leaves the Workbook as it was:
    /// the edits done before it are put back, and the count of changes with them. A Sheet operation
    /// (adding, renaming, moving, copying or deleting a Sheet) is done alone, with
    /// <see cref="Do(string, SheetEdit)"/>.
    /// <para>Each edit is recalculated across the Workbook as it is done, before the next, and so is each
    /// as it is undone or redone: the operation is not one recalculation but one per edit, its change
    /// reporting them together once the last has completed. The Values it names are the last
    /// recalculation's.</para>
    /// </summary>
    /// <param name="edits">The edits, each with the name of the Sheet it is done on; at least one.</param>
    /// <exception cref="ArgumentException">No edit is given, a Sheet operation is among them, or no Sheet of
    /// the Workbook is named as one of them names it.</exception>
    /// <exception cref="SheetRefusedException">A Sheet refuses its edit (<see cref="Check"/> says why); nothing changed.</exception>
    /// <exception cref="FormulaSyntaxException">A typed Formula cannot be read; nothing changed.</exception>
    public WorkbookStep Do(IReadOnlyList<(string Sheet, SheetEdit Edit)> edits)
    {
        ArgumentNullException.ThrowIfNull(edits);
        if (edits.Count == 0) throw new ArgumentException("An operation is at least one edit.", nameof(edits));
        var targets = new Sheet[edits.Count];
        for (var i = 0; i < edits.Count; i++)
        {
            ArgumentNullException.ThrowIfNull(edits[i].Edit, nameof(edits));
            if (edits[i].Edit is SheetEdit.WorkbookEdit)
            {
                throw new ArgumentException("A Sheet operation is done alone, with Do(sheet, edit) (ADR-0331).", nameof(edits));
            }
            targets[i] = Named(edits[i].Sheet);
        }
        for (var i = 0; i < edits.Count; i++)
        {
            if (targets[i].Check(edits[i].Edit) is { } refusal) throw new SheetRefusedException(refusal);
        }
        var first = targets[0];
        var steps = new List<SheetStep>(edits.Count);
        var countBefore = Changes;
        WorkbookChange change;
        try
        {
            change = AsOneChange(() => Collecting(() =>
            {
                for (var i = 0; i < edits.Count; i++)
                {
                    var step = targets[i].Do(edits[i].Edit);
                    steps.Add(step);
                    Collect(targets[i], step.Change);
                }
                return (first, SheetChange.None);
            }));
        }
        catch
        {
            // Put back what was done before the edit that could not be, with the count of changes: the
            // same Entries, seed and count draw the same, so the Workbook is as it was (ADR-0180).
            AsOneChange(() => Collecting(() =>
            {
                for (var i = steps.Count - 1; i >= 0; i--) Collect(steps[i].Sheet, steps[i].Undo());
                return (first, SheetChange.None);
            }));
            if (Changes != countBefore) SetSeed(Seed, countBefore);
            throw;
        }
        return new WorkbookStep(first, change,
            () => AsOneChange(() => Collecting(() =>
            {
                for (var i = steps.Count - 1; i >= 0; i--) Collect(steps[i].Sheet, steps[i].Undo());
                return (first, SheetChange.None);
            })),
            () => AsOneChange(() => Collecting(() =>
            {
                foreach (var step in steps) Collect(step.Sheet, step.Redo());
                return (first, SheetChange.None);
            })),
            // What an undo or a redo selects is on the Sheet acted on first: the smallest range holding what
            // the edits on it changed (ADR-0331 §3, one range selected).
            SheetEdit.Bounding(edits.Where((_, i) => targets[i] == first)
                .SelectMany(e => e.Edit.Ranges).SelectMany(r => new[] { r.First, r.Last })));
    }

    /// <summary>
    /// Protects the Sheet named <paramref name="sheet"/> (<c>CONTEXT.md</c>; ADR-0650): from then on it
    /// refuses a write that covers a Locked cell, and every change to a Cell Format, a column's width and
    /// its rows and columns. Whether that changed anything: <see langword="false"/> for a Sheet protected
    /// already. No Value changes, and nothing is recalculated.
    /// <para>It is not an operation a user undoes, and returns no step. A step made before it may put back
    /// what the Sheet now refuses, so whoever keeps steps drops them here, as ExSheet empties its undo
    /// stack.</para>
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    public bool Protect(string sheet) => Named(sheet).SetProtected(true);

    /// <summary>Takes the protection off the Sheet named <paramref name="sheet"/>, as <see cref="Protect"/> puts it on (ADR-0650).</summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    public bool Unprotect(string sheet) => Named(sheet).SetProtected(false);

    /// <summary>
    /// Freezes the leading <paramref name="rows"/> rows and <paramref name="columns"/> columns of the Sheet
    /// named <paramref name="sheet"/> (<c>CONTEXT.md</c>, Frozen Panes; ADR-0730), 0 and 0 for none: Excel's
    /// Freeze Panes. Whether that changed anything. Nothing a cell holds changes, and nothing is
    /// recalculated. It is not an operation a user undoes, and returns no step; unlike <see cref="Protect"/>,
    /// a step made before it stays good, since the panes change only what is shown. A Protected Sheet may be
    /// frozen.
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    /// <exception cref="ArgumentOutOfRangeException">A count is not from 0 to one less than Excel's edge (1,048,575 rows, 16,383 columns); nothing changed.</exception>
    public bool FreezePanes(string sheet, int rows, int columns)
    {
        var target = Named(sheet);
        Sheet.CheckFrozenPanes(rows, columns);
        return target.SetFrozen(rows, columns);
    }

    /// <summary>
    /// Gives the tab of the Sheet named <paramref name="sheet"/> the colour <paramref name="colour"/>,
    /// <c>#RRGGBB</c> in either case, or takes its colour away when <see langword="null"/> (ADR-0735): Excel's
    /// Tab Color. Whether that changed anything. Nothing a cell holds changes. It is not an operation a user
    /// undoes, and returns no step; a step made before it stays good. A Protected Sheet may be coloured, as
    /// Excel's may.
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>, or the colour is not <c>#RRGGBB</c>; nothing changed.</exception>
    public bool SetTabColour(string sheet, string? colour)
    {
        var target = Named(sheet);
        var upper = colour?.ToUpperInvariant();
        if (upper is not null && !SheetDocument.IsTabColour(upper)) throw new ArgumentException($"'{colour}' is not a tab colour: give #RRGGBB.", nameof(colour));
        return target.SetTabColour(upper);
    }

    /// <summary>
    /// Hides the Sheet named <paramref name="sheet"/> (ADR-0735): its tab is not drawn and it is not shown, as
    /// Excel's Hide on a tab does. Whether that changed anything. Its cells, and every Formula that reads them,
    /// are as they were. Where it was the Sheet shown, the next Sheet not hidden after it is shown, or the one
    /// before where none is. It is not an operation a user undoes, and returns no step; a step made before it
    /// stays good.
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    /// <exception cref="SheetRefusedException">It is the only Sheet not hidden (<see cref="SheetRefusalReason.LastSheet"/>), since a Workbook shows one; nothing changed.</exception>
    public bool HideSheet(string sheet)
    {
        var target = Named(sheet);
        if (target.IsHidden) return false;
        if (_sheets.TrueForAll(other => other == target || other.IsHidden))
        {
            throw new SheetRefusedException(new SheetRefusal(SheetRefusalReason.LastSheet, $"'{target.Name}' is the only Sheet shown, and a Workbook shows at least one."));
        }
        target.SetSheetHidden(true);
        if (_shown == target) _shown = ShownNear(_sheets.IndexOf(target));
        return true;
    }

    /// <summary>
    /// Shows the Sheet named <paramref name="sheet"/> again, hidden by <see cref="HideSheet"/> (ADR-0735): its tab is
    /// drawn in its place. Whether that changed anything. Which Sheet is shown is not changed; set <see cref="Shown"/> for that.
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    public bool ShowSheet(string sheet) => Named(sheet).SetSheetHidden(false);

    /// <summary>
    /// The Sheet not hidden at <paramref name="index"/> or after it, or the nearest before it where none is: which a
    /// Workbook shows when the one it showed there is hidden or taken out (ADR-0735 section 3).
    /// </summary>
    private Sheet ShownNear(int index) =>
        _sheets.Skip(index).FirstOrDefault(sheet => !sheet.IsHidden)
        ?? _sheets.Take(index).LastOrDefault(sheet => !sheet.IsHidden)
        ?? throw new InvalidOperationException("Internal: a Workbook keeps one Sheet not hidden.");

    /// <summary>
    /// Hides <paramref name="count"/> rows from <paramref name="start"/> (0-based) on the Sheet named
    /// <paramref name="sheet"/> (<c>CONTEXT.md</c>, Hidden Rows and Columns; ADR-0731), as Excel's Hide on the
    /// Row Heading does: rows already hidden among them stay hidden. Nothing a cell holds changes; the Formulas
    /// that call SUBTOTAL or AGGREGATE, on every Sheet, are computed again, with what reads them, since some pass
    /// over hidden rows. It returns no step: it is not an operation a user undoes, and a step made before it
    /// stays good (ADR-0731 section 1). The change is none when nothing was hidden that was not.
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The rows are not a run inside Excel's 1,048,576, or would leave no row shown; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">The Sheet is protected (ADR-0650): its rows and columns stay as they are, and nothing changed.</exception>
    public WorkbookChange HideRows(string sheet, int start, int count) => Hide(sheet, Formulas.SheetAxis.Rows, start, count, hide: true);

    /// <summary>Shows <paramref name="count"/> rows from <paramref name="start"/> on the Sheet named <paramref name="sheet"/> (ADR-0731): Excel's Unhide; as <see cref="HideRows"/>.</summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The rows are not a run inside Excel's 1,048,576; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">The Sheet is protected (ADR-0650): its rows and columns stay as they are, and nothing changed.</exception>
    public WorkbookChange UnhideRows(string sheet, int start, int count) => Hide(sheet, Formulas.SheetAxis.Rows, start, count, hide: false);

    /// <summary>
    /// Hides <paramref name="count"/> columns from <paramref name="start"/> (0-based) on the Sheet named
    /// <paramref name="sheet"/> (ADR-0731); as <see cref="HideRows"/>, inside Excel's 16,384 columns. No Formula
    /// passes over a hidden column, so nothing is computed again.
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The columns are not a run inside Excel's 16,384, or would leave no column shown; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">The Sheet is protected (ADR-0650): its rows and columns stay as they are, and nothing changed.</exception>
    public WorkbookChange HideColumns(string sheet, int start, int count) => Hide(sheet, Formulas.SheetAxis.Columns, start, count, hide: true);

    /// <summary>Shows <paramref name="count"/> columns from <paramref name="start"/> on the Sheet named <paramref name="sheet"/> (ADR-0731); as <see cref="UnhideRows"/>.</summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The columns are not a run inside Excel's 16,384; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">The Sheet is protected (ADR-0650): its rows and columns stay as they are, and nothing changed.</exception>
    public WorkbookChange UnhideColumns(string sheet, int start, int count) => Hide(sheet, Formulas.SheetAxis.Columns, start, count, hide: false);

    private WorkbookChange Hide(string sheet, Formulas.SheetAxis axis, int start, int count, bool hide)
    {
        var target = Named(sheet);
        var rows = axis == Formulas.SheetAxis.Rows;
        var edge = rows ? Sheet.RowCount : Sheet.ColumnCount;
        var name = rows ? "rows" : "columns";
        if (start < 0 || count < 1 || (long)start + count > edge)
        {
            throw new ArgumentOutOfRangeException(nameof(start), start, $"{count} {name} from {start} are not {name} of a Sheet (ADR-0731).");
        }
        if (target.IsProtected) throw new SheetRefusedException(target.ProtectedRefusal());
        var now = rows ? target.HiddenRows : target.HiddenColumns;
        var after = hide ? now.Hide(start, start + count - 1) : now.Show(start, start + count - 1);
        if (after.HasAll(0, edge - 1))
        {
            throw new ArgumentOutOfRangeException(nameof(count), count, $"Every one of the Sheet's {name} would be hidden; a Sheet shows at least one (ADR-0731).");
        }
        if (!target.SetHidden(axis, after) || !rows) return Collecting(_shown, () => SheetChange.None);
        var readers = new HashSet<SheetCell>(_sheets.SelectMany(each => each.SubtotalReaders));
        return RecalculateReaders(readers);
    }

    /// <summary>
    /// Turns the AutoFilter of the Sheet named <paramref name="sheet"/> on over <paramref name="range"/>, whose first row is its
    /// header and the rest the rows it filters, with no criterion yet; or off, showing every row it left out, when
    /// <see langword="null"/> (<c>CONTEXT.md</c>, AutoFilter; ADR-0733 section 1). A Sheet has one AutoFilter, so one over
    /// another range replaces it. Nothing a cell holds changes, and it returns no step: filtering is not an operation a user
    /// undoes, and a step made before it stays good (ADR-0733 section 3). The Formulas that call SUBTOTAL or AGGREGATE are
    /// computed again where the rows left out change.
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The range is whole rows or whole columns, or a single row; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">The Sheet is protected (ADR-0650); nothing changed.</exception>
    public WorkbookChange SetAutoFilter(string sheet, CellRange? range)
    {
        var target = Named(sheet);
        if (range is { } r && (r.IsWholeColumns || r.IsWholeRows))
        {
            throw new ArgumentOutOfRangeException(nameof(range), r, $"An AutoFilter's range is a table's, a header row and the rows below it; {r} is whole {(r.IsWholeRows ? "rows" : "columns")}.");
        }
        var filter = range is { } given ? SheetAutoFilter.Of(given) : null;
        if (target.IsProtected) throw new SheetRefusedException(target.ProtectedRefusal());
        if (filter is not null && filter.Equals(target.AutoFilter)) return Collecting(_shown, () => SheetChange.None);
        return Filter(target, new AutoFilterState(filter, HiddenPositions.None));
    }

    /// <summary>
    /// Sets <paramref name="criterion"/> on the AutoFilter's column <paramref name="column"/> (0-based on the Sheet) of the
    /// Sheet named <paramref name="sheet"/>, or takes the column's away when <see langword="null"/> (Clear Filter From), and
    /// filters the AutoFilter's rows again by every criterion it holds (ADR-0733 sections 2 and 3): Excel's OK on a column's
    /// filter. A number in a condition's operand is read in the Sheet's culture. As <see cref="SetAutoFilter"/>, it returns no step.
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The Sheet has no AutoFilter, or the column is outside it; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">The Sheet is protected (ADR-0650); nothing changed.</exception>
    public WorkbookChange FilterColumn(string sheet, int column, AutoFilterCriterion? criterion)
    {
        var target = Named(sheet);
        var now = target.AutoFilter ?? throw new ArgumentOutOfRangeException(nameof(sheet), sheet, $"{target.Name} has no AutoFilter to filter by (ADR-0733).");
        var filter = now.With(column, criterion);
        if (target.IsProtected) throw new SheetRefusedException(target.ProtectedRefusal());
        return Filter(target, new AutoFilterState(filter, target.FilteredBy(filter)));
    }

    /// <summary>
    /// Filters the AutoFilter's rows of the Sheet named <paramref name="sheet"/> again by the criteria it holds (ADR-0733
    /// section 3): Excel's Reapply, which an edit does not do. As <see cref="FilterColumn"/>.
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The Sheet has no AutoFilter; nothing changed.</exception>
    /// <exception cref="SheetRefusedException">The Sheet is protected (ADR-0650); nothing changed.</exception>
    public WorkbookChange ReapplyAutoFilter(string sheet)
    {
        var target = Named(sheet);
        var filter = target.AutoFilter ?? throw new ArgumentOutOfRangeException(nameof(sheet), sheet, $"{target.Name} has no AutoFilter to apply again (ADR-0733).");
        if (target.IsProtected) throw new SheetRefusedException(target.ProtectedRefusal());
        return Filter(target, new AutoFilterState(filter, target.FilteredBy(filter)));
    }

    /// <summary>
    /// The value list of the AutoFilter's column <paramref name="column"/> on the Sheet named <paramref name="sheet"/>
    /// (ADR-0733 section 2): the distinct texts its cells show in the rows the other columns' criteria keep, in Sort A to Z's
    /// order, and whether any is blank, which Excel lists last as (Blanks).
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The Sheet has no AutoFilter, or the column is outside it.</exception>
    public AutoFilterChoices AutoFilterValues(string sheet, int column)
    {
        var target = Named(sheet);
        var filter = target.AutoFilter ?? throw new ArgumentOutOfRangeException(nameof(sheet), sheet, $"{target.Name} has no AutoFilter (ADR-0733).");
        if (column < filter.Range.First.Column || column > filter.Range.Last.Column)
        {
            throw new ArgumentOutOfRangeException(nameof(column), column, $"The AutoFilter over {filter.Range} has no column {column}.");
        }
        return target.AutoFilterValuesOf(column);
    }

    private WorkbookChange Filter(Sheet target, AutoFilterState state)
    {
        var before = target.FilteredRows;
        if (!target.SetAutoFilterState(state) || before.Equals(state.Filtered)) return Collecting(_shown, () => SheetChange.None);
        var readers = new HashSet<SheetCell>(_sheets.SelectMany(each => each.SubtotalReaders));
        return RecalculateReaders(readers);
    }

    /// <summary>Whether <see cref="Do(string, SheetEdit)"/> would refuse <paramref name="edit"/> on the Sheet named <paramref name="sheet"/> as it stands, and why; <see langword="null"/> when it would not.</summary>
    /// <exception cref="ArgumentException">No Sheet of the Workbook is named <paramref name="sheet"/>.</exception>
    public SheetRefusal? Check(string sheet, SheetEdit edit) => Named(sheet).Check(edit);

    /// <summary>
    /// The Data Validation (ADR-0773) that <paramref name="typed"/>, entered in the cell, would break, or
    /// <see langword="null"/> where it would break none, whether or not that validation raises its alert. The rule is judged
    /// with the entry in and everything that reads it computed; then the Workbook is as it was, and nothing is reported. An
    /// entry the Sheet would refuse breaks none: <see cref="Do(string, SheetEdit)"/> says why.
    /// </summary>
    /// <exception cref="ArgumentException">No Sheet is named <paramref name="sheet"/>.</exception>
    /// <exception cref="FormulaSyntaxException">A typed Formula cannot be read.</exception>
    public DataValidation? JudgeEntry(string sheet, CellAddress address, string typed)
    {
        var target = Named(sheet);
        if (target.DataValidationAt(address) is not { Rule: not AnyValueRule } validation) return null;
        var edit = SheetEdit.Enter(address, typed);
        if (target.Check(edit) is not null) return null;
        var changes = Changes;
        _trying = true;
        try
        {
            var step = Do(sheet, edit);
            try
            {
                return target.BreaksValidation(address) ? validation : null;
            }
            finally
            {
                step.Undo();
                // The same Entries, seed and count draw the same, so every draw is what it was (ADR-0180).
                if (Changes != changes) SetSeed(Seed, changes);
            }
        }
        finally
        {
            _trying = false;
        }
    }

    /// <summary>
    /// Declares a Linked Table by name and columns (ADR-0049), before any of its rows arrive.
    /// Formulas that read it stop being <c>#NAME?</c> and show <c>#GETTING_DATA</c> until the
    /// first snapshot is pushed, on every Sheet. The declaration is recorded in the document, and a
    /// Workbook opened from one already has it; a table is never undeclared.
    /// <para>Declaring a table again is how a Consumer that declares at start-up meets a document
    /// that already carries the declaration: the same columns, in the same order, with the same key,
    /// change nothing; other columns or another key replace the declaration — the table's shape is
    /// the Consumer's — and drop the rows held so far, so readers wait again and a Formula naming a
    /// column that is gone reads <c>#REF!</c>.</para>
    /// </summary>
    /// <param name="name">
    /// The name Formulas read it by, as Excel names a Table: a letter, <c>_</c> or <c>\</c>, then
    /// letters, digits, <c>_</c> and <c>.</c> (ASCII); not a cell address, not <c>R</c>, <c>C</c> or an
    /// R1C1 address, not <c>TRUE</c> or <c>FALSE</c>; at most 255 characters.
    /// </param>
    /// <param name="columns">The column names: at least one, none empty, no two the same without regard to case.</param>
    /// <param name="key">
    /// The key column, one of <paramref name="columns"/> named without regard to case, or
    /// <see langword="null"/> for none (ADR-0049, 2026-09-30). A row is read by its key
    /// (<c>XLOOKUP</c>), and every snapshot of a keyed table is checked: one in which a key repeats is
    /// refused (<see cref="PushLinkedTable"/>). A table whose rows are told apart by several columns
    /// is declared with all of them as its key (the overload that takes a list).
    /// </param>
    /// <exception cref="ArgumentException">
    /// The name or the columns are not ones a structured reference can name, or the key is not one of
    /// the columns.
    /// </exception>
    public WorkbookChange DeclareLinkedTable(string name, IReadOnlyList<string> columns, string? key = null) =>
        DeclareLinkedTable(name, columns, key is null ? (IReadOnlyList<string>)[] : [key]);

    /// <summary>
    /// Declares a Linked Table whose rows are told apart by the Values of several columns together
    /// (ADR-0058, amended 2026-10-03): a row is read by all of them, and a snapshot in which two rows
    /// hold the same Values in every one of them is refused. Otherwise as the overload that takes one
    /// key column; an empty list declares no key.
    /// </summary>
    /// <param name="name">The name Formulas read it by, as for the overload that takes one key column.</param>
    /// <param name="columns">The column names, as for the overload that takes one key column.</param>
    /// <param name="key">The key's columns, each one of <paramref name="columns"/> named without regard to case, none twice.</param>
    /// <exception cref="ArgumentException">
    /// The name or the columns are not ones a structured reference can name, or a key column is not
    /// one of the columns, or is named twice.
    /// </exception>
    public WorkbookChange DeclareLinkedTable(string name, IReadOnlyList<string> columns, IReadOnlyList<string> key) =>
        Collecting(_sheets[0], () => _sheets[0].DeclareLinkedTable(name, columns, key));

    /// <summary>
    /// Replaces a Linked Table's data with a whole snapshot, in one step (ADR-0049): no
    /// recalculation sees part of one snapshot and part of another, and only the Formulas that
    /// read the table — and what depends on them — recalculate.
    /// <para>A snapshot of a table declared with a key is checked first: no key may appear twice,
    /// compared as <c>XLOOKUP</c>'s exact match compares them, so <c>r-1</c> and <c>R-1</c> are one
    /// key while the number 1 and the text <c>1</c> are two. A blank key is not a key, and any number
    /// of rows may have none; an Error Value matches nothing, and is not compared either.</para>
    /// <para>A <c>#VALUE!</c> read from a cell whose Formula ExSheet refused, because it cannot answer
    /// it as Excel, is taken as it came, and a Formula that reads its column is refused as one that reads
    /// the cell is: no Formula can catch it (ADR-0047; 2026-10-12, decided with the user: a refusal is
    /// never caught, anywhere).</para>
    /// </summary>
    /// <param name="name">The declared table's name.</param>
    /// <param name="rows">The rows, each holding one Value per declared column in order; <see langword="null"/> is a blank.</param>
    /// <exception cref="InvalidOperationException">No table of that name is declared.</exception>
    /// <exception cref="RepeatedKeyException">
    /// A key repeats in the snapshot. It is refused, and the previous snapshot is not kept: the table
    /// waits again, and every Formula that reads it shows <c>#GETTING_DATA</c>
    /// (<see cref="RepeatedKeyException.Change"/> says which cells changed with it).
    /// </exception>
    /// <exception cref="ArgumentException">
    /// A row does not have one Value per column, or holds <c>#GETTING_DATA</c> or <c>#CIRC!</c>, which
    /// are states of a computation and not data. Nothing changes.
    /// </exception>
    public WorkbookChange PushLinkedTable(string name, IEnumerable<IReadOnlyList<Value?>> rows) =>
        Collecting(_sheets[0], () => _sheets[0].PushLinkedTable(name, rows));

    private Sheet Named(string sheet)
    {
        ArgumentNullException.ThrowIfNull(sheet);
        return Find(sheet) ?? throw new ArgumentException($"No Sheet of the Workbook is named '{sheet}'.", nameof(sheet));
    }

    /// <summary>
    /// Runs an operation on <paramref name="sheet"/>, and reports what it changed there together with
    /// what its recalculation changed on every other Sheet.
    /// </summary>
    internal WorkbookChange Collecting(Sheet sheet, Func<SheetChange> operation) => Collecting(() => (sheet, operation()));

    /// <summary>
    /// Runs an operation, and reports what it changed on the Sheet it names together with what its
    /// recalculation changed on every other Sheet, and whether it changed which Sheets the Workbook holds.
    /// </summary>
    internal WorkbookChange Collecting(Func<(Sheet Sheet, SheetChange Change)> operation)
    {
        if (_runningCustom) throw new InvalidOperationException("A Custom Function changes the Workbook while a Formula calls it, which its answer may not depend on (ADR-0843).");
        var outer = _collected;
        var outerReshaped = _reshaped;
        var collected = _collected = [];
        _reshaped = false;
        if (outer is null) _looksMoved = false;
        Sheet sheet;
        bool reshaped;
        try
        {
            (sheet, var change) = operation();
            if (!collected.TryGetValue(sheet, out var own)) collected[sheet] = own = [];
            own.Add(change);
        }
        finally
        {
            reshaped = _reshaped;
            _collected = outer;
            _reshaped = outerReshaped || reshaped;
        }
        if (outer is not null)
        {
            foreach (var (other, changes) in collected)
            {
                if (!outer.TryGetValue(other, out var list)) outer[other] = list = [];
                list.AddRange(changes);
            }
        }
        // A rule that reads beyond a cell's row may show another look on rows the change does not name (ADR-0770 section 3).
        if (outer is null && _looksMoved)
        {
            foreach (var each in _sheets.Where(each => each.LooksReachOtherRows))
            {
                if (!collected.TryGetValue(each, out var list)) collected[each] = list = [];
                list.Add(SheetChange.None.ReformattingUnnamedRows());
            }
        }
        return new WorkbookChange(_sheets
            .Where(collected.ContainsKey)
            .Select(s => (Sheet: s, Change: SheetChange.Merge(collected[s])))
            .Where(p => p.Sheet == sheet || !ReferenceEquals(p.Change, SheetChange.None))
            .ToList(), reshaped);
    }

    /// <summary>Records what a recalculation changed on <paramref name="sheet"/>, which the operation under way did not start on.</summary>
    internal void Collect(Sheet sheet, SheetChange change)
    {
        if (_collected is null || ReferenceEquals(change, SheetChange.None)) return;
        if (!_collected.TryGetValue(sheet, out var list)) _collected[sheet] = list = [];
        list.Add(change);
    }
}

/// <summary>
/// What one change to a Workbook did, Sheet by Sheet, reported after its recalculation has
/// completed: every Value it names is already published, and all of them come from that one
/// recalculation (ADR-0047, ADR-0331) — or, for an operation of several edits, from the last of the
/// recalculations its edits were done with, one after another.
/// </summary>
public sealed class WorkbookChange
{
    private readonly IReadOnlyList<(Sheet Sheet, SheetChange Change)> _changes;

    internal WorkbookChange(IReadOnlyList<(Sheet Sheet, SheetChange Change)> changes, bool changesSheets)
    {
        _changes = changes;
        ChangesSheets = changesSheets;
    }

    /// <summary>
    /// Whether the change added, deleted, renamed, moved or copied a Sheet, so that
    /// <see cref="Workbook.Sheets"/> and the tabs that show them may differ (ADR-0331).
    /// </summary>
    public bool ChangesSheets { get; }

    /// <summary>The Sheets the change reached, in the Workbook's order: the one it was made on, and every other whose Values or formats it changed.</summary>
    public IReadOnlyList<Sheet> Sheets => [.. _changes.Select(c => c.Sheet)];

    /// <summary>What the change did on <paramref name="sheet"/>; a change that changed nothing there for a Sheet it did not reach.</summary>
    public SheetChange For(Sheet sheet)
    {
        ArgumentNullException.ThrowIfNull(sheet);
        foreach (var (s, change) in _changes)
        {
            if (s == sheet) return change;
        }
        return SheetChange.None;
    }
}

/// <summary>
/// One operation a Workbook has done on one of its Sheets, or on several
/// (<see cref="Workbook.Do(IReadOnlyList{ValueTuple{string, SheetEdit}})"/>), as one step of ExSheet's one undo
/// stack (ADR-0048, ADR-0331): undoing it restores what it changed exactly, with one recalculation across the
/// Workbook for each edit it holds; redoing it does it again.
/// </summary>
public sealed class WorkbookStep
{
    private readonly Func<WorkbookChange> _undo;
    private readonly Func<WorkbookChange> _redo;

    internal WorkbookStep(Sheet sheet, WorkbookChange change, Func<WorkbookChange> undo, Func<WorkbookChange> redo, IReadOnlyList<CellRange> ranges)
    {
        Sheet = sheet;
        Change = change;
        Ranges = [.. ranges];
        _undo = undo;
        _redo = redo;
    }

    /// <summary>The Sheet the operation was done on: for a Sheet added or copied, the new Sheet.</summary>
    public Sheet Sheet { get; }

    /// <summary>What doing the operation changed.</summary>
    public WorkbookChange Change { get; }

    /// <summary>
    /// The ranges the operation changed on <see cref="Sheet"/>, the one it acted from first: what an
    /// undo or a redo of it selects, as Excel's do (ADR-0331 §3). The cells an edit or a paste wrote, a
    /// fill's source with what it filled, the ranges a Cell Format was set on, the whole columns a width
    /// was set on, and the whole rows or columns inserted or deleted; for cells named one by one, the
    /// smallest range that holds them. None for an operation on the Sheets themselves (adding, deleting,
    /// renaming, moving or copying one), which changes no cells of its own.
    /// </summary>
    public IReadOnlyList<CellRange> Ranges { get; }

    /// <summary>Whether the step is currently undone.</summary>
    public bool IsUndone { get; private set; }

    /// <summary>Undoes the operation, and says what that changed.</summary>
    /// <exception cref="InvalidOperationException">The step is already undone.</exception>
    public WorkbookChange Undo()
    {
        if (IsUndone) throw new InvalidOperationException("The step is already undone.");
        var change = _undo();
        IsUndone = true;
        return change;
    }

    /// <summary>Does the operation again after <see cref="Undo"/>, and says what that changed.</summary>
    /// <exception cref="InvalidOperationException">The step is not undone.</exception>
    public WorkbookChange Redo()
    {
        if (!IsUndone) throw new InvalidOperationException("Only an undone step can be redone.");
        var change = _redo();
        IsUndone = false;
        return change;
    }
}

/// <summary>A cell of one Sheet of a Workbook: what a recalculation across the Workbook keys its work by (ADR-0331).</summary>
internal readonly record struct SheetCell(Sheet Sheet, CellAddress Address);
