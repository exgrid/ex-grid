// The rows or the columns of a sheet as lengths in pixels, for what a file places by the pixel: the box of a Note.

import { elementAt } from './must';

/** A run of rows or columns of one length each, both ends within it. */
export interface AxisSpan {
    readonly first: number;
    readonly last: number;
    readonly size: number;
}

/** The rows or the columns of a sheet, each as long as the span that holds it says, or `standard`. */
export class SheetAxis {
    readonly #spans: readonly (AxisSpan & { readonly start: number })[];
    /** How long all of them are together. */
    readonly length: number;

    /**
     * An axis of `count` rows or columns.
     * @param count - How many there are.
     * @param standard - How long one is that no span holds.
     * @param given - The spans of another length, in order, none over another.
     */
    constructor(count: number, standard: number, given: readonly AxisSpan[]) {
        const spans: (AxisSpan & { start: number })[] = [];
        let next = 0;
        let start = 0;
        const add = (last: number, size: number): void => {
            if (last < next) return;
            spans.push({ first: next, last, size, start });
            start += (last - next + 1) * size;
            next = last + 1;
        };
        for (const span of given) {
            add(span.first - 1, standard);
            add(span.last, span.size);
        }
        add(count - 1, standard);
        this.#spans = spans;
        this.length = start;
    }

    /** Where the row or column at `index` begins. */
    startOf(index: number): number {
        const span = this.#last(each => each.first <= index);
        return span.start + (index - span.first) * span.size;
    }

    /** How long the row or column at `index` is. */
    sizeOf(index: number): number {
        return this.#last(each => each.first <= index).size;
    }

    /** The row or column that holds the pixel `at`, and how far into it that is; the end of the last for the axis's own end. */
    at(at: number): readonly [number, number] {
        const span = this.#last(each => each.start <= at);
        const index = span.size === 0 ? span.first : Math.min(span.last, span.first + Math.floor((at - span.start) / span.size));
        return [index, at - span.start - (index - span.first) * span.size];
    }

    /** The last span `holds` is true of, which it is of the first and of none after one it is false of. */
    #last(holds: (span: AxisSpan & { readonly start: number }) => boolean): AxisSpan & { readonly start: number } {
        let low = 0;
        let high = this.#spans.length - 1;
        while (low < high) {
            const middle = Math.ceil((low + high) / 2);
            if (holds(elementAt(this.#spans, middle))) low = middle;
            else high = middle - 1;
        }
        return elementAt(this.#spans, low);
    }
}
