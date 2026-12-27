// @vitest-environment happy-dom
// Layer 2 (ADR-0942): what the hand and the keyboard do on a chart that is drawn on, what the page hears of it, and that nothing else of the chart answers the
// same press. Where a Sketch stands is layer 1's, in sketches.test.ts.
import { afterEach, describe, expect, it, vi, beforeAll } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartOptions } from '../src/dom/chart-element';
import { japaneseChartWords } from '../src/dom/chart-words';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { ChartPoint } from '../src/model';
import { elementAt } from '../src/must';
import type { Sketch, SketchKind } from '../src/sketches';
import { takeAllParts } from './taken-parts';

// What a chart draws once its parts have come is what is asked here; late-parts.test.ts holds the time before (ADR-1024).
beforeAll(takeAllParts);

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
});

const at = (ys: readonly number[]): ChartPoint[] => ys.map((y, x) => ({ x, y }));
// A line from 0 to 10 over the five days from 0001-01-01: a quarter of the plot is a day, and a tenth a value of one.
const line = (options: Partial<ChartDefinitionOptions> = {}): ChartDefinition => new ChartDefinition({
    axis: { values: 'dates' }, series: [{ id: 'a', name: 'A', kind: 'level', points: at([0, 4, 6.25, 8, 10]) }], ...options,
});

/** A page that keeps the list, as a Consumer's does, with everything it was handed. */
interface Page {
    readonly root: HTMLElement;
    readonly chart: ChartHandle;
    readonly heard: (readonly Sketch[])[];
    readonly give: (more: Partial<ChartOptions>) => void;
    /** What the last thing heard was. */
    readonly last: () => readonly Sketch[];
}

function page(sketches: readonly Sketch[] = [], more: Partial<ChartOptions> = {}, isHeard = true): Page {
    const root = document.createElement('div');
    document.body.append(root);
    const heard: (readonly Sketch[])[] = [];
    let options: ChartOptions = {
        definition: line(), width: 800, height: 400, sketches, ...(isHeard ? { onSketchesChanged: (list: readonly Sketch[]) => {
            heard.push(list);
            give({ sketches: list });
        } } : {}), ...more,
    };
    const chart = createChart(root, options);
    const give = (next: Partial<ChartOptions>): void => {
        options = { ...options, ...next };
        chart.update(options);
    };
    mounted.push(chart);
    return { root, chart, heard, give, last: () => elementAt(heard, heard.length - 1) };
}

function found<T extends Element>(root: ParentNode, selector: string, kind: abstract new () => T): T {
    const element = root.querySelector(selector);
    if (!(element instanceof kind)) {
        throw new Error(`Nothing matches ${selector}.`);
    }
    return element;
}

const hit = (root: HTMLElement): HTMLElement => found(root, '.ex-chart-hit', HTMLElement);

// A pointer over the plot, at a share of its width and of its height from the top.
function over(root: HTMLElement, type: string, [across, down]: readonly [number, number], more: PointerEventInit = {}): PointerEvent {
    const layer = hit(root);
    const [offsetX, offsetY] = [across * parseFloat(layer.style.width), down * parseFloat(layer.style.height)];
    const offsets = { offsetX, offsetY, clientX: offsetX, clientY: offsetY };
    const event = new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, button: 0, ...more, ...offsets });
    layer.dispatchEvent(event);
    return event;
}

function drag(root: HTMLElement, from: readonly [number, number], to: readonly [number, number], more: PointerEventInit = {}): void {
    over(root, 'pointerdown', from, more);
    over(root, 'pointermove', [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], more);
    over(root, 'pointermove', to, more);
    over(root, 'pointerup', to, more);
}

function click(root: HTMLElement, place: readonly [number, number], more: PointerEventInit = {}): void {
    over(root, 'pointerdown', place, more);
    over(root, 'pointerup', place, more);
}

// One of the ends of what the keyboard is on, dragged by so many pixels.
function dragEnd(root: HTMLElement, part: 'from' | 'to' | 'whole', x: number, y: number): void {
    const handle = found(root, `.ex-chart-sketch-handle-${part}`, HTMLElement);
    for (const [type, dx, dy] of [['pointerdown', 0, 0], ['pointermove', x, y], ['pointerup', x, y]] as const) {
        const offsets = { offsetX: 12 + dx, offsetY: 12 + dy, clientX: dx, clientY: dy };
        handle.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, button: 0, ...offsets }));
    }
}

