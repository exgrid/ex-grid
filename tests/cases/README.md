# Shared cases

The cases of ExGrid's pure logic, written once as data: an input and its expected result
([ADR-0350](../../docs/adr/0350-exgrids-core-moves-to-typescript-and-react-and-blazor-both-take-it.md),
section 5). xUnit runs them against the C# core (`dotnet/tests/ExGrid.Tests/Cases/`) and Vitest against the
Script Core (`packages/core/test/`); the `chart` area is ExChart's layout, run against `ExChart.Engine`
(`dotnet/tests/ExChart.Engine.Tests/Cases/`) and `@ex-grid/chart` (`packages/chart/test/`)
([ADR-0370](../../docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md), section 2). A case is green on the C# core before the Script Core takes it, so
the cases are the oracle of the move; when the C# logic is removed, its runner goes with it and the data
stays. That holds for behaviour the C# core has. A case of behaviour new to the Script Core, which the
C# core will not take before it is removed, goes in on the Script Core alone: its file's `kind` is one
no C# runner reads, and its `about` says the case is the Script Core's alone (ADR-0350 section 5's note
of 2026-10-27).

*(2026-10-30: the grid drawn in .NET was removed with the logic only it used (ADR-0370), and its
runners went with it, as above: `clipboard`, `operand`, `edgeBand` and `held` are read by Vitest
alone now, as `selection`'s `headingMarks` is, and the sixteen `calls` files whose subjects left .NET
say `scriptCalls`. The cases are unchanged.)*

*(2026-12-25: what that grid's arithmetic had left behind in .NET, reached by nothing but its own tests,
was removed too. `selection` and `range` are read by Vitest alone now, and the `calls` files of
`AutoWidth`, `ColumnGeometry`, `HeaderGroupLayout`, `ViewportGeometry` and what a value becomes when it
does not fit say `scriptCalls`. What only the C# tests held went into the cases first
(`selection/heading-toggles.json`, and cases of `headings.json` and `range.json`).)*

A runner never fills in a key a case leaves out: every key a gesture's table row names is written, and
a missing one fails the case, where a default would let a misspelt key pass on a value nobody chose.
The one exception is said where it applies (`times`).

A case says what the grid does, not how a language spells it: "no Focus" is `null` here, where C#
throws and TypeScript answers `undefined`, and a refusal is named by its kind, not by an exception type:

| Refusal | Meaning | C# | TypeScript |
|---|---|---|---|
| `outOfRange` | An argument outside what the grid has | `ArgumentOutOfRangeException` | `RangeError` |
| `argument` | An argument of a kind the member does not take | `ArgumentException` | `TypeError` |
| `invalidOperation` | An operation the state does not allow | `InvalidOperationException` | `Error`, neither of the above |
| `chartRefused` | A chart that cannot be drawn honestly (`chart` only) | `ChartRefusedException` | `ChartRefusedError` |

A number JSON cannot hold is written as a string: `"Infinity"`, `"-Infinity"`, `"NaN"`.

## Files

One directory per area, one file per group of cases. Each file is an object:

| Key | Meaning |
|---|---|
| `about` | What the file covers, and where its cases came from |
| `kind` | Which runner reads it: `selection`, `scriptSelection`, `range`, `edgeBand`, `held`, `calls`, `clipboard`, `query`, `source`, `undo`, `fetch`, `displayText`, `cellSparkline`, `cellColourScale`, `operand`, `find`, `replace`, `summary`, `aggregation`, `decimalArithmetic`, `arrowRead`, `arrowShape`, `arrowWrite`, `unpack`, `changeBatch`, `csvRead`, `csvSuggest`, `csvRecords`, `constantReading`, `jsonTableRead`, `parquetRead`, `exportCsv`, `exportXlsx`, `listSeparator`, `heldCultures`, `xlsxRead`, `xlsxWrite`, `xlsxReference`, `xlsxEscape`, `xlsxColor`, `xlsxSnapshot`, `sheetXlsx`, `sheetXlsxCall`, `pivotXlsx`, `pivotTableXlsx`, `pivotXlsxFormat`, `boardInput`, `computedColumn`, `rowFormula`, `gridComputedColumn`, `boardSpec`, `boardDiff`, `boardCall`, `dataDescription`, `boardSheetReading`, `chart`, `chartSnapshot`, `wireValue`, `documentChanges`, `mcpCalls` and `mcpTools` (the MCP servers', below), ExPivot's (`pivot/`), `scriptCalls`, read as `calls` by the Script Core's runner alone (a behaviour new to the Script Core), `sheetKeys`, no runner's: the keys ExSheet takes, which `@ex-grid/sheet` and the Docs Site's Keyboard page are both held to (`sheet/sheet-keys.json`), and `keyboardReference`, no runner's either: the keys the Script Core's table takes and answers, which the Docs Site's Keyboard page is held to (`keys/keyboard-reference.json`) |
| `extent` | `[rows, columns]`, the grid every case of the file runs against unless it names its own |
| `cases` | The cases. Each has a `name`, which starts with the ADR it holds to (CLAUDE.md, "Put the ADR number in the test name") |

## Positions

A cell is `[row, column]`, both from 0, or Excel's A1 notation (`"B2"` is `[1, 1]`). A range is
`[topRow, leftColumn, rowCount, columnCount]`, or A1 (`"A1:C3"`, `"C2"`). A list of ranges is an array
of them, or Excel's `Selection.Address` (`"A3:C3,C2,A2,A1:C1"`), the ranges in their order.

## `selection`

A case is a list of `steps`, applied in order to a selection that starts empty. A step is one gesture,
or `expect`, `save` or `restore`.

| Step | Gesture |
|---|---|
| `{"click": cell}` | Click |
| `{"extendTo": cell}` | Shift+click, and each move of a drag |
| `{"toggleRange": cell}` | Ctrl+click |
| `{"toggleColumn": column, "focusRow": row}` | Ctrl+click on a Column Heading |
| `{"toggleRow": row, "focusColumn": column}` | Ctrl+click on a Row Heading |
| `{"move": direction}` | Arrow (`"up"`, `"down"`, `"left"`, `"right"`) |
| `{"extend": direction}` | Shift+arrow |
| `{"moveToEdge": direction, "answer": cell}` | Ctrl+arrow; `answer`, when given, is the Consumer's edge answer for any cell |
| `{"extendToEdge": direction, "answer": cell}` | Ctrl+Shift+arrow, likewise |
| `{"moveByViewport": rows}` | PageDown (positive) or PageUp |
| `{"extendByViewport": rows}` | Shift+PageDown or Shift+PageUp |
| `{"selectAll": true}` | Ctrl+A |
| `{"selectAll": {"firstRow": row, "rowCount": rows}}` | Ctrl+A under a pager |
| `{"selectWholeColumns": true}` | Ctrl+Space |
| `{"selectWholeRows": true}` | Shift+Space |
| `{"cycle": key}` | `"enter"`, `"shift+enter"`, `"tab"` or `"shift+tab"` |
| `{"nextCorner": true}` | Ctrl+. |
| `{"collapseToFocus": true}` | Shift+Backspace |
| `{"focusOn": cell}` | A Find step inside the selection |
| `{"extendToColumn": column, "focusRowIfEmpty": row}` | Shift+click on a column header |
| `{"extendToRow": row, "focusColumnIfEmpty": column}` | Shift+click on a Row Heading |
| `{"place": range, "focus": cell}` | A Consumer's placement |
| `{"selectColumn": column, "focusRow": row}` | Click on a column header that selects |
| `{"selectRow": row, "focusColumn": column}` | Click on a Row Heading |
| `{"placeRanges": ranges, "focus": cell}` | A Consumer's placement of a list of ranges (`scriptSelection` alone) |
| `{"refit": ranges}` | The cells merged from here on, `""` for none, under the order there was (`scriptSelection` alone) |

A file of kind `scriptSelection` is read as a `selection` file is, by Vitest alone: the cases of behaviour new to the
Script Core, which the C# `GridSelection` does not take (`placed-ranges.json`, ADR-0050 item 4's note of 2026-11-12;
`merged-cells.json`, ADR-0877). A case there may name `"merged"`, the ranges merged under it.

`cycle` and `nextCorner` take `"times"`, how often the key is pressed, and `"focuses"`, the Focus
expected after each press (which also sets how often, when `times` is absent). With neither, the key is
pressed once.

Any gesture takes `"extent": [rows, columns]` for that step alone, and `"throws"`: `"outOfRange"` (an
argument outside what the grid has) or `"invalidOperation"` (a selection that no longer fits, or an
answer that cannot be followed). A step that throws leaves the selection as it was.

`{"save": "name"}` keeps the selection under a name; `{"restore": "name"}` goes back to it.

`{"expect": {...}}` holds the selection to any of:

| Key | Holds |
|---|---|
| `empty` | Whether nothing is selected |
| `ranges` | The ranges, in their order |
| `rangeCount` | How many ranges |
| `rangeAt` | `[index, range]`: the range at that index |
| `includesRange` | A range that is among them |
| `focus`, `extent`, `focusRange` | The Focus, the Extent and the Focus range; `null` for none |
| `focusSpan`, `isOneCell` | The cells the Focus takes, and whether what is selected is one cell, a Merged Cell being one (ADR-0877; `scriptSelection` alone) |
| `cellCount` | The selected-cell count |
| `contains`, `notContains` | Cells inside and outside the selection |
| `coversColumn`, `coversRow` | `[[index, covered], …]` |
| `wholeColumns` | The whole columns, ascending |
| `headingMarks` | The Heading Mark's runs, each `[start, count]`: `columns` and `rows` it marks, and `wholeColumns` and `wholeRows` it covers whole under the case's extent, or under `under`, `[rows, columns]`, when it names another (ADR-0008) |
| `topLeftOfRangeMadeLast` | That cell, or `null` |
| `sameAs`, `differsFrom` | The name of a saved selection it equals, or does not |
| `unchanged` | Equal to the selection before the step that came before this one |

## `range`

Each case is one of: `{"fromCorners": [cell, cell], "expect": range}`; `{"subtract": {"range": range,
"cell": cell}, "expect": ranges}`; `{"subtractArea": {"range": range, "area": range}, "expect":
ranges}`; `{"create": [top, left, rows, columns], "throws": "outOfRange"}` or with `"expect"` the
range itself; `{"contains": {"range": range, "cells": [[cell, inside], …]}}`; `{"cellCount": range,
"expect": count}`.

## `edgeBand`

Each case is `{"positionPx", "lengthPx", "rowsPerViewport", "expect"}`: the signed rows a tick.

## `held`

A case is `steps` over a held selection that starts empty under `"version"`: `{"click": cell}` replaces
the selection under the same version, `{"under": version}` reconciles with the version now current, and
`{"expect": {"version": n, "empty": bool, "sameAsBefore": bool}}` holds it.

## `clipboard`

The copy, paste and fill rules (ADR-0005, ADR-0011, ADR-0014, ADR-0035, ADR-0050 item 3) and a copy's assembly, run by
`dotnet/tests/ExGrid.Tests/Cases/ClipboardCaseTests.cs` and `packages/core/test/clipboard.test.ts`. A case's
`steps` make a selection with the gestures of `selection` (on the case's `extent`, or the file's), and
plan on the selection as it stands:

| Step | Plans |
|---|---|
| `{"planCopy": {"cellCap": n, "withHeaders": true}}` | A copy; both keys optional |
| `{"planPaste": {"source": [rows, columns], "notEditable": [columns] or "every", "spill": true, "plainTextOnly": true}}` | A paste of a block that shape; every key but `source` optional. `spill` declares that a paste may spill, within the extent |
| `{"planFill": {"direction": "down" or "right", "notEditable": …, "cellCap": n}}` | Ctrl+D or Ctrl+R |

and says what it answers, with one of:

| Key | Meaning |
|---|---|
| `refused` | The reason, as the C# enum's member in camelCase (`tooLarge`, `targetNotEditable`); with `column`, the column a `targetNotEditable` refusal names |
| `plan` | Approved, and the plan holds every key given: a copy's `segments`, `orientation`, `totalRows`, `totalColumns`; a paste's `targets`, `source` (`[rows, columns]`), `collapses`, `sourceCells` (`[[cell, [row, column]], …]`, the block cell landing on each) and `outside` (cells no target holds, whose block cell is refused); a fill's `source` (a range) and `shape`, and a paste's keys for its write. `{}` says only that it is approved |
| `throws` | The refusal of a call that is not a decision: a cap below one cell, a shape with no rows, a fill up or left |
| `assemble` | Approved, and the copy's two flavours (ADR-0005) are the step's `text` and `html`, both written; with `plan` too, the plan holds its keys as well |

`assemble` names what the copy reads. A cell displays `d{row}.{column}` and is raw `r{row}.{column}`, and
there is no header row, unless the step says otherwise:

| Key | Reads |
|---|---|
| `display`, `raw` | The text every cell displays, or holds raw |
| `headers` | A header row: `true` for `H{column}`, or the text every header shows |
| `headerRaws` | `{column: raw}`: a header's raw form, for the columns named; the others have none. Without `headers` a raw form is never read, and one read fails the case |

## `query`

