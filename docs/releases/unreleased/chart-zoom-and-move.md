Product: ExChart
Kind: Added
Docs: exchart/tooltip#zooming-and-moving
ADR: 0933

A chart is zoomed about what is pointed at, by the wheel with Ctrl or Cmd held, by two fingers, and by `+` and `-` about the position the keys are on; once it is narrowed, it is moved along by a drag along the names under its plots, by the wheel turned sideways or with Shift held, and by Shift with an arrow. `OnRangeChanged` is raised once a gesture, when it is over. `Zoom` (`zoom`) takes the plain wheel too, or leaves the wheel and two fingers to the browser.
