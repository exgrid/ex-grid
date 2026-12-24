# Every name of a labels axis is shown, whatever the series

*Fourth pull request of the charts the user asked for on 2026-12-24
([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)). What is decided here was
decided inside that request, for the user to change.*

## Context

ADR-0750 gave the names under bars a rule: none is left out without the chart saying so. It left the labels axis of a chart
without bars as it was, and there a name whose label would touch its neighbour's was dropped, silently. Six desks' names on
a line chart lost one at 600 pixels and two at 480 and at 375, measured on 2026-12-24, and nothing on the chart said that a
desk was there. A long last name was cut by the chart's own edge.

The reason holds without bars. A tick left out of a date axis is read off its neighbours; a name is not, whether a bar or a
marker stands over it. And one chart had both behaviours: hiding its only Amount from the legend turned the names level again
and took some away, under a line that had not moved.

## Decision

**The names of a labels axis follow one rule, ADR-0750's, whatever the series over them.** Side by side where they fit, then
at 45°, then at 90°, every one of them; one that would take more than a third of the chart's height, or pass its left edge,
is cut with `…` and is whole in the tooltip; and where even upright names do not fit, a note counts those left out. The rule
is the axis', so a series shown or hidden does not change it. A Down axis keeps its own, which never turns a name
([ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)). Outer names that several positions share are
said once under them, as groups ([ADR-0755](0755-a-position-may-stand-in-groups-whose-names-are-said-once-under-them.md)).

The note says `44 of 60 names do not fit under the plot; the tooltip says each.`, since what stands over the names need no
longer be bars.

**Dates, numbers and named positions keep theirs**: a label that would touch is left out, and its tick stays. Dates and
numbers are read off the ones beside them. The names a numbers axis gives its positions, as tenors, stand where their values
put them, so the short tenors of a proportional axis crowd at any angle, and they have an order that says what is between.

## What a Consumer sees

A chart of lines or markers over names it has no room for now slants them and shows all of them, and its plot is lower by what
they take. A chart whose names fit is as it was. `angle` still asks for an angle, and is kept where the names fit at it.

## Rejected

- **Asking for it with an option**: the Consumer who does not know the option gets the chart that leaves a desk out.
- **Keeping lines as they were and adding the note alone**: it says that a name is missing where there was room to show it.
- **Wrapping a name onto two lines**: it needs the widths of words the chart only holds an upper bound for, and helps only names
  of several words. It can come later inside this rule, before 45°.
