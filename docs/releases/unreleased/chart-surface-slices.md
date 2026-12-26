Product: ExChart
Kind: Added
Docs: exchart/surface#several-slices-at-once
ADR: 0969

Several slices of a 3D surface can be compared in one chart: a click with Ctrl or Cmd held, or with "Compare slices" on a phone, adds one or takes it away. `Slices` and `OnSlicesChanged` hold them for the page in place of `Slice` and `OnSliceChanged`, which still take one; `SurfaceDefinition.Slices` says those first drawn.
