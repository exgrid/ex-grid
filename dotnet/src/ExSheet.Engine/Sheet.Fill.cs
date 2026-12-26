using System.Globalization;
using System.Text;
using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>Which way a fill extends its source (ADR-0050): along one axis, away from the source.</summary>
public enum FillDirection
{
    /// <summary>Into the rows below the source.</summary>
    Down,

    /// <summary>Into the columns to the right of the source.</summary>
    Right,

    /// <summary>Into the rows above the source.</summary>
    Up,

    /// <summary>Into the columns to the left of the source.</summary>
    Left,
}

public sealed partial class Sheet
{
    /// <summary>
    /// What a Fill Intent writes, as Excel fills (ADR-0050, item 5), or why it is refused. Each
    /// line along the direction — a column for a vertical fill, a row for a horizontal one — is
    /// filled from its own source cells:
    /// <list type="bullet">
    /// <item>Formulas are copied with their relative References shifted, repeating the source.</item>
    /// <item>Two or more numbers continue as Excel's linear trend: the least-squares line through
    /// them, the source cells left as they are (1, 2 → 3, 4; 1, 3, 4 → 5.67, 7.17, 8.67), held at
    /// 15 significant digits as Excel holds them.</item>
    /// <item>A single date (a number shown in a date format with no time of day) goes on by one day
    /// per cell.</item>
    /// <item>A single number in a line of a fill from whole columns or whole rows goes on by one per
    /// cell, held at 15 significant digits as a trend is: column C filled right from its Heading
    /// gave D1 2 and E1 3 from C1's 1 (observed, the readings of 2026-10-12 (R5)).</item>
    /// <item>The one number of a source of several cells that holds nothing else goes on by one per
    /// repeat of its line, the blanks beside it left blank: C1:C2 with C1 <c>1</c> and C2 empty, filled
    /// right, gave D1:E1 <c>2 3</c>, and columns B:C with B1 <c>1</c> and C1 empty, filled right to E, gave
    /// D1 <c>2</c> and E1 empty (observed, Windows run 18a, fill-handle-axis 4 and 5).</item>
    /// <item>A single number in a line of a source of several cells each of which holds a number is
    /// copied: C1:C2 with C1 <c>1</c> and C2 <c>5</c>, filled right, gave <c>1 1</c> and <c>5 5</c>
    /// (observed, run 18a, 4). Text, booleans, Error Values and blanks are copied, and so is one cell's
    /// number from its handle: C5's 1 down gave 1, 1 (observed, R5's control).</item>
    /// </list>
    /// Anything else is refused, never filled with copies: text Excel would continue (holding a
    /// digit, like <c>Item 1</c>, or a day or month name), two or more dates (Excel may step them
    /// by month or year), a time of day, numbers mixed with anything else but the blanks beside the lone
    /// number above, and a single number in a line of any other source of several cells that is not a
    /// whole axis, which Excel was not read to copy or continue.
    /// Cell Formats are repeated from the source. A fill from whole columns (whole rows) writes each
    /// target column's (row's) format as that column's (row's) own, the level its source column
    /// (row) records, and then the cells that hold something (<see cref="FillPlan.Levels"/>): what
    /// every cell shows is what writing each cell would give it, and a fill a million rows long
    /// costs the rows that hold something. With <paramref name="copyOnly"/>, Excel's fill keys
    /// (Ctrl+D, Ctrl+R): every line is a copy, and no pattern is continued or refused.
    /// </summary>
    internal FillPlan PlanFill(CellRange source, CellRange target, FillDirection direction, bool copyOnly = false)
    {
        var vertical = direction is FillDirection.Down or FillDirection.Up;
        var forward = direction is FillDirection.Down or FillDirection.Right;
        var states = new List<(CellAddress, CellState)>();

        target = FillTargetOf(source, target, direction);
        var adjacent = vertical
            ? target.First.Column == source.First.Column && target.Last.Column == source.Last.Column
              && (forward ? target.First.Row == source.Last.Row + 1 : target.Last.Row == source.First.Row - 1)
            : target.First.Row == source.First.Row && target.Last.Row == source.Last.Row
              && (forward ? target.First.Column == source.Last.Column + 1 : target.Last.Column == source.First.Column - 1);
        if (!adjacent)
        {
            return new FillPlan(new SheetRefusal(SheetRefusalReason.FillShapeNotSupported,
                $"A fill {direction.ToString().ToLowerInvariant()} from {source} extends it along one axis; {target} does not."), states, null, MergedCells);
        }

        var length = vertical ? source.RowCount : source.ColumnCount;
        var count = vertical ? target.RowCount : target.ColumnCount;
        // Lines that run the whole axis: a fill down from whole rows, or across from whole columns.
        var wholeAxis = vertical ? source.IsWholeRows : source.IsWholeColumns;
        var merged = MergedByFill(source, target, vertical, length, out var cut);
        if (cut is not null) return new FillPlan(cut, states, null, MergedCells);
        // One Merged Cell is one cell of the pattern, whatever it spans (ADR-0877).
        var single = source.First == source.Last || MergedCells.At(source.First) == source;
        var held = _cells.Values.Where(c => c.Entry is not null && source.Contains(c.Address)).Take(2).ToList();
        // The source's one Entry, a number: it goes on as a series from a source of several cells.
        var loneNumber = !single && held is [{ Entry.Constant: { Kind: ValueKind.Number } }];
        // Every cell of a source of several cells holds a number, so a line of one cell copies its own.
        var allNumbers = !single && !wholeAxis && Enumerable.Range(0, source.RowCount).All(r => Enumerable.Range(0, source.ColumnCount)
            .All(c => new CellAddress(source.First.Row + r, source.First.Column + c) is var cell
                && (MergedCells.IsCovered(cell) || StateOf(cell).Recorded.Entry?.Constant is { Kind: ValueKind.Number })));
        var lines = LinesToFill(source, target, vertical, wholeAxis);
        // Each line writes every cell along it. Judged before one is planned (ADR-0050 item 10).
        if ((long)lines.Count * count > CellsWritten.Most) return new FillPlan(CellsWritten.Refusal($"Filling {target}"), states, null, MergedCells);
        foreach (var line in lines)
        {
            CellAddress SourceAt(int i) => vertical
                ? new CellAddress(source.First.Row + i, source.First.Column + line)
                : new CellAddress(source.First.Row + line, source.First.Column + i);

            // Position along the axis relative to the source's first cell: 0..length-1 is the
            // source; the target is length.. going forward and ..-1 going back.
            var cells = Enumerable.Range(0, length).Select(i => CarriedState(SourceAt(i))).ToArray();
            // The pattern is the line's cells less the covered ones, which take nothing but a Cell Format (ADR-0877).
            int[] kept = [.. Enumerable.Range(0, length).Where(i => !MergedCells.IsCovered(SourceAt(i)))];
            var rule = FillRule([.. kept.Select(i => cells[i])], place => SourceAt(kept[place]), copyOnly, wholeAxis, single, loneNumber, allNumbers, out var refusal);
            if (refusal is not null) return new FillPlan(refusal, [], null, MergedCells);
            for (var k = 0; k < count; k++)
            {
                var x = forward ? length + k : -1 - k;
                var at = vertical
                    ? new CellAddress(source.First.Row + x, source.First.Column + line)
                    : new CellAddress(source.First.Row + line, source.First.Column + x);
                var i = ((x % length) + length) % length;
                var state = cells[i];
                var place = Array.BinarySearch(kept, i);
                states.Add((at, state with { Entry = place < 0 ? null : rule((x - i) / length * kept.Length + place, place, at) }));
            }
        }
        return new FillPlan(null, states, wholeAxis ? LevelsOf(source, vertical, forward, length, count) : null, merged);
    }

