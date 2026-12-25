Product: ExChart
Kind: Added
Docs: exchart/series#one-value-far-from-the-others
ADR: 0945

A vertical axis can leave a stretch out, so that one value far from the others leaves those readable: `AxisBreaks` (`axisBreaks` in TypeScript and in a Chart Spec). With no ends of its own the chart leaves out the widest stretch nothing it shows stands in. A torn band cuts through all that passes, the axis writes both ends, and a note says that heights across the break do not compare. A break with a value inside is not drawn, and the note says which value it is.
