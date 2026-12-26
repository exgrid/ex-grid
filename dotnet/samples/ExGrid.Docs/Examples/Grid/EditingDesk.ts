import { useCallback, useState, useSyncExternalStore } from 'react';
import {
    GridRuleset, GridSource, GridUndoStack, type CellPosition, type EditVerdict, type GridClearIntent, type GridColumn, type GridEditIntent,
    type GridFillIntent, type GridPasteIntent, type GridRefusal, type GridReplacedRow, type GridRestored, type SelectionRange,
} from '@ex-grid/core';
import { samplePositions, type Position } from './Positions';
import { typedNumber, typedWholeNumber } from './TypedNumber';

// Text that is not a number is rejected and the editor stays open; a number the desk would query is accepted and
// flagged.
function quantityRule(_: Position, text: string): EditVerdict {
    const quantity = typedWholeNumber(text);
    if (quantity === undefined) return { kind: 'reject', message: `'${text}' is not a whole number` };
    return Math.abs(quantity) > 100_000 ? { kind: 'flag', message: "Over the desk's size limit of 100,000" } : { kind: 'accept' };
}

function priceRule(_: Position, text: string): EditVerdict {
    const price = typedNumber(text);
    if (price === undefined) return { kind: 'reject', message: `'${text}' is not a price` };
    return price <= 0 ? { kind: 'flag', message: 'A price should be above zero' } : { kind: 'accept' };
}

const whole = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// The editor's verdicts come from the ruleset, so a rule judged at the editor is the rule `evaluate` paints after a
// paste or a fill.
function blotter(): { readonly rules: GridRuleset<Position>; readonly columns: readonly GridColumn<Position>[] } {
    const rules = new GridRuleset<Position>().column('Quantity', quantityRule).column('Price', priceRule);
    const validatorFor = (column: string): (row: Position, text: string) => EditVerdict => {
        const validate = rules.validatorFor(column);
        if (validate === undefined) throw new Error(`The ruleset has no rule for ${column}.`);
        return validate;
    };
    const columns: readonly GridColumn<Position>[] = [
        { name: 'Id', type: 'number', value: p => p.id, width: 70, align: 'left' },
        { name: 'Instrument', type: 'text', value: p => p.instrument, width: 120 },
        { name: 'Trader', type: 'text', value: p => p.trader, width: 120, editable: true },
        { name: 'Quantity', type: 'number', value: p => p.quantity, width: 110, editable: true, validate: validatorFor('Quantity'),
            format: v => whole.format(v as number) },
        { name: 'Price', type: 'number', value: p => p.price, width: 100, editable: true, validate: validatorFor('Price'),
            format: v => money.format(v as number) },
        { name: 'Pnl', type: 'number', value: p => p.pnl, header: 'P&L', width: 130, format: v => money.format(v as number) },
    ];
    return { rules, columns };
}

// A new object with one value changed: the new object is what repaints the row. Text the column cannot hold answers
// undefined.
function edited(row: Position, column: string, text: string): Position | undefined {
    switch (column) {
        case 'Trader': return { ...row, trader: text };
        case 'Quantity': { const quantity = typedWholeNumber(text); return quantity === undefined ? undefined : { ...row, quantity }; }
        case 'Price': { const price = typedNumber(text); return price === undefined ? undefined : { ...row, price }; }
        default: return undefined;
    }
}

// Each cell once: the ranges of a selection may overlap, and a cell covered twice is written once.
function* cells(ranges: readonly SelectionRange[]): Generator<CellPosition> {
    const seen = new Set<string>();
    for (const range of ranges) {
        for (let row = range.topRow; row < range.topRow + range.rowCount; row++) {
            for (let column = range.leftColumn; column < range.leftColumn + range.columnCount; column++) {
                const key = `${String(row)}:${String(column)}`;
                if (seen.has(key)) continue;
                seen.add(key);
                yield { row, column };
            }
        }
    }
}

const mod = (value: number, by: number): number => ((value % by) + by) % by;

const refusalWords: Partial<Record<string, string>> = {
    targetNotEditable: 'Not pasted: the selection covers a column that cannot be edited.',
    singleCellTarget: 'Not pasted: select a range the same shape as what you copied.',
    shapeMismatch: 'Not pasted: the copied block does not divide into the selection.',
};

type Write = readonly [row: Position, column: string, text: string];

// Every cell is resolved to its row before anything is written, since writing first could reorder the rows, and a row
// written in several cells is replaced once. A text a cell cannot hold refuses the whole gesture, named, rather than
// writing the cells around it.
function planned(writes: readonly Write[]): { readonly changes: readonly GridReplacedRow<Position>[] } | { readonly unreadable: Write } {
    const latest = new Map<Position, Position>();
    for (const write of writes) {
        const [row, column, text] = write;
        const replacement = edited(latest.get(row) ?? row, column, text);
        if (replacement === undefined) return { unreadable: write };
        latest.set(row, replacement);
    }
    return { changes: [...latest].map(([before, after]) => ({ before, after })) };
}

/** The blotter the three Chromes show: its source, its columns and rules, and the undo history its source records in. The
 * grid makes each gesture (an edit, a paste, a fill or a clear) one step of it. The handlers are made once, since a handler
 * made again on every render would be handed to the grid again each time. */
