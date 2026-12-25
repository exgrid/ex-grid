import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { GridSource, type GridColumn } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { sampleTrades, type Trade } from './Trades';

const source = GridSource.from(sampleTrades(200).map((trade, i) => ({ ...trade, tradeDate: Temporal.Now.plainDateISO().add({ days: 30 - i }) })));
const notional = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

const columns: readonly GridColumn<Trade>[] = [
    { name: 'Id', type: 'number', value: t => t.id },
    { name: 'TradeDate', type: 'date', value: t => t.tradeDate, header: 'Trade date', dateType: 'dateOnly' },
    { name: 'Book', type: 'text', value: t => t.book, filterUi: 'valueList' },
    { name: 'Instrument', type: 'text', value: t => t.instrument, filterUi: 'both' },
    { name: 'Notional', type: 'number', value: t => t.notional, format: v => notional.format(v as number) },
];

// The trades run from five months ago to a month from now, whatever day you read this.
export default function ConditionBuilder(): ReactElement {
    return <ExGrid source={source} columns={columns} showSearchBox showFilterBuilder temporal={Temporal} viewportHeight={360} viewportWidth="stretch" />;
}
