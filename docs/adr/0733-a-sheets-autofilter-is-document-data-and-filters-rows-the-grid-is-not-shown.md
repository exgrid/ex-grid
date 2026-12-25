# A Sheet's AutoFilter is document data, and filters out rows the grid is not shown

*Decided with the user on 2026-12-22, in the project thread "Finish ExSheet's remaining Later rows", the
fourth of the rows the user chose to build (ADR-0046's "AutoFilter (hiding rows)"). The user chose, on a
decision card, **as Excel, a button in each cell of the table's header row, filtering by a value list and
by Text and Number Filters, recorded in the Sheet Document and `.xlsx`**, over a button on the Column
Headings (A, B, C) reusing ExGrid's column menu, and over Excel's place with the value list alone first.
Everything below the frame the choice sets is this ADR's own, and each Question to Excel below is asked
when the feature is built (ADR-0208).*

## Context

ADR-0046 rules that ExGrid's own filter is not used on a Sheet: it narrows a view of rows a Consumer owns,
while a Sheet's rows are places, and "AutoFilter hides rows". ADR-0731 gave a Sheet hidden rows and a
mapping from the grid's rows to the Sheet's that leaves them out, and said AutoFilter "hides rows through
the same mapping, with its own copy and fill rules". ExGrid's filter panel (ADR-0009) already has Excel's
shape: a value list, and one or two conditions joined by And or Or, applied on OK; it hands back a
`FilterSpec` and decides nothing itself.

## Decision

### 1. One AutoFilter per Sheet, recorded in the Sheet Document and `.xlsx`

A Sheet holds at most one AutoFilter, as Excel's does: a range whose first row is its header, and a
criterion per column. It is **state of the Sheet**, recorded in its Sheet Document (the next free version
of `docs/agents/numbering.md`) and carried by `.xlsx` both ways as `<autoFilter ref>` with its
`<filterColumn>`s (`<filters>` for a value list, `<customFilters>` for conditions). A criterion `.xlsx`
holds that ExSheet does not (by colour, top 10, dynamic dates, icons) opens as no criterion, and the Open
Report says `autoFilterCriterion`; the range itself still opens.

The rows a criterion leaves out are **filtered**, a set of their own beside ADR-0731's hidden rows: a row
can be both, and Unhide does not show a filtered row. The grid is shown the rows neither hidden nor
filtered, through ADR-0731's one mapping, so the Row Headings keep the Sheet's numbers.

*Note, 2026-12-22, settled while building the `.xlsx` mapping:* a file does not say which hidden rows an
AutoFilter hid, and Excel cannot tell them from rows hidden by hand either. So on open, where the
AutoFilter opens with at least one criterion, the rows the file hides between its header and its last row
are read as **filtered**, and those outside it as hidden; where it opens with none (no criterion, or only
ones ExSheet has not), every hidden row stays hidden. On save, the rows written hidden are the hidden and the
filtered together, as Excel writes them. Excel's `_xlnm._FilterDatabase` name, hidden and local to the
sheet, is written by the file layer beside the `<autoFilter>` and ignored on open. Text Filters are written
in the form Excel writes them (`begins with x` is `equal x*`, `does not contain x` is `notEqual *x*`), a
number operand in the file's invariant form, and read back the same way. A sort state, a column's hidden
button and an AutoFilter over its header alone are said in the Open Report as `autoFilter` with a detail.

### 2. Criteria, judged by the engine

Per column, either:

- **a value list**, Excel's checkboxes: the column's distinct values as the cells show them, (Blanks) last,
  a row kept when its cell's shown text is checked; or
- **Text Filters or Number Filters**, Excel's Custom AutoFilter: one or two conditions joined by And or Or,
  in the operators ExGrid's `FilterSpec` names (equals, does not equal, greater and less than, begins
  with, ends with, contains, does not contain), with `*` and `?` as Excel's wildcards in a text operand.

