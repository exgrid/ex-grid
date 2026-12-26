namespace ExGrid.Undo;

/// <summary>What became of a step, as a <see cref="GridStepOutcome"/> says it.</summary>
public enum GridStepResult
{
    /// <summary>The step was undone, or done again.</summary>
    Done,

    /// <summary>There was no step to take.</summary>
    Nothing,

    /// <summary>The step was refused: nothing of it was done.</summary>
    Refused,
}

/// <summary>What became of an undo or a redo asked of an <see cref="IGridHistory"/> (ADR-0790).</summary>
public sealed record GridStepOutcome
{
    private GridStepOutcome(GridStepResult result, object? row = null, string? column = null, string? message = null)
    {
        Result = result;
        Row = row;
        Column = column;
        Message = message;
    }

    /// <summary>The step was undone, or done again.</summary>
    public static GridStepOutcome Done { get; } = new(GridStepResult.Done);

    /// <summary>There was no step to take.</summary>
    public static GridStepOutcome Nothing { get; } = new(GridStepResult.Nothing);

    /// <summary>The step was refused, and nothing of it was done: something it wrote has been changed since. The grid says so,
    /// naming the cell where it is told one, and raises <c>OnRefused</c>.</summary>
    /// <param name="row">The row that stopped it, as it stands now; null where none did, or where it is gone.</param>
    /// <param name="column">The name of the column whose cell stopped it, or null.</param>
    /// <param name="message">Why, in the Consumer's words, a server's answer say, said in place of the grid's; or null for
    /// the grid's own.</param>
    public static GridStepOutcome Refused(object? row = null, string? column = null, string? message = null)
        => new(GridStepResult.Refused, row, column, message);

    /// <summary>What became of the step.</summary>
    public GridStepResult Result { get; }

    /// <summary>The row that stopped a step refused, as it stands now, or null.</summary>
    public object? Row { get; }

    /// <summary>The name of the column whose cell stopped a step refused, or null.</summary>
    public string? Column { get; }

    /// <summary>Why the step was refused, in the Consumer's words, or null for the grid's own.</summary>
    public string? Message { get; }
}
