# A Sheet's tab colour and whether it is hidden are document data

*Decided on 2026-12-22, in the project thread "Finish ExSheet's remaining Later rows", the fifth of the rows
the user chose to build (ADR-0331's three Later items). Asked on a decision card how far to go (the exchange
is in Japanese), the user chose **tab colours and hiding and showing Sheets, as Excel, recorded in the Sheet
Document and carried by `.xlsx`, grouped Sheets staying Later**, the recommended option, over all three as
Excel, tab colours alone, or stopping at the fourth row. What follows inside that frame (no undo step, the
Sheet shown after a hiding, the refusals) is this thread's, said in the pull request for the user to see.*

## Context

ADR-0331 section 4 built the Sheet Tabs (switching, adding, renaming, deleting, moving, copying) and left
three things Later, each by an ADR: tab colours; hiding and showing Sheets, because "references, selection
and Find across a hidden Sheet need rules of their own, as hidden rows do"; and grouped Sheets, "which edit
Sheets the user cannot see".

ADR-0731 has since made hidden rows and columns document data: no undo step, the grid shown the rest, the
Name Box refusing a hidden cell. The `.xlsx` reader already reads a sheet's `state` and says
`hiddenSheet` in the Open Report, opening the Sheet shown; it says `sheetProperties` for a `<tabColor>`.
ExSheet has Excel's colour palette, the theme's colours and the standard ten, in its Font Colour and Fill
items and in Format Cells.

## Decision

### 1. Both are a state of the Sheet, recorded in its Sheet Document

A Sheet has a **tab colour**, none or an `#RRGGBB`, and is **hidden** or not. Both are recorded in its Sheet
Document (the next free version of `docs/agents/numbering.md`) and carried by `.xlsx` both ways: the colour
as `<sheetPr><tabColor rgb>`, a theme colour read through the file's theme as a cell's is; hidden as the
workbook's `<sheet state="hidden">`. A sheet the file marks `veryHidden`, which Excel's own Unhide does not
offer, opens hidden and is written `hidden`, and the Open Report says so. Neither changes a cell; a
Formula reads a hidden Sheet as any other, and a 3D Reference spans it, as Excel's do.

### 2. Neither is an undo step

Setting a tab colour and hiding or showing a Sheet make no step and leave the stack as it was, as ADR-0731
decided for rows. A step made on a Sheet that is hidden afterwards is still undone on it: the undo shows
nothing of it, and the Sheet stays hidden.

### 3. Where the user does it

- The tab's menu gains **Tab Color**, Excel's palette with **No Color**, and **Hide**; and **Unhide…**,
  offered where a Sheet is hidden, which lists the hidden Sheets and shows the one chosen.
- **Hide is refused**, and the notice says why, where it would leave no Sheet shown: a Workbook shows at
  least one, as Excel's must.
- Hiding the Sheet shown shows the next Sheet shown after it, or the one before where it was the last, as
  Excel does.
- **Code**: the handle's `setTabColour(colour, sheet?)`, `hideSheet(sheet)` and `unhideSheet(sheet)`, and the
  Blazor component's `…Async`; the engine's `Workbook.setTabColour`, `hideSheet` and `showSheet`.
  *(As built, 2026-12-22: the handle's names follow its `hideRows` and `unhideRows`, since its `show` already means the
  Sheet the grid shows; and Hide names its Sheet, since the only Sheet of a Workbook, the one a call naming none
  would reach, can never be hidden.)*
- Tab Color's palette and Unhide…'s list open where the Sheet's other lists open, the Toolbar's, in the grid's popover:
  the keys, the dismissal and the Chromes' faces are theirs.

### 4. What a hidden Sheet is not

- Its tab is not drawn, and Ctrl+PageUp and Ctrl+PageDown pass over it.
- It is not shown: the Name Box and Go To naming a cell on it are refused, and the notice says why, as
  ADR-0731 refuses a hidden cell (Excel's Go To does nothing there).
- **Find within the Workbook passes over it.** A match there could not be shown.
- Pointing in a Formula cannot reach it; a Reference typed to it is a Reference.
- Moving and copying Sheets keep it in its place in the order; a copy of a hidden Sheet is shown.

### 5. How a tab wears its colour

An unselected tab is filled with its colour, its name in black or white, whichever reads against it, as
Excel's is. The selected tab keeps the tabs' own fill and wears the colour as a bar along its foot, so the
selected tab still reads as selected. The colour is document data painted as recorded (ADR-0071); the bar's
and the tab's geometry stay the stylesheet's tokens.

### 6. Grouped Sheets stay Later

Grouped Sheets write into Sheets the user cannot see, which a reader of a money figure would not catch (the
spine's first rule). They stay Later, by an ADR of their own.

## Questions to Excel (ADR-0208)

- Whether Find within the Workbook passes over a hidden Sheet.
- Which Sheet Excel shows after the Sheet shown is hidden, where it was the last.
- Whether Excel's undo puts back a Sheet's hiding, a Sheet's showing, and a tab colour.

## Rejected

- **An undo step for each.** It would differ from ADR-0731's hidden rows, and Excel's own answer is a
  question above.
- **Hidden in the Workbook's document rather than the Sheet's.** A Sheet's own state travels with the Sheet
  when it is moved or copied, and ExSheet's Blazor component is handed a Sheet's document.
- **Keeping `veryHidden` as a state of its own.** It exists for macros, which ExSheet does not run; reported
  and opened as hidden, it can be shown again.

## Consequences

- The Sheet Document gains its next version; the `.xlsx` mapping reads and writes `tabColor` and `state`,
  and the Open Report no longer says `hiddenSheet` for a hidden Sheet, only for a `veryHidden` one.
- The tab's menu gains three commands, and the tabs paint a colour.
- ADR-0331's Later list keeps grouped Sheets alone.
