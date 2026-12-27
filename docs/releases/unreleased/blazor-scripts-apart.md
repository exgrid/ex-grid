Product: ExChart
Kind: Fixed
ADR: 1023

A Blazor page with a chart and no grid no longer loads the grid's script: it downloads 321 kB of script, gzipped, where 0.7.0 took 677 kB. A page with a grid alone downloads 364 kB instead of 419 kB.
