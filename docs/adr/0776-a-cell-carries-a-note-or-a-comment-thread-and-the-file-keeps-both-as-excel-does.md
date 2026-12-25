# A cell carries a note or a comment thread, and the file keeps both as Excel does

*Decided on 2026-12-24 in the thread that has Akira's choice of conditional formatting, then data validation, then notes and
comments. The frame, every kind Excel has, is the answer Akira gave for conditional formatting ("all six kinds"), read
here as both of Excel's: the note of one voice, and the comment with replies that is resolved. What follows is this ADR's own,
where Microsoft's documents do not say.*

## Context

Excel has two things that stand on a cell and say something about it. A **note** is a text with an author's name, the comment of Excel
before 2019. A **comment** begins a thread: other people reply, and the thread is resolved when it is done. A cell has one of the two at
most. Until now ExSheet dropped both on opening a file and said so (ADR-0330 section 4), so a workbook sent round for review came
back without the review.

ExGrid shows a sentence about a cell (`cellMessage`, ADR-0034) and, with
[ADR-0775](./0775-a-consumer-declares-a-mark-in-a-cells-corner-and-the-grid-draws-it.md), a mark in its corner.

## Decision

### 1. An Annotation is document data, one a cell at most

A Sheet holds **Annotations** (`CONTEXT.md`), each on one cell. An Annotation is a **Note** or a **Comment Thread**:

- a Note is its author's name and its text;
- a Comment Thread is its **Comments**, one or more, the first the one the others answer, and whether it is resolved. A Comment is its
  author, the moment it was posted, and its text. An author is a name and, where a file or the Consumer has one, the account behind
  it: a user id and the provider that gave it.

A moment is in UTC, written `2026-12-24T10:30:00Z`, with a fraction of a second where there is one; the Sheet shows it in the reader's own zone. A text is plain, up to the 32,767
characters a cell's text may hold, and may have lines. A Comment may carry an `id`, the file's or the Consumer's own, for a Consumer that keeps comments
elsewhere as well: the engine copies it with the Comment and reads nothing from it.

It is document data: recorded in the Sheet Document (the version reserved in `docs/agents/numbering.md`), copied with its Sheet, and
carried by `.xlsx` both ways. No Value and no Formula reads it.

### 2. An Annotation goes where its cell's content goes

An Annotation says something about what is in its cell. Left behind when that moves, it would say it about something else.

- **Rows and columns inserted and deleted** move it, and a cell deleted takes its own with it. Undo gives both back. An insertion that would push
  one off the Sheet is refused, as one that would push an Entry off is, and so is a Sheet Size (ADR-0460) or a document that leaves one past its edge.
- **A sort** (ADR-0732) moves it with its row, as it moves the row's Entries.
- **A paste inside ExSheet** gives the cells written the Annotations of the cells they come from, in place of any they had, a repeat
  included. A cell pasted from one with none keeps its own: a paste never takes away what somebody said without having something to put there.
- **A fill** copies none, and takes none away: the cells it writes are new, and nobody has said anything about them.
- **Delete, an entry, Replace and a paste from another program** leave it where it is.
- **A Protected Sheet** refuses every change to an Annotation, as Excel's does unless its objects are left editable, and shows them all. A paste into cells
  left unlocked is a change to those cells and carries them.

Setting one, changing it and taking the ones of a range or the Sheet away are Sheet Edits, one undo step each: posting a reply is undone
by Ctrl+Z, where Excel cannot. A Workbook opened by one person has nobody else's screen the reply was already on.

