# ExGrid family — Accessibility Conformance Report

**WCAG 2.2 edition, in the format of VPAT® 2.5Rev (WCAG, February 2025)**

*VPAT is a registered service mark of the Information Technology Industry Council (ITI). This report follows
its format; ITI has not reviewed it.*

## Name of product and version

ExGrid, ExSheet, ExPivot and ExChart, the components of `exgrid/ex-grid`, as they stand on `main` after
`0.4.0` with the changes of [ADR-0580](adr/0580-the-cell-editors-field-is-named-by-its-cell-and-described-by-its-mode.md),
[ADR-0581](adr/0581-a-columns-menu-moves-and-sizes-it-without-a-drag.md),
[ADR-0582](adr/0582-forced-colours-reach-every-stylesheet-the-family-ships.md) and
[ADR-0583](adr/0583-the-conformance-reports-open-gaps-are-closed-where-a-stylesheet-or-a-key-closes-them.md), which ship
in the next version.
Each is delivered twice: as npm packages (`@ex-grid/*`, for React, with the Built-in, Mantine and MUI Chromes) and
as NuGet packages (for Blazor, with the Built-in and MudBlazor Chromes). Both deliver the same TypeScript Script
Cores, which make every decision this report is about.

## Report date

2026-12-14, revised 2026-12-15 (ADR-0583) and 2026-12-26 (ADR-1010). A later change that alters what a row says changes the row in the same pull request.

## Product description

Components a developer puts on their own web page: a virtualised, Excel-like grid (ExGrid), a sheet drawn by it
(ExSheet), a pivot table drawn by it (ExPivot), and charts (ExChart). They are not a page, an application or
a site. What the page around them does — its title, its language, its headings, its other controls — is the
developer's, and the criteria that judge only the page are marked "Not Applicable" below with that reason.

## Contact

The project's issue tracker on GitHub, `exgrid/ex-grid`: **Report a problem**. Security reports go by
`SECURITY.md`.

## Evaluation methods used

**This is a self-assessment by the project, not a third party's audit.** It was written from the project's own
decisions (`docs/adr/`), its exit criteria (`docs/definition-of-done.md`) and the tests that hold them, and
checked by hand in Chromium on 2026-12-14 where a row says so.

- **The accessibility surface is checked against Chromium's accessibility tree and the WAI-ARIA Authoring
  Practices' grid pattern**, read over the DevTools protocol in the browser tests (layer 3, Playwright, Chrome
  and Edge on Linux, and Windows for keys sent through the operating system), and as markup in the component
  tests (layer 2). The criteria are A11Y-1 to A11Y-27, KB-1 to KB-50, UX-1 to UX-22 and CH-8 / CH-9 of the
  Definition of Done.
- **No screen reader is run to verify a release.** That was decided with the project's owner on 2026-10-13
  ([ADR-0033](adr/0033-the-accessibility-surface-is-owned-by-the-root-not-by-cells.md), Definition of Done
  §21.11). Earlier runs by hand under NVDA 2026.2 and Narrator on Windows (2026-10-12) are recorded there and
  are not repeated for each version. **What a given screen reader says is therefore not evaluated by this
  report**; that the tree holds the roles, names, states and relationships a reader reads is.
- **Forced colours** were judged by Chromium's emulation (`forced-colors: active`, light and dark) and by
  looking at the screen, not on Windows contrast themes themselves.
- **Contrast** of the tokens the components define was measured against the surfaces they are drawn on
  (ADR-0029, ADR-0030, UX-9). A developer's own tokens, palette or theme are theirs.
- **Browsers**: the Chromium browsers the packages support (Chrome and Edge,
  [ADR-0017](adr/0017-target-chromium-browsers-only.md)). Safari on a Mac has been supported since 2026-12-25 and
  was not evaluated, VoiceOver included. Firefox was not evaluated.
