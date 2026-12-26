# An AI makes a sheet as a view of a Board

*Decided 2026-12-24, inside the work the user asked for that day: that an AI makes sheets and grids as well as charts.
The user had chosen `draw_board` as the one tool an AI draws with, with no tool per product
([ADR-0720](0720-an-ai-hands-a-board-its-data-by-value-or-by-name.md)'s note of 2026-12-22), that a change is the Board sent again whole
([ADR-0722](0722-an-ai-redraws-a-board-whole-and-keeps-what-the-user-changed-unless-it-changed-it-too.md)), and that an AI
writes no code. [ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md) left the sheet out of a
Board, "to be decided on its own", and ADR-0723 left it open again. This decides the first half: the AI makes a sheet.
Changing one a step at a time is not decided here.*

## Context

An AI answers with a grid, a pivot or a chart today. Each shows data; none can be worked in. What a person asks of a
spreadsheet, a budget beside the actuals, a what-if whose rate they can type over, a small model whose figures follow
from one another, has no answer, though ExSheet holds all of it: Excel's Formulas, a Linked Table that reads the
application's data by name ([ADR-0049](0049-linked-tables-are-the-consumers-data-read-by-key.md)), formats and an undo stack.

What an AI adds is where a Formula goes and what it says. It must not add the figures: a total an AI has worked out is
a constant nobody can check, and a table it copies into cells costs tokens by the row and can lose one.

## Decisions

### A sheet is a kind of view

- **A view is one of grid, pivot, chart, figure ([ADR-0760](0760-a-board-shows-one-figure-large-with-what-it-is-compared-with.md)) and sheet** *(rewrites ADR-0340's Consequence that the sheet is not a view of a
  Board)*. It stands in the layout, takes a title and is reached by links, as the others are. ADR-0340's reason was that
  what an AI does to a sheet is an edit through its undo stack; making a sheet is not an edit, and a Board makes one.
- **A sheet reads Board Inputs by name, as Linked Tables.** Its `data` lists the inputs it reads, and each is a Linked
  Table of the input's name, with the columns the input declares: `=SUMIFS(trades[pnl],trades[desk],$A4)`. The rows
  never pass through the model, whatever their number, and a link that narrows the sheet narrows those rows, so its
  Formulas answer for what is selected.
- **The view's spec is what the AI writes, not a Sheet Document**:

  ```json
  {"id": "plan", "title": "Budget", "sheet": {
    "data": ["trades"],
    "sheets": [{
      "name": "Plan",
      "cells": {
        "A1": "P&L against budget",
        "A3": [["Desk", "P&L", "Budget", "Variance"], ["Rates", null, 1200000], ["FX", null, 300000]],
        "B4:B5": "=SUMIFS(trades[pnl],trades[desk],$A4)",
        "D4:D5": "=B4-C4"
      },
      "formats": [
        {"range": "A3:D3", "bold": true, "fill": "#EEF2F7"},
        {"range": "B4:D5", "number": "#,##0;[Red]-#,##0"}
      ],
      "widths": {"A": 18},
      "frozen": {"rows": 3}
    }]
  }}
  ```

  A Sheet Document is one object per cell with its version, written for a machine to read back; an AI writing it would
  spend three times the tokens and could not fill a Formula down.
- **`cells` writes by address.** A key is a cell or a range. A value for a range is written into every cell of it, and a
  Formula's relative References move from the range's first cell as Excel's Ctrl+Enter moves them, so a column of a
  hundred Formulas is one line. An array of rows is a block from its key's cell to the right and down, `null` leaving a
  cell empty; a block at a range must be the range's shape.
- **What a cell holds is said by JSON's type, never guessed from the text.** A number and a boolean are themselves; text
  beginning with `=` is a Formula in Excel's English spelling; an ISO date, `2026-12-24` or `2026-12-24T09:30`, is a
  date, shown as one; `{"text": "…"}` is text whatever it looks like; every other string is text. **Text that reads as a
  number is refused** (`"1,250"`, `"12%"`): a total would pass over it and look right (spine rule 1), and which of the
  two was meant is a word for the AI to say, `1250` or `{"text": "1,250"}`.
- **`formats` is applied in the order written**, a later one over an earlier, each setting what it names and leaving the
  rest: `number` (an Excel format code), `align`, `bold`, `italic`, `underline`, `strikethrough`, `colour`, `fill` and
  `borders`. A colour is `#RRGGBB`. `frozen` holds rows and columns as Freeze Panes does (ADR-0730), and `widths` a
  width in Excel's characters by column.
- **A column given no width is drawn as wide as what it shows.** An AI cannot see that `1,250,340.50` does not fit, and a
  first look at `####`, or at a label cut at its column's edge (ADR-0046), tells the user nothing. No column is made
  narrower than it stands, nor wider than 60 characters. A sheet's title is its view's: one in `A1` widens the first
  column, and the tool's definition says so. The width is ExSheet's automatic one, so it is not the user's, and a
  width the user sets stands. *(2026-12-25)* What the user made of the sheet since is judged as it is drawn: a number
  by its cell's own font (ADR-0875), and text that wraps (ADR-0873) and a Merged Cell (ADR-0877) widen no column.
- **A sheet holds its view open no wider than its share.** A Sheet stretches to its view, and its columns run to Excel's
  last. In an element as wide as what it holds, as a Wrapper's surface is, it was given the width of all 16,384 columns and
  painted them, and the page stopped (found on the Docs Site, 2026-12-24). Its view is sized by the Board alone, and asks for its
  share of the Board's width, as a figure does (ADR-0760). *(Measured in Chrome, a Board of a grid and a sheet in such an
  element: 994 pixels wide, against 1,622,551 without this.)*
