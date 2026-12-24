# Blazor's Board loads the script for sheets once a Board holds one

*Decided on 2026-12-24 in the project thread "AI でシートやグリッドを作れるようにする" ("Let an AI make sheets and grids"), on the
coordinator's suggestion, after [ADR-0800](0800-an-ai-makes-a-sheet-as-a-view-of-a-board.md) left it open.*

## Context

ADR-0800 gave a Board a fifth kind of view, drawn by ExSheet. Blazor's Board is one script, bundled from ExBoard's Script Core
and the products it lays out, and it is loaded before the Board is read. So every page with a Board loaded ExSheet and its
engine, whether its Boards hold a sheet or not. With computed columns (ADR-0802) added, `ex-board.min.js` was 414 kB gzipped,
of which the sheet is 178 kB.

On npm the question does not arise in the same way: a React application's own bundler splits what it imports.

## Decision

- **`ExBoard` ships a second script, `ex-board-sheet.min.js`**: ExSheet's Script Core and its engine. `ex-board.min.js` imports it,
  by an address relative to itself, before it reads a Board or a Board Diff that holds a sheet, and never otherwise.
- **The names are live bindings.** ExBoard's Script Core imports `@ex-grid/sheet-engine` and `@ex-grid/sheet` as any package, and
  npm ships it so. In Blazor's build alone, `packages/board-blazor/src/later-sheet.ts` stands in the two packages' place:
  it exports each name the Script Core reads of them, unset until the second script is there. A name the Script Core comes to
  read that is not listed there fails the build.
- **Nothing of the two packages runs as the Board's module loads.** A constant made of them would be made of nothing. The Script
  Core had three number formats and its table of mounts made so; they are made where they are used.
- **It is .NET's order that decides, not the network's.** A Board that holds a sheet is attached once the script is there. An
  update that brings the first sheet waits for it in its turn, and the updates after it wait for that one, so what is on
  screen is always a Board .NET sent, in the order it sent them. A load that fails fails that Board's call to .NET, and the
  next Board with a sheet tries again.
- **The two are one build** ([ADR-0123](0123-shipped-scripts-and-stylesheets-are-minified-and-each-package-asks-for-the-files-it-was-built-with.md)). The address
  carries the second script's version, the first script's stamp covers the second's, and the first checks the second's stamp
  before it uses it. A server that hands out an old one is named in the refusal; no sheet is drawn by another version's engine.

## What was measured

Gzipped, built on 2026-12-24:

| | Before | After |
|---|---|---|
| A Board without a sheet | 414 kB | 236 kB |
| A Board with one | 414 kB | 236 kB, then 178 kB |

A Board with a sheet waits for one request more the first time a page draws one.

## Considered and rejected

- **A registry the products install themselves in**, `@ex-grid/board` drawing no sheet until one is registered. It changes what npm's
  Consumers write, for a gain their bundlers can already give, and a Board that names a kind of view nobody registered is a
  new way to fail.
- **Importing ExSheet's own script**, `_content/ExSheet/ex-sheet.min.js`. It holds ExSheet's bridge and exports none of the engine a
  Board reads and says a sheet with. Exporting it would make a file between two packages a contract.
- **esbuild's own splitting.** It names the chunks by their content and moves what both need into further ones, so what the
  package ships would change with each build, and ADR-0123's address and stamp know one file.
- **The chart and the pivot too.** Most Boards draw one or the other, and `ex-board.min.js` imports both. It can be done the same
  way when a page asks for it.

## Consequences

- `ExBoard`'s package serves two scripts and their source maps, which its package check lists.
- A host that serves its scripts under a rule of its own, a Content-Security-Policy that lists files or a proxy that allows
  addresses, allows one more: `_content/ExBoard/ex-board-sheet.min.js`.
- ADR-0800's passage about the bundle is rewritten to point here.
