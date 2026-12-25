namespace ExGrid.Undo;

/// <summary>Which way a step of a history went.</summary>
public enum GridStepDirection
{
    /// <summary>What the step did was taken back.</summary>
    Undo,

    /// <summary>What was taken back was done again.</summary>
    Redo,
}

/// <summary>
/// The history a grid asks on Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z (ADR-0790): the bundled <see cref="GridUndoStack"/>, or a
/// store's own, in a few lines of the Consumer's. The Consumer owns it: only the Consumer sees every change, an edit in the
/// grid and a row added elsewhere alike (ADR-0007).
/// </summary>
public interface IGridHistory
{
    /// <summary>Whether there is a step to undo.</summary>
    bool CanUndo { get; }

    /// <summary>Whether there is a step to redo.</summary>
    bool CanRedo { get; }

    /// <summary>Undoes the last step. The inputs made in the grid while the answer is out wait for it.</summary>
    Task<GridStepOutcome> UndoAsync();

    /// <summary>Does again the step last undone.</summary>
    Task<GridStepOutcome> RedoAsync();

    /// <summary>
    /// Runs <paramref name="write"/>, and makes whatever is written until it completes one step. The grid runs the handler
    /// of each gesture that writes through it: an edit, a paste, a fill, a Delete, a Replace All and an Action. A history
    /// that has no such notion leaves it as it is, and each write is a step by itself.
    /// </summary>
    /// <param name="write">The write, run once.</param>
    Task AsOneStepAsync(Func<Task> write)
    {
        ArgumentNullException.ThrowIfNull(write);
        return write();
    }
}
