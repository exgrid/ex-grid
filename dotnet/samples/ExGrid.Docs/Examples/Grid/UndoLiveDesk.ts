import { useEffect, useSyncExternalStore } from 'react';
import { GridSource, GridUndoStack, type CellChangedAt, type GridEditIntent } from '@ex-grid/core';
import { sampleOrders, typedInto, type BlotterOrder } from './BlotterOrders';
import { mulberry32 } from './Seeded';

// One stack for the whole page. The source records in it what the user writes through `replaceRow`, and live prices, handed
// over by `apply`, are never recorded. Kept with its source, outside the component.
export const history = new GridUndoStack();
export const source = GridSource.from(sampleOrders(), { rowKey: order => order.id, history });

/** When each cell last changed, so a moved price is marked and what the user wrote or took back is not. */
export const cellChangedAt = changeTimes();

function changeTimes(): CellChangedAt<BlotterOrder> {
    const { cellChangedAt: times } = source;
    if (times === undefined) throw new Error('A source with a Row Key offers a Change Highlight.');
    return times;
}

export function onEdit(edit: GridEditIntent<BlotterOrder>): void {
    source.replaceRow(edit.row, typedInto(edit.row, edit.column, edit.value));
}

let nextId = 9_001;

/** Adds an order at the end, which the grid had no part in, and records how to take it back: one Ctrl+Z order for both. */
export function addOrder(): void {
    const added: BlotterOrder = { id: nextId, instrument: 'UST 10Y', trader: 'You', quantity: 1_000, price: 98.4 };
    nextId += 1;
    source.apply({ added: [added] }, { by: 'user' });
    history.record({
        undo: () => { source.apply({ removedKeys: [added.id] }, { by: 'undo' }); },
        redo: () => { source.apply({ added: [added] }, { by: 'redo' }); },
    });
}

const next = mulberry32(20261224);

/** Moves the price of a third of the orders shown, as a feed sends them: whole rows, by key. */
function tick(): void {
    const changed = source.snapshot().window.filter(() => next() < 1 / 3)
        .map(order => ({ ...order, price: Math.round(order.price * (0.995 + next() * 0.01) * 100) / 100 }));
    source.apply({ changed });
}

/** The page's half: the feed while `live`, and what the buttons can do now. */
export function useUndoLiveDesk(live: boolean) {
    useEffect(() => {
        if (!live) return undefined;
        const timer = setInterval(tick, 800);
        return () => { clearInterval(timer); };
    }, [live]);
    const canUndo = useSyncExternalStore(history.subscribe, () => history.canUndo);
    const canRedo = useSyncExternalStore(history.subscribe, () => history.canRedo);
    return { canUndo, canRedo };
}
