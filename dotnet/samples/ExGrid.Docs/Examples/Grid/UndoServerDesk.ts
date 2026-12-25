import { useState, useSyncExternalStore } from 'react';
import { GridSource, GridUndoStack, type CellChangedAt, type GridEditIntent, type GridStepDirection, type GridStepRefusal } from '@ex-grid/core';
import type { BlotterOrder } from './BlotterOrders';
import { OrderServer, type WriteAnswer } from './OrderServer';

const server = new OrderServer();
export const history = new GridUndoStack();
export const source = GridSource.fetch(server.page, { rowKey: order => order.id });
export const cellChangedAt = changeTimes();
let refusal: string | undefined;

function changeTimes(): CellChangedAt<BlotterOrder> {
    const { cellChangedAt: times } = source;
    if (times === undefined) throw new Error('A source with a Row Key offers a Change Highlight.');
    return times;
}

// The server holds what a write changed, and the step only its number: a write to 100,000 orders is as small as one to one.
function record(write: number): void {
    history.record({ undo: () => step('undo', write), redo: () => step('redo', write) });
}

// The server compares and decides. Then the rows are read again, with where the cells it put back stand under the Sort and
// the Filter in force, which only the server knows: the grid selects them and brings the first into view.
async function step(direction: GridStepDirection, write: number): Promise<GridStepRefusal | undefined> {
    const { refused } = await server.step(direction, write);
    refusal = refused;
    if (refused !== undefined) return { kind: 'refused', message: refused };
    await source.readRestored(direction, (query, signal) => server.pageAfter(write, query, signal));
    return undefined;
}

// The typed text stands in the cell until the promise is kept, which is when the row that holds it has been read.
async function onEdit(edit: GridEditIntent<BlotterOrder>): Promise<void> {
    const { row, column, value } = edit;
    const answer = await server.write(row.id, column, column === 'Trader' ? row.trader : String(row.quantity), value);
    if (taken(answer, edit)) await source.readAgain([row.id]);
}

// Every order was written. Those the source holds are named, so that none of them is marked as somebody else's change.
async function halve(): Promise<void> {
    if (taken(await server.halve())) await source.readAgain(source.snapshot().window.map(order => order.id));
}

function taken(answer: WriteAnswer, edit?: GridEditIntent<BlotterOrder>): boolean {
    if ('refused' in answer) {
        edit?.refuse(answer.refused);
        return false;
    }
    record(answer.write);
    return true;
}

/** The page's half: the handlers, what the buttons can do now, why the last step was refused, and the order typed in last,
 * which somebody else can then write in too. */
export function useUndoServerDesk() {
    const [typedIn, setTypedIn] = useState<number>();
    const canUndo = useSyncExternalStore(history.subscribe, () => history.canUndo);
    const canRedo = useSyncExternalStore(history.subscribe, () => history.canRedo);
    // A step refused is dropped, which the stack tells its listeners.
    const refused = useSyncExternalStore(history.subscribe, () => refusal);
    return {
        canUndo, canRedo, refused, typedIn, halve,
        onEdit: async (edit: GridEditIntent<BlotterOrder>): Promise<void> => {
            setTypedIn(edit.row.id);
            await onEdit(edit);
        },
        writeElsewhere: (): void => {
            if (typedIn === undefined) return;
            server.writeElsewhere(typedIn);
            // However the page learns of it: a WebSocket, SignalR, polling.
            source.notifyChanged();
        },
    };
}
