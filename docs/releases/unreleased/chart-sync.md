Product: ExChart
Kind: Added
Docs: exchart/tooltip#charts-read-together
ADR: 0932

Charts of one page can be read and narrowed together: make a `ChartSync` and hand the same one to each, as `Sync` (`sync`). What is read on one, by the pointer, an arrow key or a finger, shows on the others at the same date, number or name, and a range narrowed on one narrows them all.
