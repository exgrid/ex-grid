import { useCallback, useState, useSyncExternalStore, type ReactElement } from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { GridSource, GridUndoStack, type GridColumn, type GridEditIntent, type GridReplaceRequest, type GridReplaceResult, type GridReplaceWrite } from '@ex-grid/core';
import { MuiExGrid } from '@ex-grid/mui';
import { sampleTrades, type Trade } from './Trades';

// The source records in it what it writes: an edit, or a whole Replace All, is one step, so one Ctrl+Z undoes it.
const history = new GridUndoStack();
const source = GridSource.from(sampleTrades(2_000), { history });

// Trader and Price are Editable: Replace writes there, and a match anywhere else refuses Replace All.
const columns: readonly GridColumn<Trade>[] = [
    { name: 'Id', type: 'number', value: t => t.id },
    { name: 'Book', type: 'text', value: t => t.book },
    { name: 'Trader', type: 'text', value: t => t.trader, editable: true },
    { name: 'Instrument', type: 'text', value: t => t.instrument },
    { name: 'Price', type: 'number', value: t => t.price, editable: true },
];

// A price as typed: digits, an optional sign, thousands separators and a decimal point. Anything else is not one.
const price = /^[+-]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/;

// A new row with one value changed, or a refusal in your words.
function write(row: Trade, column: string, text: string): GridReplaceWrite<Trade> {
    if (column === 'Trader') return { row: { ...row, trader: text } };
    if (column === 'Price' && price.test(text.trim())) return { row: { ...row, price: Number(text.trim().replaceAll(',', '')) } };
    return { refusal: `'${text}' is not a price` };
}

function said(request: GridReplaceRequest, result: GridReplaceResult): string {
    if (result.rowSequenceVersion !== request.rowSequenceVersion) return 'Nothing replaced: the rows moved while it was asked.';
    return result.kind === 'replaced'
        ? `Replaced ${String(result.count)} cells in one step.`
        : `Nothing replaced: ${String(result.cells.length)} cells could not be written.`;
}

export default function FindReplaceMui(): ReactElement {
    const canUndo = useSyncExternalStore(history.subscribe, () => history.canUndo);
    // There is a step to redo exactly while the last thing done was an undo.
    const canRedo = useSyncExternalStore(history.subscribe, () => history.canRedo);
    const [message, setMessage] = useState('Press Ctrl+H in the grid: replace Novak with Rossi, one at a time or all at once.');
    // Made once: a handler made again on every render would be handed to the grid again each time.
    // Replace (one) is an ordinary edit of the current match.
    const onEdit = useCallback((edit: GridEditIntent<Trade>) => {
        const written = write(edit.row, edit.column, edit.value);
        if ('refusal' in written) {
            edit.refuse(written.refusal);
            return;
        }
        source.replaceRow(edit.row, written.row);
    }, []);
    // Replace All: GridSource.from finds every match and writes them all, or none, through your write.
    const onReplace = useCallback((request: GridReplaceRequest) => {
        const answer = source.replace(request, write);
        setMessage(said(request, answer.result));
        return answer.result;
    }, []);
    return (
        <>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1.5 }}>
                <Button size="small" variant="outlined" disabled={!canUndo} onClick={() => { void history.undo(); }}>Undo</Button>
                <Typography variant="body2">{canRedo ? 'Undone: the cells put back are selected. Ctrl+Y replaces them again.' : message}</Typography>
            </Stack>
            <MuiExGrid source={source} columns={columns} onEdit={onEdit} onReplace={onReplace} history={history}
                viewportHeight={320} viewportWidth="stretch" />
        </>
    );
}
