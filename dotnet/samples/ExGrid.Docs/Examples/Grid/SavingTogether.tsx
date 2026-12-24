import type { ReactElement } from 'react';
import { GridSource } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { columns, sampleOrders, useOrderBook } from './OrderBook';
import { useSaving } from './SavedOrders';

export default function SavingTogether(): ReactElement {
    const book = useOrderBook(() => GridSource.from(sampleOrders(), { rowKey: order => order.id, trackUnsaved: true }));
    const { grid, current, said, saving, save, discard } = useSaving(book.source);
    return (
        <>
            <div className="bar">
                <button type="button" disabled={saving} onClick={() => { void save(); }}>Save</button>
                <button type="button" disabled={saving || current.count === 0} onClick={discard}>Discard</button>
                <span role="status">{said}</span>
            </div>
            <ExGrid ref={grid} source={book.source} columns={columns} cellState={book.source.unsaved.cellState} pinnedColumnCount={1}
                viewportHeight={320} viewportWidth="stretch" onEdit={book.onEdit} onInsertRows={book.onInsertRows} onDeleteRows={book.onDeleteRows} />
        </>
    );
}
