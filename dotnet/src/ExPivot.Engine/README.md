# ExPivot.Engine

The pivot engine of ExPivot, with no UI and one dependency, `ExGrid.Data`. It aggregates a
**Snapshot** — the Ex family's immutable data, held in columns — under a **Pivot Layout** — which
fields stand in Filters, Rows, Columns and Values, with each one's settings — into a **Pivot
Report**: the rows, the label columns, the value columns and the header rectangles over them, as
Excel's PivotTable lays them out.

- **Items** are a field's distinct values: text told apart ignoring case and labelled by its first
  spelling, numbers by value, dates by their clock value, a Blank as `(blank)`, ordered as Excel
  orders them, by an **Order Key**, or by a Value Field. A Date column's **year, quarter or month**
  is a field of its own: `2026`, `Qtr3`, `Sep`, ordered by the calendar.
- **Hidden Items** leave their records out of every cell and every total.
- **Aggregations**: Sum, Count, Average, Max, Min, Product, Count Numbers, StdDev, StdDevp, Var,
  Varp. A total is aggregated from its records, never from the totals below it, and money stays
  exact: Integer and Decimal columns are summed as integers, never through a `double`.
- **The three report forms** — Compact, Outline, Tabular — with subtotals at the top or the
  bottom, grand totals, collapsed Items, several Value Fields (**Σ Values**) in rows or columns, at any place among their fields,
  and Show Values As: Excel's whole list, from % of Grand Total to differences, running totals and
  ranks along a Base Field.
- **Live data**: a Change Batch moves the Snapshot on, and the answer held for the current question
  is brought up to date from what the batch removed and added.

The engine's behaviour is the specification of ExPivot's semantics (ADR-0060 in the repository):
a server that answers a pivot itself is held to it.

