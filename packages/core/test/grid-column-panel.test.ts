// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): the Column Panel (ADR-0856), in the DOM. The columns are the Consumer's; the panel holds a draft
// of its own until OK, and answers once.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ColumnChoice, ColumnsChosen } from '../src/dom/column-choice';
import type { GridOptions } from '../src/dom/grid-options';
import { mount, painted, q, trades, unmountAll, type Trade } from './grid-harness';

const everyName = ['Id', 'Book', 'Notional', 'Price'];
const named = (names: readonly string[]): GridOptions<Trade>['columns'] => names.map(name => ({ name, type: 'number', value: () => 1 }));
const choices: readonly ColumnChoice[] = everyName.map((name, index) => ({ name, header: `${name}s`, required: index === 0 }));
const rows = trades(20);

function declared(shown: readonly string[], heard: (chosen: ColumnsChosen) => void, over: Partial<GridOptions<Trade>> = {}): GridOptions<Trade> {
    return { columns: named(shown), rows, rowHeight: 24, viewportHeight: 480, columnChoices: choices, onColumnsChosen: heard, ...over };
}

const listed = (root: HTMLElement): string[] => [...root.querySelectorAll<HTMLElement>('.ex-column-panel-row')].map(row =>
    `${row.querySelector('input')?.checked === true ? '' : '-'}${row.querySelector('.ex-column-panel-text')?.textContent}`);
const rowAt = (root: HTMLElement, index: number): HTMLElement => {
    const row = root.querySelectorAll<HTMLElement>('.ex-column-panel-row')[index];
    if (row === undefined) throw new Error(`No row ${index}.`);
    return row;
};
const active = (root: HTMLElement): string | null | undefined => root.ownerDocument.activeElement?.closest('.ex-column-panel-row')?.textContent;

async function check(row: HTMLElement): Promise<void> {
    q(row, 'input').click();
    await painted();
}

async function key(element: Element | null, name: string, more: KeyboardEventInit = {}): Promise<void> {
    element?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more }));
    await painted();
}
const unheard = (): void => undefined;

afterEach(unmountAll);

