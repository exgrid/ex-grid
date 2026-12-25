// What an Unread Cell holds beside its Formula's text (C#'s UnreadFormula.cs; ADR-0835): why the engine does not compute
// the Formula, how the file entered it, and the Values the file saved for it.
import { Value } from './value';

/** Why the engine does not compute an Unread Cell's Formula (ADR-0835). */
export type UnreadReason =
    /** Its text is one the engine cannot read. */
    | 'formula'
    /** It reads a defined name that is not carried. */
    | 'definedName'
    /** It reads another workbook. */
    | 'otherWorkbook'
    /** It reads an Excel Table that is not carried. */
    | 'excelTable'
    /** An array formula (Ctrl+Shift+Enter) that ExSheet's spilling Formula would answer otherwise. */
    | 'arrayFormula'
    /** Part of a What-If data table. */
    | 'dataTable';

/** Every `UnreadReason`, as a document spells them. @internal */
export const unreadReasons: readonly UnreadReason[] = ['formula', 'definedName', 'otherWorkbook', 'excelTable', 'arrayFormula', 'dataTable'];

/** How a file enters a Formula: in its cell, with Ctrl+Shift+Enter over its cells, or as one that spills. */
export type UnreadEntered = 'cell' | 'array' | 'dynamicArray';

/** Every `UnreadEntered`, as a document spells them. @internal */
export const unreadEntered: readonly UnreadEntered[] = ['cell', 'array', 'dynamicArray'];

/**
 * What an Unread Cell holds beside its Formula's text (ADR-0835). The cell shows the Values the file saved, and they do
 * not follow a change of the cells the Formula reads.
 */
export class UnreadFormula {
    /** Why the engine does not compute it. */
    readonly reason: UnreadReason;
    /** How the file enters it. */
    readonly entered: UnreadEntered;
    /** The Values the file saved, row by row over the cells the Formula fills; `undefined` where it saved none. */
    readonly values: readonly (readonly (Value | undefined)[])[];

    constructor(reason: UnreadReason, values: readonly (readonly (Value | undefined)[])[], entered: UnreadEntered = 'cell') {
        const width = values[0]?.length;
        if (width === undefined || width === 0 || values.some(r => r.length !== width)) throw new RangeError('An Unread Cell has the Values of a rectangle of cells.');
        if (entered === 'cell' && (values.length > 1 || width > 1)) throw new RangeError('A Formula entered in its cell alone has one Value.');
        for (const row of values) {
            for (const value of row) {
                if (value?.isError === true && (value.isRefused || value.error === '#CIRC!' || value.error === '#GETTING_DATA')) throw new RangeError(`${value.error} is no Value a file saves.`);
            }
        }
        this.reason = reason;
        this.entered = entered;
        this.values = values;
    }

    /** The same with no Value: what a copy of the cell holds, which the file saved none for. @internal */
    get withoutValues(): UnreadFormula {
        return new UnreadFormula(this.reason, this.values.map(r => r.map(() => undefined)), this.entered);
    }

    /** Whether the two are the same in every part. */
    equals(other: UnreadFormula): boolean {
        return this.reason === other.reason && this.entered === other.entered && this.values.length === other.values.length
            && this.values.every((row, r) => row.length === other.values[r]?.length && row.every((v, c) => Value.same(v, other.values[r]?.[c])));
    }
}

/** What a cell shows that the engine did not compute, or could not show as the file does (ADR-0835). */
export type UnreadMark =
    /** The cell is an Unread Cell, or one its Values fill: it shows what the file saved, for `reason`. */
    | { readonly kind: 'formula'; readonly reason: UnreadReason; readonly anchor: string }
    /** The cell's Formula is computed, from the Value of an Unread Cell, directly or through others. */
    | { readonly kind: 'dependent' }
    /** The cell's Number Format is one the engine does not read, and its Value is shown in General. */
    | { readonly kind: 'numberFormat'; readonly code: string };
