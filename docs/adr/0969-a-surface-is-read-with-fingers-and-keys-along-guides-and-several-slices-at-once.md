# A surface is read with fingers and keys, along guides, and several slices at once

*Decided on 2026-12-26, with [ADR-0967](0967-a-surfaces-colours-part-at-round-values-inside-its-faces-and-may-say-another-value-than-its-height.md) and [ADR-0968](0968-a-surface-is-read-against-another-the-points-it-was-made-from-and-a-value-not-to-pass.md).*

## Context

- **On a phone the surface held the page.** It took every touch (`touch-action: none`), so a thumb that landed on one could not scroll past it, and two fingers did nothing ([ADR-0274](0274-a-3d-surface-takes-a-grid-and-is-turned-zoomed-and-sliced.md): "there is no pinch"). A finger cannot hover, so it read no value at all.
- **A point read hung in the picture.** The tooltip said its three values, and nothing showed where on the floor or on a wall they stand.
- **One slice at a time.** The question is most often two of them: the smile at 1M beside the smile at 1Y.
- **The keyboard turned it and read nothing.** A user of a screen reader had the summary and the table.
- **Its buttons were its own** where every other chart's are the Chrome's ([ADR-0281](0281-the-mudblazor-wrapper-supplies-the-panel-toolbar-menus-and-palette.md), [ADR-0390](0390-react-takes-two-design-system-wrappers-mantine-first-and-mui-over-the-same-chrome-slots.md)): under MudBlazor, Mantine and MUI one chart of the page looked like another product's.

## Decisions

### One finger scrolls the page up and down, and turns the surface sideways; two zoom and move it

`touch-action: pan-y`: the browser takes a finger that sets out up or down, and the surface gets the rest: one that set out sideways turns it, and tilts it as it strays. What a finger had turned before the browser took it is **put back, and raised to nobody**: it was a scroll.

- Two fingers zoom by how far they part and move the surface with their middle, the point between them staying between them. The view is raised once, as the first of them leaves. The other finger then does nothing until it is put down again, and a third does nothing at all.
- **A tap reads the point it is put on**, which stays read once the finger has left, and slices there, as a click does.
- A finger has two directions, and the page needs one of them. So there are buttons as well, below, for the sides and for above.

This replaces ADR-0274's "one pointer at a time … there is no pinch" for fingers. A mouse is as it was.

### Guides go from the point read to the floor and the walls

Whatever reads a point (the pointer, a finger or a key), broken lines go from it down to the floor and across to the two walls, each with a mark where it ends, and the grid's two lines through it stand out. Flat, they go to the two axes. They are drawn over the surface and are gone with the tooltip; a file has none.

### Several slices in one chart

- **A click draws one slice alone, as before. With Ctrl held, or Cmd, it is added to those drawn, or taken away where it is one of them.** On a phone the button **Compare slices** does it without a key; it is there once a slice is.
- They **hold one axis fixed**, because the chart runs along the other. One added takes the axis of those there.
- Each has a colour, on the surface and in the chart, named by the value it is held at. One taken away leaves the others the colours they had ([ADR-0936](0936-a-boards-link-may-start-at-a-chart-whose-selected-points-narrow-by-the-rows-they-were-read-from.md)'s rule for a selection).
- `slices` and `onSlicesChanged` (`Slices`, `OnSlicesChanged` with **`SurfaceSlices`**) hold them on the page, whole. `slice` and `onSliceChanged` stay for a page that takes one, and are **refused beside the others**: two answers to one question. A page that uses them is offered no second slice.
- `SurfaceDefinition.Slices` says those first drawn. One the surface does not hold is said in a Note and the others are drawn.
- On a circuit the list is numbered, as Sketches are ([ADR-0942](0942-the-user-draws-on-a-chart-in-the-datas-terms-and-the-page-holds-what-was-drawn.md)): what .NET wrote before it heard the last change takes nothing away (spine rule 6).

### Front, Side, Above

Three buttons turn it squarely to the viewer: the values over x, the values over y, and straight down. They keep how near it is and where. `SurfaceDefinition.SeenFrom` says where it is first looked at from, and **Reset view returns there**. Flat, the three are disabled.

### Enter reads its points with the keys

The arrows turn a surface, and still do. **Enter** or Space reads a point, and from then on:

| Key | What it does |
|---|---|
| arrows | the next point that holds a value along x, or along y: right and up are the greater, however it is turned |
| Home, End | the first and the last along x |
| Page Up, Page Down | the highest point, the lowest |
| Enter, Space | a slice there along x; again, along y; with Ctrl, laid over those drawn |
| `+`, `-` | zoom, the point still read |
| Escape | ends the reading: the arrows turn it again |

- What the tooltip says is said to a screen reader as well, in one line, for the keys alone: a pointer that crosses the surface would have it talk without end.
- On a Contour Map the arrows are the page's until Enter.
- On a mesh, which has no lines, they go through the nodes by their x or by their y.

### The summary says where it is lowest and highest

"Lowest 9.2% at Delta ATM, Tenor 1M; highest 11.4% at Delta 10P, Tenor 1Y." It is what `draw_chart` answered an AI ([ADR-0965](0965-a-board-draws-a-surface-and-one-of-many-waits-for-the-selection-that-names-it.md)), and now what a reader of the page is told ([ADR-0275](0275-a-chart-is-read-aloud-as-a-summary-and-as-a-table.md)).

### Its buttons are the Chrome's

`chrome` (`Chrome`) is the Chrome a chart takes: the toolbar slot draws the surface's commands, and the slices' chart has the toolbar and the menu. The three sides are one group. MudBlazor, Mantine and MUI draw them with their own buttons, a Board hands its charts' Chrome to its surfaces, and without one the markup is as it was.

A command a Chrome is handed is spent once the surface has moved on, as a chart's is.

### A Chart Spec says what is first seen

`slices` (an axis and its values, as the data writes them) and `seenFrom`. The answer says a value the surface does not hold.

### In a Board

A surface opens its slices under it, in its own view, and keeps them, as it keeps how it is turned, while the Board sends the same spec. This replaces ADR-0965's "it draws no slices". Neither is in the Board Diff.

## Rejected

- **Turning with one finger in every direction**, and the page scrolled from beside it. A chart as wide as the phone has no beside.
- **Slices along both axes in one chart.** Tenors and strikes on one axis are two charts.
- **Arrows that read at once**, with no Enter. They turn it, since the first version, and a reader who wanted that would find it gone.
- **A point between the points**, read on a face. The tooltip never says a value nobody handed in (ADR-0274).
- **The surface turning by itself.** A value read off a moving picture is read wrong; the user agreed to leave it out.
