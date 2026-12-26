// The outline of an arc of a ring, as a circle's slices (ADR-0902) and a sunburst's parts (ADR-0950) are drawn.
import { onCircle } from '../round';
import { n } from './svg-markup';

/** An arc's outline, clockwise from its start: around the hole, or from the middle where the inner radius is zero; a whole ring is two halves, an arc's ends being apart. */
export function arcOutline({ x, y }: { readonly x: number; readonly y: number }, { from, to, inner, outer }: { readonly from: number; readonly to: number; readonly inner: number; readonly outer: number }): string {
    const at = (r: number, turn: number): string => onCircle({ x, y }, r, turn).map(n).join(',');
    const arc = (r: number, start: number, end: number): string => {
        const half = (start + end) / 2;
        const clockwise = end > start ? 1 : 0;
        return [half, end].map(turn => `A${n(r)},${n(r)} 0 0 ${String(clockwise)} ${at(r, turn)}`).join('');
    };
    if (to - from >= 1 - 1e-9) {
        return `M${at(outer, 0)}${arc(outer, 0, 1)}Z${inner === 0 ? '' : `M${at(inner, 0)}${arc(inner, 1, 0)}Z`}`;
    }
    return `M${at(outer, from)}${arc(outer, from, to)}${inner === 0 ? `L${n(x)},${n(y)}` : `L${at(inner, to)}${arc(inner, to, from)}`}Z`;
}
