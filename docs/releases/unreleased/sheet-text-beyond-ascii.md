Product: ExSheet
Kind: Fixed
Docs: exsheet/formulas
ADR: 0047

`COUNTIF`, `SUMIF` and their kin, exact `VLOOKUP`, `HLOOKUP` and `MATCH`, and `SEARCH` answer for Japanese, Chinese, Korean, Cyrillic and accented text, and `UPPER`, `LOWER` and `PROPER` leave characters that have no case. They were `#VALUE!` as soon as a criterion, a key or one cell of the range held a character beyond ASCII, so a table with a Japanese heading refused `=COUNTIF(B1:B5,100)`. A number criterion also passes over ASCII text such as `N/A` and `Amount ($)`. A Formula is still `#VALUE!` where the answer would depend on whether Excel tells a small letter from its capital, full width from half, or Hiragana from Katakana.
