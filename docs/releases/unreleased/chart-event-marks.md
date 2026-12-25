Product: ExChart
Kind: Added
Docs: exchart/series#what-happened--and-when
ADR: 0815

A chart says what happened, and when, with `EventMarks` (`eventMarks` in TypeScript) on its definition: a position, a short name, and a text that says more. The names stand in a strip above the plots, each with a dot and a line down through every panel, and one about a series has a ring around that series' point. The tooltip says an event's text, the table and the CSV hold every event of the range in a column `Events`, and the Notes say the names that found no room and the events outside the range drawn.
