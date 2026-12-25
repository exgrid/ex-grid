using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>One value a list's drop-down offers (ADR-0773 section 4).</summary>
/// <param name="Text">What is shown: the item as written, or the source's cell as it shows itself.</param>
/// <param name="Value">What choosing it enters: what the item reads as if typed, or the source's Value.</param>
/// <param name="Format">The Number Format it comes with, General for none: given to a General cell it is entered in.</param>
public sealed record ValidationChoice(string Text, Value Value, NumberFormat Format);

/// <summary>What a Sheet holds over its cells and not in them: its Conditional Formats (ADR-0770), its Data Validations (ADR-0773) and its Annotations (ADR-0776).</summary>
internal readonly record struct SheetRules(IReadOnlyList<ConditionalFormat> Formats, IReadOnlyList<DataValidation> Validations, Annotations Annotations)
{
    /// <summary>None of any.</summary>
    public static readonly SheetRules None = new([], [], Annotations.None);

    /// <summary>Whether both hold the same, each list in the same order.</summary>
    public bool IsSameAs(SheetRules other) => Formats.SequenceEqual(other.Formats) && Validations.SequenceEqual(other.Validations) && Annotations.IsSameAs(other.Annotations);

    /// <summary>The rules with their Formulas' References mapped.</summary>
    public SheetRules Rewritten(Func<Reference, Reference?> map, Func<string, string?> requalify) =>
        new([.. Formats.Select(rule => rule.Rewritten(map, requalify))], [.. Validations.Select(rule => rule.Rewritten(map, requalify))], Annotations);
}

/// <summary>The Sheet's Data Validations, what breaks one now, and what a list offers (ADR-0773).</summary>
public sealed partial class Sheet
{
    private IReadOnlyList<DataValidation> _dataValidations = [];

    /// <summary>The Sheet's Data Validations, no cell in two of them (ADR-0773). Change them through a <see cref="SheetEdit"/>.</summary>
    public IReadOnlyList<DataValidation> DataValidations => _dataValidations;

    /// <summary>The Data Validation of the cell, or <see langword="null"/> for a cell with none (ADR-0773).</summary>
    public DataValidation? DataValidationAt(CellAddress address)
    {
        foreach (var validation in _dataValidations)
        {
            if (validation.Covers(address)) return validation;
        }
        return null;
    }

    /// <summary>
    /// Whether what the cell holds breaks its Data Validation, by the Values as they stand (ADR-0773 sections 2 and 5): what
    /// Circle Invalid Data marks. Not for a cell with none, nor while the cell or its rule waits for data. What an entry would
    /// break is <see cref="Workbook.JudgeEntry"/>'s.
    /// </summary>
    public bool BreaksValidation(CellAddress address)
    {
        if (DataValidationAt(address) is not { Rule: not AnyValueRule } validation) return false;
        var value = GetValue(address);
        if (value is null && validation.IgnoreBlank) return false;
        if (value is { IsRefused: true } or { IsError: true, Error: ErrorValue.GettingData or ErrorValue.Circ }) return false;
        var (rows, columns) = (address.Row - validation.Corner.Row, address.Column - validation.Corner.Column);
        if (validation.Rule is ListRule list) return value is not { } held || !list.Items.Any(item => ItemMatches(item, held));
        if (validation.Rule is ListFromRule)
        {
            return SourceValues(validation, address) is { } values && (value is not { } held || !values.Any(each => ValuesMatch(each.Value, held)));
        }
        // Microsoft's IgnoreBlank: a blank cell named as an operand lets everything in.
        if (validation.IgnoreBlank && validation.Operands.Any(operand => NamesBlank(operand, rows, columns))) return false;
        return RuleAnswer(validation.Judged!, address, rows, columns) is { } answer
            && !(answer.Kind == ValueKind.Boolean ? answer.Boolean : answer.Kind == ValueKind.Number && answer.Number != 0);
    }

    /// <summary>
    /// What the drop-down of the cell offers (ADR-0773 section 4): the items of its list, or the values its source names now,
    /// blanks left out; <see langword="null"/> for a cell whose Data Validation is no list, or while the source waits for data.
    /// </summary>
    public IReadOnlyList<ValidationChoice>? ValidationChoices(CellAddress address) => DataValidationAt(address) switch
    {
        { Rule: ListRule list } => [.. list.Items.Select(item =>
        {
            var (value, implied) = ConstantParser.ParseWithFormat(item, Culture);
            return new ValidationChoice(item, value, implied ?? NumberFormat.General);
        })],
        { Rule: ListFromRule } validation => SourceValues(validation, address),
        _ => null,
    };

