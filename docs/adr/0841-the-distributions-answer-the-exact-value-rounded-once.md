# The probability distributions answer the exact value, rounded once

*Decided on 2026-12-24, in the project thread "ExSheet の関数を増やす". That an answer is the exact one, and its
difference from Excel is written down, is the user's choice for the functions named below; that it holds for the
distributions as well, and how they are computed, is this thread's, said in the pull request for the user to see.*

## Context

[ADR-0840](0840-functions-are-admitted-from-microsofts-documentation-and-refused-where-it-leaves-a-case-open.md) admits
Excel's statistical distributions from Microsoft's reference. Its pages give each formula, and examples to four to ten
digits. They do not give the last digits Excel shows, which come from approximations of its own that have changed between
versions. Two engines, in TypeScript and in C#, must also agree to the last bit (ADR-0350).

## Decision

**A distribution's answer is the mathematically exact one, of the doubles its arguments hold, rounded once to a
double.** It is the choice the user made for `IRR`, `XIRR`, `RATE` and `NPV` on 2026-12-24 ("the exact answer", with the
difference from Excel written down), applied to the functions that raise the same question.

76 functions, under their names since Excel 2010 and the older ones: the normal, lognormal, exponential, Weibull, gamma,
chi-squared, beta, F, Student's t, binomial, negative binomial, hypergeometric and Poisson distributions and the inverses
Excel has of them; `PHI`, `GAUSS`, `GAMMA`, `GAMMALN`, `ERF`, `ERFC`, `FISHER`, `FISHERINV`; `CONFIDENCE.NORM`,
`CONFIDENCE.T`, `Z.TEST`, `T.TEST`, `F.TEST`, `CHISQ.TEST`.

- **They are computed in `BigReal`**, 256 bits and up to 1,280 where a small tail is what a sum near 1 leaves, by series
  whose terms are all positive. A tail of 1E-300 is as exact as a half. The operations are on whole numbers, so both
  engines give the same bits and no platform's math library is asked.
- **An inverse is searched for with Newton's method inside a bracket**, and its last step is taken in `BigReal`. The
  double given is the one nearest the exact quantile, where Excel's page says that it searches and stops.
- **What the search or the series cannot finish is refused**: a series of more than 20,000 terms, which is a shape or
  degrees of freedom in the millions near the distribution's middle; a count or a shape past 2^53; a quantile below the
  smallest double.
- **`cumulative` is a truth value, as every page's syntax requires**; a number counts as TRUE when it is not 0.

Where Excel differs: the last digits, by its own approximations. Its older functions are documented as less exact than
the newer ones, and here both names give one answer.

Refused, and asked: `BINOM.INV` and `NEGBINOM.DIST` with a chance of 0 or 1, and `BINOM.INV` with an alpha of 0 or 1,
where the page's words and its formula part; anything but numbers in the arrays of `CHISQ.TEST` and of a paired `T.TEST`,
which the pages do not say how to pair; an expected count below 0.

## Considered options

- **Reproduce Excel's digits.** Its approximations are not published, and a record of examples would hold only at the
  examples.
- **Compute in doubles, by the usual series and continued fractions.** Fast, and right to ten or so digits, but the two
  engines would have to agree on each rounding, and a tail far out would lose digits without a sign of it. That is the
  quietly wrong answer the spine's first rule refuses.
- **Leave them out until Excel is observed.** The pages settle everything but the last digits.

## Consequences

- A cell takes about 1 to 10 ms, and up to half a second at the edge of what is answered. A sheet of thousands of
  quantiles recalculates in seconds, where Excel does not wait.
- The values are held to 40 digits computed by another library, in `tests/cases/sheet/distributions.json`; Microsoft's
  examples are in `ExcelCases/distributions.json`, `inverses.json` and `significance.json`, to be read against Excel
  before the next release candidate (ADR-0208).