    /// <summary>
    /// What a fill writes: each cell's state, and, for a fill from whole columns or whole rows, the
    /// level each target column (row) records; or why it is refused, and then nothing.
    /// </summary>
    /// <param name="Refusal">Why the fill is refused, or <see langword="null"/>.</param>
    /// <param name="States">Each cell written, its state as the source carries it, not yet settled.</param>
    /// <param name="Levels">For a fill from whole columns (whole rows), the format each target column
    /// (row) records, written before the cells are settled against it; <see langword="null"/> for any
    /// other fill.</param>
    /// <param name="Merged">The Sheet's Merged Cells once it is filled (ADR-0877).</param>
    internal sealed record FillPlan(SheetRefusal? Refusal, List<(CellAddress Address, CellState State)> States, FillLevels? Levels, MergedCells Merged);

    /// <summary>The formats a fill from whole columns (<paramref name="Columns"/>) or whole rows writes on its target's columns (rows), by index.</summary>
    internal sealed record FillLevels(bool Columns, IReadOnlyList<(int Index, AxisFormat Level)> Levels);

    /// <summary>
    /// The level each column (row) of a fill from whole columns (whole rows) takes: the one recorded
    /// on the source column (row) it repeats, empty where that records none. Every cell of the column
    /// is filled, and each holding nothing in the source carries its row's format over that column's,
    /// so the column's format written as the target column's own shows in every such cell what writing
    /// the cell would. The source's formats are the levels', not the cells', so nothing a cell records
    /// is lost: the lines holding a cell are written cell by cell after it.
    /// </summary>
    private FillLevels LevelsOf(CellRange source, bool vertical, bool forward, int length, int count)
    {
        var along = vertical ? _rowFormats : _columnFormats;
        var first = vertical ? source.First.Row : source.First.Column;
        var levels = new List<(int, AxisFormat)>(count);
        for (var k = 0; k < count; k++)
        {
            var x = forward ? length + k : -1 - k;
            var i = ((x % length) + length) % length;
            levels.Add((first + x, along.GetValueOrDefault(first + i)));
        }
        return new FillLevels(Columns: !vertical, levels);
    }

