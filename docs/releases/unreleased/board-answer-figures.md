Product: ExBoard
Kind: Behaviour
Docs: exboard#the-draw-board-tool
ADR: 0761

`draw_board`'s answer (`BoardSpec.Answer`, `answerBoardSpec`) now ends with the key figures of what was drawn, so that the model can state the result: each figure with its comparisons, a pivot's report as a small table, each number column of a grid summed with its least and greatest value, and a chart series' first, last, least and greatest value. Aggregated values of your data therefore reach the model where only the Board's description did; the rows still do not. To keep them from it, pass `figures: false` (`BoardSpec.Answer(call, tables, culture, diff, drawn, figures: false)`, `answerBoardSpec(call, tables, { figures: false })`), which answers as before. `BoardSpec.SayFigures` and `sayFigures` say them on their own.
