Product: ExChart
Kind: Added
Docs: exchart/spec#names-in-groups--from-columns
ADR: 0755

A Chart Spec's labels axis takes `groups`, the columns that say which groups its positions stand in, outermost first, such
as `["region"]` beside an `x` of `country`. Each group's positions stand together wherever their rows are, and its name is
written once under them. A line or an event names a position whole, `Asia / Other`, where two groups hold the same label.
