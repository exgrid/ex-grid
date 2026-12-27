// @vitest-environment happy-dom
// ADR-1024: the parts of a chart that come when one first asks for them. Here the test says when each comes, and whether: what stands until then, that what is then drawn is
// what a chart made afterwards draws at once, and what is said of one that did not come. Which files a browser asks for, and when, is layer 3's (late-parts.spec.mjs).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartOptions } from '../src/dom/chart-element';
import { japaneseChartWords } from '../src/dom/chart-words';
import { ChartSync } from '../src/dom/chart-sync';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import { LatePart } from '../src/dom/late-part';
import { ownDrawings, savers, sketchPads } from '../src/dom/late-parts';
import { mapOutlines } from '../src/map-outlines';
import type { ChartSeriesOptions, ChartValue } from '../src/model';
import { defined, elementAt, present } from '../src/must';
import type { PlotKind } from '../src/scene';
import type { Sketch } from '../src/sketches';

/** A part as the page has it: not come, asked for so often, and come once the test says so. */
interface Coming { asked: number; hasCome: boolean; readonly waiting: { readonly resolve: () => void; readonly reject: (error: Error) => void }[] }

const comings = new Map<unknown, Coming>();
const comingOf = (part: unknown): Coming => {
    const own = comings.get(part);
    if (own !== undefined) {
        return own;
    }
    const fresh: Coming = { asked: 0, hasCome: false, waiting: [] };
    comings.set(part, fresh);
    return fresh;
};

/** What stood in line has run: the promises, and what waited for them. */
const settled = async (): Promise<void> => { await new Promise(resolve => { setTimeout(resolve, 0); }); };

// oxlint-disable-next-line typescript/unbound-method -- each is called with the part it is of
const [heldOf, takeOf] = [defined(Object.getOwnPropertyDescriptor(LatePart.prototype, 'held')?.get, 'what a part answers it holds'), LatePart.prototype.take];

async function come(part: LatePart<unknown>): Promise<void> {
    await takeOf.call(part);
    const own = comingOf(part);
    own.hasCome = true;
    own.waiting.splice(0).forEach(({ resolve }) => { resolve(); });
    await settled();
}

async function fail(part: LatePart<unknown>, reason: string): Promise<void> {
    comingOf(part).waiting.splice(0).forEach(({ reject }) => { reject(new Error(reason)); });
    await settled();
}

const mounted: ChartHandle[] = [];

/** What the page heard as an error nobody caught. */
const reported: unknown[] = [];

beforeEach(() => {
    comings.clear();
    reported.length = 0;
    vi.stubGlobal('reportError', (error: unknown) => { reported.push(error); });
    vi.spyOn(LatePart.prototype, 'held', 'get').mockImplementation(function held(this: LatePart<unknown>): unknown { return comingOf(this).hasCome ? heldOf.call(this) : undefined; });
    vi.spyOn(LatePart.prototype, 'take').mockImplementation(async function take(this: LatePart<unknown>): Promise<unknown> {
        const own = comingOf(this);
        own.asked++;
        if (!own.hasCome) {
            await new Promise<void>((resolve, reject) => { own.waiting.push({ resolve, reject }); });
        }
        return await takeOf.call(this);
    });
});

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

const size = { width: 600, height: 400 };

interface Mounted { readonly root: HTMLElement; readonly chart: ChartHandle; readonly give: (more: Partial<ChartOptions>) => void }

function mount(options: Omit<ChartOptions, 'width' | 'height'>): Mounted {
    const root = document.createElement('div');
    document.body.append(root);
    let given: ChartOptions = { ...options, ...size };
    const chart = createChart(root, given);
    mounted.push(chart);
    return { root, chart, give: more => {
        given = { ...given, ...more };
        chart.update(given);
    } };
}

const q = (root: ParentNode, selector: string): HTMLElement => present(root.querySelector<HTMLElement>(selector), selector);
const stage = (root: HTMLElement): HTMLElement => q(root, '.ex-chart-stage');
const drawing = (root: HTMLElement): string => q(root, '.ex-chart-svg').innerHTML.replace(/ex-chart-[0-9a-f]+/g, 'ex-chart-n');
const notes = (root: HTMLElement): readonly string[] => [...root.querySelectorAll('.ex-chart-notes li')].map(note => note.textContent);
/** How the chart stands: whether its drawing is hidden, whether it is busy, and what is said under it. */
const stands = (root: HTMLElement): unknown[] => [stage(root).style.visibility, stage(root).getAttribute('aria-busy'), notes(root)];
const buttons = (root: HTMLElement): readonly string[] => [...root.querySelectorAll('.ex-chart-toolbar button')].map(button => button.textContent);

const names = ['Rates', 'Credit', 'Equities', 'FX'];
const labels = { values: 'labels', labels: names } as const;
const amounts = (ys: readonly (number | null)[] = [4, 2, 5, 3]): ChartSeriesOptions => ({ id: 'a', name: 'A', kind: 'amount', points: ys.map((y, x) => ({ x, y, row: `row ${String(x)}` })) });
const line = (options: Partial<ChartSeriesOptions> = {}): ChartDefinition => new ChartDefinition({
    axis: { values: 'dates' }, series: [{ id: 'l', name: 'L', kind: 'level', points: [0, 4, 6, 8, 10].map((y, x) => ({ x, y })), ...options }],
});
const thirtyDays = (first: number, options: Partial<ChartSeriesOptions> = {}): ChartDefinition =>
    new ChartDefinition({ axis: { values: 'dates' }, series: [{ ...amounts(), points: Array.from({ length: 30 }, (_, x) => ({ x: first + x, y: x })), ...options }] });
