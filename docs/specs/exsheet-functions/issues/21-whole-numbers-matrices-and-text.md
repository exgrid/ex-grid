# 21: The functions of whole numbers, matrices, engineering and text

Status: ready-for-human
Roadmap: ExSheet — The answers of the whole-number, matrix, engineering and text functions are read against Excel itself

**What to build:** the third group of
[ADR-0840](../../../adr/0840-functions-are-admitted-from-microsofts-documentation-and-refused-where-it-leaves-a-case-open.md),
in both engines.

**Blocked by:** none.

- [x] The functions declared in both engines, each from its page in Microsoft's reference
- [x] The pages' examples as `documented` cases, and what the pages say in words or leave open as `uncertain` ones, in
      `ExcelCases/integers.json`, `engineering.json`, `matrices.json` and `characters.json`
- [x] What the Sheet's culture decides, in `tests/cases/sheet/text-functions-culture.json`
- [x] The differential run over random calls of each
- [x] The catalogue rows Supported; the Docs Site's Functions page has an Example of them
- [ ] `oracle.ps1 -Area integers`, `engineering`, `matrices` and `characters` on Windows before the next release
      candidate (ADR-0208)
