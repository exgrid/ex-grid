# A large copy is made a part at a time, and the grid says how far it has come

*Decided with the user on 2026-12-26, for 0.7.0: both copies that could not be made are repaired, and a copy that takes time
says so, by a bar, a line with the share done and a way to cancel it.*

## Context

A copy that took its time said nothing. The page stood still until it was over, Escape did nothing, and the clipboard held
what it had held before, so a paste made too early pasted the old contents. A paste has had a sign since
[ADR-0240](./0240-input-to-one-product-instance-is-taken-in-one-order.md) section 12; a copy had none.

Measured on `main` on 2026-12-26 (headless Chromium, Release builds, four cores; a trend, never a gate), the seconds until
the clipboard held the copy:

| | 100,000 cells | 1,000,000 cells |
|---|---|---|
| React, rows in hand | 0.2 | 2.7, the page still for 2.5 of them |
| React, rows fetched | | 3.6 |
| ExSheet | | refused: one column whole is 1,048,576 cells, and the cap was 1,000,000 |
| Blazor WebAssembly, eleven columns, one copied | 4.6 | never: from 300,000 rows it did not end |
| Blazor Server, the same, on localhost | 2.2 | never |

The two that never ended had one cause on the Server host. .NET answered every row and every column of the grid in one JSON
string, `System.Text.Json` refuses a string of more than 166,666,666 characters, and Blazor's interop swallowed the refusal:
the browser waited for ever, and the user was told nothing.

And a refused copy was said to a screen reader and to the Consumer, never on the screen: Ctrl+C past the cap looked to
everybody else like a copy that had been made.

## Decision

### 1. What the grid shows: the Copy Notice

A copy that is not over at once shows, until it ends:

- **a bar across the grid's top edge**, the paste's own, as long as the part done; where nobody can say how far that is, its
  bare track;
- **a line under the header**, `Copying… 45%`, or `Copying…` with no share, holding a button that cancels it, `Cancel Esc`;
- **a waiting pointer**, and `aria-busy` on the root. A screen reader hears once that the copy is under way and that Escape
  cancels it, and not the share at each step.

As it ends the line says what became of it: `Copied 1,000,000 cells.`, `The copy was cancelled. The clipboard holds what it
held before.`, or the refusal's own words. It goes at the user's next press, key or wheel, never by a timer: whoever looks
away while a copy runs still finds what came of it.

- **A copy that is over at once shows nothing**, as before. The rule is what the copy is, never how long this machine took:
  one that waits for rows the grid does not hold, or a Large Copy (section 2). The same copy shows the same on every machine.
- **A refused copy is always said on the screen**, however small: it is the copy the user would otherwise paste believing in it.
- **It covers rows and moves nothing.** The line floats over the first rows, whose place stands. Only its button takes a press;
  the rest lets it through to the cell below. Nothing in it is animated (ADR-0027 P8): the bar's length is written with each part.
