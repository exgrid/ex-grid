Product: ExChart
Kind: Added
Docs: exchart/series#bars-against-a-target
ADR: 0909

Bars against a target of their own, as in a bullet chart. An Amount's `Target` (`target` in TypeScript) holds a name and a value at each position, such as each desk's limit or each month's budget, and a heavy line stands across each bar at it. The tooltip says how much of it is reached, `98% of Limit 5.0`, the Notes say what the lines are and how many bars have none, the table and the CSV have a column for it, and the summary says at how many positions the bars are above and below, with the largest difference each way. One limit for the whole chart stays a Reference Line.
