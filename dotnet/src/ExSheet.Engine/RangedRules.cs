using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>A rule over ranges of a Sheet, whose relative References are written for the corner of its ranges taken together.</summary>
internal interface IRangedRule<T> : IEquatable<T> where T : class, IRangedRule<T>
{
    /// <summary>The ranges it applies to, each once.</summary>
    IReadOnlyList<CellRange> Ranges { get; }

    /// <summary>The top-left corner of its ranges taken together.</summary>
    CellAddress Corner { get; }

    /// <summary>Whether what it says of a cell reads all the ranges it applies to.</summary>
    bool ReadsItsRanges { get; }

    /// <summary>This rule over other ranges, asking of each cell what it asked before: its relative References follow the corner.</summary>
    T Over(IReadOnlyList<CellRange> ranges);

    /// <summary>This rule with its Formulas as they are written, for other ranges.</summary>
    T WithRanges(IReadOnlyList<CellRange> ranges);

    /// <summary>This rule with its Formulas' References mapped as a cell's Formula's are; this instance where nothing changed.</summary>
    T Rewritten(Func<Reference, Reference?> map, Func<string, string?>? requalify = null);

    /// <summary>Whether <paramref name="other"/>, wherever it applies, says of a cell what this rule would.</summary>
    bool SaysAs(T other);
}

/// <summary>
/// What the rules of a Sheet that apply to ranges share, its Conditional Formats and its Data Validations: where a rule goes
/// when rows are inserted, cells are pasted over it or a fill extends it, and how its Formulas are held (ADR-0770 section 4,
/// ADR-0773 section 6).
/// </summary>
internal static class RangedRules
{
    /// <summary><paramref name="ranges"/> as given, each once.</summary>
    /// <exception cref="ArgumentException">There is none.</exception>
    public static IReadOnlyList<CellRange> Distinct(IEnumerable<CellRange> ranges, string what)
    {
        ArgumentNullException.ThrowIfNull(ranges);
        IReadOnlyList<CellRange> distinct = [.. ranges.Distinct()];
        return distinct.Count > 0 ? distinct : throw new ArgumentException($"{what} applies to at least one range.", nameof(ranges));
    }

    /// <summary>The top-left corner of <paramref name="ranges"/> taken together.</summary>
    public static CellAddress CornerOf(IReadOnlyList<CellRange> ranges) => new(ranges.Min(range => range.First.Row), ranges.Min(range => range.First.Column));

    /// <summary>
    /// <paramref name="rule"/> after rows or columns are inserted or deleted: its ranges moved, grown and shrunk, the rows
    /// inserted after one it covers taking it, and its Formulas rewritten as a cell's; <see langword="null"/> where no cell is
    /// left, <paramref name="rule"/> itself where nothing changed.
    /// </summary>
    public static T? Restructured<T>(T rule, StructuralEdit edit, Sheet sheet) where T : class, IRangedRule<T>
    {
        List<CellRange> ranges = [.. rule.Ranges.Select(range => Restructured(range, edit)).OfType<CellRange>()];
        if (ranges.Count == 0) return null;
        // The Formulas are written for the cell that stands at the new corner, where it stood before, rewritten, and written
        // for the corner again: a rule over every row keeps its corner where the row inserted there stood nowhere.
        var to = CornerOf(ranges);
        var stood = edit.Inverse.Move(to) ?? to;
        var now = edit.Move(stood) ?? throw new InvalidOperationException("Internal: the cell a rule's corner is read from stays on the Sheet.");
        var after = rule.Over([new CellRange(stood)]).Rewritten(reference => edit.Map(reference, sheet)).WithRanges([new CellRange(now)]).Over(ranges);
        return after.Equals(rule) ? rule : after;
    }

    /// <summary><paramref name="rule"/> without the cells of <paramref name="cut"/>; itself where it covered none, <see langword="null"/> where none is left.</summary>
    public static T? Without<T>(T rule, CellRange cut) where T : class, IRangedRule<T>
    {
        if (!rule.Ranges.Any(range => RangeSet.Overlap(range, cut) is not null)) return rule;
        List<CellRange> ranges = [.. rule.Ranges.SelectMany(range => RangeSet.Minus(range, cut))];
        return ranges.Count == 0 ? null : rule.Over(ranges);
    }

    /// <summary><paramref name="rules"/> with the cells of <paramref name="cuts"/> taken from each; one left with none goes.</summary>
    public static IReadOnlyList<T> Without<T>(IReadOnlyList<T> rules, IReadOnlyList<CellRange> cuts) where T : class, IRangedRule<T> =>
        [.. rules.Select(rule => cuts.Aggregate((T?)rule, (left, cut) => left is null ? null : Without(left, cut))).OfType<T>()];

