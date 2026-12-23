namespace ExSheet.Engine;

public sealed partial class Sheet
{
    /// <summary>
    /// The colour the Sheet's tab wears (ADR-0735), <c>#RRGGBB</c> in upper case, or <see langword="null"/> for none.
    /// <see cref="Workbook.SetTabColour"/> sets it, and the Sheet Document records it.
    /// </summary>
    public string? TabColour { get; private set; }

    /// <summary>
    /// Whether the Sheet is hidden (ADR-0735): its tab is not drawn and it is never the Sheet shown.
    /// <see cref="Workbook.HideSheet"/> and <see cref="Workbook.ShowSheet"/> switch it, and the Sheet Document records it.
    /// </summary>
    public bool IsHidden { get; private set; }

    /// <summary>Sets the tab's colour; whether that changed anything. The Workbook checks it.</summary>
    internal bool SetTabColour(string? colour)
    {
        if (TabColour == colour) return false;
        TabColour = colour;
        return true;
    }

    /// <summary>Hides or shows the Sheet; whether that changed anything. The Workbook keeps a Sheet shown.</summary>
    internal bool SetSheetHidden(bool hidden)
    {
        if (IsHidden == hidden) return false;
        IsHidden = hidden;
        return true;
    }
}
