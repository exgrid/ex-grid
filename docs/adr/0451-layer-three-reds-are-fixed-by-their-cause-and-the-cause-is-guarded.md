# Layer three's reds are fixed by their cause, and the cause is guarded

*(2026-11-03. v0.2.0-beta.2's release gate went red on `pivot.spec.mjs:191`, the fifth red on an ExPivot
drag since #506, and the user asked, for the fifth time, that the browser tests be reviewed and made
stable as a whole, not the one that fell. This ADR records what the reds of the three weeks before it came
from, what each was, and how each cause is kept from coming back. It amends
[ADR-0055](./0055-find-is-asked-of-the-consumer-like-sort-and-filter.md), whose step still out was called
off by the next, and [ADR-0220](./0220-a-test-reads-once-the-grid-says-it-has-settled-and-a-red-is-never-settled-by-a-re-run.md),
whose defect process it gives a morning reader.)*

## What the reds were

Every layer-3 red on `main`, on a pull request's own head and in the nightly Hunt from 2026-10-13 to
2026-11-03 was read and sorted by what made it, not by the test that showed it. The Hunt had failed every
night since at least 2026-10-25. What remained after the fixes already merged came to four causes:

1. **A drag Playwright emulates.** Chromium's mouse in Playwright decides whether a move began an HTML5
   drag by reading, one task after the first `mousemove` its page script hears, whether a `dragstart`
   came. A page that hears the move at the next frame has not answered by then. Playwright then takes it
   that no drag began while the browser has begun one and handed it to the DevTools Protocol to carry, and
   the page hears no mouse event at all until a drop or a cancel nobody sends. A test whose drop should
   change nothing passes without its drop having been made; one whose drop should change something fails
   a minute later on a page that no longer answers the mouse. #506, #508, #515 and #520 each fixed the
   test it showed in (a held press, the drag start judged, a journal, a leak check). All eighteen
   `dragTo` in `pivot.spec.mjs` went through it.
2. **A call to the browser called off as the circuit closed** (CON-6). A Blazor component disposed while
   its circuit closes has its JS interop calls called off or its reference let go, and a call made in the
   renderer's own turn raised that into the circuit, which the host logs as an unhandled exception and the
   harness fails the test for. #514 fixed ExBoard's disposal and #520 ExGrid's source change; the same call
   stood unguarded in ExSheet's, ExPivot's, ExBoard's and ExChart's updates.
3. **A Find step taken while the one before it was out** (`find.spec.mjs:147`, Edge, 2026-10-30 and
   2026-11-03). The test clicks Next, ticks Match case and clicks Next at machine speed. Where the first
   step's answer had not come back when the second was taken, ADR-0055's rule called it off: the second
   step started from the Focus the first never moved, and the outcome depended on how long the source took
   to answer. That is a product race, not a test's.
4. **An edit opened on a row the write before it had replaced** (`differential.spec.mjs`, ExGrid, seed
   366431211, WebAssembly on Edge, one run in ten on 2026-10-31). Typed fast, the edit after a commit
   carried the row from before that commit's write; the Consumer's handler did not find it, and the
   edit was lost. Still open: see below.

## 1. Drags go through `drag.mjs`, and nothing else drags

`tests/browser/drag.mjs` drives the browser's own drag and drop over the DevTools Protocol: a real press
and a move past Chromium's threshold (`Input.dispatchMouseEvent`, with `Input.setInterceptDrags` on), the
page's own `dragstart` waited for, then each drag event sent with the data `Input.dragIntercepted` handed
back (`Input.dispatchDragEvent`), and the end judged by the page hearing a move with no button held, which
a page in a drag never hears. Not by `dragend`: a drop that changes the layout takes the source away. A
drag that does not begin is said, naming what the page heard, rather than read as a refusal.
`dragAndDrop(page, source, target)` drops; `startDrag` returns a drag that a test moves `over` targets and
ends with `drop()` or `cancel()`, for what the page shows mid-drag.

Two guards keep the cause out:

- **The spec lint refuses `dragTo` and `dragAndDrop`** (`SpecLint.Rule.EmulatedDrag`), and no comment lets
  either through.
- **The fixture makes both throw**, and counts every `dragstart` a page hears: a test whose page began a
  drag `drag.mjs` did not drive fails, naming the count, as a leaked listener does.

*Option rejected: wait longer before the first move is judged.* It narrows the window and keeps the race
(the spine's rule 6), and #508 already did it once.

## 2. What a closing circuit throws is let go in one place

`ClosingCircuit.Ended(failure, disposed)`, compiled into every Blazor adapter, says whether a call's
failure says only that the page has gone: `JSDisconnectedException`, or, once the component is disposed,
`OperationCanceledException` or `ObjectDisposedException`. Every call made in the renderer's own turn — a
parameter's update, a source's change, a state sent after a handler, a notice, ExChart's mount — lets go
of exactly that and raises anything else. A failure while the component stands is still a failure.

## 3. A step waits its turn, as a commit does

ADR-0055 said that *a step asked while one is out cancels the one that is out, whose answer is
discarded*, and ADR-0350's note of 2026-10-27 that *stepping again calls off the step still out*. Both
predate the Input Order ([ADR-0240](./0240-input-to-one-product-instance-is-taken-in-one-order.md)), whose
section 1 puts Find's Next in the order and whose section 3 holds the inputs behind a handler that waits on
the Consumer. They are replaced:

- **While a Find step's or an error step's answer is out, every input made in the grid is held**, in its
  order, and taken once the answer has landed, as behind a Pending Commit (ADR-0380): a Next clicked
  straight after another steps on from where the first landed, and a tick or a letter typed after a step
  leaves the step as it was asked. The root carries no Pending Commit stamp, since nothing is committed,
  and shows no Settled Mark meanwhile, as before.
- **A Chrome slot's call is held with them.** A Framework Adapter's contents reach the core as calls, not
  as events the root holds: on Blazor a MudBlazor click crosses to .NET and comes back as `next()` a round
  trip later. A step, a change or a Replace a find panel's contents call for while an answer is out takes
  its place behind the inputs held so far.
- **An Escape whose keydown sees the step out cancels it** (ADR-0240 section 12): its signal is aborted,
  nothing moves, no "No match" is claimed for cells nobody read, and the Escape closes nothing. A step given
  up otherwise — the panel closing, the Consumer placing the match itself (`placeMatch`), the grid going —
  holds nothing from that moment.

*Option rejected: keep the call-off, and have the test wait for each step.* The test drives as a user and a
script do; a result that depends on how fast the source answers is the race the spine's rule 6 forbids,
and the user who clicks Next twice means two steps.

## 4. Each morning a reader sorts the night's reds by cause

A scheduled task reads the night's Hunt and `main`'s CI each morning, sorts what failed by cause, fixes a
cause where every spec that meets it is fixed with it and a guard stops its return, and opens a pull
request that merges on its own green head. A red it cannot explain is recorded as such, never re-run until
it passes ([ADR-0220](./0220-a-test-reads-once-the-grid-says-it-has-settled-and-a-red-is-never-settled-by-a-re-run.md) section 3).
Per-push CI is not lengthened for this: the Hunt is where many passes run. *(Since 2026-12-25 it reads every other run
that failed and that no pull request started, the bot's among them: Dependabot's NuGet updater had failed for two weeks,
and nothing said so but its own log, [ADR-0530](./0530-a-bot-moves-the-pins-a-weekly-watch-tries-what-is-not-pinned-and-a-range-moves-only-by-decision.md).)*

## The first widened night, 2026-11-04

The Hunt of 2026-11-04 ran every test ten times green; its widened run (150 ms round trip, a quarter of the CPU)
failed five tests in four jobs, from four causes:

1. **The latency proxy let a connection's end through on its last chunk's heels** (CON-6, `navigation.spec.mjs`'s
   RI-3 on both browsers). A page that goes away sends its disconnect beacon and closes the connection about 50 ms
   later. The proxy delayed the beacon by the trip and its end by nothing, so the host read the request with the
   connection's end right behind it, took it as called off and answered 499: 24 beacons of 26 that night, none of
   110 in the plain Hunt. The circuit stayed for its retention period, and a call to the browser in flight then was
   called off by the circuit's call timeout a minute later, an unhandled exception in whatever test was running. The
   end now takes the trip as a chunk does, and the Server DemoHost logs a cut disconnect as an error, so a cut
   beacon fails the test whose page went away rather than one a minute on. The product's handling stands: a call
   timed out on a circuit that may yet reconnect is a failure, not a closing circuit.
2. **The report's grid said it had settled while the pivot's question was out** (`differential.spec.mjs`, ExPivot,
   seed 1, WebAssembly). A product race, fixed in the product: [ADR-0220](./0220-a-test-reads-once-the-grid-says-it-has-settled-and-a-red-is-never-settled-by-a-re-run.md)'s
   note of 2026-11-04.
3. **A drag's press point was read before the page stopped moving its source** (`pivot.spec.mjs`, report removal
   under the MudBlazor Chrome, Server host): `drag.mjs` refused the press, as it should, naming the caption of
   another entry. It now reads its points once the circuit is quiet and the element's box has stood still for two
   frames, and reads what is drawn there in the same task. Every drag goes through it (section 1).
