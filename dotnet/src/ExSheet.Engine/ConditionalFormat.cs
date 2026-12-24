using System.Globalization;
using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>
/// A Conditional Format (CONTEXT.md; ADR-0770): one rule of a Sheet, over one or more ranges, with a condition the engine
/// judges and the parts of a Cell Format it shows where the condition holds. The Sheet holds them in the order of their
/// precedence, the first first. Immutable.
/// </summary>
public sealed class ConditionalFormat : IEquatable<ConditionalFormat>
{
    private readonly Dictionary<string, Node> _points = new(StringComparer.Ordinal);
    private (string Formula, Node Node)? _judged;

    /// <summary>A rule over <paramref name="ranges"/>.</summary>
    /// <param name="ranges">The ranges it applies to, one at least; one given twice counts once.</param>
    /// <param name="condition">What it asks of each cell.</param>
    /// <param name="look">What it shows; nothing unless given. A colour scale, a Data Bar and an Icon Set have no look of their own.</param>
    /// <param name="stopIfTrue">Excel's Stop If True: no rule after it is asked for a cell it holds on.</param>
    /// <exception cref="ArgumentException">
    /// There is no range; the condition is not one Excel has, such as a rank outside 1 to 1000; a colour scale, a Data Bar or an
    /// Icon Set has a look or stops the rules after it; or a Formula names a Linked Table, which a rule cannot read (ADR-0770).
    /// </exception>
    /// <exception cref="FormulaSyntaxException">A Formula of the condition cannot be read.</exception>
    public ConditionalFormat(IEnumerable<CellRange> ranges, FormatCondition condition, ConditionalLook? look = null, bool stopIfTrue = false)
    {
        ArgumentNullException.ThrowIfNull(ranges);
        ArgumentNullException.ThrowIfNull(condition);
        Ranges = [.. ranges.Distinct()];
        if (Ranges.Count == 0) throw new ArgumentException("A Conditional Format applies to at least one range.", nameof(ranges));
        Condition = condition.Checked();
        Look = look ?? ConditionalLook.None;
        StopIfTrue = stopIfTrue;
        if (condition.Places is not null && (!Look.IsEmpty || stopIfTrue))
        {
            throw new ArgumentException("A colour scale, a Data Bar and an Icon Set have no look of their own, and stop no rule after them.", nameof(look));
        }
        Corner = CornerOf(Ranges);
    }

    /// <summary>The ranges it applies to, in the order given, each once.</summary>
    public IReadOnlyList<CellRange> Ranges { get; }

    /// <summary>What it asks of each cell; its Formulas as the engine writes them.</summary>
    public FormatCondition Condition { get; }

    /// <summary>What it shows on a cell the condition holds for; <see cref="ConditionalLook.None"/> for a colour scale, a Data Bar and an Icon Set.</summary>
    public ConditionalLook Look { get; }

    /// <summary>Whether no rule after it is asked for a cell it holds on.</summary>
    public bool StopIfTrue { get; }

    /// <summary>The top-left corner of its ranges taken together: the cell its relative References are written for.</summary>
    public CellAddress Corner { get; }

    /// <summary>
    /// The Formula that judges its condition for the cell at <see cref="Corner"/>, as Excel writes it:
    /// <c>=NOT(ISERROR(SEARCH("late",B2)))</c>, <c>=INT(B2)=TODAY()</c>; <see langword="null"/> for a condition that reads all
    /// its ranges, which no Formula of one cell judges.
    /// </summary>
    public string? JudgedBy => Judging?.Formula;

    /// <summary><see cref="JudgedBy"/>, parsed.</summary>
    internal Node? Judged => Judging?.Node;

    private (string Formula, Node Node)? Judging =>
        _judged ??= Condition.JudgedBy(Corner.ToString()) is { } formula ? Parsed(formula) : null;

    /// <summary>The Formula of one of its places among the numbers, parsed.</summary>
    internal Node NodeOf(string formula)
    {
        if (!_points.TryGetValue(formula, out var node)) _points[formula] = node = Parsed(formula).Node;
        return node;
    }

    /// <summary>Every Formula it holds or is judged by, parsed: what its look waits on besides the cells it covers.</summary>
    internal IEnumerable<Node> Formulas
    {
        get
        {
            if (Judged is { } judged) yield return judged;
            foreach (var place in Condition.Places ?? [])
            {
                if (place.Formula is { } formula) yield return NodeOf(formula);
            }
        }
    }

    /// <summary>Whether it applies to the cell at <paramref name="address"/>.</summary>
    public bool Covers(CellAddress address)
    {
        foreach (var range in Ranges)
        {
            if (range.Contains(address)) return true;
        }
        return false;
    }

    /// <summary>Whether two rules are the same condition and look over the same ranges in the same order.</summary>
    public bool Equals(ConditionalFormat? other) => other is not null && Ranges.SequenceEqual(other.Ranges) && IsSameRule(other);

    /// <inheritdoc/>
    public override bool Equals(object? obj) => Equals(obj as ConditionalFormat);

    /// <inheritdoc/>
    public override int GetHashCode() => HashCode.Combine(Ranges[0], Ranges.Count, Condition, StopIfTrue);

    private bool IsSameRule(ConditionalFormat other) => StopIfTrue == other.StopIfTrue && Look == other.Look && Condition == other.Condition;

    /// <summary>This rule over other ranges, asking of each cell what it asked before: its relative References follow the corner.</summary>
    internal ConditionalFormat Over(IReadOnlyList<CellRange> ranges)
    {
        var to = CornerOf(ranges);
        var (rows, columns) = (to.Row - Corner.Row, to.Column - Corner.Column);
        var condition = rows == 0 && columns == 0 ? Condition
            : Condition.MapFormulas(formula => Rewritten(formula, reference => ReferenceShift.Wrap(reference, rows, columns), null));
        return new ConditionalFormat(ranges, condition, Look, StopIfTrue);
    }

