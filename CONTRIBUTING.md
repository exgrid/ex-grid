# Contributing to ExGrid

This is the working guide for the repository: how to build it, how it is laid out, the rules
that override convenience, and the test layers. What the packages do and how to use them is in
the [README](README.md).

The specification lives in [`docs/adr/`](docs/adr/), one decision record per decision with its
reasons, and the vocabulary in [`CONTEXT.md`](CONTEXT.md). Where code disagrees with an ADR, the
ADR wins. [`AGENTS.md`](AGENTS.md) holds the working rules in full; it is written for AI agents and
is useful reading for humans too.

## Building the repository

The toolchain is the **.NET 11 SDK** with the .NET 10 runtime beside it (the SDK pinned via [`dotnet/global.json`](dotnet/global.json))
and **Node** (the version [`.node-version`](.node-version) names), which builds the TypeScript every
product is written in. You can get both through Nix or install them yourself — both are supported.

The **shipped packages target `net10.0` and `net11.0`**, so consuming applications need .NET 10 or .NET 11, the two
CI runs the suites on, each on its own runtime ([ADR-0022](docs/adr/0022-packages-target-net10-and-run-on-everything-newer.md)'s
note of 2026-12-11, ADR-0560). The SDK builds both; the samples, the tools and layer 3's hosts stay `net10.0`.

### Option A — Nix (reproducible toolchain)

