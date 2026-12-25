Product: ExPivot
Kind: Added
Docs: expivot/sources#a-server-s-source
ADR: 0783

A Pivot Source over your own server can answer a field's groups in place of its values, so a report by month asks for
twelve Items: declare `GroupsFields` (`groupsFields`) in its `PivotSourceFeatures` and group by the question's `Groups`.
A source that does not declare it is asked what it was asked before, and Group… is disabled over it.
