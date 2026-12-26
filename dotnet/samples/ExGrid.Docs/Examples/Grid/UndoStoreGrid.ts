import { GridSource, type GridEditIntent, type GridHistory, type GridPasteIntent } from '@ex-grid/core';
import { orderColumns, type BlotterOrder } from './BlotterOrders';
import { createOrderStore, type TypedCell } from './OrderStore';
import { typedWholeNumber } from './TypedNumber';

export const store = createOrderStore();

// The store owns the orders. The grid's source is handed each version of them, and `by` says whose the change is: the user's
// own reaches the grid at once and unmarked, and an undo shows the cells it put back.
export const source = GridSource.from(store.getState().present, { rowKey: order => order.id });
store.subscribe(() => {
    const { present, by } = store.getState();
    source.replaceAll(present, { by });
});

// The store's history, as the grid asks for one. The source is given none: it would be a second history beside the store's.
export const history: GridHistory = {
    get canUndo() { return store.getState().past.length > 0; },
    get canRedo() { return store.getState().future.length > 0; },
    undo: () => { store.dispatch({ type: 'undo' }); },
    redo: () => { store.dispatch({ type: 'redo' }); },
};

export function onEdit({ row, column, value }: GridEditIntent<BlotterOrder>): void {
    store.dispatch({ type: 'typed', cells: [{ id: row.id, column, text: value }] });
}

// Ctrl+V, Ctrl+D, Ctrl+R and Ctrl+Enter: every cell in one action, so the store makes one version of it.
export function onPaste(paste: GridPasteIntent): void {
    const { window, windowStart } = source.snapshot();
    const cells = new Map<string, TypedCell>();
    for (const { topRow, leftColumn, rowCount, columnCount } of paste.plan.targets) {
        for (let row = topRow; row < topRow + rowCount; row++) {
            for (let column = leftColumn; column < leftColumn + columnCount; column++) {
                const order = window[row - windowStart];
                const name = orderColumns[column]?.name;
                if (order === undefined || name === undefined) throw new RangeError(`There is no cell ${String(row)}, ${String(column)}.`);
                cells.set(`${String(row)}:${String(column)}`, { id: order.id, column: name, text: paste.valueFor({ row, column }) });
            }
        }
    }
    const typed = [...cells.values()];
    if (typed.some(({ column, text }) => column === 'Quantity' && typedWholeNumber(text) === undefined)) {
        paste.refuse();
        return;
    }
    store.dispatch({ type: 'typed', cells: typed });
}
