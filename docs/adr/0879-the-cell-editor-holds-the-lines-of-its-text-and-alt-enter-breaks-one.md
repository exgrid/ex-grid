# The Cell Editor holds the lines of its text, and Alt+Enter breaks one

*Decided on 2026-12-24 while [ADR-0872](./0872-text-wraps-in-its-column-and-its-row-is-as-tall-as-the-lines-counted-from-the-fonts-widths.md)
was built, under the user's word of that day to design and build rows of their own height with care.*

This amends [ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md), whose Cell Editor was one line, and
[ADR-0051](./0051-formula-entry-completion-point-mode-and-the-formula-bar.md), whose Formula Bar is the same text's second surface.

## Context

A value may hold line breaks: a note pasted or loaded with them. The Cell Editor was an `input`, and a browser drops the line breaks of a value the moment it is
given to an `input`. So F2 and Enter on such a cell, with nothing typed, wrote `Broker reported a different price:ours 99.82theirs 99.84` over three lines. Nobody was told.
It was so before ADR-0872; a cell that shows its lines makes it plain.

## Decision

### 1. A text of lines is edited in a `textarea`, and every other in an `input`

A cell is edited **on lines** where its column wraps, or where the text it opens on has a line break. A number among text, which a Wrapped Column shows on one line (ADR-0872), is edited on one.
So is an entry the column reads itself, a choice, a day or a number ([ADR-0850](./0850-a-column-declares-the-editor-its-cells-are-written-with.md)), unless the text it opens on has a line break already.
What an edit is, it stays until it closes: an editor that changed its field in the middle of an edit would drop a composition and the caret.
*(2026-12-24, [ADR-0873](./0873-a-sheets-rows-have-their-own-height-and-a-cells-text-is-placed-in-it.md): with one exception, the edit of one line in which Alt+Enter breaks a line, section 2's note. It is asked for by a key of its own, never in a composition, and the caret is put back.)*

Line breaks are written as `\n` in the committed text, whatever the text had: a `textarea` holds no other.

Rejected: **a `textarea` for every cell.** ExSheet's coloured References are laid under an `input`'s one line (ADR-0057), and a `textarea` wraps where an `input` scrolls, which would change how a long value
is edited in every grid that does not wrap.

### 2. Alt+Enter breaks the line, and Enter commits

As in Excel, in an editor of lines and in the Formula Bar over one, in every mode. Enter, Tab and the arrows keep their meanings (ADR-0010). The break is a step of the edit's history (ADR-0380).

**In a cell that is not edited on lines Alt+Enter does nothing**, as before. Excel turns Wrap Text on for the cell. In a grid, wrapping is the column's declaration and the Consumer's to make, and a break
that shows as a space is one its author cannot see. A paste of several lines into a cell of one line is typed with a space for each break, as a browser pastes into an `input`; the Formula Bar's `textarea`, which would take the breaks, is held to the same.

*(2026-12-24, [ADR-0873](./0873-a-sheets-rows-have-their-own-height-and-a-cells-text-is-placed-in-it.md): a Consumer that wraps the cell when it hears the edit declares `breaksLines`, as ExSheet does. Alt+Enter then breaks the line in every cell: the edit becomes one of lines there and then, its `input` replaced by a
`textarea` that holds the same text, caret and history, and it stays one. A grid that declares nothing does as this section says.)*

**In the editing dialog** (ADR-0700 section 9) Enter breaks the line, since a software keyboard has no Alt; OK commits, as it does there anyway.

### 3. The editor is as tall as its text, by the core's count

Its lines stand where the cell's do, at the same pitch, in the same width. The browser breaks them there, and may put a word more on a line than the core's count does, never one fewer (ADR-0872). Its height is the cell's, or as many lines as ADR-0872's arithmetic counts in what is typed, whichever is more. Nothing is measured.
It grows down over the rows below; past the Viewport's bottom edge it grows up; and past the Viewport's height it scrolls inside, without a scrollbar, whose strip would narrow the lines. The rows do not move while it is typed in: the row takes its height when the value comes back.

Over a Pinned Row it keeps its cell's height and scrolls, because the band clips what leaves it (ADR-0600).

### 4. The Formula Bar stays one line high

It shows as much of the text as fits its line, broken at a word, as Excel's does until it is dragged taller, and scrolls to the caret. The built-in field is a `textarea` while the text has lines or its cell is edited on them, and an `input` otherwise; it is never swapped while it holds the keyboard.
**The Wrappers draw a `textarea` for every text**: a field swapped as the Focus moves would arrive a round trip late on a circuit, under a press already made in it.

### 5. A Chrome is told, and one that does not listen loses nothing by itself

The Cell Editor's view gains `lines` (C#: `GridCellEditorView.Lines`): draw a `textarea` when it is set (ADR-0390, ADR-0410). The box around the field carries the pitch, the padding and the height, so a field that fills it needs no arithmetic of its own.

A Chrome written before this draws an `input` for everything. It shows a text of lines in one, a space for each break, as a cell that does not wrap does; while the user types nothing, the commit writes the text as it was, breaks and all. Once they type, what the field shows is what is written.
That is the spine's first rule: what is written is what was seen.

*(2026-12-24, [ADR-0873](./0873-a-sheets-rows-have-their-own-height-and-a-cells-text-is-placed-in-it.md): what was typed is now put in its place among the text's lines, and the breaks before and after it are kept. The field shows each break as a space, so a break beside what was typed is still one the user saw as a space, and losing every other break of a note for one corrected
letter was the loss section 5 set out to avoid. Only the breaks inside what was replaced go. And `lines` may turn true in the middle of an edit, where Alt+Enter breaks a line; a Chrome that draws again from its view then draws a `textarea`.)*

## Consequences

- `ex-editor-lines` is internal ([ADR-0029](./0029-the-presentation-surface-is-a-short-list-of-classes-and-tokens.md)), and shares `--ex-line-pitch` and `--ex-lines-top` with a wrapped cell.
- The browser's own Up and Down move the caret between lines in Caret. Held behind a pending commit (ADR-0380) they are said to be lost, as in any `textarea` of a Chrome's: where a layout wraps a line is not read. Home and End held so go to the ends of the line the text itself breaks.
- **References in an editor of lines are coloured** as in any other *(2026-12-24, by ADR-0873; first written as "not coloured", since none of ExSheet's cells was edited on lines yet)*.
- The Definition of Done gains ED-91 to ED-94.
