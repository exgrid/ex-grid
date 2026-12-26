namespace ExSheet.Engine;

/// <summary>Why the engine does not compute an Unread Cell's Formula (ADR-0835).</summary>
public enum UnreadReason
{
    /// <summary>Its text is one the engine cannot read.</summary>
    Formula,

    /// <summary>It reads a defined name that is not carried.</summary>
    DefinedName,

    /// <summary>It reads another workbook.</summary>
    OtherWorkbook,

    /// <summary>It reads an Excel Table that is not carried.</summary>
    ExcelTable,

    /// <summary>An array formula (Ctrl+Shift+Enter) that ExSheet's spilling Formula would answer otherwise.</summary>
    ArrayFormula,

    /// <summary>Part of a What-If data table.</summary>
    DataTable,
}

/// <summary>How a file enters an Unread Cell's Formula (ADR-0835).</summary>
public enum UnreadEntered
{
    /// <summary>In its cell alone.</summary>
    Cell,

    /// <summary>With Ctrl+Shift+Enter, over the cells it fills.</summary>
    Array,

    /// <summary>As one that spills.</summary>
    DynamicArray,
}

/// <summary>
/// What an Unread Cell holds beside its Formula's text (ADR-0835). The cell shows the Values the file saved, and they do not
/// follow a change of the cells the Formula reads. Immutable.
/// </summary>
public sealed class UnreadFormula : IEquatable<UnreadFormula>
{
    /// <summary>What a file saved for a Formula the engine does not compute.</summary>
    /// <param name="reason">Why the engine does not compute it.</param>
    /// <param name="values">The Values the file saved, row by row over the cells the Formula fills; <see langword="null"/> where it saved none.</param>
    /// <param name="entered">How the file enters it.</param>
    /// <exception cref="ArgumentException">The Values are not a rectangle, more than one for a Formula entered in its cell alone, or none a file saves.</exception>
    public UnreadFormula(UnreadReason reason, IReadOnlyList<IReadOnlyList<Value?>> values, UnreadEntered entered = UnreadEntered.Cell)
    {
        ArgumentNullException.ThrowIfNull(values);
        if (values.Count == 0 || values[0].Count == 0 || values.Any(r => r.Count != values[0].Count)) throw new ArgumentException("An Unread Cell has the Values of a rectangle of cells.", nameof(values));
        if (entered == UnreadEntered.Cell && (values.Count > 1 || values[0].Count > 1)) throw new ArgumentException("A Formula entered in its cell alone has one Value.", nameof(values));
        foreach (var value in values.SelectMany(r => r))
        {
            if (value is { IsError: true } error && (error.IsRefused || error.Error is ErrorValue.Circ or ErrorValue.GettingData)) throw new ArgumentException($"{error.Error.ToText()} is no Value a file saves.", nameof(values));
        }
        Reason = reason;
        Values = Array.AsReadOnly(values.Select(r => (IReadOnlyList<Value?>)Array.AsReadOnly(r.ToArray())).ToArray());
        Entered = entered;
    }

    /// <summary>Why the engine does not compute it.</summary>
    public UnreadReason Reason { get; }

    /// <summary>How the file enters it.</summary>
    public UnreadEntered Entered { get; }

    /// <summary>The Values the file saved, row by row over the cells the Formula fills; <see langword="null"/> where it saved none.</summary>
    public IReadOnlyList<IReadOnlyList<Value?>> Values { get; }

    /// <summary>The same with no Value: what a copy of the cell holds, which the file saved none for.</summary>
    internal UnreadFormula WithoutValues => new(Reason, [.. Values.Select(r => new Value?[r.Count])], Entered);

    /// <summary>Whether the two are the same in every part.</summary>
    public bool Equals(UnreadFormula? other) =>
        other is not null && Reason == other.Reason && Entered == other.Entered && Values.Count == other.Values.Count
        && Values.Zip(other.Values, (a, b) => a.SequenceEqual(b)).All(same => same);

    /// <inheritdoc />
    public override bool Equals(object? obj) => Equals(obj as UnreadFormula);

    /// <inheritdoc />
    public override int GetHashCode() => HashCode.Combine(Reason, Entered, Values.Count, Values[0].Count, Values[0][0]);
}

/// <summary>Which of the three things an <see cref="UnreadMark"/> says.</summary>
public enum UnreadMarkKind
{
    /// <summary>The cell is an Unread Cell, or one its Values fill: it shows what the file saved.</summary>
    Formula,

    /// <summary>The cell's Formula is computed, from the Value of an Unread Cell, directly or through others.</summary>
    Dependent,

    /// <summary>The cell's Number Format is one the engine does not read, and its Value is shown in General.</summary>
    NumberFormat,
}

/// <summary>What a cell shows that the engine did not compute, or could not show as the file does (ADR-0835).</summary>
/// <param name="Kind">Which of the three.</param>
public sealed record UnreadMark(UnreadMarkKind Kind)
{
    /// <summary>For <see cref="UnreadMarkKind.Formula"/>, why the engine does not compute it.</summary>
    public UnreadReason? Reason { get; init; }

    /// <summary>For <see cref="UnreadMarkKind.Formula"/>, the cell that holds the Formula.</summary>
    public CellAddress? Anchor { get; init; }

    /// <summary>For <see cref="UnreadMarkKind.NumberFormat"/>, the format's code as the file spells it.</summary>
    public string? Code { get; init; }
}
