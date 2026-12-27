// @vitest-environment happy-dom
// ADR-0960: names around a middle. Whether every value is as far out as the one scale says and no text stands over another whatever the values, and in a DOM emulation what
// the pointer, a click and the keys do. How it is laid out, and what is said of it, is the shared cases' (tests/cases/chart/polars.json).
import { densityText } from '@ex-grid/core';
import { afterEach, describe, expect, it, beforeAll } from 'vitest';
import { ChartDefinition } from '../src/definition';
import type { ChartOptions, ChartPointClick } from '../src/dom/chart-element';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { Box } from '../src/metrics';
import type { SeriesKind } from '../src/model';
import { defined, elementAt, present } from '../src/must';
import { roundHalfToEven } from '../src/numbers';
import { polarAt, type PlacedPolar, type PolarText } from '../src/placed-polar';
import { onCircle } from '../src/round';
import { buildScene } from '../src/whole-scene';
import { takeAllParts } from './taken-parts';

// What a chart draws once its parts have come is what is asked here; late-parts.test.ts holds the time before (ADR-1024).
beforeAll(takeAllParts);

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
});

const size = { width: 600, height: 460 };

interface Point { readonly x: number; readonly y: number }

const criteria = ['Return', 'Risk', 'Cost', 'Access', 'Record'];

// Two funds by five criteria, as shapes or as bars: the second has no value for Access.
const funds = (kind: SeriesKind): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: criteria },
    polar: { to: 5 },
    series: ([['Global', [4.5, 2.5, 4, 3, 3.5]], ['Nordic', [2.5, 4.5, 2, null, 4.5]]] as const).map(([name, values]) => ({
        id: name, name, kind, points: values.map((y, x) => ({ x, y, row: `${name} ${String(criteria[x])}` })),
    })),
});

// Laid out as the element lays it out, at its default density.
function polarOf(definition: ChartDefinition, { width, height } = size): PlacedPolar {
    const text = densityText('standard');
    const font = text.fontSizePx;
    const metrics = {
        width, height, devicePixelRatio: 2, lineHeight: Math.ceil(font * 1.4), padding: roundHalfToEven(font * 0.6), panelGap: roundHalfToEven(font * 1.2), textWidth: (s: string) => text.textWidthPx(s),
    };
    return present(buildScene(definition, metrics).polar, 'the polar chart');
}

function mount(options: ChartOptions): HTMLElement {
    const root = document.createElement('div');
    document.body.append(root);
    mounted.push(createChart(root, { ...options, ...size }));
    return root;
}

const q = (root: ParentNode, selector: string): Element => present(root.querySelector(selector), selector);

// The middle of what a series is at a name.
const middleOf = (definition: ChartDefinition, position: number, series: string): Point => defined(polarOf(definition).pieces.find(p => p.position === position && p.seriesId === series), 'the piece').middle;

function pointer(root: HTMLElement, type: string, { x, y }: Point, init: PointerEventInit = {}): void {
    const layer = q(root, '.ex-chart-hit');
    if (!(layer instanceof HTMLElement)) {
        throw new Error('A hit layer is an element of the page.');
    }
    const told = { button: 0, bubbles: true, pointerId: 1, offsetX: x - parseFloat(layer.style.left), offsetY: y - parseFloat(layer.style.top), ...init };
    layer.dispatchEvent(new PointerEvent(type, told));
}

function click(root: HTMLElement, at: Point, init: PointerEventInit = {}): void {
    pointer(root, 'pointerdown', at, init);
    pointer(root, 'pointerup', at, init);
}

// A chart whose page holds what is chosen, as a page that hears it does.
function selectable(definition: ChartDefinition): { readonly root: HTMLElement; readonly told: string[][]; readonly clicks: ChartPointClick[] } {
    const told: string[][] = [];
    const clicks: ChartPointClick[] = [];
    return {
        told, clicks,
        root: mount({ definition, selected: [], onSelectionChanged: points => { told.push(points.map(p => String(p.row))); }, onPointClick: c => { clicks.push(c); } }),
    };
}

// The series that are paled while another is followed.
const pale = (root: HTMLElement): readonly (string | null)[] => [...root.querySelectorAll('.ex-chart-paler')].map(node => node.getAttribute('data-series'));

// The same numbers every run, from 0 up to 1.
function numbers(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state * 48271) % 2147483647;
        return state / 2147483647;
    };
}

