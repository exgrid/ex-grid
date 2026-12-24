using Microsoft.AspNetCore.Components;

namespace ExSheet;

// ExSheet's Toolbar Items (ADR-0100). Each declares itself to the Sheet's toolbar; what it does, what it shows and
// Excel's Home tab KeyTip it carries are the Script Core's (a reading until a Windows run reads them all).

/// <summary>
/// The Font (ADR-0875): Excel's Font box, KeyTip FF, showing the Focus cell's typeface and listing the Workbook's Normal Font
/// first, then the names <c>ExSheet</c>'s <c>FontNames</c> gives, or the ones the Workbook uses and a few that come with
/// Windows. Any other name is typed into Format Cells.
/// </summary>
public sealed class FontNameItem : ToolbarItemBase;

/// <summary>
/// The Font Size (ADR-0875): Excel's box, KeyTip FS, showing the Focus cell's size in points and listing the sizes Excel
/// lists. Any other from 1 to 409 is typed into Format Cells.
/// </summary>
public sealed class FontSizeItem : ToolbarItemBase;

/// <summary>
/// Increase Font Size (ADR-0875), KeyTip FG: every selected cell's size, one step up the sizes Excel lists, from its own.
/// </summary>
public sealed class IncreaseFontSizeItem : ToolbarItemBase;

/// <summary>Decrease Font Size (ADR-0875), KeyTip FK: every selected cell's size, one step down.</summary>
public sealed class DecreaseFontSizeItem : ToolbarItemBase;

/// <summary>Bold (ADR-0100): Ctrl+B's toggle, KeyTip 1. It widens no column, as Ctrl+B does not.</summary>
public sealed class BoldItem : ToolbarItemBase;

/// <summary>Italic (ADR-0100): Ctrl+I's toggle, KeyTip 2. It widens no column, as Ctrl+I does not.</summary>
public sealed class ItalicItem : ToolbarItemBase;

/// <summary>
/// A single underline (ADR-0100): Ctrl+U's toggle, KeyTip 3. It widens a column whose numbers it no longer fits, as
/// Ctrl+U does (ADR-0071; the seventeenth Windows run's h7).
/// </summary>
public sealed class UnderlineItem : ToolbarItemBase;

/// <summary>
/// Strikethrough (ADR-0100): Ctrl+5's toggle. It widens a column whose numbers it no longer fits, as Ctrl+5 does
/// (ADR-0071; the fourteenth Windows run's case 7). Excel's Home tab has no KeyTip for it; ExSheet's own is 4, a letter
/// Excel's Home tab does not use.
/// </summary>
public sealed class StrikethroughItem : ToolbarItemBase;

/// <summary>
/// The Font colour (ADR-0100): Excel's Font Color split control, KeyTip FC, red on its face until another is chosen.
/// The face sets the colour last chosen and the arrow opens the palette: Automatic, then the Office theme's colours and
/// the ten standard ones, as Format Cells offers them. Over numbers showing ####, its face and a colour from its list
/// widen a column the user has not sized, as Excel's Home tab Font Color button did (the readings of 2026-10-14, run
/// 18a, widening case 5).
/// </summary>
public sealed class FontColourItem : ToolbarItemBase;

/// <summary>
/// The Fill (ADR-0100): Excel's Fill Color split control, KeyTip H, yellow on its face until another is chosen, with
/// No Fill first in its palette. It widens no column, as Excel's Fill Color button did not over #### (the fourteenth
/// Windows run, case 7).
/// </summary>
public sealed class FillItem : ToolbarItemBase;

/// <summary>
/// Borders (ADR-0100): Excel's Borders split control, KeyTip B. The face sets the preset chosen last — Bottom Border
/// until another is chosen — and the arrow lists Excel's presets, each relative to every selected range, as Format
/// Cells' are.
/// </summary>
public sealed class BordersItem : ToolbarItemBase;

/// <summary>
/// Left alignment (ADR-0100), KeyTip AL, pressed while the Focus cell has it. Pressing it sets it, and pressing it
/// again where the Focus cell has it sets General, as Excel's alignment buttons do.
/// </summary>
public sealed class AlignLeftItem : ToolbarItemBase;

