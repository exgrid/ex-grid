// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Header Button (ADR-0911). The grid draws the Consumer's button on a column's header or a
// Header Group, and notifies its press with where that header stands; what opens is the Consumer's.
import { afterEach, describe, expect, it } from 'vitest';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import type { GridHeaderButton, GridHeaderButtonPress, GridHeaderPlace } from '../src/dom/header-button';
import { cell } from '../src/selection/cell';
import { mount, painted, unmountAll } from './grid-harness';

afterEach(unmountAll);

interface Line { readonly desk: string; readonly amount: number; readonly units: number }

const columns: readonly GridColumn<Line>[] = [
    { name: 'Desk', type: 'text', value: line => line.desk, width: 160 },
    { name: 'Amount', type: 'number', value: line => line.amount, width: 100 },
    { name: 'Units', type: 'number', value: line => line.units, width: 90 },
];
const rows: readonly Line[] = [{ desk: 'Credit', amount: 5, units: 1 }, { desk: 'Rates', amount: 7, units: 2 }];

const onDesk = (look: Partial<GridHeaderButton> = {}) => ({ column, group }: GridHeaderPlace): GridHeaderButton | undefined => {
    if (column === 'Desk') return { label: 'Desk menu', ...look };
    return group === 'figures' ? { label: 'Figures menu' } : undefined;
};

function gridOf(extra: Partial<GridOptions<Line>> = {}) {
    const heard: GridHeaderButtonPress[] = [];
    const options: GridOptions<Line> = {
        rowHeight: 24, headerHeight: 28, viewportHeight: 320, viewportWidth: 720, rows, columns, hideColumnMenu: true, headerClickSelects: true,
        headerButton: onDesk(), onHeaderButtonPress: press => { heard.push(press); }, ...extra,
    };
    return { ...mount(options), options, heard };
}

const bad = (answer: unknown) => (): void => { gridOf({ headerButton: () => answer as GridHeaderButton }); };
const button = (root: HTMLElement, label: string): HTMLElement => {
    const found = root.querySelector<HTMLElement>(`.ex-header-button[aria-label="${label}"]`);
    if (found === null) throw new Error(`no Header Button '${label}'`);
    return found;
};
const click = (target: Element): void => {
    for (const type of ['mousedown', 'mouseup', 'click']) target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
};
const altDown = (root: HTMLElement): void => {
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
};
const figures = [{ id: 'figures', label: 'Figures', columns: ['Amount', 'Units'] }];

describe('a Header Button', () => {
    it('ADR-0911: stands on the header the Consumer names, out of the tab order, and a press tells where that header is, selecting nothing', async () => {
        const { root, view, heard } = gridOf();
        await painted();
        expect(root.querySelectorAll('.ex-header-button')).toHaveLength(1);
        const desk = button(root, 'Desk menu');
        expect([desk.tabIndex, desk.getAttribute('aria-expanded')]).toEqual([-1, 'false']);
        expect(desk.closest('.ex-header-cell')?.getAttribute('aria-label')).toBe('Desk');
        click(desk);
        expect(heard).toEqual([{ place: { column: 'Desk' }, box: { leftPx: 0, rightPx: 160, topPx: 0, bottomPx: 28 } }]);
        expect(view.readView().selection.isEmpty).toBe(true);
    });

    it('ADR-0853: tells the header\'s own box over a Filter Row, which stands under it', async () => {
        const { root, heard } = gridOf({ showFilterRow: true });
        await painted();
        click(button(root, 'Desk menu'));
        expect(heard).toEqual([{ place: { column: 'Desk' }, box: { leftPx: 0, rightPx: 160, topPx: 0, bottomPx: 28 } }]);
    });

    it('ADR-0911: stands on a Header Group by its id, whose name stays its label, and its box is the rectangle\'s', async () => {
        const { root, heard } = gridOf({ headerGroups: figures });
        await painted();
        const group = root.querySelector('.ex-header-group');
        expect(group?.getAttribute('aria-label')).toBe('Figures');
        click(button(root, 'Figures menu'));
        click(button(root, 'Desk menu'));
        expect(heard).toEqual([
            { place: { group: 'figures' }, box: { leftPx: 160, rightPx: 350, topPx: 0, bottomPx: 28 } },
            // No group stands over Desk, whose header takes the whole band.
            { place: { column: 'Desk' }, box: { leftPx: 0, rightPx: 160, topPx: 0, bottomPx: 56 } },
        ]);
    });

    it('ADR-0911: Alt+Down on a cell of its column presses it, and on another column does what it did', async () => {
        const { root, view, heard } = gridOf();
        await painted();
        view.placeSelection({ topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }, cell(0, 0), view.readView().rowSequenceVersion);
        altDown(root);
        expect(heard.map(press => press.place)).toEqual([{ column: 'Desk' }]);
        view.placeSelection({ topRow: 0, leftColumn: 1, rowCount: 1, columnCount: 1 }, cell(0, 1), view.readView().rowSequenceVersion);
        altDown(root);
        expect(heard).toHaveLength(1);
    });

    it('ADR-0911: takes the column menu\'s place, and a new function draws what it says now', async () => {
        const { root, view, options } = gridOf({ hideColumnMenu: false, headerGroups: figures });
        await painted();
        expect([...root.querySelectorAll('.ex-header-cell')].map(header => [header.querySelector('.ex-menu-button') !== null, header.querySelector('.ex-header-button') !== null]))
            .toEqual([[false, true], [true, false], [true, false]]);
        view.update({ ...options, headerButton: onDesk({ filtered: true, sorted: 'descending', expanded: true }) });
        await painted();
        const desk = button(root, 'Desk menu');
        expect([desk.hasAttribute('data-ex-filtered'), desk.getAttribute('data-ex-sorted'), desk.getAttribute('aria-expanded')]).toEqual([true, 'descending', 'true']);
        const { headerButton: gone, ...without } = options;
        expect(gone).toBeDefined();
        view.update(without);
        await painted();
        expect(root.querySelectorAll('.ex-header-button')).toHaveLength(0);
    });

    it('ADR-0911: its room is charged to an Auto width', async () => {
        const auto: readonly GridColumn<Line>[] = [{ name: 'Desk', header: 'A desk of some length', type: 'text', value: line => line.desk, width: { auto: true } }];
        const width = async (options: Partial<GridOptions<Line>>): Promise<number> => {
            const { root } = gridOf({ columns: auto, ...options });
            await painted();
            return Number.parseFloat(/width: ([\d.]+)px/.exec(root.querySelector('.ex-header-cell')?.getAttribute('style') ?? '')?.[1] ?? ''); // oxlint-disable-line ex-grid/no-stand-in-default -- a style that says no width reads NaN, which equals nothing
        };
        const bare = await width({ headerButton: () => undefined });
        unmountAll();
        expect(await width({})).toBe(bare + 22);
    });

    it('ADR-0911: what a script answers is checked, by name', () => {
        expect(bad({ label: ' ' })).toThrow('its label is not empty');
        expect(bad({ label: 'Desk', sorted: 'up' })).toThrow("'ascending' or 'descending'");
        expect(bad(null)).toThrow('not null');
        expect(() => { gridOf({ headerButton: 'Desk' as never }); }).toThrow('headerButton is a function');
    });
});
