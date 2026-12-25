namespace ExGrid;

/// <summary>
/// How the clauses of one column's filter combine. Or exists only inside a column;
/// columns always combine with And (ADR-0009).
/// </summary>
public enum FilterCombinator
{
    /// <summary>A value matches when every clause matches.</summary>
    And,

    /// <summary>A value matches when any clause matches.</summary>
    Or,
}

/// <summary>
/// One condition on one column. <paramref name="Value"/> carries the operand for every
/// operator except <see cref="FilterOperator.In"/>, which uses <paramref name="Values"/>
/// (a null entry there explicitly selects Blanks — ADR-0023). IsBlank / IsNotBlank take
/// neither.
/// </summary>
public sealed record FilterClause(
    FilterOperator Operator,
    object? Value = null,
    IReadOnlyList<object?>? Values = null);

/// <summary>One column's filter: clauses combined with a single combinator (ADR-0009).</summary>
public sealed record FilterSpec(
    IReadOnlyList<FilterClause> Clauses,
    FilterCombinator Combinator = FilterCombinator.And)
{
    /// <summary>The period the clauses are the bounds of (ADR-0854), on a Date column: "this month", say. A source
    /// evaluates the clauses alone; the grid shows the name, and writes the clauses again as the day turns.</summary>
    public FilterPeriod? Period { get; init; }
}
