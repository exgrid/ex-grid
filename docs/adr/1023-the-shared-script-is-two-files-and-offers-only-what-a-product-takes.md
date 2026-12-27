# The Shared Script is two files, and offers only what a product takes

*Asked for by the user on 2026-12-27 with the rest of [#971](https://github.com/exgrid/ex-grid/issues/971), whose issue is about npm: a Blazor page with a
chart on it had grown more than any.*

## Context

[ADR-0411](0411-every-products-blazor-script-imports-the-core-from-one-shared-script-exgrid-ships.md) put the core and the data into one script for every
Blazor product, so a page with several loads them once. It accepted that a page with one product pays for the others: "the Shared Script is every export of
the core and the data, not what ExGrid's bridge uses of them". On 2026-10-28 that was 650 KB, minified, for a page with a grid. It has doubled since.

What a Blazor page loads of the family's scripts, gzipped, on 2026-12-27:

| A page with | 0.6.0 | 0.7.0 | Of it, the Shared Script |
|---|---:|---:|---:|
| a chart alone | 314 kB | 677 kB | 399 kB |
| a grid alone | 273 kB | 419 kB | 399 kB |

Two things in it are of no use to such a page:

- **A chart takes four names of the core**, and the ones every adapter shares. What they reach is 43 kB of the 399.
- **Some of it no product takes at all.** `export *` from both packages carries what an application calls and a Blazor one calls in C#: reading and writing
  CSV, JSON and Parquet, searching a source, a grid's own undo. That is 57 kB.

## Decision

**The Shared Script ships as two files, and each lists the names it offers.**

- **`ex-grid-base.min.js` is the first**: what a product that draws no grid takes, and all that it reaches. `packages/blazor/src/base.ts` lists it, and a
  product's sources name it `@ex-grid/blazor-base`. ExChart's module imports this file and not the other.
- **`ex-grid-script.min.js` is the rest**, and imports the first. `packages/blazor/src/shared.ts` lists it, `@ex-grid/blazor-shared`. Every other product's
  module imports both, each name from the file that has it, so the browser asks for the two at once.
- **A source stands in one of the two, never in both.** A page that loads both runs one core and holds one of each state, which is what ADR-0411 is for. The
  build divides them by what `base.ts` reaches, source by source (`tools/scripts/shared-script.mjs`), and what crosses between the two is a matter between
  them: it is under names of its own, which no product's module may take.
- **A name that is not listed fails the build** of the product that takes it, with the name and the file to list it in, as ADR-0803's stand-in does. **A name
  no product takes fails a test.** So the lists are exact, and the script cannot fill again with what nothing uses.
- **The two are one build, with one stamp**, which each file answers and both addresses carry. A module compares the stamp of each file it takes with the one
  it was built with, and refuses either from another build, as before. esbuild's version is part of the stamp now: which source reaches which is its to say, so
  files that two versions of it wrote never pass for one build. ADR-0411 let two esbuilds share an address. The lock file gives every build of a commit the
  same one.
- **CI says what a page loads.** The package check prints the scripts' sizes, for a page with each product alone, and stands them in the run's summary. It is a
  report, and no size fails a run (ADR-0041).

## What was measured

Gzipped, built on 2026-12-27:

| A page with | Before | After |
|---|---:|---:|
| a chart alone | 677 kB | 321 kB |
| a grid alone | 419 kB | 364 kB |

## Considered and rejected

- **ExChart's module with a copy of the 43 kB in it.** It is the simplest, and the first file's size again for each page with a grid and a chart. It is also a
  second copy of what ADR-0411 made one of.
- **A file for each product.** What a grid alone does not take of the second file is 22 kB, and each file more is a request more and an address more in a
  policy.
- **esbuild's own splitting.** It follows every import a package's `index.ts` makes, so with the core's index in reach, all of the core stood in the first
  file. ADR-0803 rejected it for its names.
- **Working the lists out as the scripts are built**, from what the products take. ExGrid's build would have to read every product's sources, and a change to
  ExPivot would rebuild ExGrid. A list is read in review.

## Consequences

- **A host that lists the package's files**, in a Content Security Policy or a proxy, lists one more: `_content/ExGrid/ex-grid-base.min.js`.
- **A script of an application's own that imported from `ex-grid-script.min.js`** finds only what the products take there. Nothing documented it, and nothing
  promises what is in it.
- **A page makes one request more** the first time, beside the one it made.
- What is left of ExChart's growth is its own module, 278 kB, which holds every kind of chart. That is the next step of #971.
  *(2026-12-27: taken by [ADR-1024](1024-a-chart-loads-what-draws-a-kind-when-one-is-first-drawn.md). A page with a chart alone loads 243 kB.)*
