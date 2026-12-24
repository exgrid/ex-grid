# A Sheet's Conditional Formats are document data, judged by the engine and painted over its Cell Formats

*Decided with the user on 2026-12-24, who chose all five items of the comparison with competitors (conditional
formatting, then data validation, then notes and comments are its third) and then, on a decision card, **every kind
of Excel's conditional formatting**, colour scales, data bars and icon sets included, over the rules that colour a
cell alone. It is built in two pull requests: this ADR is the first, the rules that change a cell's look and colour
scales; data bars and icon sets, which need a paint of their own in the grid's cell, follow in the second, with their
own record here or in an ADR of this branch's block. Everything below that frame is this ADR's own, and each Question
to Excel is asked as ADR-0208 rules.*

## Context

ADR-0071 gave a cell a Font, a Fill and Borders and listed conditional formatting as not in it. ADR-0330 drops it
on opening an `.xlsx` and says so in the Open Report, and a Workbook saved again loses it: a risk sheet that
shows a breached limit in red opens with every figure black. Excel holds a list of rules on a sheet, each over
ranges, each with a condition and the parts of a format it sets, and judges them again after each recalculation.

ExGrid already paints what a Consumer's `cellAppearance` answers for a cell, and paints a row again only when what
it shows changed (ADR-0071). ExSheet needs no new paint in the grid for a rule that sets a cell's look or a colour
scale: what is missing is the rules, their judging, and the screens that write them.

## Decision

### 1. A Conditional Format is a rule of the Sheet, in the Sheet Document and in `.xlsx`

A Sheet holds an ordered list of **Conditional Formats** (`CONTEXT.md`). Each is one rule: the ranges it applies to,
one condition, what it shows where the condition holds, and Excel's Stop If True. The order is Excel's precedence,
the first rule first. It is document data: recorded in the Sheet Document (the version reserved in
`docs/agents/numbering.md`), copied with its Sheet, and carried by `.xlsx` both ways.

What a rule shows is a **Conditional Look**: only the parts it sets, out of a Number Format, the Font's colour,
bold, italic, underline and strikethrough, a solid Fill, and the four sides of the cell. A part it does not set is
left as it was, which is what Excel's differential format is.

The conditions:

| Kind | Holds where |
|---|---|
| `cell` | the cell compared with one operand, or two: equal, not equal, greater, less, at least, at most, between, not between |
| `text` | the cell's text contains, does not contain, begins with or ends with a text |
| `date` | the cell's day is yesterday, today, tomorrow, in the last 7 days, or in last, this or next week or month |
| `blank`, `notBlank`, `error`, `notError` | as named |
| `duplicate`, `unique` | the cell's Value occurs more than once, or once, in the rule's ranges |
| `top` | the cell is among the top or bottom N, or N percent, of the numbers in the rule's ranges |
| `average` | the cell is above or below the average of the numbers in the rule's ranges, equal to it included or not |
| `formula` | a Formula answers TRUE, or a number other than 0 |
| `colourScale` | the cell is a number: its Fill is a colour between two or three points |

An operand, a colour scale's point and a `formula` are held as Formulas in invariant syntax (`=5`, `="late"`,
`=$B$1`), as an Entry holds one, so a constant and a Reference are one thing to the engine and to the file.

### 2. The engine judges every rule, by the Formula Excel writes for it

Both engines answer for a cell the look its rules give it, held together by shared cases. A condition on the cell
alone is judged as **the Formula Excel itself writes in the file for that rule**, evaluated for the cell:
`cell` is `A1>5`, `text` is `NOT(ISERROR(SEARCH("late",A1)))`, `date` is `FLOOR(A1,1)=TODAY()-1` and its like,
`blank` is `LEN(TRIM(A1))=0`. The engine then has one definition of what "greater than" means, the one its
Formulas have: a blank cell reads as 0, so *less than 5* colours it, as it does in Excel, and text sorts above
every number.

- Relative References in a rule are written for the top-left corner of its ranges taken together, and follow each
  cell from there, wrapping at the Sheet's edge as Excel's do in a rule.
- A condition whose Formula is an Error Value, text, or waits for data does not hold, and neither does one the
  engine refuses to compute. Excel says of an error that the format "is not applied to those cells".
- A rule's Formula may read other cells and other Sheets. It may not read a Linked Table by name, as Excel refuses
  structured references in a rule; a cell that reads the table can be read instead.
- `between` holds between its two operands whichever is the larger.
- A duplicate is judged as `COUNTIF` compares: text without regard to case, and text that reads as a number as
  that number. A blank cell is neither a duplicate nor unique.
- `top` holds for every cell tied with the last one in; N percent is the whole part of that share of the numbers,
  and at least one. N is 1 to 1000, or 1 to 100 percent, Excel's limits.
- `top`, `average` and a colour scale read the numbers in the rule's ranges and pass over everything else, Error
  Values included.
- A colour scale's point is the lowest number, the highest, a number, a percent of the way between them, a
  percentile as `PERCENTILE.INC` answers it, or a Formula. A number between two points takes the colour that far
  between theirs, each of red, green and blue on its own and rounded; one beyond the last takes the last's.

Where several rules hold on a cell, each part of the look comes from the first rule that sets it, and a rule with
Stop If True ends the list for the cells it holds on. A colour scale sets the Fill and stops nothing.

### 3. What a cell shows is its Cell Format under its look; what it records does not change

