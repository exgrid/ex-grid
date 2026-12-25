# Σ Values stands at any position of its Area

*Asked for by the user, 2026-12-24: every row left in
[ADR-0059](./0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md)'s Later column, one pull request
each, this one third.*

[ADR-0060](./0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md) kept Σ Values innermost in its
Area in the first version, because "at an outer position, a subtotal splits into one per Value Field above the fields
it totals, which needs rules of its own". These are the rules. They follow Excel's PivotTable; what no run has read
yet is listed as readings 51 to 56 of `docs/specs/expivot/excel-behaviours.md`.

## 1. The layout says how many fields stand before it

`ValuesPosition` / `valuesPosition` is the number of fields of Σ Values' own axis that stand before it: with *Year* and
*Quarter* in Columns, `0` puts it over the years, `1` between the two, and none keeps it innermost.

- **None is the default**, and what every layout saved before this says. The report it makes is the one it made.
- **A position at or past the last field is innermost**, so a layout whose field a Consumer took away still says
  something, and the same thing.
- **A position that is not a whole number from 0 is refused by name.** It is read only while two or more Value Fields
  stand in the layout, as `ValuesAxis` is.
- **A saved layout names it in version 3**, and only a layout that has one is written so. A reader of version 1 or 2
  refuses it. It would otherwise show the report with Σ Values innermost and say nothing.

## 2. A Value Field's block

Above Σ Values, the report is what it was. Each Item of the field just above it, or the whole report where no field is,
is divided into one **block** for each Value Field, in their order. The fields below Σ Values are laid out in each
block, as a report with that one Value Field lays them out.

**In Rows:**

- A block is headed by a row with the Value Field's caption, one level deeper than the field above. The row carries no
  values and no toggle: a block does not collapse. The Outline form puts the caption in the `Values` column, which
  stands where Σ Values does among the fields, and the Tabular form puts it on the block's first row.
- An Item inside a block shows that Value Field on its own row. Its subtotal is one row or its group row, at the top or
  at the bottom as the layout says, labelled `<item> Total`.
- An Item above Σ Values has one subtotal for each Value Field, at the bottom in every form, labelled as ADR-0060 labels
  them: `East Sum of Amount`. A collapsed one is followed by one row for each Value Field.
- The grand total is one row for each Value Field, after the last block: `Total Sum of Amount`. In the Outline and
  Tabular forms ADR-0060 writes `Grand Total` in the first column and the caption in the `Values` column. Where Σ Values
  is outermost these are one column, and it says `Total Sum of Amount`.

**In Columns:**

- A block's caption is a Header Group over its columns, at Σ Values' own tier. It has no toggle.
- A column inside a block shows its Value Field. A subtotal there is one column, `2025 Total`.
- An Item above Σ Values that is collapsed, its subtotal, and the grand total are one column for each Value Field under
  the rectangle ADR-0060 gives them, `2025 Total` or `Grand Total`. The captions under it stand at Σ Values' tier,
  beside the blocks' own, and reach down to the leaf.
- Where Σ Values is outermost no tier is left for a `Grand Total` rectangle, and the columns are headed
  `Total Sum of Amount`, as Excel heads them. *(The seventeenth Windows run read `Total Sum of Amount` in Excel for an
  innermost Σ Values too; ADR-0060's rectangle over the captions says the same in two cells, and stands.)*

**The values do not change.** A cell is still its Items' and its Value Field's, whatever order the two were nested in,
and so are Show Values As, the filters and a sort by a Value Field, which reads an Item's total and so orders it alike
in every block. An Item collapsed in one block is collapsed in all, as an Item under several parents is.

## 3. In the Field List it is an entry among the others

- **Σ Values can be dropped at any place of Rows or Columns**, and a field can be dropped after it, which puts the field
  inside the blocks. An index the Field List's rules take counts Σ Values as one entry where it stands.
  `entriesIn` / `EntriesIn` lists an Area's entries as the pane shows them.
- **Its menu gains Move Up, Move Down, Move to Beginning and Move to End**, beside the two moves between the Areas.
- **An edit that names no place leaves an innermost Σ Values innermost.** A ticked field and a field sent by Move to Row
  Labels or Move to Column Labels go last among the fields, and before Σ Values where it is last, as they did. A drop
  does name a place: below Σ Values is inside the blocks.
- When a second-to-last Value Field leaves, Σ Values leaves with it, and stands innermost when it comes back.

## 4. The source is asked the same question

A Pivot Query names no Value Field's place, so moving Σ Values asks a source nothing. There is one consequence. A
sibling set too large to answer whole is answered as a Sibling Window (ADR-0370 section 3), whose Pending Rows stand for
its siblings by their place. Inside blocks one set stands in the report once for each Value Field, and one window cannot
hold both ends of it. **So a set inside blocks is never asked as a window**: past the cap on leaves the report is refused
by name, as it is for a large set ordered by label.

An update still lays out again only what the data touched (ADR-0153): the structure it follows holds a node once for each
block it stands in.

## Considered

- **Σ Values as an entry of `Rows` or `Columns` itself**, a placement with a reserved name. It is one list, as Excel's
  pane shows one. But every reader of a layout's fields would meet a name that is no Pivot Field, `ValuesAxis` would say
  the same thing a second time, and an old reader would refuse the whole layout as naming an unknown field.
- **A grand total at the end of each block.** It reads well with Σ Values outermost. Excel puts the grand totals
  together after the last block, and a report that is as Excel's in every other row should not differ there.
- **A toggle on a block's caption.** Excel's captions have none as far as is known, and the layout would need a collapse
  state for something that is no Item.

## Consequences

- ADR-0059's row moves to built. ADR-0060's Σ Values section and ADR-0061's take a note.
- **A drop below Σ Values now lands there.** It landed above it, because Σ Values was always last. A Consumer whose own
  Field List calls `moveEntry` or `placeField` with an index past the Area's end gets a field after Σ Values.
- PV-66 to PV-69 state the criteria.