> **ExPivot ships with ExGrid, at the same version;** upgrade them together. While the version is
> `0.x`, the API may change from one version to the next; each version's
> [Release Notes](https://ex-grid.com/release-notes) say what changed.

## Requirements

- **.NET 10 or .NET 11.** The package targets `net10.0` and `net11.0` and depends only on `ExGrid.Data`. It gives the same results on both.

## Install

```sh
dotnet add package ExPivot.Engine
```

Add `--prerelease` for a prerelease, a version with a suffix such as `-rc.1`.

## Declaring the fields: the standard way

Declare each field once, with a typed accessor and its pivot settings. The declaration makes both
the Snapshot column the records are read into — without boxing a value — and the Pivot Field over
it:

```csharp
using ExPivot.Engine;

record Trade(string Id, string Region, string Desk, string Tenor, DateOnly TradeDate, decimal Pnl, double Price);

var fields = PivotFields.Of<Trade>()
    .Key("Id", t => t.Id)                                        // the Record Key, for live data
    .Text("Region", t => t.Region)
    .Text("Desk", t => t.Desk, itemOrder: ["Rates", "Credit"])   // Excel's custom lists
    .Text("Tenor", t => t.Tenor, orderKey: Tenors.Months)        // ON, TN, 1W … 1Y6M … 30Y
    .Date("TradeDate", t => t.TradeDate, caption: "Trade date")
    .Month("Month", of: "TradeDate")                             // Jan … Dec, by the calendar
    .Number("Pnl", t => t.Pnl, caption: "P&L", format: "#,##0.00")   // decimal: exact
    .Number("Price", t => t.Price);                              // double: Excel's arithmetic

var source = PivotSource.From(trades, fields);                   // or FromAsync, in slices
```

- **A Number** takes `decimal?` (an exact Decimal column), `double?` (a Double column, whose
  non-finite values are `#NUM!`), or `long?` and `int?` (an Integer column, summed exactly).
- **A Date** takes `DateTime?`, `DateOnly?` or `DateTimeOffset?`, held as the clock it shows; pass
  UTC for instants. `Year`, `Quarter` and `Month` declare its parts.
- **null is a Blank**, in every kind; an empty string is a value.
- **An Order Key** is a function from an Item's value to what Items are ordered by, called once per
  Item: ties fall back to the label, an Item it gives no key (null) comes after the keyed ones, a
  function that throws is refused naming the field and the value, and two values with one key stay
  two Items. The engine parses no tenor; the key is yours:

  ```csharp
  static class Tenors
  {
      // Months to maturity: "1Y6M" is 18, as "18M" is, and the two stand side by side.
      public static IComparable? Months(string tenor)
      {
          if (tenor is "ON" or "TN")
              return tenor == "ON" ? -2m : -1m;
          decimal months = 0, number = 0;
          foreach (var c in tenor)
          {
              if (char.IsAsciiDigit(c))
              {
                  number = (number * 10) + (c - '0');
                  continue;
              }
              var unit = c switch { 'W' => 0.25m, 'M' => 1m, 'Y' => 12m, _ => 0m };
              if (unit == 0 || number == 0)
                  return null;   // not a tenor: no key, so after the tenors
              months += number * unit;
              number = 0;
          }
          return number == 0 && months > 0 ? months : null;
      }
  }
  ```

A field known only at run time is declared with an untyped accessor,
`new PivotField<Trade>("Region", PivotFieldType.Text, t => t.Region)`, and
`PivotSource.From(trades, fields)` reads its values boxed. Typed declarations box nothing and are
the standard way.

## A Snapshot of your own

A Snapshot read from a CSV, a `DbDataReader` or an Arrow stream is pivoted as it is:

```csharp
var source = PivotSource.From(snapshot);   // one field per column, captioned and typed by it
var source = PivotSource.From(snapshot,    // or fields named over its columns
[
    new PivotField("Desk", PivotFieldType.Text),
    PivotField.DatePartOf("Quarter", column: "TradeDate", PivotDatePart.Quarter),
]);
```

A field naming a column the Snapshot does not have is refused by name.

## Computing a report

A report is computed through a **report source** (ADR-0151): `PivotReportSource.From(source)` runs
one report computation over a Pivot Source, and answers a **Window** — the rows asked for — with the
whole report's metadata. It is what ExPivot reads, in the browser and on a server alike.

```csharp
var layout = new PivotLayout
{
    Rows = [new PivotFieldPlacement("Region"), new PivotFieldPlacement("Desk")],
    Columns = [new PivotFieldPlacement("Month")],
    Values = [new PivotValueField("Pnl", PivotAggregation.Sum)],
};

await using var reports = PivotReportSource.From(source);
var update = await reports.WindowAsync(new PivotReportRequest(
    "first",                                          // a new id for each request, echoed back
    layout,
    new PivotReportSettings { CultureName = "en-US" },
    new PivotReportWindow(0, int.MaxValue)), ct);     // every row; a page asks for fewer

if (update.Refusal is { } refusal)                    // "this layout needs more than 200,000 cells"
    return refusal.Message;
var report = update.Metadata!;                        // the extent, the columns and their headers
var rows = update.Rows!;

rows[0].Labels[0].Text;          // the first region
rows[^1].ValueAt(0)!.Text;       // the grand total of January
report.RowCount;                 // every row of the report, the Window's or not
```

- **The rows are detached** (`PivotDisplayRow`): the labels, each value's exact `decimal` or
  `double` with its shown text, and the row's Items. Nothing in them holds the aggregates, so a
  server sends them as JSON (`PivotReportJson`) and keeps the computation.
- **A request that asks the same question** — collapsing an Item, sorting, the form, the totals, a
  format, or an Aggregation whose parts are held (Sum and Average share one) — is laid out from the
  aggregates the report source holds, with no new question to the Pivot Source.
- **In a browser, a large report is computed in slices.** The thread is yielded whenever a slice of
  `PivotSlicing.Budget` (30 ms) is spent, so the page keeps painting
  (`PivotReportSource.From(source, slicing: …)`).
- **Over records in memory**, the source is `PivotSource.From(records, fields)`, and the request is
  the same.

## Local and remote report Windows

`PivotReportSource.From(data)` is a report source: it owns one independent report computation over
a `PivotSource`. `WindowAsync` answers the requested rows and complete report metadata, or the
**Window Changes** — the rows of the Window that changed since the Baseline Window the request
names, sent with the digest of the Window they make, in place of the whole Window
(`PivotReportUpdate.Changed`). Published reports are immutable; ordinary Snapshot batches update
affected leaves, totals, axis paths and report portions while sharing unchanged structure. One
Pivot Source can serve independent report computations without one layout replacing another's held
state.

`PivotReportSource.Fetch` carries the application's Window, Items, Copy, Summary and Details
transports. `PivotReportJson` preserves exact values, layout, culture, display words and versions.
The server retains its `LocalPivotReportSource`; the browser receives detached display rows,
not all aggregate leaves. `PivotReportClient` checks replies, Window Changes against the digest of
the Window they make, and recovers a missing Baseline Window, or Window Changes that do not
reproduce the source's Window, with a complete Window. Failed recovery retains the last complete
report as stale.

Copy and Summary name a Report Version, including selections outside the Window. Details names
the cell's Source Version (`PivotReportMetadata.DetailsQuery`), so its pages keep answering after
later layouts while the Pivot Source holds that data. The local adapter retains two versions by
default (`versionsKept`); an unavailable version refuses instead of switching data. Window Changes
are made against the Baseline Window a request names even when the version they publish evicts
it. The Consumer manages transport and server state lifetime. Remote Order Keys name
server-registered policies; culture does not select display words.

`UpdateMode` distinguishes incremental Snapshot calculations from Pivot Sources that can only
refresh their complete aggregate answer. Both use the same report semantics and Window boundary.
The low-level `PivotSource.Fetch` API below remains useful behind a server report calculation;
using it alone does not move report construction to the server.

## Asking a Pivot Source

A report is computed from the **Leaf Aggregates** a **Pivot Source** answers with (ADR-0066): for
every combination of the row and column fields' Items that has records, the parts each Value
Field's Aggregation is computed from — counts, an exact or `double` sum, the extremes, the product,
the running variance, and only the parts that are asked for. Every subtotal and grand total is
merged from the leaves' parts, which combine exactly.

- **`PivotSource.From`** is the reference: it answers from a Snapshot's columns, in slices that
  yield between them — the pass over the records, and the answer assembled after it — so a browser
  keeps painting; a cancelled question stops at the next slice.
- **`PivotSource.Fetch(fields, features, aggregate, items, details)`** carries the Consumer's own
  transport to a server, which answers the same questions — from the same engine over a Snapshot,
  or from SQL, building its answer with `PivotAnswerBuilder` — and is held to `From`'s answers.
- **Every answer carries its Source Version.** A field's Items (`ItemsAsync`) and the records behind
  a cell (`DetailsAsync`, `PivotReportMetadata.DetailsQuery`) are asked for under it, and a source that can
  no longer answer under it refuses, rather than show records that do not add up.
- **`PivotJson`** writes every question and every answer as versioned JSON and reads it back:
  decimals exactly, doubles to the last bit, and the leaves column by column.

## Live data

A source over a Snapshot with a Record Key takes Change Batches (ADR-0067):

```csharp
source.Changed += change => …;   // ask again: the source has moved on to change.SourceVersion

source.Apply(fields.Batch(added: newTrades, changed: amendedTrades, removedKeys: ["T-1042"]));
var answer = await source.AggregateAsync(query, ct);   // brought up to date, not read again
```

- The Snapshot makes the next one, whole or not at all; a refused batch changes nothing.
- The answer held for the current question is brought up to date from what the batch removed and
  added. Counts and an Integer or Decimal sum — integers — are updated by subtraction and addition;
  every other part is recomputed for the leaves the batch touched, from their records. Leaves come
  and go with their Items. Every leaf equals a fresh aggregation of the new Snapshot, to the last
  bit.
- A batch that compacts the Snapshot moves its rows; the next question is then answered afresh.
- A batch applied while an answer is being assembled from the answer held waits until that answer
  is made, and is folded in then: no answer is half a batch.
- **The source answers a field's Items and a cell's records under its current version and the
  versions of its last four answers** (`SnapshotPivotSource.AnswersHeld`), and refuses an older one:
  holding every version would hold every Snapshot a live feed ever made.

## The layout's rules and its saved form

`PivotLayoutEdits` holds the Field List's rules as functions from one layout to the next: ticking
a field, dropping it on an Area, moving and removing an entry, hiding Items, sorting, collapsing,
and a Value Field's settings. `PivotLayoutJson` writes a layout as versioned JSON and reads it back,
refusing a version it does not know.
