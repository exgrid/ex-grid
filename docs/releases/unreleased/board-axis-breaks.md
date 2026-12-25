Product: ExBoard
Kind: Added
Docs: exchart/spec#one-value-far-from-the-others
ADR: 0945

An AI can have a chart of `draw_board` leave out the empty stretch between one far value and the others, `"axisBreaks": [{ "axis": "left" }]`, without having seen the values. The tool's answer says what was left out, or which value stands inside a break the AI wrote.
