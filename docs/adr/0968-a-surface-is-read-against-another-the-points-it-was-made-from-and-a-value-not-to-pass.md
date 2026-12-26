# A surface is read against another, the points it was made from, and a value not to pass

*Decided on 2026-12-26, with [ADR-0967](0967-a-surfaces-colours-part-at-round-values-inside-its-faces-and-may-say-another-value-than-its-height.md).*

## Context

A surface alone answers "what shape is it". The questions asked of one at a desk are all comparisons:

- **What moved since yesterday?** Two surfaces, and what lies between them.
- **Does the fit hold?** A fitted surface and the quotes it was fitted to. A surface that misses a quote by half a point looks as smooth as one that hits it.
- **Where do we pass the limit?** One value, and the places where the surface has it.

Plotly puts several surfaces and a scatter into one scene, and leaves it to the reader to see which is above. None of the libraries compared has the difference, the distance of a quote from the surface, or a level's line as a thing of its own.

## Decisions

### Another surface, and the difference

`compared` (`SurfaceDefinition.Compared`) is another surface **at the same points**, with a title: "Yesterday". It is laid over the first as **bare lines**, so that the two are told apart by form and not by a second set of colours. Flat, they are broken lines of its Contours.

- The same points, or refused by name. Two grids of other strikes would have to be interpolated onto one another, and ExChart interpolates nothing ([ADR-0257](0257-notes-and-interpolated-series-are-the-consumers-said-as-such.md)).
- The tooltip says both values **and the difference**, written with its sign. A slice draws both lines. The table lists both.
- **A button, Difference, turns the surface into it**: this one less the other, coloured about 0, a hole where either has one. `difference` says that it is first seen so, and the View holds what the viewer chose ([ADR-0272](0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md)).
  The title of the values stays, and a Note says what the height now is: "The height is Volatility less Yesterday."
- The vertical scale holds both, so neither is cut off.

### The points it was made from

`quotes` (`SurfaceDefinition.Quotes`) are points of their own, each at an x, a y and a value, with a name if they have one: an instrument. Each is drawn **where it was quoted**, with a line to the surface: a filled mark above it, a hollow one below.

- The tooltip says the quote, the surface's value there **and how far it lies off it**.
- Between the surface's points its value is read on its faces, as they are drawn, and never by another method.
- One outside the surface has nothing to be held against. It is left out, and a Note counts it.
- The summary names the one farthest off ([ADR-0275](0275-a-chart-is-read-aloud-as-a-summary-and-as-a-table.md)).

### A value the surface is read against

`levels` (`SurfaceDefinition.Levels`) are values with a name and, if they have one, a tone: a limit is `negative`, a target `positive`. Each is a **heavy line on the surface wherever it has that value**, and round the walls at its height with its name. Flat, it is a line of the map. On a slice it is a Reference Line.

- The summary says how many of the points lie above it.
- **A level the surface does not reach is said to be out of its reach**, in a Note, and the vertical scale still holds it, so that how far away it is can be seen.
- Drawn as a line and not as a plane. A plane hides what lies under it, which is half of the surface.

### On a logarithmic scale

A value at or below zero among any of them keeps the vertical scale proportional, and a Note says whose value it is ([ADR-0312](0312-a-surfaces-axes-may-place-their-values-by-value-or-by-logarithm.md)).

### A Chart Spec says it

`compared` is another column of the surface's rows, or a column of another table whose rows stand at the same x and y. A row of that table that stands nowhere on the surface is left out, and the answer says how many. `quotes` name a table of their own. A level's value is written in the spec, which the answer says, or read from a table, as a
Reference Line's is ([ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)). `difference: true` is for a question of what changed.

## Rejected

- **More than one surface to compare with.** Three sets of bare lines are read by nobody. The slices, which may be several, answer it.
- **Two surfaces each with their colours, one half transparent.** See ADR-0967 on opacity.
- **A quote moved onto the surface**, or left out because it lies far off. How far off it lies is what it is drawn for.
- **Colouring the faces past a limit.** The bands already say heights, and the line says where the limit is. A Consumer that wants two colours hands in the limit as the `centre`.
