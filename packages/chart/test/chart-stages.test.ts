// @vitest-environment happy-dom
// ADR-0952: stages something goes through. Whether a bar is as wide as its value whatever the values, and in a DOM emulation what the pointer, a click and the keys
// do on a funnel. How it is laid out, and what the files say, is the shared cases' (tests/cases/chart/stages.json).
import { densityText } from '@ex-grid/core';
import { afterEach, describe, expect, it, beforeAll } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartOptions, ChartPointClick } from '../src/dom/chart-element';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { Box } from '../src/metrics';
import type { ChartSeriesOptions, StageShape } from '../src/model';
import { defined, present } from '../src/must';
import { roundHalfToEven } from '../src/numbers';
import { buildScene } from '../src/whole-scene';
import type { PlacedStage, PlacedStages, StageText } from '../src/placed-stages';
import { takeAllParts } from './taken-parts';

// What a chart draws once its parts have come is what is asked here; late-parts.test.ts holds the time before (ADR-1024).
beforeAll(takeAllParts);

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
});

const stages = (id: string, name: string, values: readonly (number | null)[]): ChartSeriesOptions =>
    ({ id, name, kind: 'stage', points: values.map((y, x) => ({ x, y, row: `${id}${String(x)}` })) });

const chartOf = (labels: readonly string[], series: ChartDefinitionOptions['series'], as: StageShape = 'funnel', down = true): ChartDefinition =>
    new ChartDefinition({ axis: { values: 'labels', labels: [...labels], down }, series, stages: { as, title: 'Requests' } });

// A month's requests for a price, and how far they got.
const month = (as: StageShape = 'funnel', down = true): ChartDefinition => chartOf(['Asked', 'Quoted', 'Traded', 'Settled'],
    [stages('b', 'Banks', [700, 600, 250, 200]), stages('f', 'Funds', [500, 300, 50, 40])], as, down);

const size = { width: 600, height: 400 };

// Laid out as the element lays it out, at its default density.
function stagesOf(definition: ChartDefinition): PlacedStages {
    const text = densityText('standard');
    const font = text.fontSizePx;
    const metrics = {
        ...size, devicePixelRatio: 2, lineHeight: Math.ceil(font * 1.4), padding: roundHalfToEven(font * 0.6), panelGap: roundHalfToEven(font * 1.2), textWidth: (s: string) => text.textWidthPx(s),
    };
    return present(buildScene(definition, metrics).stages, 'the stages');
}

function mount(options: ChartOptions): HTMLElement {
    const root = document.createElement('div');
    document.body.append(root);
    mounted.push(createChart(root, { ...options, ...size }));
    return root;
}

const q = (root: ParentNode, selector: string): Element => present(root.querySelector(selector), selector);

interface Point { readonly x: number; readonly y: number }

const own = (definition: ChartDefinition, series: string, stage: number): PlacedStage =>
    defined(stagesOf(definition).stages.find(s => s.seriesId === series && s.stage === stage), `${series} at ${String(stage)}`);

const middleOf = (definition: ChartDefinition, series: string, stage: number): Point => own(definition, series, stage).middle;

// Halfway along the shape that leads to a stage, on a side of its middle.
function before(definition: ChartDefinition, series: string, stage: number): Point {
    const { join } = own(definition, series, stage);
    return { x: join.reduce((sum, c) => sum + c.x, 0) / join.length, y: join.reduce((sum, c) => sum + c.y, 0) / join.length };
}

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

// Any number of stages of any values, some of them missing, in either form and either way.
function anyStages(seed: number): ChartDefinition {
    const next = numbers(seed);
    const names = Array.from({ length: 1 + (seed % 9) }, (_, i) => (next() < 0.3 ? `A longer name of stage ${String(i)}` : `Stage ${String(i)}`));
    const values = (): (number | null)[] => names.map(() => (next() < 0.1 ? null : Math.floor(next() ** 3 * 1000)));
    return chartOf(names, Array.from({ length: 1 + (seed % 3) }, (_, i) => stages(String(i), `S${String(i)}`, values())), seed % 2 === 0 ? 'funnel' : 'pyramid', seed % 5 < 3);
}

const seeds = Array.from({ length: 90 }, (_, i) => i + 1);

