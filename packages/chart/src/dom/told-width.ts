// The width a chart's parent gives it (ADR-1022): the browser says it and the chart is told, as a grid is told its
// Viewport's (ADR-0028). Nothing here reads layout.

import { toldAfterTheObservation } from '../../../shared/src/after-the-observation';

/**
 * Tells how many whole CSS pixels `element` is laid out in, once when it is first laid out and then as that changes, from a
 * task of its own after the browser's observation. A box of no width is not told: it is a hidden tab or a folded
 * panel, which says nothing of what the chart will have. One that was told no width yet and stands at none with its height
 * has a parent with none to give, which `without` hears once: a hidden tab's box has no height either. The answer stops it, a
 * report still to be told included.
 */
export function observeWidth(element: HTMLElement, tell: (width: number) => void, without: () => void): () => void {
    let latest = 0;
    let last = 0;
    let isWithout = false;
    let saidSo = false;
    let stopped = false;
    const told = toldAfterTheObservation(() => {
        if (stopped) return;
        if (latest === 0 && isWithout && !saidSo) {
            saidSo = true;
            without();
        }
        // Told what it was last told: the box went and came back before the task ran.
        if (latest === last) return;
        last = latest;
        tell(latest);
    });
    const observer = new ResizeObserver(entries => {
        const box = entries.at(-1)?.contentBoxSize[0];
        if (box === undefined) return;
        isWithout = box.inlineSize < 1 && box.blockSize >= 1;
        if (box.inlineSize >= 1) latest = Math.floor(box.inlineSize);
        told();
    });
    observer.observe(element);
    return () => {
        stopped = true;
        observer.disconnect();
    };
}
