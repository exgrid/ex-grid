using System.Globalization;

namespace ExPivot.Engine;

/// <summary>
/// The words ExPivot paints, by id, with their English (ADR-0060), which is Excel's English
/// (United States) edition's: <c>Max of {0}</c>, <c>Summarize value field by</c>. A Consumer
/// replaces any of them through a function from id to text, returning null to keep the English. A
/// word with <c>{0}</c> (and <c>{1}</c>) is a template: the id says what goes in it.
///
/// <para>The English (United Kingdom) edition's words are bundled where they differ:
/// <see cref="EnglishUnitedKingdom"/> gives <c>Max. of {0}</c>, <c>Max.</c> and
/// <c>Summarise value field by</c>. ExPivot paints them on its own under an <c>en-GB</c> UI culture,
/// as Excel's English follows its display language; the language stays English, and the
/// Consumer's <c>Label</c> still wins (ADR-0060's note of 2026-10-14).</para>
///
/// <para>The words of Excel's Japanese edition are bundled: <see cref="Japanese"/> is such a
/// function, chosen in one line (<c>Label="PivotWords.Japanese"</c>). They never follow the
/// culture on their own, because a screen whose language changed unasked is the surprise the
/// family avoids (ADR-0060).</para>
/// </summary>
public static class PivotWords
{
    /// <summary>The Compact form's label column header: <c>Row Labels</c>.</summary>
    public const string RowLabels = "row-labels";

    /// <summary>The Σ Values pseudo-field's header, and a report's lone value column when the
    /// values stand in rows: <c>Values</c>.</summary>
    public const string Values = "values";

    /// <summary>The grand total row and column: <c>Grand Total</c>.</summary>
    public const string GrandTotal = "grand-total";

    /// <summary>An outer Item's subtotal: <c>{0} Total</c>, {0} the Item's label.</summary>
    public const string ItemTotal = "item-total";

    /// <summary>A Value Field's grand total row, with the values in rows: <c>Total {0}</c>, {0} its caption.</summary>
    public const string TotalOf = "total-of";

    /// <summary>An outer Item's subtotal row for one Value Field: <c>{0} {1}</c>, {0} the Item's
    /// label and {1} the caption.</summary>
    public const string ItemValue = "item-value";

    /// <summary>The Blank Item: <c>(blank)</c>.</summary>
    public const string Blank = "blank";

    /// <summary>A report filter with nothing hidden: <c>(All)</c>.</summary>
    public const string All = "all";

    /// <summary>A report filter showing several Items: <c>(Multiple Items)</c>.</summary>
    public const string MultipleItems = "multiple-items";

    /// <summary>The Σ Values entry in an Area: <c>Σ Values</c>.</summary>
    public const string ValuesPseudoField = "values-pseudo-field";

    /// <summary>The id of an Aggregation's name — <c>aggregation-sum</c> is <c>Sum</c>.</summary>
    public static string AggregationName(PivotAggregation aggregation) => "aggregation-" + Slug(aggregation);

    /// <summary>The id of a Value Field's default caption — <c>caption-sum</c> is
    /// <c>Sum of {0}</c>, {0} the field's caption.</summary>
    public static string CaptionOf(PivotAggregation aggregation) => "caption-" + Slug(aggregation);

    /// <summary>The id of a Show Values As choice's name — <c>show-percent-of-grand-total</c> is
    /// <c>% of Grand Total</c>.</summary>
    public static string ShowValuesAsName(PivotShowValuesAs showAs) => showAs switch
    {
        PivotShowValuesAs.NoCalculation => "show-no-calculation",
        PivotShowValuesAs.PercentOfGrandTotal => "show-percent-of-grand-total",
        PivotShowValuesAs.PercentOfColumnTotal => "show-percent-of-column-total",
        PivotShowValuesAs.PercentOfRowTotal => "show-percent-of-row-total",
        PivotShowValuesAs.PercentOf => "show-percent-of",
        PivotShowValuesAs.PercentOfParentRowTotal => "show-percent-of-parent-row-total",
        PivotShowValuesAs.PercentOfParentColumnTotal => "show-percent-of-parent-column-total",
        PivotShowValuesAs.PercentOfParentTotal => "show-percent-of-parent-total",
        PivotShowValuesAs.DifferenceFrom => "show-difference-from",
        PivotShowValuesAs.PercentDifferenceFrom => "show-percent-difference-from",
        PivotShowValuesAs.RunningTotalIn => "show-running-total-in",
        PivotShowValuesAs.PercentRunningTotalIn => "show-percent-running-total-in",
        PivotShowValuesAs.RankSmallestToLargest => "show-rank-smallest-to-largest",
        PivotShowValuesAs.RankLargestToSmallest => "show-rank-largest-to-smallest",
        PivotShowValuesAs.Index => "show-index",
        _ => throw new ArgumentOutOfRangeException(nameof(showAs), showAs, "Unknown PivotShowValuesAs."),
    };

    /// <summary>The English for an id, or null for an id this class does not know.</summary>
    public static string? EnglishFor(string id)
    {
        ArgumentNullException.ThrowIfNull(id);
        return English.TryGetValue(id, out var word) ? word : null;
    }

    /// <summary>Every id this class has an English word for — what a Consumer replaces to give
    /// ExPivot another language.</summary>
    public static IReadOnlyCollection<string> Ids => English.Keys;

    /// <summary>
    /// The words of Excel's Japanese edition (ADR-0060): <c>行ラベル</c>, <c>総計</c>,
    /// <c>合計 / 金額</c>, <c>(空白)</c>, <c>ピボットテーブルのフィールド</c> and every other word
    /// ExPivot paints, with the ExGrid commands of the report's Context Menu and every refusal the
    /// report's grid says (ExGrid's <c>RefusalLabelIds</c>, ADR-0203), which ExGrid words only in
    /// English, and a date part's Items (<see cref="PivotDateWords"/>): <c>2026年</c>,
    /// <c>第3四半期</c>, <c>9月</c>. A function from id to word, to hand to ExPivot's <c>Label</c> — or to
    /// <see cref="PivotOptions.Label"/> on a server — in one line. It answers null for an id it
    /// does not know, which keeps the English.
    /// </summary>
    public static Func<string, string?> Japanese { get; } = JapaneseFor;

    /// <summary>The Japanese edition's word for an id, or null for an id it has none for.</summary>
    public static string? JapaneseFor(string id)
    {
        ArgumentNullException.ThrowIfNull(id);
        return JapaneseWords.TryGetValue(id, out var word) ? word : null;
    }

    /// <summary>
    /// The words of Excel's English (United Kingdom) edition where they differ from the English
    /// (United States) edition's, which are this class's English (ADR-0060's note of 2026-10-14):
    /// <c>Max.</c> and <c>Min.</c> in Value Field Settings' list, <c>Max. of {0}</c> and
    /// <c>Min. of {0}</c> as a Value Field's caption, and <c>Summarise value field by</c> over the
    /// list. A function from id to word that answers null for every other id, which keeps the
    /// English. ExPivot chooses it on its own under an <c>en-GB</c> UI culture; hand it to
    /// ExPivot's <c>Label</c>, or to <see cref="PivotOptions.Label"/> on a server, to choose it
    /// under any culture.
    /// </summary>
    public static Func<string, string?> EnglishUnitedKingdom { get; } = EnglishUnitedKingdomFor;

    /// <summary>The English (United Kingdom) edition's word for an id, or null where that edition
    /// writes what the English (United States) edition writes.</summary>
    public static string? EnglishUnitedKingdomFor(string id)
    {
        ArgumentNullException.ThrowIfNull(id);
        return EnglishUnitedKingdomWords.TryGetValue(id, out var word) ? word : null;
    }

    /// <summary>The word for <paramref name="id"/>: the Consumer's through
    /// <paramref name="label"/>, the English where it says nothing, and the id itself where
    /// neither knows it — an id painted is a missing word seen, never a blank.</summary>
    public static string Resolve(string id, Func<string, string?>? label)
        => label?.Invoke(id) ?? EnglishFor(id) ?? id;

    /// <summary>A template word with its arguments put in, under the invariant culture — the
    /// arguments are already text.</summary>
    public static string Fill(string template, params string[] arguments)
        => string.Format(CultureInfo.InvariantCulture, template, arguments);

    private static string Slug(PivotAggregation aggregation) => aggregation switch
    {
        PivotAggregation.Sum => "sum",
        PivotAggregation.Count => "count",
        PivotAggregation.Average => "average",
        PivotAggregation.Max => "max",
        PivotAggregation.Min => "min",
        PivotAggregation.Product => "product",
        PivotAggregation.CountNumbers => "count-numbers",
        PivotAggregation.StdDev => "stddev",
        PivotAggregation.StdDevp => "stddevp",
        PivotAggregation.Var => "var",
        PivotAggregation.Varp => "varp",
        PivotAggregation.DistinctCount => "distinct-count",
        PivotAggregation.Median => "median",
        _ => throw new ArgumentOutOfRangeException(nameof(aggregation), aggregation, "Unknown PivotAggregation."),
    };

