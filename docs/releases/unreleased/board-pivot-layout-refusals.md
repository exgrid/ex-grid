Product: ExBoard
Kind: Fixed
Docs: exboard#the-draw-board-tool
ADR: 0723

`draw_board` threw, instead of answering with a refusal, for a pivot whose value is captioned as a column is named, or whose field stands in two places, or that sorts or filters by a value it does not have. Reading a Board now refuses each by its path, with what to write instead, so the model that wrote it corrects its call. The tool's definition no longer says that `top` and `bottom` count items by default: they name their `basis`.
