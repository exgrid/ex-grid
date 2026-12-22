Product: ExBoard
Kind: Added
Docs: exboard#the-draw-board-tool
ADR: 0720

`describe_data` (`BoardSpec.DescribeTool` and `BoardSpec.Describe` in C#, `describeDataTool`, `answerDescribeData` and `describeSnapshot` in `@ex-grid/board`) tells a model what a Data Handle's table holds without its rows: the rows counted, and each column's name and type as a Board declares an input, its Blanks, a number's or a date's least and greatest value, a boolean's counts, and text's count of distinct values and its three most frequent. Its length grows with the columns, never with the rows.