The reference implementation's Filter and Sort semantics (ADR-0001, ADR-0023), run by
`dotnet/tests/ExGrid.Tests/Cases/QueryCaseTests.cs` against `GridQueryEngine` and `packages/core/test/query.test.ts`
against the Script Core's `query/query-engine.ts`. The file names its `columns`, each `{"name", "type"}`;
a case gives its `rows`, each an array of one value per column, then any of `filter` and `sorts`, and says
what stays with `keeps` (the positions of the rows kept, in the Query's order) or how the Query is refused
with `throws` and `saying`.

| Key | Holds |
|---|---|
| `filter` | `{"columns": {name: {"clauses": [{"operator", "value", "values"}], "combinator"}}, "opaque"}`; `combinator` and `opaque` optional |
| `sorts` | `[{"column", "direction"}]`, the primary first |

A value is JSON's own: text, `true`/`false`, `null` for a Blank, and a number, which is a double in C# and a
number in the Script Core. `{"bigint": text}` is a whole number held exactly, a long in C# and a bigint in
the Script Core; `{"double": text}` a number JSON cannot hold (`"NaN"`, `"Infinity"`). A date is written as its date type: `{"dateTime": text}` is a
`DateTime` in C# and a `Temporal.PlainDateTime` in the Script Core, `{"dateOnly": text}` a `DateOnly` and a
`Temporal.PlainDate`, `{"dateTimeOffset": text}` a `DateTimeOffset` and a `Temporal.ZonedDateTime` at that
offset, and `{"jsDate": text}` a `DateTimeOffset` and a JavaScript `Date`. A column may declare its
`dateType`, as C#'s `ColumnInfo` and the Script Core's `QueryColumn` do. An operator, a
combinator, a direction or a column's type written as a number is one cast in from outside the vocabulary.
A `clauses` or `values` list or a `combinator` written as `null` is absent, as a Query that came through JSON writes it.

## `source`

A Grid Source taken through what the grid does to it (ADR-0001), run by
`dotnet/tests/ExGrid.Tests/Cases/SourceCaseTests.cs` against `GridSource.From` and `packages/core/test/source.test.ts`
against the Script Core's `GridSource.from`. The file names its `columns` as a `query` file does, and a case
may name its own. A case gives its `rows`, values written as a `query` case writes them, and `steps` taken in
turn. A row is an object of its own, and stands for its place in `rows`: a Window is read as those places,
and a row replaced keeps its place.

A case that names a `rowKey`, a column whose value is each row's Row Key, makes a live source (ADR-0141), whose
clock is a fake one only `advance` moves; `fromThrows` and `fromSaying` say that making it is refused. A live
case reads its Window by key (`keys`), since a row it hands over is new and stands for no place. A row a live
step hands over is an entry: its values, a new object, or `{"same": key}`, the object last handed under that
key, the rows' own to begin with.

A case with a `grouping` makes a source that groups its rows (ADR-0710): `by` names the columns, `openLevels` how many
levels are open, and `groupRow` the figures a group's row shows, each column's an Aggregation of that column's own values
over the group (`{"Trade": "count"}`), beside the group's path in the columns grouped by and `null` elsewhere.
`orderValue`, written as `groupRow` is, is the number a group is ordered by for each column it names, and nothing for any
other (ADR-0801). A group's row stands for no place, so a grouped Window is read as `values`.

A row of `rows` written `{"sameAs": place}` is the object at that earlier place again, one row by identity
(ADR-0003), and reads as that place.

| Step | Does |
|---|---|
| `{"setColumns": true}` | Binds the columns; `"rebuilt"` binds new objects, each equal to the one it was built after; a list of names binds those alone |
| `{"setSorts": [{"column", "direction"}]}` | Applies a Sort |
| `{"setFilter": filter}` | Applies a Filter, `null` for none |
| `{"replaceRow": place, "with": [values]}` | Replaces the row at that place with a new one; `"with": "itself"` hands it back as its own replacement, and `{"stranger": [values]}` in place of a place names a row the source does not hold. In a live case, `{"window": i}` names the row at position `i` of the Window, and `{"same": key}` the object last handed under that key |
| `{"apply": {"added", "changed", "removedKeys"}}` | Hands over a Change Batch: entries added and changed, keys removed; every member optional |
| `{"replaceAll": [entries]}` | Hands over a whole new list |
| `{"gatherInterval": ms}` | Sets how long changes are gathered |
| `{"advance": ms}` | Moves the fake clock on, running what falls due |
| `{"publishGathered": true}` | Publishes what was gathered at once |
| `{"cellChangedAt": true}` | Reads the source's Change Highlight, which starts its recording; `changedAt` reads through what was read |
| `{"changeTimesKeptFor": ms}` | Sets how long a change time is kept |
| `{"markRow": place, "marked": true}` | Marks or unmarks one row (ADR-0043), the row named as `replaceRow` names it |
| `{"markAll": true}` | Presses the Mark Column's header to mark (`true`) or unmark the result, under the Row Sequence Version in force, or under `"version": n` |
| `{"markPositions": [{"start", "count"}]}` | A positional gesture over those rows of the result, under the version in force or `"version": n` |
| `{"rowKind": {"column", "kinds": {text: kind}}}` | Hands the marks a Row Kind: a row whose value in that column reads as one of the texts is of its kind (`"group"`, `"total"`), every other row `"detail"` |
| `{"find": request, "is": [row, column]}` | A Find step through the source (ADR-0055), the request written as a `find` case writes it and read under the version in force; `"is": null` for nothing found |
| `{"replace": request, "answers": {…}}` | A Replace All through the source (ADR-0332 §3), the request written as a `replace` case writes it, under the version in force unless it names its own. The write sets a text column's text, and a number column's number where the text reads as one (an optional `-`, digits, and an optional `.` and digits), refusing it as `not a number` otherwise. With `"entryPrefix": {column: prefix}`, a cell of that column is matched by an entry the editor would open with, the prefix and the value's invariant text, and the write takes the prefix off again; with `"applyDuringWrite": batch`, the first write hands over that Change Batch first, as a feed would while the Consumer plans. `answers` holds any of `count`, `version`, `refused` and `changes` as a `replace` case's `is` does, `changes` a count here, and `applied: true`, that every rewritten row is in the Window by identity. The rows a Replace All rewrites keep their places |
| `{"summarize": request, "summary": {…}}` | A Selection Summary through the source (ADR-0130), the request written as a `summary` case writes it and read under the version in force, and what it shows as a `summary` case's `is` writes it, with `texts` as there. Numbers in a source are written as bigints here, which both cores hold exactly: the C# source holds a JSON number as a double, which it sums in Excel's arithmetic |
| `{"needRange": {"start", "count"}}` | Says the grid is about to show those rows |
| `{"rows": {"start", "count"}, "is": [places]}` | Reads rows of the result |
| `{"distinctValues": column, "is": [values]}` | Reads a column's value list; `"tooMany": true` in place of `is` |
| `{"expect": {…}}` | Reads the source: `window` (places), `values` (the Window's rows as values), `windowStart`, `totalCount`, `loading`, `version` (the Row Sequence Version), `sorts`, `filter`, and `heard`, the changes heard since the last `expect`; and of a live source `keys` (the Window's Row Keys), `windowKept` (whether the Window is the same object as at the last `expect`), `vouches` (that no Window holds a row twice), `handed: true` (every row of the Window is the object last handed under its key), `gatherInterval`, `changeTimes` (whether the source has a Change Highlight), `changeTimesKeptFor`, and `changedAt`, `{key: {column: ms}}`: when the cell of the Window's row under that key last changed, in milliseconds from the case's start, `null` for none. Of its Row Marks: `marked`, the places whose row is marked, ascending; `windowMarks`, whether each row of the Window is marked; `markCounts`, `[markedInResult, rowsInResult, markedOutsideResult]`; `markHeader`, the header's state (`"none"`, `"some"`, `"all"`); `markedRows`, the rows an action runs over, in the source's order, as values, or under a Row Key as keys; and `marksHeard`, the changes the marks reported since the last `expect` |

A step that is refused says so with `throws` and `saying`, as a `query` case does.

A column a `source` file declares may name a `format`, which both runners know by name: `whole` shows a
number rounded to a whole one, as C#'s custom format `0` writes it (the cases hold no negative half, where
JavaScript's `Math.round` and C# part).

## `undo`

The bundled undo stack over an in-memory source (ADR-0790), run by `packages/core/test/undo.test.ts` and
`dotnet/tests/ExGrid.Tests/Cases/UndoCaseTests.cs`. A case gives its `rows` as values, the column whose value is each
row's Row Key (`rowKey`, left out for rows named by identity), the stack's `limit`, `restoreRow: true` where the
source is given one, and `trackUnsaved: true` where it tracks its Unsaved Changes, with `rebase: true` where the runner's function puts a row's two versions together, cell by cell. `undo.json` holds the edits, and
`undo-rows.json` the rows added and deleted. The clock is a fake one only `advance` moves. A row is named by its `Id`, the first value, as it is
held when the step begins.

| Step | Does |
|---|---|
| `{"setColumns"}`, `{"setSorts"}`, `{"setFilter"}`, `{"advance"}`, `{"publishGathered"}`, `{"cellChangedAt"}` | As a `source` case's |
| `{"replaceRow": id, "with": values}` | Replaces the row by a new object, the user's own write |
| `{"replaceRows": [values]}` | Replaces several rows as one change |
| `{"insertRows": [values], "after": id}` | Adds rows after a row, or `before` one, or at the end with neither (ADR-0858) |
| `{"deleteRows": [ids]}` | Deletes those rows |
| `{"saved": true}`, `{"discard": true}` | Tells the Unsaved Changes that everything was saved, or puts them back |
| `{"asOneStep": [steps]}` | Takes those steps inside `asOneStep` |
| `{"record": name}` | Records a step of the Consumer's own, which writes its `name` to the log as it is undone or redone; `"refuses": true` answers a refusal, `"fails": true` throws |
| `{"undo": outcome}`, `{"redo": outcome}` | Takes a step, and holds its answer to `"done"`, `"nothing"` or `{"refused": {"key", "column", "message"}}`, naming the row and the column that stopped it and the message, each where there is one |
| `{"clear": true}` | Empties the stack |
| `{"apply": batch, "by": by}`, `{"replaceAll": [values], "by": by}` | Hands rows over as a feed does, or as a store does under `by`; `"keeping": [ids]` hands back the objects already held for those rows |
| `{"mark": id}` | Marks the row |
| `{"expect": {…}}` | Reads the source and the stack: `values` or `keys` of the Window, `same: true` (every row the very object the case began with), `rowsKept: true` (every row the very object it was at the last `expect`), `version`, `heard`, `canUndo`, `canRedo`, `log`, `told` (each `onRestored`), `marked`, `changedAt`, `unsaved` (the ids `added`, `changed` and `deleted`), and `restored`: its `direction`, the `cells` found in the file's columns, whether some are `hidden` and `wentFrom`, the position the first row stood at where the step only took rows out, `null` for a state that says none; `restoredKept: true` is the same object as at the last `expect` |

## `fetch`

`GridSource.fetch` (ADR-0025), the source over a result a server holds, run by
`dotnet/tests/ExGrid.Tests/Cases/FetchCaseTests.cs` against `GridSource.Fetch` and `packages/core/test/fetch.test.ts`
against the Script Core's `GridSource.fetch`. The file names its `columns`, by name alone: the server, not
the source, reads them. A row is a text, `Row n` for the row at position n of the result. A case gives the
`readAhead` the source is made with, whether a listener `hears` failed fetches, and may give `rowKey: true`,
each row its own Row Key, and `distinct`, the values the Consumer's value list answers with. The server
answers by hand: a fetch the source asks waits until a step answers it, by its place among the fetches asked
so far, from 0. Each step is read once the promises it set going have run.

| Step | Does |
|---|---|
| `{"bind": true}` | Binds the columns |
| `{"setSorts": [{"column", "direction"}]}` | Applies a Sort |
| `{"setFilter": filter}` | Applies a Filter, `null` for none |
| `{"requery": true}` | Says the Query's meaning changed outside its Sort and Filter (ADR-0343) |
| `{"dispose": true}` | Disposes the source |
| `{"needRange": [start, count], "as": name}` | Says the grid needs those rows, and names the promise it is answered with; `"throws"` in place of `as` for a range refused as it is asked |
| `{"rows": [start, count], "as": name}` | Reads rows for a copy (ADR-0005), and names the promise |
| `{"readAgain": true, "as": name}` | Says the server took a write of the user's (ADR-0790), and names the promise |
| `{"readRestored": direction, "as": name}` | Says the server took an undo or a redo, with a fetch of the step's own, and names the promise |
| `{"answer": i, "page": {"start", "count", "total", "orderToken"}}` | Answers fetch `i` with a page of `count` rows from `start`, or the `rows` it lists, of a result `total` rows long, with the server's order token if any, and in answer to a step's own fetch `restored`: its `runs`, whether some of it is `hidden`, and `wentFrom` where the step only took rows out |
| `{"fail": i, "error": text}` | Fails fetch `i` with that message |
| `{"settled": name}` | The named promise has settled, and was fulfilled; with `throws` and `saying` it was refused as a `query` case says, and with `"rejects": text` it rejected with the failure of that message |
| `{"pending": name}` | The named promise has not settled |
| `{"same": [name, name]}` | Two ranges asked for were answered with one promise |
| `{"read": name, "is": [rows]}` | The rows the named read answered with |
| `{"asked": i, "range": [start, count], "sorts": [...], "filtered": [columns]}` | What fetch `i` asked: its range, its Sort, and the columns its Filter names |
| `{"distinctValues": column, "is": [values], "handed": [columns]}` | A column's value list, and the columns the Filter handed to the Consumer's value list names; `"tooMany": true` in place of `is` |
| `{"expect": {…}}` | Reads the source: `calls`, the range of every fetch asked so far; `cancelled`, whether each was called off; `ofStep`, whether each was asked of a step's own fetch; `restored`, what the state says a step put back, or `null`; `restoredKept: true`, the same object as at the last `expect`; `windowStart`, `windowCount`, `first` (the Window's first row), `totalCount`, `loading`, `version`, `sorts`, `filter`; `lastError`, `null` or a text its message holds; `reported`, texts the messages of the failures heard since the last `expect` hold, in order; `vouches`; and `heard`, the changes heard since the last `expect` |

## `displayText`

The text a value cell displays (ADR-0006, ADR-0350 section 16), run by
`dotnet/tests/ExGrid.Tests/Cases/DisplayTextCaseTests.cs` against `ColumnInfo.TextFor` and
`packages/core/test/display-text.test.ts` against the Script Core's `textFor`. A case lists `texts`, each a
`value` written as a `query` case writes it, an optional `format` as a `source` column names one, and the
text it `is`.

## `cellSparkline` and `cellColourScale`

What two functions a Consumer calls make for a cell's appearance, run by
`dotnet/tests/ExGrid.Tests/Cases/CellSparklineCaseTests.cs` against `CellSparkline.Of` and `CellColourScale.Of` and
`packages/core/test/cell-sparkline.test.ts` against the Script Core's `cellSparkline` and `cellColourScale`.

A `cellSparkline` case (ADR-0956) lists `values`, numbers and `null` for a missing one, and the `options` as the Script Core
takes them. `is` is the drawing's paths, or `none` is true where there is no drawing. `refused` is the kind of refusal. A
long list is written with `zeros`, how many numbers of zero, and `but`, the numbers that stand at an index in place of one;
`points` is then how many points the drawing's line has, and `holds` a part of its path.

A `cellColourScale` case (ADR-0957) has the scale's `points`, each `at` and `colour`, and in `of` one entry a number asked:
`[number, fill, text colour]`, with `null` for a missing number and for no paint. `refused` is as above, of the points, or of
the number `asked`.

## `operand`

What a filter condition's typed value reads as under a culture, and the text a value reopens in (ADR-0023,
ADR-0370 section 10): C#'s `FilterPanelChoices.ReadOperand`, `OperandText` and `RefusalText`, and the Script
Core's `chrome/operand-reading.ts`. Every case names its `culture`, a BCP 47 tag or `invariant`.

| Field | Meaning |
|---|---|
| `type`, `dateType`, `text` | A reading: the column's type (and a Date column's date type, `dateTime` unless given), and the text typed |
| `reads` | The value it reads as, written as a query case writes a value, a number as `{"number": decimal text}`; `null` for no value (empty text) |
| `refused` | Or the refusal's kind: `notReadable`, `readsTwoWays` or `notTheColumnsDateForm` |
| `readings` | For `readsTwoWays`, the two readings: a number's in the culture and as the invariant culture reads it, a date's month first and day first |
| `read` | For `notTheColumnsDateForm`, the date the text read as |
| `says` | The built-in refusal's words, whole |
| `operandText`, `is` | A reopening: the value, and the text it reopens in |
| `readsBack` | The column type the text is read back as, to the same value |

## `find` and `replace`

The reference Find step (ADR-0055) and the reference Replace All (ADR-0332), the rules `GridSource.from`
answers with and a remote source is held to, run by `dotnet/tests/ExGrid.Tests/Cases/FindCaseTests.cs` against
`GridFind.Step` and `GridReplace.Plan` and by `packages/core/test/find.test.ts` against `findStep` and
`planReplace`. The file names its `columns` and its `rows`, each row the texts of its cells in that order:
what a Find matches, the displayed text, or what a Replace matches, the entry. A request is written
`{"text", "from", "backward", "matchCase", "wholeCell", "scope", "columns"}`, and a Replace All's adds
`"replacement"` and `"editable"`; a flag left out is off, `columns` and `editable` are the file's columns,
`from` and `scope` none.

A `find` case lists `steps`, each `{"find": request, "is": [row, column]}`, `null` for nothing found.

