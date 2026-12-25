Product: ExChart
Kind: Added
Docs: exchart/tooltip#a-stream-of-values
ADR: 0938

A chart takes what came since it was made: `definition.updated({ points, bars, from })`, `Updated(ChartUpdate)` in .NET, puts the points that came into their series and lets go of what is older than `from`. What the last update brought or changed is marked in its series' colour until the next, and the tooltip says what a changed value was; `marksUpdates: false` (`MarksUpdates="false"`) draws no mark. In Blazor only what came crosses to the browser. A drag, a box, a wheel and a pinch go on while a chart is updated, and stay on the date they were begun at.
