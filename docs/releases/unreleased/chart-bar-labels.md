Product: ExChart
Kind: Added
Docs: exchart/series#values-and-totals-on-the-bars
ADR: 0817

Bars write their values. An Amount and a Change take `PointLabels` (`pointLabels`) as a line does, and so does a chart whose positions run down: the value stands past the bar's end, never over a longer bar beside it, or inside its own bar on a tag, and in a stack in the middle of its part. `StackLabels` on the definition (`stackLabels`) writes what each stack comes to past its end, the exact sum of the parts shown. What finds no place is counted in the Notes.
