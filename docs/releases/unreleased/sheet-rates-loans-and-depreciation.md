Product: ExSheet
Kind: Added
Docs: exsheet/functions#functions-at-work
ADR: 0844

25 financial functions: `NPV`, `IRR`, `XIRR`, `RATE` and `MIRR`, the parts of a loan's payments from `IPMT` to `CUMPRINC`, and depreciation from `SLN` to `VDB`. Each answers the exact value, so `IRR`, `XIRR` and `RATE` can differ from Excel in the digits after its search stops. Cash flows that may have more than one rate are refused rather than given one of them.
