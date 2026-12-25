Product: ExChart
Kind: Added
Docs: exchart/series#gauges
ADR: 0959

A few figures, each against its limit, can be read on dials. `Gauge` on a chart's definition (`gauge` in TypeScript) draws its one series of Amounts as an arc a name, on a dial each or as rings of one dial, and a Level as a needle. With a target each arc is the share of it, and a line across every dial is 100%. All dials have one scale with its ends written, and a value past the end asked for makes the scale longer, never the arc shorter.
