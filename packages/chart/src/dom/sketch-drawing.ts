// The markup of the user's Sketches (ADR-0942), over everything the chart itself draws. The same writer serves the screen and a saved file.
import type { Box } from '../metrics';
import type { ReferenceStroke } from '../reference-lines';
import type { PlacedSketch } from '../sketch-layout';
import { element, escapeText, n } from './svg-markup';

const stroke = (cls: string, { x1, y1, x2, y2 }: ReferenceStroke): string =>
    element('line', [['class', cls], ['x1', n(x1)], ['y1', n(y1)], ['x2', n(x2)], ['y2', n(y2)]]);

const box = (cls: string, { x, y, width, height }: Box, round = '0'): string =>
    element('rect', [['class', cls], ['x', n(x)], ['y', n(y)], ['width', n(width)], ['height', n(height)], ...(round === '0' ? [] : [['rx', round] as const])]);

const written = (cls: string, x: number, y: number, anchor: string, text: string): string =>
    element('text', [['class', cls], ['x', n(x)], ['y', n(y)], ['dy', '0.35em'], ['text-anchor', anchor]], escapeText(text));

/** The Sketches, in their order: under each stroke a wider one of the background, so it is told from the marks it crosses. */
export function sketchesMarkup(placed: readonly PlacedSketch[]): string {
    return placed.map(({ sketch, tone, lines, thin, fill, head, dot, texts, readings }) => element('g', [
        ['class', `ex-chart-sketch${tone === null ? '' : ` ex-chart-sketch-${tone}`}`], ['data-sketch', sketch.id], ['data-kind', sketch.kind],
    ], [
        fill === null ? '' : box('ex-chart-sketch-fill', fill),
        ...lines.map(l => stroke('ex-chart-sketch-halo', l)),
        ...thin.map(l => stroke('ex-chart-sketch-thin', l)),
        ...lines.map(l => stroke('ex-chart-sketch-line', l)),
        head.length === 0 ? '' : element('path', [['class', 'ex-chart-sketch-head'], ['d', `M${head.map(([x, y]) => `${n(x)},${n(y)}`).join('L')}Z`]]),
        dot === null ? '' : element('circle', [['class', 'ex-chart-sketch-dot'], ['cx', n(dot.x)], ['cy', n(dot.y)], ['r', '3.5']]),
        ...readings.flatMap(({ box: at, covered, text }) => [
            ...covered.map(under => box('ex-chart-crosshair-ground', under)), box('ex-chart-sketch-reading', at, '2'),
            written('ex-chart-sketch-read', at.x + at.width / 2, at.y + at.height / 2, 'middle', text),
        ]),
        ...texts.flatMap(({ ground, anchor, lines: own }) => [
            ground === null ? '' : box('ex-chart-sketch-ground', ground, '3'),
            ...own.map(({ x, y, text }) => written(ground === null ? 'ex-chart-label ex-chart-sketch-text' : 'ex-chart-sketch-text', x, y, anchor, text)),
        ]),
    ].join(''))).join('');
}