- **What is not evaluated**: the Mantine and MUI components themselves under forced colours, which are their
  design systems' (what the Wrappers mark by a ground is restated, ADR-0583); touch input with assistive
  technology; any developer's page.

## Applicable standards and guidelines

| Standard / guideline | Included in report |
|---|---|
| Web Content Accessibility Guidelines 2.0 | Level A (Yes), Level AA (Yes), Level AAA (No) |
| Web Content Accessibility Guidelines 2.1 | Level A (Yes), Level AA (Yes), Level AAA (No) |
| Web Content Accessibility Guidelines 2.2 | Level A (Yes), Level AA (Yes), Level AAA (No) |

EN 301 549 (clause 9, web) and Section 508 incorporate these criteria for web content; this report states the
WCAG criteria only, and their editions are not reported separately.

## Terms

- **Supports**: the functionality of the product has at least one method that meets the criterion without
  known defects, or meets it with equivalent facilitation.
- **Partially Supports**: some functionality of the product does not meet the criterion.
- **Does Not Support**: the majority of product functionality does not meet the criterion.
- **Not Applicable**: the criterion is not relevant to the product.
- **Not Evaluated**: the product has not been evaluated against the criterion.

## WCAG 2.2 Report

### Table 1: Success Criteria, Level A

| Criteria | Conformance level | Remarks and explanations |
|---|---|---|
| 1.1.1 Non-text Content | Partially Supports | A chart has an accessible summary naming its axes with their ranges and each visible series with its maximum, and **View as table** shows its data as a table (CH-8, CH-9, [ADR-0275](adr/0275-a-chart-is-read-aloud-as-a-summary-and-as-a-table.md)); its values are read one by one with the arrow keys, each spoken as a slider's value (CH-59, [ADR-0930](adr/0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md)). Icons in menus stand beside their words. A `####` cell's accessible name is its real value (A11Y-7). A 3D surface chart's summary names its axes and ranges; its shape is not described beyond that. |
| 1.2.1 – 1.2.3 Audio and video | Not Applicable | The components hold no audio or video. |
| 1.3.1 Info and Relationships | Supports | The grid is `role="grid"` with `row`, `columnheader` and `gridcell` (A11Y-1), carried by an element of its own that owns the header and the rows and nothing else, so the scroller, the Keyboard Field, the Cell Editor, the live region and a Sheet's Name Box and Formula Bar stand beside it in the tree, not in it; the grid's outer element has no role (A11Y-27, [ADR-0610](adr/0610-the-grid-is-an-element-of-its-own-that-owns-the-rows-and-the-root-is-its-frame.md)); `aria-rowcount`, `aria-colcount` and absolute `aria-rowindex` / `aria-colindex` hold however far it is scrolled (A11Y-3); Header Groups are rows of their own; sort state is `aria-sort`. Menus are `menu` / `menuitem`, popovers `dialog`s with names (A11Y-19), and form fields have labels. The selection is announced as a range in the live region rather than as `aria-selected` on each cell, because a cell is not rendered outside the Window (A11Y-9, ADR-0033). |
| 1.3.2 Meaningful Sequence | Supports | The DOM order of rows and cells is the visual order; Pinned Columns come first in both. |
| 1.3.3 Sensory Characteristics | Supports | No instruction depends on shape, place or sound. |
| 1.4.1 Use of Color | Partially Supports | A Reject and a refusal are words, not only red (A11Y-15, A11Y-16); a hidden chart series is struck through, not only greyed; the selection is an outline as well as a fill. A chart's series are told apart by colour and by the legend's names; points of series drawn without markers are told apart by colour only, and View as table is the alternative. |
| 2.1.1 Keyboard | Supports | Every grid gesture has keys (the Keyboard reference): moving and selecting, editing, menus, the Context Menu, Find and Replace, the fill handle's Ctrl+D / Ctrl+R. A column's width and order, until now pointer only, are in its menu: Move left, Move right and Column width… (KB-50, ADR-0581). A chart's values are read with the arrow keys, Home, End, Page Up and Page Down, and Enter clicks one (CH-59, ADR-0930), or selects it where points can be selected, Ctrl+Enter one more (CH-61, ADR-0935); + and - zoom it and Shift with an arrow moves it along (CH-68, ADR-0933); its menu takes the arrows, Home and End (ADR-0582). ExPivot's field drags have the field list's commands. |
| 2.1.2 No Keyboard Trap | Supports | Tab and Shift+Tab move inside a selection, as in Excel; Escape closes what is open and, with nothing open, lets the next Tab leave the grid. That method is stated in the Keyboard reference and on the selection page, as the criterion allows. A Tab typed before the grid could tell whether something was open stays, and the grid says so in its live region (ADR-0230). |
| 2.1.4 Character Key Shortcuts | Supports | A single character types into an editable cell, as Excel does; the components define no single-character shortcut that acts on anything else, and a menu's letters act only while that menu holds the keyboard. |
| 2.2.1 Timing Adjustable | Not Applicable | The components set no time limit. |
| 2.2.2 Pause, Stop, Hide | Supports | Nothing moves, blinks or scrolls by itself; a live data source's rows change only as the developer pushes them, and the grid does not animate them. A chart's marks move to new values only where the developer asks for it, for five seconds at most, and never for a user whose system asks for less motion. |
| 2.3.1 Three Flashes or Below Threshold | Supports | Nothing flashes. |
| 2.4.1 Bypass Blocks | Not Applicable | The developer's page. The grid is one tab stop, so a page's keyboard user passes it with one Tab. |
| 2.4.2 Page Titled | Not Applicable | The developer's page. |
| 2.4.3 Focus Order | Supports | The grid is one tab stop; a popover takes the keyboard when it opens and gives it back to the grid when it closes, however it closes (KB-29 to KB-32, ADR-0039). |
| 2.4.4 Link Purpose (In Context) | Not Applicable | The components draw no links of their own; a Template cell's links are the developer's. |
| 2.5.1 Pointer Gestures | Supports | No function needs a path or several pointers: what two fingers do to a chart, a wheel, keys and the range typed do too (CH-68); a drag is a single pointer, and its function has another way (2.5.7). |
| 2.5.2 Pointer Cancellation | Partially Supports | Commands run on the click, not the press. A press on a cell selects it on the down event, as Excel does, which changes the selection and nothing else, and is undone by the next press; a drag ends on the up event and is abandoned by Escape. |
| 2.5.3 Label in Name | Supports | Every control's accessible name is, or starts with, its visible words. |
| 2.5.4 Motion Actuation | Not Applicable | Nothing is operated by moving the device. |
| 3.1.1 Language of Page | Not Applicable | The developer's page. |
| 3.2.1 On Focus | Supports | Focus alone changes no context: opening a popover takes the keyboard into it, which is what the user asked for. |
| 3.2.2 On Input | Supports | A value typed commits only on Enter, Tab, an arrow in Enter mode or a click elsewhere, as in Excel. |
| 3.2.6 Consistent Help | Not Applicable | The developer's page. |
| 3.3.1 Error Identification | Supports | A Reject is a message beside the cell, announced once, with `aria-invalid` and `aria-describedby` on the editor (A11Y-15); a paste or copy the grid refuses is said in words naming the next step (A11Y-16); a column width out of bounds is refused where it was typed, with the bounds (A11Y-24). |
| 3.3.2 Labels or Instructions | Supports | The Cell Editor is named by its cell and described by its mode (A11Y-22); the Name Box, the Formula Bar, the filter's and Find's fields and the Column width field are labelled. |
| 3.3.7 Redundant Entry | Not Applicable | The components ask for nothing twice. |
| 4.1.1 Parsing | Supports | Obsolete in WCAG 2.2, where it is always satisfied; kept for 2.0 and 2.1. Ids are prefixed per instance (A11Y-5). |
| 4.1.2 Name, Role, Value | Supports | Roles, names and states as in 1.3.1; the grid is named by `aria-label` on the element that carries `role="grid"` (ADR-0610), and on a grid that edits by the same on its Keyboard Field, the developer's `ariaLabel` (`AriaLabel` in Blazor) or the Chrome's word for `grid` (A11Y-26, ADR-0620); the Focus cell is named by `aria-activedescendant` on the element that holds the keyboard, the Keyboard Field on a grid that edits and the element with `role="grid"`, which is then the tab stop, on a display-only one, which Chromium's tree resolves (A11Y-5, A11Y-21); the Cell Editor is a `textbox` with its name and mode (A11Y-22); a busy commit is `aria-busy`. |

