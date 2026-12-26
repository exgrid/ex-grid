namespace ExGrid.Columns;

/// <summary>
/// The Overflow rule (ADR-0016): a value that does not fit is cut with an ellipsis
/// when Text, and becomes <c>####</c> when Number or Date — a truncated number looks
/// like a different, perfectly valid number. Which cells hash is the Script Core's to decide (ADR-0350); which types
/// may is said here too, for what C# reads by it.
/// </summary>
internal static class OverflowRules
{
    /// <summary>
    /// The one place the Number/Date-versus-Text/Boolean split lives. It answers both
    /// "does this type become <c>####</c> when it does not fit" and, for rendering,
    /// "is this a numeric presentation" (right-aligned, tabular digits) — the two are
    /// the same classification by construction (ADR-0016), and consumers call this
    /// instead of re-deriving it. An undefined ColumnType is refused, never quietly
    /// treated as text.
    /// </summary>
    public static bool HashesWhenOverflowing(ColumnType type) => type switch
    {
        ColumnType.Text or ColumnType.Boolean => false,
        ColumnType.Number or ColumnType.Date => true,
        _ => throw new ArgumentOutOfRangeException(nameof(type), type, null),
    };
}
