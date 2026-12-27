Product: ExChart
Kind: Fixed
Docs: exchart/tooltip#periods
ADR: 0939

A chart opened at a period, `range={{ period: '1 week' }}` (`Range`), begins at the first point in it from the start, as a press of the period's button shows it: where its data have no point on the period's first day, it began on that empty day and moved once its page had rendered again. Over tasks, a period no longer leaves out the days on which no task begins or ends.
