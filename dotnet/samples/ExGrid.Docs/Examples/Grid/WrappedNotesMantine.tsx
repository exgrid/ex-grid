import { useMemo, useState, type ReactElement } from 'react';
import { MantineExGrid } from '@ex-grid/mantine';
import { columnsAt, firstWidths, source, widened, write } from './WrappedNotesParts';

// Notes on trades, wrapped in their column, each row as tall as its text (ADR-0872). The source counts the lines of every row,
// painted or not, from the widths of the font the grid paints in.
export default function WrappedNotesMantine(): ReactElement {
    const [widths, setWidths] = useState(firstWidths);
    const columns = useMemo(() => columnsAt(widths), [widths]);
    return (
        <MantineExGrid withBorder source={source} columns={columns} onColumnWidthChanged={change => { setWidths(was => widened(was, change)); }} onEdit={write}
            viewportHeight={420} viewportWidth="stretch" />
    );
}
