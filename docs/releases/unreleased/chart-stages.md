Product: ExChart
Kind: Added
Docs: exchart/series#funnels-and-pyramids
ADR: 0952

How many got through each step, and where the rest were lost, can be drawn as a funnel or as a pyramid. A series of the new Series Kind `Stage` (`stage` in TypeScript) holds a value at each step, and each is a bar as wide as that value, with its share of the step before written between the two. Several series stand side by side on one scale. A step larger than the one before it, or without a value, is named in a note.
