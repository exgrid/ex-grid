Product: ExChart
Kind: Added
Docs: exchart/spec#a-3d-surface-and-intervals
ADR: 0965

`draw_chart`'s answer of a 3D surface says where it is lowest and highest, and `SurfaceMesh.Figures` (`surfaceFigures` in TypeScript) says it to a page. `ChartSpec.Check` (`checkChartSpec`) checks a Chart Spec against its tables' columns before their data is there.
