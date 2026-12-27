# Touch is the Script Core's, every Chrome carries it, and 0.6.0 ships it whole

*Decided with the user on 2026-12-18, in the project thread "Add touch support for 0.6.0": the user made
touch the headline of 0.6.0, chose on a decision card to deliver all three products at once rather than
ExGrid first (section 3), and on a second card to put the Mantine and MUI Wrappers in the matrix beside
Built-in and MudBlazor (section 2). Sections 1, 4 and 5 restate or settle what ADR-0045 left to the
implementation. Status: **decided**. The number comes from the 0700–0709 block in
[the numbering record](../agents/numbering.md).*

This amends [ADR-0045](./0045-exgrid-is-a-desktop-grid.md) and
[ADR-0260](./0260-touch-input-reports-browser-facts-and-keeps-command-meaning-in-csharp.md) to
[ADR-0263](./0263-pivot-touch-drag-resolves-only-registered-live-targets.md), which were written on
2026-10-19, before [ADR-0370](./0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)
moved every product's core to TypeScript, and before the React Wrappers of
[ADR-0390](./0390-react-takes-two-design-system-wrappers-mantine-first-and-mui-over-the-same-chrome-slots.md) existed.

## Context

On 2026-12-18 nothing of the touch design was built beyond RT-1 (a grid that follows its box). Driven
with Chrome's touch emulation on the React DemoHost's `/editable-rows` (Pixel 7, `Input.dispatchTouchEvent`):

- a tap selected its cell through the browser's compatibility `mousedown`, and put DOM focus on the
  Keyboard Field ([ADR-0080](./0080-a-keyboard-field-holds-the-keyboard-so-an-ime-can-start-on-a-selected-cell.md)),
  a real `<input>`: on a phone that opens the software keyboard, which RT-2 forbids;
- a double tap opened the inline Cell Editor through the compatibility `dblclick`, where ADR-0045 (Q11)
  asks for the editing dialog;
- a long press did nothing in emulation; a real Android Chrome raises `contextmenu` there, so what it does
  on a phone is the browser's choice and not the grid's;
- a swipe panned natively.

## Decision

### 1. Where the touch ADRs say C#, they mean the owning product's Script Core

ADR-0260 to ADR-0263 and ADR-0045's touch sections put the browser's facts in JavaScript and the
command's meaning in C#, because C# was the core. Since ADR-0370 the core is the Script Core, in the same
browser as the bridge. The split stays, as a boundary between two modules of the Script Core, not two
runtimes:

- **The gesture recogniser** takes the pointer's facts (type, identity, position, time, end or cancel)
  and says which candidate they make: a tap, a double tap, a long press, or a pan the browser took. It
  decides no command, reads no layout and knows no cell.
- **The product's view** decides what the candidate means, over the geometry it already holds (ADR-0012's
  arithmetic), through the same commands a mouse or a key reaches, in its Input Order
  ([ADR-0240](./0240-input-to-one-product-instance-is-taken-in-one-order.md)).

Every limit of those ADRs holds as written: no per-cell listener, no cell measured, nothing on the
document beyond what ADR-0350 section 6 allows, and ADR-0263's `elementFromPoint` only during an ExPivot
touch drag. The Blazor adapters carry no touch code; a Blazor host gets touch from the Script Core it
wraps. Their "why browser-side" reasons, a circuit's round trip among them, now say why none of this
could be in .NET, and on Blazor Server no touch gesture crosses the circuit until its command does.

### 2. The matrix is four Chromes

Wherever ADR-0045 and the Definition of Done's section 34 say "Built-in and MudBlazor" or "both Chromes",
read **Built-in, MudBlazor, Mantine and MUI**. The editing dialog, the Selection's actions, the column
operations' surfaces and ExPivot's Field List surface are drawn by each, through the Chrome slots they
already fill (ADR-0390, [ADR-0410](./0410-a-blazor-adapter-fills-a-slot-by-moving-its-razor-into-it-and-the-script-wires-the-controls.md)).
The hosting models are the React host and both Blazor hosts.

