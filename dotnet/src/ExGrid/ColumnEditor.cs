namespace ExGrid;

/// <summary>
/// How a column's cells are written (ADR-0850), set as <see cref="GridColumn{TRow}.Editor"/> on an Editable column: a list
/// of choices, a number, a date or a checkbox. The Cell Editor stays a text field and a commit still carries its text; the
/// declaration adds the list under the field, what the field opens holding, a reading and a judgement made in the browser
/// before the column's own verdict, and the value the text reads as, which the Edit Intent carries
/// (<see cref="Cells.GridEditIntent{TRow}.Read"/>).
/// </summary>
public sealed class ColumnEditor<TRow>
{
    private ColumnEditor(ColumnEditorKind kind) => Kind = kind;

    /// <summary>
    /// A list to choose from, the same for every row: an edit opens with the choices listed under it, narrowed by what is
    /// typed, and a commit writes the choice the list marks. For a Text or a Number column.
    /// </summary>
    /// <param name="choices">The choices, as the texts the cell shows, in the order to list them.</param>
    /// <param name="allowOther">Whether a text that is none of the choices may be written. Where it may, the list marks
    /// nothing until ↑ or ↓ marks it, so what was typed is what is written.</param>
    /// <exception cref="ArgumentException">A choice is null, empty, or given twice: a Blank is written by clearing the cell.</exception>
    public static ColumnEditor<TRow> Choice(IReadOnlyList<string> choices, bool allowOther = false)
        => new(ColumnEditorKind.Choice) { Choices = Checked(choices), AllowsOther = allowOther };

    /// <summary>
    /// A list to choose from that depends on the row, asked for the row an edit opens on, once, now or later. While the
    /// answer is on its way the edit is open with no list, and a commit waits for it.
    /// </summary>
    /// <param name="choices">Answers a row's choices, as the texts the cell shows, in the order to list them.</param>
    /// <param name="allowOther">Whether a text that is none of the choices may be written.</param>
    public static ColumnEditor<TRow> Choice(Func<TRow, ValueTask<IReadOnlyList<string>>> choices, bool allowOther = false)
    {
        ArgumentNullException.ThrowIfNull(choices);
        return new(ColumnEditorKind.Choice) { ChoicesOf = choices, AllowsOther = allowOther };
    }

    /// <summary>
    /// A number: the text is read in the grid's culture, and one that is no number, or lies outside the bounds, is held in the
    /// editor with the reason, before the column's own verdict is asked. For a Number column.
    /// </summary>
    /// <param name="min">The smallest number a commit may write, or null for none.</param>
    /// <param name="max">The largest number a commit may write, or null for none.</param>
    /// <param name="step">What ↑ adds and ↓ takes away in Edit mode (F2, a double click), or null, where the two do nothing. In
    /// Enter mode they commit and move, as they do in every cell.</param>
    /// <exception cref="ArgumentException"><paramref name="min"/> is above <paramref name="max"/>.</exception>
    /// <exception cref="ArgumentOutOfRangeException"><paramref name="step"/> is not above zero.</exception>
    public static ColumnEditor<TRow> Number(decimal? min = null, decimal? max = null, decimal? step = null)
    {
        if (min > max)
            throw new ArgumentException(FormattableString.Invariant($"A number editor's min, {min}, is above its max, {max} (ADR-0850)."), nameof(min));
        if (step <= 0)
            throw new ArgumentOutOfRangeException(nameof(step), step, "A number editor's step is above zero (ADR-0850).");
        return new(ColumnEditorKind.Number) { Min = min, Max = max, Step = step };
    }

    /// <summary>
    /// A date (ADR-0851): an edit opens with a calendar under it, from which a press or Alt+↓ and the arrows choose a day, and a
    /// date may be typed as ever. A time the cell holds is kept as another day is chosen. For a Date column of
    /// <see cref="DateType.DateOnly"/> or <see cref="DateType.DateTime"/>; the Edit Intent's value read is a <see cref="DateOnly"/>
    /// or a <see cref="DateTime"/> with no kind.
    /// </summary>
    /// <param name="min">The first day a commit may write, or null for none.</param>
    /// <param name="max">The last day a commit may write, or null for none.</param>
    /// <exception cref="ArgumentException"><paramref name="min"/> is after <paramref name="max"/>.</exception>
    public static ColumnEditor<TRow> Date(DateOnly? min = null, DateOnly? max = null)
    {
        if (min > max)
            throw new ArgumentException(FormattableString.Invariant($"A date editor's min, {min:yyyy-MM-dd}, is after its max, {max:yyyy-MM-dd} (ADR-0851)."), nameof(min));
        return new(ColumnEditorKind.Date) { FirstDay = min, LastDay = max };
    }

    /// <summary>
    /// A checkbox: each cell paints one in place of its text, and a press on it, or Space, writes the opposite, with no editor
    /// opened. A Blank is painted as neither, and becomes true. For a Boolean column.
    /// </summary>
    public static ColumnEditor<TRow> Checkbox { get; } = new(ColumnEditorKind.Checkbox);

    internal ColumnEditorKind Kind { get; }

    internal IReadOnlyList<string>? Choices { get; private init; }

    internal Func<TRow, ValueTask<IReadOnlyList<string>>>? ChoicesOf { get; private init; }

    internal bool AllowsOther { get; private init; }

    internal decimal? Min { get; private init; }

    internal decimal? Max { get; private init; }

    internal decimal? Step { get; private init; }

    internal DateOnly? FirstDay { get; private init; }

    internal DateOnly? LastDay { get; private init; }

    /// <summary>Whether the editor writes a column of <paramref name="type"/>.</summary>
    internal bool Writes(ColumnType type) => Kind switch
    {
        ColumnEditorKind.Choice => type is ColumnType.Text or ColumnType.Number,
        ColumnEditorKind.Number => type is ColumnType.Number,
        ColumnEditorKind.Date => type is ColumnType.Date,
        ColumnEditorKind.Checkbox => type is ColumnType.Boolean,
        _ => throw new InvalidOperationException($"Internal: a column editor of the kind {Kind}."),
    };

    /// <summary>A list of choices, checked and copied: texts, none empty, none twice.</summary>
    internal static IReadOnlyList<string> Checked(IReadOnlyList<string> choices)
    {
        ArgumentNullException.ThrowIfNull(choices);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var choice in choices)
        {
            if (string.IsNullOrEmpty(choice))
                throw new ArgumentException("A choice is a text that is not empty: a Blank is written by clearing the cell (ADR-0850).", nameof(choices));
            if (!seen.Add(choice))
                throw new ArgumentException($"'{choice}' is among the choices twice (ADR-0850).", nameof(choices));
        }
        return [.. choices];
    }
}

/// <summary>Which editor a <see cref="ColumnEditor{TRow}"/> is, by the name the Script Core reads.</summary>
internal enum ColumnEditorKind
{
    Choice,
    Number,
    Date,
    Checkbox,
}