    /// <summary>
    /// Does a fill planned with levels (<see cref="FillPlan.Levels"/>): the target columns' (rows')
    /// formats first, then each cell's state settled against them, as one step that undoes both.
    /// </summary>
    /// <summary>The cells a fill writes: <paramref name="target"/> may be given as the extension alone, or as the whole extended range.</summary>
    internal static CellRange FillTargetOf(CellRange source, CellRange target, FillDirection direction)
    {
        if (!target.Contains(source.First) || !target.Contains(source.Last) || target == source) return target;
        var vertical = direction is FillDirection.Down or FillDirection.Up;
        return direction is FillDirection.Down or FillDirection.Right
            ? new CellRange(vertical ? new CellAddress(source.Last.Row + 1, target.First.Column) : new CellAddress(target.First.Row, source.Last.Column + 1), target.Last)
            : new CellRange(target.First, vertical ? new CellAddress(source.First.Row - 1, target.Last.Column) : new CellAddress(target.Last.Row, source.First.Column - 1));
    }

    internal SheetStep DoFillWithLevels(FillPlan plan)
    {
        var levels = plan.Levels!;
        var addresses = plan.States.Select(p => p.Address).Distinct().ToList();
        var before = Record(addresses);
        var rowsBefore = new Dictionary<int, AxisFormat>(_rowFormats);
        var columnsBefore = new Dictionary<int, AxisFormat>(_columnFormats);
        var rowsAfter = new Dictionary<int, AxisFormat>(_rowFormats);
        var columnsAfter = new Dictionary<int, AxisFormat>(_columnFormats);
        foreach (var (index, level) in levels.Levels)
        {
            var along = levels.Columns ? columnsAfter : rowsAfter;
            // On a Protected Sheet the target keeps the Locked its own level records, as its cells keep theirs (ADR-0650).
            SetAxis(along, index, IsProtected ? level with { Locked = along.GetValueOrDefault(index).Locked } : level);
        }
        var change = PutLevelsAndCells(rowsAfter, columnsAfter, plan.States, settle: true);
        var after = Record(addresses);
        return new SheetStep(this, change,
            s => s.PutLevelsAndCells(rowsBefore, columnsBefore, before, settle: false),
            s => s.PutLevelsAndCells(rowsAfter, columnsAfter, after, settle: false));
    }

    /// <summary>
    /// Puts the row and column levels as given, then the cells, each settled against those levels
    /// when <paramref name="settle"/>, as one change: a level shows in the cells that hold nothing
    /// too, which the change says.
    /// </summary>
    private SheetChange PutLevelsAndCells(
        Dictionary<int, AxisFormat> rows, Dictionary<int, AxisFormat> columns,
        IEnumerable<(CellAddress Address, CellState State)> cells, bool settle)
    {
        var rowsNow = _rowFormats;
        var columnsNow = _columnFormats;
        _rowFormats = new Dictionary<int, AxisFormat>(rows);
        _columnFormats = new Dictionary<int, AxisFormat>(columns);
        var affected = new SortedSet<int>(RowsAffectedByAxes(rowsNow, columnsNow));
        var levels = LevelsDiffer(rowsNow, columnsNow);
        var change = Restore(settle ? Settle(cells) : cells);
        if (affected.Count == 0 && !levels) return change;
        affected.UnionWith(change.Rows);
        return new SheetChange(change.ValueChanges, change.Recalculated, [.. affected], reformatsUnnamedRows: levels);
    }

