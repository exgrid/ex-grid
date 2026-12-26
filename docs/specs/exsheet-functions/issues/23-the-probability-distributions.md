# 23: The probability distributions

Status: ready-for-human
Roadmap: ExSheet — The answers of the probability distributions are read against Excel itself

**What to build:** the distributions of
[ADR-0841](../../../adr/0841-the-distributions-answer-the-exact-value-rounded-once.md), in both engines.

**Blocked by:** none.

- [x] The 76 functions declared in both engines, each from its page in Microsoft's reference
- [x] The pages' examples as `documented` cases, and what the pages leave open as `uncertain` ones, in
      `ExcelCases/distributions.json`, `inverses.json` and `significance.json`
- [x] Their values to the last digit of a double, against a library of another make, in
      `tests/cases/sheet/distributions.json`
- [x] The differential run over random calls of each
- [x] The catalogue rows Supported; the Docs Site's Functions page has an Example of them
- [ ] `oracle.ps1 -Area distributions`, `inverses` and `significance` on Windows before the next release candidate (ADR-0208)
