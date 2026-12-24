# The financial functions answer the exact value, and refuse cash flows with more than one rate

*Decided on 2026-12-24, in the project thread "ExSheet の関数を増やす". That `IRR`, `XIRR`, `RATE` and `NPV` answer the
mathematically exact value, with the difference from Excel written down, and that cash flows with two possible answers
are refused, was decided with the user on that date. How one rate is told from several, and the readings of the other
functions, are this thread's, said in the pull request for the user to see.*

## Context

[ADR-0047](0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md) left `IRR`, `XIRR` and `RATE`
undeclared, and [ADR-0202](0202-what-0-1-0-holds-of-exsheet-and-expivot-and-where-it-says-what-it-does-not-do.md) `NPV`
with them: no evaluation found gave every double Excel was seen to give. Excel searches for a rate and stops within a
tolerance its pages name, so its last digits are where the search happened to stop. 143 answers of Excel's were recorded.
A user who opens a workbook with one of these four gets `#NAME?`, and every cell that reads it is lost with it.

The other functions on loans, growth and depreciation are formulas on Microsoft's pages, with no search in them.

## Decision

**A financial function's answer is the mathematically exact one, of the doubles its arguments hold, rounded once to a
double.** 25 functions are declared so: `NPV`, `IRR`, `XIRR`, `RATE`, `MIRR`; `NPER`, `IPMT`, `PPMT`, `CUMIPMT`,
`CUMPRINC`, `ISPMT`, `FVSCHEDULE`, `PDURATION`, `RRI`, `EFFECT`, `NOMINAL`, `DOLLARDE`, `DOLLARFR`; `SLN`, `SYD`, `DB`,
`DDB`, `VDB`, `AMORLINC`, `AMORDEGRC`. `PMT`, `PV`, `FV` and `XNPV` stay as they are (ADR-0047). They are computed in
`BigReal`, as the distributions are
([ADR-0841](0841-the-distributions-answer-the-exact-value-rounded-once.md)), so both engines give the same bits. A sum
that falls below 2^-180 of its largest term is 0: it is what 256 bits leave of terms that cancel.

**A rate is given only where it is the only one.** The rate is the root of the cash flows' value as a polynomial in
1/(1+rate), or in its powers by the day for `XIRR`. Descartes' rule bounds the number of its roots by the changes of
sign along the flows:

- No change of sign: no rate, `#NUM!`, as Excel's page says of flows without one positive and one negative.
- One change: exactly one rate, and it is given.
- An even number: none or several, and the Formula is refused.
- An odd number above one: the rate found is given only if the balance carried at that rate never changes side before the
  last flow, which proves it the only one. Otherwise the Formula is refused.
- `RATE`'s equation, multiplied by the rate, has a root at 0 that is not an answer; what is left is counted the same way.

**The guess chooses nothing.** It is read, and an invalid one is the Error Value the page or Excel's recorded answers
give, but no answer depends on it. Excel gives `#NUM!` for some guesses where the one rate exists; ExSheet gives the rate.

**What Excel's pages leave open is refused** (`#VALUE!` that no Formula catches) and asked, as
[ADR-0840](0840-functions-are-admitted-from-microsofts-documentation-and-refused-where-it-leaves-a-case-open.md) has it:
two arguments that fail in different ways at once; text or a truth value typed among `NPV`'s values; `VDB` with a start
or a life that is not whole, or a salvage above the cost; the last periods of `AMORDEGRC`, where its page's words and
French practice part.

`DOLLARDE` and `DOLLARFR` read a price by the shortest decimal digits that give its double: 1.02 is one and two
hundredths, not the binary fraction nearest it, because the digits after the point are the numerator.

### Where Excel differs

Measured on the recorded answers: `IRR` parts from the exact rate from about the 13th significant digit, `RATE` from the
12th, and `XIRR` from the 8th, whose page names a tolerance of 0.000001 percent. `NPV` parts from the
14th at the earliest, and is the same double in most. Each recorded case keeps Excel's answer beside the
engine's in `ExcelCases/irr.json`, `xirr.json`, `rate.json` and `npv.json`.

## Considered options

- **Reproduce Excel's iteration.** Tried in `spikes/exsheet-financial-solvers/`: 64 of 143 recorded answers were missed.
- **Iterate to the documented tolerance.** Answers would be neither Excel's nor exact, and depend on the guess.
- **Give the rate nearest the guess when there are several.** Excel does something of the kind, and which it takes cannot
  be read from its page. A second rate that nobody is told of is the quietly wrong answer the spine's first rule refuses.
- **Stay `#NAME?`.** Rejected with the user: a rate exact to the last digit is of use, and the difference can be said.

## Consequences

- A cash flow with a clean-up cost at its end (two changes of sign) has no `IRR` here, where Excel shows a figure.
  `MIRR` answers such flows.
- ADR-0047's and ADR-0202's items on these four functions are superseded, and ticket 13 is closed.
- Microsoft's examples and the open cases are in `ExcelCases/loans.json` and `depreciation.json`, and are read against
  Excel before the next release candidate (ADR-0208).
