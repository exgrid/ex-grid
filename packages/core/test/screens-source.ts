// A source that holds the rows around the ones in view, as a Sheet's does, for the tests of what happens to a cell scrolled
// out of its Window (ADR-0204, ADR-0051).
import type { BeyondRow, GridSource, GridSourceState } from '../src/source/grid-source';
import type { RowRange } from '../src/viewport/row-range';
import { trades, type Trade } from './grid-harness';

/** Holds a screen above the rows asked for and a screen below, and answers in the microtask after the question. */
export class ScreensSource implements GridSource<Trade> {
    readonly #rows = [...trades(5_000)];
    readonly #listeners = new Set<() => void>();
    #window: readonly Trade[] = [];
    #start = 0;
    #version = 0;
    /** The row handed beside the Window that does not hold it. */
    protected beside: number | undefined;

    /** The rows stand in another order from here on: positions name other rows. */
    reorder(): void {
        this.#version += 1;
        this.publish();
    }

    /** The row at a position reads otherwise from here on. */
    change(position: number, notional: number): void {
        const row = this.#rows[position];
        if (row === undefined) throw new Error(`There is no row ${String(position)}.`);
        this.#rows[position] = { ...row, notional };
        this.#window = this.#rows.slice(this.#start, this.#start + this.#window.length);
        this.publish();
    }

    protected publish(): void {
        for (const listener of this.#listeners) listener();
    }

    subscribe(listener: () => void): () => void {
        this.#listeners.add(listener);
        return () => { this.#listeners.delete(listener); };
    }

    snapshot(): GridSourceState<Trade> {
        const position = this.beside;
        const row = position === undefined || (position >= this.#start && position < this.#start + this.#window.length) ? undefined : this.#rows[position];
        const beyond: readonly BeyondRow<Trade>[] = position === undefined || row === undefined ? [] : [{ position, row }];
        return { window: this.#window, windowStart: this.#start, totalCount: this.#rows.length, loading: false, rowSequenceVersion: this.#version, sorts: [], filter: undefined, ...(beyond.length === 0 ? {} : { beyond }) };
    }

    setColumns(): void { /* nothing is queried */ }
    setSorts(): void { throw new Error('The rows are places, and not sorted.'); }
    setFilter(): void { throw new Error('The rows are places, and not filtered.'); }

    async needRange(range: RowRange): Promise<void> {
        this.#start = Math.max(0, range.start - range.count);
        this.#window = this.#rows.slice(this.#start, range.start + (2 * range.count));
        await Promise.resolve();
        this.publish();
    }

    rows(range: RowRange): Promise<readonly Trade[]> { return Promise.resolve(this.#rows.slice(range.start, range.start + range.count)); }
    distinctValues(): Promise<never> { return Promise.reject(new Error('The rows have no value lists.')); }
}
