Product: ExSheet
Kind: Added
Docs: exsheet/functions#functions-at-work
ADR: 0842

`TEXTSPLIT`, `TEXTBEFORE` and `TEXTAFTER` cut a text by delimiters, and `REGEXTEST`, `REGEXEXTRACT` and `REGEXREPLACE` by a regular expression, in PCRE2's syntax as in Excel. A pattern ExSheet does not read, or whose answer depends on a setting Excel does not publish, such as an accented letter under `\w`, is refused with `#VALUE!`.
