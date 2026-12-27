// Names written level around a circle: beside the arcs of a chord diagram (ADR-0953) and past the spokes of a polar chart (ADR-0960). The circle gives way to them, and
// none stands over another or out of the chart. The port of the C# engine's `NamesAround`, held to it by the shared cases under tests/cases/chart/.
import type { Box } from './metrics';
import { elementAt } from './must';
import { greatest } from './numbers';
import type { StageCorner } from './placed-stages';
import { wholeWords } from './wrapped-text';

/** How many lines a name takes at most: four would reach the circle. */
const mostLines = 3;

/** How far to a side of the top or the bottom a name's place is, as a share of the radius, for the name to stand over its middle and not beside it. */
const overShare = 0.1;

/** The most of the chart's width the names on each side take. */
const outsideShare = 0.25;

/** How far the circle gives way to the names: to no less than this share of the chart's smaller side, from its middle. */
const leastShare = 0.28;

/** A name in the lines it is written in. */
export interface NameLines {
    /** Its lines, or none where its words or their number do not fit. */
    readonly lines: readonly string[];
    readonly width: number;
}

/** A name at its place around the circle, in turns clockwise from the top. */
export type NameAround = NameLines & { readonly turn: number };

/** A line of a name, in CSS pixels: where it starts, its middle or its end stands, and its middle down. */
export interface AroundText {
    readonly text: string;
    readonly x: number;
    readonly y: number;
    readonly anchor: 'start' | 'middle' | 'end';
}

/** A name in the lines it has around a circle in a chart `chartWidth` wide. */
export function nameLines(name: string, chartWidth: number, textWidth: (text: string) => number): NameLines {
    const lines = wholeWords(name, outsideShare * chartWidth, textWidth);
    return lines === null || lines.length > mostLines ? { lines: [], width: 0 } : { lines, width: greatest(lines.map(textWidth)) };
}

const wayOut = (turn: number): readonly [across: number, up: number] => [Math.sin(2 * Math.PI * turn), Math.cos(2 * Math.PI * turn)];

/** How far the circle may be from the middle of `box` for every name to stand `gap` beyond it in the chart. */
export function radiusWithin(names: readonly NameAround[], box: Box, lh: number, gap: number): number {
    const [halfWidth, halfHeight] = [box.width / 2, box.height / 2];
    const whole = Math.min(halfWidth, halfHeight);
    const room = names.filter(n => n.lines.length > 0).flatMap(({ turn, lines, width }) => {
        const [x, y] = wayOut(turn);
        const [across, up] = [Math.abs(x), Math.abs(y)];
        const half = lines.length * lh / 2;
        // Beside the top and the bottom a name takes no width, and beside the sides no height.
        return [...(across > 1e-9 ? [(halfWidth - width) / across - gap] : []), ...(up > 1e-9 ? [(halfHeight - half * (1 + up)) / up - gap] : [])];
    });
    return Math.min(whole, Math.max(2 * leastShare * whole, Math.min(whole, ...room)));
}

/** Each name level beside its place on the circle and `gap` clear of it, in the chart whole and over no other and nothing of `taken`: where two would meet, that of the greater weight stands. */
export function namesAround(names: readonly (NameAround & { readonly weight: number })[], centre: StageCorner, radius: number, box: Box, lh: number, gap: number, taken: readonly Box[] = []): readonly (readonly AroundText[])[] {
    const placed = [...taken];
    const texts = names.map((): readonly AroundText[] => []);
    for (const i of names.map((_, at) => at).toSorted((a, b) => elementAt(names, b).weight - elementAt(names, a).weight)) {
        const { turn, lines, width } = elementAt(names, i);
        const [across, up] = wayOut(turn);
        const height = lines.length * lh;
        const away = radius + gap;
        // Its middle goes up with its place, so that near the top it stands on the circle and at the side beside it.
        const [x, y] = [centre.x + away * across, centre.y - (away + height / 2) * up];
        const anchor = Math.abs(across) < overShare ? 'middle' : across < 0 ? 'end' : 'start';
        const own: Box = { x: anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2, y: y - height / 2, width, height };
        const isInside = own.x >= box.x - 1e-6 && own.x + own.width <= box.x + box.width + 1e-6 && own.y >= box.y - 1e-6 && own.y + own.height <= box.y + box.height + 1e-6;
        if (lines.length === 0 || !isInside || placed.some(p => own.x < p.x + p.width && p.x < own.x + own.width && own.y < p.y + p.height - 1e-6 && p.y < own.y + own.height - 1e-6)) {
            continue;
        }
        placed.push(own);
        texts[i] = lines.map((text, line) => Object.freeze({ text, x, y: y + lh * (line - (lines.length - 1) / 2), anchor }));
    }
    return texts;
}
