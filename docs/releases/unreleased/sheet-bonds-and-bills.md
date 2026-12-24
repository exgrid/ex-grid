Product: ExSheet
Kind: Added
Docs: exsheet/functions#functions-at-work
ADR: 0844

26 functions on securities: a bond's `PRICE`, `YIELD` and `DURATION`, its coupon dates from `COUPNUM` to `COUPPCD`, bonds with an odd first or last period, interest accrued, Treasury bills and securities sold at a discount. Each gives the exact value of Microsoft's formula. A bond under `basis` 2 or 3 is mostly refused for now, because the documentation counts its days in two ways.
