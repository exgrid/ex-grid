// @vitest-environment happy-dom
// ADR-0959: a series read on dials. Whether every arc is as long as its value and no text stands over another whatever the values, and in a DOM emulation what the
// pointer, a click and the keys do. How it is laid out, and what is said of it, is the shared cases' (tests/cases/chart/gauges.json).
import { densityText } from '@ex-grid/core';
import { afterEach, describe, expect, it, beforeAll } from 'vitest';
import { ChartDefinition } from '../src/definition';
import type { ChartOptions, ChartPointClick } from '../src/dom/chart-element';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import { gaugeAt, type GaugeText, type PlacedGauge } from '../src/placed-gauge';
import type { Box } from '../src/metrics';
import type { GaugeShape } from '../src/model';
import { elementAt, present } from '../src/must';
import { roundHalfToEven } from '../src/numbers';
import { buildScene } from '../src/whole-scene';
import { takeAllParts } from './taken-parts';

// What a chart draws once its parts have come is what is asked here; late-parts.test.ts holds the time before (ADR-1024).
beforeAll(takeAllParts);

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
});

const size = { width: 600, height: 400 };

interface Point { readonly x: number; readonly y: number }

// What each desk has of its limit: Credit is past its own, Rates has none, and Commodities uses nothing that is known.
const limits = (as: GaugeShape): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: ['Equities', 'Credit', 'FX', 'Rates', 'Commodities'] },
    gauge: { as },
    series: [{
        id: 'used', name: 'Exposure', kind: 'amount', points: [42, 66, 12, 31, null].map((y, x) => ({ x, y, row: `d${String(x)}` })),
        target: { name: 'Limit', values: [50, 60, 80, null, 25].map((value, x) => ({ x, value })) },
    }],
});

// Laid out as the element lays it out, at its default density.
function gaugeOf(definition: ChartDefinition, { width, height } = size): PlacedGauge {
    const text = densityText('standard');
    const font = text.fontSizePx;
    const metrics = {
        width, height, devicePixelRatio: 2, lineHeight: Math.ceil(font * 1.4), padding: roundHalfToEven(font * 0.6), panelGap: roundHalfToEven(font * 1.2), textWidth: (s: string) => text.textWidthPx(s),
    };
    return present(buildScene(definition, metrics).gauge, 'the gauge');
}

function mount(options: ChartOptions): HTMLElement {
    const root = document.createElement('div');
    document.body.append(root);
    mounted.push(createChart(root, { ...options, ...size }));
    return root;
}

const q = (root: ParentNode, selector: string): Element => present(root.querySelector(selector), selector);

const middleOf = (definition: ChartDefinition, position: number): Point => elementAt(gaugeOf(definition).readings, position).middle;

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

// The same numbers every run, from 0 up to 1.
function numbers(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state * 48271) % 2147483647;
        return state / 2147483647;
    };
}

// Any number of names with any values, some of them missing and some below zero, against targets or none, with bands or none, in either form.
function anyGauge(seed: number): ChartDefinition {
    const next = numbers(seed);
    const labels = Array.from({ length: 1 + (seed % 14) }, (_, i) => (next() < 0.3 ? `A longer name of desk ${String(i)}` : `Desk ${String(i)}`));
    const scale = 10 ** (seed % 7 - 2);
    const isLevel = seed % 5 === 0;
    const value = (): number | null => (next() < 0.1 ? null : Math.round((next() - (seed % 3 === 0 ? 0.4 : 0)) * 1000) / 1000 * scale);
    return new ChartDefinition({
        axis: { values: 'labels', labels },
        gauge: { as: seed % 2 === 0 ? 'dials' : 'rings', ...(isLevel ? { from: -scale / 2, to: scale } : {}) },
        ...(seed % 4 === 0 ? { referenceLines: [{ name: 'Warning', from: 0.8 * scale, to: scale }] } : {}),
        series: [{
            id: 's', name: 'Series', kind: isLevel ? 'level' : 'amount', points: labels.map((_, x) => ({ x, y: value() })),
            ...(!isLevel && seed % 4 === 1 ? { target: { name: 'Limit', values: labels.map((_, x) => ({ x, value: next() * scale })) } } : {}),
        }],
    });
}

const seeds = Array.from({ length: 140 }, (_, i) => i + 1);

const sizeOf = (seed: number): typeof size => ({ width: 240 + (seed * 97) % 900, height: 200 + (seed * 61) % 500 });

