// @vitest-environment happy-dom
// Layer 2 (ADR-0370 section 1): ExChart's 3D surface in a DOM emulation. The DOM contract ExSurface.razor
// writes, which ex-chart.css and layer 3 read; that a hole is drawn as a hole (ADR-0274); and what each
// gesture raises, in the data's terms, and when it is refused (ADR-0272, spine rule 6). What the browser
// tells — a pointer's offsets on the box — is told here by hand.
import { densityText } from '@ex-grid/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { japaneseChartWords } from '../src/dom/chart-words';
import { createSurface, type SurfaceHandle } from '../src/dom/create-surface';
import type { SurfaceOptions } from '../src/dom/surface-element';
import { elementAt } from '../src/must';
import { defaultSurfaceView, SurfaceDefinition, type SurfaceGridOptions, type SurfaceSlice, type SurfaceView } from '../src/surface';

const mounted: SurfaceHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(surface => { surface.destroy(); });
    document.body.replaceChildren();
});

function mount(options: SurfaceOptions): { readonly root: HTMLElement; readonly surface: SurfaceHandle } {
    const root = document.createElement('div');
    document.body.append(root);
    const surface = createSurface(root, options);
    mounted.push(surface);
    return { root, surface };
}

function q(root: ParentNode, selector: string): Element {
    const found = root.querySelector(selector);
    if (found === null) {
        throw new Error(`Nothing matches ${selector}.`);
    }
    return found;
}

const deltas = ['10P', '25P', 'ATM', '25C', '10C'];
const tenors = ['1W', '1M', '3M', '6M', '1Y', '2Y', '5Y', '10Y'];

// The demo's volatility surface: five deltas by eight tenors, with a hole at 25C 5Y.
function vol(run = 0, notes: readonly string[] = [], flat = false): SurfaceDefinition {
    const smile = [1.6, 0.5, 0, 0.3, 1.1] as const;
    return SurfaceDefinition.grid({
        x: { title: 'Delta', values: deltas },
        y: { title: 'Tenor', values: tenors },
        z: tenors.map((tenor, t) => deltas.map((delta, i) => (delta === '25C' && tenor === '5Y' ? null
            : Math.round((9.5 + 1.8 * Math.exp(-t / 2.5) + 0.12 * t + elementAt(smile, i) * (1 + 0.1 * t) + run * 0.2) * 100) / 100))),
        zTitle: 'Volatility',
        zFormat: v => `${Number(v).toFixed(2)}%`,
        notes,
        flat,
    });
}

// A grid's own parts, to be made again with more said of it.
const parts = ({ x, y, z, zTitle, zFormat }: SurfaceDefinition): SurfaceGridOptions => ({
    x: { title: x.title, values: x.values }, y: { title: y.title, values: y.values }, z, zTitle, ...(zFormat === undefined ? {} : { zFormat }),
});

function mesh(): SurfaceDefinition {
    return SurfaceDefinition.fromTriangles({
        nodes: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 1 }, { x: 0, y: 1, z: 1 }, { x: 1, y: 1, z: 2 }],
        triangles: [{ a: 0, b: 1, c: 3 }, { a: 0, b: 3, c: 2 }],
        xTitle: 'x', yTitle: 'y', zTitle: 'u',
    });
}

const box = (root: HTMLElement): HTMLElement => {
    const found = q(root, '.ex-chart-surface-box');
    if (!(found instanceof HTMLElement)) {
        throw new Error('The box is not an HTML element.');
    }
    return found;
};

// Where the dot of the point of an index, row by row, was drawn on the box.
function dot(root: HTMLElement, index: number): readonly [number, number] {
    const circle = q(root, `circle.ex-chart-surface-point[data-ex-node="${String(index)}"]`);
    return [Number(circle.getAttribute('cx')), Number(circle.getAttribute('cy'))];
}

function pointer(root: HTMLElement, type: string, x: number, y: number, init: PointerEventInit = {}): void {
    // happy-dom takes the offsets the browser would report on the box.
    const told: PointerEventInit & { readonly offsetX: number; readonly offsetY: number } = { bubbles: true, pointerId: 1, button: 0, offsetX: x, offsetY: y, ...init };
    box(root).dispatchEvent(new PointerEvent(type, told));
}

function key(root: HTMLElement, k: string, init: KeyboardEventInit = {}): void {
    box(root).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }));
}

