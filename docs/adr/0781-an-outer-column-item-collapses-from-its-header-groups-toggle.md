# An outer column Item collapses from its Header Group's toggle

*Asked for by the user, 2026-12-24: every row left in
[ADR-0059](./0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md)'s Later column, one pull request
each, this one second.*

ADR-0060 has decided since the first version what a collapsed column Item is: one column of its totals, or one for each
Value Field, wherever the Item stands. Both engines lay it out, a saved layout carries it, and *Collapse Entire Field*
in the Field List makes it for a whole field. What was missing is the place to press for one Item. ADR-0059 put it off
because "the ± would sit in a header cell, which ExGrid draws". Since
[ADR-0400](./0400-a-header-group-draws-a-toggle-and-notifies-and-the-consumer-holds-its-columns.md) ExGrid draws a
toggle on a Header Group and tells its Consumer of the press; its section 11 left ExPivot's use of it to a decision of
its own. This is that decision.

## 1. Every outer column Item carries the toggle

An outer Item of Columns is already a Header Group. ExPivot now declares it with an `id` and `expanded`, so the grid
draws the toggle, and answers `onHeaderGroupToggled` by collapsing or expanding the Item in the Pivot Layout, as a press
on a row's `−` does. It takes ADR-0400 as it stands:

- the toggle alone takes the press, and the label beside it stays what it was;
- **Alt+Shift+↑ and Alt+Shift+↓** collapse and expand the lowest group over the Focus's column, from any cell under it;
- the toggle is named "Collapse 2025" and "Expand 2025", from the grid's own words.

No toggle is drawn for an Item of the innermost field, which has nothing under it, nor over a subtotal's columns or the
grand total's, which stand for no Item. The rules of a row's button hold: the Item is collapsed wherever it stands, under
every parent; a press on a toggle that an earlier press already answered changes nothing, rather than its opposite; and
with Defer Layout Update ticked the pending layout follows.

## 2. A collapsed Item of one column stands at its own tier, over an empty leaf header

With one Value Field, or with Σ Values in Rows, a collapsed Item is one column, and ADR-0060 headed it with the Item's
label in the leaf header, stretched to the top of the band. A leaf header carries no toggle. So ExPivot draws the Item
as a Header Group of one column at its field's tier, and leaves the leaf header under it empty. Excel lays it out the
same way: `⊞ 2025` in the row of the years, and nothing in the row of the quarters below it.

**The report is unchanged.** The engines still say that the column is headed `2025`, which is what Copy with Headers
puts on the clipboard and what the `.xlsx` file says. Only the drawing divides the label from the column.

A Header Group's label never widens the columns under it (ADR-0032), and the leaf header that did is now empty. So a
column that stands alone under an outer Item's label is given a least width with room for the label and the toggle;
`gridHeaderRequiredPx` takes `toggle` to say what that room is. A width the user dragged stands as it is.

## 3. The Focus stays

ADR-0400 section 9 keeps the Focus through a toggle, but only within one source of rows, and every Pivot Report brings
rows of its own. ExPivot places it, as it does for a row's toggle (ADR-0050 item 4): on the same row, in the same
column where that column is still there, and in the Item's first column where it went. Nothing is placed when there was
no Focus, when the user pressed or typed in the grid since, or when the rows changed on the way.

## 4. It looks as the rows' does

The grid paints the toggle as a chevron, or as its Wrapper's design system does. Beside a row's boxed `−` that would be a
second sign for one act, so ExPivot's stylesheet draws the same box in the header, from the same three Visual Tokens
(`--ex-pivot-toggle-color`, `-background`, `-border-color`), and puts the label beside it, where Excel has it. The label
of a group with no toggle stays centred.

## Considered

- **A toggle on a leaf header**, so that a collapsed Item keeps one tall header. It adds to every ExGrid column a state
  that only a pivot has, and a second rule for which of two toggles over a column the keys reach.
- **A toggle ExPivot paints itself**, as in a label cell. A header cell has no template, and the press would not be
  numbered in the grid's Input Order (ADR-0240).
- **Expand and Collapse in the Context Menu for the column Item under the pointer.** The menu's Expand and Collapse are
  the row Item's, and two pairs with the same words in one menu would each need the Item's name. The header has the
  toggle and the keys; whole fields stay in the Field List's menus.

## Consequences

- ADR-0059's row moves to built. ADR-0060's rule for the layout stands. ADR-0400 section 11 takes a note.
- Every report with two or more fields in Columns now shows a `−` on each outer column Item, and with one Value Field a
  collapsed one's label stands a tier higher than it did.
- PV-64 and PV-65 state the criteria. Readings 49 and 50 of `docs/specs/expivot/excel-behaviours.md` wait for Excel.
