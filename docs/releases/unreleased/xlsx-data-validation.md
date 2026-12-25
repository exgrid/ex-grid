Product: Data
Kind: Behaviour
Docs: exsheet/xlsx
ADR: 0773

The `.xlsx` file layer reads and writes a worksheet's data validation: a sheet's reader answers `DataValidations` once its cells are read, and its writer takes `AddDataValidation`. A program that found data validation in `OtherElements` reads it there instead: the `dataValidations` element is no longer listed.
