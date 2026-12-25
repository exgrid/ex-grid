# A Sheet's Conditional Formats are document data, judged by the engine and painted over its Cell Formats

*Decided with the user on 2026-12-24, who chose all five items of the comparison with competitors (conditional
formatting, then data validation, then notes and comments are its third) and then, on a decision card, **every kind
of Excel's conditional formatting**, colour scales, data bars and icon sets included, over the rules that colour a
cell alone. This ADR is the rules that change a cell's look and colour scales. Data bars and icon sets, which need a
paint of their own in the grid's cell, are
[ADR-0772](./0772-a-data-bar-and-an-icon-set-are-conditional-formats-the-engine-places-and-the-grid-draws.md)'s, and
that paint is
[ADR-0771](./0771-a-consumer-declares-a-bar-and-an-icon-in-a-cells-appearance-and-the-grid-draws-them.md)'s.
Everything below that frame is this ADR's own, and each Question to Excel is asked as ADR-0208 rules.*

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

An operand and a `formula` are held as Formulas in invariant syntax (`=5`, `="late"`, `=$B$1`), as an Entry holds
one, so a constant and a Reference are one thing to the engine and to the file. A colour scale's point holds a number
where it stands at a number, a percent or a percentile, and a Formula only where it stands at a Formula, as Excel's
dialog asks for it.

### 2. The engine judges every rule, by the Formula Excel writes for it

