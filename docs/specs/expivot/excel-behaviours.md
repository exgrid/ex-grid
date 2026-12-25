# Excel's behaviours, read for ExPivot and not yet observed

Status: ready-for-human

ExPivot's first version answers as Excel's PivotTable is documented to answer (ADR-0060/0061). None
of it has yet been run beside Excel. Each line below is a **reading**: what ExPivot does now, which
the implementation and its tests pin. A run on a Windows machine with Excel settles each one — as
ExSheet's `verify-on-windows.md` runs settled its readings — and a reading the run contradicts
changes the ADR first, then the code, then the test. Until then, §29's "as Excel" means "as read
here".

The same run drives Excel as `docs/specs/exsheet/excel-behaviours.md` describes: COM where the
object model has the gesture's meaning (`PivotTable.AddFields`, `PivotField.Orientation`,
`PivotItem.Visible`, `PivotField.ShowDetail`, `PivotTable.RowAxisLayout`, reading
`TableRange1`), real keys and the mouse where it does not, and the user only as a last resort. It
builds the same records in a worksheet, the same layout in both, and compares the report cell by
cell.

## The report (ADR-0060)

1. **Item order.** Ascending: numbers, then dates, then text (compared under the culture, ignoring
   case), then FALSE and TRUE, then errors; `(blank)` last. Descending reverses the whole order —
   within each group and of the groups — and `(blank)` stays last. *ExPivot keeps dates apart from
   numbers only because a Pivot Field is declared with one type; Excel's dates are numbers.*
2. **Text Items ignore case**, and the first spelling in the records labels the Item.
3. **A missing value is `(blank)`**, is an Item like any other, and is counted by Count.
4. **Count** counts every non-empty value, text included; **Count Numbers** counts numbers only.
5. **Over records whose every value is Blank**, every Aggregation is an empty cell, Count
   included. **Over values none of which is a number**, Average, StdDev, Var, StdDevp and Varp are
   `#DIV/0!`, Sum, Max, Min, Product and Count Numbers are 0, and Count counts the values. StdDev
   and Var over one number are `#DIV/0!`; StdDevp and Varp over one number are 0. *(Observed: (a)
   by the seventeenth Windows run, item 5 (a), for Average, StdDev and Var over blanks, and by the
   readings of 2026-10-12, R3 (a), for all eleven over text and over blanks, in the English (UK)
   and English (US) editions; (b) by the seventeenth run, item 5 (b). The reading said `#DIV/0!`
   over no numbers, which is so over text and not over blanks.)*
6. **Product over no numbers.** ExPivot shows an empty cell where there are no values, and Product
   over values none of which is a number shows 0. *Unverified in both halves.*
7. **An empty cell stays empty**, never 0, unless "For empty cells show" is set, which ExPivot
   offers as a text of the layout (ADR-0885).
8. **A subtotal and a grand total are aggregated from the records**, not from the rows above them:
   an Average's total is the average of every record, and a Count's grand total counts records.
9. **Compact form**: the one label column headed "Row Labels", each level indented one step, the
   subtotal on the group's own row when subtotals are at the top. **Outline**: one label column per
   row field, headed by the field's caption. **Tabular**: the same columns, the subtotal row at the
   bottom, captioned "East Total".
10. **Subtotals default to the top** in Compact and Outline; in Tabular they are always at the
    bottom, where Excel greys the choice out.
11. **A collapsed Item** shows its subtotal on its own row, its children gone.
12. **The column Items** are header bands over the value columns, a column field's total captioned
    "FALSE Total", and "Grand Total" on the right.
13. **Σ Values**: appears in Columns when the second Value Field is placed; stands innermost; the
    headers read "Sum of Amount" under each column Item.
