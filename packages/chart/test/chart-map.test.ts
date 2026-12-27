// @vitest-environment happy-dom
// ADR-0961: names on a map. Whether a region is drawn as large as it is and no name stands over another whatever the map, and in a DOM emulation what the pointer, a click and
// the keys do. How one map is laid out, and what is said of it, is the shared cases' (tests/cases/chart/maps.json).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { densityText } from '@ex-grid/core';
import { afterEach, describe, expect, it, beforeAll } from 'vitest';
import { ChartDefinition } from '../src/definition';
import type { ChartOptions, ChartPointClick } from '../src/dom/chart-element';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import { isInShape, nameAt, type PlacedMap } from '../src/placed-map';
import { mapOutlines } from '../src/map-outlines';
import type { Box } from '../src/metrics';
import type { MapOutline } from '../src/model';
import { defined, elementAt, present } from '../src/must';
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

const size = { width: 600, height: 460 };

interface Point { readonly x: number; readonly y: number }

const along = (from: number, to: number): number[] => Array.from({ length: 12 }, (_, i) => from + (to - from) * i / 12);

// A region between two longitudes and two latitudes, with corners along its edges, which on a map are curves.
function between(name: string, west: number, south: number, east: number, north: number): MapOutline {
    return {
        name,
        rings: [[
            ...along(west, east).flatMap(lon => [lon, south]), ...along(south, north).flatMap(lat => [east, lat]), ...along(east, west).flatMap(lon => [lon, north]), ...along(north, south).flatMap(lat => [west, lat]),
        ]],
    };
}

const world = mapOutlines(readFileSync(resolve(import.meta.dirname, '../../../samples/data/countries.geojson'), 'utf8'));

// Laid out as the element lays it out, at its default density.
function mapOf(definition: ChartDefinition, { width, height } = size): PlacedMap {
    const text = densityText('standard');
    const font = text.fontSizePx;
    const metrics = {
        width, height, devicePixelRatio: 2, lineHeight: Math.ceil(font * 1.4), padding: roundHalfToEven(font * 0.6), panelGap: roundHalfToEven(font * 1.2), textWidth: (s: string) => text.textWidthPx(s),
    };
    return present(buildScene(definition, metrics).map, 'the map');
}

const quarters = ['North west', 'North east', 'South west', 'South east'];
const four = [between('North west', 0, 50, 6, 56), between('North east', 6, 50, 12, 56), between('South west', 0, 44, 6, 50), between('South east', 6, 44, 12, 50), between('Beyond', 12, 44, 16, 56)];

// Four regions by their change and by what is held there, with an office in one of them. The south west has no change.
const regions = (changes: readonly (number | null)[] = [1.5, -2, null, 0.5]): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: [...quarters, 'Office'] },
    map: { outlines: four, places: [{ name: 'Office', longitude: 11, latitude: 45 }], centre: 0 },
    series: [
        { id: 'change', name: 'Change', kind: 'level', points: changes.map((y, x) => ({ x, y, row: `change ${String(quarters[x])}` })) },
        { id: 'held', name: 'Held', kind: 'amount', points: [4, 1, 9, 2, 3].map((y, x) => ({ x, y, row: `held ${String([...quarters, 'Office'][x])}` })) },
    ],
});

function mount(options: ChartOptions): HTMLElement {
    const root = document.createElement('div');
    document.body.append(root);
    mounted.push(createChart(root, { ...options, ...size }));
    return root;
}

const q = (root: ParentNode, selector: string): Element => present(root.querySelector(selector), selector);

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

const named = (map: PlacedMap, position: number): PlacedMap['names'][number] => defined(map.names.find(name => name.position === position), `name ${String(position)}`);

