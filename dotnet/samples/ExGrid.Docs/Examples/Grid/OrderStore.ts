import type { GridChangeBy } from '@ex-grid/core';
import { sampleOrders, typedInto, type BlotterOrder } from './BlotterOrders';

/** What the store holds: the orders now, their versions before and after, which is what `redux-undo` and `zundo` add to a
 * store, and whose the last change was. */
export interface OrderState {
    readonly past: readonly (readonly BlotterOrder[])[];
    readonly present: readonly BlotterOrder[];
    readonly future: readonly (readonly BlotterOrder[])[];
    readonly by: GridChangeBy;
}

/** A cell the user typed or pasted into. */
export interface TypedCell {
    readonly id: number;
    readonly column: string;
    readonly text: string;
}

export type OrderAction =
    | { readonly type: 'typed'; readonly cells: readonly TypedCell[] }
    | { readonly type: 'halved' }
    | { readonly type: 'undo' }
    | { readonly type: 'redo' };

const written = ({ past, present }: OrderState, next: readonly BlotterOrder[]): OrderState =>
    ({ past: [...past, present], present: next, future: [], by: 'user' });

// One action is one version, however many orders it changes. An order it leaves alone stays the same object.
function reduce(state: OrderState, action: OrderAction): OrderState {
    const { past, present, future } = state;
    switch (action.type) {
        case 'typed': {
            const orders = new Map(present.map(order => [order.id, order]));
            for (const { id, column, text } of action.cells) {
                const order = orders.get(id);
                if (order === undefined) throw new Error(`There is no order ${String(id)}.`);
                orders.set(id, typedInto(order, column, text));
            }
            return written(state, [...orders.values()]);
        }
        case 'halved': return written(state, present.map(order => ({ ...order, quantity: Math.round(order.quantity / 2) })));
        case 'undo': {
            const before = past.at(-1);
            return before === undefined ? state : { past: past.slice(0, -1), present: before, future: [present, ...future], by: 'undo' };
        }
        case 'redo': {
            const [after, ...rest] = future;
            return after === undefined ? state : { past: [...past, present], present: after, future: rest, by: 'redo' };
        }
    }
}

/** A store as Redux and Zustand make one, written out here so the Example needs neither. */
export function createOrderStore() {
    let state: OrderState = { past: [], present: sampleOrders(), future: [], by: 'user' };
    const listeners = new Set<() => void>();
    return {
        getState: (): OrderState => state,
        subscribe: (listener: () => void): (() => void) => {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        dispatch: (action: OrderAction): void => {
            state = reduce(state, action);
            for (const listener of listeners) listener();
        },
    };
}
