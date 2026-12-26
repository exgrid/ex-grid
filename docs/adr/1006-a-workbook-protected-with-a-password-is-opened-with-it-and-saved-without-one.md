# A workbook protected with a password is opened with it, and saved without one

*Decided on 2026-12-26, in the project thread that builds items 6, 7 and 3 of the data formats the user chose to have built
("all ten", 2026-12-26). Item 7 is "password-protected `.xlsx` opened". What is chosen inside that is this ADR's, and is open
to them. It replaces
[ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md) section 4's refusal of an encrypted
file.*

## Context

A workbook with a password to open is not a zip. Excel encrypts the whole `.xlsx` and puts it into an OLE compound file,
beside a stream that says how (MS-OFFCRYPTO). ADR-0330 told such a file apart and refused it: the user took the password off
in Excel first, which leaves an unprotected copy of a file somebody meant to protect. Bank statements and payroll files come
this way, and SpreadJS, Syncfusion and Aspose open them.

## Decision

### 1. The application passes the password, and is told when to ask

- **`XlsxReadOptions.Password` (`password`)** goes with the file. A file that is not protected ignores it. Neither package
  shows a dialog, keeps the password or writes it into a message.
- **Three refusals, because each asks something else of the page.** `encrypted`: a password opens this file and none was
  given, so ask. `wrongPassword`: ask again. `unsupportedEncryption`: no password helps, so do not ask. The reader learns
  how the file is encrypted before it says `encrypted`, so a page never asks for a password that cannot work.
- **A wrong password is told apart from a broken file.** The format keeps a verifier for this. A damaged file is
  `malformed`, and says what is damaged.
- *(Rejected: a callback that asks for the password while the file is read. The Sheet holds its inputs while a file opens
  ([ADR-0240](./0240-input-to-one-product-instance-is-taken-in-one-order.md)), so they would wait behind a dialog left
  standing. Reading the file again costs its header only.)*
- **Excel's own default password is not tried.** Excel encrypts some files marked "read-only recommended" with a fixed
  password it knows, `VelvetSweatshop`, and opens them without asking. Such a file asks for a password here. The product
  does not hold a password that a user was never told of.

### 2. Two schemes are read, and every other is refused by name

- **Agile** (Excel 2010 and later): AES with 128, 192 or 256 bits in CBC, with SHA-1, SHA-256, SHA-384 or SHA-512.
- **Standard** (Excel 2007, and what LibreOffice writes for "Excel 2007-365"): AES in ECB with SHA-1.
- **Refused**: RC4, a certificate in place of a password, rights management, CFB chaining, any other cipher or hash. An
  `.xls` with a password is refused as an `.xls`.

### 3. What a file from outside may ask of the reader

- **The file says how often the password is hashed.** Excel writes 100,000. A file may name up to the format's own limit,
  10,000,000, and is refused past it. The hashing runs in slices as a worksheet's reading does, so a page keeps painting
  and a cancellation is seen between two slices.
- **The integrity value is checked before anything is decrypted** (Agile's HMAC over the whole encrypted workbook). A file
  altered since it was saved is refused as damaged. A file that writes none is read, as Excel reads it. Standard encryption
  has none, so an altered file is caught there only by the zip and the parts inside.
- **The encrypted workbook is held to `MaxUncompressedBytes`** before it is read, and what it holds is read under the same
  limits as an unprotected file.
- **The decrypted workbook is held whole in memory** while it is read. An unprotected file is not. The integrity value
  covers the whole file, so it cannot be read in part before it is checked.

### 4. The packages decrypt with code of their own only where the platform has none

- **TypeScript carries its own AES and SHA.** `crypto.subtle` is missing from a page not served over HTTPS, has no ECB, and
  refuses a CBC block without PKCS#7's padding, which these files do not have.
- **.NET uses the platform's**, except AES in a browser, where .NET's throws `PlatformNotSupportedException`. The package
  has a managed AES for that place alone.
- **It decrypts, and never encrypts.** Nothing here protects a secret of the application's: the key comes from a password
  the user has just typed, for a file they hold. The side channels a cipher must not have when it guards a key against
  someone on the same machine are therefore not claimed to be closed.
- **Held against the platforms' own**: tests compare every hash and key length with `node:crypto`'s and .NET's over random
  input, and both packages run the same cases of protected files.
- *(Rejected: a library. ADR-0330 keeps the file layer free of dependencies, and what is needed is two well-known functions
  of a few dozen lines each.)*

### 5. Saving writes no password

- **A Workbook opened from a protected file is saved as a plain `.xlsx`.** The Docs Site says so beside the password. The
  reader has no mark that the file was protected: the application passed the password, so it knows.
- Writing an encrypted file is not part of item 7. It needs random salts, a choice of scheme and encryption code, and is a
  decision of its own.

## Evidence

- An `.xlsx` that Excel protected (Agile, SHA-512, AES-256, 100,000 times) opened with its password in both packages, and
  so did a file LibreOffice protected (Standard, AES-128), whose password holds `ï` and `虎`. A wrong password and none
  gave their refusals.
- Checking a password of an Excel file, 100,000 hashes of SHA-512, measured on a four-core cloud machine on 2026-12-26: about 0.5 s in
  Node and 0.3 to 0.9 s to open in Chrome under React, and about 5 s on Blazor WebAssembly in a debug build, where the runtime interprets the hash. The Sheet
  shows that a file is opening and Escape cancels it.

## Consequences

- `XlsxRefusal.Encrypted` now means "no password was given". It meant every encrypted file. A page that showed the message
  still shows the right thing. The Change Note says so.
- A server that opens files for many users should note that one file may cost it 10,000,000 hashes. It passes a
  cancellation token with a time limit, and the Security page says so.
