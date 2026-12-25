# Chrome, Edge, desktop Safari and desktop Firefox are supported; the mobile target includes Android Chrome and iOS Safari

**Chrome and Edge are both hard requirements** — not "any Chromium build will probably work", but
**both are targets and both are verified**.

**Desktop Safari is supported from version 26** *(decided with the user, 2026-12-25; until then it was out
of scope)*. What that promises, and what holds it, is in "Desktop Safari" below. **Desktop Firefox is supported from
version 153** *(decided with the user, 2026-12-25)*: "Desktop Firefox" below.

*(Scope expanded with the user, 2026-10-19, responsive/touch Q2;
[ADR-0045](./0045-exgrid-is-a-desktop-grid.md). Android Chrome and Safari on iPhone and iPad
join the initial mobile design and verification scope. Safari was previously excluded, and the
reasoning below was written under that exclusion. It is historical evidence, not a current
compatibility assessment of Safari. Mobile support is not yet implemented or verified by this
decision. Q18 later chose Safari on the latest updated releases of the two most recent iOS and
iPadOS major versions, and latest stable Android Chrome. Exact versions are recorded for each
release's verification. Real Android, iPhone and iPad runs cover native panning, software keyboard,
Japanese IME, clipboard, rotation and pinch, across Server/WebAssembly and Built-in/MudBlazor
Chrome. Emulation does not discharge real-device verification. Detailed test allocation and
clipboard implementation remain to be settled;
desktop Safari and Firefox have not been added to the target. Both were, on 2026-12-25.)*

The first Consumer is an **authenticated, LAN, all-day internal tool**, so the browser is
controlled. This is not a site handed to the public.

## Desktop Safari

*(2026-12-25, decided with the user.)* The user opened the Docs Site in Safari on a Mac, and the Blazor grid was
"An unhandled error has occurred". The bridge read the browser's `Temporal`, which Safari has from 27.3 only (#777).
Safari had been out of scope since this ADR was written, for an internal tool whose browser is controlled. The family
is open source now, its site is what a stranger meets first, and on a Mac that is often Safari. So it joins the
target instead of being turned away.

**The floor is Safari 26**, the major version before the current one, as the iOS target takes two. It moves by a
note here, never to make a check pass.

Two things hold it, because neither finds what the other does:

- **Every pull request: nothing the oldest supported Safari lacks.** `npm run compat` (`tools/compat/`) reads every
  script and stylesheet the packages ship with the type checker, and looks up what they ask of the browser in MDN's
  compatibility data. What Safari 26 does not have, or has in part, fails CI's `script-core` job, unless an allowance
  beside it says why a browser without it is still right. Run on the source as it stood before #777, it names
  `Temporal` and the line. It cannot see a difference in how a feature behaves, nor an option passed by name.
- **Every week: layer 3 in WebKit** (`.github/workflows/engines.yml`; daily until later on 2026-12-25, when the user
  asked for the four browsers once a week), the behaviour specs on the React host and the
  Blazor specs on the WebAssembly host, each test once. It gates nothing, as the Hunt does: what it finds is a defect
  to fix. A test that drives the browser through Chromium's DevTools protocol, or judges a thing Safari has not got,
  is skipped there and says why. Chrome stays the browser a pull request is judged in, and Edge's run is as it was
  (ADR-0920 section 7).

**What this does not prove.** Playwright's WebKit is Safari's engine on Linux, one recent version of it, not Safari
on a Mac. The Mac's own scrollbars, fonts, clipboard permission and Japanese IME are seen only there, by hand.

**What Safari does otherwise, by decision:**

- A copy draws no Copied Range, because Safari has no `clipboardchange` (ADR-0170, which decided this for every such
  browser).
- Before 27.3, a React page that filters a date column gives the core a `Temporal` of its own (ADR-0350 section 16).
  Blazor's packages carry theirs.
