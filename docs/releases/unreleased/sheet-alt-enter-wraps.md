Product: ExSheet
Kind: Behaviour
Docs: exsheet/formatting#row-heights-and-wrapped-text
ADR: 0873

Alt+Enter breaks a line in any cell of a Sheet and in its Formula Bar, and the cell it is committed to wraps, as in Excel,
where the key did nothing before. A text your code enters with a line break is written as given, and wraps where its
format says so. A Chrome of your own that draws the Cell Editor is told `lines` in the middle of an edit then, and draws a `textarea` for its `input`.