// Any number of names with any values, some of them missing and some below zero, as shapes or as bars, side by side or in a Stack, on a scale with ends or none.
function anyPolar(seed: number): ChartDefinition {
    const next = numbers(seed);
    const labels = Array.from({ length: 1 + (seed % 23) }, (_, i) => (next() < 0.3 ? `A longer name of criterion ${String(i)}` : `Criterion ${String(i)}`));
    const scale = 10 ** (seed % 7 - 2);
    const isLevel = seed % 2 === 0;
    const value = (): number | null => (next() < 0.1 ? null : Math.round((next() - (seed % 3 === 0 ? 0.4 : 0)) * 1000) / 1000 * scale);
    const isStacked = !isLevel && seed % 5 < 2;
    return new ChartDefinition({
        axis: { values: 'labels', labels },
        polar: { ...(seed % 4 === 1 ? { to: scale * 0.7 } : {}), ...(seed % 8 === 2 ? { from: scale * 0.3 } : {}) },
        ...(seed % 4 === 0 ? { referenceLines: [{ name: 'Usual', from: 0.4 * scale, to: 0.6 * scale }] } : {}),
        series: Array.from({ length: 1 + (seed % 4) }, (_, i) => ({
            id: `s${String(i)}`, name: `Series ${String(i)}`, kind: isLevel ? 'level' : 'amount', ...(isStacked && i < 2 ? { stack: 'All' } : {}), points: labels.map((__, x) => ({ x, y: value() })),
        })),
    });
}

const seeds = Array.from({ length: 160 }, (_, i) => i + 1);

const sizeOf = (seed: number): typeof size => ({ width: 260 + (seed * 97) % 900, height: 240 + (seed * 61) % 500 });

// Where a text stands, by the widths the layout was told.
function boxOf({ text, x, y, anchor }: PolarText): Box {
    const measured = densityText('standard');
    const [width, height] = [measured.textWidthPx(text), measured.fontSizePx];
    return { x: anchor === 'start' ? x : anchor === 'middle' ? x - width / 2 : x - width, y: y - height / 2, width, height };
}

const meet = (a: Box, b: Box): boolean => a.x + a.width > b.x + 1e-6 && b.x + b.width > a.x + 1e-6 && a.y + a.height > b.y + 1e-6 && b.y + b.height > a.y + 1e-6;

