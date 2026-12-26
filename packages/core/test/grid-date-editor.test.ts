// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a date's editor and its calendar (ADR-0851), in the DOM. The field holds the one copy of the
// day chosen; a press or the keys write it there, and the commit is any edit's.
import { Temporal } from 'temporal-polyfill';
import { afterEach, describe, expect, it } from 'vitest';
import type { GridEditIntent } from '../src/cells/edit-intent';
import type { DateEditor } from '../src/dom/column-editor';
import { mount, painted, q, unmountAll } from './grid-harness';

interface Trade {
    readonly day: Temporal.PlainDate | null;
    readonly at: Temporal.PlainDateTime | null;
}

const trades: readonly Trade[] = [
    { day: Temporal.PlainDate.from('2026-12-24'), at: Temporal.PlainDateTime.from('2026-12-24T09:30:00') },
    { day: null, at: Temporal.PlainDateTime.from('2026-12-24T00:00:00') },
];

type Edit = readonly [value: string, read: string];

async function grid(row: number, column: number, editor: DateEditor = { kind: 'date' }): Promise<{ readonly root: HTMLElement; readonly edits: Edit[] }> {
    const edits: Edit[] = [];
    const { root } = mount<Trade>({
        columns: [
            { name: 'Day', type: 'date', dateType: 'dateOnly', value: trade => trade.day, width: 120, editable: true, editor },
            { name: 'At', type: 'date', value: trade => trade.at, width: 120, editable: true, editor },
        ],
        rows: trades, rowHeight: 24, viewportHeight: 480, temporal: Temporal, locale: 'en-GB',
        onEdit: (intent: GridEditIntent<Trade>) => { edits.push([intent.value, String(intent.read)]); },
    });
    await painted();
    for (const name of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mouseup' ? 0 : 1 });
        Object.defineProperty(event, 'offsetX', { value: (column * 120) + 10 });
        Object.defineProperty(event, 'offsetY', { value: (row * 24) + 5 });
        q(root, '.ex-viewport').dispatchEvent(event);
        if (name === 'mousedown' && !event.defaultPrevented) q(root, '.ex-scroller').focus();
    }
    await painted();
    return { root, edits };
}

async function key(name: string, init: KeyboardEventInit = {}): Promise<void> {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
    await painted();
}

function field(root: HTMLElement): HTMLInputElement {
    const found = q(root, 'input.ex-editor');
    if (!(found instanceof HTMLInputElement)) throw new TypeError('The editor is an input.');
    return found;
}

async function write(root: HTMLElement, text: string): Promise<void> {
    const into = field(root);
    into.value = text;
    into.setSelectionRange(text.length, text.length);
    into.dispatchEvent(new Event('input', { bubbles: true }));
    await painted();
}

async function press(element: Element | null): Promise<void> {
    element?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    await painted();
}

const title = (root: HTMLElement): string | null | undefined => root.querySelector('.ex-calendar-title')?.textContent;
const chosen = (root: HTMLElement): string | null | undefined => root.querySelector('.ex-calendar-day[aria-selected="true"]')?.getAttribute('data-ex-day');
const dayAt = (root: HTMLElement, text: string): Element | null => root.querySelector(`[data-ex-day="${text}"]`);

afterEach(unmountAll);

const declared = (dateType: 'dateOnly' | 'dateTimeOffset', editor: DateEditor) => () => mount<Trade>({
    columns: [{ name: 'Day', type: 'date', dateType, value: () => null, editable: true, editor }], rows: trades, rowHeight: 24, viewportHeight: 480,
});

