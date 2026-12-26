// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): the Filter Builder (ADR-0855), in the DOM. The conditions are the source's, inside its Filter;
// the panel holds a draft of its own until OK.
import { afterEach, describe, expect, it } from 'vitest';
import { Temporal } from 'temporal-polyfill';
import type { FilterGroup } from '../src/query/filter-group';
import type { GridFilter } from '../src/query/filter';
import type { GridOptions } from '../src/dom/grid-options';
import { InMemoryGridSource } from '../src/source/in-memory-source';
import { columns, mount, painted, q, trades, unmountAll, type Trade } from './grid-harness';

function sourced(filter?: GridFilter): InMemoryGridSource<Trade> {
    const source = InMemoryGridSource.from(trades(200));
    source.setColumns(columns);
    if (filter !== undefined) source.setFilter(filter);
    return source;
}

const shown = (source: InMemoryGridSource<Trade>, over: Partial<GridOptions<Trade>> = {}): GridOptions<Trade> =>
    ({ columns, source, rowHeight: 24, viewportHeight: 480, showFilterBuilder: true, ...over });
const all = (root: HTMLElement, selector: string): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(selector)];
const at = (root: HTMLElement, selector: string, index: number): HTMLElement => {
    const found = all(root, selector)[index];
    if (found === undefined) throw new Error(`No ${selector} ${index}.`);
    return found;
};

async function open(root: HTMLElement): Promise<void> {
    q(root, '.ex-builder-open').click();
    await painted();
}

async function choose(control: HTMLElement, value: string): Promise<void> {
    (control as HTMLSelectElement).value = value;
    control.dispatchEvent(new Event('change', { bubbles: true }));
    await painted();
}

function type(control: HTMLElement, text: string): void {
    (control as HTMLInputElement).value = text;
    control.dispatchEvent(new Event('input', { bubbles: true }));
}

async function press(element: HTMLElement): Promise<void> {
    element.click();
    await painted();
}

const apply = (root: HTMLElement): Promise<void> => press(q(root, '.ex-builder-apply'));
const add = (root: HTMLElement, index: number): HTMLElement => at(root, '.ex-builder-add', index);

const where: FilterGroup = {
    combinator: 'and', conditions: [
        { column: 'Book', spec: { clauses: [{ operator: 'startsWith', value: 'Book' }] } },
        { combinator: 'or', conditions: [
            { column: 'Notional', spec: { clauses: [{ operator: 'greaterThan', value: 150_000 }] } },
            { column: 'Notional', spec: { clauses: [{ operator: 'in', values: [1000, null] }] } },
        ] },
    ],
};

afterEach(unmountAll);

