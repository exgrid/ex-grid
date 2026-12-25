Product: ExGrid
Kind: Added
Docs: exgrid/editing
ADR: 0774

`validate` can answer that the edit is given up: `{ kind: 'discard' }`, `EditVerdict.Discard` in Blazor, ends the edit as Escape does and writes nothing. It is for a Consumer that asks its user about an entry and hears Cancel.
