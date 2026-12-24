Product: ExSheet
Kind: Added
Docs: exsheet/formatting#data-bars-and-icon-sets
ADR: 0772

A Sheet's Conditional Formats can draw Excel's data bars and icon sets: a bar behind each number, with its axis, negative colours and ends, and one of Excel's twenty icon sets beside it, with steps, a reversed order and icons of your choice. The Conditional Formatting menu offers Excel's twelve bars and twenty sets, the rule dialog every part of both, and code sets a `DataBarCondition` or an `IconSetCondition` (`DataBar` and `IconSet` under React). The number may be hidden behind either, and a screen reader is told the icon in words. Opening and saving an `.xlsx` carries both.