14. **Captions**: "Sum of Amount", "Count of Region", and a second Value Field of the same field
    and Aggregation "Sum of Amount2". Count Numbers is captioned as Count is, so a Count and a Count
    Numbers of one field are "Count of Value" and "Count of Value2", and Count Numbers chosen in
    Value Field Settings is "Count of Amount", "データの個数 / Amount" in Japanese. Max and Min are
    "Max of Amount" and "Min of Amount" in the English (US) edition, and "Max. of Amount" and
    "Min. of Amount" in the English (UK) edition, which also lists "Max." and "Min." and heads the
    list "Summarise value field by"; ExPivot writes the UK edition's under an en-GB UI culture and the
    US edition's otherwise (ADR-0060's note of 2026-10-14). A caption equal to a field's caption or
    another Value Field's is refused with "PivotTable field name already exists." — compared
    ignoring case. *(Observed: the captions by the seventeenth Windows run, items 4 and 14, through
    COM; Count Numbers', Max's and Min's by the readings of 2026-10-12, R3 (a) and (d), and the
    English (US) record of that day, (a) and (d). Not asked: the refusal.)*
15. **Show Values As** "% of Grand Total", "% of Column Total", "% of Row Total" in the format
    `0.00%`, and a total's share of itself 100.00%.
16. **General** shows at most eleven characters besides a minus sign, whatever the column's width, as a cell's
    General shows them in a column twelve characters wide or wider: decimals rounded to what fits, scientific where
    the integer part has twelve or more digits or where that is closer (`1.414213562`, `1.23457E+11`,
    `1.23457E-05`). A number Item's label is the same General (`1.23456789`, `1.23457E+11`). *(Corrected by the
    seventeenth Windows run: the reading said 15 significant digits, which is General written in full, not General
    shown. The Item labels observed by the readings of 2026-10-12, R3 (c).)*
17. **Hidden Items are left out of the totals** (Excel's "Include filtered items in totals" off,
    its default for a non-OLAP pivot).
18. **Sort by value**: a field's Items ordered by the Value Field's value at each Item's total
    across the other axis, as shown; an Item whose value is empty or an error comes last, ties go
    in ascending label order, and `(blank)` is ordered by its value like any other Item.

## The Field List (ADR-0061)

19. **Ticking a field** puts a number field at the end of Values as a Sum and anything else at the
    end of Rows. *Excel decides by the data — a column with any text or blank is counted — where
    ExPivot decides by the declared type.* A field dropped on Values from the list is a Sum when it
    is a number and a Count otherwise.
20. **Unticking** removes the field from every Area, each of its Value Fields included.
21. **A field dragged from the list of fields** onto Filters, Rows or Columns stands there,
    moving out of whichever of them it stood in, with its settings (its Hidden Items, its sort, its
    subtotals); onto Values it becomes a new Value Field and stays wherever else it stands. **An
    entry dragged** from Filters, Rows or Columns onto Values leaves its Area; a Value Field dragged
    out of Values leaves Values.
22. **Σ Values** moves only between Rows and Columns, and leaves when the second-to-last Value Field
    does.
23. **A field's menu** lists Move Up, Move Down, Move to Beginning, Move to End, Move to Report
    Filter, Move to Row Labels, Move to Column Labels, Move to Values, Remove Field and Field
    Settings… (Value Field Settings… in Values), and in ExPivot also Sort, Filter… and Expand /
    Collapse Entire Field, which Excel keeps in the report's own menus. A command that would change
    nothing is disabled.
24. **The report filter band** shows `(All)`, the one Item shown, or `(Multiple Items)`.
25. **A double click** on a value cell shows its records (Excel puts them on a new sheet; ExPivot
    hands them to the application); on an outer Item's label it expands or collapses it; on the
    innermost field's label ExPivot does nothing, where Excel asks which field to show the detail
    by — an Excel command the first version leaves out.

## Added by the grilling (ADR-0060, ADR-0061)

26. **Date parts** are labelled `2026`, `Qtr3` and `Sep` in the English edition and `2026年`,
    `第3四半期` and `9月` in the Japanese one, and ordered by the calendar.
27. **The Japanese edition's words**: `行ラベル`, `列ラベル`, `総計`, `集計`, `合計 / 金額`,
    `データの個数 / 地域`, `(空白)`, `(すべて)`, `(複数のアイテム)`, `値`, and the pane's
    `ピボットテーブルのフィールド`, each read against Excel's own screens. Count Numbers is captioned
    as Count is, `データの個数 / Amount`, and the pane's two instruction lines end with a colon.
    *(Observed: the words by the seventeenth Windows run, item 27; Count Numbers' caption and the
    colon by the readings of 2026-10-12, R3 (d) and (b), the colon from pictures, as UI Automation's
    names leave it out.)*
