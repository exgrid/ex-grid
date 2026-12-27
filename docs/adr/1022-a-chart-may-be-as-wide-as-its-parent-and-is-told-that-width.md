# A chart may be as wide as its parent, and is told that width

*Asked for by the user on 2026-12-27, from [#972](https://github.com/exgrid/ex-grid/issues/972). Gives ExChart what
[ADR-0028](./0028-geometry-is-resolved-once-density-is-only-a-preset.md) gave the grid's width.*

## Context

A chart's width was a number, 800 unless given. A page whose columns follow the window, a drawer that opens beside a chart, and a card in a grid of cards each had to hear their own
size with a `ResizeObserver` and hand it on, and a page that did not let its chart run over its edge or stand short of it. ExGrid has taken `'stretch'` since ADR-0028.

A width is not something a stylesheet can settle for a chart: which ticks are written, whether labels lie flat, how many points a pixel holds and where a tooltip turns are all laid out
from it (ADR-0254, ADR-0255). Scaling the finished SVG would scale its text.

## What is decided

**`width: 'stretch'` draws a chart as wide as its parent, and draws it again as that changes.** In Blazor it is `Width="ViewportSize.Stretch"`.

- **The browser tells the chart.** A `ResizeObserver` on the chart's own root reports the width the root was laid out at, and the chart takes it in a task of its own after the
  observation, as the grid does (CON-4). Nothing reads layout. Each task draws the last width told, and there is no debounce, for ADR-0028's reasons.
- **What it draws is what a chart of that declared width draws**, whole CSS pixels of it: a parent 733.6 pixels wide has a chart of 733. No picture is stretched, and there is no second
  way of laying a chart out.
- **Before the first report it draws nothing and keeps its height.** The toolbar and what stands under the drawing are there from the first, and the drawing's place is as tall as it will
  be, so nothing on the page moves when the drawing comes, a frame or two later (Chrome reported no layout shift on a page of four). A drawing at a guessed width would be seen to jump.
- **A box of no width changes nothing.** It is a hidden tab or a folded panel. The chart keeps what it last drew, and one that has drawn nothing waits.
- **What the user did stays.** Another width is an update that says another width: the range narrowed, the points chosen and the series hidden stay, and no event is raised. A drag in
  hand ends, as it does when a declared width changes, because the plot it was made on is gone (spine rule 6).
- **The drawing never holds its parent open.** The root is `width: 100%` and `contain: inline-size`, so what is in it counts for nothing in the width of a flex item or a grid track. Without that, a
  track never narrows again: two tracks that share a window 1,400 pixels wide stood at 880 and 440, and still did with the window at 700, where they are now 403 and 202.

**A parent with no width to give is named**, as ADR-0028 names one with no height. A parent that takes its width from its contents, such as an inline block, an inline flex box or a flex
item that does not grow, has none to give, and a chart that was never told a width draws nothing in it. The browser reports such a box as 0 wide with the chart's height, and a hidden
tab's as 0 by 0, so the two are told apart. `onParentWithoutWidth` hears it once each time the width is set to `'stretch'`, until the chart is told one, and Blazor's chart writes a warning through `ILogger` then. A panel that opens
from no width passes through the same state and is named too, which is why nothing is thrown. `MudExGridPaper` is such a parent, as wide as its contents by ADR-0030's design: its `Style` or `Class`
gives it a width.

**The height stays a number.** A chart has a height because somebody chose one, and a parent's height is most often its content's.

**A chart that reads Chart Sources in .NET asks them at one width.** A source thins to the chart's device pixels (ADR-0344), and .NET is not told the width: it is the browser's, and what
was asked would depend on when it was told (spine rule 6). It asks at the 3,840 pixels of a chart 1,920 wide, as a
  Board asks at 2,048 whatever its plots are given. A narrower chart thins those further, which loses nothing. A chart
wider than 1,920 CSS pixels draws up to two of its device pixels from one of the source's, with every peak still there.

**A chart saved before it was told a width** is saved at 800, the width of a chart that was given none.

## Considered and not taken

- **Drawing inside the observation**, which would show no frame without the drawing. A drawing that changes the root's height changes what is being observed, and the browser reports
  the loop on `window` (CON-4). The grid takes that frame, and so does the chart.
- **Scaling the SVG with a `viewBox`.** Text and line widths scale with it, and what was left out to fit stays left out in a wider one.
- **A second parameter in Blazor**, `Stretch="true"` beside `Width`, which could contradict it. `ExChart.Width` takes ADR-0028's `ViewportSize` in place of a `double`, as the grid's, ExPivot's
  and ExSheet's widths do. `Width="720"` and a `double` still compile. It is a breaking change for code that reads the property, or hands it by name as an object.
- **The same for ExSurface and a Board.** A surface's width is shared with the slices beside it, and a Board divides its width among its views. Neither was asked for.
