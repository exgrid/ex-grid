# A cell may have a font of its own: its size and typeface are measured as the grid's are, and its row grows to hold it

*Decided on 2026-12-24 in the project thread "Rows of their own height", under the user's word of that day: if rows of their own height can be supported at
all beside virtualisation, design them with care and build them, and build the gap analysis's item 11 with them. What Excel does is followed; where this ADR says a thing is its own, it is.*

This amends [ADR-0071](./0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md) (a Font gains its size and its typeface, which "What is left out" listed; *Normal font* resets them too),
[ADR-0630](./0630-the-browser-measures-each-font-once-per-document-so-a-grid-takes-any-size-and-family.md) (a grid may paint in more than one Font Key),
[ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md) (item 15: a cell's appearance may name a font), [ADR-0016](./0016-column-width-and-overflow.md) (which widths judge a cell),
[ADR-0872](./0872-text-wraps-in-its-column-and-its-row-is-as-tall-as-the-lines-counted-from-the-fonts-widths.md) and
[ADR-0873](./0873-a-sheets-rows-have-their-own-height-and-a-cells-text-is-placed-in-it.md) (what a row grows for),
[ADR-0048](./0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md) (the Sheet Document's version 21),
[ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md) (fonts cross both ways) and
[ADR-0100](./0100-the-sheet-toolbar-ships-as-an-opt-in-part-of-exsheet.md) (four Toolbar Items a Consumer places).

## Context

ADR-0071 left a Font's size and typeface out for two reasons: "one digit width decides what fits", and a larger text would be cut in rows of one height. ADR-0630 took away the first: the browser measures a font once per document, so a second
font is a second measurement and not a second table recorded offline. ADR-0870 to ADR-0873 took away the second.

A report made in Excel has a title at 16 or 18 points, headings at 12 or 14 and notes at 9 in nearly every case. ExSheet opened all of it at one size and listed the loss.

## Decision

### 1. A Font has a typeface and a size

A Cell Format's **Font** gains its **name** (a typeface, `Arial`) and its **size** in points. Each is optional: a Font that names neither is in the Workbook's **Normal Font**. They are parts of the Font as bold is: set by themselves by a
`CellFormatChange` (`fontName`, `fontSize`), recorded with the Font at the three levels, undone, copied, filled and pasted with it (ADR-0071).

- **A size** is from 1 to 409 points, Excel's range, and any number in it. Where a user types one it goes to the nearest half point, which is what Excel's box takes.
- **A name** is 1 to 31 characters, Excel's longest, with no control character. It is kept whether or not this computer has the typeface, as Excel keeps it: the text is painted in the browser's font for it, or in the Sheet's own font where there is none.
- **Grow and shrink** (`fontSizeBy`) step each cell from its own size along Excel's list: 8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72; below 8 to the next whole number, and above 72 to the next multiple of ten (72, 80, 90, and 80 back to 72), never past 1 or 409. One change takes at most 100 steps. Cells of different sizes keep their order, as they do under Excel's two buttons.

### 2. The Normal Font is the Workbook's, and is painted in the Sheet's font

A Workbook has a **Normal Font**, a name and a size: Calibri 11 unless its document or its file says otherwise. It is what an `.xlsx` calls the font of its Normal style.

**What is in the Normal Font is painted in the Sheet's font**: the page's typeface at the Density's size, or the `font` the Consumer gives, as every Sheet before this. A Sheet stays part of the application it stands in, and none drawn before this moves by a pixel.

**Every other size is painted in proportion**: `size ÷ the Normal Font's size × the Sheet's font size`. In a Sheet painted at 14px, 11 points is 14px and 22 points is 28px. A point is not 4/3 of a pixel here, as it is for a row's height (ADR-0873): text at 11 points
under Excel's zoom of 100% is 14.67px, and a cell set to 11 points by hand would then stand a little larger than the cell beside it that is in 11 points too. *(This ADR's own.)*

A cell set to the Normal Font's own name or size records none, so choosing 11 brings a cell back to exactly what its neighbours are. Names are one whatever their case, and a document or a file that names the Normal Font's own opens the same way.

The control that shows a name says **Normal (Calibri)** for a cell in the Normal Font, and not `Calibri`, because the page's typeface is what is on the screen.

### 3. Each font is measured as the grid's is, and its own widths judge its cells

`CellAppearance` gains `font`, a `GridFont` (ADR-0630): a size, a family, or both, each part the grid's own where it is not given. A cell given one is painted in it, and **everything decided by a width is decided by that font's widths**: whether a number is
`####` and how General shortens it, where a wrapped text breaks, how far a text runs over the cells beside it, what Size to fit and an Auto width take, and the lines of the Cell Editor.
Size to fit and an Auto width count a **bold** cell as bold by the same means: before this they counted it at the regular weight, and a column of bold figures could be sized to its content and show `####`.

- **One reading per font, weight and document**, in the ledger every grid of the document shares. A font a cell names is read for the weight asked for alone, regular (400 and 600) or bold (700), so a title that is always bold costs a third of a grid's own font.
  Nothing is read for a cell whose text needs no width: one that is empty, or a boolean.
- **It is read when the first cell that needs it is painted**, or when its row is fitted. This is ADR-0630 section 3's reading of a font, once per document; no cell is measured and no layout of the grid is read. A grid that scrolls onto a title in a font nobody has painted yet pays
  for it in that frame, once *(measured: Consequences)*.
- **A cell is painted under what its font is read under** (ADR-0630 section 2), as a grid given a font is: a page's letter spacing is off in it, since no width counts it. *(2026-12-25: under MudBlazor a cell with a font of its own kept the page's 0.15px a character, and the last figures of a number stood behind an ellipsis in the column widened for it.)*
- **A face that loads later** is heard for every font the grid has read, and its cells are judged and its rows fitted again. A face that failed is told through `onFontProblem`, with the Font Key it is of.
- **A column widened before the face arrived is widened once more when it has** *(2026-12-25)*. The first width is what the number took in the face painted meanwhile, which is all a browser can say of a face it does not have yet (ADR-0630 section 4), and in a wider face the
  number was `####` until its column was widened by hand. So the Sheet keeps an entry, a format or a Replace All that charged a number by such a face, and judges its cells once more when the face has loaded, by the rule that judged them first: a column only grows, and one the
  user has sized since stays. **The wider width is part of the same operation**: one undo takes back the entry and both widths, one undone while the face loaded is judged when it is done again, and an undo of a later operation, which puts back a width from before the face loaded, has those before it judged again.
  `onWorkbookChanged` hears the document, since its width is another. What an ExBoard fitted (ADR-0800) is fitted again, quietly, as it was first. Where rows or columns have been inserted, deleted or sorted since, the operation's cells no longer stand where it named them, so its columns stay and the number says `####`; so they do on a Sheet protected since.
  The Sheet hears each such face itself, only while one is owed (ADR-0018). A face that holds other signs than a space, which `document.fonts.check` does not ask after, is owed while it loads. **Safari calls a face failed while it paints a fallback for it, and `check` then says that all is loaded** *(measured in WebKit 26.4, 2026-12-25: at once under `font-display: swap`, after three seconds under `auto` and `block`)*,
  so in Safari a face called failed is owed too: one that never comes is heard until the Sheet goes, and widens nothing.
