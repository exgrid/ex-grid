import { useCallback, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { GridSource, type GridColumn, type GridEditIntent, type GridRefusal } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { DemoNav } from '../demo-nav';

/** An order whose cells are written through the editors of their columns, as ColumnEditors.razor makes them. */
interface Order {
    readonly id: number;
    readonly side: string | null;
    readonly venue: string | null;
    readonly quantity: number | null;
    readonly live: boolean | null;
    readonly settles: Temporal.PlainDate | null;
    readonly filled: boolean;
}

const orders = (): Order[] => [
    { id: 1, side: 'Buy', venue: 'CME', quantity: 5000, live: true, settles: Temporal.PlainDate.from('2026-12-24'), filled: false },
    { id: 2, side: 'Sell', venue: 'Eurex', quantity: 2500, live: false, settles: null, filled: false },
    { id: 3, side: 'Buy', venue: 'Tradeweb', quantity: 1200, live: false, settles: null, filled: true },
    ...[4, 5, 6, 7, 8].map(id => ({ id, side: null, venue: null, quantity: null, live: null, settles: null, filled: false })),
];

// An odd order trades on two venues and an even one on three, answered as a server would answer: later.
const venuesOf = (order: Order): Promise<readonly string[]> =>
    Promise.resolve(order.id % 2 === 1 ? ['CBOE', 'CME'] : ['BGC', 'Eurex', 'Tradeweb']);

// Held once, never rebuilt per render: a new array would paint every row again (ADR-0003).
const columns: readonly GridColumn<Order>[] = Object.freeze([
    { name: 'Id', type: 'number', value: (o: Order) => o.id, width: 60, align: 'left' },
    { name: 'Side', type: 'text', value: (o: Order) => o.side, width: 130, editable: true, editor: { kind: 'choice', choices: ['Buy', 'Sell', 'Sell short', 'Buy to cover'] } },
    { name: 'Venue', type: 'text', value: (o: Order) => o.venue, width: 130, editable: true, editor: { kind: 'choice', choices: venuesOf } },
    { name: 'Quantity', type: 'number', value: (o: Order) => o.quantity, width: 110, editable: true, editor: { kind: 'number', min: 100, max: 10_000, step: 100 } },
    { name: 'Live', type: 'boolean', value: (o: Order) => o.live, width: 80, editable: (o: Order) => !o.filled, editor: { kind: 'checkbox' } },
    { name: 'Settles', type: 'date', dateType: 'dateOnly', value: (o: Order) => o.settles, width: 130, editable: true, editor: { kind: 'date' } },
] satisfies GridColumn<Order>[]);

const fields = { Side: 'side', Venue: 'venue', Quantity: 'quantity', Live: 'live', Settles: 'settles' } as const;

// The value the intent carries, with its type, written as the Blazor page writes C#'s, so one spec reads both.
const said = (read: unknown): string => (read === null ? 'blank' : read instanceof Temporal.PlainDate ? `day ${read.toString()}` : `${typeof read} ${String(read)}`);

export function ColumnEditors(): ReactElement {
    const [source] = useState(() => GridSource.from(orders()));
    const [editStatus, setEditStatus] = useState('—');
    const [refusedStatus, setRefusedStatus] = useState('—');

    const onEdit = useCallback((edit: GridEditIntent<Order>) => {
        source.replaceRow(edit.row, { ...edit.row, [fields[edit.column as keyof typeof fields]]: edit.read });
        setEditStatus(`${String(edit.row.id)} ${edit.column} ${said(edit.read)}`);
    }, [source]);

    const onRefused = useCallback((refusal: GridRefusal<Order>) => { setRefusedStatus(refusal.kind); }, []);

    return (
        <>
            <DemoNav route="column-editors" />
            <h1>Column editors</h1>
            <p>
                Each editable column says how its cells are written (ADR-0850): a side from a list, a venue from a list its
                row decides and a promise answers, a quantity between 100 and 10,000 in steps of 100, a checkbox and a day from a calendar. The page
                writes the value it is handed and parses no text. Order 3 is filled, and its checkbox takes no press.
            </p>
            <p className="demo-status">
                <span id="edit-status">Edited: {editStatus}</span>
                <span id="refused-status">Refused: {refusedStatus}</span>
            </p>
            <ExGrid source={source} columns={columns} onEdit={onEdit} onRefused={onRefused} rowHeight={28} viewportHeight={300} viewportWidth={690} temporal={Temporal} />
        </>
    );
}
