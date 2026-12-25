Product: ExChart
Kind: Added
Docs: exchart/series#chord-diagrams
ADR: 0953

Flows that run both ways, such as who lends to whom, can be drawn around a ring as a chord diagram: say `As = FlowShape.Chord` on the definition's `Flows` (`as: 'chord'` in TypeScript). Each name is an arc as long as all that leaves it and all that comes to it, in the axis' own order, and each flow a ribbon as wide at the ring as its value, with an arrow where it arrives. Two flows of opposite ways are two ribbons, and one from a name to itself is a loop. A Sankey diagram still refuses flows that run in a loop, and says that a chord diagram draws them.
