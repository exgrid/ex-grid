Product: ExPivot
Kind: Added
Docs: expivot/sources#a-server-s-source
ADR: 0762

`PivotAnswer.Merged` (`PivotAnswer.merged` in TypeScript) merges some leaves of an answer into one set of records, a `PivotLeafTotal`: how many records they hold, and any Aggregation over them, exact where the parts are and never a total of totals. A host that reads one figure out of an answer, such as a quarter out of days, uses it in place of adding up what it reads.
