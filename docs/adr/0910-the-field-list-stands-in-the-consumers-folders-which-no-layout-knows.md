# The Field List stands in the Consumer's folders, which no layout knows

*Asked for by the user, 2026-12-24: item 57 of the enhancement list, a Field List arranged in folders, so a field is found when
there are more than a hundred.*

A warehouse's table brings a hundred fields and more. The Field List lists them flat, in the order the source declares them, and
its search helps only a user who knows the name. Excel's own list has folders where a data model gives them.

## A folder is where a field is looked for

**`fieldFolders` (`FieldFolders`) is an option of the component**: a list of folders, each a name, the names of the fields in it, the
folders in it, and whether it stands open at first.

*Rejected: a folder as a property of a Pivot Field.* A field is the source's, and a server declares its own over the wire
(ADR-0066); where a field is listed is the page's, and two pages over one source may arrange it differently. It would also reach the
engines, the source's messages and the shared cases, none of which has a use for it.

So no Pivot Layout, report, source or Saved Report knows of a folder. A saved report opens under other folders, or none.

**A field stands in one folder.** One field listed twice would have two tick boxes and two items to drag, and the user would look for
the difference. Two places for a field, or two folders of one name beside each other, are refused by name where they are handed in.
A field the source does not have is passed over, since one arrangement may serve several sources, and a folder left with none is not
drawn. **Folders stand at most five deep**, which is where a step in still leaves the names room in the pane's 300px.

A field made by *Group…* (ADR-0783) stands beside the field it groups: the Consumer cannot have named it.

## What the list shows

- **The folders come first, in the order given; each open one's folders, then its fields; last the fields no folder names.** None is
  hidden for being named in no folder: a field added to the source is found at the end of the list rather than nowhere.
- **A folder is closed unless it says `open`.** What the user opened or closed outlives a list handed in again, which a
  framework's render does each time. It is not in the layout, nor raised.
- **A folder says how many of its fields the report has, of those in it and in its folders**: *2/12*, said as "2 of 12 fields in the
  report". It is written strongly when any is, so a field in use is found without opening every folder.
- **A search looks in every folder** and opens those holding what it leaves. A folder whose own name it leaves keeps all in it, as a
  user who types a folder's name means the folder. A folder pressed meanwhile does nothing, and says so with `aria-disabled`: it
  would close over the match the user asked for. The search cleared, the folders stand as they did.
- **The keyboard the pivot returns to a field that a closed folder hides goes to the search**, as it does for one the search hides.

The list stays a list, whose items carry `aria-level`; a folder is a button with `aria-expanded`. *Rejected: `role="tree"`*, which
takes the arrow keys for itself and allows no tick box or drag grip to be reached inside an item. The step in follows `aria-level` in
the stylesheet, so nothing is written inline (ADR-0590).

## In every Chrome

The Field List's view gains `rows`, what to draw in order: a folder or a field, with its level; its context gains `toggleFolder`. The
pivot decides which rows stand (ADR-0061); a Chrome draws them. `fields` stays, every field the search leaves whatever its folder, so
a Chrome made before draws the flat list it drew. In .NET, `Rows` has a default over `Fields`, and a folder's button is marked as any
press is, by the folder's key (ADR-0410).

## What it leaves out

- Folders the user makes or renames, and dragging a whole folder into an Area.
- Folders in `draw_board`: an AI places fields itself and looks through no list.
