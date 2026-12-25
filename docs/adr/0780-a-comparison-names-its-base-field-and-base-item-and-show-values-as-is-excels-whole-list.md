# A comparison names its Base Field and Base Item, and Show Values As is Excel's whole list

*Asked for by the user, 2026-12-24: every row left in
[ADR-0059](./0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md)'s Later column, one pull request
each, this one first. What follows is what "as Excel"
([ADR-0060](./0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md)) asks, taken from Microsoft's
description of each calculation and from what others have written down of what Excel shows. It has not been put beside
Excel: every rule is a reading (39 to 48 of `docs/specs/expivot/excel-behaviours.md`), to be settled on Windows. What
is ExPivot's own is marked so.*

ADR-0060 decided three of Excel's fifteen Show Values As: the shares of the grand, the column and the row total. The
other eleven, and No Calculation, are the rest of the list. Three of the eleven are read from totals the report already
has. The other eight are calculated **in a field**: they compare its Items, or add them up in the order the report
shows them.

## 1. What a Value Field says

A Value Field whose calculation is made in a field names it: its **Base Field**. One whose calculation compares with an
Item names that too: its **Base Item**, which is `previous`, `next` or one Item of the Base Field. The words are Excel's.

| Show Values As | Base Field | Base Item |
|---|---|---|
| % Of | ✓ | ✓ |
| % of Parent Row Total, % of Parent Column Total | | |
| % of Parent Total | ✓ | |
| Difference From, % Difference From | ✓ | ✓ |
| Running Total In, % Running Total In | ✓ | |
| Rank Smallest to Largest, Rank Largest to Smallest | ✓ | |
| Index | | |

**A calculation without what it takes is refused by name**, by the engine and by the reader of a saved layout. Nothing
is guessed in the engine: a running total along a field nobody named would be a plausible figure of the wrong thing. A
Base Field is a declared field, and an undeclared one is refused as ADR-0060 refuses any other.

**One named beside a calculation that takes none says nothing**, as in Excel's own files, where every data field carries
a base field whatever it shows. It cannot change a figure, and refusing it would break the code a Consumer already has: a select
that sets `ShowValuesAs` alone meets a layout in which the user has since chosen a running total.

The layout's JSON writes `baseField` and `baseItem` beside `showValuesAs`, absent where there is none. The version stays
what it was. A reader from before this ADR does not know the names of the eleven and refuses the document by the name,
so it never shows a running total as a sum.

## 2. What each one shows

**The line.** A cell below the Base Field stands under one of its Items. Its line is the cells at the same place under
each of that Item's siblings: the Items under the same parent, in the order the report shows them, hidden ones left out,
at the same Items below, and at the same place on the other axis. A calculation in a field reads its line, so it starts
again under every parent. A total above the Base Field's Items stands under none of them and shows nothing.

- **% of Parent Row Total** and **% of Parent Column Total**: the value over its parent's on that axis. The grand total
  has no parent and is the whole of itself.
- **% of Parent Total**: the value over the value at the Base Field's Item it stands under.
- **Difference From**: the value less the Base Item's. A missing value counts as zero beside one that is there. Both
  missing, the difference is empty. It is exact where both are (ADR-0060's `decimal`).
- **% Difference From**: that difference over the Base Item's value.
- **% Of**: the value over the Base Item's.
- **Running Total In**: the sum of the line's values as far as this one. A missing value adds nothing and shows the
  total so far; before the first value there is no total, and the cell is empty. **It adds up what the cells show before
  the calculation**, so a running total of averages is a sum of averages, as Excel's is.
- **% Running Total In**: the running total over the line's last.
- **Rank**: the value's place among the line's distinct values, from 1. Values alike share a rank, and the next takes
  the next number.
- **Index**: the value times the grand total, over its row's total times its column's.

**Nothing to compare with.** The Base Item itself, the first Item for `previous` and the last for `next` differ from
nothing: both differences are empty there, and % Of is 100%.

**What cannot be shown is said, not hidden.**

- A Base Field that stands in neither Rows nor Columns, or in Filters, has no line. Every value is `#N/A`.
- A Base Item that is not in the line, because the parent has no such Item or because it is hidden, gives `#N/A`.
- A missing value has no share of its Base Item: % Of and % Difference From show `#NULL!`. A value whose Base Item is
  missing there shows nothing.
- A divisor that is zero gives `#DIV/0!`, as ADR-0060 has it. An error stays the error, and a running total carries it to
  every later Item. An error takes no rank.

**Formats.** The calculations named with a % default to `0.00%`; a difference, a running total, a rank and an index have
no format of their own and default to General.

**Sorting by a Value Field** orders by the figure as shown for the three shares ADR-0060 had, as before. For the other
eleven it orders by the value under the calculation: a running total and a rank are calculated along the order, and
could not decide it.

## 3. What is asked of the source

Nothing new. Every calculation is laid out from the answer the report holds, and choosing one asks no question
(PV-26), with two exceptions, both of
[ADR-0370](./0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md) section 3's Level Aggregates:

- **A Base Field with some of its groups expanded and others not is asked for with all of them expanded.** A cell under
  an expanded Item is compared with the cells under its siblings, which a collapsed sibling would otherwise not have
  brought. % of Parent Total compares no siblings and asks for no more.
- **A row Base Field, and the fields below it, are asked for whole and never as Sibling Windows.** The total before a
  window's first row is not in the window. Where whole sets pass the source's cap, the report is refused as it would be
  with no window (ADR-0066), never shown with a running total that starts at the window.

## 4. Value Field Settings…

Under **Show values as** the panel shows **Base field**, and under it **Base item**, only while the calculation takes
them, under every Chrome. The panel's draft decides what they list and what a choice means
([ADR-0390](./0390-react-takes-two-design-system-wrappers-mantine-first-and-mui-over-the-same-chrome-slots.md),
[ADR-0410](./0410-a-blazor-adapter-fills-a-slot-by-moving-its-razor-into-it-and-the-script-wires-the-controls.md)); a Chrome draws two more selects. Excel shows both
lists always and greys them.

- **Base field lists every Pivot Field**, as Excel's does, one that stands nowhere included: it shows `#N/A` until it is
  placed.
- **Base item lists (previous), (next) and the Base Field's Items**, asked of the source as Filter… asks for them. While
  they are on their way, or cannot be listed, a line under the list says so, and the Item already chosen stays chosen.
  Past the ten thousand Filter… lists, it says that only the first are listed.
- **What it opens on is ExPivot's own**: the outermost field in Rows, or else in Columns, and (previous), so a
  calculation chosen and applied as it stands shows figures. Another Base Field takes an Item chosen of the one before
  it back to (previous).

The panel names both, always, so the layout OK makes says what the user saw.

## Consequences

- `CONTEXT.md` gains **Base Field** and **Base Item**.
- PV-61 to PV-63 state the criteria.
- `draw_board` ([ADR-0723](./0723-draw-boards-definition-teaches-a-chart-and-a-pivot-in-full.md)) offers a model the eleven with
  `baseField` and `baseItem`. A Board whose pivot names a Base Field its input does not declare is refused.
- A Chrome a Consumer wrote before this draws no Base Field and no Base Item. Its panel still applies: the calculation is
  made in what the panel would have opened on.
- **Excel's Show Values As submenu**, which sets one from the Context Menu with a small dialog for the Base Field, is not
  built. The panel is the one place.
