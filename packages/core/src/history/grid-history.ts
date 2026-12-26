// The history a grid asks on Ctrl+Z and Ctrl+Y (ADR-0790). The grid holds none: the Consumer hands it one, the
// bundled `GridUndoStack` or a store's own in a few lines, since only the Consumer sees every change (ADR-0007).

/** Which way a step goes. */
export type GridStepDirection = 'undo' | 'redo';

/** Why a step was not taken: nothing of it was written. */
export interface GridStepRefusal {
    /** That it was refused, which tells it from a step taken and from none to take. */
    readonly kind: 'refused';
    /** The row that stopped it, as it stands now, where one did and is still there. The grid says its number. */
    readonly row?: unknown;
    /** The name of the column whose cell stopped it, where one did. The grid says its header. */
    readonly column?: string;
    /** Why, in the Consumer's words, which the grid says in place of its own: a server's answer, say. */
    readonly message?: string;
}

/** What became of an undo or a redo: a step was taken, there was none to take, or the step was refused. */
export type GridStepOutcome = { readonly kind: 'done' } | { readonly kind: 'nothing' } | GridStepRefusal;

/**
 * A history, as the grid's `history` option takes one (ADR-0790). {@link GridUndoStack} is one. An application whose
 * store has a history of its own hands that: `canUndo` read from the store, and an `undo` that dispatches. What the
 * step put back reaches the grid through its source, whose state says `restored`.
 */
export interface GridHistory {
    /** Whether there is a step to undo now. Read as the key is pressed; where it is false, the grid says so. */
    readonly canUndo: boolean;
    /** Whether there is a step to redo now. */
    readonly canRedo: boolean;
    /** Undoes the last step. A promise is waited for: the user's inputs meanwhile are held behind it. An answer of
     * nothing is taken as done. */
    undo(): GridStepOutcome | void | PromiseLike<GridStepOutcome | void>;
    /** Redoes the step last undone, answered as `undo` is. */
    redo(): GridStepOutcome | void | PromiseLike<GridStepOutcome | void>;
    /** Runs `write` so that everything it writes is one step. The grid runs the handler of each of the user's gestures
     * in it. Left out by a history whose steps are the actions dispatched to it. */
    asOneStep?<T>(write: () => T): T;
}