const thirtyDaysOfWork = (axis: Partial<ChartDefinitionOptions['axis']> = {}): ChartDefinition => new ChartDefinition({
    axis: { ...axis, values: 'dates' }, tasks: {}, series: [{ id: 't', name: 'T', kind: 'task', tasks: [{ name: 'Design', from: 739_000, to: 739_029 }] }],
});
/** A writer of the page's, which fails for as long as the test says so. */
function writer(fails: boolean): { fails: boolean; readonly format: (value: ChartValue) => string } {
    const own = { fails, format: (value: ChartValue): string => {
        if (own.fails) {
            throw new Error('no such currency');
        }
        return `¥${value.toString()}`;
    } };
    return own;
}
const outlines = mapOutlines(JSON.stringify({ type: 'FeatureCollection', features: names.map((name, i) => ({
    type: 'Feature', properties: { name }, geometry: { type: 'Polygon', coordinates: [[[i * 10, 0], [i * 10 + 10, 0], [i * 10 + 10, 10], [i * 10, 10], [i * 10, 0]]] },
})) }));

// A chart of each kind whose plot is its own.
const kinds: Readonly<Record<PlotKind, ChartDefinition>> = {
    profiles: new ChartDefinition({ axis: labels, profiles: { as: 'lines' }, series: [{ id: 'p', name: 'P', kind: 'profile', profiles: [{ name: 'One', values: [1, 2, 3, 4] }, { name: 'Two', values: [4, 1, 2, 2] }] }] }),
    parts: new ChartDefinition({ axis: { values: 'labels', labels: ['Desk', 'Trade'] }, parts: { as: 'treemap' }, series: [{ id: 'p', name: 'P', kind: 'part', parts: [{ path: ['One'], value: 3 }, { path: ['Two'], value: 2 }] }] }),
    flows: new ChartDefinition({ axis: { values: 'labels', labels: names }, flows: {}, series: [{ id: 'f', name: 'F', kind: 'flow', flows: [{ from: 'Rates', to: 'Credit', value: 6 }, { from: 'Credit', to: 'FX', value: 4 }] }] }),
    gauge: new ChartDefinition({ axis: labels, gauge: { as: 'dials' }, series: [{ ...amounts(), target: { name: 'Limit', values: names.map((_, x) => ({ x, value: 6 })) } }] }),
    polar: new ChartDefinition({ axis: labels, polar: { to: 5 }, series: [amounts()] }),
    map: new ChartDefinition({ axis: labels, map: { outlines }, series: [{ ...amounts(), kind: 'level' }] }),
    stages: new ChartDefinition({ axis: { ...labels, down: true }, stages: { as: 'funnel' }, series: [{ ...amounts([9, 6, 4, 1]), kind: 'stage' }] }),
    nodes: new ChartDefinition({ axis: { values: 'labels', labels: [] }, nodes: { edges: [{ from: 'a', to: 'b' }] }, series: [{ id: 'n', name: 'N', kind: 'node', nodes: [{ name: 'One', row: 'a' }, { name: 'Two', row: 'b' }] }] }),
    tasks: new ChartDefinition({ axis: { values: 'dates' }, tasks: {}, series: [{ id: 't', name: 'T', kind: 'task', tasks: [{ name: 'Design', from: 739000, to: 739010 }, { name: 'Build', from: 739008, to: 739030 }] }] }),
};

describe.each(Object.entries(kinds) as readonly (readonly [PlotKind, ChartDefinition])[])('a chart of %s', (kind, definition) => {
    it('ADR-1024: stands in its place, undrawn, unread and busy, until what draws it has come, and is then drawn as one made afterwards is at once', async () => {
        const { root } = mount({ definition });
        expect(stage(root).style.cssText).toContain('visibility: hidden');
        expect([stage(root).style.width, stage(root).style.height, stage(root).getAttribute('aria-busy')]).toEqual(['600px', '400px', 'true']);
        expect([drawing(root).includes('<path') || drawing(root).includes('<rect'), root.querySelector('.ex-chart-hit'), notes(root)]).toEqual([false, null, []]);
        const toolbar = buttons(root);
        expect(Object.entries(ownDrawings).filter(([, part]) => comingOf(part).asked > 0).map(([name]) => name)).toEqual([kind]);

        await come(ownDrawings[kind]);
        expect([stage(root).style.visibility, stage(root).getAttribute('aria-busy')]).toEqual(['', null]);
        expect(drawing(root)).toMatch(/<(path|rect|circle|text)/);
        const { root: after } = mount({ definition });
        expect(stage(after).style.visibility).toBe('');
        expect(drawing(root)).toBe(drawing(after));
        expect(buttons(root)).toEqual(toolbar);
        expect([...root.querySelectorAll('.ex-chart-hit')].map(hit => hit.getAttribute('style'))).toEqual([...after.querySelectorAll('.ex-chart-hit')].map(hit => hit.getAttribute('style')));
    });
});

