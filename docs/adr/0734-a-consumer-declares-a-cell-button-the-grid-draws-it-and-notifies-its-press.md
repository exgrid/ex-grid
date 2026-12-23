# A Consumer declares a Cell Button, the grid draws it at the cell's right edge and notifies its press

*Decided on 2026-12-22, in the project thread "Finish ExSheet's remaining Later rows", as the seam ADR-0733
needs: the user chose, on ADR-0733's decision card, an AutoFilter whose drop-down button stands in each
cell of the table's header row, as Excel draws it, and named "a new in-cell button in ExGrid" as what that
choice brings. How the grid draws the button and what its press does are this ADR's own.*

## Context

ExGrid has buttons in cells of three kinds, each the grid's own: an Action Column's (ADR-0020), a row's
checkbox in the Mark Column (ADR-0043) and a row's toggle (ADR-0710). Each is a column's, declared on the
column, and pressed through one delegated listener on the Viewport and the Pinned Rows' band, never one
per cell (rule 2). A Template cell (ADR-0020) can hold anything, but it is a whole column the Consumer
renders, which a Sheet's value cells are not, and it crosses to the Framework Adapter per cell.

ExSheet's AutoFilter (ADR-0733) needs Excel's drop-down: a small button at the right edge of each cell of
a table's header row, a row that is any row of the Sheet, in a column that holds values. The button looks
like a ▾ until its column filters, then a funnel; a sorted column shows an arrow. Pressing it, or Alt+↓ on
its cell, opens a popover under the cell. What a cell is, and which cells carry one, is the Sheet's
knowledge; the grid only knows cells.

ExGrid's own Alt+↓ opens the Focus's column's menu (ADR-0039).

## Decision

### 1. Declared per cell, as a cell's paint is

`CellPaintOptions` gains `cellButton(row, column)`, answering a `GridCellButton` or `undefined`, asked for
each painted value cell as `cellState` is. Its identity is the change signal (ADR-0003, ADR-0006): a
Consumer hands a new function when the buttons, or what they show, change. A `GridCellButton` is:

- `label`, the button's accessible name in the Consumer's words, never empty (ADR-0033);
- `filtered`, whether what it opens holds a criterion: the funnel;
- `sorted`, `'ascending'` or `'descending'`: the arrow, beside the funnel when both.

An Action, Template or Mark cell is not asked. A Template's content is the Consumer's already, and an
Action or Mark cell is the grid's own button.

### 2. Drawn at the cell's right edge, taking room from the text

The button stands in the cell's right padding band, as the column menu's ▾ stands in a header cell's
(ADR-0010): the same Geometry Tokens (`--ex-menu-button-width`, `--ex-menu-button-inset`), the same
pictures (the ▾; ADR-0501's funnel; ADR-0500's arrows), drawn by masks in `currentColor`. It is told by
shape, never by colour alone. A cell that carries one keeps its text out from under it. The room for the
text is the column's width less `menuButtonBandPx`, the same band. That room is what `paintedText` is asked
with and what `####` is judged by (ADR-0016). Excel lets its button cover the cell's right end, so a
right-aligned number can lie half under it. Here a number that does not fit beside the button becomes
`####`, as the spine's first rule asks. An Auto width charges the band to a column for its cells that
carry a button.

### 3. A press is notified, and moves nothing

A primary press on the button, a click made by a script, or a tap, calls the grid option
`onCellButtonPress(press)` with:

- `row`, the row as it is now;
- `column`, the column's name;
- `openPopover(content, label, closed?)`, which stands the Consumer's popover under the cell.

The press is judged as an action's is (ADR-0142, ADR-0240): taken on the row it was pressed on, refused
where that row left the Window or the order moved. The refusal reaches `onRefused` as
`{ kind: 'cellButton', reason, row, column }`. A press past an open editor commits it first, and one the edit
holds acts on nothing (ADR-0034). Like an action's, the press **moves neither the Focus nor the Selection**,
and its button never takes the keyboard: the popover does. Excel leaves the active cell where it was when
its drop-down is pressed; that is a Question to Excel below.

