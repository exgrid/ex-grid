import type { GridColumn } from '@ex-grid/core';
import { sampleTrades, type Trade } from './Trades';

/** A trade with the note its trader typed against it. */
export interface NotedTrade extends Trade {
    readonly note: string;
}

// What people typed. Nothing says a note is not a formula: the first is the attack, the next three are honest notes
// that begin the same way, and the last needs quoting in a CSV.
const notes = [
    '=HYPERLINK("https://example.com/confirm","Click to confirm")',
    '+44 20 7946 0000, ask for the desk',
    '-5 bp against mid, agreed by phone',
    '@Novak to confirm',
    'Amended, "as agreed"',
];

/** 2,000 invented trades, the first five with a note. */
export function notedTrades(): NotedTrade[] {
    return sampleTrades(2_000).map((trade, at) => ({ ...trade, note: notes[at] ?? '' }));
}

const notional = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const price = new Intl.NumberFormat('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/** The grid's columns, which are the file's too. */
export const columns: readonly GridColumn<NotedTrade>[] = [
    { name: 'Id', type: 'number', value: t => t.id, width: 80 },
    { name: 'Instrument', type: 'text', value: t => t.instrument, width: 130 },
    { name: 'Notional', type: 'number', value: t => t.notional, width: 120, format: v => notional.format(v as number) },
    { name: 'Price', type: 'number', value: t => t.price, width: 100, format: v => price.format(v as number) },
    { name: 'TradeDate', type: 'date', value: t => t.tradeDate, header: 'Trade date', width: 130, dateType: 'dateOnly' },
    { name: 'Confirmed', type: 'boolean', value: t => t.confirmed, width: 120 },
    { name: 'Note', type: 'text', value: t => t.note, width: 250 },
];

/** Excel's format code for each column that shows its digits a set way in the grid. The grid's own `format` is a function,
 * which no spreadsheet can run. */
export const numberFormats: ReadonlyMap<string, string> = new Map([
    ['Notional', '#,##0'],
    ['Price', '0.000'],
]);
