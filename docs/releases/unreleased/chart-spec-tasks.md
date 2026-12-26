Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0962

In a Chart Spec, a series of the kind `"task"` reads each row of its table as a task, by its columns `task`, `from` and `to`, with what it waits for in a column `after` or in a table named by `links`. The answer to the model gives the first and the last day, the longest task, how many have no end yet, and each link that does not hold.
