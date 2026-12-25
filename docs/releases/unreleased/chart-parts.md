Product: ExChart
Kind: Added
Docs: exchart/series#treemaps-and-sunbursts
ADR: 0950

What a whole is made of can be shown on several levels at once, as a treemap or as a sunburst. A series of the new Series Kind `Part` (`part` in TypeScript) is a branch of the first level and holds its parts, each with its value and its names below; `Parts` on the definition says which form. Two parts of one value have one area in a treemap, whichever branches they are in. A second value can be read by colour, and a click on a branch chooses everything in it.
