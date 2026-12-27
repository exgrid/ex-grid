// @vitest-environment happy-dom
// ADR-1022: a chart as wide as its parent. In a DOM emulation the test says what the browser would: when the chart is told a width, what stands
// until then, that what it then draws is what a chart of that declared width draws, and what a width of nothing comes to. Whether the browser says
// it, and whether a track narrows again, is layer 3's.
import { afterEach, beforeEach, describe, expect, it, vi, beforeAll } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartOptions, ChartRange } from '../src/dom/chart-element';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import { defined, elementAt, present } from '../src/must';
import { takeAllParts } from './taken-parts';

// What a chart draws once its parts have come is what is asked here; late-parts.test.ts holds the time before (ADR-1024).
beforeAll(takeAllParts);

class Observed {
    static readonly all: Observed[] = [];
    target: Element | undefined;
    connected = true;
    readonly #tell: ResizeObserverCallback;

    constructor(tell: ResizeObserverCallback) {
        this.#tell = tell;
        Observed.all.push(this);
    }

    observe(target: Element): void { this.target = target; }
    unobserve(): void { throw new Error('A chart lets its observer go whole.'); }
    disconnect(): void { this.connected = false; }

    /** What the browser reports of the box, which it does of one still observed alone: a hidden one's has neither width nor height. */
    report(width: number, height = width === 0 ? 0 : 400): void {
        if (!this.connected) return;
        const box = { inlineSize: width, blockSize: height };
        const target = defined(this.target, 'the element observed');
        this.#tell([{ target, contentRect: new DOMRect(0, 0, width, height), borderBoxSize: [box], contentBoxSize: [box], devicePixelContentBoxSize: [box] }], this);
    }
}

const prices = new ChartDefinition({
    axis: { values: 'numbers' },
    series: [
        { id: 'usd', name: 'USD', kind: 'level', points: Array.from({ length: 40 }, (_, x) => ({ x, y: Math.sin(x / 5) })) },
        { id: 'eur', name: 'EUR', kind: 'level', points: Array.from({ length: 40 }, (_, x) => ({ x, y: Math.cos(x / 5) })) },
    ],
});

const made: ChartHandle[] = [];

function draw(options: Partial<ChartOptions>): { readonly root: HTMLElement; readonly chart: ChartHandle; readonly update: (more: Partial<ChartOptions>) => void } {
    const root = document.createElement('div');
    document.body.append(root);
    const chart = createChart(root, { definition: prices, height: 300, ...options });
    made.push(chart);
    return { root, chart, update: more => { chart.update({ definition: prices, height: 300, ...options, ...more }); } };
}

const bad = (options: Readonly<Record<string, unknown>>) => () => { draw(options); };

const stage = (root: HTMLElement): HTMLElement => present(root.querySelector<HTMLElement>('.ex-chart-stage'), 'stage');
const svg = (root: HTMLElement): Element => present(root.querySelector('.ex-chart-svg'), 'svg');
/** What is drawn, the id each chart makes for itself left out. */
const drawn = (root: HTMLElement): string => stage(root).outerHTML.replaceAll(present(svg(root).getAttribute('aria-labelledby'), 'summary id'), 'summary');
const observer = (): Observed => defined(Observed.all.at(-1), 'an observer');
const told = (width: number): void => {
    observer().report(width);
    vi.runAllTimers();
};

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('ResizeObserver', Observed);
});

