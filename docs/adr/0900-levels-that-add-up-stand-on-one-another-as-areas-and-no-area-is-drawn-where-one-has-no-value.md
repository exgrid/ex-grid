# Levels that add up stand on one another as areas, and no area is drawn where one of them has no value

*Item 8 of the list the user asked for on 2026-12-24 ("in principle, support what the competitors can do"), its first half; the second, shares
(100%), is a decision of its own. Decided inside that request, for the user to change.*

## Context

A balance by desk over a year, an exposure by counterparty over its life, assets by class month by month: what they come to, and what it is made of,
is one picture in every product compared (AG Charts, MUI X, Highcharts, ECharts, Excel), the stacked area. ExChart stacks Amounts
([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)), whose bars stand apart, and refuses any other kind
in a Stack: *"a level, a rate or a price added to another is no quantity"*. That is right of a rate and of a price, and wrong of a Level. A Level
is a quantity at an instant, and three desks' balances at one instant add up as three amounts do.

Three things a stacked area commonly gets quietly wrong:

- **A missing value** is taken as zero, or its series is left out of the sum. The top edge, which is read as the total, dips on a day nothing fell.
- **Values of both signs** are summed as they come, so a negative one is drawn over the area under it, and the top edge is no longer anything.
  Drawn as an area above zero and one below it, joined straight from one point to the next, a series that changes sign is shown with a
  thickness where its line passes zero.
- **The number under the pointer** is the height of the edge, which is the sum so far, and not the series' value.

## Decisions

### A Level that names a Stack is drawn as an area

The Levels of one panel that name the same Stack stand on one another in the definition's order, each the area between what the ones before it come
to and what it adds, its own line along its outer edge. **Naming the Stack is the Consumer's claim that they add up**, as it is for Amounts: a zero
rate and a spread are Levels too, and nothing in their numbers says that their sum is no quantity.

- A Stack holds Levels or Amounts, never both. One of each kind is refused by name.
- One Level alone in its Stack is an area from zero: the plain area chart, asked for in the same way.
- What a Stack of Amounts is held to holds here: one axis, one format code, zero always on the axis, `fromZero: false` refused, and a
  logarithmic axis asked for by the viewer stays proportional and says why.
- **What does not belong** is refused by name: an Interval, whose band would lie over the next series' area; a function in place of points, and
  Segments and `interpolated`, whose curve is the Consumer's between two quotes and not a part of a sum.
- A marker key puts its marker on the outer edge, and a Forecast Part draws the edge in its pattern and the area paler.

### Where one series has no value, the Stack is not drawn

A Stack stands at a position only where every visible series of it has a value there. Where one has none, or has no point at all while another has,
**the whole Stack has a gap**, from the last position at which it is whole to the next. Drawing the others would move every series above the missing
one down by an amount nobody knows, and would end the Stack at a total that is not one.

The tooltip still says each value there is, names the series that lacks one, and gives no total. The Notes count the positions: `Desks: not drawn at
3 positions, where a series has no value.` A position that stands alone between two gaps shows each series' marker at its edge, as a lone value of a
line does ([ADR-0253](0253-every-series-declares-its-series-kind-and-its-drawing-follows.md)).

A series with a value every month beside one with a value every quarter is whole at the quarters only, and the chart is mostly gap. That is the
data's own state: what the quarterly one was in between is not known, and ExChart interpolates nothing (ADR-0250).

### Values of both signs stand on both sides of zero

Positive values stand up from zero and negative ones down from it, as in a Stack of Amounts. **Between two neighbours, a series whose value changes
sign ends on the one side where its own line passes zero, and starts on the other there**, and the series that stand on it follow the same
instant. What is drawn between two positions is what the straight lines of an unstacked chart claim, no more: every area is as thick, at every
pixel, as its series' line would be high.

Where values of both signs stand in the range shown, a line across the Stack marks its total, and a note says what the line is. Without it no
edge is the total.

### What is read is the series' value

- The tooltip gives each series' own value, listed top to bottom as the areas stand, and the Stack's total under them.
- **A click names the series whose area it falls in**, at the pointer's place between the positions, not at the nearest position's.
- `pointLabels` writes a series' value inside its area where the whole label fits, moved in where the area ends, and at the last position at the
  plot's right, at the middle of its area: the areas are then named without a legend. No value is written on the line of the total, where it would be
  read as the total. `stackLabels` writes the total over the top edge.
- The summary, and with it what `draw_chart` and `draw_board` answer an AI, says the Stack and its highest total, as it does for Amounts.
- Past the plot's pixels each edge is thinned to the lowest and highest of its pixel (ADR-0254), and the tooltip gives the range of the series' own
  values there, not of the edge's.

### Look

An area is filled with its series' colour, translucent, so that the grid's lines are read through it, and its edge is drawn as the series' line is, in
its colour and pattern. Areas are drawn before everything else of their panel, so none covers a bar, a line, a mark or a Reference Line. The legend and
the tooltip show a filled box under a line. No new Visual Token is needed.

### The Chart Spec

`"stack"` is taken by a level as by an amount, and with `split` ([ADR-0811](0811-a-chart-spec-splits-a-long-table-into-a-series-a-value-and-names-a-series-look.md))
one series of a Chart Spec is a Stack of one area a desk. The tool definitions say which numbers to use it for, and which not, and that a row left out of the table is a gap. A series read through a
Chart Source is refused a Stack: a source keeps other rows of each series in a pixel, and a sum needs the same ones.

## Rejected

- **A kind of its own** (`area`): an area says how a number is drawn, and a Series Kind says what it is.
- **`fill: true` on a Level**, for the plain area: it would be a second way to ask for what a Stack of one is, and one that says nothing of
  whether two filled Levels in one panel cover one another.
- **A missing value taken as zero, or bridged by the line between its neighbours**: both make a figure nobody handed in. That a series with no row
  has a value of zero may well be true, and is then the Consumer's to say; a way of saying it is in the list below.
- **Drawing the series under the missing one**, which do stand where they stand: the top edge drawn would still be read as the total.
- **Refusing values of both signs**: net positions by desk have them, and are drawn exactly.
- **Rates and prices in a Stack**: they do not add up. A step's areas (an Amount per period by desk) do, and are for later.
- **A stream graph**, whose base is moved to make the shape smoother: no edge of it is a value.

## Later

Shares (100%), which are [ADR-0901](0901-a-stack-may-be-read-in-shares-of-its-whole-and-hiding-a-series-changes-no-share.md); a series that says having no row means zero, which is [ADR-0905](0905-a-chart-spec-may-say-that-having-no-row-means-zero.md); Amounts per period on one another; the pivot chart drawn as areas.

*2026-12-25:* Levels that hold their value between their points add up wherever they stand, though their points fall at different positions, and their areas are stairs
([ADR-0944](0944-a-level-may-hold-its-value-between-its-points-and-an-order-books-depth-is-two-that-do.md)).
