// A Header Button (ADR-0911): a button the Consumer declares for a column's header or a Header Group, which the grid draws
// at its right and whose press it notifies. What it opens is the Consumer's, placed from the box the press hands it.

/** Where a Header Button stands: in the header of the column of that `name`, or on the Header Group of that `id`. */
export type GridHeaderPlace =
    | { readonly column: string; readonly group?: undefined }
    | { readonly group: string; readonly column?: undefined };

/** A Header Button (ADR-0911): what a Consumer declares a header carries at its right, as Excel's PivotTable draws a
 * drop-down on *Row Labels*. */
export interface GridHeaderButton {
    /** The button's accessible name, in the Consumer's words; never empty (ADR-0033). */
    readonly label: string;
    /** Whether what it opens holds a criterion: the button shows a funnel in place of its ▾ (ADR-0501's picture). */
    readonly filtered?: boolean;
    /** The order what it opens has set, shown as an arrow, beside the funnel when both (ADR-0500's pictures). */
    readonly sorted?: 'ascending' | 'descending';
    /** Whether what it opens stands open now, for assistive technology. */
    readonly expanded?: boolean;
}

/** A header's box, in CSS pixels from the grid's top left corner, as the grid laid it out. */
export interface GridHeaderBox {
    /** Its left edge. */
    readonly leftPx: number;
    /** Its right edge. */
    readonly rightPx: number;
    /** Its top edge. */
    readonly topPx: number;
    /** Its bottom edge, which what the button opens hangs from. */
    readonly bottomPx: number;
}

/** A Header Button pressed (ADR-0911): by the pointer, a script's click, a tap, or Alt+↓ on a cell of its column. */
export interface GridHeaderButtonPress {
    /** The header whose button it was. */
    readonly place: GridHeaderPlace;
    /** Where that header stands, for what the Consumer opens under it. */
    readonly box: GridHeaderBox;
}

/** The answer of a Consumer's `headerButton`, checked as a script may give it. */
export function checkedHeaderButton(answer: unknown): GridHeaderButton | undefined {
    if (answer === undefined) return undefined;
    if (typeof answer !== 'object' || answer === null) throw new TypeError(`headerButton answers a Header Button or undefined (ADR-0911), not ${answer === null ? 'null' : typeof answer}.`);
    const { label, filtered, sorted, expanded }: { [K in keyof GridHeaderButton]?: unknown } = answer;
    if (typeof label !== 'string' || label.trim() === '') throw new TypeError('A Header Button is named in the Consumer\'s words: its label is not empty (ADR-0033, ADR-0911).');
    if (filtered !== undefined && typeof filtered !== 'boolean') throw new TypeError('A Header Button\'s filtered is true or false (ADR-0911).');
    if (expanded !== undefined && typeof expanded !== 'boolean') throw new TypeError('A Header Button\'s expanded is true or false (ADR-0911).');
    if (sorted !== undefined && sorted !== 'ascending' && sorted !== 'descending') throw new TypeError(`A Header Button's sorted is 'ascending' or 'descending' (ADR-0911), not ${JSON.stringify(sorted)}.`);
    return answer as GridHeaderButton; // oxlint-disable-line typescript/no-unsafe-type-assertion -- every member was checked above
}
