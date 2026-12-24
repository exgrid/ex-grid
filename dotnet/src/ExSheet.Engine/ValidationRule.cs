using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>What a <see cref="NumberRule"/> compares with its operands (ADR-0773), in the order Excel lists them.</summary>
public enum ValidationNumberKind
{
    /// <summary>A whole number.</summary>
    Whole,

    /// <summary>Any number.</summary>
    Decimal,

    /// <summary>A day, which is a number.</summary>
    Date,

    /// <summary>A time of day, which is a number.</summary>
    Time,

    /// <summary>What <c>LEN</c> answers for the cell.</summary>
    TextLength,
}

/// <summary>
/// What a <see cref="DataValidation"/> allows (ADR-0773 section 1). An operand, a source and a Formula are in invariant syntax,
/// beginning with <c>=</c>: <c>=5</c>, <c>=$B$1</c>. A relative Reference in one is written for the top-left corner of the
/// validation's ranges taken together, and follows each cell from there.
/// </summary>
public abstract record ValidationRule
{
    private protected ValidationRule()
    {
    }

    /// <summary>Its name in a Sheet Document, and in the TypeScript engine.</summary>
    internal abstract string Kind { get; }

    /// <summary>The Formula the engine judges it by for <paramref name="cell"/>, or <see langword="null"/> for a list and for any value.</summary>
    internal virtual string? JudgedBy(string cell) => null;

    /// <summary>The operands of a rule that compares, in order; none for any other.</summary>
    internal virtual IEnumerable<string> Operands => [];

    /// <summary>It with each Formula it holds mapped; the same instance where none changed.</summary>
    internal virtual ValidationRule MapFormulas(Func<string, string> map) => this;

    /// <summary>It checked, its Formulas as the engine writes them.</summary>
    internal virtual ValidationRule Checked() => this;

    private protected static string CheckedFormula(string formula) => RuleFormula.Checked(formula, "A Data Validation", "ADR-0773");
}

/// <summary>Any value, for a validation that has an Input Message alone (ADR-0773).</summary>
public sealed record AnyValueRule : ValidationRule
{
    internal override string Kind => "any";
}

/// <summary>
/// A number, or the length of the text, compared with one operand, or with two for <see cref="ConditionOperator.Between"/> and
/// <see cref="ConditionOperator.NotBetween"/> (ADR-0773).
/// </summary>
/// <param name="Compared">What is compared; a number that is not whole breaks <see cref="ValidationNumberKind.Whole"/> whatever the operands.</param>
/// <param name="Operator">How it is compared.</param>
/// <param name="First">The first operand, a Formula: <c>=5</c>, <c>=$B$1</c>.</param>
/// <param name="Second">The second operand of the two that take one; <see langword="null"/> for the rest.</param>
public sealed record NumberRule(ValidationNumberKind Compared, ConditionOperator Operator, string First, string? Second = null) : ValidationRule
{
    internal override string Kind => SheetWire.Camel(Compared);

    internal override IEnumerable<string> Operands => Second is null ? [First] : [First, Second];

    // An operand is read as a number, so that one that is text is an Error Value and lets nothing in, where text compared as
    // it is stands above every number (ADR-0773 section 2).
    internal override string JudgedBy(string cell) => Compared switch
    {
        ValidationNumberKind.TextLength => $"={Comparison($"LEN({cell})")}",
        ValidationNumberKind.Whole => $"=IF(ISNUMBER({cell}),AND(INT({cell})={cell},{Comparison(cell)}),FALSE)",
        _ => $"=IF(ISNUMBER({cell}),{Comparison(cell)},FALSE)",
    };

    private string Comparison(string compared)
    {
        var low = $"({First[1..]})+0";
        var high = Second is null ? "" : $"({Second[1..]})+0";
        return Operator switch
        {
            ConditionOperator.Between => $"AND({compared}>={low},{compared}<={high})",
            ConditionOperator.NotBetween => $"OR({compared}<{low},{compared}>{high})",
            ConditionOperator.Equal => $"{compared}={low}",
            ConditionOperator.NotEqual => $"{compared}<>{low}",
            ConditionOperator.GreaterThan => $"{compared}>{low}",
            ConditionOperator.LessThan => $"{compared}<{low}",
            ConditionOperator.GreaterThanOrEqual => $"{compared}>={low}",
            ConditionOperator.LessThanOrEqual => $"{compared}<={low}",
            _ => throw new InvalidOperationException($"Internal: {Operator} is an operator."),
        };
    }

