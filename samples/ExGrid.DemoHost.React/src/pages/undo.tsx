import { useCallback, useRef, useState, useSyncExternalStore, type ReactElement } from 'react';
import { GridSource, GridUndoStack, type GridColumn, type GridDeleteRowsIntent, type GridEditIntent, type GridInsertRowsIntent, type GridRefusal, type GridStepRefusal } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { DemoNav } from '../demo-nav';

/** A line of this page: the user writes the trader and the quantity, the feed the price. */
interface UndoLine {
    readonly id: number;
    readonly trader: string;
    readonly quantity: number;
    readonly price: number;
}

const traders = ['Ishikawa', 'Novak', 'Osei', 'Laurent', 'Haddad'];

/** 200 lines, every value computed from the line's number, as Undo.razor makes them. */
const lines = (): UndoLine[] => Array.from({ length: 200 }, (_, at) => {
    const trader = traders[at % traders.length];
    if (trader === undefined) throw new RangeError('There is no such trader.');
    return { id: at + 1, trader, quantity: 100 * (at + 1), price: 10 + (at % 7) };
});

// Held once (ADR-0003). The value is worked out from the row, so a price that moves is not in an undo's way.
const columns: readonly GridColumn<UndoLine>[] = Object.freeze([
    { name: 'Id', type: 'number', value: (l: UndoLine) => l.id, width: 70 },
    { name: 'Trader', type: 'text', value: (l: UndoLine) => l.trader, width: 120, editable: true },
    { name: 'Quantity', type: 'number', value: (l: UndoLine) => l.quantity, width: 110, editable: true },
    { name: 'Price', type: 'number', value: (l: UndoLine) => l.price, width: 90 },
    { name: 'Value', type: 'number', value: (l: UndoLine) => l.quantity * l.price, width: 120 },
] satisfies GridColumn<UndoLine>[]);

export function Undo(): ReactElement {
    const [{ source, history }] = useState(() => {
        const undoStack = new GridUndoStack();
        return { history: undoStack, source: GridSource.from(lines(), { rowKey: line => line.id, history: undoStack }) };
    });
    const canUndo = useSyncExternalStore(history.subscribe, () => history.canUndo);
    const canRedo = useSyncExternalStore(history.subscribe, () => history.canRedo);
    const [refused, setRefused] = useState('—');
    const written = useRef(1);
    const next = useRef(201);
    const answer = useRef<((said: GridStepRefusal | undefined) => void) | undefined>(undefined);

    const onEdit = useCallback((edit: GridEditIntent<UndoLine>) => {
        written.current = edit.row.id;
        if (edit.column === 'Trader') source.replaceRow(edit.row, { ...edit.row, trader: edit.value });
        else if (/^\d+$/u.test(edit.value)) source.replaceRow(edit.row, { ...edit.row, quantity: Number(edit.value) });
        else edit.refuse(`'${edit.value}' is not a quantity.`);
    }, [source]);

    // Answered a moment later, as over a connection.
    const onInsertRows = useCallback(async (intent: GridInsertRowsIntent<UndoLine>) => {
        await new Promise(resolve => { setTimeout(resolve, 100); });
        const added = Array.from({ length: intent.count }, (): UndoLine => ({ id: next.current++, trader: 'New', quantity: 0, price: 10 }));
        source.insertRows(added, intent.side === 'above' ? { before: intent.beside } : { after: intent.beside });
        intent.added(added);
    }, [source]);

    const onDeleteRows = useCallback((intent: GridDeleteRowsIntent) => {
        source.deleteRows(source.ownRowsAt(intent.ranges, intent.rowSequenceVersion));
        intent.deleted();
    }, [source]);

    const onRefused = useCallback((refusal: GridRefusal<UndoLine>) => {
        if (refusal.kind === 'history') setRefused([refusal.direction, refusal.row === undefined ? '' : `line ${String(refusal.row.id)}`, refusal.column, refusal.message].filter(Boolean).join(', '));
    }, []);

    // Live data: every price up by one, and nothing of it a step.
    const movePrices = (): void => { source.apply({ changed: source.snapshot().window.map(line => ({ ...line, price: line.price + 1 })) }); };
    // Somebody else writes in the cell the user wrote in last.
    const writeOver = (): void => {
        const line = source.snapshot().window.find(({ id }) => id === written.current);
        if (line === undefined) throw new Error('The line written last is not there.');
        source.apply({ changed: [{ ...line, quantity: 999 }] });
    };
    // A step a server holds: its undo waits until one of the two buttons answers it.
    const recordHeld = (): void => {
        const held = () => new Promise<GridStepRefusal | void>(resolve => { answer.current = resolve; });
        history.record({ undo: held, redo: held });
    };
    const say = (said: GridStepRefusal | undefined): void => {
        const waiting = answer.current;
        if (waiting === undefined) throw new Error('No step is waiting for an answer.');
        answer.current = undefined;
        waiting(said);
    };

    return (
        <>
            <DemoNav route="undo" />
            <h1>Undo</h1>
            <p>
                Two hundred lines over one undo stack (ADR-0790). An edit, and rows added with Ctrl+Shift++ or deleted with Ctrl+-,
                are one step each, and Ctrl+Z and Ctrl+Y take it back and do it again, selecting its cells and bringing them into view. Prices moved meanwhile stay. A cell somebody else has
                written in since is named and left as it is, and a step a server holds is waited for.
            </p>
            <p>
                <button type="button" id="undo" disabled={!canUndo} onClick={() => { void history.undo(); }}>Undo</button>{' '}
                <button type="button" id="redo" disabled={!canRedo} onClick={() => { void history.redo(); }}>Redo</button>{' '}
                <button type="button" id="move-prices" onClick={movePrices}>Move every price</button>{' '}
                <button type="button" id="write-over" onClick={writeOver}>Somebody else writes 999 there</button>{' '}
                <button type="button" id="record-held" onClick={recordHeld}>Record a step a server holds</button>{' '}
                <button type="button" id="answer-done" onClick={() => { say(undefined); }}>The server does it</button>{' '}
                <button type="button" id="answer-refused" onClick={() => { say({ kind: 'refused', message: 'The order has been settled.' }); }}>The server refuses it</button>
            </p>
            <p className="demo-status">
                {/* The grid's live region has said the refusal: this shows what the page was told, and is not a live region. */}
                <span id="history-refused">Refused: {refused}</span>
            </p>
            <ExGrid source={source} columns={columns} history={history} onEdit={onEdit} onInsertRows={onInsertRows} onDeleteRows={onDeleteRows} onRefused={onRefused}
                {...(source.cellChangedAt === undefined ? {} : { cellChangedAt: source.cellChangedAt })} rowHeight={28} viewportHeight={340} viewportWidth={620} />
        </>
    );
}