    // The English is Excel's English (United States) edition's (ADR-0060's notes of 2026-10-12 and
    // 2026-10-14): "Max of", "Min of" and "Summarize", which that edition shows
    // (verification/2026-10-12-windows-pivot-en-us, (a) and (d)). The English (United Kingdom)
    // edition's, where they differ, are EnglishUnitedKingdomWords below.
    private static readonly Dictionary<string, string> English = new(StringComparer.Ordinal)
    {
        [RowLabels] = "Row Labels",
        [Values] = "Values",
        [GrandTotal] = "Grand Total",
        [ItemTotal] = "{0} Total",
        [TotalOf] = "Total {0}",
        [ItemValue] = "{0} {1}",
        [Blank] = "(blank)",
        [All] = "(All)",
        [MultipleItems] = "(Multiple Items)",
        [ValuesPseudoField] = "Σ Values",

        ["aggregation-sum"] = "Sum",
        ["aggregation-count"] = "Count",
        ["aggregation-average"] = "Average",
        ["aggregation-max"] = "Max",
        ["aggregation-min"] = "Min",
        ["aggregation-product"] = "Product",
        ["aggregation-count-numbers"] = "Count Numbers",
        ["aggregation-stddev"] = "StdDev",
        ["aggregation-stddevp"] = "StdDevp",
        ["aggregation-var"] = "Var",
        ["aggregation-varp"] = "Varp",
        // Excel offers Distinct Count over its Data Model, and no Median (ADR-0880).
        ["aggregation-distinct-count"] = "Distinct Count",
        ["aggregation-median"] = "Median",

        ["caption-sum"] = "Sum of {0}",
        ["caption-count"] = "Count of {0}",
        ["caption-average"] = "Average of {0}",
        ["caption-max"] = "Max of {0}",
        ["caption-min"] = "Min of {0}",
        ["caption-product"] = "Product of {0}",
        // Excel captions Count Numbers as it captions Count, so a Count and a Count Numbers of one
        // field are "Count of Value" and "Count of Value2": through COM in the seventeenth Windows
        // run (item 4) and in the readings of 2026-10-12 (R3 (a)), and "Count of Amount" chosen in
        // Value Field Settings (R3 (d)), in the English (UK) edition, and the same in the English
        // (US) one (verification/2026-10-12-windows-pivot-en-us, (a) and (d)).
        ["caption-count-numbers"] = "Count of {0}",
        ["caption-stddev"] = "StdDev of {0}",
        ["caption-stddevp"] = "StdDevp of {0}",
        ["caption-var"] = "Var of {0}",
        ["caption-varp"] = "Varp of {0}",
        ["caption-distinct-count"] = "Distinct Count of {0}",
        ["caption-median"] = "Median of {0}",
        ["caption-custom"] = "{1} of {0}",

        ["show-no-calculation"] = "No Calculation",
        ["show-percent-of-grand-total"] = "% of Grand Total",
        ["show-percent-of-column-total"] = "% of Column Total",
        ["show-percent-of-row-total"] = "% of Row Total",
        ["show-percent-of"] = "% Of",
        ["show-percent-of-parent-row-total"] = "% of Parent Row Total",
        ["show-percent-of-parent-column-total"] = "% of Parent Column Total",
        ["show-percent-of-parent-total"] = "% of Parent Total",
        ["show-difference-from"] = "Difference From",
        ["show-percent-difference-from"] = "% Difference From",
        ["show-running-total-in"] = "Running Total In",
        ["show-percent-running-total-in"] = "% Running Total In",
        ["show-rank-smallest-to-largest"] = "Rank Smallest to Largest",
        ["show-rank-largest-to-smallest"] = "Rank Largest to Smallest",
        ["show-index"] = "Index",

        // The Field List and its panels (ADR-0061).
        ["field-list"] = "PivotTable Fields",
        // Both instruction lines end with a colon, as Excel's pane draws them in the English (UK)
        // and the Japanese editions (the readings of 2026-10-12, R3 (b)) and in the English (US)
        // one (verification/2026-10-12-windows-pivot-en-us, (b)). It was read from pictures:
        // UI Automation's names leave the colon out, so the character itself was not read. In
        // Japanese the colon on screen sits where U+003A sits when the same text is drawn for
        // comparison, and U+FF1A begins about 10 px later; a full-width colon that Office draws
        // narrower (proportional metrics) is not excluded by that measurement. ExPivot writes ':'
        // U+003A.
        ["choose-fields"] = "Choose fields to add to report:",
        ["drag-fields"] = "Drag fields between areas below:",
        ["search-fields"] = "Search",
        ["area-filters"] = "Filters",
        ["area-columns"] = "Columns",
        ["area-rows"] = "Rows",
        ["area-values"] = "Values",
        ["field-menu"] = "Options for {0}",
        ["filtered"] = "Filtered",
        ["drop-here"] = "Drop here",
        ["move-up"] = "Move Up",
        ["move-down"] = "Move Down",
        ["move-to-beginning"] = "Move to Beginning",
        ["move-to-end"] = "Move to End",
        ["move-to-filters"] = "Move to Report Filter",
        ["move-to-rows"] = "Move to Row Labels",
        ["move-to-columns"] = "Move to Column Labels",
        ["move-to-values"] = "Move to Values",
        ["remove-field"] = "Remove Field",
        ["field-settings"] = "Field Settings…",
        ["value-field-settings"] = "Value Field Settings…",
        ["sort-ascending"] = "Sort A to Z",
        ["sort-descending"] = "Sort Z to A",
        ["filter-items"] = "Filter…",
        ["clear-filter"] = "Clear Filter",
        ["add-slicer"] = "Add as Slicer",
        ["remove-slicer"] = "Remove Slicer",
        ["slicers"] = "Slicers",
        ["multi-select"] = "Multi-Select",
        ["slicer-too-many-items"] = "Too many items for a slicer. Use Filter….",
        ["add-timeline"] = "Add as Timeline",
        ["remove-timeline"] = "Remove Timeline",
        ["show-items-with-no-data"] = "Show Items with No Data",
        ["hide-items-with-no-data"] = "Hide Items with No Data",
        ["time-level"] = "Time Level",
        ["all-periods"] = "All Periods",
        ["timeline-too-many-items"] = "Too many dates for a timeline. Use Date Filters….",
        ["timeline-too-many-periods"] = "Too many periods to show. Choose a longer time level.",
        ["timeline-no-dates"] = "No dates.",
        ["label-filters"] = "Label Filters…",
        ["label-filter-title"] = "Label Filter ({0})",
        ["label-filter-show"] = "Show items for which the label",
        ["label-filter-and"] = "and",
        ["label-filter-wildcard-one"] = "Use ? to represent any single character",
        ["label-filter-wildcard-any"] = "Use * to represent any series of characters",
        ["label-equals"] = "equals",
        ["label-doesNotEqual"] = "does not equal",
        ["label-beginsWith"] = "begins with",
        ["label-doesNotBeginWith"] = "does not begin with",
        ["label-endsWith"] = "ends with",
        ["label-doesNotEndWith"] = "does not end with",
        ["label-contains"] = "contains",
        ["label-doesNotContain"] = "does not contain",
        ["label-greaterThan"] = "is greater than",
        ["label-greaterThanOrEqual"] = "is greater than or equal to",
        ["label-lessThan"] = "is less than",
        ["label-lessThanOrEqual"] = "is less than or equal to",
        ["label-between"] = "is between",
        ["label-notBetween"] = "is not between",
        ["date-filters"] = "Date Filters…",
        ["date-filter-said"] = "{0} {1}",
        ["date-filter-title"] = "Date Filter ({0})",
        ["date-filter-show"] = "Show items for which the date is",
        ["date-filter-equals"] = "equal to",
        ["date-filter-doesNotEqual"] = "not equal to",
        ["date-filter-before"] = "before",
        ["date-filter-beforeOrEqual"] = "before or equal to",
        ["date-filter-after"] = "after",
        ["date-filter-afterOrEqual"] = "after or equal to",
        ["date-filter-between"] = "between",
        ["date-filter-notBetween"] = "not between",
        ["date-filter-tomorrow"] = "Tomorrow",
        ["date-filter-today"] = "Today",
        ["date-filter-yesterday"] = "Yesterday",
        ["date-filter-nextWeek"] = "Next Week",
        ["date-filter-thisWeek"] = "This Week",
        ["date-filter-lastWeek"] = "Last Week",
        ["date-filter-nextMonth"] = "Next Month",
        ["date-filter-thisMonth"] = "This Month",
        ["date-filter-lastMonth"] = "Last Month",
        ["date-filter-nextQuarter"] = "Next Quarter",
        ["date-filter-thisQuarter"] = "This Quarter",
        ["date-filter-lastQuarter"] = "Last Quarter",
        ["date-filter-nextYear"] = "Next Year",
        ["date-filter-thisYear"] = "This Year",
        ["date-filter-lastYear"] = "Last Year",
        ["date-filter-yearToDate"] = "Year to Date",
        ["date-filter-quarter1"] = "Quarter 1",
        ["date-filter-quarter2"] = "Quarter 2",
        ["date-filter-quarter3"] = "Quarter 3",
        ["date-filter-quarter4"] = "Quarter 4",
        ["date-filter-january"] = "January",
        ["date-filter-february"] = "February",
        ["date-filter-march"] = "March",
        ["date-filter-april"] = "April",
        ["date-filter-may"] = "May",
        ["date-filter-june"] = "June",
        ["date-filter-july"] = "July",
        ["date-filter-august"] = "August",
        ["date-filter-september"] = "September",
        ["date-filter-october"] = "October",
        ["date-filter-november"] = "November",
        ["date-filter-december"] = "December",
        ["value-filters"] = "Value Filters…",
        ["top-10"] = "Top 10…",
        ["value-filter-title"] = "Value Filter ({0})",
        ["top-10-title"] = "Top 10 Filter ({0})",
        ["value-filter-show"] = "Show items for which",
        ["value-filter-field"] = "Value Field",
        ["value-filter-not-a-number"] = "Enter a number.",
        ["top-10-show"] = "Show",
        ["top-10-by"] = "by",
        ["top-10-basis"] = "Counted in",
        ["top-10-top"] = "Top",
        ["top-10-bottom"] = "Bottom",
        ["top-10-items"] = "Items",
        ["top-10-percent"] = "Percent",
        ["top-10-sum"] = "Sum",
        ["top-10-refused-items"] = "Top 10 keeps a whole number of items, from 1.",
        ["top-10-refused-percent"] = "Top 10 keeps a percentage above 0 and at most 100.",
        ["top-10-refused-sum"] = "Top 10 keeps items up to a sum above 0.",

        // Group… and Ungroup (ADR-0783): the commands, the panel, the units, the name a larger unit's field takes ({0} the
        // unit, {1} the field), and what the panel says of a box it cannot take.
        ["group"] = "Group…",
        ["ungroup"] = "Ungroup",
        ["group-title"] = "Grouping ({0})",
        ["group-start"] = "Starting at",
        ["group-end"] = "Ending at",
        ["group-by"] = "By",
        ["group-days"] = "Number of days",
        ["group-unit-second"] = "Seconds",
        ["group-unit-minute"] = "Minutes",
        ["group-unit-hour"] = "Hours",
        ["group-unit-day"] = "Days",
        ["group-unit-month"] = "Months",
        ["group-unit-quarter"] = "Quarters",
        ["group-unit-year"] = "Years",
        ["group-field-name"] = "{0} ({1})",
        ["group-not-a-width"] = "Enter a number above 0.",
        ["group-not-a-date"] = "Enter a date.",
        ["group-ends-before-start"] = "The end is before the start.",
        ["group-no-unit"] = "Choose at least one unit.",
        ["group-not-days"] = "Enter a whole number of days, from 1 to 32,767.",
        ["group-no-room"] = "The calendar has no room for these groups.",
        ["group-too-narrow"] = "Numbers this large are not told apart in ranges this narrow.",
        ["expand-field"] = "Expand Entire Field",
        ["collapse-field"] = "Collapse Entire Field",
        ["ok"] = "OK",
        ["cancel"] = "Cancel",
        ["select-all"] = "(Select All)",
        ["search-items"] = "Search",
        ["too-many-items"] = "More than {0} items. Search to narrow the list.",
        ["no-items-match"] = "No items match.",
        ["custom-name"] = "Custom Name",
        ["summarize-by"] = "Summarize value field by",
        ["show-values-as"] = "Show values as",
        ["base-field"] = "Base field",
        ["base-item"] = "Base item",
        ["base-item-previous"] = "(previous)",
        ["base-item-next"] = "(next)",
        ["base-items-cut"] = "Only the first {0} items are listed.",
        ["number-format"] = "Number format",
        ["number-format-general"] = "General",
        ["sample"] = "Sample: {0}",
        ["subtotals"] = "Subtotals",
        ["subtotals-automatic"] = "Automatic",
        ["subtotals-none"] = "None",
        ["sort-order"] = "Sort",
        ["sort-label-ascending"] = "Ascending (A to Z) by label",
        ["sort-label-descending"] = "Descending (Z to A) by label",
        ["sort-value-ascending"] = "Ascending by {0}",
        ["sort-value-descending"] = "Descending by {0}",
        ["refused-hides-every-item"] = "Select at least one item.",
        ["refused-caption-taken"] = "PivotTable field name already exists.",
        ["refused-caption-empty"] = "Enter a name.",
        ["refused-number-format"] = "This number format cannot be used.",
        ["empty-report"] = "To build a report, choose fields from the PivotTable Fields list.",
        ["report-filters"] = "Report filters",
        ["filter-of"] = "Filter {0}",

        // The report's Context Menu and its label cells (ADR-0059/0063).
        ["expand"] = "Expand",
        ["collapse"] = "Collapse",
        ["expand-item"] = "Expand {0}",
        ["collapse-item"] = "Collapse {0}",
        ["show-details"] = "Show Details",
        ["sort-smallest-to-largest"] = "Sort Smallest to Largest",
        ["sort-largest-to-smallest"] = "Sort Largest to Smallest",
        ["remove-named-field"] = "Remove \"{0}\"",
        ["show-field-list"] = "Show Field List",
        ["hide-field-list"] = "Hide Field List",

        // The Pivot Toolbar above the report and its Layout menu, Excel's Design tab (ADR-0061).
        ["layout-menu"] = "Layout",
        ["grand-totals"] = "Grand Totals",
        ["report-layout"] = "Report Layout",
        ["subtotals-do-not-show"] = "Do Not Show Subtotals",
        ["subtotals-at-bottom"] = "Show all Subtotals at Bottom of Group",
        ["subtotals-at-top"] = "Show all Subtotals at Top of Group",
        ["grand-totals-off"] = "Off for Rows and Columns",
        ["grand-totals-on"] = "On for Rows and Columns",
        ["grand-totals-rows-only"] = "On for Rows Only",
        ["grand-totals-columns-only"] = "On for Columns Only",
        ["form-compact"] = "Show in Compact Form",
        ["form-outline"] = "Show in Outline Form",
        ["form-tabular"] = "Show in Tabular Form",
        ["repeat-item-labels"] = "Repeat All Item Labels",
        ["do-not-repeat-item-labels"] = "Do Not Repeat Item Labels",
        ["filters-per-field"] = "Filters per Field",
        ["one-filter-per-field"] = "Allow One Filter per Field",
        ["multiple-filters-per-field"] = "Allow Multiple Filters per Field",
        ["format-heading"] = "Format",
        ["empty-cells-heading"] = "Empty Cells",
        ["empty-cells"] = "Empty Cells…",
        ["for-empty-cells-show"] = "For empty cells show",
        ["empty-cells-one-line"] = "What an empty cell shows is one line, without a tab.",
        ["conditional-formats"] = "Conditional Formatting…",
        ["conditional-formats-title"] = "Conditional Formatting: {0}",
        ["rules"] = "Rules",
        ["rules-none"] = "No rules yet.",
        ["rule-new"] = "New Rule",
        ["rule-delete"] = "Delete Rule",
        ["rule-kind"] = "Rule type",
        ["rule-kind-cell"] = "Compared with a number",
        ["rule-kind-top"] = "Top or bottom values",
        ["rule-kind-average"] = "Above or below average",
        ["rule-kind-error"] = "Error values",
        ["rule-kind-colourScale"] = "Color scale",
        ["rule-kind-dataBar"] = "Data bar",
        ["rule-kind-iconSet"] = "Icon set",
        ["rule-cells"] = "Apply to",
        ["rule-cells-items"] = "All values but the totals",
        ["rule-cells-all"] = "All values, the totals too",
        ["rule-condition"] = "Condition",
        ["rule-number"] = "Number",
        ["rule-number-2"] = "Second number",
        ["rule-count"] = "How many",
        ["rule-count-items"] = "values",
        ["rule-count-percent"] = "% of the values",
        ["rule-average-above"] = "Above the average",
        ["rule-average-below"] = "Below the average",
        ["rule-average-aboveOrEqual"] = "Equal to or above the average",
        ["rule-average-belowOrEqual"] = "Equal to or below the average",
        ["rule-look-light-red-dark-text"] = "Light Red Fill with Dark Red Text",
        ["rule-look-yellow-dark-text"] = "Yellow Fill with Dark Yellow Text",
        ["rule-look-green-dark-text"] = "Green Fill with Dark Green Text",
        ["rule-look-light-red"] = "Light Red Fill",
        ["rule-look-red-text"] = "Red Text",
        ["rule-look-custom"] = "Custom Format",
        ["rule-font-colour"] = "Font color",
        ["rule-fill"] = "Fill color",
        ["rule-bold"] = "Bold",
        ["rule-italic"] = "Italic",
        ["rule-underline"] = "Underline",
        ["rule-strikethrough"] = "Strikethrough",
        ["rule-colour"] = "Color",
        ["rule-scale-points"] = "Colors",
        ["rule-scale-2"] = "2-color scale",
        ["rule-scale-3"] = "3-color scale",
        ["rule-point-low"] = "Minimum",
        ["rule-point-mid"] = "Midpoint",
        ["rule-point-high"] = "Maximum",
        ["rule-bar-low"] = "Shortest bar",
        ["rule-bar-high"] = "Longest bar",
        ["rule-bar-colour"] = "Bar color",
        ["rule-bar-negative"] = "Negative bar color",
        ["rule-bar-gradient"] = "Gradient fill",
        ["rule-bar-only"] = "Show bar only",
        ["rule-icon-only"] = "Show icon only",
        ["rule-icon-reversed"] = "Reverse icon order",
        ["rule-icon-step"] = "Icon {0} of {1}",
        ["rule-place"] = "Type",
        ["rule-place-auto"] = "Automatic",
        ["rule-place-min"] = "Lowest value",
        ["rule-place-max"] = "Highest value",
        ["rule-place-number"] = "Number",
        ["rule-place-percent"] = "Percent",
        ["rule-place-percentile"] = "Percentile",
        ["rule-value"] = "Value",
        ["rule-from"] = "≥",
        ["rule-above"] = ">",
        ["rule-icons-3Arrows"] = "3 Arrows (Colored)",
        ["rule-icons-3ArrowsGray"] = "3 Arrows (Gray)",
        ["rule-icons-3Flags"] = "3 Flags",
        ["rule-icons-3TrafficLights1"] = "3 Traffic Lights (Unrimmed)",
        ["rule-icons-3TrafficLights2"] = "3 Traffic Lights (Rimmed)",
        ["rule-icons-3Signs"] = "3 Signs",
        ["rule-icons-3Symbols"] = "3 Symbols (Circled)",
        ["rule-icons-3Symbols2"] = "3 Symbols (Uncircled)",
        ["rule-icons-3Stars"] = "3 Stars",
        ["rule-icons-3Triangles"] = "3 Triangles",
        ["rule-icons-4Arrows"] = "4 Arrows (Colored)",
        ["rule-icons-4ArrowsGray"] = "4 Arrows (Gray)",
        ["rule-icons-4RedToBlack"] = "Red To Black",
        ["rule-icons-4Rating"] = "4 Ratings",
        ["rule-icons-4TrafficLights"] = "4 Traffic Lights",
        ["rule-icons-5Arrows"] = "5 Arrows (Colored)",
        ["rule-icons-5ArrowsGray"] = "5 Arrows (Gray)",
        ["rule-icons-5Rating"] = "5 Ratings",
        ["rule-icons-5Quarters"] = "5 Quarters",
        ["rule-icons-5Boxes"] = "5 Boxes",
        ["rule-says-number"] = "{0} {1}",
        ["rule-says-numbers"] = "{0} {1} and {2}",
        ["rule-says-format"] = "{0} ({1})",
        ["rule-refused-count"] = "Enter a whole number from 1 to {0}.",
        ["rule-refused-share"] = "A percent or a percentile is from 0 to 100.",
        ["rule-refused-look"] = "Choose a color or a font style for the rule's format.",
        ["rules-not-judged"] = "Conditional formatting that depends on every value of the report is not shown: only part of the report was loaded.",
        ["calculated-field"] = "Calculated Field…",
        ["calculated-field-title"] = "Calculated Field",
        ["calculated-fields"] = "Calculated fields",
        ["calculated-none"] = "No calculated fields yet.",
        ["calculated-name"] = "Name",
        ["calculated-formula"] = "Formula",
        ["calculated-insert"] = "Fields",
        ["calculated-insert-field"] = "Insert {0}",
        ["calculated-note"] = "A field in the formula is its sum over the records of each cell, so the total of a ratio is the ratio of the totals.",
        ["calculated-add"] = "Add",
        ["calculated-modify"] = "Modify",
        ["calculated-delete"] = "Delete",
        ["calculated-refused-name-empty"] = "Type a name.",
        ["calculated-refused-name-taken"] = "“{0}” is already a field's name.",
        ["calculated-refused-unknown-field"] = "There is no field “{0}”.",
        ["calculated-refused-reads-itself"] = "The formula reads itself.",
        ["calculated-refused-too-large"] = "The formula is too long with the calculated fields it reads.",
        ["calculated-refused-not-a-formula"] = "A formula begins with =.",
        ["calculated-refused-no-field"] = "The formula reads no field.",
        ["calculated-refused-open-parenthesis"] = "A parenthesis is not closed.",
        ["calculated-refused-open-quote"] = "A quotation mark is not closed.",
        ["calculated-refused-too-deep"] = "The formula is nested too deeply.",
        ["calculated-refused-function"] = "The function {0} cannot be used here. These can: {1}.",
        ["calculated-refused-arguments"] = "{0} is given too few or too many values.",
        ["calculated-refused-unread"] = "The formula cannot be read from character {0}: {1}",
        ["calculated-refused-ends"] = "The formula ends too soon.",
        ["calculated-refused-read-by"] = "It cannot be deleted while “{0}” reads it.",
        ["saved-reports"] = "Reports",
        ["save-report-as"] = "Save Report As…",
        ["save-report-heading"] = "Save Report",
        ["report-name"] = "Report name",
        ["report-replaces"] = "“{0}” will be replaced.",
        ["report-name-needed"] = "Type a name for the report.",
        ["delete-report"] = "Delete “{0}”",
        ["no-saved-reports"] = "No saved reports",
        ["report-not-opened"] = "“{0}” cannot be opened: the data has no field “{1}”.",
        ["column-labels"] = "Column Labels",
        ["select-field"] = "Select field",
        ["refresh"] = "Refresh",
        ["field-list-toggle"] = "Field List",

        // Asking the Pivot Source, Defer Layout Update and the caps (ADR-0061/0066).
        ["loading"] = "Loading…",
        ["defer-layout-update"] = "Defer Layout Update",
        ["update"] = "Update",
        ["refused-too-many-cells"] = "This layout needs more than {0} cells.",
        ["refused-too-many-rows"] = "This layout needs more than {0} rows.",
        ["refused-too-many-columns"] = "This layout needs more than {0} columns.",
        ["refused-out-of-memory"] = "Memory ran out while this layout was laid out.",
        // A server's layout over the leaf cap, refused at the drop (ADR-0370 section 3): {0} the field
        // moved, {1} its Area's word, {2} the cap; counted, {1} is the field's count of Items, {2} the
        // Area and {3} the cap. The remedy names the field twice.
        ["refused-too-many-combinations"] = "{0} in {1} makes more than {2} combinations, the most server data allows.",
        ["refused-too-many-combinations-counted"] = "{0} ({1} items) in {2} makes more than {3} combinations, the most server data allows.",
        ["refused-too-many-combinations-remedy"] = "Put {0} in Filters, or filter {0} first.",
        // Beside a field in the Field List, said for its count of Items, {0} the count; and in an Area a
        // dragged field is over, where the counts bound the layout past the leaf cap, {0} the cap (ADR-0370
        // section 3).
        ["field-item-count"] = "{0} items",
        ["field-folder-use"] = "{0} of {1} fields in the report",
        ["drop-over-cap"] = "More than {0} combinations, the most server data allows",
        ["aggregation-not-offered"] = "The source does not answer {0}.",
        ["aggregation-as-saved"] = "{0} (as saved)",
        ["source-failed"] = "The source could not answer: {0}",
        ["source-refused"] = "The source refused to answer: {0}",
        ["data-changed"] = "The data has changed — refresh.",

        // A Copy or a Selection Summary the source answered for another Report Version, or in part:
        // refused, and said where the grid says a refusal (ADR-0152).
        ["copy-another-version"] = "The copy answered another Report Version.",
        ["copy-missing-range"] = "The copy did not answer every selected range.",
        ["copy-incomplete-range"] = "The copy returned an incomplete selected range.",
        ["summary-another-version"] = "The summary answered another Report Version.",
        ["summary-inconsistent-errors"] = "The summary returned inconsistent error counts.",

        // A Copy from a Stale Report, refused: pasted elsewhere, its numbers would lose the time they
        // are as of (ADR-0067/0152). {0} the time of the version shown, as the notice writes it.
        ["copy-stale-report"] = "The report shows the data as of {0}: Retry before copying.",

        // Find over the report (ADR-0332 §1), said on the Pivot Toolbar where it cannot go on: the
        // source no longer holds the report shown, it answered with another version or range than
        // asked, or the report kept changing under the search. Replace (Ctrl+H) refused, in Excel's
        // own words for a write to a PivotTable (§2).
        ["find-report-not-held"] = "The source no longer holds the report shown: refresh, then find again.",
        ["find-invalid-answer"] = "The source answered the search with another version or range than it was asked.",
        ["find-report-changing"] = "The report kept changing while it was searched: find again.",
        ["replace-unavailable"] = "Cannot change this part of a PivotTable report.",

        // Show Details: the tabs at the report's foot and the dialog (ADR-0059).
        ["details-title"] = "Details: {0}",
        ["report-tab"] = "PivotTable",
        ["sheets"] = "Sheets",
        ["close-tab"] = "Close {0}",
        ["close"] = "Close",

        // The Stale Report's notice (ADR-0067): {0} the time of the version shown, {1} what
        // happened; each reason's {0} its cap or the source's own sentence.
        ["stale-report"] = "Showing the data as of {0}: {1}",
        ["stale-too-many-cells"] = "the newest data needs more than {0} cells.",
        ["stale-too-many-rows"] = "the newest data needs more than {0} rows.",
        ["stale-too-many-columns"] = "the newest data needs more than {0} columns.",
        ["stale-source-failed"] = "the source could not answer: {0}",
        ["stale-source-refused"] = "the source refused to answer: {0}",
        ["stale-out-of-memory"] = "memory ran out while the newest data was laid out.",
        ["retry"] = "Retry",
    };

