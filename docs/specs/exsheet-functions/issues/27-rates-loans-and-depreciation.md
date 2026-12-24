# 27: Rates, loans and depreciation

Status: ready-for-human
Roadmap: ExSheet — The answers of the functions on rates, loans and depreciation are read against Excel itself

**What to build:** the 25 functions of
[ADR-0844](../../../adr/0844-the-financial-functions-answer-the-exact-value-and-refuse-cash-flows-with-more-than-one-rate.md),
in both engines.

**Blocked by:** none.

- [x] The 25 functions declared in both engines, exact and rounded once
- [x] The 143 recorded answers of Excel's kept beside the engine's, and Microsoft's examples as `documented` cases, in
      `ExcelCases/irr.json`, `xirr.json`, `rate.json`, `npv.json`, `loans.json` and `depreciation.json`
- [x] The expected values computed by another library to 60 digits
- [x] Cash flows with more than one possible rate refused
- [x] The differential run over random calls of each
- [x] The catalogue rows Supported; the Docs Site's Functions page has an Example of them, and Formulas says where Excel
      differs
- [ ] `oracle.ps1 -Area irr`, `xirr`, `rate`, `npv`, `loans` and `depreciation` on Windows before the next release
      candidate (ADR-0208)