A Board that writes its sheet anew keeps an Annotation only where its cell still stands by the same labels, and is refused otherwise
([ADR-0804](0804-an-ai-changes-a-sheet-in-place-and-what-the-user-typed-stays.md)'s part of 2026-12-25).

### 3. What the Sheet shows

A cell with an Annotation wears a Cell Mark (ADR-0775), red for a Note and purple for a Comment Thread, as Excel's are, and grey for one
resolved. Its words name which, in the Sheet's language, so a screen reader tells it with the Value.

The text is shown as the grid shows a message for a cell (ADR-0034): once the pointer or the Focus has rested on it, below the cell. A Note
shows its text, a thread each Comment's author, moment and text in turn. One long enough to cover the Sheet is cut after 12 lines or
600 characters, and ends saying how to read the rest. Excel shows it for the pointer alone; a reader with a keyboard or a finger has no pointer to rest, so
here the Focus shows it as well. Where the cell has a Data Validation with something to say (ADR-0773), that comes first and the
Annotation's text after it.

### 4. How one is written

- **Shift+F2** opens the Note of the Focus's cell, or a new one. **Ctrl+Shift+F2** opens its Comment Thread, ready for a reply, or a new
  one. On a cell with the other kind both open what is there, since a cell has one at most.
- **The Context Menu** offers, for the Focus's cell, New Comment and New Note, or Reply to Comment and Delete Comment, or Edit Note and Delete Note.
- **The Sheet Toolbar** gains `comments` (C#'s `CommentsItem`), placed by a Consumer as `dataValidation` is and not in the default row. Its
  list is New Comment, New Note, Delete, Previous and Next. Delete takes away every Annotation of the Selection. Previous and Next move the Focus
  to the Annotation before or after it in the Sheet, by row and then by column, and go round.

**A Note's panel** is a text field with OK and Cancel. **A thread's** lists its Comments, the reply field beneath, with Post, Resolve Thread
and Delete Thread; a Comment of the reader's own can be edited. A resolved thread shows Reopen in the reply's place and takes no reply until it is
reopened, as Excel's does. Ctrl+Enter is OK and Post, Escape is Cancel. Both are drawn by the Script Core in the grid's popover under every Chrome,
as the rule dialogs are. Each stands
beside its cell, or under or over it where neither side has the width, as on a phone, so that the cell stays in view while it is written about,
and across the grid where nothing around the cell has the room (ADR-0050 item 16's note of 2026-12-24). On a Protected Sheet the two keys open what is there to be read, with Close alone.
The field a Comment is changed in is scrolled whole into view, as a rule of the Rules Manager is (ADR-0770 section 5's note of 2026-12-25).

**What a panel does is taken against the cell as the panel shows it**, its Annotation and its Entry. A Consumer may put another person's reply on the
cell while one is typed, so an edit under a panel does not close it, as it closes the dialogs. Post then changes nothing and says so, the thread
shown as it is now and the reply still typed, and posts when pressed again. A Note's OK is refused until it is opened again, since its text would be
written over the other's unseen.

### 5. Who is writing is the Consumer's to say

ExSheet knows no user. The Consumer gives `commentAuthor` (C#'s `CommentAuthor`), a name and, where it has one, an account; what is posted carries
it. Without one the name is "Author", as Excel's is for a file with its names taken out. A Comment is the reader's own when its author is
the same name and account. That is a courtesy and not a lock: whoever can change the document can change any of it, and a Consumer
that must know who wrote what keeps that on its server.

The moment comes from the browser's clock, the only one there is where the Comment is posted. A new Note begins with the author's name and a
colon on a line of its own, as Excel's does, where the Consumer gave a name.

### 6. `.xlsx`

The file layer reads and writes the parts Excel has for them: the worksheet's comments part and the drawing that gives each Note its box; for
threads the worksheet's threaded comments part and the workbook's list of persons. Where a cell has a thread, the comments part holds the
stand-in Excel writes for versions that know no threads: the author `tc=` and the thread's id, and Excel's sentence followed by the texts. Reading leaves
a stand-in out where its thread was read.

A Note's box is written 144 pixels wide and tall enough for its text, hidden until the pointer rests, in Excel's own colours. A Comment without an
id that is a GUID, or with one the file holds already, as a copied Sheet's Comments have, is given one made from its place in the file, so that the
same document is always the same file. An author without an account is written as Excel writes one that is not signed in: the name as the user id, and the
provider `None`, and read back as a name alone. A Comment nobody signed is written as by "Author", since the file has no place for one without a name. The
stand-in beside a long thread ends where a cell's 32,767 characters do: it is Excel's repetition of the texts, which the thread's own part holds whole.

Of two on one cell, which Excel never writes, a thread is kept before a Note, and then the first.

**None of it refuses a file**, for ADR-0770 section 6's reason: it changes no Value. What is not carried is said in the Open Report as `notesAndComments`,
its `detail` naming what:

- `look`: a Note whose text has a colour, an underline, a slant or a line through it, or is bold past the author's name; it opens as plain text. A Note's font and size are not said, as a Cell
  Format's are not (ADR-0071), nor is the size of its box;
- `shown`: a Note kept open over the Sheet, which opens as the others do, shown when rested on;
- `mention`: a Comment that names somebody by an `@`; the name stays in its text, and who it was is not carried;
- `author`: a Comment by somebody the file does not name, who opens as "Author";
- `unread`: one that is on no cell or is a second on its cell, answers a Comment that is not there, has no moment there is, is longer than a cell's text
  may be, or whose part cannot be read; it is left out. Where the threads' part cannot be read, the stand-ins open as the Notes they are to an older Excel.

## Questions to Excel (ADR-0208)

- Whether a sort moves a thread as it moves a Note.
- Whether pasting a cell with no Annotation over one that has one takes it away.
- Whether a fill copies a Note.
- Whether Excel keeps the ids it finds in a file, and what it does with two threads that share one.
- How tall Excel draws the box of a Note whose anchor is another size than its text.

## Rejected

- **Notes alone**, leaving the threads in the Open Report: a review done in today's Excel is threads, and its stand-ins would open as Notes that say
  "Your version of Excel allows you to read this threaded comment".
- **Two lists, one of Notes and one of threads**: a cell with both would then be possible to write and impossible to save.
- **An id the engine makes for every Comment**: the same edit would make another document each time, and a pasted thread needs a new one.
- **Notes kept open over the Sheet, and a pane that lists every comment**: Later, when asked for. Previous and Next go through them.
- **Converting Notes to Comments**: Later. A Note's author is a name and not an account, and Excel's own conversion makes up the rest.
- **Locking a Comment to its author in the engine**: it would refuse a Consumer's own code, and stop nobody who holds the document.

## Consequences

- The Sheet Document moves to its next version; `.xlsx` gains Notes and Comments both ways, and ADR-0330 section 4's "Not carried" loses them.
- `sheetCommandIds`, the toolbar's commands and the Sheet's words gain names a Consumer with its own words table fills in.
