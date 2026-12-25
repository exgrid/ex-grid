namespace ExGrid.Chrome;

/// <summary>
/// The words of the form a Computed Column is added and changed in (ADR-0894), which
/// <see cref="GridCommandIds.AddComputedColumn"/> and <see cref="GridCommandIds.EditComputedColumn"/> open, by id: the ids
/// <c>ExGrid.CommandLabel</c> and a Chrome's <see cref="IGridChrome.Words"/> are asked for, with
/// <see cref="BuiltInCommandLabels"/> the English beneath.
/// </summary>
public static class ComputedColumnLabelIds
{
    /// <summary>Where a word holds a column's header.</summary>
    public const string ColumnPlaceholder = "{column}";

    /// <summary>Where <see cref="Function"/> holds the function's name.</summary>
    public const string NamePlaceholder = "{name}";

    /// <summary>Where <see cref="Unread"/> holds the place, counted from 1.</summary>
    public const string AtPlaceholder = "{at}";

    /// <summary>The form's name for a column to add.</summary>
    public const string AddTitle = "computed-column-add-title";

    /// <summary>The form's name for one there is, its header at <see cref="ColumnPlaceholder"/>.</summary>
    public const string EditTitle = "computed-column-edit-title";

    /// <summary>The label of the field of the column's header.</summary>
    public const string Name = "computed-column-name";

    /// <summary>The label of the formula's field.</summary>
    public const string Formula = "computed-column-formula";

    /// <summary>The name of the buttons that write a column into the formula.</summary>
    public const string Insert = "computed-column-insert";

    /// <summary>The label of the list of number formats.</summary>
    public const string Format = "computed-column-format";

    /// <summary>The format that shows the number as it is.</summary>
    public const string Plain = "computed-column-plain";

    /// <summary>The button that adds or changes the column.</summary>
    public const string Apply = "computed-column-apply";

    /// <summary>The button that closes the form and changes nothing.</summary>
    public const string Cancel = "computed-column-cancel";

    /// <summary>The refusal of a column without a name.</summary>
    public const string NoName = "computed-column-no-name";

    /// <summary>The refusal of a formula that reads no column.</summary>
    public const string NoColumn = "computed-column-no-column";

    /// <summary>The refusal of a formula that reads a column not there, its name at <see cref="ColumnPlaceholder"/>.</summary>
    public const string UnknownColumn = "computed-column-unknown-column";

    /// <summary>The refusal of a formula that reads a column of something else, its header at <see cref="ColumnPlaceholder"/>.</summary>
    public const string NotANumber = "computed-column-not-a-number";

    /// <summary>The refusal of a formula that reads the column itself, or one computed from it, at <see cref="ColumnPlaceholder"/>.</summary>
    public const string Circle = "computed-column-circle";

    /// <summary>The refusal of a formula that divides by a number that is 0.</summary>
    public const string ZeroDivisor = "computed-column-zero-divisor";

    /// <summary>The refusal of a formula with a parenthesis left open.</summary>
    public const string OpenParenthesis = "computed-column-open-parenthesis";

    /// <summary>The refusal of a formula that calls a function, at <see cref="NamePlaceholder"/>.</summary>
    public const string Function = "computed-column-function";

    /// <summary>The refusal of a formula that reads a whole column, at <see cref="ColumnPlaceholder"/>.</summary>
    public const string WholeColumn = "computed-column-whole-column";

    /// <summary>The refusal of a formula that ends where more of it is due, after an operation, say.</summary>
    public const string Unfinished = "computed-column-unfinished";

    /// <summary>The refusal of a formula that cannot be read, the place at <see cref="AtPlaceholder"/>, counted from 1.</summary>
    public const string Unread = "computed-column-unread";
}