Both engines answer for a cell the look its rules give it, held together by shared cases. A condition on the cell
alone is judged as **the Formula Excel itself writes in the file for that rule**, evaluated for the cell:
`cell` is `A1>5`, `text` is `NOT(ISERROR(SEARCH("late",A1)))` (`SEARCH` answers Japanese and other text beyond
ASCII since ADR-0047's note of the same day), `date` is `INT(A1)=TODAY()-1` and its like,
`blank` is `LEN(TRIM(A1))=0`. For a date Excel writes `FLOOR(A1,1)`, which the engine does not have (ADR-0047); `INT`
answers the same of a date, and the file is given Excel's own (section 6). The engine then has one definition of what "greater than" means, the one its
Formulas have: a blank cell reads as 0, so *less than 5* colours it, as it does in Excel, and text sorts above
every number.

- Relative References in a rule are written for the top-left corner of its ranges taken together, and follow each
  cell from there, wrapping at the Sheet's edge as Excel's do in a rule.
- A condition whose Formula is an Error Value, text, or waits for data does not hold, and neither does one the
  engine refuses to compute. Excel's support pages say of a rule's Formula that returns an error that the format "is
  not applied to those cells".
- `error` and `notError` ask what the cell shows: every Error Value is one, `#CIRC!` and the one of a Formula the engine
  refuses included. A cell that shows `#GETTING_DATA` is neither, because what it will show is not known yet.
- A rule's Formula may read other cells and other Sheets. It may not read a Linked Table or a Sheet Table by name, as Excel
  refuses structured references in a rule; a cell that reads the table can be read instead, or a Defined Name that stands
  for the table's column (ADR-0833).
- A rule's Formula calls the application's Custom Functions
  ([ADR-0843](0843-an-application-declares-functions-of-its-own-which-a-formula-calls-as-it-calls-excels.md)) as a cell's does. The rules are
  judged again when one is declared, taken away or named to `recalculateFunctions`, and at every change where it is
  volatile. A rule whose function throws or waits for its data holds on nothing, and the failure is told with the cell it
  was judged for.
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
state, the Cell Editor and a copy's formats are the recorded ones, as Excel's Home tab shows them; what a cell is painted
with is asked for by its own name, `getShownFormat` (`GetShownFormat`). A Number Format in a look is the one the cell's
text is written under, and a colour that format's own section names (`[Red]`) is the text's before the look's Font
colour, as it is before a Cell Format's (ADR-0071). A side a look sets wins over either cell's recorded line on that edge.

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
  Excel's does, so a pasted column is compared within itself; the cells of the paste that the rule covered already
  stay in it. A fill extends such a rule, since the filled cells continue the column.
- Delete, an entry, a paste from another program and a sort leave the rules where they are: a rule belongs to
  places, not to the Values that pass through them.

### 5. The Conditional Formatting item, the rule dialog and the Rules Manager

The Sheet Toolbar gains `conditionalFormat` (C#'s `ConditionalFormatItem`), which a Consumer places as it places
Sort and Filter; it is not in the default row. Its list is Excel's menu made flat: Highlight Cells Rules, Top/Bottom
Rules, Color Scales, New Rule, Clear Rules from Selected Cells, Clear Rules from Entire Sheet and Manage Rules. The
first three open lists of their own: a rule of the first two is then written in the dialog, and a colour scale chosen
is set at once over the Selection.

Before a cell is selected, which Excel never shows, Manage Rules and Clear Rules from Entire Sheet do their work, since they
are of the Sheet; a rule for the Selection is not made, and the notice asks for one.

A rule is written in one dialog: the ranges ("Applies to"), the kind of condition, its operator and operands, the look,
from Excel's six presets (Light Red Fill with Dark Red Text and the rest) or chosen part by part, with a preview, and
Stop If True. Operands are typed as into a cell, under the Sheet's culture; `=` begins a Formula, and one typed without it
where a Formula is asked for is given it. The Rules Manager lists every rule of the Sheet, where Excel first lists those
of the Selection, in their order, with each rule's look and ranges, and adds, edits, deletes and reorders them; its OK is
one step. Both are drawn by the Script Core inside the grid's popover, as the Sort dialog is (ADR-0732), under every Chrome.

A rule may hold a part the dialog has no control for, a Number Format or Borders set by a file or by code. Editing
the rule keeps it.

The rule the keys go to is scrolled whole into view (`wholeInView`, `packages/sheet`). *(2026-12-25: the focus alone did
this until Firefox was tested, whose own leaves a rule that shows a line of its text cut at the list's edge.)*

### 6. `.xlsx`

The file layer reads and writes `<conditionalFormatting>` with its `<cfRule>`s, those of the worksheet's extension list
included, and the workbook's differential formats (`<dxfs>`); ExSheet's mapping carries each kind above in the form Excel
writes it, the priorities 1 to n in the Sheet's order. A rule that reads another Sheet is written in the extension list,
where Excel writes it. A date is written with Excel's `FLOOR`. A colour is the RGB the file's theme gives it, as ADR-0330
section 8 says of every colour.

**Excel judges a rule about text by the Formula beside it, not by its `text`.** So such a rule opens as a `text` rule only
where that Formula is the one its text writes, compared as Formulas and not as characters; any other, as one whose text is
a Reference, opens as a `formula` rule with the Formula the file holds, which judges the same cells.

**No conditional format refuses a file.** A rule changes how a cell looks and no Value, so one ExSheet has no place for, or
cannot read, is left out and said in the Open Report as `conditionalFormatting`, its `detail` naming what:

| `detail` | Left behind |
|---|---|
| `dataBar`, `iconSet` | a rule of that kind that cannot be read (ADR-0772 section 6) |
| `stdDev` | an average rule by standard deviations |
| `formula` | a rule whose Formula ExSheet cannot read, or that reads another workbook, an Excel Table, a defined name that is not carried (ADR-0832; any defined name, until 2026-12-25) or a function ExSheet does not have |
| `rule` | any other rule it has no place for: an unknown type, a rank or a percent out of Excel's limits, a colour scale with a point of no colour |
| `look` | a part of a look: a pattern or gradient fill, a diagonal border, a double or accounting underline (a single one is carried), an Automatic Font colour, a Number Format the engine cannot read. The rule is carried without it |

A cell's Formula ExSheet cannot read refuses the file (ADR-0330 section 4) because the cell's Value would be another.
Saving is the other way round: a rule whose Formula a file cannot carry refuses the save, by name and with the rule's
corner, as a cell's does, because a file that quietly lost a rule would look finished.

## Questions to Excel (ADR-0208)

- `between` with the larger operand first.
- Whether a rule's relative References are written for the corner of its ranges taken together, or of the first range.
- What *top 10 percent* of fewer than ten numbers holds on, and whether a tie takes both.
- Whether Duplicate Values compares text that reads as a number as the number, reads `*` as a wildcard, and marks two
  equal Error Values.
- Whether a colour a look's Number Format names (`[Red]`) or the look's Font colour is the text's.
- Whether `SEARCH`, and so a text rule, tells `ü` from `Ü`, full width from half, Hiragana from Katakana, and a small
  kana from a large one (ADR-0047).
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
