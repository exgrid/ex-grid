Product: ExChart
Kind: Added
Docs: exchart/series#sankey-diagrams
ADR: 0951

Where something comes from and where it goes can be drawn as a Sankey diagram. A series of the new Series Kind `Flow` (`flow` in TypeScript) holds its flows, each with the name it comes from, the one it goes to and its value, and each is a band as wide as that value from end to end. The columns follow from the flows, or are the axis' `Groups`. A click on a name's bar chooses every flow that meets it, and where what comes in and what goes out of a name differ, the chart says so.
