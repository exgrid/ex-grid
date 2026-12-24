# An AI reads a sheet's cells, and is told what looks wrong in them

*Decided 2026-12-24, inside the work the user asked for that day: that an AI makes and changes sheets as well as charts, here so that it can
say why a cell holds what it holds, and find mistakes in Formulas.*

## Context

`draw_board`'s answer gives what each Formula of a sheet comes to ([ADR-0800](0800-an-ai-makes-a-sheet-as-a-view-of-a-board.md)), and which answer an error.
Three questions a person asks of a sheet are not answered by it. "Why is this -620,121?" needs the Formula, the cells it
reads and theirs, some of them typed by the user since. "Is anything wrong here?" needs the mistakes that give no
error: a total that stops a row short, a figure typed over a Formula. And an error is told at every cell it reaches, not
where it began. A model asked any of these works it out from the call it wrote, which is not what the sheet holds any more, or guesses.

## Decisions

### A tool reads cells: `read_sheet`

- **`read_sheet` takes the cells to read**, written as `draw_board`'s `reset` writes them ([ADR-0804](0804-an-ai-changes-a-sheet-in-place-and-what-the-user-typed-stays.md)):
  `{"cells": "plan!D3"}`, `"plan!A1:E8"`, `"plan!Costs!D3"` where the view holds several Sheets, or `"plan"` for all of it.
- **It answers from the sheet the user is looking at**: the Board bound, with what the user changed in it and what links
  narrow. The host passes the bound Board; nothing is held between calls.
- **One cell is answered with where it comes from**: its Formula, then each cell and input that Formula reads, then what those
  read, the nearest first. A range of up to twelve cells is told cell by cell, a longer one by how many numbers and texts it holds, and an input's column
  by its rows. **A range is answered cell by cell.** Each cell is told by what it holds, as a Board writes it, what it shows where that differs, and,
  where the user set it, what the Board had written there.
- **It is a second tool, and reads only.** The user chose one tool, `draw_board`, for all that is drawn, so that a model does not choose between
  products. Reading is not drawing, as `describe_data` is not (ADR-0720): a host whose Boards hold no sheet leaves it out. Putting it into `draw_board` would have
  a model send a Board to ask a question. Telling every Formula in each `draw_board` answer would cost every call what one question needs.

### What looks wrong is worked out, not left to the model

- **The checks are Excel's own Error Checking, where it finds what a reader would call a mistake**, computed from the Workbook the
  same way each time:
  - *A cell unlike its neighbours*: the cells on both sides of it, above and below or left and right, hold one Formula filled along, and it holds another,
    or a number typed over it. Excel's "Formulas inconsistent with other formulas in the region", and beyond Excel the typed number, which is the more common mistake.
    A cell with another number format than its neighbours' is let be, since it holds another kind of figure (a ratio in a row of totals), and so is a Formula that reads one of
    the two, since that is a subtotal.
  - *A range that stops short*: a Formula reads a range of its own column or row, and numbers stand between the range and the Formula.
    Excel's "Formulas which omit cells in a region". A cell there that itself reads the range, such as a total above an average, is not left out.
  - *An empty cell read by itself*: Excel's "Formulas referring to empty cells", which Excel leaves off and is on here, because a model that miscounts a row
    makes just this mistake and no figure shows it. A Formula that asks whether a cell is empty (`IF`, `ISBLANK`, `COUNTA` and their like) is let be.
  - *A number the user set as text*: Excel's "Numbers formatted as text". One the Board wrote is meant, since the Board had to say `{"text": …}` for it (ADR-0800).
- **They are said as worth checking, never as wrong, and refuse nothing.** Each has honest exceptions, and a form with cells left for the user to fill in is one.
- **`draw_board`'s answer ends a sheet with them**, so that a model corrects its own sheet before it describes it, and `read_sheet`'s with those of the cells it told.
- **An error is told with where it began**: `E5 #DIV/0! from E2`, the first cell, in reading order, whose Formula reads no error.

### What it does not do

- **Nothing is drawn on the sheet.** Excel's green corner and its menu are ExSheet's to have, for every sheet and not for an AI's alone.
- **The model puts it into words.** The answer says what each Formula reads, not what the business means by it.

## Consequences

- `@ex-grid/board` has `readSheetTool` and `answerReadSheet(json, bound)`; `ExBoard` has `BoardSpec.ReadSheetTool` and `BoardSpec.ReadSheet(json, bound)`, held to the
  same words by `tests/cases/board/sheet-reading.json`.
- A `draw_board` answer about a sheet grows by what is worth checking, at most forty cells, and is as long as before where nothing is.