const button = (root: HTMLElement, name: string): HTMLButtonElement => found(root, `.ex-chart-${name}`, HTMLButtonElement);

// Draw opened, and a kind chosen.
function choose(root: HTMLElement, kind: SketchKind): void {
    if (button(root, 'draw').getAttribute('aria-expanded') === 'false') {
        button(root, 'draw').click();
    }
    button(root, `draw-${kind}`).click();
}

function strike(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    const active = document.activeElement;
    (active === null ? document.body : active).dispatchEvent(event);
    return event;
}

const focused = (): string => String(document.activeElement?.className);
const says = (root: HTMLElement): string[] => [...root.querySelectorAll('.ex-chart-sketch-stop')].map(stop => String(stop.getAttribute('aria-label')));
const stopOf = (root: HTMLElement, id: string): HTMLElement => found(root, `.ex-chart-sketch-stop[data-ex-sketch="${id}"]`, HTMLElement);
const field = (root: HTMLElement): HTMLTextAreaElement => found(root, '.ex-chart-sketch-field', HTMLTextAreaElement);
const isWriting = (root: HTMLElement): boolean => root.querySelector('.ex-chart-sketch-field') !== null;

function write(root: HTMLElement, text: string): void {
    field(root).value = text;
    strike('Enter');
}

const rising: Sketch = { id: 'r', kind: 'line', from: { at: 1, value: 4 }, to: { at: 3, value: 8 } };
const five: Sketch = { id: 'five', kind: 'level', from: { value: 5 } };

