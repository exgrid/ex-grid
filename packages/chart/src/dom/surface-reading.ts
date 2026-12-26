// A surface's points read one after another with the keys (ADR-0969): where each key leads from the point read. Up and right are greater whichever way the surface
// is turned, so what a key does is known without seeing it. Nothing here knows the drawing.
import { elementAt } from '../must';
import type { SurfaceDefinition, SurfaceNode, SurfaceValue } from '../surface';
import { toNumber } from '../values';

const isHeld = (definition: SurfaceDefinition, k: number): boolean => definition.node(k)[2] !== null;

/** The points that hold a value, by their count. */
const heldNodes = (definition: SurfaceDefinition): readonly number[] => Array.from({ length: definition.nodeCount }, (_, k) => k).filter(k => isHeld(definition, k));

/** The point first read, the first that holds a value, or `null` where none does. */
export function firstRead(definition: SurfaceDefinition): number | null {
    const first = heldNodes(definition)[0];
    return first === undefined ? null : first;
}

/**
 * The point a key leads to from the one read, which is `from` itself at the surface's edge, or `null` for a key that leads nowhere. On a grid the arrows go along
 * its lines, past its holes, and Home and End to the ends of the one along x; on a mesh, which has no lines, the arrows go through all its points, by their x or by
 * their y. Page Up is the highest point and Page Down the lowest, the first of those as high.
 */
export function steppedTo(definition: SurfaceDefinition, from: number, key: string): number | null {
    if (key === 'PageUp' || key === 'PageDown') {
        const sign = key === 'PageUp' ? 1 : -1;
        const heightOf = (k: number): number => {
            const [, , z] = definition.node(k);
            return z === null ? -Infinity : sign * toNumber(z);
        };
        return heldNodes(definition).reduce((best, k) => (heightOf(k) > heightOf(best) ? k : best), elementAt(heldNodes(definition), 0));
    }
    const way = wayOf(key);
    if (way === null) {
        return null;
    }
    const { nodes } = definition;
    const line = nodes === undefined ? gridLine(definition, from, way.axis) : ordered(nodes, way.axis);
    const at = line.indexOf(from);
    const ahead = way.by > 0 ? line.slice(at + 1) : line.slice(0, at).toReversed();
    const to = way.isWhole ? ahead.findLast(k => isHeld(definition, k)) : ahead.find(k => isHeld(definition, k));
    return to === undefined ? from : to;
}

function wayOf(key: string): { readonly axis: 'x' | 'y'; readonly by: 1 | -1; readonly isWhole: boolean } | null {
    switch (key) {
        case 'ArrowRight': return { axis: 'x', by: 1, isWhole: false };
        case 'ArrowLeft': return { axis: 'x', by: -1, isWhole: false };
        case 'ArrowUp': return { axis: 'y', by: 1, isWhole: false };
        case 'ArrowDown': return { axis: 'y', by: -1, isWhole: false };
        case 'End': return { axis: 'x', by: 1, isWhole: true };
        case 'Home': return { axis: 'x', by: -1, isWhole: true };
        default: return null;
    }
}

// The points of a grid's line along an axis through one of them.
function gridLine(definition: SurfaceDefinition, k: number, along: 'x' | 'y'): readonly number[] {
    const wide = definition.x.values.length;
    return along === 'x' ? definition.x.values.map((_, i) => k - k % wide + i) : definition.y.values.map((_, j) => j * wide + k % wide);
}

// A mesh's points by their place along an axis, those at one place by the other.
function ordered(nodes: readonly SurfaceNode[], along: 'x' | 'y'): readonly number[] {
    const across = along === 'x' ? 'y' : 'x';
    return nodes.map((node, k) => ({ node, k })).toSorted((p, q) => (p.node[along] === q.node[along] ? p.node[across] - q.node[across] : p.node[along] - q.node[along])).map(({ k }) => k);
}

/** Which of its two lines a point is sliced along when Enter is pressed on it: the one along x, and pressed again the other. */
export function slicedNext(open: readonly { readonly axis: 'x' | 'y'; readonly value: SurfaceValue }[], y: SurfaceValue): 'x' | 'y' {
    const [first] = open;
    return open.length === 1 && first !== undefined && first.axis === 'y' && first.value === y ? 'x' : 'y';
}
