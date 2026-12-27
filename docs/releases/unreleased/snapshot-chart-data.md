Product: ExChart
Kind: Added
Docs: exchart/spec#a-file-as-a-table
ADR: 0322

`snapshotChartData(snapshot)` in `@ex-grid/chart` reads what `@ex-grid/data` read from a file as a Chart Spec's table, as `SnapshotChartData` does in C#. An application no longer converts its dates itself, and a server on Node.js 22 needs no global `Temporal` to check a spec with `answerChartSpec`.
