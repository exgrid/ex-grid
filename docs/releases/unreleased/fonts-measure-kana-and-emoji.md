Product: ExGrid
Kind: Fixed
Docs: exgrid/appearance#font-size-and-family
ADR: 0630

A grid given a `font` charges kana, CJK punctuation and emoji what the browser paints them at, instead of one em each. A Number whose format holds a character its font lacks is charged at least the em for it, so it may show `####` a pixel or two earlier than it did, and never paints past its cell.
