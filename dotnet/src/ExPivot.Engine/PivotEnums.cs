namespace ExPivot.Engine;

/// <summary>
/// The type a Consumer declares for a Pivot Field (ADR-0060). It decides the defaults only —
/// where a ticked field goes, which Aggregation a new Value Field takes, and how an Item is
/// labelled. The kind of each Item comes from the data: over a Snapshot, from its column's kind
/// (ADR-0064); read through an untyped accessor, from each value, so a field whose values are not
/// all of the declared type is still pivoted as its values are.
/// </summary>
public enum PivotFieldType
{
    /// <summary>Text. A ticked field goes to Rows; a Value Field of it counts.</summary>
    Text = 0,

    /// <summary>A number. A ticked field goes to Values, and a Value Field of it sums.</summary>
    Number,

    /// <summary>A date. A ticked field goes to Rows; a Value Field of it counts.</summary>
    Date,

    /// <summary>A Boolean, labelled <c>TRUE</c> / <c>FALSE</c> as Excel labels it.</summary>
    Boolean,
}

/// <summary>The four places a Pivot Field stands, in Excel's words (ADR-0061).</summary>
public enum PivotArea
{
    /// <summary>The report filter: its fields filter the report and show above it.</summary>
    Filters = 0,

    /// <summary>Column Labels: its fields' Items become the value columns.</summary>
    Columns,

    /// <summary>Row Labels: its fields' Items become the report's rows.</summary>
    Rows,

    /// <summary>Values: each entry is a Value Field, aggregated where rows and columns cross.</summary>
    Values,
}

/// <summary>Where Σ Values stands, when there are two or more Value Fields (ADR-0060).</summary>
public enum PivotAxis
{
    /// <summary>Innermost in Columns — Excel's default.</summary>
    Columns = 0,

    /// <summary>Innermost in Rows.</summary>
    Rows,
}

/// <summary>How a Value Field summarises the records at a cell — Excel's "Summarize Values By"
/// (ADR-0060).</summary>
public enum PivotAggregation
{
    /// <summary>The sum of the numbers; <c>0</c> where there are values but none is a number.</summary>
    Sum = 0,

    /// <summary>How many values are not Blank, numbers or not — Excel's <c>COUNTA</c>.</summary>
    Count,

    /// <summary>The mean of the numbers; <c>#DIV/0!</c> where there are values but none is a number.</summary>
    Average,

    /// <summary>The largest number.</summary>
    Max,

    /// <summary>The smallest number.</summary>
    Min,

    /// <summary>The product of the numbers.</summary>
    Product,

    /// <summary>How many values are numbers — Excel's <c>COUNT</c>.</summary>
    CountNumbers,

    /// <summary>The sample standard deviation, of two or more numbers.</summary>
    StdDev,

    /// <summary>The population standard deviation.</summary>
    StdDevp,

    /// <summary>The sample variance, of two or more numbers.</summary>
    Var,

    /// <summary>The population variance.</summary>
    Varp,

    /// <summary>How many different values there are, Blanks not counted: Excel's Distinct Count
    /// (ADR-0880). Text is told apart ignoring case and a number by its value, as Items are.</summary>
    DistinctCount,

    /// <summary>The middle number, or the average of the two in the middle (ADR-0880); <c>#NUM!</c>
    /// where there are values but none is a number, as Excel's <c>MEDIAN</c> answers.</summary>
    Median,
}

/// <summary>How a Label Filter compares an Item's label with its operand: Excel's fourteen (ADR-0641).
/// <c>?</c> stands for one character and <c>*</c> for any run in the first eight.</summary>
public enum PivotLabelComparison
{
    /// <summary>The label is the operand.</summary>
    Equals = 0,

    /// <summary>The label is not the operand.</summary>
    DoesNotEqual,

    /// <summary>The label begins with the operand.</summary>
    BeginsWith,

    /// <summary>The label does not begin with the operand.</summary>
    DoesNotBeginWith,

    /// <summary>The label ends with the operand.</summary>
    EndsWith,

    /// <summary>The label does not end with the operand.</summary>
    DoesNotEndWith,

