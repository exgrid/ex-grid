Product: ExChart
Kind: Fixed
Docs: exchart/series#axes
ADR: 0257

A numbers axis switched to Categories under Chart Filters wrote its positions as tenors, so the years 2025 to 2027 read `2025Y` to `2027Y`, and a curve's note wrote its Segments' bounds the same way, `30Y–40Y`. Both are written as the axis writes them, `2025` and `30–40`. An axis that names its positions, or has a format, is as it was wherever the name or the format says the position.
