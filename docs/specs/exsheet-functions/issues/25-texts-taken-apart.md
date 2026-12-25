# 25: Texts taken apart

Status: ready-for-human
Roadmap: ExSheet — The answers of the functions that split texts and match patterns are read against Excel itself

**What to build:** `TEXTSPLIT`, `TEXTBEFORE`, `TEXTAFTER`, `REGEXTEST`, `REGEXEXTRACT` and `REGEXREPLACE`, in both
engines ([ADR-0842](../../../adr/0842-texts-are-cut-by-delimiters-and-by-pcre2s-patterns-which-both-engines-read-themselves.md)).

**Blocked by:** none.

- [x] The 6 functions declared in both engines, each from its page in Microsoft's reference
- [x] PCRE2's patterns read by both engines, held against PCRE2 itself (`tests/cases/sheet/regular-expressions.json`)
- [x] The pages' examples as `documented` cases, and what the pages say in words or leave open as `uncertain` ones, in
      `ExcelCases/delimiters.json`, `splitting.json` and `patterns.json`
- [x] The differential run over random calls of each
- [x] The catalogue rows Supported; the Docs Site's Functions page has an Example of them
- [ ] `oracle.ps1 -Area delimiters`, `splitting` and `patterns` on Windows before the next release candidate (ADR-0208)
