Product: ExGrid
Kind: Added
Docs: exgrid/appearance#repeated-values-shown-once
ADR: 0878

A column may show a value that goes on down the rows once: `repeatedValues: 'once'` (`RepeatedValues.Once` in C#). The rows are painted as one, with the value in the first of them in sight and no line between them. Only the look is joined: every row still holds its value, and is selected, copied, edited, sorted and filtered by itself.
