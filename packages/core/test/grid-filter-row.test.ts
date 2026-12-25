// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): the Filter Row (ADR-0853), in the DOM. The condition is the source's, inside its Filter; a
// field holds only what is typed and not yet asked.
import { afterEach, describe, expect, it } from 'vitest';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { InMemoryGridSource } from '../src/source/in-memory-source';
import { mount, painted, q, rowsOf, scrollTo, unmountAll } from './grid-harness';

interface Trade { readonly book: string; readonly notional: number; readonly live: boolean }
const rows: readonly Trade[] = Array.from({ length: 200 }, (_, i) => ({ book: ['Rates', 'Credit', 'FX', 'Equities'][i % 4] as string, notional: i * 1000, live: i % 2 === 0 }));
const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 120 },
    { name: 'Go', type: 'text', value: () => 'go', queryable: false, width: 60 },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 100 },
    { name: 'Live', type: 'boolean', value: trade => trade.live, width: 100, format: value => (value === true ? 'Yes' : 'No') },
];

function made(more: Partial<GridOptions<Trade>> = {}): { root: HTMLElement; view: ReturnType<typeof mount<Trade>>['view']; told: ReturnType<typeof mount>['told']; source: InMemoryGridSource<Trade>; options: GridOptions<Trade> } {
    const source = InMemoryGridSource.from(rows);
    const options: GridOptions<Trade> = { columns, source, rowHeight: 24, viewportHeight: 480, showFilterRow: true, ...more };
    return { ...mount<Trade>(options), source, options };
}
const field = (root: HTMLElement, name: string): HTMLInputElement => q(root, `.ex-filter-field[aria-label="Filter ${name}"]`) as HTMLInputElement;
const filtered = (source: InMemoryGridSource<Trade>): readonly string[] | undefined => {
    const { filter } = source.snapshot();
    return filter === undefined ? undefined : Object.keys(filter.columns);
};

async function type(root: HTMLElement, name: string, text: string): Promise<void> {
    field(root, name).focus();
    field(root, name).value = text;
    field(root, name).dispatchEvent(new Event('input', { bubbles: true }));
    await painted();
}
async function key(name: string, init: KeyboardEventInit = {}): Promise<KeyboardEvent> {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    document.activeElement?.dispatchEvent(event);
    await painted();
    return event;
}

afterEach(unmountAll);

