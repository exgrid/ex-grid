Product: ExChart
Kind: Fixed
Docs: exchart/panels#panels
ADR: 0251

A line or a step lying along the end of its axis was left out where its value, as computed, stood a rounding error past the axis' last tick (an amount of 2.5 in a fifth of a year is 12.500000000000002 a year). It is drawn.
