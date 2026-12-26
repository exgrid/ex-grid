// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): the Group Panel (ADR-0862). The band only asks: the Consumer holds the columns grouped by.
import { describe, expect, it } from 'vitest';
import { groupedWith } from '../src/dom/group-panel';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { defined } from '../src/must';
import { mount, painted, q, trades, type Trade } from './grid-harness';

// Book, Desk and Notional 110, 100 and 140 wide; the last is a measure.
const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 110 },
    { name: 'Desk', type: 'text', value: trade => trade.book, width: 100, header: 'Trading desk' },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 140, groupable: false },
];
const base = { columns, rows: trades(100), rowHeight: 24, headerHeight: 28, viewportHeight: 320, viewportWidth: 720 } as const;

function mouse(target: Element, type: string, x: number, buttons = 1): void {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons, clientX: x, clientY: 10 });
    Object.defineProperty(event, 'offsetX', { value: x });
    Object.defineProperty(event, 'offsetY', { value: 10 });
    target.dispatchEvent(event);
}

/** A grid grouped by `groupedBy` whose Consumer answers each ask, as the page would. */
async function grouped(groupedBy: readonly string[], options: Partial<GridOptions<Trade>> = {}): Promise<{ readonly root: HTMLElement; readonly asked: (readonly string[])[] }> {
    const asked: (readonly string[])[] = [];
    const declared = (by: readonly string[]): GridOptions<Trade> => ({ ...base, showGroupPanel: true, ...options, groupedBy: by, onGroupedByChanged });
    const onGroupedByChanged = (by: readonly string[]): void => {
        asked.push(by);
        view.update(declared(by));
    };
    const { root, view } = mount<Trade>(declared(groupedBy));
    await painted();
    return { root, asked };
}

const chips = (root: HTMLElement): (string | null)[] => [...root.querySelectorAll('.ex-group-chip-label')].map(chip => chip.textContent);
const chip = (root: HTMLElement, at: number): Element => defined(root.querySelectorAll('.ex-group-chip')[at], `chip ${at}`);

/** A drag of the header at `x`, let go over `target`. */
function dragHeader(root: HTMLElement, x: number, target: Element): void {
    mouse(q(root, '.ex-header'), 'mousedown', x);
    mouse(target, 'mousemove', x + 1);
    mouse(target, 'mouseup', x + 1, 0);
}

