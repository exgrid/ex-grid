import type { ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { columns, useOrderBook } from './OrderBook';

export default function AddingRows(): ReactElement {
    const book = useOrderBook();
    return (
        <ExGrid source={book.source} columns={columns} pinnedColumnCount={1} viewportHeight={320} viewportWidth="stretch"
            onEdit={book.onEdit} onInsertRows={book.onInsertRows} onDeleteRows={book.onDeleteRows} />
    );
}