The engine judges them, in TypeScript and C#, held together by shared cases, over the cells' values; the
filter panel only draws the choices. Criteria on several columns combine with And.

### 3. When rows are filtered

Rows are filtered when a criterion is set (OK), cleared, or the user chooses **Reapply** (Excel's Ctrl+Alt+L, which ExSheet does not declare: see the note of
2026-12-22 under section 4).
An edit does **not** filter again: a row whose value stops matching stays shown until Reapply, as in Excel.
Setting a criterion is **no undo step**, as ADR-0731 decided for hiding; the stack is left as it was.

### 4. Where the user filters

- **Filter** on the toolbar (a `filter` Toolbar Item; C#'s `FilterItem`) and **Ctrl+Shift+L** turn the
  AutoFilter on over the current region round the Focus, or over the Selection's range when it is more than
  one cell, and off again, clearing every criterion.
- **A drop-down button in each header cell**, at its right edge, as Excel draws it, which ExGrid gains as a
  seam of its own (ADR-0734: the grid draws a Consumer's Cell Button and notifies its press; it decides
  nothing). A press, or **Alt+Down** on a header cell, opens the column's popover: Sort A to Z and Sort Z to
  A (ADR-0732, over the AutoFilter's range), Clear Filter From, then ExGrid's filter panel. A button whose
  column filters shows Excel's funnel.
- **Code**: the handle's `setAutoFilter(range)`, `filterColumn(column, criterion)`, `clearAutoFilter()`
  and `reapplyAutoFilter()`, and the Blazor component's `…Async`, on the Sheet named or the one Sheet.

*Note, 2026-12-22, settled while building the screen:* **Ctrl+Alt+L is not declared.** Ctrl+Alt is AltGr,
which types a character on many layouts (Polish `ł` is AltGr+L) and opens the Cell Editor (ADR-0010); the
grid refuses a declared key it answers itself. Reapply is on the Filter item instead, which is therefore a
split control, as Excel's Home tab's Sort & Filter holds the same three: its face turns the AutoFilter on
or off (Ctrl+Shift+L), and its list holds **Filter**, **Clear** (every criterion taken away, the AutoFilter
staying) and **Reapply**. The popover's filter is **ExSheet's own panel drawn in the grid's filter panel's
markup and classes** (ADR-0009), not the grid's panel itself: that panel answers a `FilterSpec` over a Grid
Source's typed values, where a Sheet's criterion is a list of shown texts and operands in the Sheet's
culture. It looks as the grid's does under each Chrome's tokens. Number Filters name the sort commands
Smallest to Largest and Largest to Smallest, as Excel's do; Text Filters and Number Filters both offer every
operator, as Excel's Custom AutoFilter does.

### 5. What crosses filtered rows, as Excel

- **Copy** copies the shown rows only (unlike a row hidden by hand, ADR-0731).
- **Delete** clears, and **Fill** writes, the shown cells only.

  *Note, 2026-12-22:* **Fill is refused** where its target spans rows the AutoFilter leaves out, the drag of
  the Fill Handle and Ctrl+D or Ctrl+R alike, and the notice says why. Excel fills the shown cells only, but
  how it continues a series over the rows it skips is one of the questions below, and a series continued
  wrong looks right (the spine's first rule). Ctrl+Enter writes the shown cells only, as Delete clears them.
  **Copy** over rows left out copies the shown rows cell by cell, the rows hidden by hand inside it going
  with them, as Excel's copy of a filtered range does; such a copy carries no Entries for a paste back.

  *Note, 2026-12-24:* **Ctrl+D and Ctrl+R are no longer refused**: they copy and never continue a series, so
  the question above is not theirs, and they write the shown rows as a paste does. The drag of the Fill Handle is still
  refused, and so is Ctrl+R over whole columns, whose format would reach the rows left out.
- **Paste** over a range that spans filtered rows writes the shown rows only. The block's rows are laid onto the shown
  rows one after another: over a Selection they repeat to fill it, and must do so whole, the rows shown counted
  (ADR-0014); onto one cell they run over as many shown rows from it as the block has. A Formula's relative References
  shift to the row it lands on. Nothing is written into a row left out, the paste is one step, and the Selection covers
  what was pasted. On a Protected Sheet it is judged on the cells it writes (ADR-0650). The Conditional Formats, Data
  Validations and Annotations of the cells copied go where those cells land (ADR-0770, ADR-0773, ADR-0776), as the rules
  of a row filled down go to the rows it is filled into, and a row left out keeps its own.

  *Decided with the user on 2026-12-24, before 0.7.0 was released. The first build refused such a paste, for this
  reason: "Excel pastes into the filtered rows too, which looks like it pasted into the shown ones". The user asked for
  it to work in 0.7.0, a paste into a filtered table being too basic to be without, and the reason was only partly
  right. Microsoft's documentation does not say what Excel does, and an answer by its staff says that there is no official
  explanation ([Q&A](https://learn.microsoft.com/en-us/answers/questions/875213/after-i-filtered-in-excel-and-paste-a-value-into-e)).
  Users report that one copied cell reaches the shown rows only, and that a block of several, or Paste Values, can also
  write the rows left out
  ([Microsoft's community](https://techcommunity.microsoft.com/discussions/excelgeneral/how-to-not-overwrite-cells-in-filtered-table-using-copy-and-paste-values/3658532)).
  Writing the shown rows alone is what the first case does; for a block it is a difference from Excel as reported, taken
  because a value written where nobody can see it is the quiet error the spine's first rule refuses. It is said on the
  Docs Site.*

  **One rule for every write over filtered rows** (2026-12-24): a paste, Ctrl+D, Ctrl+R, Ctrl+Enter and Delete whose
  range spans filtered rows reach the rows the grid shows, so a row hidden by hand inside that range is passed over too,
  as Copy passes over it; a block copied there and pasted back lands on the rows it came from. The first build passed
  over the filtered rows alone. Where the range spans no filtered row, rows hidden by hand are written as ADR-0731 says.
  Columns hidden by hand are written, and copied, in either case: the first build's copy over filtered rows left them
  out, so its paste put a value in the wrong column.
- **Insert and delete rows** inside the range keep the AutoFilter's range in step, as Excel's.
- **Sort** inside the range sorts the shown rows, the filtered ones keeping their places (ADR-0732).
- **SUBTOTAL**, every function number, and **AGGREGATE**'s options that skip hidden rows pass over
  filtered rows, as Excel's do.
- The notice says Excel's status, "{shown} of {all} records found", while a criterion filters.

### 6. Protection

A Protected Sheet refuses turning AutoFilter on or off and setting a criterion, as Excel's default does
(ADR-0650 has no allowances).

## Questions to Excel (ADR-0208)

- Whether setting or clearing a criterion is a step Excel's undo takes back.
- Whether the value list matches the shown text or the value, for a number shown under two formats.
- Which of Delete, Fill and a Flash Fill write filtered rows in the version Excel runs today.
- Which rows a paste writes over a filtered range: one copied cell, a block of the same height as the rows shown, and
  Paste Values of each, over a Selection and onto one cell.
- How Excel's Fill Handle continues a series over the rows a filter leaves out, and whether a copy of a filtered
  range skips rows hidden by hand inside it.

## Rejected

- **A button on the Column Headings**, reusing ExGrid's column menu: not where Excel's user looks, and one
  table per Sheet's columns would carry a filter for cells outside it.
- **Rows filtered on every edit**: Excel does not, and a row vanishing as its value is typed is the surprise
  Excel's Reapply avoids.

## Consequences

- ExGrid gains the Cell Button (ADR-0734), a seam any Consumer can use, beside ExSheet's AutoFilter.
- The Sheet Document moves to its next version; `.xlsx` gains `<autoFilter>` both ways.
- ADR-0046's row "AutoFilter (hiding rows)" becomes built.
