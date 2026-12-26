using ExPivot.Engine;

namespace ExPivot;

/// <summary>
/// The ids of ExPivot's commands (ADR-0059/0061): those of a placed field's menu and those it
/// appends to the report's Context Menu. Each id is also the id of its word in
/// <see cref="PivotWords"/>, so a Consumer replaces a command's name through ExPivot's
/// <c>Label</c> function. A Chrome keys an icon on them.
/// </summary>
public static class PivotCommandIds
{
    /// <summary>Move the entry one place up.</summary>
    public const string MoveUp = "move-up";

    /// <summary>Move the entry one place down.</summary>
    public const string MoveDown = "move-down";

    /// <summary>Move the entry to the beginning of its Area.</summary>
    public const string MoveToBeginning = "move-to-beginning";

    /// <summary>Move the entry to the end of its Area.</summary>
    public const string MoveToEnd = "move-to-end";

    /// <summary>Move the entry to Filters.</summary>
    public const string MoveToFilters = "move-to-filters";

    /// <summary>Move the entry to Rows.</summary>
    public const string MoveToRows = "move-to-rows";

    /// <summary>Move the entry to Columns.</summary>
    public const string MoveToColumns = "move-to-columns";

    /// <summary>Move the entry to Values.</summary>
    public const string MoveToValues = "move-to-values";

    /// <summary>Remove the entry.</summary>
    public const string RemoveField = "remove-field";

    /// <summary>Open Field Settings….</summary>
    public const string FieldSettings = "field-settings";

    /// <summary>Open Value Field Settings….</summary>
    public const string ValueFieldSettings = "value-field-settings";

    /// <summary>Open Conditional Formatting… (ADR-0913).</summary>
    public const string ConditionalFormats = "conditional-formats";

    /// <summary>Order the field's Items A to Z.</summary>
    public const string SortAscending = "sort-ascending";

    /// <summary>Order the field's Items Z to A.</summary>
    public const string SortDescending = "sort-descending";

    /// <summary>Open Filter….</summary>
    public const string FilterItems = "filter-items";

    /// <summary>Open Label Filters… (ADR-0641).</summary>
    public const string LabelFilters = "label-filters";

    /// <summary>Open Date Filters…, for a field of dates (ADR-0882).</summary>
    public const string DateFilters = "date-filters";

    /// <summary>Open Value Filters… (ADR-0641).</summary>
    public const string ValueFilters = "value-filters";

    /// <summary>Open Top 10… (ADR-0641).</summary>
    public const string Top10 = "top-10";

    /// <summary>Take the field's Hidden Items, Label Filter, Date Filter and Value Filter away (ADR-0641).</summary>
    public const string ClearFilter = "clear-filter";

    /// <summary>The Layout menu's Allow One Filter per Field (ADR-0882).</summary>
    public const string OneFilterPerField = "one-filter-per-field";

    /// <summary>The Layout menu's Allow Multiple Filters per Field (ADR-0882).</summary>
    public const string MultipleFiltersPerField = "multiple-filters-per-field";

    /// <summary>Show the field's slicer above the report (ADR-0881).</summary>
    public const string AddSlicer = "add-slicer";

    /// <summary>Take the field's slicer away; its filter stays (ADR-0881).</summary>
    public const string RemoveSlicer = "remove-slicer";

    /// <summary>Show a timeline of a field of dates above the report (ADR-0883).</summary>
    public const string AddTimeline = "add-timeline";

    /// <summary>Take the field's timeline away; its filter stays (ADR-0883).</summary>
    public const string RemoveTimeline = "remove-timeline";

    /// <summary>Show Items with No Data (ADR-0885), offered while the field shows only Items with data.</summary>
    public const string ShowItemsWithNoData = "show-items-with-no-data";

    /// <summary>Hide Items with No Data (ADR-0885), offered while the field shows them.</summary>
    public const string HideItemsWithNoData = "hide-items-with-no-data";

    /// <summary>Empty Cells… (ADR-0885), in the Layout menu.</summary>
    public const string EmptyCells = "empty-cells";

    /// <summary>Reports ▾ (ADR-0887), on the Pivot Toolbar.</summary>
    public const string SavedReports = "saved-reports";

    /// <summary>Save Report As… (ADR-0887), in the menu of Saved Reports.</summary>
    public const string SaveReportAs = "save-report-as";

    /// <summary>Delete of the Saved Report on screen (ADR-0887), in the menu of Saved Reports.</summary>
    public const string DeleteReport = "delete-report";

