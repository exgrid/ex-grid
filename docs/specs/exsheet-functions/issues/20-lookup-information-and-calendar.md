# 20: LOOKUP, the information functions and the calendar ones

Status: ready-for-human
Roadmap: ExSheet — The answers of LOOKUP, the information functions and the calendar functions are read against Excel itself

**What to build:** the second group of
[ADR-0840](../../../adr/0840-functions-are-admitted-from-microsofts-documentation-and-refused-where-it-leaves-a-case-open.md),
in both engines.

**Blocked by:** none.

- [x] The 22 functions declared in both engines, each from its page in Microsoft's reference
- [x] The pages' examples as `documented` cases, and what the pages say in words or leave open as `uncertain` ones, in
      `ExcelCases/lookup.json`, `information.json` and `calendar.json`
- [x] `NETWORKDAYS.INTL`, `WORKDAY.INTL` and `ECMA.CEILING` written to a file without `_xlfn.`, as MS-XLSX lists them
- [x] The differential run over random calls of each
- [x] The catalogue rows Supported; the Docs Site's Functions page has an Example of them
- [ ] `oracle.ps1 -Area lookup`, `information` and `calendar` on Windows before the next release candidate (ADR-0208)
