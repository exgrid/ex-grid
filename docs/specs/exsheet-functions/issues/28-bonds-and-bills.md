# 28: Bonds, bills and discounted securities

Status: ready-for-human
Roadmap: ExSheet — The answers of the functions on bonds and bills are read against Excel itself

**What to build:** the 26 functions on securities of
[ADR-0844](../../../adr/0844-the-financial-functions-answer-the-exact-value-and-refuse-cash-flows-with-more-than-one-rate.md),
in both engines.

**Blocked by:** none.

- [x] The 26 functions declared in both engines, exact and rounded once
- [x] Microsoft's examples as `documented` cases, and what the pages leave open as `uncertain` ones, in
      `ExcelCases/coupons.json`, `bonds.json` and `securities.json`
- [x] The expected values computed by another program, to 60 digits
- [x] The differential run over random calls of each
- [x] The catalogue rows Supported; the Docs Site's Functions page has an Example of them, and Formulas says what is
      refused
- [ ] `oracle.ps1 -Area coupons`, `bonds` and `securities` on Windows before the next release candidate (ADR-0208)
- [ ] After it: open `PRICE`, `YIELD` and `DURATION` under `basis` 2 and 3 by the reading Excel gives
