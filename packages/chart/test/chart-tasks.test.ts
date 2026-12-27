// @vitest-environment happy-dom
// ADR-0962: tasks from one moment to another. Whether a bar is as long as its task and nothing on a line stands over another whatever the plan, and in a DOM emulation what
// the pointer, a click, a drag and the keys do. How one plan is laid out, and what is said of it, is the shared cases' (tests/cases/chart/tasks.json).
import { densityText } from '@ex-grid/core';
import { afterEach, describe, expect, it, beforeAll } from 'vitest';
import { ChartDefinition } from '../src/definition';
import type { ChartOptions, ChartPointClick } from '../src/dom/chart-element';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { Box } from '../src/metrics';
import type { ChartTask } from '../src/model';
import type { SelectedPoint } from '../src/selected-points';
import { defined, elementAt, present } from '../src/must';
import { roundHalfToEven } from '../src/numbers';
import { buildScene } from '../src/whole-scene';
import type { PlacedTask, PlacedTasks } from '../src/placed-tasks';
import { datePosition } from '../src/date-position';
import { takeAllParts } from './taken-parts';

// What a chart draws once its parts have come is what is asked here; late-parts.test.ts holds the time before (ADR-1024).
beforeAll(takeAllParts);

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
});

const size = { width: 700, height: 360 };

const measured = densityText('standard');

// Laid out as the element lays it out, at its default density.
function placedIn(definition: ChartDefinition, { width, height } = size): PlacedTasks {
    const font = measured.fontSizePx;
    const metrics = {
        width, height, devicePixelRatio: 2, lineHeight: Math.ceil(font * 1.4), padding: roundHalfToEven(font * 0.6), panelGap: roundHalfToEven(font * 1.2), textWidth: (s: string) => measured.textWidthPx(s),
    };
    return present(buildScene(definition, metrics).tasks, 'the tasks');
}

const day = (of: number): number => datePosition('2026-01-01') + of - 1;

const plan = (links: readonly (readonly [from: string, to: string])[] = [['d', 't'], ['b', 't']]): ChartDefinition => new ChartDefinition({
    axis: { values: 'dates' },
    tasks: { links: links.map(([from, to]) => ({ from, to })) },
    series: [
        {
            id: 'plan', name: 'Plan', kind: 'task', tasks: [
                { name: 'Design', group: 'Make', row: 'd', from: day(5), to: day(9), done: 1 }, { name: 'Build', group: 'Make', row: 'b', from: day(12), to: day(23), done: 0.5 },
                { name: 'Test', group: 'Prove', row: 't', from: day(21), to: day(28), done: 0 }, { name: 'Release', group: 'Prove', row: 'r', from: day(30), to: null, milestone: true },
            ],
        },
        { id: 'extra', name: 'Extra', kind: 'task', tasks: [{ name: 'Build', group: 'Make', row: 'x', from: day(20), to: null }] },
    ],
});

function mount(options: ChartOptions): HTMLElement {
    const root = document.createElement('div');
    document.body.append(root);
    mounted.push(createChart(root, { ...options, ...size }));
    return root;
}

const q = (root: ParentNode, selector: string): Element => present(root.querySelector(selector), selector);

interface Point { readonly x: number; readonly y: number }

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

const middleOf = ({ x, y, width, height }: Box): Point => ({ x: x + width / 2, y: y + height / 2 });

const taskIn = ({ tasks }: PlacedTasks, seriesId: string, point: number): PlacedTask => defined(tasks.find(t => t.seriesId === seriesId && t.point === point), `task ${String(point)} of ${seriesId}`);

// The same numbers every run, from 0 up to 1.
function numbers(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state * 48271) % 2147483647;
        return state / 2147483647;
    };
}

const seeds = Array.from({ length: 150 }, (_, i) => i + 1);

const sizeOf = (seed: number): typeof size => ({ width: 260 + (seed * 97) % 900, height: 200 + (seed * 61) % 500 });

