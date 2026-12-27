# ExGrid — guide for AI agents

An Excel-like grid component for Blazor. **The specification is settled; implementation
is underway** (pure-logic core, first component layer, and the demo host exist).

The products are **ExGrid** (display-oriented, the one that is specified), **ExSheet**
(edit-oriented, being specified: a general-purpose sheet drawn by ExGrid as that grid's Consumer,
[ADR-0046](docs/adr/0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md)) and **ExPivot** (Excel's PivotTable drawn by ExGrid the same way, with a
MudBlazor Wrapper; [ADR-0059](docs/adr/0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md) to ADR-0069, decided with the user,
which also put the family's immutable data, the **Snapshot**, into a package of its own, `ExGrid.Data`). `Ex` is a prefix that names the claim — Excel-like operability — in the
same position where `ag-grid` puts `ag` = "AGnostic". All live in one repository and ship as
separate packages ([ADR-0019](docs/adr/0019-one-repository-many-packages.md)).

This document holds only what you will get wrong without being told. It does not restate the
specification.

---

## Two rules that override convenience

### 1. Everything committed to this repository is written in English

Conversation with the user may be in any language. **Anything that lands in the repository —
documents, ADRs, code, comments, commit messages, test names, UI strings — is English.**

Domain terms stay as `CONTEXT.md` defines them (Focus, Extent, Overlay, Window, Consumer,
Chrome, Overwrite, Caret, …); do not translate those.

### 2. JavaScript is the Script Cores', and the grid still never measures

Every script the packages ship is a Script Core or a Framework Adapter's browser half, TypeScript in `packages/`
([ADR-0350](docs/adr/0350-exgrids-core-moves-to-typescript-and-react-and-blazor-both-take-it.md),
[ADR-0370](docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)). ADR-0021's allowlist,
which governed JavaScript beside a Blazor core, was **superseded on 2026-10-30**, when the last such core was removed.
What it protected holds for every Script Core (ADR-0350 section 6), and is what review checks:

- **The grid never measures on the path to a paint, and never a cell.** No layout is read on the path to a paint (P4), save the reading of a font, once per document, below. The grid is **told** when something the
  browser already knows has changed or settled — the Scrollbar Gutter and the Layout Ceiling by a `ResizeObserver`, the
  Device Pixel by `matchMedia`, the pointer only when it moves onto another row and when it rests — never reads it
  synchronously itself.
- **Nothing per cell is bound to a listener**, and nothing per cell crosses to .NET.
- **Every listener belongs to one instance** ([ADR-0018](docs/adr/0018-multiple-instances-must-be-independent.md)):
  attached to its root, its Input Root or an element inside them. One on the document or the window acts only on
  events its own root contains, or answers only its own open popup or owed part and is attached only while it is open
  or owed (ADR-0350 section 6's note of 2026-11-01).
- **A font is measured once per document, never a cell.** A grid given a `font` has the browser measure that
  font's glyphs once per Font Key and document, before the paint that needs it, and again only when the
  browser reports a face of it loaded ([ADR-0630](docs/adr/0630-the-browser-measures-each-font-once-per-document-so-a-grid-takes-any-size-and-family.md)).
- **What deliberately stays out** — a cell's text measured for overflow, a popover placed by measuring its anchor — is
  ADR-0021's list, read with ADR-0630's change.

The four touch additions are approved for implementation: the scoped pointer bridge and initial
capability hint ([ADR-0260](docs/adr/0260-touch-input-reports-browser-facts-and-keeps-command-meaning-in-csharp.md)),
provisional keyboard preparation during an edit gesture
([ADR-0261](docs/adr/0261-touch-editing-prepares-the-keyboard-during-user-activation.md)),
visual viewport reports while external surfaces are open
([ADR-0262](docs/adr/0262-external-frames-follow-visual-viewport-notifications.md)), and registered-target
lookup during active ExPivot touch drag
([ADR-0263](docs/adr/0263-pivot-touch-drag-resolves-only-registered-live-targets.md)).
Read the relevant boundary before implementing one; none permits grid-cell measurement,
replay-time target discovery or product command decisions in the browser that the core did not make.

**A use that would break one of these rules needs a new ADR**, with the measurement that justifies it.

---

## Read these first

| | Contents |
|---|---|
| `CONTEXT.md` | **Glossary.** No implementation detail. `_Avoid_` lists words you must not use |
| `docs/adr/` | **Decisions and their reasons.** The implementation follows these |
| `docs/definition-of-done.md` | **The exit criteria.** What "finished" means, as pass/fail criteria tied to ADRs, plus what is still open |
| `spikes/render-bench/README.md` | Render-cost measurement harness (disposable) |

**Rules:**

- **The ADRs and `docs/definition-of-done.md` are authoritative.** Where code, a comment, a plan
  or a conversation disagrees with them, they win, and the disagreement is a defect in the other
  thing. **A major architectural decision is made by writing an ADR**, not by writing code that
  implies one.
- **Read the relevant ADR before changing behaviour.** The reason is written down. Changing
  something without knowing the reason usually walks back into an option that was already
  rejected.
- **If a decision changes, rewrite the ADR.** Do not let the implementation drift away from it
  silently. ADR-0001 / 0003 / 0005 / 0008 were each rewritten mid-design, and the predictions
  that turned out wrong are recorded as wrong.
- **A new term goes into `CONTEXT.md`.** The glossary leads the implementation, it does not
  trail it.

## Toolchain

**`dotnet` is not on `PATH`. It is managed by nix.**

```sh
nix develop -c bash -c 'cd dotnet && dotnet build ...'
nix develop -c bash -c 'cd dotnet && dotnet test ...'
nix develop .#browser -c npx playwright test   # layer 3, from tests/browser
```

- **The repository is laid out by platform** ([ADR-0370](docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)
  section 9). The root is the npm workspace (one `package-lock.json`); `packages/` holds the TypeScript
  packages, `dotnet/` every C# project and the files that configure them, `tests/` what judges both
  platforms (`tests/cases`, `tests/browser`, `tests/GlyphWidths`), `samples/` the React hosts and
  `tools/` the workspace's tooling. **Every dotnet command runs in `dotnet/`**, where the SDK finds
  `global.json` and the tool manifest: a command run from the root takes whichever SDK is installed

- **Shipped packages target `net10.0` and `net11.0`** (one target per runtime they are tested on;
  [ADR-0022](docs/adr/0022-packages-target-net10-and-run-on-everything-newer.md)'s note of 2026-12-11). The **SDK**
  is .NET 11's, which builds both (`global.json`); SDK 10 and the 10.0 runtime sit beside it for the `net10.0`
  tests and for the samples, tools and layer 3's hosts, which stay `net10.0`. The code is C# 14 under `net10.0`
  and the same source builds under `net11.0`; do not raise `LangVersion`. A test project targets both and each
  assembly runs on its own runtime: `dotnet test` runs both, `-f net10.0` one
- **`dotnet test` runs the tests on Microsoft.Testing.Platform** (`test.runner` in `global.json`,
  [ADR-0041](docs/adr/0041-ci-runs-every-layer-and-layer-three-gates-on-linux.md)'s note of 2026-12-26). A solution is
  named with `--solution`. Every assembly writes its report into the one folder `dotnet/TestResults/`, where a report
  replaces the last one of its name and nothing says so: a switch that writes one (`--report-xunit-trx`, `--coverage`)
  goes with `--results-directory-layout per-module`. A `--timeout` bounds the whole run, and after a `--` each assembly
- **In `dotnet/src`, the runtime never converts a `double` or a `float` to `decimal`, and never parses a date.**
  .NET 11 answers both differently from .NET 10, with no switch back, so the packages read them themselves:
  `DecimalReading.Of` and `DateReading` ([ADR-0560](docs/adr/0560-what-the-packages-compute-does-not-move-with-the-net-they-run-on.md)).
  The build refuses the runtime's members there (RS0030, `dotnet/src/BannedSymbols.txt`). Nothing refuses them in a
  test or a sample, where a cast is the same trap: CI's `tests` job runs every test assembly on .NET 11 as well
- **Building ExGrid builds TypeScript.** `dotnet/src/ExGrid` bundles the Script Core's module for
  `ExGrid.Components.ExGrid` from `packages/` as it builds (ADR-0350 section 7, ADR-0123's note of 2026-10-26),
  so the default shell carries Node, and the first build runs `npm ci` at the repository's root. The bundle
  is not committed
- **Node is 26.15.1, one release past the security release of 2026-12-07** (26 is LTS from 2026-10-28 to 2029-04-30). `.node-version`
  names it for CI's `setup-node`, and the flake takes it from an input of its own (`nixpkgs-node`; the SDKs are `nixpkgs-dotnet`'s). Move
  both together, and the `engines` ranges with them, each line to its own security release, when the next one lands: the Upstream
  Watch says so once a week (`node tools/scripts/node-security.mjs`). Its npm runs a
  dependency's install script only when `allowScripts` in the root `package.json` names the exact version
  (esbuild's two, today): a bumped esbuild warns until `npm install-scripts approve esbuild` is run again
- **A pin, a declared range and what comes next are three things** ([ADR-0530](docs/adr/0530-a-bot-moves-the-pins-a-weekly-watch-tries-what-is-not-pinned-and-a-range-moves-only-by-decision.md)).
  A pin is the exact version the repository builds and tests with, and Dependabot moves it
  (`.github/dependabot.yml`). A declared range is what a shipped package asks of its Consumer's
  application: ADR-0022's floor, the Wrappers' MudBlazor range, the npm packages' peer ranges. **Never
  move a range to make a build, an install or a bot's pull request pass**: it moves by a decision, with
  its ADR note and Change Note, and `check.sh` and `tools/npm-package/check.mjs` refuse it otherwise.
  The Upstream Watch (`.github/workflows/upstream.yml`) tries each range's floor and newest and each
  upstream's next major once a week and gates nothing: its red is news about an upstream, not a red of
  CI. One trial runs locally with `node tools/scripts/upstream.mjs apply next:mantine`, then `judge`;
  restore `package.json`, the lock and the samples' manifests afterwards and run `npm ci`.
  **A Starter's npm templates name the workspace's versions exactly and the bot does not read them**: a
  bot's pull request, or a change of your own, that moves React, Mantine, MUI, Emotion, TypeScript, Vite or
  Temporal's polyfill in the root manifest or the React docs host is finished with
  `node tools/starters/sync-versions.mjs`, or the Starter's test fails
- **Flakes only see git-tracked files.** A new file must be `git add`-ed before the build can
  see it (committing is not required)
- **Do not commit or push unless asked**
- **A verification record is not committed here.** `verification/` keeps the two indexes the release check reads and each
  stable version's `results.md`; a run's folder, with its logs, readings and pictures, is filed whole in the private
  repository `exgrid/ex-grid-verification`. A path that names one, `verification/2026-09-27-windows-excel/…`, is the
  same path there, and up to 0.7.0 at the tag here: `git show v0.7.0:verification/<path>` (ADR-0205)
- **A shipped script or stylesheet is edited in `dotnet/src/<Package>/Assets/`, never in `wwwroot`.**
  `wwwroot` holds its minified build (ADR-0123): after an edit run
  `nix develop .#browser -c bash -c 'npm ci && npm run minify -w tools/assets'` and commit what
  it writes. A minified file older than its source fails `ShippedAssetTests`
- **The Script Core is the npm workspace's `packages/`** (ADR-0350), run from the repository's root:
  `nix develop .#browser -c bash -c 'npm ci && npm run typecheck && npm run lint && npm run compat && npm run build && npm test'`.
  `compat` refuses what Safari 26, the oldest supported (ADR-0017), does not have, in a script or a stylesheet that ships.
  How its TypeScript is written, and what the lint refuses, is `packages/CONVENTIONS.md`. A package's public surface is its `etc/<name>.api.md`, which API Extractor holds the build to, as
  RS0016 holds a NuGet package to `PublicAPI.Unshipped.txt`: `npm run api` writes it, and you read
  the diff. Layer 1's cases are JSON under `tests/cases/`, run by Vitest there and by xUnit against
  the C# core; a case of behaviour the C# core has goes in green there first, and a case of behaviour
  new to the Script Core goes in on the Script Core alone (`packages/README.md`, ADR-0350 section 5's
  note of 2026-10-27)
- **Only `dotnet/src/` packs, and only a tag writes a version.** The projects say `0.0.0-dev`; pushing
  a `v*` tag runs `release.yml` (or the user runs "Tag a version", `tag.yml`, from GitHub's form, a phone's
  too, which checks the commit, makes the tag and starts `release.yml` on it; ADR-0670), which publishes a prerelease, and refuses a version without a
  suffix unless its Release Notes name a sign-off, made against a release candidate, that the
  workflow can check (ADR-0042, ADR-0205). It refuses that version, and a release candidate
  (`-rc.N`), while a question to Excel is open (save one the user decided to release unasked, in
  `verification/released-unasked.json`) or a row checked by hand does not hold on its record
  (ADR-0208). Every public member of a shipped project needs an XML doc comment — a missing one
  fails the build
- **Every public member of a shipped project is declared in its `PublicAPI.Unshipped.txt`**
  (ADR-0201): one added and not declared fails the build (RS0016), and so does one declared and gone
  (RS0017), a Razor component's `@code` members included. Let the analyzer write the line, never type
  it: `nix develop -c bash -c 'cd dotnet && dotnet format analyzers src/<Package>/<Package>.csproj --diagnostics RS0016
  --severity info --include-generated'`, then read the diff — a line you did not mean is a member made
  public by mistake. A member that leaves the surface is a Change Note (ADR-0190)

## The spine of the design — how to decide when unsure

The principles that run through all the ADRs. **A new decision that follows these will not
collide with the existing ones.**

1. **Rather than be quietly wrong, say it cannot be done.** This component displays money and
   risk numbers. Refuse, or show it unreadably, before producing something that looks
   plausible but is not. (Copy is never truncated / paste never spills outside the selection /
   selection is dropped when the order changes / a number that does not fit becomes `####`)
2. **Immutable base plus a thin diff.** Layer on top; never rewrite in place. (Overlay,
   selection painting, Row Identity)
3. **The grid neither holds nor executes.** Not the data, not sorting, not filtering, not
   grouping — all Consumer-side. The grid notifies.
4. **Chrome renders and calls back; the core decides meaning.** Swapping Chrome must not change
   behaviour.
5. **Selection is cheap, so it is not capped. Caps belong on what cannot be executed.**
6. **An outcome never depends on timing.** Users drive the grid with Playwright and similar
   tools as well as by hand, at machine speed and over a circuit's round trip. When a race is
   found, take the fix that makes the result deterministic — a gesture carries what it was
   taken against, and is refused if that no longer holds — not one that narrows the window, or
   a wait, retry or longer timeout. This holds for the product and for its tests alike.

## Traps that are hard to spot

Things actually hit during this design, and things the measurements exposed. **All of them are
the kind that still look correct on screen**, so review will not catch them.

### Blazor / Razor

- **Write `ShouldRender()` by hand.** Blazor's automatic parameter change detection only reports
  "unchanged" for value/immutable types. A mutable reference type such as `Row` is treated as
  "may have changed" **even when the reference is identical**, so memoisation does not happen
  (measured; ADR-0003).
- **Cache delegates passed as parameters in a field.** A method group creates a new instance on
  every render and slips past the `ShouldRender()` comparison every time.
- **`StateHasChanged()` can complete the render synchronously.** A field set just before it may
  already have been cleared by `OnAfterRender` when you read it back — this produced a real
  `NullReferenceException`. Copy to a local first.
- **A text field whose value changes while it is typed in is bound with `@bind` (or
  `@bind:get`/`@bind:set` on `oninput`), never `value="@x"` beside a plain `@oninput`** (a value
  fixed for the field's lifetime, such as a Chrome editor's `InitialText`, is safe). Only a binding
  tells Blazor that the field's own value outranks a render's. Written by hand, every render writes
  the server's copy back, and on a circuit that copy is a round trip behind the typing:
  `…123456789` became `…1289` in the Cell Editor, and the page looked fine (SRV-7; measured again
  2026-09-27).
- **Four name collisions exist.** A Razor page class with the same name as the root namespace
  shadows the namespace (`Bench.razor` in namespace `Bench` → CS0426). An enum named
  `RenderMode` collides with `Microsoft.AspNetCore.Components.Web.RenderMode`, which
  `_Imports.razor` pulls in. And inside any namespace nested under `ExGrid` — the DemoHost,
  the Wrapper itself — a bare `@using MudBlazor` resolves to `ExGrid.MudBlazor`, so `Color`
  and `Typo` vanish: write `@using global::MudBlazor`. Last, Razor writes `global::` on the
  outermost type argument of a component parameter only. An `EventCallback<IReadOnlyList<ExSheet.X>>`
  is emitted with a bare `ExSheet.X` inside, and on a Consumer's page that imports
  `ExSheet.Components`, `ExSheet` is the component class: CS0426, and no handler binds. Give such
  a parameter a non-generic argument type of its own (`LinkedColumnColours`, ADR-0057).
- **MudBlazor 9 ignores `DialogOptions.DefaultFocus` on a dialog shown through `IDialogService`.**
  The dialog's focus trap reads the `MudDialog` component's own `DefaultFocus`, or the provider's
  default, and otherwise takes `Element`. With `Element`, its first render puts the keyboard on an
  empty element of its own. Set `DefaultFocus` on the `MudDialog` itself. Format Cells set it only
  in the options, so a key typed as the dialog appeared landed on that element and was lost. Every
  test still passed, until CI's Edge on the Server host typed an End at the wrong moment (PR #70).

### Specific to this component

- **No colour is a C# parameter, and no pixel is only a stylesheet value.** Appearance travels
  as Visual Tokens the stylesheet reads; geometry is emitted inline on the instance root from the
  resolved Grid Metrics (ADR-0027/0028). A stylesheet literal paired with a C# constant by a
  "must move together" comment is the defect that split replaces — do not add another pairing.
- **Row height must go through a C# parameter.** Changing it in CSS alone makes the
  virtualisation arithmetic, the selection overlay and the editor position **drift slightly
  out of alignment** (ADR-0013 / 0016).
- **The capture-phase key listener attaches to the instance root, not `document`.** On
  `document`, every grid on the page reacts to every keystroke. The bubble phase is too late —
  the editor has already handled the key (ADR-0010 / 0018).
- **CSS classes take an `ex-` prefix; JS is a module returning per-instance handles.**
  `spikes/render-bench` uses `.r` `.c` `.sel` and `window.bench` as a **bad example** on
  purpose (it is disposable). Do not carry that into product code (ADR-0018).
- **A scrollbar takes a strip out of the Viewport.** The grid draws its own (12px by default,
  on every platform since 2026-09-29, ADR-0029); a native one is about 15px on Windows and Linux
  and 0 on macOS. Every geometry bug this causes is invisible where the strip happens to be 0. The gutter is
  reported by the browser and subtracted in `ViewportBox` (ADR-0013 / 0021) — never assumed,
  never measured once at attach (`overflow: auto` shows no bar until the content overflows,
  so attach is the moment the answer is 0).

### Environment

- **`pkill -f "Bench.Host"` kills the calling shell**, because the pattern matches the shell's
  own command line. Stop the spike host with `fuser -k 5199/tcp`.
- **`pgrep -f <pattern>` in a wait loop matches the loop itself.** `until ! pgrep -f "playwright
  test …"; do sleep 5; done` never ends: the loop's own `bash -c` line contains the pattern. Two
  loops like that also keep each other alive. Six such loops were left behind by finished agents on
  2026-09-27. Wait on the PID you started (`wait $pid`, or `while kill -0 $pid`), or write the
  pattern so it cannot match itself (`[p]laywright`).
- **Headless Chrome on macOS keeps overlay scrollbars on the horizontal axis** whatever the CSS
  asks for, so a scrollbar test written there passes without testing anything. Layer 3 runs
  headed for that reason (ADR-0026).

## What counts as verified

**A green build is not a result.** `dotnet build` and `dotnet run` prove that the code compiles and
starts; they say nothing about whether it does what an ADR decided.

```sh
nix develop -c bash -c 'cd dotnet && dotnet test --solution ExGrid.slnx'   # layers 1 and 2, the .NET suites
nix develop .#browser -c bash -c 'npm ci && npm test'           # layers 1 and 2, the Script Core's
```

- **A UI-facing change is not verified until a real browser has exercised it.** Layers 1 and 2
  cannot see a sticky header slipping, a scrollbar eating the last column, or a key the browser
  took first — which is exactly why layer 3 exists, and why the worst bugs in this project were
  invisible to suites that were passing at the time. Use `tests/browser`, and read the
  layer 3 rules below before trusting a pass.
- **The browser that exercises a change is a targeted run locally, and CI's full run.**
  - **Locally, run the targeted run**: the spec files and `--grep` the change bears on, on one
    host with `--project=chrome`. When CI fails, fix that test and rerun it alone, and a failure
    seen only in CI may be traced in a local run of that test.
  - **A test the change adds or rewrites runs locally before the push that opens or updates the
    pull request** — that test alone, picked with `--grep` (or `file:line`), never the whole file,
    on one host it runs on, `--project=chrome`, `--repeat-each=3`. Its first run is never CI's.
    The rest of its file, the other host and Edge are CI's: `browser-repeat` runs every spec file the pull
    request changes three times, on each host its tests' tags name, in both browsers, until it has passed that
    as it stands, and the full run takes the rest, in Chrome.
    *(Decided with the user, 2026-10-06: the first CI run of #64 failed seventeen specs that had
    never run anywhere, on causes one local run shows at once — a page that threw on render, a
    click on a cell that does not take presses. Narrowed with the user, 2026-10-17: running whole
    files on both hosts took an hour a host for a change to 27 tests, nearly all of it repeating
    tests nobody had touched, which CI repeats anyway.)*
  - **Give a worktree's hosts ports no other checkout uses** — for example
    `EXGRID_BASE_URL=http://localhost:5398` for the Server host and `…:5399` for WebAssembly in one
    worktree, another pair in the next; `hosting.mjs` derives the rest — because a runner reuses a
    host already on its port, and would test the other checkout's code and pass. Run headless on a
    Mac (`EXGRID_HEADLESS=1`).
  - **The full run, every host, is CI's**: in Chrome for a pull request, the queue and `main`, and in Edge
    too in the daily hunt, the weekly run and a release (ADR-0920 section 7). A test runs on the hosts its title's
    tag names: `@behaviour` on the React host, `@blazor` on both Blazor hosts (ADR-0370 section 11,
    `tests/browser/README.md`), and a new test names one. CI runs it on Linux, four tests at once on
    each runner ([ADR-0920](docs/adr/0920-layer-three-runs-in-lanes-and-a-tree-judged-green-is-not-judged-again.md)),
    in about seven minutes once it has its runners. One host on a Mac takes about twenty-five, and the worktree
    cannot be rebuilt meanwhile, because a rebuild under a running DemoHost breaks it.
  - **CI is also the judge of a failure seen only locally.** A Mac has failures of its own, so a
    local failure in a spec the change does not touch is left to CI, not settled by a full run
    of the base.
  - **CI runs a pull request only while it merges cleanly with its base**, so resolve conflicts
    before waiting on it. **A ready pull request goes in through GitHub's merge queue**
    ([ADR-0690](docs/adr/0690-ready-pull-requests-merge-together-on-a-train-that-ci-judges-once.md)'s
    rewrite of 2026-12-18): **Merge when ready** queues it, the queue judges it with what was queued
    beside it, and one taken out of the queue by a conflict merges `main` in, goes green and is queued
    again. The queue waits for the whole run, and judges nothing where the tree it built is one a run has
    already judged green, which is what a stack based on `main` as it stands meets (ADR-0920). A release
    cut is still queued alone. A session queues a pull request, only on the user's word, with the form of
    `.github/workflows/queue.yml` (REST's `actions/workflows/queue.yml/dispatches`), and a whole stack with
    `PUT pulls/<its top>/merge-async`, `merge_action` `merge_queue`; a pull request green on its head may
    also be merged directly, squashed, through the bypass the ruleset gives a Repository admin for pull
    requests, which is for one ready alone, with nothing standing on it.
  - **A stack is judged once, at its top**, on its branches and in the queue (ADR-0920 section 8). A pull request
    that another stands on judges nothing: its required check is skipped, which GitHub counts as passed, and its
    run's summary says which run to read. Push all of the stack's branches in one `git push --atomic`, because one
    pushed alone is judged by itself, and open the new pull requests right after it, from the bottom up. Then read
    the top's run: a red there is the stack's, and the fix goes into the pull request it belongs to.
  - **A background agent's brief carries the same scope.** An agent that writes or rewrites a spec
    runs it as above before it reports, under the one-at-a-time rule of "Working in parallel"; when
    agents work at once, the orchestrator runs their specs in turn before the push.
  - **A full local run earns its time only where CI cannot look**: a macOS-only path, or a trace CI
    did not keep.
- **An unexpected console message or runtime exception is a failure**, not noise to scroll past.
  This component displays money; something the browser is complaining about may be something the
  reader is already seeing wrong.
- **The virtualisation and performance invariants hold, or the change is wrong.** The DOM does not
  grow with the row count, rows still skip their render, and nothing per-cell reaches JavaScript
  (P1-P9 in ADR-0027; the Definition of Done states them as criteria you can run).

## A pull request shows what it changes

**A feature or a fix is checked by looking at it, and its pull request carries what was looked at**
(decided with the user, 2026-11-12: a feature added or a defect fixed is checked with a picture or a
GIF, and the pull request shows it). A passing suite says a criterion holds. A picture is how the
author first, and the reviewer after, see that the screen is right.

- **A change that adds or alters something a user sees** (a header, a menu, a dialog, a mark, a
  Selection as painted, a figure in a cell, a message, an Example on the Docs Site) gives its
  description a `Screens` section: a screenshot of each new or changed screen, a GIF where the
  change is a gesture or a flow, each with one line on what to look at. A fix shows before and
  after.
- **Looking at the picture is the check.** Open every frame before it is attached and read it
  against what the change claims. A picture that shows something else (a clipped menu, the wrong
  mark, a figure the caption does not name) is a finding to fix, not a picture to retake until it
  looks right.
- **No picture, no pull request.** A change a user can see that was not looked at this way is not
  opened as a pull request and is not reported as done. If it cannot be captured, say what
  prevented it and stop there.
- **Take them in a real browser, from a host of this repository**: the Docs Site's Example for the
  change, or a DemoHost page, with the data those hosts already carry and never a Consumer's. Add
  the other Chrome (Built-in beside MudBlazor, Mantine or MUI), the other colour scheme or a touch
  width where the change looks different there. A difference too small to see at full size, such
  as a device pixel, is cropped and magnified without smoothing, and its caption gives the figure
  measured in the capture.
- **A change with nothing to see** (a refactor, a test, a CI script, a document) says so in one
  line under `Screens`, naming why.
- **The pictures are not part of the change, and `main` never holds them.** They live on the branch
  `claude/pr-media`, which is never merged: a folder per pull request, named after its branch,
  pushed before the pull request opens. Pushing pictures there is part of opening the pull request
  and needs no asking; no workflow runs on it. The description links each picture by its commit,
  `https://github.com/<owner>/<repo>/blob/<sha>/<folder>/<file>?raw=true`, so a later push cannot
  change what a merged pull request shows. Nothing on that branch is rewritten or removed once a
  description shows it: a push refused because another pull request's pictures arrived first is
  rebased onto them and pushed again, never forced. Keep the folder's and the file's names short,
  because an image link over 150 characters was seen to arrive as a plain link.
  *(Decided with the user, 2026-11-12: the place qube keeps its pictures, chosen over committing
  them on the pull request's own branch and removing them in the next commit, as #566 and #567
  did.)*
- **A background agent's brief carries this too**, and its report lists the pictures it took and
  what each shows.

## Tests

**Three layers, and all three gate in CI (`.github/workflows/ci.yml`, ADR-0041): layers 1 and
2 on every push and pull request, layer 3 on Linux with the installed Chrome, headed
under xvfb, and with Edge every day and before a release. Performance never gates, and neither does coverage, which is measured on `main` and reported.**

| Layer | Where | Tool | Covers |
|---|---|---|---|
| 1. Pure logic | `dotnet/tests/ExGrid.Tests` | xUnit | Selection rectangle arithmetic, Focus/Extent, Enter/Tab cycling, paste shape rules, copy refusal rules, overflow decisions, Auto width, row sequence version |
| 2. Component | `dotnet/tests/ExGrid.Components` | bUnit (no browser) | Which rows get rendered, and **whether row memoisation actually skips** (count renders) |
| 3. Browser | `tests/browser` | Playwright | The Scrollbar Gutter, capture-phase keys, the clipboard, popovers under both Chromes, Row Stripes as painted, multiple-instance independence, large data |

**Rules:**

- **Layers 1 and 2 cannot cover layer 3.** Locally: `npm ci` at the root, then `npx playwright test` in
  `tests/browser`, or `nix develop .#browser -c npx playwright test` there. It needs Chrome and
  Edge installed and starts the DemoHost itself, and it runs **deliberately on Windows or
  Linux**, where the platform's own scrollbars occupy layout and the assertions are not
  tautologies. CI runs it on Linux on every push, against both hosts; **Windows (VZ-14) and a real IME (ED-30)
  are CI's Windows runner's**, in the long run's `windows-desktop` and `windows-ime` jobs, with keys and presses
  sent through the OS (`os-input.mjs`, ADR-0450), and no row is left checked by hand.
  `tests/browser/README.md` says what it asserts and what it deliberately does not.
  What to run locally, and what to leave to CI, is in "What counts as verified".

- **A layer-3 spec file boots the app once, and its tests share the document** (ADR-0056).
  Each `page.goto` mounts a new page, but anything a test changes outside its own grids — a
  global, a listener on `window` or `document`, the head, `body`, `<html>`, `#app` (which is
  the grid's parent on WebAssembly) — goes through `alterPage`, which undoes it. A plain
  `page.evaluate` that leaves the markup, a stylesheet's rules, a global or a stubbed native
  changed fails the test by name, because it would have reached every later test of the
  file; a listener, a timer or an observer it leaves is not seen, so that is on you. A test
  about loading itself asks for `freshDocument`.

- **A layer-3 test drives at machine speed and reads only once the grid has settled** (ADR-0220,
  2026-10-16). It never waits between inputs to make itself pass: that hides the race a user or a
  script meets. A failure is either a product race, fixed in the product, or a reading taken too
  early, fixed where the test reads. A red that passes on a re-run is a defect: while one is open,
  only pull requests that fix such failures merge.

- **A layer-3 test waits for what it reads, never for a fixed time** (ADR-0056, 2026-10-02).
  On the Server host, a reading that must see all the host will say awaits `circuitQuiet()`.
  Two pictures to compare are taken with `stillPictures`. A colour is judged with `paints`,
  where the boundary lies on a device pixel. A new or changed test runs with `--repeat-each`
  before it goes in. `tests/browser/README.md` says how.

- **The packages are checked as a Consumer takes them.** `dotnet/tests/ExGrid.PackageSmoke/check.sh`
  packs `ExGrid` and `ExGrid.MudBlazor`, reads back each `.nuspec`, and publishes a `net10.0`
  application that restores them from the packed files alone. CI runs it as its `package` job.
  The DemoHost's project references skip exactly what it checks (ADR-0042).

- **A layer-3 test earns its run** (ADR-0370 section 11, decided with the user 2026-10-25). It judges
  what only a browser shows and what a user or a Consumer would meet, and names the criterion or defect
  it holds. Do not add one that repeats a judgement layer 1 or 2 makes, or that another layer-3 test
  makes on the same path; remove such a test when you find one, naming the test that still checks its
  criterion. Porting a test to another host moves it, never copies it.

- **Put the ADR number in the test name.** A failure then says which decision was violated.
  ```csharp
  [Fact]  // ADR-0011: selection is dropped when the sort order changes
  public void Selection_is_dropped_when_sort_changes() { … }
  ```
- **The ADRs already contain the cases in prose.** The Enter/Tab cycling diagram, the paste
  shape table, the overflow rules — they transcribe almost directly.
- **`GridSource.From` is the reference implementation of filter and sort semantics**, and its
  behaviour is the specification (ADR-0001). Pin null ordering, case sensitivity and culture
  exhaustively.
- **Never gate on performance.** It swings with the environment — the same measurement gave a
  maximum of 11.7 ms headless and 19.7 ms on real hardware. Accumulate the result JSON from
  `spikes/render-bench` and watch the trend instead.

## Measure before claiming anything about performance

**Two predictions were wrong during this design.** Both are recorded as wrong in the ADRs.

- "Making cells components is slow" → held only under half the conditions, and inverted under
  the other half (ADR-0003)
- "Painting selection with per-cell classes is heavy while dragging" → the median was light;
  what mattered was **how many rows change membership at once** (ADR-0008)

`spikes/render-bench` still works. **Add a mode and measure rather than asserting from
reasoning.**

## The Docs Site moves with the change

The Docs Site (`dotnet/samples/ExGrid.Docs`, published to GitHub Pages,
[ADR-0110](docs/adr/0110-the-docs-site-is-a-webassembly-app-on-github-pages-and-its-examples-show-the-code-they-run.md))
is where a Consumer meets each feature. **A change a Consumer can see is not finished until the
site says it, in the same branch** — a feature added and a page that never mentions it is the
site quietly wrong about the product, the spine's first rule turned on ourselves.

- **A feature added** — a parameter, an event, a key, a gesture, a seam, a figure on screen —
  gets its place on the product's page: the prose that says what it does and why, and an Example
  that runs it, with a Built-in / MudBlazor switch where a Wrapper exists (ADR-0110). The API
  table is generated; the prose and the Example are not.
- **A behaviour changed or fixed** that a page describes, or that an Example shows, corrects that
  page and that Example. Read the pages that touch the area before calling the work done; a fix
  is often a sentence on a page that is now false.
- **Something visible that arrives without being asked for** — a strip, a default, a key the grid
  now takes — is said on the page of the feature it belongs to, because the reader will see it on
  every Example.
- **Every product it reaches.** A change in ExGrid that ExSheet or ExPivot shows is said on their
  pages too.
- **The Showcases and the README's animations** are re-recorded (`tools/readme-media/`) when a change
  alters what they show; an animation is never edited.
- **Verified as the code is**: the site builds in `dotnet/ExGrid.slnx`, so an Example that no longer
  compiles fails the build. Run the site and use the new Example once before calling it done —
  `nix develop -c bash -c 'cd dotnet && dotnet run --project samples/ExGrid.Docs'` — and say in the report that it was
  run.
- **A change with nothing for the site** — an internal refactor, a test, a CI script — says so in
  one line of the report or the PR, naming why. Silence is not the same as "nothing to document".
- **A change a Consumer can see also adds a Change Note**, `docs/releases/unreleased/<slug>.md`, in
  the same branch: its product, whether it adds, fixes, changes behaviour or breaks, and one or two
  sentences (ADR-0190). A breaking or behaviour change says what a Consumer changes or will see. The
  cut before a tag gathers the notes into the version's Release Notes; nobody edits a shared file.
- **A ticket opened, or moved to another status, keeps its `Roadmap:` line true** (ADR-0191). The
  Docs Site's build refuses an open ticket without one.
- **A background agent's brief carries this too**, and its report lists the pages it changed and the
  Change Notes it wrote.

## Working in parallel

Independent tasks may run as background agents, each in its own worktree
(`.claude/worktrees/`, git-ignored; the flake rule above still applies inside it). The
rules that make this safe:

- **Decisions are serial. Only implementation is parallel.** A background agent never changes
  an ADR, `CONTEXT.md` or `docs/definition-of-done.md`. When its task turns out to need one,
  it stops, returns the proposal and the reason as its report, and leaves its worktree
  building. The orchestrator collects the proposals from every running agent and puts them
  **together** in front of the user, who decides; the orchestrator writes the ADR and sends
  the decision back. Merging is detecting the collision and presenting it, not resolving it.
  Two proposals that touch the same concept are the case to watch — one implementation may
  have to be redone, and that is the user's call.
- **Split by files and by decisions.** Parallelise when the file sets are disjoint and no
  task is expected to need an ADR; then the merge is textual and the orchestrator can do it.
  If a task cannot be described without a decision, make the decision first, here, and fan
  out afterwards — the ADR is the contract that makes parallel work possible.
- **Only one agent at a time runs layer 3.** The DemoHost sits on a fixed port and an
  already-running host is reused, so a second runner would be testing the *other*
  worktree's code and passing. Tests run at once only in lanes, on Linux, where
  `tests/browser/lanes.sh` gives each worker a display, a host and a demo API of its own (ADR-0920): the
  OS clipboard is one per display, and on the Server host the latency proxy and the host log belong to
  the whole process (ADR-0056).
- **Numbers come from a reserved block.** An ADR, an ExSheet ticket, a Windows run and a Sheet
  Document version each take a number that another branch may be taking at the same time, and git
  will not notice. Take them only from your branch's block, and reserve it first, in a file of its
  own in `docs/agents/numbering/`: a row in a table every branch writes to is a conflict for every
  other branch each time one merges (`docs/agents/numbering.md`, ADR-0920).
- **Remove a worktree when its agent is done.** `git worktree list` shows the leftovers; a
  stale one starts the next agent from an old tip.

## Do not

- **Do not add MudBlazor, Fluxor or similar dependencies to the core.** Integrations live in
  separate packages (`ExGrid.MudBlazor`, `ExGrid.Fluxor`). Sharing a repository is not the same
  as mixing dependencies — **enforce it structurally through project reference direction**.
  Browser-specific API use is likewise confined to the Script Cores and their adapters' browser
  halves in `packages/`, under rule 2 above (ADR-0017 / 0018 / 0350).
- **Do not turn `CONTEXT.md` into a specification or a scratchpad.** It is a glossary and
  nothing else.
- **Do not quietly rewrite an ADR.** When a decision changes, leave what changed and why in the
  text (ADR-0005's "the rationale was replaced once" is the model).
- **Do not make an error or a missing value go away with one you made up.** `?? 0`, `|| ''`, a `!`
  that silences the compiler, a `catch` that returns a default, a handler that does nothing: each turns
  a defect into a plausible figure, which is the spine's first rule broken in one line. Throw, or make
  the absence part of the contract where the signature shows it. In TypeScript `npm run lint` refuses
  these forms, and an exception is one line with its reason after ` -- ` (`packages/CONVENTIONS.md`); in
  C# nothing refuses them yet, so review does.
- **Do not weaken a requirement to make an implementation easier.** If a criterion cannot be met,
  leave it failing and say so. A criterion quietly relaxed to fit the code is how a specification
  stops meaning anything — and changing what is required is an ADR change, made deliberately and
  in writing.
- **Do not stop at an intermediate task while unblocked work remains.** Finishing a step is not
  finishing the task. If something is genuinely blocked, name what blocks it and carry on with
  everything that is not.

## Agent skills

Project skills from [mattpocock/skills](https://github.com/mattpocock/skills) live in
`.claude/skills/`: `/grill-with-docs` (with `grilling` and `domain-modeling`), `tdd` (with
`codebase-design`), `/to-spec`, `/implement`, `/research`, and `/setup-matt-pocock-skills`. They are ordinary
files; where one disagrees with this document, this document wins.

### Implement

`/implement` works a spec or ticket under `docs/specs/` through `tdd`. Its generic steps map
onto this repo as follows:

- **"Typechecking"** is `nix develop -c bash -c 'cd dotnet && dotnet build ExGrid.slnx'`; **a single test file** is
  `nix develop -c bash -c 'cd dotnet && dotnet test <project> --filter <class>'`; **the full suite** is the one in
  "What counts as verified", plus the targeted layer-3 run when the change faces the UI, with the
  full layer-3 run left to CI. A green build is still not a result.
- **Invoking `/implement` is the request to commit** its work to the current branch. It is not a
  request to push.
- **"Done" includes the Docs Site** ("The Docs Site moves with the change"): the pages and
  Examples are written and run before the review step, and `/code-review`'s Standards axis checks
  the diff against that section like any other rule here — a Consumer-visible change with no
  `dotnet/samples/ExGrid.Docs` hunk and no stated reason is a finding.
- **"Done" includes the pictures** ("A pull request shows what it changes"): a change a user can
  see is captured and looked at before the work is reported, and the pictures go into the pull
  request when one is opened.
- **A ticket that turns out to need a decision stops there.** Record the ADR first (or, as a
  background agent, return the proposal), as in "Working in parallel".

### Issue tracker

Specs and tickets are markdown files under `docs/specs/<feature-slug>/`. See
`docs/agents/issue-tracker.md`.

### Domain docs

Single-context: `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