    /// <summary>The label holds the operand.</summary>
    Contains,

    /// <summary>The label does not hold the operand.</summary>
    DoesNotContain,

    /// <summary>The Item stands after the operand.</summary>
    GreaterThan,

    /// <summary>The Item stands at or after the operand.</summary>
    GreaterThanOrEqual,

    /// <summary>The Item stands before the operand.</summary>
    LessThan,

    /// <summary>The Item stands at or before the operand.</summary>
    LessThanOrEqual,

    /// <summary>The Item stands from the first operand to the second, both included.</summary>
    Between,

    /// <summary>The Item stands outside the two operands.</summary>
    NotBetween,
}

/// <summary>How a Date Filter reads an Item's day (ADR-0882): against a day or two, in a period told
/// from today, or in one quarter or month of any year. Excel's Date Filters.</summary>
public enum PivotDateComparison
{
    /// <summary>The day is the operand.</summary>
    Equals = 0,

    /// <summary>The day is not the operand.</summary>
    DoesNotEqual,

    /// <summary>The day is before the operand.</summary>
    Before,

    /// <summary>The day is the operand or before it.</summary>
    BeforeOrEqual,

    /// <summary>The day is after the operand.</summary>
    After,

    /// <summary>The day is the operand or after it.</summary>
    AfterOrEqual,

    /// <summary>The day is from the first operand to the second, both included.</summary>
    Between,

    /// <summary>The day is outside the two operands.</summary>
    NotBetween,

    /// <summary>The day after today.</summary>
    Tomorrow,

    /// <summary>Today.</summary>
    Today,

    /// <summary>The day before today.</summary>
    Yesterday,

    /// <summary>The week after today's, Sunday to Saturday.</summary>
    NextWeek,

    /// <summary>Today's week, Sunday to Saturday.</summary>
    ThisWeek,

    /// <summary>The week before today's, Sunday to Saturday.</summary>
    LastWeek,

    /// <summary>The month after today's.</summary>
    NextMonth,

    /// <summary>Today's month.</summary>
    ThisMonth,

    /// <summary>The month before today's.</summary>
    LastMonth,

    /// <summary>The quarter after today's.</summary>
    NextQuarter,

    /// <summary>Today's quarter.</summary>
    ThisQuarter,

    /// <summary>The quarter before today's.</summary>
    LastQuarter,

    /// <summary>The year after today's.</summary>
    NextYear,

    /// <summary>Today's year.</summary>
    ThisYear,

    /// <summary>The year before today's.</summary>
    LastYear,

    /// <summary>From 1 January of today's year to today.</summary>
    YearToDate,

    /// <summary>January to March of any year.</summary>
    Quarter1,

    /// <summary>April to June of any year.</summary>
    Quarter2,

    /// <summary>July to September of any year.</summary>
    Quarter3,

    /// <summary>October to December of any year.</summary>
    Quarter4,

    /// <summary>January of any year.</summary>
    January,

    /// <summary>February of any year.</summary>
    February,

    /// <summary>March of any year.</summary>
    March,

    /// <summary>April of any year.</summary>
    April,

    /// <summary>May of any year.</summary>
    May,

    /// <summary>June of any year.</summary>
    June,

    /// <summary>July of any year.</summary>
    July,

    /// <summary>August of any year.</summary>
    August,

    /// <summary>September of any year.</summary>
    September,

    /// <summary>October of any year.</summary>
    October,

    /// <summary>November of any year.</summary>
    November,

    /// <summary>December of any year.</summary>
    December,
}

/// <summary>How a Value Filter compares a Value Field's figure at an Item with its operands, or
/// which end Top 10 keeps (ADR-0641).</summary>
public enum PivotValueComparison
{
    /// <summary>The figure is the operand.</summary>
    Equals = 0,

    /// <summary>The figure is not the operand.</summary>
    DoesNotEqual,

    /// <summary>The figure is greater than the operand.</summary>
    GreaterThan,

    /// <summary>The figure is greater than or equal to the operand.</summary>
    GreaterThanOrEqual,