- A web font that arrives late is measured again, as elsewhere, but one that fails to load is not reported
  (ADR-0630's note of this date).

What the first runs found, each fixed on this date: the Keyboard Field stood a Viewport's height from its cell and
the page scrolled to it (ADR-0080), a frozen list of a million rows was read ten times slower (ADR-0350 section 16),
the Enter that ends an IME composition was taken for the user's own (ADR-0080), late fonts went unheard (ADR-0630),
`####`, a long edit's caret and a Formula's coloured References were drawn wrong (ADR-0016, ADR-0057), a page down in
the grid took the page back to its top (ADR-0204), a coloured shade was laid over the lines and Fills of a frozen
column (ADR-0206), and a digit typed at Format Cells went into the cell behind it (ADR-0080).

What the first whole run in CI found, before 0.7.0: a drag begun on a chart and carried off it selected the page's text.
WebKit begins a selection on an element that takes none, `user-select: none`, and with Shift held it extends the page's
own from where it stands. The chart refuses the first and lets go of the second (`packages/chart/src/dom/page-text.ts`).
A grid refuses the press itself, and had neither.

## Desktop Firefox

*(2026-12-25, decided with the user.)* The user asked for Chrome, Edge, Safari and Firefox to be tested once a week.
The first whole run of layer 3 in Firefox found four defects, one of which Chrome had as well. With those fixed, layer 3
passes there, save the tests that need Chromium's DevTools or a thing Firefox has not got, which skip and say why. So it
joins the target.

**The floor is Firefox 153**, the Extended Support Release of this date, which an organisation keeps its machines on
for a year. It moves by a note here, as Safari's does. The same two things hold it: `npm run compat` refuses what
Firefox 153 lacks beside what Safari 26 does, and the weekly run takes layer 3 in Firefox. Chrome's and Edge's whole
run of the week is `ci.yml`'s, so all four are run whole every week.

**What this does not prove.** Playwright's Firefox is Mozilla's source with Playwright's own protocol in it, on Linux,
and headless but for the tests a scroll bar has to take room in. Its clipboard, its fonts and its input methods on
Windows and on a Mac are not run.

**What Firefox does otherwise, by decision:**

- A copy draws no Copied Range, because Firefox has no `clipboardchange` (ADR-0170).
- Its scroll bars take the token's colour and keep the browser's own shape and width (ADR-0029).
- A timeline opens at its first date, as in Safari (ADR-0883).

What the first runs found, each fixed on this date: a million-row Sheet did not scroll
(ADR-0053), Ctrl+C and Ctrl+V reached no grid that only shows data (ADR-0005), every series of a chart was black under
forced colours (ADR-0582), and a zoom moved the rows in view of a very long grid (ADR-0053), which Chrome did too.

## What this unblocks

Three things were held open pending the browser decision.

### 1. Popovers being clipped

The filter panel and column menu ([ADR-0009](./0009-filter-panel-contract.md) /
[ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md)) float above the grid, but the grid
root is an `overflow: auto` scroll container, so placing them inside **clips them at its edge**
(the filter on the rightmost column especially).

**Use the Popover API and CSS Anchor Positioning.** Clipping and stacking order are then the
browser's problem, there is no need to portal to `document.body`, and **coordinates and z-index do
not tangle across multiple instances**
([ADR-0018](./0018-multiple-instances-must-be-independent.md)). It also keeps popovers off the
JavaScript allowlist entirely ([ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)).

*(Replaced on 2026-09-24 by [ADR-0040](./0040-a-popover-stays-inside-its-grids-box.md). What was
built was never this: every popover stood under the instance root, and nothing recorded it. When a
grid in a dialog had its menu cut off, the answer above was measured and failed on two counts.
The top layer is entered only by `showPopover()` or a button click, and the grid's popovers open
from keys and a right-click, so script would be needed. And it buries every popup a design
system draws, so a select inside the grid's own panel could not be used. A popover now stays inside
its grid's box and scrolls rather than being cut. The "confine them inside the root" option below
was rejected for being cut off at the edge; ADR-0040 keeps it and bounds it, so nothing is.)*

Rejected:
- **Portal to `document.body`** — not clipped, but z-index and outside-click detection tangle
  across instances and the coordinates must be recomputed in absolute terms.
- **Confine them inside the root** — fully contained per instance, but the panel is cut off at the
  edge.

### 2. Writing two clipboard formats

[ADR-0005](./0005-copy-refuses-rather-than-truncates.md) puts the display format in `text/plain`
and the raw value in `text/html` simultaneously. Chrome supports a `ClipboardItem` with multiple
MIME types.

### 3. The copy cap's rationale changes (ADR-0005's revisit condition)

ADR-0005 **rejected "fetch asynchronously, then copy" but explicitly recorded that it was worth
revisiting "if the target is confirmed to be Chrome/Edge only"**. The condition is met.

Chrome accepts **a promise as a `ClipboardItem` value** (it can wait for it before writing) and is
**lenient about the user-activation context** (Safari permits it only under direct interaction and
cannot go asynchronous through a promise; *2026-12-25: it takes the promise, inside the interaction, and the copy
holds there as written*). So "ask for the selection, then write to the clipboard"
holds together.

**The cap remains, but its rationale changes.**

| | Rationale for the cap |
|---|---|
| Before | the data is not held **and** an asynchronous write cannot reach the clipboard |
| **After** | **it would be useless even if it worked** — a million rows × 50 columns of TSV is hundreds of megabytes, which the receiving application cannot handle |

**From "refuse because it cannot be done" to "refuse because it would be pointless."** The
decision to refuse (never truncate) is unchanged, but **the cap can be set considerably higher.**

## Two things to check, specific to Edge

An Edge deployed inside an organisation differs from Chrome in practice despite sharing Chromium.
**Both of these bear directly on features this design depends on**, so settle them before
implementation.

- **The minimum Edge version deployed.** Update policy can pin versions in an enterprise. **CSS
  Anchor Positioning is comparatively recent**, so if older versions are in the field the popover
  positioning does not hold and the fallback is portalling to `document.body` (the option rejected
  above).
- **Enterprise clipboard policy.** Edge has managed settings that can restrict clipboard access
  for data-loss prevention. Copy (ADR-0005) is central to this component, so **confirm no such
  restriction is in force**. If there is one, the design changes to make server-side export the
  primary path rather than copy.

Neither of these degrades quietly — **if they do not work, the feature does not work at all** — so
clear them early.

## Consequences

- **It is consistent with the Blazor WebAssembly premise.** The first Consumer is a standalone
  WASM client and already requires a modern browser.
- **Decide what happens on an unsupported browser.** Do not degrade silently; state that it is
  unsupported. This follows the component's standing principle — rather than be quietly wrong, say
  it cannot be done.
- **Verification runs on both Chrome and Edge.** Passing on one does not satisfy the requirement.
  *(2026-12-25: and on Safari's engine and Firefox every week, as above.)*
- **If this decision is reversed, all three items above swing back.** If the component is ever
  distributed as general-purpose open source, popovers and the clipboard are where the rework
  starts.
- **Browser-specific API use is confined to those two places.** Everything else is written against
  standard DOM and CSS, and the JavaScript allowlist
  ([ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)) keeps it that way.
