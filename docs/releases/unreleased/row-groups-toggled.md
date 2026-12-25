Product: ExGrid
Kind: Added
Docs: exgrid/data#row-groups-and-subtotals
ADR: 0801

A grouped source's `groups` answers the groups opened or closed one by one, each by the values of its path (`toggled`; in C#, `Toggled`), and takes them back (`setToggled`, `SetToggled`), so a Consumer can keep which groups a user opened. A group with no rows then is kept, and stands as it was left when it has some.
