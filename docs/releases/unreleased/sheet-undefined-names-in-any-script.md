Product: ExSheet
Kind: Behaviour
Docs: exsheet/workbook#a-workbook-in-one-exsheet
ADR: 0831

A name of another script that nothing defines, `=税率`, is `#NAME?`, as `=TaxRate` is and as in Excel, where it was
refused on entry. Text typed or pasted with a leading sign, such as `-été`, is therefore read as the Formula it spells, as
`-item` already was; type an apostrophe before it to keep it as text.