// Where a text stands, by the widths the layout was told.
function boxOf({ text, x, y, anchor, size: large }: GaugeText): Box {
    const measured = densityText('standard');
    const width = measured.textWidthPx(text) * large;
    const height = measured.fontSizePx * large;
    return { x: anchor === 'start' ? x : anchor === 'middle' ? x - width / 2 : x - width, y: y - height / 2, width, height };
}

const meet = (a: Box, b: Box): boolean => a.x + a.width > b.x + 1e-6 && b.x + b.width > a.x + 1e-6 && a.y + a.height > b.y + 1e-6 && b.y + b.height > a.y + 1e-6;

describe('a dial says its value', () => {
    it('ADR-0959: whatever the values, every arc runs from zero, as long as its value or its share on one scale and never past the scale\'s end, and a needle points at its value', () => {
        for (const seed of seeds) {
            const definition = anyGauge(seed);
            const { begins, ends, readings } = gaugeOf(definition, sizeOf(seed));
            const isLevel = definition.series[0]?.kind === 'level';
            const read = readings.flatMap(r => { const at = r.share ?? (definition.series[0]?.target === undefined ? r.value : null); return at === null ? [] : [{ r, at: Number(at) }]; });
            const longest = read.reduce((most, own) => (Math.abs(own.at) > Math.abs(most) ? own.at : most), 0);
            const reach = read.find(own => own.at === longest)?.r.arc;
            for (const { r, at } of read) {
                const where = `seed ${String(seed)}, name ${String(r.position)}`;
                if (isLevel) {
                    expect([r.arc, r.needle === null], where).toEqual([null, false]);
                    expect(Number(r.needle) >= begins - 1e-9 && Number(r.needle) <= ends + 1e-9, where).toBe(true);
                    continue;
                }
                expect([r.arc === null, r.needle], where).toEqual([at === 0, null]);
                if (r.arc !== null) {
                    const { from, to } = present(reach === undefined ? null : reach, 'the longest arc');
                    const least = 1 / (Math.PI * (r.rim.radius + r.rim.hole));
                    expect(r.arc.to - r.arc.from, where).toBeCloseTo(Math.max(least, Math.abs(at / longest) * (to - from)), 6);
                    expect(r.arc.from >= begins - least && r.arc.to <= ends + least, where).toBe(true);
                }
            }
        }
    });

    it('ADR-0959: at every size, dials and rings stand on the drawing, and no text stands past its edge or over another', () => {
        for (const seed of seeds) {
            const { width, height } = sizeOf(seed);
            const { dials, readings } = gaugeOf(anyGauge(seed), { width, height });
            for (const { middle: { x, y }, rim, bands } of dials) {
                const { radius } = bands ?? rim;
                expect(x - radius >= -1e-6 && x + radius <= width + 1e-6 && y - radius >= -1e-6 && y + radius * Math.SQRT1_2 <= height + 1e-6, `seed ${String(seed)}`).toBe(true);
            }
            const texts = [...dials.flatMap(d => d.texts), ...readings.flatMap(r => r.texts)];
            texts.forEach((a, i) => {
                const { x, y, width: wide, height: high } = boxOf(a);
                expect(x >= -1e-6 && x + wide <= width + 1e-6 && y >= -1e-6 && y + high <= height + 1e-6 ? '' : `seed ${String(seed)}: "${a.text}" is cut off`).toBe('');
                const over = texts.slice(i + 1).find(b => meet(boxOf(a), boxOf(b)));
                expect(over === undefined ? '' : `seed ${String(seed)}: "${a.text}" and "${over.text}"`).toBe('');
            });
        }
    });

    it('ADR-0959: the middle of every arc is over what it reads, and what stands past every dial is over none', () => {
        for (const seed of seeds) {
            const gauge = gaugeOf(anyGauge(seed), sizeOf(seed));
            for (const { middle: { x, y }, position } of gauge.readings.filter(r => r.arc !== null)) {
                expect(gaugeAt(gauge, x, y), `seed ${String(seed)}`).toBe(position);
            }
            expect(gaugeAt(gauge, -10, -10)).toBe(-1);
        }
    });
});