describe('The Filter Builder (ADR-0855)', () => {
    it('FL-38: the band says the conditions in force, off the declared height, and its cross takes them alone away', async () => {
        const own = { Notional: { clauses: [{ operator: 'greaterThan', value: 5000 }] } } as const;
        const source = sourced({ columns: own, where });
        const { root, view } = mount<Trade>(shown(source));
        await painted();
        expect([q(root, '.ex-builder-line').textContent, root.style.paddingTop, q(root, '.ex-scroller').style.height, q(root, '.ex-builder-band').nextElementSibling?.className])
            .toEqual(['Book Book* and (Notional >150000 or Notional 1000, (Blanks))', '24px', '456px', 'ex-scroller']);
        await press(q(root, '.ex-builder-clear'));
        expect([source.snapshot().filter, q(root, '.ex-builder-line').textContent, q(root, '.ex-builder-clear').hidden]).toEqual([{ columns: own }, '', true]);
        view.update(shown(source, { showSearchBox: true }));
        await painted();
        expect([root.style.paddingTop, q(root, '.ex-search-box').style.width, q(root, '.ex-builder-band').style.top]).toEqual(['24px', q(root, '.ex-builder-band').style.width, '0px']);
        view.update(shown(source, { showFilterBuilder: false }));
        await painted();
        expect([root.querySelector('.ex-builder-band'), root.style.paddingTop]).toEqual([null, '']);
    });

    it('FL-39: a condition, and a group within the group, are put together and asked for as one', async () => {
        const source = sourced();
        const { root } = mount<Trade>(shown(source));
        await painted();
        await open(root);
        expect([all(root, '.ex-builder-condition').length, document.activeElement?.className]).toEqual([1, 'ex-builder-column']);
        await choose(at(root, '.ex-builder-column', 0), 'Book');
        type(at(root, '.ex-builder-value', 0), 'Book');
        await press(add(root, 1));
        expect((at(root, '.ex-builder-combinator', 1) as HTMLSelectElement).value, 'a group within a group joins the other way').toBe('or');
        await choose(at(root, '.ex-builder-column', 1), 'Notional');
        await choose(at(root, '.ex-builder-operator', 1), 'greaterThan');
        type(at(root, '.ex-builder-value', 1), '150,000');
        await press(add(root, 2));
        await choose(at(root, '.ex-builder-column', 2), 'Notional');
        type(at(root, '.ex-builder-value', 2), '1,000');
        expect(source.snapshot().filter, 'nothing is asked while it is put together').toBeUndefined();
        await apply(root);
        expect([source.snapshot().filter?.where, root.querySelector('.ex-builder')]).toEqual([{
            combinator: 'and', conditions: [
                { column: 'Book', spec: { clauses: [{ operator: 'contains', value: 'Book' }] } },
                { combinator: 'or', conditions: [
                    { column: 'Notional', spec: { clauses: [{ operator: 'greaterThan', value: 150_000 }] } },
                    { column: 'Notional', spec: { clauses: [{ operator: 'equals', value: 1000 }] } },
                ] },
            ],
        }, null]);
    });

    it('FL-39, FL-41: it opens holding what is in force, keeps what its fields cannot say, and Escape changes nothing', async () => {
        const source = sourced({ columns: {}, where });
        const { root } = mount<Trade>(shown(source));
        await painted();
        await open(root);
        expect([all(root, '.ex-builder-condition').length, q(root, '.ex-builder-kept').textContent, (at(root, '.ex-builder-value', 1) as HTMLInputElement).value])
            .toEqual([3, 'Notional 1000, (Blanks)', '150000']);
        type(at(root, '.ex-builder-value', 1), '9');
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await painted();
        expect([root.querySelector('.ex-builder'), source.snapshot().filter?.where]).toEqual([null, where]);
        await open(root);
        await apply(root);
        expect(source.snapshot().filter?.where).toEqual(where);
    });

    it('FL-39: every condition removed takes the conditions away, and an emptied group says nothing', async () => {
        const source = sourced({ columns: {}, where });
        const { root } = mount<Trade>(shown(source));
        await painted();
        await open(root);
        // The group's two conditions, from the last: the group stands empty.
        await press(at(root, '.ex-builder-remove', 3));
        await press(at(root, '.ex-builder-remove', 2));
        await apply(root);
        expect(source.snapshot().filter?.where).toEqual({ ...where, conditions: where.conditions.slice(0, 1) });
        await open(root);
        await press(at(root, '.ex-builder-remove', 0));
        await apply(root);
        expect(source.snapshot().filter).toBeUndefined();
    });

    it('FL-40: a value missing or not of its column is refused where it was typed, and nothing is applied', async () => {
        const source = sourced();
        const { root } = mount<Trade>(shown(source));
        await painted();
        await open(root);
        await choose(at(root, '.ex-builder-column', 0), 'Notional');
        await apply(root);
        expect([q(root, '.ex-builder-message').textContent, source.snapshot().filter]).toEqual(['Enter a value.', undefined]);
        type(q(root, '.ex-builder-value'), '30m');
        expect(root.querySelector('.ex-builder-message'), 'the words go with the value they refused').toBeNull();
        await apply(root);
        const field = q(root, '.ex-builder-value');
        expect([field.getAttribute('aria-invalid'), field.getAttribute('aria-describedby') === q(root, '.ex-builder-message').id, document.activeElement === field, source.snapshot().filter])
            .toEqual(['true', true, true, undefined]);
    });

    it('FL-41: a period in a group is asked for again with today\'s bounds', async () => {
        const dated = [...columns, { name: 'Traded', type: 'date' as const, dateType: 'dateOnly' as const, value: () => Temporal.Now.plainDateISO(), width: 100 }];
        const source = InMemoryGridSource.from(trades(10));
        source.setColumns(dated);
        const old = Temporal.PlainDate.from('2020-01-01');
        source.setFilter({ columns: {}, where: { combinator: 'or', conditions: [
            { column: 'Traded', spec: { period: 'today', clauses: [{ operator: 'greaterThanOrEqual', value: old }, { operator: 'lessThan', value: old.add({ days: 1 }) }] } },
        ] } });
        const { root } = mount<Trade>(shown(source, { columns: dated, temporal: Temporal }));
        await painted();
        expect([source.snapshot().totalCount, q(root, '.ex-builder-line').textContent]).toEqual([10, 'Traded Today']);
        await open(root);
        expect((q(root, '.ex-builder-operator') as HTMLSelectElement).value).toBe('period-today');
    });

    it('FL-39: Cancel asks for nothing', async () => {
        const source = sourced({ columns: {}, where });
        const { root } = mount<Trade>(shown(source));
        await painted();
        await open(root);
        type(at(root, '.ex-builder-value', 1), '9');
        await press(q(root, '.ex-builder-cancel'));
        expect([root.querySelector('.ex-builder'), source.snapshot().filter?.where]).toEqual([null, where]);
    });

    it('FL-40: the refusal is announced', async () => {
        const { root } = mount<Trade>(shown(sourced()));
        await painted();
        await open(root);
        await choose(at(root, '.ex-builder-column', 0), 'Notional');
        await apply(root);
        expect(q(root, '.ex-announce').textContent).toBe('Enter a value.');
    });
});
