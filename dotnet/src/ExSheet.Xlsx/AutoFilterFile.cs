using System.Globalization;
using System.Text.RegularExpressions;
using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>
/// A Sheet's AutoFilter across a file (ADR-0733 §1), as auto-filter-file.ts carries it: the value lists and Custom AutoFilters
/// both ways, Text Filters as Excel writes them (<c>begins with x</c> is <c>equal x*</c>), numbers in the file's invariant form
/// and the Sheet's culture, and the rows a file hides under a criterion opened as filtered.
/// </summary>
internal static partial class AutoFilterFile
{
    /// <summary>What the file layer names that is a criterion ExSheet's AutoFilter has no place for.</summary>
    private static readonly string[] CriteriaNotCarried = ["top10", "colorFilter", "dynamicFilter", "iconFilter", "dateGroupItem", "customFilters", "filterColumn"];

    /// <summary>An AutoFilter read from a file, and what of it the Open Report says.</summary>
    internal sealed record FileAutoFilter(SheetAutoFilter? Filter, IReadOnlyList<(NotCarriedKind Kind, string Detail)> NotCarried);

    /// <summary>
    /// The Sheet's AutoFilter from what the file layer read (ADR-0733 §1): each value list and Custom AutoFilter it holds; a
    /// criterion ExSheet has no place for opens as none and is said (<see cref="NotCarriedKind.AutoFilterCriterion"/>), and so
    /// is anything else of it (<see cref="NotCarriedKind.AutoFilter"/>: a sort state, a hidden button, a range of no rows below
    /// its header).
    /// </summary>
    internal static FileAutoFilter FromFile(XlsxAutoFilterRead? read, CultureInfo culture)
    {
        if (read is null) return new FileAutoFilter(null, []);
        var notCarried = read.NotRead
            .Select(name => (CriteriaNotCarried.Contains(name) ? NotCarriedKind.AutoFilterCriterion : NotCarriedKind.AutoFilter, name))
            .ToList();
        if (read.Filter is not { } file) return new FileAutoFilter(null, [.. notCarried, (NotCarriedKind.AutoFilter, "range")]);
        var criteria = file.Columns.Select(column => KeyValuePair.Create(file.FirstColumn + column.Column, CriterionFromFile(column, culture)));
        var range = new CellRange(new CellAddress(file.HeaderRow, file.FirstColumn), new CellAddress(file.LastRow, file.LastColumn));
        return new FileAutoFilter(SheetAutoFilter.Of(range, criteria), notCarried);
    }

    /// <summary>
    /// The rows a file hides, split as a Sheet holds them (ADR-0733 §1): where the AutoFilter opens with a criterion, those it
    /// hides below its header are filtered, as Excel cannot tell them from rows hidden by hand there either, and the rest stay
    /// hidden; otherwise every one stays hidden.
    /// </summary>
    internal static (HiddenPositions Hidden, HiddenPositions Filtered) SplitHidden(HiddenPositions hidden, SheetAutoFilter? filter)
    {
        if (filter is null || !filter.Filters) return (hidden, HiddenPositions.None);
        var first = filter.HeaderRow + 1;
        var last = filter.Range.Last.Row;
        var filtered = new List<HiddenRun>();
        var kept = new List<HiddenRun>();
        foreach (var run in hidden.Runs)
        {
            if (run.Last < first || run.First > last)
            {
                kept.Add(run);
                continue;
            }
            filtered.Add(new HiddenRun(Math.Max(run.First, first), Math.Min(run.Last, last)));
            if (run.First < first) kept.Add(new HiddenRun(run.First, first - 1));
            if (run.Last > last) kept.Add(new HiddenRun(last + 1, run.Last));
        }
        return (HiddenPositions.Of(kept), HiddenPositions.Of(filtered));
    }

    /// <summary>The AutoFilter as the file layer writes it, its criteria by column from its first (ADR-0733 §1).</summary>
    internal static XlsxAutoFilter ToFile(SheetAutoFilter filter, CultureInfo culture)
    {
        var first = filter.Range.First;
        var last = filter.Range.Last;
        return new XlsxAutoFilter(first.Row, first.Column, last.Row, last.Column,
            [.. filter.Criteria.Select(pair => CriterionToFile(pair.Key - first.Column, pair.Value, culture))]);
    }

    /// <summary>The rows a Sheet writes hidden: those it hides and those its AutoFilter leaves out, as Excel writes both.</summary>
    internal static HiddenPositions HiddenInFile(HiddenPositions hidden, HiddenPositions filtered) =>
        HiddenPositions.Of(hidden.Runs.Concat(filtered.Runs));

    private static AutoFilterCriterion CriterionFromFile(XlsxFilterColumn column, CultureInfo culture) => column switch
    {
        XlsxValueFilter values => new AutoFilterValueList(values.Values, values.Blanks),
        XlsxCustomFilters custom => new AutoFilterConditions(custom.Conditions.Select(c => ConditionFromFile(c, culture)), custom.And ? AutoFilterJoin.And : AutoFilterJoin.Or),
        _ => throw new InvalidOperationException($"Internal: a filter column of kind {column.GetType().Name} is not mapped."),
    };

    /// <summary>A text pattern Excel writes for a Text Filter: text with no wildcard, between the wildcards that make it one.</summary>
    [GeneratedRegex(@"^\*([^*?~]+)\*\z", RegexOptions.CultureInvariant)]
    private static partial Regex Contains();

    [GeneratedRegex(@"^([^*?~]+)\*\z", RegexOptions.CultureInvariant)]
    private static partial Regex BeginsWith();

