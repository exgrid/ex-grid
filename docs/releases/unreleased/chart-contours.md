Product: ExChart
Kind: Added
Docs: exchart/surface#read-from-above-as-a-contour-map
ADR: 0948

A surface can be read flat, as a contour map: lines at round values over bands of colour, each line with its value written on it. Every surface has a "Contour map" button that turns to it and back, and `Flat = true` (`flat` in TypeScript) shows it so first. `Contours` gives the values its lines are drawn at. With a `Centre` the line at that value is heavier, so a P&L shows where the losses begin. `SurfaceView.Flat` says which of the two the viewer chose.