describe('a value is as far out as its scale says', () => {
    it('ADR-0960: whatever the values, every name\'s are read on one scale, from the ring it begins at to the last, and what is missing is nowhere', () => {
        for (const seed of seeds) {
            const { pieces, rings, hole, radius, shapes } = polarOf(anyPolar(seed), sizeOf(seed));
            const where = `seed ${String(seed)}`;
            const [inner, outer] = [elementAt(rings, 0), elementAt(rings, rings.length - 1)];
            const perUnit = (outer.radius - inner.radius) / (outer.value - inner.value);
            const isRound = rings.length === 1;
            expect([rings.every(r => r.radius >= hole - 1e-6 && r.radius <= radius + 1e-6), outer.radius], where).toEqual([true, expect.closeTo(radius, 6)]);
            for (const { value, from, to } of pieces) {
                expect([from === null, to === null], where).toEqual([value === null, value === null]);
                if (value !== null && from !== null && to !== null) {
                    expect(Math.min(from, to) >= hole - 1e-6 && Math.max(from, to) <= radius + 1e-6, where).toBe(true);
                    // A bar is as long as its value, wherever in its Stack it stands; a point is as far out as its own.
                    const own = shapes.length === 0 ? to - from : to - inner.radius + inner.value * perUnit;
                    expect(isRound ? 0 : own / perUnit - Number(value), where).toBeCloseTo(0, 6);
                }
            }
        }
    });

    it('ADR-0960: a shape has a corner at every value and at nothing else, and closes only where none is missing', () => {
        for (const seed of seeds.filter(n => n % 2 === 0)) {
            const definition = anyPolar(seed);
            const { pieces, shapes } = polarOf(definition, sizeOf(seed));
            const names = definition.axis.labels.length;
            for (const { seriesId, lines, closed } of shapes) {
                const own = pieces.filter(p => p.seriesId === seriesId);
                const held = own.filter(p => p.value !== null).map(p => p.middle);
                expect(closed, `seed ${String(seed)}`).toBe(held.length === names && names > 2);
                expect(lines.flat().every(corner => held.includes(corner))).toBe(true);
                // Each line joins only names that stand beside one another.
                const at = (corner: Point | undefined): number => own.findIndex(p => p.middle === corner);
                expect(lines.every(line => line.slice(1).every((corner, i) => (at(line[i]) + 1) % names === at(corner)))).toBe(true);
            }
        }
    });

    it('ADR-0960: bars at one name stand beside one another, none over another, whatever their number', () => {
        for (const seed of seeds.filter(n => n % 2 === 1)) {
            const { pieces, width, hole } = polarOf(anyPolar(seed), sizeOf(seed));
            const turns = [...new Set(pieces.map(p => p.turn))].toSorted((a, b) => a - b);
            const apart = turns.map((turn, i) => (i === 0 ? turn + 1 - elementAt(turns, turns.length - 1) : turn - elementAt(turns, i - 1)));
            // Two bars as wide as this meet where the ring they stand on is, or within it.
            expect(turns.length === 1 || apart.every(turn => width / 2 / Math.tan(Math.min(Math.PI / 2 - 1e-9, Math.PI * turn)) <= hole + 1e-6), `seed ${String(seed)}`).toBe(true);
        }
    });

    it('ADR-0960: at every size, the rings stand on the drawing, and no text stands past its edge, and no name over another or over a number', () => {
        for (const seed of seeds) {
            const { width, height } = sizeOf(seed);
            const { centre, radius, texts } = polarOf(anyPolar(seed), { width, height });
            expect(centre.x - radius >= 0 && centre.x + radius <= width && centre.y - radius >= 0 && centre.y + radius <= height, `seed ${String(seed)}`).toBe(true);
            texts.forEach((a, i) => {
                const { x, y, width: wide, height: high } = boxOf(a);
                expect(x >= -1e-6 && x + wide <= width + 1e-6 && y >= -1e-6 && y + high <= height + 1e-6 ? '' : `seed ${String(seed)}: "${a.text}" is cut off`).toBe('');
                const over = texts.slice(i + 1).find(b => meet(boxOf(a), boxOf(b)));
                expect(over === undefined ? '' : `seed ${String(seed)}: "${a.text}" and "${over.text}"`).toBe('');
            });
        }
    });

    it('ADR-0960: the pointer reads the name whose spoke it is nearest to and what it is over, and nothing away from the rings', () => {
        for (const seed of seeds) {
            const polar = polarOf(anyPolar(seed), sizeOf(seed));
            const { pieces, centre, radius, spokes } = polar;
            pieces.forEach((own, i) => {
                const found = elementAt(pieces, polarAt(polar, own.middle.x, own.middle.y, 14));
                // At the middle itself every spoke is as near, and two points in one place are one to the pointer.
                if (own.to !== null && own.to > 1) {
                    expect([found.position, found.middle.x, found.middle.y], `seed ${String(seed)}, piece ${String(i)}`).toEqual([own.position, expect.closeTo(own.middle.x, 6), expect.closeTo(own.middle.y, 6)]);
                }
            });
            spokes.forEach((turn, position) => {
                const [x, y] = onCircle(centre, radius, turn);
                expect(elementAt(pieces, polarAt(polar, x, y, 14)).position).toBe(position);
            });
            expect(polarAt(polar, centre.x + radius + 60, centre.y, 14)).toBe(-1);
        }
    });
});