28. **The Design tab's Layout choices** carry these names: Subtotals (Do Not Show Subtotals, Show all
    Subtotals at Bottom of Group, Show all Subtotals at Top of Group), Grand Totals (Off for Rows and
    Columns, On for Rows and Columns, On for Rows Only, On for Columns Only), and Report Layout (Show
    in Compact Form, Show in Outline Form, Show in Tabular Form, Repeat All Item Labels, Do Not Repeat
    Item Labels). The choices that would change nothing are greyed out, as in Tabular's Subtotals
    position.

## Added by ADR-0641 (label filters)

29. **A Label Filter's fourteen comparisons** (equals, does not equal, begins with, does not begin with,
    ends with, does not end with, contains, does not contain, greater than, greater than or equal to,
    less than, less than or equal to, between, not between) read the label the report shows, ignoring
    case. `?` is one character and `*` any run in the six text comparisons and their negations; `~`
    before either, or before `~`, takes it literally. `between` includes both operands, in either order.
30. **The ordering comparisons** order a number Item against an operand that is a number by value
    (`9` is less than `10`), and otherwise by the culture's text order ignoring case, as the field's
    ascending order by label would.
31. **`(blank)` passes no comparison but a negation**: it is hidden by equals `(blank)` and by begins
    with `(`, and shown by does not equal `x`.
32. **A field carries one filter at a time**: setting a Label Filter clears its unticked Items, and
    unticking Items clears its Label Filter. Moving the field to Filters drops the filter. A filter
    that leaves no Item is not refused: the report is empty and the filter still shows as set.

## Added by ADR-0641 (value filters and Top 10)

33. **A Value Filter judges an Item by its total across the other axis**, in the Value Field it names,
    and an inner field's Items under each parent apart: Top 2 of an inner field keeps two Items under
    every parent. The report's figures and totals then leave out the failing Items' records.
34. **Its eight comparisons** (equals, does not equal, greater than, greater than or equal to, less
    than, less than or equal to, between, not between) compare the figure by value; `between`
    includes both operands, in either order.
35. **Top 10 keeps ties**: the Items that share the last place kept are kept too, so Top 2 over
    figures 9, 7, 7 keeps three Items. Bottom orders from the smallest.
36. **Top 10 by percent and by sum** keep Items from the top (or bottom) until their figures reach the
    amount, the Item that reaches it included: a percentage of the total of the Items under the same
    parent, or the sum given. An amount the first Item already reaches keeps that Item alone.
37. **An Item whose figure is not a number** (an error, or a Value Field that shows none there)
    passes no comparison and is never kept by Top 10.
38. **One filter a field, again**: a Value Filter replaces a Label Filter or unticked Items and the
    reverse; a field moved to Filters drops it; removing the Value Field it reads removes it, and
    removing an earlier Value Field moves it with the one it reads.

## Added by ADR-0780 (the rest of Show Values As)

39. **% of Parent Row Total and % of Parent Column Total** divide by the value one level up on that axis, a grand
    total being 100.00%. **% of Parent Total** divides by the value at the Base Field's Item, and shows nothing at a
    total above it.
40. **Difference From** shows the value less the Base Item's, a missing value counting as zero beside one that is
    there. It shows nothing at the Base Item itself, at the first Item for (previous) and at the last for (next), and
    where both are missing.
41. **% Difference From** is empty in the same places as Difference From. **% Of** is 100.00% there. Where the value is
    missing and its Base Item's is not, both show `#NULL!`; where the Base Item's is missing, both show nothing; where
    the Base Item's is zero, both show `#DIV/0!`.
42. **A Base Item that is not in the report under the same parent**, or that is hidden, gives `#N/A` in every cell
    compared with it.
43. **Running Total In** starts again under every parent, follows the order the report shows, repeats the total so far
    where a value is missing, and is empty before the first value and at every total above the Base Field's Items.
44. **A running total of averages** adds the averages the cells show, and one of counts the counts.
45. **% Running Total In** is the running total over the last one of the same parent, so the last Item is 100.00%.
46. **Rank** gives values alike the same rank and the next value the next number (1, 2, 2, 3), leaves a missing value
    empty, and ranks under each parent apart.
