Product: ExChart
Kind: Added
Docs: exchart/series#maps
ADR: 0961

Names can stand on a map. `Map` on a chart's definition (`map` in TypeScript) takes your outlines, read from GeoJSON by `MapOutlines.FromGeoJson` (`mapOutlines`), and places by longitude and latitude: a Level is the colour of its region, an Amount a disc whose area is its value. Areas are true everywhere, a region without a value is hatched, and a name the map does not have is said under the chart. The packages ship no borders.
