Product: ExBoard
Kind: Behaviour
Docs: exboard#the-draw-board-tool
ADR: 0722

A Board sent again over one the user has changed keeps the user's changes only where the new Board sets nothing anew: where it sets a grid's sort, filter, column order, width or pin, a pivot's layout or a chart's axis differently from the Board drawn, its own wins and the user's change there is dropped and named, where before the user's change was laid over it. `draw_board`'s answer, handed the user's Diff and the Board drawn (`BoardSpec.Answer(call, tables, culture, diff, drawn)`, `answerBoardSpec(call, tables, { diff, drawn })`), says what of the user's changes it kept and dropped, and a call's `"reset"` drops them on the views it names. `BoardDiff.Since`, `BoardDiff.Without` and `BoundBoard.Bind(…, diff, drawn)` (TypeScript: `since`, `without`, `BindBoardOptions.drawn`) are new.