- **The user works in it.** It is an ExSheet: typing, undo, copy and fill are what they are there. The Formula Bar is
  shown, the Sheet Tabs when there is more than one Sheet, and the Sheet Toolbar is not, to leave the height to the
  cells.

### What is refused, and what is said

- **Refused by path, before anything is drawn**: a Formula that does not parse, that calls a function ExSheet does not
  declare, or that reads a name nothing defines, each `#NAME?` for good; a structured Reference to an input not in
  `data`, or to a column the input does not declare; two members writing one cell; a number of more than fifteen digits,
  which a sheet's numbers cannot hold; a number format, a colour or an address that is not one; an input whose name is
  not one a table can have; more than 100,000 cells written to one Sheet; an input held on a server (ADR-0343), since a Linked
  Table is pushed whole (ADR-0049); and a locale the engine holds no culture for.
- **Said in the answer, not refused**: a Formula that answers an Error Value. Most follow from the data, `#DIV/0!` in a
  month with no trades, and a Board is run again on other data. The answer names each cell and its error first, and says
  apart a Formula ExSheet refuses to calculate as written (ADR-0047).
- **The answer gives the figures.** `Plan is A1:D5 with 4 Formulas: B4 1,250,341; B5 -320,110; …`: each Formula's cell
  as it is shown, up to forty, then how many more. The AI reads what its own Formulas came to, so it can say it to the
  user and see a sum that cannot be right; it learns no row of the data it did not ask a Formula for. A Formula that
  spills says how far.
- **A value a sheet cannot hold is `#NUM!` in the table, never rounded into another**: an integer of more than fifteen
  digits, whose neighbours would become one id; a double that is not finite; a date before 1900. The other columns are
  read as usual, and the answer names the column. A decimal is read as the nearest double, as every number of a sheet
  is Excel's.

### What the user changes

- **The user's changes to a sheet are a part of the Board Diff**: the Workbook Document as the Board wrote it and as it
  now stands, `{"sheet": {"written": {…}, "workbook": {…}}}`. Edits to a sheet do not compose cell by cell over another
  sheet: a row inserted moves every Formula below it. So the part is laid over a Board that writes the same sheet, and
  over any other it is dropped by name, as ADR-0340 has it.
- **A sheet the user has changed is not replaced by an AI without a word.** ADR-0722 lets the AI's newer word win part by
  part; a sheet is one part, and what the user typed into it is data, not a sort. A call that writes a changed sheet
  anew is refused, listing the cells the user changed and what each now holds, so the AI writes them into its new sheet
  and names the view in `reset`, or asks. A sheet sent as it was drawn keeps the user's changes, and the answer lists
  them.

*(2026-12-24, [ADR-0804](0804-an-ai-changes-a-sheet-in-place-and-what-the-user-typed-stays.md): a changed sheet is now
merged with what the user typed, cell by cell, wherever the user moved no cell. The refusal above is kept for a sheet
whose cells the user moved, for the reason given, and for a cell both changed.)*

### Where it lives

- **`@ex-grid/board` takes `@ex-grid/sheet`, and `ExBoard` references `ExSheet`**, as each takes the other three
  products. ADR-0046's rule that nothing references ExSheet meant that no product of the family is built on it; ExBoard
  lays the products out. The spec's reader is ExBoard's: the engines read no Board Input, and an engine gains no
  reference (ADR-0340).
- **Blazor's script for sheets is apart.** *(Rewritten the same day. As first built, `ex-board.min.js` carried the sheet and grew
  from 214 kB to 408 kB, gzipped, for a Board that draws none too.)* It is loaded once a Board holds a sheet
  ([ADR-0803](0803-blazors-board-loads-the-script-for-sheets-once-a-board-holds-one.md)).

## Consequences

- `draw_board`'s definition grows by the sheet's schema, on every turn that offers the tool: from about 18,100 characters
  to 23,500, some 5,900 tokens.
- A Linked Table is pushed whole, so its cost is the rows'. Measured in Node, six columns: 100,000 rows make their table in
  0.14 s and answer the measured sheet in 0.26 s, holding 50 MB; 1,000,000 rows take 1.5 s and 3.5 s, and 485 MB.
- ExSheet's Script Core gains `fitColumns`, which widens columns to what they show, and the engine a Workbook's
  `sheetNames` and `getDisplayIn`, a cell as it is shown in any Sheet: what a view's drawing and its answer ask for.
- A Board drawn before is read as before: the version stays 1.
- A chart does not read a sheet's cells, and a selection in a sheet narrows nothing. Both wait until asked for.
- Drawing the Board again makes the sheet's undo stack anew, as opening a document does.
- Whether an AI changes a cell of a sheet in place, as one step the user undoes, is the next decision.