    /// <summary>
    /// The lines of a fill that can write anything, ascending: a column for a vertical fill, a row
    /// for a horizontal one, counted from the source's first. Every other line is blank in the source
    /// and the target alike, with no cell recorded and no row or column format over any of its cells,
    /// so its source carries the default format and no Entry, and the state written over each target
    /// cell settles to nothing over a cell that records nothing: it changes nothing, refuses nothing
    /// and is left out. What is written is therefore what filling every line would write, and a fill
    /// from whole columns, a million lines, costs the lines that hold something (ADR-0050, item 5: a
    /// whole column's handle stands beside its Heading).
    ///
    /// <para>A fill whose lines run the whole axis (<paramref name="wholeAxis"/>) writes the formats
    /// along it on the target columns (rows) themselves (<see cref="LevelsOf"/>), so a line holding no
    /// cell carries its row's format over the source column's, and shows the same over the target
    /// column once that holds the source's: it is left out whatever formats lie along or across it,
    /// and the lines are those holding a cell.</para>
    /// </summary>
    private List<int> LinesToFill(CellRange source, CellRange target, bool vertical, bool wholeAxis)
    {
        var lines = vertical ? source.ColumnCount : source.RowCount;
        // The span across the lines, and the span along them that the source and the target cover.
        var firstLine = vertical ? source.First.Column : source.First.Row;
        var alongFirst = Math.Min(vertical ? source.First.Row : source.First.Column, vertical ? target.First.Row : target.First.Column);
        var alongLast = Math.Max(vertical ? source.Last.Row : source.Last.Column, vertical ? target.Last.Row : target.Last.Column);
        var along = vertical ? _rowFormats : _columnFormats;
        var across = vertical ? _columnFormats : _rowFormats;
        // A format on a row (a column) the fill runs along reaches every line: each is filled, unless
        // the fill writes it on the target's own rows (columns).
        if (!wholeAxis && along.Keys.Any(i => i >= alongFirst && i <= alongLast)) return [.. Enumerable.Range(0, lines)];
        var filled = new SortedSet<int>();
        foreach (var i in wholeAxis ? Enumerable.Empty<int>() : across.Keys)
        {
            if (i >= firstLine && i < firstLine + lines) filled.Add(i - firstLine);
        }
        foreach (var address in _cells.Keys)
        {
            var (lineAt, alongAt) = vertical ? (address.Column, address.Row) : (address.Row, address.Column);
            if (lineAt >= firstLine && lineAt < firstLine + lines && alongAt >= alongFirst && alongAt <= alongLast) filled.Add(lineAt - firstLine);
        }
        return [.. filled];
    }