    /// <summary>
    /// <paramref name="rules"/> after a paste of a block copied from <paramref name="source"/>, with its top-left cell at each
    /// of <paramref name="origins"/>, over the cells of <paramref name="written"/>: the cells written leave the rules they
    /// were under, and take those of the cells copied. A rule judged on each cell is extended where the Sheet has one that
    /// says the same, and goes first where it has none; one that reads its ranges keeps the cells it covered already, and
    /// over the others is a rule of its own.
    /// </summary>
    public static IReadOnlyList<T> AfterPaste<T>(
        IReadOnlyList<T> rules, IReadOnlyList<T> copied, CellRange source, IReadOnlyList<CellAddress> origins, IReadOnlyList<CellRange> written)
        where T : class, IRangedRule<T>
    {
        List<(T, IReadOnlyList<CellRange>)> placed = [];
        foreach (var rule in copied)
        {
            List<CellRange> inside = [.. rule.Ranges.Select(range => RangeSet.Overlap(range, source)).OfType<CellRange>()];
            placed.Add((rule, [.. origins.SelectMany(origin => inside.Select(range => Moved(range, origin.Row - source.First.Row, origin.Column - source.First.Column)))]));
        }
        return Written(rules, placed, written, extending: false);
    }

    /// <summary>
    /// <paramref name="rules"/> after a fill from <paramref name="source"/> over <paramref name="target"/>, which extends it
    /// along one axis: every rule of the source goes on over the cells its own cells are repeated on, and the target's own go.
    /// </summary>
    public static IReadOnlyList<T> AfterFill<T>(IReadOnlyList<T> rules, CellRange source, CellRange target) where T : class, IRangedRule<T>
    {
        var vertical = target.First.Column == source.First.Column && target.Last.Column == source.Last.Column;
        List<(T, IReadOnlyList<CellRange>)> placed = [];
        foreach (var rule in rules)
        {
            List<CellRange> ranges = [.. rule.Ranges.Select(range => RangeSet.Overlap(range, source)).OfType<CellRange>().SelectMany(range => Repeated(range, source, target, vertical))];
            if (ranges.Count > 0) placed.Add((rule, ranges));
        }
        return Written(rules, placed, [target], extending: true);
    }

    /// <summary><paramref name="rules"/> with the cells of <paramref name="written"/> taken from every one of them, then each rule placed takes its ranges: into the rule that says the same, or as a rule before the rest.</summary>
    public static IReadOnlyList<T> Written<T>(
        IReadOnlyList<T> rules, IReadOnlyList<(T Rule, IReadOnlyList<CellRange> Ranges)> placed, IReadOnlyList<CellRange> written, bool extending)
        where T : class, IRangedRule<T>
    {
        if (rules.Count == 0 && placed.Count == 0) return rules;
        var left = rules.Select(rule => written.Aggregate(rule.Ranges, Cut)).ToList();
        List<T> added = [];
        foreach (var (rule, ranges) in placed)
        {
            if (ranges.Count == 0) continue;
            var readsRanges = rule.ReadsItsRanges;
            // Whether it is the very rule a cell came from is told by the ranges it had.
            var own = rules.ToList().FindIndex(was => readsRanges ? was.Equals(rule) : was.SaysAs(rule));
            if (own >= 0 && (extending || !readsRanges))
            {
                left[own] = RangeSet.Joined([.. left[own], .. ranges]);
                continue;
            }
            var others = ranges;
            if (own >= 0)
            {
                // The cells the rule covered before stay in it; the rest are compared among themselves.
                var had = rules[own].Ranges;
                left[own] = RangeSet.Joined([.. left[own], .. ranges.SelectMany(range => had.Select(each => RangeSet.Overlap(each, range)).OfType<CellRange>())]);
                others = had.Aggregate(ranges, Cut);
            }
            if (others.Count > 0) added.Add(rule.Over(RangeSet.Joined(others)));
        }
        for (var i = 0; i < rules.Count; i++)
        {
            if (left[i].Count > 0) added.Add(rules[i].Ranges.SequenceEqual(left[i]) ? rules[i] : rules[i].Over(left[i]));
        }
        return added;
    }

    private static IReadOnlyList<CellRange> Cut(IReadOnlyList<CellRange> ranges, CellRange cut) => [.. ranges.SelectMany(range => RangeSet.Minus(range, cut))];