// A place in a region, away from its disc and its edge: near its corner to the lower left.
function inRegion(definition: ChartDefinition, position: number): Point {
    const ring = elementAt(present(named(mapOf(definition), position).shape, 'the region').rings, 0);
    const xs = ring.filter((_, i) => i % 2 === 0);
    const ys = ring.filter((_, i) => i % 2 === 1);
    return { x: Math.min(...xs) + 18, y: Math.max(...ys) - 18 };
}

// The same numbers every run, from 0 up to 1.
function numbers(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state * 48271) % 2147483647;
        return state / 2147483647;
    };
}

const seeds = Array.from({ length: 120 }, (_, i) => i + 1);

const sizeOf = (seed: number): typeof size => ({ width: 260 + (seed * 97) % 900, height: 240 + (seed * 61) % 500 });

interface AnyMap { readonly definition: ChartDefinition; readonly outlines: readonly MapOutline[]; readonly bounds: readonly (readonly [west: number, south: number, east: number, north: number])[] }

// Regions side by side, a few or many, in a small part of the globe or all around it, over the 180th meridian or not, some of them without a value; with discs or none.
function anyMap(seed: number): AnyMap {
    const next = numbers(seed);
    const isWorld = seed % 4 === 0;
    // No region is over half the globe.
    const [across, down] = [(isWorld ? 3 : 1) + seed % 6, 1 + seed % 5];
    const [wide, high] = isWorld ? [360, 150] : [4 + next() * 90, 3 + next() * 60];
    const [west, south] = isWorld ? [-180, -70] : [next() * 360 - 180, -75 + next() * (150 - high)];
    const bounds = Array.from({ length: across * down }, (_, i) => {
        const [column, row] = [i % across, Math.floor(i / across)];
        return [west + wide * column / across, south + high * row / down, west + wide * (column + 1) / across, south + high * (row + 1) / down] as const;
    });
    const outlines = bounds.map(([w, s, e, n], i) => between(`Region ${String(i)}${next() < 0.3 ? ' of the longer name' : ''}`, w, s, e, n));
    const kinds = seed % 3 === 0 ? ['level'] as const : seed % 3 === 1 ? ['amount'] as const : ['level', 'amount'] as const;
    return {
        outlines, bounds,
        definition: new ChartDefinition({
            axis: { values: 'labels', labels: outlines.map(o => o.name) }, map: { outlines, ...(seed % 2 === 0 ? { centre: 0 } : {}) },
            series: kinds.map(kind => ({
                id: kind, name: kind, kind, points: outlines.map((_, x) => ({ x, y: next() < 0.1 ? null : kind === 'amount' ? Math.round(next() * 1000) : Math.round(next() * 200 - 100) })),
            })),
        }),
    };
}

const meet = (a: Box, b: Box): boolean => a.x + a.width > b.x + 1e-6 && b.x + b.width > a.x + 1e-6 && a.y + a.height > b.y + 1e-6 && b.y + b.height > a.y + 1e-6;

// Where each name written stands, by the widths the layout was told.
function textBoxes({ names }: PlacedMap): readonly { readonly text: string; readonly position: number; readonly box: Box }[] {
    const measured = densityText('standard');
    return names.flatMap(({ position, text }) => {
        if (text === null) {
            return [];
        }
        const [width, height] = [measured.textWidthPx(text.text), measured.fontSizePx];
        const x = text.anchor === 'start' ? text.x : text.anchor === 'middle' ? text.x - width / 2 : text.x - width;
        return [{ text: text.text, position, box: { x, y: text.y - height / 2, width, height } }];
    });
}

// The outlines a chart on them holds.
const heldBy = (outlines: readonly MapOutline[]): readonly MapOutline[] | undefined =>
    new ChartDefinition({ axis: { values: 'labels', labels: ['Fiji'] }, map: { outlines }, series: [{ id: 'l', name: 'L', kind: 'level', points: [{ x: 0, y: 1 }] }] }).map?.outlines;

