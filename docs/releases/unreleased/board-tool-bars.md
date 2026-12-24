Product: ExBoard
Kind: Behaviour
Docs: exboard#the-draw-board-tool
ADR: 0750

`draw_board`'s definition (`BoardSpec.Tool`, `boardSpecTool`) tells a model that a chart view draws bars, the `amount`
kind and its `stack`, where it said that a chart draws no bars. A host that hands it to its model changes nothing; a model
asked for a P&L by desk can now answer with bars. The definition is about 600 characters longer.
