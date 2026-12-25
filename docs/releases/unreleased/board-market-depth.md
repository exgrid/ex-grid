Product: ExBoard
Kind: Added
Docs: exchart/spec#values-that-hold--and-an-order-book
ADR: 0944

An AI can ask `draw_board` for the depth of an order book from its raw orders, `"depth": { "of": "bids" }`, and adds none of them up; the tool's answer says the best prices and the spread. A level that holds its value until the next row, such as a policy rate, says so with `"held": "following"`.
