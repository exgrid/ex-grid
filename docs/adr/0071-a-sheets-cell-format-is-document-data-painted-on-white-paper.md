# A Sheet's Cell Format is document data, painted on white Paper

*(Decided with the user, 2026-09-30, in a design grilling. The question was what to do about cell
formatting beyond the Number Format and the Alignment that ADR-0046 put in the first version.)*

*(Numbered 0063 until 2026-10-01. ExPivot's ADRs hold 0059 to 0070, so this one moved to its
branch's block, as [`docs/agents/numbering.md`](../agents/numbering.md) reserves them. Its tickets
81 to 85 were numbered 76 to 80 for the same reason. The Windows run records in `verification/`
still say ADR-0063.)*

[ADR-0046](./0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md) put
Excel's Number Formats and horizontal Alignment in ExSheet's first version. It left fonts, fills and
borders out until a `spikes/render-bench` mode had measured per-cell styling and an ADR had read the
result. This ADR decides what goes in, how a user applies it, and what it looks like. **Fonts,
fills and borders are in the first version.** How they are painted is still left to that
measurement, which remains the precondition.

Everything recorded about how a cell looks is its **Cell Format**: its Number Format, Alignment,
Font, Fill and Border (`CONTEXT.md`). The code's word for the first two, "style" (`AxisStyle`,
`SheetEdit.SetStyle`), is replaced by it.

## What a Cell Format holds

- **Number Format and Alignment**, as they are today
  ([ADR-0047](./0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md)).
- **Font**: a colour, bold, italic, a single underline, and strikethrough.
- **Fill**: one solid colour.
- **Border**: each cell records its own four sides, as Excel's files do. Each side is one of Excel's
  thirteen line styles and has a colour. The styles are hair, thin, medium, thick, double, dotted,
  dashed, dash-dot, dash-dot-dot, medium dashed, medium dash-dot, medium dash-dot-dot and slanted
  dash-dot.
- **A colour is Automatic or an RGB value.** Excel also records theme colours (a theme slot and a
  tint). Those come with `.xlsx` reading, which is where they matter. A colour picked from the theme
  part of a palette is recorded as its RGB value.
- **The new parts follow the rules Number Format and Alignment already follow.**
  - They are recorded at three levels, cell over row over column (SH-21).
  - An inserted row or column takes the Cell Format of the one before it (ADR-0046).
  - An operation is one undo step, over several ranges too.
  - A copy from ExSheet to ExSheet carries them. Ctrl+D, Ctrl+R and the fill handle carry them
    (SH-23), and Delete keeps them (SH-24).
  - They are refused while an edit is open
    ([ADR-0048](./0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md)).
- **A colour in a Number Format is now painted.** This covers `[Red]` and the other seven named
  colours. It is painted in Excel's colour for that name, and it wins over the Font colour, as
  Excel's does (a reading until the eleventh Windows run). This replaces ADR-0047's "kept, and not
  yet painted". `[ColorN]` stays refused, because more format codes are a later step.

### What stays out, and why

- **Font size, typeface, wrapped text, vertical alignment and text rotation.**
  - Every row has one height
    ([ADR-0013](./0013-fixed-row-height.md), ADR-0046). Excel grows a row for a larger font or
    wrapped text. A Sheet cannot, so these would cut text.
  - Text of one size in a row of one height has nothing to align vertically.
  - *(2026-12-24: wrapped text and vertical alignment are in, with an indent, as the Cell Format's seventh part, the Text Placement, since a Sheet's rows
    now have heights of their own: [ADR-0873](./0873-a-sheets-rows-have-their-own-height-and-a-cells-text-is-placed-in-it.md). Font size and typeface are in the same day, as parts of the Font: [ADR-0875](./0875-a-cell-may-have-a-font-of-its-own-measured-as-the-grids-is-and-its-row-grows-to-hold-it.md). Rotation stays out.)*
  - A typeface changes the widths that the `####` decision rests on
    ([ADR-0016](./0016-column-width-and-overflow.md)).
- **Diagonal borders.** They are rare, and they cross the cell where the Focus and the Selection are
  drawn.
- **Rich text**, meaning part of a cell's text in another Font. A Cell Format is per cell.
- **Pattern and gradient fills.**

### Bold, and what fits

`####` and General's fitting charge each character at a width from `CellTextMetrics` (ADR-0016,
ADR-0047). Bold glyphs are wider. At weight 600, a tabular digit measured 9.058px against a
declared 9 (Definition of Done §21.7a). If a bold number were judged by the regular widths, its edge
could be cut, and it would read as a different, valid number. Principle 1 forbids that. **So
`CellTextMetrics` gains bold widths**: each character class measured at the bold weight, supplied
the way the regular widths are. Supplying them is a Wrapper's metrics-bearing obligation
([ADR-0030](./0030-what-a-design-system-wrapper-owns-and-what-it-may-not-touch.md)). A bold cell is
judged by the bold widths. The grid still never measures.

Italic is judged by the regular widths. Its slant leans past a glyph's advance by less than the
cell's padding. A layer-3 check confirms that nothing is cut.

*(2026-10-01, ticket 47.)* **The core measured its own bold widths** the way §21.7a measured the
regular ones: Chrome at 14px, tabular digits, weight 700.
- system-ui on macOS measured 14.35 / 9.25 / 5.852 (wide / digit / narrow). DejaVu Sans Bold, which
  Linux paints for both 600 and 700, measured 14.028 / 9.742 / 6.398.
- The defaults take the wider of the two in each class: 14.35 / 9.742 / 6.398.
- `ExGrid.MudBlazor` supplies Roboto's widths at 700: 10.4 / 8.33 / 5.25. *(4.95 at first; ticket 82
  found `/` wider, ADR-0016.)*
- Segoe UI on Windows is not measured.

**A Consumer that supplies metrics without bold widths has bold charged at the regular widths plus
4%.** That is the widest growth from weight 600 to 700 that was measured, on `(` in system-ui on
macOS. Like ADR-0016's fallback for full-width characters, it is reasoned rather than measured for
every font. It errs towards `####`, never towards a cut number.

## Paper and Ink

- **The ground under a Sheet's cells is Excel's white, and Automatic text is Excel's black, in every
  colour scheme.** These are the **Paper** and the **Ink** (`CONTEXT.md`).
  - Excel does the same. Under Office Theme "Black", its cells stayed white, and only the frame
    darkened: the Formula Bar showed white text on `#292929`
    (`verification/2026-09-30-windows-excel-10/excel-only.md`, the tenth Windows run).
  - A colour a user recorded carries a meaning, such as red for a breach or yellow for "check
    this". On white Paper it reads as it did when it was chosen.
- **What lies on the Paper takes its light-scheme appearance.** That is the Focus, the Selection,
  Reference Outlines and the pointed shade, the Cell Editor in its cell, and the gridlines.
  - *(2026-10-01, ticket 48.)* **The gridlines are Excel's:** `#e0e0e0` on white, sampled by the
    eleventh Windows run. They are drawn on every row and column under both Chromes. Before
    ticket 48, the built-in Chrome drew none: the core's rule tokens default to transparent. Under
    MudBlazor only the Wrapper's row rules showed, and they vanished on the Paper in its dark theme.
    - They are the Ink mixed 12% into the Paper, through the core's existing
      `--ex-row-rule-color` and `--ex-column-rule-color`, so a Consumer's Paper and Ink carry them
      along. No new token was added.
    - On the Sheet they replace the Wrapper's row rules. That is the user's criterion, as close to
      Excel as possible.
  - **What frames the Paper follows the colour scheme.** That is the Headings, the Name Box, the
    Formula Bar (with its coloured References), popovers and the Size Tip.
  - The dark-scheme shades of
    [ADR-0057](./0057-references-are-outlined-in-colour-while-a-formula-is-edited.md) are therefore
    used only in the frame.
- **Both are Visual Tokens, `--ex-sheet-paper` and `--ex-sheet-ink`, with those defaults in every
  scheme.**
  - ExGrid's own defaults follow `Canvas` and `CanvasText`
    ([ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md)). A Sheet's Paper
    deliberately does not.
  - ExSheet and `ExGrid.MudBlazor` never map these tokens onto a dark palette.
  - A Consumer may. The colour combinations that then become unreadable are its choice.
- **In forced-colors mode the user's system colours win over the document's**, as they win over
  every other colour of the grid (ADR-0027).

### Considered options

- **Cells follow the scheme, and recorded colours are painted as recorded.** Rejected: some
  combinations become unreadable. Light Automatic text on a recorded pale fill cannot be read, and
  neither can recorded black text on a dark ground.
- **Cells follow the scheme, and recorded colours are converted in the dark scheme.** Rejected:
  the result is readable, but the colour is not the one the user chose. It looks right and is not
  what was recorded.

## How a user applies it

### Keys

- **ExSheet claims Excel's formatting keys**, each only as Excel has it. The eleventh Windows run
  checks each key, and the Number Format each applies under a culture is Excel's, as observed.
  - Ctrl+B or Ctrl+2: bold. Ctrl+I or Ctrl+3: italic. Ctrl+U or Ctrl+4: underline. Ctrl+5:
    strikethrough.
  - Ctrl+Shift with `~`, `!`, `@`, `#`, `$`, `%` or `^`: General, `#,##0.00`, time, date, currency,
    percent and scientific.
  - Ctrl+Shift+`&`: an outline border. Ctrl+Shift+`_`: no borders.
  - Ctrl+1: opens Format Cells (below).
- **A toggle follows the Focus cell.** Over a Selection whose Focus cell is bold, Ctrl+B removes
  bold from every cell. Otherwise it sets bold on every cell. This is a reading until the run.
- **The keys go through ExGrid's key table**
  ([ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md), item 14). The core claims a key only
  for a Consumer that declares it, and raises it. Without the declaration, the key stays the
  browser's.
- **Two facts are checked before the keys are built.**
  - Does a page receive Ctrl+1 to Ctrl+5 before Chrome's tab switching does? Chromium reserves only
    a few keys, such as Ctrl+T, Ctrl+W and Ctrl+N, and tab selection by number is not among them.
    That is a reading.
  - Does Excel read these keys by character or by key position? This is observed on a Japanese
    layout.
- **While an edit is open, a formatting key changes nothing and says why.** In that state Excel
  formats the selected characters (rich text), which ExSheet does not have.
  - The key is still claimed, so Chrome's Ctrl+U (view source) does not open.
  - The reason is announced through the root's live region and raised to the Consumer, as a
    refused copy is (`OnCopyRefused`).

### The commands

- **`SetCellFormatAsync(CellFormatChange change)`** acts on the Selection.
  - A change names only the parts it sets. Every other part stays as each cell has it.
  - It is one undo step.
  - `SetNumberFormatAsync` and `SetAlignmentAsync` stay, as shorthands for it.
