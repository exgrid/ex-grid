# 24: Arrays taken apart and put together

Status: ready-for-human
Roadmap: ExSheet — The answers of the functions that reshape arrays are read against Excel itself

**What to build:** the fifth group of
[ADR-0840](../../../adr/0840-functions-are-admitted-from-microsofts-documentation-and-refused-where-it-leaves-a-case-open.md),
in both engines.

**Blocked by:** none.

- [x] The 14 functions declared in both engines, each from its page in Microsoft's reference
- [x] The pages' examples as `documented` cases, and what the pages say in words or leave open as `uncertain` ones, in
      `ExcelCases/stacking.json`, `taking.json`, `wrapping.json` and `trimming.json`
- [x] `RANDARRAY` drawn from the Sheet Seed, volatile, the same in both engines (`tests/cases/sheet/random.json`)
- [x] The differential run over random calls of each
- [x] The catalogue rows Supported; the Docs Site's Functions page has an Example of them
- [ ] `oracle.ps1 -Area stacking`, `taking`, `wrapping` and `trimming` on Windows before the next release candidate
      (ADR-0208)
