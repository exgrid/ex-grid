Product: ExChart
Kind: Added
Docs: exchart/panels#appearance-keys
ADR: 0936

A Chart Definition may put Appearance Keys first: `firstKeys` (`FirstKeys` in .NET) take their looks before those of its own series, so that a chart drawn from a part of the rows keeps the colours of the whole. `withLooksOf` (`WithLooksOf`) does it for a Chart Spec's reading.