    /// <summary>Whether a cell's Value is <paramref name="item"/> of a list written out: the same text, regarding case, or what the item reads as if typed.</summary>
    private bool ItemMatches(string item, Value value) => value.Kind == ValueKind.Text
        ? string.Equals(value.Text, item, StringComparison.Ordinal) : ValuesMatch(ConstantParser.Parse(item, Culture), value);

    /// <summary>Whether two Values are equal as <c>=</c> compares them: numbers at Excel's fifteen digits, text without regard to case. An Error Value equals none.</summary>
    private static bool ValuesMatch(Value a, Value b) => (a.Kind, b.Kind) switch
    {
        (ValueKind.Number, ValueKind.Number) => Arithmetic.ApproximatelyEqual(a.Number, b.Number),
        (ValueKind.Text, ValueKind.Text) => TextOrder.EqualityKey(a.Text) == TextOrder.EqualityKey(b.Text),
        (ValueKind.Boolean, ValueKind.Boolean) => a.Boolean == b.Boolean,
        _ => false,
    };

    /// <summary>The values a list's source names for the cell, in order, as its cells show them; <see langword="null"/> where it waits.</summary>
    private IReadOnlyList<ValidationChoice>? SourceValues(DataValidation validation, CellAddress address)
    {
        var source = validation.Source!;
        var node = DefinedNames.StoodFor(BoundRule(source));
        var (rows, columns) = (address.Row - validation.Corner.Row, address.Column - validation.Corner.Column);
        return TryReadRule(source, address, rows, columns, Read, out var choices) ? choices : null;

        IReadOnlyList<ValidationChoice> Read(Evaluator evaluator, Operand computed)
        {
            if (computed.Kind == OperandKind.Area)
            {
                var owner = computed.Cells is StagedReader reader ? reader.Sheet : this;
                return [.. owner.CellsIn(computed.Area).Order().Select(owner.ChoiceAt).OfType<ValidationChoice>()];
            }
            var values = evaluator.ToArray(computed);
            // A spill read through A1# is cells too, and shown as they are.
            var spill = computed.IsSpillRange && node is ReferenceNode named ? ReferenceShift.Wrap(named.Reference, rows, columns) : null;
            var spilled = spill is null ? null : SheetNamed(spill.SheetName);
            List<ValidationChoice> choices = [];
            for (var r = 0; r < values.Rows; r++)
            {
                for (var c = 0; c < values.Columns; c++)
                {
                    if (values[r, c] is not { } value) continue;
                    choices.Add(spilled?.ChoiceAt(new CellAddress(spill!.Row1 + r, spill.Column1 + c))
                        ?? new ValidationChoice(NumberFormat.General.Format(value, Culture).Text, value, NumberFormat.General));
                }
            }
            return choices;
        }
    }

    /// <summary>A cell as a list offers it: its Value, as the cell shows it; <see langword="null"/> for a blank.</summary>
    private ValidationChoice? ChoiceAt(CellAddress address)
    {
        if (GetValue(address) is not { } value || value is { Kind: ValueKind.Text, Text: "" }) return null;
        var display = GetDisplay(address);
        return new ValidationChoice(display.CannotShow ? value.ToString() : display.Text, value, GetNumberFormat(address));
    }

    /// <summary>Whether an operand is a Reference to one cell, and that cell is blank.</summary>
    private bool NamesBlank(Judging operand, int rows, int columns)
    {
        if (DefinedNames.StoodFor(BoundRule(operand)) is not ReferenceNode { Reference: { IsThreeD: false, Shape: ReferenceShape.Cell, Spilled: false } named }) return false;
        var reference = ReferenceShift.Wrap(named, rows, columns);
        return SheetNamed(reference.SheetName) is { } owner && owner.GetValue(new CellAddress(reference.Row1, reference.Column1)) is null;
    }

    /// <summary>The Sheet's rules, as one state.</summary>
    internal SheetRules Rules => new(_conditionalFormats, _dataValidations, _annotations);

    /// <summary>Puts <paramref name="rules"/> in place of the Sheet's.</summary>
    internal SheetChange PutRules(SheetRules rules)
    {
        List<SheetChange> changes = [PutConditionalFormats(rules.Formats), PutDataValidations(rules.Validations), PutAnnotations(rules.Annotations)];
        changes.RemoveAll(change => ReferenceEquals(change, SheetChange.None));
        return changes.Count switch { 0 => SheetChange.None, 1 => changes[0], _ => SheetChange.Merge(changes) };
    }

    /// <summary>Puts <paramref name="validations"/> in place of the Sheet's: whether any was another. No Value and no Cell Format changes; a mark may.</summary>
    internal SheetChange PutDataValidations(IReadOnlyList<DataValidation> validations)
    {
        if (_dataValidations.SequenceEqual(validations)) return SheetChange.None;
        _dataValidations = validations;
        return SheetChange.None.ReformattingUnnamedRows();
    }
}
