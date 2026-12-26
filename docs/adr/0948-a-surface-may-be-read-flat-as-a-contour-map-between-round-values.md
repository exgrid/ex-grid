# A surface may be read flat, as a contour map between round values

*Item 29 of the list the user asked for on 2026-12-24 ("in principle, support what the competitors can do"): contour lines. Plotly, SciChart and Highcharts have them as a series of their own.
Decided inside that request, for the user to change.*

## Context

A turned surface ([ADR-0274](0274-a-3d-surface-takes-a-grid-and-is-turned-zoomed-and-sliced.md)) shows a shape at once: where the smile is steep, that the wing lifts at one tenor. It answers no question that has a number in it. "Where does this
book begin to lose money?" "Which strikes are above 12%?" A height in a turned box is read against a wall behind it, and the far side of a ridge is not seen at all. The slice answers for one tenor at a time.

The same values seen from straight above answer both: a line runs through every place that has one value, its value is written on it, and the two axes are read as on any chart. It is how a map shows a mountain.

What the competitors do with it:

- **Plotly's `contour`** offers smoothed lines (`line.smoothing`, 0 to 1.3), at most so many levels (`ncontours`), values on the lines if asked for (`contours.showlabels`), and can fill a gap (`connectgaps`).
- **Highcharts' `contour`** draws with WebGPU, "not generally supported by all modern browsers" in its own words; its bands may run into one another (`smoothColoring`).
- **ECharts** has one among its custom series, to be installed beside it.
- In none of them is it the 3D surface the page already has, seen from above: it is another series, given the data again.

## Decisions

### It is the Surface, seen flat, and the viewer turns from one to the other

A **Contour Map** is no Series Kind and no component. `SurfaceDefinition` gains `flat` (`Flat`): whether it is **first** seen flat. The values, the holes, the Notes, the method, the centre and the scales are what they were.

Every surface has a button, **Contour map**, that turns to it and back, and the turn the 3D form had waits for it. What the viewer chose is part of the `SurfaceView` that is raised and taken back
([ADR-0272](0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md)): `flat` there is true, false, or absent for "as the definition says".

Flat, there is nothing to turn, zoom or pan, so a drag does nothing, the wheel and a finger scroll the page, and the drawing is no stop of the keyboard's. The tooltip still names the nearest point, a click still draws its slice, and the table and
the files are the surface's.

### The lines stand at round values, nine bands at most

Lines at a ninth of the way from 9.2 to 11.4 would each be labelled 9.44, 9.69 and 9.93: correct and unreadable. So the levels are **round**: a step of 1, 2, 2.5 or 5 of some power of ten, the least that parts the values into nine bands or fewer, for the nine
colours the surface has. The bands run to the round value at or past the lowest and the highest.

- **About a `centre`** ([ADR-0310](0310-a-surface-shows-its-colour-bar-and-its-colours-may-diverge-from-a-centre.md)) they are counted from it, four at most to either side and as many on both. The centre is itself a line, and a **heavier** one: on a P&L it is where the losses begin,
  the one line the map is opened for.
- **On a logarithmic scale** ([ADR-0312](0312-a-surfaces-axes-may-place-their-values-by-value-or-by-logarithm.md)) within a decade they are the round values above; over more, 1, 2 and 5 of each decade while nine bands hold them, then decades, then every second or third. About a centre each
  is one ratio from the next: 1.25, 2, 5, 10 or a power of ten.
- **`contours`** (`Contours`) gives the Consumer's own: a limit, a strike's worth of volatility. They are finite, rising and one at least, or refused by name. A level a logarithmic scale cannot show is left out.

A level is a decimal, not the sum of so many steps: 0.3 and never 0.30000000000000004. The TypeScript and the C# engine choose the same ones, held by `tests/cases/chart/contours.json`.

### A colour is a band, and the colour bar is as high as what it holds

A band has one colour, from the surface's own nine: the lowest and the highest band take the first and the last. About a centre a band's colour is how far it reaches from it, alike on both sides. The colour bar beside the map shows each band as high as the
values it holds, on the map's own scale, and labels its levels. With more bands than colours, two beside one another may share one; the line parts them, and a Note says so.

