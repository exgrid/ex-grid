Product: ExSheet
Kind: Behaviour
Docs: exsheet/workbook#defined-names
ADR: 0832

A Sheet Document is written as version 19, which records the names, the Sheet Tables, and the
cells and Number Formats of a file ExSheet could not read. An earlier ExSheet refuses it by name; documents of
every earlier version still open.