/// <summary>Centre alignment (ADR-0100), KeyTip AC, as <see cref="AlignLeftItem"/> is.</summary>
public sealed class AlignCenterItem : ToolbarItemBase;

/// <summary>Right alignment (ADR-0100), KeyTip AR, as <see cref="AlignLeftItem"/> is.</summary>
public sealed class AlignRightItem : ToolbarItemBase;

/// <summary>
/// Top alignment (ADR-0873), KeyTip AT, pressed while the Focus cell has it. Pressing it where the Focus cell has it goes
/// back to the bottom, the default. It is not in <see cref="DefaultToolbarRow"/>, nor are the five items below that set
/// where a cell's text lies; a Consumer places them.
/// </summary>
public sealed class AlignTopItem : ToolbarItemBase;

/// <summary>Middle alignment (ADR-0873), KeyTip AM, as <see cref="AlignTopItem"/> is.</summary>
public sealed class AlignMiddleItem : ToolbarItemBase;

/// <summary>Bottom alignment (ADR-0873), KeyTip AB, pressed while the Focus cell has it, as a cell nobody has aligned does.</summary>
public sealed class AlignBottomItem : ToolbarItemBase;

/// <summary>Decrease Indent (ADR-0873), KeyTip 5: every selected cell's indent, one step less, never under none.</summary>
public sealed class DecreaseIndentItem : ToolbarItemBase;

/// <summary>
/// Increase Indent (ADR-0873), KeyTip 6: every selected cell's indent, one step more. A cell aligned neither left nor right is
/// aligned left with it, as in Excel.
/// </summary>
public sealed class IncreaseIndentItem : ToolbarItemBase;

/// <summary>Wrap Text (ADR-0873), KeyTip W: a toggle, pressed while the Focus cell's text wraps.</summary>
public sealed class WrapTextItem : ToolbarItemBase;

/// <summary>
/// Merge &amp; Centre (ADR-0877), KeyTip M: its face merges the Selection and centres it, or unmerges it where the Focus is in
/// a Merged Cell; its list holds Excel's four, Merge &amp; Centre, Merge Across, Merge Cells and Unmerge Cells. A merge that
/// would discard values asks first, as Excel does. It is not in <see cref="DefaultToolbarRow"/>; a Consumer places it.
/// </summary>
public sealed class MergeCellsItem : ToolbarItemBase;

/// <summary>
/// The Number Format (ADR-0100): Excel's Number Format box, KeyTip N, showing the Focus cell's category and listing
/// Excel's categories in Excel's order. Each sets what Format Cells' Number tab sets when the category is chosen;
/// More Number Formats… opens Format Cells.
/// </summary>
public sealed class NumberFormatItem : ToolbarItemBase;

/// <summary>The percent style (ADR-0100): Excel's Percent Style, KeyTip P, <c>0%</c>, as Ctrl+Shift+% sets it.</summary>
public sealed class PercentItem : ToolbarItemBase;

/// <summary>
/// The comma style (ADR-0100), KeyTip K. It sets the code Excel's sets under the Sheet's culture (ADR-0830):
/// Accounting's with no currency symbol, and in Japanese the thousands with no decimals and a negative number in red.
/// </summary>
public sealed class CommaItem : ToolbarItemBase;

/// <summary>
/// Format Cells… (ADR-0100, ADR-0071): Ctrl+1, which opens Format Cells and gives it the keyboard. Excel's Home tab
/// reaches it through the Cells group's Format menu, Alt, H, O, E (the Windows readings of 2026-10-12, R2 (a)); ExSheet
/// has no such menu, so its KeyTip is both letters: O narrows the KeyTips to this one and E runs it.
/// </summary>
public sealed class FormatCellsItem : ToolbarItemBase;