    internal override ValidationRule MapFormulas(Func<string, string> map)
    {
        var first = map(First);
        var second = Second is null ? null : map(Second);
        return first == First && second == Second ? this : this with { First = first, Second = second };
    }

    internal override ValidationRule Checked()
    {
        if (!Enum.IsDefined(Compared)) throw new ArgumentOutOfRangeException(nameof(Compared), Compared, "Not a ValidationNumberKind.");
        if (!Enum.IsDefined(Operator)) throw new ArgumentOutOfRangeException(nameof(Operator), Operator, "Not a ConditionOperator.");
        var two = Operator is ConditionOperator.Between or ConditionOperator.NotBetween;
        if (two != Second is not null) throw new ArgumentException($"'{Operator}' compares with {(two ? "two operands" : "one operand")}.", nameof(Second));
        return this with { First = CheckedFormula(First), Second = Second is null ? null : CheckedFormula(Second) };
    }
}

/// <summary>One of the texts written in it (ADR-0773): matched as each would be read if typed, a text regarding case.</summary>
public sealed record ListRule : ValidationRule
{
    /// <summary>A list written out.</summary>
    /// <param name="items">Its items, in order: none empty, none beginning or ending with a space, none holding a comma, and at most 255 characters together with their commas.</param>
    public ListRule(IEnumerable<string> items)
    {
        ArgumentNullException.ThrowIfNull(items);
        Items = [.. items];
    }

    /// <summary>Its items, in the order its drop-down offers them.</summary>
    public IReadOnlyList<string> Items { get; }

    internal override string Kind => "list";

    internal override ValidationRule Checked()
    {
        if (Items.Count == 0) throw new ArgumentException("A list has at least one item.", nameof(Items));
        foreach (var item in Items)
        {
            if (string.IsNullOrEmpty(item) || item.Trim() != item) throw new ArgumentException($"'{item}' is no item of a list: it is empty, or begins or ends with a space.", nameof(Items));
            if (item.AsSpan().ContainsAny(',', '\r', '\n')) throw new ArgumentException($"'{item}' is no item of a list: a comma and a line's end part items.", nameof(Items));
        }
        if (string.Join(',', Items).Length > DataValidation.LongestList)
        {
            throw new ArgumentException($"A list written out holds at most {DataValidation.LongestList} characters with its commas; a longer one is read from cells.", nameof(Items));
        }
        return this;
    }

    /// <summary>Whether two lists hold the same items in the same order.</summary>
    public bool Equals(ListRule? other) => other is not null && Items.SequenceEqual(other.Items, StringComparer.Ordinal);

    /// <inheritdoc/>
    public override int GetHashCode() => Items.Aggregate(Items.Count, HashCode.Combine);
}

/// <summary>One of the values of the cells its source names, or of what the source computes (ADR-0773): matched as <c>=</c> compares, without regard to case.</summary>
/// <param name="Source">A Formula: <c>=$E$1:$E$9</c>, <c>=F1#</c>, <c>=INDIRECT(A2)</c>.</param>
public sealed record ListFromRule(string Source) : ValidationRule
{
    internal override string Kind => "listFrom";

    internal override ValidationRule MapFormulas(Func<string, string> map) => map(Source) is var source && source == Source ? this : new ListFromRule(source);

    internal override ValidationRule Checked() => new ListFromRule(CheckedFormula(Source));
}

/// <summary>What makes a Formula answer TRUE, or a number other than 0 (ADR-0773).</summary>
/// <param name="Formula">The Formula: <c>=COUNTIF($A$2:$A$99,A2)=1</c>.</param>
public sealed record CustomRule(string Formula) : ValidationRule
{
    internal override string Kind => "custom";

    internal override string JudgedBy(string cell) => Formula;

    internal override ValidationRule MapFormulas(Func<string, string> map) => map(Formula) is var formula && formula == Formula ? this : new CustomRule(formula);

    internal override ValidationRule Checked() => new CustomRule(CheckedFormula(Formula));
}
