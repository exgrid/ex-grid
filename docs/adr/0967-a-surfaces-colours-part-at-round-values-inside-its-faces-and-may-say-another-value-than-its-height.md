# A surface's colours part at round values inside its faces, and may say another value than its height

*Decided on 2026-12-26. The user asked for the surfaces to be compared with the competitors' and brought up to them ("polish what can be polished after comparing"), and chose all sixteen items of the list that came of it for 0.7.0. This is the first of
three decisions: how a surface is drawn. The second is what stands beside it ([ADR-0968](0968-a-surface-is-read-against-another-the-points-it-was-made-from-and-a-value-not-to-pass.md)), the third how it is read ([ADR-0969](0969-a-surface-is-read-with-fingers-and-keys-along-guides-and-several-slices-at-once.md)).*

## Context

Compared in 2026-12: Plotly's `surface`, ECharts GL, SciChart.js, Highcharts' 3D and Bloomberg's and Murex' own volatility pages as their documents show them.

- **A face had one colour**, that of its corners' mean, from nine equal bands between the lowest value and the highest. A cell from 9.2 to 11.4 was one flat patch, and a band ended at 9.44: the reader could not say from the picture where 10 is crossed. Every competitor colours
  inside the face.
- **A function sampled at 25 places was marked at them**: 0.0417, 0.0833. Nobody looks for those.
- **It slowed with the square of its size.** One turned frame of 100 by 100 points took 149 ms and one of 200 by 200 took 640 ms (headless Chrome, a cloud session of 4 cores), because every face is an element of the page.
- **A point beside a hole lies on no face**, and hung in the air: its height could not be judged.
- The colour said the height a second time. Where the question has two values (volatility and the volume traded at it), Plotly's `surfacecolor` answers it.

## Decisions

### The 3D form has the Contour Map's bands and lines

A face that crosses a round value is **cut there**: each part has the colour of its band, and a **Contour** runs along the cut. The values are those of the Contour Map of the same surface ([ADR-0948](0948-a-surface-may-be-read-flat-as-a-contour-map-between-round-values.md)): round, nine bands at
most, or the Consumer's `contours`. So the two forms are one picture seen two ways, and a colour means one thing in both.

ADR-0948 kept the 3D form as it was and named this as "later, if asked for".

- A cell of a grid is cut as four triangles about its middle, the mean of its four corners, exactly as in the map. A face of one band is painted whole.
- **The colour bar shows each band as high as what it holds**, and ends at the round values the lowest and the highest lie between. Its labels have the room the longest of them needs.
- **About a centre the colours part at the centre.** There were nine bands with a neutral one across it, so a loss of 0.4 beside a gain of 0.4 had one colour. Now there are up to four to either side, alike on both, and the centre is a line, a heavier one.

This changes every surface's colours. It is a behaviour change with a Change Note of its own: no value moves, and what the Consumer hands in is read as before.

### A surface's faces may be coloured by another value

`colour` (`SurfaceDefinition.Colour`) gives a second value at each point, with a title of its own, and may give a format code and a centre. The faces take **its** bands, the colour bar is its own and is named, and the Contours stay the height's. The tooltip and the table say both.

- **A Note says so on every such surface**: "The colours are Volume, not the height." A colour bar beside a height is read as the height's unless something says otherwise (spine rule 1).
- A point with a height and no such value leaves the faces round it **without a colour**, in the ground's grey, and a Note counts them. They are not left out: the height is known.
- The surface's own `centre` is refused beside it. Colours diverge from one value, and it is the colours'.

### Lines alone, and the lines on the floor

- **`wireframe`** draws the grid's lines, each piece in the colour of the band it passes, and no face. What lies behind the ridge is then seen through it. A surface whose lines are more than 60 across has every second or third drawn.
- **`floorContours`** draws the Contours on the floor as well, where x and y are read off them.

### A number axis is marked at round numbers where its values are nobody's

A function's axes (`SurfaceDefinition.sampled`), and a grid that says it was sampled (`sampled: true`), are placed by value and marked at round numbers. So is an axis placed by value with more values than can be labelled, twelve. An axis of strikes or tenors keeps a line at each of its values, because those are the lines
the data has ([ADR-0312](0312-a-surfaces-axes-may-place-their-values-by-value-or-by-logarithm.md)). A slice of a sampled surface runs along numbers.

### The vertical's values stand at the left, whole, and nothing is drawn outside the box

The edge that carries them is the left one of the walls' two outer ends, however the surface is turned; a level's name stands at the other. The drawing is moved to the right, and made smaller, only as far as the longest value needs. What is zoomed or moved past the box ends there, on the page as in a file.

### A point that no face reaches stands on a line

A thin broken line runs from it to the floor. Nothing is filled in: the hole beside it stays a hole.

### Many faces are painted on a canvas, and the picture is the same

Above **400 faces** the surface itself is painted on a `<canvas>` between two SVG layers: the walls behind it, and the slices, the labels and the colour bar over it. At or under 400 it is SVG, an element a face, as before.

- **One pen interface, two pens.** Both are told the same areas, lines and dots in the same order, each by its **class**. The stylesheet stays the only place that says a colour ([ADR-0027](0027-appearance-travels-in-css-geometry-travels-in-csharp.md)): the canvas learns what a class
  looks like from one hidden element that carries it, once, and again when a Theme changes it. What it reads then is the colour that is coming, never the one that
  goes: a picture painted in the old colours would stand until something else painted it again.
- **No layout is read.** The canvas is as large as the drawing already is, times the Device Pixel the browser tells.
- **The files are drawings, not pictures of a screen**: an SVG file is written by the SVG pen whatever the page shows.
- Faces of one colour beside one another in a row are painted as one strip.
- **A dot is hidden by a face in front of it**, where it was painted through. Dots shrink as the points crowd, and where they would be too small to see there are none, and a Note says so.
- **The pointer reads the face it is on**, not the point nearest it on the screen: that could be one on the far side, behind the ridge.

One turned frame, the same machine, median of 60: 25 by 25 points 17 ms as before, 50 by 50 from 41 to 21, 100 by 100 from 149 to 37, 200 by 200 from 640 to 94. Not a gate.

### A Chart Spec says it

`surface` takes `colour` (`column`, `title`, `format`, `centre`), `wireframe` and `floorContours`.

## Rejected

- **Colours that run into one another inside a face** (Plotly's, Highcharts' `smoothColoring`). The reader then reads a colour between two of the bar's.
- **Light, gloss and shadow.** They change a face's colour by the way it is turned, so one value has two colours on one surface. The user agreed to leave it out.
- **Opacity by value.** Two surfaces seen through one another make a third colour, which is on no bar.
- **WebGL.** It would turn 200 by 200 points in a few milliseconds, and it brings a second set of colours, text drawn as a texture, and a context that a browser may take away and hands out only so many of to a page. A canvas is enough for the sizes the users named.
- **Filling a hole from its neighbours.** A value nobody has ([ADR-0257](0257-notes-and-interpolated-series-are-the-consumers-said-as-such.md)).
