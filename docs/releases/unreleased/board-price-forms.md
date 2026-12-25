Product: ExBoard
Kind: Added
Docs: exchart/spec#other-forms-of-a-price
ADR: 0943

An AI can ask `draw_board` for prices as Heikin-Ashi candles, Renko bricks or a Point and Figure chart by name, `"form": { "kind": "renko" }`, and works none of them out; the tool's answer says how each was made and which box was chosen.
