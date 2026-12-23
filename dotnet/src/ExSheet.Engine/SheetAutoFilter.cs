// A Sheet's AutoFilter (TypeScript's auto-filter.ts; ADR-0733): a range whose first row is its header, and a criterion
// per column, which the engine judges over the cells' Values and shown text. Immutable: setting a criterion makes another.

using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>The operators a Text Filter or a Number Filter names, Excel's Custom AutoFilter's (ADR-0733 section 2).</summary>
public enum AutoFilterOperator
{
    /// <summary>Equals: a number as a number, otherwise the shown text, with Excel's wildcards.</summary>
    EqualTo,

    /// <summary>Does not equal.</summary>
    NotEqualTo,

    /// <summary>Is greater than: numbers with numbers, text with text.</summary>
    GreaterThan,

    /// <summary>Is greater than or equal to.</summary>
    GreaterThanOrEqual,

    /// <summary>Is less than.</summary>
    LessThan,

    /// <summary>Is less than or equal to.</summary>
    LessThanOrEqual,

    /// <summary>Begins with, in the shown text.</summary>
    BeginsWith,

    /// <summary>Ends with, in the shown text.</summary>
    EndsWith,

    /// <summary>Contains, in the shown text.</summary>
    Contains,

    /// <summary>Does not contain, in the shown text.</summary>
    DoesNotContain,
}

/// <summary>How a Custom AutoFilter joins its two conditions (ADR-0733 section 2).</summary>
public enum AutoFilterJoin
{
    /// <summary>Both keep the row.</summary>
    And,

    /// <summary>Either keeps the row.</summary>
    Or,
}

/// <summary>One condition of a Text Filter or a Number Filter: an operator and the text typed as its operand (ADR-0733).</summary>
/// <param name="Operator">What the condition asks of a cell.</param>
/// <param name="Operand">As typed: a number in the Sheet's culture for a comparison of numbers, <c>*</c> and <c>?</c> as Excel's wildcards in text.</param>
public sealed record AutoFilterCondition(AutoFilterOperator Operator, string Operand);

/// <summary>A column's criterion (ADR-0733 section 2): Excel's value list, or one or two conditions.</summary>
public abstract class AutoFilterCriterion : IEquatable<AutoFilterCriterion>
{
    private protected AutoFilterCriterion()
    {
    }

    /// <summary>Whether <paramref name="other"/> says the same: the same texts and (Blanks), or the same conditions and join.</summary>
    public bool Equals(AutoFilterCriterion? other) => other is not null && Same(other);

    /// <inheritdoc/>
    public override bool Equals(object? obj) => Equals(obj as AutoFilterCriterion);

    /// <inheritdoc/>
    public override int GetHashCode() => GetType().GetHashCode();

    /// <summary>Whether this criterion keeps a row whose cell in its column is <paramref name="cell"/>.</summary>
    internal abstract bool Keeps(AutoFilterCell cell, Func<string, double?> readNumber);

    /// <summary>Whether two criteria say the same.</summary>
    internal abstract bool Same(AutoFilterCriterion other);
}

/// <summary>Excel's value list: the shown texts checked, and whether (Blanks) is (ADR-0733 section 2).</summary>
public sealed class AutoFilterValueList : AutoFilterCriterion
{
    /// <summary>A value list keeping the rows whose cell shows one of <paramref name="values"/>, without regard to case, and the blank ones when <paramref name="blanks"/>.</summary>
    public AutoFilterValueList(IEnumerable<string> values, bool blanks)
    {
        ArgumentNullException.ThrowIfNull(values);
        Values = [.. values.Select(text => text ?? throw new ArgumentException("A value list's values are the shown texts checked.", nameof(values))).Distinct(StringComparer.Ordinal)];
        Blanks = blanks;
    }

    /// <summary>The shown texts checked, each once, in the order given.</summary>
    public IReadOnlyList<string> Values { get; }

    /// <summary>Whether (Blanks) is checked.</summary>
    public bool Blanks { get; }

    internal override bool Keeps(AutoFilterCell cell, Func<string, double?> readNumber) =>
        cell.Value is null ? Blanks : Values.Any(text => text.Length == cell.Shown.Length && Wildcard.Matches(Escaped(text), cell.Shown));

    internal override bool Same(AutoFilterCriterion other) =>
        other is AutoFilterValueList list && list.Blanks == Blanks && list.Values.SequenceEqual(Values, StringComparer.Ordinal);