describe('a part that has not come', () => {
    it('ADR-1024: none is asked for by a chart that draws without them', () => {
        for (const definition of [line(), new ChartDefinition({ axis: labels, series: [amounts()] }), new ChartDefinition({ axis: labels, round: 'pie', series: [{ ...amounts(), stack: 'all', share: true }] })]) {
            expect(stage(mount({ definition }).root).style.visibility).toBe('');
        }
        expect([...comings.values()].filter(({ asked }) => asked > 0)).toEqual([]);
    });

    it('ADR-1024: is asked for once a chart, and the chart that gave way to one it can draw is not hidden by what comes', async () => {
        const { root, give } = mount({ definition: kinds.map });
        give({ title: 'Regions' });
        expect(comingOf(ownDrawings.map).asked).toBe(1);
        give({ definition: line() });
        const drawn = drawing(root);
        expect([stage(root).style.visibility, stage(root).getAttribute('aria-busy')]).toEqual(['', null]);
        await come(ownDrawings.map);
        expect(drawing(root)).toBe(drawn);
        give({ definition: kinds.map });
        expect(stage(root).style.visibility).toBe('');
    });

    it('ADR-1024: hides what stood before it, which is another chart\'s, and a chart whose parts all come later draws the last it was given', async () => {
        const { root, give } = mount({ definition: line() });
        give({ definition: kinds.flows });
        expect(stage(root).style.visibility).toBe('hidden');
        give({ definition: kinds.polar });
        await come(ownDrawings.flows);
        expect(stage(root).style.visibility).toBe('hidden');
        await come(ownDrawings.polar);
        expect([stage(root).style.visibility, drawing(root)]).toEqual(['', drawing(mount({ definition: kinds.polar }).root)]);
    });

    it('ADR-1024: is nothing to a chart that has gone', async () => {
        const { root, chart } = mount({ definition: kinds.gauge });
        chart.destroy();
        mounted.splice(0);
        await come(ownDrawings.gauge);
        expect(root.innerHTML).toBe('');
        const { chart: other, root: gone } = mount({ definition: kinds.stages });
        other.destroy();
        mounted.splice(0);
        await fail(ownDrawings.stages, 'offline');
        expect(gone.innerHTML).toBe('');
    });

    it('ADR-1024, ADR-0273: gives the plots the keyboard again where they held it, and takes it from nothing else', async () => {
        const { root, give } = mount({ definition: line() });
        q(root, '.ex-chart-reader').focus();
        expect(document.activeElement).toBe(q(root, '.ex-chart-reader'));
        give({ definition: kinds.nodes });
        // The browser takes the keyboard from what it no longer shows.
        q(root, '.ex-chart-reader').blur();
        await come(ownDrawings.nodes);
        expect(document.activeElement).toBe(q(root, '.ex-chart-reader'));

        give({ definition: kinds.tasks });
        const field = document.createElement('input');
        document.body.append(field);
        field.focus();
        await come(ownDrawings.tasks);
        expect(document.activeElement).toBe(field);
    });

    it('ADR-1024, spine rule 1: that did not come is said under the chart, in the page\'s words, and is asked for again with the next update', async () => {
        const { root, give } = mount({ definition: kinds.map });
        await fail(ownDrawings.map, 'Failed to fetch');
        expect(notes(root)).toEqual(['A part of this chart could not be loaded (Failed to fetch). Reload the page.']);
        expect(reported).toEqual([new Error('Failed to fetch')]);
        expect([stage(root).style.visibility, stage(root).getAttribute('aria-busy')]).toEqual(['hidden', null]);
        give({ label: japaneseChartWords });
        // On its way again, the chart waits for it as it did at first.
        expect(comingOf(ownDrawings.map).asked).toBe(2);
        expect([notes(root), stage(root).getAttribute('aria-busy')]).toEqual([[], 'true']);
        await fail(ownDrawings.map, 'Failed to fetch');
        expect(notes(root)).toEqual(['このグラフの一部を読み込めませんでした (Failed to fetch)。ページを再読み込みしてください。']);
        give({ label: japaneseChartWords });
        await come(ownDrawings.map);
        expect([stage(root).style.visibility, notes(root)]).toEqual(['', []]);

        const { root: other, give: hand } = mount({ definition: kinds.parts });
        await fail(ownDrawings.parts, 'Failed to fetch');
        hand({ definition: line() });
        expect([stage(other).style.visibility, notes(other)]).toEqual(['', []]);
    });

    it('ADR-1024, CH-169: is waited for as busy whatever else did not come meanwhile', async () => {
        saving();
        const { root, chart } = mount({ definition: kinds.map });
        const saved = chart.download('csv');
        await Promise.all([expect(saved).rejects.toThrow('offline'), fail(savers, 'offline')]);
        expect([notes(root), stage(root).getAttribute('aria-busy')]).toEqual([['A part of this chart could not be loaded (offline). Reload the page.'], 'true']);
        await come(ownDrawings.map);
        expect([stage(root).getAttribute('aria-busy'), stage(root).style.visibility]).toEqual([null, '']);
    });

    it('ADR-1024, CH-170: is no longer spoken of once it is asked for again and comes', async () => {
        const { files } = saving();
        const { root, chart } = mount({ definition: line() });
        const failed = chart.download('csv');
        await Promise.all([expect(failed).rejects.toThrow('offline'), fail(savers, 'offline')]);
        expect(notes(root)).toEqual(['A part of this chart could not be loaded (offline). Reload the page.']);
        const saved = chart.download('csv');
        expect(notes(root)).toEqual([]);
        await come(savers);
        await expect(saved).resolves.toBe(true);
        expect([files.length, notes(root)]).toEqual([1, []]);
    });

    it('ADR-1024, CH-170: is no longer spoken of once a table is shown with what came to another chart', async () => {
        const [one, other] = [mount({ definition: line() }), mount({ definition: line() })];
        q(one.root, '.ex-chart-table-toggle').click();
        await fail(savers, 'offline');
        expect(notes(one.root)).toEqual(['A part of this chart could not be loaded (offline). Reload the page.']);
        q(other.root, '.ex-chart-table-toggle').click();
        await come(savers);
        q(one.root, '.ex-chart-table-toggle').click();
        q(one.root, '.ex-chart-table-toggle').click();
        expect([notes(one.root), q(one.root, '.ex-chart-table').childElementCount > 0]).toEqual([[], true]);
    });

    it('ADR-1024, ADR-0942, CH-170: is spoken of while the Sketches it places are not there, though it came to another chart', async () => {
        const sketches: readonly Sketch[] = [{ id: 'n', kind: 'note', from: { at: 1, value: 4 }, text: 'Here' }];
        const chart = (): Mounted => mount({ definition: line(), sketches });
        const [one, updated, opened] = [chart(), chart(), chart()];
        const both = (): unknown[] => [updated, opened].map(({ root }) => [notes(root), drawing(root).includes('Here')]);
        await fail(sketchPads, 'offline');
        one.give({});
        await come(sketchPads);
        for (const { root } of [updated, opened]) {
            q(root, '.ex-chart-table-toggle').click();
        }
        expect(both()).toEqual(Array.from({ length: 2 }, () => [['A part of this chart could not be loaded (offline). Reload the page.'], false]));
        updated.give({});
        // The table's part lays the other out again as it comes, its Sketches with it.
        await come(savers);
        expect(both()).toEqual(Array.from({ length: 2 }, () => [[], true]));
    });

    it('ADR-1024, CH-170: is spoken of where a file was refused for it, though the table that asked for it first is closed', async () => {
        const { root, chart } = mount({ definition: line() });
        q(root, '.ex-chart-table-toggle').click();
        q(root, '.ex-chart-table-toggle').click();
        const saved = chart.download('csv');
        await Promise.all([expect(saved).rejects.toThrow('offline'), fail(savers, 'offline')]);
        expect(notes(root)).toEqual(['A part of this chart could not be loaded (offline). Reload the page.']);
    });

    it('ADR-1024, CH-170: is spoken of until the next file is asked for, where the chart it was refused for has changed since', async () => {
        const { root, chart, give } = mount({ definition: kinds.map });
        const saved = chart.download('svg');
        give({ definition: line() });
        await come(savers);
        await Promise.all([expect(saved).rejects.toThrow('offline'), fail(ownDrawings.map, 'offline')]);
        expect(notes(root)).toEqual(['A part of this chart could not be loaded (offline). Reload the page.']);
        await expect(chart.download('svg')).resolves.toBe(true);
        expect(notes(root)).toEqual([]);
    });

    it('ADR-1024, spine rule 6: is nothing to a chart that does without it meanwhile, whether it fails before the chart changes or after', async () => {
        const [before, after] = [mount({ definition: kinds.map }), mount({ definition: kinds.map })];
        after.give({ definition: line() });
        await fail(ownDrawings.map, 'offline');
        before.give({ definition: line() });
        expect([notes(before.root), notes(after.root)]).toEqual([[], []]);
        expect(drawing(after.root)).toBe(drawing(before.root));
    });

    it('ADR-1024, CH-170: is no longer spoken of by a chart either once it came to another one', async () => {
        const [one, other] = [mount({ definition: kinds.map }), mount({ definition: kinds.map })];
        await fail(ownDrawings.map, 'offline');
        one.give({});
        await come(ownDrawings.map);
        expect([notes(one.root), notes(other.root)]).toEqual([[], ['A part of this chart could not be loaded (offline). Reload the page.']]);
        other.give({});
        await settled();
        expect([notes(other.root), stage(other.root).style.visibility]).toEqual([[], '']);
    });
});