    /// <summary>The figure is less than the operand.</summary>
    LessThan,

    /// <summary>The figure is less than or equal to the operand.</summary>
    LessThanOrEqual,

    /// <summary>The figure lies from one operand to the other, both included.</summary>
    Between,

    /// <summary>The figure lies outside the two operands.</summary>
    NotBetween,

    /// <summary>Top 10: the Items with the largest figures.</summary>
    Top,

    /// <summary>Top 10: the Items with the smallest figures.</summary>
    Bottom,
}

/// <summary>The kind of slicer a placed field has: buttons (ADR-0881), or, for a field of dates, a timeline (ADR-0883).</summary>
public enum PivotSlicer
{
    /// <summary>A button for each Item.</summary>
    Buttons = 0,

    /// <summary>A timeline of years.</summary>
    Years = 1,

    /// <summary>A timeline of quarters.</summary>
    Quarters = 2,

    /// <summary>A timeline of months.</summary>
    Months = 3,

    /// <summary>A timeline of days.</summary>
    Days = 4,
}

/// <summary>What Top 10's operand counts (ADR-0641).</summary>
public enum PivotTopBasis
{
    /// <summary>A number of Items.</summary>
    Items = 0,

    /// <summary>Items until their figures reach a percentage of the field's total under the parent.</summary>
    Percent,

    /// <summary>Items until their figures reach a sum.</summary>
    Sum,
}

/// <summary>How a Value Field's values are shown, after aggregation: Excel's fifteen, in the order it
/// lists them (ADR-0060, ADR-0780). One calculated in a Base Field takes
/// <see cref="PivotValueField.BaseField"/>, and one calculated against a Base Item
/// <see cref="PivotValueField.BaseItem"/> too.</summary>
public enum PivotShowValuesAs
{
    /// <summary>The aggregated value itself.</summary>
    NoCalculation = 0,

    /// <summary>The value divided by the Value Field's grand total.</summary>
    PercentOfGrandTotal,

    /// <summary>The value divided by its column's total.</summary>
    PercentOfColumnTotal,

    /// <summary>The value divided by its row's total.</summary>
    PercentOfRowTotal,

    /// <summary>The value divided by the Base Item's.</summary>
    PercentOf,

    /// <summary>The value divided by its parent row Item's.</summary>
    PercentOfParentRowTotal,

    /// <summary>The value divided by its parent column Item's.</summary>
    PercentOfParentColumnTotal,

    /// <summary>The value divided by that of the Base Field's Item it stands under.</summary>
    PercentOfParentTotal,

    /// <summary>The value less the Base Item's.</summary>
    DifferenceFrom,

    /// <summary>The value less the Base Item's, divided by the Base Item's.</summary>
    PercentDifferenceFrom,

    /// <summary>The sum of the values along the Base Field's Items, as far as this one.</summary>
    RunningTotalIn,

    /// <summary>The running total divided by the last one.</summary>
    PercentRunningTotalIn,

    /// <summary>The value's place among the Base Field's Items', the smallest first.</summary>
    RankSmallestToLargest,

    /// <summary>The value's place among the Base Field's Items', the largest first.</summary>
    RankLargestToSmallest,

    /// <summary>The value times the grand total, divided by its row's total times its column's.</summary>
    Index,
}

/// <summary>What a Show Values As takes, and what it shows (ADR-0780).</summary>
public static class PivotShowValuesAsExtensions
{
    /// <summary>Whether it is calculated in a Base Field, which its Value Field then names
    /// (<see cref="PivotValueField.BaseField"/>).</summary>
    /// <param name="showAs">The Show Values As.</param>
    public static bool TakesBaseField(this PivotShowValuesAs showAs) => showAs is PivotShowValuesAs.PercentOf
        or PivotShowValuesAs.PercentOfParentTotal or PivotShowValuesAs.DifferenceFrom or PivotShowValuesAs.PercentDifferenceFrom
        or PivotShowValuesAs.RunningTotalIn or PivotShowValuesAs.PercentRunningTotalIn or PivotShowValuesAs.RankSmallestToLargest
        or PivotShowValuesAs.RankLargestToSmallest;