47. **Index** is ((value in cell) × (grand total of grand totals)) / ((grand row total) × (grand column total)), in
    General.
48. **A Base Field that is in neither Rows nor Columns** gives `#N/A` in every cell, totals included. **A sort by a
    Value Field** shown as any of these orders by the value under the calculation.

## Added by ADR-0781 (collapsing one column Item)

49. **A collapsed column Item** keeps its label, with `+` beside it, in the row of its own field, and the rows of the
    fields below it are empty over its column. Its subtotal's column goes, and its one column shows the subtotal.
50. **Collapsing an Item that stands under several parents** collapses it under all of them, on the columns as on the
    rows.

## Added by ADR-0782 (Σ Values at any position)

51. **Σ Values above other row fields** puts a row with each Value Field's caption under the Item above, and the fields
    below are laid out under each caption. The caption's row has no values and no `+` or `−`.
52. **An Item above Σ Values** has one subtotal for each Value Field, at the bottom of its group whatever the choice of
    top or bottom: "East Sum of Amount". An Item below Σ Values has one, at the top or the bottom as chosen:
    "Widget Total".
53. **The grand totals** are one row or column for each Value Field, "Total Sum of Amount", together after the last
    block and not at the end of each.
54. **Σ Values above other column fields** puts each Value Field's caption over its columns, with no `+` or `−`. In the
    Outline and Tabular forms the row captions stand in a column of their own, headed "Values", where Σ Values stands
    among the fields.
55. **Collapsing an Item** below Σ Values collapses it under every Value Field.
56. **In the pane** Σ Values can be dragged to any place in Rows or Columns, and its menu offers Move Up, Move Down, Move
    to Beginning and Move to End. A field ticked, or sent to the Area by its menu, goes above an innermost Σ Values. When
    the second-to-last Value Field leaves and one comes back, Σ Values stands innermost.

## Added by ADR-0783 (Group…)

57. **Whole numbers in ranges** are labelled `0-9`, `10-19`, and numbers with a fraction among them `0-10`, `10-20`; a
    number on a bound is in the range that starts there. The last range ends at the end and holds it: 0 to 100 by 10 ends
    with `90-100`.
58. **What lies outside** the start and the end is in `<0` and `>100`, first and last; dates in `<1/1/2026` and
    `>12/31/2026`. A Blank is `(blank)`.
59. **Group… opens** on the field's smallest and largest value and a width of a power of ten, and on months for dates.
    How Excel picks the width is not documented; the reading is the power of ten that makes at most about ten ranges.
60. **Two units of a field of dates**: the smallest takes the field's place, and each larger one is a field of its own,
    before it, which the pane lists. In the English edition of 365 they are called `Years (Date)` and `Months (Date)`; in
    older editions `Years` and `Quarters`. The Japanese names are `年 (日付)` and the like.
61. **Units but the year put every year's together**: `Jan` adds up every January; a day is `1-Jan`, an hour `12 AM`, a
    minute and a second `:00`.
62. **Days by a number** make ranges of dates, `1/5/2026 - 1/11/2026`, and only Days alone takes a number.
63. **A field that holds text**, or a Blank in Excel's older editions, cannot be grouped: "Cannot group that selection."
    ExPivot keeps Blanks as `(blank)`.
64. **Grouping a field** clears its filter and its collapsed Items. **Ungroup** takes the larger units' fields out of the
    report and the pane with it, and keeps the field where it stood.

## Added by ADR-0880 (Distinct Count and Median)

65. **Distinct Count**, which Excel offers on a PivotTable of the Data Model alone, reads text ignoring case and is
    captioned `Distinct Count of Product`. It counts Blank as one more value; ExPivot counts none, on purpose. To read:
    the caption and the list's word in the English editions and the Japanese one, and what a field of Blanks alone shows.

## Added by ADR-0881 (Slicers)

66. **A press** on a slicer's button shows that Item only; Ctrl adds or takes away, Shift takes the run from the last
    pressed, and Multi-Select makes a plain press add or take away. Taking the last shown Item away shows them all.
