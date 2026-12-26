// The rows' toggles (ADR-0710): the button that opens and closes what stands under a row, as the Consumer declares it,
// and how far in it stands where the rows are a tree (ADR-0860).

import type { GridRowToggled, ResolvedColumn } from './grid-column';
import type { GridOptions } from './grid-options';

// The rows' toggles as declared (ADR-0710): the three options together, over a column that paints a value.
export function checkedRowToggles<Row>(options: GridOptions<Row>, columns: readonly ResolvedColumn<Row>[]): RowToggles<Row> | undefined {
    const { rowToggleColumn, rowOpen, onRowToggled, rowDepth } = options;
    const { rowToggleLabel }: { readonly rowToggleLabel?: unknown } = options;
    if (rowToggleLabel !== undefined && typeof rowToggleLabel !== 'function') {
        throw new TypeError('rowToggleLabel is a function of the row, answering the name its toggle is called by, or undefined for its cell\'s text (ADR-0801).');
    }
    if (rowToggleColumn === undefined && rowOpen === undefined && onRowToggled === undefined) {
        if (rowToggleLabel !== undefined) {
            throw new TypeError('rowToggleLabel names the toggles that rowToggleColumn, rowOpen and onRowToggled draw, and is given beside them (ADR-0801).');
        }
        if (rowDepth === undefined) return undefined;
        throw new TypeError('rowDepth says how far in a row\'s toggle stands, so it is given with rowToggleColumn, rowOpen and onRowToggled (ADR-0860).');
    }
    if (typeof rowToggleColumn !== 'string' || typeof rowOpen !== 'function' || typeof onRowToggled !== 'function') {
        throw new TypeError('rowToggleColumn, rowOpen and onRowToggled are given together: a column\'s name, a function of the row, and one that '
            + 'hears the toggle (ADR-0710).');
    }
    if (columns.some(({ column, paintsValue }) => column.name === rowToggleColumn && !paintsValue)) {
        throw new TypeError(`rowToggleColumn names '${rowToggleColumn}', whose cells hold content of their own: a toggle stands before a value (ADR-0710).`);
    }
    if (rowDepth !== undefined && typeof rowDepth !== 'function') throw new TypeError('rowDepth is a function of the row, answering how deep it stands (ADR-0860).');
    return { column: rowToggleColumn, isOpen: rowOpen, heard: onRowToggled, nameOf: options.rowToggleLabel, depth: rowDepth };
}

// How deep a row stands as the Consumer declares it (ADR-0860): 0 where it declares none, and never a depth made up for
// an answer that is not one.
export function depthOf<Row>(toggles: RowToggles<Row> | undefined, row: Row): number {
    const depth: unknown = toggles?.depth?.(row);
    if (depth === undefined) return 0;
    if (typeof depth !== 'number' || !Number.isSafeInteger(depth) || depth < 0) {
        throw new RangeError(`rowDepth answered ${typeof depth === 'number' ? String(depth) : typeof depth}. How deep a row stands is a whole number of at least 0 (ADR-0860).`);
    }
    return depth;
}

// The name a row's toggle is called by where the Consumer gives one, or `undefined` for its cell's text (ADR-0801).
// Anything but a text is refused, since it would be read out as one.
export function toggleNameOf<Row>(toggle: RowToggles<Row>, row: Row): string | undefined {
    if (toggle.nameOf === undefined) return undefined;
    const name: unknown = toggle.nameOf(row);
    if (name !== undefined && typeof name !== 'string') {
        throw new TypeError(`rowToggleLabel answered ${name === null ? 'null' : typeof name} for a row. It answers a text, or undefined for the cell's own (ADR-0801).`);
    }
    return name;
}

/** The rows' toggles as the options declare them (ADR-0710). */
export interface RowToggles<Row> {
    readonly column: string;
    readonly isOpen: (row: Row) => boolean | undefined;
    readonly heard: (toggle: GridRowToggled<Row>) => void;
    readonly depth: ((row: Row) => number | undefined) | undefined;
    /** The name of a row in its toggle's words, where the Consumer gives one (ADR-0801). */
    readonly nameOf: ((row: Row) => string | undefined) | undefined;
}