describe('a region is as large as it is', () => {
    it('ADR-0961: wherever on the globe, of the whole of it or of a part, one square pixel is as much ground in every region', () => {
        for (const seed of seeds) {
            const { definition, bounds } = anyMap(seed);
            const map = mapOf(definition, sizeOf(seed));
            // Between two latitudes, a turn's share of the globe is as the difference of their sines.
            const each = map.names.filter(name => name.shape !== null).map(({ position, area }) => {
                const [west, south, east, north] = elementAt(bounds, position);
                return area / ((east - west) * (Math.sin(north * Math.PI / 180) - Math.sin(south * Math.PI / 180)));
            });
            // Curves are drawn within half a pixel or so, which a region of a few pixels feels.
            const largest = Math.max(...each);
            expect(Math.min(...each) / largest, `seed ${String(seed)}`).toBeGreaterThan(Math.min(...map.names.map(n => n.area)) > 900 ? 0.97 : 0.8);
        }
    });

    it('ADR-0961: every region stands within the map, its reading within it, and a disc is as large as its value, or three quarters of a pixel', () => {
        for (const seed of seeds) {
            const { definition } = anyMap(seed);
            const { box, names } = mapOf(definition, sizeOf(seed));
            const { width, height } = sizeOf(seed);
            const where = `seed ${String(seed)}`;
            expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, where).toBe(true);
            expect(names.length, where).toBe(definition.axis.labels.length);
            const perArea = names.flatMap(({ shape, disc, middle, position }) => {
                const rings = shape === null ? [] : shape.rings;
                const [xs, ys] = [rings.flatMap(ring => ring.filter((_, i) => i % 2 === 0)), rings.flatMap(ring => ring.filter((_, i) => i % 2 === 1))];
                expect([Math.min(...xs) - box.x, box.x + box.width - Math.max(...xs), Math.min(...ys) - box.y, box.y + box.height - Math.max(...ys)].filter(room => room < -1), where).toEqual([]);
                expect(shape === null || isInShape(shape.rings, middle.x, middle.y), `${where}, name ${String(position)}`).toBe(true);
                const amount = definition.series.find(s => s.kind === 'amount')?.points[position]?.y;
                return disc === null || amount === undefined || amount === null || disc.radius <= 0.75 ? [] : [disc.radius ** 2 / Number(amount)];
            });
            expect(perArea.length === 0 || Math.min(...perArea) / Math.max(...perArea) > 1 - 1e-6, where).toBe(true);
        }
    });

    it('ADR-0961: no name stands over another, past the edge of the map, in another\'s region, as near to another\'s disc as to its own or, in its region, over the border', () => {
        const maps = [...seeds.map(seed => ({ where: `seed ${String(seed)}`, map: mapOf(anyMap(seed).definition, sizeOf(seed)) })), ...[320, 700, 1400].map(width => {
            const labels = world.map(o => o.name).filter(name => name !== '');
            const definition = new ChartDefinition({ axis: { values: 'labels', labels }, map: { outlines: world }, series: [{ id: 'l', name: 'L', kind: 'level', points: labels.map((_, x) => ({ x, y: x })) }] });
            return { where: `the world at ${String(width)}`, map: mapOf(definition, { width, height: width / 2 }) };
        })];
        let written = 0;
        for (const { where, map } of maps) {
            const texts = textBoxes(map);
            written += texts.length;
            texts.forEach((a, i) => {
                const { x, y, width, height } = a.box;
                expect(x >= map.box.x - 1e-6 && x + width <= map.box.x + map.box.width + 1e-6 && y >= map.box.y - 1e-6 && y + height <= map.box.y + map.box.height + 1e-6 ? '' : `${where}: "${a.text}" is cut off`).toBe('');
                const over = texts.slice(i + 1).find(b => meet(a.box, b.box));
                expect(over === undefined ? '' : `${where}: "${a.text}" and "${over.text}"`).toBe('');
                const { shape, disc, area } = named(map, a.position);
                const other = area < 16 ? undefined : map.names.find(o => o.position !== a.position && o.area >= 16 && o.shape !== null && isInShape(o.shape.rings, x + width / 2, y + height / 2));
                expect(other === undefined ? '' : `${where}: "${a.text}" is written in name ${String(other.position)}`).toBe('');
                // Its own is a quarter of a line away at the most, of 20 pixels here.
                const near = disc === null ? undefined : map.names.find(({ position, disc: rim }) => position !== a.position && rim !== null
                    && Math.hypot(Math.max(x - rim.x, 0, rim.x - x - width), Math.max(y - 3 - rim.y, 0, rim.y - y - height - 3)) - rim.radius < 4.5);
                expect(near === undefined ? '' : `${where}: "${a.text}" may be name ${String(near.position)}'s`).toBe('');
                if (disc === null && shape !== null) {
                    const corners = [[x, y], [x + width, y], [x, y + height], [x + width, y + height]] as const;
                    expect(corners.every(([cx, cy]) => isInShape(shape.rings, cx, cy)) ? '' : `${where}: "${a.text}" crosses its border`).toBe('');
                }
            });
        }
        expect(written).toBeGreaterThan(300);
    });

    it('ADR-0961: the pointer reads the region it is in, or the disc it is on, and nothing off the map', () => {
        for (const seed of seeds) {
            const map = mapOf(anyMap(seed).definition, sizeOf(seed));
            map.names.forEach(({ middle, disc, shape }, i) => {
                const found = elementAt(map.names, nameAt(map, middle.x, middle.y, 14));
                // On another's disc it is that one's; on its own ground, its own.
                expect(found.position === i || found.disc !== null || (disc === null && shape === null), `seed ${String(seed)}, name ${String(i)}`).toBe(true);
            });
            expect(nameAt(map, map.box.x - 2, map.box.y + 5, 14)).toBe(-1);
        }
    });

    it('ADR-0961: outlines held once are held as they are, so those sent on to another chart are drawn as the first are', () => {
        expect(heldBy(world)).toBe(world);
        expect(heldBy(world.map(({ name, rings }) => ({ name, rings: rings.map(ring => [...ring]) })))).toEqual(world);
    });
});

