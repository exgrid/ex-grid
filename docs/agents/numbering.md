# Numbers reserved per branch

Several branches are written at once, each by its own session. An ADR, a ticket, a Windows run or a
Sheet Document version takes a number. Two branches that take the same number never conflict in git,
because their files have different names. The collision only shows after both have merged, as two
ADR-0063s. So **a branch takes numbers only from a block reserved for it here.**

- **To reserve:** write a file of your own in [`numbering/`](numbering), in your own pull request:
  `adr-0920.md` for the ADRs from 0920, `sheet-document-16.md`, `exsheet-ticket-300.md`, `windows-run-19.md`. It
  says the numbers, the branch and what they are for, as a row below does. Take a block of ten ADRs, the next no
  file and no row has. Where a project's coordinator gives out the blocks, take the one it gives: it knows the
  blocks of the branches that have not merged. Don't take a number between blocks. *(Since 2026-12-24,
  [ADR-0920](../adr/0920-layer-three-runs-in-lanes-and-a-tree-judged-green-is-not-judged-again.md) section 6. Until
  then a reservation was a row in the tables below, and every branch wrote its row at the same place: of the
  eleven stacks of pull requests open that day, ten changed the last line of the first table, so each one that
  merged made the others conflict. **The tables stay as they are and take no new row.** Until 2026-10-05 the
  reservations were pushed to `claude/exsheet-start-8cx3v1`, which is no longer worked on, and then to `main`,
  which a session cannot push to.)*
- **When a branch merges,** its file or its row stays. Its unused numbers stay unused.
- **A number already used on two branches** is settled by moving the later branch's into its own
  block. The ADR says what it was numbered before.

## ADRs (`docs/adr/`)

