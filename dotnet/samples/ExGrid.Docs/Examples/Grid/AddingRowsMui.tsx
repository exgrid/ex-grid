import type { ReactElement } from 'react';
import { MuiExGrid } from '@ex-grid/mui';
import { columns, useOrderBook } from './OrderBook';

export default function AddingRowsMui(): ReactElement {
    const book = useOrderBook();
    return (
        <MuiExGrid source={book.source} columns={columns} pinnedColumnCount={1} viewportHeight={320} viewportWidth="stretch"
            onEdit={book.onEdit} onInsertRows={book.onInsertRows} onDeleteRows={book.onDeleteRows} />
    );
}
