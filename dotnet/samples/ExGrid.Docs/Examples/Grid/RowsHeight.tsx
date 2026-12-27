import type { ReactElement } from 'react';
import { GridSource, type GridColumn } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { sampleTrades, type Trade } from './Trades';

const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: t => t.book },
    { name: 'Trader', type: 'text', value: t => t.trader },
    { name: 'Instrument', type: 'text', value: t => t.instrument },
    { name: 'Notional', type: 'number', value: t => t.notional, format: v => (v as number).toLocaleString('en-US') },
    { name: 'Price', type: 'number', value: t => t.price, format: v => (v as number).toFixed(3) },
];

const source = GridSource.from(sampleTrades(3), { rowKey: t => t.id });
const show = (count: number): void => { source.replaceAll(sampleTrades(count)); };

export default function RowsHeight(): ReactElement {
    return (
        <>
            {[3, 8, 60].map(count => (
                <button key={count} type="button" style={{ marginRight: '8px' }} onClick={() => { show(count); }}>{count} trades</button>
            ))}
            <div style={{ margin: '12px 0' }}>
                <ExGrid source={source} columns={columns} viewportHeight={{ rowsUpTo: 360 }} viewportWidth="stretch" />
            </div>
            <p>What stands under the grid follows its last row.</p>
        </>
    );
}
