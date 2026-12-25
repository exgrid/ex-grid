Product: ExGrid
Kind: Fixed
Docs: exgrid/editing
ADR: 0034

An error's message is legible on a dark page whose Theme sets no error colour: the red was the light page's, 3 to 1 on the message's dark ground, and is now lighter there. A Theme that sets `--ex-state-error-color`, as every Wrapper does, is unaffected.