// Where a text stands, by the widths the layout was told.
function boxOf({ text, x, y, anchor }: StageText): Box {
    const measured = densityText('standard');
    const width = measured.textWidthPx(text);
    const height = measured.fontSizePx;
    return { x: anchor === 'start' ? x : anchor === 'middle' ? x - width / 2 : x - width, y: y - height / 2, width, height };
}

// How wide the first bar of a path is.
function firstWidth(d: string): number {
    const [, left, right] = present(/^M([\d.]+),[\d.]+H([\d.]+)/u.exec(d), 'a bar\'s outline');
    return Number(right) - Number(left);
}

const meet = (a: Box, b: Box): boolean => a.x + a.width > b.x + 1e-6 && b.x + b.width > a.x + 1e-6 && a.y + a.height > b.y + 1e-6 && b.y + b.height > a.y + 1e-6;

describe('a bar says its value', () => {
    it('ADR-0952: whatever the values, every bar is as wide as its value on one scale, or a line where that is less than a pixel, and stands in the middle of its lane', () => {
        for (const seed of seeds) {
            const { stages: placed, down } = stagesOf(anyStages(seed));
            const most = Math.max(0, ...placed.flatMap(s => (s.value === null ? [] : [Number(s.value)])));
            const wide = ({ width, height }: Box): number => (down ? width : height);
            const lane = Math.max(...placed.flatMap(s => (s.bar === null ? [] : [wide(s.bar)])));
            for (const { bar, value, middle } of placed) {
                expect(bar === null, `seed ${String(seed)}`).toBe(value === null);
                if (bar !== null) {
                    expect(wide(bar), `seed ${String(seed)}`).toBeCloseTo(Math.max(1, most === 0 ? 0 : Number(value) / most * lane), 6);
                    expect(down ? bar.x + bar.width / 2 : bar.y + bar.height / 2).toBeCloseTo(down ? middle.x : middle.y, 6);
                }
            }
        }
    });

    it('ADR-0952: bars cover none of each other and stand on the drawing, and no text written stands over another', () => {
        for (const seed of seeds) {
            const { stages: placed, names } = stagesOf(anyStages(seed));
            const bars = placed.flatMap(s => (s.bar === null ? [] : [s.bar]));
            bars.forEach((a, i) => {
                expect(a.x >= -1e-6 && a.y >= -1e-6 && a.x + a.width <= size.width + 1e-6 && a.y + a.height <= size.height + 1e-6, `seed ${String(seed)}`).toBe(true);
                expect(bars.slice(i + 1).some(b => meet(a, b)), `seed ${String(seed)}`).toBe(false);
            });
            const texts = [...names, ...placed.flatMap(s => s.texts)];
            texts.forEach((a, i) => {
                const over = texts.slice(i + 1).find(b => meet(boxOf(a), boxOf(b)));
                expect(over === undefined ? '' : `seed ${String(seed)}: "${a.text}" and "${over.text}"`).toBe('');
            });
        }
    });
});