// What the reader says once a key is pressed.
function says(root: HTMLElement, key: string): string {
    const reader = q(root, '.ex-chart-reader');
    reader.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    return String(reader.getAttribute('aria-valuetext'));
}

describe('a map', () => {
    it('ADR-0961: the region the pointer is in is read, every series of it, and stands out in an outline; ground is not', () => {
        const definition = regions();
        const root = mount({ definition });
        pointer(root, 'pointermove', inRegion(definition, 1));
        const tooltip = q(root, '.ex-chart-tooltip');
        expect(q(tooltip, '.ex-chart-tooltip-position').textContent).toBe('North east');
        expect(tooltip.textContent).toMatch(/Change.*-2.*Held.*1/u);
        expect(root.querySelectorAll('.ex-chart-cell-over')).toHaveLength(2);
        const beyond = elementAt(mapOf(definition).ground, 0);
        const ring = elementAt(beyond.rings, 0);
        const xs = ring.filter((_, i) => i % 2 === 0);
        pointer(root, 'pointermove', { x: (Math.min(...xs) + Math.max(...xs)) / 2 + 10, y: size.height / 2 });
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
    });

    it('ADR-0961: on a region without a value, no value is read; at a place, what stands there', () => {
        const definition = regions();
        const root = mount({ definition });
        pointer(root, 'pointermove', inRegion(definition, 2));
        expect(q(root, '.ex-chart-tooltip').textContent).toMatch(/South west.*Held.*9/u);
        pointer(root, 'pointermove', named(mapOf(definition), 4).middle);
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('Office');
        expect(q(root, '.ex-chart-tooltip').textContent).toMatch(/Held.*3/u);
    });

    it('ADR-0961, ADR-0935: a click chooses what stands at the name and tells the region\'s row, and another with Ctrl joins it', () => {
        const definition = regions();
        const told: string[][] = [];
        const clicks: ChartPointClick[] = [];
        const root = mount({ definition, selected: [], onSelectionChanged: points => { told.push(points.map(p => String(p.row))); }, onPointClick: c => { clicks.push(c); } });
        click(root, inRegion(definition, 0));
        expect([told, clicks]).toEqual([[['change North west', 'held North west']], [{ seriesId: 'change', position: 0, row: 'change North west' }]]);
        expect(q(root, '.ex-chart-svg').classList.contains('ex-chart-has-selection')).toBe(true);
        click(root, inRegion(definition, 3), { ctrlKey: true });
        expect(told.at(-1)?.toSorted()).toEqual(['change North west', 'change South east', 'held North west', 'held South east']);
    });

    it('ADR-0961: a drag from one region to another chooses nothing and narrows nothing', () => {
        const definition = regions();
        const told: unknown[] = [];
        const root = mount({ definition, selected: [], onSelectionChanged: points => { told.push(points); }, onPointClick: c => { told.push(c); } });
        for (const init of [{}, { shiftKey: true }]) {
            pointer(root, 'pointerdown', inRegion(definition, 0), init);
            pointer(root, 'pointermove', inRegion(definition, 3), init);
            expect(root.querySelector('.ex-chart-band')).toBeNull();
            pointer(root, 'pointerup', inRegion(definition, 3), init);
        }
        expect(told).toEqual([]);
    });

    it('ADR-0961, ADR-0930: the arrows go to the region that way, and Home and End to the first and the last', () => {
        const root = mount({ definition: regions() });
        const said = ['Home', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowUp', 'End'].map(key => /^(?:North|South) (?:west|east)|^Office/u.exec(says(root, key))?.[0]);
        expect(said.slice(0, 2)).toEqual(['North west', 'North east']);
        // The office stands in the south east, and either is below.
        expect(said[2]).toMatch(/South east|Office/u);
        expect(said.slice(3)).toEqual([expect.stringMatching(/South/u), expect.stringMatching(/North/u), expect.stringMatching(/North/u), 'Office']);
        expect(root.querySelector('.ex-chart-tooltip')).not.toBeNull();
    });

    it('ADR-0961: a series hidden in the legend takes its colours or its discs away', () => {
        const root = mount({ definition: regions() });
        const drawn = (): number[] => ['.ex-chart-map-region', '.ex-chart-map-missing', '[data-series="held"].ex-chart-series > *'].map(selector => root.querySelectorAll(selector).length);
        expect(drawn().slice(0, 2)).toEqual([4, 1]);
        q(root, '.ex-chart-legend-entry[data-series="change"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        // Without the Level nothing is missing, and the regions stay to be read by.
        expect(root.querySelectorAll('.ex-chart-map-missing')).toHaveLength(0);
        expect(root.querySelectorAll('[class*="ex-chart-diverge"], [class*="ex-chart-step-"]')).toHaveLength(0);
    });

    it('ADR-0961, CH-3: a map of the world is a path a country, however many corners it has', () => {
        const labels = world.map(o => o.name).filter(name => name !== '');
        const root = mount({ definition: new ChartDefinition({ axis: { values: 'labels', labels }, map: { outlines: world }, series: [{ id: 'l', name: 'L', kind: 'level', points: labels.map((_, x) => ({ x, y: x })) }] }) });
        expect(root.querySelectorAll('.ex-chart-map-region').length).toBeLessThanOrEqual(labels.length);
        // Russia, Fiji and Antarctica are cut at the end of the globe, and have their borders apart.
        expect(root.querySelectorAll('.ex-chart-map-border').length).toBeLessThanOrEqual(4);
        expect(root.querySelectorAll('.ex-chart-svg *').length).toBeLessThan(labels.length * 2 + 80);
    });
});
