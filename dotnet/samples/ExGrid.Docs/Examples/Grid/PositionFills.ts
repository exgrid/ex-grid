import { GridSource, type GridColumn, type GridRowToggled } from '@ex-grid/core';
import { samplePositions, type Position } from './Positions';

/** One fill of a position: a part of its quantity, bought or sold at one price. */
export interface PositionFill {
    readonly at: string;
    readonly quantity: number;
    readonly price: number;
    readonly counterparty: string;
}

const counterparties = ['Alder Bank', 'Birch Securities', 'Cedar Markets', 'Elm Brokers', 'Juniper Trading'] as const;

/** The invented fills of a position: one to six, whose quantities add up to its own. */
export function fillsOf(position: Position): readonly PositionFill[] {
    const lots = Math.abs(position.quantity) / 250;
    const count = Math.min(lots, 1 + (position.id % 6));
    const fills: PositionFill[] = [];
    let left = lots;
    for (const [index, counterparty] of [...counterparties, ...counterparties].entries()) {
        if (index === count) break;
        const share = Math.max(1, Math.floor((left / (count - index)) * (0.7 + ((position.id + index * 3) % 5) / 10)));
        const taken = index === count - 1 ? left : Math.min(share, left - (count - index - 1));
        left -= taken;
        fills.push({
            at: `${String(9 + index).padStart(2, '0')}:${String((position.id * (index + 7)) % 60).padStart(2, '0')}`,
            quantity: Math.sign(position.quantity) * taken * 250,
            price: Math.round((position.cost + ((position.id + index * 5) % 9 - 4) / 100) * 100) / 100,
            counterparty,
        });
    }
    return fills;
}

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Held once: a new array on every render would paint every row again.
export const columns: readonly GridColumn<Position>[] = [
    { name: 'Instrument', type: 'text', value: p => p.instrument, width: 150 },
    { name: 'Desk', type: 'text', value: p => p.desk, width: 100 },
    { name: 'Trader', type: 'text', value: p => p.trader, width: 110 },
    { name: 'Quantity', type: 'number', value: p => p.quantity, width: 110, format: v => whole.format(v as number) },
    { name: 'Pnl', type: 'number', value: p => p.pnl, header: 'P&L', width: 130, format: v => money.format(v as number) },
];

export const fillColumns: readonly GridColumn<PositionFill>[] = [
    { name: 'At', type: 'text', value: f => f.at, width: 70 },
    { name: 'Quantity', type: 'number', value: f => f.quantity, width: 110, format: v => whole.format(v as number) },
    { name: 'Price', type: 'number', value: f => f.price, width: 90, format: v => money.format(v as number) },
    { name: 'Counterparty', type: 'text', value: f => f.counterparty, width: 160 },
];

/** The sizes of the grid in a panel, which the panel's height is added up from. That grid shows no Selection Summary, whose
 * line would be room of its own under it. */
export const fillsRowPx = 24;
export const fillsHeaderPx = 28;
export const fillsWidthPx = 432;
export const fillsHeight = (fills: readonly PositionFill[]): number => fillsHeaderPx + fills.length * fillsRowPx + 2;

/** The line above the grid in a panel. */
export const captionPx = 26;
export const captionOf = (position: Position, fills: readonly PositionFill[]): string =>
    `${String(fills.length)} ${fills.length === 1 ? 'fill' : 'fills'} of ${position.instrument} for ${position.trader}`;

/**
 * Three hundred positions, each with a panel under its row for its fills (ADR-0876). The source says how tall a panel is, as
 * the grid measures none: 8 px above and below, the line, and the grid. Which are open is kept by the Row Key.
 */
export const source = GridSource.from(samplePositions(), {
    rowKey: position => position.id,
    rowPanels: { heightOf: position => 16 + captionPx + fillsHeight(fillsOf(position)), openKeys: [5002] },
});

/** The grid says which row's toggle was pressed and what was asked; the source opens or closes the panel. */
export const toggled = ({ row, open }: GridRowToggled<Position>): void => { source.rowPanels.setOpen(row, open); };
