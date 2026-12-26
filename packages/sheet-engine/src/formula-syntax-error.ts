/**
 * A Formula that cannot be read. Excel refuses to accept such a Formula into a cell, and so does a Sheet:
 * nothing is recorded and no Value changes.
 */
export class FormulaSyntaxError extends SyntaxError {
    /** The Formula text as given. */
    readonly formula: string;
    /** The zero-based position in `formula` where reading stopped. */
    readonly position: number;
    /** Why, in words. */
    readonly reason: string;
    /**
     * Whether the Formula is refused for its size alone: functions nested past Excel's 64 levels, or a
     * Formula nested past the engine's 256 levels (ADR-0047). Such text is still a Formula. @internal
     */
    readonly isBeyondLimit: boolean;

    /** The refusal of `formula` at `position`, for `reason`. */
    constructor(formula: string, position: number, reason: string, flags: { readonly isBeyondLimit?: boolean } = {}) {
        super(`The Formula '${formula}' cannot be read at position ${String(position)}: ${reason}`);
        this.name = 'FormulaSyntaxError';
        this.formula = formula;
        this.position = position;
        this.reason = reason;
        this.isBeyondLimit = flags.isBeyondLimit === true;
    }
}
