import { useState, type ReactElement } from 'react';
import { GridSource, type GridColumn, type GridEditIntent, type GridRowToggled } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { DemoNav } from '../demo-nav';

/** An order. Every tenth has no panel; of the others, an even one's holds a form and an odd one's a grid of its fills. */
interface Order {
    readonly id: number;
    readonly book: string;
}

interface Fill {
    readonly id: number;
    readonly quantity: number;
}

const books = ['Credit', 'FX', 'Rates'];
const formPx = 96;
const fillsPx = 160;

const makeSource = () => GridSource.from(
    Array.from({ length: 10_000 }, (_, at): Order => ({ id: at + 1, book: `${String(books[at % 3])} ${String((at % 7) + 1)}` })),
    {
        rowKey: order => order.id,
        rowPanels: { heightOf: ({ id }) => (id % 10 === 0 ? undefined : id % 2 === 0 ? formPx : fillsPx), openKeys: [2, 3] },
    });

// Held once, never rebuilt per render: a new array would paint every row again (ADR-0003).
const columns: readonly GridColumn<Order>[] = Object.freeze([
    { name: 'Order', type: 'text', value: (o: Order) => `Order ${String(o.id)}`, width: 130 },
    { name: 'Book', type: 'text', value: (o: Order) => o.book, width: 130, editable: true },
    ...Array.from({ length: 6 }, (_, at): GridColumn<Order> => ({ name: `Leg ${String(at + 1)}`, type: 'number', value: o => o.id * (at + 1), width: 120 })),
] satisfies GridColumn<Order>[]);

const fillColumns: readonly GridColumn<Fill>[] = Object.freeze([
    { name: 'Fill', type: 'number', value: (f: Fill) => f.id, width: 70 },
    { name: 'Quantity', type: 'number', value: (f: Fill) => f.quantity, width: 110 },
] satisfies GridColumn<Fill>[]);

function Fills({ order }: { readonly order: Order }): ReactElement {
    const [fills] = useState(() => Array.from({ length: 4 }, (_, at): Fill => ({ id: at + 1, quantity: order.id * 100 + at })));
    return (
        <ExGrid rows={fills} columns={fillColumns} ariaLabel={`Fills of order ${String(order.id)}`} rowHeight={24} headerHeight={28}
            viewportHeight={126} viewportWidth={182} showSelectionSummary={false} />
    );
}

function Form({ order, onConfirm }: { readonly order: Order; readonly onConfirm: (said: string) => void }): ReactElement {
    const [note, setNote] = useState('');
    return (
        <div>
            <p style={{ margin: '0 0 8px' }}>Order {order.id} in {order.book}</p>
            <input aria-label="Note" value={note} onChange={event => { setNote(event.target.value); }} />{' '}
            <button type="button" onClick={() => { onConfirm(`Order ${String(order.id)}: ${note}`); }}>Confirm</button>
        </div>
    );
}

/** Row Panels (ADR-0876): room under a row that the page fills, with a form or with a grid of its own. */
export function RowPanelsPage(): ReactElement {
    const [source] = useState(makeSource);
    const [heard, setHeard] = useState('nothing');
    const toggled = ({ row, open }: GridRowToggled<Order>): void => { source.rowPanels.setOpen(row, open); };
    const write = ({ row, value }: GridEditIntent<Order>): void => { source.replaceRow(row, { ...row, book: value }); };
    return (
        <>
            <DemoNav route="row-panels" />
            <h1>Row Panels</h1>
            <p>
                Ten thousand orders, each with room under its row for what belongs to it: a form under an even one, the fills in a grid
                of their own under an odd one, nothing under every tenth (ADR-0876). Press a toggle, or Space on its cell. F6 goes
                into the panel of the row you are on, and Shift+F6 comes back.
            </p>
            <p className="demo-status">
                <button id="open-all" type="button" onClick={() => { source.rowPanels.openAll(); }}>Open all</button>{' '}
                <button id="close-all" type="button" onClick={() => { source.rowPanels.closeAll(); }}>Close all</button>{' '}
                <span id="confirmed" role="status">Confirmed: {heard}</span>
            </p>
            <ExGrid source={source} columns={columns} ariaLabel="Orders" rowHeadings={at => String(at + 1)} pinnedColumnCount={1} onEdit={write}
                rowToggleColumn="Order" rowOpen={source.rowPanels.isOpen} onRowToggled={toggled}
                rowPanel={order => (order.id % 2 === 0 ? <Form order={order} onConfirm={setHeard} /> : <Fills order={order} />)}
                rowHeight={28} viewportHeight={420} viewportWidth={620} />
        </>
    );
}
