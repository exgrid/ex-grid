// How a Board, or the data bound to one, says that it cannot be drawn (ADR-0340, ADR-0341): C#'s BoardRefusedException.

/**
 * A Board, or the data bound to one of its inputs, that cannot be drawn (ADR-0340, ADR-0341): its message names
 * the reason in one sentence and `path` says where, which a host returns to the AI or the person that wrote it.
 */
export class BoardRefusedError extends Error {
    /** Where it was refused, such as `inputs.trades.columns[2].type` in a Board or `trades[41].notional` in an
     * input's data; empty for the whole. */
    readonly path: string;

    /** A refusal at `path`, said by `message`. */
    constructor(path: string, message: string, options?: ErrorOptions) {
        super(message, options);
        this.name = 'BoardRefusedError';
        this.path = path;
    }
}