    private static CellRange Moved(CellRange range, int rows, int columns) =>
        new(new CellAddress(range.First.Row + rows, range.First.Column + columns), new CellAddress(range.Last.Row + rows, range.Last.Column + columns));

    /// <summary>The cells of <paramref name="target"/> a fill gives what the cells of <paramref name="range"/>, a part of <paramref name="source"/>, hold: the source repeated along the fill, on either side of it.</summary>
    private static IEnumerable<CellRange> Repeated(CellRange range, CellRange source, CellRange target, bool vertical)
    {
        int At(CellAddress address) => vertical ? address.Row : address.Column;
        CellRange Across(int first, int last) => vertical
            ? new CellRange(new CellAddress(first, range.First.Column), new CellAddress(last, range.Last.Column))
            : new CellRange(new CellAddress(range.First.Row, first), new CellAddress(range.Last.Row, last));
        if (At(range.First) == At(source.First) && At(range.Last) == At(source.Last))
        {
            yield return Across(At(target.First), At(target.Last));
            yield break;
        }
        var length = vertical ? source.RowCount : source.ColumnCount;
        // The first repeat of the source that reaches the target, wherever it stands before or after the source.
        for (var shift = (int)Math.Floor((At(target.First) - At(source.First)) / (double)length) * length; At(range.First) + shift <= At(target.Last); shift += length)
        {
            var first = Math.Max(At(range.First) + shift, At(target.First));
            var last = Math.Min(At(range.Last) + shift, At(target.Last));
            if (first <= last) yield return Across(first, last);
        }
    }

    /// <summary>
    /// A range after an insertion or a deletion. An insertion inside it, or just past its end, grows it: the rows inserted
    /// take the rule of the row before them, as they take its Cell Format (ADR-0046).
    /// </summary>
    private static CellRange? Restructured(CellRange range, StructuralEdit edit)
    {
        var rows = edit.Axis == SheetAxis.Rows;
        var (first, last) = rows ? (range.First.Row, range.Last.Row) : (range.First.Column, range.Last.Column);
        var edge = edit.Size - 1;
        // A range of every row (column) keeps every row through an edit along them.
        if (first == 0 && last == edge) return range;
        var (from, to) = (first, last);
        if (edit.IsInsert)
        {
            if (first >= edit.Start) from = first + edit.Count;
            if (last >= edit.Start - 1) to = Math.Min(last + edit.Count, edge);
            if (from > edge) return null;
        }
        else
        {
            var end = edit.Start + edit.Count - 1;
            if (first >= edit.Start && last <= end) return null;
            from = first < edit.Start ? first : first > end ? first - edit.Count : edit.Start;
            to = last > end ? last - edit.Count : last >= edit.Start ? edit.Start - 1 : last;
        }
        return rows
            ? new CellRange(new CellAddress(from, range.First.Column), new CellAddress(to, range.Last.Column))
            : new CellRange(new CellAddress(range.First.Row, from), new CellAddress(range.Last.Row, to));
    }
}

/// <summary>A Formula a rule reads: as the engine writes it, and as it is computed before the Defined Names it reads are bound (ADR-0832).</summary>
internal sealed record Judging(string Formula, Node Node);

/// <summary>A Formula of a rule, as the engine writes and computes it.</summary>
internal static class RuleFormula
{
    /// <summary>A Formula as the engine writes it, and as it is computed.</summary>
    public static Judging Parsed(string formula)
    {
        var entry = Entry.FromFormula(formula);
        return new Judging(entry.Formula!, entry.Parsed!);
    }

    /// <summary><paramref name="formula"/> with its References mapped as a cell's are.</summary>
    public static string Rewritten(string formula, Func<Reference, Reference?> map, Func<string, string?>? requalify = null) =>
        ReferenceRewriter.Rewrite(Entry.FromFormula(formula), map, requalify).Formula!;

    /// <summary>A Formula a rule holds, as the engine writes it.</summary>
    /// <exception cref="ArgumentException">It does not begin with <c>=</c>, or it names a Linked Table.</exception>
    /// <exception cref="FormulaSyntaxException">It cannot be read.</exception>
    public static string Checked(string formula, string rule, string adr)
    {
        if (formula is null || !formula.StartsWith('=')) throw new ArgumentException($"'{formula}' is not a Formula: it begins with '='.", nameof(formula));
        var (written, node) = Parsed(formula);
        foreach (var column in node.StructuredReferences)
        {
            throw new ArgumentException($"{rule}'s Formula cannot read a table by name, as {column.Structured.Write()} does; it can read the cells, or a Defined Name for them ({adr}).", nameof(formula));
        }
        return written;
    }
}
