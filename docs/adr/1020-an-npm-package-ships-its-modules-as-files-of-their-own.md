# An npm package ships its modules as files of their own

*Asked for by the user on 2026-12-27, as the first step of [#971](https://github.com/exgrid/ex-grid/issues/971): an application that draws a chart loaded
almost three times the script it did in 0.6.0.*

## Context

Each package was one file. `tools/scripts/build.mjs` bundled `src/index.ts` and every module behind it into `dist/index.js`, and an application's bundler
was left to take out what the application does not use. It does that well between modules and poorly inside one: a module nothing imports is dropped whole,
where a statement inside a large module stays unless the bundler can prove that it does nothing.

What an application downloads, on 2026-12-27, bundled and minified, React left out, gzipped. The new figures are of the packed packages.

| What it imports | Bundler | 0.6.0 | 0.7.0 | Modules apart |
|---|---|---:|---:|---:|
| `ExGrid` from `@ex-grid/react` | esbuild | 200 kB | 308 kB | 281 kB |
| | Vite 8.4.4 | 213 kB | 328 kB | 302 kB |
| | webpack | 196 kB | 304 kB | 278 kB |
| `ExChart` from `@ex-grid/chart-react` | esbuild | 123 kB | 351 kB | 270 kB |
| | Vite 8.4.4 | 130 kB | 369 kB | 285 kB |
| | webpack | 119 kB | 336 kB | 258 kB |
| both | esbuild | 247 kB | 544 kB | 516 kB |
| | Vite 8.4.4 | 262 kB | 576 kB | 551 kB |
| | webpack | 241 kB | 528 kB | 502 kB |

Nobody saw the growth while it came, because nothing measured it.

## What is decided

**`dist/` holds each module that `src/index.ts` reaches as a file of its own, at the path it has under `src/`, with its source map.**

- **Nothing changes for a Consumer.** A package is still imported by its name, `exports` still names `dist/index.js` alone, and a path inside `dist/` is
  refused by Node and by every bundler that reads `exports`. So where a module stands is ours to change in any version, and the public surface is the
  same report (ADR-0201). The declarations stay one file, `dist/index.d.ts`, because they are read by a compiler and never downloaded.
- **An import names the file, with its extension**: `./dom/create-chart.js`, not `./dom/create-chart`. Node, webpack and a browser that loads the modules
  as they are ask for it. The sources write none, so the build puts it in (`tools/scripts/modules.mjs`).
- **What a package takes from `packages/shared/` goes into its own `dist/shared/`**, and a JSON file into the module that reads it.
- **A package names every package it takes.** The build refuses a source of another package's that is not in `dependencies`. The one file hid such a case:
  `@ex-grid/pivot` imported `@ex-grid/data` without saying so, and carried a copy of the parts it used. It depends on it now, which installs nothing new,
  because `@ex-grid/core` already does.
- **`files` in a manifest says `dist`**, where it listed each file, and the check reads what that means: every module the entry point reaches is in the
  tarball with its source map, every relative import names a file, and nothing else is there (`tools/npm-package/check.mjs`).
- **CI says what an application downloads**, for a grid, for a chart and for both, beside the newest release's figures. The figures are taken from the packed
  packages, in the application the check installs them into, and stand in the run's summary. It is a report: no size fails a run, as no measurement does
  (ADR-0041).

A program, `@ex-grid/mcp`, stays one file: it is run and not bundled, and one file is what lets it install with no dependency (ADR-0540). Blazor's scripts
stay one file each too, because a browser loads them as they are, and a file per module would be hundreds of requests.

## What this does not do

**A kind of chart that a page never draws is still loaded.** Every kind is reached from `createChart`, so no bundler can leave one out, whatever the files
are. About 220 of ExChart's 712 kB, before gzip, belong to one kind of chart or another (an estimate, by the names of the modules). It is a decision of its
own, the second step of #971, and so is what Blazor's scripts weigh, which this changes nothing of.

*(2026-12-27: both are decided. A kind is loaded when a chart is first of it,
[ADR-1024](1024-a-chart-loads-what-draws-a-kind-when-one-is-first-drawn.md), and Blazor's scripts are divided by
[ADR-1023](1023-the-shared-script-is-two-files-and-offers-only-what-a-product-takes.md) and by the same ADR-1024, which ships ExChart's in three files.)*

## Considered

- **Leaving one file, and marking its statements for the bundlers** with `/* @__PURE__ */`. Each constant and each class with a static field would need the
  mark, for ever, and one forgotten would cost size and say nothing.
- **An entry point for each part of a package**, `@ex-grid/chart/line`. It is a change to what a Consumer writes, and belongs to the second step.
- **Compiling the modules with `tsc` alone.** It writes a file for each module, but leaves the imports without extensions and does not take in
  `packages/shared/`, which would need a second tool behind it.

## Consequences

- **A package holds more files**: the family has about 1,000 modules. An install unpacks about as many bytes as before. A development server that bundles
  its dependencies first, as Vite does, serves them as it did.
- **A page that loads the modules with no bundler** asks for each of them. It worked with one file and works now, with more requests. A bundler is what the
  documentation asks for.
- **A stack trace in a Consumer's application names the module** the error came from.