    /// <summary>
    /// The rule for one line: given a position along the axis, the source cell it repeats and its
    /// address, the Entry written there. <paramref name="wholeAxis"/>: the line is one of a fill from
    /// whole columns or whole rows, where a single number goes on by one per cell.
    /// <paramref name="single"/>: the source is one cell, whose number is copied.
    /// <paramref name="loneNumber"/>: the source, of several cells, holds one Entry, a number, which goes
    /// on by one per repeat of its line. <paramref name="allNumbers"/>: every cell of the source, of
    /// several cells and not a whole axis, holds a number, so a line of one copies it.
    /// </summary>
    private Func<int, int, CellAddress, Entry?> FillRule(CellState[] cells, Func<int, CellAddress> sourceAt, bool copyOnly, bool wholeAxis, bool single, bool loneNumber, bool allNumbers, out SheetRefusal? refusal)
    {
        refusal = null;
        Entry? Copy(int x, int i, CellAddress at)
        {
            var from = sourceAt(i);
            return cells[i].Entry is { } entry ? ReferenceShift.Shift(entry, at.Row - from.Row, at.Column - from.Column) : null;
        }
        if (copyOnly) return Copy;

        var numbers = 0;
        var dates = 0;
        for (var i = 0; i < cells.Length; i++)
        {
            var entry = cells[i].Entry;
            if (entry?.Constant is not { } constant) continue;
            if (constant.Kind == ValueKind.Number)
            {
                numbers++;
                var format = cells[i].NumberFormat!;
                if (format.IsDate)
                {
                    if (!format.IsDateOnly || cells.Length > 1)
                    {
                        refusal = Refuse(sourceAt(i), format.IsDateOnly
                            ? "two or more dates, which Excel may step by month or year"
                            : "a time of day, which Excel steps by the hour");
                        return Copy;
                    }
                    dates++;
                }
            }
            else if (constant.Kind == ValueKind.Text && ContinuesAsSeries(constant.Text))
            {
                refusal = Refuse(sourceAt(i), $"'{constant.Text}', text Excel would continue as a series");
                return Copy;
            }
        }

        if (numbers == 0) return Copy;
        if (cells.Length == 1)
        {
            var number = cells[0].Entry!.Constant!.Value.Number;
            if (dates == 1) return (x, _, _) => Series(number + x);
            // A single number is copied from one cell's handle and goes on by one from a whole column's
            // (observed, the readings of 2026-10-12 (R5): C5's 1 down gave 1, 1; column C's 1 right gave
            // 2, 3), and from a source of several cells that holds nothing else (run 18a, 4: C1 1 over an
            // empty C2 right gave 2, 3); among numbers in every cell of the source it is copied (run 18a,
            // 4: C1 1 and C2 5 right gave 1 1, 5 5). Held at 15 significant digits as a trend is held,
            // and counted back by one going up or left: those two are by generalisation.
            if (single || allNumbers) return Copy;
            if (wholeAxis || loneNumber) return (x, _, _) => Series(TrendDigits.Step(number, 1, x));
            refusal = Refuse(sourceAt(0), "a single number in a line of a source of several cells, which Excel was not read to copy or continue there");
            return Copy;
        }
        if (loneNumber && numbers == 1 && dates == 0)
        {
            // The source's one number and the blanks beside it in its line: the number goes on by one per
            // repeat of the line, and the blanks stay blank (run 18a, 5: B1 1 and an empty C1 of
            // columns B:C, right to E, gave D1 2 and an empty E1). Counted back by one going up or left,
            // by generalisation.
            var at = Array.FindIndex(cells, c => c.Entry is not null);
            var number = cells[at].Entry!.Constant!.Value.Number;
            var length = cells.Length;
            return (x, i, _) => i == at ? Series(TrendDigits.Step(number, 1, (int)Math.Floor((double)x / length))) : null;
        }
        if (numbers != cells.Length)
        {
            refusal = Refuse(sourceAt(Array.FindIndex(cells, c => c.Entry?.Constant is { Kind: ValueKind.Number })), "numbers mixed with other cells, which Excel continues in ways ExSheet does not yet");
            return Copy;
        }

        // Excel's linear trend: the least-squares line through (0, y0) .. (n-1, yn-1).
        var ys = cells.Select(c => c.Entry!.Constant!.Value.Number).ToArray();
        var meanX = (ys.Length - 1) / 2.0;
        var meanY = ys.Average();
        double sxy = 0, sxx = 0;
        for (var i = 0; i < ys.Length; i++)
        {
            sxy += (i - meanX) * (ys[i] - meanY);
            sxx += (i - meanX) * (i - meanX);
        }
        var slope = sxy / sxx;
        // Excel stores a trend at 15 significant digits (observed, verification/2026-09-27-windows-excel
        // item 4): the step and the cell next to the source are the line's, each rounded so, and
        // every further cell is that cell plus the step, counted exactly and rounded so. 1, 2, 4
        // gives 5.33333333333333, 6.83333333333333, ...; 0.1, 0.2, 0.4 gives ..., 0.983333333333333,
        // where rounding the line's own double at each cell would give 0.983333333333334.
        var step = TrendDigits.Round(slope);
        var ahead = TrendDigits.Round(meanY + slope * (ys.Length - meanX));
        var behind = TrendDigits.Round(meanY + slope * (-1 - meanX));
        return (x, _, _) => Series(x >= 0 ? TrendDigits.Step(ahead, step, x - ys.Length) : TrendDigits.Step(behind, -step, -1 - x));

        static Entry Series(double number) =>
            Entry.FromValue(double.IsFinite(number) ? Value.FromNumber(number) : Value.FromError(ErrorValue.Num));
    }

