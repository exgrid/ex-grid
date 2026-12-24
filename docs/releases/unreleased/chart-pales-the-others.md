Product: ExChart
Kind: Behaviour
Docs: exchart/tooltip#following-one-series
ADR: 0931

Pointing at a series, on its line, bar, area or slice or on its name in the legend, turns the other series of its panel pale until the pointer leaves it, and so do the arrow keys and a tap. Nothing changes beside the series, while points are selected, or in a saved picture. `FollowsSeries="false"` (`followsSeries: false`) leaves every series as it was.
