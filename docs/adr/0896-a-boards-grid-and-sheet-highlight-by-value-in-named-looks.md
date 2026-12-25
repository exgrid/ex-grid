# A Board's grid and sheet highlight by value, in named looks

*Asked for by the user 2026-12-24, who asked that what an AI can make in a grid and a sheet keep growing, and chose this among
the items put to them. The spelling and what follows were decided inside that request, for the user to change.*

## Context

"Mark the desks over their limit", "show me at a glance which trades are large" and "colour this like Excel does" are asked of
an AI as often as a chart is. A Board's grid can tone a number by its sign
([ADR-0721](0721-a-boards-grid-tones-a-number-column-by-its-sign.md)) and nothing else, and says that a threshold waits for
someone to ask. A Board's sheet ([ADR-0800](0800-an-ai-makes-a-sheet-as-a-view-of-a-board.md)) has no way to say it at all, while
ExSheet now judges Excel's Conditional Formats
([ADR-0770](0770-a-sheets-conditional-formats-are-document-data-judged-by-the-engine-and-painted-over-its-cell-formats.md)) and
ExGrid draws a bar in a cell ([ADR-0771](0771-a-consumer-declares-a-bar-and-an-icon-in-a-cells-appearance-and-the-grid-draws-them.md)).

## Decision

### 1. One list, `highlight`, in a grid and in a sheet

```json
"grid": { "data": "trades", "columns": [ … ],
  "highlight": [
    { "when": { "pnl": { "to": -100000 } }, "look": "bad" },
    { "when": { "status": ["Open"] }, "columns": ["status"], "look": "warning" },
    { "columns": ["notional"], "paint": "bar" },
    { "columns": ["pnl"], "paint": "highGood" } ] }
```

Each entry says where it applies and one of two things: a **`look`** for the rows or cells its `when` holds on, or a
**`paint`**, which shows each number against the others.

| `look` | |
|---|---|
| `bad`, `warning`, `good` | Excel's three presets: dark red text on light red, dark yellow on yellow, dark green on green |

| `paint` | |
|---|---|
| `bar` | a bar in the cell, as long as the number, to the left of zero for a negative one |
| `highGood`, `lowGood` | the cell's ground from red over yellow to green, the high numbers green or the low ones |
| `strength` | the cell's ground from white to blue, for a number that is neither good nor bad |

**A look names a meaning and never a colour**, as a tone does: `"look": "red"` is refused with the three words. The names are the
same in both views, so what an AI learned of one it can write in the other.

### 2. In a grid

`when` is written as the grid's `where` is ([ADR-0807](0807-a-boards-grid-keeps-rows-by-where-as-a-figure-does.md)): by column, a list
of values or a range with both ends in it, and every column of it must hold. It may read any column of the input, shown or not,
so what compares two columns is a column the input computes
([ADR-0802](0802-a-board-input-computes-columns-from-its-own-by-a-formula-over-the-row.md)), `"over": "=[@pnl]+[@limit]"`. Without
`columns` the whole row takes the look; `columns` names those that do. `paint` names its `columns`, numbers the grid shows.

Where several entries hold on a cell the first with a `look` decides, a `paint` of the ground stands under it, and a bar beside
either. A tone gives way to a look's text colour.

**A paint measures against every row of the input**, not those a filter or a link leaves: a number keeps its colour while the user
narrows the grid, so two pictures of the same trade can be compared. A group's row and the grand total's take neither a look nor
a paint, since their figures are of another size than a row's.

An input held on a server takes looks, which each row answers by itself, and no paint: the lowest and the highest of all its rows are
not in the page the grid holds. It is refused so.

### 3. In a sheet

An entry names a `range`, and its `when` is a Formula written for the range's first cell, `"=C2<-B2"`, as Excel's rule by formula
is. Each becomes a Conditional Format of the Sheet, in Excel's order: judged by the engine, following what the user types, and
written to `.xlsx`, where Excel's Rules Manager lists it. A Board's sheet shows no toolbar, so ExSheet's own Rules Manager is not reached
there; an ExSheet that opens the same document with one lists them too.

- **The looks stand before the paints**, whatever order they are written in, so that a look shows over a ground here as in a grid. Among
  the looks the first that holds decides.
- **A Formula reads cells and no input**, as every rule's does (ADR-0770): it is refused with the way round, a cell that holds what the
  input comes to. What else it names is checked as a cell's Formula is (ADR-0800), so a name that is nowhere is refused, not judged false.
- **The user's rules and the Board's are two lists in one.** Where the Board writes its highlights otherwise than before, the user's own
  rules stay, before the Board's, as one added in the Rules Manager stands first; one of the Board's that the user removed stays
  away; and one the user changed is theirs from then on. Where it writes them as before, the Sheet's rules are left as the user has them
  ([ADR-0804](0804-an-ai-changes-a-sheet-in-place-and-what-the-user-typed-stays.md)).

### 4. What the answer says

`draw_board`'s answer says each entry in words and **how many rows it holds on**: `the whole row marked bad where pnl: up to -100000
(3 of 48 rows)`. An AI that wrote the limit the wrong way round reads 45 of 48, and one that holds on nothing is told `none of 48 rows`.

A sheet's says the cells that hold anything, `D2:D9 marked bad where =D2<0 (3 of 8 cells)`, and beside them the empty ones a look falls on,
since an empty cell is 0 to a Formula and a range drawn too long colours what is not there. Each look is counted alone, whichever shows. One
that waits for the day, `TODAY` or `NOW`, is said without a count: the answer does not know the day the screen will.

### 5. The colours

They are ExBoard's own, the ones Excel uses, and the same in light and dark: a look and a ground of colour set the text's colour
with them, so the number stays legible in both. They are the paint of a cell's appearance, which is data (ADR-0071), and no
Visual Token names them. A theme that wants its own is not served yet.

## Rejected

- **A colour in the JSON.** It is what a model writes most readily, and what looks wrong in the host's theme and in dark.
- **Excel's whole rule list in the Board's JSON.** Eleven conditions and their operands would be told to the model on every
  call. In a sheet a Formula says any of them.
- **A comparison in a grid's `when` formula.** The row's formulas are arithmetic (ADR-0802); a second language of conditions
  beside `where` would have to be told, and `where` over a computed column says the same.
- **Measuring a paint against the rows shown.** Excel's rule reads its range, hidden rows included, and a colour that moves as
  the user filters cannot be compared.

## Not decided

Icons; a limit read from another input; and the user changing a grid's highlight on the Board, which is the composer's as a tone is.
