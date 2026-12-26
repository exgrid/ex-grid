Product: ExBoard
Kind: Added
Docs: exboard#the-draw-board-tool
ADR: 0893

An AI fills in a column of a Board, row by row. A column to fill in may carry a question, `{"name": "team", "type": "text", "choices": ["Billing", "Delivery"], "ask": "Which team should handle this complaint?", "reads": ["comment"]}`, and the function your application hands the Board as `Ai` (`ai`) answers it with a model of your own: ExBoard gives it a batch of rows as a finished prompt and the JSON Schema of its answer, calls no model and holds no key. Nothing is asked until the user presses the button under the grid, or up to `UpTo` rows (`upTo`). Each answer is checked as typed text is, marked with a star, kept in the Board Diff until its question or its row changes, and gives way to what the user types; an output with `"entered": true` names the values no person wrote in `FromAi` (`fromAi`). `BoardSpec.Answer` and `answerBoardSpec` refuse such a column unless told `Asks` (`asks`).
