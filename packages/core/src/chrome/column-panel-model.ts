// What the Column Panel holds while the columns are chosen (ADR-0856): every column the Consumer could show, in the panel's
// order, and the moves that keep a group's members beside each other and a Pinned Column pinned. Free of the DOM.

import type { ColumnBand } from '../columns/column-geometry';
import type { ColumnChoice, ColumnsChosen } from '../dom/column-choice';

/** One column in the panel. */
export interface ColumnPanelEntry {
    readonly name: string;
    readonly header: string;
    /** The labels it stands under, outermost first. */
    readonly groups: readonly string[];
    readonly required: boolean;
    /** The band it stands in: pinned at the left edge, scrolling, or pinned at the right edge (ADR-0857). */
    readonly band: ColumnBand;
    shown: boolean;
}

/** What a move takes: the entries from `first` that stand under the same labels down to `depth`, or one entry alone where `depth`
 * is its own number of labels. */
export interface ColumnPanelUnit {
    readonly first: number;
    readonly count: number;
}

const shares = (a: readonly string[], b: readonly string[]): number => {
    let same = 0;
    while (same < a.length && same < b.length && a[same] === b[same]) same += 1;
    return same;
};

function at(entries: readonly ColumnPanelEntry[], index: number): ColumnPanelEntry {
    const entry = entries[index];
    if (entry === undefined) throw new RangeError(`Internal: the Column Panel has no row ${index} of ${entries.length}.`);
    return entry;
}

const entryOf = (choice: ColumnChoice, shown: boolean, band: ColumnBand): ColumnPanelEntry => ({
    name: choice.name, header: choice.header === undefined ? choice.name : choice.header, groups: choice.groups === undefined ? [] : choice.groups,
    required: choice.required === true, band, shown,
});

/** The panel's rows as it opens: the columns shown as the grid shows them, each hidden one beside those it shares its groups with. */
export function columnPanelEntries(choices: readonly ColumnChoice[], shown: readonly string[], pinnedCount: number,
    pinnedTrailingCount: number): ColumnPanelEntry[] {
    const placeOf = new Map(choices.map((choice, index) => [choice.name, index]));
    const choiceOf = (name: string): ColumnChoice => {
        const choice = choices.find(each => each.name === name);
        if (choice === undefined) throw new Error(`Internal: the column '${name}' is shown and is no column choice (ADR-0856).`);
        return choice;
    };
    const bandOf = (index: number): ColumnBand => {
        if (index < pinnedCount) return 'leading';
        return index < shown.length - pinnedTrailingCount ? 'scrollable' : 'trailing';
    };
    const entries = shown.map((name, index) => entryOf(choiceOf(name), true, bandOf(index)));
    const placed = (entry: ColumnPanelEntry): number => {
        const place = placeOf.get(entry.name);
        if (place === undefined) throw new Error(`Internal: the column '${entry.name}' is no column choice.`);
        return place;
    };
    choices.forEach((choice, place) => {
        if (shown.includes(choice.name)) return;
        const groups = choice.groups === undefined ? [] : choice.groups;
        const nearest = Math.max(0, ...entries.map(entry => shares(entry.groups, groups)));
        const beside = entries.filter(entry => shares(entry.groups, groups) === nearest);
        // The nearest before it, or where none is, the nearest after.
        const before = beside.filter(entry => placed(entry) < place).toSorted((a, b) => placed(b) - placed(a))[0];
        const anchor = before === undefined ? beside.toSorted((a, b) => placed(a) - placed(b))[0] : before;
        if (anchor === undefined) {
            entries.push(entryOf(choice, false, 'scrollable'));
            return;
        }
        // Past the whole of a group of the anchor's that this one is not in.
        const run = unitAt(entries, entries.indexOf(anchor), nearest);
        const index = before === undefined ? run.first : run.first + run.count;
        // Pinned where Pinned Columns of one edge stand on both sides of it, or where the group it is in is.
        const band = nearest > 0 ? anchor.band : bandBetween(entries[index - 1], entries[index]);
        entries.splice(index, 0, entryOf(choice, false, band));
    });
    return entries;
}

// The band of a column put between two: pinned at the left edge ahead of a column pinned there, at the right edge past one
// pinned there, and scrolling otherwise.
function bandBetween(before: ColumnPanelEntry | undefined, after: ColumnPanelEntry | undefined): ColumnBand {
    if (after?.band === 'leading') return 'leading';
    return before?.band === 'trailing' ? 'trailing' : 'scrollable';
}

/** The unit row `index` stands in, `depth` labels down: the run under its label there, or the row alone below its last one. */
export function unitAt(entries: readonly ColumnPanelEntry[], index: number, depth: number): ColumnPanelUnit {
    const { groups, band } = at(entries, index);
    if (groups.length <= depth) return { first: index, count: 1 };
    const inside = (entry: ColumnPanelEntry | undefined): boolean => entry !== undefined && entry.band === band && shares(entry.groups, groups) > depth;
    let first = index;
    while (inside(entries[first - 1])) first -= 1;
    let end = index + 1;
    while (inside(entries[end])) end += 1;
    return { first, count: end - first };
}

/** The units a unit may stand among: its neighbours inside the same group and in the same band, itself
 * included, in order. */
export function peersOf(entries: readonly ColumnPanelEntry[], index: number, depth: number): readonly ColumnPanelUnit[] {
    const { groups, band } = at(entries, index);
    const container = groups.slice(0, depth);
    const inside = (entry: ColumnPanelEntry | undefined): boolean => entry !== undefined && entry.band === band && shares(entry.groups, container) === depth;
    let first = index;
    while (inside(entries[first - 1])) first -= 1;
    const units: ColumnPanelUnit[] = [];
    while (inside(entries[first])) {
        const unit = unitAt(entries, first, depth);
        units.push(unit);
        first = unit.first + unit.count;
    }
    return units;
}

/** Which of its peers a unit is. */
export function placeAmong(peers: readonly ColumnPanelUnit[], index: number): number {
    return peers.findIndex(({ first, count }) => index >= first && index < first + count);
}

/** The rows with the unit at `index` put in the place of its peer `to`: after it where it comes from above, before it otherwise. */
export function movedTo(entries: readonly ColumnPanelEntry[], index: number, depth: number, to: number): ColumnPanelEntry[] | undefined {
    const peers = peersOf(entries, index, depth);
    const from = placeAmong(peers, index);
    const unit = peers[from];
    const target = peers[to];
    if (unit === undefined || target === undefined || from === to) return undefined;
    const moved = entries.slice(unit.first, unit.first + unit.count);
    const rest = [...entries.slice(0, unit.first), ...entries.slice(unit.first + unit.count)];
    rest.splice(from < to ? target.first + target.count - unit.count : target.first, 0, ...moved);
    return rest;
}

/** The answer the panel reports. */
export function columnsChosen(entries: readonly ColumnPanelEntry[]): ColumnsChosen {
    const shown = entries.filter(entry => entry.shown);
    const pinnedIn = (band: ColumnBand): number => shown.filter(entry => entry.band === band).length;
    return Object.freeze({
        columns: Object.freeze(shown.map(entry => entry.name)), order: Object.freeze(entries.map(entry => entry.name)),
        pinnedCount: pinnedIn('leading'),
        ...(entries.some(entry => entry.band === 'trailing') ? { pinnedTrailingCount: pinnedIn('trailing') } : {}),
    });
}