function openColumnMenu(root: HTMLElement, column: number): void {
    const button = defined(root.querySelectorAll('.ex-header-cell > .ex-menu-button')[column], `column ${column}'s ▾`);
    root.focus();
    for (const type of ['mousedown', 'mouseup', 'click']) button.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
}
const item = (root: HTMLElement, words: string): HTMLButtonElement | undefined =>
    [...root.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(each => each.textContent.includes(words));

const heard = (): void => undefined;

describe('where a column lands', () => {
    it.each<[readonly string[], string, Parameters<typeof groupedWith>[2], readonly string[] | undefined]>([
        [[], 'A', 'last', ['A']],
        [['A', 'B'], 'C', 'last', ['A', 'B', 'C']],
        [['A', 'B'], 'C', { instead: 'A' }, ['C', 'A', 'B']],
        [['A', 'B', 'C'], 'A', { instead: 'C' }, ['B', 'C', 'A']],
        [['A', 'B', 'C'], 'C', { instead: 'A' }, ['C', 'A', 'B']],
        [['A', 'B', 'C'], 'A', 'last', ['B', 'C', 'A']],
        [['A', 'B'], 'B', 'last', undefined],
        [['A', 'B'], 'A', { instead: 'A' }, undefined],
        [['A', 'B'], 'C', { instead: 'gone' }, undefined],
    ])('ADR-0862: %j with %s at %j is %j', (by, name, place, next) => {
        expect(groupedWith(by, name, place)).toEqual(next);
    });
});

describe('the Group Panel', () => {
    it('VZ-44 / ADR-0862: the band stands above the header, off the Viewport\'s height, with a chip per column in its header\'s words', async () => {
        const { root } = await grouped(['Desk', 'Gone']);
        expect([chips(root), q(root, '.ex-group-panel').getAttribute('style')]).toEqual([['Trading desk', 'Gone'], 'top: 0px; height: 28px; width: 720px;']);
        expect(q(root, '.ex-group-panel').previousElementSibling).toBe(q(root, '.ex-scroller'));
        expect((await grouped([])).root.querySelector('.ex-group-panel')?.textContent).toBe('Drag a column header here to group by it');
        expect((await grouped([], { showGroupPanel: false })).root.querySelector('.ex-group-panel')).toBeNull();
        const { root: both } = await grouped([], { showFormulaBar: true });
        expect(q(both, '.ex-group-panel').style.top).toBe(q(both, '.ex-formula-bar').style.height);
    });

    it('VZ-44 / ADR-0862: a header let go on it is grouped by last, or in the place of the chip it is over, and does not sort', async () => {
        const { root, asked } = await grouped([]);
        mouse(q(root, '.ex-header'), 'mousedown', 50);
        mouse(q(root, '.ex-group-panel'), 'mousemove', 51);
        expect(q(root, '.ex-group-panel').classList.contains('ex-group-panel-drop')).toBe(true);
        mouse(q(root, '.ex-group-panel'), 'mouseup', 51, 0);
        await painted();
        expect(q(root, '.ex-group-panel').classList.contains('ex-group-panel-drop')).toBe(false);
        dragHeader(root, 150, chip(root, 0));
        await painted();
        expect([asked, chips(root)]).toEqual([[['Book'], ['Desk', 'Book']], ['Trading desk', 'Book']]);
        expect(root.querySelector('[aria-sort="ascending"]')).toBeNull();
    });

    it('VZ-44 / ADR-0862: a column that is not groupable is not taken, and one dropped where it stands asks nothing', async () => {
        const { root, asked } = await grouped(['Book']);
        mouse(q(root, '.ex-header'), 'mousedown', 280);
        mouse(q(root, '.ex-group-panel'), 'mousemove', 281);
        expect(q(root, '.ex-group-panel').classList.contains('ex-group-panel-drop')).toBe(false);
        mouse(q(root, '.ex-group-panel'), 'mouseup', 281, 0);
        dragHeader(root, 50, chip(root, 0));
        expect(asked).toEqual([]);
    });

    it('ADR-0862: with no reorder heard a header dragged along the header shows no place and asks nothing', async () => {
        const { root, asked } = await grouped([]);
        mouse(q(root, '.ex-header'), 'mousedown', 50);
        mouse(q(root, '.ex-viewport'), 'mousemove', 300);
        expect(root.querySelector('.ex-drop-indicator')).toBeNull();
        mouse(q(root, '.ex-viewport'), 'mouseup', 300, 0);
        expect(asked).toEqual([]);
    });

    it('VZ-44 / ADR-0862: with a reorder heard, one drag either moves the column or groups by it, by where it is let go', async () => {
        const orders: (readonly string[])[] = [];
        const { root, asked } = await grouped([], { onColumnOrderChanged: order => { orders.push(order); } });
        mouse(q(root, '.ex-header'), 'mousedown', 50);
        mouse(q(root, '.ex-viewport'), 'mousemove', 300);
        expect(root.querySelector('.ex-drop-indicator')).not.toBeNull();
        mouse(q(root, '.ex-group-panel'), 'mousemove', 300);
        expect(root.querySelector('.ex-drop-indicator')).toBeNull();
        mouse(q(root, '.ex-group-panel'), 'mouseup', 300, 0);
        expect([orders, asked]).toEqual([[], [['Book']]]);
    });

    it('VZ-45 / ADR-0862: a chip dragged over another takes its place, let go outside it stays, and its button takes it out', async () => {
        const { root, asked } = await grouped(['Book', 'Desk']);
        const drag = (target: Element): void => {
            mouse(chip(root, 0), 'mousedown', 20);
            mouse(target, 'mousemove', 80);
            mouse(target, 'mouseup', 80, 0);
        };
        drag(q(root, '.ex-viewport'));
        expect(asked).toEqual([]);
        drag(chip(root, 1));
        await painted();
        expect(chips(root)).toEqual(['Trading desk', 'Book']);
        const remove = q(root, '.ex-group-chip-remove');
        expect([remove.getAttribute('aria-label'), remove.getAttribute('tabindex')]).toEqual(['Stop grouping by Trading desk', '-1']);
        remove.click();
        await painted();
        expect([asked, chips(root)]).toEqual([[['Desk', 'Book'], ['Book']], ['Book']]);
    });

    it.each([true, false])('VZ-46 / ADR-0862: the column menu groups by a column and stops, with the panel or without it, and not by one that is not groupable (shown: %s)', async showGroupPanel => {
        const { root, asked } = await grouped(['Desk'], { showGroupPanel });
        openColumnMenu(root, 0);
        defined(item(root, 'Group by this column'), 'the command').click();
        await painted();
        openColumnMenu(root, 1);
        expect(item(root, 'Group by this column')).toBeUndefined();
        defined(item(root, 'Stop grouping by this column'), 'the command').click();
        await painted();
        openColumnMenu(root, 2);
        expect(item(root, 'Group by this column')?.getAttribute('aria-disabled') ?? item(root, 'Group by this column')?.disabled).toBeTruthy();
        expect(asked).toEqual([['Desk', 'Book'], ['Book']]);
    });

    it('ADR-0862: a declaration nobody hears, a name given twice, and a header claimed twice are refused', () => {
        expect(() => mount<Trade>({ ...base, showGroupPanel: true })).toThrow(/given together/);
        expect(() => mount<Trade>({ ...base, groupedBy: ['Book'] })).toThrow(/given together/);
        expect(() => mount<Trade>({ ...base, groupedBy: ['Book', 'Book'], onGroupedByChanged: heard })).toThrow(/each once/);
        expect(() => mount<Trade>({ ...base, groupedBy: [], onGroupedByChanged: heard, showGroupPanel: true, headerClickSelects: true })).toThrow(/ADR-0862/);
    });
});