describe('A date\'s editor (ADR-0851)', () => {
    it('ED-71: opens on ISO\'s form with the month of its day under it, the day marked, and a press on another writes it', async () => {
        const { root, edits } = await grid(0, 0);
        await key('F2');
        expect([field(root).value, title(root), chosen(root)]).toEqual(['2026-12-24', 'December 2026', '2026-12-24']);
        expect([...root.querySelectorAll('.ex-calendar-name')].map(name => name.textContent)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
        await press(dayAt(root, '2026-12-31'));
        expect([edits, root.querySelector('.ex-calendar')]).toEqual([[['2026-12-31', '2026-12-31']], null]);
    });

    it('ED-71: a time is kept as another day is chosen, and a midnight is not written', async () => {
        const { root, edits } = await grid(0, 1);
        await key('F2');
        expect(field(root).value).toBe('2026-12-24 09:30:00');
        await press(dayAt(root, '2026-12-01'));
        expect(edits).toEqual([['2026-12-01 09:30:00', '2026-12-01T09:30:00']]);
        unmountAll();
        const midnight = await grid(1, 1);
        await key('F2');
        expect(field(midnight.root).value).toBe('2026-12-24');
    });

    it('ED-72: the calendar follows the date typed, in the culture\'s order too, and its buttons turn the month alone', async () => {
        const { root } = await grid(0, 0);
        await key('F2');
        await write(root, '05/03/2027');
        expect([title(root), chosen(root)]).toEqual(['March 2027', '2027-03-05']);
        await press(root.querySelector('[data-ex-turn="1"]'));
        expect([title(root), field(root).value, root.querySelector('input.ex-editor') === document.activeElement]).toEqual(['April 2027', '05/03/2027', true]);
    });

    it('ED-73: Alt+↓ chooses by key, the field saying the day and naming it to assistive technology, and Enter writes it', async () => {
        const { root, edits } = await grid(0, 0);
        await key('F2');
        await key('ArrowDown', { altKey: true });
        await key('ArrowRight');
        await key('ArrowDown');
        await key('PageDown');
        expect([field(root).value, chosen(root), title(root)]).toEqual(['2027-02-01', '2027-02-01', 'February 2027']);
        const active = field(root).getAttribute('aria-activedescendant');
        expect(active !== null && root.querySelector(`#${active}`)?.getAttribute('aria-label')).toBe('Monday 2027-02-01');
        await key('Enter');
        expect(edits).toEqual([['2027-02-01', '2027-02-01']]);
    });

    it('ED-73: Tab writes the day chosen by key', async () => {
        const { root, edits } = await grid(0, 0);
        await key('F2');
        await key('ArrowDown', { altKey: true });
        await key('ArrowRight');
        await key('Tab');
        expect([edits, root.querySelector('input.ex-editor')]).toEqual([[['2026-12-25', '2026-12-25']], null]);
    });

    it('ED-73: Escape gives back the text the choosing began on and closes the calendar, and a second one leaves the edit', async () => {
        const { root, edits } = await grid(0, 0);
        await key('F2');
        await key('ArrowDown', { altKey: true });
        await key('ArrowRight');
        await key('Escape');
        expect([field(root).value, root.querySelector('.ex-calendar')]).toEqual(['2026-12-24', null]);
        await key('Escape');
        expect([root.querySelector('input.ex-editor'), edits]).toEqual([null, []]);
    });

    it('ED-73: an arrow with no choosing begun is the editor\'s: it commits and moves in Enter mode', async () => {
        const { root, edits } = await grid(0, 0);
        await key('2');
        await write(root, '2026-11-02');
        await key('ArrowDown');
        expect(edits).toEqual([['2026-11-02', '2026-11-02']]);
    });

    it('ED-74: a Blank\'s choosing begins today, within the bounds, and a day outside them takes no press and is refused typed', async () => {
        const { root, edits } = await grid(1, 0, { kind: 'date', min: '2020-01-10', max: '2020-01-20' });
        await key('F2');
        expect(chosen(root)).toBeUndefined();
        await key('ArrowDown', { altKey: true });
        expect(field(root).value).toBe('2020-01-20');
        await press(dayAt(root, '2020-01-21'));
        expect(edits).toEqual([]);
        await write(root, '2020-01-09');
        await key('Enter');
        expect([q(root, '.ex-message').textContent, root.querySelector('.ex-calendar'), edits]).toEqual(['2020-01-09 is before the first day allowed, 2020-01-10.', null, []]);
    });

    it('refuses by name an editor that could not work', () => {
        expect(declared('dateTimeOffset', { kind: 'date' })).toThrow('holds instants');
        expect(declared('dateOnly', { kind: 'date', min: '2026-02-30' })).toThrow('yyyy-MM-dd');
        expect(declared('dateOnly', { kind: 'date', min: '2026-02-03', max: '2026-02-01' })).toThrow('after its max');
    });
});
