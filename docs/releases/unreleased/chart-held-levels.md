Product: ExChart
Kind: Added
Docs: exchart/series#levels-that-hold-until-they-change
ADR: 0944

A Level can say that each of its values holds until the next point, or since the one before, with `Held` (`held` in TypeScript and in a Chart Spec). It is drawn as stairs, and between two points the tooltip, a stack's total, an Event Mark and a click read the value that held there. Held Levels of one stack add up though they change on different days.
