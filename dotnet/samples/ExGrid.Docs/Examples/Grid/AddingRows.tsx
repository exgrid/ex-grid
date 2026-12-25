import { useState, type ReactElement } from 'react';
import { GridSource, GridUndoStack } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { columns, sampleOrders, useOrderBook } from './OrderBook';

export default function AddingRows(): ReactElement {
    const [history] = useState(() => new GridUndoStack());
    const book = useOrderBook(() => GridSource.from(sampleOrders(), { rowKey: order => order.id, history }));
    return (
        <ExGrid source={book.source} columns={columns} pinnedColumnCount={1} viewportHeight={320} viewportWidth="stretch"
            history={history} onEdit={book.onEdit} onInsertRows={book.onInsertRows} onDeleteRows={book.onDeleteRows} />
    );
}
