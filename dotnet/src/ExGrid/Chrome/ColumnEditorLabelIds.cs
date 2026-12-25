namespace ExGrid.Chrome;

/// <summary>
/// The words of a column that declares its editor (<see cref="GridColumn{TRow}.Editor"/>, ADR-0850), by id: the ids
/// <c>ExGrid.CommandLabel</c> and a Chrome's <see cref="IGridChrome.Words"/> are asked for, with
/// <see cref="BuiltInCommandLabels"/> the English beneath.
/// </summary>
public static class ColumnEditorLabelIds
{
    /// <summary>Where a refusal holds the text typed.</summary>
    public const string TextPlaceholder = "{text}";

    /// <summary>Where <see cref="BelowMin"/> holds the smallest number allowed.</summary>
    public const string MinPlaceholder = "{min}";

    /// <summary>Where <see cref="AboveMax"/> holds the largest number allowed.</summary>
    public const string MaxPlaceholder = "{max}";

    /// <summary>Where <see cref="MoreChoices"/> holds how many choices are listed.</summary>
    public const string ShownPlaceholder = "{shown}";

    /// <summary>Where <see cref="MoreChoices"/> holds how many choices there are.</summary>
    public const string CountPlaceholder = "{count}";

    /// <summary>The refusal of a text that is none of the choices.</summary>
    public const string NotAChoice = "column-editor-not-a-choice";

    /// <summary>The refusal of a number below the smallest allowed.</summary>
    public const string BelowMin = "column-editor-below-min";

    /// <summary>The refusal of a number above the largest allowed.</summary>
    public const string AboveMax = "column-editor-above-max";

    /// <summary>The refusal of a date before the first day allowed, which <see cref="MinPlaceholder"/> holds.</summary>
    public const string BeforeMin = "column-editor-before-min";

    /// <summary>The refusal of a date after the last day allowed, which <see cref="MaxPlaceholder"/> holds.</summary>
    public const string AfterMax = "column-editor-after-max";

    /// <summary>The calendar's button to the month before the one shown.</summary>
    public const string PreviousMonth = "column-editor-previous-month";

    /// <summary>The calendar's button to the month after the one shown.</summary>
    public const string NextMonth = "column-editor-next-month";

    /// <summary>The line under a list of choices too long to show whole.</summary>
    public const string MoreChoices = "column-editor-more-choices";

    /// <summary>A commit whose row's choices failed to arrive.</summary>
    public const string ChoicesNotArrived = "column-editor-choices-not-arrived";
}
