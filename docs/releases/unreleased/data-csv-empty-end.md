Product: Data
Kind: Behaviour
Docs: data#csv-files-as-other-tools-write-them
ADR: 1001

A CSV that ends with empty lines is read, where its records have more than one field; it was refused at the first of them. A CSV that begins with UTF-16's byte-order mark is read; it was refused by name. An application that relied on either refusal checks the file itself.
