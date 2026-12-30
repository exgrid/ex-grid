# The presentation surface is a short list of classes and tokens. Everything else in the DOM is implementation detail

[ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md) split what travels in
CSS from what travels in C#. This ADR names **what, exactly, a Wrapper or a Consumer may write
CSS against** — and, as importantly, what it may not, so the internals can keep changing without
an ADR.

## The stable classes

A class in this table is a contract: it is not renamed, and what it marks does not change
meaning, without an ADR. It marks a **meaning**, never a mechanism.

| Class | Marks |
|---|---|
| `ex-grid` | the instance root; `ex-loading` joins it while an answer is in flight, and while the grid is **Prerendered** (added 2026-09-25) |
| `ex-header`, `ex-header-cell` | the header band and its cells |
| `ex-header-group` | a Header Group's rectangle ([ADR-0032](./0032-tiered-headers-are-declared-rectangles-not-a-column-tree.md)) |
| `ex-align-left`, `ex-align-center`, `ex-align-right` | an explicit alignment (`Auto` adds nothing — ADR-0016) |
| `ex-row` | one row; `ex-placeholder` joins it for a row not painted with real data ([ADR-0004](./0004-cap-the-cells-touched-per-frame.md)) |
| `ex-row-group`, `ex-row-total` | Row Kind ([ADR-0024](./0024-row-kind-is-a-declared-role-not-a-hierarchy.md)) |
| `ex-row-stripe` | a Row Stripe: a row at an odd position in the whole result, while stripes are on ([ADR-0038](./0038-row-stripes-are-painted-from-the-rows-absolute-position.md)) |
| `ex-cell` | one cell; `ex-cell-numeric` joins it on the numeric presentation ([ADR-0016](./0016-column-width-and-overflow.md)) |
| `ex-pinned` | a Pinned Column's cell, body or header |
| `ex-state-stale`, `ex-state-missing`, `ex-state-error`, `ex-state-modified` | Cell State ([ADR-0006](./0006-grid-owns-a-generic-cell-state-vocabulary.md)); `ex-state-generated` for a cell an AI answered *(added later, by [ADR-0893](./0893-a-column-an-ai-answers-row-by-row-is-asked-once-and-kept.md))* |
| `ex-tone-positive`, `ex-tone-negative` | the Column's tone rule's answer about the value — a gain, a loss ([ADR-0006](./0006-grid-owns-a-generic-cell-state-vocabulary.md)); a meaning, never a colour, and `None` adds nothing |
| `ex-formula-bar-borrowed` | on the Formula Bar's text field while it shows text that is not the Focus cell's own, such as a spilled cell's Anchor's Formula; the field is then read-only *(added later, by [ADR-0125](./0125-a-formula-whose-result-is-an-array-spills-as-excel-365s-does.md))* |
| `ex-changed` | a Change Highlight: the Consumer said the cell's shown value changed less than `ChangeHighlightDuration` ago; added and removed in one step, never transitioned *(added later, by [ADR-0068](./0068-change-highlight-is-asked-of-the-consumer-and-painted-without-animation.md))* |
| `ex-match-mark`, `ex-match-mark-current` | a Match Mark: the cell matches the search the find panel holds; the second also marks the current match *(added later, by [ADR-0332](./0332-find-reaches-every-product-replace-is-a-write-asked-of-the-consumer-and-the-matches-in-view-are-marked.md); a column header or Header Group label wears them too, by [ADR-0333](./0333-find-reaches-the-column-headers-and-marks-a-header-it-finds.md))* |
| `ex-range`, `ex-focus` | a selection rectangle and the Focus outline ([ADR-0008](./0008-selection-is-painted-by-an-overlay.md)). *(2026-10-11, [ADR-0206](./0206-a-ranges-tint-is-an-element-of-its-own-and-on-the-paper-the-pinned-tints-multiply-as-one-layer.md): `ex-range` is the range's box and outline; its tint is an internal element, which `--ex-range-hole` is written on.)* |
| `ex-action`, `ex-interactive` | the grid's own action button; a Consumer's control that takes its own pointer events ([ADR-0020](./0020-action-and-template-columns.md)) |
| `ex-action-chosen` | the one action Space will fire, while a cell with several actions is Interactive — on that button alone, and only then ([ADR-0037](./0037-entering-a-cell-never-reaches-into-content-the-core-did-not-render.md)) |
| `ex-mark` | a Row Mark's checkbox — on each Detail row of the Mark Column, and in its header, where `ex-mark-all` joins it; whether it is ticked is `aria-checked` (`true` / `false` / `mixed`), never a class *(added later, by [ADR-0043](./0043-row-marks-belong-to-identity-and-are-held-by-the-consumer.md))* |
| `ex-editor` | the floating Cell Editor; `ex-editing` joins the root while it stands ([ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md)) |
| `ex-resize-guide` | the vertical guide a column resize drags, applied on release ([ADR-0016](./0016-column-width-and-overflow.md)) |
| `ex-row-resize-guide` | the horizontal guide a row resize drags, applied on release *(added later, by [ADR-0871](./0871-a-row-is-made-taller-by-its-headings-edge-and-the-consumer-keeps-the-height.md))* |
| `ex-drop-indicator` | where a dragged header will land; it stops at the pinned boundary rather than promising a drop that is refused ([ADR-0011](./0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md)) |

## The internal classes — and why the line sits exactly there

`ex-scroller`, `ex-spacer`, `ex-viewport`, `ex-gap`, `ex-selection`, `ex-selection-pinned`,
`ex-header-groups-pinned`, `ex-focus-row`, `ex-pager`, `ex-status`, `ex-mark-count`, `ex-resize-grip`,
`ex-menu-button`, `ex-popover`, `ex-popover-list`, `ex-popover-actions`, `ex-editor-pinned`,
`ex-announce` are
**implementation detail**. *(So are the Selection Summary's `ex-summary`, `ex-summary-figure`,
`ex-summary-pending`, `ex-summary-declined` and its menu's `ex-summary-menu`,
`ex-summary-menu-item`, `ex-summary-menu-shown` and `ex-summary-menu-tick`, added 2026-10-05 by
[ADR-0130](./0130-the-selection-summary-is-asked-of-the-consumer-like-find.md); its seam is the
Chrome's `SelectionSummary`.)* They may be renamed, merged or removed by any commit — the Focus
band's contract is its token (`--ex-focus-row-fill`) and the parameter that turns it on, never
the element, and the Focus column band's is likewise its token (`--ex-focus-column-fill`) and its
parameter, never its element `ex-focus-column` (added by
[ADR-0008](./0008-selection-is-painted-by-an-overlay.md) on 2026-11-03, internal as `ex-focus-row` is); so is
`ex-action-withheld`, the hidden place of an action its row withholds (added 2026-12-10 by
[ADR-0020](./0020-action-and-template-columns.md)'s note of that date: it paints nothing, and a style that
showed it would paint a button that does nothing); so are `ex-table`, the Grid Element that carries
`role="grid"`, and `ex-rows`, the rowgroup box that holds the painted rows in the Viewport and in each band of
Pinned Rows (added 2026-12-15 by [ADR-0610](./0610-the-grid-is-an-element-of-its-own-that-owns-the-rows-and-the-root-is-its-frame.md):
the one is sizeless and paints nothing, and the other is a box the rows lie in, whose place may change with the
accessibility tree's needs); the pager and status line are the minimal built-in chrome
([ADR-0015](./0015-paging-is-another-driver-for-range-requests.md)), replaceable when the Chrome
seams land ([ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md)).

`ex-announce` — the visually hidden live region that states the selection extent
([ADR-0033](./0033-the-accessibility-surface-is-owned-by-the-root-not-by-cells.md)) — is internal
for a different reason from the rest, and the reason is worth the line: it carries no box that the
virtualisation depends on, but **any style reaching it can silence it**. `display: none` or
`visibility: hidden` removes it from the accessibility tree entirely, and making it visible puts a
sentence of English in the middle of someone's design. ADR-0030 already forbids a Wrapper to touch
ARIA; this keeps the element that carries the announcement out of reach by the same logic.

The line is not arbitrary: the internal list is precisely **the elements whose box, `position`,
`overflow` or `transform` carries the virtualisation**. A selector that can reach them is a
selector that can break P1–P6
([ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md)) from a stylesheet,
which is why the prohibition in
[ADR-0030](./0030-what-a-design-system-wrapper-owns-and-what-it-may-not-touch.md) is expressible
mechanically: *styling a class not in the stable table is unsupported.* The stable classes, by
contrast, mark meanings — a row, a state, a role — and every load-bearing property they do carry
(`height`, `padding`, the pointer-events scheme) is emitted inline or token-fed by the core,
where a stylesheet cannot displace it (ADR-0027).

The one thing a Wrapper legitimately wants from an internal element is the scrollbar's look. It
gets tokens instead of the element: `--ex-scrollbar-width` and `--ex-scrollbar-color`, applied by
the core's own stylesheet to the scroller. Narrowing the scrollbar changes the gutter, the
browser reports it, and the geometry follows — the chain
[ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md) already built.

## The tokens

Geometry tokens (written inline by C#, read-only — ADR-0027/0028):

```
--ex-row-height   --ex-header-height   --ex-font-size   --ex-cell-padding-x
--ex-action-padding-x   --ex-action-border-width   --ex-action-gap
--ex-menu-button-width   --ex-menu-button-inset   --ex-sort-mark-width
--ex-resize-grip-width   --ex-column-guide-width
```

*(The menu-button pair was added when review found the ▾'s 16px/6px living as a CSS
literal beside a C# estimate that ignored it — the exact pairing defect ADR-0027/0028
dissolved, re-entering through a new element. `--ex-sort-mark-width` was added for the same
reason on 2026-09-26: the header estimate began charging the sort mark
([ADR-0016](./0016-column-width-and-overflow.md)), and the mark's `" ▲"` was a stylesheet
literal.)*
*(2026-10-12, decided with the user: `--ex-resize-grip-width` and `--ex-column-guide-width` come from
Grid Metrics, emitted inline on the instance root as the other geometry is. The grip's 5px and the resize
guide's and drop indicator's 2px were the last bare geometric pixels in `ex-grid.css`. The guide and the indicator
lie on Device Pixels ([ADR-0090](./0090-the-grid-is-told-its-device-pixel-and-puts-column-edges-on-it.md)).)*

Visual tokens (defaults in `ex-grid.css`, overridden on any ancestor). The existing eleven are
kept with their names and defaults; the vocabulary this ADR fixes is:

| Area | Tokens |
|---|---|
| Ground | `--ex-background`, `--ex-color`, `--ex-font-family`, `--ex-font-weight` |
| Header | `--ex-header-background` *(exists)*, `--ex-header-color`, `--ex-header-font-weight`, `--ex-header-rule-color` |
| Rules | `--ex-row-rule-color`, `--ex-column-rule-color`, `--ex-rule-width` — painted as gradients/inset shadows, **never borders** ([ADR-0028](./0028-geometry-is-resolved-once-density-is-only-a-preset.md)) |
| Row Panels | `--ex-row-panel-background`, `--ex-row-panel-rule-color`, `--ex-row-panel-padding` ([ADR-0876](./0876-a-row-panel-is-room-under-its-row-that-the-consumer-fills-and-the-source-opens.md)) |
| Hover | `--ex-row-hover-background` *(unimplementable as stated — see the correction below)* |
| Pinned | `--ex-pinned-background` *(exists)* |
| Selection | `--ex-selection-fill` *(exists)*, `--ex-focus-row-fill` *(the Focus band, [ADR-0008](./0008-selection-is-painted-by-an-overlay.md))*, `--ex-focus-column-fill` *(the Focus column band, added by [ADR-0008](./0008-selection-is-painted-by-an-overlay.md) on 2026-11-03; it defaults to `--ex-focus-row-fill`)*, `--ex-selection-outline` *(the border Excel draws around the range's perimeter, reserved here and taken up by [ADR-0008](./0008-selection-is-painted-by-an-overlay.md) on 2026-09-29; it defaults to `--ex-focus-outline`)*, `--ex-focus-outline` *(exists)*, `--ex-focus-among-ranges-outline` *(the thin border of the Focus among several ranges, added by [ADR-0008](./0008-selection-is-painted-by-an-overlay.md) on 2026-10-12; (2026-10-12, decided with the user: it defaults to `--ex-focus-outline`))*, `--ex-heading-mark-background` *(the ordinary marked Heading shade, ADR-0008 D1)*, `--ex-heading-mark-whole-background` *(the whole-axis shade, ADR-0008 D1)*, `--ex-heading-mark` *(the Heading Mark's line, letters and selected corner, added by [ADR-0008](./0008-selection-is-painted-by-an-overlay.md) on 2026-10-13; (2026-10-13, decided with the user: it defaults to `--ex-focus-outline`))*, `--ex-grid-focus-outline` *(exists)* |
| Cell State | the seven `--ex-state-*` *(exist)* — each a colour; `--ex-state-modified-mark` is the corner mark's *(a whole `box-shadow` until 2026-10-07; see the fourth correction below)*, `--ex-state-generated-mark` the star's *(2026-12-24, [ADR-0893](0893-a-column-an-ai-answers-row-by-row-is-asked-once-and-kept.md))* |
| Cell message | `--ex-message-color` and `--ex-message-outline`: the text and the whole outline of a message that is no error's. The text defaults to `--ex-header-color`, and the outline to one pixel of the text's colour at 45%. An error's message keeps `--ex-state-error-color` *(added later, by [ADR-0034](./0034-validation-is-a-consumer-verdict-enforced-only-at-the-editor.md)'s note of 2026-12-08)* |
| Tone | `--ex-tone-positive-color`, `--ex-tone-negative-color` — default `inherit`, so a declared tone paints nothing until a theme says what colour it is ([ADR-0006](./0006-grid-owns-a-generic-cell-state-vocabulary.md)) |
| Row Kind | the four `--ex-row-group/total-*` *(exist)* |
| Row Stripe | `--ex-row-stripe-background` — a faint neutral by default, so turning stripes on shows them; unpainted under `forced-colors`, because a stripe carries no meaning ([ADR-0038](./0038-row-stripes-are-painted-from-the-rows-absolute-position.md)) |
| Placeholder / loading | `--ex-placeholder-background`, `--ex-loading-opacity` |
| Editor | `--ex-editor-background`, `--ex-editor-color`, `--ex-editor-outline` |
| Column gestures | `--ex-resize-guide-color`, `--ex-drop-indicator-color` — the guide and the indicator are painted, not laid out, so neither is metrics-bearing (ADR-0011/0016) |
| Scrollbar | `--ex-scrollbar-width`, `--ex-scrollbar-color` |
| Row Mark | `--ex-mark-background`, `--ex-mark-border-color`, `--ex-mark-checked-background`, `--ex-mark-checked-color` — the box sizes in `em` from the font-size token, so it carries no length of its own *(added later, by [ADR-0043](./0043-row-marks-belong-to-identity-and-are-held-by-the-consumer.md))* |
| Formula Bar | `--ex-formula-bar-borrowed-color` — the colour of `ex-formula-bar-borrowed` text, default the system colour `GrayText`, which forced colours keep *(added later, by [ADR-0125](./0125-a-formula-whose-result-is-an-array-spills-as-excel-365s-does.md))* |
| Change Highlight | `--ex-change-highlight-background` — default a light tint of the family's blue, `rgba(27, 106, 201, 0.12)`, and on a dark page of a paler one, `rgba(110, 168, 247, 0.22)` (a 40% tint of the system colour `Mark`, a yellow, until 2026-12-26: ADR-0068's note of that day), painted on a cell with the class `ex-changed` while its mark lasts, never transitioned (P8) *(added later, by [ADR-0068](./0068-change-highlight-is-asked-of-the-consumer-and-painted-without-animation.md))* |
| Match Mark | `--ex-match-mark-fill` — default a 25% tint of orange (`#ff9632`), and `--ex-match-mark-current-fill` — default a 55% tint of the same orange, so a match is never the Change Highlight's blue, painted under the text of a cell with the class `ex-match-mark` or `ex-match-mark-current` *(added later, by [ADR-0332](./0332-find-reaches-every-product-replace-is-a-write-asked-of-the-consumer-and-the-matches-in-view-are-marked.md))* |

Defaults stay on system colours (`Canvas`, `Highlight`, `currentColor`) so the bare grid follows
the host's colour scheme and forced-colors settings (ADR-0027). `--ex-font-family` and
`--ex-font-weight` are the **metrics-bearing** pair: setting either owes the core new
`CellMetrics` (ADR-0027).

## There are no Class or Style parameters

Deliberately — on the root, on a column, on a cell, anywhere. A `Style` parameter is an unguarded
door back into everything ADR-0027 closed (`style="height: 40px"` on a cell is geometry from
CSS), a `Class` parameter is an invitation to rules on arbitrary elements, and a per-cell style
string is an allocation in the render loop (P5). The escape hatches are exactly three, each with
its price on the label: **Visual Tokens** for instance-wide appearance, **closed enums painted as
interned classes** (Cell State, Row Kind, alignment, tone) for per-column and per-cell meaning, and a
**Template Column** for arbitrary content, paid for per column
([ADR-0020](./0020-action-and-template-columns.md)).

## State hooks: how each state reaches CSS

| State | Mechanism | Why this one |
|---|---|---|
| hover | `:hover` | the browser alone; no event, no render, no wire round trip on Server |
| selected / focused cell | **the overlay only** | per-cell classes were measured and refused ([ADR-0008](./0008-selection-is-painted-by-an-overlay.md): max 19.7ms vs 2.1ms). A Wrapper styles the fill and outline tokens; "restyle the selected cell's text" is not offered, and that is a recorded limitation, not an oversight |
| grid holds the keyboard | `:focus-visible` on the root | [ADR-0018](./0018-multiple-instances-must-be-independent.md) requires the live grid to be tellable |
| editing | `ex-editor` on the floating input; `ex-editing` on the root | one element exists; no row knows |
| the chosen action, inside a cell | `ex-action-chosen` on one button, outlined with `--ex-focus-outline` | the overlay cannot draw it — a button's box is the browser's layout of a label, not arithmetic the core holds — and the keyboard never leaves the root, so `:focus-visible` has nothing to match. One button in one row, on a discrete keypress ([ADR-0037](./0037-entering-a-cell-never-reaches-into-content-the-core-did-not-render.md)) |
| error / stale / missing / modified | Cell State classes | the closed vocabulary below |
| a gain / a loss | tone classes, from the Column's rule | the Consumer says when; the theme says what colour; the grid derives nothing from a sign on its own ([ADR-0006](./0006-grid-owns-a-generic-cell-state-vocabulary.md)) |
| pending / dirty / disabled / anything else | **mapped onto Cell State by the Consumer or Wrapper** | ADR-0006: the Consumer's vocabulary does not enter the grid — a design system's does not either. `dirty` is `modified`; `pending` is `stale` or `missing`; a state that maps to none of the five is a Template Column or a case for amending ADR-0006, not a per-wrapper class |
| loading | `ex-loading` + Placeholder rows | one mechanism ([ADR-0004](./0004-cap-the-cells-touched-per-frame.md)) |
| Prerendered | `ex-loading` on the root | *(added 2026-09-25, with the Blazor Server host.)* A prerendered grid is painted before anything can reach it — no key, no pointer, no scroll. It is waiting for the same thing a loading grid waits for, an answer that has not arrived, so it wears the same state rather than a second one a Wrapper would have to style twice. [ADR-0033](./0033-the-accessibility-surface-is-owned-by-the-root-not-by-cells.md) says what it tells assistive technology |
| row role | Row Kind classes | |
| row stripe | `ex-row-stripe`, from the row's absolute position | the position is a parameter every row already re-renders on (ADR-0033), so the class costs no render; `:nth-child()` would count painted siblings and crawl ([ADR-0038](./0038-row-stripes-are-painted-from-the-rows-absolute-position.md)) |

**Classes, not `data-*` attributes, and never ARIA.** The class strings are composed once and
interned (`CellClasses` / `RowClasses`), so painting a state allocates nothing on the render path
— P5. A parallel `data-state` attribute would carry the same information at the cost of one more
attribute per cell and a second vocabulary to keep in step, and buys nothing CSS can use that a
class cannot. ARIA attributes are refused as styling hooks from the other direction: they are
**semantics**, their shape will be decided by the accessibility work
([ADR-0030](./0030-what-a-design-system-wrapper-owns-and-what-it-may-not-touch.md)), and a
Wrapper styling `[aria-selected]` would weld the two surfaces together — besides which selection
deliberately has no per-cell attribute to select on at all.

**No transitions inside the row Viewport** — invariant P8 (ADR-0027). Rows are recycled, so a
transition animates from another row's value. The tokens above set colours, not `transition`s.

## Consequences

- **The stable list is the test surface.** The bUnit layer already selects `.ex-state-*`,
  `.ex-action`, `.ex-placeholder`; those selectors are now contractual rather than convenient.
  Internal classes appearing in a test outside the component's own suite is a smell the review
  can name.
- **`ex-grid.css` needs a small diff, not a rewrite**: the ground/hover/rule/scrollbar tokens and
  the `:hover` rule are additive; the literals move to tokens per ADR-0028. Nothing visible
  changes by default.
- **A forced-colors block is required work** (ADR-0027): every state above restated in system
  colours, still painted rather than laid out.

## Open

- ~~The ARIA surface~~ — resolved twice over, in agreement. The split decided here — structural
  ARIA now, interaction ARIA inside the editor/Interactive-mode task (ADR-0010/0020), because
  ARIA describing interaction that does not exist yet would be a lying accessibility tree — and
  the structural half is designed in
  [ADR-0033](./0033-the-accessibility-surface-is-owned-by-the-root-not-by-cells.md): the root
  owns the surface, counts and indices state the totals the virtualised DOM cannot, and
  **selection is described by the root, never attributed per cell** — the one real decision,
  taken to keep ADR-0008's memoisation. Ownership stays the core's, never a Wrapper's
  ([ADR-0030](./0030-what-a-design-system-wrapper-owns-and-what-it-may-not-touch.md)).
- **The editor's classes and tokens were reserved with a named trigger, and the trigger fired**:
  the Cell Editor exists (ADR-0010), `ex-editor` marks it, `ex-editing` joins the root while it
  stands, and the three `--ex-editor-*` tokens carry its look — exactly the namespace fixed here
  in advance, with the geometry half needing nothing because the editor's box is the cell's
  (ADR-0028). `--ex-selection-outline` remains reserved, settled with the selection paint
  polish; the Focus band half of that polish has landed (`--ex-focus-row-fill`,
  [ADR-0008](./0008-selection-is-painted-by-an-overlay.md)). *(The other half landed 2026-09-29:
  `--ex-selection-outline` is the outline of a single range, ADR-0008.)*

## A correction found in implementation: the hover token could not work as declared — and how it now does

`--ex-row-hover-background` was specified as "via `:hover`; costs no C#". **`:hover` never
matches a row**: every element under the row Viewport is `pointer-events: none` — that is the
delegated hit-test the mouse machinery is built on (ADR-0004/0008) — and an element that takes
no pointer events takes no hover either. The token was therefore not implemented, and the row
above stayed in the table marked *(unimplementable as stated)* while the two honest options
stood: (a) drop it, or (b) a C#-driven hover class from a permanent `mousemove`, which
contradicts "costs no C#" and, on a Blazor Server host, ADR-0008's reason for attaching the
move handler only during a drag.

**Decided 2026-09-01, when two callers arrived at once**: the `ExGrid.MudBlazor` survey
([ADR-0030](./0030-what-a-design-system-wrapper-owns-and-what-it-may-not-touch.md)) found
`Hover` on every MudBlazor table and the first Consumer expects a pointer-row highlight; and
[ADR-0034](./0034-validation-is-a-consumer-verdict-enforced-only-at-the-editor.md) gave the
validation popover a hover trigger. Neither (a) nor (b): the cell under the pointer is
**reported by JavaScript only when it changes** — the fifth allowlist entry of
[ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md), which holds the whole argument
— and the hover row is then painted **as a band by the overlay**, exactly like the Focus band
(`--ex-focus-row-fill`, ADR-0008): one element per layer, no class on any row, no row
re-rendered. The token keeps its name and becomes the band's fill. "Costs no C#" was wrong and
is withdrawn: hover costs one render per row the pointer crosses, which is the Focus band's
price and not the per-frame price (b) would have paid. The state-hooks table above still says
`:hover` in its hover row; read it as *the overlay band, driven by the fifth entry* — the
mechanism column was written before this correction and is left so the correction stays visible.

## A second correction: what "read-only" can and cannot mean for a Geometry Token

Measured while writing the browser suite: the inline Geometry Tokens on the instance root beat
an ancestor's value and beat a stylesheet rule targeting `.ex-grid` — the two override routes
this ADR supports — but **CSS offers two routes past an inline declaration that no emission
strategy on the root can close**: an `!important` stylesheet declaration, and a rule that
re-declares the token on a *descendant* (`.ex-row { --ex-row-height: … }`), where inheritance
from the root is simply replaced. Both are already unsupported by this ADR's own rule —
geometry from CSS is the defect class ADR-0027 exists to remove, and `.ex-row`'s stable-class
contract licenses styling its *appearance*, not re-declaring the core's tokens — but the
earlier claim that a stylesheet "cannot displace" a token-fed property was stronger than CSS
permits. The contract is stated precisely now: **the supported override routes cannot move
geometry; a stylesheet that reaches for the unsupported ones is writing outside the contract,
and what breaks is on it.** The browser suite pins the supported routes.

## Added by ADR-0050 and ADR-0051 *(2026-09-27, decided with the user)*

The declarations ExSheet asks of the core paint new things, and each one enters this list here,
not quietly in the stylesheet. Each is painted only when a Consumer makes the declaration.

- **Stable classes:**
  - `ex-row-heading`: a Row Heading cell.
  - `ex-headings-corner`: the corner where the two Headings meet.
  - `ex-formula-bar`: the Formula Bar band.
  - `ex-name-box`: its Name Box.
  - `ex-fill-handle`: the fill handle.
- **Internal classes**, which may change without notice:
  - `ex-formula-bar-text`: the core's box around the bar's text surface. It carries `ex-editor`,
    so the key listener treats it as the editor.
  - `ex-name-box-form`: the form whose submission is Enter.
  - `ex-fill-target`: the outline painted during a fill drag.
  - `ex-completion`, `ex-completion-list`, `ex-completion-item` and `ex-completion-selected`: the
    completion list, painted by the built-in Chrome.
  - `ex-completion-hint`: the argument hint beneath the list.
  - `ex-point`: the pointing outline (Point mode).
  - `ex-range-single`: the one range of a Selection that has only one, which carries the range
    outline ([ADR-0008](./0008-selection-is-painted-by-an-overlay.md), 2026-09-29). The custom
    property `--ex-range-hole`, written inline on a range and never on the root, carries the hole
    where the Focus is. It is geometry, not a Visual Token.

  These reuse existing tokens (`--ex-selection-fill`, `--ex-focus-outline` and
  `--ex-grid-focus-outline`) and add none. `ex-range-single` reads `--ex-selection-outline`, the
  token reserved above for it.
- **Visual Tokens:**
  - `--ex-heading-background`, `--ex-heading-color` and `--ex-heading-rule-color`, for both
    Headings.
  - `--ex-formula-bar-background` and `--ex-formula-bar-color`.
  - `--ex-fill-handle-color` and `--ex-fill-outline`.

  Each is a colour or an outline that the theme sets. None is a C# parameter
  ([ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md)).
- **Geometry** (the Row Headings' width, the Formula Bar's height and the fill handle's size) is
  resolved in C# with the Grid Metrics and emitted inline, as every other piece of geometry is.

## A third correction: the grid always draws its own scrollbar *(2026-09-29, decided with the user)*

The scrollbar tokens were applied through `::-webkit-scrollbar`, with an empty fallback, on the
belief that an unset token left both declarations invalid and the native bar untouched. It did not.
In Chrome and Edge, any rule that matches `::-webkit-scrollbar` turns the element's bar into a
custom one, whatever its declarations resolve to, and a custom bar paints no native part. The
gutter kept its width and the thumb still worked, but nothing was painted in it. The fourth Windows
run found it (`verification/2026-09-29-windows-4/results.md`, "The grid's scrollbars are not
painted"), and it reproduced on Linux. Every grid without a Wrapper colour had been showing an empty
gutter; the MudBlazor Wrapper sets `--ex-scrollbar-color`, which is why its grids showed a thumb.

Three ways were weighed:

- **The standard `scrollbar-width` and `scrollbar-color`.** Unset, they leave the native bar
  alone. But `scrollbar-width` takes only `auto`, `thin` or `none`, so the width token would stop
  being a length.
- **A stable class a Wrapper adds to opt in** to the custom bar. It is one more class in the stable
  table.
- **The grid always draws its own bar.** This was chosen.

**The decision:** `--ex-scrollbar-width` and `--ex-scrollbar-color` keep their meaning, and each
has a default: 12px, and `CanvasText` at 32% over transparent, which reads in both colour schemes.
The track and the corner are transparent. The bar looks the same on every platform. That includes
macOS, where the grid's bar now occupies layout instead of overlaying. The gutter is reported by
the browser, as it always was, so the geometry follows (ADR-0021).

Firefox has no `::-webkit-scrollbar`. There the colour token goes to `scrollbar-color`, and the
width stays the browser's own.

The painted thumb is asserted from the screen in `stripes.spec.mjs`.

## Added by ADR-0052's Size Tip *(2026-09-29, decided with the user)*

- **Stable class:** `ex-size-tip`, the Size Tip a drag across Headings shows while it covers more
  than one column or row ([ADR-0052](./0052-the-focus-is-excels-active-cell-and-the-extent-is-the-moving-end.md)).
  It is stable for the reason `ex-drop-indicator` is: it marks the meaning of a gesture, not a
  mechanism, and its box carries nothing the virtualisation depends on. It is placed from the
  geometry in C# and emitted inline, and it is `aria-hidden`.
- **Visual Tokens:** `--ex-size-tip-background`, `--ex-size-tip-color` and `--ex-size-tip-outline`.
  Without a theme, they fall back to the system colours `Canvas` and `CanvasText`. `ExGrid.MudBlazor`
  maps them onto the colours MudBlazor gives its tooltips.

## Added by ADR-0057 *(2026-09-29, decided with the user)*

Reference Outlines ([ADR-0057](./0057-references-are-outlined-in-colour-while-a-formula-is-edited.md))
enter the list here. Each is painted only while a Consumer that declared the References function
has a Formula open, or while a Consumer asks for columns to be outlined.

- **Internal classes**, which may change without notice:
  - `ex-reference-outline`: a Reference Outline in the selection overlay, with `ex-reference-1`, `ex-reference-2`,
    `ex-reference-3`, `ex-reference-4`, `ex-reference-5`, `ex-reference-6` or `ex-reference-7` naming its colour (eight
    until the eighth Windows run observed Excel's seven). `ex-point` stays, now on the Reference Outline Point is
    moving.
  - `ex-reference-text`: the layer beneath an editor surface that draws the text with its References
    coloured, with `ex-reference-text-line` its part that scrolls with the field, and
    `ex-reference-text-cell` and `ex-reference-text-bar` the built-in Chrome's two placements of it.
  - `ex-reference-text-shown`: the class on a field while its layer holds the field's value and the
    edit is in that field, which makes the field's own text transparent. *(Named while building
    ticket 29; this entry first gave the layer's name to the field's class too.)*
  - The span of the Reference Point is writing, shown selected (ADR-0051, 2026-09-30), had a class of its own until
    ADR-0057's note of 2026-10-01: a highlight paints it since. *(Taken off this list 2026-12-25.)*
- **Visual Tokens:** `--ex-reference-1` to `--ex-reference-7`, one per place in the palette. Their
  defaults are Excel's, as the eighth Windows run observed them (ADR-0057). Seven is the palette's
  length and lives in C#: it is behaviour, because it decides which References share a colour. A Theme sets
  the colours, never the length. `ExGrid.MudBlazor` leaves them at their defaults.
  `--ex-reference-pointed-background` and `--ex-reference-pointed-color` paint the pointed
  Reference's ground and text. Their defaults approximate Excel's `#c6c6c6` and the Reference's
  colour darkened (2026-09-30).
  *(Changed 2026-09-30, decided with the user after Part B of the eighth Windows run:)* the pointed
  text's shade is one token per place in the palette, `--ex-reference-1-pointed` to
  `--ex-reference-7-pointed`, so that each can be Excel's. All seven default to Excel's shades, the
  last five as the tenth Windows run read them (ADR-0057); over a dark ground they keep the mix toward
  white.
  `--ex-reference-pointed-color`, which set one shade for all seven, is retired with it.

## Added by ADR-0058 *(2026-09-30, decided with the user)*

A grid in a Pointing Scope ([ADR-0058](./0058-a-formula-points-across-grids-through-a-pointing-scope.md))
is painted in two more ways while a Sheet points at it.

- **Internal classes**, which may change without notice:
  - `ex-pointed-at`: joins the root while the grid is pointed at, and makes the pointer `cell` over
    its rows and headers.
  - `ex-point-dashes`: the dashed line over the cell, or down the column's body, that a press handed
    on to a Sheet. It is drawn in the selection overlay and cut to the painted rows, as a Reference
    Outline is.
- **No new token.** The dashes take `--ex-focus-outline`, as ADR-0057's dashes over Point's outline
  do. The column outlines are ADR-0057's own Reference Outlines.

## A fourth correction: the Modified mark is a corner, and its token a colour *(2026-10-07, decided with the user)*

The stylesheet said the Modified mark was "a corner mark rather than a fill", and drew it as
`box-shadow: var(--ex-state-modified-mark, inset -6px 6px 0 -3px …)`. An inset shadow cannot paint
a corner: its offset and negative spread drew a 3px band along the whole top edge and the whole
right edge, which read on the Docs site's Blotter as a stray border with no pattern to it. And the
token was the whole shadow, while `ExGrid.MudBlazor` set it to a colour (`--mud-palette-info`), as
every other Cell State token is one. A colour is no `box-shadow`, so the declaration was invalid at
computed-value time and **under the Wrapper a Modified cell looked exactly like a Normal one**, from
the day the Wrapper was written (2026-09-02). A state is the one thing that must never disappear
(ADR-0006), and nothing said so: no test asked what a Modified cell paints.

**The decision:** the mark is a right-angled triangle in the cell's top right corner, where Excel
marks a cell that carries a note: the cell's `::after`, out of flow, so the markup and the text's
room are unchanged and the cell keeps its column rule. **`--ex-state-modified-mark` is the
triangle's colour**, and the Wrapper's existing setting now paints. The triangle's size is paint,
read by nothing in C#, so it stays in the stylesheet. Forced colours keep the outline they already
restated the state with.

The considered alternative was to keep the band as the design, and have the Wrapper pass a whole
shadow. It was set aside: the band was never what was meant, and a token that is a colour
everywhere but one place is the defect that made the Wrapper's mark vanish.

## The classes UX-4's walk found unnamed *(2026-10-11, decided with the user)*

A walk of every class the grid paints, written for UX-4, found classes that neither the stable
table nor an internal list named. **All of them are internal**, and may change without notice; none
is added to the stable table, so what a Consumer may style does not grow:

- `ex-ceiling-probe`, `ex-focus-wrap`, `ex-hashes`, `ex-hover-row`, `ex-message`, `ex-select-all`,
  `ex-value-list`, `ex-mark-result`, `ex-editor-away`, `ex-point-on-reference`;
- a wrapped cell's `ex-wrapped`, with the `--ex-line-pitch` and `--ex-lines-top` its lines stand by, which are arithmetic
  ([ADR-0872](./0872-text-wraps-in-its-column-and-its-row-is-as-tall-as-the-lines-counted-from-the-fonts-widths.md), entered here on 2026-12-24);
- an editor of lines' `ex-editor-lines`, whose lines stand by the same two
  ([ADR-0879](./0879-the-cell-editor-holds-the-lines-of-its-text-and-alt-enter-breaks-one.md), entered here on 2026-12-24);
- a Row Panel's `ex-row-panel`, `ex-row-panel-slot` and `ex-row-panel-empty`, with the `--ex-row-panel-held-width`, `--ex-row-panel-held-end-width` and `--ex-row-panel-view-width` the first covers its edges by
  ([ADR-0876](./0876-a-row-panel-is-room-under-its-row-that-the-consumer-fills-and-the-source-opens.md), entered here on 2026-12-24); what a Consumer
  styles of it is its three tokens, in the table above;
- the Keyboard Field's `ex-key-field`, `ex-key-field-layer`, `ex-key-field-held`,
  `ex-key-field-composing`;
- the popovers' parts: every class that begins `ex-popover-` and is not named above (`-body`,
  `-commands`, `-filter`, `-form`, `-find`, `-find-body`, `-consumer`, `-join`, `-refusal`, `-second`,
  `-add`, …);
- Find's parts: every class that begins `ex-find-` (`-field`, `-match-case`, `-next`, `-previous`,
  `-outcome`, `-whole-cell`, …);
- the edge between two Row Headings that sets a height, `ex-row-resize-grip`, and its guide, `ex-row-resize-guide`
  ([ADR-0871](./0871-a-row-is-made-taller-by-its-headings-edge-and-the-consumer-keeps-the-height.md), entered here on 2026-12-24);
- a cell whose text is placed at its top, middle or foot, `ex-placed`, and a Reference Text on the lines of its editor,
  `ex-reference-text-lines` ([ADR-0873](./0873-a-sheets-rows-have-their-own-height-and-a-cells-text-is-placed-in-it.md), entered here on 2026-12-24);
- a text that runs over the empty cells beside it: each piece's `ex-overhang` and `ex-overhang-edited`, and the cells'
  `ex-overhung` and `ex-overhung-on` ([ADR-0874](./0874-text-runs-over-the-empty-cells-beside-it-in-a-sheet-and-is-centred-across-a-selection.md), entered here on 2026-12-24);
- a Merged Cell's painted cells, `ex-merged`, with `ex-merged-on`, `ex-merged-down` and `ex-merged-rows` for how it goes on beyond
  each, its text's `ex-merged-text` and `ex-merged-lines`, and `ex-merged-drawing`, which its Data Bar, icon and mark stand in
  ([ADR-0877](./0877-a-sheets-merged-cells-are-one-cell-to-select-edit-and-paint-and-hold-one-entry.md), entered here on 2026-12-24);
- a cell of a Value Run, `ex-repeated`, and `ex-repeated-on` where the run goes on below it
  ([ADR-0878](./0878-repeated-values-in-a-column-are-shown-once-and-every-row-still-holds-its-own.md), entered here on 2026-12-24);
- the Sheet's appearance families, generated from document data: `ex-lined`, `ex-fill-<rgb>`,
  `ex-font-xb`, `ex-font-xi`, and the Border sides `ex-lt-…`, `ex-lr-…`, `ex-lb-…`, `ex-ll-…` (a side,
  a style and a colour); and beside them a Split Fill's `ex-fill-<rgb>-<rgb>`, its upper-left colour
  then its lower-right, which a Consumer's cell appearance makes and no Sheet document does
  ([ADR-0490](./0490-a-cells-fill-may-be-split-diagonally-between-two-colours.md), entered here on 2026-11-08);
- the selection's tint, `ex-range-tint`, and the pinned shade layer, `ex-shade-pinned`
  ([ADR-0206](./0206-a-ranges-tint-is-an-element-of-its-own-and-on-the-paper-the-pinned-tints-multiply-as-one-layer.md)).

UX-4's walk checks each class against the stable table, the internal names, and these prefixes and
families; a class that matches none fails it, so the next unnamed class is caught by name. *(2026-12-25: only where the
walk's steps put it on. The last section holds a class where it is written.)*

## Not a styling surface: the reload notices *(2026-10-11, [ADR-0123](./0123-shipped-scripts-and-stylesheets-are-minified-and-each-package-asks-for-the-files-it-was-built-with.md))*

The notices that say a page holds another version's script or stylesheet are found by
`data-ex-notice`, `data-ex-stylesheet` and `data-ex-stamp`. These are attributes because their
selector is a contract between versions: a stylesheet of one version finds the notice a DLL of another
renders, so it can never change. They are not on the stable list, and no Consumer or Wrapper styles by
them; the notice's appearance is its Visual Tokens. Like the attributes the script reads
(`data-ex-reveal`, `data-ex-sequence`, …), they mark an element for the grid's own code, not a state for
a theme, so "classes, not `data-*` attributes" is not broken. They are rendered once per root, never
per cell, so P5 is untouched.

## Added by ADR-0170 *(2026-10-07, decided with the user)*

- **Internal class**, which may change without notice: `ex-copied-range`, the dashes around a
  rectangle the grid copied while the clipboard still holds it
  ([ADR-0170](./0170-a-copy-outlines-its-range-with-dashes-while-the-clipboard-still-holds-it.md)).
  One element per rectangle in each overlay layer, cut to the painted rows.
- **No new token.** The dashes take `--ex-focus-outline`, as ADR-0058's do, over a band of
  `--ex-background`, so they read on the Selection's own outline; `--ex-selection-outline` stays
  the range outline's alone. Forced colours restate them in `Highlight` over `Canvas`.

## Added by ADR-0008's note of 2026-10-12

- **Internal class**, which may change without notice: `ex-focus-among-ranges`. It joins `ex-focus`
  on the Focus's element while the Selection has several ranges. The core decides it from the
  Selection, because a layer may hold the Focus and no range's box. UX-4's walk names it.
- **Visual Token**: `--ex-focus-among-ranges-outline`, the colour of that Focus's border of one
  Device Pixel *(2026-10-12, decided with the user: where nothing names it, it is the Focus
  outline's colour, `--ex-focus-outline`, so a Theme or a Wrapper that colours the Focus colours it
  too and no Wrapper maps it; on a Sheet's Paper it is `#217346`, as the readings of 2026-10-12
  measured (R4))*. On the Paper that is the Focus outline's colour too.
  Its width is one Device Pixel, `--ex-dp`, and is not a token.
- **Forced colours** do not draw the border, and restate the Focus by its outline, as everywhere
  there.

## Added by ADR-0008's note of 2026-10-13

- **Internal classes**, which may change without notice: `ex-heading-mark`, one box of the Heading
  Mark over a run of marked Headings, joined by `ex-heading-mark-column` on a column's Headings, whose
  line is on its bottom edge, or `ex-heading-mark-row` on the Row Headings, whose line is on its right
  edge; and its layers, `ex-heading-marks-pinned` in the header band over the Pinned Columns' headers
  and `ex-heading-marks-rows` in the Viewport over the Row Headings. The core decides them from the
  Selection. UX-4's walk names them.
- **Visual Token**: `--ex-heading-mark`, the colour of the Heading Mark's line *(2026-10-13, decided
  with the user: where nothing names it, it is the Focus outline's colour, `--ex-focus-outline`, so a
  Theme or a Wrapper that sets only the Focus outline colours both, and no Wrapper maps it)*. On a
  Sheet that is `#217346`, the Focus outline's colour on the Paper, which the readings of 2026-10-12
  measured as Excel's line (R4). Its width is two Device Pixels, `--ex-dp`, and is not a token.
- **Forced colours** keep the line and restate it in `Highlight`, as a range's outline is.

### The rest of the Heading Mark *(2026-10-14, D1, decided with the user in ADR-0008)*

The marked Headings also have a shade and coloured letters, and the corner's triangle takes the
mark's colour while every cell is selected. The line, letters and selected triangle read
`--ex-heading-mark`. Two Visual Tokens carry the shade: `--ex-heading-mark-background` for part of
an axis, and `--ex-heading-mark-whole-background` for a whole axis. Their bare-grid defaults mix
system ink or the mark into the Heading's ground; the Sheet's light defaults are `#E1E1E1` and
`#D3F0E0`, and MudBlazor maps the shades onto its palette. The frame still follows its colour scheme
(ADR-0071), and a Consumer's token wins. These are colours, never geometry or C# parameters.

The internal classes `ex-heading-marked` and `ex-heading-whole` identify the two appearances on
header cells and on each painted Row Heading's hidden `ex-heading-state` marker. The marker is
owned by the root, immediately after the painted row, and exists whether or not that row is
selected. CSS sibling conditions paint the original Row Heading's shade and ink, retaining its
inherited and directly styled typography. The row receives no Selection parameter. The corner takes
`ex-headings-corner-marked` only for complete coverage of the grid. The line overlay is
pointer-transparent; the original Heading elements retain their gestures. State markers and the
corner remain `aria-hidden`, so the accessibility tree hears no duplicate. Forced colours discard
the shades and keep the line and the marked ink in `Highlight`.

Implementation note (2026-10-15): the ordinary shade mixes system text at 12% into the
Heading ground; the whole-axis shade mixes the mark colour at 20%. The MudBlazor Wrapper maps
these tokens to its text-primary/surface and primary/surface at the same proportions, taking
the text colour's RGB channels without its alpha so the label ground is opaque. These are
theme defaults, not Excel measurements; a Consumer's tokens win. The Sheet's light defaults are
the D1 readings above, while its dark frame uses the same system-colour mixes. (Since 2026-11-10,
ADR-0030's note of that day: in MudBlazor's dark scheme the Wrapper sets both shades over the
surface with 30% black instead, the ordinary one that ground itself and the whole-axis one the
primary at 20% over it, so the line clears them.)

*Note of 2026-11-09, as a Consumer's Mantine theme with an amber primary painted its marked Headings'
letters at 2.05:1 (#550):* **the marked letters read a token of their own, `--ex-heading-mark-color`,
before the line's.** The line, the letters and the triangle all took `--ex-heading-mark`, and through it
the Focus outline's colour, which every Wrapper maps onto its theme's primary. That colour is chosen for a
line, which needs 3:1; letters are text, which needs 4.5:1 (WCAG 1.4.3), and Mantine's default blue, MUI's
and MudBlazor's own primaries all fall short of it over the 12% shade. Where nothing names the new token
it is `--ex-heading-mark`'s, so a bare grid and a Sheet see what they saw. Under a Wrapper, a Consumer who
set `--ex-heading-mark` now colours the line and the triangle with it, and sets `--ex-heading-mark-color`
for the letters too: the Wrapper's mapping of the letters stands until one of the Consumer's names them. The three Wrappers map it, and only it, onto their primary held to an OKLCH lightness that reads
as text: at most 0.42 in the light scheme, at least 0.87 with its chroma held to 0.1 in the dark, hue
kept, which holds 4.5:1 against both shades over each Wrapper's default ground for every Mantine colour at
every shade, and for every hue fully saturated at ten lightnesses (measured in Chrome, and held there by a
layer-3 sweep per Wrapper; the dark chroma is held because the browser clips an out-of-gamut colour back
toward the dark). The line and the triangle keep the Focus outline's colour, so "no Wrapper maps
`--ex-heading-mark`" above still holds. CSS cannot compare two colours, so a Consumer's own ground is not
recomputed; a Consumer's `--ex-heading-mark-color` wins.

## Added by ADR-0400 *(2026-10-27, decided with the user)*

A Header Group's toggle and its Hidden Mark
([ADR-0400](./0400-a-header-group-draws-a-toggle-and-notifies-and-the-consumer-holds-its-columns.md)). The
user asked that both match each framework's design and theme, so their look is classes and tokens a
Wrapper's stylesheet sets, and nothing a Wrapper renders.

- **Stable classes.** `ex-header-group-toggle`, the button at the left of a Header Group a Consumer
  declared `expanded` on; whether the group is open is its `aria-expanded`, never a class.
  `ex-hidden-mark` with `ex-hidden-mark-stale`, `ex-hidden-mark-missing`, `ex-hidden-mark-error`,
  `ex-hidden-mark-modified` or `ex-hidden-mark-generated`, the Hidden Mark on a collapsed group, by the Cell State it
  says the hidden columns hold.
- **Visual Tokens.** `--ex-header-group-collapsed-icon` and `--ex-header-group-expanded-icon`, each a CSS
  image (an SVG `url(…)`) painted as a mask, so its colour is `--ex-header-group-toggle-color`, which
  defaults to the header's colour. The bare grid's defaults are a right-pointing and a down-pointing
  chevron. The Hidden Mark takes its state's existing token (`--ex-state-modified-mark`,
  `--ex-state-error-color`, `--ex-state-stale-color`, `--ex-state-missing-background`) and no token of
  its own; its default shape is the modified cell's corner triangle (the fourth correction above), in the
  group's top right corner.
- **Geometry Token.** `--ex-header-group-toggle-width`, from Grid Metrics, emitted inline with the others:
  the toggle's box, which the label's room is the rectangle less. The toggle is as tall as the tier.
- **The Wrappers** set the two icons from their design system (Mantine's Accordion chevron for
  `@ex-grid/mantine`; Material's chevrons for `@ex-grid/mui` and `ExGrid.MudBlazor`) and the toggle's
  colour from their theme's variables. Under forced colours the icons are painted in `ButtonText` and
  the mark keeps its shape in `Highlight`, so neither disappears.

## Added by ADR-0410 and ADR-0240 *(2026-10-29)*

Two classes UX-4's walk can meet under the root of Blazor's Script grid, both **internal**.

`ex-pasting` is the root's while a paste, or a fill, waits for the Consumer's answer: the sign ADR-0240 section 12
gave a paste read over a circuit, painted from its Visual Tokens (`--ex-pasting-bar`, `--ex-pasting-bar-height`,
`--ex-pasting-cursor`), which are what a Consumer styles.

`ex-razor-slot` is **internal**: the element a Blazor Chrome's Razor fragment is drawn in, which the
script moves into the Chrome slot it fills and back
([ADR-0410](./0410-a-blazor-adapter-fills-a-slot-by-moving-its-razor-into-it-and-the-script-wires-the-controls.md) section 1). It
draws no box of its own (`display: contents`), so there is nothing on it to style; UX-4's walk met it
under the root once the DemoHost's pages moved onto Blazor's Script grid.

## Added by ADR-0480 *(2026-11-03)*

A Reference Outline's grips ([ADR-0480](./0480-a-reference-outline-is-dragged-by-its-edge-to-move-its-reference-and-by-a-corner-square-to-resize-it.md))
enter the list here, all **internal**. They are painted only while a Formula is open in a grid whose Consumer
declared `moveReference` beside `referencesIn`.

- `ex-reference-grip`: a grip in the selection overlay, the only rectangle there that takes the pointer, with
  `ex-reference-grip-top`, `ex-reference-grip-bottom`, `ex-reference-grip-left` and `ex-reference-grip-right` naming an
  edge's strip, and `ex-reference-grip-topLeft`, `ex-reference-grip-topRight`, `ex-reference-grip-bottomLeft` and
  `ex-reference-grip-bottomRight` a corner's square. It wears the outline's `ex-reference-1` to `ex-reference-7`.
- `ex-reference-square`: a corner's square, drawn in the Reference's colour with a margin of `--ex-background`.
- **No Visual Token is added.** The squares take the outline's `--ex-reference-1` to `--ex-reference-7`; their sizes
  are Grid Metrics, emitted inline. The root's `data-ex-reference-drag` (`move`, `nwse` or `nesw`) stands while a grip
  is dragged and gives the cursor.

## Added by ADR-0500 *(2026-11-10)*

The Compact Header Display
([ADR-0500](./0500-a-header-may-be-drawn-compact-with-one-box-for-the-menu-and-the-columns-state.md)) adds one
class, **internal**, and no token.

- `ex-header-state`: the Header Box of a column that has no menu button (`hideColumnMenu`), a mark that takes
  no pointer. Where there is a button the box is `ex-menu-button`, as in the Standard display.
- **State hooks, written by the core.** The header band wears `data-ex-header-display="compact"`, and a
  header cell `data-ex-filtered` while the Filter holds a spec for its column, in the Compact display alone;
  a Standard header wears neither, and is the markup it was. The Sort is the cell's `aria-sort`, as before.
  *(2026-11-10, [ADR-0501](./0501-a-filtered-columns-menu-button-is-a-funnel-in-the-standard-header-too.md): a header
  cell wears `data-ex-filtered` under either display, and the stylesheet paints the funnel on its
  `ex-menu-button` from it. The band's `data-ex-header-display` is still the Compact display's alone. Both
  remain internal: a Consumer reads the Filter it handed the grid, not the attribute.)*
  *(2026-11-11, [ADR-0502](./0502-a-filtered-columns-header-takes-a-box-for-its-funnel-where-it-has-none.md):
  `ex-header-state` is also drawn in a Standard header that has no menu button, only while its column is
  filtered, to hold the funnel. Still internal, and still no token.)*
- **No Visual Token and no Geometry Token is added.** The marks are pictures painted as masks in the
  header's colour, in the box `--ex-menu-button-width` and `--ex-menu-button-inset` already size; under
  forced colours they are painted in `CanvasText`. A Wrapper sets nothing for them.

## Added by ADR-0034's note of 2026-12-08

A message's box says whether it is an error's
([ADR-0034](./0034-validation-is-a-consumer-verdict-enforced-only-at-the-editor.md), issue #579). It adds one
class, **internal**, and two Visual Tokens.

- `ex-message-error`: beside `ex-message` on the box of a message an editor is held with, or of a cell whose Cell
  State is Error. The core decides it from the Cell State. UX-4's walk names it.
- **Visual Tokens:** `--ex-message-color`, the text of a message that is no error's, and `--ex-message-outline`,
  its whole outline, as `--ex-size-tip-outline` is one. Without a theme the text is the header's
  (`--ex-header-color`) and the outline is one pixel of the text's colour at 45%. No Wrapper maps them: the
  header's text is already mapped, and the outline follows it.
- An error's box takes `--ex-state-error-color` for both, as before. Under forced colours it is in `LinkText`.

## Added by ADR-0731

A heading beside rows or columns the Consumer leaves out marks that edge
([ADR-0731](./0731-a-sheets-hidden-rows-and-columns-are-document-data-and-the-grid-is-shown-the-rest.md), ExSheet's
hidden rows and columns). It adds two classes, **internal**, and one Visual Token.

- `ex-heading-gap-before` and `ex-heading-gap-after`: on a Row Heading the grid's `rowHeadingGaps` answers for, and
  on a header cell whose column declares `headingGap`. The core writes them; the stylesheet draws the edge as a rule
  twice a heading rule's width.
- **Visual Token:** `--ex-heading-gap-color`, that rule's colour. Without a theme it is the text's colour at 55%,
  darker than a heading rule, as Excel's double line is. No Wrapper maps it.

## Added by ADR-0862

The Group Panel, the band above the header that holds the columns the rows are grouped by
([ADR-0862](./0862-the-columns-grouped-by-stand-in-a-band-above-the-header.md)). Its classes are **internal**, and it adds four
Visual Tokens.

- `ex-group-panel`, `ex-group-panel-empty` and `ex-group-panel-drop`: the band, its words while it holds none, and the band while a
  column is held over it.
- `ex-group-chip`, `ex-group-chip-label`, `ex-group-chip-remove`, `ex-group-chip-before` and `ex-group-chip-after`: a chip, its
  parts, and the side of it a held column would go to.
- **Visual Tokens:** `--ex-group-panel-background`, the header's unless set; `--ex-group-chip-background`,
  `--ex-group-chip-border-color` and `--ex-group-chip-radius`. The MudBlazor and MUI Wrappers set the last three to their filled chip's look. The
  mark of a drop takes `--ex-drop-indicator-color`.

## A class is named in the change that writes it *(2026-12-25)*

The daily hunt ([ADR-0451](./0451-layer-three-reds-are-fixed-by-their-cause-and-the-cause-is-guarded.md))
met `ex-full-text` under a root, a class no list here gave: the box of a cut text, which stands only while the pointer rests on
the cell. UX-4's walk had passed over it on every run but one slow one, because it judges the classes its steps put on, and
nothing asks a new feature for a step. Read from the core's source, 114 more were named nowhere in this document.

**All of them are internal**, by the rule of 2026-10-11: none joins the stable table, and what a Consumer may style is each
feature's tokens.

- What is cut, read whole under the pointer, `ex-full-text`; and the words where no row is there, `ex-empty`, `ex-empty-words` and
  `ex-empty-clear` ([ADR-0859](./0859-what-is-cut-is-read-whole-under-the-pointer-and-a-grid-with-no-rows-says-so.md)).
- Beside and in place of a cell's text: the Cell Button's `ex-cell-button`, `ex-cell-button-cell` and `ex-cell-button-at-focus`
  ([ADR-0734](./0734-a-consumer-declares-a-cell-button-the-grid-draws-it-and-notifies-its-press.md)); the bar's `ex-cell-bar`,
  `ex-cell-bar-axis` and `ex-cell-bar-cell`, and the icon's `ex-cell-icon`, `ex-cell-icon-cell` and `ex-cell-icon-alone`
  ([ADR-0771](./0771-a-consumer-declares-a-bar-and-an-icon-in-a-cells-appearance-and-the-grid-draws-them.md)); the small
  chart's `ex-cell-sparkline` and `ex-cell-sparkline-beside`
  ([ADR-0956](./0956-a-consumer-declares-a-small-chart-in-a-cell-and-the-grid-draws-it.md)); the mark's
  `ex-cell-mark` and `ex-cell-mark-cell` ([ADR-0775](./0775-a-consumer-declares-a-mark-in-a-cells-corner-and-the-grid-draws-it.md));
  an accounting cell's `ex-filled`, `ex-filled-text` and `ex-filled-run`
  ([ADR-0830](./0830-a-number-format-reads-the-codes-practical-workbooks-carry-and-an-accounting-format-fills-its-cell.md)); and
  a cell's own typeface and size, every class that begins `ex-face-`
  ([ADR-0875](./0875-a-cell-may-have-a-font-of-its-own-measured-as-the-grids-is-and-its-row-grows-to-hold-it.md)).
- A Column's declared editor: the checkbox and its cell, `ex-check` and `ex-check-cell`, and the editor of its write, which
  shows no field, `ex-editor-unseen` ([ADR-0850](./0850-a-column-declares-the-editor-its-cells-are-written-with.md)); the calendar,
  `ex-calendar` and every class that begins `ex-calendar-`
  ([ADR-0851](./0851-a-dates-editor-has-a-calendar-under-it-and-the-text-is-the-one-copy-of-the-day.md)).
- Around the header: the Search Box, every class that begins `ex-search-`
  ([ADR-0852](./0852-a-search-is-a-part-of-the-filter-that-looks-across-the-columns-shown.md)); the Filter Row's `ex-filter-row`,
  `ex-filter-cell` and `ex-filter-field`
  ([ADR-0853](./0853-the-filter-row-holds-each-columns-condition-as-a-line-of-text.md)); and the Header Button's `ex-header-button`
  ([ADR-0911](./0911-a-consumer-declares-a-header-button-the-grid-draws-it-and-notifies-its-press.md)).
- What opens over the grid: the Filter Builder, `ex-builder` and every class that begins `ex-builder-`, with the small button that
  takes something away, `ex-cross` ([ADR-0855](./0855-conditions-across-columns-are-one-tree-in-the-filter.md)); the Column
  Panel, `ex-column-panel` and every class that begins `ex-column-panel-`
  ([ADR-0856](./0856-the-column-panel-shows-hides-and-orders-every-column-in-one-place.md)); the form that sets a width,
  `ex-width-form` and every class that begins `ex-width-form-`
  ([ADR-0581](./0581-a-columns-menu-moves-and-sizes-it-without-a-drag.md)); and the computed column's, `ex-computed-form` and every
  class that begins `ex-computed-form-`
  ([ADR-0894](./0894-a-user-adds-a-computed-column-to-a-grid-and-the-consumer-holds-it.md)).
- Rows: the bands of Pinned Rows, `ex-pinned-rows`, `ex-pinned-rows-top`, `ex-pinned-rows-bottom` and `ex-pinned-rows-filler`
  ([ADR-0600](./0600-pinned-rows-are-the-leading-and-trailing-rows-of-the-result.md)); a group's toggle and its cell, `ex-row-toggle`
  and `ex-row-toggle-cell` ([ADR-0710](./0710-the-bundled-source-groups-its-rows-and-the-grid-still-computes-nothing.md)); a group
  row held under the header, `ex-group-row-held`, and the room it leaves, `ex-row-room`
  ([ADR-0711](./0711-an-open-groups-row-is-held-under-the-header-while-its-rows-scroll-by.md)).
- Touch ([ADR-0700](./0700-touch-is-the-script-cores-every-chrome-carries-it-and-0-6-0-ships-it-whole.md)): the Selection's handles and
  its actions button, `ex-selection-handle` and `ex-selection-actions`; a column's handles, `ex-column-handle` and every class that
  begins `ex-column-handle-`; the editing dialog, `ex-edit-dialog` and every class that begins `ex-edit-dialog-`, with
  `ex-editor-framed`, `ex-message-framed` and `ex-completion-framed` on what stands in it; and the bar that ends a fill, `ex-fill-bar`.
- The Error Count, `ex-error-count`, `ex-error-count-some` and `ex-error-count-pending`
  ([ADR-0381](./0381-a-rule-over-the-whole-collection-is-judged-after-apply-and-refused-at-the-consumers-save.md)), and the slot a
  Chrome draws its loading indicator in, `ex-loading-indicator` ([ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md)).

**Layer 1 holds the two together, both ways.** `packages/core/test/class-names.test.ts` reads this document, the core's source and
its stylesheet. A class the core writes and this document does not give fails by name, so it is named, stable or internal, in the
change that brings it, as a public member is declared where it is added
([ADR-0201](./0201-the-public-surface-is-what-consumers-chromes-and-the-sibling-products-use.md)). A name given here that the core no longer writes fails too: from
the stable table it is a contract broken, which a renaming can do without a word. For both to be read, a name is given here in full, or
by the beginning a family shares, in the words "begins `ex-…-`".

UX-4's walk reads the same names from here, and keeps what only a browser shows: the names made as the grid runs, from a state or from
a Sheet's data, and that nothing else is worn under the root.

## Added by ADR-0980 *(2026-12-26)*

What the grid shows of a copy that takes time, and of one refused
([ADR-0980](./0980-a-large-copy-is-made-a-part-at-a-time-and-the-grid-says-how-far-it-has-come.md) section 1). All of it is **internal**; a Consumer styles it by the tokens.

- **Classes.** `ex-copying`, the root's while the copy the notice shows is under way; `ex-copy-bar`, the track across the top edge, and
  `ex-copy-bar-done`, the part of it that is done; `ex-copy-notice`, the line under the header, and every class
  that begins `ex-copy-notice-`: its box, its words, its button and what became of the copy.
- **Visual Tokens.** `--ex-copy-notice-background` and `--ex-copy-notice-color`, the line's ground and letters, the header's unless set. The
  bar and the pointer are the paste's (`--ex-pasting-bar`, `--ex-pasting-bar-height`, `--ex-pasting-cursor`), and a refusal is written in
  `--ex-state-error-color`.
- **`--ex-pasting-bar` unset is `--ex-focus-outline` now**, which every Wrapper maps, and only then `Highlight`, lightened in a dark scheme. It was
  `Highlight` alone, which Chrome paints 1.7:1 on a Wrapper's dark ground: the pictures of a copy there showed no bar.
- **No Geometry Token.** Where the line stands is written inline, under the header as it is.

## Added by ADR-1030 *(2026-12-30)*

A header's label stands in a box of its own, so that it is never painted over the ▾
([ADR-1030](./1030-a-column-may-leave-its-own-menu-out-and-a-headers-label-never-lies-over-its-box.md) section 2). It adds one class, **internal**,
and no token.

- `ex-header-label`: the box, in every column's header but the Mark Column's, whose checkbox stands on its label's own line. The standard
  display's sort mark is drawn in it, where it was drawn in the header cell before.

## A ground states the colour on it *(2026-12-26, [ADR-1010](./1010-a-rule-that-gives-a-ground-states-the-colour-on-it-and-text-reads-at-four-and-a-half-to-one.md))*

A rule that gives a ground, or takes one away, says the colour of the text on it in the same rule, so a page that colours its own
`button`, `label` or `td` never puts its letters on the family's ground. The `--ex-state-error-color` and `--ex-state-stale-color` fallbacks
have a value for each scheme since that ADR, and menus and panels, whose ground is `--ex-header-background`, are written in
`--ex-header-color`.
