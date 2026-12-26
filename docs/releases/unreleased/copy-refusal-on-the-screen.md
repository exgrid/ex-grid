Product: ExGrid
Kind: Behaviour
Docs: exgrid/clipboard#what-a-refusal-sounds-like
ADR: 0980

A refused copy says why on the screen too, under the header, until the user's next input; until now only a screen reader and `OnRefused` heard it. Where your page already shows the reason, answer the empty string for that id through `CommandLabel` (`commandLabel`), or drop your own line.