    private static string Escaped(string text) =>
        text.Replace("~", "~~", StringComparison.Ordinal).Replace("*", "~*", StringComparison.Ordinal).Replace("?", "~?", StringComparison.Ordinal);
}

/// <summary>Excel's Custom AutoFilter: one or two conditions joined by And or Or (ADR-0733 section 2).</summary>
public sealed class AutoFilterConditions : AutoFilterCriterion
{
    /// <summary>A Custom AutoFilter of one condition or two.</summary>
    /// <exception cref="ArgumentException">No condition, or more than two.</exception>
    public AutoFilterConditions(IEnumerable<AutoFilterCondition> conditions, AutoFilterJoin join)
    {
        ArgumentNullException.ThrowIfNull(conditions);
        Conditions = [.. conditions];
        if (Conditions.Count is < 1 or > 2) throw new ArgumentException("A Custom AutoFilter holds one condition or two.", nameof(conditions));
        if (Conditions.Any(condition => condition is null || condition.Operand is null || !Enum.IsDefined(condition.Operator)))
        {
            throw new ArgumentException("A condition names an AutoFilter operator and its operand.", nameof(conditions));
        }
        if (!Enum.IsDefined(join)) throw new ArgumentOutOfRangeException(nameof(join), join, "A Custom AutoFilter joins its conditions with And or Or.");
        Join = join;
    }

    /// <summary>The conditions, one or two.</summary>
    public IReadOnlyList<AutoFilterCondition> Conditions { get; }

    /// <summary>How the two join; meaningless for one.</summary>
    public AutoFilterJoin Join { get; }

    internal override bool Keeps(AutoFilterCell cell, Func<string, double?> readNumber) => Join == AutoFilterJoin.And
        ? Conditions.All(condition => ConditionKeeps(condition, cell, readNumber))
        : Conditions.Any(condition => ConditionKeeps(condition, cell, readNumber));

    internal override bool Same(AutoFilterCriterion other) =>
        other is AutoFilterConditions conditions && conditions.Join == Join && conditions.Conditions.SequenceEqual(Conditions);

    /// <summary>
    /// Whether one condition keeps a cell. A comparison of order compares numbers where both the cell and the operand are
    /// numbers, and text where both are text, without regard to case; a cell and an operand of different kinds are not
    /// kept. Equality reads the operand as a number where the cell is one and the operand reads so, and otherwise matches
    /// the shown text, wildcards and all. Begins with, ends with, contains and does not contain match the shown text. A
    /// blank cell is kept only by does not equal and does not contain a non-empty operand.
    /// </summary>
    private static bool ConditionKeeps(AutoFilterCondition condition, AutoFilterCell cell, Func<string, double?> readNumber)
    {
        var (op, operand) = (condition.Operator, condition.Operand);
        if (cell.Value is not { } value)
        {
            return op is AutoFilterOperator.NotEqualTo or AutoFilterOperator.DoesNotContain ? operand.Length > 0 : op == AutoFilterOperator.EqualTo && operand.Length == 0;
        }
        switch (op)
        {
            case AutoFilterOperator.EqualTo:
            case AutoFilterOperator.NotEqualTo:
            {
                var number = readNumber(operand);
                var same = value.Kind == ValueKind.Number && number is { } n && !operand.Contains('*', StringComparison.Ordinal) && !operand.Contains('?', StringComparison.Ordinal)
                    ? value.Number == n
                    : Wildcard.Matches(operand, cell.Shown);
                return op == AutoFilterOperator.EqualTo ? same : !same;
            }
            case AutoFilterOperator.BeginsWith: return Wildcard.Matches(operand + "*", cell.Shown);
            case AutoFilterOperator.EndsWith: return Wildcard.Matches("*" + operand, cell.Shown);
            case AutoFilterOperator.Contains: return Wildcard.Matches("*" + operand + "*", cell.Shown);
            case AutoFilterOperator.DoesNotContain: return !Wildcard.Matches("*" + operand + "*", cell.Shown);
            case AutoFilterOperator.GreaterThan: return OrderOf(value, operand, readNumber, order => order > 0);
            case AutoFilterOperator.GreaterThanOrEqual: return OrderOf(value, operand, readNumber, order => order >= 0);
            case AutoFilterOperator.LessThan: return OrderOf(value, operand, readNumber, order => order < 0);
            case AutoFilterOperator.LessThanOrEqual: return OrderOf(value, operand, readNumber, order => order <= 0);
            default: throw new InvalidOperationException($"Internal: {op} is no AutoFilter operator.");
        }
    }

