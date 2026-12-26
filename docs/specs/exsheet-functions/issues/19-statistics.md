# 19: The statistics that were left

Status: ready-for-human
Roadmap: ExSheet — The answers of the statistics added from Microsoft's documentation are read against Excel itself

**What to build:** the statistical functions of
[ADR-0840](../../../adr/0840-functions-are-admitted-from-microsofts-documentation-and-refused-where-it-leaves-a-case-open.md)'s
first group, in both engines, and `AGGREGATE`'s function numbers 13 and 16 to 19.

**Blocked by:** none.

- [x] The 51 functions declared in both engines, each from its page in Microsoft's reference
- [x] The pages' examples as `documented` cases, and what the pages say in words as `uncertain` ones, in
      `ExcelCases/statistics.json`
- [x] `AGGREGATE` 13 and 16 to 19 answer as Excel was recorded to (AGGREGATE-027 to 031, IFERROR-018)
- [x] The differential run over random calls of each
- [x] The catalogue rows Supported; the Docs Site's Functions page has an Example of them
- [ ] `oracle.ps1 -Area statistics` on Windows before the next release candidate (ADR-0208)
