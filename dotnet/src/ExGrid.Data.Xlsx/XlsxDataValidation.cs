namespace ExGrid.Data.Xlsx;

/// <summary>What a data validation lets into a cell (ECMA-376 <c>ST_DataValidationType</c>).</summary>
public enum XlsxDataValidationType
{
    /// <summary>Anything: a validation that has a prompt alone.</summary>
    None,
    /// <summary>A whole number, by <see cref="XlsxDataValidation.Operator"/>.</summary>
    Whole,
    /// <summary>A number, by <see cref="XlsxDataValidation.Operator"/>.</summary>
    Decimal,
    /// <summary>One of the values its Formula names: a range, or a text of values separated by commas, as <c>"open,closed"</c>.</summary>
    List,
    /// <summary>A date, by <see cref="XlsxDataValidation.Operator"/>.</summary>
    Date,
    /// <summary>A time, by <see cref="XlsxDataValidation.Operator"/>.</summary>
    Time,
    /// <summary>A text as long as <see cref="XlsxDataValidation.Operator"/> says.</summary>
    TextLength,
    /// <summary>What makes its Formula true.</summary>
    Custom,
}

/// <summary>What Excel does about an entry that breaks a data validation (ECMA-376 <c>ST_DataValidationErrorStyle</c>).</summary>
public enum XlsxDataValidationErrorStyle
{
    /// <summary>Stops it.</summary>
    Stop,
    /// <summary>Asks whether it goes in.</summary>
    Warning,
    /// <summary>Tells of it.</summary>
    Information,
}

/// <summary>
/// One data validation of a worksheet (<c>&lt;dataValidation&gt;</c>, ECMA-376 Part 1, §18.3.1.32), as
/// <see cref="XlsxSheetReader.DataValidations"/> gives it and <see cref="XlsxSheetWriter.AddDataValidation"/> writes it: the cells it
/// applies to, what it lets in, and what it says. What is left at its default is the file's, which is not always Excel's: a
/// validation of Excel's own sets <see cref="AllowBlank"/>, <see cref="ShowsInputMessage"/> and <see cref="ShowsErrorMessage"/>.
/// </summary>
/// <param name="Reference">The ranges it applies to, as <c>sqref</c> writes them: <c>A1:B7 D4</c>.</param>
/// <param name="Type">What it lets in.</param>
public sealed record XlsxDataValidation(string Reference, XlsxDataValidationType Type)
{
    /// <summary>What a number, a date, a time or a length is compared by.</summary>
    public XlsxConditionalOperator Operator { get; init; } = XlsxConditionalOperator.Between;

    /// <summary>Its operands as the file stores them, without the leading <c>=</c>: two for <see cref="XlsxConditionalOperator.Between"/> and
    /// <see cref="XlsxConditionalOperator.NotBetween"/>, one for the other operators, a list and a Formula of its own, and none
    /// for <see cref="XlsxDataValidationType.None"/>.</summary>
    public IReadOnlyList<string> Formulas { get; init; } = [];

    /// <summary>Whether a blank cell is let in, and any entry while an operand names a blank one.</summary>
    public bool AllowBlank { get; init; }

    /// <summary>Whether a list hides its drop-down, which the file calls <c>showDropDown</c>.</summary>
    public bool HidesDropDown { get; init; }

    /// <summary>Whether the prompt is shown while a cell of it is selected.</summary>
    public bool ShowsInputMessage { get; init; }

    /// <summary>Whether an entry that breaks it raises the error alert; where it does not, every entry goes in.</summary>
    public bool ShowsErrorMessage { get; init; }

    /// <summary>What the alert does about the entry.</summary>
    public XlsxDataValidationErrorStyle ErrorStyle { get; init; }

    /// <summary>The alert's title, or null for none.</summary>
    public string? ErrorTitle { get; init; }

    /// <summary>The alert's text, or null for none.</summary>
    public string? Error { get; init; }

    /// <summary>The prompt's title, or null for none.</summary>
    public string? PromptTitle { get; init; }

    /// <summary>The prompt's text, or null for none.</summary>
    public string? Prompt { get; init; }

    /// <summary>The input method the East Asian editions of Excel turn on for its cells (<c>ST_DataValidationImeMode</c>), as
    /// <c>hiragana</c>, or null where the file names none.</summary>
    public string? ImeMode { get; init; }

    /// <summary>Whether it stands in the worksheet's extension list (<c>extLst</c>), where Excel writes one whose Formula reads
    /// another sheet.</summary>
    public bool IsExtension { get; init; }

    /// <summary>Whether what it lets in is compared by <see cref="Operator"/>.</summary>
    internal bool Compares => Type is not (XlsxDataValidationType.None or XlsxDataValidationType.List or XlsxDataValidationType.Custom);

    /// <summary>How many operands it takes.</summary>
    internal int Takes => Type == XlsxDataValidationType.None ? 0
        : Compares && Operator is XlsxConditionalOperator.Between or XlsxConditionalOperator.NotBetween ? 2 : 1;

    /// <summary>How its shape is wrong for its type, or null where it is right.</summary>
    internal string? WhyNotOne()
    {
        if (!XlsxConditionalFormat.IsRanges(Reference))
            return "covers no ranges of the sheet";
        if (!Enum.IsDefined(Type))
            return "is of no type a file knows";
        if (!Enum.IsDefined(Operator))
            return "compares by no operator a file knows";
        if (!Enum.IsDefined(ErrorStyle))
            return "has no alert style a file knows";
        return Formulas.Count == Takes ? null : FormattableString.Invariant($"has {Formulas.Count} operands where it takes {Takes}");
    }
}

/// <summary>
/// A worksheet's data validations as read (<see cref="XlsxSheetReader.DataValidations"/>): those the model holds, in the file's order,
/// and the names of what else the file holds, each once: <c>list</c> (a list written out with an item that holds a comma, which
/// Excel writes in a form of its own), and <c>dataValidation</c> (one whose type, ranges, operator, alert style or operands are
/// not ones the model has).
/// </summary>
/// <param name="Validations">The data validations, in the file's order, those of the extension list last.</param>
/// <param name="NotRead">What the file holds that <paramref name="Validations"/> does not.</param>
public sealed record XlsxDataValidationsRead(IReadOnlyList<XlsxDataValidation> Validations, IReadOnlyList<string> NotRead);
