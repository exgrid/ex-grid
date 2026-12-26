import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { GridSource, type GridColumn } from '@ex-grid/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { sampleTrades, type Trade } from './Trades';

const source = GridSource.from(sampleTrades(2_000));
const notional = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

const columns: readonly GridColumn<Trade>[] = [
    { name: 'Id', type: 'number', value: t => t.id },
    { name: 'Description', type: 'text', value: t => `${t.instrument} for the ${t.book} book, agreed by ${t.trader} on ${day.format(new Date(t.tradeDate.toString()))}`, width: 180 },
    { name: 'Currency', type: 'text', value: t => t.currency },
    { name: 'Notional', type: 'number', value: t => t.notional, width: 70, format: v => notional.format(v as number) },
    { name: 'Price', type: 'number', value: t => t.price, header: 'Price agreed with the counterparty', width: 130 },
];

// Nothing to turn on: rest the pointer on a cell or a header that is cut.
export default function ReadingCutTextMantine(): ReactElement {
    return <MantineExGrid withBorder source={source} columns={columns} temporal={Temporal} viewportHeight={360} viewportWidth="stretch" />;
}
