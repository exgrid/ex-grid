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
    { name: 'TradeDate', type: 'date', value: t => t.tradeDate, header: 'Trade date', dateType: 'dateOnly' },
];

// showEmptyMessage: a search that leaves no row is said, with a button that clears it.
export default function NoRowLeftMantine(): ReactElement {
    return <MantineExGrid withBorder source={source} columns={columns} showSearchBox showEmptyMessage temporal={Temporal} viewportHeight={360} viewportWidth="stretch" />;
}
