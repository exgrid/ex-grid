import { useMemo, useState, type ReactElement } from 'react';
import { MuiExGrid } from '@ex-grid/mui';
import { columnsAt, firstWidths, source, widened, write } from './WrappedNotesParts';

// Notes on trades, wrapped in their column, each row as tall as its text (ADR-0872). The source counts the lines of every row,
// painted or not, from the widths of the font the grid paints in.
export default function WrappedNotesMui(): ReactElement {
    const [widths, setWidths] = useState(firstWidths);
    const columns = useMemo(() => columnsAt(widths), [widths]);
    return (
        <MuiExGrid source={source} columns={columns} onColumnWidthChanged={change => { setWidths(was => widened(was, change)); }} onEdit={write}
            viewportHeight={420} viewportWidth="stretch" />
    );
}
