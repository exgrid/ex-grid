import { useState, type ReactElement } from 'react';
import { Typography } from '@mui/material';
import { Temporal } from 'temporal-polyfill';
import { GridSource, type GridColumn } from '@ex-grid/core';
import { MuiExGrid } from '@ex-grid/mui';
import { samplePositions, type Position } from './Positions';

const source = GridSource.from(samplePositions());
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const share = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 0 });

const columns: readonly GridColumn<Position>[] = [
    { name: 'Id', type: 'number', value: p => p.id, align: 'left' },
    { name: 'Instrument', type: 'text', value: p => p.instrument, width: 120 },
    { name: 'Desk', type: 'text', value: p => p.desk, width: 100 },
    { name: 'Trader', type: 'text', value: p => p.trader, width: 110 },
    { name: 'Quantity', type: 'number', value: p => p.quantity, format: v => whole.format(v as number) },
    { name: 'Cost', type: 'number', value: p => p.cost, format: v => money.format(v as number) },
    { name: 'Price', type: 'number', value: p => p.price, format: v => money.format(v as number) },
    { name: 'TradeDate', type: 'date', value: p => p.tradeDate, header: 'Trade date', dateType: 'dateOnly' },
    { name: 'LimitUsed', type: 'number', value: p => p.limitUsed, header: 'Limit used', format: v => share.format(v as number) },
    { name: 'Hedged', type: 'boolean', value: p => p.hedged },
    { name: 'Pnl', type: 'number', value: p => p.pnl, header: 'P&L', width: 132, format: v => money.format(v as number) },
];

// Both counts are yours to hold: the column menu asks, and what you hand back is what stands.
export default function PinnedEdgesMui(): ReactElement {
    const [left, setLeft] = useState(1);
    const [right, setRight] = useState(2);
    return (
        <>
            <MuiExGrid source={source} columns={columns} temporal={Temporal} viewportHeight={360} viewportWidth="stretch"
                pinnedColumnCount={left} onPinnedCountChanged={setLeft}
                pinnedTrailingColumnCount={right} onPinnedTrailingCountChanged={setRight} />
            <Typography variant="body2" sx={{ mt: 1.5 }}>{left} pinned at the left, {right} at the right.</Typography>
        </>
    );
}
