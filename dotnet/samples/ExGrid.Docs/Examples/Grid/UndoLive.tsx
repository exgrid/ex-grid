import { useState, type ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { orderColumns } from './BlotterOrders';
import { addOrder, cellChangedAt, history, onEdit, source, useUndoLiveDesk } from './UndoLiveDesk';

// Prices move while the desk types. Ctrl+Z takes back what was typed, and the order added by the button, in the order they
// were done; it leaves the prices alone.
export default function UndoLive(): ReactElement {
    const [live, setLive] = useState(true);
    const { canUndo, canRedo } = useUndoLiveDesk(live);
    return (
        <>
            <div className="bar">
                <button type="button" disabled={!canUndo} onClick={() => { void history.undo(); }}>Undo</button>
                <button type="button" disabled={!canRedo} onClick={() => { void history.redo(); }}>Redo</button>
                <button type="button" onClick={addOrder}>Add an order</button>
                <label><input type="checkbox" checked={live} onChange={event => { setLive(event.target.checked); }} /> Live prices</label>
            </div>
            <ExGrid source={source} columns={orderColumns} history={history} onEdit={onEdit} cellChangedAt={cellChangedAt}
                viewportHeight={300} viewportWidth="stretch" />
        </>
    );
}