    /// <summary>Whether it is calculated against a Base Item, which its Value Field then names
    /// (<see cref="PivotValueField.BaseItem"/>).</summary>
    /// <param name="showAs">The Show Values As.</param>
    public static bool TakesBaseItem(this PivotShowValuesAs showAs) => showAs is PivotShowValuesAs.PercentOf
        or PivotShowValuesAs.DifferenceFrom or PivotShowValuesAs.PercentDifferenceFrom;

    /// <summary>Whether it shows a percentage, in <c>0.00%</c> where its Value Field has no number
    /// format of its own.</summary>
    /// <param name="showAs">The Show Values As.</param>
    public static bool IsPercentage(this PivotShowValuesAs showAs) => showAs is PivotShowValuesAs.PercentOfGrandTotal
        or PivotShowValuesAs.PercentOfColumnTotal or PivotShowValuesAs.PercentOfRowTotal or PivotShowValuesAs.PercentOf
        or PivotShowValuesAs.PercentOfParentRowTotal or PivotShowValuesAs.PercentOfParentColumnTotal
        or PivotShowValuesAs.PercentOfParentTotal or PivotShowValuesAs.PercentDifferenceFrom or PivotShowValuesAs.PercentRunningTotalIn;
}

/// <summary>How a Pivot Report sets out its row labels — Excel's "Report Layout" (ADR-0060).</summary>
public enum PivotReportForm
{
    /// <summary>One indented label column, a group row per outer Item. Excel's default.</summary>
    Compact = 0,

    /// <summary>A label column per row field, a group row per outer Item.</summary>
    Outline,

    /// <summary>A label column per row field, no group rows; subtotals at the bottom.</summary>
    Tabular,
}

/// <summary>Ascending or descending, for an Item order (ADR-0060).</summary>
public enum PivotSortDirection
{
    /// <summary>A to Z, smallest to largest; <c>(blank)</c> last.</summary>
    Ascending = 0,

    /// <summary>Z to A, largest to smallest; <c>(blank)</c> still last.</summary>
    Descending,
}

/// <summary>
/// The kind of an Item, which comes from its value (ADR-0060). The declaration order is the
/// ascending order across kinds: numbers, dates, text, Booleans, the error Item, then
/// <c>(blank)</c>.
/// </summary>
public enum PivotItemKind
{
    /// <summary>A number, told apart by its value.</summary>
    Number = 0,

    /// <summary>A date, told apart by its clock value.</summary>
    Date,

    /// <summary>Text, told apart ignoring case.</summary>
    Text,

    /// <summary><c>TRUE</c> or <c>FALSE</c>.</summary>
    Boolean,

    /// <summary>A number no one can hold — a non-finite <c>double</c> — shown as <c>#NUM!</c>.</summary>
    Error,

    /// <summary>No value: the Item <c>(blank)</c>.</summary>
    Blank,
}

/// <summary>What a row of a Pivot Report stands for (ADR-0059/0060). The component paints it
/// as ExGrid's Row Kind: an Item row as Detail, a group row as Group, the others as Total.</summary>
public enum PivotRowRole
{
    /// <summary>An Item of the innermost row field, or one Value Field's row under an Item.</summary>
    Item = 0,

    /// <summary>A row heading an outer Item's block — carrying its subtotal when subtotals are at
    /// the top — or a collapsed Item's row, carrying its totals.</summary>
    Group,

    /// <summary>An outer Item's subtotal row, at the bottom of its block.</summary>
    Subtotal,

    /// <summary>The grand total row.</summary>
    GrandTotal,
}

/// <summary>What a value column of a Pivot Report stands for (ADR-0060).</summary>
public enum PivotColumnRole
{
    /// <summary>An Item of the innermost column field, a collapsed Item, or the one column of a
    /// report with no column field.</summary>
    Item = 0,

    /// <summary>An outer column Item's subtotal.</summary>
    Subtotal,

    /// <summary>The grand total column.</summary>
    GrandTotal,
}