    private static bool OrderOf(Value value, string operand, Func<string, double?> readNumber, Func<int, bool> keeps)
    {
        var number = readNumber(operand);
        if (value.Kind == ValueKind.Number && number is { } n) return keeps(value.Number < n ? -1 : value.Number > n ? 1 : 0);
        if (value.Kind == ValueKind.Text && number is null) return keeps(Evaluator.Compare(value, Value.FromText(operand)));
        return false;
    }
}

/// <summary>A cell as a criterion judges it: its Value, <see langword="null"/> for a blank, and the text the cell shows.</summary>
internal readonly record struct AutoFilterCell(Value? Value, string Shown);

/// <summary>The value list of an AutoFilter's column (ADR-0733 section 2): the texts its cells show, and whether any is blank.</summary>
/// <param name="Values">The distinct texts shown, without regard to case, in Sort A to Z's order.</param>
/// <param name="Blanks">Whether any of its cells is blank, which Excel lists last as (Blanks).</param>
public sealed record AutoFilterChoices(IReadOnlyList<string> Values, bool Blanks)
{
    /// <summary>Whether <paramref name="other"/> lists the same texts, in the same order, and the same (Blanks).</summary>
    public bool Equals(AutoFilterChoices? other) => other is not null && other.Blanks == Blanks && other.Values.SequenceEqual(Values, StringComparer.Ordinal);

    /// <inheritdoc/>
    public override int GetHashCode() => HashCode.Combine(Values.Count, Blanks);
}

/// <summary>
/// A Sheet's AutoFilter (<c>CONTEXT.md</c>, AutoFilter; ADR-0733): its range, whose first row is the header and the rest the
/// rows it filters, and the criteria set on its columns, by the column's 0-based index on the Sheet.
/// </summary>
public sealed class SheetAutoFilter : IEquatable<SheetAutoFilter>
{
    private SheetAutoFilter(CellRange range, SortedDictionary<int, AutoFilterCriterion> criteria)
    {
        Range = range;
        Criteria = criteria;
    }

    /// <summary>The range: the header row and the rows it filters.</summary>
    public CellRange Range { get; }

    /// <summary>The criteria, by the column's 0-based index on the Sheet, each inside the range, in column order.</summary>
    public IReadOnlyDictionary<int, AutoFilterCriterion> Criteria { get; }

    /// <summary>The header row, 0-based.</summary>
    public int HeaderRow => Range.First.Row;

    /// <summary>Whether any column holds a criterion.</summary>
    public bool Filters => Criteria.Count > 0;

    /// <summary>
    /// The number a condition's operand reads as under <paramref name="culture"/>, as the engine reads it when it judges
    /// (ADR-0733 section 2): a number, a currency, a percentage or a date typed as a cell takes them; <see langword="null"/>
    /// for an operand that reads as none.
    /// </summary>
    public static double? OperandNumber(string operand, System.Globalization.CultureInfo culture)
    {
        ArgumentNullException.ThrowIfNull(operand);
        ArgumentNullException.ThrowIfNull(culture);
        return ConstantParser.TryParseNumber(operand, culture, out var number) ? number : null;
    }

    /// <summary>The operand that reads as <paramref name="number"/> under <paramref name="culture"/>: the number in General form, as a user would type it.</summary>
    public static string OperandText(double number, System.Globalization.CultureInfo culture)
    {
        ArgumentNullException.ThrowIfNull(culture);
        return NumberText.Written(number, culture);
    }

    /// <summary>An AutoFilter over <paramref name="range"/> with <paramref name="criteria"/>.</summary>
    /// <exception cref="ArgumentOutOfRangeException">A range of one row, which has a header and nothing to filter, or a criterion on a column outside it.</exception>
    public static SheetAutoFilter Of(CellRange range, IEnumerable<KeyValuePair<int, AutoFilterCriterion>>? criteria = null)
    {
        if (range.RowCount < 2) throw new ArgumentOutOfRangeException(nameof(range), range, $"An AutoFilter's range is a header row and the rows below it; {range} is one row.");
        var checkedCriteria = new SortedDictionary<int, AutoFilterCriterion>();
        foreach (var (column, criterion) in criteria ?? [])
        {
            ArgumentNullException.ThrowIfNull(criterion, nameof(criteria));
            if (column < range.First.Column || column > range.Last.Column)
            {
                throw new ArgumentOutOfRangeException(nameof(criteria), column, $"An AutoFilter over {range} has no column {column}.");
            }
            checkedCriteria[column] = criterion;
        }
        return new SheetAutoFilter(range, checkedCriteria);
    }