The 3D form is **unchanged**: nine equal bands from the lowest to the highest. Its faces are coloured each by its own mean, and lines drawn at round values would not lie where its colours change.

### Between the points it is linear, and says so

A value stands at a point; a line has to go somewhere between them.

- **On a mesh** ([ADR-0311](0311-a-consumers-triangle-mesh-is-drawn-as-its-own-triangles.md)) it goes where the Consumer's triangles take it (P1), the same as a slice.
- **On a grid** each cell is four triangles about its middle, whose value is the mean of its four corners. A cell whose high corners face one another could be joined either way; its mean says which. That is decided by the data and not by the order they came in.
- **On a logarithmic scale** it is linear in the logarithm, as the faces are.

A Note says which, on every flat surface. **No line is smoothed.** A smooth one looks surer than the points are and runs where no value put it ([ADR-0253](0253-every-series-declares-its-series-kind-and-its-drawing-follows.md)). A Consumer that has a finer truth hands in a finer grid and names
its method ([ADR-0257](0257-notes-and-interpolated-series-are-the-consumers-said-as-such.md)).

**A hole stays a hole.** The cells round it have no colour and no line; the plot's ground shows there.

### The points are marked, and a line says its value

- A **dot** stands at each value the data hold, none where the Consumer interpolated, as in 3D: it is the only place where the map is a fact and not a line between facts. Dots shrink with the room, and where they would be too small to see there are none and a Note says so.
- A line's value is written **along** it, where it runs straightest, once for each piece long enough, clear of the edge and of the others. A line without room for it has none; the colour bar has every level.

### What is said

The summary ([ADR-0275](0275-a-chart-is-read-aloud-as-a-summary-and-as-a-table.md)) says "a contour map" and its lines: "Its lines are at 9.5, 10, 10.5 and 11." Over ten it counts them and names the first and the last.

A Chart Spec's `surface` takes `"flat": true` and `"contours": [10, 12]`, and the answer says the lines and how the map reads between the points, so an AI can tell its user.

### It is drawn in the browser

The levels, their words and the Notes are in both engines. Where the lines lie is the Script Core's alone, as the projection is ([ADR-0370](0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)): C# has never drawn a surface. Whole cells of a row in one band are one polygon,
so 200 by 200 values were drawn in about 0.3 seconds and 11 KB of SVG in the cloud session this was built in (2026-12-25; not a gate).

## Rejected

- **A series kind, or a component of its own.** The page would hold one surface twice, and the viewer could not turn from one to the other.
- **Lines on the 3D form.** They help there too, but its colours are by face, and changing those changes every surface drawn today. Later, if asked for.
- **Zoom in the map.** A finger and a wheel then have two meanings, and the slice reads a tenor exactly. Later, if a map of thousands of points asks for it.
- **A gap filled from its neighbours** (`connectgaps`): a value nobody has.
- **Bands that run into one another.** The reader then reads a colour between two of the bar's.
- **Levels chosen by the viewer.** A saved picture would not say whose they were.
- **Contours of a Heat Map** ([ADR-0906](0906-a-heat-map-reads-each-series-as-a-row-of-colours-and-says-where-a-cell-has-no-value.md)). Its two axes are names, and nothing lies between two names. A surface's may be too (its tenors are), which is why the Note says "in each cell" and the points are marked.

## The 3D form has them as well, 2026-12-26

What was left for later is done: in the 3D form a face is cut at the same round values, in the same bands and with the same lines, so the two forms are one picture seen two ways ([ADR-0967](0967-a-surfaces-colours-part-at-round-values-inside-its-faces-and-may-say-another-value-than-its-height.md)). "The 3D form is unchanged" above no longer holds. A map is read by the keys after Enter, and
several slices are laid over one another from it as from the 3D form ([ADR-0969](0969-a-surface-is-read-with-fingers-and-keys-along-guides-and-several-slices-at-once.md)).