    [GeneratedRegex(@"^\*([^*?~]+)\z", RegexOptions.CultureInvariant)]
    private static partial Regex EndsWith();

    [GeneratedRegex(@"^-?[0-9]+(\.[0-9]+)?([eE][-+]?[0-9]+)?\z", RegexOptions.CultureInvariant)]
    private static partial Regex InvariantNumber();

    private static AutoFilterCondition ConditionFromFile(XlsxCustomFilter condition, CultureInfo culture)
    {
        var value = condition.Value;
        switch (condition.Operator)
        {
            case XlsxFilterOperator.Equal:
                if (Contains().Match(value) is { Success: true } contains) return new AutoFilterCondition(AutoFilterOperator.Contains, contains.Groups[1].Value);
                if (BeginsWith().Match(value) is { Success: true } begins) return new AutoFilterCondition(AutoFilterOperator.BeginsWith, begins.Groups[1].Value);
                if (EndsWith().Match(value) is { Success: true } ends) return new AutoFilterCondition(AutoFilterOperator.EndsWith, ends.Groups[1].Value);
                return new AutoFilterCondition(AutoFilterOperator.EqualTo, OperandFromFile(value, culture));
            case XlsxFilterOperator.NotEqual:
                return Contains().Match(value) is { Success: true } inner
                    ? new AutoFilterCondition(AutoFilterOperator.DoesNotContain, inner.Groups[1].Value)
                    : new AutoFilterCondition(AutoFilterOperator.NotEqualTo, OperandFromFile(value, culture));
            case XlsxFilterOperator.GreaterThan: return new AutoFilterCondition(AutoFilterOperator.GreaterThan, OperandFromFile(value, culture));
            case XlsxFilterOperator.GreaterThanOrEqual: return new AutoFilterCondition(AutoFilterOperator.GreaterThanOrEqual, OperandFromFile(value, culture));
            case XlsxFilterOperator.LessThan: return new AutoFilterCondition(AutoFilterOperator.LessThan, OperandFromFile(value, culture));
            case XlsxFilterOperator.LessThanOrEqual: return new AutoFilterCondition(AutoFilterOperator.LessThanOrEqual, OperandFromFile(value, culture));
            default: throw new InvalidOperationException($"Internal: the filter operator {condition.Operator} is not mapped.");
        }
    }

    /// <summary>A value the file holds as an invariant number, as the Sheet's culture types it; any other value as it stands.</summary>
    private static string OperandFromFile(string value, CultureInfo culture) =>
        InvariantNumber().IsMatch(value) && double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var number) && double.IsFinite(number)
            ? SheetAutoFilter.OperandText(number, culture)
            : value;

    private static XlsxFilterColumn CriterionToFile(int column, AutoFilterCriterion criterion, CultureInfo culture) => criterion switch
    {
        AutoFilterValueList values => new XlsxValueFilter(column, [.. values.Values], values.Blanks),
        AutoFilterConditions conditions => new XlsxCustomFilters(column, [.. conditions.Conditions.Select(c => ConditionToFile(c, culture))], conditions.Join == AutoFilterJoin.And),
        _ => throw new InvalidOperationException($"Internal: a criterion of kind {criterion.GetType().Name} is not mapped."),
    };

    private static XlsxCustomFilter ConditionToFile(AutoFilterCondition condition, CultureInfo culture)
    {
        var operand = condition.Operand;
        return condition.Operator switch
        {
            AutoFilterOperator.BeginsWith => new XlsxCustomFilter(XlsxFilterOperator.Equal, operand + "*"),
            AutoFilterOperator.EndsWith => new XlsxCustomFilter(XlsxFilterOperator.Equal, "*" + operand),
            AutoFilterOperator.Contains => new XlsxCustomFilter(XlsxFilterOperator.Equal, "*" + operand + "*"),
            AutoFilterOperator.DoesNotContain => new XlsxCustomFilter(XlsxFilterOperator.NotEqual, "*" + operand + "*"),
            AutoFilterOperator.EqualTo => new XlsxCustomFilter(XlsxFilterOperator.Equal, OperandToFile(operand, culture)),
            AutoFilterOperator.NotEqualTo => new XlsxCustomFilter(XlsxFilterOperator.NotEqual, OperandToFile(operand, culture)),
            AutoFilterOperator.GreaterThan => new XlsxCustomFilter(XlsxFilterOperator.GreaterThan, OperandToFile(operand, culture)),
            AutoFilterOperator.GreaterThanOrEqual => new XlsxCustomFilter(XlsxFilterOperator.GreaterThanOrEqual, OperandToFile(operand, culture)),
            AutoFilterOperator.LessThan => new XlsxCustomFilter(XlsxFilterOperator.LessThan, OperandToFile(operand, culture)),
            AutoFilterOperator.LessThanOrEqual => new XlsxCustomFilter(XlsxFilterOperator.LessThanOrEqual, OperandToFile(operand, culture)),
            _ => throw new InvalidOperationException($"Internal: the filter operator {condition.Operator} is not mapped."),
        };
    }

    /// <summary>An operand that reads as a number in the Sheet's culture, and holds no wildcard, in the file's invariant form; any other as it stands.</summary>
    private static string OperandToFile(string operand, CultureInfo culture)
    {
        if (operand.Contains('*') || operand.Contains('?')) return operand;
        return SheetAutoFilter.OperandNumber(operand, culture) is { } number ? number.ToString("R", CultureInfo.InvariantCulture) : operand;
    }
}
