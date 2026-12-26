# What is copied or exported is the data as it is, and a formula in it is the Consumer's to neutralise

*Decided with the user on 2026-12-14, in the project thread "Add security and stability pages". The user was asked on
a decision card how the family treats formula injection, a cell beginning with `=`, `+`, `-` or `@` in what is
copied or exported, and chose "write the data as it is" (データはそのまま書き出す), which was recommended, over an
option that neutralises such cells when the Consumer asks and one that neutralises them always.*

*Amended the same day, with the user: shown how other grids treat it, the user asked that the family match AG Grid
("AG Gridとは同じくらいにしておいてほしい"). AG Grid writes the data as it is by default and offers `sanitizeFormulas`
on its CSV export, off unless set; it has no such option on the clipboard. So the one file the family exports as CSV,
ExChart's, takes the same opt-in, and the copy stays as decided below. See "The opt-in on a chart's CSV".*

*2026-12-24: ExPivot exports CSV too since [ADR-0886](./0886-a-report-leaves-as-csv-as-a-page-to-print-and-as-a-picture-from-one-table-read-whole.md),
under this decision and with the same opt-in, `sanitizeFormulas`, off unless set.*

*2026-12-26: ExGrid's table is written as CSV too since [ADR-1004](./1004-a-table-leaves-the-grid-as-csv-or-xlsx-by-functions-the-application-calls-over-its-own-source.md),
with the same opt-in. It reads the kind of a cell's value, so a number is never changed even where the file is asked for the text a
column shows.*

## Context

Formula injection (also called CSV injection) is the attack OWASP describes: text an untrusted person typed, such as
`=HYPERLINK("https://…","Click")` or a DDE call, reaches a spreadsheet through an export or the clipboard, and the
spreadsheet reads it as a formula. The usual mitigation is to write such a cell with a leading `'` or a tab, which
changes the data.

What the family writes, read on 2026-12-14:

- **ExGrid's copy** writes two flavours in one operation (ADR-0005): `text/plain`, the displayed text as TSV, and
  `text/html`, the raw value in a table Excel prefers. The same holds for ExSheet and ExPivot, which copy through
  ExGrid's core.
- **ExChart's CSV** (`chartCsvLong`, `chartCsvWide`, the Chart Menu's download) writes series and point names, which
  are the Consumer's data, quoting a field with a comma, a quote or a line break and nothing else.
- **ExSheet's `.xlsx`** writes a text cell as a shared string (`t="s"`), which Excel never evaluates, and a formula
  only where the cell's Entry is one (ADR-0330). It is not open to the attack.
- [SECURITY.md](../../SECURITY.md) (PR #598) already said that no package rewrites such a cell, without a decision
  behind it.

## Decision

**The family writes the data as it is.** A copy and an export carry every cell's text unchanged, whatever it begins
with. No package prefixes, quotes or refuses a cell because it begins with `=`, `+`, `-`, `@`, a tab or a carriage
return.

- **Why.** This component displays money ([CLAUDE.md](../../CLAUDE.md)'s spine, first rule): a copy that quietly
  differs from the cell is wrong in a way that looks right. A rule on the first character also reaches legitimate
  values, `-1,234.50` in a displayed text or `+81 3 …` in a phone number, and the grid cannot tell text an untrusted
  person typed from text the application wrote: only the Consumer knows where its data came from
  ([ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md): the grid neither holds nor executes).
- **Where the Consumer neutralises.** In its source, before the grid is handed the rows, when the cell should show
  the neutralised text too; or in its copy answer (`copyAnswer` on the Script Core, `CopyAnswer` and
  `CopyAnswerAsync` on Blazor, ADR-0050 item 9), which writes both flavours itself, when the cell should show the
  data as it is and only what leaves the page should change; or in its own export. The Docs Site's Security page
  shows each.
- **What this does not cover.** The `.xlsx` ExSheet writes, which carries text as text. A paste into the grid,
  which the grid reads as the cells' values and never evaluates in ExGrid, and which ExSheet reads as an Entry as
  Excel does (a pasted `=` is a Formula there, by design).

## The opt-in on a chart's CSV

*(2026-12-14, the amendment above.)*

- **A chart's saved CSV can be made safe for a spreadsheet when the Consumer asks.** `sanitizeFormulas` on ExChart
  (`sanitizeFormulas` in the Script Core's options and React's props, `SanitizeFormulas` on the Blazor component), on
  ExBoard for every chart it draws, and as an argument of the writers themselves (`chartCsvLong`, `chartCsvWide`, and
  `ChartCsv.Long` and `ChartCsv.Wide` in `ExChart.Engine`). **Off unless set**, as AG Grid's is.
- **What it does, as AG Grid's does.** A field that begins with `=`, `+`, `-` or `@`, their full-width forms (`＝`,
  `＋`, `－`, `＠`), a tab, a carriage return or a line feed is written after a single quote, and then quoted as CSV
  quotes any field. A number is left as it is whatever its sign, as AG Grid leaves `-5`: the file writes a number in
  invariant digits (`-5`, `1.5E-06`), so a field that reads whole as one is a value, never a formula. Headers, series
  names, axis labels and point names are fields like any other.
- **Verified as far as this repository can.** The shared cases (`tests/cases/chart/csv.json`) hold the C# and the
  TypeScript writers to the same bytes, and a layer-2 test holds the saved file to them. What Excel does with the
  quote is OWASP's and AG Grid's description, not checked here (no runner has Excel); OWASP notes that a quote can be
  lost when Excel saves the file again, which is why it stays the Consumer's choice and not a default.
- **The copy is unchanged.** AG Grid's clipboard has no such option either; its `processCellForClipboard` is the
  family's `copyAnswer`, where a Consumer neutralises as the Decision says. The view "View as table" shows is not a
  file, and is unchanged.
- **`ChartCsv.Long` and `ChartCsv.Wide` gain a parameter.** Each takes `bool sanitizeFormulas = false` after `view`,
  in place of the signature without it: source-compatible, so a Consumer that compiles against the new version
  changes nothing.

## Rejected

- **Neutralise when the Consumer asks** (an option on the copy and on ExChart's CSV that writes a leading `'`). It
  keeps the data intact by default, but what `'` does in Excel's HTML paste, which is the flavour Excel reads, could
  not be checked here: no runner of this repository has Excel. Shipping a defence nobody verified is the quietly
  wrong option. It can be taken later, with that check, by a new decision. *(2026-12-14: taken for a chart's CSV,
  see "The opt-in on a chart's CSV", where the bytes written are what the tests hold; still rejected for the copy,
  where it would change the HTML flavour Excel reads, which nothing here can check.)*
- **Neutralise always.** Every copy and every CSV would differ from the cells, and a negative number written as text
  would be changed along with an attack.

## Consequences

- SECURITY.md says it under "What is copied or exported is your data as it is", citing this ADR; the Docs Site's
  Security page says it with the three places to neutralise.
- No code changes, no Change Note: the behaviour is the one every version shipped. *(2026-12-14: the opt-in on a
  chart's CSV is a code change, with a Change Note for ExChart and one for ExBoard; the Docs Site's "Reading and
  export" page for ExChart says it, and the Security page and SECURITY.md name it.)*