/// <summary>
/// Freeze Panes (ADR-0730 section 4): Excel's View tab's menu, KeyTip F, holding Freeze Panes (Unfreeze Panes where a
/// pane is frozen), Freeze Top Row and Freeze First Column. It is not in <see cref="DefaultToolbarRow"/>, which is
/// Excel's Home tab: it stands in a <see cref="ToolbarRow"/> of the Consumer's, as Excel's View tab, KeyTip W. Where
/// <c>PinnedRowCount</c> or <c>PinnedColumnCount</c> fix the panes it cannot be pressed, and says why.
/// </summary>
public sealed class FreezePanesItem : ToolbarItemBase;

/// <summary>
/// Sort (ADR-0732 section 5): Excel's Home tab's Sort &amp; Filter less its filter, KeyTip S, holding Sort A to Z, Sort Z
/// to A and Custom Sort…, which opens the Sort dialog. They sort the Selection's range, or the current region round one
/// cell, asking first where data stands beside it, as Excel does. It is not in <see cref="DefaultToolbarRow"/>; a
/// Consumer places it.
/// </summary>
public sealed class SortItem : ToolbarItemBase;

/// <summary>
/// Filter (ADR-0733 section 4): Excel's Data tab's Filter, KeyTip T, Ctrl+Shift+L, pressed while the Sheet shown has an
/// AutoFilter. It turns one on over the Selection's range, or the current region round one cell, its first row the
/// header with a button in each cell; pressed again, it takes the AutoFilter away and shows every row. It is not in
/// <see cref="DefaultToolbarRow"/>; a Consumer places it.
/// </summary>
public sealed class FilterItem : ToolbarItemBase;

/// <summary>
/// Conditional Formatting (ADR-0770 section 5): Excel's Home tab's menu, KeyTip L, holding Highlight Cells Rules,
/// Top/Bottom Rules, Colour Scales, New Rule…, the two clearings and Manage Rules…. What it sets are the Sheet's
/// Conditional Formats: document data, undone with a step. It is not in <see cref="DefaultToolbarRow"/>; a Consumer
/// places it.
/// </summary>
public sealed class ConditionalFormatItem : ToolbarItemBase;

/// <summary>
/// Data Validation (ADR-0773 section 7): Excel's Data tab's menu, KeyTip V, holding Data Validation…, Circle Invalid Data
/// and Clear Validation Circles. What its dialog sets are the Sheet's Data Validations: document data, undone with a step. It is
/// not in <see cref="DefaultToolbarRow"/>; a Consumer places it.
/// </summary>
public sealed class DataValidationItem : ToolbarItemBase;

/// <summary>
/// Comments (ADR-0776 section 4): Excel's Review tab's Comments and Notes, KeyTip C, holding New Comment, New Note, Delete, Previous and
/// Next. What they write are the Sheet's Annotations: document data, undone with a step. It is not in
/// <see cref="DefaultToolbarRow"/>; a Consumer places it.
/// </summary>
public sealed class CommentsItem : ToolbarItemBase;

/// <summary>A gap between groups of Toolbar Items. It is never a tab stop and does nothing.</summary>
public sealed class ToolbarSeparator : ToolbarItemBase;

/// <summary>
/// A Consumer's own action on the Sheet Toolbar (ADR-0100), a Toolbar Item like ExSheet's: it stands in a row of its
/// own or among the formatting items, the Chrome draws it, and while an edit is open it cannot be pressed. It carries a
/// KeyTip only when one is declared. A press gives the keyboard back to the Sheet before <see cref="OnClick"/> runs, so
/// what it opens takes the keyboard from there.
/// </summary>
public sealed class ToolbarButton : ToolbarItemBase
{
    /// <summary>What pressing it does: run in the press's place in the Sheet's Input Order (ADR-0240 section 6).</summary>
    [Parameter] public EventCallback OnClick { get; set; }

    /// <summary>Its name: the text it shows, its accessible name and its tooltip.</summary>
    [Parameter, EditorRequired] public string Text { get; set; } = "";

    /// <summary>Content of the Consumer's own drawn in place of the text, such as an icon. The name still names it.</summary>
    [Parameter] public RenderFragment? ChildContent { get; set; }

    /// <summary>Why it cannot be pressed now; null when it can.</summary>
    [Parameter] public string? DisabledReason { get; set; }
}
