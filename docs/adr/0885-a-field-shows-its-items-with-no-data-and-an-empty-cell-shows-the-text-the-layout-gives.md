# A field shows its Items with no data, and an empty cell shows the text the layout gives

*Asked for by the user, 2026-12-24: item 52 of the enhancement list, empty cells and Items with no data.*

A report lays out the Items its records carry. A month without a sale was not there, so the reader saw eleven columns and
had to count them to notice, and a running total stepped over the gap. Where two Items did not meet, the cell was blank,
which some houses write as `-`, `0` or `n/a`.

## 1. Items with no data are a setting of the Field Placement

**`showItemsWithNoData` on a row or column field lays out every Item it has under each of its parents**, Excel's *Show items
with no data*. An Item no record carries has empty cells.

**The Items a field has** are, together:

- those the data carries, wherever in the data they stand;
- those the field declares an order for (`itemOrder`): a list of channels is a list of channels, sold through or not;
- for a field in groups (ADR-0783), each group: every month of a unit, and each range, year or run of days from the group's
  start to its end, or from the first to the last present where the group names none;
- for a field that is a part of a date, quarter 1 to 4, month 1 to 12, and each year from the first to the last.

**What is hidden stays hidden.** Hidden Items, and Items a Label or Date Filter leaves out, are left out with or without
records. **A field with a Value Filter shows only Items with a value**, whatever the setting says: the filter ranks values,
and an Item without one has nothing to rank. The menu greys the command there.

**It is each parent's whole list.** Months under quarters show twelve under each quarter, July under Q1 included, as Excel
does. The grid does not know that July is in no Q1, and a rule that guessed would hide a row that is a data error.

**Show Values As reads the Items as laid out.** A running total carries over an empty month, and *Difference From* the
previous month is from the empty one, so it is empty.

*Deviations from Excel.* The groups for what lies outside the start and the end (`<0`, `>1/1/2026`) and `(blank)` are laid
out only when a record is in them: an empty `<0` tells a reader nothing. An outer Item with no data over a field that does
not show its own stands as one row or column with no toggle, where there is nothing to open.

## 2. The text of an empty cell is a setting of the layout

**`emptyCells` on the layout is Excel's *For empty cells show***: one line of text, shown in every value cell with no value.

- **It is text and never a value.** `0` typed there is the character: no total adds it, no sort and no filter reads it, and
  *Show Details* has nothing to show. A cell that holds a 0 the data gave and one that shows a `0` the layout gave would look
  alike, so the default is an empty cell, and the text is the reader's choice (spine rule 1).
- **It is what the reader sees, everywhere the report goes**: Find finds it, Copy writes it in both flavours, and a report
  written to `.xlsx` holds it as text.
- **A row that shows no figures stays empty**: a group's row whose subtotal is at the bottom has no value cells to say
  anything of.
- **A line break and a tab are refused**, since a copied range is lines of cells a tab apart.

*Left out: Excel's "For error values show".* It paints over `#DIV/0!` with a text that says nothing is wrong. The first rule
of this component is that a figure that cannot be given says so.

## 3. The engine asks for the Items, then fills the trees

**A Pivot Source needs nothing new.** The session asks it for the field's Items, as a Label Filter does (ADR-0641 section 3),
and adds the missing ones to the axis trees of the cube it holds. No cell is made: a node added has none, so every figure
under it reads as no value.

- **More than the leaves a report may hold on one axis is refused** in the words of that refusal, never cut. Three fields of
  a hundred Items each, all shown under each other, are a million rows.
- **Each Change Batch asks the Items again**, since a batch may bring one. A report that shows none of them pays nothing.
- **A cube made from a source's answer alone** holds only what the answer carries, and `pivotReport` of a layout that shows
  Items with no data is refused there, saying to ask a report source.

## 4. The layout's JSON is version 6 for either

A reader from before this ADR would leave rows out and say nothing, so it refuses the layout instead. A layout with neither
is written as it was.

## 5. Where the user sets it

- **Show Items with No Data** and **Hide Items with No Data** in the menu of a field in Rows or Columns.
- **Empty Cells…** at the end of the Layout menu: a panel with the text, in the menu's place. It is a Chrome part of its own,
  `emptyCells`, which the MudBlazor, Mantine and MUI Chromes draw with their own text field.

*Considered: a check box in Field Settings…, where Excel has it.* It would have been a third dialog deep for something a
reader looks for the moment a month is missing, and every Chrome's Field Settings would have had to change to show it.

## Consequences

- `draw_board`'s schema names both, so an AI can ask for the months without a sale.
- Definition of Done: PV-90, PV-91 and PV-92. Excel's own readings are 76 to 78 of
  `docs/specs/expivot/excel-behaviours.md`.
- A held judgement of a layout's filters is now told apart by the groups of the fields it asked for. It was used again when a
  field of the same name was grouped anew.