describe('a gauge', () => {
    it.each(['dials', 'rings'] as const)('ADR-0959: the value under the pointer is read with its limit, on %s, and its arc stands out in an outline', as => {
        const definition = limits(as);
        const root = mount({ definition });
        pointer(root, 'pointermove', middleOf(definition, 1));
        const tooltip = q(root, '.ex-chart-tooltip');
        expect(q(tooltip, '.ex-chart-tooltip-position').textContent).toBe('Credit');
        expect(tooltip.textContent).toContain('110% of Limit 60');
        const outlines = [...root.querySelectorAll('.ex-chart-cell-over')];
        expect(outlines).toHaveLength(2);
        // What is written is drawn over the outline, which would strike it through.
        expect(outlines.map(outline => outline.compareDocumentPosition(q(root, '.ex-chart-gauge-labels')))).toEqual([Node.DOCUMENT_POSITION_FOLLOWING, Node.DOCUMENT_POSITION_FOLLOWING]);
        pointer(root, 'pointermove', { x: 1, y: 1 });
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
    });

    it('ADR-0959, ADR-0935: a click chooses a name and tells its row, another with Ctrl joins it, and one on a name without a value lets go', () => {
        const definition = limits('dials');
        const { root, told, clicks } = selectable(definition);
        click(root, middleOf(definition, 1));
        expect([told, clicks]).toEqual([[['d1']], [{ seriesId: 'used', position: 1, row: 'd1' }]]);
        expect(q(root, '.ex-chart-svg').classList.contains('ex-chart-has-selection')).toBe(true);
        click(root, middleOf(definition, 0), { ctrlKey: true });
        expect(told.at(-1)?.toSorted()).toEqual(['d0', 'd1']);
        click(root, middleOf(definition, 4));
        expect(told.at(-1)).toEqual([]);
    });

    it('ADR-0959: a drag from one dial to another chooses nothing and narrows nothing', () => {
        const definition = limits('dials');
        const { root, told, clicks } = selectable(definition);
        for (const init of [{}, { shiftKey: true }]) {
            pointer(root, 'pointerdown', middleOf(definition, 0), init);
            pointer(root, 'pointermove', middleOf(definition, 4), init);
            expect(root.querySelector('.ex-chart-band')).toBeNull();
            pointer(root, 'pointerup', middleOf(definition, 4), init);
        }
        expect([told, clicks]).toEqual([[], []]);
        expect([...root.querySelectorAll('.ex-chart-toolbar button')].map(b => b.textContent)).not.toContain('Reset range');
    });

    it.each([
        // Five dials stand three and two.
        ['dials', ['ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'End'], ['Credit', 'Commodities', 'Commodities', 'Credit', 'Equities', 'Commodities']],
        ['rings', ['ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowUp', 'End'], ['Credit', 'FX', 'Credit', 'Equities', 'Equities', 'Commodities']],
    ] as const)('ADR-0959, ADR-0930: the keys go from name to name as the %s stand', (as, keys, names) => {
        const definition = limits(as);
        const root = mount({ definition });
        const reader = q(root, '.ex-chart-reader');
        const says = (key: string): string => {
            reader.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
            return String(reader.getAttribute('aria-valuetext'));
        };
        expect(keys.map(says).map(text => /^\w+/u.exec(text)?.[0])).toEqual(names);
        expect(says('Home')).toContain('Equities');
        expect(root.querySelector('.ex-chart-tooltip')).not.toBeNull();
    });

    it('ADR-0959: a click in the legend takes the arcs and the dials away, and another brings them back', () => {
        const root = mount({ definition: limits('dials') });
        const entry = (): Element => q(root, '.ex-chart-legend-entry[data-series="used"]');
        entry().dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(root.querySelectorAll('.ex-chart-gauge-value, g.ex-chart-series')).toHaveLength(0);
        entry().dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(root.querySelectorAll('.ex-chart-gauge-value')).toHaveLength(4);
    });

    it('ADR-0959, CH-3: every arc is of one path, and every track of another, however many dials there are', () => {
        const names = Array.from({ length: 12 }, (_, i) => `Desk ${String(i)}`);
        const root = mount({
            definition: new ChartDefinition({ axis: { values: 'labels', labels: names }, gauge: {}, series: [{ id: 's', name: 'Used', kind: 'amount', points: names.map((_, x) => ({ x, y: x + 1 })) }] }),
        });
        expect(root.querySelectorAll('g.ex-chart-series > *')).toHaveLength(1);
        expect(root.querySelectorAll('.ex-chart-gauge-track')).toHaveLength(1);
    });
});