    // The words of Excel's English (United Kingdom) edition where they differ from the English above
    // (ADR-0060's note of 2026-10-14), as that edition showed them in the readings of 2026-10-12:
    // "Max. of Note" and "Min. of Note" through COM (R3 (a)), "Max." and "Min." in Value Field
    // Settings' list and "Summarise value field by" over it (R3 (d), shots/r3d-en-2-dialog.png).
    // Every other word of ExPivot's read there was the English (United States) edition's
    // (verification/2026-10-12-windows-pivot-en-us, (a), (b) and (d)). The list's StdDev, StdDevp,
    // Var and Varp, below what R3 (d)'s pictures show, are taken as the same by generalisation from
    // that edition's captions, "StdDev of Note" and the rest (R3 (a)).
    private static readonly Dictionary<string, string> EnglishUnitedKingdomWords = new(StringComparer.Ordinal)
    {
        ["aggregation-max"] = "Max.",
        ["aggregation-min"] = "Min.",
        ["caption-max"] = "Max. of {0}",
        ["caption-min"] = "Min. of {0}",
        ["summarize-by"] = "Summarise value field by",
        ["rule-kind-colourScale"] = "Colour scale",
        ["rule-font-colour"] = "Font colour",
        ["rule-fill"] = "Fill colour",
        ["rule-colour"] = "Colour",
        ["rule-scale-points"] = "Colours",
        ["rule-scale-2"] = "2-colour scale",
        ["rule-scale-3"] = "3-colour scale",
        ["rule-bar-colour"] = "Bar colour",
        ["rule-bar-negative"] = "Negative bar colour",
        ["rule-icons-3Arrows"] = "3 Arrows (Coloured)",
        ["rule-icons-3ArrowsGray"] = "3 Arrows (Grey)",
        ["rule-icons-4Arrows"] = "4 Arrows (Coloured)",
        ["rule-icons-4ArrowsGray"] = "4 Arrows (Grey)",
        ["rule-icons-5Arrows"] = "5 Arrows (Coloured)",
        ["rule-icons-5ArrowsGray"] = "5 Arrows (Grey)",
        ["rule-refused-look"] = "Choose a colour or a font style for the rule's format.",
    };

