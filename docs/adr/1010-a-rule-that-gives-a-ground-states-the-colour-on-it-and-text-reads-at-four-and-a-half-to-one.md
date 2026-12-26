# A rule that gives a ground states the colour on it, and text reads at 4.5 to 1

*Asked for by the user on 2026-12-26: why white letters on white ([#954](https://github.com/exgrid/ex-grid/pull/954)) had never been
caught, and whether there were more. Shown the list of what was found, the user chose to have all of it mended for 0.7.0, with the two checks of section 5. How each is mended is this ADR's own, and
is stated in the pull request.*

This extends [ADR-0029](./0029-the-presentation-surface-is-a-short-list-of-classes-and-tokens.md) (what the stylesheets promise),
amends [ADR-0030](./0030-what-a-design-system-wrapper-owns-and-what-it-may-not-touch.md) and
[ADR-0006](./0006-grid-owns-a-generic-cell-state-vocabulary.md) (how a Wrapper maps a tone and an Error) and
[ADR-0038](./0038-row-stripes-are-painted-from-the-rows-absolute-position.md) (MudBlazor's dark stripe).

## Context

Every view of the family was opened, as shipped and beside eighteen stylesheets a page may carry (white-lettered buttons, a dark
page written by hand, Pico, Water, MVP, Simple, Bootstrap, Tailwind's reset, Vite's starter), and the contrast of each text was
measured from the painted pixels. Two kinds of defect stood out.

- **Letters that vanish beside a page's own CSS.** The family sets the ground of its menus, dialogs and panels, and left the letters
  to inherit. A page that styles elements by their names (`button { color: #fff }`, `label { color: … }`, `td`, `legend`, `p`) reaches
  the element itself, which wins over anything inherited, so the page's letters stood on the family's ground at 1.0 to 1.3 to 1.
  #954 was one of these. The others were the labels and legends of the popovers, Format Cells and Find, the Field List, a chart's
  table, the selected Sheet Tab, and what a button became while hovered, focused or pressed, where a page's
  `button:hover` outweighs one class.
- **Text too faint as it is shipped.** The Wrappers wrote a loss and a gain in the palette's error and success as they are, which
  design systems make to be *filled*: MudBlazor's green read 1.9 to 2.2 to 1 on its light grounds and its red 3.1 to 3.7, Mantine's red
  2.7 to 3.4. The built-in Error, Stale, marked-Heading and filtered marks had one fixed colour for both schemes and read 1.5 to 3.7
  in the dark.

Neither was seen for one reason: **no host of the repository carries a page's own CSS**, and contrast was checked for chosen marks only
(UX-8, UX-9), never for whatever text a page happens to show.

## Decision

### 1. A rule that gives a ground, or takes one away, states the colour on it

In the same rule, in every stylesheet the family ships: the colour that belongs to that ground, or `inherit` where the ground is
its parent's. What a ground from the header's token carries is the header's colour (`--ex-header-color`), so a theme that sets a dark
header and a light body has menus it can read. A marked Heading's letters are the header's colour too, where nothing names a colour for
the mark or the Focus outline.

- **A button the family draws keeps its ground and its colour together in every state.** A page's `button:hover`, `:focus` and `:active`
  outweigh one class, so the family restates both there, before the button's own rules for those states, which still paint over it.
- **The words inside a surface the family draws take that surface's colour**, by their own selectors: its `label`, `legend`, `p`, `li`,
  `time`, `code`, `caption` and table cells. Never by a rule for everything inside a popover, where a Consumer's own content may stand.
- **What stands on the page takes the page's colour.** A root that paints no ground of its own (`.ex-pivot`) inherits.
- The specificity of a rule is not raised for this. A Consumer who styles the family's classes still wins as before.

### 2. Text reads at 4.5 to 1, a mark at 3 to 1, in both schemes

These are WCAG 2.2's figures (1.4.3, 1.4.11), large text at 3 to 1 as there. A built-in colour that is no system colour is given for both
schemes with `light-dark()`: the dark one is the same colour lightened, 55% of it in white. The letters of a Sheet's marked Heading, its line's
`#217346` until now, are `#1e6b41` in the light scheme: Excel's own green on Excel's own grey reads 4.45 to 1. The line keeps Excel's. Quiet text (a hint, a reason, a chart's
ticks) is the text's own colour at 70 to 82%, never `GrayText`, which Chrome paints 3.9 to 1; `GrayText` is what cannot be used, which
is exempt.

### 3. A Wrapper darkens or lightens the palette's error and success until they read as text

A tone names a meaning and the palette its colour (ADR-0006), and the hue stays the palette's. A figure is text, so a Wrapper holds the
colour's OKLCH lightness, as it has held a marked Heading's since #550:

| | Light | Dark |
|---|---|---|
| MudBlazor | at most 0.44 | at least 0.86, chroma at most 0.12 |
| Mantine, MUI | at most 0.44 | at least 0.78, chroma at most 0.12 |

Measured over every hue at 15° steps, three chromas and five lightnesses: at least 4.5 to 1 on the Wrapper's surface, on a Row Stripe,
and on either under the Change Highlight or the selection. The same colours write an Error cell and a refusal, and what a chart
writes of a loss or a gain. A Consumer's own `--ex-tone-negative-color`, `--ex-tone-positive-color` and `--ex-state-error-color` win, as they
did.

Quiet text under MudBlazor and Mantine is the palette's text mixed 82% into its surface: MudBlazor's secondary text falls to 4.2 to 1 and
Mantine's dimmed to 3.3.

**A popover under a Wrapper stands on the theme's surface, whatever the header is painted.** The grid gives a popover the header's ground and
colour, which is right for the built-in Chrome, whose words take them. A design system's controls write the theme's own colours, made for
its surface: beside a header in the primary, which the Docs Site's own Examples show, MudBlazor's column menu read 1.0 to 1.7 to 1. So each
Wrapper gives `--ex-header-background` and `--ex-header-color` its surface and its text again on the popover. The name of the Sheet shown,
on MudBlazor's tab, is the primary held to the marked Heading's lightness: the dark palette's read 2.8 to 1.

The words of a MudBlazor alert this family shows (the Stale Report's notice, a refusal) are the text's own colour, and its ground, edge
and icon stay the severity's: MudBlazor writes an outlined warning's words at 3.0 to 1 and a warning button's at 2.2.

### 4. MudBlazor's dark stripe is no stronger than 8%

MudBlazor's dark `table-striped` is white at 20%, on which its own default text reads 4.1 to 1 and no red reads 4.5. Under `MudExGrid`'s
dark scheme a stripe keeps the palette's colour and takes at most 8% of it. A palette whose stripe is fainter is painted as it says.

### 5. Two checks hold it

- **Every stylesheet's rules, on every pull request** (`packages/core/test/stylesheet-grounds.test.ts`): a rule that sets a ground and says no
  colour fails, unless the test names it with the reason it needs none.
- **Every text layer 3 shows, as it shows it** (`tests/browser/text-contrast.mjs`): each kind of text and icon a page of the suite brings up is
  measured once, as it stands, in the dark scheme, in a Wrapper's popover under a header of its own colours, and beside the stylesheets of three applications, put on and taken off before the browser
  paints. What reads below section 2's figures is a console error, so the test that showed it fails (CON-1). What is faint on purpose
  is listed there with its reason.

## Considered and rejected

- **`all: revert` or a Shadow DOM around the family's surfaces**: it would shut out the Consumer's theme and the Visual Tokens with the page's
  stray rules (ADR-0018 chose the light DOM).
- **One rule for everything inside a popover**: it would recolour a Consumer's own content there.
- **Raising each rule's specificity** until no page rule reaches it: every Consumer's own override would have to follow.
- **Leaving the palettes' colours as they are, since a theme is the Consumer's**: the default theme is what most readers see, and a loss at 2 to
  1 is money that cannot be read.
- **Writing the tones in fixed colours**: the hue would stop being the palette's.

## Consequences

- A loss and a gain are darker under MudBlazor and Mantine in the light scheme, slightly darker under MUI, and paler in the dark. The stripe of
  a dark MudBlazor grid is fainter. A Consumer who wants the palette's own colours sets the tokens to them.
- **What the checks do not see.** Text painted over a picture or a gradient, a mark painted over text by another layer, and MudBlazor's own
  components. The selection's shade over a tone was measured for section 3, not on each run.
