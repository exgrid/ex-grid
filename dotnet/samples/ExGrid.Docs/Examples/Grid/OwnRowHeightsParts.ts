import { GridSource, type GridColumn } from '@ex-grid/core';
import { samplePositions, type Position } from './Positions';

const isLarge = (position: Position): boolean => Math.abs(position.quantity) >= 75_000;

let largeHeightPx = 56;

/** Three thousand positions, where one of 75,000 or more has a row of its own height (ADR-0870). The source asks
 * `rowHeightOf` of every row of the result whenever the result changes. */
export const source = GridSource.from(samplePositions(3000), { rowHeightOf: position => (isLarge(position) ? largeHeightPx : undefined) });

/** The heights a large position may be given. */
export const heights = [20, 28, 56, 120] as const;

/** The height a large position's row has now. */
export const largeHeight = (): number => largeHeightPx;

/** Another height for them: the source asks every row again. */
export function setLargeHeight(heightPx: number): void {
    largeHeightPx = heightPx;
    source.rowHeightsChanged();
}

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Held once: a new array on every render would paint every row again.
export const columns: readonly GridColumn<Position>[] = [
    { name: 'Id', type: 'number', value: p => p.id },
    { name: 'Desk', type: 'text', value: p => p.desk },
    { name: 'Trader', type: 'text', value: p => p.trader },
    { name: 'Instrument', type: 'text', value: p => p.instrument },
    { name: 'Quantity', type: 'number', value: p => p.quantity, format: v => whole.format(v as number) },
    { name: 'Pnl', type: 'number', value: p => p.pnl, header: 'P&L', format: v => money.format(v as number) },
];
