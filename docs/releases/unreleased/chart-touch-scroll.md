Product: ExChart
Kind: Behaviour
Docs: exchart/tooltip#reading-by-key-and-by-touch
ADR: 0930

A finger moved up or down over a chart scrolls the page, and two fingers zoom it, as beside the chart. It did neither, because the plots took every touch for the drag that narrows the range, and such a swipe ended in a click. A finger moved along a plot still narrows the range. On a chart whose positions run down, where that drag would be the scroll itself, a finger no longer narrows it: Chart Filters take the range typed.
