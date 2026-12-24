import { GridSource, type GridColumn, type GridRowHeightChange } from '@ex-grid/core';
import { samplePositions, type Position } from './Positions';

/** The heights the user gave, by position id: the row keeps its own through a Sort and a Filter. */
const heights = new Map<number, number>();

export const source = GridSource.from(samplePositions(3000), { rowHeightOf: position => heights.get(position.id) });

/** Keeps the height the grid told (ADR-0871) and has the source name it. */
export async function keepHeight({ rows, heightPx }: GridRowHeightChange): Promise<void> {
    // Every run is asked for at once, so all of them are read in the order the change was told in.
    const { signal } = new AbortController();
    const runs = await Promise.all(rows.map(run => source.rows(run, signal)));
    for (const { id } of runs.flat()) {
        // Undefined asks for the height the row needs, which here is the grid's own.
        if (heightPx === undefined) heights.delete(id);
        else heights.set(id, heightPx);
    }
    source.rowHeightsChanged();
}

export const rowNumber = (row: number): string => String(row + 1);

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