describe('drawing on a chart (ADR-0942)', () => {
    it('ADR-0942, CH-84: by dragging from one end to the other, handed to the page once, and the kind let go', () => {
        const { root, heard } = page();
        choose(root, 'line');
        expect([button(root, 'draw-line').getAttribute('aria-pressed'), found(root, '.ex-chart-sketch-says', HTMLElement).textContent])
            .toEqual(['true', 'Drag from one end to the other, or click each. Escape stops.']);
        over(root, 'pointerdown', [0.26, 0.61]);
        over(root, 'pointermove', [0.6, 0.4]);
        expect([heard, root.querySelectorAll('.ex-chart-sketch').length]).toEqual([[], 1]);
        over(root, 'pointermove', [0.74, 0.21]);
        over(root, 'pointerup', [0.74, 0.21]);
        expect(heard).toEqual([[{ id: '1', kind: 'line', from: { at: 1, value: 4 }, to: { at: 3, value: 8 } }]]);
        expect([button(root, 'draw-line').getAttribute('aria-pressed'), found(root, '.ex-chart-sketch-says', HTMLElement).textContent, focused()]).toEqual(['false', '', 'ex-chart-sketch-stop']);
        expect(says(root)).toEqual(['Line from 0001-01-02, 4 to 0001-01-04, 8']);
    });

    it('ADR-0942, CH-84: by clicking each end, the second following the pointer between them, and with a finger as well', () => {
        for (const pointerType of ['mouse', 'touch']) {
            const { root, heard } = page();
            choose(root, 'measure');
            click(root, [0.25, 0.6], { pointerType });
            expect(heard).toEqual([]);
            over(root, 'pointermove', [0.75, 0.2], { pointerType });
            expect(root.querySelector('.ex-chart-sketch-text')?.textContent).toBe('+4 (+100%)');
            click(root, [0.75, 0.2], { pointerType });
            expect(heard).toEqual([[{ id: '1', kind: 'measure', from: { at: 1, value: 4 }, to: { at: 3, value: 8 } }]]);
        }
    });

    it('ADR-0942: a level and an upright by one press, placed where it is let go', () => {
        const { root, last } = page();
        choose(root, 'level');
        drag(root, [0.4, 0.9], [0.4, 0.3]);
        choose(root, 'upright');
        click(root, [0.52, 0.5]);
        expect(last()).toEqual([{ id: '1', kind: 'level', from: { value: 7 } }, { id: '2', kind: 'upright', from: { at: 2 } }]);
    });

    it('ADR-0942: with Alt held, a value where the pointer is and not the one drawn beside it', () => {
        const { root, last } = page();
        choose(root, 'level');
        click(root, [0.25, 0.59]);
        choose(root, 'level');
        click(root, [0.25, 0.59], { altKey: true });
        expect(last().map(s => s.from.value)).toEqual([4, 4.1]);
    });

    it('ADR-0942, CH-84: a note asks for its text at once, and one without any is none', () => {
        const { root, heard, last } = page();
        choose(root, 'note');
        click(root, [0.5, 0.375]);
        expect([heard, focused(), field(root).getAttribute('aria-label')]).toEqual([[], 'ex-chart-sketch-field', 'Text of the drawing']);
        write(root, ' Ask Sato ');
        expect([last(), focused()]).toEqual([[{ id: '1', kind: 'note', from: { at: 2, value: 6.25 }, text: 'Ask Sato' }], 'ex-chart-sketch-stop']);
        for (const leaves of [() => { write(root, '  '); }, () => { strike('Escape'); }, () => { field(root).blur(); }]) {
            choose(root, 'note');
            click(root, [0.75, 0.5]);
            leaves();
            expect([heard.length, isWriting(root), root.querySelectorAll('.ex-chart-sketch').length]).toEqual([1, false, 1]);
        }
    });

    it('ADR-0942: the Enter of an input method takes its word, and a Shift+Enter begins a line', () => {
        const { root, heard, last } = page();
        choose(root, 'note');
        click(root, [0.5, 0.5]);
        field(root).value = '介入';
        strike('Enter', { isComposing: true });
        strike('Escape', { isComposing: true });
        expect(strike('Enter', { shiftKey: true }).defaultPrevented).toBe(false);
        expect([heard, isWriting(root)]).toEqual([[], true]);
        field(root).blur();
        expect(last().map(s => s.text)).toEqual(['介入']);
    });

    it('ADR-0942, CH-84: Escape lets go of the end that was put, then of the kind, wherever the keyboard is', () => {
        const { root, heard } = page();
        choose(root, 'line');
        button(root, 'draw-line').focus();
        click(root, [0.25, 0.5]);
        expect(root.querySelectorAll('.ex-chart-sketch')).toHaveLength(1);
        strike('Escape');
        expect([root.querySelectorAll('.ex-chart-sketch').length, button(root, 'draw-line').getAttribute('aria-pressed')]).toEqual([0, 'true']);
        strike('Escape');
        expect([button(root, 'draw-line').getAttribute('aria-pressed'), heard]).toEqual(['false', []]);
    });

    it('ADR-0942: neither narrows the range nor clicks a point nor reads one out while it does', () => {
        const [ranges, clicks]: [unknown[], unknown[]] = [[], []];
        const { root, last } = page([], { onRangeChanged: r => { ranges.push(r); }, onPointClick: c => { clicks.push(c); } });
        choose(root, 'line');
        over(root, 'pointermove', [0.25, 0.6]);
        expect(root.querySelector('.ex-chart-tooltip')).toBeNull();
        drag(root, [0.25, 0.6], [0.75, 0.2]);
        // On the line itself, whose body the hand now takes.
        click(root, [0.5, 0.4]);
        expect([ranges, clicks, last()]).toEqual([[], [], [{ ...rising, id: '1' }]]);
        over(root, 'pointermove', [0.5, 0.9]);
        click(root, [0.5, 0.9]);
        expect(clicks).toHaveLength(1);
    });

    it('ADR-0942, CH-84: by the keyboard: Enter puts an end where the arrow keys read', () => {
        const { root, last } = page();
        choose(root, 'line');
        found(root, '.ex-chart-reader', HTMLElement).focus();
        ['Home', 'ArrowRight', 'Enter', 'ArrowRight', 'ArrowRight', 'Enter'].forEach(key => { strike(key); });
        expect([last(), focused()]).toEqual([[{ ...rising, id: '1' }], 'ex-chart-sketch-stop']);
    });

    it('ADR-0942: calls a line by the way it runs, on a chart that lies on its side as well', () => {
        const { root } = page([five], { definition: new ChartDefinition({ axis: { values: 'labels', labels: ['A', 'B', 'C', 'D', 'E'], down: true }, series: [{ id: 'a', name: 'A', kind: 'amount', points: at([1, 4, 6, 8, 10]) }] }) });
        button(root, 'draw').click();
        expect([button(root, 'draw-level').textContent, button(root, 'draw-upright').textContent, says(root)]).toEqual(['Vertical line', 'Horizontal line', ['Vertical line at 5']]);
    });

    it('ADR-0942: Draw opens the kinds beside itself, keeps the keyboard, and lets go of the kind as it closes', () => {
        const { root } = page();
        button(root, 'draw').focus();
        button(root, 'draw').click();
        expect([focused(), [...root.querySelectorAll('.ex-chart-toolbar [class*="ex-chart-draw"]')].map(b => b.textContent)]).toEqual([
            'ex-chart-button ex-chart-draw', ['Draw', 'Line', 'Arrow', 'Horizontal line', 'Vertical line', 'Area', 'Measure', 'Retracement', 'Note', 'Clear drawings']]);
        expect(button(root, 'draw-clear').disabled).toBe(true);
        button(root, 'draw-line').click();
        button(root, 'draw').click();
        drag(root, [0.25, 0.6], [0.75, 0.2]);
        expect([root.querySelectorAll('.ex-chart-sketch').length, root.querySelector('.ex-chart-draw-line')]).toEqual([0, null]);
    });
});