/** What the page was told of a chart, in order, and what the chart then says of itself. */
interface Told { readonly heard: unknown[]; readonly shown: string }

const summaryOf = (root: HTMLElement): string => q(root, '.ex-chart-svg title').textContent;

/** The same done to a chart whose part comes as `act` lets it, and to one whose part had come already: two answers, which are to be one. */
async function told(part: LatePart<unknown>, act: (heard: unknown[], arrive: () => Promise<void>) => Promise<string>): Promise<readonly [waited: Told, held: Told]> {
    const inTurn = async (isHeld: boolean): Promise<Told> => {
        comings.clear();
        const heard: unknown[] = [];
        if (isHeld) {
            await come(part);
        }
        return { heard, shown: await act(heard, () => (isHeld ? settled() : come(part))) };
    };
    const waited = await inTurn(false);
    return [waited, await inTurn(true)];
}

/** Bars the user zooms and reads, with a chart of `definition` read together with them. */
const besideBars = (definition: ChartDefinition) => async (heard: unknown[], arrive: () => Promise<void>): Promise<string> => {
    const sync = new ChartSync();
    const bars = mount({ definition: new ChartDefinition({ axis: labels, series: [amounts()] }), sync });
    const { root, give } = mount({ definition, sync, onRangeChanged: range => heard.push(range) });
    const reader = q(bars.root, '.ex-chart-reader');
    reader.focus();
    reader.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }));
    reader.dispatchEvent(new KeyboardEvent('keyup', { key: '+', bubbles: true, cancelable: true }));
    await vi.waitFor(() => { expect(summaryOf(bars.root)).not.toContain('Rates to FX'); });
    await arrive();
    give({ range: { from: 1, to: 2 } });
    return summaryOf(root);
};