| Numbers | Branch | Note |
|---|---|---|
| 0001–0058 | `claude/exsheet-start-8cx3v1` and earlier | in |
| 0059–0070 | `claude/expivot-mudblazor-wrapper-j25225` | ExPivot, PR #39 |
| 0071–0079 | `claude/exsheet-cell-format` | Cell Format. Its ADR was numbered 0063 until 2026-10-01 |
| 0080–0089 | `claude/exsheet-keyboard-field` | Pointing Scope's line: the Keyboard Field (ticket 79's way, decided 2026-10-02) |
| 0090–0099 | `claude/exsheet-part-c` | Part C of the eleventh Windows run: what ADR-0071 left to the next PR |
| 0100–0109 | `claude/trusting-babbage-1tpuqo` | The Sheet Toolbar: ticket 54 shipped as part of ExSheet (grilled 2026-10-02) |
| 0110–0119 | `claude/update-repository-description-40up8q` | The documentation site on GitHub Pages, and how its code examples are shown |
| 0120–0129 | `claude/excel-formulas-management-4clj80` | ExSheet's function catalogue: `TODAY` and `TEXT`, the P1 functions that need a decision |
| 0130–0139 | `claude/selection-summary` | The Selection Summary: Excel's status-bar figures over a selection (grilled 2026-10-05) |
| 0140–0149 | `claude/exgrid-live-data` | ExGrid's live data: the Row Key, live Grid Sources, and writes refused when what the user saw changed (grilled 2026-10-05) |
| 0150–0159 | `claude/live-data-next` | Live data continued: a pushed Window's vouch and ExPivot's report across redraws. ADR-0151 to ADR-0153 continue on `claude/live-data-best`; 0150 and 0154 were not taken there and stay unused |
| 0160–0169 | `claude/live-data-next-cc` | Live data continued, the Claude Code track run beside `claude/live-data-next` for comparison: the same tickets, decided separately. `claude/live-data-best`, the two merged on 2026-10-08, carries ADR-0160 and ADR-0161 and continues this block: 0162 is next |
| 0170–0179 | `claude/modified-mark-and-copy-range` | The Copied Range: a copy outlined with dashes while the clipboard still holds it (decided 2026-10-07) |
| 0180–0189 | `claude/backlog-cleanup` | ExSheet's last Decide functions: the random functions (ADR-0180) and `LET` (ADR-0181), decided with the user 2026-10-10; a remote report's read-ahead (ADR-0182) and the Range Request Margin (ADR-0183), decided 2026-10-11 |
| 0190–0199 | `claude/docs-site-releases-roadmap` | The Docs Site restructured after mudblazor.com and ag-grid.com: Release Notes, the Roadmap, and how the site is published (decided with the user 2026-10-11) |
| 0200–0209 | `claude/first-stable-release` | What the first stable version needs: its scope, the public C# surface, the Blazor Server declaration, and ADR-0042 rewritten at sign-off (decided with the user from 2026-10-11) |
| 0210–0219 | `codex/handoff-toolbar` | More Colours opening keyboard and committing held text (decided with the user, 2026-10-14) |
| 0220–0229 | `claude/settled-signal` | A test reads once the grid says it has settled, and a red is never settled by a re-run (decided with the user, 2026-10-16) |
| 0230–0239 | `claude/races-220-224` | Tickets 220 to 222: a key typed at once after a change of state means what it means typed slowly (decided with the user, 2026-10-17) |
| 0240–0249 | `claude/project-thread-8j2tu3` | One Input Order per product instance, for machine-speed input (decided with the user, 2026-10-18) |
| 0250–0259 | `claude/project-thread-8l24i3` | ExChart: the charting product, grilled with the user from the research on `research/excharts` (2026-10-19) |
| 0260–0269 | `codex/responsive-touch-design` | Responsive layout and touch across ExGrid, ExSheet and ExPivot; scoped browser interop (decided with the user, 2026-10-19) |
| 0270–0279 | `claude/project-thread-7nu0zc` | ExChart's components, grilled with the user beside M1's implementation: tooltip, legend, Chart Filters, the 3D surface, accessibility (2026-10-19) |
| 0280–0289 | `claude/project-thread-yozdqm` | ExChart's Showcases and pages, the MudBlazor Wrapper, the files entry, shipping and checks, grilled with the user (M4 and later, 2026-10-19) |
| 0290–0299 | `claude/project-thread-w5eo0t` | ExChart's scatter and fitted lines, put into the first version and grilled with the user (2026-10-19) |
| 0300–0309 | `claude/project-thread-umb8fm` | ExChart's candlesticks (Price Range), volume and intervals, grilled with the user (2026-10-20) |
| 0310–0319 | `claude/exchart-surface-remaining-d2lukv` | ExChart's 3D surface: the colour bar and colours that diverge from a centre, the Consumer's triangle mesh, and axes placed by value or logarithm (the three left open by ADR-0274; the user asked for all three, 2026-10-20) |
| 0320–0329 | `claude/project-thread-2f4kcm` | ExChart's Chart Spec: a declarative entry an AI writes, nodes and edges, and the Chart Source, grilled with the user (2026-10-20) |
| 0330–0339 | `claude/project-thread-5x47er` | ExSheet's `.xlsx` (ADR-0330) and the Workbook it waits on (ADR-0331), grilled with the user 2026-10-20. Numbered 0320 and 0321 on the branch until 2026-10-20, when the block was found taken |
| 0340–0349 | `claude/project-thread-2m226m` | ExBoard: the family as an AI's visualisation tool, a Board an AI composes once and a workflow reuses, its typed inputs, and the grid built at run time, grilled with the user (2026-10-20) |
| 0350–0359 | `claude/project-thread-6ny54c` | 0.3.0: ExGrid's core in TypeScript, taken by React and by Blazor's ExGrid (decided with the user, 2026-10-24) |
| 0360–0369 | `claude/project-thread-3sdzq1` | Input Order's remainder: a box's first control taking the keyboard from the grid's script where no grid stands (ExPivot's report not yet drawn; ADR-0360, chosen by the user 2026-10-24; numbered 0350 on the branch until the block was found taken), and ticket 07's differential test, with a press on the cell being edited keeping the edit (ADR-0361) and a press let through for its drag taking its place among the held inputs (ADR-0362) |
| 0370–0379 | `claude/project-thread-ubb577` | 0.3.0 for the whole family: everything, engines included, in TypeScript, and Blazor wrapping it (ADR-0370, decided with the user 2026-10-25; numbered 0351 on the branch until the same day, when 0351 was found to be in ADR-0350's block) |
| 0380–0389 | `claude/project-thread-ba3868` | Validation that answers later: a verdict or a refusal as a promise, the input behind it waiting, Blazor carrying it (ADR-0380, decided with the user 2026-10-26 from the survey of AG Grid and Apex Grid), and rules over the whole collection (ADR-0381, the same day) |
| 0390–0399 | `claude/project-thread-qwl4ao` | React's design-system Wrappers: Mantine first and MUI, both in 0.3.0, over the same Chrome slots (ADR-0390, decided with the user 2026-10-26) |
| 0400–0409 | `claude/project-thread-b2x605` | Expandable Header Groups: a toggle the grid draws and notifies, the Focus kept across it, and the Hidden Mark (ADR-0400, decided with the user 2026-10-27) |
| 0410–0419 | `claude/project-thread-sh93yf` | The Blazor adapters' slots: how a Blazor adapter fills the Script Core's Chrome and Template slots with Razor (ADR-0410, proposed 2026-10-27), and what else finishing ExPivot's Blazor adapter needs decided |
| 0420–0429 | `claude/project-thread-puo7a6` | Blazor's ExChart over its Script Core: format codes and the Consumer's own script in place of a .NET function the browser's drawing would call (ADR-0420, decided with the user 2026-10-28), and a Consumer's context commands answered later, for the Chart Dock over the Script grid (ADR-0421, decided with the user 2026-10-28) |
| 0430–0439 | `claude/project-thread-38pg92` | Blazor's ExSheet over its Script Core: the Pointing Scope kept as it is, held in the browser, and the grids it registers (chosen with the user 2026-10-28) |
| 0440–0449 | `claude/project-thread-63tdem` | The C# core removed (ADR-0370 step 3): what Blazor's Script ExGrid carries of the Razor component's surface first, and how (ADR-0440, 2026-10-29) |
| 0450–0459 | `claude/project-thread-r6u9gd` | The rows once checked by hand run on CI's own Windows and macOS desktops (ADR-0450, asked for by the user 2026-11-02); layer three's reds fixed by their cause (ADR-0451, asked for by the user 2026-11-03) |
| 0460–0469 | `claude/project-thread-gl335c` | A Sheet given a smaller size than Excel's, for issue #511: nothing held past it, and a Reference past it reading the empty cell (ADR-0460, the user put it in the next release, 0.2.0, on 2026-11-02) |
| 0470–0479 | `claude/project-thread-v6bw1r` | Find All: Excel's list of every match, asked of the Consumer in pages (ADR-0470, the user put it in 0.2.0 on 2026-11-03) |
| 0480–0489 | `claude/project-thread-rbcyag` | Dragging a Reference Outline by its edge or corner square to move or resize its Reference, ticket 31 (ADR-0480, the user put it into 0.2.0 on 2026-11-03). 0470–0479 were taken by the Find All branch the same day |
| 0490–0499 | `claude/project-thread-7jhvvd` | A cell's Fill split diagonally between two colours, for a Consumer comparing two sides against a base (quant-workspace's XVA what-if page; the user agreed to the direction 2026-11-07) |
| 0500–0509 | `claude/project-thread-plcwbp`, then `claude/project-thread-762tto` | The Header Display: a compact header with one box for the column menu and the column's state (ADR-0500, asked for by the user 2026-11-10), and the funnel on a filtered column's ▾ under the standard header too (ADR-0501, decided with the user 2026-11-10). Reserved in the branch's own pull request, whose session could not push to `main`: a branch that takes 0500 before it merges moves to its own block. ADR-0502, the box a header with no ▾ takes for a filtered column's funnel (decided with the user 2026-11-11), continues the block on `claude/project-thread-762tto` after the first branch merged: the same line of work, taken in that branch's own pull request for the same reason |
| 0510–0519 | `claude/project-thread-8o4p9u` | The Culture Table: a Held Culture's conventions read from a table the family holds, by the C# engines too, and not from the machine's ICU (ADR-0510, decided with the user 2026-12-07), and a Consumer's own conventions for a Held Culture, carried in its name (ADR-0511, decided with the user 2026-12-08). Reserved in the branch's own pull request, since a session cannot push to `main` |
| 0520–0529 | `claude/project-thread-mq15ll` | A column's Editable asked of the row, and every write judged on the cells it covers, for issue #573 (ADR-0520, decided with the user 2026-12-10). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0530–0539 | `claude/project-thread-kix2xm` | Keeping up with upstream: a bot for the pins, the weekly Upstream Watch for what is not pinned, and a declared range moved only by decision (ADR-0530, asked for by the user 2026-12-11, who chose Dependabot the same day). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0540–0549 | `claude/project-thread-y4rqvy` | What the family gives a coding agent beyond the site's text: skills for a Consumer's agent, kept in `skills/` (ADR-0541, asked for by the user 2026-12-11), and a key-less MCP server on npm and on nuget.org (ADR-0540, of which the user chose both forms 2026-12-11; it follows in its own pull request). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0550–0559 | `claude/project-thread-byac09` | The Starters: `dotnet new exgrid` and `npm create @ex-grid` write a first application and ship on the train (ADR-0550, the user chose a Starter for React beside the Blazor one on 2026-12-11). Reserved in the branch's own pull request: a session cannot push to `main`. |
| 0560–0569 | `claude/project-thread-243fcz` | What the packages compute does not move with the .NET they run on: the family's own reading of a double as a decimal, an hour written 24 refused, and what it takes to say a .NET is supported (ADR-0560, asked for by the user 2026-12-11). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0570–0579 | other project threads | held by branches open beside `claude/project-thread-3yqge6` on 2026-12-14, as that branch was told; each records its own row in its pull request |
| 0580–0589 | `claude/project-thread-er6a3p` | The accessibility evidence set: the Cell Editor's ARIA contract (ADR-0580), a column's width and order changed from its menu without dragging (ADR-0581, the user chose the column menu 2026-12-14), forced colours in every shipped stylesheet (ADR-0582), the self-assessed conformance report (asked for by the user 2026-12-14), and the report's open gaps closed (ADR-0583, asked for by the user 2026-12-15). Given this block by the project's coordinator, as 0570–0579 was given to another thread the same day; reserved in the branch's own pull request: a session cannot push to `main` |
| 0590–0599 | `claude/project-thread-7pe7r8` | Security and stability: the family's scripts write every style through the CSSOM so a Content Security Policy refuses none (ADR-0590, asked for by the user 2026-12-14), and what is copied or exported is the data as it is (ADR-0591, decided with the user the same day; a chart's CSV neutralises formulas when asked, as AG Grid's does). Reserved in the branch's own pull request: a session cannot push to `main`. Taken as the coordinator named it |
| 0600–0609 | `claude/project-thread-3yqge6` | Pinned Rows: the leading and trailing rows of the result held against the Viewport's top and bottom edges (ADR-0600, proposed 2026-12-14). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0610–0619 | `claude/project-thread-fz1o0s` | The grid is an element of its own that owns the rows, and the root is its frame (ADR-0610, issue #628: axe's `aria-required-children` on every grid root, decided with the user 2026-12-15). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0620–0629 | `claude/project-thread-9i9sgo` | A grid's name, carried by its root and its Keyboard Field, for issue #629 (ADR-0620, decided with the user 2026-12-14). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0630–0639 | `claude/project-thread-ao119e` | The browser measures each font once per document, so a grid takes any font size and family (ADR-0630, issue #636, decided with the user 2026-12-15). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0640–0649 | `claude/project-thread-1sfpdl` | ExPivot's Later rows and its report written to `.xlsx` (ADR-0640, decided 2026-12-15). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0650–0659 | `claude/project-thread-hpiagg` | A Sheet's protection: cells are Locked and a Protected Sheet refuses what would change them (ADR-0650, decided with the user 2026-12-15). Reserved in the branch's own pull request: a session cannot push to `main`. |
| 0660–0669 | another thread of the same project | Reserved by the project's coordinator on 2026-12-16 (the Docs Site's export Example); that branch writes its own row |
| 0670–0679 | `claude/project-thread-gwrhr3` | A version is tagged from a form that checks it first and starts its release (ADR-0670, asked for by the user 2026-12-15). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0680–0689 | another thread of the same project | Reserved by the project's coordinator on 2026-12-16 (the net10/net11 Script Core build race); that branch writes its own row |
| 0690–0699 | `claude/project-thread-eqp5im` | Ready pull requests merge together on a train that CI judges once (ADR-0690, asked for by the user 2026-12-16) |
| 0700–0709 | `claude/project-thread-4ah6ep` | Touch for 0.6.0: the touch path is the Script Core's, every Chrome (Built-in, MudBlazor, Mantine, MUI) carries it, and 0.6.0 ships all three products whole (ADR-0700, decided with the user 2026-12-18). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0710–0719 | `claude/project-thread-va16w8` | The bundled source groups its rows and the grid draws a row's toggle (ADR-0710, asked for by the user 2026-12-22), and an open group's row is held under the header (ADR-0711). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0720–0729 | `claude/project-thread-hpqv1f` | An AI hands the family its data and its instructions as JSON, by value or by name, and changes what it drew (ADR-0720, asked for by the user 2026-12-22; ADR-0721, a grid column toned by its sign; ADR-0722, a Board sent again keeps what the user changed unless it changed it too; ADR-0723, draw_board's definition teaches a chart and a pivot in full). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0730–0739 | `claude/project-thread-rzf89q` | ExSheet's remaining Later rows, one pull request each: a Sheet's Frozen Panes first (ADR-0730). Given by the project's coordinator on 2026-12-22, with 0710–0729 and 0740–0749 to other threads of the same project, which write their own rows. Reserved in the branch's own pull request: a session cannot push to `main` |
| 0740–0749 | other threads of the same project | Reserved by the project's coordinator on 2026-12-22 (.NET 11); that branch writes its own row |
| 0750–0759 | `claude/project-thread-cop3fu` | ExChart's bars (ADR-0750, asked for by the user 2026-12-24), the same bars lying across (ADR-0753), its waterfall (ADR-0751), the names of every labels axis (ADR-0754), ExPivot's pivot chart (ADR-0752) and the groups those names stand in (ADR-0755), one pull request each. Given by the project's coordinator on 2026-12-24, with 0760–0819 to other threads of the same project, which write their own rows. Reserved in the branch's own pull request: a session cannot push to `main` |
| 0760–0819 | other threads of the same project | Reserved by the project's coordinator on 2026-12-24, a block of ten each (key figures and a figure view, a Sheet's conditional formats, ExPivot's Later rows, undo in ExGrid, an AI's charts and sheets, ExChart's features); each branch writes its own row |
| 0820–0859 | other threads of the same project | Given by the project's coordinator on 2026-12-24; each branch writes its own row |
| 0860–0869 | `claude/project-thread-4hpy5s` | ExGrid's tree: a row says how deep it stands (ADR-0860), the bundled source shows rows as a tree by their parents' keys (ADR-0861), and the Group Panel above the header (ADR-0862). Reserved in the branch's own pull request: a session cannot push to `main` |
| 0870– | free | reserve a block of ten |

