Product: ExBoard
Kind: Added
Docs: exboard#charts-read-together
ADR: 0939

A Board's chart opens at the period its spec's `axis.shows` says and offers its `axis.periods` as buttons, and the `draw_board` tool describes both. A Board Diff keeps the user's choice as the period, `{"range": {"period": "1 month"}}`, and an empty range where they returned to the whole of a chart that opens narrowed. Charts read together that would open at different periods are refused.