    /// <summary>Whether <paramref name="other"/>, wherever it applies, asks of a cell what this rule would and shows the same there.</summary>
    internal bool SaysAs(ConditionalFormat other) => Condition.GetType() == other.Condition.GetType() && Over(other.Ranges).IsSameRule(other);

    /// <summary>This rule with its Formulas' References mapped as a cell's Formula's are; this instance where nothing changed.</summary>
    internal ConditionalFormat Rewritten(Func<Reference, Reference?> map, Func<string, string?>? requalify = null)
    {
        var condition = Condition.MapFormulas(formula => Rewritten(formula, map, requalify));
        return ReferenceEquals(condition, Condition) ? this : new ConditionalFormat(Ranges, condition, Look, StopIfTrue);
    }

    /// <summary>
    /// This rule after rows or columns are inserted or deleted (ADR-0770 section 4): its ranges moved, grown and shrunk, the
    /// rows inserted after one it covers taking it, and its Formulas rewritten as a cell's; <see langword="null"/> where no
    /// cell is left.
    /// </summary>
    internal ConditionalFormat? Restructured(StructuralEdit edit, Sheet sheet)
    {
        List<CellRange> ranges = [.. Ranges.Select(range => Restructured(range, edit)).OfType<CellRange>()];
        if (ranges.Count == 0) return null;
        // The Formulas are written for the cell that stands at the new corner, where it stood before, rewritten, and written
        // for the corner again: a rule over every row keeps its corner where the row inserted there stood nowhere.
        var to = CornerOf(ranges);
        var stood = edit.Inverse.Move(to) ?? to;
        var now = edit.Move(stood) ?? throw new InvalidOperationException("Internal: the cell a rule's corner is read from stays on the Sheet.");
        var rule = Over([new CellRange(stood)]).Rewritten(reference => edit.Map(reference, sheet));
        var moved = new ConditionalFormat([new CellRange(now)], rule.Condition, Look, StopIfTrue).Over(ranges);
        return moved.Equals(this) ? this : moved;
    }

    /// <summary>This rule with its look's Number Format as a document of <paramref name="culture"/> opens it (<see cref="NumberFormat.OpenedIn"/>).</summary>
    internal ConditionalFormat OpenedIn(CultureInfo culture) =>
        Look.NumberFormat?.OpenedIn(culture) is { } opened && !ReferenceEquals(opened, Look.NumberFormat)
            ? new ConditionalFormat(Ranges, Condition, Look with { NumberFormat = opened }, StopIfTrue)
            : this;

    /// <summary>This rule without the cells of <paramref name="cut"/>; this instance where it covered none, <see langword="null"/> where none is left.</summary>
    internal ConditionalFormat? Without(CellRange cut)
    {
        if (!Ranges.Any(range => RangeSet.Overlap(range, cut) is not null)) return this;
        List<CellRange> ranges = [.. Ranges.SelectMany(range => RangeSet.Minus(range, cut))];
        return ranges.Count == 0 ? null : Over(ranges);
    }

    /// <summary>
    /// Whether what the rule says of a cell can move with a cell of another row (ADR-0770 section 3): it reads its ranges, a
    /// cell of another row, another Sheet, the clock or a draw, or it sets a line on a side shared with another row.
    /// </summary>
    internal bool ReadsBeyondItsRow
    {
        get
        {
            if (Look.Top is not null || Look.Bottom is not null || Judged is not { } judged) return true;
            return judged.References.Any(r => r.SheetName is not null || r.Spilled || r.Shape is ReferenceShape.Columns or ReferenceShape.Rows
                    || r.Row1Absolute || r.Row2Absolute || r.Row1 != Corner.Row || r.Row2 != Corner.Row)
                // A Custom Function answers another way when the application declares it, or says its data has come (ADR-0843).
                || judged.Calls.Any(call => call.Function is null || MovesAlone.Contains(call.Name));
        }
    }

    /// <summary>The functions whose answer moves though no cell they name does.</summary>
    private static readonly HashSet<string> MovesAlone =
        new(StringComparer.Ordinal) { "TODAY", "NOW", "RAND", "RANDBETWEEN", "RANDARRAY", "OFFSET", "INDIRECT", "SUBTOTAL", "AGGREGATE" };

    /// <summary>A Formula a condition holds, as the engine writes it.</summary>
    /// <exception cref="ArgumentException">It does not begin with <c>=</c>, or it names a Linked Table.</exception>
    /// <exception cref="FormulaSyntaxException">It cannot be read.</exception>
    internal static string CheckedFormula(string formula)
    {
        if (formula is null || !formula.StartsWith('=')) throw new ArgumentException($"'{formula}' is not a Formula: it begins with '='.", nameof(formula));
        var (written, node) = Parsed(formula);
        foreach (var column in node.StructuredReferences)
        {
            throw new ArgumentException($"A Conditional Format's Formula cannot read the Linked Table '{column.Table}'; it can read a cell that does (ADR-0770).", nameof(formula));
        }
        return written;
    }

    private static (string Formula, Node Node) Parsed(string formula)
    {
        var entry = Entry.FromFormula(formula);
        return (entry.Formula!, entry.Parsed!);
    }

    private static string Rewritten(string formula, Func<Reference, Reference?> map, Func<string, string?>? requalify) =>
        ReferenceRewriter.Rewrite(Entry.FromFormula(formula), map, requalify).Formula!;

    private static CellAddress CornerOf(IReadOnlyList<CellRange> ranges) => new(ranges.Min(range => range.First.Row), ranges.Min(range => range.First.Column));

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