afterEach(() => {
    for (const chart of made.splice(0)) chart.destroy();
    Observed.all.length = 0;
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('ADR-1022: a chart as wide as its parent', () => {
    it('ADR-1022: keeps its height and draws nothing until it is told its parent\'s width', () => {
        const { root } = draw({ width: 'stretch' });
        expect([root.style.width, root.style.getPropertyValue('contain')]).toEqual(['100%', 'inline-size']);
        expect([stage(root).style.height, stage(root).style.visibility]).toEqual(['300px', 'hidden']);
        expect(Array.from(svg(root).children, child => child.tagName.toLowerCase())).toEqual(['title']);
        // What stands beside the drawing is there from the first, so nothing moves as the drawing comes.
        expect(root.querySelectorAll('.ex-chart-toolbar button').length).toBeGreaterThan(0);
    });

    it.each([640, 733.7, 90, 17, 1])('ADR-1022: told %d pixels, it draws what a chart of that many whole ones draws', width => {
        const { root } = draw({ width: 'stretch' });
        told(width);
        const declared = draw({ width: Math.floor(width) });
        expect(drawn(root)).toBe(drawn(declared.root));
        expect(root.style.width).toBe('100%');
    });

    it('ADR-1022: follows its parent\'s width as it changes, each task drawing the last it was told', () => {
        const { root } = draw({ width: 'stretch' });
        told(640);
        for (const width of [700, 760, 820]) observer().report(width);
        expect(svg(root).getAttribute('width')).toBe('640');
        vi.runAllTimers();
        expect(drawn(root)).toBe(drawn(draw({ width: 820 }).root));
    });

    it('ADR-1022: a box of no width, a hidden tab\'s, changes nothing', () => {
        const { root } = draw({ width: 'stretch' });
        told(0);
        expect(svg(root).children).toHaveLength(1);
        told(640);
        const before = drawn(root);
        told(0);
        expect(drawn(root)).toBe(before);
    });

    it('ADR-1022: a parent with no width to give is heard once, until the chart is told one, and a hidden tab\'s box is not this', () => {
        let heard = 0;
        const { root } = draw({ width: 'stretch', onParentWithoutWidth: () => { heard++; } });
        told(0);
        expect(heard).toBe(0);
        for (const height of [340, 372]) observer().report(0, height);
        expect(heard).toBe(0);
        vi.runAllTimers();
        observer().report(0, 340);
        vi.runAllTimers();
        expect([heard, svg(root).children.length]).toEqual([1, 1]);
        told(640);
        const before = drawn(root);
        // A panel folded to no width once the chart is drawn is a box that changes nothing.
        observer().report(0, 340);
        vi.runAllTimers();
        expect([heard, drawn(root) === before]).toEqual([1, true]);
    });

    it('ADR-1022: a parent with no width to give is heard again when the width is set to stretch again, and the chart keeps the width it had', () => {
        let heard = 0;
        const { root, update } = draw({ width: 'stretch', onParentWithoutWidth: () => { heard++; } });
        observer().report(0, 340);
        vi.runAllTimers();
        update({ width: 500 });
        const before = drawn(root);
        update({});
        observer().report(0, 340);
        vi.runAllTimers();
        expect([heard, drawn(root) === before]).toEqual([2, true]);
    });

    it('ADR-1022: a box hidden, or given a width, before it is told is not named', () => {
        let heard = 0;
        draw({ width: 'stretch', onParentWithoutWidth: () => { heard++; } });
        observer().report(0, 340);
        observer().report(0);
        vi.runAllTimers();
        observer().report(0, 340);
        observer().report(640);
        vi.runAllTimers();
        expect(heard).toBe(0);
        expect(bad({ onParentWithoutWidth: 'log' })).toThrow('An ExChart\'s onParentWithoutWidth is a function.');
    });

    it('ADR-1022: a contain the page gave the element stays the page\'s while the chart is of a declared width', () => {
        const element = document.createElement('div');
        element.style.setProperty('contain', 'layout');
        document.body.append(element);
        const chart = createChart(element, { definition: prices });
        expect(element.style.getPropertyValue('contain')).toBe('layout');
        chart.destroy();
        expect(element.style.getPropertyValue('contain')).toBe('layout');
    });

    it('ADR-1022: a width the parent took is no news to the Consumer, and what the user narrowed stays', () => {
        const raised: (ChartRange | null)[] = [];
        const { root, update } = draw({ width: 'stretch', range: { from: 5, to: 20 }, onRangeChanged: range => { raised.push(range); } });
        told(640);
        told(500);
        expect(raised).toEqual([]);
        expect(drawn(root)).toBe(drawn(draw({ width: 500, range: { from: 5, to: 20 }, onRangeChanged: () => { /* heard, so the same buttons stand */ } }).root));
        update({ range: { from: 5, to: 30 } });
        expect(svg(root).getAttribute('width')).toBe('500');
    });

    it('ADR-1022: a chart of a declared width keeps its drawing until its parent\'s is told, and one given a width back hears no more', () => {
        const { root, update } = draw({ width: 420 });
        expect(Observed.all).toHaveLength(0);
        const before = drawn(root);
        update({ width: 'stretch' });
        expect(drawn(root)).toBe(before);
        told(510);
        expect(svg(root).getAttribute('width')).toBe('510');
        const heard = observer();
        heard.report(700);
        update({ width: 300 });
        vi.runAllTimers();
        expect(heard.connected).toBe(false);
        expect([root.style.width, root.style.getPropertyValue('contain'), svg(root).getAttribute('width')]).toEqual(['300px', '', '300']);
    });

    it('ADR-1022: a chart destroyed is told nothing more, and gives its element back', () => {
        const { root, chart } = draw({ width: 'stretch' });
        observer().report(640);
        chart.destroy();
        vi.runAllTimers();
        expect([observer().connected, root.innerHTML, root.style.width, root.style.getPropertyValue('contain')]).toEqual([false, '', '', '']);
    });

    it('ADR-1022: a word other than stretch is refused, and stretch is for the width alone', () => {
        expect(bad({ width: 'fill' })).toThrow('An ExChart\'s width is a finite, positive number of CSS pixels, or \'stretch\' (ADR-1022). (width: a string)');
        expect(bad({ width: 0 })).toThrow('or \'stretch\' (ADR-1022). (width: 0)');
        expect(bad({ height: 'stretch' })).toThrow('An ExChart\'s height is a finite, positive number of CSS pixels. (height: a string)');
    });
});

describe('ADR-1022: a chart in a parent with hardly any room', () => {
    const names = ['Rates', 'Credit', 'Equities'];
    const amounts = names.map((_, x) => ({ x, y: x + 1 }));
    const charts: Readonly<Record<string, ChartDefinitionOptions>> = {
        'lines': { axis: { values: 'dates' }, series: [{ id: 'a', name: 'A', kind: 'level', points: [0, 1, 2, 3].map(x => ({ x: 20000 + x, y: x })) }] },
        'bars': { axis: { values: 'labels', labels: names }, series: [{ id: 'a', name: 'A', kind: 'amount', points: amounts }] },
        'bars that lie': { axis: { values: 'labels', labels: names, down: true }, series: [{ id: 'a', name: 'A', kind: 'amount', points: amounts }] },
        'a donut': { axis: { values: 'labels', labels: ['All'] }, round: 'donut', series: names.map((name, i) => ({ id: name, name, kind: 'amount', stack: 'all', share: true, points: [{ x: 0, y: i + 1 }] })) },
        'dials': { axis: { values: 'labels', labels: names }, gauge: { as: 'dials' }, series: [{ id: 'a', name: 'A', kind: 'amount', points: amounts }] },
        'shapes around a middle': { axis: { values: 'labels', labels: names }, polar: { fill: true }, series: [{ id: 'a', name: 'A', kind: 'level', points: amounts }] },
        'a funnel': { axis: { values: 'labels', labels: names, down: true }, stages: { as: 'funnel' }, series: [{ id: 'a', name: 'A', kind: 'stage', points: amounts.map(p => ({ x: p.x, y: 10 - p.y })) }] },
    };

    it.each(Object.keys(charts))('ADR-1022: %s is drawn at every width down to one pixel, and is whole again where there is room', name => {
        const definition = new ChartDefinition(defined(charts[name], name));
        const { root } = draw({ definition, width: 'stretch' });
        told(640);
        const roomy = drawn(root);
        for (const width of [320, 120, 60, 30, 12, 3, 1]) {
            told(width);
            expect(elementAt([svg(root).getAttribute('width')], 0)).toBe(String(width));
            expect(drawn(root)).not.toMatch(/NaN|Infinity/u);
        }
        told(640);
        expect(drawn(root)).toBe(roomy);
    });
});
