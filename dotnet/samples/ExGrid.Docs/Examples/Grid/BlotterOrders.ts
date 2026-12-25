import type { EditVerdict, GridColumn } from '@ex-grid/core';
import { samplePositions } from './Positions';
import { typedWholeNumber } from './TypedNumber';

/** An order on a desk, as the undo Examples show it: the desk writes the trader and the quantity, a market the price. */
export interface BlotterOrder {
    readonly id: number;
    readonly instrument: string;
    readonly trader: string;
    readonly quantity: number;
    readonly price: number;
}

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const wholeNumber = (_: BlotterOrder, text: string): EditVerdict =>
    typedWholeNumber(text) === undefined ? { kind: 'reject', message: `'${text}' is not a whole number` } : { kind: 'accept' };

// The value is worked out in the column, never kept in the row: kept there, it would move with every price, and an undo
// would find a figure the user never wrote standing in its way.
export const orderColumns: readonly GridColumn<BlotterOrder>[] = [
    { name: 'Id', type: 'number', value: o => o.id, width: 84, align: 'left' },
    { name: 'Instrument', type: 'text', value: o => o.instrument, width: 120 },
    { name: 'Trader', type: 'text', value: o => o.trader, width: 120, editable: true },
    { name: 'Quantity', type: 'number', value: o => o.quantity, width: 130, editable: true, validate: wholeNumber, format: v => whole.format(v as number) },
    { name: 'Price', type: 'number', value: o => o.price, width: 100, format: v => money.format(v as number) },
    { name: 'Value', type: 'number', value: o => o.quantity * o.price, width: 140, format: v => whole.format(v as number) },
];

/** `count` invented orders, the same on every call. */
export function sampleOrders(count = 200): BlotterOrder[] {
    return samplePositions(count).map(({ id, instrument, trader, quantity, price }) => ({ id, instrument, trader, quantity: Math.abs(quantity), price }));
}

/** The order with what was typed into one of its cells: a new object, which is what repaints the row. */
export function typedInto(order: BlotterOrder, column: string, text: string): BlotterOrder {
    if (column === 'Trader') return { ...order, trader: text };
    const quantity = typedWholeNumber(text);
    if (column !== 'Quantity' || quantity === undefined) throw new Error(`'${text}' cannot be written in ${column}.`);
    return { ...order, quantity };
}