The flake provides the exact SDK version. With [direnv](https://direnv.net/) the dev
shell loads automatically when you `cd` into the repository:

```sh
direnv allow   # once, after cloning
dotnet --version
```

Without direnv, prefix commands instead:

```sh
nix develop -c bash -c 'cd dotnet && dotnet build'
nix develop -c bash -c 'cd dotnet && dotnet test'
```

Every dotnet command runs in `dotnet/`, where the SDK finds `global.json` and the tool manifest;
every npm command runs at the repository's root, the npm workspace.

A second shell provides Node and a Chromium, for the npm workspace and the browser test layer:

```sh
nix develop .#browser -c bash -c 'npm ci && npm run build && npm test'
```

To see the grid under React, start the React demo host, which prints its address:

```sh
nix develop .#browser -c bash -c 'npm ci && cd samples/ExGrid.DemoHost.React && npx vite'
```

To see it under Blazor, start the demo host and open <http://localhost:5299>:

```sh
nix develop -c bash -c 'cd dotnet && dotnet run --project samples/ExGrid.DemoHost'
```

Stop it with `kill $(lsof -ti tcp:5299)` — not `pkill -f`, which matches the calling
shell's own command line and kills it.

The same pages run under Blazor Server from the second host, on <http://localhost:5298>:

```sh
nix develop -c bash -c 'cd dotnet && dotnet run --project samples/ExGrid.DemoHost.Server'
```

The pages that read a database call the demo API server, which each page finds at its own
port plus 3000: <http://localhost:8299> beside the WebAssembly host, 8298 beside the Server
host ([ADR-0069](docs/adr/0069-the-demo-pages-call-a-demo-api-server-both-hosts-share.md)).
Its first start generates a million trades into a SQLite file outside the repository;
`EXGRID_DEMO_TRADES` asks for another count:

```sh
nix develop -c bash -c 'cd dotnet && dotnet run --project samples/ExGrid.DemoApi --urls http://localhost:8299'
```

> **Nix gotcha:** flakes only see git-tracked files. `git add` any new file before
> building (committing is not required), or the build will not see it.

### Option B — without Nix

Install the [.NET 11 SDK](https://dotnet.microsoft.com/download/dotnet/11.0), the [.NET 10 runtime](https://dotnet.microsoft.com/download/dotnet/10.0)
(the .NET 10 SDK carries it, and the ASP.NET Core one the Server host runs on) and Node (the version
`.node-version` names) yourself; `dotnet/global.json` accepts any 11.0.x SDK at feature band 100 or later.
Building ExGrid bundles the Script Core from `packages/`, so its first build runs `npm ci` at the repository's
root. Then the usual, in `dotnet/`:

```sh
cd dotnet
dotnet build
dotnet test
```

For the browser test layer and the render spike you additionally need a
**Chromium-based browser** (Chromium browsers are the only target — 
[ADR-0017](docs/adr/0017-target-chromium-browsers-only.md)).

The `.envrc` is harmless without Nix: it detects the missing `nix` command and leaves
your environment alone.

## Repository layout

| Path | Contents |
|---|---|
| [`CONTEXT.md`](CONTEXT.md) | Domain glossary. The vocabulary used everywhere; read it first |
| [`docs/adr/`](docs/adr/) | Architecture decision records — the specification and the reasons behind it |
| [`packages/`](packages/) | The npm workspace's packages: every product's Script Core, its engines, the React adapters and Wrappers, and the Blazor adapters' browser halves (private). See its README |
| [`dotnet/`](dotnet/) | Everything .NET, where every dotnet command runs: `ExGrid.slnx`, `global.json`, and the projects below ([ADR-0370](docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md) section 9) |
| [`dotnet/src/ExGrid/`](dotnet/src/ExGrid/) | The ExGrid package: Blazor's Framework Adapter over the grid's Script Core, which its build bundles from `packages/` |
| [`dotnet/src/ExGrid.MudBlazor/`](dotnet/src/ExGrid.MudBlazor/) | The ExGrid.MudBlazor package: the Wrapper for MudBlazor applications |
| [`dotnet/src/ExSheet.Engine/`](dotnet/src/ExSheet.Engine/), [`dotnet/src/ExSheet/`](dotnet/src/ExSheet/), [`dotnet/src/ExSheet.MudBlazor/`](dotnet/src/ExSheet.MudBlazor/) | ExSheet: its Formula engine, the Sheet ExGrid draws, and its MudBlazor Wrapper |
| [`dotnet/src/ExGrid.Data/`](dotnet/src/ExGrid.Data/), [`dotnet/src/ExGrid.Data.Arrow/`](dotnet/src/ExGrid.Data.Arrow/) | The Snapshot, its loaders and Change Batches; and its Apache Arrow reader and writer |
| [`dotnet/src/ExPivot.Engine/`](dotnet/src/ExPivot.Engine/), [`dotnet/src/ExPivot/`](dotnet/src/ExPivot/), [`dotnet/src/ExPivot.MudBlazor/`](dotnet/src/ExPivot.MudBlazor/), [`dotnet/src/ExPivot.Xlsx/`](dotnet/src/ExPivot.Xlsx/), [`dotnet/src/ExPivot.Chart/`](dotnet/src/ExPivot.Chart/) | ExPivot: the pivot engine and the Pivot Source, the component, its MudBlazor Wrapper, a report written to `.xlsx`, and a report's chart |
| [`dotnet/src/ExChart.Engine/`](dotnet/src/ExChart.Engine/), [`dotnet/src/ExChart/`](dotnet/src/ExChart/), [`dotnet/src/ExChart.MudBlazor/`](dotnet/src/ExChart.MudBlazor/) | ExChart: the chart engine, the component, and its MudBlazor Wrapper |
| [`dotnet/src/ExBoard/`](dotnet/src/ExBoard/) | ExBoard: a Board of grids, pivots, charts, sheets and figures, read from JSON |
| [`dotnet/src/ExGrid.Data.Xlsx/`](dotnet/src/ExGrid.Data.Xlsx/), [`dotnet/src/ExSheet.Xlsx/`](dotnet/src/ExSheet.Xlsx/) | `.xlsx`: a workbook's cells read and written as a stream, and a Workbook opened from and saved to a file |
| [`dotnet/starters/ExGrid.Templates/`](dotnet/starters/ExGrid.Templates/) | The Starter for Blazor: the template pack `dotnet new exgrid` installs, packed beside the packages and outside the solution ([ADR-0550](docs/adr/0550-a-starter-writes-a-first-application-and-ships-on-the-train.md)) |
| [`dotnet/tests/`](dotnet/tests/) | The .NET test layers — xUnit for each package's logic (`ExGrid.Tests`, `ExSheet.Engine.Tests`, `ExPivot.Engine.Tests`, `ExGrid.Data.Tests`, `ExGrid.Data.Arrow.Tests`, and `ExGrid.DemoApi.Tests` for the demo server), bUnit for the components (`ExGrid.Components`, `ExGrid.MudBlazor.Tests`, `ExSheet.Components`, `ExSheet.MudBlazor.Tests`, `ExPivot.Components`, `ExPivot.MudBlazor.Tests`), and `ExGrid.PackageSmoke`, the packages taken as a Consumer takes them |
| [`tests/`](tests/) | What judges both platforms: the shared cases (`cases/`), layer 3 in real browsers (`browser/`), and the glyph width records |
| [`starters/create/`](starters/create/) | The Starter for React, `@ex-grid/create`: what `npm create @ex-grid` runs, and the applications it writes. A workspace member outside `packages/` ([ADR-0550](docs/adr/0550-a-starter-writes-a-first-application-and-ships-on-the-train.md)) |
| [`samples/`](samples/) | The React DemoHost and the Docs Site's React Examples |
| [`.github/workflows/`](.github/workflows/) | CI (`ci.yml`), the publish of a tagged version (`release.yml`), the form that tags one (`tag.yml`, [ADR-0670](docs/adr/0670-a-version-is-tagged-from-a-form-that-checks-it-first-and-starts-its-release.md)) and the Docs Site's publish (`docs.yml`) |
| [`dotnet/samples/ExGrid.DemoPages/`](dotnet/samples/ExGrid.DemoPages/) | The demo pages both hosts serve, and the browser layer's fixture. Not shipped |
| [`dotnet/samples/ExGrid.DemoHost/`](dotnet/samples/ExGrid.DemoHost/) | The standalone WebAssembly host for those pages — the default. Not shipped |
| [`dotnet/samples/ExGrid.DemoHost.Server/`](dotnet/samples/ExGrid.DemoHost.Server/) | The Blazor Server host for the same pages (`InteractiveServer`, prerendered). Not shipped |
| [`dotnet/samples/ExGrid.DemoApi/`](dotnet/samples/ExGrid.DemoApi/) | The demo API server both hosts' pages call: SQLite, Arrow, a Pivot Source answered in SQL, and live changes over SignalR. A Consumer's server, not shipped |
| [`dotnet/samples/ExGrid.Docs/`](dotnet/samples/ExGrid.Docs/) | The Docs Site, published to GitHub Pages by `docs.yml` ([ADR-0110](docs/adr/0110-the-docs-site-is-a-webassembly-app-on-github-pages-and-its-examples-show-the-code-they-run.md)). A Consumer, not shipped, and not layer 3's fixture |
| [`dotnet/samples/ExGrid.Docs.Generator/`](dotnet/samples/ExGrid.Docs.Generator/) | The Docs Site's build step: highlights each Example's source and reads the API documentation |
| [`tools/readme-media/`](tools/readme-media/) | Takes the README's pictures and animations and the Docs Site's numbered figures from the running site (see its README) |
| [`spikes/render-bench/`](spikes/render-bench/) | Disposable render-cost measurement harness (see its README) |
| [`AGENTS.md`](AGENTS.md) | Working rules for AI agents; useful reading for humans too |

## Ground rules

The two rules that override convenience (details in [`AGENTS.md`](AGENTS.md)):

1. **Everything committed to this repository is written in English** — documents, code,
   comments, commit messages, test names, UI strings.
2. **JavaScript is the Script Cores', and the grid still never measures.** Every product is written
   once, in TypeScript under [`packages/`](packages/), and React and Blazor only mount it
   ([ADR-0370](docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)). What
   review checks is what [ADR-0350](docs/adr/0350-exgrids-core-moves-to-typescript-and-react-and-blazor-both-take-it.md)
   section 6 keeps: no layout is read on the way to a paint, nothing per cell is bound to a listener
   or crosses to .NET, and every listener belongs to one instance. A use that would break one of
   these needs a new ADR, with the measurement that justifies it. How the TypeScript is written, and
   what its lint refuses, is in [`packages/CONVENTIONS.md`](packages/CONVENTIONS.md).

Before changing behaviour, read the relevant ADR — the reasons are written down, and
changing something without knowing the reason usually walks back into an option that was
already rejected. When a decision does change, rewrite the ADR rather than letting the
implementation drift away from it.

## Tests

Three layers, all gating; performance never gates (it swings with the environment —
watch the trend in `spikes/render-bench/results/` instead):

| Layer | Tool | Covers |
|---|---|---|
| 1. Pure logic | Vitest for the Script Cores, xUnit for the .NET packages; the shared cases under [`tests/cases/`](tests/cases/) | Selection arithmetic, navigation, paste/copy rules, overflow, widths, formulas, aggregation |
| 2. Component | Vitest with a DOM, bUnit (no browser) | Which rows render; whether row memoisation actually skips; what each adapter hands its Script Core |
| 3. Browser | Playwright, on the installed Chrome and Edge, and weekly on WebKit, Safari's engine, and on Firefox | Capture-phase keys, clipboard, popovers, scrollbars, multi-instance independence |

```sh
nix develop .#browser -c bash -c 'npm ci && npm run typecheck && npm run lint && npm run compat && npm run build && npm test'
nix develop -c bash -c 'cd dotnet && dotnet test --solution ExGrid.slnx'
```

**CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml),
[ADR-0041](docs/adr/0041-ci-runs-every-layer-and-layer-three-gates-on-linux.md)) runs all
three on every push to `main` and on every pull request. Layer 3 runs
on Linux, headed under xvfb, on the runner's installed Chrome, against the React host and
both Blazor hosts; Edge runs it every day, in [`hunt.yml`](.github/workflows/hunt.yml), and before a release. The soak and ST-1 at 10⁶ rows run weekly, or on demand from the Actions tab.
A run on a tree an earlier run judged green judges nothing and names that run, and a stack of pull requests is judged
once, at its top ([ADR-0920](docs/adr/0920-layer-three-runs-in-lanes-and-a-tree-judged-green-is-not-judged-again.md)).
Coverage counts the shipped code only, and is reported, never gated: `main`'s runs carry the
table in their summary, and the README's two badges, TypeScript's and .NET's, follow them (history on the `badges`
branch). The rows once checked by hand, a Windows desktop at a fractional scale (VZ-14) and a real IME
(ED-30) among them, run on CI's own Windows and macOS desktops
([ADR-0450](docs/adr/0450-the-rows-once-checked-by-hand-run-on-ci-s-own-windows-and-macos-desktops.md)).
The packages are also checked as a Consumer takes them: one job packs every NuGet package into the
release feed and publishes an application that restores them from the packed files alone
([`dotnet/tests/ExGrid.PackageSmoke`](dotnet/tests/ExGrid.PackageSmoke/check.sh)), and the Script
Core's job packs every npm package, installs it outside the workspace, and type-checks, bundles and
runs an application over it (`tools/npm-package/check.mjs`).

Test names carry the ADR number they enforce, so a failure says which decision was
violated.

## A pull request

A change is small enough to review when it does one thing. Its description follows
[the template](.github/pull_request_template.md): what changes, the decisions it follows, what was
run, pictures of anything a user can see, the Docs Site pages it touches, and its Change Note under
`docs/releases/unreleased/` ([ADR-0190](docs/adr/0190-release-notes-are-written-with-each-change-and-published-from-the-repository.md)).
A change of behaviour that no ADR covers starts as an issue, not as code: the decision is made
first, in writing.

Found a bug, or want something the family does not do?
[Open an issue](https://github.com/exgrid/ex-grid/issues/new/choose). A question goes to
[Discussions](https://github.com/exgrid/ex-grid/discussions). A vulnerability is
reported privately, as [SECURITY.md](SECURITY.md) says.
