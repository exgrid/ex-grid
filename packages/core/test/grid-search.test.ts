// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): the Search Box and the handle's search (ADR-0852), in the DOM. The Search is the source's,
// inside its Filter; the box holds only what is typed and not yet asked.
import { afterEach, describe, expect, it } from 'vitest';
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

const field = (root: HTMLElement): HTMLInputElement => q(root, '.ex-search-field') as HTMLInputElement;
const settled = (root: HTMLElement): boolean => root.hasAttribute('data-ex-settled');

async function type(root: HTMLElement, text: string): Promise<void> {
    field(root).focus();
    field(root).value = text;
    field(root).dispatchEvent(new Event('input', { bubbles: true }));
    await painted();
}

async function key(name: string): Promise<KeyboardEvent> {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
    document.activeElement?.dispatchEvent(event);
    await painted();
    return event;
}

afterEach(unmountAll);

describe('The Search Box (ADR-0852)', () => {
    it('FL-17: stands above the header, before the grid in the tab order, and comes off the declared height', async () => {
        const source = sourced();
        const options: GridOptions<Trade> = { columns, source, rowHeight: 24, viewportHeight: 480, showSearchBox: true };
        const { root, view } = mount<Trade>(options);
        await painted();
        const band = q(root, '.ex-search-box');
        expect([band.nextElementSibling?.className, band.getAttribute('role'), field(root).tabIndex, field(root).getAttribute('aria-label')])
            .toEqual(['ex-scroller', 'search', 0, 'Search the rows']);
        expect([band.style.top, root.style.paddingTop, q(root, '.ex-scroller').style.height]).toEqual(['0px', '24px', '456px']);
        view.update({ ...options, showSearchBox: false });
        await painted();
        expect([root.querySelector('.ex-search-box'), root.style.paddingTop]).toEqual([null, '']);
        expect(() => mount<Trade>({ columns, source, rowHeight: 24, viewportHeight: 72, showSearchBox: true })).toThrow('the Search Box');
    });

    it('FL-18: asks once as typing rests, over the columns shown and beside a column\'s own condition, the grid unsettled meanwhile', async () => {
        const own: GridFilter = { columns: { Notional: { clauses: [{ operator: 'greaterThan', value: 20_000 }] } } };
        const source = sourced(own);
        const { root, told } = mount<Trade>({ columns, source, rowHeight: 24, viewportHeight: 480, showSearchBox: true });
        await painted();
        await type(root, 'book');
        await type(root, 'book 1');
        expect([source.snapshot().filter?.search, settled(root)]).toEqual([undefined, false]);
        told.clock.advance(250);
        await painted();
        expect(source.snapshot().filter).toEqual({ ...own, search: { text: 'book 1', columns: ['Book', 'Notional'] } });
        expect([source.snapshot().totalCount, settled(root)]).toEqual([trades(200).filter(row => row.notional > 20_000 && (row.book.includes('1') || String(row.notional).includes('1'))).length, true]);
    });

    it('FL-19: Enter asks at once, Escape empties the box and then leaves it, and ↓ goes to the grid with what is typed asked', async () => {
        const source = sourced();
        const { root } = mount<Trade>({ columns, source, rowHeight: 24, viewportHeight: 480, showSearchBox: true });
        await painted();
        await type(root, 'Book-19');
        expect((await key('Enter')).defaultPrevented).toBe(true);
        expect([source.snapshot().totalCount, document.activeElement === field(root)]).toEqual([11, true]);
        await key('Escape');
        expect([source.snapshot().filter, field(root).value, document.activeElement === field(root)]).toEqual([undefined, '', true]);
        await key('Escape');
        expect(document.activeElement).toBe(q(root, '.ex-table'));
        await type(root, 'Book-7');
        await key('ArrowDown');
        expect([source.snapshot().filter?.search?.text, document.activeElement === q(root, '.ex-table')]).toEqual(['Book-7', true]);
    });

    it('FL-19: an IME\'s text waits until it is confirmed', async () => {
        const source = sourced();
        const { root, told } = mount<Trade>({ columns, source, rowHeight: 24, viewportHeight: 480, showSearchBox: true });
        await painted();
        field(root).value = 'ぶ';
        const composing = new Event('input', { bubbles: true });
        Object.defineProperty(composing, 'isComposing', { value: true });
        field(root).dispatchEvent(composing);
        told.clock.advance(1000);
        expect(source.snapshot().filter).toBeUndefined();
        field(root).value = '部';
        field(root).dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
        told.clock.advance(250);
        expect(source.snapshot().filter?.search?.text).toBe('部');
    });

    it('FL-20: shows the words in force whoever set them, and what is being typed stands until it is asked', async () => {
        const source = sourced();
        const { root, view, told } = mount<Trade>({ columns, source, rowHeight: 24, viewportHeight: 480, showSearchBox: true });
        await painted();
        view.search('Book-3');
        await painted();
        expect([field(root).value, q(root, '.ex-search-clear').hidden]).toEqual(['Book-3', false]);
        await type(root, 'Book-3 ');
        source.setSorts([{ column: 'Book', direction: 'descending' }]);
        await painted();
        told.clock.advance(250);
        await painted();
        expect(field(root).value).toBe('Book-3 ');
        q(root, '.ex-search-clear').click();
        await painted();
        expect([source.snapshot().filter, field(root).value]).toEqual([undefined, '']);
    });

    it('FL-21: a Search over the columns shown follows them as they change; a Consumer\'s own list is left alone', async () => {
        const source = sourced();
        const options: GridOptions<Trade> = { columns, source, rowHeight: 24, viewportHeight: 480 };
        const { view } = mount<Trade>(options);
        view.search('5000');
        expect(source.snapshot().totalCount).toBe(22);
        view.update({ ...options, columns: columns.slice(0, 1) });
        expect([source.snapshot().filter?.search, source.snapshot().totalCount]).toEqual([{ text: '5000', columns: ['Book'] }, 0]);
        view.update({ ...options, columns });
        source.setFilter({ columns: {}, search: { text: '19', columns: ['Book'] } });
        view.update({ ...options, columns: columns.toReversed() });
        expect(source.snapshot().filter?.search?.columns).toEqual(['Book']);
    });

    it('FL-21: where no column can be searched the box is off and the handle says so', async () => {
        const { root, view } = mount<Trade>({
            columns: columns.map(column => ({ ...column, queryable: false })), source: sourced(), rowHeight: 24, viewportHeight: 480, showSearchBox: true,
        });
        await painted();
        expect(field(root).disabled).toBe(true);
        expect(() => { view.search('a'); }).toThrow('No column of the grid can be searched');
    });

    it('FL-19: a press into the box commits an open edit, and typing in it reaches no cell', async () => {
        const edits: unknown[] = [];
        const { root } = mount<Trade>({
            columns: columns.map(column => ({ ...column, editable: true })), source: sourced(), rowHeight: 24, viewportHeight: 480, showSearchBox: true,
            onEdit: intent => { edits.push(intent.value); },
        });
        await painted();
        root.focus();
        await key('ArrowDown');
        await key('F2');
        const editor = q(root, 'input.ex-editor') as HTMLInputElement;
        editor.value = 'Rates';
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        field(root).focus();
        await painted();
        expect([edits, root.querySelector('input.ex-editor'), document.activeElement === field(root)]).toEqual([['Rates'], null, true]);
        await key('Delete');
        expect(edits).toEqual(['Rates']);
    });
});
