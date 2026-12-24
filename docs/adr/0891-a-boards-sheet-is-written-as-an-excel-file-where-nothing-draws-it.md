# A Board's sheet is written as an Excel file where nothing draws it

*Decided 2026-12-24, inside item 65 of the list the user asked for that day (an AI makes an Excel file on a server or in a chat,
with formulas in it). The choices below are the author's; the user judges them by the file.*

It extends [ADR-0800](0800-an-ai-makes-a-sheet-as-a-view-of-a-board.md) (a sheet as a view of a Board) and
[ADR-0330](0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md) (the writer).

## Context

Everything needed was there, and none of it met. `draw_board` read on a server gives a bound sheet; `ExSheet.Xlsx` writes a
Workbook with no component. Joined by hand on 2026-12-24 and opened in LibreOffice, the file was right and could not be read:

- the amounts of the sheet showed `###`. A Board says "a column given no width is drawn as wide as what it shows", and it was
  the screen that did so. A file with no screen had the default width;
- the input's worksheet showed its dates as `46380` and its amounts as `1.23E+09`: a Linked Table holds a date as its serial,
  and the writer gave that worksheet no width and no format;
- a sheet with `TODAY()` could not be saved, since the engine reads no clock and nobody had told it the day.

A user who opens such a file does not see an AI that writes Excel files.

## Decisions

### 1. `ToWorkbook` answers a Workbook ready for a file

`BoundSheetView.ToWorkbook(now)` (`toWorkbook`) is the sheet over the rows shown, with what the user changed in it, as a
Workbook of the caller's own, made anew at each call. The host writes it with `XlsxWorkbookWriter` or `saveXlsxWorkbook`. ExBoard
does not reference the file package: a Board that is only drawn does not carry a writer of files.

### 2. No tool is added for the model

The same `draw_board` call draws a sheet or makes a file, and which one is the host's to know: it has a screen or it has not.
A second tool would send its definition with every conversation, and ask the model to choose between two that say the same.

### 3. A column with no width is fitted by the screen's arithmetic

It is as wide as the widest text it shows, by the letters' widths the grid is given and never measures
([ADR-0016](0016-column-width-and-overflow.md)), and at most sixty characters. A width the Board
gave stands. Two things differ from the screen:

- a full-width character counts for 2.1 digits, as it does in Excel's own font. By the grid's font the file cut Japanese text;
- a Formula ExSheet refuses to calculate (`#VALUE!` here, a figure in Excel) is given room for an amount in the hundreds of
  millions. What it comes to is not known, and `#VALUE!` is narrower than any figure worth a column.

### 4. The clock is the caller's

`now` is what `TODAY` and `NOW` answer. Left out, a cell that reads the clock waits as `#GETTING_DATA`, and the writer refuses the
file by that cell, as ADR-0330 §6 has it. Reading the server's clock without being asked would write a day that is wrong wherever
the user is on another side of midnight.

### 5. A Linked Table's worksheet is fitted always, and takes a format from the caller

The writer makes each column as wide as its header, with room for the filter's button, and its values, at most sixty characters.
It does so for every Workbook, not a Board's alone: a column of `1.23E+09` was of use to nobody.

Which columns are dates only the caller knows. `XlsxSaveOptions.LinkedTableFormat` is asked for each column, and
`BoundSheetView.LinkedTableFormat` answers it from the input's declared types: `yyyy-mm-dd`, or with the time where a value has one.

### 6. What a file cannot hold stays refused

A circular Formula, an input with no rows and a column name Excel's structured references write another way (`P&L`) are refused by
the writer, by name, with nothing written. The message goes back to the model as a refused call's does.

## Considered and not taken

- **One call that answers the bytes, in ExBoard.** It would tie every Board to the file package, and hide the writer's limits,
  progress and cancellation behind a second set of options.
- **Marking in the Linked Table which columns are dates.** The engine calculates over serials, as Excel does, and would carry a word
  it never reads. The file is where it matters.
- **Renaming a column Excel would not take.** The Formula the user reads in Excel would name something they never saw.

## Consequences

- The writer's output changes for every Workbook with a Linked Table: its worksheet has column widths. Nothing it held is different.
- `tests/cases/board/sheet-file-call.json` holds both languages to the same widths, and `sheet-xlsx/linked-tables.json` to the same
  parts of the file.
- The model is not told that a width it gave cuts its own figures. That is item 68's.
