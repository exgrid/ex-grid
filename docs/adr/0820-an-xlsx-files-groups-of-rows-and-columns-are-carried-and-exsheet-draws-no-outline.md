# An `.xlsx` file's groups of rows and columns are carried, and ExSheet draws no outline

*Decided on 2026-12-24, in the project thread "Release 0.7.0". A comparison of ExSheet with its competitors
found the same day that a file's groups (Excel's Data tab, Group) were lost on opening and saving, and that the
Open Report did not say so, against ADR-0330 section 4. Told of it, the user asked for the loss to be fixed before
0.7.0, "I want to ship the product in a proper state" (the exchange is in Japanese), rather than listed as a Known
limitation. What follows inside that frame (groups carried, no outline drawn, the rule for an inserted row) is this
thread's, said in the pull request for the user to see.*

## Context

Excel groups rows and columns up to seven deep, and draws the groups as an **outline** in a margin beside the
headings: a line along each group and a `[-]` or `[+]` on its summary. A budget with its months folded under
each quarter, or a trade list folded under each desk, is written this way, by hand or by Excel's Subtotal.

A file says it in four places (ECMA-376 Part 1): `outlineLevel` on each `<row>` and `<col>` (sections 18.3.1.73 and
18.3.1.13); `collapsed` on the row or column that summarises a folded group; `<sheetPr><outlinePr>`, on which side
of a group its summary stands (section 18.3.1.61); and, on `<sheetFormatPr>`, the deepest level of each axis. The rows a
folded group hides are marked `hidden` as any other is.

ExSheet read the hiding alone (ADR-0731). A file with a folded group therefore opened with its rows hidden,
which is right, and was saved with them hidden and no `[+]` to open them by, which is not: whoever opened it next
in Excel saw rows missing and nothing that said they were folded. Nothing told the user, or the application.

## Decision

### 1. The groups are document data

A Sheet holds the groups of its rows and those of its columns: for each run of positions, its **Outline Level**, 1 to 7,
and whether it marks the group beside it as collapsed; and for each axis, on which side of a group its summary stands
(`OutlineLevels` in both engines, `rowOutline` and `columnOutline` on a Sheet and its document). They are recorded in
its Sheet Document (the next free version of `docs/agents/numbering.md`), only where something is grouped or a summary
stands on Excel's other side:

```json
"outline": { "rows": { "levels": [{ "at": "2:3", "level": 2 }, { "at": "4:4", "level": 1, "collapsed": true }], "summaryAbove": true } }
```

An application that saves the document and writes the `.xlsx` later therefore loses nothing between. A document of an
earlier version groups nothing.

### 2. `.xlsx` carries them both ways

Each of the four places above is read and written. A grouped row is written whether or not it holds a cell. A level past
7 is not a file Excel writes, and the file is refused as malformed, naming the row or the columns.

**A mark that a group is collapsed is written only while that group is hidden.** ExSheet's Unhide shows the rows of a
folded group (ADR-0731) and knows nothing of groups. The mark left on their summary would have Excel offer to open a
group that already stands open, so it is dropped at writing, and the rows keep their level.

A `<sheetView showOutlineSymbols="0">`, which hides Excel's margin, is a view setting like hidden gridlines: it is not
carried, and the Open Report says `view`.

### 3. A structural edit moves the groups with their rows

- A position after an insertion or a deletion moves with its row or column, and one deleted takes its level with it.
- **An inserted row is in every group that has a row on both sides of it**: the lesser of the two levels beside it.
  Inserted at a group's edge it is outside the group, and inserted inside a folded group it is in it, shown.
- Undoing puts back the groups the edit found, as it does the rest (ADR-0047).

### 4. ExSheet draws no outline

No margin, no `[+]`, no command that groups, ungroups, folds or opens. The rows a folded group hid are shown with
Unhide, as any hidden row is. The Docs Site says so where it says what a file carries. An outline the user works
with is a feature of its own, for an ADR of its own; what is recorded here is what it would draw.

## Questions to Excel (ADR-0208)

- Which level Excel gives a row inserted between two rows of a group, and one inserted at a group's first row. ADR-0820
  section 3's rule is ExSheet's own until it is asked.

## Rejected

- **Reporting the loss alone.** The Open Report would have said it, which is what ADR-0330 asks at the least, and every
  file folded by quarter would still have come back with rows hidden and nothing to open them by. The user asked for the
  loss to be fixed.
- **Carrying the levels from the opened file to the saved one beside the document.** An application that keeps the
  Sheet Document and writes the file another day would lose them again, and an inserted row would shift every group by
  one row, quietly.
- **Keeping the collapsed mark as read.** It says a thing of the rows beside it that Unhide has made untrue.

## Consequences

- The Sheet Document gains its next version: 0.6.0 and earlier refuse a document this version writes, as each version
  before did, and 0.7.0 has not shipped with an earlier one of its own.
- `ExGrid.Data.Xlsx` reads and writes levels for whoever uses the file layer directly (`rowOutlineRuns`, a column range's
  `outlineLevel` and `collapsed`, `outline` in `addSheet`'s options).
- ADR-0330 section 4 gains the note that groups are carried.