4. **A .NET Undo that got no answer** (`script-sheet.spec.mjs`, Server host): the page's Undo was clicked and its
   status never changed in a minute. It did not reproduce in three local runs under the same conditions. The likely
   cause is a press on a button the circuit disabled between Playwright's check and its press (the page disables it
   while an edit is open, and the edit's end and its render are a round trip behind); Chromium tells the page of
   such a press and makes no click. The harness now says any press that lands on a disabled control as a console
   error, so the next one names itself; the two tests that press one on purpose name the error.

## The second widened night, 2026-11-05

Every test ran ten times green on the WebAssembly and React hosts; on the Server host, twenty-seven runs of five tests failed in eight jobs,
from two causes:

1. **A held key's text was put in from script, outside the field's undo history** (`differential.spec.mjs`, ExGrid,
   seed 1165771808, ten runs of ten on each browser and once each widened; it reproduced locally at once). Keys
   typed while a commit's answer was out are taken again after it, and what their default would have done was done
   with `setRangeText`, which joins no undo history: the `Ctrl+Z` that followed undid nothing, and `7.5Bravo 2` stood
   where the same keys typed one at a time were undone to `7`. A product race, fixed in the product:
   [ADR-0380](./0380-a-verdict-or-a-refusal-may-be-answered-later-and-the-next-input-waits-for-it.md)'s note of
   2026-11-05. The workspace's lint refuses `setRangeText` outside the one place that edits through the browser
   (`ex-grid/no-script-edit`), and the seed joins the fixed ones.
2. **The harness closed a browser context with a page's disconnect beacon on its way** (CON-6, through the guard of
   the night before: `navigation.spec.mjs`'s RI-1 on both browsers, and the first test after a context closed in
   `circuit.spec.mjs`, `grid-live.spec.mjs` and `shipped-files.spec.mjs`). Closing a context ends every request its
   pages still have out; a beacon sent as the page hid had not reached the host over the round trip, the host answered
   it 499, and its circuit stayed. The proxy's fix of the night before took the cut that came with a connection's
   end, not this one. Now every context the harness makes, and every one a spec makes through `ownContext`, closes each
   page before its circuit is left, and then sends the page's disconnect itself, to the host's own port, going on once
   the host has answered it: the answer, not a time. The disconnect is Blazor's own, taken by calling its `disconnect`
   with the beacon held back and said not to be queued, so the page goes on talking to its circuit until it closes, and
   the beacon of its own pagehide is held back too. A page closed alone goes the same way. The spec lint refuses
   `browser.newContext` in a spec (`OwnContext`), and the host's error for a cut beacon stands.

   The leaving was replaced twice the same day, and both first readings were wrong in the same way: each left a page
   standing that its circuit no longer answered. Sent while the page's connection stood, the beacon disposed the circuit
   under a page still talking to it, and the host answered with "Circuit has been shut down due to error." (PR #534's
   first CI run, a console error in the next test). Sent once the connection was closed, through a beacon Blazor took as
   queued, Blazor then took its circuit as disposed and refused every later call the page made to .NET, "The circuit
   associated with this dispatcher is no longer available." (main's CI after #534, `popovers.spec.mjs` under the
   MudBlazor Chrome, an uncaught error heard by the next test, because what a closing app says is the next test's).
   That version also had the host keep a token of each beacon read; the host's answer to the harness's own request
   says the same, and the token went. `harness.spec.mjs` now leaves a page's circuit and drives the page before it
   closes, and fails by that error if the page is left unable to talk to its circuit.

## The third widened night, 2026-11-06

The React host ran green, ten times and widened. Twenty-four runs of three tests failed in six jobs, from three causes:

1. **The differential test typed an Escape while a commit made six inputs earlier still waited for its verdict**
   (`differential.spec.mjs`, ExGrid, seed 1360432973, the night's own seed: ten runs of ten on each browser on the
   Server host, and once each widened; it reproduced locally at once). The sequence committed an edit with an
   ArrowLeft and typed an Escape after six more inputs, meant for the edit typed just before it. Sent one at a time,
   the commit had landed and the Escape closed that edit. Sent at machine speed, every input after the commit was held
   behind its verdict, so the Escape's keydown still saw the commit pending and cancelled it, as
   [ADR-0380](./0380-a-verdict-or-a-refusal-may-be-answered-later-and-the-next-input-waits-for-it.md) section 3
   decides, by what the keydown sees. Not a product race: the one input that acts ahead of its turn
   ([ADR-0240](./0240-input-to-one-product-instance-is-taken-in-one-order.md) section 12) was drawn where its outcome
   depends on the speed. The steps kept an Escape away only from the step straight after a commit; a commit's wait at
   machine speed lasts until its answer, however many inputs follow. A grid's steps now settle before an Escape drawn
   after any step that may have committed an open edit, and the differential test throws by name when an Escape is
   about to be typed against a grid that shows a Pending Commit (`data-ex-pending-commit`), so a sequence that forgets
   the settle fails as that, not as a difference between the runs. The seed joins the fixed ones.
2. **A press on a page's Undo that the page greyed out under it** (`script-sheet.spec.mjs`, Server host, widened):
   the first widened night's cause 4, now named by its guard, `PRESSED_DISABLED`. The page greys its commands out
   from ExSheet's `EditingChanged`, a round trip after the editor opens and closes; the test pressed Undo as soon as
   the editor was gone, Playwright found it enabled, and the render that greyed it out landed before the press. The
   test's helper that types an entry (`enter` in `sheet-helpers.mjs`) now answers once the circuit is quiet, so every
   test that presses a command after an entry aims at what the host has said.
3. **The WebAssembly runtime stopped with `memory access out of bounds`** (`navigation.spec.mjs`'s RI-3, WebAssembly
   on Chrome, one run of 660, at a quarter of the CPU), inside the runtime's own code, after which .NET had exited and
   the page answered nothing. Not explained. It is not the runtime running out of memory: six passes over every page
   in one document, at a quarter of the CPU, grew the WebAssembly memory to 687 MB in the second and not after. Its
   trace was kept on CI only. The morning reader watches for it.

## The fourth widened night, 2026-11-07

Every test ran ten times green on all three hosts. One run of one test failed widened, and main's CI on the
release candidate's commit (b3c0adb9, the evening before) failed one test, from two causes:

1. **The browser's own undo history in a field depends on when the page repaints** (`differential.spec.mjs`, ExGrid,
   seed 1165771808, on the WebAssembly host in main's CI; the seed the second widened night fixed on the Server
   host). An edit opened on `7`, then `.5` and `Bravo 2` typed and `Ctrl+Z`: one key at a time it undid to `7`, at
   machine speed to `7.5`. It reproduced locally once the commit before the edit was answered 1 to 3 ms late. The
   browser closes a field's typing run whenever anything else in the document is removed or has its text changed
   (measured in Chromium: a `div` removed, or its text changed, between two keys ends the run; one appended does
   not), and the cells the earlier commit cleared repainted between the `5` and the `B`. Held keys were not the
   cause: they joined the run as typed keys do. A product race, fixed in the product: an open edit keeps its own
   history, [ADR-0380](./0380-a-verdict-or-a-refusal-may-be-answered-later-and-the-next-input-waits-for-it.md)'s note
   of 2026-11-07, and `Ctrl+Z` never asks the field's. The guard is the seed, now deterministic, and the layer-2 test
   that types beside a page changing its text and asks the edit's `Ctrl+Z`.
2. **A row Action clicked while the circuit was down was not said lost** (`circuit.spec.mjs`, the Server host on
   Chrome, widened, one run). The key typed after the reconnection was answered, so the grid let go of it, but the
   live region stayed empty for a minute. Not explained, and not reproduced in twenty local runs at a quarter of the
   CPU behind a 150 ms round trip. The host's log shows one reconnection on the same page, no reload. Its record was
   empty: the input journal the harness prints for a failed test was kept by the C# core's script, and nothing has
   kept one since the C# core was removed. The Blazor adapter now keeps the journal of its numbered calls, their
   answers, how far the numbers were told and which were lost, so the next such run says whether the click was ever
   numbered; a layer-1 test holds that the root carries it. A targeted local run then failed the same test another
   way: Blazor raised no refused send, so the click had crossed before Blazor heard the connection close. The test
   cut the connection and made its input at once, while the cut was still reaching the browser, so its input took
   either path, a send Blazor refuses or one written to a socket the browser had not yet seen closed. Both tests that
   make an input while the circuit is down now make it once Blazor's own reconnection display shows, which Blazor
   adds as it hears the close: the path their names state. Whether that path is the night's failure is not known;
   the journal says next time.

