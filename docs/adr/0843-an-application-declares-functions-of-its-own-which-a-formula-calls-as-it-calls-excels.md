# An application declares functions of its own, which a Formula calls as it calls Excel's

*(Decided on 2026-12-24 in building item 9 of the comparison with other sheets, functions an application declares, which
the user asked for; how it is done is not yet read by the user.)*

## Context

A desk has figures of its own: a fee schedule, a check digit, a curve its application holds. Excel's users write these in
VBA or in an add-in's JavaScript, and ExSheet runs neither. A Linked Table
([ADR-0049](0049-linked-tables-are-the-consumers-data-read-by-key.md)) hands a Formula data, but not a computation with
the Formula's own arguments. The rules that a function of the application's must not bend are
[ADR-0047](0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md)'s: an answer or a refusal, never a
figure that only looks like one.

## Decision

**A Custom Function is declared to a Workbook by the application**: a name, one sentence, its arguments, and the code that
computes the answer. Every Sheet of the Workbook calls it by its name, completion lists it, and the argument hint names its
arguments.

1. **The name.** Letters, digits, `.` and `_`, beginning with a letter, without regard to case. A name Excel has, whether
   ExSheet supports it or not, is refused, so a Formula never means one thing here and another in Excel. So is a name that
   reads as a cell's address. A prefix with a dot, `DESK.FEE`, keeps it apart from what Excel adds later: a name Excel takes
   in a later version is refused from the ExSheet version that lists it.
2. **Declared per Workbook, the whole list each time**
   ([ADR-0018](0018-multiple-instances-must-be-independent.md)): two sheets of a page may differ. A function is the same one
   while it is the same object, so handing a list again costs nothing; the Formulas that call one added, changed or gone are
   recalculated, and `#NAME?` is what one gone leaves.
3. **The arguments say what they take**: `number`, `text`, `boolean`, `value` or `range`. The engine reads each as Excel's
   own functions read theirs, before the application's code runs, so text where a number belongs is `#VALUE!`, and the
   first Error Value among the arguments is the answer. A `value` or a `range` may ask for Error Values (`takesErrors`). A
   wrong count of arguments is `#VALUE!`. A 3D Reference is refused.
4. **The answer** is a number, a text, a boolean, a Value or an array of rows of them, which spills. A number that is not
   finite is `#NUM!`, a text past Excel's limit `#VALUE!`, an empty array `#CALC!`.
5. **What the code throws refuses the Formula**, and so does an answer that is none of these: `undefined`, a promise. The
   cell shows `#VALUE!`, no `IFERROR` catches it, and the application hears what was thrown and in which cell, the first
   failure of each function per change. A defect in the application's code is never a 0.
6. **It computes at once**, and is calculated again when an argument changes. One declared `volatile` is calculated at every
   change, as `NOW` is. While it waits for data it answers `#GETTING_DATA`, which its readers wait on as they wait on a
   Linked Table, and the application names it to `recalculateFunctions` once the data has come. A call may not change the
   Workbook, which throws.
7. **It is code, never part of a document.** A Sheet Document holds the Formula as it was typed, and whoever opens it
   declares the functions.

**Blazor names a function of the application's own script**, a `ScriptFunction` as
[ADR-0420](0420-a-chart-drawn-in-the-browser-takes-format-codes-and-the-consumers-own-script-in-place-of-a-dotnet-function.md) and
[ADR-0431](0431-over-the-script-core-a-grids-formula-entry-functions-are-the-consumers-script-and-the-colours-it-hands-out-are-told.md) have it. A Formula is computed in
the browser, inside a recalculation that cannot wait for a circuit. The declaration, the name and the arguments, is .NET's
and is checked there. The Sheet is shown once the modules have loaded, because a cell that first says `#NAME?` and then a
figure depends on timing. So the list is set as the Sheet is made, and another one later is refused.

**Saving in .NET keeps the browser's answers.** `SaveAsync` hands .NET a Workbook to write, and .NET has not the script. The
browser hands over what each calling Formula shows, and the Workbook takes it (`TakeCustomFunctionResults`), so the file
holds the figures the user saw. An application that uses the C# engine alone declares the functions in C#.

**In an `.xlsx` file** the Formula is stored under its plain name with its Value. Excel shows the Value until it calculates
the workbook, and `#NAME?` after that, which the documentation says. On opening, the Open Report lists a Formula that calls a
function ExSheet does not have; the application names its own functions, so they are not listed.

## Considered options

- **Declared for the whole process, as an Excel add-in is.** Two applications' sheets in one page would share names, and a
  test would leave its functions to the next.
- **An answer that may be a promise.** A Formula would show a value whose arrival nothing orders. `#GETTING_DATA` and
  `recalculateFunctions` say the wait and end it.
- **A .NET delegate called over the circuit.** One round trip per call and per recalculation, and none could finish inside
  one. On WebAssembly alone it could be called at once, but the
  same page would then not run on Blazor Server.
- **Letting a name of Excel's be replaced**, so that a function ExSheet refuses could be supplied. The same Formula would
  then give two figures in two applications, with Excel's a third.
- **Functions written as Formulas in the sheet** are Excel's `LAMBDA`, a feature of its own.
