Product: ExChart
Kind: Added
Docs: exchart/series#names-in-groups
ADR: 0755

A Categories axis takes `Groups` (`groups` in TypeScript): for each label, the names of the groups it stands in, such as a
month's quarter and year. Neighbours that share a name have it said once, under a line as long as they are, or beside them
on an axis that runs down. The tooltip, the table, the files and Chart Filters name such a position whole,
`2026 / Q4 / Oct`. A chart without groups is as it was.
