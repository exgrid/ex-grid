namespace ExGrid.Chrome;

/// <summary>The ids of what the Copy Notice says while a copy is under way and once it has ended (ADR-0980), resolved
/// through the grid's <c>CommandLabel</c>, as the menus' words are. The empty string leaves that sentence out; a refused
/// copy says the words of <see cref="RefusalLabelIds"/>.</summary>
public static class CopyNoticeLabelIds
{
    /// <summary>Shown while a copy is under way and how far it has come is not known.</summary>
    public const string UnderWay = "copy-under-way";

    /// <summary>Shown while a copy is under way, with how much of it is done at <c>{percent}</c>.</summary>
    public const string Progress = "copy-progress";

    /// <summary>Said once to a screen reader as a copy starts: it is under way, and an Escape cancels it.</summary>
    public const string Started = "copy-started";

    /// <summary>The button that cancels the copy, beside which the notice names the Esc key.</summary>
    public const string Cancel = "copy-cancel";

    /// <summary>Said once the clipboard holds the copy, with how many cells it carries at <c>{count}</c>.</summary>
    public const string Landed = "copy-landed";

    /// <summary>The same of a copy of one cell.</summary>
    public const string LandedOne = "copy-landed-one";

    /// <summary>Said of a copy the user cancelled.</summary>
    public const string Cancelled = "copy-cancelled";
}