    /// <summary>Excel's 15 significant digits, for a fill's linear trend (ADR-0050, ticket 15).</summary>
    internal static class TrendDigits
    {
        private const int Digits = 15;

        /// <summary><paramref name="number"/> rounded to 15 significant digits, as the nearest double.</summary>
        public static double Round(double number) => Formulas.Arithmetic.AtFifteenDigits(number);

        /// <summary>
        /// <paramref name="first"/> plus <paramref name="count"/> steps, rounded to 15 significant
        /// digits. Both are already at 15 digits, so the sum is counted exactly in decimal where
        /// decimal holds it; outside decimal's range it is counted in doubles.
        /// </summary>
        public static double Step(double first, double step, int count)
        {
            if (count == 0) return first;
            if (Exact(first) is { } a && Exact(step) is { } s)
            {
                var sum = a + count * s;
                // Through text, which double.Parse rounds correctly to the nearest double.
                if (Inside(sum)) return double.Parse(RoundDecimal(sum).ToString(CultureInfo.InvariantCulture), CultureInfo.InvariantCulture);
            }
            return Round(first + count * step);
        }

        private static decimal? Exact(double number)
        {
            if (!Inside(number)) return null;
            return number == 0 ? 0m : decimal.Parse(Round(number).ToString("E" + (Digits - 1).ToString(CultureInfo.InvariantCulture), CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture);
        }

        // Decimal keeps 15 significant digits from 1e-13 (its 28 places) up to 1e15 (a whole number of 15 digits).
        private static bool Inside(double number) => number == 0 || (Math.Abs(number) >= 1e-13 && Math.Abs(number) < 1e15);

        private static bool Inside(decimal number) => number == 0 || (Math.Abs(number) >= 1e-13m && Math.Abs(number) < 1e15m);

        private static decimal RoundDecimal(decimal number)
        {
            if (number == 0) return 0;
            var magnitude = 0;
            for (var a = Math.Abs(number); a >= 10; a /= 10) magnitude++;
            for (var a = Math.Abs(number); a < 1; a *= 10) magnitude--;
            return Math.Round(number, Digits - 1 - magnitude, MidpointRounding.AwayFromZero);
        }
    }

    private static SheetRefusal Refuse(CellAddress at, string what) =>
        new(SheetRefusalReason.FillPatternNotSupported, $"{at} holds {what}; ExSheet refuses the fill rather than fill it with copies.");

    /// <summary>
    /// Text Excel's fill would not simply copy: text holding a digit (Excel steps the number in
    /// it) and the day and month names of its built-in lists, in English and in the Sheet's culture.
    /// A name is recognised in either case, composed or decomposed, and through the invisible
    /// characters a paste can carry: a name in doubt is refused rather than copied. The comparison
    /// is the engine's own, not the platform's collation, so that it answers alike everywhere.
    /// </summary>
    private bool ContinuesAsSeries(string text)
    {
        if (text.Any(char.IsDigit)) return true;
        // No list name holds half of a character, and normalising one alone throws.
        if (text.Any(char.IsSurrogate)) return false;
        var key = ListKey(text.Trim());
        return ListNames.Value.Contains(key) || (_cultureListNames ??= CultureListNames(Culture)).Contains(key);
    }

    /// <summary>A list name as it is compared: composed, its invisible characters dropped, in upper case.</summary>
    private static string ListKey(string name)
    {
        var composed = name.Normalize(NormalizationForm.FormC);
        var visible = new StringBuilder(composed.Length);
        foreach (var c in composed)
        {
            // A soft hyphen, the zero-width space, joiners and the word joiner, and the byte order mark.
            if (c is '\u00AD' or '\u200B' or '\u200C' or '\u200D' or '\u2060' or '\uFEFF') continue;
            visible.Append(c);
        }
        return visible.ToString().ToUpperInvariant();
    }

    private HashSet<string>? _cultureListNames;

    private static readonly Lazy<HashSet<string>> ListNames = new(() => CultureListNames(CultureInfo.InvariantCulture));

    private static HashSet<string> CultureListNames(CultureInfo culture)
    {
        var format = culture.DateTimeFormat;
        return new HashSet<string>(
            format.DayNames.Concat(format.AbbreviatedDayNames).Concat(format.MonthNames).Concat(NumberFormat.AbbreviatedMonthNamesOf(culture)).Where(n => n.Length > 0).Select(ListKey),
            StringComparer.Ordinal);
    }
}