## The review of 2026-11-08

The Hunt had failed every morning, and each morning one red was fixed by its cause. Asked to stop waiting for the
next one, the whole suite was read for the kinds of cause the reds since 2026-11-04 came from, and the differential
test was run on seeds no night had drawn.

1. **A test aimed at a control while the Server host still owed renders.** Four of the reds since 2026-11-04 were one
   kind: a drag's source read before it stopped moving (11-04), a page's Undo found enabled before the circuit greyed
   it (11-06), an input made before Blazor heard the connection close (11-07), a Razor slot's control focused before
   its contents stood (11-08). Each was fixed where it showed. A locator's action finds, checks and aims at its element
   before it acts, and that is a reading of the page (ADR-0220). On the Server host every locator action the harness
   gives a test now waits for the circuit to go quiet before it aims (`fixtures.mjs`, `aimAtWhatTheHostSaid`). Keys
   typed, or a fill made, into the control that already holds the keyboard wait for nothing: they are the user's own
   input, not an aim. The page's mouse and keyboard never wait. A test whose subject is an input made before the host
   has answered skips the wait by what it does: it sets its own round trip, holds the host's answers or cuts the
   connection, or makes the action inside `atOnce`, and says so in its title. A page that streams, whose live data
   keeps the circuit busy for as long as it runs, declares `hostStreams`: its presses aim at once, and it reads what
   all the host will say with `circuitQuiet()` once it has stopped the stream (`pivot-live`, `grid-live`,
   `grid-live-local`; waiting for a quiet the stream never gives failed every press that turns a stream off).
2. **Seeds no night had drawn.** Each night adds one new seed per product, so a race that one seed in eight shows
   takes a week to find. The Hunt can now be dispatched with a range of seeds, which it splits over sixteen jobs
   (`diff_seeds`, read by `seedsOf` as `EXGRID_DIFF_SEEDS`), and with a wider round trip and a slower CPU
   (`rtt_floor`, `cpu_throttle`). Forty seeds per product on the Server host, run locally, found five ExGrid reds and
   none in ExSheet or ExPivot, from two product races, each deterministic on its seed:
   - **The keys after a clear, an undo or an Action did not wait for .NET** (seeds 2002, 2025, 2032). Blazor's
     ExGrid sent each to .NET and took the next key at once, against rows .NET had not yet rewritten: `Ctrl+Z` then
     `F2` opened the editor on the value the undo was taking back, and its commit wrote it again. The Razor
     component had run the handler in the input's own turn. Each now holds the inputs after it until .NET has
     answered, as [ADR-0240](./0240-input-to-one-product-instance-is-taken-in-one-order.md)'s note of 2026-11-08
     says. It is likely cause 4 of the reds above too, the edit opened on a row its predecessor's write replaced:
     seed 366431211 types `Delete` and then `Backspace` on a row the clear rewrote. That seed never reproduced, so
     cause 4 stays open below.
   - **A press made while an edit's commit was out landed on another row** (seeds 2006, 2038). The browser works a
     press's offsets into its target out only when they are first read, against the target and the layout as they
     stand then. The press that committed, taken again once the commit landed, had its offsets read only then, after
     the editor had gone, and the Focus went 13 rows below the cell pressed, out of view. A held press now keeps its
     offsets as they were when it was made (ADR-0240's note of 2026-11-08).
   - **A press on the editor a commit then closed landed near the grid's first cell** (seeds 2043, 2051, 2054, found
     by a second sweep of ExGrid's seeds 2040 to 2062 with the two fixes above, and by the code review of them at
     the same time). Pressed while the editor stood under the pointer, the press was taken again on what stood at its
     point once the editor had gone, with its offsets into the editor: a few pixels, which the rows read as their
     first cell. Its offsets are now worked out by the browser from the point, in what it lands on. The three seeds
     failed with the fix taken out and passed with it, each time.
   The guards are a layer-2 test for the first two (`bridge.test.ts`, `grid-pending-commit.test.ts`), each failing on
   the code before it, and seeds 2006, 2025 and 2054 among the fixed seeds, one for each; the third needs a layout,
   which layer 2 does not have. With all three fixed, ExGrid's seeds 2040 to 2099 then ran green on the Server host,
   sixty of sixty.
3. **A press made while a stream runs, to stop it.** `pivot-csv.spec.mjs`'s Cancel is pressed while a large file streams
   to the Server host, which keeps the circuit busy until the press stops it: it is made inside `atOnce`. No other
   test presses while a stream of its own runs.

## The night of 2026-11-10

No test failed. Two jobs did not finish: the Hunt's Server shard 4, in Edge and in Chrome, ran out of their 150
minutes with 932 of 1,080 repetitions done, and the run ended red with nothing failed and no records kept. One
cause, and a second found beside it:

1. **The shards were weighed by a count of `test(` lines read from the source.** The differential test is one such
   line drawn once per product and fixed seed, 33 tests that night, and the suite's longest: each runs its scenario
   twice behind a 150 ms round trip, 15 to 30 seconds. Weighed as one test, it went to a shard judged the lightest,
   which was then given 108 tests where the others had 52 to 100; its ten passes alone took close to two hours. Since
   the review of 2026-11-08 added three seeds, the shard that held it had already taken 126 of its 150 minutes the
   night before. `shard-files.mjs` now weighs the
   tests Playwright itself lists for the host, every one a loop draws included, and a test tagged `SPREAD` has its
   file's tests go round the shards one at a time instead of staying together: the differential test's, three or
   four to a shard.
2. **A shard ran tests of files it did not name.** Playwright reads a file argument as a pattern, so a shard given
   `pivot.spec.mjs` also ran `script-pivot.spec.mjs` and `measure-pivot.spec.mjs`: thirty tests a pass on the Server
   host ran in two shards each, and `counted-run.sh`, counting what Playwright listed for the same arguments, could
   not see it. CI's repeat of a changed spec (`browser-repeat`) met the same. A shard is now handed on as a list of
   tests (`--test-list`), which names each test exactly, and `counted-run.sh`, which every repeated run goes through,
   hands a spec file named on its command line to Playwright as that file alone.

The guards: `shard-files.mjs` reads its list back through Playwright and refuses one whose every line does not match
exactly one test, so a test cannot fall out of every shard unseen, and the Hunt's own pull-request check now runs the
differential test, so every shard's list is drawn and read back there too. A long test nobody tags `SPREAD` is not
prevented; it is found: every Hunt job, the seed sweep included, stops its run with `--global-timeout` about half an
hour before the job's own limit, and `counted-run.sh` counts only the repetitions that ran (Playwright's stats count
what it never reached as skipped), says what Playwright reported outside any test, and writes the time each spec
file took to the job's summary. A shard that outgrows its job ends red with its records kept and the file that took
the time named, never cancelled with nothing said.

*Since 2026-12-25 no tag is needed: the tests of every file that deals its tests out to the lanes one at a time go round
the shards, the differential test's among them (ADR-0920 section 9).*

## The nights of 2026-11-12 and 2026-11-14

Each night one run of one test failed, in the same job, the Hunt's Server host on Chrome, shard 1: the tenth pass of
`mud-app.spec.mjs`'s WR-7, the Consumer popover's `MudSelect` in a grid in a `MudDialog`, whose reading of what the
pointer meets at the centre of the list's last item said it was not the item. Every other job was green both nights,
and the night between ran green. One cause:

1. **A list read where MudBlazor's stylesheet parks it, before MudBlazor's script placed it.** MudBlazor opens a
   popover in one task, Blazor's render that gives it `mud-popover-open` and its contents, and writes its place and
   its z-index at the next animation frame, asked for by the observer that hears the class. Until that frame the list
   stands where MudBlazor's stylesheet puts every popover, `top: -9999px; left: -9999px`, at the stylesheet's z-index.
   It has a box there and nothing hides it, so Playwright calls it visible, and the test read as soon as it was. With
   the page's frames held (`holdFrames`) the reading is decided: the item's box at (-9999, -9891), nothing at its
   centre, no place written. Let go, the list stood at (552, 472) with its z-index written, and the item was what the
   pointer met. At its own pace the place came one frame, 10.5 ms, after the task that opened the list. With every
   frame's work made 300 ms late, the reading as it was failed ten runs of ten with the nights' message, and the
   reading below passed ten of ten. Not a product race: nothing of the grid's is between the two tasks, and a user
   cannot press on a list the window does not show.

   The test now reads once the item is in the viewport (`toBeInViewport`), which is the list as placed: MudBlazor
   writes its place and its z-index in one task, so there is no list on the screen that is not yet above the dialog
   unless it is drawn so, which is what WR-7 judges. No other test was found to meet it: the specs that name something
   MudBlazor's provider draws (`.mud-popover-open`, `.mud-menu-item`) read its text or click it, and Playwright
   clicks only once its target is what the point meets. No lint guards it, since the spec lint cannot tell a design
   system's popover from the page's own markup; `tests/browser/README.md` names the trap.

