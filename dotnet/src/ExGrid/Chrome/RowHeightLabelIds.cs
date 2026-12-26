namespace ExGrid.Chrome;

/// <summary>
/// The words of the Row height form (ADR-0871), which <see cref="GridCommandIds.RowHeight"/> opens, by id:
/// the ids <c>ExGrid.CommandLabel</c> and a Chrome's <see cref="IGridChrome.Words"/> are asked for, with
/// <see cref="BuiltInCommandLabels"/> the English beneath.
/// </summary>
public static class RowHeightLabelIds
{
    /// <summary>Where <see cref="Title"/> holds the row's heading, or its position where no Row Headings stand.</summary>
    public const string RowPlaceholder = "{row}";

    /// <summary>Where <see cref="OutOfRange"/> holds the least height the form takes.</summary>
    public const string MinPlaceholder = "{min}";

    /// <summary>Where <see cref="OutOfRange"/> holds the greatest height the form takes.</summary>
    public const string MaxPlaceholder = "{max}";

    /// <summary>The form's accessible name, holding <see cref="RowPlaceholder"/>.</summary>
    public const string Title = "row-height-title";

    /// <summary>The height field's label.</summary>
    public const string Field = "row-height-field";

    /// <summary>The height field's label where the heights are typed in points, as an ExSheet's are (ADR-0873).</summary>
    public const string FieldInPoints = "row-height-field-in-points";

    /// <summary>The button that applies the typed height.</summary>
    public const string Apply = "row-height-apply";

    /// <summary>The button that closes the form and changes nothing.</summary>
    public const string Cancel = "row-height-cancel";

    /// <summary>The refusal of a height that is not a whole number between <see cref="MinPlaceholder"/> and
    /// <see cref="MaxPlaceholder"/>, shown under the field and announced.</summary>
    public const string OutOfRange = "row-height-out-of-range";

    /// <summary>The refusal of a height in points that is not a number between <see cref="MinPlaceholder"/> and
    /// <see cref="MaxPlaceholder"/>, shown and announced as <see cref="OutOfRange"/> is (ADR-0873).</summary>
    public const string OutOfRangeInPoints = "row-height-out-of-range-in-points";
}
