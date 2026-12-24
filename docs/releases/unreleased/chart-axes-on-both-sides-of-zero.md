Product: ExChart
Kind: Fixed
Docs: exchart/panels#panels
ADR: 0251

With a right-hand axis, where one axis' values all lay below zero and the other's above it, the series above zero was not drawn, and nothing said so. Zero now stands in the middle of the panel and both are drawn.