describe('what a chart is while its drawing is on the way', () => {
    it.each(['polar', 'parts', 'profiles', 'map'] as const)('ADR-1024, ADR-0932, spine rule 6: %s take what the charts read together with it are zoomed to and read at as if drawn already', async kind => {
        const [waited, held] = await told(ownDrawings[kind], besideBars(kinds[kind]));
        expect(waited).toEqual(held);
    });

    it('ADR-1024, ADR-0933, spine rule 6: is as wide as all it had, where its data were cut to a range before its drawing came', async () => {
        const { tasks } = kinds;
        const cut = new ChartDefinition({ axis: { values: 'dates' }, tasks: {}, series: [{ id: 't', name: 'T', kind: 'task', tasks: [{ name: 'Build', from: 739008, to: 739012 }] }] });
        const [waited, held] = await told(ownDrawings.tasks, async (heard, arrive) => {
            const { root, give } = mount({ definition: tasks, onRangeChanged: range => heard.push(range) });
            give({ definition: cut, range: { from: 739008, to: 739012 } });
            await arrive();
            const reader = q(root, '.ex-chart-reader');
            reader.focus();
            for (let i = 0; i < 12; i++) {
                reader.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true, cancelable: true }));
            }
            reader.dispatchEvent(new KeyboardEvent('keyup', { key: '-', bubbles: true, cancelable: true }));
            await vi.waitFor(() => { expect(heard.at(-1)).toBeNull(); });
            return summaryOf(root);
        });
        expect(waited).toEqual(held);
    });

    it('ADR-1024, ADR-0939, spine rule 6: shows the period it was made with, as the page renders again and as each part comes', async () => {
        const range = { period: '1 week' } as const;
        const { root, give } = mount({ definition: kinds.tasks, range });
        await come(ownDrawings.tasks);
        const shown = summaryOf(root);
        expect(shown).toBe(summaryOf(mount({ definition: kinds.tasks, range }).root));
        give({});
        expect(summaryOf(root)).toBe(shown);

        const days = line({ points: [0, 4, 6, 8, 10].map((y, x) => ({ x: x * 5, y })) });
        const drawnOn = mount({ definition: days, range, onSketchesChanged: () => undefined });
        const before = summaryOf(drawnOn.root);
        await come(sketchPads);
        expect(summaryOf(drawnOn.root)).toBe(before);
    });

    it('ADR-1024, spine rule 1: that cannot be drawn once its part has come, by a writer of the page that fails, says so and is drawn with the next update that lets it', async () => {
        const yen = writer(true);
        const dials = new ChartDefinition({ axis: labels, gauge: { as: 'dials' }, series: [{ ...amounts(), format: yen.format }] });
        const { root, give } = mount({ definition: dials });
        await come(ownDrawings.gauge);
        expect(reported).toEqual([new Error('no such currency')]);
        expect(notes(root)).toEqual(['This chart could not be drawn (no such currency).']);
        expect([stage(root).style.visibility, stage(root).getAttribute('aria-busy')]).toEqual(['hidden', null]);
        // Asked again while it still fails, the page is told as of any chart drawn at once.
        expect(() => { give({}); }).toThrow('no such currency');
        expect([stage(root).style.visibility, stage(root).getAttribute('aria-busy'), notes(root)]).toEqual(['hidden', null, ['This chart could not be drawn (no such currency).']]);
        yen.fails = false;
        give({});
        expect([stage(root).style.visibility, notes(root)]).toEqual(['', []]);
        expect(drawing(root)).toContain('¥4');
    });

    it('ADR-1024, CH-170, spine rule 1: that did not come here and came to another chart since is drawn by the next update of its own, and by nothing done to the charts beside it', async () => {
        const sync = new ChartSync();
        const yen = writer(true);
        const bars = mount({ definition: thirtyDays(739_000), sync });
        const { root, give } = mount({ definition: thirtyDaysOfWork({ format: yen.format }), sync });
        await fail(ownDrawings.tasks, 'offline');
        const { root: other } = mount({ definition: thirtyDaysOfWork() });
        await come(ownDrawings.tasks);
        expect(stage(other).style.visibility).toBe('');
        const said = ['A part of this chart could not be loaded (offline). Reload the page.'];
        bars.give({ range: { period: '1 week' } });
        expect([notes(root), stage(root).style.visibility]).toEqual([said, 'hidden']);
        expect(() => { give({}); }).toThrow('no such currency');
        expect([notes(root), stage(root).style.visibility]).toEqual([['This chart could not be drawn (no such currency).'], 'hidden']);
        yen.fails = false;
        give({});
        expect([notes(root), stage(root).style.visibility]).toEqual([[], '']);
    });

    it('ADR-1024, ADR-0932, spine rule 1: that cannot be drawn once its part has come keeps nothing from the charts read together with it, and is told of once', async () => {
        const sync = new ChartSync();
        const heard: unknown[] = [];
        const [one, other] = [mount({ definition: thirtyDays(739_000), sync, onRangeChanged: range => heard.push(range) }), mount({ definition: thirtyDays(739_000), sync })];
        const tasks = thirtyDaysOfWork({ periods: ['1 week', 'all'], format: () => { throw new Error('no such calendar'); } });
        const { root, give } = mount({ definition: tasks, sync });
        await come(ownDrawings.tasks);
        const undrawn = [['hidden', null, ['This chart could not be drawn (no such calendar).']], [new Error('no such calendar')]];
        expect([stands(root), reported]).toEqual(undrawn);
        // It is refused to an update that draws it no better, and stays as it is.
        expect(() => { give({}); }).toThrow('no such calendar');
        expect([stands(root), reported]).toEqual(undrawn);

        const whole = summaryOf(other.root);
        const reader = q(one.root, '.ex-chart-reader');
        reader.focus();
        for (const type of ['keydown', 'keyup']) {
            reader.dispatchEvent(new KeyboardEvent(type, { key: '+', bubbles: true, cancelable: true }));
        }
        await vi.waitFor(() => { expect(heard).toHaveLength(1); });
        expect(summaryOf(other.root)).not.toBe(whole);
        expect(summaryOf(other.root)).toBe(summaryOf(one.root));
        // Data that end later, a period, a reading, and a chart that joins or goes, are the others' alone too.
        one.give({ definition: thirtyDays(739_010) });
        one.give({ range: { period: '1 week' } });
        reader.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
        const { root: joined, chart } = mount({ definition: thirtyDays(739_020), sync });
        chart.destroy();
        mounted.pop();
        expect(joined.childElementCount).toBe(0);
        expect([stands(root), reported]).toEqual(undrawn);
    });

    it('ADR-1024, CH-170, spine rule 1: that waits and is handed another that cannot be drawn waits on, and keeps nothing from the charts read together with it', async () => {
        const sync = new ChartSync();
        const yen = writer(true);
        const heard: unknown[] = [];
        const bars = mount({ definition: thirtyDays(739_000), sync, onRangeChanged: range => heard.push(range) });
        const { root, give } = mount({ definition: thirtyDaysOfWork(), sync });
        expect(() => { give({ definition: thirtyDays(739_000, { format: yen.format }) }); }).toThrow('no such currency');
        const undrawn = ['hidden', null, ['This chart could not be drawn (no such currency).']];
        expect(stands(root)).toEqual(undrawn);
        q(root, '.ex-chart-table-toggle').click();
        const reader = q(bars.root, '.ex-chart-reader');
        reader.focus();
        for (const type of ['keydown', 'keyup']) {
            reader.dispatchEvent(new KeyboardEvent(type, { key: '+', bubbles: true, cancelable: true }));
        }
        await vi.waitFor(() => { expect(heard).toHaveLength(1); });
        bars.chart.destroy();
        mounted.splice(mounted.indexOf(bars.chart), 1);
        expect(stands(root)).toEqual(undrawn);
        // What it was waiting for draws it no better, which the page hears; the next update that can be drawn is.
        await come(ownDrawings.tasks);
        expect([reported, stands(root)]).toEqual([[new Error('no such currency')], undrawn]);
        yen.fails = false;
        give({ definition: thirtyDays(739_000, { format: yen.format }) });
        expect(stands(root)).toEqual(['', null, []]);
    });

    it('ADR-1024, CH-170: that waits and is handed another that cannot be drawn is not busy, whichever kind that is, and says why though what it waited for does not come', async () => {
        const yen = writer(true);
        await come(ownDrawings.gauge);
        const undrawn = ['hidden', null, ['This chart could not be drawn (no such currency).']];
        const handed = [
            new ChartDefinition({ axis: labels, gauge: { as: 'dials' }, series: [{ ...amounts(), format: yen.format }] }),
            new ChartDefinition({ axis: { values: 'dates', navigator: true }, series: [{ ...amounts(), format: yen.format }] }),
        ].map(definition => ({ definition, ...mount({ definition: kinds.map }) }));
        const pictures = handed.map(({ chart }) => chart.download('svg'));
        for (const { definition, root, give } of handed) {
            expect(() => { give({ definition }); }).toThrow('no such currency');
            expect(stands(root)).toEqual(undrawn);
        }
        await Promise.all([...pictures.map(async saved => { await expect(saved).rejects.toThrow('offline'); }), fail(ownDrawings.map, 'offline')]);
        const tables = handed.map(({ chart }) => chart.download('csv'));
        expect(handed.map(({ root }) => stands(root))).toEqual([undrawn, undrawn]);
        await come(savers);
        await expect(Promise.all(tables)).resolves.toEqual([true, true]);
        yen.fails = false;
        for (const { definition, root, give } of handed) {
            expect(stands(root)).toEqual(undrawn);
            give({ definition });
            expect(stands(root)).toEqual(['', null, []]);
            // It has all that a chart of it has, its Navigator too.
            expect(root.querySelector('.ex-chart-navigator') !== null).toBe(definition.axis.navigator);
        }
    });

    it('ADR-1024, ADR-0942, spine rule 1: a writer of the page that fails as the Sketches come is said under the chart, which stands, and the next update draws it with them', async () => {
        const yen = writer(false);
        const { root, give } = mount({ definition: line({ format: yen.format }), sketches: [{ id: 'n', kind: 'note', from: { at: 1, value: 4 }, text: 'Here' }] });
        yen.fails = true;
        await come(sketchPads);
        expect([reported, notes(root), stage(root).style.visibility]).toEqual([[new Error('no such currency')], ['This chart could not be drawn (no such currency).'], '']);
        expect(drawing(root)).toContain('¥');
        yen.fails = false;
        give({});
        expect(notes(root)).toEqual([]);
        expect(drawing(root)).toContain('Here');
    });
});

