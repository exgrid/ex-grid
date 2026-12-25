import { useSyncExternalStore, type ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { orderColumns } from './BlotterOrders';
import { history, onEdit, onPaste, source, store } from './UndoStoreGrid';

// The store owns the orders and their history. The grid reports what was typed, shows what the store holds, and asks the
// store on Ctrl+Z, whether the last change came from the grid or from the button.
export default function UndoStore(): ReactElement {
    const { past, future } = useSyncExternalStore(store.subscribe, store.getState);
    return (
        <>
            <div className="bar">
                <button type="button" disabled={past.length === 0} onClick={() => { store.dispatch({ type: 'undo' }); }}>Undo</button>
                <button type="button" disabled={future.length === 0} onClick={() => { store.dispatch({ type: 'redo' }); }}>Redo</button>
                <button type="button" onClick={() => { store.dispatch({ type: 'halved' }); }}>Halve every quantity</button>
                <span>Versions before this one: {past.length}</span>
            </div>
            <ExGrid source={source} columns={orderColumns} history={history} onEdit={onEdit} onPaste={onPaste} viewportHeight={300} viewportWidth="stretch" />
        </>
    );
}
