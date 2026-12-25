# The family's scripts write every style through the CSSOM, so a Content Security Policy refuses none

*Asked for by the user on 2026-12-14, in the project thread "Add security and stability pages" (item 4 of the
research of 2026-12-10, which the user started with "1,3,4ははじめていいよ"): confirm that the family runs under a
strict Content Security Policy, and show it with an Example. It did not. What this ADR changes was found by
measuring, not chosen between options put to the user; the user reads it in the pull request.*

This amends [ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md) and
[ADR-0028](./0028-geometry-is-resolved-once-density-is-only-a-preset.md) (geometry "emitted inline on the instance root" is
now written through the CSSOM, not as a `style` attribute), and [ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md) item 15 and
[ADR-0071](./0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md) (the generated stylesheet of a
per-cell appearance is a stylesheet the document adopts, not a `<style>` last in the root), and
[ADR-0057](./0057-references-are-outlined-in-colour-while-a-formula-is-edited.md)'s note of 2026-10-01 (the coloured text's highlights, the same).

## Context

A Content Security Policy is the header an application sends to tell the browser what the page may load and run.
A Consumer that shows money and risk numbers is the kind that sends a strict one: a security review flags
`'unsafe-inline'` and `'unsafe-eval'`, and Trusted Types became Baseline on 2026-02-24. Nothing in the repository
said whether the family runs under one; the research of 2026-12-10 found no ADR about it.

Measured on 2026-12-14 with Chromium 158 (the session's) on the React DemoHost built by `vite build` and served with
`default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri
'self'; require-trusted-types-for 'script'`:

- **The grid was unusable.** `/features` reported 112 violations of `style-src-attr`, `/wide` 236, `/appearance`
  335 and 8 of `style-src-elem`. The header cells stood stacked in one column, no row was drawn, and nothing on
  screen said why: the browser drops a refused inline style and logs it to the console. Every style the Script
  Core computed (the Grid Metrics on the root, the spacer, each cell's width, the Focus, the Selection, a popover's
  place) was written with `setAttribute('style', …)`, and the per-cell appearance and the coloured text's
  highlights were `<style>` elements in the root. A policy without `'unsafe-inline'` in `style-src` refuses both.
- **What a policy does not govern.** An element's `style` written through the CSSOM (`element.style.cssText = …`,
  `setProperty`) is not an inline style in the policy's sense, and neither is a rule of a constructed stylesheet a
  document adopts (`new CSSStyleSheet()`, `replaceSync`, `document.adoptedStyleSheets`). Measured the same day: of
  `setAttribute('style')`, `style.cssText`, `style.setProperty`, a `<style>` and an adopted sheet, only the first
  and the fourth were refused, and a refused `<style>` has no `sheet` at all.
- **The script is fine.** No package evaluates a string ([ADR-0420](./0420-a-chart-drawn-in-the-browser-takes-format-codes-and-the-consumers-own-script-in-place-of-a-dotnet-function.md)
  section 3) or writes an inline script, so `script-src 'self'` holds without `'unsafe-eval'`.