- **Borders in a change are relative to each selected range**, as in Excel's dialog. The options
  are: outline, inside, top, bottom, left, right, inside horizontal, inside vertical, and none.
  Over several ranges, each range gets its own outline, as in Excel.
- **`CellFormatAt(address)` answers a cell's Cell Format as it shows**, cell over row over column.
  - A toolbar reads it for the Focus cell whenever the Selection changes.
  - Format Cells reads it when it opens.
- **`OpenFormatCellsAsync()`** opens Format Cells from the Consumer's own button.
- **The commands that change the Sheet, and `OpenFormatCellsAsync`, are refused while an edit is
  open** (ADR-0048, SH-29). `CellFormatAt` is a read, and it answers in any state. *(Clarified
  2026-10-01 by ticket 50. The bullet first said "all of them", which would have taken in the
  read.)*

### Format Cells, a Chrome seam whose frame the Chrome chooses

- **Three things open it**: Ctrl+1, `OpenFormatCellsAsync`, and "Format Cells…" in the Context Menu.
  The menu item is a Consumer command
  ([ADR-0036](./0036-the-context-menu-is-the-column-menu-shape-over-a-selection.md)), as ExSheet's
  insert and delete commands are.
- **ExSheet decides what it offers**
  ([ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md)). The Chrome draws it and calls back
  with a `CellFormatChange`.
  - **Tabs**: five of Excel's six, namely Number, Alignment, Font, Border and Fill. Protection is
    left out. *(2026-12-15: Protection is the sixth tab, with one checkbox, Locked, and Locked is the
    sixth part of a Cell Format ([ADR-0650](./0650-a-sheet-is-protected-as-excels-is-cells-are-locked-and-a-protected-sheet-refuses-what-would-change-them.md) sections 1 and 9). Excel's
    Hidden stays out.)*
  - **Number**: Excel's categories in Excel's order.
    - A category whose codes ExSheet does not read is shown disabled, with the reason. These are
      Accounting, which pads with `*`, and Fraction. *(2026-12-24: both are read and offered
      ([ADR-0830](./0830-a-number-format-reads-the-codes-practical-workbooks-carry-and-an-accounting-format-fills-its-cell.md)
      section 3). Special is the one left disabled.)*
    - Custom takes a code, and a code ExSheet does not read is refused by name.
  - **Alignment**: horizontal only. *(2026-12-24, [ADR-0874](./0874-text-runs-over-the-empty-cells-beside-it-in-a-sheet-and-is-centred-across-a-selection.md): a fifth beside General, Left, Center and Right, Center Across Selection. The dialog and code set it; no button does, as in Excel.)*
  - **Palette**: Excel's default. That is the theme colours in six tints, ten standard colours, and
    More Colours. The values are the current Excel's, as the eleventh run reads them. Excel's
    default theme changed with Aptos.
  - **Border**: the thirteen line styles.
- **OK applies only what the user touched**, as one undo step. A part the user left alone keeps
  each cell's own value.
  - The dialog opens on the Focus cell's Cell Format.
  - How it shows a part that differs across the Selection is Excel's, as observed.