A `replace` file also names its `numberColumns`, whose write refuses a text that does not read as a number
(an optional `-`, digits, and an optional `.` and digits) as `not a number`; every other write sets the
text. A case may give its own `rows`, repeat them `repeat` times, and read them under the version `readIn`
(0 unless given; the request's `version` is 0 unless it names one). It says what the plan `is`: any of
`count`, `version`, `refused` (`[row, column, message]`, `null` where the column is not Editable),
`changes` (`[row, values]`, each rewritten row by its place and its new texts) and `changeCount`; or how it
is refused, with `throws` and `saying`. `"writeInPlace": true` makes a write that hands back the row it was
given.

## `summary`

The reference Selection Summary (ADR-0130) and the exact arithmetic it sums in (ADR-0350 section 16), run by
`dotnet/tests/ExGrid.Tests/Cases/SummaryCaseTests.cs` against `GridSummary.Of` and by
`packages/core/test/summary.test.ts` against `summaryOf`. The file names its `columns`, and its `rows`, each
the values of its cells in that order, written as a `query` case writes them; a case may give its own of
either, and repeat its rows `repeat` times. A number is read as the Script Core reads one: a JSON number as C#
converts a double to a decimal, a double only where no decimal holds it, and `{"bigint": text}` exactly, as
an integer of any width.

`ask` is the request, `{"ranges", "columns", "figures"}`: the ranges as a list of ranges, the file's columns
unless it names its own (a name the file does not have is a column with no value, an Action Column), and the
figures by name (`average`, `count`, `numericalCount`, `min`, `max`, `sum`). `is` names every figure the
answer holds, and no other, each `"empty"`, `{"exact": text}` (the decimal, written without trailing zeros),
`{"double": number}` (a figure in Excel's arithmetic, a string where JSON cannot hold the number) or
`{"error": name}` (`divideByZero`, `notANumber`, `errorAmongValues`). `texts` gives the text a figure is shown
with where no format applies.

## `aggregation`

The eleven Aggregations' one definition (ADR-0060, ADR-0130, DA-18), under `data/`. A case is a set of `values`, each
`{"exact": "1.5"}` (an exact number), `{"double": 0.1}` or `{"double": "Infinity"}` (a number in Excel's double),
`"other"` (a value that is not a number: text, a Boolean, a date) or `"error"` (an error value), and `is`, what each
of the eleven answers: `"empty"`, `{"error": "divideByZero" | "notANumber" | "errorAmongValues"}`, `{"exact": "…"}` or
`{"double": …}`. xUnit runs them against ExGrid.Data's `AggregateAccumulator` (and writes `is` with
`EXGRID_WRITE_DATA_CASES=1`), Vitest against `@ex-grid/data`'s, and through the two products that answer by it: the
Selection Summary's six figures, which show nothing for a figure that reads numbers where no value is one
(`packages/core/test/summary-aggregation.test.ts`), and a cell of ExPivot's engine, for the cases without an error
value (`packages/pivot-engine/test/aggregation-cases.test.ts`).

## `decimalArithmetic`

A decimal's sum, product and quotient as .NET's `decimal` answers them (ADR-0802), under `data/`: 28 places and 96 bits,
rounded once, half to even. A case names its `operation` (`sum`, `product` or `quotient`), its `pairs`, each two decimals as
text, and `is`, the answer to each pair: a decimal without trailing zeros, or `null` where it is too wide for a `decimal`.
**.NET writes the answers and nobody types one**: `dotnet/tests/ExGrid.Data.Tests/Cases/DecimalArithmeticCaseTests.cs` holds
the runtime to the file, and writes `is` with `EXGRID_WRITE_DATA_CASES=1`. Vitest holds `@ex-grid/data`'s own arithmetic to it
(`packages/data/test/decimal-arithmetic-cases.test.ts`).

## `formatCode`

An Excel number format code in the invariant spelling, as a grid built from a source's shape reads it
(ADR-0342, ADR-0120), under `shaped/`: run by `dotnet/tests/ExGrid.Tests/Cases/FormatCodeCaseTests.cs` against
`FormatCode` and by `packages/core/test/format-code.test.ts` against the Script Core's `FormatCode`. A case
names its `code` and either `refused`, the reason whole (the phrase that completes "the format code …"), or
`isDate` and `texts`, each a `value`, the `locale` it is written in (`invariant` or a BCP 47 tag, ADR-0370
section 10) and the text it `is`. A value is written as a Snapshot holds it: a JSON number a double,
`{"decimal": text}` a decimal, `{"integer": text}` a long and a bigint, `{"double": text}` a double JSON cannot
hold (`"NaN"`, `"Infinity"`), `{"date": text}` a DateTime and a Date's ticks. A Held Culture's separators and
the names a date code shows are the Culture Table's (ADR-0510), which both platforms read their copy of; the
cases named for ADR-0510 are written under cultures whose conventions differ between versions of ICU.

## `viewStateJson`

The View State's JSON and a Query's (ADR-0207), under `view-state/`: run by
`dotnet/tests/ExGrid.Tests/Cases/ViewStateJsonCaseTests.cs` against `GridViewStateJson`, `GridViewState` and
`GridQuery`'s equality, every case under the run's culture, de-DE and th-TH, and by
`packages/core/test/view-state-json.test.ts` against the Script Core's `GridViewStateJson`, `GridViewState` and
`sameGridQuery`. The file names the grid's `columns`, the names a View State is read against and read back
against. A case does one of these:

- `read` (or `readQuery`): JSON text, read. Either `writes`, the text the writer writes for what was read (which
  reads back equal to it), or `refused`: the `path` the refusal stands at (`$.columns[0].width`, as C#'s
  `JsonException.Path` says it; `null` where it names none) and the message whole, `says`, or a part of it,
  `saying`, where the rest is the platform's own words about text that is not JSON.
- `write` (or `writeQuery`): a View State (or a Query) built from the case, written. Either `writes`, the text
  byte for byte, which reads back equal to what was built and is written again as the same text; or `refused`,
  its `kind` (`argument`, `outOfRange`, or `notSupported`: C#'s `NotSupportedException`, the Script Core's
  plain `Error`) and optionally `saying`.
- `of`: `{"columns", "pinnedColumnCount", "sorts"}`, the View State a grid is shown under, each column a `name`
  and optionally a `width`; `writes` or `refused` as for `write`.
- `construct`: a View State built from the case, which making it refuses; `refused` as for `write`.
- `equal` (or `equalQuery`): two built View States (or Queries), and whether they `is` the same.

A built View State is `{"columns", "sorts", "filter"?}`, written as the JSON form writes it: each column
`{"column", "width", "pinned"}`, a width `"Auto"` or a number of pixels; each sort level `{"column",
"direction"}`; the filter `{"columns", "opaque"?}`, each column's spec `{"combinator"?, "clauses"}` (And where
it names none), each clause `{"operator", "value"?, "values"?}`, and an operand `{"type", "value", "kind"?}` with
the value's text, which each runner reads with its own platform's parse. A built Query is `{"range", "sorts",
"filter"?}`, `"range": "default"` being a range left at its default. `null` builds a missing part, and a number
where a name belongs the enum value no name names.

## `calls`

The general kind, for logic that is a value and its members: geometry, metrics, widths. The file names
its `subject`, the type a case makes, and may give `defaults`, arguments every case starts from. A case
makes the subject with `"create": {name: value, …}`, the defaults with its own arguments over them,
named as the Script Core's options object and the C# constructor's parameters both name them; with
`"via": "factory"`, through that static factory instead. A case refused at its creation says so with
`"throws"` (and may add `"saying"`) and checks nothing after it. A case with no `create` checks only
statics.

`"expect"` is a list of checks, each naming one member, as the Script Core spells it (C# spells it with a
capital):

| Check | Reads |
|---|---|
| `{"get": "member"}` | A property of the subject |
| `{"call": "member", "args": [ … ]}` | A method of the subject, with the arguments in order |
| `{"call": "member", "args": {name: value, …}}` | A method taking named arguments: the Script Core's options object, and the C# parameters of those names |
| `{"static": "member"}`, with or without `"args"` | A static property or method of the subject's type; where C# has a static class (`OverflowRules`), the Script Core's functions of that module |

and says what it answers:

| Key | Meaning |
|---|---|
| `is` | The answer: a value, or `null` for none. An object is compared by every key, as it serialises in C# (camelCase) and as its own properties in TypeScript; a key one side leaves out is `null` there |
| `near` | With `is`, how far a number may be from it, where the arithmetic is not exact in both languages |
| `atLeast`, `atMost` | Bounds a number holds, inclusive, in place of `is`: where the fact is a bound (a default estimate covers a measured width), not a value |
| `has`, `lacks` | Members a list or set holds, and members it does not, in place of `is`: where the fact is membership (a key claimed or not), not the whole list |
| `throws`, `saying` | The refusal, and text its message holds in both languages |
| `then` | Checks on the answer, as the subject of each |

The strings `"Infinity"`, `"-Infinity"` and `"NaN"` are numbers wherever they stand in a `calls` case,
argument or answer: the Script Core's runner has no parameter types to tell text from a number by, so a
case cannot pass or expect them as text, and the C# runner refuses one that passes them to a string.

An argument may be another subject, `{"new": "Subject", "with": {name: value, …}}` (and `"via"`), made as a
case makes one: a `CellTextMetrics` passed to `OverflowRules.decide`, a `GlyphWidthTable` to
`withGlyphWidths`. With `"after": [{"call": name, "args": […]}, …]` the subject is what those calls answer
in turn, each on the answer before it: an `AutoWidth` that has observed a width, passed to
`resolveWidthPx`. An array passed where C# takes a tuple, or a list of them, is read element by element. A tuple answered is
the array of its elements, as the Script Core answers one. A menu's command is written `{"id", "enabled"}`,
what a menu's keys read of it; a case never runs one. A range, given or answered, is its four numbers, `{"topRow", "leftColumn",
"rowCount", "columnCount"}`, and a Reference colour its place in the palette, a number.
A member of a closed vocabulary, a C# enum and a union of strings in the Script Core, is written as its name in camelCase
(`"stale"`). A case passes a number in its place only to show a value cast in from outside the vocabulary refused, and
then one that names no member: C# would read a small one as the member at that place.
A case reads what the core's own code reads: in C#, public and internal members, never private ones;
in the Script Core, a module's exports.

The runners find members by name (`dotnet/tests/ExGrid.Tests/Cases/CallCaseTests.cs` by reflection,
`packages/core/test/calls.test.ts` from its table of subjects), so a misspelt member fails the case, as
does a check that says neither `is` nor `throws`, and a case that checks nothing.

## `chart`

ExChart's layout (ADR-0370, section 2): scales, ticks, Thinning, each Series Kind's steps and gaps, the
scene and its legend, what its tooltip, its summary and its files say, the fits and interpolations a
Consumer hands in, and the 3D surface, its slices and its mesh. Every file of `chart/` is of this kind, run by `dotnet/tests/ExChart.Engine.Tests/Cases/ChartCase.cs`
and `packages/chart/test/chart-case.ts`. A file may say `near`, how far a number may be from what a check
expects in every case of the file, and `definitions`, named definitions a case refers to by their name.

A case names one operation, or several under `"build": {name: operation}`, each answer then read under
its name. An operation is one key, beside a `definition` or a `surface` where it reads one; with none, the
answer is the definition or the surface itself:

| Operation | Answers |
|---|---|
| `"scene": {metrics, view, style, independentScales, legend}` | The laid-out chart (`ChartScene.Build`, `buildScene`) |
| `"drawing": {axis, series, from, to, pixels, quotes}` | What one series draws, in the axes' units |
| `"thin": {drawing, toPixel, pixels}` | The drawing thinned to the pixels, and what each thinned pixel held |
| `"through": {source, drawn, kept}` | A Chart Source's thinned pixels carried through a drawing's own (ADR-0344) |
| `"tenor": years`, `"nice": [min, max(, target)]`, `"steps": [min, max, step]`, `"decades": [min, max]`, `"logSteps": [min, max]` | The tick arithmetic; `nice` answers `[min, max, step]` |
| `"fit": {ticks, angle, map, textWidth, lineHeight, gap}`, `"horizontal": {axis, style, from, to, points, map, textWidth, lineHeight}` | The horizontal ticks, a label left out where it would touch its neighbour |
| `"candles": {series, from, to, period}` | A Price Range's candles merged into a period |
| `"legendMembers": key` | The series a legend entry stands for |
| `"appearance": {colourSlots}` | `[looks by series, whether colours repeat]` |
| `"format": {format, value}` | A number written as the engine writes it with that .NET format (`0.####`, `0.###`, `0.##`, `0.00`, `R`, `G3`, `N0`) |
| `"mesh": {}` | What the surface's 3D entry draws (`SurfaceMesh.Of`, `surfaceMesh`) |
| `"slice": {axis, value}`, `"slicePath": {axis, value}` | A slice as a 2D chart (`null` where the surface holds no such slice), and its line on the surface |
| `"reading": {metrics, view, style, independentScales, legend, at}` | The tooltip of the scene laid out with the same keys as `scene` (ADR-0270): `at` is `{position, panel, pointerY}` (`ChartReadings.At`, `readingAt`), `{mark}`, an index into the scene's marks (`OfMark`, `readingOfMark`), or `{edge}`, an index into its edge marks (`OfEdge`, `readingOfEdge`). Its `metrics` and `view` are always written, `{}` for the whole chart |
| `"summary": {metrics, view, style, independentScales, legend, title, description}` | What a screen reader says of that scene (`ChartSummary.Of`, `chartSummary`, ADR-0275) |
| `"figures": {metrics, view, style, independentScales, legend}` | The key figures an AI is told of each visible series, a list of lines (`ChartSummary.Figures`, `chartFigures`, ADR-0761) |
| `"indicator": {of, kind, periods, width, fast, slow, signal, smoothed, restarts}` | An Indicator of the series `of` (ADR-0940; `Indicator.Rsi` and its siblings, `indicatorOf`), by its `kind` and the numbers that kind takes. Answers `{name, series, referenceLines, panelHeights, note}`, each series as a definition holds it, or `throws` `argument` for one that cannot be computed |
| `"priceForm": {of, kind, box, reversal, read}` | A Price Form of the series `of` (ADR-0943; `PriceForm.Renko` and its siblings, `priceFormOf`), by its `kind` and what that kind takes. Answers `{name, series, note}`, the series as a definition holds it, or `throws` `argument` for one that cannot be made |
| `"marketDepth": {id, name, bids, asks, within, formatCode}` | The depth of an order book (ADR-0944; `MarketDepth.Of`, `marketDepthOf`), each side a list of `[price, quantity]`, a quantity `null` where it is not known. Answers `{series, referenceLines, note}`, each series as a definition holds it, or `throws` `argument` for a book that cannot be added up |
| `"curve": {method, x, y, degree, space, at}` | A fit a Consumer calls (ADR-0291): `method` `leastSquares`, `theilSen` or `polynomial`, which alone reads a `degree` (`Fit.LeastSquares`/`TheilSen`/`Polynomial`, `fitLeastSquares`/`fitTheilSen`/`fitPolynomial`), over the points `x` and `y`, each a list of numbers or a run `{"run": {count, from, step}}`, in the `space` `linear`, `logY` or `logLog`, the method's default where it names none. Answers the fitted curve, or, with `at`, a list of positions, its value at each (`null` outside the range it was fitted on) |
| `"interpolate": {method, x, y, z, points, triangles, at}` | An interpolation a Consumer calls (ADR-0257): `method` `linear` or `naturalCubicSpline`, through the points `x` and `y`; `bilinear`, on the grid `x`, `y` and its rows `z` (`null` a missing value); or `triangles`, on the `points` `[x, y, z]` and the `triangles` `[a, b, c]` (`Interpolate.Linear`/`NaturalCubicSpline`/`Bilinear`/`Triangles`, `interpolateLinear`/`interpolateNaturalCubicSpline`/`interpolateBilinear`/`interpolateTriangles`). Each method reads only its own keys. Answers the interpolant, or, with `at`, its value at each position (a curve) or each point `[x, y]` (a surface), `null` where it has none |
| `"sourceThin": {table, query, version}` | The reference Chart Source over one of the file's `tables` (ADR-0344; `ChartSource.Thin`, `thinChartData`): `query` is `{data, x, y, values, from, to, pixels}`, every key written, `from` and `to` `null` for the data's own ends. Answers `{version, rows, thinned}`, each kept row `{x, y}` as numbers, a date by its day number and `y` `null` for a gap, and what each thinned pixel held. A refusal of a row's value is `chartSpecRefused` |
| `"csv": {form, metrics, view}` | The files (ticket 07): `form` `long` or `wide` answers the CSV, byte-order mark first (`ChartCsv.Long`/`Wide`, `chartCsvLong`/`chartCsvWide`), and `table` the `{header, rows}` "View as table" shows (`WideTable`, `chartTable`) |

A definition, an axis and a series are written as the Script Core's options objects name them, each key
optional where the options' is; a series that leaves out `kind` declares none, a fit's series is
`{id, name, curve}`, its curve written as the `curve` operation writes one without `at` (`FittedCurve.Series`,
`FittedCurve.series`), and an interpolated curve's series is `{id, name, interpolant}`, written as the
`interpolate` operation writes a curve without `at` (`Interpolant1D.Series`, `Interpolant1D.series`). A position is a number or
`{"date": "yyyy-MM-dd"}`, read as its day number from 0001-01-01. A value is a number or `null`, a gap. A
point is `[x, y]`, `[x, y, name]`, `{x, y, name, row}`, or a generated run, `{"generate": {count, x:
{from, step}, y, name, at}}`, whose `y` is a number, `{"line": [a, b]}` (a + b·i), `{"sin": d}` (sin(i/d))
or `{"mod": m}`, and whose `at` sets the values of single points by index. A `sampler` is `{from, to,
value}`, `value` `{"line": [a, b]}` or `{"split": [at, below, from]}`, and the positions it was asked at
are recorded under the series' id. Rows of a Price Range are `[x, open, high, low, close(, volume)]`, or
`{"weekdays": {count, from, volume, withoutOpen, set}}`, a fixed walk from 100 on weekdays from Monday
2026-01-05. A map from a position to a pixel is `{scale | over, offset}`, and a text width
`{"perCharacter": n}`.

