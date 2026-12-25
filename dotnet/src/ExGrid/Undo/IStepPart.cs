namespace ExGrid.Undo;

/// <summary>What taking a part of a step came to: why it was not taken, or what is to run once the stack has moved.</summary>
internal readonly record struct PartTaken(GridStepOutcome? Refusal, Action? After = null);

/// <summary>A part of a step, as the stack holds it (ADR-0790 section 5).</summary>
internal interface IStepPart
{
    /// <summary>Asked of every part before any is taken, where the part can say without doing it; null for nothing in the
    /// way.</summary>
    GridStepOutcome? Check(GridStepDirection direction) => null;

    /// <summary>Takes it. <paramref name="puttingBack"/> where the step it was taken in was refused or failed, and it goes
    /// back to where it was.</summary>
    ValueTask<PartTaken> TakeAsync(GridStepDirection direction, bool puttingBack);

    /// <summary>The step it is part of has been made: nothing is added to it any more.</summary>
    void Sealed()
    {
    }
}
