# 29: LAMBDA and the functions that call one

Status: ready-for-human
Roadmap: ExSheet — The answers of LAMBDA, MAP and the functions like them are read against Excel itself

**What to build:** `LAMBDA`, `MAP`, `REDUCE`, `SCAN`, `BYROW`, `BYCOL`, `MAKEARRAY` and `ISOMITTED`, by
[ADR-0845](../../../adr/0845-a-lambda-is-a-value-a-formula-calls-and-what-microsofts-pages-leave-open-is-refused.md), in
both engines.

**Blocked by:** none.

- [x] The syntax: a call after a call, `[y]`, a bound name called
- [x] The eight functions declared in both engines
- [x] The limits on depth and on calls, met at the same step by both engines
- [x] Microsoft's examples as `documented` cases, and what the pages leave open as `uncertain` ones, in
      `ExcelCases/lambda.json` and `mapping.json`
- [x] The differential run over random calls of each
- [x] `.xlsx`: `_xlpm.` on a call, `_xlop.` and `_xleta.` read and written
- [x] The catalogue rows Supported; the Docs Site's Functions page has an Example, and Formulas says what is refused
- [ ] `oracle.ps1 -Area lambda` and `mapping` on Windows before the next release candidate (ADR-0208)
- [ ] After it: a file Excel wrote with `[y]` and with `BYROW(A1:C2,SUM)`, its stored prefixes read against ADR-0330's note
