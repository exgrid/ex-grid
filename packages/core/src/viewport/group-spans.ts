import type { GroupSpans } from '../source/grid-source';
import { itemAt } from '../must';
import { wholeAtLeast } from './checks';

/**
 * Which group rows stand over a row (ADR-0711), read from the spans a source hands with its Window: the spans in the
 * order of their positions, each inside the one before it or after it, so the ones over a row are reached from the
 * nearest before it outwards, however many groups the result has.
 */
export class GroupSpanIndex {
    /** The most group rows that stand over one row. */
    readonly levels: number;
    readonly #positions: readonly number[];
    readonly #through: readonly number[];
    // Beside each span, the place in the list of the one it stands in, or -1.
    readonly #within: readonly number[];
    // The rows the spans are known for: the source's Window. Past them a row may stand under groups not named here.
    readonly #from: number;
    readonly #to: number;

    /** The spans of a source whose Window holds the rows from `from` up to, and not including, `to`. */
    constructor({ levels, spans }: GroupSpans<unknown>, from: number, to: number) {
        wholeAtLeast(levels, 0, 'groupSpans.levels');
        const positions: number[] = [];
        const through: number[] = [];
        const within: number[] = [];
        let open = -1;
        let depth = 0;
        for (const [at, span] of spans.entries()) {
            wholeAtLeast(span.position, 0, 'groupSpans.position');
            wholeAtLeast(span.through, span.position, 'groupSpans.through');
            while (open !== -1 && itemAt(through, open) < span.position) {
                open = itemAt(within, open);
                depth -= 1;
            }
            if ((at > 0 && span.position <= itemAt(positions, at - 1)) || (open !== -1 && span.through > itemAt(through, open))) {
                throw new RangeError(`A source's groupSpans stand in the order of their positions, each whole inside another or apart from it; the one at `
                    + `row ${span.position} does not (ADR-0711).`);
            }
            positions.push(span.position);
            through.push(span.through);
            within.push(open);
            open = at;
            depth += 1;
            if (depth > levels) throw new RangeError(`A source's groupSpans stand ${depth} deep at row ${span.position}, past the ${levels} levels it says (ADR-0711).`);
        }
        this.levels = levels;
        this.#positions = positions;
        this.#through = through;
        this.#within = within;
        this.#from = from;
        this.#to = to;
    }

    /** The positions of the group rows a row stands under, outermost first, and of the row itself last where it is one
     * whose group is open. */
    over(row: number): readonly number[] {
        let low = 0;
        let high = this.#positions.length;
        while (low < high) {
            const middle = (low + high) >>> 1;
            if (itemAt(this.#positions, middle) <= row) low = middle + 1;
            else high = middle;
        }
        const found: number[] = [];
        for (let at = low - 1; at !== -1; at = itemAt(this.#within, at)) {
            if (itemAt(this.#through, at) >= row) found.push(itemAt(this.#positions, at));
        }
        return found.toReversed();
    }

    /** The positions of the group rows a row stands under, from the position `first` on, outermost first; `undefined`
     * for a row past the Window, whose groups the source has not named yet. */
    above(row: number, first = 0): readonly number[] | undefined {
        if (row < this.#from || row >= this.#to) return undefined;
        return this.over(row).filter(position => position >= first && position < row);
    }
}
