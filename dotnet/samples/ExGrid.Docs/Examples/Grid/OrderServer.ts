import {
    applyQuery, type GridPage, type GridQuery, type GridRestoredPage, type GridRestoredRun, type GridStepDirection, type QueryInForce,
} from '@ex-grid/core';
import { orderColumns, sampleOrders, typedInto, type BlotterOrder } from './BlotterOrders';

/** One cell a write changed: what it held, and what it was given. */
interface WrittenCell {
    readonly id: number;
    readonly column: string;
    readonly from: string;
    readonly to: string;
}

/** What the server answers a write: its number in the server's log, or why it was not taken. */
export type WriteAnswer = { readonly write: number } | { readonly refused: string };

interface Result {
    readonly query: QueryInForce;
    readonly version: number;
    readonly rows: readonly BlotterOrder[];
    readonly orderToken: string;
}

const textIn = (order: BlotterOrder, column: string): string => (column === 'Trader' ? order.trader : String(order.quantity));

/** A round trip, given up with the question. */
function roundTrip(signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted();
    return new Promise<void>((resolve, reject) => {
        const abort = (): void => { clearTimeout(timer); reject(signal?.reason); };
        const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, 200);
        signal?.addEventListener('abort', abort, { once: true });
    });
}

/**
 * An order server, simulated in the browser: 100,000 orders, a log of the writes it took, and a round trip before each
 * answer. A real one keeps both in its database, and asks it for a page and for a row's place in the result.
 */
export class OrderServer {
    readonly #orders = new Map(sampleOrders(100_000).map(order => [order.id, order]));
    readonly #log: (readonly WrittenCell[])[] = [];
    #version = 0;
    #last: Result | undefined;

    /** One page of the orders the query selects, and a token that changes when their order does. */
    readonly page = async (query: GridQuery, signal: AbortSignal): Promise<GridPage<BlotterOrder>> => {
        await roundTrip(signal);
        const { rows, orderToken } = this.#select(query);
        const start = Math.min(query.range.start, rows.length);
        return { rows: rows.slice(start, start + query.range.count), start, totalCount: rows.length, orderToken };
    };

    /** The same page, and where the cells of one write stand in the result it is a page of. */
    async pageAfter(write: number, query: GridQuery, signal: AbortSignal): Promise<GridRestoredPage<BlotterOrder>> {
        const page = await this.page(query, signal);
        const cells = new Map(this.#written(write).map(({ id, column }) => [id, column]));
        const runs: GridRestoredRun[] = [];
        let shown = 0;
        for (const [at, { id }] of this.#select(query).rows.entries()) {
            const column = cells.get(id);
            if (column === undefined) continue;
            shown += 1;
            // Neighbours in one run, so that a write to every order is answered with one and not with 100,000.
            const last = runs.at(-1);
            if (last !== undefined && last.start + last.count === at) runs[runs.length - 1] = { ...last, count: last.count + 1 };
            else runs.push({ start: at, count: 1, columns: [column] });
        }
        return { ...page, restored: { runs, hidden: shown < cells.size } };
    }

    /** Takes what the user typed over `from`, the text they saw. */
    async write(id: number, column: string, from: string, text: string): Promise<WriteAnswer> {
        await roundTrip();
        return this.#take([{ id, column, from, to: textIn(typedInto(this.#order(id), column, text), column) }]);
    }

    /** Halves every quantity, in one write. */
    async halve(): Promise<WriteAnswer> {
        await roundTrip();
        return this.#take(Array.from(this.#orders.values(), ({ id, quantity }) =>
            ({ id, column: 'Quantity', from: String(quantity), to: String(Math.round(quantity / 2)) })));
    }

    /** Takes a write back, or makes it again: all of it, or nothing where somebody has written in one of its cells since. */
    async step(direction: GridStepDirection, write: number): Promise<{ readonly refused?: string }> {
        await roundTrip();
        const cells = this.#written(write).map(cell => (direction === 'undo' ? { ...cell, from: cell.to, to: cell.from } : cell));
        const refused = this.#refusal(cells);
        if (refused !== undefined) return { refused };
        this.#put(cells);
        return {};
    }

    /** Somebody else adds one to the quantity of an order. */
    writeElsewhere(id: number): void {
        const { quantity } = this.#order(id);
        this.#put([{ id, column: 'Quantity', from: String(quantity), to: String(quantity + 1) }]);
    }

    #take(cells: readonly WrittenCell[]): WriteAnswer {
        const refused = this.#refusal(cells);
        if (refused !== undefined) return { refused };
        this.#put(cells);
        this.#log.push(cells);
        return { write: this.#log.length - 1 };
    }

    // Every cell has to hold what the writer took it to hold. Only the server can compare that.
    #refusal(cells: readonly WrittenCell[]): string | undefined {
        const changed = cells.find(({ id, column, from }) => textIn(this.#order(id), column) !== from);
        return changed && `${changed.column} of order ${changed.id} has been changed by somebody else since.`;
    }

    #put(cells: readonly WrittenCell[]): void {
        for (const { id, column, to } of cells) this.#orders.set(id, typedInto(this.#order(id), column, to));
        this.#version += 1;
    }

    #order(id: number): BlotterOrder {
        const order = this.#orders.get(id);
        if (order === undefined) throw new RangeError(`The server has no order ${id}.`);
        return order;
    }

    #written(write: number): readonly WrittenCell[] {
        const cells = this.#log[write];
        if (cells === undefined) throw new RangeError(`The server took no write ${write}.`);
        return cells;
    }

    // The last result is kept, so that scrolling through one query does not sort the orders again. The source asks every
    // page of one query with the same Filter and Sort instances.
    #select({ sorts, filter }: QueryInForce): Result {
        const last = this.#last?.query.filter === filter && this.#last?.query.sorts === sorts ? this.#last : undefined;
        if (last?.version === this.#version) return last;
        const rows = applyQuery([...this.#orders.values()], orderColumns, filter, sorts);
        const stands = last !== undefined && rows.length === last.rows.length && rows.every(({ id }, at) => id === last.rows[at]?.id);
        this.#last = { query: { sorts, filter }, version: this.#version, rows, orderToken: stands ? last.orderToken : `order-${this.#version}` };
        return this.#last;
    }
}
