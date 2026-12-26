Product: ExChart
Kind: Behaviour
Docs: exchart/surface#a-surface
ADR: 0967

A 3D surface's colours part at round values, as a contour map's do, and a line runs over the surface where two of them meet. Until now it had nine equal bands from its lowest value to its highest, and each face one colour, that of its mean. The values, and what a page hands in, are read as before; the colours of every surface change. With a `Centre` the colours part at the centre, where one neutral band lay across it. `Contours` gives your own values.