The traces were kept on CI and not read: the session that fixed this could not reach the artifact store, so the cause
was decided by holding the frames, not seen in the nights' own records.

## The Upstream Watch's run of 2026-12-12

One run of one test failed, once: RI-3 (`navigation.spec.mjs`), on the Server host on .NET 11 in the first runs of the
Upstream Watch (ADR-0530, run 48909534761), with the uncaught page error "There was an exception invoking 'Shape'". It
did not fail again there, nor in three local runs. The thread that recorded it read nothing in it that pointed to .NET
11; that was wrong. One cause, met by ExBoard and ExPivot alike, which only .NET 11 lets the browser see:

1. **A question refused before the browser's half had heard it was stopped.** RI-3 opens each page in turn in one
   document and leaves it as soon as it has drawn its frame, so a Board can be disposed while its attach is on its way.
   The browser's Board asks its sources' shapes as it draws, before its attach returns; .NET, disposed meanwhile,
   refused them at once (`OperationCanceledException`) and called off the questions already out, and only then, once
   the attach came back, told the browser's Board to stop. The refusal reached a Board still waiting for its shapes,
   which said its sources had failed and threw it on, as it does for any failure but a refusal. A stopped Board reads
   no answer, so the outcome depended on which crossed first: the attach's return and the navigation pass each other
   on the wire, and behind any round trip the window is wide. ExPivot refused its pivot's first question the same way.

   **Why only on .NET 11.** A `[JSInvokable]` method whose task ends cancelled, as a refusal by
   `OperationCanceledException` does, is never answered by `Microsoft.JSInterop` 10.0 (its task's result is read, which
   throws, and the browser's promise is left waiting) nor by 11.0.0-rc.1, and is answered as a failure by 11.0.0
   (measured 2026-12-12 with `DotNetDispatcher` on both, and in the Server host on each). On .NET 10 the refusal was the
   unanswered question the Board was built to expect; on .NET 11 it is a rejection. The order was made exact in a
   browser by leaving `/board-server` as the Board's attach arrived, the module's own attach then run once .NET had
   taken the Board off the page: on the Server host self-contained on .NET 11.0.1, CI's runtime, `Shape` was refused
   in 10 rounds of 10 and the page raised the red's error, uncaught, in one to three of them; with the change, none.

   A question asked of a disposed ExBoard or ExPivot is now refused only once the browser's half has been told to stop,
   or there is none left to tell, and the questions still out, the held calls not yet taken and the Pivot Sources heard
   are called off at that moment too, never before. The refusal then reaches a Board or a pivot that reads no answer,
   whichever way the messages cross. Layer 2 holds the order with an attach answered late
   (`ScriptBoardTests.ADR0451_a_Board_disposed_as_it_attached_refuses_its_questions_only_after_the_stop`,
   `ScriptPivotTests.ADR0451_a_pivot_disposed_as_it_attached_refuses_its_questions_only_after_the_stop`): each failed
   before the change, the question refused before the stop.

*Option rejected: the browser swallows a refusal from .NET.* Blazor hands the browser a refusal without its reason
unless `DetailedErrors` is on, so the browser cannot tell a stopped Board's refusal from a source that failed, and
dropping both is the first rule broken. ExGrid's and ExSheet's questions to .NET follow a user's gesture (a copy, a
find, a filter's values, a file opened), never their attach, and ExChart asks none, so they were left as they are.

## The nights of 2026-12-15 to 2026-12-23

KB-28 (`popovers.spec.mjs`) failed in the widened run of every night the Hunt finished, on the React host, in both
browsers, while the plain Hunt and every pull request stayed green. The Focus's cell was gone (`aria-activedescendant`
null) after `Alt+↓` on `/wide`, a grid with no column menu. One cause, a defect of the product, in 0.6.0 too:

1. **Where the column menu is hidden, `Alt+↓` was left to the browser, which scrolls a page of rows by it.** The grid
   took the key only where it had a menu to open, so "does nothing on a column with no menu"
   ([ADR-0039](./0039-a-popover-takes-the-keyboard-and-may-hold-popups-of-its-own.md)) held of the grid and not of the
   screen: `/wide` moved 525 px at each press, ExSheet's `/sheet` 343 px, and ExPivot's `/pivot`, whose report had
   nowhere to go, let the page move 251 px (Chrome 159, a smooth scroll of about half a second). The Focus's row went
   out of the Window and its cell with it. The test read the Focus right after the press, before the scroll had
   moved it out; a quarter of the CPU, with a trace recorded, read it later.

   The key is now the grid's on every grid, as the key table already says it is (a Consumer cannot declare it), and
   opens a menu only where there is one. Layer 1 holds it (`grid-column-menu.test.ts`), and KB-28 now asks whether the
   browser was left the key, which is decided at the press and not by how far a scroll has come.

## The Hunt's reds in ExPivot, 2026-11-18 to 2026-12-24

`differential.spec.mjs`, ExPivot, seed 1 on the WebAssembly host, failed in the widened Hunt on Edge on 2026-11-18,
11-23 and 12-07 and on Chrome on 12-05: the report's grid never said it had settled, for 60 s. Its cause was not known.
Layer 3 with several workers on one machine (ADR-0920, of the same day as this section) met it in one run of three: 21 of
60, seeds 1 and 1165771808, six workers on four cores. One cause, a defect of the product, in 0.5.0, 0.6.0 and 0.7.0-rc.1
too:

