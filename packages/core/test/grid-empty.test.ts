// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): what a grid with no rows says (ADR-0859): nothing unless asked, nothing while whether there
// are rows is not known, and a way out where a filter left none.
import { afterEach, describe, expect, it } from 'vitest';
import type { GridFilter } from '../src/query/filter';
import type { GridOptions } from '../src/dom/grid-options';
import { GridSource } from '../src/source/grid-source';
import { InMemoryGridSource } from '../src/source/in-memory-source';
import { columns, mount, painted, q, trades, unmountAll, type Trade } from './grid-harness';

afterEach(unmountAll);

const options: Omit<GridOptions<Trade>, 'rows' | 'source'> = { columns, rowHeight: 24, viewportHeight: 480, showEmptyMessage: true };
const none: GridFilter = { columns: { Book: { clauses: [{ operator: 'equals', value: 'nowhere' }] } } };
const words = (root: HTMLElement): string | undefined => {
    const said = root.querySelector('.ex-empty-words');
    return said === null ? undefined : said.textContent;
};

function sourced(filter?: GridFilter): InMemoryGridSource<Trade> {
    const source = InMemoryGridSource.from(trades(20));
    source.setColumns(columns);
    if (filter !== undefined) source.setFilter(filter);
    return source;
}

describe('A grid with no rows (ADR-0859)', () => {
    it('ADR-0859: says so where asked, aloud once, and says nothing unless asked or once a row is there', async () => {
        const { root, view } = mount<Trade>({ ...options, rows: [] });
        await painted();
        expect([words(root), root.querySelector('.ex-empty-clear'), q(root, '.ex-announce').textContent]).toEqual(['There are no rows.', null, 'There are no rows.']);
        view.update({ ...options, rows: trades(1) });
        await painted();
        expect(words(root)).toBeUndefined();
        view.update({ ...options, rows: [], showEmptyMessage: false });
        await painted();
        expect(words(root)).toBeUndefined();
    });

    it('ADR-0859: a filter that left none is named, and the button clears the conditions and the search, and keeps the Consumer\'s own part', async () => {
        const opaque = { desk: 'rates' };
        const source = sourced({ ...none, search: { text: 'xyz', columns: ['Book'] } });
        const { root } = mount<Trade>({ ...options, source, showSearchBox: true });
        await painted();
        expect(words(root)).toBe('No row matches the filter.');
        (q(root, '.ex-empty-clear') as HTMLButtonElement).click();
        await painted();
        expect([source.snapshot().filter, words(root), source.snapshot().totalCount]).toEqual([undefined, undefined, 20]);
        expect((q(root, '.ex-search-field') as HTMLInputElement).value).toBe('');

        const asked: unknown[] = [];
        const other = GridSource.fetch<Trade>(request => { asked.push(request.filter); return Promise.resolve({ rows: [], start: 0, totalCount: 0 }); });
        other.setFilter({ ...none, opaque });
        const second = mount<Trade>({ ...options, source: other });
        await painted();
        await painted();
        (q(second.root, '.ex-empty-clear') as HTMLButtonElement).click();
        await painted();
        expect(asked.at(-1)).toEqual({ columns: {}, opaque });
    });

    it('ADR-0859: a source that fetches says nothing before its answer, nor after one that failed', async () => {
        const answers: { readonly land: () => void; readonly fail: () => void }[] = [];
        const source = GridSource.fetch<Trade>(() => new Promise((resolve, reject) => {
            answers.push({ land: () => { resolve({ rows: [], start: 0, totalCount: 0 }); }, fail: () => { reject(new Error('down')); } });
        }), { onFetchFailed: () => { /* the state holds it */ } });
        const { root } = mount<Trade>({ ...options, source });
        expect(words(root)).toBeUndefined();
        await painted();
        expect(words(root)).toBeUndefined();
        answers.at(-1)?.land();
        await painted();
        expect(words(root)).toBe('There are no rows.');
        source.setFilter(none);
        await painted();
        expect(words(root)).toBeUndefined();
        answers.at(-1)?.fail();
        await painted();
        expect(words(root)).toBeUndefined();
    });
});