    /// <summary>This AutoFilter with <paramref name="criterion"/> on <paramref name="column"/>, or none there when <see langword="null"/>.</summary>
    /// <exception cref="ArgumentOutOfRangeException">A column outside the range.</exception>
    public SheetAutoFilter With(int column, AutoFilterCriterion? criterion)
    {
        var criteria = new Dictionary<int, AutoFilterCriterion>(Criteria);
        if (criterion is null) criteria.Remove(column);
        else criteria[column] = criterion;
        return Of(Range, criteria);
    }

    /// <summary>Whether the row reads as kept: every criterion keeps the cell <paramref name="cellAt"/> gives in its column, but the one on <paramref name="skip"/>.</summary>
    internal bool Keeps(Func<int, AutoFilterCell> cellAt, Func<string, double?> readNumber, int? skip = null)
    {
        foreach (var (column, criterion) in Criteria)
        {
            if (column != skip && !criterion.Keeps(cellAt(column), readNumber)) return false;
        }
        return true;
    }

    /// <summary>
    /// The AutoFilter after <paramref name="count"/> rows or columns are inserted at <paramref name="start"/> (above 0) or
    /// deleted from it (below 0) (ADR-0733 section 5): a range that holds the place grows or shrinks, one below or right of it
    /// moves, and one whose header row, or every column, is deleted goes. <paramref name="edge"/> is the Sheet's last row or column.
    /// </summary>
    internal SheetAutoFilter? Restructured(SheetAxis axis, int start, int count, int edge)
    {
        var rows = axis == SheetAxis.Rows;
        var first = rows ? Range.First.Row : Range.First.Column;
        var last = rows ? Range.Last.Row : Range.Last.Column;
        var moved = count > 0 ? Inserted(first, last, start, count, edge) : Deleted(first, last, start, -count);
        if (moved is not var (newFirst, newLast)) return null;
        if (rows && count < 0 && first >= start && first < start - count) return null;
        var range = rows
            ? new CellRange(new CellAddress(newFirst, Range.First.Column), new CellAddress(newLast, Range.Last.Column))
            : new CellRange(new CellAddress(Range.First.Row, newFirst), new CellAddress(Range.Last.Row, newLast));
        if (range.RowCount < 2) return null;
        var criteria = new Dictionary<int, AutoFilterCriterion>();
        foreach (var (column, criterion) in Criteria)
        {
            if (rows) criteria[column] = criterion;
            else if (count > 0) criteria[column >= start ? column + count : column] = criterion;
            else if (column < start) criteria[column] = criterion;
            else if (column >= start - count) criteria[column + count] = criterion;
        }
        return Of(range, criteria);
    }

    /// <inheritdoc/>
    public bool Equals(SheetAutoFilter? other) =>
        other is not null && Range == other.Range && Criteria.Count == other.Criteria.Count
        && Criteria.All(each => other.Criteria.TryGetValue(each.Key, out var theirs) && each.Value.Same(theirs));

    /// <inheritdoc/>
    public override bool Equals(object? obj) => Equals(obj as SheetAutoFilter);

    /// <inheritdoc/>
    public override int GetHashCode() => HashCode.Combine(Range, Criteria.Count);

    private static (int First, int Last)? Inserted(int first, int last, int start, int count, int edge)
    {
        if (start > last) return (first, last);
        if (start <= first) return first + count > edge ? null : (first + count, Math.Min(last + count, edge));
        return (first, Math.Min(last + count, edge));
    }

    private static (int First, int Last)? Deleted(int first, int last, int start, int count)
    {
        var end = start + count - 1;
        if (start > last) return (first, last);
        if (end < first) return (first - count, last - count);
        var keptBefore = Math.Max(0, start - first);
        var keptAfter = Math.Max(0, last - end);
        if (keptBefore + keptAfter == 0) return null;
        var newFirst = Math.Min(first, start);
        return (newFirst, newFirst + keptBefore + keptAfter - 1);
    }
}
