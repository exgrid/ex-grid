Product: ExChart
Kind: Fixed
ADR: 1023

A Blazor page with a chart and no grid no longer loads the grid's script, and a page with a grid alone downloads 364 kB of script, gzipped, where 0.7.0 took 419 kB.