- **99% at most is said before the clipboard holds the copy.**
- **The grid writes it, not the Chrome.** It is the grid's own state, as the bar of a paste is, and it must read the same under
  every Chrome. Its colours are Visual Tokens (`--ex-copy-notice-background`, `--ex-copy-notice-color`, and the paste's bar), and its
  words resolve through `commandLabel` (`copyNoticeLabelIds`, `CopyNoticeLabelIds`), so an application replaces any of them; the empty
  string leaves that one out.
- **A Consumer that already says its refusals on the screen may hide this one.** ExSheet does, in its stylesheet: its own notice
  under the grid says the same sentence.

### 2. A Large Copy, more than 20,000 cells, leaves the copy event

The browser's `copy` event has to be answered before it returns, so whatever it writes is written with the page standing still.
A **Large Copy**, of more than 20,000 cells, is therefore written by the asynchronous Clipboard API, whose promise the browser waits
for ([ADR-0005](./0005-copy-refuses-rather-than-truncates.md)), and made in parts of about 12 milliseconds, between which the page paints, scrolls and
hears an Escape.

- **It is started inside the event**, so it is the user's own gesture and asks for no permission, as a copy past the Window always has been.
- **Once made, it is written on a copy event of the grid's own where the browser makes one**, for as long as the call lasts, and by the write
  already begun everywhere else. Chrome reads the HTML of an asynchronous write over again, for 0.8 to 1.4 seconds per million cells, on the page's
  own thread and in one go: the page made in parts would stand still at the end after all. The same text and HTML written on a `copy` event take
  0.08 seconds, because an event's data is taken as it is. So the grid runs `document.execCommand('copy')` with the made copy in hand and gives the
  asynchronous write up when the event took it. Chrome makes that event for about five seconds after the key, and only in a window that has the
  keyboard; past that the write already begun lands as it would have, later by that second or so, also for a user who has gone to another window
  meanwhile. **Nothing depends on the event being made**, which is what
  [ADR-0005](./0005-copy-refuses-rather-than-truncates.md) refused `execCommand` for: the outcome is the same copy either way. It is tried only for HTML of
  more than 500,000 characters; below that the second reading is too short to see.
- **20,000 cells take about 40 ms.** Below it a part and its bookkeeping cost more than they save, and Ctrl+C of what is on the screen stays
  the synchronous copy no browser can refuse.
- **A page that may not write the clipboard without the event** (one served over plain HTTP, or framed without `clipboard-write`) still copies
  what the grid holds on the event, however long that takes: it copied before, and it must not stop. One that would need the asynchronous
  route there, past the Window or from the menu, is refused as `clipboardUnavailable` and says so; it threw.
- **What is copied is what stood when the copy was asked for.** Rows are immutable, and a changed order or changed columns refuse it, as
  before. ExSheet's Sheet does change, so a copy of it hears of a change before it happens and makes the rest of itself first.
- **The turn between two parts is a message, not a timer**: a page in the background has its timers held to one a second, and the user is often
  already in the window they mean to paste into.

### 3. Escape cancels it, and so does the button

An Escape while the notice shows a copy cancels it: nothing is written, and that is said. It comes before the outline of the copy before
(ADR-0170) and before leaving the grid (ADR-0012), and it does nothing else. An Escape while the notice says what became of a copy takes that
line away and does nothing else, so an Escape that comes just as the copy lands closes nothing behind it.

This is the third outcome that depends on timing, on ADR-0240 section 12's terms: a cancel exists to race what it cancels, and both outcomes
are said. A copy already handed to the browser cannot be called back; it lands, and says so.

The button is there for a finger, which has no Escape, and is 44 px tall under one.

### 4. A paste made while a copy is being written waits for it

Ctrl+C, then Ctrl+V: the clipboard still holds what it held before, and pasting that would write the wrong cells with nothing to show for it. In the
grid that is making the copy, the paste takes its place in the Input Order, waits, and pastes what the copy wrote. Escape cancels both. If the copy
lands nothing, the paste is refused as cancelled. Pasting elsewhere cannot be held back; there the notice is what tells the user to wait.

### 5. Who gives the rows, and who answers the copy, may say how far they are

- `rows(range, signal, reading)`: a Grid Source is told which columns the copy takes (`reading.columns`) and may tell how many rows it has
  (`reading.onProgress`). Both are there to be used or not; a source written before them is asked as before, and its copy shows no share.
- `copyAnswerAsync(request, signal, tell)`: the Consumer's answer may tell the share it has done.
- **Both `copyAnswer` and `copyAnswerAsync` may be given.** The first answers a copy of 20,000 cells or fewer on the copy event, the second a
  Large Copy. Until now the asynchronous one was refused beside the other.
  Blazor's grid still takes one of the two: every copy it answers is asked over the interop, and takes the asynchronous route.

### 6. Blazor's rows cross in parts, and only the columns copied

.NET answers rows for a copy in parts of about a million characters or 40 ms of work, whichever comes first, and the browser asks for the next
until it has them all. It sends the cells of the columns copied and no others, and none of what only a painted row needs. So no answer comes near the
size .NET refuses, the circuit is not held by one message, the share done is known, and an Escape stops it on both sides. The Consumer's
`FetchRowsAsync` is asked once, as before.

Columns replaced while the rows cross are not the columns asked for: the rest is not sent, and the copy is refused.

### 7. ExSheet copies one column whole, and takes it back

ExSheet's cap on a copy is one column whole, 1,048,576 cells, the number one edit of it writes
([ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md) item 10). What it copies it must also take back, so its cap on what one paste reads goes
from 16 MB to 64 MB: a column with a number in every cell is 59 MB, and one with nothing in it 21 MB. A fill or an edit that would read more than
1,000,000 cells is refused as before: `writeReadCellCap` is that limit now, apart from the copy's, and is the copy's unless given.

## Rejected

- **A spinner, or a bar that moves by itself.** It says that something runs, never how long, and it goes on turning when nothing does. What moves
  over the grid costs a composited layer for as long as it moves (ADR-0027 P8).
- **A notice only after a second.** Whether it showed would depend on the machine, and so would every picture and every test of it.
- **The line taken away after some seconds.** A user who looked elsewhere meanwhile, which is what a long copy is for, would find nothing.
- **A worker thread.** The rows are the Consumer's objects and their formats its functions; neither crosses to a worker.
- **Trimming what an ExSheet column holds nothing in.** It would copy fewer cells than were selected (ADR-0005), and pasting them over a column that
  holds more would leave the rest of it standing.
- **Raising the grid's own cap.** What it guards, the memory of a tab, has not changed.

## Consequences

CP-38 to CP-46 in `docs/definition-of-done.md`; CP-6 speaks of a copy of at most 20,000 cells. **Copy Notice** and **Large Copy** are in `CONTEXT.md`.

A test or a script that read the clipboard straight after Ctrl+C over more than 20,000 cells in hand now has to wait for the Settled Mark, as for
every copy past the Window (ADR-0220).

Measured beside the code before it, in the same container (React, rows in hand, headless Chromium, four runs; milliseconds until the clipboard held the
copy, and the longest time the page stood still):

| Cells | Before | Standing still | After | Standing still |
|---|---|---|---|---|
| 10,000 | 9 to 18 | 17 | 9 to 15 | 17 |
| 100,000 | 70 to 103 | 58 to 88 | 84 to 100 | 26 to 33 |
| 1,000,000 | 1,090 to 1,293 | 949 to 1,126 | 786 to 994 | 80 to 119 |

Blazor, one column of eleven copied, seconds until the copy was over: WebAssembly 0.3 for 100,000 rows (4.6 before) and 2.5 to 2.9 for 1,000,000; Server on
localhost 0.2 (2.2 before) and 1.7 to 1.8, over ten messages of which the largest is 2.1 MB. The page never stood still for more than 144 milliseconds.

Left open: a copy of a million cells still holds its text and its HTML in memory at once, because the clipboard takes them whole. A copy that takes
longer than about five seconds still ends with Chrome's second reading of its HTML, during which the page stands still for about a second.
