Product: ExBoard
Kind: Behaviour
Docs: exboard#the-draw-board-tool
ADR: 0753

`draw_board`'s definition (`BoardSpec.Tool`, `boardSpecTool`) tells a model that a chart's axis takes `"down": true`, which
draws horizontal bars, and when to choose them. A host that hands it to its model changes nothing; a model asked for
exposure by counterparty can now answer with bars that lie beside their names.
