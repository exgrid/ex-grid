# A Board's grid tones a number column by its sign

*Decided 2026-12-22, inside the work the user asked for in [ADR-0720](0720-an-ai-hands-a-board-its-data-by-value-or-by-name.md): an AI that shows
data in the family answers a request such as "show the losses in red" by writing the Board, with no code. A grid
built in code already says this with a tone rule
([ADR-0006](0006-grid-owns-a-generic-cell-state-vocabulary.md)), a delegate an AI cannot write in JSON; a Board's grid
([ADR-0342](0342-a-grid-builds-its-columns-at-run-time-from-a-sources-shape.md)) had no way to say it.*

## Decisions

- **A grid's column takes `"tone"`, `"sign"` or `"negative"`.** `sign` tones a value below zero Negative and one
  above zero Positive; `negative` tones a value below zero alone. Zero, a NaN and a Blank are toned none. These are the
  two rules a P&L screen asks for, gains and losses as a pair or losses alone, and the only ones ADR-0006's vocabulary
  has members for; a threshold waits, as ADR-0006's third member does, for someone to ask. (Asked for 2026-12-24: it is a
  look of the grid's `highlight`, [ADR-0896](0896-a-boards-grid-and-sheet-highlight-by-value-in-named-looks.md), and no tone.)
- **A tone names a meaning, never a colour** (ADR-0006, [ADR-0027](0027-appearance-travels-in-css-geometry-travels-in-csharp.md)). `"tone": "red"` is refused, saying the two words it
  takes. The colours are the theme's, the tone tokens `--ex-tone-negative-color` and `--ex-tone-positive-color`:
  each Wrapper maps them onto its palette, and a host on the Built-in Chrome sets them.
- **Only a number column takes one**, a decimal, an integer or a double; a tone on another is refused by its path
  (`views[0].grid.columns[1].tone`), since only a number has a sign (spine rule 1).
- **The answer says which columns are toned**: `showing Day, P&L and Fees; P&L toned by its sign and Fees toned below
  zero.` A host whose theme sets no tone colour shows a toned cell as any other, so the AI reads that the tone was
  taken and the host's page decides how it looks, rather than the Board claiming a colour it may not show.
- **Both sides read it alike**: `GridViewSpec.Read` and `ShapedGrid` in ExGrid, `readGridViewSpec` and the shaped
  grid in `@ex-grid/board`, `ShapedColumn.Tone` and `ShapedColumn.tone`, held by the shared `boardSpec` and
  `boardCall` cases. The Board Blazor writes again for the Script Core to draw keeps it.

## Consequences

- `draw_board`'s schema grows by one member of a grid's column; a Change Note (ADR-0190).
- The user cannot change a tone on the Board: it is the composer's, as a format is, and a Board Diff carries none.
