import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { GridSource, type GridColumn } from '@ex-grid/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { sampleTrades, type Trade } from './Trades';

const source = GridSource.from(sampleTrades(2_000));
const notional = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

const columns: readonly GridColumn<Trade>[] = [
    { name: 'Id', type: 'number', value: t => t.id },
    { name: 'Book', type: 'text', value: t => t.book, filterUi: 'valueList' },
    { name: 'Trader', type: 'text', value: t => t.trader, filterUi: 'valueList' },
    { name: 'Instrument', type: 'text', value: t => t.instrument, filterUi: 'both' },
    { name: 'Currency', type: 'text', value: t => t.currency, filterUi: 'valueList' },
    { name: 'Notional', type: 'number', value: t => t.notional, format: v => notional.format(v as number) },
    { name: 'Confirmed', type: 'boolean', value: t => t.confirmed, format: v => (v === true ? 'Yes' : 'No') },
    { name: 'TradeDate', type: 'date', value: t => t.tradeDate, header: 'Trade date', dateType: 'dateOnly' },
];

// showFilterRow: a field under each header holds its column's condition.
export default function FilterRowMantine(): ReactElement {
    return <MantineExGrid withBorder source={source} columns={columns} showFilterRow temporal={Temporal} viewportHeight={360} viewportWidth="stretch" />;
}
