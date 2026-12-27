// @vitest-environment happy-dom
// ADR-0954: names that Edges join. Whether a tree and a network are drawn as a reader takes them whatever the names and the Edges, and in a DOM emulation what the
// pointer, a click and the keys do on both. Where each places its Nodes, and what the files say, is the shared cases' (tests/cases/chart/nodes.json).
import { densityText } from '@ex-grid/core';
import { afterEach, describe, expect, it, beforeAll } from 'vitest';
import { ChartDefinition } from '../src/definition';
import type { ChartOptions, ChartPointClick } from '../src/dom/chart-element';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { Box } from '../src/metrics';
import type { ChartNode, NodeDrawing, NodeEdge } from '../src/model';
import { defined, elementAt, present } from '../src/must';
import { middleOfNode, type NodePlace, type NodeText, type PlacedNodes } from '../src/placed-nodes';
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

const chartOf = (groups: readonly (readonly ChartNode[])[], nodes: NodeDrawing): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: [] }, nodes, series: groups.map((own, i) => ({ id: String(i), name: `S${String(i)}`, kind: 'node' as const, nodes: own })),
});

// Who reports to whom, in two offices.
const staff = (): ChartDefinition => chartOf([
    [{ name: 'Mori', detail: 'Head', row: 'p1' }, { name: 'Sato', detail: 'Rates', row: 'p2' }, { name: 'Ito', row: 'p4' }, { name: 'Abe', row: 'p5' }],
    [{ name: 'Clark', detail: 'Credit', row: 'p3' }, { name: 'Reed', row: 'p6' }],
], { edges: [['p1', 'p2'], ['p1', 'p3'], ['p2', 'p4'], ['p2', 'p5'], ['p3', 'p6']].map(([from, to]) => ({ from: present(from, 'from'), to: present(to, 'to') })) });

// Who deals with whom, two banks apart from the others.
const dealers = (more: Partial<NodeDrawing> = {}): ChartDefinition => chartOf([
    ['Akari', 'Borealis', 'Cobalt', 'Delmar'].map(name => ({ name, row: name[0] })), ['Eastgate', 'Fenwick'].map(name => ({ name, row: name[0] })),
], { as: 'network', edges: [{ from: 'A', to: 'B', text: '10m' }, { from: 'A', to: 'C' }, { from: 'C', to: 'D' }, { from: 'E', to: 'F' }], ...more });

const size = { width: 600, height: 400 };

const text = densityText('standard');
const lineHeight = Math.ceil(text.fontSizePx * 1.4);
const textWidth = (s: string): number => text.textWidthPx(s);

// Laid out as the element lays it out, at its default density.
function nodesOf(definition: ChartDefinition, at: { readonly width: number; readonly height: number } = size, hidden: readonly string[] = []): PlacedNodes {
    const font = text.fontSizePx;
    return present(buildScene(definition, { ...at, devicePixelRatio: 2, lineHeight, padding: roundHalfToEven(font * 0.6), panelGap: roundHalfToEven(font * 1.2), textWidth }, { view: { hidden } }).nodes, 'the nodes');
}

function mount(options: ChartOptions): HTMLElement {
    const root = document.createElement('div');
    document.body.append(root);
    mounted.push(createChart(root, { ...options, ...size }));
    return root;
}

const q = (root: ParentNode, selector: string): Element => present(root.querySelector(selector), selector);

const nameAt = (definition: ChartDefinition, node: number): string => elementAt(definition.series.flatMap(s => (s.nodes === undefined ? [] : [...s.nodes])), node).name;

// `count` names, each joined to the one that has `under` of them.
const many = (count: number, nodes: NodeDrawing, under: number): ChartDefinition => chartOf([Array.from({ length: count }, (_, row) => ({ name: `Firm ${String(row)}`, row }))], {
    ...nodes, edges: Array.from({ length: count - 1 }, (_, i) => ({ from: Math.floor(i / under), to: i + 1 })),
});

