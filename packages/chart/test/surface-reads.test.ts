// @vitest-environment happy-dom
// Layer 2 of a 3D surface's reading (ADR-0969): the fingers that turn, zoom and read it, the guides of the point read, the slices laid over one another, the sides it
// is turned to, the keys that go from point to point, and the toolbar a Chrome draws. What the browser tells — a pointer's offsets on the box — is told by hand.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChartChrome, ChartToolbarSlotContext } from '../src/dom/chart-chrome';
import { createSurface, type SurfaceHandle } from '../src/dom/create-surface';
import type { SurfaceOptions } from '../src/dom/surface-element';
import { elementAt } from '../src/must';
import { SurfaceDefinition, type SurfaceGridOptions, type SurfaceSlice, type SurfaceView } from '../src/surface';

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

const deltas = ['10P', '25P', 'ATM', '25C'];
const tenors = ['1M', '3M', '1Y'];

// A volatility surface with a hole at 25P 3M, its lowest value at ATM 1M and its highest at 10P 1Y.
const vol = (more: Partial<SurfaceGridOptions> = {}): SurfaceDefinition => SurfaceDefinition.grid({
    x: { title: 'Delta', values: deltas }, y: { title: 'Tenor', values: tenors },
    z: [[10.5, 9.8, 9.2, 9.9], [10.9, null, 9.6, 10.2], [11.4, 10.7, 10.3, 10.8]], zTitle: 'Volatility', zFormat: v => `${Number(v).toFixed(1)}%`, ...more,
});

const box = (root: ParentNode): Element => q(root, '.ex-chart-surface-box');

// Where the dot of a point was drawn on the box: the points are counted along x, then y.
function dot(root: ParentNode, index: number): readonly [number, number] {
    const circle = q(root, `circle.ex-chart-surface-point[data-ex-node="${String(index)}"]`);
    return [Number(circle.getAttribute('cx')), Number(circle.getAttribute('cy'))];
}

function pointer(root: ParentNode, type: string, [x, y]: readonly [number, number], init: PointerEventInit = {}): void {
    const told: PointerEventInit & { readonly offsetX: number; readonly offsetY: number } = { bubbles: true, pointerId: 1, button: 0, offsetX: x, offsetY: y, ...init };
    box(root).dispatchEvent(new PointerEvent(type, told));
}

const press = (root: ParentNode, at: readonly [number, number], init: PointerEventInit = {}): void => {
    pointer(root, 'pointerdown', at, init);
    pointer(root, 'pointerup', at, init);
};

const finger = (id: number): PointerEventInit => ({ pointerId: id, pointerType: 'touch' });

