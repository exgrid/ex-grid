Product: ExBoard
Kind: Added
Docs: exboard#the-draw-board-tool
ADR: 0302

`draw_board` takes a price range's candle period as `mergeTo`, so an AI asked for hourly candles writes one key and works out no highs or lows. Minutes merge into hours and days where they do not fit.
