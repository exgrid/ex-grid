Product: ExPivot
Kind: Behaviour
Docs: expivot/values#distinct-count-and-median
ADR: 0880

A pivot source of your own that says it answers every Aggregation now says so of Distinct Count and Median too, which
need the new parts `itemTally` and `numberTally`. Until it answers them, name the Aggregations it does answer in its
features, and the user is offered only those.