// Up to thirty tasks in up to a dozen rows, on days or by the clock, under headings or none, some of them moments or without an end, with what waits for what.
function anyPlan(seed: number): ChartDefinition {
    const next = numbers(seed);
    const count = 1 + Math.floor(next() * 30);
    const isClock = seed % 3 === 0;
    const rows = 1 + Math.floor(next() * 12);
    const at = (x: number): number => (isClock ? datePosition(`2026-01-${String(1 + Math.floor(x / 24)).padStart(2, '0')}T${String(Math.floor(x % 24)).padStart(2, '0')}:30`) : day(1 + Math.floor(x / 4)));
    const tasks = Array.from({ length: count }, (_, i): { readonly series: number; readonly task: ChartTask } => {
        const [from, long, kind, row] = [next() * 300, next() * 120, next(), Math.floor(next() * rows)];
        return {
            series: i % (1 + seed % 3),
            task: {
                name: `Row ${String(row)}`, row: i, from: at(from), to: kind < 0.2 ? null : at(from + long + (isClock ? 1 : 0)), milestone: kind < 0.1,
                ...(seed % 2 === 0 ? { group: `Phase ${String(row % 3)}` } : {}), ...(next() < 0.6 ? { label: next() < 0.5 ? 'Ito' : 'A label of some length' } : {}),
            },
        };
    });
    const links = [...new Set(Array.from({ length: Math.floor(next() * count) }, () => `${String(Math.floor(next() * count))} ${String(Math.floor(next() * count))}`))]
        .map(key => key.split(' ').map(Number)).filter(([from, to]) => from !== to).map(([from, to]) => ({ from, to }));
    return new ChartDefinition({
        axis: { values: 'dates' }, tasks: { links },
        series: [0, 1, 2].slice(0, 1 + seed % 3).map(s => ({ id: `s${String(s)}`, name: `S${String(s)}`, kind: 'task', tasks: tasks.filter(t => t.series === s).map(({ task }) => task) })),
    });
}

const meet = (a: Box, b: Box): boolean => a.x + a.width > b.x + 1e-6 && b.x + b.width > a.x + 1e-6 && a.y + a.height > b.y + 1e-6 && b.y + b.height > a.y + 1e-6;

// Where each label written stands, by the widths the layout was told.
function labelsOf({ tasks }: PlacedTasks): readonly { readonly task: PlacedTask; readonly box: Box }[] {
    return tasks.flatMap(task => {
        const { text } = task;
        if (text === null) {
            return [];
        }
        const [width, height] = [measured.textWidthPx(text.text), measured.fontSizePx];
        const x = text.anchor === 'start' ? text.x : text.anchor === 'middle' ? text.x - width / 2 : text.x - width;
        return [{ task, box: { x, y: text.y - height / 2, width, height } }];
    });
}

describe('any plan', () => {
    it('ADR-0962: a bar is as long as its task and stands where it begins, one of no more than a pixel a pixel wide', () => {
        for (const seed of seeds) {
            const definition = anyPlan(seed);
            const { tasks, box } = placedIn(definition, sizeOf(seed));
            const bars = tasks.filter(t => !t.milestone && !t.open && t.box.width > 1);
            const isDays = seed % 3 !== 0;
            const own = bars.map(t => defined(defined(definition.series.find(s => s.id === t.seriesId), 'its series').tasks, 'its tasks')).map((all, i) => elementAt(all, elementAt(bars, i).point));
            const long = own.map(t => present(t.to, 'its end') - t.from + (isDays ? 1 : 0));
            const [first, unit] = [bars[0], long[0]];
            if (first === undefined || unit === undefined) {
                continue;
            }
            const scale = first.box.width / unit;
            bars.forEach((t, i) => {
                expect(t.box.width, `seed ${String(seed)}`).toBeCloseTo(elementAt(long, i) * scale, 4);
                expect(t.box.x - first.box.x, `seed ${String(seed)}`).toBeCloseTo((elementAt(own, i).from - elementAt(own, 0).from) * scale, 4);
            });
            for (const { box: bar } of tasks.filter(t => !t.milestone)) {
                expect(bar.x, `seed ${String(seed)}`).toBeGreaterThanOrEqual(box.x - 1e-6);
                expect(bar.x + bar.width, `seed ${String(seed)}`).toBeLessThanOrEqual(box.x + box.width + 1e-6);
            }
        }
    });

    it('ADR-0962: no bar stands over another on its line, and no label over a bar that is not its own, another label or the edge of the plot', () => {
        for (const seed of seeds) {
            const placed = placedIn(anyPlan(seed), sizeOf(seed));
            const labels = labelsOf(placed);
            // Two that follow one another within a pixel are drawn a pixel wide each, and a milestone is as wide as it is high.
            const bars = placed.tasks.filter(t => !t.milestone && t.box.width > 1);
            bars.forEach((a, i) => { bars.slice(i + 1).forEach(b => { expect(a.line === b.line && meet(a.box, b.box), `seed ${String(seed)}: ${JSON.stringify([a, b])}`).toBe(false); }); });
            labels.forEach(({ task, box }, i) => {
                expect(box.x >= placed.box.x - 1e-6 && box.x + box.width <= placed.box.x + placed.box.width + 1e-6, `seed ${String(seed)}: ${JSON.stringify(task)}`).toBe(true);
                expect(placed.tasks.filter(t => t !== task && meet(t.box, box)), `seed ${String(seed)}: ${JSON.stringify(task)}`).toEqual([]);
                expect(labels.slice(i + 1).filter(l => meet(l.box, box)), `seed ${String(seed)}: ${JSON.stringify(task)}`).toEqual([]);
                expect(task.text?.anchor === 'middle' ? box.x >= task.box.x && box.x + box.width <= task.box.x + task.box.width : !meet(task.box, box), `seed ${String(seed)}: ${JSON.stringify(task)}`).toBe(true);
            });
        }
    });

    it('ADR-0962: a link runs from the end of the task waited for to the beginning of the one that waits, across or up and down', () => {
        for (const seed of seeds) {
            const { tasks, links } = placedIn(anyPlan(seed), sizeOf(seed));
            const byTask = new Map(tasks.map(t => [t.task, t] as const));
            for (const { from, to, line, arrow } of links) {
                const [before, after] = [defined(byTask.get(from), 'the task waited for'), defined(byTask.get(to), 'the one that waits')];
                const [start, end, tip] = [elementAt(line, 0), elementAt(line, line.length - 1), elementAt(arrow, 0)];
                expect(start.x, `seed ${String(seed)}`).toBeCloseTo(before.box.x + before.box.width, 0);
                expect(Math.abs(start.y - middleOf(before.box).y), `seed ${String(seed)}`).toBeLessThan(1);
                expect(Math.min(...arrow.map(p => Math.hypot(p.x - after.box.x, p.y - middleOf(after.box).y))), `seed ${String(seed)}`).toBeLessThan(Math.max(1, after.box.height / 2 + 1));
                expect(tip).toBeDefined();
                expect(end).toBeDefined();
                line.slice(1).forEach((p, i) => { expect(p.x === elementAt(line, i).x || p.y === elementAt(line, i).y, `seed ${String(seed)}: ${JSON.stringify(line)}`).toBe(true); });
            }
        }
    });
});

