using ExGrid.Chrome;
using Microsoft.AspNetCore.Components;

namespace ExSheet;

/// <summary>
/// ExSheet's Chrome seam (ADR-0071, ADR-0410): the Sheet's own parts the Script Core leaves to Razor — the Toolbar
/// Items, Format Cells' contents and the Sheet Tabs' faces — named by <see cref="SheetScriptSlots"/>. A Chrome handed
/// to <c>ExSheet.Chrome</c> that is also an <see cref="ISheetChrome"/> draws them as well as the grid's slots.
/// </summary>
public interface ISheetChrome : IGridChrome
{
    /// <summary>
    /// The face of a Sheet Tab, drawn in this Chrome's controls (ADR-0331 §4) for a Chrome that names
    /// <see cref="SheetScriptSlots.SheetTab"/>: what stands inside the tab ExSheet keeps, which takes the keyboard
    /// and hears every press. The face shows the Sheet's name as its only text, takes no keyboard and hears nothing.
    /// </summary>
    RenderFragment? SheetTab(SheetTabContext context) => null;

    /// <summary>
    /// The face of the button that adds a Sheet after the one shown (ADR-0331 §4), for a Chrome that names
    /// <see cref="SheetScriptSlots.SheetTabAdd"/>, inside the button ExSheet keeps. It takes no keyboard and hears
    /// nothing.
    /// </summary>
    RenderFragment? SheetTabAdd() => null;

    /// <summary>The Sheet's own slots this Chrome fills with Razor when the Script Core draws the Sheet
    /// (<c>ExSheet.Components.ExSheet</c>, ADR-0410): each is asked for through its view overload, or through the overload
    /// above where that one takes data alone. <see cref="SheetScriptSlots.None"/>, the default, leaves every part the
    /// Script Core's own. The grid's slots are this Chrome's <see cref="IGridChrome.ScriptSlots"/>. Read as the
    /// Sheet's options are sent: answer the same each time.</summary>
    SheetScriptSlots SheetScriptSlots => SheetScriptSlots.None;

    /// <summary>A Toolbar Item when the Script Core draws the Sheet (ADR-0410), for a Chrome that names
    /// <see cref="SheetScriptSlots.ToolbarItem"/>: its buttons and its list marked with
    /// <see cref="SheetScriptSlotAttributes"/>, and no handler of its own. The list is drawn whatever its state: the
    /// script shows it while it is open, moves among its choices and closes it. A Chrome that names the slot answers
    /// a fragment for every view: null is refused, as is a null from <see cref="SheetTab(SheetTabContext)"/> or
    /// <see cref="SheetTabAdd"/> for a slot named.</summary>
    RenderFragment? ToolbarItem(SheetToolbarItemView view) => null;

    /// <summary>Format Cells' contents when the Script Core draws the Sheet (ADR-0071, ADR-0410), for a Chrome that names
    /// <see cref="SheetScriptSlots.FormatCells"/>: every tab's controls in one form, marked with
    /// <see cref="SheetScriptSlotAttributes"/>, and no handler of their own. They stand in the grid's popover frame, not
    /// a dialog of the Chrome's. Drawn again from each view the script sends as a choice is made.</summary>
    RenderFragment? FormatCells(SheetFormatCellsView view) => null;
}
