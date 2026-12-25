namespace ExGrid;

/// <summary>
/// Whose a change handed to a live source is, where the application's own store made it for the user (ADR-0790 section 4).
/// Such a change reaches the grid at once and wears no Change Highlight, as a row given to
/// <see cref="InMemoryGridSource{TRow}.ReplaceRow"/> does. A change handed over without one is live data: gathered, and
/// highlighted.
/// </summary>
public enum GridChangeBy
{
    /// <summary>The user's own write.</summary>
    User,

    /// <summary>The undo of one: the grid selects the cells it put back.</summary>
    Undo,

    /// <summary>The redo of one: the grid selects the cells it wrote again.</summary>
    Redo,
}
