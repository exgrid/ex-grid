Product: ExBoard
Kind: Added
Docs: exchart/spec#indicators
ADR: 0940

An AI can ask `draw_board` for a price with its moving averages, Bollinger Bands, RSI, MACD and other indicators by name, `"indicators": [{ "kind": "rsi" }]`, and computes none of them; the tool's answer repeats how each was computed.
