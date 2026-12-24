import { GridSource, type EditVerdict, type GridColumn, type GridEditIntent, type GridRowToggled, type GridTreeNode } from '@ex-grid/core';
import { typedNumber } from './TypedNumber';

/** A line of the budget: an account, and the key of the account it is part of. */
export interface BudgetLine {
    readonly key: string;
    readonly parent: string | null;
    readonly account: string;
    readonly owner: string;
    readonly budget: number | undefined;
    readonly actual: number | undefined;
}

const line = (key: string, parent: string | null, account: string, owner: string, budget?: number, actual?: number): BudgetLine =>
    ({ key, parent, account, owner, budget, actual });

// An account made of others has no amounts of its own.
const lines: readonly BudgetLine[] = [
    line('costs', null, 'Running costs', 'Group'),
    line('projects', null, 'Projects', 'Group'),
    line('people', 'costs', 'People', 'HR'),
    line('places', 'costs', 'Places', 'Facilities'),
    line('tech', 'costs', 'Technology', 'IT'),
    line('pay', 'people', 'Salaries', 'HR', 4_800_000, 4_655_200),
    line('pension', 'people', 'Pensions', 'HR', 620_000, 611_940),
    line('training', 'people', 'Training', 'HR', 85_000, 97_300),
    line('rent', 'places', 'Rent', 'Facilities'),
    line('tokyo', 'rent', 'Tokyo', 'Facilities', 910_000, 910_000),
    line('london', 'rent', 'London', 'Facilities', 1_240_000, 1_275_500),
    line('newyork', 'rent', 'New York', 'Facilities', 1_080_000, 1_080_000),
    line('energy', 'places', 'Energy', 'Facilities', 140_000, 163_420),
    line('cleaning', 'places', 'Cleaning', 'Facilities', 95_000, 91_800),
    line('cloud', 'tech', 'Cloud', 'IT'),
    line('compute', 'cloud', 'Compute', 'IT', 730_000, 802_150),
    line('storage', 'cloud', 'Storage', 'IT', 210_000, 188_300),
    line('network', 'cloud', 'Network', 'IT', 120_000, 117_940),
    line('licences', 'tech', 'Licences', 'IT', 460_000, 455_000),
    line('laptops', 'tech', 'Laptops', 'IT', 180_000, 142_600),
    line('move', 'projects', 'Office move', 'Facilities'),
    line('fitout', 'move', 'Fit-out', 'Facilities', 350_000, 290_750),
    line('removal', 'move', 'Removal', 'Facilities', 60_000, 58_200),
    line('site', 'projects', 'New website', 'Marketing', 150_000, 171_900),
];

// What an account made of others shows: the same line, with the sums of the amounts under it. `aggregate` adds up only the
// lines with none under them, so an account in the middle is not counted twice.
const summed = (node: GridTreeNode<BudgetLine>): BudgetLine => {
    const sumOf = (amount: (line: BudgetLine) => number | undefined): number | undefined => {
        const sum = node.aggregate('sum', amount);
        return sum.kind === 'number' ? sum.number : undefined;
    };
    return { ...node.row, budget: sumOf(l => l.budget), actual: sumOf(l => l.actual) };
};

/** The budget as a tree, its two outermost levels open. */
export const source = GridSource.from(lines, { rowKey: l => l.key, tree: { parentKey: l => l.parent, parentRow: summed, openLevels: 2 } });

// The line as it was entered, under the one the tree shows.
const entered = (shown: BudgetLine): BudgetLine => {
    const node = source.tree.nodeOf(shown);
    if (node === undefined) throw new Error(`The budget holds no line ${shown.key}.`);
    return node.row;
};

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const amountRule = (_: BudgetLine, text: string): EditVerdict =>
    (typedNumber(text) === undefined ? { kind: 'reject', message: `'${text}' is not an amount` } : { kind: 'accept' });

// Held once: a new array on every render would paint every row again. A sum is not typed in, so a budget takes an edit only where
// it was entered.
export const columns: readonly GridColumn<BudgetLine>[] = [
    { name: 'Account', type: 'text', value: l => l.account, width: 220, editable: true },
    { name: 'Owner', type: 'text', value: l => l.owner, width: 110 },
    { name: 'Budget', type: 'number', value: l => l.budget, width: 130, format: v => whole.format(v as number), editable: l => entered(l).budget !== undefined, validate: amountRule },
    { name: 'Actual', type: 'number', value: l => l.actual, width: 130, format: v => whole.format(v as number) },
    { name: 'Left', type: 'number', value: l => (l.budget === undefined || l.actual === undefined ? undefined : l.budget - l.actual), width: 130, format: v => whole.format(v as number) },
];

/** The grid says which row was pressed and what was asked; the source opens or closes it. */
export const toggled = ({ row, open }: GridRowToggled<BudgetLine>): void => { source.tree.setOpen(row, open); };

/** An edit is built on the line as it was entered, never on the sums shown in its place. */
export const edited = ({ row, column, value }: GridEditIntent<BudgetLine>): void => {
    const before = entered(row);
    source.replaceRow(before, column === 'Budget' ? { ...before, budget: typedNumber(value) } : { ...before, account: value });
};

/** The levels the buttons open. */
export const levels = [['Open all', 9], ['Open two levels', 2], ['Close all', 0]] as const;