- **This is the first seam whose frame belongs to the Chrome.** Everywhere else, the core owns where
  a seam appears and how it opens and closes (`CONTEXT.md`, Chrome).
  - **The built-in Chrome** shows Format Cells as a popover inside the Sheet's box
    ([ADR-0040](./0040-a-popover-stays-inside-its-grids-box.md)). It scrolls when the box is small.
    More Colours takes a hex value. No script is added.
  - **`ExSheet.MudBlazor`'s Chrome** shows it as a `MudDialog`, a page-level modal that MudBlazor
    already draws. More Colours is MudBlazor's colour picker. We add no script
    ([ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)).
    - While the dialog is open, keys go to it. It lies outside the Sheet's root, so the Sheet's
      listener does not hear them
      ([ADR-0018](./0018-multiple-instances-must-be-independent.md)).
    - On closing, the Chrome calls the core's focus function to return the keyboard, as a Chrome's
      editor does (ADR-0021's note of 2026-09-30).
    - *(2026-10-01, ticket 53.)* On closing, a `MudDialog` hands focus back to whatever held it at
      opening. When a page's button opened it, that is the button, and the core then declines the
      hand-back, because the keyboard is somewhere else.
      - So before opening, the Chrome moves focus to an empty element of its own, through Blazor's
        `FocusAsync`, and removes that element once the dialog has the keyboard. On closing, focus
        lands on nothing, and the core takes the keyboard back.
      - No script is involved. A Chrome that owns its frame is responsible for leaving the keyboard
        where the core will take it back.
      - *(2026-10-12.)* The element is not `aria-hidden`: it holds focus, and Chromium refuses to hide
        a focused element and says so in the console (ADR-0100's note of 2026-10-12).
      - *(2026-10-13, decided with the user: the keys typed as the keyboard goes back are held and handed
        on in order, `ExSheet.MudBlazor`'s Format Cells among the frames.)* On a circuit the dialog stands a
        round trip after Escape, OK or Cancel, and once MudBlazor removed it DOM focus was on nothing: ↓
        typed straight after Escape was lost. Escape is now the dialog's own, not MudBlazor's
        `CloseOnEscapeKey`, and those three close through the frame: OK sets what was touched as it is
        pressed, so nothing typed after it changes what it sets; the frame's element takes the keyboard out
        of the dialog before it closes; and the core takes the keyboard back from the element with the keys
        typed in the dialog from the closing key on and on the element
        (`FormatCellsContext.ReturnKeyboardFrom`, ADR-0050 item 16's note of 2026-10-12). ExSheet keeps a
        Chrome's frame on the page after OK or Cancel until it has given the keyboard back. The ×, the
        backdrop and an Escape an open dropdown's list takes are as they were. Layer 3: Escape then ↓, ↓,
        and OK then ↓, typed at once on both hosts.
      - *(2026-10-12.)* The element is not `aria-hidden`: it holds focus, and Chromium refuses to hide
        a focused element and says so in the console (ADR-0100's note of 2026-10-12).
      - *(2026-10-13, decided with the user: the keys typed as the keyboard goes back are held and handed
        on in order, `ExSheet.MudBlazor`'s Format Cells among the frames.)* On a circuit the dialog stands a
        round trip after Escape, OK or Cancel, and once MudBlazor removed it DOM focus was on nothing: ↓
        typed straight after Escape was lost. Escape is now the dialog's own, not MudBlazor's
        `CloseOnEscapeKey`, and those three close through the frame: OK sets what was touched as it is
        pressed, so nothing typed after it changes what it sets; the frame's element takes the keyboard out
        of the dialog before it closes; and the core takes the keyboard back from the element with the keys
        typed in the dialog from the closing key on and on the element
        (`FormatCellsContext.ReturnKeyboardFrom`, ADR-0050 item 16's note of 2026-10-12). ExSheet keeps a
        Chrome's frame on the page after OK or Cancel until it has given the keyboard back. The ×, the
        backdrop and an Escape an open dropdown's list takes are as they were. Layer 3: Escape then ↓, ↓,
        and OK then ↓, typed at once on both hosts.
      - The hand-back waits until the browser has drawn the dialog's removal: the frame closes the
        dialog, re-renders, and calls the core's focus function from its `OnAfterRenderAsync`. On a
        circuit, an earlier call reached the browser before the removal and was declined, which
        left the keyboard on `body` (found on the Server host by ticket 53's follow-up).
      - A dropdown in the dialog keeps Escape while its list is open, so the first Escape closes only
        the list, as in Excel.
  - **Tabs switch as in ARIA's tabs pattern**, with the arrow keys on the tab list. Excel's Ctrl+Tab
    and Ctrl+PageDown are reserved by Chrome for its own tabs, so a page never receives them.
- **A Consumer with its own dialog substitutes its own Chrome**, as with the filter panel
  ([ADR-0009](./0009-filter-panel-contract.md)).

### Considered options (the frame)

- **A popover inside the Sheet's box under every Chrome.** Rejected for the MudBlazor Chrome.
  MudBlazor already has a page-level dialog that needs no script of ours, and a Sheet in a small box
  would get a cramped dialog for no gain.
- **A page-level modal under every Chrome.** Rejected for the built-in Chrome. Without a design
  system, a modal needs `<dialog>.showModal()`, which would be a new entry on ADR-0021's allowlist.

### A toolbar ships as an opt-in part of ExSheet *(replaced 2026-10-02)*

*Until 2026-10-02 this section said "A toolbar is a sample, not a product": a formatting toolbar,
Excel's ribbon, was to be built on the DemoHost from `SetCellFormatAsync`, `CellFormatAt` and the
notification that an edit has opened or ended, and not shipped, because "a toolbar is buttons that
call public commands. Shipping one would promise its look and the order of its buttons."*

The reason was answered rather than overruled. The look is the Chrome's, as every seam's is, and the
order is the Consumer's to declare, so neither is promised. What is promised is which commands exist
and what each means. The Sheet Toolbar is decided in
[ADR-0100](./0100-the-sheet-toolbar-ships-as-an-opt-in-part-of-exsheet.md). It is still built only on
the public commands above.

### A package for the MudBlazor Chrome

**`ExSheet.MudBlazor`** references `ExSheet`, `ExGrid.MudBlazor` and MudBlazor
([ADR-0019](./0019-one-repository-many-packages.md)).
- Cell Format is ExSheet's concept. If its Chrome went into `ExGrid.MudBlazor`, every ExGrid-only
  Consumer on MudBlazor would pull in ExSheet.
- The package stays outside the release, as ExSheet does (Definition of Done §2). The package smoke
  check packs it. *(Since 2026-10-03 it ships as a prerelease with ExSheet and ExGrid; ADR-0042.)*

## How it is painted: measured first

- **ADR-0046's precondition stands.** A `spikes/render-bench` mode measures per-cell appearance
  before the painting is chosen.
  - **Candidates for Fill and Font**: an inline `style` on each cell, a per-cell custom property
    read by a static rule, or interned classes, one per distinct Cell Format, in a generated
    stylesheet.
  - **Candidates for Border**: a layer over the rows, as the selection overlay is
    ([ADR-0008](./0008-selection-is-painted-by-an-overlay.md)), or lines inside each cell's box.
- **Borders look like Excel's.**
  - A line is centred on the gridline, and a thick line reaches into both cells.
  - Lines are drawn above Fills, and below the Focus and the Selection.
  - A layer is the likely way to do this. If the measurement shows the layer is too costly, the
    choice comes back to the user: lines inside each cell's box sit 1–2px away from Excel's.
    *(Both predictions were wrong. The layer was the costliest mode, and a mode inside each cell
    matched Excel's pixels, so nothing came back. See "What the measurement chose", below.)*
- **A line recorded on both sides of the same edge** is drawn by Excel's rule, as observed.
- **A Fill covers the gridlines at the cell's edges**, as Excel's does. This is a reading.
- **Whatever mechanism is chosen, P1–P9 hold** (ADR-0027): rows skip their render, nothing per
  cell reaches JavaScript, and the DOM does not grow.
- **The core's hook is opt-in** (ADR-0050, item 15).
- The measurement and the choice are recorded here as an addendum.

### What the measurement chose *(2026-10-01)*

Ticket 44 measured the candidates. Its comment holds the tables. The result files are
`spikes/render-bench/results/20261001-113322-829.json` and `-133041-335.json` for Font and Fill,
`-153002-709.json` and `-160808-773.json` for Borders, and `20261001-geometry/` for the pixels.
- All of it ran in headless Chrome 154 on an Apple M4 Pro, so the deltas against a baseline measured
  in the same sweep are what count.
- A fling frame paints 40 new rows of 20 cells. The baseline frame was 13 to 15 ms.
- The user's standing criterion (2026-10-01) decides between the modes: as close to Excel as
  possible, and rows keep one height. Between modes equally close to Excel, the cheaper one is
  taken.

**Font and Fill: interned classes.**
- Each distinct Font and Fill gets one rule in a generated stylesheet, and a cell names its class.
- Every candidate paints the same pixels, so cost decides. Classes were the cheapest at every share
  and every number of distinct formats, in both runs: +0.6 to +1.5 ms at the median.
- Their tail was the tightest: a maximum of 17.5 ms, where an inline `style` reached 26.9 and a
  per-cell custom property 23.5.
- A new format rewrites the stylesheet. That cost the same as the other modes, within 0.5 ms.

**Borders: inside each cell, each cell painting its own share of Excel's centred line.**
- Each edge is resolved once per row, outside the render, from both cells' records. The Consumer
  answers which line wins (ADR-0050, item 15). The cell then names interned classes, one per side,
  line style and colour, and draws its share as background layers.
- **It is the only mode that matched Excel's pixels for all thirteen line styles at 100%**:
  - thin on the gridline;
  - medium on the gridline and the pixel above it;
  - thick on the gridline and a pixel either side;
  - double as two lines either side of a white gridline;
  - the dash patterns, though their phase differs from Excel's.
- It changes no row's height, moves no text, and paints nothing outside its row, so the rows stay
  the boundary that skips renders (P1–P9 held in every configuration).
- **Its cost grows with the number of distinct lines on screen.** That is style recalculation and
  the rasterising of gradients, not the number of elements:
  - +0.4 to +2.3 ms a frame with 1 to 16 distinct lines, which covers how sheets are made;
  - +4.6 to +5.0 ms (a median of 18.2 to 19.2 ms) when half or all of the visible cells each carry
    one of 256 random lines, which is a sheet nobody makes.
  - The geometry is the product's claim, so the cost is taken. Performance never gates (AGENTS.md).
- **The layer over the rows is rejected.** It cost +2.5 to +12.6 ms a frame, and up to 1600
  elements for 800 cells, because every line moves with the painted slice. Splitting it into one
  strip per row cut the slow-scroll cost but not the fling's.
- **Lines inside each cell's box, without the shares, are rejected.** They cost +0.1 to +1.1 ms, but
  thick and double sit a pixel high, and a wider right border moves the text.

**Still owed, and where it is owed.**
- **150% is not yet settled.**
  - Under CDP's device-scale emulation, the chosen mode drew its 1-px parts and its dashes in
    place. A 2-px part (medium, and the upper part of thick and double) came out at about 1.5 device
    pixels, with an antialiased row.
  - A real browser zoomed to 150%, and Windows, were not tried.
  - Ticket 49's pixel tests at 100% and 150% settle it (DC-59). If Excel's pixels cannot be had at
    150%, that is the trade that goes back to the user.
- **Ticket 47 measures two more things in `spikes/render-bench`.**
  - A hybrid that keeps the geometry: solid lines as the cell's own `border`, and background layers
    only for dashes, double and the pixel past the gridline. Interning stays per side, style and
    colour, never per combination of four sides; the variant that interned combinations grew its
    stylesheet with every one.
  - A Fill and a border on the same cell.

  The hybrid is taken if it draws the same pixels and costs less.
- **A run on real hardware and one on the Server host** are owed by hand. Neither gates.

**What ticket 47 settled** *(2026-10-01)*. The result files are `results/20261001-183929-354.json`,
`-190312-851.json` and `-192214-388.json`.
- **The product uses the hybrid.**
  - A solid line on the gridline is the cell's own bottom or right `border`. A right border gives
    its width back out of the padding, so the text does not move.
  - Dashes, double, the pixel past the gridline, and a neighbour's Fill over the gridline are
    background layers, read by one static rule and interned per side, style and colour.
  - It draws the same pixels as `BorderInCellExcel`, and costs 0.2 to 0.8 ms less at the median in
    five of six configurations, and 0.2 to 0.4 ms more at 50% with 16 distinct lines. The first of
    the three sweeps ran at a load of up to 25 and is not counted.
- **150% is exact** under a real device scale, with Chrome's `--force-device-scale-factor=1.5`:
  thin is 1 device pixel, medium 2, thick 3, double dark / ground / dark, and the long dash 9. DC-59
  passes there on both hosts.
  - CDP's emulation, which the earlier measurement used, blurs borders and 1-px tiles at 1.5. No
    user has that display.
  - Windows and a browser zoomed to 150% are still owed, in the eleventh run's Part C. *(Answered
    2026-10-02: "What Part C of the eleventh Windows run found", below. Lines are exact at a display
    scale of 150%; a vertical gridline, and every line at a browser zoom between the steps, are not.)*
- **A Fill and a border on the same cell** cost +0.1 to +0.2 ms over the border alone with one Fill
  colour, +1.5 to +2.6 with 16, and +2.6 to +5.6 with 256 Fills over 256 lines.
- **A Fill covers all four of its gridlines, beneath any line.**

## Not in it

- **The Font and Border exclusions above**: font size, typeface, wrapped text, vertical alignment,
  rotation, diagonal borders and rich text. *(2026-12-24: wrapped text and vertical alignment are ADR-0873's, font size and typeface ADR-0875's.)*
- **Fills and colours**: pattern and gradient fills, and theme colours. Theme colours come with
  `.xlsx`.
- **More Number Format codes**: `[ColorN]`, conditions, `*` padding and fractions. *(2026-12-24: all but
  `[ColorN]` are read, [ADR-0830](./0830-a-number-format-reads-the-codes-practical-workbooks-carry-and-an-accounting-format-fills-its-cell.md).)*
- Named Cell Styles, Paste Special and the Format Painter. *(Conditional formatting was in this list until
  2026-12-24: [ADR-0770](./0770-a-sheets-conditional-formats-are-document-data-judged-by-the-engine-and-painted-over-its-cell-formats.md)
  paints a rule's look over the Cell Format, which it leaves as recorded.)*
- **Cell Format across the clipboard beyond today's.** A paste from elsewhere reads no styles.
  `mso-number-format` is still not read. A copy outward still writes only the Number Format
  (ADR-0048).

## Readings until the eleventh Windows run

`docs/specs/exsheet/verify-on-windows-11.md` asks Excel about each of these. Each is corrected here
when the answer comes.

*(Answered by the eleventh Windows run, 2026-10-01. The next section says what each answer settled.)*

- Does a Number Format's colour win over the Font colour? Which RGB is each of the eight names?
- Where no section of the Number Format shows the Value (General, text in a format without a text
  section, a boolean, an Error Value), is there no colour? Does a `####` keep its section's colour?
  *(Readings added 2026-10-01, from ticket 46.)*
- Does a Fill hide the gridlines at the cell's edges?
- When both sides of an edge are recorded, which line is drawn, and does a later operation also
  write the neighbour's side?
- Is a toggle key's direction decided by the Focus cell?
- The formats each Ctrl+Shift key applies, under the Sheet cultures ExSheet supports.
- Are the keys read by character or by position on a Japanese layout?
- Excel's default palette.
- How Format Cells shows a part that differs across the Selection.
- What an inserted row takes from a bordered row above.
- An outline over whole columns. Ticket 45 reads it as left and right recorded at column level, and
  the top of row 1 and the bottom of row 1048576 recorded on those cells, because a level is
  uniform along its length. Whole rows mirror this.
- Does a page receive Ctrl+1 to Ctrl+5 in Chrome and in Edge? This is part B, in the browser.

## What the eleventh Windows run settled *(2026-10-01)*

The run was made at 76d3866, with Microsoft 365 and the Office theme. Its records are
`verification/2026-10-01-windows-excel-11/cell-format.md` and
`verification/2026-10-01-windows-browser-11/keys.md`. Each answer below is Excel's, and ADR-0047's
rule applies: a disagreement is fixed to Excel's answer. None of them needed a new decision.

- **These readings held**, and are no longer readings:
  - A Number Format's colour wins over the Font colour. The eight names are the legacy palette.
  - No section that shows the Value means no colour, and a `####` keeps its section's colour.
  - A Fill covers the gridlines at its cell's edges.
  - A thick line is centred, takes a pixel into each cell, and lies above Fills and below the
    Selection.
  - Each range gets its own outline.
  - The toggles follow the Focus cell.
  - Format Cells' OK sets only what was touched.
  - A page receives Ctrl+1 to Ctrl+5, Ctrl+B, Ctrl+I and Ctrl+U in Chrome and Edge before the
    browser, and never receives Ctrl+Tab or Ctrl+PageDown.
- **The line between two cells is one line** (cases 7 and 13).
  - Setting B2's right edge makes C2's left edge read the same, and the later setting wins, from
    either side.
  - Clearing a range's borders clears the same edges read from the cells outside it.
  - So ExSheet writes both cells' sides whenever it sets or clears an edge. Each cell still records
    its own four sides (`CONTEXT.md`, Border), and the two records never disagree. Ticket 45's
    reading ("the cell's own side only") is corrected by ticket 55.
- **An inserted row takes the Fill of the row above, and not its Borders** (case 12). The new row's
  top edge is the edge it shares with the row above, so it reads that row's bottom line. Nothing
  else was repeated. Ticket 45 copied Borders, and ticket 55 corrects it. The Font is read as
  copied, like the Fill; that is not yet observed.
- **An outline over whole columns sets only their left and right edges** (case 15). Neither the top
  of row 1 nor the bottom of row 1048576 is set. Whole rows are read as the mirror: top and bottom
  only. Ticket 45's reading differed, and ticket 55 corrects it.
- **The formatting keys are read by the character they type, not by key position** (case 19).
  - On a UK layout, `#` needs no Shift, and Ctrl+`#` applies the date format.
  - So ExSheet matches the key's character (`KeyboardEvent.key`) with Ctrl, and whichever Shift the
    layout needs.
  - The run's Japanese layout ran over the 101-key arrangement, so it could not tell the two ways
    apart.
- **What the keys apply** (cases 18 and 20). Under en-GB, en-US and ja-JP:
  - `~`: General. `!`: `#,##0.00`. `%`: `0%`. `^`: `0.00E+00`. `#`: `d-mmm-yy`, the same in all
    three.
  - `@`: `h:mm`, and `h:mm AM/PM` under en-US.
  - `$`: Excel's built-in currency format, localised by the culture. Under en-GB it is
    `£#,##0.00;[Red]-£#,##0.00`. Under ja-JP it is `¥#,##0;[Red]-¥#,##0`, with no decimals.
    Under en-US it is `$#,##0.00_);[Red]($#,##0.00)`.
  - ExSheet records the currency key's format as a culture-localised built-in, as it already records
    Excel's built-in short date.
  - *(Built by ticket 51.)* The local form comes from .NET's currency data, with one correction:
    under en-US, Excel follows Windows and puts a negative amount in parentheses, where .NET writes
    `-$n`. Cultures other than en-GB, en-US and ja-JP follow .NET's data. They have not been checked
    against Excel.
- **Format Cells** (cases 22, 24 and 26).
  - The tabs are in Excel's order. A fresh Excel opens on Number, and Ctrl+1 then reopens on the
    last tab shown.
  - The Border tab lists its line styles in two columns. It offers None, Outline and Inside, and
    Inside is disabled for one cell.
  - Parts that differ across the Selection are shown as Excel shows them. The Font style is empty, a
    differing Fill shows No Colour, and a differing inside edge is a grey dotted line.
  - Ticket 52 takes these.
- **The palette** (case 23) is the Office theme's 60 colours and the 10 standard colours.
  - A swatch is recorded as the RGB value Excel names it with in the Fill tab, not as the colour
    sampled from the screen.
  - 38 of the 50 tints are drawn 1–3 away from their named value. That is Excel's rendering, and
    recording the named value is what Excel would report.

### Seen by ticket 51 in the run's record, and not yet built

- **Excel widened column A for the date key** (case 18). ExSheet widens a column when something is
  entered (ADR-0047), never when a format changes. Whether a formatting key widens a column at the
  default width needs an observation of its own.
- **Under en-GB, `NumberFormatLocal` reads `hh:mm` for the time key and `dd-mmm-yy` for the date
  key.** That suggests Excel localises built-ins 20 and 15 as it localises 16. The run's samples
  (`12:00`, `18-May-03`) cannot tell. ExSheet shows them as their codes spell them.

### Where ExSheet stays unlike Excel *(follows from decisions above)*

- **Excel raises a row's height for a medium or a thick line** (cases 8 and 9). A Sheet's rows keep
  their one height (ADR-0046), so the line takes its pixels from the rows it lies across.
- **Ctrl+1 during an edit opens a Format Cells with a Font tab alone in Excel**, for the selected
  characters (case 21). ExSheet has no rich text. Ctrl+1 changes nothing there and says why, as the
  other formatting keys do.
- **Excel en-GB spells the numbered colour `[Colour10]`**, and refuses `[Color10]` (case 3).
  `[ColorN]` is still refused here. When numbered colours come, the spelling is part of that step.

## Readings until the twelfth Windows run *(2026-10-01)*

`docs/specs/exsheet/verify-on-windows-12.md` asks Excel about each of these, and each is corrected
here when the answer comes.
*(Answered by the twelfth Windows run, 2026-10-01. The next section says what the answers settled.)* They are readings, not decisions: the answer is Excel's (ADR-0047's
rule). Where Excel has not answered, they say what ExSheet does until it has.

- **A paste, Ctrl+D, Ctrl+R and the fill handle keep the line between two cells one line.** Each
  writes the neighbour's side as well, and the later write wins, as setting an edge does (run 11,
  case 7). Today they write each cell's own sides only, so the two records of an edge can disagree.
  Ticket 57 changes that once the run has answered.
- **When deleting rows or columns brings two edges together, the upper row's line wins (the left
  column's, for columns).** That is the row that did not move. The core asks the Consumer which line
  to draw (ADR-0050, item 15), so ExSheet answers by this rule until the run answers.
- **Insertion** (ticket 55's readings):
  - A row inserted at row 1 takes nothing, and the Sheet's top line goes.
  - Of several inserted rows, only the first one's top reads the line above.
  - An inserted row takes the Font as it takes the Fill.
  - An inserted column mirrors an inserted row.
- **Outlines**: one over whole rows sets only top and bottom. One over the whole Sheet sets only the
  left of column A and the right of column XFD. An inside line over whole columns also shows on the
  top of row 1 and the bottom of row 1048576.
- **The two items ticket 51 left** (above): whether a formatting key widens a standard-width
  column, and whether Excel localises built-ins 15 and 20.

## What the twelfth Windows run settled *(2026-10-01)*

The run was made at a0ed1e6. Its record is
`verification/2026-10-01-windows-excel-12/cell-format-12.md`. Every answer is Excel's (ADR-0047's
rule), and none of them needed a new decision.

**How Excel keeps the line between two cells.** All of the eleventh and twelfth runs' answers about
edges follow from one model, and ExSheet takes it in place of ticket 55's (which wrote both sides on
every setting).
- **Each cell records its own four sides**, as Excel's files do.
- **Setting or clearing an edge** with a border command (a key, Format Cells, `SetCellFormatAsync`)
  records it on the cells it was set on, and **clears the neighbour's record of the same edge**.
  That is why the later setting wins from either side (run 11, cases 7 and 13).
- **Copying a Cell Format** (a paste, Ctrl+D, Ctrl+R, the fill handle) writes each target cell's
  own four sides, and touches no neighbour (cases 1–5).
- **Where both cells record a line on one edge, the upper cell's is the one shown, and the left
  cell's for a vertical edge. Where only one records a line, that line is shown, from either
  side.** This covers:
  - a paste over a cell whose neighbour had a line (case 1);
  - the edge a Ctrl+D source shares with its first target, which keeps the source's bottom although
    the source has no top (case 3);
  - two rows brought together by a deletion: the upper row's line, or the lower's when the upper
    has none (cases 6, 7 and 9).
- **Inserting and deleting move the cells with their own records.** An inserted row takes no
  Borders.
  - A line on row 1's top therefore moves down with row 1, and shows between the new row 1 and
    row 2 (case 10). This corrects ticket 55's reading.
  - The edge between a row and the row inserted under it is the row's own bottom, so it still
    shows (cases 11 and 12 of the eleventh run).

**What else the run settled.**
- **An outline over a whole row** sets its top and bottom, and the left of column A, but not the
  right of column XFD (case 14). Excel draws nothing at A's left beyond the Row Headings' edge.
- **An outline over the whole Sheet sets nothing** (case 15).
- **An inside line over whole columns** also shows on the top of row 1 and the bottom of row
  1048576 (case 16), as ticket 55 read it.
- **An inserted row takes the Font as it takes the Fill**, and an inserted column mirrors an
  inserted row (cases 12 and 13).
- **Every formatting key widens a column at the standard width whose formatted text no longer
  fits**, and the column then leaves the standard width (case 17). A column the user has sized is
  never widened (case 18). Format Cells and `SetCellFormatAsync` are read as doing the same, which is
  not yet observed.
- **Excel localises the date key's and the time key's built-ins** (case 19).
  - Under en-GB they show `05-Jan-26` and `09:05`.
  - Under en-US they show `5-Jan-26` and `9:05 AM`; the time key writes the AM/PM built-in.
  - Under ja-JP they show `05-1-26` and `9:05`; the month is a number there.
  - ExSheet records them as culture-localised built-ins, as it records the currency key's.
- **Excel raises a row for a thick line** in these cases too. ExSheet's rows keep one height
  (above).

Ticket 57 takes the model. Ticket 58 takes the keys' widening and the localised built-ins.

**The Selection's outline over Borders** *(2026-10-01, decided with the user, ticket 49).* Excel's outline
covers a range's outer lines on all four sides (case 11). ADR-0008's note of this date moves ours out to
Excel's place, except beside the Headings, a Pinned Column and the header.

## Readings until the fourteenth Windows run *(2026-10-01)*

Ticket 58 built the widening and the localised built-ins, and ticket 57 built the edge model. Building
them meant reading some things that no run observed, and one earlier answer may contradict them. ExSheet follows each reading below
until [`verify-on-windows-14.md`](../specs/exsheet/verify-on-windows-14.md) observes it. Excel's answer
then decides (ADR-0047's rule).
*(Answered by the fourteenth Windows run, 2026-10-02. The section after this one says what the answers
settled.)*

- **A column that has already left the standard width widens again** when a key's text no longer fits,
  provided an entry or an earlier key widened it. A column the user sized never widens, as for
  entries (SH-26).
  - **The eleventh run's case 20 may contradict this.** Under en-US, `$` showed `########` at what the
    record calls the standard width.
  - That case pressed the keys on one cell in turn, so the date key had probably widened column A to
    8.73 first. If so, `$1,234.50` with its `_)` padding did not fit 8.73, and Excel did not widen
    again.
- **What widens.**
  - Only a Number Format widens.
  - General widens as typing the number would.
  - A Font, a Fill or a Border never widens, and a bold number that no longer fits shows `####`.
- **Format Cells' OK and `SetCellFormatAsync` widen as a key does.** Two cases in the corpus (FMT-052
  and FMT-072) set the format through COM after the number was typed, and Excel widened the column.
  The dialog itself is not observed.
- **Under ja-JP only built-in 15 shows the month as a number.** Excel's own local code for 15 reads
  `dd-mmm-yy`, yet it shows `05-1-26`. So Excel may show `mmm` as a number in every format under ja-JP.
  ExSheet shows .NET's `1月` there.
- **Ticket 57's model, where the runs saw only the edge as shown:**
  - **Format Cells shows each cell's own sides, not the edge as shown.** The eleventh run's case 24
    observed this for the inside edge of A1:A2. ExSheet also reads it for a single cell: A2 opens with
    no top under A1's thick bottom.
  - **A paste leaves the neighbour's own record under the line that is shown.** In case 12-1, C2 keeps
    its thin blue left under B2's thick red right. COM and the pixels show only the edge, but the
    saved file shows each cell's own record.
  - **Inside over whole rows** sets the right of XFD and leaves A's left alone. **Inside over the
    whole Sheet** sets every side, including A's left and XFD's right. Both follow from cases 14
    to 16.
- **Ticket 47's painting, where the eleventh run's case 9 saw one cell at a time:**
  - Where two filled cells meet, the upper or left cell's Fill shows on the gridline between them.
  - A double line's middle pixel is the grid's ground, even over a Fill.
  - The long dash is 8 pixels below 150% and 9 from 150% on. The runs saw only 100% and 150%.
- **Tickets 88 and 89, where no run looked:**
  - **The Cell Editor takes the edited cell's Fill and Font.** That covers italic, underline and
    strikethrough. A Number Format's colour is left out, because the editor shows the Entry.
  - **The editor covers the cell's own bottom and right line shares while it is open.**
  - **`0;[Red]@`**: Excel kept it as written and showed 5 in black (case 3b).
    - -5 and 0 show in the first section, with no colour.
    - Text shows in the last section's red.
    - In three sections that end in `@`, zero takes the first section.
    - *(2026-10-12, the seventeenth Windows run, h12.)* Excel refused `@;0` and `0;@;0`, as ExSheet
      refuses `@` before the last section. Through COM it answered "Unable to set the NumberFormat
      property of the Range class", and its Format Cells kept the dialog open with the code selected
      and said nothing. ExSheet's Format Cells refuses them by name (SH-45). `0;0;@;0` was not asked.
- **Not a reading but an estimate.** ExSheet widens column A for `05-Jan-26`, which fitted Excel's 8.09
  in case 19. ExSheet's fitting charges every character one digit width (ADR-0047). That is the same
  estimate that otherwise decides `####`, and it errs towards widening, never towards hiding text.

## What the fourteenth Windows run settled *(2026-10-02)*

The run was made at 523c0b9. Its record is
`verification/2026-10-01-windows-excel-14/cell-format-14.md`. Every answer is Excel's (ADR-0047's
rule), and none of them needed a new decision. A reading above that the run confirmed stands as
written. This section says what the run changed, and what it still left to a reading.

**Widening.**
- **A column that has left the standard width widens again** (cases 1 and 2), as read. Under en-US
  the date key widened column A to 8.73 and the currency key widened it again, to 8.91 (case 3). The
  eleventh run's `########` was not reproduced.
- **Ctrl+5 widens as a Number Format key does** (case 7). Ctrl+B and the Fill do not, in any of three
  orders. This corrects "a Font never widens" for strikethrough.
  - Ctrl+I, Ctrl+U and Format Cells' Font tab were not asked. They stay as Ctrl+B is, until a run
    asks. *(2026-10-12: the seventeenth run asked, h7. Ctrl+U widens and Ctrl+I does not, and
    Format Cells' Font tab with Bold widened. What follows is in "What the seventeenth Windows run
    settled".)*
  - `SetCellFormatAsync` setting strikethrough is read as the Font tab, and does not widen. It sets
    a Font as the tab does (ticket 100). *(2026-10-12, decided with the user: `SetCellFormatAsync`
    widens as the formatting keys do, not as Format Cells' OK does.)* So strikethrough set through
    it widens, as Ctrl+5 does. See "What the seventeenth Windows run settled".
- General widens as typing the number would (case 5), and a bold number that fits stays as it is
  (case 6), as read.
- A Number Format set through COM on a cell that already held the number widened the column (case 7,
  pass a), as in FMT-052 and FMT-072. `SetCellFormatAsync` and Format Cells' OK go on widening as a key
  does. Format Cells' Number tab widened as read (case 8), and its Border tab did not (case 9).

**`mmm` under ja-JP** (cases 10 and 11).
- **`mmm` shows the month as a number, with no leading zero, in every code**: `05-1-26`, `1 5, 2026`,
  `2026/1/05`. `mmmm` shows `1月`. These are Windows' month names under ja-JP; .NET's `1月` for `mmm` is
  ICU's, as `Sept` was for en-GB. ExSheet shows Windows' names.
- **A code typed into Format Cells is a built-in only when it spells that built-in's code under the
  Sheet's culture.** Under ja-JP, `dd-mmm-yy` is built-in 15 and shows `05-1-26`. `d-mmm-yy` is a code
  of its own and shows `5-1-26`.
  - **How the Sheet Document keeps the difference** *(ticket 103)*. It stores a Number Format as its
    invariant code, and an invariant code that spells a built-in means that built-in. A code of its
    own that spells one is stored with its separators escaped (`d\-mmm\-yy`). Excel reads the escaped
    code as the same code, and writes such codes itself. Format Cells shows it as the user typed it.
    The other way was a field that marks a code as its own, at a new document version. It keeps
    nothing more of Excel's, so the version stays.
  - The same rule holds under every culture. Under en-GB, `d-mmm-yy` typed into Format Cells shows
    `5-Jan-26`, not built-in 15's `05-Jan-26`. No run has typed it there.
    *(2026-10-12, the seventeenth Windows run, h9, on 12 October 2026 at 13:30 and on 13:30 alone.
    Observed under en-GB: `d-mmm-yy` and `m/d/yyyy` typed into Custom are codes of their own. On
    13:30 alone `d-mmm-yy` showed `0-Jan-00`, where built-in 15, which Excel spells `dd-mmm-yy`
    under en-GB (the twelfth run's case 19), would show `00-Jan-00` by that code. `m/d/yyyy` put the
    month first, `10/12/2026` and `1/0/1900`, where built-in 14 shows the day first under en-GB
    (`26/09/2026`, the second Windows run). `h:mm` showed `13:30` on both values, as built-in 20
    would, so h9 did not show it to be a code of its own. Observed under ja-JP: `mmmmm` shows `1`,
    the first character of `10月` and of `1月`. Not asked: a code of its own reopened under en-US,
    and the month names under zh-CN and ko-KR. The readings of 2026-10-12 (R7) then observed under
    en-GB `h:mm` typed into Custom as `9:05`, not `09:05`, and this bullet's `d-mmm-yy` as
    `5-Jan-26`.)*
  - Format Cells' Custom list and its code box spell each code in the Sheet's culture, so a Custom OK
    never turns a built-in into a code of its own unasked.

**Ticket 57's model, read from the saved files** (cases 12 to 15).
- **Each cell records its own sides**, as read. After a paste, C2 still records its thin blue left
  under B2's thick red right (case 12).
- **Format Cells shows a range's outer edge as it is drawn.** Where the cell records no line, a
  neighbour's line on that edge shows. Under A1's thick bottom, A2 opens with a thick top, its button
  pressed (case 13), though A2 records nothing. An inside edge shows mixed where the two cells' own
  records differ (the eleventh run's case 24).
  - OK still sets only what the user touched (SH-45). Taking the shown top away clears that edge on
    both sides, as clearing an edge does. That is a reading; no run pressed it.
    *(Observed 2026-10-12, the seventeenth Windows run, h10: over A2 under A1's thick bottom, Format
    Cells opened with a thick top, its button pressed. The Top button alone (Alt+T) took it away,
    and after OK A1's bottom was gone too. Neither cell keeps a line there.)*
  - **Over one cell, the Border tab's line opened on the line its top or bottom showed**
    *(2026-10-12, the seventeenth Windows run, h10)*. Excel's Style list opened on Thick over A2
    under A1's thick Automatic bottom, and on Thin where the line on that edge was thin, its Colour
    Automatic both times. In case 13 it opened on Thick and black for A1's thick black bottom, over
    A2 and over A1. So one press of the edge's button takes the line away, where ExSheet's Thin
    would have set a thin top. Format Cells now opens the Style and the Colour on the line shown
    where the Selection is one cell and exactly one of its four edges shows a line, and on Thin and
    Automatic everywhere else, as before. Excel was seen to open on the line shown only for a top
    edge and a bottom edge, in Automatic or black; the rest of that rule is a reading.
    - Observed on Thin and Automatic, in the readings of 2026-10-12 (R8): B2 with a thin top and a
      thick right of its own; the range A2:B3, with a different line on four of its cells' sides;
      and D5 with no line, as the eleventh run's case 22 saw over A1.
    - A reading, asked of the next Windows run: one cell whose one line is on its left or right; a
      line in a style other than Thick or Thin, or in a colour other than Automatic or black; one
      cell with lines on two edges, none of them thin (R8's thin top cannot tell Thin from the top's
      line); one cell with the same line on two edges; a range whose edges show one line; and
      several one-cell ranges.
      *(2026-10-14, after run 18a, `verification/2026-10-14-windows-readings-18a/`, format-cells 1 to 8:
      asked, and the rule widened to what Excel showed.* Excel opened on Thick over B2 whose own left was
      thick and over B2 beside C2's thick left, drawn as B2's right (1); on the top's Thick over a thick
      top and a medium right (2) and over a thick top and bottom (3); on Thick over A2:B2 under A1:B1's
      thick bottom (4), and over A2 and C2, two ranges, under A1's and C1's (5); and in the line's own
      colour and style, Thick and red (6 (a)) and Medium Dashed and Automatic (6 (b)). **Format Cells now
      opens the Style and the Colour on the first outer edge, of the top, the bottom, the left and the
      right, whose line shows one line along it, over one cell, a range or several ranges, and on Thin
      and Automatic where none does.** R8's thin top and thick right, opened on Thin, is the top's line
      too, and R8's A2:B3, whose cells show different lines along each edge, still opens on Thin. That
      the bottom comes before the left and the right, and the left before the right, no run has read:
      it is ExSheet's order, by generalisation. Case 8 (A1's bottom thick, then A2's top thin through
      COM, the tab over A1 on Thin) is the twelfth run's model again: COM's write of A2's top replaced
      A1's bottom, and a copy saved then records nothing on A1 and a thin top on A2, so there were
      never two records on that edge.)*
  - Where both cells record a line on an outer edge, the dialog shows the one drawn, the upper or
    left cell's (ticket 102). No run looked.
    *(2026-10-12, the seventeenth Windows run, h10: still not asked. By the twelfth run's model, a
    line set on an edge, through COM or Format Cells, clears the neighbour's record of it, and h10
    agrees: A2's thin top set through COM after A1's thick bottom read back as A1's bottom thin too,
    and Format Cells over A2 showed that thin line. COM reads the edge as drawn, not each cell's
    record, so h10 did not see the records themselves. By the model, setting lines cannot make the
    state. A paste makes it: case 12 above read the saved file after a paste, and B2 recorded a
    thick red right while C2 kept its thin blue left. That is the one run that read two records on
    one edge. The twelfth run's cases 1, 3, 6, 7 and 9 read COM and the pixels, which show the edge
    and not each cell's record. A run asks this by case 12's paste, then Format Cells over C2.)*
    *(2026-10-14, after run 18a, format-cells 7: asked by case 12's paste. With B2 recording a thick
    red right and C2 a thin blue left, the saved file holding both, Excel's Border tab over C2 opened
    with Left pressed, Thick and red, B2's drawn line and not C2's own record, and over B2 with Right
    pressed, Thick and red. ExSheet shows the drawn line there, as ticket 102 built.)*
- **A code of its own that spells a built-in is the built-in where a book is opened under a culture that
  spells the built-in so** *(2026-10-16, decided with the user, after run 18a, format-cells 9)*. Under en-GB,
  `d-mmm-yy` typed into Custom is recorded `numFmtId="164"`, `d\-mmm\-yy`; opened under en-US, a copy saved
  straight away already records built-in 15. ExSheet reads it so when a Sheet Document is opened
  (`NumberFormat.OpenedIn`): the code of its own whose unescaped spelling is a localised built-in's code as
  the Sheet's culture spells it is that built-in, 15 under en-US, and stays its own under ja-JP and en-GB.
  The other localised built-ins and cultures follow by generalisation. Excel's Number tab then opened on
  Custom, Type `d-mmm-yy`, with the built-in's entry selected and Delete greyed; ExSheet's opens on the
  built-in's category, Date, a difference left as it is, since keeping it would need the format to remember
  where it came from.
- **Under ko-KR and zh-CN** *(2026-10-16, decided with the user, after run 18a, format-cells 10)*. zh-CN's
  `mmm`, `1月`, and `mmmm`, `一月`, are ICU's and Excel's alike. ko-KR's `mmmm` is `1월` in both, but Excel's
  `mmm` is `1`, Windows' abbreviated name, where ICU's is `1월`. ExSheet takes Windows' after 0.1.0, as it
  took it for ja-JP: the strings the built-in formats paint change, so the glyph corpus and its records are
  measured again first (ADR-0016; `docs/specs/exsheet/run-18/format-cells-readings.md`). Under ko-KR Excel also
  took a `-` typed into Custom as the culture's date separator and stored `d/mmm/yy`, showing `5-1-26`; ExSheet
  keeps the code as typed, `d-mmm-yy`, which shows the same under ko-KR, a difference recorded here and taken
  up on a user's report.
- **Inside over whole rows sets every vertical side, A's left and XFD's right included**, and the
  lines between the rows (case 14). Excel records it as a row format: row 3 holds left, right and
  bottom, and row 4 left, right and top.
- **Inside over the whole Sheet sets every side** (case 15), as read. Excel records it as one format
  over every column.

**Ticket 47's painting** (cases 16 to 18).
- **Where two filled cells meet, the gridline between them takes the lower cell's Fill** (case 16).
  Where only one cell is filled, its Fill covers that gridline, on all four sides, as before.
  - Between two filled cells side by side, the right cell's is read. That is the cell Excel would paint
    later, as it painted the lower. No run looked.
- **A double line's middle pixel shows the Fill** (case 17), as the gridline beneath it would. Where
  neither cell is filled, it is the ground, as the eleventh run saw.
- **The long dash is 9 device pixels at every scale** (case 18). Excel drew 9 on and 3 off, and thin
  dashed 3 on and 1 off, at every zoom from 50% to 200% on a 150% display. Those zooms span 0.75 to
  1.35 device pixels to a pixel at 100%. So a line's pattern is in device pixels, and does not grow
  with the scale.

**A cell while it is edited** (cases 19 to 21), as read.
- The Cell Editor shows the cell's Fill and Font, and the outline lies over the cell's lines.
- `0;[Red]-0` with a blue Font is blue while edited.
- Under `0;[Red]@`, numbers show black and text red.

### Seen in the run, and left to the next PR

- **Excel drops the Selection outline's inner white ring while an edit is open** (case 19). That
  belongs to the outline, not to a Cell Format.
- **Ctrl+5's widening raises a question about the other Font keys** (above). The next run that asks
  Excel about Cell Format can ask about Ctrl+I, Ctrl+U and the Font tab. *(2026-10-12: the
  seventeenth run asked them, h7. See "What the seventeenth Windows run settled".)*

Tickets 99 to 103 build these answers.

## What Part C of the eleventh Windows run found *(2026-10-02)*

The run was made at c09c759, which is 523c0b9 with the procedure added. Its record is
`verification/2026-10-02-windows-excel-11c/beside-excel.md`. It put ExSheet beside Part A's Excel, case
by case, under Chrome and Edge, on both hosts, at a display scale of 150%.

**What reads as Excel.** 16 of the 23 cases, and the browsers and hosts agree. Under the dark scheme the
Paper and everything on it read pixel for pixel as under the light scheme (SH-39).

**What was already answered.**
- **Deliberate, as recorded above.** Rows keep one height (cases 8, 9 and 12x). Format Cells has no
  Protection tab and no diagonal edges (case 22).
- **The long dash is 9 at 100%** (case 9). The fourteenth run answered it, and ticket 99 built it.
- **Format Cells over C2 showed C2's own left**, not B2's line on that edge. The fourteenth run's case 13
  answered it, and ticket 102 built it.
- **Escape with no edit open sent the keyboard to the page.** ADR-0012's rewrite of 2026-10-01 (PR #43)
  answered it; the run's commit was older.

**What is owed: device pixels at every scale.**
- **At a display scale of 150% and a browser zoom of 100%** (`devicePixelRatio` 1.5), every line reads
  as Excel's.
- **A vertical gridline does not.** It is one CSS pixel over a column edge that lies on half a device
  pixel (a column is 99 CSS px), so it shows as two device pixels, `#F0F0F0` and `#E0E0E0`. Excel's is one
  pixel of `#E0E0E0`. A horizontal gridline is one pixel, because rows lie on device pixels (ADR-0053).
  - *(Ticket 99's follow-up, 2026-10-02.)* A horizontal gridline was one pixel only where Chrome
    rasterises on the GPU. Its software rasteriser, which CI's Chrome uses under xvfb, drew the 1 CSS px
    band two device pixels deep at 150%. A row's rule, and a Fill's cover over it, are now painted in
    whole device pixels (`--ex-rule-dp`, the rule's width rounded down to the device pixel). That is one
    at 150% under either rasteriser, and unchanged at whole scales. It holds for every grid, not only a
    Sheet. A column's rule is left as it is, with the rest of this item.
- **At a browser zoom of 150% on that display** (`devicePixelRatio` 2.25), the device pixel is taken from
  the nearest step below, 2. So:
  - a gridline is two device pixels, and thin covers one of them;
  - thick is not centred on the gridline;
  - the dashes grow to 10 or 11.
  - The same holds at any resolution between two steps.
- **Exactness at every scale needs two things this ADR does not decide.** Column edges must lie on
  device pixels, and the device pixel must be known at every resolution. The second is either many
  `resolution` steps or a script that reports `devicePixelRatio`, which ADR-0021 would have to admit. The
  next PR takes it.

**Left to the next PR.** These are new, or belong to something other than a Cell Format.
- **Ctrl+Shift+= inserts no row** (case 12). Excel inserts one. ExSheet does not claim the key, so the
  browser zooms the page (ADR-0050, item 14). Claiming it takes the browser's zoom key, which is a
  decision. The Context Menu's insert reads as Excel (case 12x).
- **`####` is six `#` where Excel shows nine** at the same column width (case 3c).
- **The Selection over lines** (case 11).
  - Excel's outline is 2 device px of `#217346` with a white line inside. ExSheet's is 2 CSS px in the
    Ink, or in the palette's primary under `ExSheet.MudBlazor`.
  - Excel's shade is `#C7C7C7`, and its lines lie above the shade. ExSheet's lines lie below the
    Selection (DC-59), so its shade tints them.
  - Matching it is a decision about DC-59 and the Selection's tokens on the Paper.
- **Format Cells' Font tab has no *Normal font* box** (case 24).
- Seen beside the readings:
  - the Row Headings' edge is `#C6C6C6` (Excel: `#ABABAB`);
  - `#DIV/0!` has no error triangle;
  - ExSheet's cells are larger than Excel's;
  - `ExSheet.MudBlazor`'s Format Cells hides Font and Fill behind its scrolling tab strip when it opens
    on Border.

## What was decided after Part C *(2026-10-02, decided with the user)*

Each item Part C left to the next PR, and the two the fourteenth run left (above), is decided here or
in the ADR named. Tickets 140 to 147 build them.

**Device Pixels at every scale:
[ADR-0090](./0090-the-grid-is-told-its-device-pixel-and-puts-column-edges-on-it.md).** The browser
tells the grid its Device Pixel, and column edges are put on Device Pixels, in every grid. A row's
height is not rounded, so a horizontal gridline is exact only where the row height times the ratio is
whole. That stays owed.

**Ctrl+Shift+= and Ctrl+- (case 12): ADR-0050, item 14.** ExSheet declares them. Whole rows insert or
delete rows, whole columns insert or delete columns, and any other Selection changes nothing and says
why. They are the browser's zoom keys, and inside a Sheet they are ExSheet's.

**`####` fills the cell (case 3c): [ADR-0016](./0016-column-width-and-overflow.md)'s note of this
date.** Six `#` were not the cell full: `#` was charged the wide class's width, 14.04px, which is a
bound for whether a number fits and not the width of `#` in the face the cell is painted in. The browser
now cuts the run at the last whole `#` that fits, so the cell is full of `#` in its own face, as Excel's
is. Whether a number fits is decided as before.

**The Selection on the Paper (case 11).** On a Sheet the Selection looks like Excel's. ExGrid keeps its
own. Under the built-in Chrome:
- **The outline is 2 Device Pixels of `#217346`, on the gridline and one Device Pixel outside it,
  with a white line of one Device Pixel inside it.** Today it is 2 CSS px in the Ink. The single range's
  outline and the Focus's outline are drawn alike.
  - *Several ranges.* This outline and the Focus's are not drawn among several ranges
    ([ADR-0008](./0008-selection-is-painted-by-an-overlay.md)) *(2026-10-12, decided with the user:
    among several ranges no range carries an outline and no fill handle is shown, and the Focus
    takes a thin border of one Device Pixel; on the Paper it is `#217346`, as the readings of
    2026-10-12 measured (R4))*. The border lies inside the Focus's cell, a Device Pixel in from its
    edges and its gridline, and has no white line of its own: the cell's ground lies between it and
    the gridline, the Paper's white on a cell with no Fill, which is the white the readings of
    2026-10-12 observed there (R4; over a Fill, unobserved). Under `ExSheet.MudBlazor` it is the
    palette's primary, as the Focus outline is.
  - *The Headings' line.* The Heading Mark
    ([ADR-0008](./0008-selection-is-painted-by-an-overlay.md), 2026-10-13) is the outline's colour on a
    Sheet, `#217346` under the built-in Chrome, as the readings of 2026-10-12 measured Excel's line (R4),
    and the palette's primary under `ExSheet.MudBlazor`. The Headings frame the Paper and follow the
    scheme; the line stands on them as drawn.
    *(2026-10-14, decided with the user, ADR-0008 D1: the shade, letters and corner are built too.)*
    In the light scheme the marked Headings' ground is `#E1E1E1`, or `#D3F0E0` when the whole row or
    column is selected; the letters and the all-selected corner's triangle take the mark's colour.
    These are Visual Tokens, so a Theme or Wrapper can supply its own colours. The dark frame keeps
    scheme-dependent shades rather than taking the Paper's light island; Excel's dark Heading
    shades remain on the next readings' list.
- **The shade is `#C7C7C7`, and the lines inside it stay as drawn.** Excel's black lines stay
  `#000000` over its shade.
  - The shade multiplies with what is beneath it, rather than lying over it. On white Paper it is
    `#C7C7C7`. Over a Fill it darkens the Fill. A black line, and the darkest pixels of any line, stay
    black. That is what case 11 read of Excel, and it is the one way an overlay can leave lines
    unchanged: the Selection is painted as overlay rectangles, never as a class on the selected cells
    ([ADR-0008](./0008-selection-is-painted-by-an-overlay.md)), so it cannot pass between a cell's Fill
    and its lines.
  - So **DC-59 changes for the Paper only**: a line lies above the Selection's shade, and below its
    outline and the Focus's. A coloured line is darkened by the shade as a Fill is. Excel was not read
    over a coloured line, so that is a reading.
  - **Not in a Pinned Column.** The pinned part of the Selection stands in a layer of its own, above the
    pinned cells (ADR-0004, ADR-0008), and a layer can only multiply with what is inside it. So over a
    Pinned Column the shade still lies over the lines, as before. That stays owed.
    *(Settled 2026-10-11, decided with the user, by [ADR-0206](./0206-a-ranges-tint-is-an-element-of-its-own-and-on-the-paper-the-pinned-tints-multiply-as-one-layer.md): the pinned tints lie in a shade layer of
    their own, which multiplies as one group. Reading it also found that the scrollable side of a range
    crossing the pinned boundary did not multiply either, its clip isolating the tint, and that SH-54 had
    been checked only where nothing is pinned.)*
- **The Focus cell stays unshaded**, as today.
- **The fill handle is the outline's colour**, as Excel's is: green under the built-in Chrome, the
  primary under `ExSheet.MudBlazor`.
- **The shade's default is black at 22%.** Multiplied over white Paper it is `#C7C7C7`. Over a Pinned
  Column, where it cannot multiply, it stays translucent, so the value still reads through it.
- **While an edit is open, the white line inside the outline is not drawn**, as Excel drops it (the
  fourteenth run, case 19).

Under `ExSheet.MudBlazor`, the outline is the palette's primary, and the shade is the primary mixed
into white, so the two read as one colour, as Google Sheets' do. The white line inside the outline
stays. Each is a Visual Token on the Paper (`--ex-selection-outline`, `--ex-focus-outline`,
`--ex-selection-fill`, and `--ex-sheet-selection-ring` for the white line), so a Wrapper or a Consumer
sets them as any other. This is the exception that ADR-0027's note of 2026-09-30 already makes for the
Focus under a Wrapper: the Paper and the Ink are not the Wrapper's, but what the grid draws over them
is.

**Format Cells' *Normal font* box (case 24).** The Font tab gains it. Checking it sets every part of the
Font to its default: the colour Automatic, and bold, italic, underline and strikethrough off. OK
records those parts on each selected cell, as any part touched is recorded, so a row's or a column's
Font no longer shows through there. Excel writes the Normal style's font on the cell, which comes to
the same. It shows checked while every part the draft holds is the default, and unchecked once one is
changed. ExSheet has no Normal style, and the box does not give it one: a typeface and a size stay out
(above). *(2026-12-24, [ADR-0875](./0875-a-cell-may-have-a-font-of-its-own-measured-as-the-grids-is-and-its-row-grows-to-hold-it.md): a Font has both, a Workbook has a **Normal Font**, and the box sets its name and size too.)*

**Seen beside the readings.**
- **The Row Headings' edge is `#ABABAB`**, Excel's, on a Sheet: the heading rule's grey at the alpha
  that gives `#ABABAB` over white, so it still follows the page's scheme.
- **`ExSheet.MudBlazor`'s Format Cells shows all five tabs whichever it opens on.** It no longer opens
  on Border with Font and Fill scrolled out of the tab strip.
- **`#DIV/0!`'s error triangle and the size of a Sheet's cells** each need a decision of their own,
  and are not decided here.
- **The other Font keys** (Ctrl+I, Ctrl+U, and the Font tab beside Ctrl+5's widening) wait for the
  next run that asks Excel about Cell Format. *(2026-10-12: the seventeenth run asked them, h7. See
  "What the seventeenth Windows run settled".)*

## What the seventeenth Windows run settled *(2026-10-12)*

The run was made at 8436e45e. Its record is `verification/2026-10-11-windows-17/report.md`, Part H,
rows h7 and h8. It asked what the fourteenth run left "as Ctrl+B is, until a run asks". The readings
of 2026-10-12 asked what h7 raised (`verification/2026-10-12-windows-readings/report.md`, R6). Every
answer is Excel's (ADR-0047's rule). Each part below says which of them observed it, or that it is a
reading.

**What the run observed** (h7, h8). Each case was a workbook of its own at 100% zoom, under the
regional format en-GB. The format and then the number were set through COM, and then one gesture was
made.
- **At the standard width**, over 123456789.12 in `0.00` showing `########` at 8.09, a width nobody
  set:
  - **Ctrl+U widened column A to 11.73** (h7).
  - **Ctrl+I did not widen it** (h7). The number showed `#######` in italic.
  - **Format Cells' Font tab, with Bold and OK, widened it to 11.73** (h7). Ctrl+B did not widen in
    the fourteenth run's case 7.
  - **Ctrl+5 widened it to 11.73** (h8), as case 7 read.
- **At a width set through COM**, over 123456.78 in `0.00` showing `#####` at width 5, nothing
  widened it (h7, h8): not Ctrl+I, Ctrl+U, the Font tab with Bold or Ctrl+5. A column the user sized
  never widens.

**What the readings observed** (R6). The same number and format at the standard width, set through
COM in the same order, each case a workbook of its own, under the regional format en-US (h7's was
en-GB):
- **Format Cells' Font tab widened the column** with Italic alone, to 12.45. With a single Underline
  alone, or a colour (Red) alone, it widened to 11.73.
- **The Fill tab and the Alignment tab did not widen it**, untouched or changed (Yellow; Vertical:
  Top).
- **The Home tab's buttons acted as the keys.** Bold and Italic did not widen it, and Underline
  widened it to 11.73. R6 did not press Font Color.
- **Ctrl+B pressed twice** did not widen it, after either press.
- **Through COM, `Range.Font` acted as the keys.** `Font.Bold = True` did not widen it, and
  `Font.Underline = 2` widened it to 11.73.

**Decided with the user.**
- *(2026-10-12, decided with the user: Format Cells' OK widens for any part of the Font it sets.)*
  - It widens as it widens for a Number Format.
  - It widens under every Chrome, in OK's one undo step, and never a column the user sized.
  - Bold is h7's. Italic, Underline and a colour are R6's.
  - Strikethrough set there, and the Normal font box, are readings.
- *(2026-10-12, decided with the user: each Sheet Toolbar toggle widens as the key it names.)*
  - Underline widens as Ctrl+U, and Strikethrough as Ctrl+5. Bold and Italic widen nothing, as
    Ctrl+B and Ctrl+I do not.
  - R6 has since observed the Home tab's Bold, Italic and Underline buttons act so.
  - Excel's Home tab has no Strikethrough button. That ExSheet's widens as Ctrl+5 follows from the
    decision, and no run observes it.
- *(2026-10-12, decided with the user: `SetCellFormatAsync` widens as the formatting keys do, not as
  Format Cells' OK does.)*
  - It was decided from R6's `Range.Font` through COM. The day's first decision, from h7 before R6
    was read, had `SetCellFormatAsync` widen as Format Cells' OK does. This replaces that part of it;
    the two rules above stand.
  - So a Number Format, underline or strikethrough set through it widens, and bold, italic or a
    Font colour does not.

**What ExSheet builds** (`SheetWidening`, ticket 100's path):
- **The formatting keys widen for a Number Format, underline or strikethrough**
  (`WidensAsAKeyDoes`). So do `SetCellFormatAsync` and `SetCellFormatFromFocusAsync`, the command the
  toolbar's toggles set through (ADR-0100). *(2026-10-14: `SetCellFormatFromFocusAsync` widens for a Font
  colour too, and `SetCellFormatAsync` still does not: "What the readings of 2026-10-14 settled about
  widening" below.)*
- **Format Cells' OK widens for a Number Format or any part of the Font**
  (`WidensAsFormatCellsOkDoes`), under every Chrome. Only OK widens by this rule.
- **The toolbar's Font Colour widens nothing**, its face or a colour from its list, since both set
  through `SetCellFormatAsync`. That Excel's Font Color button widens nothing is a reading.
  *(Replaced 2026-10-14, decided with the user: the Sheet Toolbar's Font Colour widens a column as Excel's
  Home tab Font Colour button does — by its face and from its list — while `SetCellFormatAsync` keeps
  widening as COM's `Font.Color` does, which does not widen. The reading was wrong: the readings of
  2026-10-14 saw the button widen. See "What the readings of 2026-10-14 settled about widening".)*
  *(Replaced 2026-10-14, decided with the user: the Sheet Toolbar's Font Colour widens a column as Excel's
  Home tab Font Colour button does — by its face and from its list — while `SetCellFormatAsync` keeps
  widening as COM's `Font.Color` does, which does not widen. The reading was wrong: the readings of
  2026-10-14 saw the button widen. See "What the readings of 2026-10-14 settled about widening".)*
- **A Fill, Borders and an alignment widen nothing**, set any way.
  - Observed for the Home tab's Fill Colour button over `####` (the fourteenth run's case 7), and the
    Fill tab and the Alignment tab's vertical alignment over `####` (R6).
  - The Border tab did not widen over a General number shown rounded, `1234568` (case 9).
  - Borders over `####`, from the tab or the Border keys (Ctrl+Shift+& and Ctrl+Shift+_), and the
    horizontal alignment, the only one ExSheet sets, are readings.
- **Each widening is ticket 58's.** The width is recorded as an entry widened it (SH-26), in the
  action's one undo step, and a column the user sized is never widened.

**Readings that stay**, each for the next Windows run that asks Excel about Cell Format:
- Taking underline off with Ctrl+U, or strikethrough with Ctrl+5, widens as setting it does.
- Ctrl+4 widens as Ctrl+U, being the same key in ExSheet's table.
- The Border keys, Ctrl+Shift+& and Ctrl+Shift+_, widen nothing, and neither does the Border tab
  over `####`.
- Ctrl+I then Ctrl+U on one Selection widen as Ctrl+U alone. The run pressed each key in a
  workbook of its own.
- Strikethrough from the Font tab, and its Normal font box, widen as its other Font parts do.
- A horizontal alignment from Format Cells widens nothing.
- The Home tab's Font Color button widens nothing, as ExSheet's Font Colour does not. *(Read 2026-10-14,
  run 18a, widening case 5: it widens, by its face and from its list. See below.)*
- `Range.Font` through COM acts as the keys for italic, strikethrough and a colour too. *(Read 2026-10-14,
  run 18a, widening cases 2 and 6: it does — italic and a colour widen nothing, and strikethrough widens.)*
- Over several ranges, whole columns or whole rows, each command widens every column it holds
  numbers in, as over one range.

**Where ExSheet differs, as this ADR has it.**
- **An italic number is widened only to the width the upright number takes.** Over 123456789.12 in
  `0.00`, Excel's Font tab widened column A to 12.45 for Italic alone, where a single underline or a
  colour alone gave 11.73 (R6), and Bold 11.73 (h7).
- ExSheet widens to what the grid's own estimate charges for the text (ADR-0016), and this ADR judges
  italic by the regular widths: its slant leans past a glyph's advance by less than the cell's padding
  ("Bold, and what fits"). So the number shows whole, and the column is not widened further.
- This is a difference that follows this ADR, not a change. It is a known limitation of `0.1.0`
  (ADR-0202's note of this date).

## What the readings of 2026-10-14 settled about widening *(2026-10-14)*

The readings were made on Windows (`verification/2026-10-14-windows-readings-18a/report.md`, its
`widening.md` part; `records/widen.jsonl`). Each case was a new Excel, A1 holding 123456789.12 in `0.00`
at the standard width (8.09), showing `########`.

**What they observed.**
- **The Home tab's Font Colour widened column A to 11.73**, pressed on its face (red), and with Blue
  chosen from its list in a workbook of its own (case 5).
- **`Font.Color = 255` set through COM did not widen it** (cases 2 and 6). Excel's button and Excel's
  method part here, where for bold, italic and underline they agree (R6, cases (3) and (5); case 6).

**Decided with the user.**
- *(2026-10-14, decided with the user: the Sheet Toolbar's Font Colour widens a column as Excel's Home
  tab Font Colour button does — by its face and from its list — while `SetCellFormatAsync` keeps widening
  as COM's `Font.Color` does, which does not widen.)*

**What ExSheet builds** *(as built)*:
- **`SetCellFormatFromFocusAsync`, the command the Sheet Toolbar's toggles and colours set through,
  widens as Excel's Home tab buttons do** (`WidensAsAHomeTabButtonDoes`): as the formatting keys do, and
  for a Font colour too. ADR-0100 has an item act through public commands only, so the button's rule is a
  command's. The toggles widen as before, each as the key it names, as Excel's Bold, Italic and Underline
  buttons did (R6, case (3)).
- **The toolbar's Font Colour sets through it**, by its face and from its list, and widens a column the
  user has not sized, in the press's one undo step, recorded as a width an entry widened (SH-26). A column
  the user sized never widens.
- **The Fill Colour sets through it too, and widens nothing**, as Excel's Fill Color button did not (the
  fourteenth run's case 7).
- **`SetCellFormatAsync` is unchanged**: a Font colour set through it widens nothing, as `Font.Color` set
  through COM did not. One change, a Font colour, so widens through `SetCellFormatFromFocusAsync` and not
  through `SetCellFormatAsync`, as bold widens through Format Cells' OK and not through
  `SetCellFormatAsync`.

## What Ubuntu 26.04's ICU changed under de-CH *(2026-12-07, decided with the user)*

CI's layers 1 and 2 went red on 2026-11-23, with `main` as it had stood since 2026-11-14. `ubuntu-latest` had
become Ubuntu 26.04, whose ICU is 78 where Ubuntu 24.04's is 74. CLDR 48, which ICU 78 carries, changed de-CH's
group symbol from the right single quotation mark U+2019 to the apostrophe U+0027
([its release note](https://cldr.unicode.org/downloads/cldr-48): "`de_CH`: the group symbol was changed to `'`").
ExSheet.Engine read the separator from .NET's culture, so 63 strings the built-in formats paint under de-CH changed,
and `GlyphCorpusTests` failed, as it is made to when a format paints what was never measured (ADR-0016).

**Decided.** ExSheet.Engine writes and reads de-CH's groups with U+2019 on every machine
(`NumberFormat.GroupSeparatorOf`), as it takes Windows' month names and Windows' yen sign, so that a Sheet's text
does not differ by the machine it ran on.

- **Why U+2019 and not the apostrophe.**
  - It is what Windows' regional settings hold for de-CH, which Excel reads, as far as that was read: .NET on
    Windows gave character 8217 in 2018
    ([a reading of that year](https://blog.codeinside.eu/2018/05/28/cultureinfo-getculture-vs-new-cultureinfo/)).
    **Excel under de-CH has not been asked**, for this note or before it: `ExcelOracle`'s locales are en-GB, de-DE
    and ja-JP. A Windows run that asks it, or a Windows whose own data follows CLDR 48, reopens this note.
  - It is what every version up to 0.3.0 showed wherever the machine's ICU was 77 or earlier, Ubuntu 24.04 and the
    flake's (ICU 76) included, and what the glyph corpus was measured with. So nothing changes on a machine where
    nothing had changed, and the corpus stands.
- **Reading follows showing** (ADR-0023). Under de-CH, `1’234.5` typed into a cell is a number and `1'234.5` is
  text, and `NUMBERVALUE` reads its text the same way when no group separator is given.
- **Only a culture named de-CH, and only the apostrophe.** The engine cannot tell the apostrophe ICU 78 gives from
  one a Consumer set on a de-CH culture of their own, so that Consumer's Sheet shows U+2019 too. This is said on
  the Docs Site and in the Change Note. Another culture's apostrophe is kept as it is.
- **Considered and not taken.**
  - **`runs-on: ubuntu-24.04`.** CI would be green again, and a Consumer's server on Ubuntu 26.04 would still
    show another text than one on 24.04.
  - **ICU 78's apostrophe on every machine.** It changes what 0.3.0 shows on every machine but the newest, needs
    the corpus measured again, and is not what Windows held when read.

**Measured the same day, and left as it is.** .NET 10.0.203 was run on ICU 74.2, 76.1 and 78.3, and every specific
culture's number conventions compared.

- **Of the 582 specific cultures ICU 74 and ICU 78 both hold, 40 differ in a number convention.** Of the 24 the
  glyph corpus formats, two do:
  - de-CH's group separator, corrected above;
  - **hu-HU's currency decimal digits: 2 under ICU 74 and 76, 0 under ICU 78.** It decides hu-HU's built-in
    currency (`NumberFormat.BuiltInCurrency`) and the places Format Cells offers for Currency
    (`NumberFormatCodes.DefaultPlaces`). The corpus holds both spellings, so no test saw it. **Not corrected here**:
    what Excel shows under hu-HU has not been read. Open, for the user to decide.
- **The other Swiss cultures changed with de-CH**: de-LI, en-CH, it-CH, gsw-CH, gsw-FR, gsw-LI, lmo-IT and wae-CH
  from U+2019 to U+0027, fr-CH from U+202F to U+0027, and rm-CH to U+202F with a comma for its decimal separator.
  None is among the cultures the corpus measures, and Windows' data for them was not read: they stay the machine's.
- **Nothing a Script Core shows changed.** `@ex-grid/sheet-engine` holds no data for de-CH and refuses it by name,
  and `@ex-grid/pivot-engine`'s culture table holds U+2019. ExGrid.Data's CSV reading and ExPivot.Engine read .NET's
  culture as the machine holds it, as before.
- **In a Blazor WebAssembly app the data is the app's own, and the Docs Site's holds none for de-CH.** ExSheet.Engine
  run there under de-CH showed `1.234.567,50`, de's conventions under de-CH's name, which is neither text above.
  That is .NET's, from the globalization data the app was built with, and no correction here reaches it. The Docs
  Site says so beside the engine; whether the engine should refuse a culture whose data the runtime does not hold
  is open, for the user to decide.

*(Replaced on 2026-12-07, later the same day, by [ADR-0510](./0510-a-held-cultures-conventions-are-read-from-the-familys-culture-table-not-from-the-machine.md), decided with the user. The
single correction above became the rule for every convention of 78 cultures: ExSheet.Engine, with the rest of
the C# side, reads a Held Culture's conventions from the family's Culture Table, which was written on ICU 76 and
holds U+2019 for de-CH. `NumberFormat.GroupSeparatorOf` is removed, since the table answers what it answered.
hu-HU's currency, left open above, has the table's two decimal digits on every machine, and it-CH and fr-CH,
which are Held Cultures, keep ICU 76's separators too. What Excel shows under de-CH and hu-HU is still not
read, and the comparison with Windows' own data is owed there. What was said above of a Blazor WebAssembly app
no longer holds for a Held Culture: the conventions come from the table, so ExSheet.Engine under de-CH shows
`1’234’567.50` on the Docs Site too.)*

## Consequences

- **Notes on other ADRs**, each saying what changed:
  - ADR-0046: the first version now holds fonts, fills and borders.
  - ADR-0047: `[Red]` is painted.
  - ADR-0050: items 14 to 16.
  - ADR-0010 and ADR-0040: a seam whose frame is the Chrome's.
  - ADR-0019: `ExSheet.MudBlazor`.
  - ADR-0048: the Sheet Document records the new parts.
  - ADR-0027 and ADR-0030: the Paper and Ink tokens are not the Wrapper's to darken, and bold
    widths join the metrics a Wrapper supplies.
- **The Sheet Document gains Font, Fill and Border, at a new version.** Version 7 is already taken
  on `claude/exsheet-pointing-scope`, so the number is fixed when the branches merge. *(2026-10-01:
  it is version 8. Pointing Scope reached `claude/exsheet-start-8cx3v1` first, with version 7 for a
  Linked Table's key (ADR-0049).)*
- **The code's names follow the glossary.** `AxisStyle` becomes `AxisFormat`, `SetStyle` becomes
  `SetCellFormat`, and `Sheet.SetFormat` becomes `SetNumberFormat`. `ExSheet.Engine` is not
  published (ADR-0046), so the renaming breaks nobody.
- **New criteria**: SH-38 to SH-47 and DC-57 to DC-60 in the Definition of Done; SH-53 to SH-55 after Part C (numbered SH-48 to SH-50 until the merge with ADR-0100's, which took those first), and DC-59 and FN-12e amended.
- **Tickets** 44 to 58 and 81 to 103, in `docs/specs/exsheet/issues/`:
  - ticket 55 was added by the eleventh run;
  - 56 by ticket 51's Server fix;
  - 57 and 58 by the twelfth run;
  - 81 and 82 by ticket 47, 83 by ticket 82, 84 and 85 by ticket 81, 86 to 90 by ticket 48, 91 by ticket 83, 92 by ticket 88, 93 by PR #42's CI, 94 by the user (ADR-0006's note of 2026-10-01), 95 and 96 by ticket 94, 97 by ticket 96, and 98 by ticket 97, for the PR after #42;
  - 99 to 103 by the fourteenth Windows run;
  - 140 to 147 by what was decided after Part C.

  59 to 75 are `claude/exsheet-start-8cx3v1`'s, and 76 to 80 are Pointing Scope's line
  (`docs/agents/numbering.md`).
