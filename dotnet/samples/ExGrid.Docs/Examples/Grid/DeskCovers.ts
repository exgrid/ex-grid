import { GridSource, type GridColumn } from '@ex-grid/core';

/** Which days of the week a trader covers the desk, Monday first, and how many trades they booked. */
export interface DeskCover {
    readonly name: string;
    readonly days: readonly boolean[];
    readonly trades: number;
}

const covers: readonly DeskCover[] = [
    { name: 'Ishikawa', days: [true, true, false, true, false], trades: 184 },
    { name: 'Novak', days: [false, true, true, true, true], trades: 97 },
    { name: 'Osei', days: [true, false, true, false, true], trades: 1240 },
    { name: 'Laurent', days: [true, true, true, false, false], trades: 58 },
    { name: 'Sato', days: [false, false, true, true, true], trades: 312 },
    { name: 'Haddad', days: [true, true, false, false, true], trades: 76 },
    { name: 'Lindqvist', days: [false, true, false, true, true], trades: 421 },
];

export const source = GridSource.from(covers);

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

// A day only shows a mark: there is nothing in it to sort or filter by, and with no menu its header needs the room of its
// name alone. No width is declared, so every column is Auto.
const columnsWith = (hideColumnMenu: boolean): readonly GridColumn<DeskCover>[] => [
    { name: 'Name', type: 'text', value: r => r.name, filterUi: 'both' },
    ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((day, at): GridColumn<DeskCover> => ({
        name: day, type: 'text', value: r => (r.days[at] === true ? '✓' : ''), queryable: false, align: 'center', hideColumnMenu,
    })),
    { name: 'Trades', type: 'number', value: r => r.trades, format: v => whole.format(v as number) },
];

/** The columns with the days' menus left out, and with them. */
export const quiet = columnsWith(true);
export const full = columnsWith(false);
