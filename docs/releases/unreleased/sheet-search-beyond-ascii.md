Product: ExSheet
Kind: Fixed
Docs: exsheet/functions
ADR: 0047

`SEARCH` answers for Japanese, Chinese, Korean, Cyrillic and accented text, which it refused with `#VALUE!`: `=SEARCH("会議","臨時会議費")` is 3. It still refuses where the answer would depend on whether Excel tells a small letter from its capital, full width from half, or Hiragana from Katakana, which has not been observed.
