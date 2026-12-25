# A Formula names a Sheet in any script without quotes, and an undefined name in any script is `#NAME?`

*Decided on 2026-12-24, in the project thread that builds items 1 to 5 of the gap analysis, "ExSheet opens a practical
Excel file". Found while building defined names (ADR-0832), and settled first because every Japanese workbook meets it.*

## Context

ADR-0047's grammar took a Sheet's name without quotes only in ASCII letters, digits, `_` and `.`. Excel writes a name in
letters of any script without quotes too: `=売上!B2`, in its Formula Bar and in the file it saves. ExSheet refused that
Formula on entry, and since ADR-0330 section 4 refuses a whole file for a Formula it cannot read, it refused to open any
workbook in which one Sheet with a Japanese, Greek or accented name is read from another. `INDIRECT("売上!B2")` answered
`#REF!` for the same reason, which is worse: a plausible answer, and not Excel's.

ADR-0181 let a `LET` bind a name of any script, and kept every other such name refused on entry "as before". Excel takes
`=税率` and shows `#NAME?` until the workbook defines it, exactly as it takes `=TaxRate`.

## Decision

- **A Sheet's name qualifies a Reference without quotes where it is a letter of any script or `_`, then letters of any
  script, ASCII digits, `_` and `.`**, alone, in a 3D Reference's span, before `#REF!`, and in the text `INDIRECT` reads.
  A letter is one UTF-16 code unit of a letter category, as in ADR-0181's names; a name with any other character needs
  its quotes.
- **What is stored keeps the quotes**: `=売上!B2` is held, shown and written as `='売上'!B2`. Excel reads both and shows the
  first. The quoted spelling is the one every reader of a file agrees on, so the difference is one of looks alone.
- **An undefined name of any script is `#NAME?`**, as an ASCII one is, called as a function or not. ADR-0181's refusal of
  it on entry is withdrawn. With it, text typed with a leading sign, `-été`, is the Formula it spells, as Excel's cell
  editor reads it (ADR-0047, third run), where it was kept as text.
- **A Reference ends where a letter of any script follows it**, so `Q1売上` is a name and not the cell `Q1`.

A Linked Table's name stays ASCII (ADR-0049); an Excel Table's is ADR-0833's.

## Consequences

A Formula ExSheet refused is now taken, and none it took reads otherwise. A Consumer who pastes text such as `-項目` from
another program gets `#NAME?` where the text was kept, as Excel gives it and as ExSheet already gave `-item`.