describe('The Column Panel (ADR-0856)', () => {
    const [first = '', second = '', third = ''] = everyName;

    it('FL-42: lists every choice, the hidden ones in their places, and reports what is chosen once, on OK', async () => {
        const heard = vi.fn<(chosen: ColumnsChosen) => void>();
        const shown = everyName.filter(name => name !== second);
        const { root, view } = mount<Trade>(declared(shown, heard, { pinnedColumnCount: 1 }));
        await painted();
        expect(view.openColumnPanel()).toBe(true);
        await painted();
        expect(listed(root)).toEqual(everyName.map(name => `${name === second ? '-' : ''}${name}s`));
        await check(rowAt(root, 0));
        expect(listed(root)[0], 'a required column stays').toBe(`${first}s`);
        await check(rowAt(root, 1));
        await check(rowAt(root, 2));
        expect(heard).not.toHaveBeenCalled();
        q(root, '.ex-column-panel-apply').click();
        await painted();
        expect(heard.mock.calls).toEqual([[{ columns: everyName.filter(name => name !== third), order: everyName, pinnedCount: 1 }]]);
        expect(root.querySelector('.ex-column-panel')).toBeNull();
    });

    it('FL-43: Alt+arrow moves a row, the keyboard with it, and says where it stands; the ends and the pinned boundary hold it', async () => {
        const heard = vi.fn<(chosen: ColumnsChosen) => void>();
        const { root, view } = mount<Trade>(declared(everyName, heard, { pinnedColumnCount: 1 }));
        await painted();
        view.openColumnPanel();
        await painted();
        await key(root.ownerDocument.activeElement, 'ArrowDown');
        expect(active(root)).toBe(`${second}s`);
        await key(root.ownerDocument.activeElement, 'ArrowUp', { altKey: true });
        expect(listed(root)[1], 'not past the Pinned Column').toBe(`${second}s`);
        await key(root.ownerDocument.activeElement, 'ArrowDown', { altKey: true });
        expect([listed(root).slice(0, 3), active(root)]).toEqual([[`${first}s`, `${third}s`, `${second}s`], `${second}s`]);
        expect(q(root, '.ex-announce').textContent).toBe(`${second}s: 2 of ${everyName.length - 1}`);
        q(rowAt(root, 2), '.ex-column-panel-up').click();
        await painted();
        expect(listed(root)[1]).toBe(`${second}s`);
        q(root, '.ex-column-panel-cancel').click();
        await painted();
        expect([heard.mock.calls, root.querySelector('.ex-column-panel')]).toEqual([[], null]);
    });

    it('FL-44: a grid given other columns while the panel stands closes it, and nothing is reported', async () => {
        const heard = vi.fn<(chosen: ColumnsChosen) => void>();
        const { root, view } = mount<Trade>(declared(everyName, heard));
        await painted();
        view.openColumnPanel();
        await painted();
        view.update(declared(everyName, heard, { stripeRows: true }));
        await painted();
        expect(root.querySelector('.ex-column-panel'), 'the same columns again leave it').not.toBeNull();
        view.update(declared(everyName.slice(0, -1), heard));
        await painted();
        expect([root.querySelector('.ex-column-panel'), heard.mock.calls]).toEqual([null, []]);
    });

    it('FL-45: none shown is refused where it was asked, and announced', async () => {
        const heard = vi.fn<(chosen: ColumnsChosen) => void>();
        const { root, view } = mount<Trade>(declared(everyName, heard, { columnChoices: everyName.map(name => ({ name })) }));
        await painted();
        view.openColumnPanel();
        await painted();
        q(root, '.ex-column-panel-all input').click();
        q(root, '.ex-column-panel-apply').click();
        await painted();
        expect([q(root, '.ex-column-panel .ex-builder-message').textContent, q(root, '.ex-announce').textContent, heard.mock.calls])
            .toEqual(['Show at least one column.', 'Show at least one column.', []]);
        await check(rowAt(root, 0));
        expect(q(root, '.ex-column-panel .ex-builder-message').hidden).toBe(true);
    });

    it('FL-46: the search lists the columns found, whose checks alone the check over them changes, and moves nothing', async () => {
        const heard = vi.fn<(chosen: ColumnsChosen) => void>();
        const { root, view } = mount<Trade>(declared(everyName, heard));
        await painted();
        view.openColumnPanel();
        await painted();
        const search = q(root, '.ex-column-panel-search') as HTMLInputElement;
        search.value = second.toUpperCase();
        search.dispatchEvent(new Event('input', { bubbles: true }));
        const found = listed(root);
        expect(found).toContain(`${second}s`);
        expect([...root.querySelectorAll<HTMLButtonElement>('.ex-column-panel-move')].every(button => button.disabled)).toBe(true);
        q(root, '.ex-column-panel-all input').click();
        q(root, '.ex-column-panel-apply').click();
        await painted();
        expect(heard.mock.calls[0]?.[0].columns).toEqual(everyName.filter(name => !found.includes(`${name}s`)));
    });

    it('declarations that could show nothing, or lose a column, are refused by name', () => {
        expect(() => mount<Trade>({ columns: named(everyName), rows, rowHeight: 24, viewportHeight: 480, columnChoices: choices })).toThrow(/given together/u);
        expect(() => mount<Trade>(declared(everyName, unheard, { columnChoices: choices.slice(1) }))).toThrow(new RegExp(`'${first}', which is not among its column choices`, 'u'));
        expect(() => mount<Trade>(declared(everyName, unheard, { columnChoices: [...choices, { name: first }] }))).toThrow(/twice/u);
    });

    it('FL-42: Escape reports nothing', async () => {
        const heard = vi.fn<(chosen: ColumnsChosen) => void>();
        const { root, view } = mount<Trade>(declared(everyName, heard));
        await painted();
        view.openColumnPanel();
        await painted();
        await check(rowAt(root, 1));
        await key(root.ownerDocument.activeElement, 'Escape');
        expect([root.querySelector('.ex-column-panel'), heard.mock.calls]).toEqual([null, []]);
    });

    it.each([
        ['another order', (heard: (chosen: ColumnsChosen) => void) => declared(everyName.toReversed(), heard)],
        ['other choices', (heard: (chosen: ColumnsChosen) => void) => declared(everyName, heard, { columnChoices: [...choices, { name: 'Added' }] })],
    ])('FL-44: %s closes it too, and nothing is reported', async (_, given) => {
        const heard = vi.fn<(chosen: ColumnsChosen) => void>();
        const { root, view } = mount<Trade>(declared(everyName, heard));
        await painted();
        view.openColumnPanel();
        await painted();
        view.update(given(heard));
        await painted();
        expect([root.querySelector('.ex-column-panel'), heard.mock.calls]).toEqual([null, []]);
    });
});
