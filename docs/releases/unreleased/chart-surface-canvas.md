Product: ExChart
Kind: Fixed
Docs: exchart/surface#many-points
ADR: 0967

A 3D surface of many points turns smoothly: over 400 faces it is painted on a canvas. In a headless Chrome one frame of 100 by 100 points took 37 ms where it took 149, and one of 200 by 200 took 94 where it took 640. A point behind the surface no longer shows through it, and the pointer reads the face it is on.
