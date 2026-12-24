# A chart's tooltip shows every series at the pointer's position

*Decided with the user, 2026-10-19 (M2 grilling Q1).*

On the exposure page, EPE, PFE95 and PFE99 share one axis, and the reader's question at 2027-03-31
is how the three compare there. A tooltip for the nearest series alone answers another question, and
where lines cross or lie close, which series it shows depends on a pixel of pointer movement.

**The tooltip shows every visible series of the panel the pointer is in, at the position the pointer
is over** (ADR-0255 reports it):

- the position (a date, a number or a category), then one line per series: its name, its Appearance
  Keys' swatch (ADR-0256) and its value written as ADR-0251 says, through the column's own format;
- **many series**: the N nearest the pointer's height, then "and M more series" — never a tooltip
  taller than the plot, and never a silent cut;
- **panels split**: only the pointer's panel is listed; the vertical guide is drawn across every
  panel, so the reader can follow the same date down *(2026-12-24: where the positions run down, the guide lies along the
  row, the tooltip opens under it or over it, and the series are listed in the definition's order:
  [ADR-0753](./0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md))*;
- a thinned pixel names its range (ADR-0254), a step names its interval (ADR-0253), an interpolated
  value says so (ADR-0257).

The tooltip is its own component (ADR-0252): a move to another position renders it and the guide,
nothing else.

*(2026-12-24, [ADR-0930](./0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md))* The same tooltip
is read by arrow key and by a tap. With the keyboard there is a series the keys are on, and it is bold among the others.

*(2026-12-24, [ADR-0931](./0931-the-series-the-user-points-at-stands-out-from-the-others.md))* So is the series the pointer is on, which is
always among those listed. The N nearest are nearest to the pointer as it moves, within a position too: until this day they were chosen as it came onto
the position and stood while it went up or down there, so the same place read differently by where the pointer had come from.

*(2026-12-24, [ADR-0818](./0818-a-crosshair-writes-the-pointers-place-on-the-axes-as-finely-as-a-pixel-tells-it.md))* The tooltip says what the series are, and never what the
pointer's height is. A chart on which levels are compared asks for a Crosshair, which writes that height on the axes.

## Considered

- **The nearest series only** (a default of several libraries): rejected, for the reason above.
- **A switch between the two**: rejected; nobody asked for the nearest-only mode, and it is a
  parameter to document and test for no reader.