describe('the drawing tools', () => {
    const rising: Sketch = { id: 'r', kind: 'line', from: { at: 1, value: 4 }, to: { at: 3, value: 8 } };

    it('ADR-1024, ADR-0942: keep the place of Draw in the toolbar until they have come, and are asked for by no chart the user may not draw on', async () => {
        const { root } = mount({ definition: line(), onSketchesChanged: () => undefined });
        const before = buttons(root);
        expect(q(root, '.ex-chart-draw')).toMatchObject({ disabled: true });
        expect([comingOf(sketchPads).asked, stage(root).style.visibility]).toEqual([1, '']);
        await come(sketchPads);
        expect(q(root, '.ex-chart-draw')).toMatchObject({ disabled: false });
        expect(buttons(root)).toEqual(before);
        expect(mount({ definition: line() }).root.querySelector('.ex-chart-draw')).toBeNull();
    });

    it('ADR-1024, ADR-0942: the chart is drawn at once, its summary counting the drawings that are to come, and with them once they have', async () => {
        const { root } = mount({ definition: line(), sketches: [rising] });
        const [said, bare] = [q(root, '.ex-chart-svg title').textContent, drawing(mount({ definition: line() }).root)];
        expect(said).toMatch(/drawing/);
        expect(drawing(root).replace(/<title.*<\/title>/, '')).toBe(bare.replace(/<title.*<\/title>/, ''));
        await come(sketchPads);
        expect(q(root, '.ex-chart-svg title').textContent).toBe(said);
        expect(drawing(root)).toBe(drawing(mount({ definition: line(), sketches: [rising] }).root));
        expect(drawing(root).length).toBeGreaterThan(bare.length + 50);
    });
});

