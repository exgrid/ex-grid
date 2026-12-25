Product: ExBoard
Kind: Added
Docs: exboard#one-large-figure
ADR: 0760

A Board takes a fourth kind of view, `figure`: one number shown large, an Aggregation of one column over the rows its `where` keeps. It may be divided by another figure (`per`, a margin or a share), compared with any number of others (`compare`, each with its difference), toned by its sign, or reversed where a rise is bad, and drawn with a small line of its history (`trend`). Each part is left out or combined. A link narrows it, and over a server it is asked of the source's Pivot Source (`BoardSource.Pivot`, `BoardSource.pivot`). Its size and colours are the tokens `--ex-board-figure-size`, `--ex-board-trend-color` and the theme's tones. `draw_board`'s definition describes it, and grows from about 16,500 to 21,100 characters.
