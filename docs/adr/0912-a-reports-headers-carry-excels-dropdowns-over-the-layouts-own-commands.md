# A report's headers carry Excel's dropdowns, over the layout's own commands

*Asked for by the user, 2026-12-24, with the rest of ADR-0059's Later rows.*

Excel sorts and filters a PivotTable from its own headers: "Row Labels ▾" and "Column Labels ▾". ExPivot had the same commands on
each entry's menu in the Field List and in the Context Menu, and nothing in the report that says they exist. With the Field List
hidden, a reader had no visible way to filter at all. ADR-0059 left the dropdown to an ADR on ExGrid's header, which is now ADR-0911.

## Which headers carry one

| Report Form | On a label column's header | On the caption over the label columns |
| --- | --- | --- |
| Compact | one, "Row Labels ▾", for every row field | "Column Labels ▾", for every column field |
| Outline, Tabular | one a row field, under its own caption | the column fields' captions, for every column field |

- **The caption over the label columns is new.** The report had an empty corner there. It is as tall as the tiers the column Items
  stand in, and **a report with one column field gains a tier**: its Items were the leaf headers, beside "Row Labels", and there was
  nowhere for "Column Labels" to stand. Excel's report has that row too, and the Items stay level with "Row Labels", as there: a
  blank spacer stands over them.
- **Excel writes "Column Labels" over the first value column; here it stands over the label columns.** Those are pinned, so the
  dropdown is in sight wherever the report is scrolled, and the Items keep their own tiers. A report with no label column has it over
  its first value column.
- Σ Values has no Items to sort or filter, and its label column no dropdown.
- The button shows the **funnel** while a field it stands for carries a filter, and an **arrow** for an order the user gave: descending,
  or by a Value Field. Ascending by its Items is what every field starts in, and draws none.

**On unless `showHeaderDropdowns` (`ShowHeaderDropdowns`) turns it off**, which is Excel's "Display field captions and filter drop
downs"; the caption's tier goes with them. It is an option of the component: how a report is shown, not what it says, so no layout
carries it.

## What a dropdown opens

**The sort and filter commands of the field's own menu, and no other**: Sort A to Z and Z to A, Clear Filter, Label, Date and Value
Filters, Top 10 and Filter…. The commands are the same functions the Field List's menu runs, so the two cannot come to differ. Moving,
grouping and settings stay in the Field List and the Context Menu, as in Excel.

**A dropdown for several fields begins with "Select field"**, the fields as a choice, the outermost chosen. Choosing another draws the
commands anew in the same menu, under that field's caption, and the menu stays open, as Excel's does. *Rejected: a row of buttons in Compact, one a field.* It is one
column with one header.

The menu and its panels stand at the header's foot, over the report, from the box the press hands over (ADR-0911). They are drawn by
the same Chrome slots as before (ADR-0390): a Chrome changes nothing to draw them. Escape, Cancel and a finished command give the
keyboard to the report's grid; a press elsewhere closes them.

## Which layout it acts on

**The report's**, as a report filter's button does, and not the pane's: the user pressed a header of the report. While Defer Layout
Update holds a pending layout, the field's order and filters are carried into it too, so Update does not take them back; nothing else
of the pending layout moves. Where the pending layout has no such field on an axis, or has other Value Fields while the change reads
one, it stays as it is: a place among the Value Fields would name another. The menu closes when the report leaves the layout it was
opened on (spine rule 6), and a field already moved off the axis is not offered.

## The keyboard

Alt+↓ on a label cell opens its header's dropdown, as it does in Excel. **The column fields' has no key**: ADR-0911 gives a Header Group
none. Its commands are reached from the Field List and the Context Menu, as before.