export function useEditingDesk() {
    const [{ rules, columns }] = useState(blotter);
    // The ruleset hands the grid new functions after every judgement: kept in state, so the grid paints them.
    const [paint, setPaint] = useState(() => ({ cellState: rules.cellState, cellMessage: rules.cellMessage }));
    const [message, setMessage] = useState('Type into Trader, Quantity or Price.');
    const [{ source, history, judge }] = useState(() => {
        const positions = samplePositions();
        // Every position as the source holds it now, by id, filtered out of view or not: the rules judge them all, since
        // a judgement replaces every mark it held before.
        const book = new Map(positions.map(p => [p.id, p]));
        const written = (changes: GridRestored<Position>['rows']): void => {
            for (const { after } of changes) if (after !== undefined) book.set(after.id, after);
            rules.evaluate(book.values(), columns);
            setPaint({ cellState: rules.cellState, cellMessage: rules.cellMessage });
        };
        const undoStack = new GridUndoStack();
        return {
            history: undoStack,
            judge: written,
            source: GridSource.from(positions, {
                rowKey: p => p.id,
                // What the handlers below write is recorded here; the grid is given the same stack, for Ctrl+Z and Ctrl+Y.
                history: undoStack,
                // No handler runs for an undo, so the rules judge what it put back from here.
                onRestored: ({ direction, rows }) => {
                    written(rows);
                    setMessage(`${direction === 'undo' ? 'Undone' : 'Redone'}: ${String(rows.length)} row(s).`);
                },
            }),
        };
    });
    const canUndo = useSyncExternalStore(history.subscribe, () => history.canUndo);
    const canRedo = useSyncExternalStore(history.subscribe, () => history.canRedo);

    const rowAt = useCallback((cell: CellPosition): Position => {
        const { window, windowStart } = source.snapshot();
        const row = window[cell.row - windowStart];
        if (row === undefined) throw new RangeError(`The source does not hold row ${String(cell.row)}.`);
        return row;
    }, [source]);

    const columnAt = useCallback((at: number): GridColumn<Position> => {
        const column = columns[at];
        if (column === undefined) throw new RangeError(`There is no column ${String(at)}.`);
        return column;
    }, [columns]);

    // Writes a gesture's cells, or refuses it whole, saying which text no cell of its column can hold.
    const apply = useCallback((writes: readonly Write[], refuse: () => void) => {
        const plan = planned(writes);
        if ('unreadable' in plan) {
            refuse();
            const [, column, text] = plan.unreadable;
            setMessage(`Nothing written: '${text}' is not a ${column === 'Quantity' ? 'whole number' : 'price'}.`);
            return;
        }
        source.replaceRows(plan.changes);
        judge(plan.changes);
        setMessage(`${String(writes.length)} cell(s) written.`);
    }, [source, judge]);

    // The editor's text has passed the column's rule, so it is always one the column holds.
    const onEdit = useCallback((edit: GridEditIntent<Position>) => {
        apply([[edit.row, edit.column, edit.value]], () => {
            throw new Error(`The rule for ${edit.column} accepted '${edit.value}', which the column cannot hold.`);
        });
    }, [apply]);

    // Ctrl+V, Ctrl+D, Ctrl+R and Ctrl+Enter all arrive here: one value per target cell.
    const onPaste = useCallback((paste: GridPasteIntent) => {
        apply([...cells(paste.plan.targets)].map(cell => [rowAt(cell), columnAt(cell.column).name, paste.valueFor(cell)] as const), () => { paste.refuse(); });
    }, [apply, rowAt, columnAt]);

    // The fill handle repeats the source range into the target beside it.
    const onFill = useCallback((fill: GridFillIntent) => {
        const { source: from, target } = fill;
        apply([...cells([target])].map(cell => {
            const origin = {
                row: from.topRow + mod(cell.row - from.topRow, from.rowCount),
                column: from.leftColumn + mod(cell.column - from.leftColumn, from.columnCount),
            };
            return [rowAt(cell), columnAt(cell.column).name, String(columnAt(origin.column).value(rowAt(origin)))] as const;
        }), () => { fill.refuse(); });
    }, [apply, rowAt, columnAt]);

    // Delete asks for no value at all. A trader can be blank; a quantity or a price cannot, so those are left alone.
    const onClear = useCallback((clear: GridClearIntent) => {
        const traders = [...cells(clear.targets)].filter(cell => columnAt(cell.column).name === 'Trader');
        apply(traders.map(cell => [rowAt(cell), 'Trader', ''] as const), () => { throw new Error('A trader can always be blank.'); });
    }, [apply, rowAt, columnAt]);

    const onRefused = useCallback((refusal: GridRefusal<Position>) => {
        if (refusal.kind === 'paste') setMessage(refusalWords[refusal.reason] ?? `Not pasted: ${refusal.reason}.`);
    }, []);

    // The buttons ask the same stack as the keys, and the grid shows what came back either way.
    const undo = useCallback(() => { void history.undo(); }, [history]);
    const redo = useCallback(() => { void history.redo(); }, [history]);

    return { source, columns, history, paint, message, canUndo, canRedo, onEdit, onPaste, onFill, onClear, onRefused, undo, redo };
}
