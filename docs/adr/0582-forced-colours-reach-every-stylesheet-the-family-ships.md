# Forced colours reach every stylesheet the family ships

*Asked for by the user on 2026-12-14, in the project thread "Build accessibility evidence set", as part
of the accessibility evidence set (see [ADR-0580](./0580-the-cell-editors-field-is-named-by-its-cell-and-described-by-its-mode.md)'s
preamble). What is restated, and how, is this ADR's own, and is stated in the pull request.*

This extends [ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md) and
[ADR-0029](./0029-the-presentation-surface-is-a-short-list-of-classes-and-tokens.md)'s forced-colours
block, which `ex-grid.css`, `ex-sheet.css` and `ex-pivot.css` carry, to `ex-chart.css` and the four
MudBlazor Wrapper stylesheets (`mud-ex-grid.css`, `mud-ex-sheet.css`, `mud-ex-pivot.css`,
`mud-ex-chart.css`), and amends [ADR-0256](./0256-a-series-look-is-chosen-by-three-appearance-keys.md)
(what a series looks like under forced colours) and [ADR-0281](./0281-the-mudblazor-wrapper-supplies-the-panel-toolbar-menus-and-palette.md)
(the chart menu's keys).

## Context

Under forced colours (Windows' contrast themes, and Chromium's emulation of them) the browser replaces
every colour an author wrote on an HTML element with the user's system colours, discards
background images and shadows, and paints a translucent ground as the opaque system ground behind it.
SVG content keeps its authored `fill` and `stroke`. The research of 2026-12-10 found that
`ex-chart.css` and the Wrapper stylesheets had no forced-colours block. Looking at each page under
Chromium's emulation, light and dark, before this change (the pull request carries the pictures):

- **The keyboard's place disappeared.** The MudBlazor column menu, the Sheet's toolbar lists and tab
  menus, ExChart's context menu and the built-in Sheet's choices mark the item the keyboard is on by a
  ground: under forced colours no item looked focused (WCAG 2.4.7).
- **The completion list's chosen candidate was not told apart**, under the built-in Chrome (a
  translucent ground) and the Wrapper (the primary colour alone).
- **A colour picker offered nothing.** Each swatch of Format Cells and of the Sheet Toolbar's palette
  is a ground in the colour it offers, and every one became the system ground.
- **A pressed edge in Format Cells, the Field List's pressed toggle and the Wrapper editor's Reject
  underline** were grounds or shadows, and were gone.
- **ExPivot's own forced-colours rule for the line a dragged field lands on** was a `box-shadow`, which
  forced colours discard: it had never painted.
- **ExChart's frame** read its text, axes and ticks through translucent mixes of the text colour,
  which dims the user's own contrast, and the tooltip's swatches turned the text's colour, so a
  value no longer said whose it was. The series themselves kept their colours, since they are SVG.

## Decision

### 1. Every shipped stylesheet carries a forced-colours block

Each stylesheet a package ships restates, under `@media (forced-colors: active)`, everything it marks
by a ground, a tint or a shadow alone, in system colours: an outline or a border in `Highlight` for a
place or a choice, `GrayText` for what is disabled, `LinkText` for an error, as the core's block already
does (ADR-0029: no state may rely on a discarded layer alone, and no two may collapse together). A
token needs nothing: a forced colour replaces it.

### 2. A colour that is the choice itself keeps its colour

A swatch is the colour it offers, document data ([ADR-0071](./0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md)):
it carries `forced-color-adjust: none` and a frame in the system's text colour, so it stands on any
ground. The same goes for a tooltip's or a key's series swatch. Nothing else opts out.

### 3. A chart's frame is the system's; its series keep their keys

Under forced colours ExChart's text, ticks, axes, plot frame, buttons, tooltip, menu, notes and table
are the system colours at full strength (`CanvasText`, `Canvas`, `ButtonBorder`, `GrayText` for a
disabled button, `LinkText` for an error); its grid lines are a fixed mix of the user's text into the
user's ground, so they stay quieter than an axis. **A series keeps its colour slot, line style and
marker** (ADR-0256).

- One system colour for every series would make two series one, the collapse ADR-0029 forbids for
  states. The legend reads the keys, and the tooltip's swatches now keep them too.
- A series' contrast against a user's own ground is not guaranteed: the slots are fixed colours, and
  the user's ground may be any colour. **View as table** states every value in the system's colours,
  which is the chart's text alternative (WCAG 1.4.11 asks a graphic needed to understand the content
  to have 3:1; the table is the same content). The conformance report says so.
- A legend entry the user hid is struck through as well as faded.
- *(2026-12-25)* **What keeps a series' colour says so itself**: the drawing, a swatch, and every element that hands a
  series' colour down. Firefox forces the `color` an element inherits as well, which Chrome does not, and a series is
  drawn in it: every line, bar and legend key was the text's colour there. The words beside a swatch in a tooltip take
  the system's colours again.

### 4. ExChart's built-in menu is walked by the arrows

Found while measuring: ExChart's built-in context menu is `role="menu"`, and only Tab moved among its
items. ↓ and ↑ now walk its enabled items, wrapping, and Home and End reach the first and the last, as
the APG menu pattern has it. A Chrome's menu contents walk their own (ADR-0281).

## Verified

Layer 3 under Chromium's forced-colours emulation (UX-22): the completion list's chosen candidate is
outlined and the others are not; the Wrapper's column menu outlines the item the keyboard is on; a
chart's menu outlines the item the arrows reached, and a tooltip's swatch is not the text's colour.
Layer 2 holds the chart menu's keys. Each page the pull request shows was looked at under the light
and the dark emulation.

## Consequences

- **The Mantine and MUI Wrappers** draw through their design systems' own styles, which this ADR does
  not reach; their forced-colours look is not assessed, and the conformance report says so.
- **A Sheet's cell Fill** is document data painted as a ground, and under forced colours it is
  discarded like any other ground, as a contrast theme asks. Whether a Sheet should keep its Fills
  under forced colours, as a picture would, is not decided here; the conformance report names it.
- **Real contrast themes** differ from the emulation only in their colours, which is what the blocks
  defer to. No Windows run is asked for (ADR-0033's section of 2026-10-13).