// What the reader says once a key is pressed.
function says(root: HTMLElement, key: string): string {
    const reader = q(root, '.ex-chart-reader');
    reader.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    return String(reader.getAttribute('aria-valuetext'));
}

const lines = (root: HTMLElement): string => q(root, '.ex-chart-tooltip').textContent;

// How much a chart of so many tasks on eight machines, a day each, puts into the page.
function elementsOf(count: number): number {
    const tasks = Array.from({ length: count }, (_, i): ChartTask => ({ name: `Machine ${String(i % 8)}`, row: i, from: day(1 + Math.floor(i / 8) * 2), to: day(1 + Math.floor(i / 8) * 2) }));
    const root = mount({ definition: new ChartDefinition({ axis: { values: 'dates' }, series: [{ id: 's', name: 'S', kind: 'task', tasks }] }) });
    return root.querySelectorAll('.ex-chart-svg *').length;
}

describe('a chart of tasks', () => {
    it('ADR-0962: the task under the pointer is read with what it waits for, and its links stand out; beside it nothing is read', () => {
        const definition = plan();
        const root = mount({ definition });
        const placed = placedIn(definition);
        const test = taskIn(placed, 'plan', 2);
        pointer(root, 'pointermove', middleOf(test.box));
        expect(q(root, '.ex-chart-tooltip-position').textContent).toMatch(/Test/u);
        expect(lines(root)).toMatch(/2026-01-21.*2026-01-28.*8 days/u);
        expect(lines(root)).toMatch(/Design.*Build/u);
        expect(root.querySelectorAll('.ex-chart-task-over')).toHaveLength(1);
        expect(q(root, '.ex-chart-task-links-over .ex-chart-task-link-holds').getAttribute('d')?.match(/M/gu)).toHaveLength(1);
        expect(q(root, '.ex-chart-task-links-over .ex-chart-task-link-fails').getAttribute('d')?.match(/M/gu)).toHaveLength(1);
        pointer(root, 'pointermove', { x: taskIn(placed, 'plan', 0).box.x + 2, y: middleOf(test.box).y });
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
        expect(root.querySelector('.ex-chart-task-over')).toBeNull();
    });

    it('ADR-0962: two tasks of a row at one time are read one by one, each on its line', () => {
        const definition = plan();
        const root = mount({ definition });
        const placed = placedIn(definition);
        const [own, other] = [taskIn(placed, 'plan', 1), taskIn(placed, 'extra', 0)];
        expect(other.line).toBe(own.line + 1);
        pointer(root, 'pointermove', { x: other.box.x + 3, y: middleOf(own.box).y });
        expect(lines(root)).toMatch(/2026-01-12.*50% done/u);
        pointer(root, 'pointermove', { x: other.box.x + 3, y: middleOf(other.box).y });
        expect(lines(root)).toMatch(/Extra.*from 2026-01-20/u);
        expect(lines(root)).not.toMatch(/2026-01-12/u);
    });

    it('ADR-0962, ADR-0935: a click chooses the task by its place in its series and its Row Key, another with Ctrl joins it, and one on a bracket chooses all under it', () => {
        const definition = plan();
        const told: SelectedPoint[][] = [];
        const clicks: ChartPointClick[] = [];
        const root = mount({ definition, selected: [], onSelectionChanged: points => { told.push([...points]); }, onPointClick: c => { clicks.push(c); } });
        const placed = placedIn(definition);
        click(root, middleOf(taskIn(placed, 'plan', 1).box));
        expect(told).toEqual([[expect.objectContaining({ seriesId: 'plan', row: 'b' })]]);
        expect(clicks).toEqual([expect.objectContaining({ seriesId: 'plan', position: 1, row: 'b' })]);
        expect(q(root, '.ex-chart-svg').classList.contains('ex-chart-has-selection')).toBe(true);
        click(root, middleOf(taskIn(placed, 'plan', 3).box), { ctrlKey: true });
        expect(told.at(-1)?.map(p => p.row).toSorted()).toEqual(['b', 'r']);
        const make = defined(placed.groups.find(g => g.name === 'Make'), 'the bracket');
        click(root, middleOf(make.box));
        expect(told.at(-1)?.map(p => p.row).toSorted()).toEqual(['b', 'd', 'x']);
    });

    it('ADR-0962: a drag along the bars narrows to the days it began and ended on, from on a task or beside one, and tells no click', () => {
        const definition = plan();
        const { box } = placedIn(definition);
        const [build, test] = [taskIn(placedIn(definition), 'plan', 1), taskIn(placedIn(definition), 'plan', 2)];
        const oneDay = build.box.width / 12;
        const from = { x: build.box.x + oneDay / 2, y: middleOf(build.box).y };
        const to = { x: test.box.x + test.box.width - oneDay / 2, y: box.y + box.height - 2 };
        for (const [a, b] of [[from, to], [to, from]] as const) {
            const told: unknown[] = [];
            const root = mount({ definition, onRangeChanged: range => { told.push(range); }, onPointClick: c => { told.push(c); } });
            pointer(root, 'pointerdown', a);
            pointer(root, 'pointermove', b);
            expect(root.querySelector('.ex-chart-band')).not.toBeNull();
            pointer(root, 'pointerup', b);
            expect(told).toEqual([expect.objectContaining({ from: day(12), to: day(28) })]);
        }
    });

    it('ADR-0962, ADR-0930: Home and End read the first and the last, and up and down the nearest in time on the line that way', () => {
        const root = mount({ definition: plan() });
        const named = ['Home', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'End', 'ArrowUp'].map(key => /^[^:]*: (?:Plan|Extra|From)/u.exec(says(root, key))?.[0]);
        // A heading's bracket is read as a task is, on the line it stands on.
        expect(named).toEqual([
            'Make: From', 'Make / Design: Plan', 'Make / Build: Plan', 'Make / Build: Extra', 'Prove: From', 'Make / Build: Extra', 'Prove / Release: Plan', 'Prove / Test: Plan',
        ]);
        expect(root.querySelector('.ex-chart-task-over')).not.toBeNull();
    });

    it('ADR-0962: a series hidden in the legend takes its tasks, its links and its line away, and leaves the rows', () => {
        const root = mount({ definition: plan([['x', 't']]) });
        const names = (): readonly (string | null)[] => [...root.querySelectorAll('.ex-chart-task-names text')].map(t => t.textContent);
        const before = names();
        expect(before).toEqual(['Make', 'Design', 'Build', 'Prove', 'Test', 'Release']);
        expect(root.querySelectorAll('.ex-chart-task-links')).toHaveLength(1);
        q(root, '.ex-chart-legend-entry[data-series="extra"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(root.querySelectorAll('.ex-chart-task-links')).toHaveLength(0);
        expect(root.querySelectorAll('.ex-chart-series[data-series="extra"] path')).toHaveLength(0);
        expect(names()).toEqual(before);
    });

    it('ADR-0962, CH-3: the DOM grows with the names there is room for, and not with the tasks', () => {
        // The ticks of the axis differ with the days it covers.
        expect(Math.abs(elementsOf(8000) - elementsOf(400))).toBeLessThan(30);
    });
});
