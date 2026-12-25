Product: Data
Kind: Behaviour
Docs: exsheet/xlsx
ADR: 0770

The `.xlsx` file layer reads and writes a worksheet's conditional formatting: a sheet's reader answers `ConditionalFormats` once its cells are read, and its writer takes `AddConditionalFormat`. A program that found conditional formatting in `OtherElements` reads it there instead: the element is no longer listed. The Values and the formats of the cells are read as before.