describe('changing what is drawn (ADR-0942)', () => {
    it('ADR-0942, CH-85: an end dragged goes alone, and the middle or the body takes the whole', () => {
        const { root, heard, last } = page([rising, five]);
        const layer = hit(root);
        const [position, one] = [parseFloat(layer.style.width) / 4, parseFloat(layer.style.height) / 10];
        click(root, [0.5, 0.4]);
        expect([focused(), heard]).toEqual(['ex-chart-sketch-stop', []]);
        dragEnd(root, 'to', position, -one);
        expect(last()).toEqual([{ ...rising, to: { at: 4, value: 9 } }, five]);
        dragEnd(root, 'whole', -position, one);
        expect(last()).toEqual([{ ...rising, from: { at: 0, value: 3 }, to: { at: 3, value: 8 } }, five]);
        drag(root, [0.9, 0.5], [0.9, 0.2]);
        expect([last()[1], heard.length]).toEqual([{ ...five, from: { value: 8 } }, 3]);
    });

    it('ADR-0942, CH-85: a finger chooses it by a tap, and a drag begun on it is the chart\'s as ever', () => {
        const ranges: unknown[] = [];
        const { root, heard } = page([rising], { onRangeChanged: r => { ranges.push(r); } });
        click(root, [0.5, 0.42], { pointerType: 'touch' });
        expect([focused(), root.querySelectorAll('.ex-chart-sketch-handle').length]).toEqual(['ex-chart-sketch-stop', 3]);
        drag(root, [0.5, 0.4], [0.9, 0.4], { pointerType: 'touch' });
        expect([heard, ranges.length]).toEqual([[], 1]);
    });

    it('ADR-0942, CH-85: by the arrows, on it and on each end, five steps with Shift, and Delete, which leaves the keyboard on the plots', () => {
        const { root, last } = page([rising, five]);
        stopOf(root, 'r').focus();
        strike('ArrowRight');
        expect(last()[0]).toMatchObject({ from: { at: 2, value: 4 }, to: { at: 4, value: 8 } });
        found(root, '.ex-chart-sketch-handle-from', HTMLElement).focus();
        strike('ArrowLeft');
        expect([last()[0], focused()]).toMatchObject([{ from: { at: 1, value: 4 }, to: { at: 4, value: 8 } }, 'ex-chart-sketch-handle ex-chart-sketch-handle-from']);
        const [small, large] = [{}, { shiftKey: true }].map(init => {
            const before = Number(last()[0]?.from.value);
            strike('ArrowUp', init);
            return Number(last()[0]?.from.value) - before;
        });
        expect(small).toBeGreaterThan(0);
        expect(large).toBeGreaterThan(3 * Number(small));
        strike('Delete');
        expect([last(), focused()]).toEqual([[five], 'ex-chart-reader']);
    });

    it('ADR-0942, CH-85: its text by Enter or a double click, kept by leaving the field, left as it was by Escape', () => {
        const { root, heard, last } = page([rising]);
        stopOf(root, 'r').focus();
        strike('Enter');
        write(root, 'Trend');
        expect([last(), focused(), says(root)]).toEqual([[{ ...rising, text: 'Trend' }], 'ex-chart-sketch-stop', ['Line from 0001-01-02, 4 to 0001-01-04, 8: Trend']]);
        over(root, 'dblclick', [0.5, 0.4]);
        expect(field(root).value).toBe('Trend');
        field(root).value = 'Gone';
        strike('Escape');
        expect([heard.length, focused(), isWriting(root)]).toEqual([1, 'ex-chart-sketch-stop', false]);
        strike('F2');
        write(root, '');
        expect(last()).toEqual([rising]);
    });

    it('ADR-0942, CH-85: its menu marks it, writes on it and takes it away, and lists nothing of the kind off a Sketch', () => {
        const { root, last } = page([rising]);
        const menu = (): string[] => [...root.querySelectorAll('.ex-chart-menu-item')].map(item => item.textContent);
        const pick = (name: string): void => {
            const item = [...root.querySelectorAll('.ex-chart-menu-item')].find(i => i.textContent === name);
            if (!(item instanceof HTMLElement)) {
                throw new Error(`The menu has no ${name}.`);
            }
            item.click();
        };
        over(root, 'contextmenu', [0.5, 0.9]);
        const plain = menu();
        strike('Escape');
        over(root, 'contextmenu', [0.5, 0.4]);
        expect(menu()).toEqual(['Edit text', 'Mark as positive', 'Mark as negative', 'Delete drawing', ...plain]);
        pick('Mark as negative');
        expect([last(), root.querySelectorAll('.ex-chart-sketch-negative').length]).toEqual([[{ ...rising, tone: 'negative' }], 1]);
        over(root, 'contextmenu', [0.5, 0.4]);
        expect(menu().slice(0, 4)).toEqual(['Edit text', 'Mark as positive', 'Remove the mark', 'Delete drawing']);
        pick('Remove the mark');
        expect(last()).toEqual([rising]);
        over(root, 'contextmenu', [0.5, 0.4]);
        pick('Edit text');
        write(root, 'Trend');
        over(root, 'contextmenu', [0.5, 0.4]);
        pick('Delete drawing');
        expect(last()).toEqual([]);
    });

    it('ADR-0942: Escape in the middle of a drag leaves it where it was, and Clear drawings takes them all', () => {
        const { root, heard, last } = page([rising, five]);
        over(root, 'pointerdown', [0.5, 0.4]);
        over(root, 'pointermove', [0.5, 0.2]);
        strike('Escape');
        over(root, 'pointerup', [0.5, 0.2]);
        expect([heard, says(root)]).toEqual([[], ['Line from 0001-01-02, 4 to 0001-01-04, 8', 'Horizontal line at 5']]);
        button(root, 'draw').click();
        button(root, 'draw-clear').click();
        expect([last(), root.querySelectorAll('.ex-chart-sketch').length]).toEqual([[], 0]);
    });

    it('ADR-0942: the keyboard stays on an end when the page puts another list in another order, and goes to the plots with a Sketch taken away', () => {
        const { root, give } = page([rising, five]);
        stopOf(root, 'r').focus();
        found(root, '.ex-chart-sketch-handle-to', HTMLElement).focus();
        give({ sketches: [five, { ...rising, to: { at: 4, value: 9 } }] });
        expect(focused()).toBe('ex-chart-sketch-handle ex-chart-sketch-handle-to');
        expect([...found(root, '.ex-chart-sketches', HTMLElement).children].map(e => e.getAttribute('data-ex-sketch'))).toEqual([null, 'five', 'r', 'r', 'r', 'r']);
        give({ sketches: [five] });
        expect([focused(), root.querySelectorAll('.ex-chart-sketch-handle').length]).toEqual(['ex-chart-reader', 0]);
    });
});