The look is painted over the Cell Format and never written into it: `getCellFormat`, Format Cells, the toolbar's
state and a copy's formats are the recorded ones, as Excel's Home tab shows them. A Number Format in a look is the
one the cell's text is written under. A side a look sets wins over either cell's recorded line on that edge.

Rules are judged when a cell is asked for, and kept until the next recalculation, so a rule over whole columns costs
the cells on screen. The numbers a rule reads from its ranges are gathered once per recalculation. A change to one
cell can move the look of any other cell a rule covers, so a change on a Workbook whose Sheet shown has a rule that
reads beyond the cell's own row says it may have reformatted rows it does not name (`reformatsUnnamedRows`, ADR-0071);
the component reads the rows on screen again and the grid paints only those whose look moved.

### 4. A change to the rules is a step; an edit carries them as Excel does

- Setting the list, adding a rule (first in the list, as Excel's New Rule) and clearing the rules of a range or of
  the Sheet are Sheet Edits, one step each on the undo stack. A Protected Sheet refuses them as it refuses a Cell
  Format (ADR-0650).
- **Rows and columns inserted or deleted** move, grow and shrink the ranges and rewrite the Formulas as they do a
  cell's; inserted rows take the rules of the row before them, as they take its Cell Format (ADR-0046). A rule left
  with no cell goes. Undo puts the list back exactly.
- **A Sheet renamed, deleted or copied**, or changed by an insertion on another, rewrites the rules' Formulas as it
  rewrites the cells' (ADR-0331).
- **A paste inside ExSheet, and a fill,** replace the rules of the cells they write with those of the cells they
  come from. A rule judged on each cell alone is extended over the new cells, where Excel writes a second rule that
  says the same: the cells show the same either way, and the list does not fill with fragments. A rule that reads
  its whole range (duplicates, top, average, a colour scale) becomes a rule of its own over the cells pasted, as
  Excel's does, so a pasted column is compared within itself; a fill extends it, since the filled cells continue the
  column.
- Delete, an entry, a paste from another program and a sort leave the rules where they are: a rule belongs to
  places, not to the Values that pass through them.

### 5. The Conditional Formatting item, the rule dialog and the Rules Manager

The Sheet Toolbar gains `conditionalFormat` (C#'s `ConditionalFormatItem`), which a Consumer places as it places
Sort and Filter; it is not in the default row. Its list is Excel's menu made flat: Highlight Cells Rules, Top/Bottom
Rules, Color Scales, New Rule, Clear Rules from Selected Cells, Clear Rules from Entire Sheet and Manage Rules.

A rule is written in one dialog: the ranges, the kind of condition, its operator and operands, and the look, from
Excel's six presets (Light Red Fill with Dark Red Text and the rest) or chosen part by part, with a preview. Operands
are typed as into a cell, under the Sheet's culture; `=` begins a Formula. The Rules Manager lists the Sheet's rules
in their order, with each rule's look and ranges, and adds, edits, deletes and reorders them; its OK is one step.
Both are drawn by the Script Core inside the grid's popover, as the Sort dialog is (ADR-0732), under every Chrome.

A rule may hold a part the dialog has no control for, a Number Format or Borders set by a file or by code. Editing
the rule keeps it.

### 6. `.xlsx`

The file layer reads and writes `<conditionalFormatting>` with its `<cfRule>`s and the workbook's differential
formats (`<dxfs>`), and ExSheet's mapping carries each kind above in the form Excel writes it. What is left behind is
said in the Open Report as `conditionalFormatting`, its `detail` naming what: a rule type ExSheet does not have
(`dataBar`, `iconSet`), an average rule by standard deviations (`stdDev`), the rules Excel keeps in the file's
extension list (`extension`: data bars' newer settings, and rules that read another sheet), a rule whose Formula
ExSheet cannot read (`formula`), and a part of a look it has no place for (`look`).

A `text` rule whose operand is a Reference opens as a `formula` rule with the Formula the file holds, which judges the
same cells. A rule that reads another Sheet is written in the file's extension list, where Excel writes it.

## Questions to Excel (ADR-0208)

- `between` with the larger operand first.
- Whether a rule's relative References are written for the corner of its ranges taken together, or of the first range.
- What *top 10 percent* of fewer than ten numbers holds on, and whether a tie takes both.
- Whether Duplicate Values compares text that reads as a number as the number, reads `*` as a wildcard, and marks two
  equal Error Values.
- A colour scale over numbers all equal, and one whose middle point lies outside the other two.
- Whether an average rule by standard deviations uses the population's or the sample's.
- The rules left after a paste and after a fill, and the place of a pasted rule in the list.

## Rejected

- **Judging in the component**: the C# engine answers what a cell shows without a browser, and two judges drift.
- **A look written into the cells**: the recorded format would be lost, and undo would have to find it.
- **A Consumer's callback per cell in place of rules**: ExGrid has it (`cellAppearance`); a Sheet's rules must survive
  the document and the file.
- **Excel's fragments after a paste**: the list Excel users complain of, for cells that show the same.
- **An average rule by standard deviations, carried on a guess**: which deviation Excel uses is not documented, and the
  two disagree on a small range. The Open Report says the rule was left behind.

## Consequences

- The Sheet Document moves to its next version; `.xlsx` gains conditional formatting both ways, and the Open Report's
  `conditionalFormatting` gains details.
- ADR-0071's "Not in it" and ADR-0330 section 4's "Not carried" lose the rules above.
- A Sheet with a rule that reads its range paints the rows on screen again after each change that moves it. A Sheet
  without rules does nothing new.
