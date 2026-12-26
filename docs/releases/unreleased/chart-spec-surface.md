Product: ExChart
Kind: Added
Docs: exchart/spec#a-3d-surface-and-intervals
ADR: 0967

A Chart Spec's `surface` says all that a surface can show: `colour` for another column its faces are coloured by, `wireframe`, `floorContours`, `compared` and `difference` for another surface, `quotes`, `levels`, `slices` opened beside it and `seenFrom`. `draw_board` takes them in a chart view as well, and its definition is about 3,800 characters longer on each turn that offers it.