    /// <summary>Open Group…: a field's numbers in ranges, or its dates by years, quarters, months, days, hours, minutes
    /// and seconds (ADR-0783).</summary>
    public const string Group = "group";

    /// <summary>Take the field's groups away (ADR-0783).</summary>
    public const string Ungroup = "ungroup";

    /// <summary>Expand every Item of the field.</summary>
    public const string ExpandField = "expand-field";

    /// <summary>Collapse every Item of the field.</summary>
    public const string CollapseField = "collapse-field";

    /// <summary>Expand the Item the row stands for.</summary>
    public const string Expand = "expand";

    /// <summary>Collapse the Item the row stands for.</summary>
    public const string Collapse = "collapse";

    /// <summary>Show the records behind the cell (ADR-0063).</summary>
    public const string ShowDetails = "show-details";

    /// <summary>Order the row field's Items by the cell's Value Field, smallest first.</summary>
    public const string SortSmallestToLargest = "sort-smallest-to-largest";

    /// <summary>Order the row field's Items by the cell's Value Field, largest first.</summary>
    public const string SortLargestToSmallest = "sort-largest-to-smallest";

    /// <summary>Remove the field the cell is labelled by. The Context Menu's command id is this, a
    /// colon and the field's caption — <c>remove-named-field:Region</c> — so that a Chrome that
    /// words commands itself can say <c>Remove "Region"</c> (<see cref="CaptionOfRemove"/>); its word
    /// is <c>Remove "{0}"</c>.</summary>
    public const string RemoveNamedField = "remove-named-field";

    /// <summary>The field caption a <see cref="RemoveNamedField"/> command id carries, or null for any
    /// other id.</summary>
    public static string? CaptionOfRemove(string id)
    {
        ArgumentNullException.ThrowIfNull(id);
        return id.StartsWith(RemoveNamedField + ":", StringComparison.Ordinal) ? id[(RemoveNamedField.Length + 1)..] : null;
    }

    /// <summary>Show the Field List.</summary>
    public const string ShowFieldList = "show-field-list";

    /// <summary>Hide the Field List.</summary>
    public const string HideFieldList = "hide-field-list";

    /// <summary>The Pivot Toolbar's Layout ▾ button, which opens the Layout
    /// menu (ADR-0061).</summary>
    public const string LayoutMenu = "layout-menu";

    /// <summary>The Pivot Toolbar's Refresh: Excel's, offered when the source can be
    /// refreshed (ADR-0066).</summary>
    public const string Refresh = "refresh";

    /// <summary>The Stale Report's Retry: asks the source again for the report (ADR-0067).</summary>
    public const string Retry = "retry";

    /// <summary>The Pivot Toolbar's toggle that shows and hides the Field
    /// List (ADR-0061).</summary>
    public const string FieldListToggle = "field-list-toggle";

    /// <summary>The id of a Layout menu choice's command, which is also the id of its word:
    /// <c>form-outline</c> is "Show in Outline Form" (ADR-0061).</summary>
    public static string LayoutChoice(PivotLayoutChoice choice) => choice switch
    {
        PivotLayoutChoice.DoNotShowSubtotals => "subtotals-do-not-show",
        PivotLayoutChoice.ShowSubtotalsAtBottom => "subtotals-at-bottom",
        PivotLayoutChoice.ShowSubtotalsAtTop => "subtotals-at-top",
        PivotLayoutChoice.GrandTotalsOff => "grand-totals-off",
        PivotLayoutChoice.GrandTotalsOn => "grand-totals-on",
        PivotLayoutChoice.GrandTotalsOnRowsOnly => "grand-totals-rows-only",
        PivotLayoutChoice.GrandTotalsOnColumnsOnly => "grand-totals-columns-only",
        PivotLayoutChoice.CompactForm => "form-compact",
        PivotLayoutChoice.OutlineForm => "form-outline",
        PivotLayoutChoice.TabularForm => "form-tabular",
        PivotLayoutChoice.RepeatItemLabels => "repeat-item-labels",
        PivotLayoutChoice.DoNotRepeatItemLabels => "do-not-repeat-item-labels",
        _ => throw new ArgumentOutOfRangeException(nameof(choice), choice, "Unknown PivotLayoutChoice."),
    };
}

/// <summary>One Item a detailed cell stands for.</summary>
/// <param name="Field">The field's caption.</param>
/// <param name="Item">The Item's label.</param>
public sealed record PivotDetailItem(string Field, string Item);
