# An AI redraws a Board whole, and keeps what the user changed unless it changed it too

*Decided 2026-12-22 with the user, inside the work asked for in [ADR-0720](0720-an-ai-hands-a-board-its-data-by-value-or-by-name.md).
After an AI has drawn a Board, the person asks for a change ("show the losses in red", "sort by P&L"). The user chose
that the AI sends the Board again, whole, through `draw_board`, over a second tool that sends only a diff: the data
travels by name, so a Board sent again costs the few hundred tokens of its instructions, while a second tool's
definition costs tokens on every turn; a diff written against a picture of the screen the AI no longer has right is
quietly wrong; and one entry point stays one. A diff tool may be added later, beside this, for a Board of many views.*

*[ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md) already keeps what the user
has changed (a Board Diff) through a Board bound again. Two things were missing for a Board an AI sends again: where
the AI's new Board and the user's change set the same thing, the user's change won, so "sort by P&L" was not done
after the user had sorted by Day, and the page looked plausible (spine rule 1); and the answer did not say what the
user had changed, so the AI described a Board the user was not looking at.*

## Decisions

- **The AI's change wins where the two meet, and nowhere else.** A Board laid over a Board Diff, given the Board the
  Diff was made on (`drawn`), drops each part of the Diff that the new Board sets differently from the Board drawn:
  a grid's sorts, its filter, its columns' order, a column's width, a column's pin; a pivot's layout; a chart's
  range and axis scale, when its `axis` changed, and what the user had gone into there, when that or its series' `x`
  changed ([ADR-0937](0937-a-position-opens-into-what-is-under-it-and-the-trail-above-the-plot-is-the-way-back.md)). Every other part of the user's change is kept. A part the AI did not
  touch is the user's; a part the AI touched since the user changed it is the AI's newer instruction. Both are
  decided by what each said last, never by timing (spine rule 6).
- **A hidden column and a hidden series are kept.** A Board cannot write either, so no new Board sets them
  differently; ADR-0340's fitting still drops one the Board no longer shows.
- **`"reset"` lets the AI drop the user's changes on views it names**, `"reset": ["table"]`, beside `board` and
  `data` in the call: the way to answer "show everything again" or "undo my sort", and the only way to show a column
  the user hid. A name that is not one of the Board's views is refused by its path, `reset[0]`.
- **The answer says what of the user's changes it kept, and what it dropped.** After the views: `Kept of the user's
  changes: table sorted by P&L descending and filtered on Desk, hiding Fees; line hiding P&L.` A width, an order or a
  pin is not said, since none changes a figure the user reads; a pivot's layout is said as its sentence already says
  it, marked as the user's. Then each part dropped, one sentence naming its path, as ADR-0340's fitting says them:
  `Dropped of the user's changes: views.table.grid.sorts: the Board sorts this grid anew.` Neither sentence is
  written when the user changed nothing, so a first drawing's answer is as before.
- **The host hands the answer the Diff it holds and the Board it drew** (`answerBoardSpec(json, tables, { diff,
  drawn })`, C#'s `BoardAnswerOptions.Diff` and `Drawn`), and draws the Board bound, its Diff with it.
  A Board component handed a new Board with no new Diff does the same against the Board it shows, so a host that hands
  only the new Board draws what the answer said.
- **Both sides alike**, held by the shared `boardCall` cases, which gain `drawn` (the call drawn before) and `diff`.

## Consequences

- `draw_board`'s schema gains `reset`, and `BindBoardOptions` gains `drawn`; a Change Note (ADR-0190).
- The user's change to a part the AI then set is gone: the Board does not offer it back. The answer names it, so the
  AI can say so to the person; drawing it again is the person asking again.
- A host that keeps a Diff per user (ADR-0340) and redraws from an AI's newer Board keeps it whole only where the AI
  left the parts alone, as the person would expect from asking for a change.

*Note of 2026-12-26, [ADR-0966](0966-an-ai-draws-on-a-chart-and-is-told-what-the-user-drew.md):* what the user draws on a chart is kept in the same way. One of the Board's own Sketches that they changed is matched by what the spec writes of it, wherever it
stands in the list now.
