Product: Data
Kind: Added
Docs: exsheet/xlsx
ADR: 0733

The `.xlsx` file layer reads and writes a worksheet's AutoFilter. A worksheet's reader gives it as `autoFilter`
(`AutoFilter` in .NET): the range, each column's value list (`<filters>`) or custom conditions (`<customFilters>`),
and the names of what it could not read, such as a Top 10, a colour or a dynamic filter. A writer's `autoFilter`
(`AutoFilter` in .NET) writes one, with the hidden name Excel keeps beside it.