## ExSheet tickets (`docs/specs/exsheet/issues/`)

| Numbers | Branch | Note |
|---|---|---|
| 01–43, 59–75 | `claude/exsheet-start-8cx3v1` and the branches merged into it | in |
| 44–58 | `claude/exsheet-cell-format` | Cell Format |
| 76–80 | `claude/exsheet-after-run-13` and its successors | Pointing Scope's line. 76 is PR #41 |
| 81–99 | `claude/exsheet-cell-format` | Cell Format, continued |
| 100–119 | `claude/exsheet-cell-format` | Cell Format, the fourteenth Windows run's answers |
| 120–139 | `claude/exsheet-after-run-16` and its successors | Pointing Scope's line, continued: the sixteenth Windows run's answers |
| 140–159 | `claude/exsheet-part-c` | Part C of the eleventh Windows run: what ADR-0071 left to the next PR |
| 160–179 | `claude/trusting-babbage-1tpuqo` | The Sheet Toolbar |
| 180–199 | `claude/dod-gaps-sheet-pivot-tests` | Closing the Definition of Done's unproven ExSheet rows before 0.1.0: 180 is a structured reference written in its table's declared case (decided with the user 2026-10-13, after 0.1.0) |
| 200–219 | `claude/settled-races` | Two Server-host races found by run 18a's F4 spec (#128): keys typed after the Name Box names the current cell, and a press right after Enter (2026-10-16) |
| 220–239 | `claude/spec-lint-races` | The waits between inputs the spec lint kept (#137), each a suspected race, made tickets with the user (ADR-0220 §2, 2026-10-17) |
| 240–259 | `claude/project-thread-mbbyg9` | A popover's opening focus that lands after the user has pressed inside it: found by #140's CI (SH-45 on the Server host, 2026-10-17) |
| 260–279 | `claude/project-thread-ivnmpy` | More Colours' mode taken back by the dialog's next render: found by #146's CI (Server host, 2026-10-17); 261, Normal font shown unchecked, found by the sweep for 260's pattern |
| 280–299 | `claude/project-thread-27m99g` | What macOS run 18 found layer 3 does not press on a Mac (2026-10-18) |
| 300– | free | reserve a block of twenty |

Another spec's tickets (`docs/specs/<feature>/issues/`) are numbered within that spec, and are not
reserved here.

## Windows runs (`docs/specs/exsheet/verify-on-windows-N.md`, branch `claude/exsheet-windows-verify-N`)

| Numbers | Branch | Note |
|---|---|---|
| 1–13 | written and run | the thirteenth is Pointing Scope's |
| 14 | `claude/exsheet-cell-format` | Cell Format, Excel only |
| 15 | `claude/exsheet-ime-and-scaling` | a real Japanese IME, VZ-14 at the current base, and ticket 74's readings asked of Excel |
| 16 | `claude/exsheet-keyboard-field` | a real Japanese IME on a selected cell (the Keyboard Field), and the Name Box and Escape cases left by the fifteenth |
| 17 | `claude/windows-run-17` | Before the release candidate: ExSheet's corpus, SH-28, SH-51/52, tickets 15 to 18's questions and ExPivot's 28 readings put to Excel, the screen readers, and the record of ExGrid's by-hand rows (decided with the user 2026-10-11; ADR-0208) |
| 18 | `claude/run-18-spec` (spec), `claude/exsheet-windows-verify-18` (the run) | The release candidate's run: ExGrid's by-hand rows renewed on `0.1.0-rc.1`, and what run 18a and its corrections left open (2026-10-17) |
| 19– | free | reserve one at a time |

## Sheet Document versions (`SheetDocument.CurrentVersion`)

| Version | Branch | What it added |
|---|---|---|
| 1–6 | in | — |
| 7 | in (Pointing Scope) | a Linked Table's key (ADR-0049) |
| 8 | `claude/exsheet-cell-format` | Font, Fill and Borders (ADR-0071, numbered 0063 before) |
| 9 | `claude/excel-formulas-management-4clj80` | a Linked Table's key of several columns (ADR-0058, amended 2026-10-03) |
| 10 | `claude/project-thread-hpiagg` | a Sheet's protection and a Cell Format's Locked (ADR-0650) |
| 11 | `claude/project-thread-rzf89q` | a Sheet's Frozen Panes (ADR-0730) |
| 12 | `claude/project-thread-rzf89q` | a Sheet's hidden rows and columns (ADR-0731) |
| 13 | `claude/project-thread-rzf89q` | a Sheet's AutoFilter (ADR-0733) |
| 14 | `claude/project-thread-rzf89q` | a Sheet's tab colour and whether it is hidden (ADR-0735) |
| 15– | free | reserve one at a time |
