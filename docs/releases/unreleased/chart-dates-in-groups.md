Product: ExChart
Kind: Added
Docs: exchart/series#dates-in-groups
ADR: 0946

A Dates axis can say each month over its year and each day over its month, the year and the month once under them: `Grouped` on the axis (`grouped: true` in TypeScript and in a Chart Spec). The step follows the range shown, so a chart zoomed from years to days goes from `Jan` over `2026` to `19` over `Oct 2026`. Each bar of a year and a half then has its month under it, where four were named before.
