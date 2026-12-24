import { useCallback, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import type { TrackedGridSource, UnsavedRows } from '@ex-grid/core';
import type { ExGridApi } from '@ex-grid/react';
import type { Order } from './OrderBook';

/** What a server would do with the changes, in one request and one transaction. */
async function send({ added, changed, deleted }: UnsavedRows<Order>): Promise<void> {
    await new Promise(resolve => { setTimeout(resolve, 1200); });
    console.info(`Saved ${added.length} new, ${changed.length} changed and ${deleted.length} deleted orders.`);
}

/** The unsaved changes of an order book, saved together. */
export function useSaving({ unsaved }: TrackedGridSource<Order>): {
    readonly grid: RefObject<ExGridApi<Order> | null>;
    readonly current: UnsavedRows<Order>;
    readonly said: string;
    readonly saving: boolean;
    readonly save: () => Promise<void>;
    readonly discard: () => void;
} {
    const current = useSyncExternalStore(unsaved.subscribe, () => unsaved.current);
    const grid = useRef<ExGridApi<Order>>(null);
    const [saving, setSaving] = useState(false);

    // The user goes on typing while the server answers: what they change meanwhile stays unsaved.
    const save = useCallback(async () => {
        // What stands in the editor is part of the save. One the grid refuses stays open, and nothing is sent.
        if (await grid.current?.commitEdit() === false) return;
        const taken = unsaved.current;
        if (taken.count === 0) return;
        setSaving(true);
        try {
            await send(taken);
            unsaved.saved(taken);
        } finally {
            setSaving(false);
        }
    }, [unsaved]);

    const { added, changed, deleted } = current;
    const said = saving ? 'Saving…'
        : current.count === 0 ? 'Everything is saved'
            : `Not saved yet: ${added.length} new, ${changed.length} changed, ${deleted.length} deleted`;
    return { grid, current, said, saving, save, discard: () => { unsaved.discard(); } };
}
