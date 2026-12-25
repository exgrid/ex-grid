Product: ExChart
Kind: Added
Docs: exchart/series#violins-and-every-value
ADR: 0947

A Distribution may show how its values lie. `DistributionRule.Outline` (`outline: true` in TypeScript) estimates a violin's outline about each box, with Silverman's bandwidth or one you give, and `Dots` (`dots: true`) draws every value at its own height, aside only where it would touch another; together they stand to the two sides of the box. The Notes say how the outline was made and what its width means. Outlines a database computed are handed in as they are, with `Density` to say how.