A surface is one of five forms, each with `zTitle`, `zFormat`, `zScale` and `centre` where it names them:
a grid, `{x, y, z, method, interpolated, notes}`, whose axes are `{title, values, scale, format}` and
whose `z` is its rows, one a `y` value; points on a grid, `{points: [[x, y, z]], xTitle, yTitle}`; a
Consumer's triangles, `{nodes: [[x, y, z]], triangles: [[a, b, c]], xTitle, yTitle, xScale, yScale,
notes}`; a sampled function, `{sampled: {method, x: [from, to], y: [from, to], z, samples, xScale,
yScale}, xTitle, yTitle}`, whose `z` is a number or `{"plane": [a, b, c]}` (a + b·x + c·y); or a surface
interpolant sampled, `{interpolant, xTitle, yTitle, samples, xScale, yScale}`, its `interpolant` written as the
`interpolate` operation writes a surface without `at` (`SurfaceDefinition.Sampled(Interpolant2D, …)`,
`Interpolant2D.surface`). An axis'
value is a string or a number. A format is `{prefix, suffix, places}`, the value written with `places`
fixed places or, without them, invariantly.

`expect` is a list of checks. A check reads one thing, transforms it, and asserts:

| Key | Meaning |
|---|---|
| `at` | A path: dot-separated, from the check's scope, or from the whole answer when it starts `$.`. A segment is a property, an index (negative from the end), `length`, or `[key=value]`, the one element of a list whose key holds that value |
| `yOf: [panel, side, value]`, `positionAt: pixel` | The height of a value on a panel's vertical axis, or the position under a pixel across, of the scene `of` names (the case's own by default) |
| `asked` | The positions a sampled series was asked at |
| `where`, `sortBy`, `map`, `differences`, `sum`, `count` | Applied in that order: the elements matching an object, sorted by a path, each element's path, the gaps between neighbours, their sum, how many there are |
| `is`, `isNot` | The value, compared deeply, numbers within `near` |
| `above`, `below`, `atLeast`, `atMost` | Bounds, against a number or a reference `{at \| yOf \| positionAt, of, times, plus}`, worth v × times + plus |
| `sameAs`, `differsFrom` | Another path's value |
| `has`, `lacks`, `mentions` | An element matching an object, or text a string holds; a string element holding the text |
| `empty`, `evenlySpaced`, `startsWith` | A list with nothing in it; numbers with equal gaps; a string's start |
| `each`, `then` | Checks on each element, or on the value, as their scope |

An answer is compared as the JSON it serialises to: in C#, its public properties in camelCase, an enum by
its camelCase name and a tuple as an array; in TypeScript, its own properties and a class's getters, a map
as an object and a bigint as its number. A property the Script Core leaves out where it is absent reads as
`null`, as C#'s does.

### The Chart Spec reader: `spec`

The Chart Spec read against tables named by Data Handle ([ADR-0320](../../docs/adr/0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md);
ADR-0370, section 3: the reader stays in C# for a .NET host, and `readChartSpec` reads it in TypeScript),
in the `spec*.json` files of `chart/`. A spec case is one of its own, with no other operation beside it:

| Key | Meaning |
|---|---|
| `spec` | The spec as an object, written again as JSON by the runner: C# reads the file's text of it, TypeScript writes it out, so a number's spelling (`1.0`) and an order of members a whole-number name would change are not kept |
| `specText` | The spec's text as it is, in place of `spec`: text that is not JSON, or a spelling the reader reads |
| `tables` | Tables by Data Handle, each an object of its columns in order, each column a list of values. The file's `tables` are every case's; a case's own take the place of the file's of the same handle |
| `refused` | `{path, message}`: the spec is refused at that path in exactly those words. A message that quotes the platform's own JSON parser, which .NET and JavaScript word differently, is held to `{path, startsWith}`, the spec's own words before it |
| `expect` | The checks above, on `{title, definition, surface}`: the one the spec is not is `null`, and a surface's `definition`, which throws, is `{"refused": "invalidOperation"}` |

A case with `sources` reads its spec through Chart Sources instead (ADR-0344; `ChartSpec.ReadAsync`,
`readChartSpecThrough`), each over one of the tables and answering as the reference does; it takes `spec`,
`tables`, `refused` and `expect` as above:

| Key | Meaning |
|---|---|
| `sources` | `{pixels, from, to, versions}`: the pixels asked for, the range's ends where the case narrows it, and for each table asked, the versions its source answers with, one a question, in turn |
| `refused` | `{path, message, asked}`: the refusal, and how many questions were asked before it, 0 for one refused before any source is asked |
| `expect` | The checks above, on `{title, definition, asked, versions}`: each question asked, written as `sourceThin`'s `query`, and the version each Data Handle was read at |

A table's value is `null`, a text, `true` or `false`, a number (C#'s `double`), or `{"decimal": "1.25"}`
(C#'s `decimal`; TypeScript's Snapshot decimal, so it is written without a trailing zero after the point),
`{"integer": 3}` (C#'s `long`, TypeScript's `bigint`), `{"date": "yyyy-MM-dd"}` (`DateOnly`,
`Temporal.PlainDate`), `{"dateTime": "yyyy-MM-ddTHH:mm:ss"}` (`DateTime`, `Temporal.PlainDateTime`) or
`{"double": "NaN" | "Infinity" | "-Infinity"}`. A column's name is never a whole number, whose place among
an object's keys JavaScript would move.

## `chartSnapshot`

A Snapshot read as a Chart Spec's table (ADR-0322), under `chart-snapshot/`: ExChart's `SnapshotChartData` and
`@ex-grid/chart`'s `snapshotChartData`. A case's `csv` is read under its `schema`, whose columns have a `name` and a `kind`.
It then holds one of two things:

| Key | Holds |
|---|---|
| `table` | What the table hands out: its `version` as text, its `columns` in order, how many `rows` it has, and the `values` of each column, a value a row. A date is written as a CSV writes one, without a time at midnight; a decimal and a whole number as text, a decimal without the zeros its scale keeps; a missing value as `null` |
| `spec` and `answer` | A Chart Spec whose data is `"rates"`, the table's Data Handle, and what the tool answers: `accepted` and its `text` |

## `arrowRead`, `arrowShape` and `arrowWrite`

The Snapshot as Apache Arrow ([ADR-0065](../../docs/adr/0065-a-snapshot-travels-as-apache-arrow.md), ADR-0370
section 3), under `arrow/`: xUnit runs them against ExGrid.Data.Arrow
(`dotnet/tests/ExGrid.Data.Arrow.Tests/Cases/ArrowCaseTests.cs`) and Vitest against `@ex-grid/data`
(`packages/data/test/arrow-cases.test.ts`). These cases are not the Script Core's: they hold the two
Snapshot packages to one reading of the same bytes, and both stay.

| Directory | Holds |
|---|---|
| `streams/` | Arrow streams and files written by pyarrow, a third reader and writer, from `make_streams.py`: each type of ADR-0065's table, each type outside it, each refused value, and bytes cut short or not Arrow at all |
| `producers/` | Streams other producers wrote (pyarrow, Polars, DuckDB), from `producers/make_streams.py` |
| `written/` | What `@ex-grid/data` writes for each `arrowWrite` case, which the C# runner reads back. `EXGRID_WRITE_ARROW_CASES=1 npx vitest run` in `packages/data` writes them; otherwise the Vitest runner holds the writer to them byte for byte |

An `arrowRead` case names its bytes, `"stream": "streams/…"`, and says either what they read as or how
they are refused:

| Key | Meaning |
|---|---|
| `expect` | The Snapshot: `version`, `recordKey` (`null` for none), and `columns`, each with its `name`, `caption`, `kind` and `values` (one a row, `null` for a Blank), and a Text column's `dictionary` in the order values first appear |
| `refused` | The refusal: `message`, whole, or `saying`, text it holds where the two packages word the rest apart (a hint naming a .NET or a browser API); and the `row` (1-based) and `column` it names, `null` when it names none, and the Record Key as `key` when it names one |

A value is written by its kind: Text a string, or `{"utf16": "…\\uXXXX…"}` for text no JSON reader takes
(a lone surrogate); Decimal its canonical text (`"-0.0001"`); Double a number, `"Infinity"`, `"-Infinity"`,
or `{"bits": "7ff8000000000000"}`, its IEEE 754 bits, which a double is compared by; Integer a number, or
a string past 2^53; Date `"2026-09-30"`, or `"2026-09-30T12:00:00"` with up to seven places after the
second and none of them trailing zeros; Boolean `true` or `false`.

An `arrowShape` case names a stream and gives its `shape`, each column's `name` and `kind`, or the
`refused` a read of the shape meets. An `arrowWrite` case gives a `snapshot` in the same form as
`expect`, without the dictionary, and either `refused`, or `expect` — each of the written schema's
`fields` with its `name`, Arrow `type` as Arrow's tools print it and `caption` (`null` when none is
written), and the schema's `metadata` whole — and `written`, the path of what `@ex-grid/data` wrote.
Each runner writes the Snapshot, holds the schema to `expect`, reads it back as the Snapshot it was, and
reads `written` the same way.

## `unpack`

What LZ4, ZSTD, Snappy and GZIP packed, unpacked ([ADR-1000](../../docs/adr/1000-a-file-packed-with-lz4-or-zstd-is-unpacked-by-the-package-itself.md),
[ADR-1008](../../docs/adr/1008-a-parquet-file-is-read-into-a-snapshot-by-the-package-itself.md)), under `compression/`: xUnit runs them against ExGrid.Data.Arrow (`dotnet/tests/ExGrid.Data.Arrow.Tests/Cases/UnpackCaseTests.cs`)
and Vitest against `@ex-grid/data` (`packages/data/test/unpack-cases.test.ts`); both stay. `packed/` holds the
bytes, which the codecs' own libraries packed (`make_files.py`).

A case names its `codec` (`zstd`, `lz4Frame`, `lz4Raw` for a block with no frame, `snappy` or `gzip`), its `packed` bytes and the `size` the file around them says they unpack to, and gives
the `sha256` of what they are, or `refused`, the reason.

## `changeBatch`

A Change Batch applied to a Snapshot ([ADR-0064](../../docs/adr/0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md),
[ADR-0067](../../docs/adr/0067-live-data-a-change-batch-makes-the-next-snapshot-and-expivot-folds-it-in.md), ADR-0370 section 5), under `data/`: xUnit runs them
against ExGrid.Data (`dotnet/tests/ExGrid.Data.Tests/Cases/ChangeBatchCaseTests.cs`) and Vitest against `@ex-grid/data`
(`packages/data/test/change-batch-cases.test.ts`). These are not the Script Core's either, and both stay. The C# runner
writes the answers: with `EXGRID_WRITE_DATA_CASES=1`, `dotnet test tests/ExGrid.Data.Tests`, run in `dotnet/`, writes what ExGrid.Data
answers into each batch's `expect`. It runs every case under three storages (one segment; segments of four rows; segments
of four that compact after every batch), and they must answer alike, because how a version is stored is ExGrid.Data's own.

A case gives a `snapshot`, in the form of an `arrowWrite` case's, and its `batches`, each applied to the case's Snapshot,
or with `"on": "previous"` to the version the step before made, or with `"on": n` to the version step `n` made. A batch
names `added` and `changed` records, each `columns` with a `name`, `kind` and `values` and no Record Key (a batch's records
carry no captions: the next version keeps the Snapshot's), and `removedKeys`: a string is a Text key, a number an Integer
key, `{"integer": "…"}` an Integer key past a double's exact integers; a number that is no integer, or `null`, is there to
be refused. A key a batch leaves out is a part it does not have.

Its `expect` is what the batch made: the next version's `version`; `removed`, the rows of the version before it no longer
holds, and `added`, the rows of the next it did not hold, each by its place in its version's order, ascending; and `after`,
each column's `name`, `caption`, `values` and, for Text, its `dictionary`, which keeps the version before's codes and only
grows. A refused batch is `{"refused": {message, row, column, key}}` as an `arrowRead` refusal is, or `{"refused":
"argument"}` where the batch itself cannot be made (`ArgumentException`, `TypeError`). Each runner also holds, at every step,
that the version a batch was applied to still reads as it did, and ADR-0067's fold: the rows the next version holds that
the batch did not bring are the rows of the version before less those it removed, in their order.

## `csvRead`

A CSV read under a declared Schema ([ADR-0064](../../docs/adr/0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md),
ADR-0370 section 3), under `data/`: xUnit runs them against ExGrid.Data (`dotnet/tests/ExGrid.Data.Tests/Cases/CsvReadCaseTests.cs`)
and Vitest against `@ex-grid/data` (`packages/data/test/csv-read-cases.test.ts`). These are not the Script Core's either,
and both stay. The C# runner writes the answers, with `EXGRID_WRITE_DATA_CASES=1`, as for `changeBatch`; it reads every
file under a mebibyte twice, through its default buffer and through one of sixteen bytes filled five at a time, and both must
answer alike, because how the bytes arrive is ExGrid.Data's own.

A case gives a `schema`, written as `@ex-grid/data`'s `CsvSchema` is (`columns`, each with its `name` and `kind` and any
of `header`, `position`, `caption`, `culture` as a language tag, `decimalPoint`, `thousandsSeparator`, `dateFormats`,
`trueText`, `falseText` and `blankText`; and any of `separator`, `hasHeader`, `encoding`, `quote`, `skipLines`, `comment`,
`skipEmptyLines`, `blankText` and `recordKey`), a key left out being one the Schema leaves out; and a `file`, a list of pieces
joined in order: a string is its UTF-8 bytes, `{"hex": "ef bb bf"}` the bytes written, `{"base64": "H4sI…"}` the bytes it
holds (a file packed with gzip), `{"utf-16le": "A\n"}` and `{"utf-16be": "A\n"}` the string's UTF-16 without a mark, and
`{"repeat": "1\n", "times": 1500}` the string's UTF-8 bytes that many times.

Its `expect` is the Snapshot read, its `rows`, `recordKey` (`null` for none) and `columns`, each with its `name`, `caption`,
`kind`, `values` written as an `arrowRead` case writes them, and a Text column's `dictionary`; or `{"refused": {message,
row, column}}`, the `SnapshotException` or `SnapshotError` whole; or `{"refused": "argument"}` for a Schema refused before a
byte is read (`ArgumentException`, `TypeError`). A reading the Script Core refuses where .NET reads it (a calendar other
than the Gregorian or the Thai Buddhist, a standard date format in a culture, `U`, the era) is not a shared case; Vitest holds
it in `csv-read.test.ts`.

## `exportCsv` and `exportXlsx`

An Export Table written as a file ([ADR-1004](../../docs/adr/1004-a-table-leaves-the-grid-as-csv-or-xlsx-by-functions-the-application-calls-over-its-own-source.md)),
under `export/`: `csv.json` run against ExGrid.Data (`dotnet/tests/ExGrid.Data.Tests/Cases/ExportCsvCaseTests.cs`) and
`@ex-grid/data` (`packages/data/test/export-csv-cases.test.ts`), `xlsx.json` against ExGrid.Data.Xlsx
(`dotnet/tests/ExGrid.Data.Xlsx.Tests/Cases/ExportXlsxCaseTests.cs`) and `@ex-grid/data-xlsx`
(`packages/data-xlsx/test/export-xlsx-cases.test.ts`). Both sides stay, for the reason `csvRead`'s do. The C# runners write
the answers, with `EXGRID_WRITE_DATA_CASES=1` and `EXGRID_WRITE_XLSX_CASES=1`, and nobody types one.

A case gives a `table`: its `columns`, each with its `name` and any of `header` and `shown`, the texts the column shows in
the order of the rows; its `rows`, each a list of values; and any of `headerTiers`, lines of `[label, first column, columns]`,
and `emphasised`, the numbers of the rows that stand out, from 1. A value is a JSON `null`, text, boolean or number, which is
a double, or an object for what JSON has no word for:

| Value | Is |
|---|---|
| `{"integer": "9007199254740993"}` | A `long`; a `bigint` |
| `{"decimal": "1250000.00"}` | A `decimal`; `{ mantissa, scale }` |
| `{"double": "NaN"}`, `"Infinity"`, `"-Infinity"`, `"-0"` | A `double`; a `number` |
| `{"date": "2026-09-30"}` | A `DateOnly`; a `Temporal.PlainDate` |
| `{"dateTime": "2026-09-30T12:00:00"}` | A `DateTime`; a `Temporal.PlainDateTime` |
| `{"offset": "2026-09-30T12:00:00+09:00"}` | A `DateTimeOffset`; a `Temporal.ZonedDateTime` of that offset |
| `{"time": "09:30:00"}` | A `TimeOnly`; a `Temporal.PlainTime` |
| `{"utf16": "a \\uD83D b"}` | The string, its `\\uXXXX` read as code units, for half of a surrogate pair |
| `{"repeat": "x", "times": 32768}` | The string that many times |

Its `options` are the writer's, as TypeScript names them. Its `expect` is `{"text": …}`, the whole CSV with its byte order mark;
`{"parts": …}`, the workbook's parts that hold what was asked, by their names; or `{"refused": {…}}`, the refusal, with the row
and the column it names.

## `jsonTableRead`

A JSON file of rows read under a declared Schema ([ADR-1007](../../docs/adr/1007-a-json-file-of-rows-is-read-under-a-declared-schema-in-three-layouts.md)),
in `data/json-table-read.json`: xUnit runs them against ExGrid.Data (`dotnet/tests/ExGrid.Data.Tests/Cases/JsonTableReadCaseTests.cs`), through two
buffers as `csvRead`'s, and Vitest against `@ex-grid/data` (`packages/data/test/json-table-read-cases.test.ts`). The C# runner writes the answers,
with `EXGRID_WRITE_DATA_CASES=1`.

A case gives a `schema`, written as `@ex-grid/data`'s `JsonTableSchema` is (`columns`, each with its `name` and `kind` and any of `member`,
`caption`, `dateFormats`, `epoch` and `optional`; and any of `layout` and `recordKey`), a `file` and an `expect`, both written as a `csvRead` case
writes them.

## `parquetRead`

A Parquet file read into a Snapshot ([ADR-1008](../../docs/adr/1008-a-parquet-file-is-read-into-a-snapshot-by-the-package-itself.md)), in
`parquet/parquet-read.json`: xUnit runs them against ExGrid.Data (`dotnet/tests/ExGrid.Data.Tests/Cases/ParquetReadCaseTests.cs`), from memory
and from streams that can and cannot be moved about in, and Vitest against `@ex-grid/data` (`packages/data/test/parquet-read-cases.test.ts`), from
bytes and from a `Blob`. Neither runner writes the answers. `make_files.py` writes the files and the cases together: the values are those it handed
to pyarrow, Polars, DuckDB, fastparquet or pandas, and a file none of them writes is made there byte by byte.

A case names its `file`, and may give the `columns` read, the `recordKey` and `maxUnpackedBytes`. Its `expect` is written as a `csvRead`
case's.

## `csvSuggest`

A Schema suggested from a CSV's first rows ([ADR-0064](../../docs/adr/0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md)
Q33, ADR-0370 section 3), under `data/`: xUnit runs them against ExGrid.Data (`dotnet/tests/ExGrid.Data.Tests/Cases/CsvSuggestCaseTests.cs`)
and Vitest against `@ex-grid/data` (`packages/data/test/csv-suggest-cases.test.ts`). Both stay, for the reason `csvRead`'s do.
The C# runner writes the answers, with `EXGRID_WRITE_DATA_CASES=1`, reading each file from a stream that hands over as much
as is asked of it, so the sample is the one a `Uint8Array` or a `Blob` gives the Script Core.

A case gives a `file`, written as a `csvRead` case writes one, and may give `options`, written as `@ex-grid/data`'s
`CsvSuggestionOptions` are (`rows`, `encoding`, `separator`, `quote`, `comment`, `skipLines`, `hasHeader`, and `culture` as a
language tag); a separator, an encoding or a quote neither package reads with stands for one refused. Its `expect` is the suggestion: the `schema`, written as a
`csvRead` case writes one with its `separator`, `hasHeader` and `encoding` stated, and the rest where it is not the default; `columns`, each with its `marks`,
`isUnclear` and `examples`, in the Schema's order; the file's `marks`, each a `doubt` (the `CsvDoubt` member in camel case)
and its `note`; `sampledRows`; and `isUnclear`. Or `{"refused": {message}}`, the `SnapshotException` or `SnapshotError`, or
`{"refused": "argument"}` for options refused (`ArgumentException`, `TypeError`, `RangeError`).

## `listSeparator`

`data/list-separators.json` is every culture's list separator as .NET gives it (`TextInfo.ListSeparator`), which a
suggestion takes to break a tie between two separators: a comma, a semicolon, or `null` for another. .NET on ICU keeps it in
a table of its own that `Intl` does not hold, so `@ex-grid/data` carries a copy (`listSeparatorOf` in `src/csv/culture.ts`).
xUnit holds the file to .NET (`ListSeparatorCaseTests.cs`, which writes it with `EXGRID_WRITE_DATA_CASES=1`) and Vitest holds
the copy to the file (`list-separators.test.ts`).

## `heldCultures`

`data/held-cultures.json` is the Culture Table (ADR-0510): under `cultures`, each Held Culture's number and date
conventions by its .NET name, with `invariant` for .NET's InvariantCulture, as .NET gave them on the runtime and
ICU named under `source`. It is written by `dotnet/tools/culture-table` (`dotnet run --project tools/culture-table
-- write ..`, from `dotnet/`) together with the two copies the engines read, and never by hand. xUnit holds the
C# copy to it by reading every Held Culture through `HeldCultures.Of` (`HeldCultureTests`), and Vitest holds
the Script Cores' copy, `@ex-grid/data`'s, to it (`packages/data/test/culture-table.test.ts`). A member's name is
the one `dotnet/tools/culture-table/CultureEntry.cs` gives it.

## `cultureConventions`

`data/culture-conventions.json` is a Consumer's own conventions for a Held Culture (ADR-0511). Under `written`,
each case names a `culture` (a Held Culture's name, or a name with conventions), the `conventions` given to it
and the name both platforms write for the result, `is`; `reads` holds members of the culture then read, which
each platform checks where it holds the member (`firstDayOfWeek`, `calendarWeekRule` and `shortestDays` are
C#'s alone). Under `read`, a `locale` is answered as the name `is`. Under `refused`, `conventions` are refused
with a reason that contains `because`; a case C#'s types cannot hold (a value of another kind, a member the
table does not have) is the compiler's there, and the same conventions carried in a name are under
`refusedNames`, where a `locale` is refused by both. Vitest runs it against `localeWith` and `heldCulture`
(`packages/data/test/culture-conventions.test.ts`), xUnit against `HeldCultures.With`, `NameOf` and `Named`
(`CultureConventionsTests`). The names were written by the Script Core; the C# side, written apart from it,
is held to them. A case of another kind may name such a culture wherever it names a locale: the Format Code's,
the CSV reader's and the pivot's cases named for ADR-0511 do, and their C# runners read the name with
`HeldCultures.Named`.

## `xlsxRead`, `xlsxWrite`, `xlsxReference`, `xlsxEscape` and `xlsxColor`

The `.xlsx` reader and writer ([ADR-0330](../../docs/adr/0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md),
ADR-0370 section 3), under `xlsx/`: xUnit runs them against ExGrid.Data.Xlsx (`dotnet/tests/ExGrid.Data.Xlsx.Tests/Cases/XlsxCaseTests.cs`)
and Vitest against `@ex-grid/data-xlsx` (`packages/data-xlsx/test/xlsx-cases.test.ts`). A reader and a writer of a file format
have no differential run, so these cases are what holds the two packages together, and both runners stay. The C# runner writes
the answers, with `EXGRID_WRITE_XLSX_CASES=1`. What a case cannot hold stays with its runner: how a stream that cannot seek is
copied, the cause a refusal carries, the memory, progress and cancellation of a large read, and where the writer meets its size
limit, which .NET meets as its `XmlWriter` flushes and the Script Core as it hands 64 KiB of a sheet to the zip.

Text in a case is a string, `{"utf16": "half \\uD800"}` for text JSON cannot hold, or a list of pieces joined in order, each
one of those or `{"each": "<row r=\"{i}\"/>", "from": 1, "to": 2000}`, written once for each number with `{i}` standing for
it; `{Main}` and `{Rel}` stand for SpreadsheetML's main and relationships namespaces. A key a list of cases calls optional
takes the API's own default when it is left out. An enumeration is written as its C# name with the first letter lowered
(`sharedString`, `tooManyCells`), and a colour's ARGB as eight hex digits (`FFC00000`).

**`xlsxRead`.** A case gives a `file`; any of `options` (`maxUncompressedBytes`, `maxCells`, `password`); `holds`, the aspects of the read
its answer writes (`workbook`, `sharedStrings`, `styles`, `theme`, `sheets`, `batches`, `comments`; `sheets` when it names none); and
`saying`, the words a refusal's message starts with where the rest is the platform's own (an XML or zlib error), written as
the answer's message. The file is one of:

| `file` | The file |
|---|---|
| `{"bytes": [pieces]}` | Bytes, as a `csvRead` file's pieces, or `{"base64": [lines]}` for a file another program wrote |
| `{"ole": [names]}` | An OLE compound file whose directory lists the names, four to a sector |
| `{"zip": [[name, text], …]}` | A zip of the parts, each UTF-8, deflated |
| `{"book": {…}}` | A workbook of one worksheet, `Sheet1`, laid out as the C# tests' `Fixtures.Book`: `sheet` (the part whole) or `sheetData` with any of `head` and `tail`, and any of `sharedStrings`, `styles`, `theme`, `metadata` and `workbook`, each a part related from the workbook part |
| `{"protected": file, "password": text}` | Any of these protected with the password (ADR-1006), which the runner does with its platform's own cipher |

A `protected` file takes any of `scheme` (`agile`, or `standard`, Excel 2007's), `hash` (`SHA512`), `keyBits`, `spinCount` (1,000, so
that a case is quick), `integrity` (`false`: no HMAC is written), `edits` (`[from, to]` pairs of text replaced in Agile's XML), `info` (the
`EncryptionInfo` stream's own bytes, as pieces), `sectorSize`, and `damage`: `package` (one bit of the encrypted workbook turned),
`length` (it says it is longer than it is), `chain` (its last sector is missing from the chain) or `circle` (its chain comes back to
its first sector). Its sectors lie in the file the other way round, so that a reader follows the chain. And a zip may take `"stored": true` (every part stored), `"damage": part` (that part's deflate stream begins with the reserved
block type) and `"lie": {"part", "declared"}` (that part's uncompressed size declared as `declared`).

Its `expect` is `{"refused": {reason, part, sheet, cell, message}}`, each missing one `null`, or an object of the aspects held:
`workbook` (`part`, `sheets` with each one's `name`, `sheetId`, `visibility`, `part` and `kind`, `activeSheet`, `date1904`,
`definedNames` with each one's `name`, `text`, `localSheet` and `hidden`, `hasTheme`, `hasMacros` where the workbook holds any
(ADR-1005), and `parts` in ordinal order);
`sharedStrings`, each `[text, rich]`; `styles` (`numberFormats` by id, `fonts`, `fills`, `borders`, `cellFormats`,
`indexedColors`), where a key at its default is left out and a colour is `{kind, value, tint, resolved}`, `resolved` being what
the workbook's theme and palette paint it; `theme`, the scheme's twelve colours; `sheets`, each `null` for a sheet that holds no
cells or its `columns`, `rows` (each `[row, style]`), `cells`, `otherElements`, `customRowHeights`, `hiddenRows`,
`frozenPanes` and, where any row has a height set by hand, `rowHeights` (each `[first, last, points]`), where the sheet merges cells,
`mergedCells` (each its range in A1) and, for those it could not read, `mergedCellsNotRead` (each the `ref` as the file writes it); `batches`, each sheet's `[cells, rows]` per batch; and `comments`, what each sheet says about its cells (ADR-0776):
`notes`, `threads` and `notRead`, each cell by its `at`. A cell is `{at, type, value}` with `text`, `formula`
(`{text}` with any of `kind`, `ref`, `si`, `dynamic`), `style` and `rich` where they are not their default; an element is
`{name}` with `attributes`, `children`, `text` and `cut` where it has them.

**`xlsxWrite`.** A case gives `steps`, taken in order on a writer made with its `options` (`styles`, as `styles` above with a
list left out taken from the default styles, `activeSheet`, `date1904`, `fullCalculationOnLoad`, `definedNames`,
`maxUncompressedBytes`); and may ask for `"parts": true`, the parts written, and `read`, the aspects of reading them back. A
step is `{"addSheet": name}` with any of `columns`, `visibility`, `frozen` (`[rows, columns]`, the panes its view freezes) and `rowHeights`
(each `[first, last, points]`), `{"write": cell}`, `{"writeAll": [cells]}`, `{"writeRow":
[row, style]}`, `{"addTable": table}`, `{"addPivotTable": {definition, cache}}` (each the text of its part's element, ADR-0889), `{"note": note}` or `{"commentThread": thread}` (as `comments` answers one, on the cell `at`, or at `[row, column]` for a place no sheet has), `{"mergeCells": [[firstRow, firstColumn, lastRow, lastColumn], …]}`, `{"flush": true}` or `{"complete": true}`; each writes to the sheet added last, and a
cell is written as an answer's is. Its `expect` is `create` (`null`, or how creating the writer threw, when nothing else
follows), `outcomes`, one per step, `null` or how it threw, as `{kind, message}` with `kind` one of the refusals above or
`{"kind": "refused", reason, part, sheet, message}`, and, where asked, `parts`, each `[name, text]` in the zip's order with its
line ends written as `\n` (`null` for a workbook never completed), and `read`.

**`xlsxReference`** gives a `place`, `[row, column]`, answered by its A1 text, or a `text`, answered by its `[row, column]` or
`false`. **`xlsxEscape`** gives `written`, answered by the text Excel's `_xHHHH_` escapes decode to. **`xlsxColor`** gives a
`color`, resolved through Office's theme or the `theme` it names and the default palette or the `indexedColors` it names, and
answered by its ARGB or `null`; or an `argb` and a `tint`, answered by the tint applied.

## `xlsxSnapshot`

A worksheet of an `.xlsx` read into a Snapshot under a Schema ([ADR-1002](../../docs/adr/1002-an-xlsx-worksheet-is-read-into-a-snapshot-under-a-schema-as-a-csv-is.md)),
under `xlsx-snapshot/`: xUnit runs them against ExGrid.Data.Xlsx (`dotnet/tests/ExGrid.Data.Xlsx.Tests/Cases/XlsxSnapshotCaseTests.cs`) and
Vitest against `@ex-grid/data-xlsx` (`packages/data-xlsx/test/xlsx-snapshot-cases.test.ts`). Both runners stay, for the reason
`xlsxRead`'s do, and the C# runner writes the answers with `EXGRID_WRITE_XLSX_CASES=1`.

A case gives a `schema`, its keys the TypeScript Schema's (`columns` with each one's `name`, `kind`, `header`, `position`, `caption` and
`blankText`; `sheet`, `table`, `range`, `hasHeader`, `blankText`, `recordKey`), any of `options` (`maxCells`, `password`), and the workbook:
`file`, one of the `xlsxRead` cases' files, or `workbook`, written sheet by sheet: `sheets`, each a `name`, its `data` (the rows as the
part holds them), and any of `state` (`hidden`), `tail` (what follows the rows) and `tables` (each `name`, `ref`, `columns`, and `headers`
`false` or `totals` `true`); `formats`, the cell formats `s` counts, each a built-in Number Format's id or a code; and `date1904`. Its texts stand in the parts as they are, so they
are XML.

Its `expect` is `{rows, recordKey, columns}`, each column a `name`, `caption`, `kind` and `values`, where a Decimal and an Integer are text,
so that JSON keeps every digit, a Date is ISO 8601 and a Blank `null`; `{"refused": {message, row, column}}` for what the worksheet holds;
`{"file": {reason, message}}` for a file refused; or `{"schema": message}` for a Schema that contradicts itself.

## `sheetXlsx` and `sheetXlsxCall`

Opening and saving a Workbook as an `.xlsx` (ADR-0330, ADR-0370 section 2), under `sheet-xlsx/`: xUnit runs them against
ExSheet.Xlsx (`dotnet/tests/ExSheet.Xlsx.Tests/Cases/SheetXlsxCaseTests.cs`) and Vitest against `@ex-grid/sheet-xlsx`
(`packages/sheet-xlsx/test/sheet-xlsx-cases.test.ts`). As with the file layer's cases, nothing else holds the two packages together,
and the C# runner writes the answers of `open`, `save`, `sameAs` and every call, with `EXGRID_WRITE_SHEET_XLSX_CASES=1`; what a
sheet step expects is written by hand. What a case cannot hold stays with its runner: a culture one engine knows by name and the
other does not, the snapshot a write takes when it is called, progress, cancellation and pacing, a table of a worksheet's every
row, and the list of Excel's newer functions against the engine's declared ones.

**`sheetXlsx`.** A file names its `culture` (`en-US` when it names none); a case may name its own, and `sheets`, the Sheets a
Workbook starts with. A case is a list of steps on a Workbook, each one of these, or any step of a `sheet` case, which the engine's
runner takes on the Workbook as it stands:

- `{"open": file}` reads a file, under the step's `culture` and with its `options` (`maxCells`, `maxUncompressedBytes`, `unreadCells`, `password`), and opens
  the document it answers. The file is `"saved"`, the bytes the last `save` wrote; a `file` of the `xlsxRead` cases; or
  `{"pages": [...], "options": {...}, "edits": [...]}`, a workbook the file layer's writer writes. A page is `{name, cells}` with
  any of `columns`, `rows` (each `[row, style]`) and `visibility`, its cells and rows written in the sheet's order; a cell is a
  cell of the `xlsxWrite` cases, or `{"run": "A3:GR3", ...}`, that cell written at every place of the run; `options` are an
  `xlsxWrite` case's. An edit changes the written parts before they are zipped again in their order: `{part, replace: [[old,
  new], ...]}` replaces every occurrence, `{part, regex: [[pattern, replacement], ...]}` every match, and `{add: part, text}` adds
  a part; each must change something. Its answer is `{document, report}`, the Workbook Document's JSON read back as an object
  (`"document": false` leaves it out) and the report's `isEmpty`, `notCarried` (each `{kind, sheet, detail, description}`) and
  `unsupportedFunctions` (each `{sheet, cell, functions}`) and, where it has any, `unreadCells` (each `{sheet, cell, reason,
  formula, description}`), or `{"refused": {reason, sheet, cell, held, message, fileRefusal}}`.
- `{"save": options}` writes the Workbook (`maxCells`, `maxUncompressedBytes`, `unreadFormulas`, and `linkedTableFormats`, a Number
  Format's code by `Table.Column`, ADR-0891); its answer is `{partNames}` with `parts` when the
  step asks for them (`true`, or a list of names) and `file`, the `xlsxRead` aspects of the bytes read back; or
  `{"refused": {reason, sheet, cell, held, message}}`, after which nothing reached the stream; or `{"outOfRange": message}`.
- `{"workbook": document}` opens a Workbook Document written as JSON; `{"entries": {cell: text | {"formula": text}}}` sets
  Entries (a Formula read in the case's culture) on the Sheet the step is `on`; `{"keep": name}` keeps the Workbook as it stands;
  and `{"sameAs": {kept, range, currencyWritten}}` answers, for every Sheet, each cell of the `range` and the last cell of the
  Sheet, its Cell Format and what it shows (`text`, `cannotShow`, `alignment`, `colour`, `isNumber`), and the range's column
  widths, against the Workbook kept, a built-in currency compared as the file writes it when `currencyWritten` says so.

- `{"openCsv": file}` opens a CSV (ADR-1003), written as a `csvRead` case writes one or `"saved"`, under the step's `culture` and with
  its `options` (`separator`, `culture`, `sheetName`, `allText`, `textColumns`, `maxCells`). Its answer is `{document, keptAsText,
  separator}`, each of `keptAsText` `{column, reason, count, firstCell, firstText}`, or `{"refused": message}`, the message
  `argument` for an option no file is read with. `{"saveCsv": options}` writes one Sheet (`sheet`, `values`, `culture`, `separator`,
  `byteOrderMark`, `sanitizeFormulas`), answered by the file's `text`, its byte order mark with it, or `{"refused": "text"}` for a text
  no file can carry and `{"refused": "argument"}`.

An answer holding text JSON cannot carry, half of a surrogate pair, is written `{"utf16": "Desk\\uD800"}`.

**`sheetXlsxCall`.** A case is a `call`, its `argument` and what it answers: `storedFormula` (a stored Formula's text, answered by
the Formula read and its `problem`); `writtenFormula` (`{formula, sheets, tables}`, the Sheets and the Linked Tables' columns
the Workbook has, answered by what is `stored` and its `problem`, or `{"refused": "formulaSyntax", beyondLimit}` where the engine
reads no Formula); `isoDate` (a `t="d"` cell's text, answered by its serial or `null`); `codeShowsDate` and `builtInShowsDate`
(whether a format's code or a built-in id shows a date); `widthToFile` and `widthFromFile` (a column width between the engine's
unit and the file's); `builtInId` (a Number Format's code, answered by the built-in id it is written as, or `null`); and
`fileLineStyle` (an engine line style, answered by the file's).

## `boardInput`

A Board Input ([ADR-0341](../../docs/adr/0341-a-board-input-declares-its-columns-and-a-source-answers-its-shape-first.md),
ADR-0370 section 3), under `data/`: xUnit runs them against ExGrid.Data (`dotnet/tests/ExGrid.Data.Tests/Cases/BoardInputCaseTests.cs`)
and Vitest against `@ex-grid/data` (`packages/data/test/board-input-cases.test.ts`). Both stay, because a .NET server reads a
Board's inputs as a browser does.

A case does one of four things. `read` is a declaration's text, read as input `trades` standing at `inputs.trades`, and
`columns` is what it declares, each `name` and `type`, and `writes`, where the case gives it, the text the declaration is
written as again. The other three start from `declared`, a declaration's columns:
`check` is a source's shape, checked against it; `checkSource` is the shape a source answers when asked, or `null` for one
that says none; and `fromJson` is rows as JSON text, made a Snapshot. `binds: true` says a check passed, and `snapshot` is
each column's `name`, `kind` and `values`, written as an `arrowRead` case writes them except that a double that is no
number is written by its name, `"NaN"`, because .NET's NaN and JavaScript's carry different bits. A refusal is `refused`,
its `path` and its `message` whole, or `saying`, the words before a platform's own JSON parser speaks.

## `computedColumn`

A Board Input's Computed Columns
([ADR-0802](../../docs/adr/0802-a-board-input-computes-columns-from-its-own-by-a-formula-over-the-row.md)), under `data/`:
xUnit runs them against ExGrid.Data (`dotnet/tests/ExGrid.Data.Tests/Cases/ComputedColumnCaseTests.cs`) and Vitest against
`@ex-grid/data` (`packages/data/test/computed-column-cases.test.ts`). The answers are worked by hand from the ADR.

`read` is a declaration's text, read as input `trades` standing at `inputs.trades`. A case without `rows` says what was read:
`columns`, the declared ones, each `name` and `type`; `shape`, the same of every column the input has; `computed`, each
Computed Column's `name`, `formula`, `type`, `isRatio`, `dividesBy` and `noRatioOfSums` (the reason, or `null`); and
`written`, the declaration written again, byte for byte. A case with `rows`, JSON text, makes them a Snapshot of the declared
columns, or of those `holds` names where the source holds others, and says what is computed over it: `computes`, each
Computed Column's `name`, `kind` and `values`, written as a `boardInput` case writes them; `blanks`, for each of them how many
rows are Blank for a `missingValue`, for a `zeroDivisor` and as `notFinite`; and `ratioOfSums`, each a `column`, the `rows`
read, from 0, and what it `is`. A case gives only the keys it is about. A refusal is `refused`, its `path` and its `message`
whole.

## `rowFormula`

A formula over one row
([ADR-0894](../../docs/adr/0894-a-user-adds-a-computed-column-to-a-grid-and-the-consumer-holds-it.md)), under `data/`: xUnit runs them
against ExGrid.Data (`dotnet/tests/ExGrid.Data.Tests/Cases/RowFormulaCaseTests.cs`) and Vitest against `@ex-grid/data`
(`packages/data/test/row-formula-cases.test.ts`). `text` is the formula, over the columns `about` names. One that reads has `reads`,
the columns it names, and `rows`, each the row's values as decimals' text and the answer, `null` a Blank; one refused has `says`,
the sentence, and `refusal`, the reason the grid's form words, which the Script Core alone is asked. A case with `rename` writes a
formula's columns by other `names`, and is `renamed`.

## `gridComputedColumn`

A grid's Computed Columns (ADR-0894), under `columns/`: xUnit runs them against ExGrid
(`dotnet/tests/ExGrid.Tests/Cases/ComputedColumnCaseTests.cs`) and Vitest against `@ex-grid/core`
(`packages/core/test/computed-columns.test.ts`). `definitions` are what the Consumer holds. A case with `change` says what they are
after it, `changed`. Every other says the names of the `columns` they make, in order, the `refused` ones with why, and for each of its
`rows` what the computed columns show, `null` a Blank.

## `boardSpec`

A Board read whole ([ADR-0340](../../docs/adr/0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md),
ADR-0370 section 3), under `board/`: xUnit runs them against ExBoard's reader (`dotnet/tests/ExBoard.Tests/Cases/BoardSpecCaseTests.cs`)
and Vitest against `@ex-grid/board` (`packages/board/test/board-spec-cases.test.ts`). Both stay, because a server reads a
Board with ExBoard.Spec as a browser reads it.

`read` is a Board's text. A case read whole says what the reading holds in `expect`: its `title`, its `inputs` as a
`boardInput` case writes a declaration, with the `computed` of one that computes columns, each `name`, `formula` and `type`
([ADR-0802](../../docs/adr/0802-a-board-input-computes-columns-from-its-own-by-a-formula-over-the-row.md)), each view's
`id`, `kind`, `title` and the inputs it reads (`data`), a grid's
`columns` (`column`, `kind`, `header`, `format` or `null`, a `tone` and an `aggregation` where it has one, and `computed`, the formula of one
the input computes) and, where it has them, its `groupBy`, its `openLevels` and its `grandTotalRow`
([ADR-0801](../../docs/adr/0801-a-boards-grid-gathers-its-rows-into-groups-and-totals-them-by-the-boards-word.md)), a pivot's `rows`, `columns` and `values` fields, a
`pivotChart`'s `chart`, how it draws the pivot it names
([ADR-0895](../../docs/adr/0895-a-boards-chart-may-be-the-chart-of-one-of-its-pivots.md)), and a `figure` whole ([ADR-0760](../../docs/adr/0760-a-board-shows-one-figure-large-with-what-it-is-compared-with.md)), its `per`, each of its
`compare` and its `trend` with what they took from the figure, each `where` as the list of what it keeps of a `column`:
`values`, or `from` and `to`, a date's `{"day": …}` where it was written without a time; the
a `sheet`'s `sheets` whole ([ADR-0800](../../docs/adr/0800-an-ai-makes-a-sheet-as-a-view-of-a-board.md)), each with its
`cells` by address as they were filled (text as `{"text"}`, a Formula with its References moved), its `dates`, `formats`, `widths` and `frozen`; the
`layout` as each row's `cells`, `[view, width]`, and `height`, the charts read together (`sync`), and the `links` and `outputs`, one of what the user filled in
([ADR-0806](../../docs/adr/0806-a-board-input-has-columns-the-user-fills-in-kept-beside-the-data.md)) with `entered`. A case about links, outputs
or charts read together alone says only those. A refusal is `refused`, its `path` and its `message` whole, or `saying`,
the words before a platform's own JSON parser speaks.

## `boardDiff`

A Board Diff (ADR-0340, Q7), under `board/`: xUnit runs them against ExBoard's `BoardDiff`
(`dotnet/tests/ExBoard.Tests/Cases/BoardDiffCaseTests.cs`) and Vitest against `@ex-grid/board`
(`packages/board/test/board-diff-cases.test.ts`). The file's `boards` names the Boards its cases are laid against, each a
Board's text.

`read` is a Diff's text. A case that reads it says in `writes` the text the Diff is written as again, byte for byte. A
case with `fitTo` lays the Diff against the Board of that name first, and says in `dropped` the sentences of what no
longer fits, in order, and in `writes` the Diff that still does. A refusal is `refused`, its `path` and its `message`
whole, or `saying`, the words before a platform's own message.

## `boardCall`

A call of the `draw_board` tool whose inputs are bound by value
([ADR-0720](../../docs/adr/0720-an-ai-hands-a-board-its-data-by-value-or-by-name.md)), under `board/`: xUnit runs them
against ExBoard's `BoardSpec.Answer` (`dotnet/tests/ExBoard.Tests/Cases/BoardCallCaseTests.cs`) and Vitest against
`@ex-grid/board`'s `answerBoardSpec` (`packages/board/test/board-call-cases.test.ts`). The host of these cases knows no
Data Handle. `call` is the tool's input as text; `accepted` and `text` are its answer whole: the Board said in words, with
each input read by value said by its rows, its number columns' sums and its Blanks, and the figures its views show
([ADR-0761](../../docs/adr/0761-draw-boards-answer-tells-the-ai-the-key-figures-of-what-it-drew.md)), or the refusal with its path.
A case with `drawn` and `diff` answers a Board sent again
([ADR-0722](../../docs/adr/0722-an-ai-redraws-a-board-whole-and-keeps-what-the-user-changed-unless-it-changed-it-too.md)):
`drawn` is the call drawn before, read as `call` is, and `diff` the Board Diff the user made on it, as the host hands both
to the answer. `asks`, where a case has it, says that the host has an AI that answers AI Columns
([ADR-0893](../../docs/adr/0893-a-column-an-ai-answers-row-by-row-is-asked-once-and-kept.md)). `width`, where a case has it, is the width the host draws the Board at
([ADR-0892](../../docs/adr/0892-the-answer-tells-the-ai-what-is-cut-or-out-of-sight.md)). `revisions`, where a case has it, is the cells the call changes, whole
([ADR-0890](../../docs/adr/0890-what-an-ai-changes-of-a-sheet-is-told-marked-and-kept-or-put-back.md)). `file`, where a case has it,
is the sheet `view` made into a Workbook for a file at `now`
([ADR-0891](../../docs/adr/0891-a-boards-sheet-is-written-as-an-excel-file-where-nothing-draws-it.md)): `widths` is every column
given a width, by `Sheet!Column`, in characters to six places; `shown` what cells of its first Sheet show; `formats` the Number
Format's code the writer is told for a table's column, by `table.column`, or `null` for General.

## `dataDescription`

What `describe_data` tells the AI of a table without its rows (ADR-0720), under `board/`: xUnit runs them against
ExBoard's `BoardSpec.Describe` (`dotnet/tests/ExBoard.Tests/Cases/DescribeDataCaseTests.cs`) and Vitest against
`@ex-grid/board`'s `describeSnapshot` and `answerDescribeData` (`packages/board/test/describe-data-cases.test.ts`). A case
with `declared` and `rows` makes the table as a `boardInput` case's `fromJson` does and says in `text` its description, byte
for byte. A case with `call` answers the tool's input for a host that knows no Data Handle, `accepted` and `text`.

## `boardSheetReading`

What `read_sheet` tells the AI of the cells of a sheet
([ADR-0805](../../docs/adr/0805-an-ai-reads-a-sheets-cells-and-is-told-what-looks-wrong.md)), under `board/`: xUnit runs them against ExBoard's
`BoardSpec.ReadSheet` (`dotnet/tests/ExBoard.Tests/Cases/SheetReadingCaseTests.cs`) and Vitest against `@ex-grid/board`'s
`answerReadSheet` (`packages/board/test/sheet-reading-cases.test.ts`). `board` is a `draw_board` call that binds its data by
value, `diff` the Board Diff the user has made on it, where there is one, and `said` what `draw_board` answers of the two, with what is
worth checking. `call` is `read_sheet`'s input over that Board, answered by `accepted` and `text`.

## ExPivot's engine, under `pivot/`

The cases of ExPivot's engine (ADR-0370, sections 2 and 5): xUnit runs them against `ExPivot.Engine`
(`dotnet/tests/ExPivot.Engine.Tests/Cases/`) and Vitest against `@ex-grid/pivot-engine`
(`packages/pivot-engine/test/`). The C# runner writes the answers: with `EXGRID_WRITE_PIVOT_CASES=1`, `dotnet
test dotnet/tests/ExPivot.Engine.Tests` writes what the C# engine answers into each case instead of holding the
engine to it, so a case is written as its input, transcribed from the fact it holds, and the Script Core is
held to the C# engine's answer. Where the two engines word a refusal apart because each names its own
platform's API (`PivotEngine.Aggregate` beside `aggregatePivot`, `Int32` beside `number`), the case says the
Script Core's words in `scriptSaying`, and an answer that differs whole for the same reason is
`scriptExpect`. A key a case leaves out is a parameter not given, which the engine's own default answers on
both sides; nothing else is filled in.

A refusal is `{"refusal": kind, "saying": message}`, the message whole, without .NET's parameter suffix. Besides
the three kinds above, `version` is a document of a version the engine does not read (`NotSupportedException`,
`PivotVersionError`), `format` one that does not read (`FormatException`, `PivotFormatError`), and `snapshot`
a value its column cannot hold (`SnapshotException`, `SnapshotError`). A value is written as it is held: a
string is text, a number a double, `true`/`false` a Boolean, `null` a Blank, and `{"decimal": "100.50"}`,
`{"integer": "7"}`, `{"double": "NaN"}` (or `"-0"`, `"Infinity"`), `{"date": "2026-01-10T13:45:00"}` the rest.
A layout is the layout's JSON without its `version`, and an Item's key is written as that JSON writes one.

### Data sets

`pivot/data/` holds the data a file names in `data` (a case may name its own): `columns`, the names of a
record's values; `fields`, each with its `name` and `type`, and its `caption`, `format`, `itemOrder`,
`datePart` or `orderKey` where it has one, and `of` where it reads another column than its name; and
`records`, a record's values in column order. A case's own `fields` or `records` stand in for the set's. A
set may instead be a Snapshot's: `snapshot`, each column's `name`, `kind` and `caption`, and the column that is
its `recordKey` where it has one; and `rows`, which a case's own `rows` stand in for. A case, or a differential
run, may write the set itself in `data`. The Order Keys a field
names (`tenor`, `tenorButOnIsText`, `tenorThrowsOn7Y`, `absolute`) are the Consumer's functions the C# tests
declared, and note each value they are called with.

### `pivotReport`

A `layout` over the data, laid out under the file's or the case's `locale` (a .NET culture name, or
`invariant`) and `words` (`english`, `japanese`, `unitedKingdom`, or an object of a word by its id), and read
back as `expect`: `headers`, the leaf headers; `lines`, a line a row (its role's letter, its labels indented
two spaces a level with `[-]` or `[+]` before an Item with a button, then `||` and each value as painted);
`spans`, the Header Group spans. `also` asks for more: `names`, `keys`, `numbers` (a double `d…`, an exact
decimal `m…`), `captions`, `empty`, `toggles`, `columns`, `tiers`, `keyCalls`. A case may aggregate another
layout (`cubeOf`) and ask whether its cube `holds` other layouts, what Filter… lists for fields (`itemsOf`),
which records stand `behind` a cell (`[row, valueColumn]`, answered by record index), and whether other
records or another layout make the same rows (`sameRowsAs`). What refuses the case is `throws`.

### `pivotWords`, `pivotGeneral` and `pivotItemKey`

`pivotWords`: every word id, with its English, Japanese and English (United Kingdom) word, `null` where an
edition has none. `pivotGeneral`: the texts of `numbers` under the `locale`, a number with no format of its
own as a PivotTable shows it (ADR-0060). `pivotItemKey`: the key each value of `of` is the Item of, each key
`named` accepted or refused, or whether each of `pairs` names one Item.

### `pivotLayoutEdits` and `pivotLayoutJson`

`pivotLayoutEdits`: a `layout` and its `edits`, each made on the case's layout or, with `"on": "previous"`,
on the step before's. An edit is a Field List gesture or a Layout menu choice: `tick`, `untick`, `place`
(with `area` and `index`), `move` (an entry `{area, index}` or `"values"`, the Σ Values field, with `to`,
`index` and the `field` it is), `remove`, `setHiddenItems` (with `hidden` and `items`), `setSort` (`sort`),
`setSubtotals` (`subtotals`), `setCollapsed` (`item`, `collapsed`), `setFieldCollapsed` (`collapsed`),
`setValueField` (an index, with `value`), `setGrouping` (a field, with the `grouping` Group… sets, or `null` for
Ungroup) and `choose`. Each is answered by the `layout` it makes, `same` where
it hands back the layout it was given, the grouping Group… `opens` on for the field the edit names, `refused` and the refusal's English `word` where it may be refused,
or a refusal; `menu` also reads the Layout menu's `chosen` and `enabled` choices, and `report` the report
the layout makes. `pivotLayoutJson`: a saved layout `read` and written again, or what refuses it.

### `pivotSource`

A Pivot Source over the data set: over its records, or over the Snapshot its columns make with the fields
in `declare` (each column a field when there is none). `fetch` puts a fetching source in front of it, as a
server's would be: `offers`, the Aggregations it answers, `answers`, another question it answers in
place of the one asked, and `counts`, which declares that it counts each field's Items: `true` counts
through the source behind it, and an object of counts by field is what its server answers instead, under
the Source Version `server`; `levels`, which declares that it answers Level Aggregates (ADR-0370 section 3),
and `replies`, an answer document its server sends whatever it is asked. Each of `asks` is answered in turn:

| Ask | Answer |
|---|---|
| `{"fields": true}` | Each field's `name`, `caption`, `type`, and its `format`, `column` and `datePart` where it has one |
| `{"aggregate": question}` | The Leaf Aggregates: `leaves`, each axis's `field` and `items`, each `leaf`'s Item at every level (`at`, rows then columns) and `records`, and each value's `parts` and what it carries at every leaf — `values`, `numbers`, `nonFinite`, and `sum`, `min`, `max`, `product`, `mean`, `m2` as asked for, to the last bit; and a leaf's Tallies (ADR-0880), an `itemTally` as `Kind:value xcount` in ordinal order with its `distinctCount`, a `numberTally` as `[number, count]` from the least with its `median`. A question is `rows`, `columns`, `filters` (a field by name, or with its `hiddenItems`), `values` (a field, its counts, or with the `parts` it asks for: `sum`, `extremes`, `product`, `variance`, `itemTally`, `numberTally`) and `maxLeaves`, and `levels`, one rule a row and a column field (`{}`, or with `collapsed`, its `toggledItems` and, on a row field, the `order` its sibling sets are windowed by: the `value` it reads, from 0, its `aggregation` and `descending`), and a `window` (its `limit`, and `starts`, each a parent's `rows` Items and the `start` asked under it), for Level Aggregates: a level answer adds `"levels": true`, an Item of −1 below each cell's depth, and beside a sum that is a double its `absoluteSum`; a windowed one adds `windows`, each its `parent`'s Items as indexes and the siblings `before` and `after` it, and marks each rest cell's leaf with its `rest`, the `window` and the `side`. With `"order": "any"`, each axis's Items are listed in the ordinal order of their kind and value and the leaves in the order of their Items: after a batch that changes records, ExGrid.Data reads rows in its storage's order and the Script Core in the Snapshot's (ADR-0067), and such a step holds what both say |
| `{"apply": batch}` | A Change Batch applied to a source over a Snapshot (keyed by the column its `snapshot` names as `recordKey`, or with no key): its `added` and `changed` records, rows in the data set's columns, and its `removedKeys`. Answered by the Snapshot version it made (`applied`) and the Source Versions the source `told` its listeners of, each written `{version}` where it is the one the source answers under now; or by the Snapshot's refusal (`"refusal": "snapshot"`) and what was told |
| `{"items": field}` | A page of the field's Items, with `search` and `max`: `total` and `items`, under the last answer's Source Version, or `"under"` an earlier answer's (`{"answer": n}`, from 0), the version a source over a Snapshot answers under now (`"current"`), or one no source held (`"stale"`) |
| `{"details": cell}` | A page of the records behind a cell: its `rows` and `columns` path (each a `field` and its `item`), the `hiddenItems` of placed fields, `start` and `count`, under a version as a page of Items is; answered by `start`, `total`, `fields` and `records` |
| `{"report": layout}` | The report the layout makes from the source's answer, read as a `pivotReport` case reads one, `also` included |
| `{"cube": question, "from": question}` | Whether a cube is made of one question from the answer to another |
| `{"itemCounts": true}` | Each field's count of Items (ADR-0370 section 3): `counts`, by field, and the `version` counted, `"answered"` where it is the last answer's |
| `{"rowsShown": layout}` | The rows of the case's Snapshot the layout shows, by position, once its Hidden Items and filters are judged (`rows`; ADR-0884) |
| `{"leafBound": layout}` | The most leaves the layout can make by the counts last answered (`bound`), or `null` where a field it places in Rows or Columns was not counted |
| `{"asked": true}` | How often the fetching source asked its server for Leaf Aggregates |
| `{"refresh": true}` | The source made again over the same data, which is Excel's Refresh |

A fetching source's every question and answer crosses `PivotJson`, written and read back, as a server's
would, so each `fetch` case holds the wire too.

A question's `groups` (ADR-0783), a page of Items' `group` and a page of records' `groups` are Field Groups as a saved
layout writes them; an answer says `wholeNumbers` for a grouped field whose numbers are all whole.

A page says `"version": "asked"` when it was answered under the version it was asked under. A source's
refusal is `{"refused": kind, "field", "limit", "saying"}`, the version asked under written `{version}`.


### `pivotJson`

A Pivot Source document (ADR-0066) as it crosses to a server: `read`, read as the `document` it names
(`query`, `answer`, `itemsQuery`, `itemPage`, `detailsQuery`, `detailPage`, `sourceChanged`, `itemCounts`) and
written again, is answered by the text written, which both engines write to the byte, or by what refuses it.
The documents a case reads back unchanged were written by the C# engine.

### `pivotReportSource`

A local report source (ADR-0151 to ADR-0153, as ADR-0370 section 4 leaves them) over a Pivot Source of the
data set, made as a `pivotSource` case makes one, with the Order Keys `orderKeys` registers by a policy's name
(`longFirst`, which orders longer text first, and `throwsOnBB`, which fails on `BB`), `versionsKept`, and a
clock that starts at 2026-10-06T12:00Z and moves only when a case says. Versions are written as tokens in the
order the source first named them, `v1`… for Report Versions, `s1`… for Source Versions and `r1`… for row
sequences, in its messages too; a token the source never named (`stale`) is asked as written. Each of `asks`
is answered in turn:

| Ask | Answer |
|---|---|
| `{"window": [start, count]}` | A Window, asked with the `layout`, the `settings` (`locale`, `words`, `changeHighlightMs`, `labelMetrics`, `orderKeyPolicies`), the `locale` and the `words` the step names or the step before named (the case's `settings` before any), `markChanges`, `refreshData`, `maxLeaves`, and the `baseline` it names (`null` for none) or the Window adopted last; with `"discard": true` it is not adopted. Answered by its `version`, `sourceVersion`, `rowSequence` and `rowCount`, the `headers`, a line a row as a `pivotReport` case reads one, the `changeMarks` it lists, each row's marks (`changed`) where a cell has one, its `labelWidths` where the settings give a geometry, and the readings `also` asks for: `keys`, `paths`, `numbers`, `columns` (each value column's `name`, `role`, `valueField` and `path`), `spans`, `captions`, `tiers` |
| `{"apply": batch}` | A Change Batch applied to the source over a Snapshot, as a `pivotSource` case applies one; answered by the Source Version it made (`applied`) |
| `{"advance": ms}` | The clock moved on |
| `{"copy": query}` | A Copy under a `version`, its `columns` (an index among the label columns and then the value columns of the Window answered under it, or a name), its `ranges` (`[top, left, bottom, right]`) and `maxCells`; answered by each block's `headers`, its `headerRaws` where any header has one, and its `rows`, each cell `[text, raw, isNumber]` |
| `{"summary": query}` | A Selection Summary, its `columns` and `ranges` as a Copy's, and its `focus` (`[row, column]`); answered by Count (`values`), Numerical Count (`numbers`), the `sum`, `min` and `max` where a number was selected (`m…` or `d…`), `hasError`, the Focus value's `numberFormat` and the `locale` |
| `{"reportItems": query}` | A field's Items under a `version`, with `search` and `max`: `sourceVersion`, `total` and each Item's `key`, `label` and `isHidden` |
| `{"details": cell}` | The records behind a cell of a Window answered under a `version`: its `row` (its place in the report) and `column` (−1 for its label), `start` and `count`; answered as a `pivotSource` case's page, or by the Pivot Source's refusal |
| `{"detailsEach": version}` | The question for the records behind every cell of that Window, resolved from its rows, and its records: a line a cell, `column: the row's Items / the column's / the Hidden Items -> total: each record` |

A report source's refusal is `{"refused": kind, "field", "saying"}`; what it throws is a refusal as above.

### `pivotReportFile`

A whole report read and written as text ([ADR-0886](../../docs/adr/0886-a-report-leaves-as-csv-as-a-page-to-print-and-as-a-picture-from-one-table-read-whole.md)):
xUnit runs it against ExPivot.Engine (`dotnet/tests/ExPivot.Engine.Tests/Cases/PivotReportFileCaseTests.cs`), which writes the
answers with `EXGRID_WRITE_PIVOT_CASES=1`, and Vitest against `@ex-grid/pivot-engine` (`packages/pivot-engine/test/report-files.test.ts`).
A case names its data, `locale`, `words`, `today` and `maxLeaves` as a report source's do, its `layout`, and in `csv` and `html`
the options of each file it is written as. It is answered by `csv` and `html`, the texts in that order, or by `refused`, the
kind of the source's refusal or `argument`, with what it says.

### `pivotXlsx`, `pivotTableXlsx` and `pivotXlsxFormat`

A Pivot Report written to `.xlsx` as the cells it shows (ADR-0640): xUnit runs them against ExPivot.Xlsx
(`dotnet/tests/ExPivot.Xlsx.Tests/Cases/PivotXlsxCaseTests.cs`) and Vitest against `@ex-grid/pivot-xlsx`
(`packages/pivot-xlsx/test/pivot-xlsx-cases.test.ts`). A writer of `.xlsx` has no differential run, so nothing else
holds the two packages together. ExPivot.Xlsx writes the answers, with `EXGRID_WRITE_PIVOT_XLSX_CASES=1`.

**`pivotXlsx`.** A local report source over a Pivot Source of the data set, made as a `pivotSource` case makes one,
is written under the case's `layout`, the `locale` and the `words` it or its file names, and the `sheetName` and
`maxLeaves` it names. It is answered by the report's `rowCount` and `columnCount`, the Value Fields whose number
format was `notCarried` (`valueField`, `caption`, `format`), and the `parts` of the file that hold the report, each
`[name, text]` in the zip's order: the sheet, the shared strings and the styles. A write refused by name is answered
by `{"refused": reason, "saying", "source"}`, `source` the report source's own kind where it refused; a sheet name
the file layer refuses by a refusal as an engine case's.

**`pivotTableXlsx`.** The same report written as a PivotTable of Excel's own over its records (ADR-0889), its `dataSheetName`
in the place of `sheetName`. It is answered by the counts, `recordCount` with them, what was `notCarried` and the
`fieldsNotCarried` (`field`, `what`), and the `parts` the case `holds`: the PivotTable's definition and its cache's where it
names none.

**`pivotXlsxFormat`.** Each of a case's `formats`, a .NET number format, is answered by the Excel format code that
shows the same under the case's `locale`, or `null` where Excel has none.

### `pivotChart`

The chart of a Pivot Report (ADR-0752): xUnit runs them against ExPivot.Chart
(`dotnet/tests/ExPivot.Chart.Tests/Cases/PivotChartCaseTests.cs`) and Vitest against `@ex-grid/pivot-chart`
(`packages/pivot-chart/test/pivot-chart-cases.test.ts`). ExPivot.Chart writes the answers, with
`EXGRID_WRITE_PIVOT_CHART_CASES=1`, and each was read before it went in.

A report source over a Pivot Source of the data set, made as a `pivotXlsx` case makes one, is read under the case's
`layout`, `locale` and `words`, with the `options` it names: `kind`, `stack`, `across`, `down`, `maxLeaves`, and
`valueFields`, a list by the Value Field's place of what `valueField` answers for it. It is answered by the chart's
`title`, its `notes`, its `axis` (what stands across and its title, with the `labels` where it stands by name,
their `groups` where any has one, and `down`
where it does), and its `series`: each one's `id`, `name`, `kind`, `panel`, colour key, Excel format code, whatever else it
declares, and its `points`, each `[position, figure, the figure as the chart writes it, the Items of its row, the value
column it was read from]`, the last two through `cellOf`. A reading refused by name is answered by
`{"refused": reason, "saying", "source"}`.

## ExSheet's engine, under `sheet/`

The cases of ExSheet's engine (ADR-0370, section 2), beside `ExcelCases` and `ExcelOracle`, which hold
Excel's own answers: xUnit runs them against `ExSheet.Engine` (`dotnet/tests/ExSheet.Engine.Tests/Cases/`) and
Vitest against `@ex-grid/sheet-engine` (`packages/sheet-engine/test/`). Each file of kind `sheet` names its
`culture` (a .NET culture name, or `invariant`) and may name `setups`, lists of steps a case runs first by
naming one in `setup`. A case may name its own `culture`, and `sheets` to start from more than one. A case
goes in green on the C# engine first, and the xUnit test it transcribes is then deleted. xUnit runs each case with
the thread in the case's culture, so that nothing the engine writes or reads leans on a server thread's culture.

A case is a list of steps on a Workbook. A step has one verb, and may name the Sheet it is `on`, a `note`, and
what to `expect` after it. The verbs: `enter` (each cell typed alone, in order) and `enterAll` (one batch);
`enterRun`, a `range` typed in one batch from a template naming each cell's row as `{row}` or `{row-1}`; `do`,
a Sheet Edit done as a step, and `check`, the same edit only checked; `doAll`, several edits as one operation,
each `[sheet, edit]`; `undo` and `redo` of the `last` step or
of the step at an index among those done; `reopen` from the Workbook's `document` or that document's `json`,
from `{"sheet": name}` (that one Sheet's Sheet Document, written to JSON and read back), or from a document
the case writes, `{"sheetJson": text}` or `{"workbookJson": text}`; `remember` a picture of the Workbook by
name; `read`; `copy` a `range` `as` a name for a later `paste`; `setNumberFormat`, `setAlignment`,
`setCellFormat` (`ranges` and a `change`), `setColumnWidth` and `setAutomaticColumnWidth` (`columns` and a `width`,
`null` written for the default) and `rename` (the new name) directly, outside any step; `retype`, each cell of a list given its
own Entry text back as the Cell Editor opens it; `declareTable` and `pushTable` for a
Linked Table, and `readTable`, its columns by name, or `{"name", "as"}` to hold the snapshot read under a label; `setToday`, `setSeed` (a seed, or `{"seed", "changes"}` to set the count of changes with it, `null` written for no seed) and
`recalculateVolatile`; `setClock`, a clock that starts `from` a
moment written `yyyy-MM-ddTHH:mm:ss` and moves on a finite `step` of seconds each time it is read; and
`getDisplay` of a cell `at` a `width`, so that a width refused is a refusal to expect; and `show`, the Sheet
shown, by its name. Text a step types, and a text a reading of `formulas` or `entryTexts` expects, may be built
from `{"parts": [...]}`, each part a string or `[string, times]`, for a Formula too long to write out. An edit is an object
of one key, the factory, and its arguments, as `SheetEdit` takes them; `pasteFields` is the Script Core's name for the
forms of `PasteText` that take `typed` fields cell by cell, with exact `entries` or without.

That object is also the wire: `SheetWire` writes a `SheetEdit` in it, the text Blazor's `ExSheet.Components.ExSheet` sends
to the Sheet in the browser, and the Script Core's `readSheetEdit` reads it (ADR-0370 section 1). Both runners send every
edit of every case through it, so the corpus holds the writer and the reader together: xUnit writes the edit it read with
`SheetWire`, reads that text back and requires the same text again, and Vitest reads the case's edit with `readSheetEdit`
itself. A `block`, written `{"source", "cells"}` with each cell's `entry`, `numberFormat`, `alignment`, `font`, `fill` and
`borders`, and the `conditionalFormats` over them where there are any, is the wire's form of a copied block and may be pasted as a literal. The verb `doWire` is an edit as `SheetWire`
writes it, character for character: xUnit requires its own text to equal it, and Vitest does it as `do` does, so that a
text the reader takes is one the writer writes. A `cellFormats` reading is held to both sides too: Vitest writes each Cell
Format with `writeCellFormat`, and xUnit reads the expected one back with `SheetWire.ReadCellFormat`. The `rows` a
`pushTable` step pushes cross the same way: each runner reads the case's own text with its wire's reader
(`SheetWire.ReadRows`, `readLinkedRows`), requires the rows its writer writes of them to be the case's, and pushes what
it read.

An expectation names readings: per cell, `values` (a string is text, a number a double, `true`/`false` a
Boolean, `null` a Blank, `{"error": "#N/A"}` an Error Value, which compares in full, so that one written without
`"refused": true` is never a refusal; a Value a case gives written so is a refusal as a Consumer holds one read from a
refused cell), `displays`, `texts`, `formulas`, `entryTexts`,
`entries`, `numberFormats`, `alignments`, `fonts`, `fills`, `borders`, `placements` (its `verticalAlignment`, `wrap` and `indent`, ADR-0873), `widthOnEntry`, `unreadMarks` (each `{kind, reason, anchor, code}`
of what it has, or `null`), `spilledFrom`, `looks` (the
Conditional Look its rules show on it, the parts it sets with the rest `null`, or `null` for none; ADR-0770) and
`shownFormats` (its Cell Format with that look over it, as painted), `choices` (what its Data Validation's drop-down offers, each
`[text, value, format]`, or `null` for no list; ADR-0773) and `entryBreaks` (per text typed there, whether it would break the cell's
Data Validation, the runner holding that judging it changed nothing); per
text being typed, its caret marked `|`, `completions` (the Sheet's completion there, `{start, length, candidates}`, each
candidate `{name, kind, insertText, description}`, or `null` for none); per text being edited, `references` (the References the Sheet answers in it, each `{start, length, cells, linkedColumn}`, `cells` a range
and `linkedColumn` a `{table, column}`, the other `null`); per
range, `cellFormats` (the Cell Formats it shows, each once), `looked` (its cells a Conditional Format shows something on), `invalid` (its cells whose Value breaks their Data Validation), `entryAddressesIn` (its cells that hold an Entry, in row order) and `edgeLines` (the lines along each outer edge),
each a set written in the ordinal order of its members' JSON text as `JSON.stringify` writes it; `alike`, groups of
cells whose Values are one another's, a refusal alike only to a refusal, where the fact is that two Formulas answer the same
and not what they answer; of
the Sheet, `document`, `documentJson` (its Sheet Document's JSON text, which both engines write alike), `conditionalFormats`
(its rules in their order, as its document records them), `judgedBy` (the Formula each of them is judged by at the corner of its
ranges, `null` for one that reads them all), `annotations` (its Annotations, as its document records them, `[]` for none; ADR-0776), `dataValidations` (its Data Validations, as its document records them), `validatedBy`
(the Formula each of those is judged by at the corner of its ranges, `null` for a list and for any value; ADR-0773), `columnWidths`, `rowHeights` (the heights set by hand as runs, `{"3:5": 30}`), `wrappedTexts` (every cell that wraps and holds text, by address), `largestFontSizes` (the largest size on each row that has one larger than the Normal Font's, `{"3": 20}`, ADR-0875), `mergedCells` (its Merged Cells as ranges in reading order, ADR-0877), `normalFont` (its Workbook's, `{name, size}`), `entryAddresses`, `valueAddresses` and `recalculationPasses` (how many passes its last recalculation made, ADR-0124); of the step, `change`,
`changes` (what a step, an undo or a redo changed on each Sheet it reached, by the Sheet's name), `refusal`
(a `check`'s), `isUndone`, `ranges`, `stepSheet` (the Sheet a step was done on or made), `changesSheets`, `sheetsReached` (the Sheets a step, an undo, a
redo or a push reached, in order), `tableColumns` (what `readTable` read, `null` while the table waits), `heldTables` (each snapshot held, as it stands now), and
`clockReads` (how often the step read the clock); of the Workbook,
`sheets`, `shown`, `workbook` (its `culture`, `today`, `seed` as a string of digits, `hasVolatileFormulas`, `linkedTables`, each with its `name`, `columns`, `keyColumns`, `key` (the one key column, `null` for none or several), `isWaiting` and `rowCount`, and `changes`),
`workbookJson` (its Workbook Document's JSON text), `copies` (each copy taken, by its name: its `refusal` and the words it is `saying`, its outward
`text` and `html`, and its `block`, rows of the Entries it holds), and
`picture` or `pictureNot` against one remembered. An object or a list compares in full where it is written, and a number
exactly (`-0` apart from `0`) unless it is `{"near", "within"}`.

A step that throws is read as a refusal, `{"refusal": kind, "reason"?, "saying"?}`, by .NET's exception type
on one side and the Script Core's error on the other: `formulaSyntax` (`FormulaSyntaxException`,
`FormulaSyntaxError`) with its `reason` and whether it is `beyondLimit`, `refused` with its `reason` (`SheetRefusedException`, `SheetRefusedError`),
`repeatedKey` with its `table`, `keyColumn` and `key` (the columns joined by `, ` and the first column's Value, for a key of several columns), `keyColumns`, `keys`, `firstRow`, `secondRow` and the `valueChanges` of the table's going back to waiting, `document` with its `documentVersion` (`SheetDocumentException`, `SheetDocumentError`), `argument` (`ArgumentException` or any type derived from it,
such as `ArgumentOutOfRangeException`, and `RangeError`: the Script Core has the one type, so a case does not tell them apart), `format` (`FormatException`, `FormatError`) and `invalidOperation`
(`InvalidOperationException`, `Error`). What is not the engine refusing is never read as one: the runner's
own reading of a malformed case, an engine defect, and what JavaScript throws by itself fail the case.

### `sheetCalls`

A file of kind `sheetCalls` holds calls of the engine's surface made directly, outside a Workbook: a `call` of
`Subject.member` (a static method, or a property read when the case writes no `args`) or `new Subject`, its `args`,
and what it answers (`is`) or refuses (`throws`, a refusal as above). The subjects are `CellAddress`, `CellRange`,
`DateSerial`, `DeclaredFunction`, `Entry`, `FormulaEntry` and `Workbook`; a member is named as the Script Core spells it, and xUnit finds it as C# spells it, `parse` as
`Parse`. An argument is JSON as it stands, or one of the engine's own values tagged: `{"value": v}` as a sheet case
writes a Value, `{"address": "A1"}`, `{"range": "A1:B2"}`, `{"culture": name}`, and `{"lookup": {name: [...]}}`,
a function from a name, found without regard to case, to what the map holds for it, or nothing. A C# method that
answers through a trailing `out` parameter answers what it holds, and `null` when it answers false, as the Script
Core's `tryParse` does. An answer is read in the shape the case writes it: a Value as a sheet case writes one, an
address or a range as its text unless the case writes an object of its members, a list element by element, an
object by the keys written. `then` reads members of the answer the same way, each `{"call", "args"}` or
`{"get"}` with its own `is` or `throws`. A case, or its file, may name the `culture` xUnit runs the call with the thread in, so
that a call that leaked the thread's culture would show; the Script Core has no thread culture to set.

### `portableMath`

A file of kind `portableMath` holds the platform's math functions as both engines answer them (the C# engine's
`PortableMath`, the Script Core's `portable-math.ts`): each case is `[function, [argument, …], answer]`, every number
a double's sixteen hexadecimal digits, and the answer the exact value rounded once to the nearest double, ties to
even. The functions are `atan`, `asin`, `acos`, `atan2`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh`, `log10`
and `powWhole` (a whole power). The answers are mpmath's at 400 bits (`to_float`, `round_nearest`), computed from
the argument's own double, never from its decimal spelling.