describe('a polar chart', () => {
    it.each(['level', 'amount'] as const)('ADR-0960: every series is read at the name the pointer is nearest to, and of the %s the one nearest to it stands out in an outline', kind => {
        const definition = funds(kind);
        const root = mount({ definition });
        pointer(root, 'pointermove', middleOf(definition, 1, 'Nordic'));
        const tooltip = q(root, '.ex-chart-tooltip');
        expect(q(tooltip, '.ex-chart-tooltip-position').textContent).toBe('Risk');
        expect(tooltip.textContent).toMatch(/Global.*2\.5.*Nordic.*4\.5/u);
        const outlines = [...root.querySelectorAll('.ex-chart-cell-over')];
        expect([outlines.length, root.querySelectorAll('.ex-chart-guide-line').length]).toEqual([2, 1]);
        // The numbers of the rings are drawn over the outline, which would strike them through.
        expect(outlines.map(outline => outline.compareDocumentPosition(q(root, '.ex-chart-polar-labels')))).toEqual([Node.DOCUMENT_POSITION_FOLLOWING, Node.DOCUMENT_POSITION_FOLLOWING]);
        pointer(root, 'pointermove', { x: 1, y: 40 });
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
    });

    it.each(['level', 'amount'] as const)('ADR-0960, ADR-0935: a click chooses the %s nearest to it and tells its row, and another with Ctrl joins it', kind => {
        const definition = funds(kind);
        const { root, told, clicks } = selectable(definition);
        click(root, middleOf(definition, 1, 'Nordic'));
        expect([told, clicks]).toEqual([[['Nordic Risk']], [{ seriesId: 'Nordic', position: 1, row: 'Nordic Risk' }]]);
        expect(q(root, '.ex-chart-svg').classList.contains('ex-chart-has-selection')).toBe(true);
        click(root, middleOf(definition, 2, 'Global'), { ctrlKey: true });
        expect(told.at(-1)?.toSorted()).toEqual(['Global Cost', 'Nordic Risk']);
    });

    it('ADR-0931, ADR-0960: a pointer on a line between two names, or on a bar, follows its series and pales the others, and one within a shape follows none', () => {
        const [shapes, bars] = [funds('level'), funds('amount')];
        const root = mount({ definition: shapes });
        const { centre } = polarOf(shapes);
        const [return_, risk] = [middleOf(shapes, 0, 'Nordic'), middleOf(shapes, 1, 'Nordic')];
        pointer(root, 'pointermove', { x: (return_.x + risk.x) / 2, y: (return_.y + risk.y) / 2 });
        expect(pale(root)).toEqual(['Global']);
        pointer(root, 'pointermove', centre);
        expect(pale(root)).toEqual([]);
        const beside = mount({ definition: bars });
        pointer(beside, 'pointermove', middleOf(bars, 1, 'Global'));
        expect(pale(beside)).toEqual(['Nordic']);
    });

    it('ADR-0960: a drag from one name to another chooses nothing and narrows nothing', () => {
        const definition = funds('level');
        const { root, told, clicks } = selectable(definition);
        for (const init of [{}, { shiftKey: true }]) {
            pointer(root, 'pointerdown', middleOf(definition, 0, 'Global'), init);
            pointer(root, 'pointermove', middleOf(definition, 2, 'Global'), init);
            expect(root.querySelector('.ex-chart-band')).toBeNull();
            pointer(root, 'pointerup', middleOf(definition, 2, 'Global'), init);
        }
        expect([told, clicks]).toEqual([[], []]);
        expect([...root.querySelectorAll('.ex-chart-toolbar button')].map(b => b.textContent)).not.toContain('Reset range');
    });

    it.each(['level', 'amount'] as const)('ADR-0960, ADR-0930: left and right go around past the last name, up and down to the %s further out or in', kind => {
        const root = mount({ definition: funds(kind) });
        const reader = q(root, '.ex-chart-reader');
        const says = (key: string): string => {
            reader.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
            return String(reader.getAttribute('aria-valuetext'));
        };
        const said = ['ArrowRight', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'End', 'Home'].map(says);
        const read = said.map(text => [/^\w+/u.exec(text)?.[0], /Global|Nordic/u.exec(text)?.[0]]);
        expect(read).toEqual([
            ['Risk', 'Global'], ['Risk', 'Nordic'], ['Risk', 'Nordic'], ['Return', 'Nordic'], ['Record', 'Nordic'], ['Record', 'Global'], ['Return', 'Global'], ['Record', 'Global'], ['Return', 'Global'],
        ]);
        expect(root.querySelector('.ex-chart-tooltip')).not.toBeNull();
    });

    it('ADR-0960: a series hidden in the legend takes its shape and its fill away, and is read no more', () => {
        const root = mount({ definition: new ChartDefinition({ axis: { values: 'labels', labels: criteria }, series: funds('level').series, polar: { to: 5, fill: true } }) });
        // Nordic has no value for Access, so its shape is open and has no fill.
        expect([root.querySelectorAll('.ex-chart-polar-fill').length, root.querySelectorAll('g.ex-chart-series').length]).toEqual([1, 2]);
        q(root, '.ex-chart-legend-entry[data-series="Global"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect([root.querySelectorAll('.ex-chart-polar-fill').length, root.querySelectorAll('g.ex-chart-series').length]).toEqual([0, 1]);
    });

    it('ADR-0960, CH-3: every bar of a series is of one path, every ring of another and every spoke of a third, however many names there are', () => {
        const names = Array.from({ length: 24 }, (_, i) => `${String(i)}:00`);
        const root = mount({
            definition: new ChartDefinition({ axis: { values: 'labels', labels: names }, polar: {}, series: [{ id: 's', name: 'Orders', kind: 'amount', points: names.map((_, x) => ({ x, y: x + 1 })) }] }),
        });
        expect(root.querySelectorAll('g.ex-chart-series > *')).toHaveLength(1);
        expect(root.querySelectorAll('.ex-chart-polar-spokes')).toHaveLength(1);
        // Zero's own is the second.
        expect(root.querySelectorAll('.ex-chart-polar-ring')).toHaveLength(2);
    });
});