    // The words of Excel's Japanese edition (ADR-0060), for every id above, for the ExGrid
    // commands in the report's Context Menu (copy, copy-with-headers), and for what the report's
    // grid says when it refuses a copy or a paste (refused-*, ADR-0203), which ExGrid words only
    // in English. Where Excel shows the words, they are Excel's; where ExPivot paints something
    // Excel has no counterpart for (a refusal, a tab's close button), they are written in the
    // same register.
    private static readonly Dictionary<string, string> JapaneseWords = new(StringComparer.Ordinal)
    {
        [RowLabels] = "行ラベル",
        [Values] = "値",
        [GrandTotal] = "総計",
        [ItemTotal] = "{0} 集計",
        [TotalOf] = "全体の {0}",
        [ItemValue] = "{0} {1}",
        [Blank] = "(空白)",
        [All] = "(すべて)",
        [MultipleItems] = "(複数のアイテム)",
        [ValuesPseudoField] = "Σ 値",

        ["aggregation-sum"] = "合計",
        // The Japanese edition lists Count as 個数 in Value Field Settings, and captions it
        // データの個数 / {0} (the readings of 2026-10-12, R3 (d); decided with the user, 2026-10-13).
        ["aggregation-count"] = "個数",
        ["aggregation-average"] = "平均",
        ["aggregation-max"] = "最大",
        ["aggregation-min"] = "最小",
        ["aggregation-product"] = "積",
        ["aggregation-count-numbers"] = "数値の個数",
        ["aggregation-stddev"] = "標本標準偏差",
        ["aggregation-stddevp"] = "標準偏差",
        ["aggregation-var"] = "標本分散",
        ["aggregation-varp"] = "分散",
        ["aggregation-distinct-count"] = "重複しない値の数",
        ["aggregation-median"] = "中央値",

        ["caption-sum"] = "合計 / {0}",
        ["caption-count"] = "データの個数 / {0}",
        ["caption-average"] = "平均 / {0}",
        ["caption-max"] = "最大 / {0}",
        ["caption-min"] = "最小 / {0}",
        ["caption-product"] = "積 / {0}",
        // The Japanese edition captions Count Numbers as it captions Count (the readings of
        // 2026-10-12, R3 (d): chosen in Value Field Settings, and added through COM).
        ["caption-count-numbers"] = "データの個数 / {0}",
        ["caption-stddev"] = "標本標準偏差 / {0}",
        ["caption-stddevp"] = "標準偏差 / {0}",
        ["caption-var"] = "標本分散 / {0}",
        ["caption-varp"] = "分散 / {0}",
        ["caption-distinct-count"] = "重複しない値の数 / {0}",
        ["caption-median"] = "中央値 / {0}",
        ["caption-custom"] = "{1} / {0}",

        ["show-no-calculation"] = "計算なし",
        ["show-percent-of-grand-total"] = "総計に対する比率",
        ["show-percent-of-column-total"] = "列集計に対する比率",
        ["show-percent-of-row-total"] = "行集計に対する比率",
        ["show-percent-of"] = "基準値に対する比率",
        ["show-percent-of-parent-row-total"] = "親行集計に対する比率",
        ["show-percent-of-parent-column-total"] = "親列集計に対する比率",
        ["show-percent-of-parent-total"] = "親集計に対する比率",
        ["show-difference-from"] = "基準値との差分",
        ["show-percent-difference-from"] = "基準値との差分の比率",
        ["show-running-total-in"] = "累計",
        ["show-percent-running-total-in"] = "比率の累計",
        ["show-rank-smallest-to-largest"] = "昇順での順位",
        ["show-rank-largest-to-smallest"] = "降順での順位",
        ["show-index"] = "指数 (インデックス)",

        ["field-list"] = "ピボットテーブルのフィールド",
        ["choose-fields"] = "レポートに追加するフィールドを選択してください:",
        ["drag-fields"] = "次のボックス間でフィールドをドラッグしてください:",
        ["search-fields"] = "検索",
        ["area-filters"] = "フィルター",
        ["area-columns"] = "列",
        ["area-rows"] = "行",
        ["area-values"] = "値",
        ["field-menu"] = "{0} のオプション",
        ["filtered"] = "フィルター適用",
        ["drop-here"] = "ここにドロップ",
        ["move-up"] = "上へ移動",
        ["move-down"] = "下へ移動",
        ["move-to-beginning"] = "先頭へ移動",
        ["move-to-end"] = "末尾へ移動",
        ["move-to-filters"] = "レポート フィルターに移動",
        ["move-to-rows"] = "行ラベルに移動",
        ["move-to-columns"] = "列ラベルに移動",
        ["move-to-values"] = "値に移動",
        ["remove-field"] = "フィールドの削除",
        ["field-settings"] = "フィールドの設定...",
        ["value-field-settings"] = "値フィールドの設定...",
        ["sort-ascending"] = "昇順",
        ["sort-descending"] = "降順",
        ["filter-items"] = "フィルター...",
        ["clear-filter"] = "フィルターのクリア",
        ["add-slicer"] = "スライサーとして追加",
        ["remove-slicer"] = "スライサーの削除",
        ["slicers"] = "スライサー",
        ["multi-select"] = "複数選択",
        ["slicer-too-many-items"] = "アイテムが多すぎるため、スライサーに表示できません。フィルター... を使用してください。",
        ["add-timeline"] = "タイムラインとして追加",
        ["remove-timeline"] = "タイムラインの削除",
        ["show-items-with-no-data"] = "データのないアイテムを表示する",
        ["hide-items-with-no-data"] = "データのないアイテムを表示しない",
        ["time-level"] = "時間レベル",
        ["all-periods"] = "すべての期間",
        ["timeline-too-many-items"] = "日付が多すぎるため、タイムラインに表示できません。日付フィルター... を使用してください。",
        ["timeline-too-many-periods"] = "期間が多すぎるため表示できません。より長い時間レベルを選択してください。",
        ["timeline-no-dates"] = "日付がありません。",
        ["label-filters"] = "ラベル フィルター...",
        ["label-filter-title"] = "ラベル フィルター ({0})",
        ["label-filter-show"] = "ラベルが次の条件に一致するアイテムを表示",
        ["label-filter-and"] = "から",
        ["label-filter-wildcard-one"] = "? を使って任意の 1 文字を表すことができます",
        ["label-filter-wildcard-any"] = "* を使って任意の文字列を表すことができます",
        ["label-equals"] = "と等しい",
        ["label-doesNotEqual"] = "と等しくない",
        ["label-beginsWith"] = "で始まる",
        ["label-doesNotBeginWith"] = "で始まらない",
        ["label-endsWith"] = "で終わる",
        ["label-doesNotEndWith"] = "で終わらない",
        ["label-contains"] = "を含む",
        ["label-doesNotContain"] = "を含まない",
        ["label-greaterThan"] = "より大きい",
        ["label-greaterThanOrEqual"] = "以上",
        ["label-lessThan"] = "より小さい",
        ["label-lessThanOrEqual"] = "以下",
        ["label-between"] = "の間",
        ["label-notBetween"] = "の間以外",
        ["date-filters"] = "日付フィルター...",
        ["date-filter-said"] = "{1} {0}",
        ["date-filter-title"] = "日付フィルター ({0})",
        ["date-filter-show"] = "日付が次の条件に一致するアイテムを表示",
        ["date-filter-equals"] = "と等しい",
        ["date-filter-doesNotEqual"] = "と等しくない",
        ["date-filter-before"] = "より前",
        ["date-filter-beforeOrEqual"] = "以前",
        ["date-filter-after"] = "より後",
        ["date-filter-afterOrEqual"] = "以降",
        ["date-filter-between"] = "の間",
        ["date-filter-notBetween"] = "の間以外",
        ["date-filter-tomorrow"] = "明日",
        ["date-filter-today"] = "今日",
        ["date-filter-yesterday"] = "昨日",
        ["date-filter-nextWeek"] = "来週",
        ["date-filter-thisWeek"] = "今週",
        ["date-filter-lastWeek"] = "先週",
        ["date-filter-nextMonth"] = "来月",
        ["date-filter-thisMonth"] = "今月",
        ["date-filter-lastMonth"] = "先月",
        ["date-filter-nextQuarter"] = "次の四半期",
        ["date-filter-thisQuarter"] = "今四半期",
        ["date-filter-lastQuarter"] = "前四半期",
        ["date-filter-nextYear"] = "来年",
        ["date-filter-thisYear"] = "今年",
        ["date-filter-lastYear"] = "昨年",
        ["date-filter-yearToDate"] = "今年の初めから今日まで",
        ["date-filter-quarter1"] = "第 1 四半期",
        ["date-filter-quarter2"] = "第 2 四半期",
        ["date-filter-quarter3"] = "第 3 四半期",
        ["date-filter-quarter4"] = "第 4 四半期",
        ["date-filter-january"] = "1 月",
        ["date-filter-february"] = "2 月",
        ["date-filter-march"] = "3 月",
        ["date-filter-april"] = "4 月",
        ["date-filter-may"] = "5 月",
        ["date-filter-june"] = "6 月",
        ["date-filter-july"] = "7 月",
        ["date-filter-august"] = "8 月",
        ["date-filter-september"] = "9 月",
        ["date-filter-october"] = "10 月",
        ["date-filter-november"] = "11 月",
        ["date-filter-december"] = "12 月",
        ["value-filters"] = "値フィルター...",
        ["top-10"] = "トップテン...",
        ["value-filter-title"] = "値フィルター ({0})",
        ["top-10-title"] = "トップテン フィルター ({0})",
        ["value-filter-show"] = "次の条件に一致するアイテムを表示",
        ["value-filter-field"] = "値フィールド",
        ["value-filter-not-a-number"] = "数値を入力してください。",
        ["top-10-show"] = "表示",
        ["top-10-by"] = "基準",
        ["top-10-basis"] = "単位",
        ["top-10-top"] = "上位",
        ["top-10-bottom"] = "下位",
        ["top-10-items"] = "項目",
        ["top-10-percent"] = "パーセント",
        ["top-10-sum"] = "合計",
        ["top-10-refused-items"] = "トップテンは 1 以上の整数の項目数を表示します。",
        ["top-10-refused-percent"] = "トップテンは 0 より大きく 100 以下のパーセントを表示します。",
        ["top-10-refused-sum"] = "トップテンは 0 より大きい合計までの項目を表示します。",

        ["group"] = "グループ化...",
        ["ungroup"] = "グループ解除",
        ["group-title"] = "グループ化 ({0})",
        ["group-start"] = "先頭の値",
        ["group-end"] = "末尾の値",
        ["group-by"] = "単位",
        ["group-days"] = "日数",
        ["group-unit-second"] = "秒",
        ["group-unit-minute"] = "分",
        ["group-unit-hour"] = "時",
        ["group-unit-day"] = "日",
        ["group-unit-month"] = "月",
        ["group-unit-quarter"] = "四半期",
        ["group-unit-year"] = "年",
        ["group-field-name"] = "{0} ({1})",
        ["group-not-a-width"] = "0 より大きい数値を入力してください。",
        ["group-not-a-date"] = "日付を入力してください。",
        ["group-ends-before-start"] = "末尾の値が先頭の値より前です。",
        ["group-no-unit"] = "単位を 1 つ以上選択してください。",
        ["group-not-days"] = "1 から 32,767 までの整数の日数を入力してください。",
        ["group-no-room"] = "このグループは暦の範囲に収まりません。",
        ["group-too-narrow"] = "この単位は、値の大きさに対して小さすぎます。",
        ["expand-field"] = "フィールド全体の展開",
        ["collapse-field"] = "フィールド全体の折りたたみ",
        ["ok"] = "OK",
        ["cancel"] = "キャンセル",
        ["select-all"] = "(すべて選択)",
        ["search-items"] = "検索",
        ["too-many-items"] = "{0} 個を超えるアイテムがあります。検索して一覧を絞り込んでください。",
        ["no-items-match"] = "一致するアイテムはありません。",
        ["custom-name"] = "名前の指定",
        ["summarize-by"] = "値フィールドの集計",
        ["show-values-as"] = "計算の種類",
        ["base-field"] = "基準フィールド",
        ["base-item"] = "基準アイテム",
        ["base-item-previous"] = "(前の値)",
        ["base-item-next"] = "(次の値)",
        ["base-items-cut"] = "先頭の {0} 個のアイテムだけを表示しています。",
        ["number-format"] = "表示形式",
        ["number-format-general"] = "標準",
        ["sample"] = "サンプル: {0}",
        ["subtotals"] = "小計",
        ["subtotals-automatic"] = "自動",
        ["subtotals-none"] = "なし",
        ["sort-order"] = "並べ替え",
        ["sort-label-ascending"] = "ラベルの昇順",
        ["sort-label-descending"] = "ラベルの降順",
        ["sort-value-ascending"] = "{0} の昇順",
        ["sort-value-descending"] = "{0} の降順",
        ["refused-hides-every-item"] = "少なくとも 1 つのアイテムを選択してください。",
        ["refused-caption-taken"] = "そのピボットテーブルのフィールド名は既に存在します。",
        ["refused-caption-empty"] = "名前を入力してください。",
        ["refused-number-format"] = "この表示形式は使用できません。",
        ["empty-report"] = "レポートを作成するには、[ピボットテーブルのフィールド] リストからフィールドを選択してください。",
        ["report-filters"] = "レポート フィルター",
        ["filter-of"] = "{0} のフィルター",

        ["expand"] = "展開",
        ["collapse"] = "折りたたみ",
        ["expand-item"] = "{0} を展開",
        ["collapse-item"] = "{0} を折りたたむ",
        ["show-details"] = "詳細の表示",
        ["sort-smallest-to-largest"] = "昇順",
        ["sort-largest-to-smallest"] = "降順",
        ["remove-named-field"] = "\"{0}\" の削除",
        ["show-field-list"] = "フィールド リストを表示する",
        ["hide-field-list"] = "フィールド リストを表示しない",

        ["layout-menu"] = "レイアウト",
        ["grand-totals"] = "総計",
        ["report-layout"] = "レポートのレイアウト",
        ["subtotals-do-not-show"] = "小計を表示しない",
        ["subtotals-at-bottom"] = "すべての小計をグループの末尾に表示する",
        ["subtotals-at-top"] = "すべての小計をグループの先頭に表示する",
        ["grand-totals-off"] = "行と列の集計を行わない",
        ["grand-totals-on"] = "行と列の集計を行う",
        ["grand-totals-rows-only"] = "行のみ集計を行う",
        ["grand-totals-columns-only"] = "列のみ集計を行う",
        ["form-compact"] = "コンパクト形式で表示",
        ["form-outline"] = "アウトライン形式で表示",
        ["form-tabular"] = "表形式で表示",
        ["repeat-item-labels"] = "アイテムのラベルをすべて繰り返す",
        ["do-not-repeat-item-labels"] = "アイテムのラベルを繰り返さない",
        ["filters-per-field"] = "フィールドごとのフィルター",
        ["one-filter-per-field"] = "1 つのフィルターのみを使用可能にする",
        ["multiple-filters-per-field"] = "複数のフィルターを使用可能にする",
        ["format-heading"] = "書式",
        ["empty-cells-heading"] = "空白セル",
        ["empty-cells"] = "空白セル...",
        ["for-empty-cells-show"] = "空白セルに表示する値",
        ["empty-cells-one-line"] = "空白セルに表示する値は、タブを含まない 1 行の文字列にしてください。",
        ["conditional-formats"] = "条件付き書式...",
        ["conditional-formats-title"] = "条件付き書式: {0}",
        ["rules"] = "ルール",
        ["rules-none"] = "ルールはまだありません。",
        ["rule-new"] = "新規ルール",
        ["rule-delete"] = "ルールの削除",
        ["rule-kind"] = "ルールの種類",
        ["rule-kind-cell"] = "数値と比較",
        ["rule-kind-top"] = "上位または下位の値",
        ["rule-kind-average"] = "平均より上または下の値",
        ["rule-kind-error"] = "エラー値",
        ["rule-kind-colourScale"] = "カラー スケール",
        ["rule-kind-dataBar"] = "データ バー",
        ["rule-kind-iconSet"] = "アイコン セット",
        ["rule-cells"] = "適用先",
        ["rule-cells-items"] = "集計と総計を除くすべての値",
        ["rule-cells-all"] = "集計と総計を含むすべての値",
        ["rule-condition"] = "条件",
        ["rule-number"] = "数値",
        ["rule-number-2"] = "2 番目の数値",
        ["rule-count"] = "個数",
        ["rule-count-items"] = "個",
        ["rule-count-percent"] = "% (値の個数に対する割合)",
        ["rule-average-above"] = "平均より上",
        ["rule-average-below"] = "平均より下",
        ["rule-average-aboveOrEqual"] = "平均以上",
        ["rule-average-belowOrEqual"] = "平均以下",
        ["rule-look-light-red-dark-text"] = "濃い赤の文字、明るい赤の背景",
        ["rule-look-yellow-dark-text"] = "濃い黄色の文字、黄色の背景",
        ["rule-look-green-dark-text"] = "濃い緑の文字、緑の背景",
        ["rule-look-light-red"] = "明るい赤の背景",
        ["rule-look-red-text"] = "赤の文字",
        ["rule-look-custom"] = "ユーザー設定の書式",
        ["rule-font-colour"] = "フォントの色",
        ["rule-fill"] = "塗りつぶしの色",
        ["rule-bold"] = "太字",
        ["rule-italic"] = "斜体",
        ["rule-underline"] = "下線",
        ["rule-strikethrough"] = "取り消し線",
        ["rule-colour"] = "色",
        ["rule-scale-points"] = "色の数",
        ["rule-scale-2"] = "2 色スケール",
        ["rule-scale-3"] = "3 色スケール",
        ["rule-point-low"] = "最小値",
        ["rule-point-mid"] = "中間値",
        ["rule-point-high"] = "最大値",
        ["rule-bar-low"] = "最短のバー",
        ["rule-bar-high"] = "最長のバー",
        ["rule-bar-colour"] = "バーの色",
        ["rule-bar-negative"] = "負のバーの色",
        ["rule-bar-gradient"] = "塗りつぶし (グラデーション)",
        ["rule-bar-only"] = "棒のみ表示",
        ["rule-icon-only"] = "アイコンのみ表示",
        ["rule-icon-reversed"] = "アイコンの順序を逆にする",
        ["rule-icon-step"] = "アイコン {0} / {1}",
        ["rule-place"] = "種類",
        ["rule-place-auto"] = "自動",
        ["rule-place-min"] = "最小値",
        ["rule-place-max"] = "最大値",
        ["rule-place-number"] = "数値",
        ["rule-place-percent"] = "パーセント",
        ["rule-place-percentile"] = "百分位",
        ["rule-value"] = "値",
        ["rule-from"] = "≥",
        ["rule-above"] = ">",
        ["rule-icons-3Arrows"] = "3 つの矢印 (色分け)",
        ["rule-icons-3ArrowsGray"] = "3 つの矢印 (灰色)",
        ["rule-icons-3Flags"] = "3 つのフラグ",
        ["rule-icons-3TrafficLights1"] = "3 つの信号 (枠なし)",
        ["rule-icons-3TrafficLights2"] = "3 つの信号 (枠あり)",
        ["rule-icons-3Signs"] = "3 つの図形",
        ["rule-icons-3Symbols"] = "3 つの記号 (丸囲み)",
        ["rule-icons-3Symbols2"] = "3 つの記号 (丸囲みなし)",
        ["rule-icons-3Stars"] = "3 種類の星",
        ["rule-icons-3Triangles"] = "3 種類の三角形",
        ["rule-icons-4Arrows"] = "4 つの矢印 (色分け)",
        ["rule-icons-4ArrowsGray"] = "4 つの矢印 (灰色)",
        ["rule-icons-4RedToBlack"] = "赤と黒の丸",
        ["rule-icons-4Rating"] = "4 つの評価",
        ["rule-icons-4TrafficLights"] = "4 つの信号",
        ["rule-icons-5Arrows"] = "5 つの矢印 (色分け)",
        ["rule-icons-5ArrowsGray"] = "5 つの矢印 (灰色)",
        ["rule-icons-5Rating"] = "5 つの評価",
        ["rule-icons-5Quarters"] = "白と黒の丸",
        ["rule-icons-5Boxes"] = "5 種類のボックス",
        ["rule-says-number"] = "{1} {0}",
        ["rule-says-numbers"] = "{1} から {2} {0}",
        ["rule-says-format"] = "{0} ({1})",
        ["rule-refused-count"] = "1 から {0} までの整数を入力してください。",
        ["rule-refused-share"] = "パーセントと百分位には 0 から 100 までの数値を入力してください。",
        ["rule-refused-look"] = "ルールの書式に、色またはフォント スタイルを選択してください。",
        ["rules-not-judged"] = "レポートの一部だけが読み込まれているため、すべての値を必要とする条件付き書式は表示されていません。",
        ["calculated-field"] = "集計フィールド...",
        ["calculated-field-title"] = "集計フィールド",
        ["calculated-fields"] = "集計フィールドの一覧",
        ["calculated-none"] = "集計フィールドはまだありません。",
        ["calculated-name"] = "名前",
        ["calculated-formula"] = "数式",
        ["calculated-insert"] = "フィールド",
        ["calculated-insert-field"] = "{0} を挿入",
        ["calculated-note"] = "数式のフィールドは、各セルのレコードでのそのフィールドの合計です。比率の総計は、総計どうしの比率になります。",
        ["calculated-add"] = "追加",
        ["calculated-modify"] = "変更",
        ["calculated-delete"] = "削除",
        ["calculated-refused-name-empty"] = "名前を入力してください。",
        ["calculated-refused-name-taken"] = "「{0}」は既にフィールドの名前に使われています。",
        ["calculated-refused-unknown-field"] = "フィールド「{0}」はありません。",
        ["calculated-refused-reads-itself"] = "数式が自分自身を参照しています。",
        ["calculated-refused-too-large"] = "参照する集計フィールドを含めると、数式が長すぎます。",
        ["calculated-refused-not-a-formula"] = "数式は = で始めてください。",
        ["calculated-refused-no-field"] = "数式がフィールドを参照していません。",
        ["calculated-refused-open-parenthesis"] = "かっこが閉じていません。",
        ["calculated-refused-open-quote"] = "引用符が閉じていません。",
        ["calculated-refused-too-deep"] = "数式の入れ子が深すぎます。",
        ["calculated-refused-function"] = "関数 {0} はここでは使えません。使える関数: {1}",
        ["calculated-refused-arguments"] = "{0} に渡す値の数が正しくありません。",
        ["calculated-refused-unread"] = "数式を {0} 文字目から読み取れません: {1}",
        ["calculated-refused-ends"] = "数式が途中で終わっています。",
        ["calculated-refused-read-by"] = "「{0}」が参照しているため、削除できません。",
        ["saved-reports"] = "レポート",
        ["save-report-as"] = "名前を付けてレポートを保存...",
        ["save-report-heading"] = "レポートの保存",
        ["report-name"] = "レポート名",
        ["report-replaces"] = "「{0}」は置き換えられます。",
        ["report-name-needed"] = "レポート名を入力してください。",
        ["delete-report"] = "「{0}」を削除",
        ["no-saved-reports"] = "保存したレポートはありません",
        ["report-not-opened"] = "「{0}」を開けません。データにフィールド「{1}」がありません。",
        ["column-labels"] = "列ラベル",
        ["select-field"] = "フィールドの選択",
        ["refresh"] = "更新",
        ["field-list-toggle"] = "フィールド リスト",

        ["loading"] = "読み込み中...",
        ["defer-layout-update"] = "レイアウトの更新を保留する",
        ["update"] = "更新",
        ["refused-too-many-cells"] = "このレイアウトには {0} 個を超えるセルが必要です。",
        ["refused-too-many-rows"] = "このレイアウトには {0} を超える行が必要です。",
        ["refused-too-many-columns"] = "このレイアウトには {0} を超える列が必要です。",
        ["refused-out-of-memory"] = "このレイアウトを配置する途中でメモリが不足しました。",
        ["refused-too-many-combinations"] = "{1}に {0} を置くと、組み合わせがサーバーのデータで扱える上限の {2} を超えます。",
        ["refused-too-many-combinations-counted"] = "{2}に {0} ({1} 個のアイテム) を置くと、組み合わせがサーバーのデータで扱える上限の {3} を超えます。",
        ["refused-too-many-combinations-remedy"] = "{0} をフィルターに置くか、先に {0} を絞り込んでください。",
        ["field-item-count"] = "{0} 個のアイテム",
        ["field-folder-use"] = "{1} 個中 {0} 個のフィールドがレポートにあります",
        ["drop-over-cap"] = "組み合わせがサーバーのデータで扱える上限の {0} を超えます",
        ["aggregation-not-offered"] = "ソースは {0} に対応していません。",
        ["aggregation-as-saved"] = "{0} (保存時の計算)",
        ["source-failed"] = "ソースから応答を得られませんでした: {0}",
        ["source-refused"] = "ソースが応答を拒否しました: {0}",
        ["data-changed"] = "データが変更されました。更新してください。",

        ["copy-another-version"] = "コピーへの応答が、別のバージョンのレポートのものでした。",
        ["copy-missing-range"] = "コピーへの応答に、選択したすべての範囲が含まれていませんでした。",
        ["copy-incomplete-range"] = "コピーへの応答に、欠けのある選択範囲が含まれていました。",
        ["summary-another-version"] = "集計への応答が、別のバージョンのレポートのものでした。",
        ["summary-inconsistent-errors"] = "集計への応答で、エラーの数が食い違っていました。",
        ["copy-stale-report"] = "レポートは {0} 時点のデータを表示しています。コピーする前に再試行してください。",
        ["find-report-not-held"] = "ソースは表示中のレポートを保持していません。更新してから、もう一度検索してください。",
        ["find-invalid-answer"] = "ソースが検索に対して、要求と異なるバージョンまたは範囲で応答しました。",
        ["find-report-changing"] = "検索中にレポートが変更され続けました。もう一度検索してください。",
        ["replace-unavailable"] = "ピボットテーブル レポートのこの部分は変更できません。",

        ["details-title"] = "詳細: {0}",
        ["report-tab"] = "ピボットテーブル",
        ["sheets"] = "シート",
        ["close-tab"] = "{0} を閉じる",
        ["close"] = "閉じる",

        ["stale-report"] = "{0} 時点のデータを表示しています: {1}",
        ["stale-too-many-cells"] = "最新のデータには {0} 個を超えるセルが必要です。",
        ["stale-too-many-rows"] = "最新のデータには {0} を超える行が必要です。",
        ["stale-too-many-columns"] = "最新のデータには {0} を超える列が必要です。",
        ["stale-source-failed"] = "ソースから応答を得られませんでした: {0}",
        ["stale-source-refused"] = "ソースが応答を拒否しました: {0}",
        ["stale-out-of-memory"] = "最新のデータを配置する途中でメモリが不足しました。",
        ["retry"] = "再試行",

        // ExGrid's commands in the report's Context Menu (ExGrid.Chrome.GridCommandIds).
        ["copy"] = "コピー",
        ["copy-with-headers"] = "見出し付きでコピー",

        // The notices of a page that holds another version's files (ExGrid.Chrome.ReloadNoticeLabelIds,
        // ADR-0123): the report's grid refusing its script, and either product's stylesheet notice.
        ["reload-notice-script"] = "このページには別のバージョンのグリッドのスクリプトがあります。ページを再読み込みしてください。",
        ["reload-notice-stylesheet"] = "このページには別のバージョンのスタイルシートがあります。ページを再読み込みしてください。",
        // What ExGrid says in the report grid's live region when it refuses a copy, or a paste, fill
        // or Delete, by the id of its words (ExGrid.Chrome.RefusalLabelIds, ADR-0203): ExGrid words
        // them only in English. The grid writes the refusing column's header for {column}.
        ["refused-paste-empty-selection"] = "何も変更されませんでした: セルが選択されていません。先にセルを選択してください。",
        ["refused-paste-single-cell-target"] =
            "貼り付けられませんでした: コピーした範囲が、選択した 1 つのセルからはみ出します。コピーした範囲と同じ形の範囲を選択してください。",
        ["refused-paste-shape-mismatch"] =
            "貼り付けられませんでした: 選択範囲がコピーした範囲の整数倍になっていません。コピーした範囲と同じ形の範囲か、その形がちょうど繰り返される範囲を選択してください。",
        ["refused-paste-shape-mismatch-may-spill"] =
            "貼り付けられませんでした: 選択範囲がコピーした範囲の整数倍になっていません。コピーした範囲と同じ形の範囲、その形がちょうど繰り返される範囲、または 1 つのセルを選択してください。",
        ["refused-paste-disjoint-target"] =
            "貼り付けられませんでした: 複数のセルからなる範囲は、複数の選択範囲には貼り付けられません。範囲を 1 つだけ選択してください。",
        ["refused-paste-target-not-editable"] =
            "何も変更されませんでした: 選択範囲に、編集できない {column} が含まれています。編集できる列のセルだけを選択してください。",
        ["refused-paste-target-cell-not-editable"] =
            "何も変更されませんでした: {row} 行目の {column} は編集できません。編集できるセルだけを選択してください。",
        ["refused-paste-target-rows-unavailable"] =
            "何も変更されませんでした: セルを編集できるかどうかを確かめるための、選択範囲の行をすべて読み取ることができませんでした。",
        ["refused-paste-too-large"] = "何も変更されませんでした: 一度に読み込める量を超えています。より小さな範囲を使ってください。",
        ["refused-paste-unreadable"] = "何も貼り付けられませんでした: クリップボードを読み取れませんでした。もう一度貼り付けてください。",
        ["refused-paste-cancelled"] = "何も貼り付けられませんでした: 貼り付けは取り消されました。",
        ["paste-under-way"] = "貼り付けています。Escape キーで取り消せます。",
        ["paste-already-landed"] = "貼り付けはすでに済んでいたため、取り消されませんでした。",
        ["refused-paste-spill-past-extent"] =
            "貼り付けられませんでした: コピーした範囲が最後の行または列を越えます。端から離れたセルを選択してください。",
        ["refused-paste-nothing-to-fill-from"] =
            "フィルできませんでした: 選択範囲の上に行がないか、左に列がないため、元になるセルがありません。元になるセルとフィルするセルを一緒に選択してください。",
        ["refused-paste-multiple-ranges"] = "フィルできませんでした: フィルは 1 つの範囲にだけ行えます。範囲を 1 つだけ選択してください。",
        ["refused-paste-source-unavailable"] = "フィルできませんでした: 元になるセルをすべて読み取ることができませんでした。",
        ["refused-paste-order-moved"] = "何も変更されませんでした: セルを選択した後に行が移動しました。もう一度セルを選択してください。",
        ["refused-paste-source-changed"] = "何も変更されませんでした: セルを選択した後にデータが置き換えられました。もう一度セルを選択してください。",
        ["copy-under-way"] = "コピー中…",
        ["copy-progress"] = "コピー中… {percent}%",
        ["copy-started"] = "コピーしています。Escape キーで中止できます。",
        ["copy-cancel"] = "中止",
        ["copy-landed"] = "{count} セルをコピーしました。",
        ["copy-landed-one"] = "1 セルをコピーしました。",
        ["copy-cancelled"] = "コピーを中止しました。クリップボードの内容は変わっていません。",
        ["refused-copy-empty-selection"] = "コピーされませんでした: セルが選択されていません。コピーするセルを選択してください。",
        ["refused-copy-misaligned-shape"] =
            "コピーされませんでした: 選択した範囲が 1 つの範囲にまとまりません。行または列が共通する範囲を選択してください。",
        ["refused-copy-too-large"] =
            "コピーされませんでした: 選択範囲のセルが、1 回のコピーで扱える数を超えています。代わりにデータをエクスポートしてください。",
        ["refused-copy-rows-unavailable"] = "コピーされませんでした: 選択範囲の行をすべて読み取ることができませんでした。",
        ["refused-copy-clipboard-unavailable"] =
            "コピーされませんでした: ブラウザーがクリップボードへの書き込みを拒否しました。クリップボードの内容は変わっていません。",
        ["refused-copy-by-consumer"] = "コピーされませんでした。",

        // A date part's Items (PivotDateWords), as the Japanese edition's date grouping labels them.
        [PivotDateWords.Year] = "{0}年",
        [PivotDateWords.Quarter] = "第{0}四半期",
        ["date-month-1"] = "1月",
        ["date-month-2"] = "2月",
        ["date-month-3"] = "3月",
        ["date-month-4"] = "4月",
        ["date-month-5"] = "5月",
        ["date-month-6"] = "6月",
        ["date-month-7"] = "7月",
        ["date-month-8"] = "8月",
        ["date-month-9"] = "9月",
        ["date-month-10"] = "10月",
        ["date-month-11"] = "11月",
        ["date-month-12"] = "12月",
        [PivotDateWords.Day] = "{1}{0}日",
        [PivotDateWords.HourBeforeNoon] = "{1}時",
        [PivotDateWords.HourFromNoon] = "{1}時",
        [PivotDateWords.Minute] = ":{0}",
        [PivotDateWords.Second] = ":{0}",
    };
}
