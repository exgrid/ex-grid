namespace ExGrid.Columns;

/// <summary>
/// How a column paints a value that rows one after another hold (ADR-0878). Of the look alone: every row still holds its
/// value, and is selected, copied, edited, sorted and filtered by itself.
/// </summary>
public enum RepeatedValues
{
    /// <summary>Each row shows its value: a grid unless it is told otherwise.</summary>
    EveryRow = 0,

    /// <summary>The rows are painted as one, with the value in the first of them in sight and no rule between them.</summary>
    Once,
}
