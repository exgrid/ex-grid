Product: ExSheet
Kind: Behaviour
Docs: exsheet/formatting#text-over-empty-cells
ADR: 0874

A text too long for its cell runs on over the empty cells beside it, as in Excel, where it was cut with an ellipsis at its
own cell's edge. It ends in the ellipsis only where a cell that holds something stops it. The cells under it stay empty,
to a press, copy and a test that reads them. A Sheet with such a text reads its font's glyph widths, so a test of your own that shows one
in an emulated document (jsdom, happy-dom), which measures no glyph, is refused by name: run it in a browser, or give the
emulation a width.
