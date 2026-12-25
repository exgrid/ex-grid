import { useMemo, useState, type ReactElement } from 'react';
import {
    GridSource, type ColumnChoice, type ColumnsChosen, type GridColumn, type GridDeleteRowsIntent, type GridEditIntent, type GridInsertRowsIntent,
} from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { DemoNav } from '../demo-nav';

/** A trade looked for by any of its columns, as Search.razor makes them. */
interface Trade {
    readonly id: number;
    readonly book: string;
    readonly trader: string;
    readonly notional: number;
}

const books = ['Rates', 'Credit', 'FX', 'Equities'] as const;
const traders = ['Novak', 'Osei', 'Laurent'] as const;
const trades = Array.from({ length: 1200 }, (_, i): Trade => ({
    id: i + 1, book: books[i % 4] as string, trader: traders[i % 3] as string, notional: (i + 1) * 1000,
}));

const notional = new Intl.NumberFormat('en-US');

// Held once, never rebuilt per render: a new array would paint every row again (ADR-0003).
const columns: readonly GridColumn<Trade>[] = Object.freeze([
    { name: 'Id', type: 'number', value: (t: Trade) => t.id, width: 80 },
    { name: 'Book', type: 'text', value: (t: Trade) => t.book, width: 130 },
    { name: 'Trader', type: 'text', value: (t: Trade) => t.trader, width: 130 },
    { name: 'Notional', type: 'number', value: (t: Trade) => t.notional, width: 130, format: (v: unknown) => notional.format(v as number) },
] satisfies GridColumn<Trade>[]);

// Notional too narrow for its header and its figures (ADR-0859).
const cutColumns = Object.freeze(columns.map(column => column.name === 'Notional' ? { ...column, header: 'Notional in euros', width: 44 } : column));

const declared = (name: string): GridColumn<Trade> => columns.find(column => column.name === name) as GridColumn<Trade>;

export function Search(): ReactElement {
    // `/search?choices` names every column to the Column Panel, Trader hidden (ADR-0856).
    const choosing = new URLSearchParams(window.location.search).has('choices');
    const [view, setView] = useState<ColumnsChosen>({ columns: ['Id', 'Book', 'Notional'], order: columns.map(column => column.name), pinnedCount: 1 });
    const chosen = useMemo(() => ({
        columns: view.columns.map(declared), pinnedColumnCount: view.pinnedCount, onColumnsChosen: setView,
        columnChoices: view.order.map((name): ColumnChoice => ({ name, required: name === 'Id' })),
    }), [view]);
    // `/search?edges` pins Id at the left and Notional at the right in a box too narrow for the four (ADR-0857).
    const edged = new URLSearchParams(window.location.search).has('edges');
    const [trailing, setTrailing] = useState(1);
    const edges = { columns, pinnedColumnCount: 1, pinnedTrailingColumnCount: trailing, onPinnedTrailingCountChanged: setTrailing };
    const [source] = useState(() => GridSource.from(trades));
    // `/search?edits` takes rows added and deleted, and a Book typed (ADR-0858).
    const edits = new URLSearchParams(window.location.search).has('edits');
    const [writes] = useState(() => {
        let next = trades.length + 1;
        return {
            columns: columns.map(column => column.name === 'Book' ? { ...column, editable: true } : column),
            onEdit: (edit: GridEditIntent<Trade>) => { source.replaceRow(edit.row, { ...edit.row, book: edit.value }); },
            // Answered a moment later, as over a connection.
            onInsertRows: async (intent: GridInsertRowsIntent<Trade>) => {
                await new Promise(resolve => { setTimeout(resolve, 100); });
                const added = Array.from({ length: intent.count }, (): Trade => ({ id: next++, book: 'New', trader: '', notional: 0 }));
                source.insertRows(added, intent.side === 'above' ? { before: intent.beside } : { after: intent.beside });
                intent.added(added);
            },
            onDeleteRows: (intent: GridDeleteRowsIntent) => {
                source.deleteRows(source.ownRowsAt(intent.ranges, intent.rowSequenceVersion));
                intent.deleted();
            },
        };
    });
    // `/search?cut` shows them, and says when no row is left (ADR-0859).
    const cut = new URLSearchParams(window.location.search).has('cut');
    // `/search?conditions` shows the Filter Builder too, whose button stands between the box and the grid (ADR-0855).
    const conditions = new URLSearchParams(window.location.search).has('conditions');
    return (
        <>
            <DemoNav route="search" />
            <h1>Search</h1>
            <p>One field above the header narrows the rows to those that hold every word typed, in any column shown (ADR-0852), and one under each header holds its column's condition (ADR-0853).</p>
            <ExGrid source={source} showSearchBox showFilterRow showFilterBuilder={conditions} rowHeight={28} viewportHeight={360} viewportWidth={edged ? 360 : 560} showEmptyMessage={cut}
                {...(choosing ? chosen : edged ? edges : edits ? writes : { columns: cut ? cutColumns : columns })} />
        </>
    );
}