function key(root: ParentNode, name: string, init: KeyboardEventInit = {}): boolean {
    return !box(root).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

const click = (element: Element): void => { element.dispatchEvent(new MouseEvent('click', { bubbles: true })); };

const said = (root: ParentNode): readonly (string | null)[] => [...root.querySelectorAll('.ex-chart-surface-tooltip .ex-chart-tooltip-line')].map(l => l.textContent);

const sliceNames = (root: ParentNode): readonly (string | null)[] => [...root.querySelectorAll('.ex-chart-surface-slice-chart .ex-chart-legend-entry')].map(e => e.textContent);

const at = (...values: readonly string[]): readonly SurfaceSlice[] => values.map(value => ({ axis: 'y', value }));

const still: SurfaceView = { yaw: -35, pitch: 28, zoom: 1, panX: 0, panY: 0 };

describe('a surface under the fingers', () => {
    it('ADR-0969: one that goes sideways turns it; one the browser takes to scroll the page leaves it as it was, unreported', () => {
        const views: SurfaceView[] = [];
        const { root } = mount({ definition: vol(), height: 360, onViewChanged: v => { views.push(v); } });
        const before = q(root, '.ex-chart-surface-svg').innerHTML;
        pointer(root, 'pointerdown', [200, 200], finger(1));
        pointer(root, 'pointermove', [204, 214], finger(1));
        pointer(root, 'pointercancel', [204, 214], finger(1));
        expect(q(root, '.ex-chart-surface-svg').innerHTML).toBe(before);
        expect(views).toEqual([]);
        pointer(root, 'pointerdown', [200, 200], finger(1));
        pointer(root, 'pointermove', [230, 200], finger(1));
        pointer(root, 'pointerup', [230, 200], finger(1));
        expect(views).toEqual([{ ...still, yaw: -5 }]);
    });

    it('ADR-0969: two zoom it by how far apart they go and move it with their middle, raised once, when one of them leaves; a third does nothing', () => {
        const views: SurfaceView[] = [];
        const { root } = mount({ definition: vol(), width: 640, height: 400, onViewChanged: v => { views.push(v); } });
        pointer(root, 'pointerdown', [220, 200], finger(1));
        pointer(root, 'pointerdown', [320, 200], finger(2));
        pointer(root, 'pointerdown', [400, 300], finger(3));
        pointer(root, 'pointermove', [252, 200], finger(1));
        pointer(root, 'pointermove', [352, 200], finger(2));
        expect(views).toEqual([]);
        // The same distance apart, and 32 pixels to the right: only moved.
        pointer(root, 'pointerup', [352, 200], finger(2));
        expect(views).toEqual([{ ...still, panX: 0.05 }]);
        // The one that is left turns nothing until it is put down again.
        pointer(root, 'pointermove', [300, 200], finger(1));
        pointer(root, 'pointerup', [300, 200], finger(1));
        pointer(root, 'pointerup', [400, 300], finger(3));
        expect(views).toHaveLength(1);
        pointer(root, 'pointerdown', [270, 200], finger(1));
        pointer(root, 'pointerdown', [370, 200], finger(2));
        pointer(root, 'pointermove', [470, 200], finger(2));
        pointer(root, 'pointerup', [470, 200], finger(2));
        expect(views.at(-1)?.zoom).toBe(2);
    });

    it('ADR-0969: what two fingers do is kept from the page, which one of them may scroll', () => {
        const { root } = mount({ definition: vol() });
        const moved = (): boolean => {
            const event = new Event('touchmove', { bubbles: true, cancelable: true });
            box(root).dispatchEvent(event);
            return event.defaultPrevented;
        };
        pointer(root, 'pointerdown', [220, 200], finger(1));
        expect(moved()).toBe(false);
        pointer(root, 'pointerdown', [320, 200], finger(2));
        expect(moved()).toBe(true);
        pointer(root, 'pointerup', [320, 200], finger(2));
        expect(moved()).toBe(false);
    });

    it('ADR-0969: a tap reads the point it is put on, which stays read, and slices there', () => {
        const slices = vi.fn<(slices: readonly SurfaceSlice[]) => void>();
        const { root } = mount({ definition: vol(), onSlicesChanged: slices });
        press(root, dot(root, 2), finger(1));
        box(root).dispatchEvent(new PointerEvent('pointerleave', finger(1)));
        expect(said(root)).toEqual(['DeltaATM', 'Tenor1M', 'Volatility9.2%']);
        expect(slices).toHaveBeenCalledTimes(1);
        // A finger that passes over it reads nothing else.
        pointer(root, 'pointermove', dot(root, 11), finger(1));
        expect(said(root)[0]).toBe('DeltaATM');
    });
});

describe('the guides of the point read', () => {
    it('ADR-0969: they go from it to the floor and the walls and along its two lines, and leave with the tooltip', () => {
        const { root } = mount({ definition: vol() });
        const guides = q(root, '.ex-chart-surface-guides');
        expect([guides.innerHTML, guides.getAttribute('aria-hidden')]).toEqual(['', 'true']);
        pointer(root, 'pointermove', dot(root, 2));
        expect(guides.querySelectorAll('.ex-chart-surface-guide').length).toBe(3);
        expect(guides.querySelectorAll('.ex-chart-surface-through').length).toBeGreaterThan(0);
        pointer(root, 'pointerleave', [0, 0]);
        expect(guides.innerHTML).toBe('');
    });

    it('ADR-0969, ADR-0948: on a contour map they go to its two axes', () => {
        const { root } = mount({ definition: vol({ flat: true }) });
        pointer(root, 'pointermove', dot(root, 6));
        expect(q(root, '.ex-chart-surface-guides').querySelectorAll('.ex-chart-surface-guide').length).toBe(2);
    });
});

describe('several slices of a surface', () => {
    it('ADR-0969: a click draws one alone; with Ctrl or Cmd held it is laid over those drawn, on their axis, or taken away; each is raised with all then drawn', () => {
        const raised: (readonly SurfaceSlice[])[] = [];
        const { root } = mount({ definition: vol(), slices: at('1M'), onSlicesChanged: s => { raised.push(s); } });
        press(root, dot(root, 6), { ctrlKey: true });
        expect(raised).toEqual([at('1M', '3M')]);
        expect(sliceNames(root)).toEqual(['Volatility at 1M', 'Volatility at 3M']);
        press(root, dot(root, 11), { metaKey: true });
        expect(raised.at(-1)).toEqual(at('1M', '3M', '1Y'));
        press(root, dot(root, 0), { ctrlKey: true });
        expect(raised.at(-1)).toEqual(at('3M', '1Y'));
        expect(root.querySelectorAll('.ex-chart-surface-slice')).toHaveLength(2);
        press(root, dot(root, 11));
        expect(raised.at(-1)).toHaveLength(1);
    });

    it('ADR-0969, ADR-0936: a slice has the colour of its line, which it keeps when another is taken away', () => {
        const { root } = mount({ definition: vol(), slices: at('1M', '3M', '1Y') });
        const colours = (): readonly string[] => [...root.querySelectorAll('.ex-chart-surface-slice')].map(s => [...s.classList].filter(c => /colour/u.test(c)).join());
        const before = colours();
        expect(new Set(before).size).toBe(3);
        press(root, dot(root, 0), { ctrlKey: true });
        expect(colours()).toEqual(before.slice(1));
    });

    it('ADR-0969: Compare slices lays the next one over with no key held, for a finger, and stands once there is a slice', () => {
        const { root } = mount({ definition: vol() });
        expect(root.querySelector('.ex-chart-surface-compare-slices')).toBeNull();
        press(root, dot(root, 0), finger(1));
        const mode = q(root, '.ex-chart-surface-compare-slices');
        expect([mode.textContent, mode.getAttribute('aria-pressed')]).toEqual(['Compare slices', 'false']);
        click(mode);
        expect(mode.getAttribute('aria-pressed')).toBe('true');
        press(root, dot(root, 11), finger(1));
        expect(sliceNames(root)).toHaveLength(2);
    });

    it('ADR-0969: a page that takes one slice is offered no others, and one that is given both is refused', () => {
        const onSliceChanged = vi.fn<(slice: SurfaceSlice) => void>();
        const { root } = mount({ definition: vol(), slice: elementAt(at('1M'), 0), onSliceChanged });
        press(root, dot(root, 11), { ctrlKey: true });
        expect(onSliceChanged).toHaveBeenCalledTimes(1);
        expect(root.querySelectorAll('.ex-chart-surface-slice')).toHaveLength(1);
        expect(root.querySelector('.ex-chart-surface-compare-slices')).toBeNull();
        expect(() => { mount({ definition: vol(), onSliceChanged, slices: at('1M') }); }).toThrow('never both (ADR-0969)');
    });

    it('ADR-0969, ADR-0272: the definition says those first drawn; the page\'s replace them, and none is none', () => {
        const definition = vol({ slices: at('1M', '1Y') });
        const { root, surface } = mount({ definition });
        expect(sliceNames(root)).toEqual(['Volatility at 1M', 'Volatility at 1Y']);
        surface.update({ definition, slices: at('3M', '1Y') });
        expect(sliceNames(root)).toEqual(['Volatility at 3M', 'Volatility at 1Y']);
        surface.update({ definition, slices: [] });
        expect(root.querySelector('.ex-chart-surface-slice-chart')).toBeNull();
        surface.update({ definition });
        expect(sliceNames(root)).toEqual(['Volatility at 1M', 'Volatility at 1Y']);
    });

    it('ADR-0969, ADR-0272: of several, one the surface does not hold is said, and the others are drawn', () => {
        const { root } = mount({ definition: vol(), slices: at('1M', '2Y', '1Y') });
        expect(sliceNames(root)).toEqual(['Volatility at 1M', 'Volatility at 1Y']);
        expect(q(root, '.ex-chart-notes').textContent).toBe('No slice at Tenor 2Y: this surface has no such value.');
    });
});

describe('the sides of a surface', () => {
    it('ADR-0969: each button turns it there, keeping how near it is and where, and Reset view returns it to where it is first seen from', () => {
        const views: SurfaceView[] = [];
        const { root } = mount({ definition: vol(), view: { ...still, zoom: 2, panX: 0.1 }, onViewChanged: v => { views.push(v); } });
        for (const side of ['front', 'side', 'above']) {
            click(q(root, `.ex-chart-surface-${side}`));
        }
        expect(views.map(({ yaw, pitch, zoom, panX }) => [yaw, pitch, zoom, panX])).toEqual([[0, 0, 2, 0.1], [-90, 0, 2, 0.1], [0, 90, 2, 0.1]]);
        click(q(root, '.ex-chart-surface-reset'));
        expect(views.at(-1)).toEqual(still);
        expect(q(root, '.ex-chart-surface-views').getAttribute('aria-label')).toBe('View');
    });

    it('ADR-0969: a definition says where it is first seen from, which another definition changes only on a surface nobody has turned', () => {
        const { root, surface } = mount({ definition: vol({ seenFrom: 'front' }) });
        const drawn = (): string => q(root, '.ex-chart-surface-svg').innerHTML;
        const front = drawn();
        expect(q(root, '.ex-chart-surface-reset').hasAttribute('disabled')).toBe(true);
        surface.update({ definition: vol({ seenFrom: 'above' }) });
        expect(drawn()).not.toBe(front);
        key(root, 'ArrowRight');
        const turned = drawn();
        surface.update({ definition: vol({ seenFrom: 'front' }) });
        expect(drawn()).toBe(turned);
    });

    it('ADR-0969: a contour map has no side to be turned to', () => {
        const { root } = mount({ definition: vol({ flat: true }) });
        expect(['front', 'side', 'above'].map(side => q(root, `.ex-chart-surface-${side}`).hasAttribute('disabled'))).toEqual([true, true, true]);
    });
});

describe('a surface read with the keys', () => {
    it('ADR-0969: Enter begins at the first point; the arrows go along its lines, past a hole, Home and End to the ends, Page Up and Page Down to the highest and the lowest; Escape ends it', () => {
        const views = vi.fn<(view: SurfaceView) => void>();
        const { root } = mount({ definition: vol(), onViewChanged: views });
        const aloud = (): string => q(root, '.ex-chart-surface-said').textContent;
        const read = (name: string): string => {
            expect(key(root, name), name).toBe(true);
            return said(root).slice(0, 2).map(l => String(l).replace(/^(?:Delta|Tenor)/u, '')).join(' ');
        };
        expect(aloud()).toBe('');
        expect(read('Enter')).toBe('10P 1M');
        expect(aloud()).toContain('10P');
        expect(read('ArrowUp')).toBe('10P 3M');
        expect(read('ArrowRight')).toBe('ATM 3M');
        expect(read('End')).toBe('25C 3M');
        expect(read('Home')).toBe('10P 3M');
        expect(read('ArrowLeft')).toBe('10P 3M');
        expect(read('PageDown')).toBe('ATM 1M');
        expect(read('PageUp')).toBe('10P 1Y');
        expect(aloud()).toContain('11.4%');
        expect(views).not.toHaveBeenCalled();
        expect(read('Escape')).toBe('');
        expect(aloud()).toBe('');
        // The arrows turn it again, and Enter returns to the point last read.
        key(root, 'ArrowRight');
        expect(views).toHaveBeenCalledTimes(1);
        expect(read('Enter')).toBe('10P 1Y');
        // Turned with the buttons of the keyboard, the point is still the one read.
        expect(read('+')).toBe('10P 1Y');
    });

    it('ADR-0969: Enter on the point read slices along x there, pressed again along y, and with Ctrl held lays it over', () => {
        const raised: (readonly SurfaceSlice[])[] = [];
        const { root } = mount({ definition: vol(), onSlicesChanged: s => { raised.push(s); } });
        key(root, 'Enter');
        key(root, 'Enter');
        key(root, 'Enter', { repeat: true });
        expect(raised).toEqual([at('1M')]);
        key(root, ' ');
        expect(raised.at(-1)).toEqual([{ axis: 'x', value: '10P' }]);
        key(root, 'ArrowRight');
        key(root, 'Enter', { ctrlKey: true });
        expect(raised.at(-1)).toEqual([{ axis: 'x', value: '10P' }, { axis: 'x', value: '25P' }]);
    });

    it('ADR-0969, ADR-0948: a contour map is read so too, and leaves the arrows to the page until it is', () => {
        const { root } = mount({ definition: vol({ flat: true }) });
        expect(key(root, 'ArrowRight')).toBe(false);
        expect(key(root, 'Enter')).toBe(true);
        expect(key(root, 'ArrowRight')).toBe(true);
        expect(said(root)[0]).toBe('Delta25P');
    });

    it('ADR-0969, ADR-0311: on a mesh the arrows go through its nodes by their x, or by their y', () => {
        const { root } = mount({ definition: SurfaceDefinition.fromTriangles({
            nodes: [{ x: 1, y: 0, z: 1 }, { x: 0, y: 0.5, z: 3 }, { x: 2, y: 1, z: 2 }], triangles: [{ a: 0, b: 1, c: 2 }], xTitle: 'x', yTitle: 'y', zTitle: 'u',
        }) });
        const read = (name: string): string | null | undefined => {
            key(root, name);
            return said(root)[0];
        };
        expect([read('Enter'), read('ArrowRight'), read('Home'), read('ArrowUp'), read('ArrowUp')]).toEqual(['x1', 'x2', 'x0', 'x2', 'x2']);
    });

    it('ADR-0969: the keyboard leaving it ends the reading, and its summary says its lowest and its highest point', () => {
        const { root } = mount({ definition: vol(), description: 'Closing marks.' });
        expect(box(root).getAttribute('aria-label')).toMatch(/ Lowest 9\.2% at Delta ATM, Tenor 1M; highest 11\.4% at Delta 10P, Tenor 1Y\. Closing marks\.$/u);
        key(root, 'Enter');
        box(root).dispatchEvent(new FocusEvent('blur'));
        expect(said(root)).toEqual([]);
    });
});

const run = (context: ChartToolbarSlotContext, id: string): void => { context.commands.find(c => c.id === id)?.invoke(); };

describe('a surface\'s Chrome', () => {
    it('ADR-0969, ADR-0390: it draws the toolbar, mounted again only when a command changed, and the toolbar of the slices\' chart', () => {
        const contexts: ChartToolbarSlotContext[] = [];
        const chrome: ChartChrome = { toolbar: (slot, context) => { contexts.push(context); slot.textContent = context.name; return () => { slot.textContent = ''; }; } };
        const views: SurfaceView[] = [];
        const options: SurfaceOptions = { definition: vol(), title: 'EURUSD', chrome, onViewChanged: v => { views.push(v); } };
        const { root, surface } = mount(options);
        expect(root.querySelector('.ex-chart-toolbar')).toBeNull();
        expect(contexts).toHaveLength(1);
        const first = elementAt(contexts, 0);
        expect(first.commands.map(c => c.id)).toEqual(['exchart.surface.contour-map', 'exchart.surface.view.front', 'exchart.surface.view.side', 'exchart.surface.view.above',
            'exchart.surface.reset-view', 'exchart.table', 'exchart.download.svg', 'exchart.download.png']);
        run(first, 'exchart.surface.view.front');
        expect(views.at(-1)).toMatchObject({ yaw: 0, pitch: 0 });
        // Reset view became available, so it was mounted again; a turn changes no command.
        expect(contexts).toHaveLength(2);
        key(root, 'ArrowRight');
        expect(contexts).toHaveLength(2);
        // One taken before that is spent: it runs nothing.
        run(first, 'exchart.surface.view.above');
        expect(views).toHaveLength(2);
        surface.update({ ...options, slices: at('1M') });
        expect(q(root, '.ex-chart-surface-slice-chart .ex-chart-toolbar-slot').textContent).toBe('Volatility at 1M');
        surface.update({ definition: options.definition, title: 'EURUSD' });
        expect(root.querySelector('.ex-chart-toolbar-slot')).toBeNull();
        expect(root.querySelectorAll('.ex-chart-toolbar')).toHaveLength(1);
    });
});
