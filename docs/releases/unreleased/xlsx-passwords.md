Product: ExSheet
Kind: Behaviour
Docs: exsheet/xlsx#workbooks-with-a-password
ADR: 1006

A workbook protected with a password opens with it, where every such file was refused: `password` of the read's options
(`XlsxReadOptions.Password`). The refusal `encrypted` now means that no password was given; `wrongPassword` and
`unsupportedEncryption` are new, and a `switch` over the refusals gains both. A save writes no password.
