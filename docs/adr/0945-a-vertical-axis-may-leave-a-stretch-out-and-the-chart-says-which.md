# A vertical axis may leave a stretch out, and the chart says which

*Item 26 of the list the user asked for on 2026-12-24 ("in principle, support what the competitors can do"): one value far from the others, and the others still readable.
ECharts and Syncfusion have it. Decided inside that request, for the user to change.*

## Context

Eleven desks between 20 and 50 and one at 9,000: on an axis from 0 to 9,000 the eleven are a line along the foot. A logarithmic axis ([ADR-0290](0290-a-scatter-is-a-series-of-observations-each-a-row.md))
is one way out, and it takes no zero and no negative value, and changes what every distance means. Leaving the twelfth desk out is another, and the chart is then of something else.

ECharts 6 (`axis.breaks`), Highcharts, DevExtreme and Syncfusion let the axis itself leave a stretch out. In each of them the Consumer writes where, DevExtreme also chooses by
itself, and none of the documentation says what becomes of a value that stands inside the stretch.

An axis that leaves a stretch out is also the way a chart is made to lie. A bar's length says its amount because it starts at zero ([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)),
and a bar with a piece taken out of it says something smaller. So it is drawn where it is asked for and nowhere else, and nobody who sees the chart can miss it.

## Decisions

### An Axis Break is asked for, and the chart may choose where

`axisBreaks: [{ axis: 'left' }]` (`ChartDefinition.AxisBreaks`) names its axis, and its panel where the series has one, as a Reference Line does. With no ends of its own the
chart leaves out **the widest stretch in which nothing it shows stands**: no point, no end of a bar, no open or close of a candle, no quartile, no bound of an Interval, no target
and no Reference Line, and no zero where the axis reaches it. It chooses again whenever what it shows changes: a series hidden, a range narrowed, a value that came.

- **Only where it at least doubles the height of what is left**, and two stretches at most, each doubling it again. On twelve desks of much the same size an axis that may be broken is
  whole, and nothing is said about it.
- **It ends on the round steps of what is left**, at least half a step clear of the nearest value and as far as the labels there need: 0 to 60 and 8,980 to 9,020 for the desks
  above.
- **`from` and `to` say where**, both or neither, and several breaks may say it on one axis as long as they do not overlap. The ends are then the axis' to the digit.

### A value inside is never hidden

A break that is said, and that a value on the chart stands inside, **is not drawn**: the axis is whole, and a Note says which value it is. A break with nothing on one side of it leaves nothing out between two
things, and the axis ends where its values do.

A line, an area or a bar may pass through a break, on its way from a value on one side to a value on the other. It is cut there, where the reader sees it cut.

### Both sides keep one scale

A step is as high above the break as below it. So the desks at 9,000 and 9,010 differ on the chart by what the desks at 40 and 50 do. A break takes a fixed height of its own whatever it leaves out, and what
is lost is only what lies across it, which is what the Note says.

### Nobody can miss it

- **A band with torn edges runs across the whole plot**, over the bars, the lines and the frame of the plot, in the chart's background: all that passes through is seen to be cut, and not
  only the axis. A mark on the axis alone, as many charts have it, leaves the bar looking whole.
- **The axis writes both ends of the break**, so the reader sees 60 and then 8,980. A written end that stands on no step is written with its own digits, and a step nearer to it than half a step gives way. Where the axis lies (ADR-0753) there is no room for two labels side by side, and it writes the
  one the axis goes on from.
- **A Note says it**: "The vertical axis leaves out 60 to 8980: heights across the break do not compare." The Consumer cannot turn it off, as with every Note the chart itself writes
  ([ADR-0257](0257-notes-and-interpolated-series-are-the-consumers-said-as-such.md)), so it stands under a saved file too. The summary for a screen reader says it with the axis.

### Where it is refused, and where it does not apply

- **A panel whose series read on both axes is refused.** The band crosses the plot, and would cut the series of the other axis, which leave nothing out.
- **An axis of shares is refused**, and with it a chart drawn round: it runs over a whole, and a whole with a piece left out is not one. So is a heat map, whose values stand on no axis.
- **On a logarithmic axis it does not apply**, and a viewer who switches to one sees every value.
- **A rectangle drawn over a break** narrows the axis to what it covers, and an end drawn inside the break stands for the break's own edge.
- **The Crosshair writes no value inside a break**: there is none there.

### A Chart Spec and `draw_board`

`"axisBreaks": [{ "axis": "left" }]`, the same members. A model that has not seen the values asks for the break and the chart finds where. `from` and `to` may be written, as the user decided for a Reference Line
on 2026-12-24: the Note says them whoever wrote them.

*(2026-12-25: a Distribution's values and the places of its outline, [ADR-0947](0947-a-distribution-may-show-how-its-values-lie-as-an-outline-or-one-by-one.md), are among what a break never hides.)*

## Rejected

- **Breaking an axis unasked**, however far one value lies. The first look at a chart must be one the reader can trust without reading its axis.
- **A scale of its own on each side**, so that the one far value gets less room: steps of 10 below and of 1,000 above. Two heights that look alike would then not be.
- **A series drawn on past the plot's edge with an arrow and its value**. It reads well for one bar; for a line, a candle or two far values it does not, and the axis would say nothing.
- **A mark on the axis and no band**: see above.
- **Hiding what stands inside**, with a count of it in a Note. A break exists to show the values that are hard to see.

## Not built

- **A break in the axis of the positions.** Closed sessions are already left out where the axis is `packed` ([ADR-0301](0301-candles-stand-on-calendar-time-unless-the-consumer-packs-the-sessions.md)).
- **A viewer's own switch between the broken and the whole axis**, which ECharts has as a click on the break. The Consumer can put one beside the chart today.
