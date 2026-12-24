Product: ExChart
Kind: Added
Docs: exchart/series#values-written-on-the-chart
ADR: 0813

A series writes its values on the chart beside the points it names, with `PointLabels` (`pointLabels` in TypeScript): its first, last, highest or lowest, or all of them, each saying the value as the tooltip writes it and, where asked, the series' name and the point's own. No label lies over another or over another point's mark; the last values stand at the plot's right, moved apart where they are close, and the Notes count what was left out.