### 4. Alt+↓ on a cell that carries one presses it

Alt+↓ (and Option+↓) on a Focus whose cell carries a button presses that button, in place of opening the
column's menu (ADR-0039), as Excel's Alt+↓ opens a header cell's drop-down. On any other cell Alt+↓ is what
it was. The keyboard's press is judged as the pointer's is, on the Focus's row.

### 5. The popover stands under the cell, placed from the grid's own geometry

The popover a press opens is the Consumer's popover frame (ADR-0050, item 16): Escape, a press elsewhere
in the instance, Tab wrapping and a close returning the keyboard to the grid, all as before. It stands
under the cell rather than centred under the header band, from the cell's left edge when the room to the
right of that edge is at least the room to the left of the cell's right edge, otherwise hung from its right
edge toward the left. It opens below the cell when there is at least as much room below as above,
otherwise above it, by a translate of its own box. All of it comes from the column offsets, the row's top
and the scroll the grid holds: nothing is measured (rule 2). It stands where it opened while the grid
scrolls, as a column menu does. The button wears `aria-expanded="true"` and `aria-haspopup="dialog"` while
its popover stands.

### 6. Under rule 2, and in every Chrome

The button is plain markup of the grid's own in the cell's element, one per cell that carries one. It is
pressed through the listeners the grid already holds for its other buttons, on the Viewport and the Pinned
Rows' band. Nothing per cell is bound to a listener or crosses to .NET. Its look comes from Visual Tokens
(`--ex-cell-button-color`, `--ex-cell-button-background`, `--ex-cell-button-border`), so a Chrome restyles
it by tokens and draws no slot. A cell in the Pinned Rows carries one as any cell does, which ExSheet's
frozen header row needs. While a pointer is pointed at from outside (ADR-0058), it takes no press, as the
grid's other buttons do. Forced colours draw it in `ButtonText`.

### 7. What the button is not

Copy, Find and the Cell Editor read the value, never the button. The editor covers the whole cell, button
included, while it is open. The cell's accessible name stays its value's; the button is a named button
inside the gridcell, out of the tab order (`tabindex="-1"`), reached by Alt+↓.

### 8. Where it ships

The option is the Script Core's (`@ex-grid/core`) and reaches a React Consumer through `@ex-grid/react`'s
options as every Cell Paint option does. ExSheet, whose Script Core draws its grid, takes it under every
Framework Adapter, Blazor's included. **ExGrid's own Blazor component does not take it yet**: a per-cell
answer there would cross the circuit per cell or ride on each row, and no Blazor Consumer of ExGrid has
asked for one. That is Later, by an ADR of its own.

*Note, 2026-12-22, settled while writing the Docs Site:* the site's Examples run a Blazor component first, so
ExGrid's Columns page says the seam with the React code that declares it, and its live Example is ExSheet's
Filtering Example, whose header buttons are Cell Buttons under every Framework Adapter.

## Questions to Excel (ADR-0208)

- Whether a press on a header cell's drop-down moves the active cell to that cell.
- Whether Alt+↓ on a header cell whose column has no drop-down opens the Pick From Drop-down List.

## Rejected

- **A Chrome slot per button.** A slot is drawn by the Framework Adapter, which for a cell means a render
  per cell and, on a circuit, a crossing per cell. A Chrome restyles the button by tokens instead.
- **A Template column.** A Sheet's columns are value cells, edited, copied and found; a Template column is
  none of those.
- **Letting the button cover the text, as Excel does.** It hides the end of a right-aligned number, which
  then reads as a smaller one.
- **A button for a whole column, as the Mark Column's.** A table's header row is one row among the Sheet's,
  and the Sheet may hold none.

## Consequences

- `GridOptions` gains `cellButton` (through `CellPaintOptions`) and `onCellButtonPress`. `GridRefusal`
  gains the kind `cellButton`.
- The stylesheet gains `.ex-cell-button` and its three Visual Tokens; the Docs Site's ExGrid pages say
  the seam, with an Example.
- ExGrid's Blazor component's parameter is Later (section 8).