// What the tooltip says in columns.
const columns = (root: HTMLElement): (string | null)[][] => [...root.querySelectorAll('.ex-chart-tooltip .ex-chart-tooltip-column')].map(c => [...c.children].map(own => own.textContent));

// What the reader names after each of `keys`, pressed one after another.
const walk = (definition: ChartDefinition, keys: readonly string[]): string[] => {
    const root = mount({ definition });
    const reader = q(root, '.ex-chart-reader');
    return keys.map(key => {
        reader.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        return defined(String(reader.getAttribute('aria-valuetext')).split(/[:,.]/u)[0], 'what the reader says');
    });
};

// The middle of a Node by its name, and of an Edge by the names it joins.
function placeOf(definition: ChartDefinition, name: string, other?: string): NodePlace {
    const placed = nodesOf(definition);
    const called = (i: number): string => nameAt(definition, elementAt(placed.nodes, i).node);
    return middleOfNode(placed, other === undefined ? placed.nodes.findIndex((_, i) => called(i) === name) : placed.nodes.length + placed.edges.findIndex(e => called(e.from) === name && called(e.to) === other));
}

function pointer(root: HTMLElement, type: string, { x, y }: NodePlace, init: PointerEventInit = {}): void {
    const layer = q(root, '.ex-chart-hit');
    if (!(layer instanceof HTMLElement)) {
        throw new Error('A hit layer is an element of the page.');
    }
    const told = { button: 0, bubbles: true, pointerId: 1, offsetX: x - parseFloat(layer.style.left), offsetY: y - parseFloat(layer.style.top), ...init };
    layer.dispatchEvent(new PointerEvent(type, told));
}

