# A chart loads what draws a kind when one is first drawn

*Decided with the user on 2026-12-27, as the second step of [#971](https://github.com/exgrid/ex-grid/issues/971). Asked how a page is to leave out the charts
it never draws, the user chose on a decision card to have them loaded when they are needed, over having an application name the kinds it uses.*

## Context

[ADR-1020](1020-an-npm-package-ships-its-modules-as-files-of-their-own.md) lets a bundler leave out what an application does not import. It could do
nothing for a page that draws one line chart: `createChart` reaches every kind of chart, and what kind a definition is of is known when it is handed in, never
when an application is built. [ADR-1023](1023-the-shared-script-is-two-files-and-offers-only-what-a-product-takes.md) took what a Blazor page with a chart
loads of the grid away, and left ExChart's own module, 278 kB gzipped, with every kind in it.

## Decision

**What only some charts need is loaded when a chart first asks for it: a Late Part.** They are:

- **what lays out and draws each kind whose plot is its own**: Profiles, Parts, Flows, Stages, Nodes, Tasks, a Gauge, a chart around a middle, and a map;
- **what the user draws with**, and what places the Sketches on a chart (ADR-0942);
- **what saves a file** (ADR-0282) and shows a chart as a table (ADR-0275);
- **in Blazor, the 3D surface** (ADR-0255). An npm application names `createSurface` or `ExSurface`, so its bundler already leaves out a surface it does not
  draw.

Every chart along an axis, a circle and a heat map stay in what a page loads first, and so does everything that says no: a definition is read, checked and
refused whole before anything is asked for, so a definition that says what no chart can draw is refused at once and never after a wait.

### 1. Nothing is declared

**A Consumer writes what they wrote, and every kind draws.** There is no kind to register, no entry point to choose and no option to set. The parts of the
page that are not charts notice nothing. A part is asked for once by a page, whatever the number of charts, and a chart whose parts have all come draws in
the turn it is made in, as before.

### 2. A chart that waits holds its room

- **The drawing stands in its place at its size, empty, unseen and marked `aria-busy="true"`** until its kind has come. Nothing is read from it, by a pointer
  or by a screen reader, because an empty plot under a title would say that there is no data. Its Notes come with it, since the drawing is what finds most of them.
- **What is drawn is the last definition and options handed in**, whenever the part comes: an order of loading decides nothing (spine rule 6). A chart changed
  to one it can already draw meanwhile is drawn at once, and the part that comes later changes nothing on it.
- **A chart with Sketches is drawn at once and the Sketches come onto it.** Its summary counts them from the start. The button that begins a drawing keeps its
  place in the toolbar, not to be pressed until it can answer.
- **A file is saved, and a table shown, once what writes it is there**, a first time only. A file is of the chart as it stood when it was asked for: its data
  and options, what was hidden, narrowed and drawn on it. A picture asked for before the chart's own drawing has come waits for that too, and is what the chart would have shown then. A CSV
  waits for what writes it alone. `download` of a chart that is gone before its file could be written answers `false`, and nothing is saved.
- **To the charts it is read together with, a waiting chart is of its kind already** (ADR-0932): a map takes no range from the chart beside it while it waits, as it takes none
  once it is drawn.
- **A Blazor surface holds its room too**, as wide and as high as it will be and busy, until its script has come.

### 3. A part that does not come is said

A server that is out of reach, or a page left open while a new version of the application was published, answers for a file that is not there. **The chart
says it under its room, with the browser's reason**: "A part of this chart could not be loaded (…). Reload the page." A Blazor surface says it in its place.
The page hears of the error as of any that nobody caught (`reportError`), `download` is refused with it, and the next update asks once more, whatever it brings. Chrome then asks the server
again; a browser that keeps what a module's first request came to gives the same answer, and the reload the chart asks for is what helps there. The words are the Consumer's to replace,
as every word of the chart is (`exchart.notice.part`). *(2026-12-28: WebKit 27.2 and Firefox 162 ask the server again as Chrome does, as CH-170's map now shows in all three; ADR-0451.)*

**A drawing that fails once its part has come is said as well.** It runs after the call that handed the definition in has returned, so an error that a Consumer's own function throws in it, a
`format` for one, has no caller to reach. The chart says "This chart could not be drawn (…)." (`exchart.notice.drawing`), the page hears of the error, and the next update draws the
chart anew. Where the part was what lays the chart out, it waits on without it until then, but not busy, so the charts it is read together with go on as beside any that waits. A chart
that was drawn already, and whose Sketches or table came, stands. An error in a call that draws at once is thrown to its caller, as before.

### 4. In npm, each part is a dynamic import

`packages/chart/src/dom/late-parts.ts` holds every one of them, and the modules ship as files (ADR-1020), so a bundler that splits code, as Vite, webpack,
Rollup and Next.js do unasked, puts each part in a file of its own. One told to write a single file puts them all in it, and the page then loads
what it loaded before. **Nothing `createChart` reaches may import a part's modules but for their types.** A bundler sorts files and not names, so one import
of a function would bring its whole file back into the first load, and a test of what is built holds the rule.

`buildScene` is public and answers at once, so it stands in a module that `createChart` does not reach and has every kind in it: a page that calls it
loads them all.

### 5. In Blazor, all of them are one script

**`ExChart` ships three scripts where it shipped one**: `ex-chart-core.min.js`, which the components import as before; `ex-chart-core-chunk-<hash>.min.js`,
which holds what it and the third both need, and which it imports at once; and `ex-chart-core-later-<hash>.min.js`, with every Late Part, which it imports when one is
first asked for. The two new ones are **named by the hash of what they hold**, so a page never runs another build's (ADR-0123): it is given the file this build
wrote, or none, and says so as section 3 does. The build writes their names down, and the package holds exactly those.

ExBoard's module holds the parts itself, as it did: what a Board draws is said by a Board Spec, and a Board usually holds more than one kind. It is 7 kB
larger, 961 kB on a page with nothing else, for the seams between the parts that it now holds.

## What was measured

Gzipped, React left out, on 2026-12-27. The npm figures are of the packed packages, bundled with esbuild, as the package check reports them.

| What a page loads | 0.7.0 | Before this | Now, first | Now, later at the most |
|---|---:|---:|---:|---:|
| npm, `ExChart` from `@ex-grid/chart-react` | 351 kB | 270 kB | 216 kB | 78 kB |
| npm, that and `ExGrid` from `@ex-grid/react` | 544 kB | 516 kB | 463 kB | 78 kB |
| Blazor, a chart and no grid | 677 kB | 321 kB | 243 kB | 86 kB |

In npm each part is asked for by itself, and is between 3 kB (Stages) and 13 kB (what saves a file, with what writes a CSV); a map's is 7 kB. In Blazor the later script comes
whole, once.

## Considered and rejected

- **An application registers the kinds it uses**, as some chart libraries ask. It saves the same, and no chart waits. But every application with a chart
  changes when it upgrades, and one that forgets a kind finds out on the page of the user who first draws it. A definition made at run time, from a
  Chart Spec or a pivot table, cannot be known when the application is built, so such an application would register everything. The user decided against it.
- **An entry point for each kind**, `@ex-grid/chart/map`. It asks the same of an application, in its imports.
- **A public function that loads a part ahead.** Nothing asks for it yet, and a page that wants its maps ready can draw one. It can be added without taking
  anything back.
- **Showing the title, the toolbar and an empty plot as a chart that waits.** An empty plot says there is nothing to show.
- **In Blazor, a script for each part**, as in npm. An application would publish twenty scripts more with their maps, for 3 to 13 kB saved on a page that
  draws one of those kinds. **And one script more, without the one both read**: the later script would have a second copy of the layout's arithmetic, or the
  first would hand it over name by name, as the Shared Script does, for files that no other product takes.
- **Addresses with a stamp for the two new scripts**, as the others have. A module that is imported as the page runs would have to compare it, and refuse; a name that
  is the hash needs neither.

## Consequences

- **The first map, gauge or saved file of a page waits for a request**, and what stands below a chart moves by its Notes' height as it is drawn, where it has Notes. After that the browser has the
  part for as long as it keeps files, as it does the rest of the application.
- **An application's own test that mounts one of these charts reads it once it is drawn.** Until then the chart's stage is `aria-busy`. Such a test read it in
  the same turn before.
- **A host that lists the package's files**, in a Content Security Policy or a proxy, cannot name the two new ones, whose names change with their contents. It
  names the folder, `_content/ExChart/`, which a policy takes with its closing slash. `script-src 'self'` needs nothing.
- **A page left open over a deployment** may ask for a file that is gone, as it may for any part of an application that is split. Its chart says so.
- **What every chart has is still loaded by every chart**: the reading of every kind's definition, the Chart Spec's reader where a page uses it, and in Blazor
  the reading of a surface, about 35 kB before gzip. A grid's own first load has no Late Part.
