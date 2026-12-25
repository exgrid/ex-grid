import { useState, type ReactElement } from 'react';
import { GridSource, GridUndoStack } from '@ex-grid/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { columns, sampleOrders, useOrderBook } from './OrderBook';

export default function AddingRowsMantine(): ReactElement {
    const [history] = useState(() => new GridUndoStack());
    const book = useOrderBook(() => GridSource.from(sampleOrders(), { rowKey: order => order.id, history }));
    return (
        <MantineExGrid withBorder source={book.source} columns={columns} pinnedColumnCount={1} viewportHeight={320} viewportWidth="stretch"
            history={history} onEdit={book.onEdit} onInsertRows={book.onInsertRows} onDeleteRows={book.onDeleteRows} />
    );
}
