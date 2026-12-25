Product: ExChart
Kind: Fixed
Docs: exchart/series#gaps
ADR: 0253

A value of a Level with a gap on either side, or the only one in the range shown, was drawn nowhere unless its marker key asked for markers. It now always has a marker.