67. **Clear Filter** in a slicer is greyed while nothing is filtered. On a field with a Label Filter, a press replaces it.
68. **The words**: `Multi-Select`, `Clear Filter`; in the Japanese edition `複数選択`, `フィルターのクリア`, and
    `スライサーとして追加` in the pane's menu.

## Added by ADR-0882 (Date Filters, several filters on a field)

69. **Date Filters** on a field of dates with times: `Equals` a day keeps an Item later that day with *Whole Days* ticked.
    `Between` includes both days. `(blank)` passes `Does Not Equal` and `Not Between` alone.
70. **This Week** runs from Sunday to Saturday, in the Japanese edition too. `Year to Date` includes today.
71. **Allow multiple filters per field** ticked: a Date Filter of last month and Top 10 on one field keep ten days of last
    month. What unticking the box does while a field carries two filters.
72. **The words** of the Date Filters menu in the Japanese edition: `今四半期`, `次の四半期`, `今年の初めから今日まで`.

## Added by ADR-0883 (Timelines)

73. **A Timeline's tiles** run from the first of the data's first year to the end of its last, or from its first period.
74. **Shift and Ctrl** on a Timeline: both stretch the run, and from which end. The filter it writes, read in *Date Filters*.
75. **The words** in the Japanese edition: `タイムラインの挿入`, `すべての期間`, and the four levels.

## Added by ADR-0885 (empty cells, Items with no data)

76. **Show items with no data** on Months under Quarters lays out all twelve under each quarter. On a field in groups it lays
    out `<start` and `>end` too, which ExPivot does only when a record is in them.
77. **For empty cells show** a `0`: Copy and Paste gives a number or a text, and no total changes. Whether a group's own row,
    its subtotal at the bottom, shows it.
78. **The words** in the Japanese edition: `データのないアイテムを表示する`, `空白セルに表示する値`.

## Added by ADR-0889 (a report as a PivotTable of Excel's own)

79. **Opening the file**: no repair is offered, the PivotTable is computed at once, and in Protected View it stands as the cells
    written until editing is enabled. The definition holds no `rowItems` or `colItems` and the cache no records.
80. **The cells after it is computed** are where the file had them, in the three forms, with report filters, several Value Fields and
    no column field; the frozen panes still fit, and the figures are the report's.
81. **The filters written** stand in their menus: a Label Filter that compares, over a field of numbers; a Date Filter's days and its
    periods; a Value Filter and Top 10 naming the right Value Field; two on one field.
82. **Show Values As** stands in Value Field Settings with its Base Field and Item, *(previous)* and *(next)* included, and the ones
    Excel 2010 added: % of Parent, % Running Total, the ranks, Index.
83. **Collapsed Items, hidden Items and a report filter's one Item** stand as written, and an Item added to `Data` appears after Refresh.
84. **A date part's labels** keep the calendar's order after Refresh.

## Added by ADR-0912 (the dropdowns on a report's headers)

85. **Row Labels ▾ with two row fields**: which field "Select field" stands on at first, and whether choosing one keeps the menu open. The
    picture on the button for A to Z chosen by hand, which ExPivot draws as no order. With Defer Layout Update ticked, whether the
    dropdowns can be opened at all.

## Added by ADR-0913 (conditional formatting)

86. **All cells showing "Sum of Revenue" values**: whether Excel's scale takes the subtotals and grand totals in, which ExPivot leaves
    out unless the rule says all cells, and what a rule on a collapsed Item's cell does.
87. **Top 10% and the average** over a Value Field: which figures they count, those of hidden Items and of empty cells above all.
88. **Under Show Values As**, whether a rule judges the percentage shown or the figure beneath it.

## Added by ADR-0914 (calculated fields)

89. **`=IF(Quantity>0,Amount/Quantity,0)` at a cell with no record**: whether Excel shows nothing there, as ExPivot does, or the 0.
90. **An empty field beside one with a sum**, `=Amount+Quantity` where no Quantity is there: whether it counts as 0.
91. **A calculated field under Average, Max or Count**: that the figure is Sum's, which is why ExPivot offers Sum alone.
92. **`=ROUND(Price,2)` of a double at 2.675**, and `=-2^2`: 2.68 and 4 in a worksheet, and whether a calculated field answers the same.

## Comments