describe('a chart of Stages', () => {
    it('ADR-0952: the stage under the pointer is read with its shares, over its bar and over the shape that leads to it, and stands out in an outline', () => {
        const definition = month();
        const root = mount({ definition });
        for (const at of [middleOf(definition, 'b', 2), before(definition, 'b', 2)]) {
            pointer(root, 'pointermove', at);
            const tooltip = q(root, '.ex-chart-tooltip');
            expect(q(tooltip, '.ex-chart-tooltip-position').textContent).toBe('Traded');
            expect([...tooltip.querySelectorAll('.ex-chart-tooltip-column')].map(c => [...c.children].map(part => part.textContent))).toEqual([['Share of Quoted (600)', '41.7%'], ['Share of Asked (700)', '35.7%']]);
            const outlines = [...root.querySelectorAll('.ex-chart-cell-over')];
            expect(outlines).toHaveLength(2);
            // What is written is drawn over the outline, which would strike it through.
            expect(outlines.map(outline => outline.compareDocumentPosition(q(root, '.ex-chart-stage-labels')))).toEqual([Node.DOCUMENT_POSITION_FOLLOWING, Node.DOCUMENT_POSITION_FOLLOWING]);
        }
        // Between the two lanes at the last stage, where both bars are short, nothing is read.
        pointer(root, 'pointermove', { x: (middleOf(definition, 'b', 3).x + middleOf(definition, 'f', 3).x) / 2, y: middleOf(definition, 'b', 3).y });
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
    });

    it('ADR-0952, ADR-0935: a click chooses a stage and tells its row, another with Ctrl joins it, and one beside them all lets go', () => {
        const definition = month();
        const { root, told, clicks } = selectable(definition);
        click(root, middleOf(definition, 'f', 1));
        expect(told).toEqual([['f1']]);
        expect(clicks).toEqual([{ seriesId: 'f', position: 1, row: 'f1' }]);
        expect(q(root, '.ex-chart-svg').classList.contains('ex-chart-has-selection')).toBe(true);
        click(root, middleOf(definition, 'b', 1), { ctrlKey: true });
        expect(told.at(-1)?.toSorted()).toEqual(['b1', 'f1']);
        click(root, { x: (middleOf(definition, 'b', 3).x + middleOf(definition, 'f', 3).x) / 2, y: middleOf(definition, 'b', 3).y });
        expect(told.at(-1)).toEqual([]);
    });

    it('ADR-0952: a drag from one stage to another chooses nothing and narrows nothing', () => {
        const definition = month();
        const { root, told, clicks } = selectable(definition);
        for (const init of [{}, { shiftKey: true }]) {
            pointer(root, 'pointerdown', middleOf(definition, 'b', 0), init);
            pointer(root, 'pointermove', middleOf(definition, 'b', 3), init);
            expect(root.querySelector('.ex-chart-band')).toBeNull();
            pointer(root, 'pointerup', middleOf(definition, 'b', 3), init);
        }
        expect([told, clicks]).toEqual([[], []]);
        expect([...root.querySelectorAll('.ex-chart-toolbar button')].map(b => b.textContent)).not.toContain('Reset range');
    });

    it.each([
        ['down', 'funnel', true, ['ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowLeft']],
        ['up a pyramid, whose first is at the foot', 'pyramid', true, ['ArrowUp', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft']],
        ['across', 'funnel', false, ['ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowLeft', 'ArrowUp']],
    ] as const)('ADR-0952, ADR-0930: the keys go from stage to stage as they stand, %s, and to the same stage of the series beside', (_, as, down, keys) => {
        const root = mount({ definition: month(as, down) });
        const reader = q(root, '.ex-chart-reader');
        const says = (key: string): string => {
            reader.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
            return String(reader.getAttribute('aria-valuetext'));
        };
        expect([...keys].map(says).map(text => /^(\w+).*?(Banks|Funds)/u.exec(text)?.slice(1).join(' '))).toEqual(['Quoted Banks', 'Quoted Funds', 'Traded Funds', 'Quoted Funds', 'Quoted Banks']);
        expect(root.querySelector('.ex-chart-tooltip')).not.toBeNull();
    });

    it('ADR-0952: a click in the legend takes a series away, and the other has the room', () => {
        const definition = month();
        const root = mount({ definition });
        const outline = (): string => String(q(root, 'g.ex-chart-series[data-series="f"] .ex-chart-stage-bar').getAttribute('d'));
        const all = outline();
        q(root, '.ex-chart-legend-entry[data-series="b"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(root.querySelectorAll('g.ex-chart-series')).toHaveLength(1);
        expect(firstWidth(outline())).toBeGreaterThan(firstWidth(all) * 2);
    });

    it('ADR-0952, CH-3: a series is drawn in two paths, however many stages it goes through', () => {
        const names = Array.from({ length: 400 }, (_, i) => `Step ${String(i)}`);
        const root = mount({ definition: chartOf(names, [stages('s', 'Steps', names.map((_, i) => 1000 - i))]) });
        expect(root.querySelectorAll('g.ex-chart-series > *')).toHaveLength(2);
        // What frames every chart's drawing has that class, and a bar's fill on it would be inherited by all that is drawn.
        expect(root.querySelectorAll('.ex-chart-stage')).toHaveLength(1);
        expect(root.querySelectorAll('.ex-chart-svg *').length).toBeLessThan(100);
    });
});
