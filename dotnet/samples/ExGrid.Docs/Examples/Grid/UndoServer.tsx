import type { ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { orderColumns } from './BlotterOrders';
import { cellChangedAt, history, source, useUndoServerDesk } from './UndoServerDesk';

// 100,000 orders on a server, and an undo for each write it took. The grid holds the rows around the ones on screen.
export default function UndoServer(): ReactElement {
    const { canUndo, canRedo, refused, typedIn, onEdit, halve, writeElsewhere } = useUndoServerDesk();
    return (
        <>
            <div className="bar">
                <button type="button" disabled={!canUndo} onClick={() => { void history.undo(); }}>Undo</button>
                <button type="button" disabled={!canRedo} onClick={() => { void history.redo(); }}>Redo</button>
                <button type="button" onClick={() => { void halve(); }}>Halve every quantity</button>
                <button type="button" disabled={typedIn === undefined} onClick={writeElsewhere}>Somebody else edits that order</button>
                <span>{refused}</span>
            </div>
            <ExGrid source={source} columns={orderColumns} history={history} onEdit={onEdit} cellChangedAt={cellChangedAt}
                viewportHeight={300} viewportWidth="stretch" />
        </>
    );
}
