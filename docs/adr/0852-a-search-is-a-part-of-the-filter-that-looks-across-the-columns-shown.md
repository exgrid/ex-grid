# A Search is a part of the Filter that looks across the columns shown

*Decided on 2026-12-24, in the project thread "Strengthen ExGrid's editors and search", as the first half of item 28 of
the gap analysis. It amends ADR-0002 (what a Filter holds) and ADR-0207 (its JSON), and adds a tab stop beside ADR-0020's.*

## Context

A user narrows the rows by opening a column's menu, which asks them to know the column first. A user who knows a word of the
row, a trader's name or half an order number, has no way in but Find, and Find hides nothing: among 100,000 rows it answers one match
at a time. Every grid ExGrid is compared with has a field that searches every column.

## Decision

### 1. The Search is in the Filter

`GridFilter.search` is `{ text, columns }` (`GridSearch` in .NET). It is the source's, as the rest of the Filter is: the grid
neither holds the rows nor filters them (ADR-0001). One place, so a query carries one condition, "is anything filtered" has one
answer, and a View State saves it with no member of its own.

A Search beside the Filter was rejected: every source, every query and every saved view would have had two things to combine, and
one that forgot the second would show rows the user had excluded. A field kept by the grid and laid over the rows it holds was
rejected because it holds a Window.

### 2. What it means

The text is split into words at white space, the ideographic space included. A row stays if **every word is contained in the
displayed text of some named column**, by the comparison Find uses (ADR-0055), whatever the case. The words may be in different columns.
It is combined with the columns' conditions by AND.

The displayed text, because that is what the user sees and types: a Notional shown as `26,500` is found by `26,5` and not by `26500`. Matching
the raw value as well was rejected, since a row would then stay for a text that is nowhere on the screen.

`GridSource.From` is the reference for this as for the rest (ADR-0001). A server behind a fetching source reads the same `text` and `columns`
and decides how near it comes.

### 3. The columns are named

The Search says which columns it looks in, because a server cannot know which the user sees. The grid names those shown and `queryable`. When the
columns shown change, a Search that covered exactly the old ones is asked again over the new ones: a row that stays for a word in a hidden
column cannot be explained by anything on screen. A Search over any other list was a Consumer's, and is left as it is. A named column the
source does not know is passed over, as Find passes over it. The order of the names changes no answer and makes no new question.

A Search of no word, or of no column, is refused by the engine and never written by the grid, which takes the Search away instead.

### 4. The box

`showSearchBox` stands a band above the header, as high as the header row and off the declared height, under the Formula Bar where both
stand. It is off unless given. `search(text)` on the handle does the same for a Consumer's own field.

The box holds only what has been typed and not yet asked. Everything else it shows is the Filter's, so a view brought back, or a Search made in
code, shows its words there. It asks when typing has rested for 250 ms, and at once on Enter, on ↓ and as it is left, so what the rows answer
is always the last thing typed. While something typed waits the grid is not settled (ADR-0220). An IME's text waits until it is confirmed.

Its field is **a tab stop of its own, before the grid**. ADR-0020's one stop is about what is inside the grid, where the arrows go; no arrow leads
to this band, and a field the keyboard cannot reach would be a fault (WCAG 2.1.1). ↓ and Escape go from it to the grid.

The core draws the field in every Chrome, in the Chrome's own tokens. A slot for a Wrapper's own field can be added without changing any of this.

### 5. The JSON is version 2 only where there is a Search

A reader of version 1 refuses a member it does not know, and must: rows narrowed by a condition it dropped would be shown as the whole. So a
document with a Search says `"version": 2`, which an older reader refuses by name, and one without is written as version 1, byte for byte as
before. Both versions are read. A version-1 document that carries a `search` is refused.

## Rejected

- **A count of rows beside the field.** With row groups or a tree the total counts headings too, and the number would be plausible and wrong.
- **Marking the words found in the cells.** The mark is Find's, and says where the next step goes. It can be added later as a mark of its own.
- **Quotes, minus and OR in the text.** A user who types a quotation mark expects to find one. Conditions are the Filter's own (item 30).

## Consequences

`FL-17` to `FL-22` in `docs/definition-of-done.md`. A Consumer whose source answers queries by hand sees a new member in the Filter: one that never shows
the box never receives it.

Measured in Node on the development container: `GridSource.From` over 100,000 rows and five columns, two of them formatted by
`Intl.NumberFormat`, answers a Search in 220 to 310 ms. That is why the box asks as typing rests and not on every key.
