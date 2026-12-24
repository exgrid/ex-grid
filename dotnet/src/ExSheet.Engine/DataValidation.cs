using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>What is done about an entry that breaks a <see cref="DataValidation"/> (ADR-0773 section 3), in the order Excel lists them.</summary>
public enum ValidationAlertStyle
{
    /// <summary>It is stopped: the editor holds it.</summary>
    Stop,

    /// <summary>It is asked about: entered, gone back to or given up.</summary>
    Warning,

    /// <summary>It is told of: entered or given up.</summary>
    Information,
}

/// <summary>An Input Message (CONTEXT.md; ADR-0773): a title and a text, either one empty for none.</summary>
/// <param name="Title">Its title, up to 32 characters.</param>
/// <param name="Text">Its text, up to 255 characters.</param>
public sealed record ValidationMessage(string Title, string Text)
{
    /// <summary>No message.</summary>
    public static ValidationMessage None { get; } = new("", "");

    /// <summary>Whether it says nothing.</summary>
    internal bool IsEmpty => Title.Length == 0 && Text.Length == 0;
}

/// <summary>An Error Alert (CONTEXT.md; ADR-0773): its style, a title and a text, either one empty for Excel's own words.</summary>
/// <param name="Style">What is done about the entry.</param>
/// <param name="Title">Its title, up to 32 characters.</param>
/// <param name="Text">Its text, up to 224 characters.</param>
public sealed record ValidationAlert(ValidationAlertStyle Style, string Title = "", string Text = "")
{
    /// <summary>Excel's default: Stop, in its own words.</summary>
    public static ValidationAlert Default { get; } = new(ValidationAlertStyle.Stop);
}

/// <summary>
/// A Data Validation (CONTEXT.md; ADR-0773): what may be typed into the cells of its ranges, and what is said about it. A
/// cell has at most one. Immutable.
/// </summary>
public sealed class DataValidation : IEquatable<DataValidation>, IRangedRule<DataValidation>
{
    /// <summary>The longest title of an Input Message and of an Error Alert: Excel's limit.</summary>
    public const int LongestTitle = 32;

    /// <summary>The longest text of an Input Message: Excel's limit.</summary>
    public const int LongestInputText = 255;

    /// <summary>The longest text of an Error Alert: Excel's limit.</summary>
    public const int LongestAlertText = 224;

    /// <summary>The longest list written out, with its commas: what a file can hold.</summary>
    public const int LongestList = 255;

    private readonly bool _ignoreBlank = true;
    private readonly bool _dropDown = true;
    private readonly ValidationMessage _inputMessage = ValidationMessage.None;
    private readonly ValidationAlert _errorAlert = ValidationAlert.Default;
    private (string Formula, Node Node)? _judged;
    private Node? _source;
    private IReadOnlyList<Node>? _operands;

    /// <summary>A validation over <paramref name="ranges"/>, each setting Excel's default unless given.</summary>
    /// <param name="ranges">The ranges it applies to, one at least; one given twice counts once.</param>
    /// <param name="rule">What it allows.</param>
    /// <exception cref="ArgumentException">
    /// There is no range; a list is empty, holds an empty item or one with a comma, or is over 255 characters written out; an
    /// operator has another number of operands; or a Formula names a Linked Table, which a rule cannot read (ADR-0773).
    /// </exception>
    /// <exception cref="FormulaSyntaxException">A Formula of the rule cannot be read.</exception>
    public DataValidation(IEnumerable<CellRange> ranges, ValidationRule rule)
        : this(RangedRules.Distinct(ranges, "A Data Validation"), (rule ?? throw new ArgumentNullException(nameof(rule))).Checked(), null)
    {
    }

    private DataValidation(IReadOnlyList<CellRange> ranges, ValidationRule rule, DataValidation? from)
    {
        Ranges = ranges;
        Rule = rule;
        Corner = RangedRules.CornerOf(ranges);
        if (from is null) return;
        IgnoreBlank = from.IgnoreBlank;
        DropDown = from.DropDown;
        _inputMessage = from.InputMessage;
        ShowsInputMessage = from.ShowsInputMessage;
        _errorAlert = from.ErrorAlert;
        RaisesErrorAlert = from.RaisesErrorAlert;
    }

