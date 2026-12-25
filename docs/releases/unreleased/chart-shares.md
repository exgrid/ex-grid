Product: ExChart
Kind: Added
Docs: exchart/series#shares-of-a-stack
ADR: 0901

A stack read in shares of its whole, as 100% stacked bars and areas. Set `Share` (`share`) on every series of a `Stack`: the axis runs from 0% to 100%, the tooltip gives each value with its share and the total, `PointLabels` writes the shares and `StackLabels` the total's value. A share is of the whole stack, so hiding a series changes no other share. Where a series has no value, where values of both signs stand in the stack, or where its total is zero, the stack is not drawn, and a note counts the positions and says why.
