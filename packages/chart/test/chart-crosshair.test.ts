// @vitest-environment happy-dom
// Layer 2 (ADR-0818): the Crosshair goes where the pointer goes, through what is read where a value is, and stays out of what it has no part in.
import { afterEach, describe, expect, it } from 'vitest';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartOptions } from '../src/dom/chart-element';
import { ChartSync } from '../src/dom/chart-sync';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { ChartPoint } from '../src/model';

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
});

function mount(definition: ChartDefinition, more: Partial<ChartOptions> = {}): HTMLElement {
    const root = document.createElement('div');
    document.body.append(root);
    mounted.push(createChart(root, { definition, width: 800, height: 400, ...more }));
    return root;
}

function found<T extends Element>(root: ParentNode, selector: string, kind: abstract new () => T): T {
    const element = root.querySelector(selector);
    if (!(element instanceof kind)) {
        throw new Error(`Nothing matches ${selector}.`);
    }
    return element;
}

const at = (ys: readonly number[]): ChartPoint[] => ys.map((y, x) => ({ x, y }));
// A line from 0 to 10 over the positions 0 to 4, and one of a panel of its own.
const lines = (options: Partial<ChartDefinitionOptions> = {}): ChartDefinition => new ChartDefinition({
    axis: { values: 'numbers', crosshair: true },
    series: [{ id: 'a', name: 'A', kind: 'level', points: at([0, 4, 6.25, 8, 10]) }, { id: 'b', name: 'B', kind: 'level', points: at([0, 1, 1, 1, 2]), panel: 'Other' }],
    ...options,
});

// A pointer over a plot, at a share of its width and of its height from the top.
function over(root: HTMLElement, across: number, down: number, { type = 'pointermove', panel = 0, ...more }: PointerEventInit & { readonly type?: string; readonly panel?: number } = {}): void {
    const layer = found(root, `.ex-chart-hit[data-ex-panel="${String(panel)}"]`, HTMLElement);
    const [offsetX, offsetY] = [across * parseFloat(layer.style.width), down * parseFloat(layer.style.height)];
    const offsets = { offsetX, offsetY, clientX: offsetX, clientY: offsetY };
    layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, ...more, ...offsets }));
}

const written = (root: HTMLElement): (string | null)[] => [...root.querySelectorAll('.ex-chart-crosshair-text')].map(text => text.textContent);
const drawn = (root: HTMLElement): number => root.querySelectorAll('.ex-chart-crosshair-line').length;
const strike = (root: HTMLElement, key: string): void => { found(root, '.ex-chart-reader', HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); };

describe('the Crosshair of a chart (ADR-0818)', () => {
    it('ADR-0818, CH-75: writes the pointer\'s height and the position read, and the height again as the pointer moves within the position', () => {
        const root = mount(lines());
        over(root, 0.5, 0.5);
        expect([written(root), drawn(root)]).toEqual([['5', '2'], 1]);
        over(root, 0.5, 0.25);
        expect(written(root)).toEqual(['7.5', '2']);
        // In the other panel it is that panel's height, and the position stands under the last.
        over(root, 0.25, 0.5, { panel: 1 });
        expect([written(root), drawn(root)]).toEqual([['1', '1'], 1]);
        root.dispatchEvent(new PointerEvent('pointerleave'));
        expect([written(root), drawn(root)]).toEqual([[], 0]);
    });

    it('ADR-0818: a chart that asks for none draws none', () => {
        const root = mount(lines({ axis: { values: 'numbers' } }));
        over(root, 0.5, 0.5);
        expect([root.querySelectorAll('.ex-chart-guide, .ex-chart-dot').length > 0, root.querySelector('.ex-chart-crosshair')]).toEqual([true, null]);
    });

    it('ADR-0818: a drag leaves the position\'s box alone, and the level comes back with the release', () => {
        const root = mount(lines());
        over(root, 0.25, 0.5);
        over(root, 0.25, 0.5, { type: 'pointerdown' });
        over(root, 0.75, 0.5);
        expect([written(root), drawn(root)]).toEqual([['3'], 0]);
    });

    it('ADR-0818, ADR-0930: goes through the value the arrow keys are on, written as it is', () => {
        const root = mount(lines());
        found(root, '.ex-chart-reader', HTMLElement).focus();
        strike(root, 'Home');
        strike(root, 'ArrowRight');
        strike(root, 'ArrowRight');
        expect(written(root)).toEqual(['6.25', '2']);
    });

    it('ADR-0818, ADR-0930: and through the one a finger tapped', () => {
        const root = mount(lines());
        over(root, 0.5, 0.4, { type: 'pointerdown', pointerType: 'touch' });
        over(root, 0.5, 0.4, { type: 'pointerup', pointerType: 'touch' });
        expect(written(root)).toEqual(['6.25', '2']);
    });

    it('ADR-0818: goes through a scatter\'s mark, and beside them to where the pointer is', () => {
        const cloud = new ChartDefinition({ axis: { values: 'numbers', crosshair: true }, series: [{ id: 's', name: 'S', kind: 'observation', points: [{ x: 0, y: 0 }, { x: 4, y: 6.25 }, { x: 10, y: 10 }] }] });
        const root = mount(cloud);
        over(root, 0.4, 0.375);
        expect([written(root), drawn(root)]).toEqual([['6.25', '4'], 2]);
        over(root, 0.8, 0.8);
        expect([written(root), drawn(root)]).toEqual([['2', '8'], 2]);
    });

    it('ADR-0818, ADR-0932: a chart read with another says the position, and no height', () => {
        const sync = new ChartSync();
        const [first, second] = [mount(lines(), { sync }), mount(lines(), { sync })];
        over(first, 0.5, 0.5);
        expect([written(first), written(second), drawn(second)]).toEqual([['5', '2'], ['2'], 0]);
    });
});
