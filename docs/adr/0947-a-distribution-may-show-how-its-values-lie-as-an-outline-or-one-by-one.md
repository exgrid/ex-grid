# A Distribution may show how its values lie, as an outline or one by one

*Item 28 of the list the user asked for on 2026-12-24 ("in principle, support what the competitors can do"): a violin plot, and the points of a distribution beside one another.
ApexCharts, Plotly, ECharts and amCharts have them. Decided inside that request, for the user to change. [ADR-0907](0907-a-distribution-is-a-box-a-position-that-says-what-its-whiskers-reach.md)
left the outline for later and rejected dots scattered at random; both stand, and this is what came of them.*

## Context

A box is five figures. Two desks may have one box and nothing else in common: the one has ordinary days in the middle of it, the other makes 25 on one kind of day and loses 23 on the other and has hardly
a day between. The median of the second is a day that does not happen, and the box draws its heaviest line there.

There are two answers. An **outline** says how densely the values lie, a shape that is wide where many are close together; it reads well for thousands and is an estimate, made with a
bandwidth somebody chose. **Dots** are the values themselves, which is best for ten or a hundred and nothing at all for a hundred thousand.

What the competitors do with them:

- **Plotly's violin** takes Silverman's bandwidth by default and runs the outline two bandwidths past the lowest and the highest value (`spanmode: 'soft'`), so a desk that never lost money is drawn as if it had. Its points
  are moved sideways at random (`jitter`).
- **ApexCharts** estimates in the browser, and its points are thinned evenly to `maxPoints`, 3,000 unless told otherwise, with nothing on the chart that says so.
- **ECharts 6** has `jitter` for an axis, and `jitterOverlap: false` to keep the points apart; its violin is one of its custom series.
- None of them writes on the chart how the outline was made.

## Decisions

### A box may hold an outline, its values, or both

`DistributionBox` gains two members, and the Distribution two that say what they are:

- **`outline`**: places from the lowest value to the highest, each a `value` and a `density`, how many of the values lie there for each unit of the value axis, as a share of all of them.
- **`values`**: the values the box is of. The figures stay what they were, handed in and not worked out again; that the values agree with them is checked, and a disagreement is refused.
- **`density`** on the Distribution: how the outlines came about, in words, `a Gaussian kernel of Silverman's bandwidth`. **Required** where a box has an outline, as `whiskers` is, for the same
  reason: a Consumer's own outlines are the ones nobody can check.
- **`widths`**: `each` or `shared`, below.

The kind stays the Distribution, and the box stays. A violin with no box in it hides the median, and dots with none leave the reader to find it.

### The Engine offers the estimate

No option makes the chart compute ([ADR-0250](0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md)). `distributionOf(groups, { outline: true, dots: true })`
(`Distribution.Of(groups, new DistributionRule { … })`) does, and fills in `density` with what it did:

- **A Gaussian about each value**, and their mean, at places a quarter of a bandwidth apart, 64 steps at least and 1,000 at most.
- **Silverman's rule of thumb** for the bandwidth, as R's `bw.nrd0` has it, a box each: 0.9 of the lesser of the standard deviation and the quartiles' distance over 1.34, over the fifth root of the count. It smooths two
  peaks a little too much rather than making one of three values. `outline: { bandwidth: 0.5 }` gives one, in the values' own units, to every box, and the Note says that figure.
- **It ends at the lowest and at the highest value.** Past them there is none, and a shape there says there might be. That is a cut, seen as a straight end.
- **From ten values up.** The outline of four values is the kernel's shape and not theirs. A box with fewer, or whose values are all alike, has none, and the Notes count them.
- **Six digits of the density and four of the bandwidth.** The TypeScript and the C# engine draw one shape, and the exponential's last digit is not promised to be the same in both.

### An outline alone is a violin, dots alone lie over the box, and both share the place

- **The outline alone** goes to both sides of a narrow box, the violin everyone knows. The two halves say the same thing twice, and the reader sees widths better so.
- **Dots alone** lie over a box as wide as ever. The box is then open and its dots pale, so that neither hides the other.
- **Both**: the outline stands before the box, to its left, and the dots after it. Where the boxes lie, that is above and below. The three do not lie over one another.

Where a shape is drawn, a mark may be **twelve** lines of text wide, and the space between two positions is a quarter of one. A bar's is four, with a whole one between
([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)); but a shape's width is what it says, and it needs the room. Under twelve pixels it does not have it: the boxes
are then drawn alone, and the Notes say so.

### Nothing is drawn at random, and no value is left out in silence

A dot stands **at its own height, in the lane nearest the middle in which it touches no other**. How far it stands aside therefore says how many are about as high, and the same values are the same picture on every paint, in
every file and in both engines.

Where the lanes need more room than there is, all of them stand closer, alike, so that the form is kept; the dots then overlap, and a Note says of how many boxes. Two dots on one device pixel are one. **No value is left out**, however many there are: what
is drawn grows with the pixels and not with the values.

A dot beyond the whiskers is open, as the circles of a box alone are, and the Note says so.

### A width is one's own, or one density in all

- **`each`**, the default: every outline is as wide at its densest as there is room. Shapes read best so, and widths of two do not compare, which the Note says.
- **`shared`**: one width is one density in all the outlines of an axis that ask for it. A desk whose days spread wide is then narrow. The Note says that instead.

ApexCharts' and Plotly's third, a width by the count of the values, is not offered: the reader cannot tell a wide spread from a long table.

### Where an outline does not go

- **A logarithmic value axis.** A density is so many values for each unit, and on such an axis a unit has no one height: the area would say something false. The axis stays proportional and says why,
  as [ADR-0290](0290-a-scatter-is-a-series-of-observations-each-a-row.md) has it. Dots go there, since each is at its own value.
- **An Axis Break** ([ADR-0945](0945-a-vertical-axis-may-leave-a-stretch-out-and-the-chart-says-which.md)) hides no value and no place of an outline.
- **The Navigator's strip** ([ADR-0934](0934-a-navigator-is-a-strip-of-the-whole-chart-that-the-range-is-moved-on.md)) draws the outlines and no dots, which have no room there.

The tooltip, the table and the CSV stay the box's figures. An outline's places are not data, and they are not offered as if they were.

### A Chart Spec and `draw_board`

`"outline": true` and `"dots": true` on a series of `"kind": "distribution"`; `"outline": { "bandwidth": 5, "widths": "shared" }` for the rest. The rows are the values, and the reader calls the helper. The answer says the bandwidth's rule with the
Notes, so an AI can tell its user what the shape is.

### What is refused

By name: an outline of one place, of a density below zero or no number, of none anywhere, or whose places do not rise; outlines without `density`; values that are not as many as `count`, or of which others lie past
the whiskers than are given as `beyond`; and a bandwidth that is not above zero.

## Rejected

- **A kind of its own for a violin.** The data are a Distribution's, and a kind is what the data are and not how they are drawn ([ADR-0253](0253-every-series-declares-its-series-kind-and-its-drawing-follows.md)).
- **Dots moved at random.** A place across that means nothing, another on every paint, and a test that cannot say what it saw.
- **A sample of the values where there are many.** The one far value is the one to see, and it is the one a sample leaves out. The outline is for many.
- **An outline past the values**, so that its ends close in a point: it looks better, and shows losses nobody made.
- **A bandwidth chosen on the chart by the viewer.** It would be a second answer to a question the Consumer already answered, and in no saved file.

## Later

Two halves of one outline for two series, last year to the left and this one to the right; the outlines of one position on one line, a ridge each; and boxes in the order of their medians.
