import type { ReactElement } from 'react';
import { GridSource, type GridColumn } from '@ex-grid/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { samplePositions, type Position } from './Positions';

// 100,000 rows of six columns: 600,000 cells, under the million a grid copies at most unless you raise it.
const source = GridSource.from(samplePositions(100_000));
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const columns: readonly GridColumn<Position>[] = [
    { name: 'Id', type: 'number', value: p => p.id, width: 80, align: 'left' },
    { name: 'Desk', type: 'text', value: p => p.desk, width: 100 },
    { name: 'Instrument', type: 'text', value: p => p.instrument, width: 120 },
    { name: 'Quantity', type: 'number', value: p => p.quantity, width: 110, format: v => whole.format(v as number) },
    { name: 'Price', type: 'number', value: p => p.price, width: 100, format: v => money.format(v as number) },
    { name: 'Pnl', type: 'number', value: p => p.pnl, header: 'P&L', width: 130, format: v => money.format(v as number) },
];

export default function LargeCopyMantine(): ReactElement {
    return <MantineExGrid withBorder source={source} columns={columns} pinnedColumnCount={1} viewportHeight={300} viewportWidth="stretch" />;
}
