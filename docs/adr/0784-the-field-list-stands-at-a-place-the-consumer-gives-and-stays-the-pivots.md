# The Field List stands at a place the Consumer gives it on the page, and stays the pivot's

*Asked for by the user, 2026-12-24: every row left in
[ADR-0059](./0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md)'s Later column, one pull request
each, this one fifth.*

An application has a side panel, a drawer or a settings column of its own, and wants the Field List there, with the
report as wide as the page. Until now the pane stood at the report's right and nowhere else.

## 1. One Field List, moved

**The Consumer hands the pivot an element, and the pivot's own Field List stands in it.** It is not a second component
over the same layout. A search typed, a panel's draft and a pending layout go with it from one place to another, and
every rule of [ADR-0061](./0061-the-field-list-is-excels-pane-and-the-core-decides-what-a-move-means.md) holds there:
its menus, its drags, an entry dropped on the report to remove it, Defer Layout Update.

- In React and in script it is `fieldListPlace`, an element. In Blazor, an `ExPivotFieldList` renders the element, and
  it and the pivot are handed one `PivotFieldListPlace`, so either may render first.
- **`null` is a place that is not on the page now**, as a closed drawer's: the Field List stands nowhere until the place
  comes. It is not drawn beside the report meanwhile, where it would jump. Left out, it stands beside the report.
- **It fills the place**: as wide as it, and as tall where it has a height, else as tall as its own content. The
  pivot's `fieldListWidth` says nothing there, and a narrow screen does not lay it over the report.
- **Its look is its place's.** It is drawn by the pivot's Chrome, and reads the Visual Tokens of what it stands in. The
  Wrappers' papers carry them: MudExGridPaper, `MantinePivotFieldList` and `MuiPivotFieldList`.
- Several pivots may share one place, and each takes only its own list away.
- **Refused by name**: a place inside the pivot, one around it, and one in another document.

*Considered: a Field List component of its own, over a layout the Consumer holds.* It would work with no pivot on the page,
but the counts, the Items of a filter, a refusal, the pending layout and the keyboard are the pivot's. Two components
would each have had to be told of them, and could disagree for a render.

## 2. Shown and hidden as before

`showFieldList`, the Pivot Toolbar's toggle and the pane's × mean what they meant. **A drawer is bound to them**: open
while the Field List is shown. Group… or Value Field Settings… chosen in the report's Context Menu shows the Field List
first, so the drawer opens. The panel waits for the place, and takes the keyboard once it is there, unless the keyboard
has gone elsewhere on the page meanwhile. A place taken away closes what was open in it, as hiding the list does.

## 3. In the pivot's Input Order

The Field List stands outside the pivot's root, so what the page's elements answered by containment is said otherwise:

- **Its box joins the pivot's Input Root** ([ADR-0240](./0240-input-to-one-product-instance-is-taken-in-one-order.md)
  section 6). A key typed after a press on a field is held behind that press, as in the root: under a Razor Chrome the
  menu it opens arrives later, and the key is the menu's. ExGrid's core gains `joinInputRoot` for it: a surface heard
  by the grid of an Input Root it does not stand in, one of a grid made later included. Each listener is on an element of
  this instance, and leaves with it (ADR-0018).
- Focus there is the pivot's: a field menu closes on a press in the report, and the Layout menu on one in the list.
- A Show Details dialog, which is modal to its pivot, makes the list inert wherever it stands.

## Consequences

- ADR-0059's Later table says this row is built. Definition of Done: PV-75 to PV-77.
- A Board draws its pivots without one: a view's options are the Board's.
- A place in a second window is refused until someone needs one: its stylesheets, its focus and its drags are that
  document's.
