// The user's own writes count as seen, for the Overwrite Notice (ADR-0142, D1).

/**
 * A write the grid raised for one of the user's own gestures (ADR-0142, D1) — an Edit Intent, a paste or fill
 * intent, a Clear Intent — until it settles: the source, the order and the columns its positions are written
 * in, and the cells of it the Window held when it was raised. Positions only, never a row or a string
 * (ADR-0160).
 */
export interface UserWrite {
    readonly source: unknown;
    readonly sequence: number;
    /** The columns its positions are written among, by name: other columns name other cells. */
    readonly columnNames: readonly string[];
    /** Its cells, by row and then column. */
    readonly cells: Map<number, Set<number>>;
    /** How many cells it follows. */
    cellCount: number;
    /** Whether its intent's handler has returned, and did not refuse it. */
    answered: boolean;
    /** Whether a new Window has been taken in since it was raised. */
    windowTakenIn: boolean;
}
