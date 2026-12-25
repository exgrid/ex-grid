# A LAMBDA is a value a Formula calls, and what Microsoft's pages leave open is refused

*(Decided on 2026-12-24 in building the newer functions, under
[ADR-0840](0840-functions-are-admitted-from-microsofts-documentation-and-refused-where-it-leaves-a-case-open.md); not yet
read by the user.)*

## Context

`LAMBDA` writes a function inside a Formula, and `MAP`, `REDUCE`, `SCAN`, `BYROW`, `BYCOL` and `MAKEARRAY` call one for
each Value, row, column or place. It is the one function that needs syntax of its own: a call that follows a call,
`LAMBDA(x,x+1)(2)`, and a parameter in brackets, `[y]`. Excel also keeps a `LAMBDA` under a name in Name Manager; ExSheet
had no defined names, so that use was not part of this. *(2026-12-25: it is now, ADR-0832 section 2.)*

## Decision

**The syntax.** `LAMBDA(p1, [p2], …, calculation)`, with parameters named by
[ADR-0181](0181-let-binds-names-inside-one-formula-as-excel-accepts-them-from-the-keyboard.md)'s rules. Refused as the
Formula is typed: a name given twice, no calculation, a required parameter after one that may be left out, and a 254th
parameter. A `(` straight after a `LAMBDA`, a `LET`, a call, or any of these in parentheses, calls it. A name followed by
`(` is the call of a function ExSheet declares, as ADR-0181 has it, and otherwise of what the name is bound to.

**The value.** A `LAMBDA` evaluates to itself with the names in scope where it was written. A parameter is computed once,
when it is first read, and hands on what it was given, a Reference as a Reference. `IF`, `CHOOSE` and the other functions
that hand an argument on hand a `LAMBDA` on.

| | |
|---|---|
| A cell whose Formula ends in a `LAMBDA` nobody called | `#CALC!`, as Microsoft's page says |
| The wrong count of arguments | `#VALUE!`, as the page says |
| A `LAMBDA` given to a function that takes none, a call of what is no `LAMBDA`, a 3D Reference as an argument | refused |
| `()` after a `LAMBDA` of one required parameter | refused: one empty argument, or none |

**The functions that call one.** `MAP`, `BYROW` and `BYCOL` over a range hand on the cells, so `ROW` and `SUBTOTAL` read
them. `REDUCE`'s running value may be an array; an initial value left out is the first Value. Refused, each until Excel is
asked: more than one Value from a call that gives one place (`BYROW`'s page says `#CALC!` and not of which case), `MAP`
over arrays of different sizes, a size of `MAKEARRAY` that is not whole, and `ISOMITTED` of anything but a parameter.

**A function's name in the `LAMBDA`'s place**, `BYROW(A1:C2,SUM)`, is taken for the 16 functions `GROUPBY`'s page offers.
Any other is refused.
[ADR-0846](0846-groupby-and-pivotby-lay-out-what-accounts-of-excel-agree-on-and-refuse-the-rest.md) takes the same names inside
the `HSTACK` that gives `GROUPBY` several.

**Limits.** Calls nest 256 deep inside a `LAMBDA`'s own, counting every function between them, and one Formula makes at
most 1,048,576 calls. Past either the Formula is refused, at the same step in both engines. Excel's page gives `#NUM!` for
a recursion too deep and no depth, so a figure of Excel's is not claimed. A `LAMBDA` given itself recurses
(`LET(f,LAMBDA(g,n,…g(g,n-1)…),f(f,5))`), and without a limit it ends the page's stack or never ends.

**Each call draws its own.** `MAKEARRAY(3,1,LAMBDA(r,c,RAND()))` holds three numbers. A call's draw follows from the
cell's ([ADR-0180](0180-rand-and-randbetween-draw-from-the-sheet-seed-and-draw-again-at-each-change.md)) and the call's
place among the Formula's calls, so it is the same in both engines.

**In an `.xlsx` file** the prefixes are Excel's, as
[ADR-0330](0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md)'s last note says.

## Considered options

- **A bound name's call wins over the function of the same name.** Excel's own choice has not been seen, and ADR-0181's
  `LET(sum,2,SUM(sum,1))` is 3 either way it is read by a person. Changing it would change Formulas that already answer.
- **Every declared function by its name alone.** Excel may take more than the 16. One that hands an array to a function
  that expects one Value has two readings, so the rest wait for Excel.
- **`#NUM!` past the depth.** `IFERROR` would catch it, and the Formula would then show an answer Excel, at another depth,
  does not.
- **Expanding a `LAMBDA`'s text into its calls** instead of holding a value. A parameter read twice would then be
  computed, and drawn, twice.
