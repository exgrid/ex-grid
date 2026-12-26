Product: ExChart
Kind: Added
Docs: exchart/surface#coloured-by-another-value
ADR: 0967

A 3D surface's faces can be coloured by another value than its height, such as the volume traded at each strike and tenor (`Colour`, `colour` in TypeScript); the lines on it stay the height's, and a note says whose the colours are. `Wireframe` draws the grid's lines alone, and `FloorContours` the lines on the floor as well.
