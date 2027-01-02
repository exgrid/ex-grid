# Layer 3 — the browser suite

Playwright against the installed Chrome and Edge (ADR-0026), driving the DemoHost it
starts itself:

```sh
nix develop .#browser -c npx playwright test          # both projects: chrome and msedge
npx playwright test --project=chrome                  # one browser, where the other is absent
```

Headed by default, deliberately: headless macOS keeps overlay scrollbars whatever the
CSS asks, and the scrollbar suite would pass while proving nothing. `EXGRID_HEADLESS=1`
exists for machines without a display — safe on Windows and Linux, where native
scrollbars occupy layout anyway. **Run this suite on Windows or Linux at least once per
verification**: VZ-10's real clause is about platforms whose scrollbars take space.

A machine without Edge fails the `msedge` project by name — the honest outcome
(ADR-0017 requires both browsers; passing on one does not satisfy it).

**Safari's engine is the `webkit` project** (ADR-0017, "Desktop Safari"), headless, in Playwright's own build:

```sh
npx playwright install webkit
EXGRID_HOSTING=react npx playwright test --project=webkit
```

**Firefox is two projects** (ADR-0017, "Desktop Firefox"), in Playwright's own build too (`npx playwright install
firefox`): `firefox`, headless, and `firefox-window`, which runs in a window the few tests that need a scroll bar to take
room, because Playwright hides a headless Firefox's. A test that fails there and reads `scrollbar` in its error may belong
in `NEEDS_BARS` in `playwright.config.mjs`.

CI runs both engines once a week on the React and the WebAssembly host (`.github/workflows/engines.yml`), and it gates nothing. A
test that opens a DevTools session is skipped there by the call that opens it (`newContext` in `fixtures.mjs`), since
only Chromium has one. A test of something Safari or Firefox does not have, or that reads it in a way the engine answers otherwise,
says so itself: `test.skip(({ browserName }) => browserName === 'webkit', '<what, and why it is not a defect>')`. A
test that fails in either for any other reason has found a defect.

Another project, `chrome-150`, runs at a real 150% the tests its `grep` in `playwright.config.mjs`
names. They are these, by file:

- **What the Layout Ceiling broke (ADR-0053, VZ-15).** `virtualisation.spec.mjs`'s BIG-1, BIG-5
  (twice) and VZ-15; `scrollbar.spec.mjs`'s three tests of the Focus never behind a scrollbar, and
  VZ-14's, which skips itself off Windows; `sheet.spec.mjs`'s SH-2, SH-18/DC-7 and SH-18/DC-2/DC-3.
- **Every test that scrolls a compressed grid to a row.** MK-6 (`marks.spec.mjs`);
  `sheet-vs-excel.spec.mjs`'s items 3 and 5 and active-cell cases 7 and 8, and the fourth run's
  active-cell item 3, which the grep's `item 3:` takes too; and the far reveal (`circuit.spec.mjs`).
  Those go through `scrollRowToTop` in `fixtures.mjs`, which maps a row to a scroll offset through
  ADR-0053's `c(s) = s × k`: a `scrollTop` of rows × row height shows a later row once the height
  is compressed, which only a run at 150% can see. It returns once the grid has painted the slice
  for the offset the browser holds, as the offset the grid wrote on the Viewport says: compressed,
  the rows move when the grid is told of the scroll, a round trip later on the Server host, and a
  reading taken before that is of rows that are leaving.
- **Pixels that only a real 150% lays out.** Every test named DC-59: the Border lines on
  `/appearance` (`appearance.spec.mjs`), with a Fill beneath and the Selection above; on the Sheet
  (`sheet-borders.spec.mjs`, with SH-46's); and in `part-c.spec.mjs` the Selection's outline and
  shade on the Paper under both Chromes (SH-54), its shade over the lines in a Pinned Column and
  across the pinned boundary (ADR-0206), and across it in the dark scheme under both Chromes, a
  Consumer's coloured shade over a pinned Fill and line, the lines outside a pinned tint kept on
  their Device Pixels with the page a third of a pixel off, column A's shade while scrolling, no
  tint over a pinned range under forced colors, and VZ-17's vertical gridline. SH-41's sweep of the
  bold edge under both Chromes (VZ-19, `sheet-paper.spec.mjs`), where a number may use one Device
  Pixel of its cell's right padding (ADR-0090). And the Focus among several ranges, a border of one
  Device Pixel inside its cell (UX-19, ADR-0008 of 2026-10-12): ExGrid's own on `/wide`
  (`selection-look.spec.mjs`), on the Paper under both Chromes and in the three selections of the
  readings of 2026-10-12 (R4) (`sheet-paper.spec.mjs`), and under `ExGrid.MudBlazor` on `/mud`
  (`mud.spec.mjs`). And the Heading Mark, a line of two Device Pixels on a Heading's edge toward
  the cells (UX-21, ADR-0008 of 2026-10-13): ExGrid's own on `/wide`, and the Sheet's Headings under
  both Chromes (`heading-mark.spec.mjs`).

`selection-look.spec.mjs` and `sheet-paper.spec.mjs` emulate their viewport everywhere else, and
leave the window to Chrome there, since an emulated viewport is painted at a scale of 1.
`chrome-150` launches Chrome with `--force-device-scale-factor=1.5` and `viewport: null`, headed, so
the display scale reaches layout the way the OS's does and Chrome clamps at 22,369,618 CSS
px. Playwright's `deviceScaleFactor` would not do: it raises `devicePixelRatio` and leaves
the clamp where it was. Its 1280×800 window is 1920×1200 device pixels, so the screen it
runs on has to be at least that (CI's xvfb screen is 2560×1600).

```sh
npx playwright test --project=chrome --project=chrome-150   # where Edge is absent
```

**CI runs this suite on every push and every pull request that changes more than documents** (ADR-0041): Linux, the runner's
installed Chrome, headed under `xvfb-run`, with this directory's own config
unchanged — two runners for the React host and for WebAssembly, three for the Server host, whose run is the longest
(`--shard=1/3` to `3/3`), and `chrome-150` beside Chrome's. **Edge's run is the daily hunt's, the weekly run's, a
dispatch's and a release's** (ADR-0920 section 7); a pull request that changes how the suite is run, `lanes.sh` or the
config, say, is judged in both. Each runner drives four lanes at once (next
section). One job, `verdict`, passes only when every job of the run did, and a failure in any turns the run
red. Each job keeps `console.json`, `metrics.json`
and any failure's trace as an artifact of its own. The weekly run, or a dispatch asking for the
long run, adds the soak (`EXGRID_SOAK=1`). The VZ-14 test still skips itself off Windows, so it
stays a run by hand.

**A tree a run has judged green is not judged again** (ADR-0920). The run leaves an artifact named for its git
tree, kept for three days; the merge queue's group, `main`'s push and a pull request's push that build that very
tree skip every job and name the run that judged it. **A stack of pull requests is judged once, at its top**, whose
tree holds those under it (section 8): their runs judge nothing and name the one that does.

CI does not start the hosts with `dotnet run`. One job publishes the React host, the WebAssembly
DemoHost, the Server host and the demo API server once (`publish-hosts.sh`), sees that a page of each
paints a grid (`hosts-start.sh`), and every runner takes those files. `EXGRID_HOSTS` names the
directory that holds them, as `react`, `wasm`, `server` and `api`. Then the config starts the
published Server host and demo API server from their own directories, under
`ASPNETCORE_ENVIRONMENT=Development` as their launch profiles set it, and serves the published
WebAssembly files with `static-host.mjs`, which does what the SDK's dev server does (the app for a
path that names no file, a 404 for a missing file, `Blazor-Environment: Development`). Unset, the
config runs the projects, which is the edit-and-rerun loop.

To run one job as CI does:

```sh
./publish-hosts.sh
EXGRID_HOSTS=$(realpath ../../hosts) ./lanes.sh 4 npx playwright test --project=chrome --project=chrome-150
```

## Lanes: several tests at once on one machine

A test mostly waits, for a frame or for a circuit, and one at a time leaves three of a runner's four cores idle.
`lanes.sh <n> <command>` runs the command with `n` X displays, and the config takes one worker for each (ADR-0920):

```sh
EXGRID_HOSTING=react ./lanes.sh 4 npx playwright test --project=chrome
```

A **lane** is everything a run shares on one machine, given to one worker alone (`hosting.mjs`): the display, and with
it the OS clipboard and the window that holds the keyboard; the host and its port, ten up from the lane before; the
demo API server and its trades; on the Server host the latency proxy and the host's log. The records every lane writes
stay one file each, and a worker holds a lock while it writes (`fixtures.mjs`). Without `lanes.sh` there is one lane, on
the machine's own display, which is what a Mac and an edit-and-rerun loop have. `--workers` alone does not make lanes: a
worker with none is refused by name.

- **Whatever a new test shares with the machine must be its lane's.** A port, a file at a fixed path, a named pipe: take
  it from `hosting.mjs`, or from `os.tmpdir()` with a name of its own (`fs.mkdtempSync`).
- **A spec file stays with one worker**, which boots its app once (ADR-0056). A file that outlasts the files around it
  holds one lane while the others stand idle: `test.describe.configure({ mode: 'parallel' })` deals its tests out one
  at a time, at the price of a boot in each lane. Every file whose tests take a minute and a half in one lane says so
  (`grep -l "mode: 'parallel'" *.spec.mjs`).
- **CI cuts a host's tests into shards by time**, and a run waits for the longest (`.github/layer3-shards.json`, ADR-0920
  section 9). As the suite grows one outgrows the others: `node shard-weights.mjs <run id>...`, given a few whole runs,
  says how long each took and which numbers would even them, and `--write` puts them in the file.

## Which host a test runs on

The pages are served by three hosts: the standalone WebAssembly DemoHost, which is the default,
the Blazor Server host (`EXGRID_HOSTING=server`, Definition of Done §24), and the React DemoHost
(`EXGRID_HOSTING=react`, ADR-0350 section 13). Every product is drawn by its Script Core under
each, so a test runs on the hosts its title's tag names (ADR-0370 section 11):

- **`@behaviour`** runs on the React host: the Script Core under the built-in Chrome, with data the
  page already holds, judged once for every adapter. The React Wrappers' own specs
  (`mantine.spec.mjs`, `mui.spec.mjs`) are tagged so too.
- **`@blazor`** runs on both Blazor hosts: anything that passes through Blazor. A parameter reaching
  the Script Core, an event reaching the Consumer, data across the Server host's circuit (a round
  trip set, answers held, a Window asked for by a scroll), a slot filled with Razor (the MudBlazor
  Chrome among them), Blazor's own runtime at the root, prerender and attach, and pages only the
  Blazor hosts serve.

The tag ends the title. A test run under each Chrome takes `chromeHost(chrome)`, and one run at
0 ms and across a round trip takes `roundTripHost(ms)`, both from `fixtures.mjs`. A test that
names neither host, or both, fails by name on every host (the `hostTag` fixture), so none is run
twice and none is left out by default. Each host's run leaves out a test that names only the other
host (`playwright.config.mjs`'s `grepInvert`). A `--grep-invert` on the command line replaces that
one, so a test of the other host's that then reaches a run fails by name: add the other host's tag
to the pattern. `EXGRID_EVERY_HOST=1` lists every test whatever the host, and lets one run them.

```sh
EXGRID_HOSTING=server npx playwright test
```

## The Server host

On Server the browser does not reach the host directly. `latency-proxy.mjs` sits in front
of it (the browser at 5298, the host at 6298, the proxy's control at 7298 — every port is
derived in `hosting.mjs` from `EXGRID_BASE_URL`), delaying every chunk in both directions
by half a round trip that starts at 0. A test that needs a real round trip sets one with
`setRoundTrip(ms)` from `fixtures.mjs`, and the fixture puts it back to 0 afterwards. A test
whose inputs must all be made before the host answers any of them does not count on a round
trip to outlast them: `holdAnswers(true)` holds everything the host sends in the proxy until
`holdAnswers(false)` lets it go in order, and the fixture lets go after every test. A test
of input made while the connection is lost (ADR-0240 §11) takes `connectionMark()` before it
opens its own page, cuts that page's connections with `dropCircuit(true, mark)`, lets the
browser connect again with `dropCircuit(false)`, and waits with `circuitBack()` for Blazor's
WebSocket to open again, never for a fixed time; the fixture lets the browser connect after
every test. Blazor's errors for a lost connection, and the uncaught one its send raises while
it is down, are named with `expectedErrors` and `expectedPageErrors`. The
browser's own network throttling is not used because it is not reliably applied to the
WebSocket that carries the circuit, which is the one connection that matters.

The Server host's log is not the browser console. The host appends every Warning and
above to a file `hosting.mjs` names, and the fixture reads what each test added to it for
CON-6: a line naming an unhandled exception, or any Error or Critical line, fails the
test.

`circuit.spec.mjs` holds what only a circuit can fail — keys typed faster than a round
trip (ED-22), a paste past the hub's message limit (CP-21), a write the browser rejects
(CP-23), the Prerendered paint (A11Y-20), two users over one store (SRV-3), and text typed at
full speed into the editor, the filter's search box and the find field arriving whole (SRV-7). Its
tests are `@blazor`, so they run on both Blazor hosts; a test that has no meaning on WebAssembly is
skipped there by name.

## The demo API server

Beside either host, the run also starts `dotnet/samples/ExGrid.DemoApi`, the server the database and
live pages call (ADR-0069), where the pages look for it: BASE_URL's port plus 3000 (8299, or
8298 beside the Server host's proxy; `API_URL` in `hosting.mjs`). It is asked for 20,000 trades
unless `EXGRID_DEMO_TRADES` says otherwise; the first start for a count generates them in about
a second into a file outside the repository (`exgrid-demo-api` in the temporary directory, or
`EXGRID_DEMO_DATA`), and each start serves a fresh copy of that file, so every run begins from
the same trades. `/api/status` answers 503 until they are ready, so the run waits for the data
and not only for the port. The server lives for the whole run, across spec files: live updates
stay off until a test turns them on (`POST /api/live`), a test that does turns them off again,
and trades it moved stay moved. A server already on that port is reused with whatever count it
was started with, so a test reads the count and the Source Version from `/api/status` rather
than assuming them.

## Installing the browsers

The flake ships none on purpose, and `flake.nix` says why: `channel: 'chrome'` means the
real Google Chrome the machine has, found by its own well-known path — on Linux
`/opt/google/chrome/chrome`, which is where Playwright reports it missing — and a nix
store build is not that. Both browsers are a machine prerequisite, installed once,
outside nix.

On Ubuntu-family Linux, including WSL2 (these need root, so run them yourself):

```sh
# Google Chrome
curl -fsSL https://dl.google.com/linux/linux_signing_key.pub \
  | sudo gpg --dearmor -o /usr/share/keyrings/google-chrome.gpg
