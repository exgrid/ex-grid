Product: ExBoard
Kind: Added
Docs: exboard#the-draw-board-tool
ADR: 0814

A Board's chart view takes the Chart Spec's `referenceLines`: a limit read from an input of its own, an average, a target the user said. A limit's input is one of the chart's, so a link that narrows the points narrows the limit with them, and a desk's limit is never drawn against another desk's figures. `draw_board`'s definition is about 2,200 characters longer on each turn that offers it.