function click(root: HTMLElement, at: NodePlace, init: PointerEventInit = {}): void {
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

const words = ['Rates', 'Credit', 'Derivatives', 'Structured', 'Operations', 'Risk', 'Legal', 'Treasury'];

function anyNodes(seed: number, count: number): readonly (readonly ChartNode[])[] {
    const next = numbers(seed);
    const word = (): string => elementAt(words, Math.floor(next() * words.length));
    const nodes = Array.from({ length: count }, (_, row): ChartNode => ({
        name: Array.from({ length: 1 + Math.floor(next() * 2) }, word).join(' '), row, ...(next() < 0.5 ? { detail: `${word()} ${word()}` } : {}), ...(next() < 0.4 ? { value: Math.floor(next() * 5000) } : {}),
    }));
    return [0, 1].map(series => nodes.filter((_, i) => i % 2 === series)).filter(own => own.length > 0);
}

// Every Node but the first under one before it, but for a few at the top beside it.
function anyTree(seed: number): ChartDefinition {
    const next = numbers(seed * 7);
    const count = 2 + (seed % 40);
    const edges = Array.from({ length: count - 1 }, (_, i): NodeEdge => ({ from: Math.floor(next() * (i + 1)), to: i + 1 })).filter(() => next() > 0.06);
    return chartOf(anyNodes(seed, count), { edges, ...(seed % 5 === 0 ? { across: seed % 2 === 0 } : {}) });
}

function anyNetwork(seed: number): ChartDefinition {
    const next = numbers(seed * 11);
    const count = 3 + (seed % 45);
    const pairs = new Map(Array.from({ length: Math.floor(count * (0.7 + next())) }, () => [Math.floor(next() * count), Math.floor(next() * count)].toSorted((a, b) => a - b))
        .filter(([a, b]) => a !== b).map(([from = 0, to = 0]) => [`${String(from)} ${String(to)}`, { from, to, ...(next() < 0.3 ? { text: `${String(Math.floor(next() * 100))}%` } : {}) }]));
    return chartOf(anyNodes(seed, count), { as: 'network', directed: seed % 2 === 0, edges: [...pairs.values()] });
}

const seeds = Array.from({ length: 80 }, (_, i) => i + 1);
const sizes = [size, { width: 1400, height: 800 }, { width: 380, height: 560 }];

const touch = (a: Box, b: Box): boolean => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1e-6;
const holds = (outer: Box, inner: Box): boolean => inner.x >= outer.x - 1e-6 && inner.x + inner.width <= outer.x + outer.width + 1e-6 && inner.y >= outer.y - 1e-6 && inner.y + inner.height <= outer.y + outer.height + 1e-6;

const boxOf = ({ x, y, anchor, text: own }: NodeText): Box => {
    const width = textWidth(own);
    return { x: anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2, y: y - lineHeight / 2, width, height: lineHeight };
};

const dotOf = ({ middle: { x, y }, radius }: PlacedNodes['nodes'][number]): Box | null => (radius === null ? null : { x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius });

const apart = (boxes: readonly Box[]): boolean => boxes.every((a, i) => boxes.slice(i + 1).every(b => !touch(a, b)));

// Every tree at every size, with how many were drawn as boxes, so that a rule over boxes is not kept by drawing none.
function* trees(): Generator<{ readonly definition: ChartDefinition; readonly placed: PlacedNodes; readonly at: string; readonly room: Box }> {
    for (const seed of seeds) {
        for (const own of sizes) {
            const definition = anyTree(seed);
            yield { definition, placed: nodesOf(definition, own), at: `seed ${String(seed)}, ${String(own.width)} by ${String(own.height)}`, room: { x: 0, y: 0, ...own } };
        }
    }
}

describe('a tree is read from the one above to those under it', () => {
    it('ADR-0954, CH-118: whatever the names, every Node is drawn on the chart, no box touches another, and what is written in one is whole and in it', () => {
        let boxed = 0;
        for (const { definition, placed: { nodes }, at, room } of trees()) {
            expect(nodes.length, at).toBe(definition.series.reduce((sum, s) => sum + s.points.length, 0));
            const boxes = nodes.flatMap(({ box }) => (box === null ? [] : [box]));
            boxed += boxes.length;
            expect(boxes.every(box => holds(room, box)), at).toBe(true);
            expect(apart(boxes), at).toBe(true);
            for (const { box, texts, node } of nodes) {
                if (box !== null) {
                    expect(texts.every(own => holds(box, boxOf(own))), at).toBe(true);
                    expect(texts.filter(own => own.says === 'name').map(own => own.text).join(' '), at).toBe(nameAt(definition, node));
                }
            }
        }
        expect(boxed).toBeGreaterThan(1000);
    });

    it('ADR-0954, CH-118: every line leaves the box above and comes to the one under it, square, and crosses no other box', () => {
        let lines = 0;
        for (const { placed: { nodes, edges, across }, at } of trees()) {
            for (const { from, to, line } of edges) {
                const [above, under] = [elementAt(nodes, from), elementAt(nodes, to)];
                if (above.box === null || under.box === null) {
                    continue;
                }
                lines += 1;
                expect(across ? above.box.x + above.box.width <= under.box.x : above.box.y + above.box.height <= under.box.y, at).toBe(true);
                const reaches = (box: Box, { x, y }: NodePlace): boolean => holds({ x: box.x - 1e-6, y: box.y - 1e-6, width: box.width + 2e-6, height: box.height + 2e-6 }, { x, y, width: 0, height: 0 });
                expect(reaches(above.box, elementAt(line, 0)) && reaches(under.box, elementAt(line, line.length - 1)), at).toBe(true);
                for (const [i, b] of line.slice(1).entries()) {
                    const a = elementAt(line, i);
                    expect(a.x === b.x || a.y === b.y, at).toBe(true);
                    const stretch = { x: Math.min(a.x, b.x) - 0.01, y: Math.min(a.y, b.y) - 0.01, width: Math.abs(a.x - b.x) + 0.02, height: Math.abs(a.y - b.y) + 0.02 };
                    expect(nodes.every((n, other) => other === from || other === to || n.box === null || !touch(stretch, n.box)), `${at}, line ${String(from)} to ${String(to)}`).toBe(true);
                }
            }
        }
        expect(lines).toBeGreaterThan(500);
    });

    it('ADR-0954, CH-3: what is drawn does not grow with what cannot be read', () => {
        expect(mount({ definition: many(6000, { as: 'tree' }, 8) }).querySelectorAll('*').length).toBeLessThan(700);
    });
});

describe('a network stands as its Edges join it', () => {
    it('ADR-0954, CH-120: whatever the names and the Edges, every dot and every text is on the chart, and no text lies over another or over a dot', () => {
        let written = 0;
        for (const seed of seeds) {
            for (const own of sizes) {
                const at = `seed ${String(seed)}, ${String(own.width)} by ${String(own.height)}`;
                const { nodes, texts } = nodesOf(anyNetwork(seed), own);
                const said = [...texts, ...nodes.flatMap(n => [...n.texts])].map(boxOf);
                const dots = nodes.map(n => present(dotOf(n), 'a dot'));
                written += said.length;
                expect([...said, ...dots].every(box => holds({ x: 0, y: 0, ...own }, box)), at).toBe(true);
                expect(apart(said), at).toBe(true);
                expect(said.every(box => dots.every(dot => !touch(box, dot))), at).toBe(true);
            }
        }
        expect(written).toBeGreaterThan(2000);
    });

    it('ADR-0954, CH-119: the same data is the same picture, and a series hidden leaves its place empty', () => {
        for (const seed of seeds) {
            const [definition, whole] = [anyNetwork(seed), nodesOf(anyNetwork(seed))];
            expect(nodesOf(definition), `seed ${String(seed)}`).toEqual(whole);
            for (const { id } of definition.series) {
                const left = new Map(nodesOf(definition, size, [id]).nodes.map(n => [n.node, n]));
                const stood = whole.nodes.filter(n => n.seriesId !== id);
                expect([...left.keys()], `seed ${String(seed)}, without ${id}`).toEqual(stood.map(n => n.node));
                expect(stood.filter(n => left.get(n.node)?.middle.x !== n.middle.x || left.get(n.node)?.middle.y !== n.middle.y)).toEqual([]);
                // A name written before is written where it was.
                expect(stood.filter(({ node, texts: [name] }) => name !== undefined && left.get(node)?.texts[0]?.x !== name.x)).toEqual([]);
            }
        }
        const definition = dealers();
        const root = mount({ definition });
        const dots = (): (string | null)[] => ['0', '1'].map(id => { const own = root.querySelector(`.ex-chart-series[data-series="${id}"] .ex-chart-node-dot`); return own === null ? null : own.getAttribute('d'); });
        const [first] = dots();
        q(root, '.ex-chart-legend-entry[data-series="1"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(dots()).toEqual([first, null]);
    });

    it('ADR-0954, CH-3: what is drawn does not grow with what cannot be read, and more than a thousand names are not drawn', () => {
        expect(mount({ definition: many(900, { as: 'network' }, 3) }).querySelectorAll('*').length).toBeLessThan(700);
        expect(nodesOf(many(1001, { as: 'network' }, 3)).nodes).toEqual([]);
    });
});

describe('a chart of Nodes', () => {
    it('ADR-0954, CH-121: the box under the pointer is read with who is above it and how many are under it, and stands out in an outline', () => {
        const definition = staff();
        const root = mount({ definition });
        pointer(root, 'pointermove', placeOf(definition, 'Mori'));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toBe('Mori, Head');
        expect(columns(root)).toEqual([['Directly under it', '2'], ['Under it in all', '5']]);
        expect(root.querySelectorAll('.ex-chart-cell-over')).toHaveLength(2);
        pointer(root, 'pointermove', placeOf(definition, 'Reed'));
        expect(columns(root)).toEqual([['Under', 'Clark']]);
        // Beside the boxes nothing is read.
        pointer(root, 'pointermove', { x: 2, y: 398 });
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
    });

    it('ADR-0954, CH-121: a dot is read with whom it is joined to, and an Edge with its two ends and what it says', () => {
        for (const [directed, joined, named] of [[false, 'Joined to (2)', 'Akari – Borealis'], [true, 'Goes to (2)', 'Akari → Borealis']] as const) {
            const definition = dealers({ directed });
            const root = mount({ definition });
            pointer(root, 'pointermove', placeOf(definition, 'Akari'));
            expect(columns(root)).toEqual([[joined, 'Borealis, Cobalt']]);
            pointer(root, 'pointermove', placeOf(definition, 'Akari', 'Borealis'));
            expect(q(root, '.ex-chart-tooltip-position').textContent).toBe(named);
            expect(columns(root)).toEqual([['Edge', '10m']]);
            // An arrow is filled over the outlines and is not outlined itself, which would run on into the dot.
            expect(root.querySelectorAll('.ex-chart-node-arrow-over')).toHaveLength(directed ? 1 : 0);
            expect([...root.querySelectorAll('.ex-chart-cell-over')].map(own => own.getAttribute('d')?.match(/L/gu)?.length)).toEqual([1, 1]);
        }
    });

    it('ADR-0954, ADR-0935: a click chooses a Node and tells its row, one on an Edge chooses the two it joins, and one beside them all lets go', () => {
        const definition = dealers();
        const { root, told, clicks } = selectable(definition);
        click(root, placeOf(definition, 'Fenwick'));
        expect([told, clicks]).toEqual([[['F']], [{ seriesId: '1', position: 1, row: 'F' }]]);
        expect(q(root, '.ex-chart-svg').classList.contains('ex-chart-has-selection')).toBe(true);
        click(root, placeOf(definition, 'Cobalt', 'Delmar'));
        expect(told.at(-1)?.toSorted()).toEqual(['C', 'D']);
        // An Edge is no row, so no click is told of it.
        expect(clicks).toHaveLength(1);
        click(root, placeOf(definition, 'Akari'), { ctrlKey: true });
        expect(told.at(-1)?.toSorted()).toEqual(['A', 'C', 'D']);
        click(root, { x: 1, y: 1 });
        expect(told.at(-1)).toEqual([]);
        const tree = selectable(staff());
        click(tree.root, placeOf(staff(), 'Sato'));
        expect(tree.told).toEqual([['p2']]);
    });

    it('ADR-0954: a drag from one Node to another chooses nothing and narrows nothing', () => {
        for (const definition of [staff(), dealers()]) {
            const { root, told, clicks } = selectable(definition);
            const [first, last] = definition.nodes?.as === 'tree' ? ['Ito', 'Reed'] : ['Borealis', 'Delmar'];
            for (const init of [{}, { shiftKey: true }]) {
                pointer(root, 'pointerdown', placeOf(definition, present(first, 'first')), init);
                pointer(root, 'pointermove', placeOf(definition, present(last, 'last')), init);
                expect(root.querySelector('.ex-chart-band')).toBeNull();
                pointer(root, 'pointerup', placeOf(definition, present(last, 'last')), init);
            }
            expect([told, clicks]).toEqual([[], []]);
            // There is no range of an axis to ask for, nor to go back from.
            expect([...root.querySelectorAll('.ex-chart-toolbar button')].map(b => b.textContent)).not.toContain('Reset range');
        }
    });

    it('ADR-0954, ADR-0930, CH-121: the keys go where the eye does in a tree, and from Edge to Edge and to either end of one in a network', () => {
        expect(walk(staff(), ['Home', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowUp'])).toEqual(['Mori', 'Sato', 'Clark', 'Reed', 'Abe', 'Sato', 'Mori']);
        // Run across the page, those under one stand on its right.
        const across = new ChartDefinition({ axis: staff().axis, series: staff().series, nodes: { ...present(staff().nodes, 'nodes'), across: true } });
        expect(walk(across, ['Home', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowLeft'])).toEqual(['Mori', 'Sato', 'Clark', 'Reed', 'Abe', 'Sato', 'Mori']);
        expect(walk(dealers(), ['Home', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowUp'])).toEqual([
            'Akari', 'Akari – Borealis', 'Akari – Cobalt', 'Cobalt', 'Delmar', 'Cobalt – Delmar', 'Cobalt',
        ]);
    });
});