echo "deb [arch=amd64 signed-by=/usr/share/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" \
  | sudo tee /etc/apt/sources.list.d/google-chrome.list
sudo apt update && sudo apt install -y google-chrome-stable

# Microsoft Edge
curl -fsSL https://packages.microsoft.com/keys/microsoft.asc \
  | sudo gpg --dearmor -o /usr/share/keyrings/microsoft-edge.gpg
echo "deb [arch=amd64 signed-by=/usr/share/keyrings/microsoft-edge.gpg] https://packages.microsoft.com/repos/edge stable main" \
  | sudo tee /etc/apt/sources.list.d/microsoft-edge.list
sudo apt update && sudo apt install -y microsoft-edge-stable
```

Under WSL2 the headed default should stand as it is: WSLg supplies the display (`/mnt/wslg`,
with the X socket at `/tmp/.X11-unix/X0`), and WSL2 is one of the platforms whose scrollbars
occupy layout, so `EXGRID_HEADLESS=1` would disarm the suite rather than help it. If a headed
launch reports that it cannot open a display, check that `DISPLAY` is set to `:0` — a
non-interactive shell does not always inherit it.

## Running on Windows itself

VZ-14 is only discharged by browsers on a real Windows desktop set to 125%, with the OS
doing the scaling. From a WSL2 checkout, only the runner and the browsers need to be on
Windows. The DemoHost can stay in WSL: Windows reaches `localhost:5299` through WSL's
localhost forwarding, and `reuseExistingServer` takes the running host.

1. In WSL: `nix develop -c bash -c 'cd dotnet && dotnet run --property:EnableHotReloadInRuntimeConfigDevFile=false --project samples/ExGrid.DemoHost --urls http://localhost:5299'`
   (the switch is the config's own, and every host started by hand for this suite needs it: without it the page of a
   Debug build asks for hot reload settings, and the 404 it gets fails every test by CON-1)
2. Copy this directory to `<dir>\tests\browser` on a Windows path, and the repository root's
   `node_modules`, where the npm workspace installs this suite's dependencies, to
   `<dir>\node_modules`, without `node_modules/.bin`. Playwright is plain JavaScript, so the
   Linux install runs on Windows unchanged. A UNC path to the WSL checkout does not work,
   because `cmd` refuses a UNC working directory.
3. On Windows, in `<dir>\tests\browser`, with any Node on `PATH` (the official zip, unpacked, is
   enough): `node ..\..\node_modules\@playwright\test\cli.js test`

The observational numbers land in `..\..\verification\<day>-windows` relative to the
copy. File them in `exgrid/ex-grid-verification`, at that path (`verification/README.md`).

**Keep the desktop's own pointer off the browser windows while the suite runs.** On a headed
desktop it is a second mouse. When it moves over a browser window, the page gets a pointer move
with no button held. One that lands between a test's press and its drag ends the press there, so
the drag never starts and its drop never lands. Sending one such move between the press and the
move of `pivot.spec.mjs`'s first drag fails that test every time on both hosts (2026-10-14), in the
way a Windows desktop failed it once in 120 runs on 2026-10-12: its drop never landed, and nothing
in the page was found to move. CI's xvfb has no such pointer.

**Changing the display scale needs a sign-out on some machines, and a sign-out stops
WSL.** Record what has run before you sign out. After you sign in again, Chrome's first
launch can be the one that applies a waiting update. It exits with code 0, and the first
test fails at 0 ms with `browserType.launch: Target page, context or browser has been
closed`. That is not a result, but keep the log and say so rather than letting a rerun
hide it.

## Before the first test of each browser

`fixtures.mjs` opens `/features` once per worker — once per browser — before that browser's
first test, under a timeout of its own (the `warmedUp` fixture). A browser's first load pays
for its own start-up and the app's first boot in it, which on a CI runner has taken over half a
minute and timed out the first two tests of the second project before their bodies ran. The
warm-up asserts nothing; a page that never loads still fails the first test that needs it.

## Before the first key of each page

Every `page.goto` and `page.reload` in a test returns only once the page is interactive and no
grid is Prerendered (`aria-busy` gone, a tab stop taken — A11Y-20) and no chart is busy (its pointer entry holds its first drawing, ADR-0255), on both hosts. Rows paint
before the grid's listener attaches — on WebAssembly too, where the module import still has to
land — and a key pressed in that gap is lost, as it would be for a user who ignored the busy
grid. A test that clicked and typed straight after the rows appeared failed that way on a slow
runner.

## Reading once the grid has settled

**After its inputs, a test awaits `settled(grid)` from `fixtures.mjs`, and then reads once**
(ADR-0220). The grid's root carries the Settled Mark, `data-ex-settled`, while every input its key
gate has taken — a key, a press on the rows, a paste, a composition, a copy — has been handled and
its effect is in the DOM: nothing held, no hand-off of the keyboard under way, every input's answer
rendered (the core writes the last one answered on the root, `data-ex-answered`), no render owed
on the grid's own timers (`data-ex-owing`: the error message, the description of a selection, the
Placeholders filling), and a reveal's write and its repaint over. The mark comes off in the keydown
itself, so a reading straight after the input never finds the mark from before it.

- **It stands for `circuitQuiet()` and `revealRepainted` where it applies**, on both hosts. It waits
  for the grid's own state rather than for the wire to go still, so it does not wait out a 400 ms
  window, and on WebAssembly it waits for what `circuitQuiet()` cannot see there.
- **Inputs go in at machine speed.** A test never waits between them to make itself pass; the mark is
  awaited after the last one. A test about slow input says so in its name.
- **Awaited with `settled`, never with an expectation.** Each time an expectation asked of an element is not met yet,
  Playwright (1.66) has the page describe that element, by its role and the name of everything in it, for a report that
  is thrown away if the expectation is met later. Asked of a grid whose filter panel holds 600 values, that is 130 ms a time on a
  fast machine and more than a second in the widened run, on the thread the grid draws with: the wait kept the grid from
  settling (ADR-0451, the hunt of 2026-12-29). An expectation of a cell, a field or a panel of ordinary size costs the page a few milliseconds.
- **Read once, after the mark.** A reading that retries hides a mark that let it through too early;
  `settled-mark.spec.mjs` reads with no retry for that reason.
- **What it does not cover.** Text typed into a field — the Cell Editor, the Formula Bar, the Name
  Box — reaches the core as Blazor's own input events, and so does a click on a heading, a menu or a
  button of a Chrome or a toolbar: wait for their effect with an expectation, and `circuitQuiet()`
  where a later answer could undo it. An effect a Consumer carries to another grid — a Pointing
  Scope's reveal on the grid pointed at — is that grid's: once an expectation has seen it begin
  there, await that grid's mark.

## Waiting on the Server host

On the Server host, what the grid decides reaches the page a round trip after the key or the
press that asked for it, and a timer the grid starts — 150 ms before Placeholders fill, 300 ms
before an error message opens — renders later still. **Before a reading that has to see
everything the host will say, a test awaits `circuitQuiet()`** from `fixtures.mjs` (ADR-0056).
It returns once nothing is held in `latency-proxy.mjs` or unsent on a socket, in either
direction, and nothing has crossed for 400 ms, longer than the grid's longest timer. The browser
acknowledges every render batch once it has applied it, so by then the last one is in the DOM.

- **Wait for the state you expect first, with `expect` or `expect.poll`.** `circuitQuiet` is
  for what comes after that: a reading that nothing undid it ("stays whole once every round trip
  has landed"), that something did not happen ("the panel still stands"), or a picture. A fixed
  `waitForTimeout` in its place is too short on a slow runner and lets a late answer slip past
  the reading, so the test passes while the defect it is there for is present.
- **On WebAssembly it returns at once.** There is no wire, and nothing equivalent can be read in
  the page. A test whose WebAssembly half needs the page's own asynchronous work to finish still
  waits for a state, or keeps the fixed wait it had. `circuit.spec.mjs` keeps its waits and
  awaits `circuitQuiet()` after them.
- **It cannot see a timer that has not fired**, and it says nothing about painting: a picture
  still waits for its frames, and `stillPictures` does both.
- **It never waits for ever.** It throws after `timeout` (10 s), saying how many chunks crossed
  each way while it waited. SignalR's keep-alive pings, 15 s apart, delay it by one window at
  most, and the proxy refuses a window of 5 s or more, which the pings could keep from being met.
  A proxy left running from an older checkout does not know `/quiet`, and `circuitQuiet` says
  so rather than reading its answer as quiet.

## The spec lint

A layer-2 test reads every spec here and refuses six things (ADR-0220 §6, ADR-0451;
`dotnet/tests/ExGrid.Components/SpecLintTests.cs`, the lint itself in `Support/SpecLint.cs`):

- **A fixed wait**: `waitForTimeout`, a `setTimeout` waited on, or a `sleep`. Wait for the state the
  test needs instead.
- **A read straight after an input**: the DOM, a scroll offset or a picture read (`textContent`,
  `inputValue`, `boundingBox`, `evaluate`, `count`, `screenshot`, `boxOf`, `readClipboard`, …) after
  a key, a press, a fill, a resize or a scroll the test's script makes (`scrollTop = …`, `scrollBy`), with nothing
  between them that waits for the grid's answer. The browser tells the grid of a scroll in its next frame, and until
  then the grid is settled where it was: `settled(…)` straight after a script's scroll is refused too, until
  `twoFrames(page)` stands between them. `scrollRowToTop` and `scrollToShare` wait for both.
  What waits is an awaited assertion that retries (`await expect(locator).toHaveText(…)` and the
  other `toHave…`/`toBe…` matchers of a locator), `expect.poll`, `circuitQuiet()`, `settled(…)`
  once the Settled Mark is in, and the helpers that wait through one of those (`pressCell`, `goTo`,
  `enter`, `expectFocusAt`, …). A read whose value is used counts; a bare `await x.evaluate(…)` is an
  action, not a read.
- **Where keys land, asserted under a round trip with the answers flowing**: a test that records
  where its keys land (`watchWhereKeysLand`) and asserts it, with `setRoundTrip` above 0 and the
  keys typed without `holdAnswers(true)` around them. Where a key lands depends on what stands when
  it is typed; the round trip only makes it likely that the list or popover still stands, and a slow
  runner types the last key after it has gone (PR #206). Hold the answers across the keys and let
  them go before reading. A record attached to the report but not asserted is not refused.
- **A drag Playwright emulates**: `locator.dragTo` or `page.dragAndDrop`, which no comment lets
  through. Drag with `drag.mjs` instead (below, "Drags").
- **A browser context made past the fixtures**: `browser.newContext` or `browser.newPage`, which no
  comment lets through, in a spec or a helper module. Closing such a context ends its pages' disconnect
  beacons wherever they have got to, and on the Server host a circuit whose beacon was cut stays
  standing, and its calls in flight fail a minute later in another test (CON-6). Make it with
  `ownContext(browser, options)` from `fixtures.mjs`: its `close`, like every context and page the
  harness closes, closes each page first and then sends the page's disconnect itself, going on once the
  host has answered it (ADR-0451, the second widened night).
- **The Settled Mark asked for with an expectation**: `toHaveAttribute('data-ex-settled', …)`, which no comment lets
  through, in a spec or a helper module. Await `settled(grid)`.

It reads statements, not lines, so a call over several lines is one statement, and each test, hook
or function starts owing nothing. Apart from the third rule, it does not judge what a test asserts, and it does not see an input
made inside `page.evaluate` or by a helper of a spec's own.

A statement it cannot judge — a wait that proves nothing arrives, an input held on purpose, a read
the input cannot change — is allowed by a comment on it, or in the comment block straight above it,
naming the rule and why:

```js
// spec-lint: fixed-wait: nothing may arrive in the half second after the list is gone; settled(grid) replaces this
await page.waitForTimeout(500);
```

`early-read` and `round-trip` are the others. A reason shorter than a few words, or a rule the lint does not have,
is itself a finding.

## Drags

The browser's own drag and drop (`draggable`, `dragstart`, `drop`: the Pivot Field List, a report's
fields dragged off) is driven by `drag.mjs` alone (ADR-0451). `dragAndDrop(page, source, target)`
drops; `startDrag(page, source)` returns a drag to move `over(target)` and end with `drop()` or
`cancel()`, for a test that reads what the page shows mid-drag.

Playwright's Chromium mouse emulates such a drag and decides whether one began a task after the first
move, which a page that hears the move at the next frame has not answered yet. It then decides no drag
began while the browser has begun one, the page hears no mouse event again until a drop nobody sends,
and a test whose drop should change nothing passes without its drop having been made. That passed
pivot.spec's report removals for weeks and failed v0.2.0-beta.2's release gate. `drag.mjs` presses
and moves over the DevTools Protocol, waits for the page's own `dragstart`, sends each drag event the
Protocol hands back, and waits until the page hears the pointer again, so a drag that did not begin
is said rather than read as a refusal.

Two guards keep it so: the spec lint refuses `dragTo` and `page.dragAndDrop`, and the fixture makes both
throw and counts every `dragstart` a page hears, failing a test whose page began a drag `drag.mjs`
did not drive.

## Touches

A phone's touch is driven by `phone(browser, viewport, path)` in `touch.mjs`, over the DevTools Protocol. Chrome takes such
a touch wherever it is said to be, past the edge of the screen too, and says nothing. Two guards hold a test to what a
finger can do (ADR-0451, the hunt of 2026-12-29 begun at 21:51 UTC):

- **A touch off the screen is refused**, wherever a test sends it from: every context the harness makes judges
  `Input.dispatchTouchEvent` and the page's `touchscreen.tap` against the window's size. A place read while the page was
  still being panned is most often such a point.
- **A cell is tapped only once all of it is on the screen.** After a tap Chrome pans the page to show the rest of the cell, some
  15 to 100 ms later, and what the tap opened follows a frame after that. A place read in between is not where the thing
  comes to stand, and neither is it a sign of rest that the thing is inside the screen: it is so before the pan as well. Bring the
  cell there with `bring(row, column)` before the tap, as a finger does, and nothing pans after it.

## Reading pixels

A picture says what the browser put on the screen, and nothing else does. It is also the
reading most exposed to things no requirement is about: a layer composited at a fraction of a
device pixel, a blend rounded one way on one path and the other way on the next, a render that
arrived between two pictures. So:

- **What the grid decided to draw is read from the DOM, or pinned in layer 2:** the generated
  CSS, the style attribute, `getComputedStyle`. A colour token, a class, a width the grid wrote
  are decisions, and their values are exact.
- **Pixels are read only where what is painted is itself the requirement:** matching Excel's
  pixels (a line's device pixels, a dash pattern), a layer that hides or shows another, a blend
  the browser makes.
- **Read where the boundary lies on a device pixel.** A device pixel an edge cuts through is a
  blend of both sides. `offDevicePixels(box, scale)` in `pixels.mjs` names the edges of a box
  that are not on the device pixel grid; a test reading at an edge checks it first and fails
  there, saying so. `acrossEdges` and `edgePixels`, which read across a box's edges, refuse such a
  box themselves. A page lays its grid wherever its own content puts it, often a fraction of a
  device pixel off (`/wide`'s rows start at 471.875 CSS px), so `onDevicePixels` moves the page
  onto the grid first: it offsets the body by the fraction, through `alterPage`, which lays
  nothing out again and is undone when the test ends. A paint is read on the pixels a box covers whole (`wholePixelCentres`),
  through a region grown out to the device grid (`onDeviceGrid`), so each pixel of the picture
  is one of the page's.
- **The one allowance for rounding is `paints(pixel, exact)`, with `blend`.** A channel whose
  exact value lies between two bytes is painted as either of them, and no other: ticket 92's
  rule, 78.53 exactly, came out 79 on a pinned cell and 78 beside it. A whole exact value admits
  only itself. Two paints that ought to be one paint are compared with each other exactly, not
  through this; that is how ticket 92 found its defect. A new test that decides a colour is
  right uses `paints`, not a tolerance of its own.
- **Text is antialiased, so a text colour is read from the cascade.** A glyph's pixels mix its
  colour with the ground at whatever coverage the rasteriser gave them, and none need be the
  colour itself: the most inked pixel of MudBlazor's Roboto, light on its dark palette, came 99%
  of the way to the colour and stopped in CI's Chrome, where a local Chromium painted one whole
  (2026-10-10). A glyph's pixels say only which of a few candidate colours the text is painted
  in: the one its most inked pixels lie nearest (`presentation.spec.mjs`, `pivot-live.spec.mjs`).
- **Two pictures of one thing are taken with `stillPictures`.** A mark the test sets draws the
  subject each way, through a stylesheet laid over the page with `alterPage`. It waits for the
  circuit to be quiet, and it takes every picture again when anything but the mark changed the
  document, or anything scrolled, between the first mark and the last picture; a page that
  never holds still fails the test, naming what changed. Playwright's own preparation for a
  screenshot — the caret made transparent with an inline style on every field, then put back,
  which leaves `style=""` behind — is not counted. `pixelsApart` compares the two.
- **When the question is where the ink stands, draw both pictures in black on white.** A
  comparison is only as strong as the contrast it reads: under half a pixel's shift, an edge
  pixel of #424242 text on white moves by about 95, under DC-48's threshold of 96 (found on
  `claude/exsheet-cell-format`, 2026-10-02).

## Before a new or changed spec goes in

A test that passes once has passed once. **Run each test you wrote or changed three times over,
on one host, before it goes in** — that test alone, picked with `--grep` or `file:line`, not the
whole file, headless and on a port of your own on this Mac (see "Two checkouts must not share a
port" below). The rest of the file, the other host and Edge are left to CI's `browser-repeat`
below (decided with the user, 2026-10-17: whole files on both hosts took an hour a host):

```sh
export EXGRID_HEADLESS=1 EXGRID_BASE_URL=http://localhost:5411
npx playwright test harness-reading.spec.mjs --grep "circuitQuiet refuses" --project=chrome --repeat-each=3
```

`--repeat-each` runs every test of the file that many times, each repetition in a worker of its
own, so each boots the app once as a file does. A test that fails one time in five fails in CI
one run in a few, on a branch that did not touch it. `retries` stays 0 (ADR-0026): a retry
would make that failure invisible, not rare.

CI does the same for a pull request. Its `browser-repeat` jobs run the spec files the pull request adds
or changes three times, against each host on Chrome and on Edge, until each has passed that as it stands
(ADR-0056 rule 4, notes of 2026-10-02 and 2026-12-25). A push repeats those that differ from the newest
commit whose repeats passed, on its own branch or on the nearest one it stands on: a run that the next
push replaced, or whose repeats were red, leaves its files to the next. They take the files themselves,
not those that import a helper the pull request changed: the full run covers those. A push with nothing
left to repeat starts none of these jobs, and says so in the summary of the `changes` job. Up to three
runners a host share the files (`repeat-shards.mjs`, ADR-0920 section 9), cut as the hunt's shards are,
below; a host that has no test in them has none.

### Every repetition counted, and the daily hunt

`counted-run.sh <repeat> <arguments…>` runs `npx playwright test <arguments…>
--repeat-each=<repeat>` and fails unless every test Playwright lists for those arguments ran that
many times, writing the count to the job's summary (ADR-0220). `browser-repeat` runs through it, and
so does the daily hunt, `.github/workflows/hunt.yml`, which gates nothing:

- **The hunt** runs all of layer 3, each test ten times, on the hosts its tag names in Chrome and Edge, in
  three shards each, every one in four lanes (ADR-0220 §4, ADR-0920). A failure it finds is a defect to record and fix (§3), never one
  to re-run. A shard is a list of tests, chosen by `shard-files.mjs` from Playwright's own listing and
  handed to it as `--test-list`, never Playwright's `--shard`: that one cuts the tests after
  `--repeat-each` has multiplied them, and the hunt's first run took a third of a shard's repetitions
  that way, which `counted-run.sh` refused. A file's tests stay in one shard, except where the file deals
  them out (`test.describe.configure({ mode: 'parallel' })` at its top): those go round the shards one at a
  time, among them the differential test's, each of which takes 15 to 30 seconds on the Server host. Each job
  stops its run with `--global-timeout` about half an hour before the job's own limit, and
  `counted-run.sh` writes the time each spec file took to the summary, so a shard that outgrows its job
  says which file took the time. To see what a night's shard took, with the seed that night's run drew
  (its run id):

```sh
EXGRID_HOSTING=server EXGRID_SHARD=2/3 EXGRID_DIFF_SEED=<run id> node shard-files.mjs
```

  `counted-run.sh` hands a spec file named on its command line to Playwright as that file alone:
  Playwright reads a file argument as a pattern, so `pivot.spec.mjs` would also run `script-pivot.spec.mjs`.
- **The widened run** runs it once more, slowed (§5): `EXGRID_RTT_FLOOR=<ms>` makes the latency
  proxy add that round trip to every chunk, on top of what a test sets, 0 included, and
  `EXGRID_CPU_THROTTLE=<rate>` makes every page the fixture's contexts open run that many times
  slower, through DevTools' CPU throttling. Either works on a run by hand too:

```sh
EXGRID_HOSTING=server EXGRID_RTT_FLOOR=150 EXGRID_CPU_THROTTLE=4 ./counted-run.sh 1 sheet.spec.mjs --project=chrome
```

A pull request that changes the workflow, `counted-run.sh` or the proxy runs one small file through
every job of the hunt instead, so the jobs are seen to count before they are trusted to hunt.

### A failed test carries the Input Journal

A test that fails attaches `input-journal.json` (ADR-0240 section 10), read as the test ends, before
anything navigates away. `script` holds, for every grid on the page, its root's id and the last 512
entries of its script's journal: each input numbered, each call to the core and whether it was replied
to or failed, each input held and let go, each hold, each number the stamp answered, and each change of
the Settled Mark, stamped with the wall clock. `core` holds the Server host's lines for the same test
under `ExGrid.InputOrder`, written at Debug to the host log: each number received, started, finished,
voided and answered. On WebAssembly the core runs in the page and logs nothing (CON-8), so `core` is
empty there and the script's calls and replies are the record. A passing test attaches nothing.
`input-journal.spec.mjs` reads the journal from a grid that passed, to pin what it says.

### A page that stopped answering says what its browser was doing

A test that timed out on a page that no longer answers prints `hung-page` lines in the run's output: one
for the main thread of each of the browser's processes, and one for every other thread that was awake or
used the CPU, over one second (`browser-processes.mjs`, read from `/proc`, so on Linux alone). A renderer
whose main thread is at `R`, with some hundred ticks, was at work, and one at `S` with none waited for
another thread or process. Then the harness ends the script that holds the page, and the last line says
whether the page answered again. If it did not, no script held it: it stood still in the browser's own
code, and the lines before are all there is to go by.

## What a test shares with the rest of its file

A spec file boots the app once; every test in it mounts its page afresh (ADR-0056). Booting
was most of a test's time — 1.65 s of about 2.3 on WebAssembly — and it bought an isolation
nobody had asked for. What that means when writing a test:

- **The file's first navigation boots the app at the index, `/`. Every `page.goto` after it is
  an in-app navigation (`Blazor.navigateTo`) through the index,** so the page and every grid on
  it are new for every test. The document, the .NET runtime, the grid's JS module and the DI
  singletons last for the file, and on the Server host the circuit does. `page.reload()` is a
  real reload. The next spec file gets a new browser context.
- **The harness puts back what it owns:** the viewport, the permissions a test granted, the round
  trip, the pointer (to the corner), the scroll, the text selection and where the next Tab
  starts.
- **Anything outside the test's own grids is changed through `alterPage`:** a global, a
  listener on `window` or `document`, the head, `body`, `<html>` or `#app`. That includes the
  grid's parent, which is `#app` on WebAssembly and `body` on the Server host, and anything put
  beside the grid, which Blazor does not remove when it leaves the page. The change returns the
  function that undoes it, and the harness calls it as the test ends:

  ```js
  await alterPage(page, () => {
      const write = navigator.clipboard.write;
      navigator.clipboard.write = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
      return () => { navigator.clipboard.write = write; };
  });
  ```

  `watchNextKey` does this for its listener. **The harness checks the rule:** back at the index
  after each test, the document's markup, the rules in its stylesheets and the globals on
  `window` must be what they were when the file booted there, and the Clipboard API, the timers
  and the other natives in `fixtures.mjs`'s list — read as a caller reads them, so a stub on
  `document` counts as much as one on `Document.prototype` — must be the ones the app booted
  with. Both readings are taken once every stylesheet the document links has loaded — on
  WebAssembly the packages' stylesheets are rendered into the head after the app boots, and a
  `<link>` joins `document.styleSheets` only when its file has arrived. The `modulepreload` links
  that Vite's loader leaves for a module imported late (ADR-1024) are not compared. A difference fails the
  test by name: "nothing left outside the test's own page". What it
  cannot see — a listener on `window` or `document`, a timer or an observer left running, a
  native outside the list — is held by the rule alone.
