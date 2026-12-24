# Conditions across columns are one tree in the Filter

*Decided on 2026-12-24, in the project thread "Strengthen ExGrid's editors and search", as item 30 of the gap analysis. It amends
ADR-0009, whose Or stays inside one column, by adding a part of the Filter where it does not.*

## Context

ADR-0009 joins columns by And alone. "The last 90 days, and either Credit or over 30 million" cannot be said: the user filters twice and adds the results up by
hand, or asks the Consumer for a condition of its own (the Opaque Filter), which no panel can show.

## Decision

### 1. The Filter takes a group

`GridFilter.where` (`Where` in .NET) is a **group**: a combinator, And or Or, and its conditions. A condition is on one column, `{ column, spec }`, its spec the same
`FilterSpec` a column's own condition is, or is a group of its own.

```ts
where: { combinator: 'and', conditions: [
    { column: 'TradeDate', spec: { period: 'last90Days', clauses: [...] } },
    { combinator: 'or', conditions: [
        { column: 'Book', spec: { clauses: [{ operator: 'equals', value: 'Credit' }] } },
        { column: 'Notional', spec: { clauses: [{ operator: 'greaterThan', value: 30_000_000 }] } } ] } ] }
```

It joins the columns' own conditions and the Search by And. Because the spec is the one a source already reads, operators, operand types, Blanks and periods (ADR-0854) mean
what they mean elsewhere, and a period's bounds are renewed here as the day turns too.

Turning the whole Filter into a tree, the columns' conditions its first level, was rejected: every source written against `columns` would have to change, and a column's menu could no longer
say what its column is filtered by once an Or stood above it.

**A source that ignores `where` shows too many rows**, so it must read it or be used without the Filter Builder. Nothing puts a `where` in a Filter unless the builder is shown or the
Consumer writes one.

### 2. What is refused

A group holding no condition, a condition on a column the source does not have, and an operator the column does not offer are refused by the engine by name, as in a column's own condition. Groups
stand at most **eight** deep: a person cannot read more, and a document from outside cannot make a reader recurse without end.

### 3. The JSON is version 2

`"where"` is a member of the version-2 filter (ADR-0207, ADR-0852 section 5). A reader of version 1 refuses the document rather than show rows it should have hidden. A refusal names the
condition by its place, `Condition 2.1`.

### 4. The Filter Builder

`showFilterBuilder` stands a band above the header, as high as the header row and off the declared height. Beside the Search Box the two share one band, half each. It holds a button, **the conditions in
force in one line**, and a cross that takes them away. The line is there because rows hidden by a condition nothing on screen mentions would look like rows that do not exist. No header is
marked for these conditions: the mark says its own menu holds the filter, and it would not.

The button opens a panel in the grid's popover frame. Each group is a choice of "all" or "any" with its conditions under it; a group added inside one begins with the other choice. OK reads every value as the column's filter panel
does (ADR-0023), marks those that do not read where they were typed, and applies nothing until all do. An empty group says nothing and is left out; with no condition left, the conditions go.

The panel edits one clause for each condition. A condition it cannot say, a list of values or two clauses made in code or by a saved view, is **shown in words and kept as it is**; it can be removed.

The core draws the band and the panel under every Chrome, from the Chrome's tokens, as it draws the Search Box and the Column width form. A slot can be added without changing any of this.

## Rejected

- **A text language** (`Book = "Credit" OR Notional > 30m`). A user has to learn it, and a mistake in it is an error message rather than a field to correct.
- **Moving a column's own condition into the builder**, so one place shows everything. The column's menu, the Filter Row and the value list all write `columns`, and two owners of one condition would disagree.
- **Not.** Every operator has its opposite, and "none of these" is All of the opposites. It can be added as a third combinator.

## Consequences

`FL-36` to `FL-41` in `docs/definition-of-done.md`.
