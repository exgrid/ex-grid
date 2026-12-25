Product: ExChart
Kind: Added
Docs: exchart/tooltip#values-that-move
ADR: 0963

A chart can show what changed by moving: with `Motion="new ChartMotion()"` (`motion: {}` in TypeScript) its bars, lines, slices and needles go from the values they had to the new ones in 400 ms, or the `Duration` you say, while the axes, the labels and everything read are the new chart's from the first frame. `Opening = true` uncovers the first drawing along its axis, each mark at its value. Without it a chart is drawn at once, as before, and so it always is for a reader who asked their system for less motion.