- **A test gets a document of its own** — a context of its own, every navigation real — with
  `test.use({ freshDocument: true })`, for a test about loading itself (A11Y-20's prerender,
  BIG-7's time from a load), and with `viewport: null`. A test that calls a method whose effect
  outlives a navigation — `addInitScript`, `route`, `emulateMedia`, `setExtraHTTPHeaders`, a CDP
  session and the rest of `fixtures.mjs`'s list — makes the page its own from then on: its
  navigations are real, and its page is not handed on. So does `page.reload()`, and a navigation
  away from the app's origin. A test whose `use` asks for context options other than the
  viewport's — a colour scheme, a locale — gets the app booted afresh in a context made with
  them.
- **A page is not handed on** after a test that failed — in its body or in the harness's own
  checks as it ends — left a key or a button held, or whose console reported an error. The next
  test boots.
- **The console record is still per test.** What the app says while booting is the file's first
  test's. What a page says as it is disposed — then, or in the two frames after — is the test's
  that mounted it: the harness leaves the page inside that test's teardown. Anything said between
  two tests is the next one's, on the Server host's log as in the browser's console, and so is
  what a file's last page says as it is closed.

## What it asserts

- `scrollbar.spec.mjs` — the Scrollbar Gutter: the Focus is never behind a bar, at
  DPR 1 / 1.25 / 2, with the platform's bars and with forced classic bars. Those scales
  are CDP's. Playwright's default viewport pins every page at DPR 1 whatever the OS is
  set to, so none of those tests sees the OS scale. The VZ-14 block turns the emulation
  off (`viewport: null`) and refuses to pass unless it is on Windows, at a fractional
  DPR, with bars that occupy layout. Anywhere other than Windows it is skipped by name.
- `features.spec.mjs` — the interaction surface on `/features`, with real keys and the
  real clipboard: the editor's two states (ED-2/3/4), both clipboard formats and the
  refusals (CP-1/3/4/5/6/10/14), a refusal announced by the grid's live region in the
  built-in words and again when repeated (A11Y-16, ADR-0203), the keys the grid must not take (KB-15), one
  tab stop, its Keyboard Field's on a grid that edits, with the ring drawn from the root's
  mark and no column's ▾ reached by Tab (A11Y-4, KB-12, ADR-0080), instance independence
  (DOM-4), header-click sorting
  (SR-1). And on `/cells`, entering a cell by key (ADR-0037): Space
  into a cell with several actions, the arrows choosing and Space firing once, Enter
  never firing (KB-20/21/22); Space putting the caret in a Template's own field and
  Escape bringing the keyboard back (KB-23/24); a held Space firing once (KB-26);
  Shift+Tab from after the grid landing on the root with buttons on the page
  (A11Y-17); the chosen action outlined under forced colors too (UX-14).
- `excel-keys.spec.mjs` — Excel's editing keys on `/features`: Ctrl+Z / Ctrl+Y /
  Ctrl+Shift+Z reaching the page's undo stack (KB-39), Delete's Clear Intent (ED-24),
  Backspace's empty editor (ED-23), Ctrl+D / Ctrl+R taken (CP-24), the keys staying the input's own inside the editor, and — on `/cells` —
  a display-only grid leaving Delete, Backspace, Ctrl+Z, Ctrl+D and Ctrl+R to the page (ED-25).
- `write-lands.spec.mjs` — a write lands as the user entered it (ADR-0142, rewritten 2026-10-07;
  LV-11 to LV-14, LV-17) on `/features?upstream=1`, where F9 moves the first five rows' Notional as
  a live feed would. On both hosts, at 150 ms on the Server host: a commit over a cell that changed
  under the editor landing, with the Overwrite Notice in its live region naming what was seen and
  what was replaced (LV-11, LV-21), Escape writing and telling nothing, and a change to another cell
  of the row telling nothing (LV-11); a Ctrl+V pressed straight after F9 pasting where it was aimed, under the same order
  (LV-13, LV-14). On the Server host only, where a gesture can be taken before F9's render comes
  back: an Action press acting on its row as F9 left it (LV-12); a Ctrl+Enter fill, a fill-handle
  release, a Delete, a Ctrl+R and a Ctrl+D whose source F9 moved landing (LV-13); a commit whose
  opening key was taken before F9's change landing, the change before the open not compared
  (LV-11). `5` Enter ↑ Ctrl+V and `1` Enter ↑ `2` Enter, typed at once, land on both hosts, the
  Server host at 0 and at 150 ms, with no notice (LV-17). On `/features?upstream=1&rowkey=1`, where
  F8 amends the top row's Notional past every other, under a sort by Notional: the editor going with
  its row out of view without a scroll, still holding the keyboard, and Enter landing on that row
  (ADR-0011's note of 2026-10-07, LV-20). Each race reads what the page showed at the gesture
  first, from a capture listener ahead of the grid's, and says so by name if the change had
  already been painted.
- `copied-range.spec.mjs` — the Copied Range (ADR-0170, CP-26 to CP-32) on `/features`: a copy
  outlined with dashes that stand still, read on the top edge of the Selection's outline as ink and
  ground where it was solid before the copy; the real `clipboardchange` dropping one grid's outline
  when the second instance copies, and the second's when a page script writes; Escape taking the
  outline and leaving the keyboard on the grid, a Ctrl+V leaving it; under `?upstream=1`, F9
  keeping the outline over a replaced row's Trader and dropping it over its moved Notional; and, in
  a document of its own with `ClipboardChangeEvent` removed before the grid attaches, no outline
  while the copy still lands; and on `/sheet`, with and without `?chrome=mud`, the dashes in the
  colour of the Sheet's outline — Excel's green where nothing names it. A script's write waits for
  its own `clipboardchange` before the next copy, so its event cannot be taken for the grid's.
- `find.spec.mjs` — Find (ADR-0055), **run once per Chrome** on `/features`: Ctrl+F taken
  from the browser and the keys typed after it landing in the panel's field, Enter and
  Shift+Enter stepping, a match beyond the painted rows revealed,
  Escape handing the keyboard back, a capital and a
  Shift+Enter typed straight after Ctrl+F keeping their meaning, Ctrl+F in the find field
  selecting its text and in a column's popover opening Find (FD-1/3); the panel inside the
  grid's box, one per page, and Tab staying inside it (FD-8); Ctrl+F taken and nothing opened
  on `/cells`, which wires no search (FD-2); and Ctrl+F and Ctrl+H taken from the browser in the
  editor, doing nothing (FD-1).
- `popovers.spec.mjs` — the popovers on `/features`, **run once per Chrome**: the
  built-in one and `ExGrid.MudBlazor`'s (`/features?chrome=mud`), which must give
  identical outcomes (WR-5, FN-17). The three dismissals, a pointer-down keeping its own
  meaning (KB-17); `Alt+↓` opening the Focus column's menu (KB-28); every popover taking
  DOM focus by key or pointer (KB-29); the menu keys — arrows over the enabled items with
  wrap, Home/End, Enter/Space run, Tab closes (KB-30); the panel's Tab wrapping inside it
  and Enter in its value field applying what OK applies (KB-31 — under the Wrapper that
  is its own panel, a `MudSelect` operator whose list is an Inner Popup and a
  `MudNumericField`); every close handing the
  keyboard back to the grid (KB-32); the scroll container not clipping (UX-11); and the
  Context Menu (CTX-1, CTX-2, CTX-4). Under the Wrapper alone, its
  panel's Inner Popups (FN-21): drawn outside the root and disturbing neither grid, a
  pointer-down elsewhere closing the list or the calendar and the panel while keeping its
  meaning — and under `ModalOverlay` (`/features?chrome=mud&modal=1`) only the popup —
  Escape closing the popup first and the panel next, and the keyboard back on the grid after
  a choice and Apply. Under both Chromes, a menu taller than its grid stays inside the
  grid's box and scrolls (UX-11, ADR-0040), and a grid that goes while the keys after
  Alt+↓ are still waiting for its popover leaves nothing running to throw from a later
  frame (ADR-0010, CON-2).
  A controlled Consumer leaves its key-collection answer pending: the hand-back cannot complete
  until that answer, whether focus was returned or another control kept it. This pins the ordering
  without a latency guess; a caller may then remove its frame and clear its queue.
  Passing keys out of a closing grid hands the held keys to its frame before later keys or a focus
  departure can overtake them, even while the leaving Escape's own answer remains pending.
- `page-follow.spec.mjs` — the page following a move (ADR-0204, KB-45) on `/cells` in a window
  shorter than its grid, on a grid that edits and a display-only one: the arrows bringing the Focus
  in at the window's bottom edge, a cell already in the window moving nothing, a range extended past
  the fold followed by its far end, a resize moving nothing, and the editor opened on a cell above
  the window brought in at the top edge. And SRV-5's scripted-focus cases, with 150 ms on the Server
  host: a column menu's opening focus on `/features`, under either Chrome, and a Note's request on
  `/cells?second=1`, each on its way while another grid is pressed, the other grid keeping the
  keyboard; and the Note still taking it through `HandKeyboardToAsync` when nothing is pressed.
- `stripes.spec.mjs` — Row Stripes on `/stripes` (ADR-0038), read as painted colours
  from a screenshot rather than as computed styles: a pinned and a scrollable cell of
  one striped row paint the same ground, and the stripe moves with its row (UX-15); a
  group or total row's ground and a Cell State's paint over the stripe, the roles still
  count in the parity, the overlays paint above it, and forced colours paint none
  (UX-16). A group or total row is one tint deep on its pinned and its scrollable cells
  alike, at the token's shade, and the hover band reads the same over both (ADR-0024).
- `marks.spec.mjs` — Row Marks on `/marks` (ADR-0043), 10⁶ rows through
  `GridSource.Fetch` with a mark adapter: after "mark all", rows scrolled to far away
  paint ticked (MK-6); a filter keeps the marks and the count names those outside it,
  and widening it back shows them ticked (MK-7); Space in the Mark Column brings a
  mixed block into line and unmarks an all-marked one (MK-1); an action over a mark whose row was deleted
  elsewhere reports it as gone.
- `presentation.spec.mjs` — the presentation contract, measured: inline Geometry
  Tokens beat the supported override routes (UX-2), and painted geometry on `/density` equals each preset's Grid Metrics after every density
  change — rows, header band, spacer, Selection and Focus (UX-3/ST-3) — with no
  `ResizeObserver` loop through density changes and window resizes, heard as `error` events
  on `window`, which Chrome does not send to the console (CON-4), Visual Tokens recolour from
  an ancestor (UX-5), nothing under the Viewport animates (UX-6), forced colors keep every
  Cell State and Row Kind tellable without their grounds, each required on `/cells` (UX-7), a cell's
  message painted in the error colour for an Error cell alone, and as a description in the header's text for a
  Stale, a Missing and a Modified one, on `/cells?messages=1` (ED-17d), a Stale or
  Error state outranks a theme's tone colour on `/tones` (ADR-0006/0029), the Modified mark a
  triangle in the corner alone, in its token's colour, a pinned one still sticky (UX-20), the dark
  scheme stays readable (UX-8), the LTR island inside an RTL page (DIR-2), an Arabic value
  reading right to left inside its unmoved cell (DIR-3), the
  editor's box is the cell's (ED-9), the runaway auto-scroll stops (SL-14/15), the
  Blazor error UI never shows (CON-5), and every class painted under a root — watched from
  `/features`, `/cells`, `/tones`, `/stripes`, `/marks`, `/appearance` and `/sheet` while their
  states are put on — is one ADR-0029 names, stable or internal, in full, by the beginning a family
  shares, or as one of the classes a Sheet's appearance is painted by, read from the ADR (UX-4). A class
  nothing names fails it by name. What the walk does not put on, layer 1 holds: every class the core's
  source writes is one the ADR names (`packages/core/test/class-names.test.ts`).
  The Copied Range (`ex-copied-range`) is reached only in a browser with the `clipboardchange`
  event — the installed Chrome and Edge from 143. In a browser without it, Playwright's own
  Chromium and WebKit among them, the walk says so in an annotation and goes on.
- `virtualisation.spec.mjs` — the large-data criteria at the Definition of Done's own
  scenario, `/wide` at 10⁶ rows × 100 columns (§12): the far corner reached and painted
  (BIG-1), the same element count at 10³, 10⁵ and 10⁶ rows (VZ-1, BIG-2, DOM-1 —
  `/wide?rows=N`), the first and last rows painting their own data there and back
  (BIG-5) — and a scroll to the end made in the very task the grid stops being busy, before
  the Layout Ceiling can have been heard, not undone by the ceiling's re-anchoring (BIG-5,
  ADR-0053) — Ctrl+A over 10⁸ cells as one rectangle with the next key answered (BIG-3),
  and at most one interop call per scroll frame, counted over CDP by breakpoints that
  never pause (PF-1); the cells in the DOM exactly the painted rows × (pinned + the
  scrollable columns the readable width reaches), recomputed from the declared widths at four
  offsets (DOM-3); and the Pinned Columns present and at the left edge in every render of a
  fling across both axes, flung until a render in its middle has been seen rather than for a
  count of frames, and once it settles (FN-6).
- `memory.spec.mjs` — on `/lifecycle`, a grid mounted and disposed fifty times leaves the
  browser's node and listener counts where they were (MEM-2), and a dispose takes the
  Script grid's and its Blazor adapter's listeners off the root (MEM-4). The ten-minute soak (MEM-5, with the
  managed heap for MEM-6) runs only with `EXGRID_SOAK=1`:
  ```sh
  EXGRID_SOAK=1 npx playwright test memory.spec.mjs
  ```
- `harness.spec.mjs` — the harness itself (ADR-0056), in pairs whose second half skips itself
  when the first has not run: a spec file boots once, at the index, and the next test mounts a
  new grid on the same document; what a test changed through `alterPage`, the permissions it
  granted, the viewport it set, the round trip, the key it watched, the pointer it left, the page
  it scrolled, the text it selected and where it left the keyboard are gone for the next; a
  native stubbed on its prototype or its instance, an element left in the head, an attribute left
  on the grid's parent, a rule inserted into a stylesheet and a global left on `window` without
  `alterPage` are each named, and the next test has a document of its own; a test that fails —
  in its body or in its console — or leaves a key or a button held hands no page on;
  `freshDocument` loads the page for real.
- `harness-reading.spec.mjs` — the harness's tools for reading the page: `circuitQuiet` waiting
  out a 300 ms round trip so a move is there to read at once, where read straight after the key
  it is not, returning at once on WebAssembly, refusing a window the keep-alive pings could
  block, and naming the chunks that kept a busy wire from going quiet; `stillPictures` taking
  every picture again after a change made between them, failing with the change named when the
  page never holds still, and not counting Playwright's own write to the fields; `paints`
  admitting either byte of ticket 92's 78.53 and only the byte of a whole value; the
  device-pixel tools; and `browserProcesses` telling a page at work from one that stands still.
- `settled-mark.spec.mjs` — the Settled Mark (ADR-0220) read with no retry: off in the keydown on the
  Server host, back once the key's move is painted, changing once each way; twenty arrows typed at
  once over a 150 ms round trip, the Name Box read once straight after the mark; the offset after a
  reveal read once and unchanged three frames later; an edit opened by a key and committed by Enter.
- `differential.spec.mjs` — the Input Order's acceptance (ADR-0240 §8, ASY-8): for ExGrid on
  `/features` and the Sheet on `/sheet` (ExPivot joins once its races are fixed; ASY-8 says which are
  open), a sequence of presses, typed text and
  keys drawn from a seed is sent at machine speed and again one input at a time, each read once the
  product has settled, and the two readings must be equal. The seed and the steps are printed with
  each test. Fixed seeds run everywhere; `EXGRID_DIFF_SEED=<n>` adds one, which the Hunt sets to its
  run's id. A press is aimed only at a place no step moves, so no sequence scrolls or reorders what
  lies under it, and what is laid out above the grid keeps its height (a refusal written in a status
  line would otherwise move the grid); each run checks at its end that no target moved.
- `observational.spec.mjs` — the numbers that are recorded, never gated, into
  `metrics.json`: mount to first row at 10⁶ (BIG-7), the DOM with horizontal
  virtualisation on and off (DOM-5), the settle repaint and the frame intervals at both
  settings (PF-6, and BIG-6 as its "on" half), and a selection drag's cost per step
  (PF-7). Each one asserts only that it measured something.
- `measure-pivot.spec.mjs` — PV-21 and DA-17, recorded and never gated: ExPivot and the
  Snapshot over a million trades in a published WebAssembly build without AOT. That build
  must already be served, with the demo API server holding a million trades beside it,
  and every test skips itself unless `EXGRID_MEASURE=pivot`. It times the gestures on
  `/pivot?trades=1000000`, questions by their leaves up to the cap and past it, 1,000
  changes on `/pivot-live`, and reading Arrow on `/pivot-db` and a CSV on `/pivot-csv`
  (`EXGRID_MEASURE_CSV` names the file). Times are in the page's own clock, from the
  input to the frame after the answer, and every long task is collected.
  `verification/2026-10-01-linux-measure/results.md` says how it was run.
- `measure-live.spec.mjs` — LV-15's in-process half, recorded and never gated: 1,000 changes
  to a million rows on `/grid-live-local` (ADR-0141, D8), from the source's `Apply` to the
  frame that shows them, in a published WebAssembly build without AOT, against PV-21's 0.2 s.
  It skips itself unless `EXGRID_MEASURE=live`, and on the Server host. Timed in the page's own
  clock as `measure-pivot.spec.mjs` times `/pivot-live`'s 1,000 changes: the page's status line
  says how long `Apply` took, and the probe keeps the task that wrote it and the frame after.
- `measure-sheet.spec.mjs` — SH-19's circuit half, recorded and never gated: completion's
  keystroke-to-list time on `/sheet` on the Server host with 150 ms injected, as the list opens
  (`=S`) and as it narrows (`=SU`), and the same keys with no round trip for comparison. It skips
  itself unless `EXGRID_MEASURE=sheet`, and on WebAssembly. Timed in the page's own clock, from
  the keydown's `timeStamp` to the frame after the DOM change that shows the list for what was
  typed. Twelve runs of each key at each round trip; `EXGRID_MEASURE_RUNS=<n>` sets another count,
  which changes what is recorded. SH-19's recalculation half is CoreCLR's:
  `dotnet/tests/ExSheet.Engine.Tests`' `Measurements`.
- `mud.spec.mjs` — the Wrapper contract with a real Wrapper, `ExGrid.MudBlazor` on
  `/mud` (ADR-0030): painted geometry equals declared under the Wrapper's stylesheet
  and Roboto (UX-3), nothing under the Viewport animates (UX-6), the Focus outline
  keeps 3:1 against the surface in both palettes (UX-9), the Focus among several ranges
  taking its thin border in the Focus outline's colour, the primary, with no mapping of the
  Wrapper's own (UX-19, ADR-0008 of 2026-10-12), a theme switch re-renders no
  row (RR-1), the hover band follows the pointer in the hovered instance only (UX-13,
  ADR-0021's fifth entry), the Wrapper's editor fits the core's box and commits
  (ED-4), the loading bar shows only while loading, and the paper's corners never
  clip (UX-11's premise).
- `mud-app.spec.mjs` — the Wrapper against a Consumer's application, on `/mud-app`: an
  ordinary MudBlazor app with an AppBar, a Drawer, tabs, a dialog, a toolbar select and
  a light/dark switch (§23's proof-of-concept page). The WR-7 clauses that need no seam
  the Wrapper has yet to fill: a grid mounted in a hidden tab paints its declared row
  height and the right geometry once shown; a Drawer toggle resizes a `Stretch` grid and
  the painted columns and End's reveal follow, both ways; the two main-area grids stay
  independent (DOM-4); the toolbar's `MudSelect` never disturbs a grid; a grid in a
  `MudDialog` opens its popovers whole — inside the grid's box, scrolling where they do not
  fit — and the filter panel's Inner Popup stands above the dialog (ADR-0040). The
  positions paper is `Striped`: the stripe is the
  palette's table-stripe colour in both schemes, and a scheme switch re-creates no row
  (WR-6). The console rules hold across the app's own controls (WR-9). And `/features?chrome=mud` — the switch that runs `/features`
  under `MudGridChrome` so its tests can run under both Chromes (WR-5) — is shown to
  take (the Wrapper's editor appears) and to open the column menu.
- `navigation.spec.mjs` — the DemoHost's page index at `/` (docs/specs/row-inspectors):
  it lists every route the pages declare, read from their `@page` directives, so a page
  missing from `DemoPageList` fails by name; every page opens from it with a clean
  console, names itself in its navigation bar and links back; the Row Identity demo that
  used to be `/` is at `/identity`. It asserts nothing about the grid.
- `inspectors.spec.mjs` — row inspectors on `/inspectors` (docs/specs/row-inspectors,
  page A): an Action Column press opens that row's inspector, and **where the keyboard
  is afterwards** — inside the inspector, modal or floating, by click or by Space, with a
  handler that returns once the dialog is shown and one that awaits its result; once a
  modal closes, back where it was before the press — the grid's root only if it was there
  (ADR-0020/0037, KB-36). Floating inspectors: the same row
  brings its inspector to the front, a title-bar drag moves one, each closes alone. Row
  Marks open one inspector each, survive a sort, name the out-of-filter count, and above
  the cap of ten are refused by count (ADR-0043).
- `inspector-edits.spec.mjs` — changing a row from its inspector on `/inspector-edits`
  (page B), over a store that is one per process: an approval reaches the grid with no
  banner; a change elsewhere raises the banner, keeps the old values shown and disables
  the actions until reloaded; a deletion says so; an approval pressed while the news of a
  change is held back is refused by the store's version check; a note records the
  version it was written against. The page says whom the store is shared with, each host its own
  sentence (RI-22). On the Server host a second browser context approves and the first shows the
  banner.

- `sheet.spec.mjs` — ExSheet on `/sheet` (SH-18, ticket 18 of docs/specs/exsheet): Entries
  and Formulas typed and recalculated, F2 opening the Entry; Ctrl+arrow stopping at each
  block's end and Ctrl+Shift+arrow extending (DC-7); a column heading, a Row Heading and the
  corner selecting, with nothing sorted (DC-2/3); the Row Headings held at the left edge while
  the Sheet scrolls sideways (DC-3); the Name Box navigating, refusing an unreadable address,
  committing an open edit and handing an unreadable Formula back to its editor (DC-11); the
  Formula Bar and the Cell Editor agreeing after every keystroke and committing and cancelling
  once (DC-22); a row inserted by button and by the Context Menu keeping every Reference, one
  Ctrl+Z each; a row deleted, a column inserted and a column deleted by the Context Menu, with
  the References rewritten, a deleted target `#REF!`, the Selection left in place, and one
  Ctrl+Z restoring each (SH-5, ticket 13); the Linked Table reading `#GETTING_DATA` until its snapshot (SH-16); the
  application's changes refused while an edit is open — the page's buttons greying out while `99`
  is typed over C4 and Enter putting it in Plums' row; on the Server host, *Insert a row above row
  2* pressed on a 150 ms circuit before the button has greyed out, refused by name in the status
  line, and `99` still in Plums' row; the buttons following an edit opened by typing and by the
  Formula Bar and ended by a cancel and by a commit after a Reject; a Linked Table push taken while
  an edit is open (SH-29, ticket 26); an edit opened with F2, and one opened by a press into the
  Formula Bar, closing untyped when the Sheet is scrolled so far that the Window it pushes no longer
  holds the row — the keyboard back on the Keyboard Field, ↓ pressed the moment it is back moving
  the Focus, at 0 ms and, on the Server host, at 150 ms, the buttons offered again, and nothing
  written; and on the Server host at 150 ms, a character typed as the Window moves off an F2 edit
  keeping the edit with it, which Enter writes once the row is back in view (ST-2, ADR-0007's note of
  2026-10-11 as refined the same day: the browser says whether anything was typed); the Focus
  at XFD1048576 with the DOM no larger than at A1 (SH-2); Home, End, Shift+Home and Shift+End in
  Caret in the Cell Editor and the Formula Bar moving and extending the caret with nothing
  scrolled and the edit kept, which on macOS the listener answers (ticket 32).
- `format-keys.spec.mjs` — Excel's formatting keys on `/sheet` (ADR-0071, ADR-0050 item 14;
  ticket 51), with real keys: Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+5 and Ctrl+2 to Ctrl+4 each toggling the
  Focus cell, taken from the browser, one Ctrl+Z a press, and following the Focus cell over a range;
  Ctrl+Shift with `~ ! @ # $ % ^` applying Excel's Number Formats under en-US, `#` also without
  Shift as a UK layout types it (SH-42); with an edit open, Ctrl+U, Ctrl+B and Ctrl+Shift+$
  changing nothing, taken from the browser — no page opened — said in ExSheet's notice and in the
  page's status line, and the edit committing as typed (SH-43). The page's line under the Sheet
  reads the Focus cell's Cell Format back. The page's
  *Format selection as #,##0.00* pressed straight after Shift+ArrowDown on a 150 ms circuit, before
  the Sheet has heard the move, formats the extended range as one step (ticket 56). Over numbers
  showing `####`, Ctrl+I widens no column and Ctrl+U widens the one at the standard width, never the
  one sized by its grip, in the key's one step (the seventeenth Windows run's h7; ADR-0071).
- `sheet-borders.spec.mjs` — ExSheet's Borders beside Excel's (ADR-0071, DC-59, SH-46; ticket 49)
  on `/sheet?case=…`, the eleventh, twelfth and fourteenth Windows runs' set-ups, read in device
  pixels: Excel's thirteen line styles on a bottom and on a right edge, scrolled down the Sheet, at
  100% here and at 150% in `chrome-150` (case 9's table, the long dash 9 at both, as the fourteenth
  run's case 18 drew it); rows keeping their one height; a Fill over its four gridlines (case 4), a
  white Fill taking them away (case 5), two Fills meeting (case 6); at both scales, the gridline
  between two Fills taking the lower one's, and side by side the right one's (the fourteenth run's
  case 16, and `fills`), with a horizontal gridline, and a Fill over one, a single device pixel —
  which Chrome's software rasteriser, CI's under xvfb, drew two deep while the row's rule was 1.5
  device pixels at 150%, and a Mac's GPU never showed (ticket 99) — a double line's middle pixel
  showing the Fill beneath it in each
  arrangement (case 17, and `fills`), and medium dashed 9 on and 3 off with dashed 3 on and 1 off
  (case 18); a thick line over the Fill below it (case 10); the left cell's line drawn
  where both cells record one (the twelfth run's case 1); the Selection's outline lying on the
  gridline and a pixel outside the range on all four sides, over the outer lines, with the lines
  inside staying drawn over its shade (case 11, ADR-0008 of 2026-10-01); and a line on column A's
  left lying under the Row Headings' edge (the twelfth run's case 14); and the lines still on the
  device pixels with the Sheet moved a third of a pixel across and down. The case pages pin no
  column, as the run's workbook did not.
- `part-c.spec.mjs` — what Part C of the eleventh Windows run left (ADR-0071, "What was decided after
  Part C"; ADR-0090; ADR-0050 item 14; ADR-0016) on `/sheet?case=…`, read in device pixels: the
  Selection on the Paper (SH-54), Excel's outline and shade under both Chromes; and, with `?pin=`
  putting B2:C3 wholly in the Pinned Columns and across their boundary, the shade still multiplying
  there (DC-59, ADR-0206) — a black line inside it black, the shade `#C7C7C7` under the built-in
  Chrome and the primary mixed into white under `ExSheet.MudBlazor`, a Consumer's coloured
  `--ex-selection-fill` darkening a pinned Fill and leaving a pinned thick line black, column A's
  shade staying on it while the Sheet scrolls down and across, no tint under forced colors, the
  same pixels in the dark scheme; and the sub-pixel gate, five of the thirteen lines' Device Pixels kept
  with a pinned tint on screen and the page a third of a pixel across and down. Then the gridlines
  and column edges on Device Pixels (VZ-17), the Row Headings' edge, `####` filling its cell, and
  Ctrl+Shift+= and Ctrl+- (SH-53). The tests named DC-59 run at 150% too, in `chrome-150`.
- `sheet-paper.spec.mjs` — the Paper and the Ink (ADR-0071, SH-39, SH-40, DC-58; ticket 48) on
  `/sheet?case=paper`, under the built-in Chrome and `ExSheet.MudBlazor`'s, with `?scheme=light` and
  `?scheme=dark`: the Paper white and the Ink black in both schemes; a Font colour, a Number
  Format's red over a blue Font, a cell's, a row's and a column's Fill, read as recorded, the last
  two on cells that hold nothing; bold, italic, underline and strikethrough; the Headings and the
  Formula Bar dark in the dark scheme and light in the light one; the Selection, the Cell Editor,
  a Reference Outline and the pointed shade keeping their light-scheme look on the Paper, and the
  Formula Bar's References taking the dark scheme's; and `--ex-sheet-paper` and `--ex-sheet-ink`
  set by a Consumer changing the Paper and the Ink. The Focus among several ranges on the Paper
  (UX-19, ADR-0008 of 2026-10-12): one Device Pixel inside its cell in the Focus outline's colour,
  `#217346` under the built-in Chrome and the primary under `ExSheet.MudBlazor`, beside the Headings,
  a Pinned Column and the header and in the open, in both schemes; and the readings of 2026-10-12's
  three selections (R4) on a blank Sheet, the border, the white line between it and the gridline, and
  past the gridline the shade or the Paper, as R4 read them. And what fits (SH-41; ADR-0071, "Bold, and what
  fits") under both Chromes, on `/sheet?case=bold` and `?case=fit`, whose columns stand a hundredth
  of a pixel from where a number stops fitting in the Sheet's own Cell Metrics: a bold 12% `####`
  under its bold edge where the plain one shows; General fitting a bold number to the bold widths;
  an italic number not cut at either edge; each number shown painted whole, the cell as painted and
  with its ellipsis lifted and its clip moved out past the pixels pictured being one picture. (A clip
  lifted outright had Chrome paint the row's text in grayscale at 150%, where CI's Linux paints it
  with LCD antialiasing.) A bold 12% over its bold edge, in eight columns of one declared width, is
  painted whole wherever their edges fall on Device Pixels, at 100% and at `chrome-150`'s 150%:
  a number uses one Device Pixel of its cell's right padding (VZ-19, ADR-0090). Without it, where
  `system-ui` is DejaVu Sans, as on Linux, the column painted a pixel narrower than declared cut it
  to `1…` (ticket 18, 2026-10-10).
- `selection-look.spec.mjs` — UX-17/18/19: header rules, equal Focus/range edges beside
  Headings and pinned blocks, single and multiple ranges, the fill handle and forced colours.
  Heading-covered sides use the Heading Mark (D2); scroll readings await the circuit and frames,
  never a fixed delay.
- `heading-mark.spec.mjs` — the Heading Mark (UX-21, ADR-0008 of 2026-10-13), read in Device
  Pixels: on `/sheet`, under the built-in Chrome and `ExSheet.MudBlazor`'s, R4's shape of a range and
  a cell apart from it marks the Headings of their columns and rows with a line of two Device Pixels
  on the edge toward the cells, in the Focus outline's colour (`#217346`, or the primary), along each
  run's whole length and unbroken where two marked Headings meet, and the Headings between them not
  at all; a whole column marks its Heading and every Row Heading in view, and the corner every
  Heading, the pinned A's among them. On `/wide`, ExGrid's own header with no Theme, in `CanvasText`,
  which a Theme's `--ex-focus-outline` recolours and `--ex-heading-mark` overrides; a Pinned Column's
  part of the mark staying whole over its header while a scrollable column passes beneath it, and a
  scrollable column's mark passing beneath the pinned headers as the column does; the line kept under
  forced colors, in `Highlight`. On `/pivot`, under both Chromes, ExPivot's report header marked over
  the selected value's column and not over the pinned labels'. What the core decides — which Headings,
  which boxes, that no row renders for them — is layer 2's (`HeadingMarkTests`). D1 also reads
  ordinary/whole-axis shades, letters and the all-selected corner, Consumer tokens, both dark
  frames, and Group/Total Row Heading weights. D2 reads every bare-grid outline side at the header,
  in normal and forced colours at 100% and a real 150%, so the mark cannot double a covered side
  or become thinner than the other sides.
- `format-cells.spec.mjs` — Format Cells under the built-in Chrome (ADR-0071, SH-45, DC-60;
  tickets 52 and 56) on `/sheet` and `/sheets`: a popover inside the Sheet's box, opened from the
  Context Menu and Ctrl+1 (case 22) with the keyboard on its tab; the arrows switching the tabs; OK as
  one undo step; Escape setting nothing; a Custom code typed at full
  speed arriving whole, Enter as OK; Tab and Shift+Tab wrapping inside once its tab holds the
  keyboard, and on a 150 ms circuit on the Server host a Shift+Tab typed in the round trip before it
  does, once the menu has gone, held on the Sheet's root and dropped with the arrow behind it
  (ADR-0039, 2026-10-13); scrolling inside a small box and closing as a Cancel when
  the box shrinks below one row; and two Sheets each with their own. On a 150 ms circuit on the
  Server host, the page's *Format Cells…* pressed straight after Shift+ArrowDown, and the Context
  Menu's item chosen as soon as the menu opens on another cell, each open over the Selection the grid
  holds and stand when the move's notification lands (ticket 56). Over numbers showing `####`, OK
  with a Fill widens no column, and OK with Bold widens the one at the standard width, never the one
  sized by its grip, in OK's one step (ADR-0071, decided 2026-10-12; the seventeenth Windows run's
  h7).
- `format-cells-keys.spec.mjs` — keys typed while Format Cells opens (ticket 93; ADR-0050 item 16
  and ADR-0039, notes of 2026-10-01 and 2026-10-13), under both Chromes, at an 80 ms round trip on
  the Server host: a digit typed straight after a press on "Format Cells…", a press and the menu's
  removal, Enter on the item and Ctrl+1 reaches Format Cells once, read by a listener on the document
  for the keys that land on it, never an edit behind it; End typed straight after
  Enter or Ctrl+1 reaches its tabs, in order behind the digit; and on `/sheets` the keys held for
  one Sheet are never the other's, which types as ever afterwards (ADR-0018).
- `format-cells-mud.spec.mjs` — Format Cells under `ExSheet.MudBlazor`'s Chrome (ADR-0071, SH-45;
  ticket 53) on `/sheet?chrome=mud` and `/sheets?chrome=mud`: a MudDialog at page level, nothing
  of it inside the grid, opened from the Context Menu and the page's button with the
  keyboard on its tab (Ctrl+1 under this Chrome is `format-cells-keys.spec.mjs`'s); the arrows, Home and End switching the tabs; OK as one undo step, and
  Escape and a press on the backdrop each setting nothing; Escape in an open
  dropdown (Horizontal) closing only its list, and the next one cancelling; a Custom code
  typed at full speed arriving whole, Enter as OK; Tab and Shift+Tab kept inside; More Colours as
  MudBlazor's colour picker, read back through Format Cells; and, however it closes, the next
  arrow moving the Focus — from the page's button too, which MudBlazor would otherwise hand the
  keyboard back to. Two Sheets each keep their own last tab and get the keyboard back.
- `sheet-toolbar.spec.mjs` — the Sheet Toolbar (ADR-0100, SH-48 to SH-50; ticket 54) on `/sheet`
  under both Chromes: above the Formula Bar and outside the grid's root, Bold shown pressed over a
  bold Focus, a press that leaves the keyboard on the Sheet, every item greyed out while a cell is
  edited, a colour chosen from the list kept on the face, the page's own action, the toolbar as one
  tab stop, Excel's KeyTips (SH-52) and Ctrl+F1 (SH-51). Over numbers showing `####` (ADR-0071):
  as decided on 2026-10-12, Bold and Italic widen no column, Underline and Strikethrough widen the
  one at the standard width, never the one sized by its grip, each taken back by one Ctrl+Z, and the
  Font Colour face and a colour from its list widen the column at the standard width as Excel's
  Home tab button does (decided 2026-10-14), through `SetCellFormatFromFocusAsync`; each colour and
  its width are one undo step. Ctrl+Z typed straight after a Font Colour choice, while its list
  closes at a 150 ms round trip, takes both back too. `SetCellFormatAsync` keeps the rule of
  `Font.Color` through COM and widens nothing for a colour. The Fill Colour face widens nothing,
  as the fourteenth Windows run's Fill Colour button did not (case 7). That nothing widened is read
  after `circuitQuiet()`.
- `declarations.spec.mjs` — the declarations of ADR-0050/0051/0057 (§26) as ExSheet makes them on
  `/sheet`: completion under the built-in Chrome and `ExGrid.MudBlazor`'s (`/sheet?chrome=mud`)
  — the list inside the grid's box, ↑/↓, Tab, Escape, ←/→ with the list open, `=SS` completed
  at the reported caret, from the Formula Bar too (DC-17/31); Point by keys, Shift+arrows, the
  mouse, F2, mid-text, from the bar, a press in the bar's text keeping its caret and ending
  pointing (DC-19/31/34); DC-20 and DC-28 with 150 ms on the Server host; F4 cycling the
  Reference at the caret in a cell and in the Formula Bar under both Chromes, mid-text, over a
  selection and a selection only touching References (`+` in `=A1+B1`), while pointing, left to the browser with no edit open, and in a burst and twice
  before the caret is placed with 150 ms on the Server host (DC-45); the Reference Outlines —
  `=A1+B2:C3` outlined once each in two colours across the pinned boundary, `=A1+A1` once, `=` ↓ ↓
  dashed in the first colour and solid once an operator follows, gone on Escape and on Enter
  (DC-46); the Linked Table's columns a Formula reads outlined in the positions grid, over all
  its rows, in the colour class the core gave them, once each whatever the Formula's casing, none
  for an undeclared table or column, gone on Escape and on Enter (SH-31, DC-50); the fill handle
  dragged — series, References shifted, a refused pattern, the edge auto-scroll, the Selection
  after (DC-13/27); a block from the real clipboard spilling (DC-8); a copy inside the Sheet
  shifting References, and what the paste receives of the `data-ex-grid="invariant"` marker on
  both copy routes (SH-14/DC-33 — recorded in `metrics.json`); Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z
  with and without an edit open, and the positions grid, which declares nothing, leaving them
  to the browser (DC-30); grips without the menu button (DC-36); the positions grid keeping
  ExGrid's own behaviour beside the Sheet (DC-25).
- `f4-enter-mode.spec.mjs` — what run 18a read of Excel's F4 and Enter mode
  (`docs/specs/exsheet/run-18/f4-enter-mode.md`), typed into `/sheet` at machine speed: F4 leaving a
  caret where the caret stood at the text's end — after F2 in the bar, after ←, → — and selecting
  where it stood inside the text — a digit typed there, a press in the text — (ADR-0051, answers 1
  and 2); `=` then Ctrl+↓ and
  Ctrl+Shift+↓ pointing at the column's data edge (answer 5); Shift+Home extending a pointed range
  and pointing from the edited cell (answers 3 and 8); and Shift+↑ and the Primary Modifier's arrows
  committing `abc` and moving or extending the Selection (ADR-0010, ED-2; answer 7).
- `reference-text.spec.mjs` — the coloured text in the editor (ADR-0057) on `/sheet`, under the
  built-in Chrome and `ExGrid.MudBlazor`'s (`/sheet?chrome=mud`, the Sheet on the Wrapper's paper
  with its stylesheet): a burst of typing with 150 ms on the Server host,
  sampled every animation frame in the page, never showing transparent field text over a layer
  that differs, nor a highlight over characters other than those the core named for it, nor one
  over a hidden layer, and the colours back once it pauses; on both hosts the colours following
  each keystroke typed one at a time (SRV-2), the layer's text one run and three References in three colours over it, read off
  the highlights the listener registered (ADR-0057, note of 2026-10-01); only the surface the edit is in coloured, the
  other plain, as in Excel: an edit opened by F2 or by a press into the Formula Bar coloured there
  before anything is typed, and the colours following a press from the cell into the bar and back;
  the caret and a selection drawn by the field; an IME composition through CDP drawn by the field
  while it lasts, no highlight left over the layer then, and the Reference coloured again when it
  ends (DC-47); the Mud Cell Editor still showing the
  layer's text with the Wrapper's stylesheet taken away; the Reference Point is writing on a grey
  ground after `=SUM(`, in the cell and in the bar, none after `=` ↓ ↓, and a `5` typed after
  pointing following the Reference (ADR-0051); a Formula longer than
  either surface, at both ends, the layer's line scrolled with the field, its font, padding and
  spacing the field's, and the two drawings of the text the same picture (DC-48); and the same
  comparison, at its own threshold, finding a layer drawn half a pixel out either way, in another
  font, or with other letter spacing.
- `sheets.spec.mjs` — two ExSheets on `/sheets` (ADR-0018, SH-13): typing, Formulas, the
  Name Box, the Formula Bar, completion, the pointing outline, the Context Menu and each undo
  stack stay with the Sheet that has the keyboard, and each Sheet's Linked Table columns are
  outlined only in the grid its page wired to it (SH-31, DC-25). Each Sheet colours its References
  under highlights named for it, which its own stylesheet paints, and gets its colours back when the
  keyboard returns after the other has coloured its own (ADR-0057's note of 2026-10-01): with one
  shared name the other's registration would have replaced it.
- `pivot.spec.mjs` — ExPivot on `/pivot` (§29, docs/specs/expivot), **run once per Chrome**:
  ExPivot's own markup and `ExPivot.MudBlazor`'s (`/pivot?chrome=mud`), found by role and name,
  which both give the same. A field dragged from the list of fields onto an Area with the
  browser's own drag and drop, an entry dropped before another, back onto the list or onto the
  report (PV-10), each removal counted once the report shows it, before the next drop (a drop made
  while a question is out cancels it, and the layout it was for is never raised, ADR-0066); report
  removal following Defer Layout Update, an unused field and a details grid
  changing nothing, and Escape cancelling the drag and its removal indication;
  the `−` button collapsing an Item with the Focus kept, and a double click on its label
  collapsing and expanding it over a 150 ms round trip with the Focus kept (PV-13); a double click on a value
  opening a tab at the report's foot, titled by the cell and holding the trades behind it, with
  the keyboard on the tab, a second tab beside it, and closing them; a dialog when the page asks
  for one (`?details=dialog`), taking the keyboard, inert behind it and closed by Escape; and the
  page taking the trades itself (`?details=page`) with neither opening (PV-14, DC-63); the
  keyboard into a field's menu and back to its entry, a menu dropping down under its entry as
  wide as the pane, and a command moving the field (PV-11); a press on the report or a pane caption,
  and focus moved to the report or search, dismissing a Field List menu without taking the keyboard
  back; Escape after a press on a disabled item or frame padding; the opener still toggling and
  another entry opening its menu; a menu dismissed and reopened behind 150 ms keeping its keyboard;
  and Field Settings left standing by a report press (PV-11); the Pivot Toolbar above the report — the
  report filter band on its left, Layout and the pane's toggle on its right, no Refresh for the
  bundled source (PV-30) — the band filtering, and its Filter… opening under the Pivot Toolbar over
  the report and closed by a press on the backdrop, the keyboard back on its button (PV-12); the
  Layout menu over the report, its current choices marked, a no-op disabled, Escape and a choice
  giving the keyboard back to Layout (PV-30); the heading's close icon still reachable in a narrow, short pane with its body scrolled
  and a panel open, following its opener at zero and nonzero scroll offsets and keeping its last
  action reachable, closing through the same binding; opening focus awaited before a report press
  or body scroll under a 150 ms round trip; Month, declared as the month of the trade date, moved
  to Columns and painted `Jan` to `Sep` in the calendar's order, and `1月` to `9月` in the Japanese
  words (ADR-0060); and, once rather than per Chrome, since it does not depend on one, the code the
  page shows under "The code" equal to the regions of its source it is read from (PV-20). Where the keyboard goes when the dialog or a tab goes (PV-39, DC-62,
  ADR-0070): Escape in the dialog's grid closing the grid's Context Menu first, then the dialog, and
  held, closing it once, its repeats leaving the report the keyboard (KB-44); however the dialog
  closes — that Escape, Escape on Close, Close, the backdrop — the report's grid holding the
  keyboard again, its arrows moving its Focus; Escape in a details tab's grid closing nothing and
  releasing Tab (KB-8); the selected tab closed handing the keyboard to the tab selected next, and
  the last one back to the report, on the cell it left. The keyboard put in the records before the
  dialog's Close or a new tab takes it (PV-41, A11Y-20, ADR-0070/0033): DOM focus put on the
  records' scroller in the task that draws them, where a press there puts it, before the control's
  request can land on the Server host, staying in the records and reaching their grid's root once
  that is a tab stop; on the Server host the control never takes it. Under MudBlazor alone, a
  MudSelect's list in Value Field Settings… taking Escape before its panel (PV-11), and the palette
  reaching the pane, the entries and the `−` button in both schemes (PV-18). Under ExPivot's own
  markup alone, ExGrid's `ReturnKeyboardAsync` keeping to its conditions (DC-61): a control of the
  page focused while the report's request is on its way keeps the keyboard, and so does a second
  grid pressed meanwhile — the other pivot's report on `/pivot-db`. On the Server host the request
  lands two round trips after the Escape or the close, with 150 ms injected; on WebAssembly the same
  tests are the case without a round trip.
- `pivot-csv.spec.mjs` — ExPivot over a CSV on `/pivot-csv` (ADR-0064, PV-20), **run once per
  Chrome**: the trade export the page writes in memory from `/pivot`'s trades, read back under
  the declared Schema to the very report `/pivot` paints, cell for cell; a file chosen through
  Blazor's `InputFile` (`setInputFiles` with a file the test writes) with a malformed row,
  refused whole with the library's sentence naming the row, the column, the value and the line,
  and nothing pivoted — and the page's own malformed sample refused the same way; a file of a
  million records painting its progress, the bar its bytes and the line its rows, with the
  inputs disabled meanwhile, and Cancel stopping it with nothing read; an unknown semicolon
  file's suggested Schema shown with what is not clear about it (leading zeros kept as Text, a
  decimal comma), nothing read until it is confirmed, then read under it to exact totals by
  desk, the account numbers keeping their zeros; the seventeenth Windows run's `e16.csv`, read
  through the same unknown-file path, painting its values in General as Excel's PivotTable showed
  them, at most eleven characters (`0.3`, `1.23457E+11`, `1.23456789`, `1.23457E-05`), each whole
  in its column and never `####` (ADR-0060, PV-7); the readings of 2026-10-12's `e16b.csv`, its
  number Items labelled in the same General as Excel labelled them (`1.23456789`, `1.23457E+11`;
  R3 (c), ADR-0060), and with its Key in Column Labels a copy with headers of the value row
  through the Context Menu carrying those headers as painted in the text flavour and in full in
  the HTML (`<th>123456789012.345</th>`; ADR-0005); the page's two samples, one under the
  declared Schema and one under a suggested Schema, reading the same trades to the same total — a
  second file read while a report stands; and, once, the code shown under "The code" equal to its
  source.
- `pivot-db.spec.mjs` — `/pivot-db` (ADR-0065/0066/0069, ADR-0370 section 3), against the demo API server
  from either host. A whole-column Copy and Selection Summary of the server's report, built in the browser
  from its Leaf Aggregates, include the rows the grid does not paint and equal the local report's (LV-28).
  The report Windows a server computed (LV-24, LV-34) went with the Razor ExPivot, which alone drew them
  (ADR-0370 section 6, step 3). **Run once per Chrome**: its trades read over
  Arrow into a Snapshot the page pivots in its own process, at the version `/api/status` names, and
  asked of the server through `PivotSource.Fetch`, whose server answers the Leaf Aggregates the page
  builds the report from, show the same numbers painted row for row — and
  again after a layout changed in one pane is shown on the other pivot; Refresh is offered by the
  server's source alone, and asks again; Show Details opens the same records behind a cell in
  both, and the server's come a page at a time as the Details tab scrolls to its end (PV-20);
  and the code the page shows equal to its source, the Arrow request taking its response whole
  (ADR-0065).
- `pivot-live.spec.mjs` — `/pivot-live` (ADR-0067/0068/0069), **run once per Chrome**: Change
  Batches the page folds into the bundled source on its own timer mark the values they changed;
  paused, the marks go after their second, and a collapse marks nothing however long after
  (PV-36). The server's live updates, which the page turns on, mark the server report's values
  through the hub's notices; the page's button turns them off and on, and leaving the page turns
  them off (PV-20). Cut off from the server by the page's button, the server report is a Stale
  Report: its notice stands, and its value cells — not its labels — take the stale colour, read
  from the DOM and judged on the screen with `paints` (the most inked pixel of the numbers, over
  their ground, a group row's tint), with a contrast of at least 4.5:1 and less than the ink's,
  under ExPivot's default and under MudBlazor's mapping, in the light scheme and the dark one
  (`?scheme=dark`); reconnected, Retry takes the mark away with the notice (PV-37, UX-8, ADR-0067's
  decision of 2026-10-09). And the code the page shows equal to its source.
- `pivot-risk.spec.mjs` — the rate-delta report on `/pivot-risk` (ADR-0060, PV-20), **run once
  per Chrome**, in a window wide enough for every tenor column beside the pane, since the report
  grid paints only the columns in view: the tenors painted in the Order Key's order, `ON`, `TN`,
  `1W` … `30Y`, with `18M` and `1Y6M` two Items side by side, each carrying its own desks'
  positions; the tenor's Filter… listing its Items in the same order; without the key, the
  labels' order (`10Y` before `1M`), and back; every total painted the sum of what it totals —
  across each row, down each desk and down the Grand Total row — and the report's own the page's
  sum of the positions; and, once, the code the page shows, the README's `Tenors.Months` among it,
  equal to its source.
- `grid-live.spec.mjs` — `/grid-live` (ADR-0068/0069), ExGrid alone over the server's trades, its
  marks set to last a minute so that where they are is what is compared. A mark is keyed by row and
  column: across a three-row scroll every trade still painted keeps exactly its marked cells, and
  after a scroll far away and back, which reads the Window again into new instances and new
  elements, the same cells are marked again (DC-65). With marks painting and going, nothing under
  the Viewport transitions or animates, under the core's stylesheet and under the Wrapper's
  (`?chrome=mud`), whose warning tint the mark takes; the mark lies over exactly the layers its
  cell paints without it, a Pinned Column's row rule among them; the grid's live region is not
  touched; and forced colours restate the mark as a dashed outline (DC-66). The Window is read from
  the server as the grid scrolls, and leaving turns the live updates off (PV-20); and the code the
  page shows is equal to its source, the hub's notice passed on with the trades it booked named
  (ADR-0141, D6).
- `grid-live-local.spec.mjs` — `/grid-live-local` (ADR-0141, D8), the in-process path: a million
  trades made in the page and bound through `GridSource.From` by Row Key, amended by the page's
  own timer as Change Batches. The page loads with a million rows on both hosts; a batch reaches
  the screen and marks the cells whose text changed (LV-9); a pause stops the batches and the
  marks go; under a sort by P&L, with 2,000 trades and a thousand amended a batch, the painted
  rows stay in order as the values move (LV-5/LV-7); the console stays clean; and the code the
  page shows is equal to its source. It needs no API server.

  `pivot-db`, `pivot-live` and `grid-live` share the run's one API server: each test starts from
  `POST /api/reset`, reads the trade count and the Source Version from `/api/status`, and turns
  the live updates off as it ends. They read "The code" regions through `demo-code.mjs`.
- `edit-stands.spec.mjs` — an edit left standing when the keyboard leaves the grid (ED-26,
  ADR-0018 section 6, ticket 25 of docs/specs/exsheet), on `/sheet` under both Chromes and on
  `/sheets`: the edit neither committed nor discarded when the positions grid, a page button or
  nothing takes the keyboard — the positions grid is in the Sheet's Pointing Scope, so the keyboard
  leaves for a page button first and the grid is an ordinary grid when it is pressed — and the other
  grid's keys its own; a press back on the rows
  pointing with the keyboard back in the Cell Editor or the Formula Bar, or committing and
  giving the grid the keyboard; a press back on a column heading or a Row Heading; a committing
  press on the rows taking the keyboard out of the bar the edit was typed in; and, with 150 ms
  on the Server host, the key straight after the press back reaching the Sheet. And ED-22 widened
  (ADR-0010, 2026-09-29), without latency and at 150 ms on the Server host: the keys typed straight
  after a press on the rows while an edit is open, held until it is answered — on `/features` and
  on the Sheet, a press that commits and one that points; a double click on another cell still
  committing the edit and opening that cell's text, on `/features` and on the Sheet; outside an
  edit, a press and an arrow holding nothing, read by a page listener the held keys never reach;
  and a press on the rows of a stand-in for a grid nested in the Sheet starting no hold of the
  Sheet's, the key after it reaching the nested grid as the browser's own keydown. And the same
  hold as the keyboard comes back, without latency and at 150 ms on the Server host: keys, and a
  key with a second press and keys after it, typed at once after a press back, answered in the order
  they were made — on `/sheet` under both Chromes, behind a press back that points and one that
  commits, and on `/sheets` while the other Sheet holds an edit of its own. And ED-27 on `/sheets` under both
  Chromes (`?chrome=mud` puts each Sheet on the Wrapper's paper): the computed outline of each
  Sheet's Cell Editor is 1px wide while DOM focus is outside its root, and at the token's full
  width, in the same colour, while the keyboard is its own.
- `pointing-scope.spec.mjs` — a Pointing Scope (ADR-0058, SH-32/SH-35, ticket 37 of
  docs/specs/exsheet) on `/sheet` and `/sheets`: `=`, a press on a PV cell, `*2` and Enter showing
  that row's PV doubled; `=SUM(`, a press on the PV header, `)` and Enter showing the column's sum;
  the keyboard staying in the Sheet and the positions grid keeping no Selection; a further press
  on the grid or the Sheet replacing what the last wrote; a Shift+press and a drag writing nothing, the drag taking back what its
  press wrote, and the page's status line saying why; the keyboard leaving for a page button making
  the positions grid ordinary, with the edit standing and pointing going on once a press brings it
  back; on `/sheets`, a press on the right's grid while the left Sheet points being an ordinary
  press; and, on the Server host with 150 ms, a press within the round trip after `=` being an
  ordinary press with the edit standing, a press on the grid still painted pointed at after the text
  stopped pointing writing nothing and saying why, with the keys after it going on, and one still
  painted otherwise after the text began to point being an ordinary press. A press follows a text
  only once the Formula Bar shows it: until then `ex-pointed-at` can be left from an earlier text
  (`=` points, `=S` does not), and a press can land on the grid painted otherwise. On `/pointing` (ticket 41, SH-35, DC-55), the arrow keys
  after a press: ↓ from R-1's PV writing R-2's lookup and moving the dashes, and ↑ back; → from an
  Id cell passing over Book, the grid's own column, to PV; ↓ past the painted rows scrolling the
  positions grid with the pointed cell in view; Shift+↓ and Ctrl+↓ writing nothing, with the page
  saying why; ↓ after a press on the PV header writing nothing, with the page saying to press a cell;
  and ↓ and `*2` typed at once, 150 ms injected on the Server host, keeping their order.
- `key-field.spec.mjs` — the Keyboard Field (ADR-0080, ticket 80 of docs/specs/exsheet) on `/sheet`
  under both Chromes, `/sheets`, `/features`, `/wide` and `/cells?editable=1`: with a cell
  selected, DOM focus on the field inside the root, unseen, over the Focus cell; a composition made
  through the DevTools protocol (`Input.imeSetComposition`, `Input.insertText`) drawn over D10 with
  nothing moving, its end opening the Cell Editor holding it and Enter committing (ED-30, i1); a
  cancelled one leaving an empty edit (i2); a press on D12 mid-composition putting the text in D10;
  two compositions behind 150 ms appended in order; the sixteenth run's k6, one key ending a
  composition and starting the next, told as a real IME's key is (its keydown and its keyup both
  `Process` with keyCode 229, as that run recorded them, around the end and the start, each sent
  once the one before has been answered, so no time between them decides anything), with DOM focus
  kept in the field until the second ends and D10 holding both, and a third clause started the same
  way while the editor's request already waits; a composition ended with no key being told giving
  that waiting editor the keyboard at its end, and one composed there at once coming after the text
  held for the edit; the sixteenth run's k15, Alt+Tab mid-composition, as a keydown 229 whose keyup
  never comes and the end, the request waiting until the keyboard leaves the field and the editor
  then taking it holding the text (left from script: Playwright emulates focus, so a window switch
  tells the page nothing); copy and paste from the field; a field per
  Sheet (ADR-0018); read-only over a cell that does not edit. On the Server host behind 150 ms,
  under both Chromes, a composition finished in the field while a popover opens is never the grid's
  (ADR-0039, ADR-0010): typed after Ctrl+F, it lands in the find field with the digit typed behind
  it; typed after Ctrl+1, or once Format Cells… run from the Context Menu has closed it, it is
  dropped with the End behind it, Format Cells' Number tab still chosen and focused; and no edit
  opens behind either. Each reads that the composition ended in the field, where the hold took it.
  The field as the one tab stop, Tab in
  from before and Shift+Tab in from after, then out (A11Y-4), and a display-only grid's root
  likewise; on `/features` under both Chromes, no column's ▾ reached by Tab or Shift+Tab, on the
  grid that edits or the one that does not, and a press on one still opening its popover; the release of Tab ending when DOM focus leaves, on a grid with a field and one without
  (KB-8); the root's ring after Tab and not after a click (KB-12); and over the DevTools protocol's
  `Accessibility` domain, the focused node the field and its active descendant the Focus cell, or
  the chosen action's button while Interactive (A11Y-21). A real IME is `windows-ime.spec.mjs`'s,
  below.

`windows-ime.spec.mjs` is ED-30 with a real IME (ADR-0450): the Microsoft IME, Japanese, which CI's
`windows-ime` job switches on on its Windows runner (`windows/japanese-input.ps1`, Predictive input off),
and the Windows runs' cases k1 to k16 (but k15, a case to record) and DC-47's on `/sheet`, `/features` and
`/sheets`. Every key goes through the OS (`os-input.mjs`'s `osTyped`, which returns once the page has seen
each key released, in order, by `code`, since a key the IME takes is `Process` by `key`), and so does every
press during a composition (`osPressed`, placed by where the pointer lands in the page). What the IME
converted is read from each composition's `compositionend`, never named. Off a Windows desktop with
`EXGRID_JAPANESE=1`, every test skips.

`sheet-helpers.mjs` is what those five share: opening `/sheet` under either Chrome and waiting
for its Linked Table, a Sheet's grid, the positions grid beside it, a cell by its A1 address, the
editor surfaces under either Chrome, the Name Box, and painted-box comparisons.

`keyboard.mjs` says where a grid's keyboard is (ADR-0080). A grid that edits holds the keyboard,
with no edit open, in its Keyboard Field, which is also its one tab stop and carries
`aria-activedescendant`; a display-only grid holds it on its root. So "the root holds DOM focus"
is asserted as `expectKeyboardOn(grid)` — its own field, or its root where it has none, never the
root of a grid that has a field — and never as `expect(grid).toBeFocused()`, which on a grid that
edits is false whenever the keyboard is the grid's; the Focus is read with `expectActiveDescendant` or `activeDescendant`, from whichever
element carries it; and "the grid is interactive" is `expectTabStopTaken`. A grid's root is still
asserted directly where the root is the point: a display-only grid's tab stop (A11Y-17), a
Prerendered root's attributes (A11Y-20).

- `shipped-files.spec.mjs` — each package asks for the files it was built with (ADR-0123; ERR-9 to
  ERR-11), on the DemoHost under both hosts, each test on a document of its own: the address the grid's
  script and the stylesheets are asked for at — fingerprinted on the Server host, the plain path with
  `?v=` on the WebAssembly one — and the stylesheets still in the head on a page with a `HeadContent` of
  its own; another version's script, and one older than the stamp, served in place of the grid's and
  refused before anything attaches (its `attach` counted), said in place of the rows and once in the
  live region; and the six packages' stylesheet notices — the three products' in their roots, and each
  MudBlazor Wrapper's where the stylesheet its Chrome brings is rendered, on `/mud`,
  `/sheet?chrome=mud` and `/pivot?chrome=mud` — hidden by their own stylesheet, shown by another
  version's, and ExGrid's not shown while its stylesheet has not arrived (on WebAssembly the grid
  stands interactive before it; on the Server host the prerendered grid stands in the document while
  the stylesheet in its head holds the page's scripts back, so the navigation's wait for an interactive
  page is awaited only once the stylesheet is let through).
- `freshness.spec.mjs` — ERR-9's deploy (ADR-0123): `freshness-app/`, a standalone application of one
  grid, published twice from two copies of `dotnet/src/ExGrid` whose shipped files are two versions', each
  copy's `ShippedAssets.g.cs` written as `tools/assets/minify.mjs` would. The first is served as GitHub
  Pages serves a site (`Cache-Control: max-age=600`, an ETag), loaded, replaced in place by the second,
  and the page reloaded: the second assembly runs the second script and paints with the second
  stylesheet, each asked for at its new address, while the framework's unchanged script stays in the
  cache. Nothing is built in the checkout, so a running DemoHost is never rebuilt under itself; the two
  publishes take under a minute. It drives a host of its own, so it needs neither DemoHost, and runs
  the same beside either (SRV-2 names no exception for it).

Every spec takes `test` from `fixtures.mjs`, which listens to every page from before its
first navigation and fails a test on a console `error` or an uncaught page error
(CON-1/2), on a warning from ExGrid's own code (CON-3), and on an unhandled exception at
any level of the WebAssembly host's log, which is the browser console (CON-6). What a
test's console said is kept in `console.json` beside `metrics.json`, third-party
warnings included, for `results.md` to list. The dev server's own output is piped into
the run's output, which Step 4 of §22 tees into `layer3.log`.

## Whether the text can be read

Every page the suite opens in Chrome or Edge reads its own text (`text-contrast.mjs`, UX-24, ADR-1010). Whenever the page
changes, each kind of text and icon of the family's it has not met before is measured against the ground it stands on: as it is
shipped, in the dark scheme, in a Wrapper's popover under a header of its own colours, and under the built-in Chrome beside the
stylesheets of three applications, each put on and taken off again before the browser paints, so no test sees one. A kind is an
element and the four above it, by class and state, so a cell is read once and not once a row. What reads below 4.5:1, or 3:1 for
large text and icons, is written to the console as `layer 3: text that cannot be read, …`, naming the two colours, the text and
where it stands, and the test that showed it fails (CON-1). It costs a run about a tenth of its time.

- **When it names something new, the stylesheet is mended.** Most often a rule set a ground and left the letters to the page. A test never
  names the line in `expectedErrors` to pass; only `text-contrast.spec.mjs`, which holds the reading itself, does.
- **What is faint on purpose is listed in `LEFT_OUT` there, with its reason**: a disabled control, what a drag holds, a hidden series' legend
  entry, a colour the document or the Consumer chose, a design system's own component. A new line is a decision, and is reviewed as one.
- **A test's own colours are not read.** While a test sets Visual Tokens on the body nothing is read, and neither is what `stillPictures` has a
  test draw in one colour (`A_TESTS_OWN`); both are read again once the test has let go. A test that paints the family's text some other way
  is added there.
- **What it does not see**: text over a picture or a gradient, a mark that another layer paints over a text, a placeholder's words, and
  MudBlazor's dark scheme but where a test turns it on. A kind that stands for less than a tenth of a second may go unread, so a pass
  says that what was read can be read.

## What it deliberately does not assert

Timing. Milliseconds never gate (Definition of Done §1); the structural invariants
above are what produce them. The observational numbers go to
`verification/<date>-<platform>/metrics.json`, one key per browser project: the
directory carries the platform because a structural count is comparable across machines
and a timing is not. A headless run in a container renders in software, and its numbers
belong to no trend — do not file them. git ignores what a run writes there; a run worth keeping is filed in
`exgrid/ex-grid-verification` (`verification/README.md`).

## What Chrome owes this suite

**A refused copy or write is announced once, by the grid's own live region.** The grid
raises a refusal as an enum and holds no sentence for it; the built-in Chrome words every
reason, a substituted Chrome through `IGridChrome.Words`, and the root's live region says
the words as the refusal happens (ADR-0203, A11Y-16). A page that also renders a refusal
renders it into a plain element, as `/features` shows the reason in `#paste-refused-status`:
a second live region would say it twice. A discarded edit, which nobody even provoked, is
still the Chrome's to word, into a live region of its own (ED-21).

Two traps live in that, and the DemoHost has hit both:

- A live region announces on **mutation**. Writing the same sentence twice says nothing
  the second time — and the second refusal is the one the user needs, having just tried
  again. The grid empties its region for one render and puts the sentence back; a Chrome
  that renders one of its own appends an occurrence count so the repeat is a change.
- The confirmations beside it (`#edit-status`, `#paste-status`) are deliberately **not**
  live regions. They report what did happen, and announcing every successful edit would
  bury the one message that matters.

## Traps this suite has already hit

- A change made with `page.evaluate` outside the test's page outlives the test: the next test
  in the file runs on the same document (ADR-0056). CP-23's stubbed `navigator.clipboard.write`
  made the next test's copy fail silently, and DIR-2's `dir="rtl"` landed on `#app` — the grid's
  parent — and would have held for every test after it. Use `alterPage`; the harness names what
  it finds left behind.
- `test.use({ expectedHostLog: [/a/, /b/] })` names one pattern, not two. Playwright reads a list
  whose second item is an object — and a RegExp is one — as its own `[value, options]` pair, so
  the option becomes `/a/` alone, and a list of expected lines is suddenly not a list. The same
  holds for `expectedWarnings` and `expectedLeaks`. Give one pattern: `/a|b/`.

- Cells and header cells are `pointer-events: none` by design — the Viewport is the
  delegated target (ADR-0004). Playwright's actionability check must be bypassed with
  `{ force: true }`; the browser then hit-tests through to the Viewport, exactly as a
  user's click does. A forced press reads its node twice, and a row built again in between
  (a new instance of the row, ADR-0003/0140) fails it as "Element is not visible" with
  nothing sent. `fixtures.mjs` makes such a press once more on the node now there
  (`holdForcedPresses`), so a press is a press at the cell's place, as a user's is.
- A test's own focus is not an input. `locator.focus()`, and the focus `press`, `pressSequentially`,
  `type` and `fill` make first, put the keyboard where no user's input can before a Razor slot's
  contents stand (ADR-0410): until they do, the product holds every input (ADR-0240) and the part
  still owes its request for the keyboard, which it answers on its first control once they stand,
  taking the keyboard from where the test put it. Filter…'s USD focused and Space typed went to the
  search instead, 1 run in 770 on the Server host (Hunt, 2026-11-08). So `fixtures.mjs` makes each
  of those calls on a control inside a slot's contents (`[data-ex-version]`) wait for the Settled
  Mark of the nearest laid-out grid outside the contents, the grid whose part the slot is or that
  stands beside it in its product, which the slot host holds until the contents drawn from the data
  last sent stand (`focusOnStandingSlots`). Once they stand, the part asks for the keyboard again
  only for an input of the user's. A control that holds the keyboard already is not waited for: a
  key pressed there is the user's, at machine speed (ADR-0220). Nor is one in a product with no grid
  (ExChart, which has no Settled Mark and holds no input). `page.focus`, `page.press`, `page.type`
  and `page.fill` throw, so every focus a test makes goes through a locator.
- Restart the DemoHost after any rebuild: a stale host serves a stale app, and the
  first symptom is an unrelated-looking 404 or a page without the newest feature.
- Two checkouts must not share a port. The host is started on whatever port
  `EXGRID_BASE_URL` names (default 5299), and an already-running host is reused — so a
  second checkout running on the default would be testing the *other* checkout's
  code and passing. A parallel agent's worktree runs with its own, e.g.
  `EXGRID_BASE_URL=http://localhost:5399` (AGENTS.md, "Working in parallel").
- Chrome normalises clipboard HTML on read (adds a meta and a tbody): assert on the
  cells, not the exact fragment.
- MudBlazor 9's `MudSelect` takes the value on each arrow while its list is open, and
  Enter leaves the list open; Escape closes it. A test that presses Enter and waits for
  the list to go waits forever.
- `toBeVisible` says nothing of where. MudBlazor opens a popover (a list, a menu, a picker) in one
  task and writes its place and its z-index at the next animation frame; until then it stands where
  MudBlazor's stylesheet parks every popover, 9999px above and left of the window, and Playwright
  calls it visible there. A reading of where it is, or of what stands at one of its points, waits
  for `toBeInViewport` first. WR-7's reading of what the pointer meets on the list met nothing, one
  run in ten on the Server host (Hunt, 2026-11-12 and 2026-11-14, ADR-0451). A click needs no such
  wait: Playwright presses only once its target is what the point meets.
- A grid whose Focus has scrolled out of view — a `Stretch` grid narrowed under it, say —
  paints no Focus cell, and `aria-activedescendant` is then rightly empty (ADR-0033).
  Measure a row by its index, not by the Focus's.
- Playwright's default window is 1280×720, and a Sheet lower on the page than that has its
  bottom edge — the edge band, the fill handle of a low Selection — outside the window, where
  the pointer reaches nothing. The ExSheet specs use a 1000 px high window.
- A cell whose right edge sits under the vertical scrollbar has its fill handle there too,
  where a press lands on the scrollbar. Drag from a column that is wholly in view.
- Type into the Cell Editor, Formula Bar and Name Box at machine speed, with no wait before
  the next command. ADR-0240 ticket 03 carries field text with that command and includes typing
  in the Settled Mark. Wait for the mark at the reading, not between those inputs. Popover and
  dialog drafts remain outside the mark until their committing command.
- A chord is two keydowns — the modifier first. A `{ once: true }` listener waiting for
  the key is spent on the modifier; and a `page.evaluate` that registers a listener must
  be awaited before the key is sent, or it races the key through a different channel.
  KB-15 failed half the time on Edge for exactly this, and it looked like the browser
  swallowing the shortcut.
- A screenshot writes to the page. Before it, Playwright makes the caret transparent with an
  inline style on every field, and after it, it puts back what was there, which leaves
  `style=""` on a field that had no style. A trace that shows the attribute between two pictures
  shows Playwright's write, not a render: DC-48's failure on the Server host was first read as a
  late render for that reason (`claude/exsheet-cell-format`, 2026-10-02). `stillPictures` does
  not count the write; a check of its own that compares markup across a screenshot has to leave
  it out too.
