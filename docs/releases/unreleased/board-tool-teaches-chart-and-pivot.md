Product: ExBoard
Kind: Behaviour
Docs: exboard#the-draw-board-tool
ADR: 0723

`draw_board`'s definition (`BoardSpec.Tool`, `boardSpecTool`) now describes a chart view and a pivot's layout in full: a chart's axis and series, with what each series kind means, in the Chart Spec's own definitions, and a pivot's form, totals, fields with their sorts, Hidden Items, Label and Value Filters, and values with their Aggregations. A model given `draw_board` alone no longer has to guess them. The schema grows from about 3,900 to 13,800 characters written without spaces; a host that hands it to its model changes nothing, and pays the longer definition on each turn that offers it.