function click(element: Element): void {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

// The demo's surface beside another half a point above it, with a hole of its own at 10P 1W.
const besideYesterday = (over: Partial<SurfaceGridOptions> = {}): SurfaceDefinition => {
    const today = vol();
    return SurfaceDefinition.grid({
        ...parts(today), compared: { title: 'Yesterday', values: today.z.map((row, j) => row.map((v, i) => (v === null || (i === 0 && j === 0) ? null : Number(v) + 0.5))) }, ...over,
    });
};
const button = (root: HTMLElement, text: string): HTMLButtonElement | undefined => [...root.querySelectorAll('button')].find(b => b.textContent === text);
const tooltipOf = (root: HTMLElement): readonly (string | null)[] => [...root.querySelectorAll('.ex-chart-surface-tooltip .ex-chart-tooltip-line')].map(l => l.textContent);

describe('createSurface', () => {
    it('ADR-0017: a turn of the surface selects none of the page\'s text, where WebKit begins a selection from it', () => {
        const { root } = mount({ definition: vol() });
        // What the package's stylesheet says of the surface's box, which these tests load none of.
        const style = document.createElement('div').style;
        vi.spyOn(style, 'getPropertyValue').mockImplementation(name => (name === '-webkit-user-select' ? 'none' : ''));
        vi.spyOn(window, 'getComputedStyle').mockReturnValue(style);
        expect(q(root, '.ex-chart-surface-box').dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true }))).toBe(false);
        vi.restoreAllMocks();
    });

    it('ADR-0274, CH-7: writes the DOM contract, and a hole has no point and none of the four faces round it', () => {
        const { root } = mount({ definition: vol(), title: 'EURUSD volatility' });
        expect(root.classList.contains('ex-chart')).toBe(true);
        expect(root.classList.contains('ex-chart-surface')).toBe(true);
        expect([...root.querySelectorAll('.ex-chart-toolbar button')].map(b => b.textContent)).toEqual(['Contour map', 'Front', 'Side', 'Above', 'Reset view', 'View as table', 'SVG', 'PNG']);
        expect(q(root, '.ex-chart-surface-reset').hasAttribute('disabled')).toBe(true);
        const b = box(root);
        expect(b.getAttribute('role')).toBe('img');
        expect(b.getAttribute('aria-roledescription')).toBe('3D surface');
        expect(b.getAttribute('aria-label')).toMatch(/^EURUSD volatility, a 3D surface of Volatility over Delta/);
        expect(b.tabIndex).toBe(0);
        expect(b.style.width).toBe('640px');
        expect(root.querySelectorAll('circle.ex-chart-surface-point')).toHaveLength(39);
        expect(root.querySelectorAll('polygon.ex-chart-surface-face')).toHaveLength(4 * 7 - 4);
        expect(root.querySelectorAll('.ex-chart-surface-bar-band')).toHaveLength(7);
        expect(root.hasAttribute('aria-busy')).toBe(false);
    });

    it('ADR-0274, ADR-0255: the tooltip names the point nearest the pointer, and is rewritten only when that point changes', () => {
        const { root } = mount({ definition: vol() });
        const [x, y] = dot(root, 0);
        pointer(root, 'pointermove', x + 1, y);
        const tooltip = q(root, '.ex-chart-surface-tooltip');
        expect([...tooltip.querySelectorAll('.ex-chart-tooltip-line')].map(l => l.textContent)).toEqual(['Delta10P', 'Tenor1W', 'Volatility12.90%']);
        pointer(root, 'pointermove', x + 2, y);
        expect(q(root, '.ex-chart-surface-tooltip')).toBe(tooltip);
        box(root).dispatchEvent(new PointerEvent('pointerleave'));
        expect(root.querySelector('.ex-chart-surface-tooltip')).toBeNull();
    });

    it('ADR-0967: a surface coloured by another value names it beside its height, on the colour bar, in the tooltip and in its Notes', () => {
        const height = vol();
        const definition = SurfaceDefinition.grid({
            x: { title: 'Delta', values: deltas }, y: { title: 'Tenor', values: tenors }, z: elementAt([height], 0).z, zTitle: 'Volatility',
            colour: { title: 'Volume', at: (x, y) => (x === '10P' ? 1200 : 40 * tenors.indexOf(String(y))), formatCode: '#,##0' },
        });
        const { root } = mount({ definition });
        expect([...root.querySelectorAll('.ex-chart-surface-title')].map(t => t.textContent)).toContain('Volume');
        const [x, y] = dot(root, 0);
        pointer(root, 'pointermove', x, y);
        expect([...root.querySelectorAll('.ex-chart-surface-tooltip .ex-chart-tooltip-line')].map(l => l.textContent)).toEqual(['Delta10P', 'Tenor1W', 'Volatility12.9', 'Volume1,200']);
        expect(root.textContent).toContain('The colours are Volume, not the height.');
    });

    it('ADR-0967: a surface drawn as its lines alone has no face that hides what is behind it, and its lines take the colours', () => {
        const { root } = mount({ definition: SurfaceDefinition.grid({ ...parts(vol()), wireframe: true }) });
        expect(root.querySelectorAll('.ex-chart-surface-face')).toHaveLength(0);
        const wires = [...root.querySelectorAll('.ex-chart-surface-wire')];
        expect(new Set(wires.map(w => /ex-chart-heat-\d/u.exec(String(w.getAttribute('class')))?.[0])).size).toBeGreaterThan(3);
    });

    it('ADR-0967: the contour lines stand on the floor as well where they are asked for', () => {
        expect(mount({ definition: vol() }).root.querySelectorAll('.ex-chart-surface-floor-line')).toHaveLength(0);
        expect(mount({ definition: SurfaceDefinition.grid({ ...parts(vol()), floorContours: true }) }).root.querySelectorAll('.ex-chart-surface-floor-line').length).toBeGreaterThan(0);
    });

    it('ADR-0967: a point no face reaches stands on a line down to the floor', () => {
        const alone = SurfaceDefinition.grid({
            x: { title: 'Delta', values: ['25P', 'ATM', '25C'] }, y: { title: 'Tenor', values: ['1M', '1Y'] }, z: [[1, 2, null], [2, 3, 4]],
        });
        expect(mount({ definition: alone }).root.querySelectorAll('.ex-chart-surface-stem')).toHaveLength(1);
        // The demo's hole stands in the row before the last, a column from the edge: it takes the faces of the three points behind and beside it.
        expect(mount({ definition: vol() }).root.querySelectorAll('.ex-chart-surface-stem')).toHaveLength(3);
        expect(mount({ definition: mesh() }).root.querySelectorAll('.ex-chart-surface-stem')).toHaveLength(0);
    });

    it('ADR-0968: a surface compared with another lies under its bare lines, says both values and their difference at a point, and lists both tables', () => {
        const { root } = mount({ definition: besideYesterday() });
        expect(root.querySelectorAll('.ex-chart-surface-compared').length).toBeGreaterThan(0);
        expect(q(root, '.ex-chart-notes').textContent).toContain('The bare lines are Yesterday.');
        const [x, y] = dot(root, 6);
        pointer(root, 'pointermove', x, y);
        expect(tooltipOf(root)).toEqual(['Delta25P', 'Tenor1M', 'Volatility11.38%', 'Yesterday11.88%', 'Difference-0.50%']);
        button(root, 'View as table')?.click();
        expect([...root.querySelectorAll('table caption')].map(c => c.textContent)).toEqual(['Surface data', 'Yesterday']);
        button(root, 'View as table')?.click();
        expect(root.querySelectorAll('table')).toHaveLength(0);
    });

    it('ADR-0968: the button Difference turns to how far the one lies from the other, and Reset view keeps it; a surface compared with none has no such button', () => {
        const views: SurfaceView[] = [];
        const { root, surface } = mount({ definition: besideYesterday(), onViewChanged: view => { views.push(view); } });
        button(root, 'Difference')?.click();
        expect(views).toEqual([{ ...defaultSurfaceView, difference: true }]);
        expect(button(root, 'Difference')?.getAttribute('aria-pressed')).toBe('true');
        expect([...root.querySelectorAll('.ex-chart-surface-title')].map(t => t.textContent)).toContain('Volatility less Yesterday');
        expect(root.querySelectorAll('.ex-chart-surface-compared')).toHaveLength(0);
        expect(q(root, '.ex-chart-notes').textContent).toContain('1 point has a value on one of the two alone, and no difference.');
        expect(box(root).getAttribute('aria-label')).toContain('from -0.50% to -0.50%');
        expect(button(root, 'Reset view')?.disabled).toBe(true);
        button(root, 'Difference')?.click();
        expect(elementAt(views, 1).difference).toBe(false);
        surface.update({ definition: vol() });
        expect(button(root, 'Difference')).toBeUndefined();
        expect(mount({ definition: besideYesterday({ difference: true }) }).root.querySelectorAll('.ex-chart-surface-compared')).toHaveLength(0);
    });

    it('ADR-0968: a quoted point stands where it was quoted with a line to the surface, says how far off it lies, and is listed', () => {
        const definition = SurfaceDefinition.grid({ ...parts(vol()), quotes: [{ x: '10P', y: '1W', z: 13.5, name: 'Low put' }, { x: 'ATM', y: '6M', z: 9 }, { x: '5P', y: '1W', z: 14 }] });
        const { root } = mount({ definition });
        const first = q(root, '.ex-chart-surface-quote:not(.ex-chart-surface-quote-below)');
        expect(root.querySelectorAll('.ex-chart-surface-gap').length).toBeGreaterThan(0);
        expect(q(root, '.ex-chart-notes').textContent).toContain('1 quoted point lies outside the surface, and is left out.');
        pointer(root, 'pointermove', Number(first.getAttribute('cx')), Number(first.getAttribute('cy')));
        expect(tooltipOf(root)).toEqual(['Low put', 'Delta10P', 'Tenor1W', 'Quoted13.50%', 'Volatility12.90%', 'Difference+0.60%']);
        button(root, 'View as table')?.click();
        const rows = [...elementAt([...root.querySelectorAll('table')], 1).querySelectorAll('tr')].map(r => [...r.children].map(c => c.textContent));
        expect(rows).toEqual([
            ['', 'Delta', 'Tenor', 'Quoted', 'Volatility', 'Difference'], ['Low put', '10P', '1W', '13.50%', '12.90%', '+0.60%'], ['', 'ATM', '6M', '9.00%', '10.40%', '-1.40%'], ['', '5P', '1W', '14.00%', '', ''],
        ]);
    });

    it('ADR-0968: a level is a line on the surface and round its walls with its name, in both forms, and one out of the surface\'s reach says so', () => {
        const levels = [{ value: 11, name: 'Limit', tone: 'negative' as const }, { value: 20, name: 'Stress' }];
        const { root } = mount({ definition: SurfaceDefinition.grid({ ...parts(vol()), levels }) });
        expect(root.querySelectorAll('.ex-chart-surface-level-negative').length).toBeGreaterThan(1);
        expect([...root.querySelectorAll('.ex-chart-surface-title')].map(t => t.textContent)).toEqual(expect.arrayContaining(['Limit', 'Stress']));
        expect(q(root, '.ex-chart-notes').textContent).toContain('No part of the surface reaches Stress, 20.00%.');
        const flat = mount({ definition: SurfaceDefinition.grid({ ...parts(vol()), levels, flat: true }) }).root;
        expect(flat.querySelectorAll('.ex-chart-surface-level-negative')).toHaveLength(1);
        expect([...flat.querySelectorAll('text')].map(t => t.textContent)).toContain('Limit');
    });

    it('ADR-0967: a colour bar has the room its longest label needs', () => {
        const long = SurfaceDefinition.grid({ x: { title: 'Delta', values: ['25P', '25C'] }, y: { title: 'Tenor', values: ['1M', '1Y'] }, z: [[1.5e6, 2.5e6], [3.5e6, 12.5e6]], zFormatCode: '#,##0' });
        const { root } = mount({ definition: long });
        const last = [...root.querySelectorAll('.ex-chart-surface-bar text')].map(t => ({ at: Number(t.getAttribute('x')), said: t.textContent }));
        const label = last.find(l => l.said === '12,000,000');
        // Five letters of a digit's width beyond what the bar once had.
        expect((label?.at ?? Number.NaN) + '12,000,000'.length * 6.5).toBeLessThanOrEqual(640);
    });

    it('ADR-0274, ADR-0272: a drag turns the surface and raises the view once, when it ends; the echo leaves it, and Reset view returns it', () => {
        const views: SurfaceView[] = [];
        const onViewChanged = (view: SurfaceView): void => { views.push(view); };
        const { root, surface } = mount({ definition: vol(), height: 360, onViewChanged });
        const before = q(root, '.ex-chart-surface-faces').innerHTML;
        pointer(root, 'pointerdown', 100, 100);
        pointer(root, 'pointermove', 110, 100);
        pointer(root, 'pointermove', 130, 100);
        expect(q(root, '.ex-chart-surface-faces').innerHTML).not.toBe(before);
        expect(views).toEqual([]);
        pointer(root, 'pointerup', 130, 100);
        // 360 degrees a box's height: 30 pixels of 360 turn it 30 degrees.
        expect(views).toEqual([{ yaw: -5, pitch: 28, zoom: 1, panX: 0, panY: 0 }]);
        const turned = q(root, '.ex-chart-surface-faces').innerHTML;
        surface.update({ definition: vol(), height: 360, onViewChanged, view: elementAt(views, 0) });
        expect(q(root, '.ex-chart-surface-faces').innerHTML).toBe(turned);
        expect(q(root, '.ex-chart-surface-reset').hasAttribute('disabled')).toBe(false);
        click(q(root, '.ex-chart-surface-reset'));
        expect(views.at(-1)).toEqual({ yaw: -35, pitch: 28, zoom: 1, panX: 0, panY: 0 });
        expect(q(root, '.ex-chart-surface-faces').innerHTML).toBe(before);
    });

    it('spine rule 6: a drag begun before the data is replaced ends unreported', () => {
        const onViewChanged = vi.fn<(view: SurfaceView) => void>();
        const { root, surface } = mount({ definition: vol(), onViewChanged });
        pointer(root, 'pointerdown', 100, 100);
        pointer(root, 'pointermove', 140, 100);
        surface.update({ definition: vol(1), onViewChanged });
        pointer(root, 'pointermove', 160, 100);
        pointer(root, 'pointerup', 160, 100);
        expect(onViewChanged).not.toHaveBeenCalled();
    });

    it('ADR-0274: the arrows turn, + zooms and Shift with an arrow pans, each raised as the view it leaves', () => {
        const views: SurfaceView[] = [];
        const { root } = mount({ definition: vol(), onViewChanged: v => { views.push(v); } });
        key(root, 'ArrowRight');
        key(root, '+');
        key(root, 'ArrowDown', { shiftKey: true });
        key(root, 'ArrowLeft', { ctrlKey: true });
        expect(views).toEqual([
            { yaw: -30, pitch: 28, zoom: 1, panX: 0, panY: 0 },
            { yaw: -30, pitch: 28, zoom: 1.25, panX: 0, panY: 0 },
            { yaw: -30, pitch: 28, zoom: 1.25, panX: 0, panY: 0.05 },
        ]);
    });

    it('spine rule 6: an echo that arrives after a later view was raised does not undo the keys pressed meanwhile', () => {
        const views: SurfaceView[] = [];
        const onViewChanged = (v: SurfaceView): void => { views.push(v); };
        const { root, surface } = mount({ definition: vol(), onViewChanged });
        key(root, 'ArrowRight');
        key(root, 'ArrowRight');
        surface.update({ definition: vol(), onViewChanged, view: elementAt(views, 0) });
        key(root, 'ArrowRight');
        expect(views.map(v => v.yaw)).toEqual([-30, -25, -20]);
    });

    it('ADR-0274, ADR-0255: a zoom moves the points from under a resting pointer, so the tooltip waits for its next move', () => {
        const { root } = mount({ definition: vol() });
        const [x, y] = dot(root, 0);
        pointer(root, 'pointermove', x, y);
        expect(root.querySelector('.ex-chart-surface-tooltip')).not.toBeNull();
        box(root).dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true }));
        expect(root.querySelector('.ex-chart-surface-tooltip')).toBeNull();
    });

    it('ADR-0274: a drag with the right button pans, opens no menu and draws no slice', () => {
        const onSliceChanged = vi.fn<(slice: SurfaceSlice) => void>();
        const views: SurfaceView[] = [];
        const { root } = mount({ definition: vol(), onSliceChanged, onViewChanged: v => { views.push(v); } });
        const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        box(root).dispatchEvent(menu);
        expect(menu.defaultPrevented).toBe(true);
        pointer(root, 'pointerdown', 100, 100, { button: 2 });
        pointer(root, 'pointermove', 164, 100, { button: 2 });
        pointer(root, 'pointerup', 164, 100, { button: 2 });
        expect(views).toEqual([{ yaw: -35, pitch: 28, zoom: 1, panX: 0.1, panY: 0 }]);
        expect(onSliceChanged).not.toHaveBeenCalled();
    });

    it('ADR-0274: a click on a point raises its slice and draws it beside the surface and on it; a slice it does not hold is said', () => {
        const slices: SurfaceSlice[] = [];
        const { root, surface } = mount({ definition: vol(), onSliceChanged: s => { slices.push(s); } });
        const [x, y] = dot(root, 0);
        pointer(root, 'pointerdown', x, y);
        pointer(root, 'pointerup', x, y);
        expect(slices).toHaveLength(1);
        const slice = slices[0];
        if (slice === undefined) {
            throw new Error('No slice was raised.');
        }
        expect(slice.axis === 'x' ? slice.value === '10P' : slice.value === '1W').toBe(true);
        expect(root.querySelector('.ex-chart-surface-slice polyline')).not.toBeNull();
        const chart = q(root, '.ex-chart-surface-slice-chart .ex-chart');
        expect(q(chart, '.ex-chart-svg').getAttribute('width')).toBe('420');
        surface.update({ definition: vol(), slice: { axis: 'y', value: '3Y' } });
        expect(root.querySelector('.ex-chart-surface-slice-chart')).toBeNull();
        expect(q(root, '.ex-chart-notes').textContent).toBe('No slice at Tenor 3Y: this surface has no such value.');
        surface.update({ definition: vol(), slice: { axis: 'y', value: '3Y' }, label: japaneseChartWords });
        expect(q(root, '.ex-chart-notes').textContent).toBe('Tenor 3Y の断面はありません。このサーフェスにその値はありません。');
    });

    it('ADR-0275, ADR-0311: View as table tabulates a grid, its hole blank, and lists a mesh\'s nodes in the block that stands', () => {
        const { root, surface } = mount({ definition: vol(), title: 'EURUSD' });
        click(q(root, '.ex-chart-table-toggle'));
        expect(q(root, '.ex-chart-table-toggle').getAttribute('aria-expanded')).toBe('true');
        expect(q(root, '.ex-chart-table caption').textContent).toBe('EURUSD');
        expect([...root.querySelectorAll('.ex-chart-table thead th')].map(th => th.textContent)).toEqual(['Tenor \\ Delta', ...deltas]);
        expect(root.querySelectorAll('.ex-chart-table tbody tr')).toHaveLength(8);
        expect(root.querySelectorAll('.ex-chart-table tbody tr')[6]?.querySelectorAll('td')[3]?.textContent).toBe('');
        // New data rewrites the cells in the block that stands, so a reader keeps the keyboard and the scroll (#549).
        const wrap = q(root, '.ex-chart-table-wrap');
        const first = q(root, '.ex-chart-table tbody tr');
        surface.update({ definition: mesh() });
        expect(q(root, '.ex-chart-table-wrap')).toBe(wrap);
        expect(q(root, '.ex-chart-table tbody tr')).toBe(first);
        expect([...first.children].map(c => [c.tagName, c.getAttribute('scope')])).toEqual([['TD', null], ['TD', null], ['TD', null]]);
        expect(q(root, '.ex-chart-table caption').textContent).toBe('Surface data');
        expect([...root.querySelectorAll('.ex-chart-table thead th')].map(th => th.textContent)).toEqual(['x', 'y', 'u']);
        expect(root.querySelectorAll('.ex-chart-table tbody tr')).toHaveLength(4);
    });

    it('ADR-0370 section 10: Japanese is chosen in one line, and reaches the slice\'s chart', () => {
        const { root } = mount({ definition: vol(), label: japaneseChartWords, slice: { axis: 'y', value: '1Y' } });
        expect([...root.querySelectorAll('.ex-chart-surface > .ex-chart-toolbar button')].map(b => b.textContent))
            .toEqual(['等高線図', '正面', '側面', '真上', '表示をリセット', '表として表示', 'SVG', 'PNG']);
        expect(box(root).getAttribute('aria-roledescription')).toBe('3D サーフェス');
        expect(q(root, '.ex-chart-surface-slice-chart .ex-chart-table-toggle').textContent).toBe('表として表示');
    });

    it('ADR-0282: the drawing is SVG text with its colours resolved and no classes, and a surface saves no CSV', async () => {
        const { surface } = mount({ definition: vol() });
        const text = surface.svgText();
        expect(text).toMatch(/^<svg /);
        expect(text).not.toContain('class=');
        expect(text).toMatch(/^<svg [^>]*><rect width="640" height="420"/);
        expect(text).toContain('viewBox="0 0 640 420"');
        await expect(surface.download('csv')).resolves.toBe(false);
    });

    it('ADR-0257: the Notes of a surface, the method that made it among them, are in its picture, which is taller by them', () => {
        const { root, surface } = mount({ definition: vol(0, ['Linear on Delaunay triangles.']) });
        const text = String(surface.svgText());
        expect([...root.querySelectorAll('.ex-chart-notes li')].map(li => li.textContent)).toEqual(['Linear on Delaunay triangles.']);
        expect(text).toMatch(/>Linear on Delaunay triangles\.<\/text><\/svg>$/);
        const height = Number(/^<svg [^>]*height="([\d.]+)"/.exec(text)?.[1]);
        expect(height).toBeGreaterThan(420);
        expect(text).toContain(`viewBox="0 0 640 ${String(height)}"`);
        expect(text).toContain(`<rect width="640" height="${String(height)}"`);
    });

    it('ADR-0274, ADR-0282: the vertical\'s title stays inside the drawing, whose picture is cut there', () => {
        const { root } = mount({ definition: vol(), width: 300, height: 260 });
        const title = [...root.querySelectorAll('.ex-chart-surface-title')].find(t => t.textContent === 'Volatility');
        // It ends where it is written, so that much of it stands to the left.
        expect(title?.getAttribute('text-anchor')).toBe('end');
        expect(Number(title?.getAttribute('x'))).toBeGreaterThan(60);
    });

    it('ADR-0967, ADR-0282: the vertical\'s values are whole inside the drawing, whose picture is cut at its sides, at a phone\'s width too and however it is turned', () => {
        const { x, y, z } = parts(vol());
        const { root } = mount({ definition: SurfaceDefinition.grid({ x, y, z, zFormatCode: '0.00"%"' }), width: 361, height: 330 });
        for (let turns = 0; turns < 72; turns++) {
            const values = [...root.querySelectorAll('.ex-chart-surface-label[text-anchor="end"]')];
            expect(values.map(t => t.textContent)).toContain('13.00%');
            for (const t of values) {
                // Written to a tenth of a pixel.
                expect(Number(t.getAttribute('x')) - densityText('standard').textWidthPx(t.textContent)).toBeGreaterThan(-0.1);
            }
            box(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
        }
    });

    it('ADR-0274: turned any way, no label lies on another, every title is written whole, and at rest every value of the floor but a crowded one is', () => {
        const width = 560;
        const definition = vol();
        const { root, surface } = mount({ definition, width, height: 400 });
        const labels = (): { readonly text: string; readonly title: boolean; readonly left: number; readonly right: number; readonly y: number }[] =>
            [...root.querySelectorAll('.ex-chart-surface-labels text')].map(t => {
                const wide = densityText('standard').textWidthPx(t.textContent);
                const x = Number(t.getAttribute('x'));
                const anchor = t.getAttribute('text-anchor');
                const left = anchor === 'start' ? x : anchor === 'end' ? x - wide : x - wide / 2;
                return { text: t.textContent, title: t.classList.contains('ex-chart-surface-title'), left, right: left + wide, y: Number(t.getAttribute('y')) };
            });
        for (let yaw = -180; yaw < 180; yaw += 30) {
            for (const pitch of [-40, 0, 10, 28, 60]) {
                surface.update({ definition, width, height: 400, view: { yaw, pitch, zoom: 1, panX: 0, panY: 0 } });
                const all = labels();
                const lain = all.flatMap((a, i) => all.slice(i + 1).filter(b => Math.abs(a.y - b.y) < 9 && a.left < b.right && b.left < a.right).map(b => `${a.text} on ${b.text}`));
                expect(lain, `at ${String(yaw)}, ${String(pitch)}`).toEqual([]);
                const titles = all.filter(l => l.title);
                // Level along an axis it is seen end-on, and says nothing (ADR-0969).
                const endOn = pitch === 0 && yaw % 180 === 0 ? ['Tenor'] : pitch === 0 && (yaw + 90) % 180 === 0 ? ['Delta'] : [];
                expect(titles.map(l => l.text).toSorted(), `at ${String(yaw)}, ${String(pitch)}`).toEqual(['Delta', 'Tenor', 'Volatility'].filter(t => !endOn.includes(t)));
                expect(titles.filter(l => l.left < -0.1 || l.right > width - 79.9), `at ${String(yaw)}, ${String(pitch)}`).toEqual([]);
            }
        }
        surface.update({ definition, width, height: 400, view: { yaw: -35, pitch: 28, zoom: 1, panX: 0, panY: 0 } });
        expect(labels().map(l => l.text)).toEqual(expect.arrayContaining([...deltas, ...tenors.filter(t => t !== '1W')]));
    });

    it('ADR-0948: the viewer turns a surface to its contour map and back, each raised as a view, and the turn it had waits for it', () => {
        const views: SurfaceView[] = [];
        const onViewChanged = (view: SurfaceView): void => { views.push(view); };
        const definition = vol();
        const { root, surface } = mount({ definition, title: 'EURUSD', onViewChanged });
        key(root, 'ArrowRight');
        const turned = q(root, '.ex-chart-surface-svg').innerHTML;
        const toggle = q(root, '.ex-chart-surface-flat');
        expect([toggle.textContent, toggle.getAttribute('aria-pressed')]).toEqual(['Contour map', 'false']);
        click(toggle);
        expect(views.at(-1)).toEqual({ yaw: -30, pitch: 28, zoom: 1, panX: 0, panY: 0, flat: true });
        expect(toggle.getAttribute('aria-pressed')).toBe('true');
        expect(root.querySelector('.ex-chart-surface-face')).toBeNull();
        expect(root.querySelectorAll('.ex-chart-contour-bands path').length).toBeGreaterThan(5);
        const map = box(root);
        expect(map.getAttribute('aria-roledescription')).toBe('Contour map');
        expect(map.getAttribute('aria-label')).toMatch(/^EURUSD, a contour map of Volatility over Delta .* Its lines are at /u);
        // It takes no arrow and no wheel, so the page scrolls over it; Enter still begins to read its points (ADR-0969).
        expect([map.tabIndex, map.classList.contains('ex-chart-surface-box-flat')]).toEqual([0, true]);
        expect(q(root, '.ex-chart-surface-reset').hasAttribute('disabled')).toBe(true);
        // The echo leaves it as it is.
        surface.update({ definition, title: 'EURUSD', onViewChanged, view: elementAt(views, views.length - 1) });
        expect(toggle.getAttribute('aria-pressed')).toBe('true');
        click(toggle);
        expect(views.at(-1)).toEqual({ yaw: -30, pitch: 28, zoom: 1, panX: 0, panY: 0, flat: false });
        expect(q(root, '.ex-chart-surface-svg').innerHTML).toBe(turned);
        expect(map.tabIndex).toBe(0);
    });

    it('ADR-0948, ADR-0272: a definition says how it is first seen, and a view that says so wins', () => {
        const definition = vol(0, [], true);
        const { root, surface } = mount({ definition });
        const pressed = (): string | null => q(root, '.ex-chart-surface-flat').getAttribute('aria-pressed');
        expect(pressed()).toBe('true');
        surface.update({ definition, view: { ...defaultSurfaceView, flat: false } });
        expect(pressed()).toBe('false');
        surface.update({ definition, view: null });
        expect(pressed()).toBe('true');
    });

    it('ADR-0948: a contour map does not turn, zoom or pan, and leaves the keys and the wheel to the page', () => {
        const views: SurfaceView[] = [];
        const { root } = mount({ definition: vol(0, [], true), onViewChanged: v => { views.push(v); } });
        const before = q(root, '.ex-chart-surface-svg').innerHTML;
        pointer(root, 'pointerdown', 100, 100);
        pointer(root, 'pointermove', 160, 130);
        pointer(root, 'pointerup', 160, 130);
        const wheel = new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true });
        const arrow = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
        box(root).dispatchEvent(wheel);
        box(root).dispatchEvent(arrow);
        expect([wheel.defaultPrevented, arrow.defaultPrevented]).toEqual([false, false]);
        expect(views).toEqual([]);
        expect(q(root, '.ex-chart-surface-svg').innerHTML).toBe(before);
        // The press that moved was no click either.
        expect(root.querySelector('.ex-chart-surface-slice-chart')).toBeNull();
    });

    it('ADR-0948, ADR-0274: on a contour map the tooltip names a point, a click slices, and a hole has no mark', () => {
        const slices: SurfaceSlice[] = [];
        const { root } = mount({ definition: vol(0, [], true), onSliceChanged: s => { slices.push(s); } });
        expect(root.querySelectorAll('circle.ex-chart-surface-point')).toHaveLength(39);
        const [x, y] = dot(root, 0);
        pointer(root, 'pointermove', x + 1, y);
        expect([...q(root, '.ex-chart-surface-tooltip').querySelectorAll('.ex-chart-tooltip-line')].map(l => l.textContent)).toEqual(['Delta10P', 'Tenor1W', 'Volatility12.90%']);
        // Beside the point along its row: the click falls on the line of its tenor.
        pointer(root, 'pointerdown', x + 12, y);
        pointer(root, 'pointerup', x + 12, y);
        expect(slices).toEqual([{ axis: 'y', value: '1W' }]);
        expect(root.querySelector('.ex-chart-surface-slice polyline')).not.toBeNull();
        expect(root.querySelector('.ex-chart-surface-slice-chart')).not.toBeNull();
    });

    it('ADR-0948, ADR-0257: a contour map says how it is read between its points, and that they stand too close together to be marked', () => {
        const fine = SurfaceDefinition.grid({
            x: { title: 'x', values: [0, 1] }, y: { title: 'y', values: Array.from({ length: 160 }, (_, i) => i), scale: 'proportional' },
            z: Array.from({ length: 160 }, (_, i) => [i, i + 5]), zTitle: 'z', flat: true,
        });
        const { root, surface } = mount({ definition: fine });
        const notes = (): readonly string[] => [...root.querySelectorAll('.ex-chart-notes li')].map(li => li.textContent);
        const linear = 'Between the points the lines and the colours are linear in each cell.';
        expect(notes()).toEqual([linear, 'The points stand too close together to be marked.']);
        expect(root.querySelector('circle')).toBeNull();
        surface.update({ definition: vol(0, [], true) });
        expect(notes()).toEqual([linear]);
        surface.update({ definition: vol() });
        expect(notes()).toEqual([]);
    });

    it('ADR-0948, ADR-0310: each line has its value along it, the centre\'s is heavier, and the colour bar labels every level', () => {
        const pnl = SurfaceDefinition.grid({
            x: { title: 'Spot', values: [1, 2, 3, 4, 5], scale: 'proportional' }, y: { title: 'Days', values: [0, 10, 20], scale: 'proportional' },
            z: [[-20, -10, 0, 10, 20], [-20, -10, 0, 10, 20], [-20, -10, 0, 10, 20]], zTitle: 'P&L', centre: 0, flat: true,
        });
        const { root } = mount({ definition: pnl });
        const levels = ['-15', '-10', '-5', '0', '5', '10', '15'];
        expect([...root.querySelectorAll('.ex-chart-contour-label')].map(l => l.textContent)).toEqual(levels);
        expect(root.querySelectorAll('.ex-chart-contour')).toHaveLength(7);
        expect(root.querySelectorAll('.ex-chart-contour-centre')).toHaveLength(1);
        expect(new Set([...root.querySelectorAll('.ex-chart-surface-bar .ex-chart-surface-label')].map(l => l.textContent))).toEqual(new Set(['-20', ...levels, '20']));
        expect(q(root, '.ex-chart-surface-bar-band').classList.contains('ex-chart-diverge-0')).toBe(true);
    });

    it('destroy empties the element, leaves the Consumer\'s style, and refuses another update', () => {
        const { root, surface } = mount({ definition: vol() });
        root.style.setProperty('margin', '4px');
        surface.destroy();
        expect(root.childElementCount).toBe(0);
        expect(root.classList.contains('ex-chart')).toBe(false);
        expect(root.style.getPropertyValue('margin')).toBe('4px');
        expect(root.style.getPropertyValue('font-size')).toBe('');
        expect(() => { surface.update({ definition: vol() }); }).toThrow(/destroyed/);
        expect(surface.svgText()).toBeUndefined();
    });
});
