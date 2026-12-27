Product: ExChart
Kind: Fixed
Docs: exchart/tooltip#periods
ADR: 0939

A chart opened at a period, `range={{ period: '1 week' }}` (`Range`), began at another day once its page had rendered again, where its data have no point on the period's first day. It begins where it was opened now, until the data end elsewhere.
