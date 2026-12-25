Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0954

A Chart Spec draws an organization chart or a network by the kind `node`: a row a name, with the one above it in the column `under` names, or with a table of `edges`; or a row for each pair of names that is joined, by `from` and `to`. The answer to the model says how many names there are, who is at the top or the most joined, and how many names could be written.