### 3. 0.6.0 ships touch whole

The user chose all three products in one release. 0.6.0 is the release that claims mobile support, and
it is cut only once RT-1 to RT-18 pass and the real-device record of RT-18 holds. Until then each
pull request says exactly what it delivers, and no page says the family supports phones (the ticket's
rule stands). The work lands in this order, each step on what the last left: ExGrid's base (tap, long
press, the menu's Copy and Paste); the Selection Handle and the editing dialog; column operations,
ExSheet's Fill and reference selection; ExPivot's Field List; the real-device record and the Docs Site.

*(2026-12-22, decided with the user: 0.6.0 shipped touch as a partial delivery, not as the release that claims
mobile support.)* Every product and Chrome was delivered and RT-1 to RT-17 hold, but the user's only devices
were two iPhones. On 2026-12-21 the user chose to release 0.6.0 with touch named as checked on a real iPhone
and not on an Android phone or an iPad, and on 2026-12-22, having found the whole check sheet too much to run by
hand on each phone, chose that the iPhone record be the paste and editing checks done on the devices, with the
rest of the sheet run in Chrome's emulation of an iPhone. RT-18's own pass/fail column allows it ("a partial
preview is identified as partial"). So 0.6.0 does not claim mobile support: its Release Notes' Known limitations
name the partial delivery, and [the sign-off's record](https://github.com/exgrid/ex-grid/blob/v0.7.0/verification/2026-12-21-linux-signoff/results.md)
says exactly what each device checked. The claim waits for a release whose record holds RT-18 on a real Android
phone, iPhone and iPad; until then this section's rule that no page says the family supports phones stands.

### 4. A tap does not raise the software keyboard

A Keyboard Field focused by a touch carries `inputmode="none"`, so the browser opens no software
keyboard for it, and a hardware keyboard on a tablet still types into it. An actual mouse press or a
touch that opens an edit (ADR-0261) takes the attribute off. Nothing else about the field changes: it
keeps DOM focus, its name (ADR-0620) and an IME's start from a hardware keyboard (ADR-0080).

### 5. The menu pastes, and the user's copy-and-paste is a path of its own

The user asked for the clipboard's path by touch to be treated as a first-class flow: copy in the grid,
paste in another app, and back. A phone has no Ctrl+C or Ctrl+V, so the Context Menu, opened by a long
press or its visible entry point, is the path:

- **Copy** is the command it already is: the asynchronous route a menu's copy takes
  ([ADR-0005](./0005-copy-refuses-rather-than-truncates.md)), with every refusal it has.
- **Paste** joins the core's commands (`gridCommandIds.paste`), on every grid that edits, in every menu,
  desktop too, as Excel's has it. It reads the clipboard with `navigator.clipboard.read()` in the tap that
  chose it, and pastes what it read under ADR-0014's shape rules, as Ctrl+V does. A clipboard the browser
  refuses to read (a permission denied, the iOS paste callout dismissed) is a paste refused as
  `unreadable`, said as every refusal is; nothing is pasted from a guess.

What iOS Safari and Android Chrome show the user before a read (a callout, a permission prompt) is the
browser's and is recorded on the real devices; it is not imitated.

### 6. Implementation parameters

ADR-0045 left the numbers to the implementation, to be documented and tested. They are:

| Parameter | Value | Why |
|---|---|---|
| Movement that ends a tap or a long-press candidate | 10 CSS px from the press | the order of the browser's own touch slop; a pan the browser takes cancels the pointer earlier anyway |
| Long press | 500 ms held without that movement | Android's long-press timeout; the timer is started by the press, in the browser, never by a round trip |
| Double tap | a second tap within 350 ms, within 24 CSS px of the first | close to the platforms' double-tap windows; `touch-action: manipulation` on the rows keeps pan and pinch and gives up the browser's double-tap zoom, which would otherwise take the gesture |

A cancelled candidate does nothing when its timer runs out (ADR-0045: "the timer alone must not make a
cancelled gesture act").

*(2026-12-27: nor does a candidate that ended before its time ran out and is heard of after it. A page that was busy calls
the timer first, and a tap or a swipe made meanwhile opened the menu. The timer now waits until the page has been free to
hear the finger, and what ends a contact is judged by the time the browser gives it: held for 500 ms by then it is a long
press, and before that it is none.
[ADR-0451](0451-layer-three-reds-are-fixed-by-their-cause-and-the-cause-is-guarded.md), the hunt of 2026-12-26 begun at 19:28 UTC.)*

*(2026-12-18, the Selection Handle.)* Three more:

| Parameter | Value | Why |
|---|---|---|
| The Selection Handle's box | 40 CSS px square, centred on its corner | near the platforms' smallest comfortable touch target (44 to 48), and small enough that it covers little of the cells around it |
| The Selection Handle's dot | 14 CSS px across | visible beside a 1 px outline at a phone's density; the box, not the dot, takes the finger |
| What the corner reaches | the cell the corner lies in after it is moved half a row height towards the range | a drag reaches the next cell when the corner is half a row into it, not at the first pixel, so a finger that trembles at a boundary does not flicker the Extent |

### 7. The Selection Handle *(2026-12-18)*

ADR-0045 (Q6, Q9, Q15, Q17) says what the handle means; these are the choices it left open.

- **The first presentation is `(any-pointer: fine) and (any-hover: hover)`**, read once as the grid is made
  (ADR-0260's one-time capability report). A browser that answers yes starts with the fill handle where
  Fill is declared; one that answers no, or cannot be asked, starts with the Selection Handle (Q24). After
  that, a `pointerdown` whose `pointerType` is `touch` chooses the Selection Handle and one whose type is
  `mouse` chooses the mouse's, while no drag is running. A pen chooses nothing.
- **It stands at the corner across from the Focus**, which is where the Extent is: a range one cell deep
  on an axis puts it on the bottom or the right. Whole columns hold it at the readable area's top and whole
  rows at the first column's left, inside the range, as the fill handle's are; a drag of it keeps whole
  columns whole columns and whole rows whole rows (RT-5). A range that covers every column is whole rows,
  as it is for the fill handle and the Selection's own `extendToRow`.
- **Its box takes the pointer** (`pointer-events: auto; touch-action: pinch-zoom`), the one rectangle of
  the selection layers that does, as a Reference Outline's grips do (ADR-0480). So a finger on it pans
  nothing and a second finger still pinches (ADR-0260). The Viewport takes the pointer's capture, so the
  moves are read in its offsets by the rows' arithmetic, whatever the layers repaint meanwhile.
- **The corner keeps its distance from the finger.** Wherever in the box the finger came down, the corner
  moves with it, so a finger that lands off-centre does not make the Extent jump.
- **A lift that never passed the slop is a tap where the box lies.** Its box lies over the cells around
  the corner, so a tap there that meant a cell outside the Selection selects that cell; inside the
  Selection the Selection stands. A double tap there opens no edit; the user taps beside the handle.
- **A cancelled drag keeps the last Selection it reached** (RT-12), and a Row Sequence Version that moved
  under the drag ends it with nothing more moved (principle 6).

### 8. A menu opened by touch stands in the visual viewport *(2026-12-18)*

On a phone the grid's box is often wider than the screen, and a Context Menu held inside that box (ADR-0040) opened
past the screen's edge, where a finger cannot reach it. ADR-0045 lets an adaptive command surface use space outside
the grid's box, and ADR-0262 places such a frame against the visual viewport. So a Context Menu opened by a long
press stands `position: fixed` at the finger, held inside the visual viewport less an 8 px margin: to the right of
the finger where the menu's least width fits there, else to its left, hanging by its own width; down on the side
with more room, hanging by its own height above, as ADR-0040 already hangs it. The grid hears the visual viewport
only while such a menu stands, and places it again when the browser reports it resized or scrolled (a software
keyboard, a pinch). A menu opened by the mouse or the keyboard keeps ADR-0040's place inside the grid's box.

The menu's element stays inside the grid's root, so its keyboard, focus and Input Order are the grid's as before.
A fixed element is placed against the layout viewport only where no ancestor of the grid makes a containing block
for it (a `transform`, `filter` or `contain` on a Consumer's panel); there it is placed against that ancestor. Where
these frames live was decided with the user in section 9.

### 9. An edit begun by touch opens in an editing dialog *(2026-12-18)*

ADR-0045 Q11 puts an edit begun by touch into an editing dialog that shows its field, commit and cancel from the
start. A double tap opens it (section 4); a mouse, a key and a typed character keep the inline Cell Editor.

- **The dialog is a frame across the top of the visual viewport**, `position: fixed`, inset by section 8's 8 px
  margin and as wide as the visual viewport less those margins, its height capped by what the visual viewport
  leaves. The grid hears the visual viewport only while the dialog is open (ADR-0262) and places it again on
  every report, so a software keyboard that rises, a rotation or a pinch moves the frame and never the edit:
  the field is the same element, its text and caret kept (Q11, "presentation is retained").
- **It is `role="dialog"`, named by its cell** with the Cell Editor's own label (ADR-0580, for example
  "Book, row 3"), and holds the field, the cell's message when the edit is refused (ADR-0011's message, said
  inside the dialog, not over a cell the dialog may cover), and two buttons, Cancel and OK, labelled through
  `gridLabelIds.editDialogCancel` and `editDialogCommit` so that a Consumer's or a language's words reach them as
  every other label does.
- **The field is the edit's own field**, the core's input or the Chrome's `cellEditor` slot, moved into the
  dialog. So the edit's draft, its validation, its commit and its cancel are the inline edit's, and a Chrome swap
  changes the look and nothing else (spine 4). OK commits the edit and leaves the Focus on its cell; Cancel
  cancels as Escape does. Neither button takes the keyboard from the field on its press, so a refused commit
  leaves the caret where it was.
- **Its targets are at least 44 px** and the field's text at least 16 px, so that iOS Safari does not zoom the
  page when the field takes the keyboard. These lengths are named in the stylesheet-lengths test as a frame's.
- **A frame stands on the frame layer**, the Visual Token `--ex-frame-layer`, which is its `z-index`. Fixed against
  the visual viewport, a frame competes with the page's own fixed bars: on the Docs Site the app bar covered the
  dialog's title at the grid's popover level. The default is 1400, the level design systems give a modal, above an
  app bar; each Wrapper maps it onto its design system's own modal level (`--mud-zindex-dialog`,
  `--mantine-z-index-modal`, `--mui-zIndex-modal`), so that the design system's popups opened from inside the frame
  still stand above it, which is why ADR-0040 refused the top layer. Section 8's menu stands on it too while it is
  framed (`data-ex-framed`).
- **The Chrome's field fills the framed box**, a Blazor Chrome's through the `display: contents` holder its slot is
  drawn in, and the buttons are drawn whole by the core's stylesheet, so a page's reset of its own buttons does
  not leave two bare words.
- **A text of lines has a field a few lines tall, and Enter breaks one there** *(2026-12-24,
  [ADR-0879](./0879-the-cell-editor-holds-the-lines-of-its-text-and-alt-enter-breaks-one.md))*: a software keyboard has no Alt+Enter, and OK commits.
- **Nothing stands over the cell while the dialog is open.** The Selection and the Focus are painted as for an
  inline edit, and the cell scrolls with the rows as usual; the dialog does not follow it.

**The grid provides the frames' place itself** (decided with the user, 2026-12-18, over a host component the
Consumer places). The dialog's element, like section 8's menu, is drawn by the grid inside its own root and fixed
against the visual viewport, so a Consumer installs nothing, and keys, focus and the Input Order stay the
instance's (ADR-0018, ADR-0240). This reads ADR-0045 Q22's "shared dialog host installed at application level" as
met by the grid itself for touch's frames. What it leaves: under an ancestor with a `transform`, `filter` or
`contain` a fixed element is placed against that ancestor and not the visual viewport, so a Consumer who puts a
grid inside such an ancestor sees the frame there; the Docs say so.

### 10. Column operations by touch *(2026-12-18)*

ADR-0045 Q16 gives touch a width change and a reorder that start explicitly, a header tap that keeps its meaning and
an explicit column selection in the menu. The grip a mouse drags is 5 px wide at the header cell's right edge, beside
the ▾, and a band a finger could hit there would take the ▾'s taps; a header drag, under touch, is the pan. So:

- **A header tap keeps its meaning and a header swipe pans.** Both come from the browser: a tap's compatibility
  click sorts (or selects, where the header selects), and a contact that panned sends none.
- **The column menu has Select column** for every input: it selects the whole column, as a click on a header that
  selects would (ADR-0050 item 1).
- **While touch is the input, the column menu has Resize by dragging and Move by dragging**, where the grid hears
  the width or the order (otherwise shown disabled, as the menu's other commands are). Each stands a **column
  handle** in the header band, a 40 px box with a 14 px dot, as the Selection Handle is (section 7): on the
  column's right edge with the resize guide, or on the column's middle with the drop indicator, at the height of
  the column's own leaf, so under Header Groups it never covers a group's label. Dragging the handle
  moves the guide or the indicator as the mouse's drag moves them, under the same limits (MinWidth, the pinned
  boundary, a Header Group's edges, ADR-0016, ADR-0032); the release applies through the same notification, once.
  A cancelled contact, a tap anywhere else and Escape take the handle away and apply nothing (RT-12).
- **Move left, Move right and Column width… stay** the routes with no drag (ADR-0581).

### 11. Fill by touch *(2026-12-19)*

ADR-0045 Q10 says what a touch Fill means: the source is captured, a handle chooses the target under the existing
shape rules, a preview shows it, the lift writes nothing, and Apply writes once. These are the choices it left open.

- **Fill is a Context Menu command** (`gridCommandIds.fill`), shown while touch is the input on a grid that fills
  (`showFillHandle` with `onFill`, which ExSheet sets), enabled on a Selection of one range that is not every cell,
  as the fill handle is (ADR-0050 item 5). A mouse's menu has no Fill: its fill handle is the route.
- **Choosing it captures the source**, with the Row Sequence Version and the source it was chosen under, as a
  fill-handle drag does. The Selection Handle stays where it stood and becomes the Fill's handle: a drag of it
  reaches cells as the Selection Handle's drag does (section 7), and the preview is the mouse's own fill outline,
  the source and what the Fill would write as one rectangle, along one axis. The handle then stands on the
  preview's far corner. The Selection does not move.
- **A bar across the bottom of the visual viewport** says what the handle does and holds Cancel and Apply, drawn
  as the editing dialog's buttons are (section 9) and placed by the same visual viewport reports (ADR-0262). The
  bottom, not the top, because no software keyboard is up during a Fill and the finger drags over the cells above
  it. Apply is off until the handle has reached past the source. A finger lifted on Cancel or Apply presses it
  then, not at the click: Chrome sends no click for a tap that follows a drag's lift by less than about 100 ms
  (measured 2026-12-18), and the handle's drag is what comes just before Apply. The click that may follow finds
  the Fill ended and does nothing.
- **Apply raises the one Fill Intent the mouse's release would raise**, through the same judgement: Editable on
  the target (ADR-0035, ADR-0520), and refused as `orderMoved` or `sourceChanged` when the rows or the source
  moved since Fill was chosen (ADR-0011, ADR-0142). Nothing is rebound to the rows now there. ExSheet records the
  Fill as one Undo step, as it records the mouse's.
- **Cancel, Escape, a contact anywhere else on the rows, an actual mouse press and an interrupted drag end the
  Fill and write nothing** (Q20, Q27).
- **The lift's compatibility events are stopped once a lift has pressed** *(2026-12-19, section 12)*: where the
  press changes what stands under the finger (a bar gone, a stage's next buttons), Chrome's mousedown and click
  for that tap would land on it. The button's own touchend is cancelled after a lift pressed it, so they never
  come.

### 12. Choosing a Reference by touch *(2026-12-19)*

ADR-0045 Q14 and Q21 say what the stage means: the same edit, the Focus on its cell, the chosen range written under
the Point rules (ADR-0051), Cancel putting back the draft and caret it began with, and the Pointing Scope
(ADR-0058) still reaching other grids. These are the choices they left open.

- **Select cells is a button of the editing dialog** (section 9), on a grid that points (`pointAt` and
  `referenceText`, which ExSheet sets), enabled only while a Reference can go at the caret, as F2's Point is.
- **The stage keeps the field, the keyboard and the edit.** The field stays where it is, in the dialog, and keeps
  DOM focus, so its text, caret and any composition stand; it only takes `inputmode="none"`, which asks the
  browser for no software keyboard, and gives the field's own `inputmode` back when the stage ends. Replacing or
  blurring the field would end a composition and, by the Pointing Scope's rule, the pointing.
- **The dialog stands across the bottom of the visual viewport**, as the Fill bar does (section 11), saying what a
  tap and the handle do, with Cancel and Done. Where the double tap that opened the edit was made in the lower half
  of the visual viewport, it stays across the top instead, so the cells about the edited one, which a Reference
  most often names, are not under it. The double tap's own client point says where that was; nothing is measured. The field stays in view in it, so the Formula being written can be
  read as it grows.
- **A tap points as a press does** (ADR-0051): on this grid it writes the cell's Reference at the caret, or
  replaces the one it wrote; on another grid of the Pointing Scope it writes what that grid's Consumer answers. A
  tap that cannot point commits nothing. A long press and a double tap open nothing while the stage stands; their
  taps point as a tap does.
- **The outline's own handle extends it**: the Selection Handle (section 7) stands on the pointed outline instead
  of the Selection, and its drag extends the outline from its Focus, writing the Reference again at each cell it
  reaches. The Reference Outlines' grips (ADR-0480), a mouse's affordance, are not drawn meanwhile, so none
  covers the handle. A range on another grid is that grid's Consumer's to name, by key; the handle stands on
  this grid's outline only.
- **Done goes back to the edit** with what was pointed written, the dialog at the top again and the field asking
  for the software keyboard; it commits nothing. **Cancel and Escape put back the text and caret the stage began
  with**, and the edit goes on (Q21); only the dialog's own Cancel, after that, cancels the edit.
- Whether the software keyboard comes back on Done without another tap on the field, and how a real IME behaves
  across the stage, is the real-device record's (RT-18), as the keyboard's other behaviour is.

### 13. The Field List by touch *(2026-12-19)*

ADR-0045 Q8 and Q12 decide both routes, tap commands and a touch drag from a dedicated grip, and a dedicated surface
for a narrow Field List; ADR-0263 lets the browser name the target under the finger during that drag only, among
the instance's own targets. These are the choices they left open.

- **The tap route is the one already there**: a tap ticks a field into the layout and opens an entry's menu, whose
  Move Up, Move Down, Move to Beginning, Move to End, Move to Filters, Rows, Columns or Values, and Remove Field
  are Q8's commands (ADR-0061). Nothing new is drawn for it.
- **A grip is an element of the class `pivotGripClass` (`ex-pivot-grip`) inside the item the mouse drags**, at the
  item's end, drawn by the built-in pane and by the MudBlazor, Mantine and MUI Field Lists. ExPivot's stylesheet
  shows it only under `(any-pointer: coarse)`, with `touch-action: none`, so the rest of an item stays a tap's and
  the list scrolls natively under a finger.
- **A finger on a grip drags through the pane's own drag listeners.** The pivot sends the item `dragstart`, each
  element of the pane the finger moves onto `dragenter`, `dragleave` and `dragover`, the one it lifts on `drop`
  where its `dragover` took the drag, and the item `dragend`: the events the browser's drag and drop sends the
  mouse, so a drop by touch is decided by the very code that decides the mouse's, under every Chrome, and the
  target and insertion marks are the mouse's. A Chrome adds no listener of its own for touch. This is how
  ADR-0263's "registered targets" are met: the pane's drop targets are the elements that listen for drops, and
  the element under the finger is asked of the browser (`elementFromPoint`) only while a touch drag is on and
  taken only inside this instance's Field List. Nothing about cells is read.
- **A lift outside the pane drops nothing**, the report included, which the mouse's drag may drop on to remove a
  field: the list of fields is the removal target inside the pane, with Remove Field. A second contact, the
  browser's `pointercancel` and a lost capture end the drag with no drop (Q20). The layout a drag began on is
  still the one a drop is judged against (ADR-0061), so a pane drawn again under the finger refuses it as it
  refuses the mouse's.
- **The dedicated surface is the pane itself, over the report, below 600 px of screen width** (a media query): the
  Field List box stands across the whole pivot, and its close button and the toolbar's Field List toggle are the
  way between it and the report. The pane stays shown by default, as on a desktop: a Consumer whose phone users
  should meet the report first sets `showFieldList` to false there.

### 14. The Selection's actions button, and Edit and Clear in the menu *(2026-12-19)*

ADR-0045 Q5 asks for "a visible entry point as well as long press", and for Copy, Paste, Edit and Clear to be
reached through the existing command meanings. Sections 5 and 11 gave the menu Paste and Fill; this is the rest.

- **A button stands beside the Selection Handle**, drawn in the selection layers as the handle is (class
  `ex-selection-actions`), a box of the handle's grab size with a round button of three dots inside it. It stands
  while the handle does and nothing else is under way: touch is the presentation, no edit is open and no Fill by
  touch stands. Whole columns and whole rows have none: their header and Row Heading open their own menus.
- **It stands off the range at the Focus's corner**, across from the handle on both axes, so the two never meet:
  across, outside the range beside the Focus's edge, held at the readable area's left where that edge is the grid's
  first; down, above the range where the readable area has room above it, and below it otherwise. Its box takes the
  pointer with `touch-action: manipulation`, so a finger that pans from it pans the rows and the browser takes the
  contact back (`pointercancel`), which opens nothing. It is `aria-hidden`: a screen reader reaches the same menu
  with the ContextMenu key or Shift+F10 (ADR-0036).
- **A tap on it opens the Context Menu over the Selection as it stands**, at the Focus, placed in the visual
  viewport from the finger as a long press's is (section 8), and taken in its place in the Input Order. A lift
  further than the slop from where it went down opens nothing. The lift's compatibility events are stopped.
- **While touch is the input, the menu also offers Edit and Clear contents** (`gridCommandIds.edit` and
  `gridCommandIds.clear`). Edit is enabled where the Focus's cell edits and opens the edit a double tap would
  (section 9's dialog on a phone), in the tap, so the software keyboard can open (ADR-0261). Clear contents is
  offered on a grid that hears a clear and is Delete's Clear Intent over the whole Selection (ADR-0054), judged and
  refused as Delete's. A mouse's menu offers neither: Delete and a double click or F2 are a keyboard's and a mouse's.

## Consequences

- ADR-0045, ADR-0260 to ADR-0263 and section 34 carry a dated note pointing here; their text is not
  rewritten.
- The Context Menu has a Paste item on every grid that edits, also for a mouse, and a Fill item while touch is
  the input on a grid that fills; while touch is the input it also has Edit, and Clear contents on a grid that
  clears (section 14).
- RT-13's "MudBlazor uses its dialog infrastructure" extends to Mantine's and MUI's own.
