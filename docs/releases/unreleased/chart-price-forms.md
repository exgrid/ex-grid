Product: ExChart
Kind: Added
Docs: exchart/candles#heikin-ashi--renko-and-point-and-figure
ADR: 0943

`PriceForm` (`priceFormOf` in TypeScript) draws a price as Heikin-Ashi candles, as Renko bricks or as a Point and Figure chart. Each comes back as a Price Range with a note that says how it was made, and which box was chosen where you named none. Bricks and columns stand on whole multiples of their box, counted in your decimals, on a packed axis. A series already in boxes by your own rule is handed in with `InBoxes`. In a Chart Spec a series asks with `"form": { "kind": "renko", "box": 500 }`.