describe('who holds the list (ADR-0942)', () => {
    it('ADR-0942, CH-83: a chart whose page hears nothing shows them and takes no hand', () => {
        const { root } = page([rising], {}, false);
        expect([root.querySelectorAll('.ex-chart-sketch').length, root.querySelector('.ex-chart-draw'), root.querySelector('.ex-chart-sketch-stop')]).toEqual([1, null, null]);
    });

    it.each<[string, ChartDefinitionOptions]>([
        ['rows on many columns', { axis: { values: 'labels', labels: ['Yield', 'Spread'] }, series: [{ id: 's', name: 'S', kind: 'profile', profiles: [{ values: [1, 2] }, { values: [2, 1] }] }] }],
        ['parts of a whole', { axis: { values: 'labels', labels: ['Desk', 'Trade'] }, series: [{ id: 's', name: 'S', kind: 'part', parts: [{ path: ['A'], value: 2 }, { path: ['B'], value: 1 }] }] }],
        ['flows', { axis: { values: 'labels', labels: ['A', 'B'] }, series: [{ id: 's', name: 'S', kind: 'flow', flows: [{ from: 'A', to: 'B', value: 1 }] }] }],
        ['stages', { axis: { values: 'labels', labels: ['A', 'B'], down: true }, series: [{ id: 's', name: 'S', kind: 'stage', points: at([2, 1]) }] }],
    ])('ADR-0942, CH-102, CH-105, CH-109: a chart of %s draws no Sketch it is handed and offers none, and says how many have no place', (_, options) => {
        const { root } = page([rising], { definition: new ChartDefinition(options) });
        expect([root.querySelectorAll('.ex-chart-sketch').length, root.querySelector('.ex-chart-draw')]).toEqual([0, null]);
        expect(found(root, '.ex-chart-notes', HTMLElement).textContent).toContain('drawing');
    });

    it('ADR-0942: a change stays drawn while the page has not answered, and goes with a list that has it not', () => {
        const heard: (readonly Sketch[])[] = [];
        const { root, give } = page([five], { onSketchesChanged: list => { heard.push(list); } });
        stopOf(root, 'five').focus();
        strike('Delete');
        give({ title: 'Another' });
        expect([heard, says(root)]).toEqual([[[]], []]);
        give({ sketches: [rising] });
        expect(says(root)).toEqual(['Line from 0001-01-02, 4 to 0001-01-04, 8']);
    });

    it('ADR-0942, CH-83: says how many there are, and in the Notes how many have no place', () => {
        const { root, give } = page([rising, { ...rising, id: 'x', from: { at: 1, name: 'Gone', value: 2 } }], {
            definition: new ChartDefinition({ axis: { values: 'labels', labels: ['A', 'B', 'C', 'D'] }, series: [{ id: 'a', name: 'A', kind: 'amount', points: at([1, 5, 6, 10]) }] }),
        });
        expect(found(root, 'svg > title', SVGElement).textContent).toMatch(/2 drawings on it\.$/);
        expect(root.querySelector('.ex-chart-notes')?.textContent).toContain('One drawing is not shown: what it stands at is not on the chart.');
        give({ label: japaneseChartWords });
        expect(button(root, 'draw').textContent).toBe(japaneseChartWords('exchart.draw'));
    });

    it('ADR-0942, ADR-0282: a saved picture has them, and nothing of the hand on them; a saved table has none', async () => {
        const saved: Blob[] = [];
        const created = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
            if (blob instanceof Blob) {
                saved.push(blob);
            }
            return 'blob:chart';
        });
        const revoked = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
        const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
        const { root, chart } = page([{ ...rising, text: 'Trend' }]);
        stopOf(root, 'r').focus();
        over(root, 'pointerdown', [0.5, 0.4]);
        over(root, 'pointermove', [0.5, 0.2]);
        await chart.download('svg');
        await chart.download('csv');
        const [svg = '', csv = ''] = await Promise.all(saved.map(blob => blob.text()));
        expect(svg.match(/<g class="ex-chart-sketch"/g)).toHaveLength(1);
        expect([svg.includes('>Trend</text>'), svg.includes('One drawing on it.'), svg.includes('class="ex-chart-sketch-stop'), csv.includes('Trend')]).toEqual([true, true, false, false]);
        [created, revoked, clicked].forEach(spy => { spy.mockRestore(); });
    });

    it('ADR-0942: refuses a list it cannot read, by where it cannot', () => {
        expect(() => page([{ id: 'r', kind: 'line', from: { at: 1, value: 2 } }])).toThrow(/sketches\[0\]/);
    });

    it('ADR-0942: a chart of a circle has no Draw', () => {
        const pie = new ChartDefinition({
            axis: { values: 'labels', labels: ['Q1'] }, round: 'pie',
            series: ['Swaps', 'Options'].map(name => ({ id: name, name, kind: 'amount' as const, stack: 'All', share: true, points: at([3]) })),
        });
        expect(page([five], { definition: pie }).root.querySelector('.ex-chart-draw')).toBeNull();
    });
});
