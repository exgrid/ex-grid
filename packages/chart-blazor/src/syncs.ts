// The Chart Syncs of a document (ADR-0932). In .NET a Chart Sync is an object the page holds and hands to its charts; here each chart is told its name,
// which .NET made and no other has, and those told one name share one of the Script Core's. It is let go of with the last of them.
import { ChartSync } from '@ex-grid/chart';

const syncs = new Map<string, { readonly sync: ChartSync; readonly holders: Set<object> }>();

/** The Chart Sync one chart was handed, by its name. */
export class SyncHeld {
    #name: string | null = null;

    /** The one named `name`, in place of any held before it; undefined for none. */
    take(name: string | null): ChartSync | undefined {
        if (name !== this.#name) {
            this.release();
            this.#name = name;
        }
        if (name === null) return undefined;
        const { sync, holders } = syncs.get(name) ?? { sync: new ChartSync(), holders: new Set<object>() };
        holders.add(this);
        syncs.set(name, { sync, holders });
        return sync;
    }

    /** The chart is gone, or was handed another. */
    release(): void {
        if (this.#name === null) return;
        const held = syncs.get(this.#name);
        if (held !== undefined && held.holders.delete(this) && held.holders.size === 0) syncs.delete(this.#name);
        this.#name = null;
    }
}