- **A Stale or Error cell keeps its font.** Its state takes its colour and emphasis (ADR-0006); its size and typeface are what its widths were judged by.

### 4. A row grows to hold its largest text

One line of text is given 1.4 times its size, the pitch ADR-0872 gives a line, and lines of it stand that far apart. A row of the grid's height holds a text whose line, with 4px clear, fits it. Where it does not, the row is as tall as that line and those 4px, or as the lines of a wrapped text in that font.

**In a Sheet, a font larger than fits grows its row as Excel's does**, from the moment it is set, whether or not the cell holds anything: the row is automatic (ADR-0873), so it goes back when the text does. A height set by hand stays, and the text is cut in it, one line at the bottom and a wrapped text at the line there is no room for.
A font recorded on a **whole row** grows that row. One recorded on a **whole column** grows the rows that hold something in it, and not the million that do not. *(Unlike Excel, which grows every row; a grid cannot scroll a million rows of a title's height (ADR-0870), and they would all be lowered until the text was cut.)*

In an ExGrid, rows grow where its cells are laid out one by one, as they do for a cell that wraps: a grid that declares `cellLayout` has its source fit its rows (ADR-0872, ADR-0873), and `GridRowFit` gains **`heightPxForFont(sizePx)`**, which a source asks where it knows its fonts and not
only its rows. In a grid without `cellLayout`, no row is asked for its height, and a text too tall for its row is cut in it as in a row lowered by hand.

**Text of a size that fits the row stands where every text does**: centred on the line the others are centred on. In a taller row each cell is placed by its own vertical alignment, as ADR-0873 says, its own line standing at the bottom, in the middle or at the top.

**The Cell Editor is in its cell's font**, colour and emphasis as before, and where the row is lower than one line of it, the editor is as tall as that line and stands over the row below, as an editor of lines does (ADR-0879). An editor in a band of Pinned Rows wears its cell's look too, which it did not before. The Formula Bar stays in the Sheet's font, as Excel's does.

### 5. How a user reaches it

- **Format Cells, Font**: a box for the name and a box for the size stand before Font style, each a text field with a list, as Excel's are: a name or a size not in the list is typed. Each shows the Focus cell's, and is empty where the Selection differs. A size that is not one is refused by name, beside it, and OK waits.
  *Normal font* sets the Normal Font's name and size too, and shows checked only while they are.
- **The Sheet Toolbar**: Font, Font Size, Increase Font Size and Decrease Font Size, with Excel's KeyTips (FF, FS, FG and FK). **They are items a Consumer places, not part of the default row**, for the width measured in ADR-0873 section 5. The first two are menus whose face shows the Focus cell's.
- **The names offered** are the Normal Font first, then the names the Workbook already uses, then a short list of those Excel's own files use, which under a Japanese culture begins with the Japanese ones. **`fontNames` replaces everything after the Normal Font**: a Consumer that gives it decides what is offered. A browser does not say which typefaces a computer has without asking the user, so the list does not promise them.
- **A box and its list are one choice.** The list is the browser's own list box in every Chrome, open beside its field: a component library's autocomplete would open a popup of its own over the grid's. A box emptied by hand sets nothing, and a size typed is set at the nearest half point.
- **Code**: `CellFormatChange` with `fontName`, `fontSize` and `fontSizeBy`.

**A number that no longer fits widens its column**, where Underline does (ADR-0071): from the toolbar and from Format Cells, a column of the standard width and none the user has sized. *(A reading: below.)*

### 6. The file

A cell's typeface and size are read and written. The file's first font is the Workbook's Normal Font: Excel writes its Normal style's there. It is written back as such, so a workbook in 游ゴシック or Arial 10 stays one: until this, every workbook ExSheet saved was in Calibri 11, and nothing said so. A file whose Normal style is in another of its fonts loses nothing by it: each cell format names its own font, and what differs from the first is recorded.

- **A size outside 1 to 409** opens at the nearest of the two, and **a name longer than 31 characters**, or one that is blank, opens in the Normal Font. The Open Report names both under `fontNamesAndSizes`, which before this named every cell not in the workbook's font. A first font no Font can have opens the same way, in Calibri or at 11 for the part it does not name.
- **A font's scheme, family number and character set are not carried.** The name is, which is what Excel paints in; what is lost is that changing the workbook's theme would change it.
- **Runs of text in different fonts inside one cell** stay out, named as before.

A column's width in the file is counted in digits of the Normal Font, on both sides alike, so it is the same number after a round trip (ADR-0330).

## Questions to Excel (ADR-0208)

Built as written above until the next Windows run answers:

- Whether a larger font set from the toolbar widens a standard column whose number no longer fits, and set in Format Cells (built: both do).
- What Increase Font Size does above 72 and below 8, and over cells of different sizes.
- Whether a font set on a whole column grows the rows that hold nothing in it. This ADR does not follow it there whatever the answer.
- Whether text of a size smaller than the Normal Font's stands lower in its row than text in the Normal Font (built: both are centred on one line).

## Rejected

- **A size in CSS pixels at 4/3 of a point.** Section 2.
- **Painting the Normal Font in its own typeface.** Every Sheet drawn before this would change its look, and a Sheet in an application would stop matching it. A Consumer that wants it gives the Sheet's `font` that family.
- **Reading one size of a typeface and scaling it.** ADR-0630 rejected scaled widths for the grid's own font: a face is not hinted the same at two sizes, and a figure judged by scaled widths is judged by nearly the right ones.
- **Refusing, as ADR-0630 section 5 does for a grid's font, a cell's font that does not fit its row.** A user drags a row lower than its title at will (ADR-0871), and a grid that throws while it is painted for that is worse than a title cut in a row its user made low.
- **The four Toolbar Items in the default row.** The row is as wide as a Sheet of 720px takes already (ADR-0873 section 5).
- **Offering only the typefaces this computer has.** The browser asks the user's permission for that list, and a name a file brings is kept whatever the list holds.

## Consequences

- A **Font Key** the grid paints in is no longer one per grid. A font costs what ADR-0630 measured the first time a document needs it: 35 to 75 ms for all three weights in headless Chromium on a 4-core container (2026-12-24), a third of it for a cell's one weight, and 150 ms for the first a page measures at all.
- **Blazor's `ExGrid`** offers a cell's font (`CellAppearance.Font`), but its cells are laid out by column (ADR-0350), so its rows do not grow for one, and a cell of a Wrapped Column that names one is refused by name: its lines would be counted in the wrong widths. ExSheet for Blazor draws through the Script Core and has all of this.
- `@ex-grid/core` gains `gridPaintedFont` (the font a grid with these options paints in) and `gridCellTextMeasure` (the widths of a cell of a given appearance), for a source or a Consumer that fits rows or columns itself; and `onGridCellFontLoaded` *(2026-12-25)*, which tells it when a face still to load moves those widths.
- The Sheet Document is version 21: a Font's `"name"` and `"size"`, and the Workbook's `"normalFont"` where it is not Calibri 11.
- The Definition of Done gains SH-223 to SH-226 and VZ-71 to VZ-73.
