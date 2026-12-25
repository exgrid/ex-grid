Product: ExChart
Kind: Behaviour
Docs: exchart/panels#appearance-keys
ADR: 0811

A `LineStyleKey` that is `solid`, `dashed`, `dotted` or `dashDotted`, and a `MarkerKey` that is `circle`, `square`, `diamond` or `triangle`, now draws that look wherever it stands. It took the next free one before, so a chart whose only line style key was `dashed` drew a solid line. A chart that uses one of these words as a plain name for a group of lines will see the look the word names; any other key is unchanged.