- **Trusted Types.** The grid's script writes no markup into the page. ExChart writes its SVG with `innerHTML`, and
  ExSheet's toolbar writes its icons with `insertAdjacentHTML`; both are refused under `require-trusted-types-for
  'script'`.

## Decision

### 1. Every style a Script Core computes is written through the CSSOM

An inline style is written with `element.style.cssText` (core's `writeStyle`, `packages/core/src/dom/own-styles.ts`;
the pivot's and the sheet's own helpers do the same), never with `setAttribute('style', …)`, and never as a
`style="…"` in markup. A write that changes nothing writes nothing, compared with what was last written, not with
the attribute, which reads back as the browser serialises it.

Rules the grid generates (a per-cell Font, Fill and border, ADR-0071; the coloured text's highlights, ADR-0057) go
into a constructed stylesheet the root's document, or its shadow root, adopts (`OwnStyleSheet`), never into a
`<style>`. It applies where the `<style>` did, after the document's own stylesheets as the `<style>` last in the root
was, follows the root into another shadow root or document as the grid paints (a second window, ADR-0090's note of
2026-12-08, is a document whose own window must construct the sheet), and goes with the grid when it is destroyed. It
is written whole when a rule is added, read as leniently as a `<style>`'s text: a rule the browser does not read is
passed over, never thrown (`insertRule` throws).

### 2. The policy the family is held to

The grid paints, takes a press and places its popovers with no violation under:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self';
object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

with what each host needs of its own and nothing of the family's:

- **React** adds `require-trusted-types-for 'script'`: the grid writes no markup (CSP-1).
- **Blazor** adds its import map's hash to `script-src` (the framework writes the map inline), and on WebAssembly
  `'wasm-unsafe-eval'` for the runtime, as Microsoft's guidance for Blazor says; the Server host's circuit socket is
  `'self'`. Not Trusted Types: Blazor's renderer writes a component's markup with `innerHTML` (measured the same day,
  `blazor.webassembly.js`) (CSP-2).

`img-src data:` is there because the hosts' pages name `data:,` as their icon; the grid asks for no image.

### 3. What it covers, and what does not meet it yet

- **Meets it:** ExGrid, and ExSheet and ExPivot as far as they are drawn by ExGrid's core (their grids, Formula Bar,
  tabs, field list), under the Built-in Chrome, on React and on both Blazor hosts. Measured on the React host's
  pages `/features`, `/wide`, `/cells`, `/appearance`, `/stripes`, `/sizing`, `/virtual`, `/header-display`,
  `/marks`, `/density`, `/sheets`, `/workbook`, `/pivot`, `/pivot-risk`, `/filter-panel`, `/popout` and
  `/lifecycle`: no violation; on the WebAssembly host's `/features`, `/pivot` and `/sheet` and the Server host's
  `/features`, `/pivot` and `/sheet`: no violation.
- **ExSheet's toolbar** writes its icons as markup: it holds under `style-src 'self'`, and is refused under Trusted
  Types.
- **ExChart and ExBoard** hold under `style-src 'self'`: the React host's `/chart` and `/board` show no violation
  under the policy without Trusted Types, and draw as they do without a policy (measured the same day). ExChart
  writes its SVG with `innerHTML`, so Trusted Types refuses it, on its own page and in a Board that holds a chart.
- **The Wrappers** need what their design system needs: MudBlazor writes inline styles and `<style>` elements;
  Mantine writes its CSS variables into a `<style>` (a nonce through `getStyleNonce`) with `innerHTML`; MUI's Emotion
  writes `<style>` elements (a nonce through Emotion's cache) and MUI's own guidance asks `style-src-attr
  'unsafe-inline'`. A nonce needs a server that makes one per response.
- **A Consumer's own markup** is the Consumer's: a Template Column, a Chrome or a page whose Razor or JSX writes a
  `style` attribute is Blazor's or React's to write. Blazor writes an attribute with `setAttribute`, so a Razor
  `style="…"` is refused (the DemoHost's `/cells` and `/appearance` pages do so on purpose and are not in the
  measurement); React writes `style={{…}}` through the CSSOM.

### 4. What reads back

The attribute is now the browser's serialisation of what was written: a final `;`, `0` as `0px`, a colour as
`rgb(…)`, and a length to six significant figures (22369362px reads `2.23694e+07px`). Layout is unchanged, since the
text is parsed as it was. The spacer's height, which the harness reads against the Layout Ceiling (ADR-0053), is
declared through a custom property, `--ex-spacer-height`, whose value the CSSOM keeps as written; a value with a
`var()` in it (the Viewport's `translateY(round(…))`) is kept as written too.

## Rejected

- **A nonce the Consumer passes.** The grid would set it on its `<style>`. It needs a server that makes a nonce per
  response, which a static host such as GitHub Pages cannot, and it leaves every `style` attribute refused.
- **Document `style-src-attr 'unsafe-inline'` as a requirement.** It is the smallest change, but it is what a
  security review flags, and the CSSOM path costs the grid nothing it did not already do.
- **Each cell's appearance as inline declarations, no stylesheet.** It needs no adopted sheet, but writes every
  declaration on every painted cell, where an interned class writes one class name (ADR-0071).
- **A hash for the `<style>`.** Its text changes as cells ask for rules.

## Consequences

- `packages/core/src/dom/own-styles.ts` holds `writeStyle` and `OwnStyleSheet`; the grid's parts and `formula-bar.ts`
  write through them; the pivot's `writeStyle` and the sheet's `setStyle` write through the CSSOM.
- Layer 3's `content-security-policy.spec.mjs` serves the hosts' pages with the policy and checks CSP-1 and CSP-2
  (the Definition of Done, section 36). The unit tests read a style through `styleOf` and the rules through the
  adopted sheets.
- A Change Note for ExGrid, ExSheet and ExPivot. The Docs Site's Security page says the policy, what meets it and
  what does not, and its Example runs a grid in a frame whose document carries the policy.
- Not measured: the cost of `style.cssText` against `setAttribute`, and of rewriting the appearance sheet whole
  against appending to a `<style>`'s text. The number of writes is unchanged and no per-cell write was added.
- Open, each its own work: ExChart's drawing as elements, ExSheet's toolbar icons as elements (then both meet
  Trusted Types).
