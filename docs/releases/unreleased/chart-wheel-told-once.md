Product: ExChart
Kind: Fixed
Docs: exchart/tooltip#zooming-and-moving
ADR: 0933

On a page that was busy, one turn of the wheel over a chart could raise `OnRangeChanged` (`onRangeChanged`) twice, and a page that asks a server asked it twice: the page took the wheel for at rest before it had heard its next notch. It is raised once now, however busy the page is.
