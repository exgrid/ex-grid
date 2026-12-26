using System.Globalization;
using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>
/// A Conditional Format (CONTEXT.md; ADR-0770): one rule of a Sheet, over one or more ranges, with a condition the engine
/// judges and the parts of a Cell Format it shows where the condition holds. The Sheet holds them in the order of their
/// precedence, the first first. Immutable.
/// </summary>
public sealed class ConditionalFormat : IEquatable<ConditionalFormat>, IRangedRule<ConditionalFormat>
{
    private readonly Dictionary<string, Judging> _points = new(StringComparer.Ordinal);
    private Judging? _judged;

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
        Ranges = RangedRules.Distinct(ranges, "A Conditional Format");
        ArgumentNullException.ThrowIfNull(condition);
        Condition = condition.Checked();
        Look = look ?? ConditionalLook.None;
        StopIfTrue = stopIfTrue;
        if (condition.Places is not null && (!Look.IsEmpty || stopIfTrue))
        {
            throw new ArgumentException("A colour scale, a Data Bar and an Icon Set have no look of their own, and stop no rule after them.", nameof(look));
        }
        Corner = RangedRules.CornerOf(Ranges);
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
    public string? JudgedBy => Judged?.Formula;

    /// <summary><see cref="JudgedBy"/>, parsed.</summary>
    internal Judging? Judged =>
        _judged ??= Condition.JudgedBy(Corner.ToString()) is { } formula ? RuleFormula.Parsed(formula) : null;

    /// <summary>The Formula of one of its places among the numbers, parsed.</summary>
    internal Judging PointOf(string formula)
    {
        if (!_points.TryGetValue(formula, out var point)) _points[formula] = point = RuleFormula.Parsed(formula);
        return point;
    }

    /// <summary>Every Formula it holds or is judged by, parsed: what its look waits on besides the cells it covers.</summary>
    internal IEnumerable<Judging> Formulas
    {
        get
        {
            if (Judged is { } judged) yield return judged;
            foreach (var place in Condition.Places ?? [])
            {
                if (place.Formula is { } formula) yield return PointOf(formula);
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
        var to = RangedRules.CornerOf(ranges);
        var (rows, columns) = (to.Row - Corner.Row, to.Column - Corner.Column);
        var condition = rows == 0 && columns == 0 ? Condition
            : Condition.MapFormulas(formula => RuleFormula.Rewritten(formula, reference => ReferenceShift.Wrap(reference, rows, columns)));
        return new ConditionalFormat(ranges, condition, Look, StopIfTrue);
    }

    /// <summary>Whether <paramref name="other"/>, wherever it applies, asks of a cell what this rule would and shows the same there.</summary>
    internal bool SaysAs(ConditionalFormat other) => Condition.GetType() == other.Condition.GetType() && Over(other.Ranges).IsSameRule(other);

    /// <summary>This rule with its Formulas' References mapped as a cell's Formula's are; this instance where nothing changed.</summary>
    internal ConditionalFormat Rewritten(Func<Reference, Reference?> map, Func<string, string?>? requalify = null)
    {
        var condition = Condition.MapFormulas(formula => RuleFormula.Rewritten(formula, map, requalify));
        return ReferenceEquals(condition, Condition) ? this : new ConditionalFormat(Ranges, condition, Look, StopIfTrue);
    }

    /// <summary>This rule with its look's Number Format as a document of <paramref name="culture"/> opens it (<see cref="NumberFormat.OpenedIn"/>).</summary>
    internal ConditionalFormat OpenedIn(CultureInfo culture) =>
        Look.NumberFormat?.OpenedIn(culture) is { } opened && !ReferenceEquals(opened, Look.NumberFormat)
            ? new ConditionalFormat(Ranges, Condition, Look with { NumberFormat = opened }, StopIfTrue)
            : this;

    /// <summary>
    /// Whether what the rule says of a cell can move with a cell of another row (ADR-0770 section 3): it reads its ranges, a
    /// cell of another row, another Sheet, the clock or a draw, or it sets a line on a side shared with another row.
    /// </summary>
    internal bool ReadsBeyondItsRow
    {
        get
        {
            if (Look.Top is not null || Look.Bottom is not null || Judged is not { Node: var judged }) return true;
            // What a Defined Name stands for is anywhere (ADR-0832), and it may be defined yet.
            if (DefinedNames.Read(judged).Count > 0) return true;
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
    internal static string CheckedFormula(string formula) => RuleFormula.Checked(formula, "A Conditional Format", "ADR-0770");

    bool IRangedRule<ConditionalFormat>.ReadsItsRanges => Condition.ReadsItsRanges;

    ConditionalFormat IRangedRule<ConditionalFormat>.Over(IReadOnlyList<CellRange> ranges) => Over(ranges);

    ConditionalFormat IRangedRule<ConditionalFormat>.Rewritten(Func<Reference, Reference?> map, Func<string, string?>? requalify) => Rewritten(map, requalify);

    bool IRangedRule<ConditionalFormat>.SaysAs(ConditionalFormat other) => SaysAs(other);

    ConditionalFormat IRangedRule<ConditionalFormat>.WithRanges(IReadOnlyList<CellRange> ranges) => new(ranges, Condition, Look, StopIfTrue);
}