### Table 2: Success Criteria, Level AA

| Criteria | Conformance level | Remarks and explanations |
|---|---|---|
| 1.2.4 – 1.2.5 Captions (Live), Audio Description | Not Applicable | No audio or video. |
| 1.3.4 Orientation | Supports | Nothing is locked to an orientation; the grid fills the box it is given. |
| 1.3.5 Identify Input Purpose | Not Applicable | The components collect no information about the user. |
| 1.4.3 Contrast (Minimum) | Supports | Text is held to 4.5:1, large text to 3:1, in the light and the dark scheme, under the Built-in Chrome and the three Wrappers, whose tones, errors and quiet text are their palette's colours darkened or lightened until they read so ([ADR-1010](adr/1010-a-rule-that-gives-a-ground-states-the-colour-on-it-and-text-reads-at-four-and-a-half-to-one.md)). Layer 3 measures every text its tests bring up, also beside three stylesheets an application may carry. Until 2026-12-26 this row said Supports too, and was wrong: losses and gains under the MudBlazor and Mantine Wrappers read 1.9:1 to 3.7:1. A developer's own tokens and theme are theirs. Disabled controls are exempt and are dimmed. |
| 1.4.4 Resize Text | Supports | The browser's zoom scales the grid with the page: its geometry is CSS pixels, and a number that no longer fits its column becomes `####`, never a cut figure. A developer who resizes text by the font size alone must give the grid the matching row height (ADR-0013). |
| 1.4.5 Images of Text | Supports | Text is text; a chart's labels are SVG text. |
| 1.4.10 Reflow | Supports | A data grid and a chart need two dimensions to be understood, which the criterion exempts; the toolbars, menus and dialogs around them wrap. |
| 1.4.11 Non-text Contrast | Supports | The Focus outline and the selection outline are held to 3:1 against the surface in each scheme (UX-9, ADR-0030); icons and marks that carry a meaning are measured with the text ([ADR-1010](adr/1010-a-rule-that-gives-a-ground-states-the-colour-on-it-and-text-reads-at-four-and-a-half-to-one.md)); under forced colours every mark drawn only by a shadow or a ground is restated in system colours (UX-22, ADR-0582). Chart series colours against each other are the palette's, with View as table as the alternative. |
| 1.4.12 Text Spacing | Partially Supports | Text in menus, dialogs and messages takes the user's spacing. A cell's height is the grid's row height, a parameter, so a line height raised by a user stylesheet beyond the row height is clipped in the cell; the cell's accessible name still holds its whole value. |
| 1.4.13 Content on Hover or Focus | Supports | A cell's message stands while its cell holds it and does not move with the pointer; a size tip shows only during a drag. The whole text of a cell or a header that is cut stands under it while the pointer rests there, and Escape dismisses it wherever the keyboard is (ADR-0859); the pointer cannot move onto it, because the cells it covers must stay reachable, and the text is the cell's name for assistive technology. A chart's tooltip follows the pointer over the plot and goes when it leaves, or stands while the keyboard is on the plots (ADR-0930), and Escape dismisses it wherever the keyboard is, until the pointer or a key reads another point (ADR-0583). |
| 2.4.5 Multiple Ways | Not Applicable | The developer's site. |
| 2.4.6 Headings and Labels | Supports | Column headers name their columns; popovers and fields are labelled (3.3.2). |
| 2.4.7 Focus Visible | Supports | The Focus cell's outline, the focused menu item, button and field are visible in each Chrome and under forced colours (UX-22). |
| 2.4.11 Focus Not Obscured (Minimum) | Supports | A move brings its cell clear of the sticky header and the Pinned Columns, and the page follows what a move reveals (KB-45, KB-45c, ADR-0204). A popover covers cells, not the item that holds the keyboard inside it. |
| 2.5.7 Dragging Movements | Supports | A column's width and order are in its menu (Move left, Move right, Column width…, ADR-0581); a range is selected by Shift+click; a fill is Ctrl+D / Ctrl+R; a chart's range can be typed under Chart Filters ([ADR-0273](adr/0273-the-user-narrows-the-range-by-dragging-across-the-plot.md)), and stretched and moved with keys (CH-68, [ADR-0933](adr/0933-a-chart-is-zoomed-about-the-pointer-and-moved-along-its-axis.md)), its Navigator's frame has a slider at either end (CH-73, [ADR-0934](adr/0934-a-navigator-under-the-plots-shows-the-whole-and-the-window-on-it.md)), and its points selected one by one with Ctrl or with Select points in place of a box (CH-61, [ADR-0935](adr/0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md)); ExPivot's fields have the field list's commands. |
| 2.5.8 Target Size (Minimum) | Partially Supports | Cells, menu items and buttons are at least 24 by 24 CSS pixels at the default metrics. A standard header's ▾ takes a press 24 px wide, its band reaching into the header cell's padding (ADR-0583). The resize grip is 5 px wide; Column width… in the same column's menu sets a width with full-size targets, the criterion's Equivalent exception (ADR-0581). Not met: a compact header's ▾ (ADR-0500) is 16 px wide, with the label beside it, and for a pointer alone it is the way to the menu. |
| 3.1.2 Language of Parts | Supports | The components' words are the developer's Chrome's (built-in English, or the developer's own by id) and follow the page's language. |
| 3.2.3 Consistent Navigation | Not Applicable | The developer's site. |
| 3.2.4 Consistent Identification | Supports | A command has one id and one wording throughout a page, whichever menu shows it. |
| 3.3.3 Error Suggestion | Supports | A refusal says the next step ("Press Escape to cancel", "Enter a whole number from 40 to 4096."); a Reject's message is the developer's. |
| 3.3.4 Error Prevention (Legal, Financial, Data) | Partially Supports | Nothing is written by the grid: every edit, paste and fill is an intent the developer applies, so whether it can be reviewed and undone is the developer's application's. The grid hands Ctrl+Z and Ctrl+Y to it, and refuses a paste or copy it cannot carry out exactly rather than doing part of it. |
| 3.3.8 Accessible Authentication (Minimum) | Not Applicable | The components authenticate nobody. |
| 4.1.3 Status Messages | Supports | The root's polite live region says a settled selection, a Reject, a refusal, a paste under way and the editor's mode after F2, once each, without taking focus (A11Y-9, A11Y-15, A11Y-16, A11Y-23). |

## Known limitations

- **Screen readers are not run for a release** (see "Evaluation methods used"). A defect a reader shows and
  Chromium's tree does not will be found by a user, not by this report.
- **The selection is a sentence, not a state of each cell.** A reader hears the range when it settles, and the
  Focus cell's name as it moves; it does not hear "selected" on each cell, because cells outside the Window
  are not in the page (ADR-0033).
- **A compact header's ▾ is a small target** (2.5.8 above).
- **The Mantine and MUI components under forced colours** are their design systems' and are not evaluated.

## Legal disclaimer

This report describes the components as the project assessed them on its date, by the methods it states. It is
not a warranty and gives no assurance of conformance for a page or an application built with them, which
depends on that page.
