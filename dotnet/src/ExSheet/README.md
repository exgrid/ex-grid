# ExSheet

A general-purpose sheet for Blazor. It holds a **Sheet** — cells addressed `A1` over Excel's
extent of 1,048,576 rows by 16,384 columns — computes its **Values** with
[`ExSheet.Engine`](https://www.nuget.org/packages/ExSheet.Engine), and shows it by rendering one
[`ExGrid`](https://www.nuget.org/packages/ExGrid) as that grid's Consumer: ExSheet holds and
computes, ExGrid paints, selects, navigates and reports.

> **ExSheet ships with ExGrid, at the same version;** upgrade them together. While the version is
> `0.x`, the API may change from one version to the next; each version's
> [Release Notes](https://ex-grid.com/release-notes) say what changed.

## Requirements

- **.NET 10 or .NET 11.** The package targets `net10.0` and `net11.0`. It gives the same results on both.
- ExGrid's stylesheet, as for any ExGrid, and ExSheet's own, which paints the Paper and the Ink and
  draws the built-in Format Cells. Each is a component placed in the head, at the address of the
  file the package was built with: `<ExGridStylesheet />` and `<ExSheetStylesheet />` in `App.razor`'s
  `<head>` in a Blazor Web App, or root components in a standalone application's `Program.cs`:

  ```csharp
  builder.RootComponents.Add<ExGrid.Components.ExGridStylesheet>("head::after");
  builder.RootComponents.Add<ExSheet.Components.ExSheetStylesheet>("head::after");
  ```

## Showing a Sheet

```razor
@using ExSheet.Components
@using ExSheet.Engine

<ExSheet @bind-Document="_document" ViewportHeight="480" ViewportWidth="900" />

@code {
    private SheetDocument? _document;   // null: an empty Sheet in the current culture
}
```

- **The Sheet Document is yours to keep.** `DocumentChanged` is raised after every change with the
  Sheet's Entries — never its Values — and ExSheet never stores anything. Handing over a different
  document replaces the Sheet and clears the undo stack, and an edit open at that moment is
  discarded, and said, rather than entered into the new document; handing back the one it raised
  changes nothing.
- **`Culture`** is the declared culture of a Sheet started empty; a document carries its own.
- **`PinnedColumnCount`** freezes leading columns.
- **`RowHeight`** is the height of a row that has none of its own and holds no taller wrapped text (ADR-0873). One at
  which the full extent would pass the browser's scroll ceiling is refused by name.
- **`ShowRowHeadings`, `ShowColumnHeadings` and `ShowFormulaBar`** hide either Heading or the
  Formula Bar. The cells are still addressed `A1`.
- **`AllowCopyWithHeaders`** puts ExGrid's copy with headers back in the Context Menu. It is off
  by default: a Sheet's column letters are addresses, not headers. Switched on, it copies the
  Values with the column letters as the first row.

What the user gets: typing constants and Formulas, the Formula shown when a cell is edited and in
the Formula Bar, a Name Box that says where the Focus is and takes an address to go to, column and
row selection from the Headings, and Ctrl+arrow stopping where a block of values ends. While a
Formula is typed, function and Linked Table names are completed (Tab accepts), a table's columns
are listed after `Table[`, an argument that takes one of a fixed list — `XLOOKUP`'s `match_mode` and
`search_mode` — lists its values with Excel's texts and Tab writes the value, the argument hint shows the
function's arguments, and the arrows and the mouse point at cells to write their References. The
Context Menu inserts and deletes the rows or columns the Selection spans; References keep naming
the same cells, and a deleted target is `#REF!`. `CommandLabel` words the menu, by the ids in
`SheetCommandIds` and the grid's own. A paste may spill from one cell, as in Excel; the pasted block becomes the
Selection, and each field is read as if typed under the Sheet's culture. A copy carries the Values
as the engine writes them: as shown in `text/plain`, unformatted in `text/html`. A copy reaching a
cell still waiting for a Linked Table's data is refused, and the user is told which cell. The fill handle fills as Excel does: Formulas with their
References shifted, a series from two or more numbers, and dates by day. Any other pattern is
refused, and the user is told why. Ctrl+D and Ctrl+R copy the range's first row or column over the
rest, Formulas with their References shifted, and never continue a series. Delete clears the
Selection's contents and keeps its formats, as one undo step. Ctrl+F finds text as it is shown, in
every row of the Sheet, and Ctrl+H replaces text in each cell's Entry — a Formula's text — within the
Sheet or the whole Workbook, Replace All as one undo step. Excel's formatting keys format the Selection, each as one undo step: Ctrl+B,
Ctrl+I, Ctrl+U and Ctrl+5 (and Ctrl+2 to Ctrl+4) toggle bold, italic, underline and strikethrough in
the direction the Focus cell gives them, and Ctrl+Shift with `~ ! @ # $ % ^` applies the Number
Format Excel applies under the Sheet's culture, `&` an outline and `_` no borders. The date, the
time and the currency are Excel's built-ins, shown in the culture's own form: `05-Jan-26`, `09:05`
and `£5.00` under en-GB, `5-Jan-26`, `9:05 AM` and `$5.00` under en-US.

## Today's date

`TODAY()` answers the **Sheet Day** (ADR-0121). By default it is the day in the browser's own time
zone, as Excel answers with the day on the user's device. On Blazor Server, too, the grid is told the
browser's zone, so a server in London never gives a user in Tokyo yesterday's date (ADR-0122). Until
the browser has told it, `TODAY()` shows `#GETTING_DATA`. The server's own zone is never used.

```razor
@* The user's own day: nothing to set. *@
<ExSheet @bind-Document="_document" />

@* One business day for every user, head office's. *@
<ExSheet @bind-Document="_document" TimeZone="@TimeZoneInfo.FindSystemTimeZoneById("Europe/London")" />

@* A report that shows the same day whenever it is opened. *@
<ExSheet @bind-Document="_document" Today="new DateOnly(2026, 9, 30)" />
```

ExSheet moves the day on at midnight in the zone and recalculates only the Formulas that call
`TODAY`. `NOW()` reads the same zone's clock; it is recalculated with every change, as Excel's is,
and moved on as each minute turns (ADR-0124). A fixed `Today` does not fix it. It reads the time from a registered `TimeProvider`, or the system's, so a test can set the
clock. The Sheet Day is not part of a Sheet Document. Without the component, the engine is given it
as data: `workbook.SetToday(new DateOnly(2026, 10, 3))`.

## Random draws

`RAND()` and `RANDBETWEEN` draw from the **Sheet Seed** (ADR-0180). Each draw is made from the seed,
the cell, which call in its Formula it is, and how many changes the Sheet has had since it was
opened — never from a clock or a stream another draw moved on. So everything that reads a draw sees
the same Value, every edit, insertion, deletion, rename of the Sheet, undo, redo, Linked Table
snapshot (the same rows again included) and Linked Table declaration draws again, as Excel's undo,
rename and refresh were seen to, and the clock, a format or a width draws nothing.

```razor
@* A new seed whenever the document is opened, as Excel's reopened workbook draws again. *@
<ExSheet @bind-Document="_document" />

@* A simulation someone else reviews: the same draws whenever it is opened. *@
<ExSheet @bind-Document="_document" Seed="20261011" />
```

The count of changes starts from 0 when a Sheet Document is opened, and neither the seed nor a draw
is part of the document. A prerendered page chooses no seed: without `Seed`, its drawing cells show
`#GETTING_DATA` until the page is interactive, as `TODAY()` waits for the browser's time zone, so
the draws a reader sees never change with nothing done. Without the component, the engine is given
both as data: `sheet.SetSeed(20261011, changes: 3)` shows what the Sheet showed after its third
change.

## Linked Tables

A Formula can read the application's own data as a **Linked Table**, by key or by column, in
Excel's syntax (ADR-0049):

```csharp
await sheet.DeclareLinkedTableAsync("Positions", ["Id", "Book", "PV"], key: "Id");
await sheet.PushLinkedTableAsync("Positions", positions.Select(p =>
    (IReadOnlyList<Value?>)[Value.FromText(p.Id), Value.FromText(p.Book), Value.FromNumber(p.PV)]));
```

```
=SUM(Positions[PV])
=XLOOKUP("R-4471", Positions[Id], Positions[PV])
```

Until the first snapshot arrives, a Formula reading the table shows `#GETTING_DATA`, and
`IFERROR` does not hide it. Each push replaces the whole table, and only the Formulas reading it
recalculate. The declaration, its key included, is recorded in the Sheet Document. The rows never
are, so a Consumer pushes again after opening a document.

The key is optional, and names one of the columns. A row is read by it, so no key may appear twice
in a snapshot, compared as `XLOOKUP` compares (`r-4471` and `R-4471` are one key; blank keys are not
compared). A push in which a key repeats throws `RepeatedKeyException`, naming the table, the key
column and the key, and the table goes back to waiting: its readers show `#GETTING_DATA`, never the
last snapshot's numbers. A table whose rows are told apart by several columns needs a column that
joins them (`ACME|5Y`) as its key.

While a Formula is edited, each Reference in it wears a colour, and the cells it names on the Sheet
are outlined in that colour (ADR-0057). A table's column is not on the Sheet, so ExSheet tells you
which declared columns the Formula reads and in which colour, and the grid that shows the table
outlines them. A grid registered in a Pointing Scope (below) is outlined by the Scope, with nothing
more to write. For a grid in no Scope, you pass the list on yourself. It is empty when the edit ends:

```razor
@using ExGrid.Cells
@using ExGrid.Components
@using ExSheet
@using ExSheet.Components

<ExSheet @bind-Document="_document" OnLinkedColumnColoursChanged="Outline" />
<ExGrid TRow="Position" Rows="_positions" Columns="_columns" OutlinedColumns="_outlined" />

@code {
    private IReadOnlyList<OutlinedColumn> _outlined = [];

    // Columns named as the table's are declared: a column the Sheet names is the grid's own.
    private void Outline(LinkedColumnColours columns) =>
        _outlined = [.. columns.Where(c => c.Column.Table == "Positions")
                               .Select(c => new OutlinedColumn(c.Column.Column, c.Colour))];
}
```

Only you can say that the grid shows the rows the Formula reads: a grid filtered to some of them
outlines the rows it shows.

### Pointing at the grids that show them

While a Formula is typed, a press on a cell of the Sheet writes its address. Put the Sheet and the
grids that show your Linked Tables in a **Pointing Scope**, and a press on one of those grids writes
what reads the pressed cell by its row's key, or the pressed column (ADR-0058):

```
=XLOOKUP("R-4471", Positions[Id], Positions[PV])     a cell of the PV column, in the row whose Id is R-4471
=SUM(Positions[PV])                                  the PV column's header
```

No address is written, so the Formula reads the same row after the grid is sorted. You register each
grid with the table it shows and how one of its rows is the table's row — the same Values you push —
and pass the declaration the Scope gives back to the grid:

```razor
@using ExGrid.Cells
@using ExGrid.Components
@using ExSheet
@using ExSheet.Components

<ExSheet @bind-Document="_document" PointingScope="_scope" OnPointingRefused="Refused" />
<ExGrid TRow="Position" Rows="_positions" Columns="_columns" PointedAt="_pointedAt" />
<p>@_why</p>

@code {
    private readonly PointingScope _scope = new();
    private GridPointedAt<Position>? _pointedAt;
    private string _why = "";

    protected override void OnInitialized() =>
        _pointedAt = _scope.RegisterGrid<Position>("Positions", Row);

    // One Value per declared column, in the declared order: what you push for the row.
    private static IReadOnlyList<Value?> Row(Position p) =>
        [Value.FromText(p.Id), Value.FromText(p.Book), Value.FromNumber(p.PV)];

    private void Refused(PointingRefusal refusal) => _why = refusal.Message;
}
```

The key column is the one the table is declared with (`key: "Id"`), and the names written are the
table's, never the grid's headers. A grid column named otherwise than its table column is named in a
third argument, `new Dictionary<string, string> { ["Present value"] = "PV" }`; a grid column the
table does not have needs nothing. The grid is pointed at only while a Sheet of the Scope holds the
keyboard, has an edit open, and its caret stands where a Reference can go; a press on it then keeps
neither the keyboard nor a Selection. When the keyboard leaves the Sheet, the grid is an ordinary
grid again, and the edit stands. A grid with an edit of its own open is not pointed at.

A press that stands for more than one cell or column, a Header Group, a column the table does not
have, a table declared without a key, a blank key or a row not yet arrived writes nothing. ExSheet
tells you why through `OnPointingRefused`; show `refusal.Message` where your page tells its user
things. A drag that reaches another cell takes back what its press wrote. After a press on a grid,
the Name Box is empty and F4 changes nothing. Several Sheets can share a Scope, and each points while
it holds the keyboard; two Scopes on one page keep their Sheets and grids apart.

After a press on a cell of a grid, the arrow keys point inside that grid, as Excel's move inside
another workbook once it points there: ↑ and ↓ one row further in the order the grid shows, ← and →
to the next column the table has, passing over the grid's own columns. Each rewrites what the press
wrote, and the grid scrolls to keep the cell in view. At the grid's first or last row, or its last
table column, nothing moves. Shift and an arrow, which would point at a range, Ctrl and an arrow,
which would go to the edge of the data the grid does not hold, and a row not yet arrived write
nothing, and `OnPointingRefused` says why. After a press on a column's header, ↓ points at the
column's first row in the order the grid shows, ← and → at the next column the table has, as a
column (`Positions[Id]`), and ↑ moves nothing. The grid scrolls a column reached into view across,
and leaves its rows where they are.

The Scope draws in its grids too. While a Formula is edited in one of its Sheets, the table columns
the Formula reads are outlined in the grids registered for that table, in the colours their
References wear, over the grid columns the registration makes them: pass no `OutlinedColumns` to a
registered grid, since the correspondence is stated once, when you register it. A grid column that
is its table column by name is named exactly as the table declares it. The cell a press wrote for
is dashed, found by its row's key wherever a sort puts it and drawn nowhere while that row is not
painted; a pressed header dashes the column. The dashes go once something is typed after what the
press wrote, the caret moves, or the edit ends; the column outlines stay until the edit ends. In the
editor, the written `XLOOKUP(...)` is shown selected as a whole, unless it follows the `=` directly.

## Commands and the undo stack

There is one undo stack per ExSheet, and a command the application gives goes onto it in its place
in the order:

```csharp
await sheet.DoAsync(SheetEdit.InsertRows(row: 4));
await sheet.SetNumberFormatAsync(NumberFormat.Parse("#,##0.00"));   // on the selection
await sheet.UndoAsync();
```

`SetCellFormatAsync` sets the parts of a Cell Format a `CellFormatChange` names on every range of
the selection, as one undo step, and leaves every other part as each cell has it. Its borders are
relative to each range, so each range gets its own outline, as in Excel. `SetNumberFormatAsync`
and `SetAlignmentAsync` are shorthands for a change that names that one part:

```csharp
await sheet.SetCellFormatAsync(new CellFormatChange
{
    Bold = true,
    Borders = BorderChange.Outline(new BorderLine(BorderLineStyle.Thin)),
});
var shown = await sheet.CellFormatAtAsync(CellAddress.Parse("A1"));   // cell over row over column
```

A Cell Format set on a selection of whole columns or whole rows is recorded on the columns or
rows, one entry each, as Excel records it, and `CellFormatAtAsync` answers what a cell shows, part by
part from the cell, its row or its column. Its borders are the edges as shown, which read the same
from the cell on either side: where both cells record a line on an edge, the upper cell's is shown,
or the left cell's for a vertical edge. It is a read, and answers while an edit is open.

These commands, and `OpenFormatCellsAsync`, act on the selection as the grid holds it when they
run. On Blazor Server, `SelectionChanged` arrives a round trip after a move, so a button pressed
straight after Shift+arrow still formats the extended range, not the one your page last heard.

While an edit is open — a cell or the Formula Bar typed in, and not yet committed or cancelled —
these commands, `RedoAsync`, `SetCellFormatAsync` and `SetAlignmentAsync` among them, are refused with
`SheetRefusalReason.EditIsOpen` and change nothing, as Excel greys out its ribbon while a cell is
edited: a row inserted above the cell would otherwise carry the typing into another row.
`IsEditing` says whether an edit is open, and `EditingChanged` is raised when that changes, so the
application can grey out its own buttons:

```razor
<ExSheet @ref="_sheet" EditingChanged="open => _editing = open" />
<button disabled="@_editing" @onclick="InsertRowAsync">Insert a row</button>
```

A Linked Table's declaration and snapshots are data arriving, not commands, and are taken while an
edit is open. A formatting key pressed while an edit is open changes nothing, as the commands do:
the user is told why, and `OnFormatKeyRefused` is raised with the refusal.

## The Paper and the Ink

A cell's Font, Fill and Borders are painted as recorded: its typeface and size, its colour, bold, italic, underline and
strikethrough, its one solid Fill, and a line in each of Excel's thirteen styles on each side, on
the cells that hold nothing as well when a whole row or column records them. A line is drawn as
Excel draws it, centred on the gridline in the screen's own pixels, a thick one reaching into both
cells, over the Fills and under the Selection; where both cells record a line on one edge, the
upper or left cell's is drawn. A row keeps its height, where Excel would raise one for a
medium or a thick line. A Number Format's colour (`[Red]` and the seven others) is painted in Excel's
colour for that name, in place of the Font's. A bold number is judged by the bold widths, so one that
does not fit shows `####` rather than being cut. A cell keeps its Fill and Font while it is edited,
with the Font's own colour, since the editor shows the Entry and not the formatted Value.

A Font's size is in points against the Workbook's **Normal Font** (ADR-0875), Calibri 11 unless the document or its `.xlsx`
says otherwise. Text in the Normal Font is painted in the Sheet's own font, and every other size in proportion to it. Each
font is measured by the browser once per page, and a number is `####` by its own font's widths. A row nobody has sized grows
to its largest text; a size set on whole columns grows the rows that hold something in them. `FontNames` says which typefaces
Format Cells and the toolbar offer.

The ground the cells lie on is the **Paper**, Excel's white, and text whose Font colour is
Automatic is the **Ink**, Excel's black — in every colour scheme, as Excel's cells stay white under
its dark theme, so a colour a user recorded reads as it did when it was chosen. The gridlines are
Excel's, mixed from the two. What lies on the Paper — the Selection, the Focus, Reference Outlines,
the Cell Editor in its cell — keeps its light-scheme look; what frames it — the Headings, the Name
Box, the Formula Bar and popovers — follows the page's scheme. Both are Visual Tokens:

```css
.my-sheets { --ex-sheet-paper: #fdf6e3; --ex-sheet-ink: #073642; }
```

A recorded colour is the user's choice, so a Paper you darken can make some of them unreadable.

## Format Cells

Format Cells sets a Cell Format as Excel's dialog does (ADR-0071): six tabs — Number, Alignment,
Font, Border, Fill and Protection — in Excel's order, opened on the Focus cell's Cell Format, with what differs
across the selection shown as Excel shows it. A code typed under Custom is read as the Sheet's
culture spells codes: under ja-JP `dd-mmm-yy` is the date key's built-in and shows `05-1-26`, while
`d-mmm-yy` is a code of its own and shows `5-1-26`, as in Excel. OK sets only the parts the user
touched, as one undo step; Cancel and Escape set nothing. It opens from the Context Menu's "Format Cells…" and from your
own button, and is refused while an edit is open:

```razor
<ExSheet @ref="_sheet" EditingChanged="open => _editing = open" />
<button disabled="@_editing" @onclick="() => _sheet!.OpenFormatCellsAsync()">Format Cells…</button>
```

It is a popover inside the Sheet's box, which scrolls when the box is small, under every Chrome:
where it stands, Escape, a press elsewhere, Tab wrapping inside it and the keyboard back on the grid
as it closes are the grid's. A Chrome that implements `ISheetChrome` and names
`SheetScriptSlots.FormatCells` draws its contents in Razor from a `SheetFormatCellsView`, every tab's
controls marked with `SheetScriptSlotAttributes` and no handler of their own; what ExSheet offers is
in `FormatCellsOffer`, so every Chrome sets the same parts. In a MudBlazor application,
[ExSheet.MudBlazor](https://www.nuget.org/packages/ExSheet.MudBlazor)'s `MudSheetChrome` is that
Chrome: Format Cells in MudBlazor's controls, and ExGrid.MudBlazor's controls in the grid.

Column widths are part of the Sheet Document, in characters as Excel counts them. Resizing a
column, and a number typed into a column that it widens, are steps on the undo stack like any
other, and raise `DocumentChanged`; an opened document brings its widths with it. A Number Format
set on the Selection — a formatting key, Format Cells' OK, `SetCellFormatAsync` — widens a column
whose numbers it no longer fits in the same way, in its own undo step, and so do Ctrl+5 and Ctrl+U,
which set no Number Format, as Excel's do; Ctrl+B and Ctrl+I do not. `SetCellFormatAsync`, the Sheet
Toolbar's toggles and `SetCellFormatFromFocusAsync` they set through widen as the keys do: for a
Number Format, underline or strikethrough, and not for bold, italic or a Font colour, so the
toolbar's Font Colour widens nothing. Format Cells' OK widens for any part of the Font it sets. Excel's
Font tab was seen to widen for bold, italic, a single underline and a colour; that strikethrough set
there, or the Normal font box, widens too is a reading. A Fill, Borders or an alignment widens
nothing. An italic number widens its column to the width the same number takes upright, where
Excel's Font tab widened it further (the readings of 2026-10-12 (R6), case (1)). A width an entry, a
Number Format or a Font change widened the column to
stays automatic, and a longer number widens the column again; a width the user set — a drag or a
size to fit — is custom, and nothing widens that column. A column inserted to the right of either
takes its width as one the user set, as Excel's does.

## The Sheet Toolbar

The Sheet Toolbar is Excel's Home tab, shown above the Formula Bar when you ask for it (ADR-0100).
It is off by default, and the Sheet's `ViewportHeight` includes it. Each item follows the Focus
cell (Bold shows pressed over a bold cell), acts on the Selection as one undo step, and is greyed
out while a cell is edited. A press with the pointer leaves the keyboard on the Sheet:

```razor
<ExSheet ShowToolbar="true" />
```

What it holds, and in which order, is yours to declare. Toolbar Rows and Toolbar Items are child
components, laid out in markup order; `DefaultToolbarRow` is the default row, and a
`ToolbarButton` is an action of your own, greyed out while an edit is open like ExSheet's items:

```razor
<ExSheet @bind-ShowToolbar="_toolbar">
    <ToolbarContent>
        <DefaultToolbarRow />
        <ToolbarRow Label="Review">
            <ToolbarButton Text="Approve" OnClick="ApproveAsync" />
        </ToolbarRow>
    </ToolbarContent>
</ExSheet>
```

Binding `ShowToolbar` both ways lets the user hide and show the toolbar with Ctrl+F1, Excel's
key for the ribbon. Whether it is shown is yours to keep.

Excel's KeyTips work while the toolbar is shown and no cell is being edited. Releasing Alt on its
own, or pressing F10, shows a letter for each Toolbar Row. ExSheet's default row is H, as Excel's
Home tab is. The row's letter then shows the items' letters, which are Excel's, so Alt, H, 1 sets
bold and Alt, H, O, E opens Format Cells. The letters can be typed straight after Alt: those typed
before the KeyTips show wait for them, on a Blazor Server circuit too. Escape goes back one level, as
Excel's did when read on Windows: from a list a KeyTip opened to its row's letters, then to the rows',
then to the Sheet.
A letter, an arrow, Enter or Escape typed while a list closes, or while the keyboard goes back to the
Sheet, goes where the keyboard lands. A row or a `ToolbarButton` of yours has a KeyTip only where you set its `KeyTip`. Two letters
that collide at one level are refused when the toolbar renders. ExSheet's items are `BoldItem`,
`ItalicItem`, `UnderlineItem`, `StrikethroughItem`, `FontColourItem`, `FillItem`, `BordersItem`,
`AlignLeftItem`, `AlignCenterItem`, `AlignRightItem`, `NumberFormatItem`, `PercentItem`,
`CommaItem`, `FormatCellsItem` and `ToolbarSeparator`, and, left out of the default row for its width, `FontNameItem`,
`FontSizeItem`, `IncreaseFontSizeItem`, `DecreaseFontSizeItem`, `AlignTopItem`, `AlignMiddleItem`, `AlignBottomItem`,
`DecreaseIndentItem`, `IncreaseIndentItem`, `WrapTextItem`, `MergeCellsItem` and `FreezePanesItem`.

- **The look is the Chrome's.** The built-in Chrome draws plain buttons with inline-SVG pictures.
  `MudSheetChrome` draws MudBlazor's controls. A Chrome of your own implements `ISheetChrome`, names
  `SheetScriptSlots.ToolbarItem` and draws each item in Razor from its `SheetToolbarItemView`: its
  kind, name, tooltip, whether it is pressed and why it is disabled, and a list's choices in the rows
  its keys walk. It marks its controls with `SheetScriptSlotAttributes` and carries no handler of its
  own: the Sheet's script presses the item, opens and closes the list, answers its keys and keeps the
  keyboard on the Sheet, in the browser, with nothing waiting on the circuit.
- **A button of your own** is a `ToolbarButton`: its `OnClick` is yours, and it acts through the
  Sheet's public commands. `SetCellFormatFromFocusAsync` is the command for a change made from the
  Focus cell's Cell Format, as a toggle needs, and it widens a column as the formatting keys do.
  ExSheet's own items only declare where they stand, and an item cannot be derived from
  `ToolbarItemBase`.

## More

The decisions behind ExSheet are ADR-0046 to ADR-0051 in
[`docs/adr/`](https://github.com/exgrid/ex-grid/tree/main/docs/adr).