describe('The Filter Row (ADR-0853)', () => {
    it('FL-26: stands under the header as a row of its own, off the declared height and out of the tab order', async () => {
        const { root, view, options } = made();
        await painted();
        const row = q(root, '.ex-filter-row');
        expect([row.style.top, row.style.height, q(root, '.ex-viewport').style.top, row.getAttribute('aria-rowindex'), rowsOf(root)[0]?.getAttribute('aria-rowindex')])
            .toEqual(['24px', '24px', '48px', '2', '3']);
        expect(q(root, '.ex-table').getAttribute('aria-rowcount')).toBe('202');
        expect(q(root, '.ex-table').getAttribute('aria-owns')?.split(' ')[1]).toBe(row.id);
        expect([...row.querySelectorAll<HTMLInputElement>('.ex-filter-field')].map(each => [each.getAttribute('aria-label'), each.hidden, each.tabIndex]))
            .toEqual([['Filter Book', false, -1], ['Filter Go', true, -1], ['Filter Notional', false, -1], ['Filter Live', false, -1]]);
        view.update({ ...options, showFilterRow: false });
        await painted();
        expect([root.querySelector('.ex-filter-row'), q(root, '.ex-table').getAttribute('aria-rowcount'), rowsOf(root)[0]?.getAttribute('aria-rowindex')]).toEqual([null, '201', '2']);
        view.update({ ...options, hideHeader: true });
        await painted();
        expect(root.querySelector('.ex-filter-row')).toBeNull();
        expect(() => made({ viewportHeight: 72 })).toThrow('the Filter Row\'s 24px');
    });

    it('FL-27: asks as typing rests, each column\'s condition beside the others\' and the Search', async () => {
        const { root, told, source, view } = made();
        await painted();
        view.search('0');
        await type(root, 'Book', 'rat');
        expect([source.snapshot().filter?.columns, root.hasAttribute('data-ex-settled')]).toEqual([{}, false]);
        told.clock.advance(250);
        await painted();
        await type(root, 'Notional', '>=100,000');
        await key('Enter');
        expect(source.snapshot().filter).toEqual({
            columns: { Book: { clauses: [{ operator: 'contains', value: 'rat' }] }, Notional: { clauses: [{ operator: 'greaterThanOrEqual', value: 100_000 }] } },
            search: { text: '0', columns: ['Book', 'Notional', 'Live'] },
        });
        expect([source.snapshot().totalCount, field(root, 'Notional').value, root.hasAttribute('data-ex-settled')]).toEqual([25, '>=100,000', true]);
        await type(root, 'Book', '');
        await key('Enter');
        expect(filtered(source)).toEqual(['Notional']);
    });

    it('FL-28: a text that reads as no condition is marked, said on Enter, asks nothing, and goes as the field is left', async () => {
        const { root, told, source } = made();
        await painted();
        await type(root, 'Notional', '>5');
        await key('Enter');
        await type(root, 'Notional', '>5x');
        told.clock.advance(250);
        await painted();
        expect([field(root, 'Notional').getAttribute('aria-invalid'), field(root, 'Notional').title.includes('5x')]).toEqual(['true', true]);
        await key('Enter');
        expect(q(root, '.ex-announce').textContent).toContain('5x');
        expect(source.snapshot().filter?.columns['Notional']?.clauses).toEqual([{ operator: 'greaterThan', value: 5 }]);
        field(root, 'Book').focus();
        expect([field(root, 'Notional').value, field(root, 'Notional').hasAttribute('aria-invalid')]).toEqual(['>5', false]);
    });

    it('FL-29: shows a condition set anywhere else, and one no line can say read-only: Delete clears it and a press opens the menu', async () => {
        const { root, source } = made();
        await painted();
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'in', values: ['Rates', 'FX'] }] }, Notional: { clauses: [{ operator: 'lessThan', value: 9000 }] } } });
        await painted();
        expect([field(root, 'Book').value, field(root, 'Book').readOnly, field(root, 'Notional').value, field(root, 'Notional').readOnly]).toEqual(['Rates, FX', true, '<9000', false]);
        field(root, 'Book').click();
        await painted();
        expect(q(root, '.ex-popover').getAttribute('aria-label')).toBe('Book');
        field(root, 'Book').focus();
        await key('Delete');
        expect([filtered(source), field(root, 'Book').value, field(root, 'Book').readOnly]).toEqual([['Notional'], '', false]);
    });

    it('FL-29: a boolean\'s field is a choice of its two values as the column shows them', async () => {
        const { root, source } = made();
        await painted();
        const choice = field(root, 'Live') as unknown as HTMLSelectElement;
        expect([...choice.options].map(option => option.textContent)).toEqual(['', 'Yes', 'No']);
        choice.value = 'true';
        choice.dispatchEvent(new Event('change', { bubbles: true }));
        await painted();
        expect([source.snapshot().totalCount, choice.value]).toEqual([100, 'true']);
        source.setFilter({ columns: { Live: { clauses: [{ operator: 'isBlank' }] } } });
        await painted();
        expect([choice.value, choice.options.length]).toEqual(['=', 4]);
    });

    it('FL-30: Tab goes from field to field past a column without one, then to the grid; Escape takes back what waits, then leaves', async () => {
        const { root, source } = made();
        await painted();
        await type(root, 'Book', 'cred');
        await key('Tab');
        expect([source.snapshot().totalCount, document.activeElement]).toEqual([50, field(root, 'Notional')]);
        expect((await key('Tab', { shiftKey: true })).defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(field(root, 'Book'));
        expect((await key('Tab', { shiftKey: true })).defaultPrevented).toBe(false);
        await type(root, 'Book', 'creditors');
        await key('Escape');
        expect([field(root, 'Book').value, document.activeElement, source.snapshot().totalCount]).toEqual(['cred', field(root, 'Book'), 50]);
        await key('Escape');
        expect(document.activeElement).toBe(q(root, '.ex-table'));
        (field(root, 'Live') as unknown as HTMLElement).focus();
        await key('Tab');
        expect(document.activeElement).toBe(q(root, '.ex-table'));
    });

    it('FL-30: the field that holds the keyboard stays while its column is scrolled out of the painted ones', async () => {
        const wide = Array.from({ length: 60 }, (_, i): GridColumn<Trade> => ({ name: `C${i}`, type: 'number', value: trade => trade.notional + i, width: 100 }));
        const { root } = made({ columns: wide, viewportWidth: 400, virtualiseColumns: true });
        await painted();
        const first = field(root, 'C0');
        first.focus();
        await scrollTo(root, 0, 3000);
        expect([document.activeElement === first, root.querySelector('.ex-header-cell[aria-colindex="1"]'), first.parentElement?.style.position]).toEqual([true, null, 'absolute']);
        await key('Tab');
        expect(document.activeElement).toBe(field(root, 'C1'));
        expect(first.isConnected).toBe(root.querySelector('.ex-header-cell[aria-colindex="1"]') !== null);
    });
});
