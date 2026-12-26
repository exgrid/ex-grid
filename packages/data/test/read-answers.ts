// What a read of a file answers a shared case with, as ExGrid.Data's runners write it: the Snapshot it made, or how the
// file or its Schema was refused.
import { SnapshotError, type Snapshot } from '../src/index';
import { valueOf, type Json } from './case-json';

/** The Snapshot a read made, as ExGrid.Data's runner writes it. */
export function answer(snapshot: Snapshot): Json {
    return {
        rows: snapshot.rowCount,
        recordKey: snapshot.recordKey === undefined ? null : snapshot.recordKey,
        columns: snapshot.columns.map(column => ({
            name: column.name,
            caption: column.caption,
            kind: column.kind,
            values: Array.from({ length: snapshot.rowCount }, (_, row) => valueOf(column, row)),
            ...(column.kind === 'text' ? { dictionary: [...column.dictionary] } : {}),
        })),
    };
}

export function refusal(error: unknown): Json {
    if (error instanceof SnapshotError) {
        return { refused: { message: error.message, row: error.row === undefined ? null : error.row, column: error.column === undefined ? null : error.column } };
    }
    // A Schema refused says so in the plan's words; a TypeError in other words is a defect of the reader, which
    // must fail the case rather than pass one that expects a refusal.
    if (error instanceof TypeError && /^(A |The |Column |Columns |Only )/.test(error.message)) return { refused: 'argument' };
    throw error;
}
