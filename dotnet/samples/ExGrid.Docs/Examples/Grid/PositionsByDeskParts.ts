import { GridSource, type GridColumn } from '@ex-grid/core';
import { samplePositions, type Position } from './Positions';

const inOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Three thousand positions, handed in by desk and by trader, so that the rows of one stand together. */
export const source = GridSource.from(samplePositions(3000).toSorted((a, b) => inOrder(a.desk, b.desk) || inOrder(a.trader, b.trader) || inOrder(a.instrument, b.instrument)));

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The first three columns show a value that goes on down the rows once (ADR-0878). Held once: a new array on every render
 * would paint every row again. */
export const columns: readonly GridColumn<Position>[] = [
    { name: 'Desk', type: 'text', value: p => p.desk, width: 100, repeatedValues: 'once' },
    { name: 'Trader', type: 'text', value: p => p.trader, width: 110, repeatedValues: 'once' },
    { name: 'Instrument', type: 'text', value: p => p.instrument, width: 130, repeatedValues: 'once' },
    { name: 'Id', type: 'number', value: p => p.id, width: 80 },
    { name: 'Quantity', type: 'number', value: p => p.quantity, format: v => whole.format(v as number), width: 110 },
    { name: 'Pnl', type: 'number', value: p => p.pnl, header: 'P&L', format: v => money.format(v as number), width: 140 },
];
