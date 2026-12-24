import { GridSource, type GridColumn, type GridRowGroup, type GridRowToggled, type RowKind } from '@ex-grid/core';
import { samplePositions } from './Positions';

/** A line of the row-groups Example: a position, the line that stands above a group, or a subtotal. */
export interface GroupedLine {
    readonly kind: RowKind;
    readonly group: string;
    readonly id: number | undefined;
    readonly desk: string;
    readonly instrument: string;
    readonly quantity: number;
    readonly pnl: number;
}

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const desk: GridColumn<GroupedLine> = { name: 'Desk', type: 'text', value: l => l.desk, width: 100 };
const instrument: GridColumn<GroupedLine> = { name: 'Instrument', type: 'text', value: l => l.instrument, width: 120 };

// Held once: a new array on every render would paint every row again. The first column is only for the groups' names,
// so nothing sorts or filters by it.
export const columns: readonly GridColumn<GroupedLine>[] = [
    { name: 'Group', type: 'text', value: l => l.group, width: 210, queryable: false },
    { name: 'Id', type: 'number', value: l => l.id, width: 70, groupable: false },
    desk,
    instrument,
    { name: 'Quantity', type: 'number', value: l => l.quantity, width: 110, groupable: false, format: v => whole.format(v as number) },
    { name: 'Pnl', header: 'P&L', type: 'number', value: l => l.pnl, width: 140, groupable: false, format: v => money.format(v as number) },
];

const line = (kind: RowKind, group: string, rows: readonly GroupedLine[]): GroupedLine => ({
    kind, group, id: undefined, desk: '', instrument: '',
    quantity: rows.reduce((sum, row) => sum + row.quantity, 0),
    pnl: rows.reduce((sum, row) => sum + row.pnl, 0),
});

// The line above a group. The grid sets it in by its depth, so the name is only the name.
const headOf = (group: GridRowGroup<GroupedLine>): GroupedLine =>
    line('group', `${String(group.value)} (${String(group.rows.length)})`, group.rows);

/** Three hundred positions, grouped and closed to begin with, and a grand total after them. */
export const source = GridSource.from<GroupedLine>(
    samplePositions().map(p => ({ kind: 'detail', group: '', id: p.id, desk: p.desk, instrument: p.instrument, quantity: p.quantity, pnl: p.pnl })),
    {
        grouping: {
            by: [desk, instrument],
            groupRow: headOf,
            // A subtotal after each outermost group's lines; the groups inside it have none.
            subtotalRow: group => (group.level === 0 ? line('total', `Total ${String(group.value)}`, group.rows) : undefined),
            openLevels: 0,
        },
        trailingRows: result => [line('total', `Total (${String(result.length)})`, result)],
    });

/** Which lines are groups and totals, so the grid draws them as such. */
export const kindOf = (each: GroupedLine): RowKind => each.kind;

/** The names of the columns the source groups by, as the grid's Group Panel shows them. */
export const groupedBy = (): readonly string[] => source.groups.by.map(column => column.name);

/** Groups by the columns the user dropped on the panel, outermost first. */
export const groupBy = (names: readonly string[]): void => {
    source.groups.setBy(names.map(name => {
        const column = columns.find(each => each.name === name);
        if (column === undefined) throw new Error(`There is no column ${name}.`);
        return column;
    }));
};

/** The grid says which row was pressed and what was asked; the source opens or closes its group. */
export const toggled = ({ row, open }: GridRowToggled<GroupedLine>): void => { source.groups.setOpen(row, open); };

/** The levels the buttons open. */
export const levels = [['Open all', 9], ['Open one level', 1], ['Close all', 0]] as const;
