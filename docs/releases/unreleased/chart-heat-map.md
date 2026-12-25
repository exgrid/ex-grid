Product: ExChart
Kind: Added
Docs: exchart/series#heat-maps
ADR: 0906

Heat maps. `HeatMap = new HeatMap { Centre = 0, Title = "P&L" }` on a Chart Definition (`heatMap: { centre: 0, title: 'P&L' }` in TypeScript) reads its series by colour: each is a row and each of its values a cell, in nine bands from the lowest value to the highest, or as deep on both sides of the centre. Hiding a row or narrowing the range changes no colour, a cell with no value has none and is counted in the Notes, and cells narrower than a pixel show the highest value they hold, or the one farthest from the centre, and say so. A series that is no Level or Amount, a stack, a limit, an event and a forecast are refused by name.
