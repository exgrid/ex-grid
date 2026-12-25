// Where the values of a Distribution's box stand beside one another (ADR-0947), as ExChart.Engine's `Swarm` places them: each at its own height, and in the
// first lane, counted from the middle outwards, where it touches none. So what a dot stands beside says how many are as high, and the same values stand
// the same on every paint (tests/cases/chart/outlines.json).
import { elementAt } from './must';

/** The lane each of some heights takes, from 0: two in one lane are at least `apart` from each other. The heights go all one way. */
export function lanesOf(heights: readonly number[], apart: number): readonly number[] {
    const lanes: number[] = [];
    // The lanes free again, the lowest on top, and the first of those before this one that may still be too near.
    const free: number[] = [];
    let [near, used] = [0, 0];
    for (const height of heights) {
        while (near < lanes.length && Math.abs(height - elementAt(heights, near)) >= apart) {
            add(free, elementAt(lanes, near));
            near++;
        }
        const lane = free.length > 0 ? takeLeast(free) : used;
        used = Math.max(used, lane + 1);
        lanes.push(lane);
    }
    return lanes;
}

// A heap whose least is first.
function add(heap: number[], value: number): void {
    let at = heap.length;
    heap.push(value);
    while (at > 0) {
        const over = (at - 1) >> 1;
        const above = elementAt(heap, over);
        if (above <= value) {
            break;
        }
        heap[at] = above;
        at = over;
    }
    heap[at] = value;
}

function takeLeast(heap: number[]): number {
    const least = elementAt(heap, 0);
    const last = elementAt(heap, heap.length - 1);
    heap.pop();
    if (heap.length === 0) {
        return least;
    }
    let at = 0;
    for (let under = 1; under < heap.length; under = 2 * at + 1) {
        const lesser = under + 1 < heap.length && elementAt(heap, under + 1) < elementAt(heap, under) ? under + 1 : under;
        if (elementAt(heap, lesser) >= last) {
            break;
        }
        heap[at] = elementAt(heap, lesser);
        at = lesser;
    }
    heap[at] = last;
    return least;
}
