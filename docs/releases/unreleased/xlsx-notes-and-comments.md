Product: Data
Kind: Added
Docs: exsheet/xlsx
ADR: 0776

The `.xlsx` file layer reads and writes a worksheet's notes and its threads of comments: `ReadComments` on the reader answers them with who wrote each and when, and a sheet's writer takes `AddNote` and `AddCommentThread`.