### `wireValue`

A file of kind `wireValue` (`blazor/`) holds a cell's value as Blazor's ExGrid sends it to the Script Core
(ADR-0350 sections 7 and 16): not the grid's logic but the contract between its two halves, `ScriptValues` in
.NET and the bridge's `wire-values.ts`, so each half is held to the one text. A case gives any of: `dotnet`, a
.NET value as `{"type", "value"}` (`string`, `bool`, `int`, `long`, `ulong`, `double`, `float`, `decimal`,
`dateOnly`, `dateTime`, `dateTimeOffset` or `null`, the value as JSON or, where JSON cannot hold it exactly, as
its invariant text); `wire`, the JSON it crosses as; `reads`, what the bridge reads that JSON as, by its `type`
(`typeof`, or the Temporal type's name, or `null`) and its `text` (`String` of it). xUnit writes `dotnet` and
compares it with `wire`; Vitest reads `wire` and compares it with `reads`. `refused` is what is refused instead:
`notSupported` where .NET refuses to send the value (`NotSupportedException`), `argument` where the bridge
refuses to read the JSON (`TypeError`).

## `mcpCalls` and `mcpTools`

The MCP servers of the documentation ([ADR-0540](../../docs/adr/0540-a-key-less-mcp-server-serves-the-documentation-to-a-coding-agent-from-npm-and-from-nuget.md),
section 5), run by Vitest against `@ex-grid/mcp` (`packages/mcp/test/`) and by xUnit against `ExGrid.Mcp`
(`dotnet/tests/ExGrid.Mcp.Tests/`). Both servers answer from `mcp/bundle/bundle.json`, the documentation of the small
site in `mcp/site/`, which has the shape of the Docs Site's text and none of its words. The Docs tool writes
the bundle, with a bound of 900 characters so that the site has pages and sections over the bound, and
`DocsBundleTests` fails when the committed file is not what it writes:

```sh
cd dotnet && dotnet run --project samples/ExGrid.Docs.Markdown -- --bundle-of ../tests/cases/mcp/site "the cases' site" 900 ../tests/cases/mcp/bundle/bundle.json
```

`mcp/calls.json` (`mcpCalls`): a case is a call and its answer.

| Key | Meaning |
|---|---|
| `tool` | The tool called: `list_pages`, `search_docs` or `read_page` |
| `arguments` | What a client sent as the call's arguments, as JSON; left out for a call that sent none |
| `refused` | Whether the answer refuses the call, which a client is told as an error |
| `text` | The answer, character for character |

`EXGRID_WRITE_MCP_CASES=1 npx vitest run test/calls.test.ts` in `packages/mcp` writes each case's `refused` and
`text` from the TypeScript server, for a new case or a sentence that changed; read the diff, and the C# server
must then give the same.

`mcp/tools.json` (`mcpTools`): `instructions`, what a server tells a client it is for, and `tools`, the list
`tools/list` answers, each with its name, title, description, the JSON Schema of its arguments and its
annotations. Both servers are held to it whatever the order of an object's keys.

