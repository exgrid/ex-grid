import { useCallback, useState } from 'react';
import { GridSource, type GridColumn, type GridEditIntent } from '@ex-grid/core';

/** An order on a desk's ticket. A filled one takes no more changes to whether it is live. */
interface DeskOrder {
    readonly id: number;
    readonly instrument: string;
    readonly side: string | null;
    readonly venue: string | null;
    readonly quantity: number | null;
    readonly limit: number | null;
    readonly live: boolean | null;
    readonly filled?: boolean;
}

const blank = { side: null, venue: null, quantity: null, limit: null, live: null };
const orders: readonly DeskOrder[] = [
    { id: 1, instrument: 'UST 10Y', side: 'Buy', venue: 'BrokerTec', quantity: 5000, limit: 98.52, live: true },
    { id: 2, instrument: 'Bund 5Y', side: 'Sell', venue: 'Eurex', quantity: 2500, limit: 101.07, live: false },
    { id: 3, instrument: 'Gilt 30Y', side: 'Buy', venue: 'Tradeweb', quantity: 1200, limit: 87.4, live: false, filled: true },
    { id: 4, instrument: 'ES Mar', side: 'Sell short', venue: 'CME', quantity: 300, limit: 6012.25, live: true },
    { id: 5, instrument: 'CDX IG', side: 'Buy to cover', venue: 'Bloomberg', quantity: 3000, limit: 52.1, live: true },
    { id: 6, instrument: 'SPX Dec', ...blank },
    { id: 7, instrument: 'UST 2Y', ...blank },
    { id: 8, instrument: 'JGB 10Y', ...blank },
];

function venuesOf(order: DeskOrder): readonly string[] {
    switch (order.instrument) {
        case 'ES Mar': case 'SPX Dec': return ['CBOE', 'CME'];
        case 'Bund 5Y': case 'Gilt 30Y': return ['BGC', 'Eurex', 'Tradeweb'];
        default: return ['Bloomberg', 'BrokerTec', 'MarketAxess', 'Tradeweb'];
    }
}

const whole = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const columns: readonly GridColumn<DeskOrder>[] = [
    { name: 'Id', type: 'number', value: o => o.id, width: 60, align: 'left' },
    { name: 'Instrument', type: 'text', value: o => o.instrument, width: 130 },
    // The same choices on every row.
    { name: 'Side', type: 'text', value: o => o.side, width: 130, editable: true,
        editor: { kind: 'choice', choices: ['Buy', 'Sell', 'Sell short', 'Buy to cover'] } },
    // Choices that depend on the row, asked as its edit opens: this could as well answer a promise.
    { name: 'Venue', type: 'text', value: o => o.venue, width: 130, editable: true, editor: { kind: 'choice', choices: venuesOf } },
    { name: 'Quantity', type: 'number', value: o => o.quantity, width: 110, editable: true, format: v => whole.format(v as number),
        editor: { kind: 'number', min: 100, max: 10_000, step: 100 } },
    { name: 'Limit', type: 'number', value: o => o.limit, width: 110, editable: true, format: v => money.format(v as number),
        editor: { kind: 'number', min: 0, step: 0.01 } },
    // A filled order's checkbox takes no press.
    { name: 'Live', type: 'boolean', value: o => o.live, width: 80, editable: o => o.filled !== true, editor: { kind: 'checkbox' } },
];

const fields = { Side: 'side', Venue: 'venue', Quantity: 'quantity', Limit: 'limit', Live: 'live' } as const;

/** The ticket the three Chromes show: its source, its columns, and what an edit does to it. */
export function useColumnEditors() {
    const [source] = useState(() => GridSource.from(orders));
    const [message, setMessage] = useState('Press F2 or double-click a side, a venue, a quantity or a limit, or press a checkbox.');

    // The text was read and judged by the column's editor already: `read` is the value, or null for a Blank.
    const onEdit = useCallback((edit: GridEditIntent<DeskOrder>) => {
        if (edit.column === 'Quantity' && edit.read !== null && !Number.isInteger(Number(edit.read))) {
            edit.refuse('A quantity is a whole number.');
            return;
        }
        source.replaceRow(edit.row, { ...edit.row, [fields[edit.column as keyof typeof fields]]: edit.read });
        setMessage(`Order ${String(edit.row.id)}: ${edit.column} is ${edit.read === null ? 'blank' : String(edit.read)}.`);
    }, [source]);

    return { source, columns, message, onEdit };
}
