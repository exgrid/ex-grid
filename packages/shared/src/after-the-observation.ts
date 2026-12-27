// What a ResizeObserver reported is told outside it: every product that is told a size is told so.

/**
 * Tells from a task of its own, queued once however many notifications come before it runs and carrying
 * the latest values: a report told from inside a ResizeObserver's callback repaints in the observation that
 * caused it, and the browser reports the loop on `window` (CON-4).
 */
export function toldAfterTheObservation(tell: () => void): () => void {
    let queued = false;
    return () => {
        if (queued) return;
        queued = true;
        setTimeout(() => {
            queued = false;
            tell();
        }, 0);
    };
}