// The files the chart saved, by name.
function saving(): { readonly files: readonly string[]; readonly blobs: readonly Blob[] } {
    const [files, blobs] = [[] as string[], [] as Blob[]];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
        if (blob instanceof Blob) {
            blobs.push(blob);
        }
        return 'blob:chart';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) { files.push(this.download); });
    return { files, blobs };
}

// A picture asked for of a chart that then goes, before what draws it has come.
function askedAndGone(definition: ChartDefinition): Promise<boolean> {
    const { chart } = mount({ definition });
    const saved = chart.download('svg');
    chart.destroy();
    mounted.pop();
    return saved;
}

describe('the table and the files', () => {
    it('ADR-1024, ADR-0275: a table is shown once what reads it has come, and is then the one a chart shows at once', async () => {
        const { root } = mount({ definition: line() });
        const button = q(root, '.ex-chart-table-toggle');
        button.click();
        expect([comingOf(savers).asked, root.querySelector('table')]).toEqual([1, null]);
        await come(savers);
        expect(q(root, 'table').querySelectorAll('tbody tr')).toHaveLength(5);
        button.click();
        expect(root.querySelector('table')).toBeNull();
        button.click();
        expect(q(root, 'table').querySelectorAll('tbody tr')).toHaveLength(5);
    });

    it('ADR-1024, ADR-0282: a file asked for before what draws the chart has come is saved once it has, whole', async () => {
        const { files, blobs } = saving();
        const { chart } = mount({ definition: kinds.map, title: 'Regions' });
        const saved = chart.download('svg');
        await come(savers);
        expect(files).toEqual([]);
        await come(ownDrawings.map);
        await expect(saved).resolves.toBe(true);
        await expect(mount({ definition: kinds.map, title: 'Regions' }).chart.download('svg')).resolves.toBe(true);
        const [early, late] = await Promise.all(blobs.map(blob => blob.text()));
        expect(files).toEqual(['Regions.svg', 'Regions.svg']);
        expect(defined(early, 'the first file').replace(/ex-chart-[0-9a-f]+/g, 'n')).toBe(defined(late, 'the second').replace(/ex-chart-[0-9a-f]+/g, 'n'));
    });

    it('ADR-1024, spine rule 6: what is saved is the chart as it stood when it was asked for, however long what saves it takes', async () => {
        const { blobs } = saving();
        const { chart, give } = mount({ definition: line() });
        const saved = chart.download('csv');
        give({ definition: line({ points: [{ x: 0, y: 99 }] }) });
        await come(savers);
        await expect(saved).resolves.toBe(true);
        await expect(elementAt(blobs, 0).text()).resolves.not.toContain('99');
    });

    it('ADR-1024, CH-169: an image asked for while the chart waits is of what it then was, whatever it was given before its drawing came', async () => {
        const { files, blobs } = saving();
        await come(savers);
        const { chart, give } = mount({ definition: kinds.map, title: 'Regions' });
        const saved = chart.download('svg');
        give({ definition: kinds.gauge, title: 'Limits', width: 300 });
        await come(ownDrawings.map);
        await expect(saved).resolves.toBe(true);
        await expect(mount({ definition: kinds.map, title: 'Regions' }).chart.download('svg')).resolves.toBe(true);
        const [early, late] = await Promise.all(blobs.map(blob => blob.text()));
        expect(files).toEqual(['Regions.svg', 'Regions.svg']);
        expect(defined(early, 'the first file').replace(/ex-chart-[0-9a-f]+/g, 'n')).toBe(defined(late, 'the second').replace(/ex-chart-[0-9a-f]+/g, 'n'));
    });

    it('ADR-1024, ADR-0942, CH-169: an image asked for before what places the Sketches has come holds those there were, on the data there was', async () => {
        const { blobs } = saving();
        await come(savers);
        const here: Sketch = { id: 'n', kind: 'note', from: { at: 1, value: 4 }, text: 'Here' };
        const sketches = [here, { ...here, id: 'm', from: { at: 9, value: 4 }, text: 'Nowhere' }];
        const { chart, give } = mount({ definition: line(), sketches });
        const saved = chart.download('svg');
        give({ definition: line({ points: [{ x: 0, y: 99 }, { x: 1, y: 98 }] }), sketches: [{ ...here, id: 'o', text: 'Later' }] });
        await come(sketchPads);
        await expect(saved).resolves.toBe(true);
        await expect(mount({ definition: line(), sketches }).chart.download('svg')).resolves.toBe(true);
        const [early, late] = await Promise.all(blobs.map(blob => blob.text()));
        expect(early).toContain('Here');
        expect(defined(early, 'the first file').replace(/ex-chart-[0-9a-f]+/g, 'n')).toBe(defined(late, 'the second').replace(/ex-chart-[0-9a-f]+/g, 'n'));
    });

    it('ADR-1024, ADR-0282: a CSV waits for nothing that only draws, and holds the data there was, of a chart later thinned too', async () => {
        const { blobs } = saving();
        await come(savers);
        const { chart, give } = mount({ definition: line(), onSketchesChanged: () => undefined, sketches: [{ id: 'n', kind: 'note', from: { at: 1, value: 4 }, text: 'Here' }] });
        const saved = chart.download('csv');
        give({ definition: line({ thinned: [{ from: 0, to: 4, min: 0, max: 10, count: 900 }] }) });
        await expect(saved).resolves.toBe(true);
        expect((await elementAt(blobs, 0).text()).trim().split('\n')).toHaveLength(6);
        await expect(chart.download('csv')).resolves.toBe(false);
        await expect(mount({ definition: kinds.map }).chart.download('csv')).resolves.toBe(true);
        expect((await elementAt(blobs, 1).text()).trim().split('\n')).toHaveLength(5);
    });

    it('ADR-1024, CH-170, spine rule 1: of a chart that could not be drawn, a file is of what the page asks for and not of what was drawn before', async () => {
        const { blobs } = saving();
        const yen = writer(true);
        const { root, chart, give } = mount({ definition: line() });
        give({ definition: new ChartDefinition({ axis: { ...labels, down: true }, stages: { as: 'funnel' }, series: [{ ...amounts([9, 6, 4, 1]), kind: 'stage', format: yen.format }] }) });
        await Promise.all([come(ownDrawings.stages), come(savers)]);
        expect(notes(root)).toEqual(['This chart could not be drawn (no such currency).']);
        yen.fails = false;
        await Promise.all([chart.download('csv'), chart.download('svg')]);
        for (const file of await Promise.all(blobs.map(async blob => await blob.text()))) {
            expect(file).toContain('Equities');
        }
        expect(blobs).toHaveLength(2);
    });

    it('ADR-1024: one asked for of a chart that has gone since is not saved, whether its part comes or not', async () => {
        const { files } = saving();
        const [one, other] = [askedAndGone(kinds.stages), askedAndGone(kinds.gauge)];
        await Promise.all([come(ownDrawings.stages), come(savers), fail(ownDrawings.gauge, 'offline')]);
        await expect(Promise.all([one, other])).resolves.toEqual([false, false]);
        expect(files).toEqual([]);
    });

    it('ADR-1024, spine rule 1: nothing is saved where a part of it did not come, which the call and the chart say', async () => {
        const { files } = saving();
        const { root, chart } = mount({ definition: line(), sketches: [{ id: 'n', kind: 'note', from: { at: 1, value: 4 }, text: 'Here' }] });
        const saved = chart.download('svg');
        await Promise.all([expect(saved).rejects.toThrow('Failed to fetch'), fail(sketchPads, 'Failed to fetch')]);
        expect(files).toEqual([]);
        expect(notes(root)).toEqual(['A part of this chart could not be loaded (Failed to fetch). Reload the page.']);
        const { chart: gone } = mount({ definition: line() });
        const late = gone.download('csv');
        gone.destroy();
        mounted.pop();
        await come(savers);
        await expect(late).resolves.toBe(false);
        expect(files).toEqual([]);
    });
});
