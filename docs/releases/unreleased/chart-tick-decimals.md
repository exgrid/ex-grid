Product: ExChart
Kind: Fixed
Docs: exchart/series#numbers-on-a-vertical-axis
ADR: 0810

Ticks finer than four decimals read alike or were written as a value they are not: an axis ticked every 0.00005 said 0.0001 at both 0.00005 and 0.0001, and a logarithmic axis said 0 at every decade under 0.0001. A tick now has as many decimals as its step needs, on both axes, the colour bar and a size's key.