1. **A question the user's next move overtook was never answered on .NET 10, and the pivot asked nothing after it.** The
   browser's report source asks a Pivot Source one question at a time. A move made while one is out calls it off in .NET,
   whose token is cancelled, and the source gives up by `OperationCanceledException`; the call then ends cancelled, which
   `Microsoft.JSInterop` 10.0 answers with nothing (the Upstream Watch's run of 2026-12-12, above). The browser waited for
   that answer for good: the Field List showed the new layout, the report the one before it, and `aria-busy` never fell.
   Every failed run ended so, its last question called off and never answered. It needed a source still at work as the
   next move was made: a pass longer than a slice of 30 ms, which 2,000 trades take only on a busy machine, and which a
   million trades, or a source that asks a server, take always. On the Server host, two fields ticked 60 ms apart over
   1,000,000 trades (`/pivot?trades=1000000`) left the report as it was and busy, 30 s later still. React asks no .NET,
   and .NET 11 answers a cancelled call as failed, so the Upstream Watch's own runs were green.

   The entry under "Still open" of 2026-12-12 read from the code that such a question "lands where the browser no longer
   waits". That was wrong for this one: nobody read its answer, but the next question waited for its end.

   A question called off is now answered, as failed, once the source has let go of it, in ExPivot and in ExBoard's pivots,
   which share the crossing; the browser reads nothing of it but that it has ended. A Refresh the source gives up itself, on
   a time limit of its own for one, is thrown as a failure for the same reason: every question after a Refresh waits for its
   answer. With both, 60 runs of 60 were green on the same machine with the same six workers. Layer 2 holds both
   (`ScriptPivotTests.ADR0451_…`), layer 1 that the report asked after an abandoned one is answered
   (`pivot-blazor/test/bridge.test.ts`), and `pivot.spec.mjs` ticks a field while .NET still holds the answer before it.

*Option rejected: the browser asks the next question without waiting for the one called off.* It would show the next report
a round trip sooner, and it would ask a Consumer's C# source two questions at once, which no pivot has done: a source over
one Entity Framework `DbContext`, say, throws at the second.

## The first runs in lanes, 2026-12-24

A runner drives four tests at once since that day (ADR-0920), and a test meets a busier machine. The first run that
finished had one red in layer 3, a race of the test's own:

1. **`circuitQuiet` was asked before the traffic it was to refuse had begun** (`harness-reading.spec.mjs`, "circuitQuiet
   says what kept the wire busy", Server host on Edge). The test set off a loop of requests for a stylesheet, asked in the
   same turn, and expected the wire to be called busy. The question overtook the first request, on a wire that had been
   still for longer than the 400 ms it asks for, so the proxy answered that it was quiet, which was true. With the wire
   left still for 700 ms before the question, the test failed 15 times of 15; as it stood, 40 runs on a machine less busy
   were green.

   The test now has the proxy hold an answer of the host's (`holdAnswers`), sees the proxy say that it holds one, and only
   then asks: 15 of 15 on the same still wire, and 30 of 30 without. A test that expects a refusal first sees what the
   refusal is about.

## The first hunt in lanes, 2026-12-25

The hunt of `main` at cc3acff5b (run 51779326422) had nine tests red. Eight were widened: a round trip of 150 ms under
everything and a quarter of the CPU, now with four tests at once on a runner. One cause was the product's.

1. **The box of a cut text was given all of the text** (`circuit.spec.mjs`, three large pastes, Server host, Chrome and
   Edge). The pointer, left where the paste was made, came to rest on a cell holding one word of 100,000 letters, and the
   page stood still until the circuit was gone. ADR-0859 has the figures and what the box is given now (#879). CI had been
   green over it for two days, those tests taking 9 to 11 s where they had taken 0.8.

2. **PF-1 read its counters before the rows it had asked for came** (`virtualisation.spec.mjs`, Server host, both
   browsers). It counts what crosses until 600 ms after a fling's last frame, and on this circuit the first answer took
   longer. It now reads them once the wire is quiet. With a round trip of 1.5 s it was red as it stood and is green so.

3. **A character raced the fling's settle** (`sheet.spec.mjs`, ST-2 as refined, Server host, Edge). The Window is asked for
   once a fling has stood still for 150 ms, and the key came later than that: the edit, still untyped, had closed first,
   as ADR-0007 has it. The test counted on the round trip to hold the Window back, which it has not done since the grid's
   core moved into the browser (ADR-0350). It now keeps the scroll moving until the character is in the field; a key held
   back by half a second was red as it stood and is green so.

4. **A cell was read while the page's own typeface was still arriving** (`sheet-fonts.spec.mjs`, SH-224, Server host,
   Chrome). A face that loads late has its glyphs measured again and the grid drawn anew (ADR-0630), and the cell in hand
   was no longer in the document. The test now waits for `document.fonts.ready` before the grid is settled.

5. **Seventy-six pages did not fit in three minutes** (`navigation.spec.mjs`, RI-3, WebAssembly, Edge): the time given to
   the test stood still while the index grew. It now grows with the entries.

6. **A class no document names stood under a root for a moment** (`presentation.spec.mjs`, UX-4, React host, Edge): the box
   of a cut text again, `ex-full-text`, there only while the pointer rests on the cell, which one slow run gave it time to
   do. The walk judges what its steps put on, and 114 more classes brought by the features since October had never been
   met. ADR-0029 names them all now, and layer 1 reads the core's source for a class it does not name
   (`packages/core/test/class-names.test.ts`): none of the features' own runs had been told.

7. **A row's own edge, 25 million pixels down, was read as if it were exact** (`virtualisation.spec.mjs`, VZ-15's zoom,
   React host, Edge, two of the ten times). An offset that far down is held to a pixel or two, so at a zoom of 2 a pixel
   of the row above was still in view and counted as the first row. The test stops half a row further down since #877,
   which was in `main` before this was read.

## The hunt of 2026-12-25, begun at 20:39 UTC

Run 51844844730, of `main` at 431ed5ee, had one test red, in the widened run on the React host, in Edge: VZ-83
(`repeated-values.spec.mjs`), "Cannot read properties of null (reading 'x')", a cell whose box was read and that had
none. The browser had no part in it: Chrome gives the same error below.

1. **`scrollRowToTop` answered while the rows it had brought were still Placeholders.** A jump past the painted slice is a
   fling: its rows are Placeholders until the scroll has stood still for 150 ms, and are then built again, every cell a
   new element (ADR-0004). The helper returned at the first paint of the row asked for, which is a Placeholder's, and a
   Pinned Column's cell stands in a Placeholder too. So the test found the cell, the row was built again, and the browser
   was asked for the box of an element that had gone. The helper handed back a grid of twelve Placeholders in five runs of
   five with nothing slowed; to fail, the settle has to fall between the two halves of one reading, which a slow machine
   makes likelier. At a sixth of the CPU with four lanes on this session's machine it was the hunt's own error in 1 run of
   25, and in none of 25 since.

   The helper now ends with the Settled Mark, which a fling keeps off until its rows have come, so every test that goes
   through it reads rows that stay. Several had met this before and waited each on their own (DC-59, DC-65, MK-6).
   `harness-reading.spec.mjs` holds the helper to it with one reading and no retry: red in 23 runs of 25 before, green in
   25 of 25 since.

2. **The other half of the same reading: a scroll the grid had not been told of yet.** The browser tells a page of a
   script's scroll in its next frame, and until then the grid's mark is the one from before it, so `settled` straight after
   `scrollTop = …` waits for nothing. Six scrolls in four specs read so (`page-follow`, `pinned-rows`, `search`,
   `trailing-columns`); none had been red. Each waits two frames first now.

**The guard.** The spec lint named `scrollRowToTop` among the helpers that wait for the grid's answer, which was not true
of it until now, and did not know a script's scroll for an input. It is one now: a single reading after it is refused
until something waits, and so is the Settled Mark until two frames have passed.

## The hunt of 2026-12-26, begun at 03:27 UTC

Run 51890182451, started by hand on `main` at 430a77a8c, the charts' last items in it, before 0.7.0 was cut. Two tests were red, each in a
widened run, and both reds were the products'.

1. **A page that holds a Board was read as ready before the Board was there** (`navigation.spec.mjs`, RI-3, Server host, Edge): "2 adopted where
   they were … 0 adopted", the stylesheets of a Sheet's grid on a page that had been left. The last page of the index is `/board-sheet`, and the
   test left it while its Board was still loading the script for sheets. The Board was then drawn on a page already gone, and stopped as soon as
   .NET had heard of it, a round trip later; the harness compared the document in between. Nothing stays behind: of 80 departures at 150 ms, made
   at any moment up to 400 ms, 14 found the two stylesheets when read at once, and none once the circuit was quiet.

   A grid, a Sheet and a pivot say that they are still mounting (A11Y-20's note of 2026-10-30), which is what `ready` waits for. ExBoard's element
   said nothing. It carries both marks now, until the Board is drawn, so a test that starts on a Board's page starts on the Board, and one that leaves it
   has .NET stop a Board it knows of before the next page is drawn: of 120 departures the moment the page said it was ready, at a quarter of the
   CPU, none found anything. `board-sheet.spec.mjs` holds the script back and reads the page.

   ExChart's and ExSurface's elements said nothing either, though no test had been red for it. They carry both marks too, so every element a script
   of the family's draws in on Blazor says when it is there.

2. **A key held on a chart was told before it was let go** (`chart-navigator.spec.mjs`, CH-73, React host, Chrome): "Told 1 times" where the key was still
   down. ADR-0933 has a key over when it is let go, a key held down too, and the wheel, whose end no browser tells, over once it has rested for
   200 ms. The keys went through the wheel's rest as well. The test held its key at machine speed, and only a slow runner took 200 ms between two
   presses; a person's keyboard waits longer than that before it repeats a key at all, so everyone who held one had the page told twice, and a page that
   asks a server asked it twice. Layer 2 held its keys with no time passing, which is why it had not seen it: it lets a second pass now. A key has no rest any more,
   and one let go in another window, which nobody tells this page, is over as its window loses the keyboard.

## The hunt of 2026-12-26, begun at 09:15 UTC

Run 51926817725, the whole Hunt on every runner at once, from a scratch branch, on `main` at 3a056be2e: everything new in 0.7.0 was in it, the
surfaces, the copies that say how far they have come and the ten data formats among it. One test was red, in the slowed run, and the red was the test's own.

**A scroll at the edge judged by its length** (`presentation.spec.mjs`, SL-14, Server host, Edge): the page stood at 360 pixels after a drag had left
the grid, where the test allowed less than the Viewport's 320. A drag held in the edge band takes a step every 50 ms (ADR-0008), so how far it has come when
the pointer leaves says how long the machine took to move the pointer, and nothing of the grid. Timed at a quarter of the CPU and a round trip of 150 ms, a pointer
that stood in the band for 213 ms scrolled three steps, the Hunt's own 360 pixels, and one that stood there for 45 ms scrolled none; no step came after a
leaving in any run. The test now reads where the page stands once the steps taken before the leaving are painted, and asks that it stays there: green in
16 slowed runs of 16, and red on a grid made deaf to the leaving, which ran on to the last row, at 9,336 pixels.

## The queue's red and the engines' run of 2026-12-26

**A double tap made as slowly as the machine** (`touch.spec.mjs`, RT-9, React host, Chrome, in the merge queue at 12:15 UTC): the editing dialog never came.
The test tapped a cell twice at machine speed, and the grid takes two taps for a double tap when their events lie at most 350 ms apart (ADR-0700 section 4).
Here it was red in 3 runs of 30, four at a time, and the taps of those three lay 525 to 595 ms apart: the second was aimed by reading where the cell stood, and
that answer waited for a page that was painting the first tap and having its colours read (ADR-1010). How soon a finger taps again is the gesture, which the
machine has no say in. A touch carries the time its sender gives it, so the tests' double tap (`doubleTap` in `touch.mjs`) now gives a finger's, the second press
80 ms behind the first lift, however late the page takes it in: green in 60 runs, and in 24 at a quarter of the CPU. All eight double taps of `touch.spec.mjs` and
`touch-blazor.spec.mjs` are made so.

**The run of the browser engines** (51945295531, by hand at 12:06 UTC, on `main` at afb7564f9, the commit 0.7.0-rc.2 is cut from): 3,780 tests listed, one half in
Playwright's WebKit 27.2 and one in its Firefox 162, and seven reds in five tests. All were the tests' own:

1. **A page watched from after the key** (`large-copy.spec.mjs`, CP-38, WebKit): one share painted where the test wanted more than three, and none at all when it
   was run again. The test asked for its watch and pressed the key without waiting for it. In WebKit the watch began 60 to 118 ms after the copy, when up to 70% of
   the 200,000 cells were made; watched from before the key, the page paints six to eight shares. The test now waits for its watch. It asks for a share painted on
   the way and no longer for a number of them, because how many there are says how fast the machine makes the copy.
2. **The reading of colours is Chrome's and Edge's alone** (`text-contrast.spec.mjs`, UX-24, both engines, both its tests): the fixture puts it into the pages of Chromium
   (ADR-1010), and the tests of that reading ran everywhere. They are skipped by name elsewhere.
3. **Firefox has its own word for a clipboard that is being written** (`pivot-db.spec.mjs`, LV-28): a read that a write overlaps fails there as
   `NS_ERROR_NOT_AVAILABLE`, 209 of 747 such reads, where Chromium says `InvalidStateError`. `readClipboard` takes both for "not yet", and its callers read again.
4. **What stands in a `clipPath` has no box in Firefox** (`chart-motion.spec.mjs`, CH-146): the test measured there how far a chart is uncovered, and got nothing. It
   measures a copy of the path in the drawing now, and the chart is uncovered as it is in Chrome.

## A rest the page was too busy to disturb: the hunt of 2026-12-26, begun at 19:28 UTC

Run 51997192530, on `main` at 62dac208c. One test was red, in the slowed run, and the red was the product's.

**One turn of the wheel told twice** (`chart-zoom.spec.mjs`, CH-68, React host, Edge): "Told 2 times" where a chart zoomed with Ctrl held tells its page once. A wheel
is over once it has rested for 200 ms (ADR-0933), and that was a timer. Reproduced in Chrome at a quarter of the CPU, four at a time, in 5 runs of 24: in all five the next
notch had been turned 91 to 199 ms after the one before it, while the page was still drawing, and the timer ran out before the page heard of it. The browser keeps what
is done on a busy page and hands it over once the page is free, but the timers that ran out meanwhile are called first: measured on a page kept busy for 350 ms, a wheel's
turn is heard one to three frames after them in Chrome and up to two in Firefox. So a reader on a slow machine had the page told, and a server asked, in the middle of a turn.

**The same mechanism elsewhere.** Every timer in what the packages ship was read. One more gave a wrong outcome: a long press (ADR-0700 section 6) was a timer of 500 ms, so on a
page busy for longer a tap lifted after 200 ms, and a swipe that had begun after 100, opened the Selection's actions. The Search Box and the Filter Row (ADR-0852, ADR-0853) ask once
typing has rested for 250 ms by a timer too, and could ask once more than was meant. The others wait for something else than the user (a day's end, a pace the grid keeps),
or put right what they did as soon as what the user did is heard (a message shown on a cell the pointer has left).

**The fix.** What waits for the user to rest waits with one function, `onceRested` (`packages/shared/src/rest.ts`): it is over once its time has passed and the page was free to hear
the user for the last 80 ms of it, five frames. On a page that is free that is no later than before. Where the page was busy it listens again first, twelve times at the most, so a page that is never
free still answers. Frames were weighed and not taken: a page in the background has none. A long press is judged by the times the browser gives its events as well, so a finger
lifted before 500 ms is a tap and one lifted after them is a long press, whenever the page hears either.

**The guard.** The lint refuses a timer with a delay in what ships (`ex-grid/no-timer-for-rest`) unless its line says what it waits for. Layer 2 keeps the page busy for one of five
lengths from each millisecond of a wait. In layer 3 `busy.mjs` keeps a page busy from a gesture until its next event waits: the second notch of a wheel, and the lift of a tap. Both tests were red in
every run on the code before, with the Hunt's own words for the wheel, and are green in every run on this one, at a quarter of the CPU too. The test that was red turns its six notches with every rest held,
because how soon a script's notches follow one another is the machine's.

**The engines' run of the same day** (52006346100, begun at 20:46 UTC on the same commit): seven jobs of eight were green, WebKit's all, and one test was red in Firefox, the test's own.

**A press at a place that had moved** (`pivot.spec.mjs`, ADR-0362, WebAssembly host, MudBlazor): "Book" was missing from the rows. The test reads where Book's tick stands, chooses Move Down in another
field's menu and presses at that place. It chose the command with a locator's click, which first scrolls what it presses into view, and in Firefox the pane under the menu with it. Until
ExPivot's calculated fields the pane had nothing to scroll; their button made it 11 pixels too tall for the test's window, so from then on the tick stood 11 pixels higher and the press landed between two
fields: red in 12 runs of 12 with Firefox 157. A mouse pressed on the command scrolls nothing there, and the pivot answers as it should. The test presses the command where it stands now, as a person does.

Pressed slowly and fast, the test had missed alike, and what it compares was equal: its other assertion caught it. So `slowAndFast` now reads what stands at each place as it takes it, and names a press that
reached something else; with the old click it says so in Firefox ("the press on Book reached nothing to press").

## A part read before it came: the Upstream Watch's run of 2026-12-27

Run 52187199790, on `main` at cc367b8f7. Five of its six npm trials were red: React's floor, Mantine's floor and newest, MUI's floor and next major. Every red was one test, and the test's own. Layer 3 was
green in all six, and so were .NET 11 at every layer and the Hunt of the same night: nothing an upstream changed is in it.

**A table looked for in the turn it was asked for** (`packages/chart-react/test/chart-slot-contract.ts`, ADR-0281, run by ExChart for React and by its Mantine and MUI Wrappers): "expected null not to be null".
The test presses "View as table" and reads the table four turns later. Since [ADR-1024](./1024-a-chart-loads-what-draws-a-kind-when-one-is-first-drawn.md), ten hours older on `main` than the run, what draws a table is a
Late Part, and it comes when it is loaded. In a test it is loaded from the disk, so how soon it comes says how much of it the run had transformed already. `npm test`, one run of every package, had: it
was green there, and on `main` since. The Watch runs each package by itself, and there the test was red in 8 of 11 local runs, with the workspace's own versions. The test now takes every part first, as
the other tests of what a chart draws do (`takeAllParts`); the time before a part has come is `late-parts.test.ts`'s. It was green in 9 of 9 such runs.

**The guard.** `npm test` holds every module that a package's source loads as it runs for a tenth of a second (`tools/test/held-parts.mjs`), so what reads a part in the turns after asking for it is red there every
time, before it merges. With the old test in place it named the three runs of that contract and nothing else in the workspace: no other test reads a part it did not wait for. `tools/scripts/held-parts.test.mjs` asks that
the hold reaches every part a chart loads, because a hold that reached none would leave the run green.

*Option rejected: have the test wait until the table is there.* It is right, and it is a length of time the machine must keep: a slow one, transforming the part as it is asked for, is red again.

## The browser's own words, pinned to one browser: the engines' run of 2026-12-27

Run 52115156741, "Browser engines" by hand on 66d4aa5ab, 0.8.0-rc.1's commit. 3,820 tests in WebKit, Firefox and Firefox's window; three red, all in `late-parts.spec.mjs`, new since the run before, and all the
tests' own. The mended tests are green in both engines (run 52119191644, over the same code).

**A reason read in Chromium's words** (CH-170's 3D surface, in WebKit and in Firefox). The chart gives the browser's own reason for a part that did not come (ADR-1024 section 3), and the test asked for "Failed to
fetch dynamically imported module". WebKit says "Importing a module script failed.", and Firefox "error loading dynamically imported module", with nothing in its console of the file. The test now holds a table of the
words of each engine, and asks for the running one's. The map's test of the same criterion had skipped itself outside Chromium for this reason alone; it runs in all three now, and shows what no test had: WebKit
and Firefox, as Chrome does, ask the server again at the next update, and the map is drawn.

**A length compared to the last digit** (CH-169's map, in Firefox): 560.00003 for a room of 560. The two lengths are now compared to a hundredth of a pixel.

## A wait that kept the grid from settling: the hunt of 2026-12-29, begun at 00:14 UTC

Run 52415109417, on `main` at cb99eea1. One test was red, in the slowed run, in Edge on the Server host, and the red was the harness's own.

**The Settled Mark did not come in ten seconds** (`script-grid-chrome.spec.mjs`, ADR-0410's column menu under MudBlazor). The test opens the menu of a column whose filter panel holds 600 values, and awaits
`settled`. That was an expectation asked of the grid's root, and what it costs to ask had not been measured: each time an expectation is not met yet, Playwright (1.66) has the page describe the element, by
its role and the name of everything in it, for the report of a failure that may never come. For a grid with 600 checkboxes in it that takes the page 130 ms at full speed. At a quarter of the CPU, four tests at
once, it took 1.3 s on average and up to 2.3 s, on the one thread the grid draws with, and `settled` asks again half a second after each answer. In one run, alone and at a twelfth of the CPU, the grid had settled 8.2 s after the
key, the page came out of a description of 4 s, and the wait gave up at 10 s without having asked again.

Nothing in it is Edge's: reproduced in Chrome with the Hunt's own words, seven asks and no mark, in 4 runs of 6 at a tenth of the CPU and in 3 of 8 at a seventh.

**The fix.** `settled` waits for an element that carries the mark (`locator.waitFor`), which describes nothing and asks at the same intervals. Its ten seconds are what they were, and nothing is tried again. At a seventh of
the CPU the test is green in 8 runs of 8. At a quarter, as the Hunt has it, the longest wait came down from 8.1 s to 6.3 s. At a tenth, two and a half times as slow as the Hunt, 1 run of 12 was still red: what else the
opening takes comes near the ten seconds there.

**The same mechanism elsewhere.** Every ask of every expectation was timed over 311 tests on the Server host: some 2,300 asks that were not met, 4 ms each on average and 57 ms at the most. An expectation of a cell, a
field or a panel of ordinary size is no load. The mark was the one thing asked of a whole grid while something large was being drawn in it.

**The guard.** The spec lint refuses the Settled Mark in an expectation, in every spec and in every helper module, `fixtures.mjs` with them, and no comment lets it through. With the old `settled` in place it named it.

**What the ten seconds still hold.** Two things take their time in such an opening besides, and are left as they are. The reading of colours (ADR-1010) styles the page anew several times to read a menu it has not seen before, one
to two seconds of the longest wait at a quarter of the CPU. And MudBlazor draws the 600 values as 600 `MudCheckBox`es, 5,504 elements that a circuit sends as 2 MB: 0.5 to 0.7 s from the key to a settled grid on a
fast machine with none of the harness in the page. The built-in panel and the other Wrappers draw every value too, and to draw only those in view is a decision no ADR has made.
*(2026-12-31: the 600 components were the cost, not the 600 rows, and they are gone: below, the hunt of 2026-12-30.)*

*Option rejected: give `settled` more time in the slowed run.* It makes the red rarer, and the wait goes on keeping the page busy.

*Option rejected: open a column of few values in the test.* The next test that opens a long list would have met the same wait.

## A touch past the edge of the phone: the hunt of 2026-12-29, begun at 21:51 UTC

Run 52621518740, on `main` at ccc937e6. One test was red, three times of its ten, in Chrome on the React host at full speed, and the red was the test's own.

**A tap beside the day it aimed at** (`column-editors.spec.mjs`, ED-71). The test double taps a date's cell on a phone 412 px wide, waits until the calendar that opens stands inside the screen, reads the place of
9 December and taps it. The cell stood at 542 to 672, past the screen's edge: the test tapped at 607, where no finger can. Chrome takes such a touch, and then pans the page to show the cell. It panned 260 px in every opening
watched, and said so 14 to 106 ms after the editor took the keyboard (205 openings). The editor's frame is told of a pan with the next frame (ADR-0262), so for 7 to 21 ms the calendar stood 260 px to the left of the screen.
"Inside the screen" was true before the pan as well as after it, so the wait can let the test through before the pan, and the place read next is then -76: the tap goes to a paragraph of the page, and the day is never written. A place read
in that moment on purpose gave the Hunt's own red in 8 runs of 8. The Hunt's traces could not be read, so that its three fell there is concluded from this and from the times below, not seen.

The machine decides whether the reading falls there: the pan waits for frames, the test's calls for the CPU. The runner of this night was a fast one, 1.3 to 2.7 s for the test where the night before, green, took 2.5 to 3.6. Edge was
green in its ten, at 2.0 to 3.1 s. Here the test was never red by itself in 149 runs.

**The product is as decided.** A frame follows the visual viewport by its notification, a frame after the page moved, and does not measure to be ahead of it (ADR-0262). A cell all of which is on the screen is panned to by nothing: tapped so, the
frame stood in one place from its first moment on, in 24 openings of 24.

**The fix.** The test brings the cell onto the screen before the double tap, as a finger does.

**The same mechanism elsewhere.** Two more tests double tapped a cell the screen showed only part of, and passed: RT-7 on the React host and RT-8 on the Blazor hosts, both a Quantity standing at 352 to 462. Chrome pans
to such a cell as well, seen with ED-71's cell cut by the edge at four places. They bring their cell onto the screen now.

**The guard.** `phone` refuses to tap, double tap or press a cell not wholly on the screen, and names what to do (`bring`). It found the two tests above. And every context the harness makes refuses a touch at a point off the screen, through the DevTools
Protocol and through `touchscreen.tap`: no other test sent one, and a place misread as this one was is said at once, with its figures, in place of a value that does not come for a minute.

*Option rejected: wait until the visual viewport has not moved for a frame or two.* How long after the tap the pan comes is Chrome's and the machine's, and a wait for nothing to happen only makes the red rarer.

## Six hundred components in one list: the hunt of 2026-12-30, begun at 21:28 UTC

Run 52843659644, on `main` at 74153f6b. One test was red, once, and the red was the product's.

**The Settled Mark did not come in ten seconds, again** (`script-grid-chrome.spec.mjs`, ADR-0410's column menu under MudBlazor), in the slowed run, in Edge on the WebAssembly host. It is the test of the hunt of 2026-12-29, whose
wait was the harness's own load and was mended then. This time the load was the product's. In the four hunts before it the whole test took 19 to 37 s there, and 10 to 21 s on the Server host.

The menu opens over a filter panel of 600 values, and `MudGridChrome` drew each value as a `MudCheckBox`. On WebAssembly .NET is interpreted, on the page's one thread. Measured with nothing of the harness in the page, in Chrome, from
the key to the Settled Mark: 1.7 s for the first opening and 1.0 s for the next at full speed, 7 to 12 s and 6.7 s at a quarter of the CPU. Four fifths of the first is spent inside .NET's runtime. The panel draws the 600 values once, so no drawing was wasted. A
person met it as well: 1.7 s of a page that answers nothing, and 0.2 s for each value ticked, since every tick draws the list again.

**The fix** (decided with the user, 2026-12-31). A value's checkbox is `MudCheckBox`'s markup, written without the component (`MudCheckBoxMarkup`). The page holds the same elements, 5,504 of them, with the same classes, and pictures of the panel before and after do not differ by a pixel, light or dark. Nothing the component did in .NET is
missed: the browser's script hears the change of a value, and never the component (ADR-0410 section 2).

| From the key to the Settled Mark, 600 values | Component for each value | Markup |
|---|---|---|
| WebAssembly, first opening | 1.7 s | 0.5 s |
| WebAssembly, the next | 1.0 s | 0.3 s |
| WebAssembly, one value ticked | 0.24 s | 0.07 s |
| WebAssembly at a quarter of the CPU, first opening | 7.3 s | 2.0 s |
| Server host, first opening | 0.6 s | 0.4 s |

At a seventh of the CPU the test was red in 2 runs of 2 before, in Chrome, with the Hunt's own words, and green in 2 of 2 after.

**The same mechanism elsewhere.** ExPivot's Filter… drew a `MudCheckBox` for each Item, and lists up to 10,000 (ADR-0061). With 2,000 Items it took 3.2 s to open on WebAssembly, and takes 0.5 s. No other part of a Blazor Wrapper draws a component for each value of the data: the rest are menus, a pivot's
fields, a rule's settings, some tens at most. A Field List of 200 fields answers a tick in 0.12 s and opens Calculated Field… in 0.3 s; Format Cells opens in 0.1 s.

**What a longer list showed** (the user asked, 2026-12-31, whether other places have the like). Every list whose length follows the data was timed at its cap, under every Chrome. Two more were slow, for causes of their own.

*MudBlazor's stylesheet costs a run of `div`s the square of its length.* Filter… of 10,000 Items still took 27 s with the markup alone, 25 of them one calculation of the page's styles. The stylesheet has eight rules of the form `.mud-drawer… ~ div:not(.mud-main-content)`: of every `div` the browser asks whether a drawer stands
anywhere before it among its siblings, and in a list of `div`s that is every row before it. With those rules taken off the page the list opened in 2 s. `MudCheckBoxMarkup`'s rows are now `section`s, which the rules do not ask about, and which look the same and are read the same. This is the browser's work, so it was the same on
either hosting model. The built-in Chrome's rows are `label`s and never met it.

*A tick drew the whole list again under Mantine and MUI.* Each tick made each row's checkbox anew. A row is now a component that React leaves alone while what it shows is the same.

| | Before | After |
|---|---|---|
| ExPivot under MudBlazor, 10,000 Items, on WebAssembly: Filter… opens | 47 s | 1.9 s |
| the same: one Item ticked | 2.0 s | 0.4 s |
| ExGrid under Mantine, 1,000 values: one ticked | 0.14 to 0.16 s | 0.03 s |
| ExGrid under MUI, 1,000 values: one ticked | 0.21 to 0.23 s | 0.03 to 0.04 s |
| ExPivot under Mantine, 10,000 Items: one ticked | 1.2 to 1.4 s | 0.1 to 0.4 s |
| ExPivot under MUI, 10,000 Items: one ticked | 1.5 to 1.9 s | 0.1 to 0.2 s |

*Left as it is:* opening those lists under Mantine and MUI, 0.3 to 0.5 s for 1,000 values and 2 to 4 s for 10,000. Their checkboxes are styled by the Consumer's theme (`theme.components`), which markup of the Wrapper's own would no longer follow, and MudBlazor's have no such thing.

**The guard.** Each Wrapper's layer-2 suite holds the markup to what `MudCheckBox` writes for the same parameters, ticked and clear, so a MudBlazor that changes its checkbox is a red by name and not a list that looks like the last version's. CI runs those suites at every MudBlazor version of the
declared range (WR-10); 9.6.0, 9.9.0, 9.12.0 and 9.17.0, the newest, were run here. A second test in each holds that a longer list has no more components in it, and a third that it puts no more `div`s side by side. In each Mantine and MUI Wrapper a test counts, through a theme's own style function, which rows a tick draws: the
ticked one, and no other.

*Option rejected: draw only the values in view.* It is no faster: a list cut to 20 values opened in the same 0.5 s. Tab and the browser's own search would not reach the values that are not drawn, and a scroll would show empty rows until .NET had drawn them, a round trip later on the Server host.

*Option rejected: give `settled` more time, or open a column of few values in the test.* The wait was right: a list that takes ten seconds to stand is what a user on a slow machine meets.

## A value shown clear that was ticked, 2026-12-31

The user asked of the section above whether anything in it passes by mistake, and named the worst kind: a screen that works
and shows another value, or a press that lands on another row. The new tests were run against the product broken on purpose,
and the lists were driven at random at machine speed, on every Chrome, each row's box and mark compared with an account
kept apart from the product, and the filter applied compared with the values ticked.

**One test passed that should not have.** The label the markup was compared with, `Rates & Credit <1>`, holds nothing a
browser reads as markup, so a label written unescaped was green. It is `Rates &amp; <b>Credit</b>` now. Thirteen ways of
breaking the lists are each red by name.

**Three defects were in the product**, the first two under MudBlazor alone, since the Razor Chrome (ADR-0410):

1. *ExGrid's filter panel, on the Server host.* A search typed and a value pressed within the round trip: the right value was
   unticked, and the value that came to stand in its place was shown clear as well, though it was ticked. Applied, the
   filter kept a value the list said was out. The rows were not keyed.
2. *Both products, on a circuit too slow for each change.* With more than ten changes waiting, a box pressed and then put
   back by "(Select All)" stayed as the press had left it, and "(Select All)" could stand clear over a list with every value
   ticked.
3. *ExPivot's built-in Filter….* "(Select All)" was drawn clear, as for none, while some Items were ticked and some not. It is
   drawn mixed now, as in Excel, in the grid's list and in every Wrapper.

The markup of the section above had mended the mark drawn in the first, and not the box under it, which a screen reader
reads and the next press starts from: that press did nothing. ADR-0410 section 2's note of this date says what holds now. The
other lists with a checkbox, ExPivot's Field List, Group… and Conditional Formatting…, are under the same rule. The built-in
panels, Mantine and MUI draw in the task of the press: but for the third, 1,308 inputs on them showed no difference, nor did
276 on MudBlazor in WebAssembly.

**The guard.** Layer 3 holds the first two on both Blazor hosts, with the host's answers held back and not by timing
(`script-grid-chrome.spec.mjs`, `script-pivot.spec.mjs`): red on main's Server host, and on the section above's. Layer 2 holds
the rule for every such part, and the third.

## Still open

- **Cause 4**, the edit opened on a row its predecessor's write replaced, did not reproduce in 25 local runs
  of its seed on the WebAssembly host, 15 of them at a quarter of the CPU. Its trace was not kept. Its steps
  type `Delete` and then `Backspace` on a row the clear rewrote, the race the review of 2026-11-08 fixed, but
  that is read from its steps, not seen. The seed joins the fixed ones once it reproduces (`differential.spec.mjs`);
  until then the morning reader watches for it.

- **The third widened night's cause 3**, the WebAssembly runtime's `memory access out of bounds`: one run, not
  reproduced, its cause not known.
- **Every other refusal by cancellation now reaches the browser on .NET 11** (the Upstream Watch's run of 2026-12-12):
  a question the browser called off, and one asked of a source the Consumer replaced, are answered as failures there
  where .NET 10 left them unanswered. Each lands where the browser no longer waits, by the order the family keeps, but
  that was read from the code, not run on .NET 11 path by path. *(2026-12-24: of ExPivot's called-off questions that
  reading was wrong, and they are answered on every .NET now, above. On .NET 10 one gap is left: a Consumer's own C#
  source that gives a question up by a cancellation of its own, as `HttpClient` does at its time limit, is still not
  answered where the browser asks it for a Board's rows, a chart's points, or the rows a copy or a filter list reads, so
  it waits in place of saying that the source failed. The same change, made for every call the browser makes, closes it.)*
- **The fourth widened night's cause 2**, a lost row Action that was not said: one run, not reproduced. Its test now
  makes its input on one path only, and the input journal names its numbers next time.
- **A page that stood still in the browser's own code** (run 53204153654, the hunt of `main` at 74153f6b begun on
  2027-01-01 at 21:43 UTC): one red, once in its ten, at full speed, on the Server host in Edge 158.0.4370.45. Not
  reproduced, its cause not known. In `circuit.spec.mjs`, "a click straight after a key keeps each pair in order" (ED-22),
  the click on F10 never came back. The page answered nothing from then on. The host gave its circuit up half a minute
  later, as it does where no ping comes, and the page still stood when the test's five minutes were over.

  *It was no script's loop.* The harness ends the script that holds such a page, through a session attached before, and the
  page did not answer then either. An endless loop, an endless chain of promises and a `MutationObserver` that sets itself
  off were each ended so within 25 ms, tried in the same version of Edge and in Chromium. So the page's main thread was in
  the browser's own code: in work that does not end, such as a layout the page had asked for, or waiting for another of
  the browser's threads or processes. Which of the two is not known, so the product is not cleared. In the same version of
  Edge, with four lanes, the test and the five around it a hundred times over, and then its twelve clicks a thousand
  times, were green throughout. The night's trace could not be read.

  **The guard** is for the next time. A test that times out on a page that no longer answers now prints, before anything is
  ended, what each of the browser's processes was doing (`browser-processes.mjs`): a renderer at work is the first of the
  two, one asleep the second, beside the threads and processes it may be waiting for. `harness-reading.spec.mjs` holds it
  to telling a page at work from one that stands still, and a page whose process the system had stopped on purpose gave
  the night's own error, with those lines before it.
