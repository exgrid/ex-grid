# 30: GROUPBY and PIVOTBY

Status: ready-for-human
Roadmap: ExSheet — The reports GROUPBY and PIVOTBY give are read against Excel itself

**What to build:** `GROUPBY` and `PIVOTBY`, by
[ADR-0846](../../../adr/0846-groupby-and-pivotby-lay-out-what-accounts-of-excel-agree-on-and-refuse-the-rest.md), in both engines.

**Blocked by:** none.

- [x] Both functions declared in both engines, with totals, orders, filters and the parts `PERCENTOF` takes
- [x] Several functions side by side in `GROUPBY`
- [x] The cases in `ExcelCases/grouping.json`, all `uncertain`: Microsoft's pages show their results in pictures only
- [x] The differential run over random calls of each
- [x] `.xlsx`: `_xleta.` on the functions `HSTACK` holds
- [x] The catalogue rows Supported; the Docs Site's Functions page has an Example, and Formulas says what is refused
- [ ] `oracle.ps1 -Area grouping` on Windows before the next release candidate (ADR-0208)
- [ ] After it: open the cases ADR-0846 refuses by the layout Excel gives, `total_depth` left out first
