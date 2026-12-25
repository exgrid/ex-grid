Product: ExChart
Kind: Added
Docs: exchart/scatter#rows-read-on-many-columns
ADR: 0949

Rows can be compared on many columns at once. A series of the new Series Kind `Profile` (`profile` in TypeScript) draws each row as a line across a scale for every column, or, with `Profiles` as a matrix, as a dot in a scatter of every two columns. A drag down one scale chooses the rows there, and a drag down another keeps those that are in both; the row under the pointer stands out everywhere. Each column has its own scale, format code and direction, and a column of names has its own order.
