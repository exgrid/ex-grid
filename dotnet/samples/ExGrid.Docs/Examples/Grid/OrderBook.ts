import { useCallback, useState } from 'react';
import type { GridColumn, GridDeleteRowsIntent, GridEditIntent, GridInsertRowsIntent, InMemoryGridSource } from '@ex-grid/core';
import { typedNumber, typedWholeNumber } from './TypedNumber';

/** An order being entered: a new one has only its id. */
export interface Order {
    readonly id: number;
    readonly instrument?: string;
    readonly trader?: string;
    readonly quantity?: number;
    readonly price?: number;
}

const instruments = ['UST 10Y', 'Bund 5Y', 'Gilt 30Y', 'JGB 10Y', 'iTraxx Main', 'CDX IG'];
const traders = ['Ishikawa', 'Novak', 'Osei', 'Laurent'];
const whole = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const columns: readonly GridColumn<Order>[] = [
    { name: 'Id', type: 'number', value: o => o.id, width: 80, align: 'left' },
    { name: 'Instrument', type: 'text', value: o => o.instrument, width: 150, editable: true },
    { name: 'Trader', type: 'text', value: o => o.trader, width: 130, editable: true },
    { name: 'Quantity', type: 'number', value: o => o.quantity, width: 120, editable: true, format: v => whole.format(v as number) },
    { name: 'Price', type: 'number', value: o => o.price, width: 110, editable: true, format: v => money.format(v as number) },
];

function edited(order: Order, column: string, text: string): Order | undefined {
    switch (column) {
        case 'Instrument': return { ...order, instrument: text };
        case 'Trader': return { ...order, trader: text };
        case 'Quantity': { const quantity = typedWholeNumber(text); return quantity === undefined ? undefined : { ...order, quantity }; }
        case 'Price': { const price = typedNumber(text); return price === undefined ? undefined : { ...order, price }; }
        default: return undefined;
    }
}

/** Twenty orders, the same on every call. */
export const sampleOrders = (): readonly Order[] => Array.from({ length: 20 }, (_, i): Order => ({
    id: i + 1, instrument: instruments[i % 6]!, trader: traders[i % 4]!, quantity: (i % 7 + 1) * 5_000, price: 95 + (i * 37 % 90) / 10,
}));

/** The source, and what the grid asks for as rows are added, deleted and typed in. */
export function useOrderBook<Source extends InMemoryGridSource<Order>>(makeSource: () => Source): {
    readonly source: Source;
    readonly onInsertRows: (intent: GridInsertRowsIntent<Order>) => void;
    readonly onDeleteRows: (intent: GridDeleteRowsIntent) => void;
    readonly onEdit: (edit: GridEditIntent<Order>) => void;
} {
    const [book] = useState(() => ({
        next: 21,
        source: makeSource(),
    }));

    // The key is made here, so the row can be told from every other before a server has seen it.
    const onInsertRows = useCallback((intent: GridInsertRowsIntent<Order>) => {
        const added = Array.from({ length: intent.count }, (): Order => ({ id: book.next++ }));
        book.source.insertRows(added, intent.side === 'above' ? { before: intent.beside } : { after: intent.beside });
        intent.added(added);
    }, [book]);

    // Ask the user first here, if your rows are worth asking about, and call `deleted` only once they have gone.
    const onDeleteRows = useCallback((intent: GridDeleteRowsIntent) => {
        book.source.deleteRows(book.source.ownRowsAt(intent.ranges, intent.rowSequenceVersion));
        intent.deleted();
    }, [book]);

    const onEdit = useCallback((edit: GridEditIntent<Order>) => {
        const after = edited(edit.row, edit.column, edit.value);
        if (after === undefined) edit.refuse(`'${edit.value}' is not a number`);
        else book.source.replaceRow(edit.row, after);
    }, [book]);

    return { source: book.source, onInsertRows, onDeleteRows, onEdit };
}
