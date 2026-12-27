Product: ExChart
Kind: Behaviour
Docs: exchart#what-a-page-loads
ADR: 1024

A Blazor page with a chart and no grid loads 243 kB of the family's scripts, gzipped, where 0.7.0 took 677 kB, and another 86 kB with its first map, gauge, saved file or 3D surface. A Content Security Policy or a proxy that lists the package's files names the folder `_content/ExChart/` instead, because two of its three scripts have names that change with what they hold.
