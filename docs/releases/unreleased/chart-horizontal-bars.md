Product: ExChart
Kind: Added
Docs: exchart/series#horizontal-bars
ADR: 0753

A chart draws horizontal bars. `Down = true` on the axis (`down: true` in TypeScript, `"down": true` in a Chart Spec) runs
its names, dates or numbers down the side, so that each name stands whole beside its bar: for long names, or many of them.
The bars lie from zero, side by side or stacked as the upright ones, and panels stand side by side. It takes Amounts, and
Levels over them, and refuses any other Series Kind by name.