    /// <summary>The ranges it applies to, in the order given, each once.</summary>
    public IReadOnlyList<CellRange> Ranges { get; }

    /// <summary>What it allows; its Formulas as the engine writes them.</summary>
    public ValidationRule Rule { get; }

    /// <summary>Whether a blank entry breaks nothing, and neither does any entry while an operand is a Reference to a blank cell; it does, unless false. True for any value.</summary>
    public bool IgnoreBlank
    {
        get => _ignoreBlank;
        init => _ignoreBlank = value || Rule is AnyValueRule;
    }

    /// <summary>Whether a list shows its drop-down beside the selected cell; it does, unless false. True for a rule that is no list.</summary>
    public bool DropDown
    {
        get => _dropDown;
        init => _dropDown = value || Rule is not (ListRule or ListFromRule);
    }

    /// <summary>The Input Message, shown while a cell of the ranges is selected; none unless given.</summary>
    /// <exception cref="ArgumentException">Its title or its text is over Excel's limit.</exception>
    public ValidationMessage InputMessage
    {
        get => _inputMessage;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            CheckMessage(value.Title, value.Text, "An Input Message", LongestInputText);
            _inputMessage = value;
        }
    }

    /// <summary>Whether the Input Message is shown; it is, unless false.</summary>
    public bool ShowsInputMessage { get; init; } = true;

    /// <summary>The Error Alert; Excel's Stop in its own words unless given.</summary>
    /// <exception cref="ArgumentException">Its title or its text is over Excel's limit, or its style is none.</exception>
    public ValidationAlert ErrorAlert
    {
        get => _errorAlert;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            if (!Enum.IsDefined(value.Style)) throw new ArgumentOutOfRangeException(nameof(value), value.Style, "Not a ValidationAlertStyle.");
            CheckMessage(value.Title, value.Text, "An Error Alert", LongestAlertText);
            _errorAlert = value;
        }
    }

    /// <summary>Whether an entry that breaks the rule raises the Error Alert; it does, unless false.</summary>
    public bool RaisesErrorAlert { get; init; } = true;

    /// <summary>The top-left corner of its ranges taken together: the cell its relative References are written for.</summary>
    public CellAddress Corner { get; }

    /// <summary>Whether it allows any value and has no Input Message: what a cell with no validation has.</summary>
    public bool IsEmpty => Rule is AnyValueRule && InputMessage.IsEmpty;

    /// <summary>
    /// The Formula that judges the cell at <see cref="Corner"/> (ADR-0773 section 2), as the engine writes it:
    /// <c>=IF(ISNUMBER(B2),AND(B2&gt;=(1)+0,B2&lt;=(10)+0),FALSE)</c>; <see langword="null"/> for a rule that allows anything, or
    /// a list, which no Formula judges.
    /// </summary>
    public string? JudgedBy => Judging?.Formula;

    /// <summary><see cref="JudgedBy"/>, parsed.</summary>
    internal Node? Judged => Judging?.Node;

    private (string Formula, Node Node)? Judging => _judged ??= Rule.JudgedBy(Corner.ToString()) is { } formula ? RuleFormula.Parsed(formula) : null;

    /// <summary>The source of a list read from cells, parsed; <see langword="null"/> for any other rule.</summary>
    internal Node? Source => _source ??= Rule is ListFromRule list ? RuleFormula.Parsed(list.Source).Node : null;

    /// <summary>The operands of a rule that compares, parsed; none for any other.</summary>
    internal IReadOnlyList<Node> Operands => _operands ??= [.. Rule.Operands.Select(formula => RuleFormula.Parsed(formula).Node)];

    /// <summary>Whether it applies to the cell at <paramref name="address"/>.</summary>
    public bool Covers(CellAddress address)
    {
        foreach (var range in Ranges)
        {
            if (range.Contains(address)) return true;
        }
        return false;
    }

    /// <summary>Whether two validations allow and say the same over the same ranges in the same order.</summary>
    public bool Equals(DataValidation? other) => other is not null && Ranges.SequenceEqual(other.Ranges) && IsSameAs(other);

    /// <inheritdoc/>
    public override bool Equals(object? obj) => Equals(obj as DataValidation);

    /// <inheritdoc/>
    public override int GetHashCode() => HashCode.Combine(Ranges[0], Ranges.Count, Rule, ErrorAlert);

    /// <summary>
    /// Whether <paramref name="other"/> allows and says of its cells what this one does of its own, each relative Reference
    /// read from its own cell: what Excel's "all other cells with the same settings" asks.
    /// </summary>
    public bool SaysAs(DataValidation other)
    {
        ArgumentNullException.ThrowIfNull(other);
        return Rule.GetType() == other.Rule.GetType() && Over(other.Ranges).IsSameAs(other);
    }

    private bool IsSameAs(DataValidation other) =>
        Rule == other.Rule && IgnoreBlank == other.IgnoreBlank && DropDown == other.DropDown && InputMessage == other.InputMessage
        && ShowsInputMessage == other.ShowsInputMessage && ErrorAlert == other.ErrorAlert && RaisesErrorAlert == other.RaisesErrorAlert;

    /// <summary>This validation over other ranges, allowing in each cell what it allowed before: its relative References follow the corner.</summary>
    internal DataValidation Over(IReadOnlyList<CellRange> ranges)
    {
        var to = RangedRules.CornerOf(ranges);
        var (rows, columns) = (to.Row - Corner.Row, to.Column - Corner.Column);
        var rule = rows == 0 && columns == 0 ? Rule
            : Rule.MapFormulas(formula => RuleFormula.Rewritten(formula, reference => ReferenceShift.Wrap(reference, rows, columns)));
        return new DataValidation(ranges, rule, this);
    }

    /// <summary>This validation with its Formulas' References mapped as a cell's Formula's are; this instance where nothing changed.</summary>
    internal DataValidation Rewritten(Func<Reference, Reference?> map, Func<string, string?>? requalify = null)
    {
        var rule = Rule.MapFormulas(formula => RuleFormula.Rewritten(formula, map, requalify));
        return ReferenceEquals(rule, Rule) ? this : new DataValidation(Ranges, rule, this);
    }

    /// <summary><paramref name="validations"/> with no cell in two of them: the first to cover a cell keeps it.</summary>
    internal static IReadOnlyList<DataValidation> WithoutOverlaps(IEnumerable<DataValidation> validations)
    {
        List<DataValidation> kept = [];
        foreach (var validation in validations)
        {
            var rest = kept.SelectMany(each => each.Ranges).ToList().Aggregate((DataValidation?)validation, (left, range) => left is null ? null : RangedRules.Without(left, range));
            if (rest is not null) kept.Add(rest);
        }
        return kept;
    }

    private static void CheckMessage(string title, string text, string what, int longest)
    {
        if (title is null || text is null) throw new ArgumentException($"{what} is a title and a text, either one empty for none.");
        if (title.Length > LongestTitle) throw new ArgumentException($"{what}'s title holds at most {LongestTitle} characters.");
        if (text.Length > longest) throw new ArgumentException($"{what}'s text holds at most {longest} characters.");
    }

    bool IRangedRule<DataValidation>.ReadsItsRanges => false;

    DataValidation IRangedRule<DataValidation>.Over(IReadOnlyList<CellRange> ranges) => Over(ranges);

    DataValidation IRangedRule<DataValidation>.WithRanges(IReadOnlyList<CellRange> ranges) => new(ranges, Rule, this);

    DataValidation IRangedRule<DataValidation>.Rewritten(Func<Reference, Reference?> map, Func<string, string?>? requalify) => Rewritten(map, requalify);
}
