// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a flagged cell's message (ADR-0034, ED-17, ED-17b). The Consumer is asked why
// for one cell, once it is settled on, by the Focus standing still or the pointer coming to rest, and never while
// painting; and the bundled ruleset that answers both channels.
import { afterEach, describe, expect, it } from 'vitest';
import type { EditVerdict } from '../src/cells/edit-intent';
import { GridRuleset } from '../src/cells/grid-ruleset';
import type { GridColumn } from '../src/dom/grid-column';
import { itemAt } from '../src/must';
import { cell } from '../src/selection/cell';
import { selectionRange } from '../src/selection/range';
import { GridSource } from '../src/source/grid-source';
import type { InMemoryGridSource } from '../src/source/in-memory-source';
import { columns, mount, painted, q, scrollTo, trades, unmountAll, type Trade } from './grid-harness';

afterEach(unmountAll);

// Rows of 24 px; a press or a move is given in offsets into the Viewport, whose top is the first row's.
function mouse(root: HTMLElement, type: string, x: number, y: number, target: Element = q(root, '.ex-viewport')): void {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
    Object.defineProperty(event, 'offsetX', { value: x });
    Object.defineProperty(event, 'offsetY', { value: y });
    target.dispatchEvent(event);
}

function click(root: HTMLElement, x: number, y: number): void {
    mouse(root, 'mousedown', x, y);
    mouse(root, 'mouseup', x, y);
}

function key(root: HTMLElement, name: string): void {
    root.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
}

// The message shown, or undefined while none stands: an element present with no text would be a defect seen as ''.
const shown = (root: HTMLElement): string | undefined => {
    const message = root.querySelector('.ex-message');
    return message === null ? undefined : message.textContent;
};
const settled = (root: HTMLElement): boolean => root.hasAttribute('data-ex-settled');

// A source that knows its rows by key, so a row read again is the same row to the Selection (ADR-0140), and a way to
// have it hand one back as a new object, changed or not.
function keyed(): { readonly source: InMemoryGridSource<Trade>; readonly reread: (index: number, change?: (trade: Trade) => Trade) => void } {
    const rows = [...trades(20)];
    const source = GridSource.from(rows, { rowKey: trade => trade.book });
    return {
        source,
        reread: (index, change = trade => ({ ...trade })) => {
            const before = itemAt(rows, index);
            const after = change(before);
            rows[index] = after;
            source.replaceRow(before, after);
        },
    };
}

function asking(): { readonly asked: string[]; readonly cellMessage: (row: Trade, column: GridColumn<Trade>) => string } {
    const asked: string[] = [];
    return { asked, cellMessage: (row, column) => { asked.push(`${row.book}/${column.name}`); return 'out of range'; } };
}

// What the Focus cell says once everything has settled, where its row was read again `readAfterMs` after the Focus
// arrived: before the delay has run, as it runs, or long after.
async function readAfterARead(readAfterMs: number): Promise<string | undefined> {
    const { source, reread } = keyed();
    const { root, told } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, cellMessage: (row: Trade): string => `notional ${row.notional}` });
    await painted();
    click(root, 130, 5);
    await painted();
    told.clock.advance(readAfterMs);
    await painted();
    reread(0, trade => ({ ...trade, notional: 77 }));
    await painted();
    told.clock.advance(300);
    await painted();
    return shown(root);
}

const negativeOnly = (row: Trade): string | undefined => (row.notional < 0 ? 'negative' : undefined);

describe('a flagged cell\'s message', () => {
    it('ED-17: the Consumer is asked once the Focus has stood still for 300 ms, never while painting, and a Focus move closes it', async () => {
        const { asked, cellMessage } = asking();
        const { root, told } = mount({ columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellMessage });
        await painted();
        click(root, 130, 5);
        await painted();
        // Painted by now, and nothing asked: the Focus has not stood still. Whether a message opens is known only
        // once it has, so the grid is not settled before (ADR-0220).
        expect([asked, shown(root), settled(root)]).toEqual([[], undefined, false]);

        told.clock.advance(299);
        expect(asked).toEqual([]);
        told.clock.advance(1);
        await painted();
        expect([asked, shown(root), settled(root)]).toEqual([['Book-0/Notional'], 'out of range', true]);
        expect(q(root, '.ex-message').getAttribute('role')).toBe('tooltip');

        key(root, 'ArrowDown');
        await painted();
        expect(shown(root)).toBeUndefined();
    });

    it('ADR-0380 s5: a message answered later opens once answered, and the grid is not settled until then', async () => {
        const answers: ((message: string | undefined) => void)[] = [];
        const { root, told } = mount({
            columns, rows: trades(20), rowHeight: 24, viewportHeight: 480,
            cellMessage: () => new Promise<string | undefined>(resolve => { answers.push(resolve); }),
        });
        await painted();
        click(root, 130, 5);
        await painted();
        told.clock.advance(300);
        await painted();
        expect([answers.length, shown(root), settled(root)]).toEqual([1, undefined, false]);

        answers[0]?.('out of range');
        await painted();
        expect([shown(root), settled(root)]).toEqual(['out of range', true]);
    });

    it('ADR-0380 s5: a message answered after the Focus moved on opens nothing, and the cell reached is asked in its turn', async () => {
        const answers: ((message: string | undefined) => void)[] = [];
        const { root, told } = mount({
            columns, rows: trades(20), rowHeight: 24, viewportHeight: 480,
            cellMessage: () => new Promise<string | undefined>(resolve => { answers.push(resolve); }),
        });
        await painted();
        click(root, 130, 5);
        await painted();
        told.clock.advance(300);
        key(root, 'ArrowDown');
        answers[0]?.('out of range');
        await painted();
        expect([answers.length, shown(root)]).toEqual([1, undefined]);

        told.clock.advance(300);
        await painted();
        answers[1]?.('below the floor');
        await painted();
        expect([answers.length, shown(root)]).toEqual([2, 'below the floor']);
    });

    it('ED-17: a run of arrows faster than the delay asks nothing', async () => {
        const { asked, cellMessage } = asking();
        const { root, told } = mount({ columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellMessage });
        await painted();
        click(root, 130, 5);
        for (let i = 0; i < 6; i++) {
            told.clock.advance(120);
            key(root, 'ArrowDown');
            await painted();
        }
        expect([asked, shown(root)]).toEqual([[], undefined]);
    });

    it('ED-17b: the pointer coming to rest asks once about the cell under it, a rest on the same cell asks nothing more, and leaving closes it', async () => {
        const { asked, cellMessage } = asking();
        const { root, told } = mount({ columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellMessage });
        await painted();
        mouse(root, 'mousemove', 150, 50);
        told.clock.advance(150);
        // Moved again before the delay ran: still passing over.
        mouse(root, 'mousemove', 152, 51);
        told.clock.advance(299);
        expect(asked).toEqual([]);
        told.clock.advance(1);
        await painted();
        expect([asked, shown(root)]).toEqual([['Book-2/Notional'], 'out of range']);

        mouse(root, 'mousemove', 155, 52);
        told.clock.advance(300);
        expect(asked).toEqual(['Book-2/Notional']);

        root.dispatchEvent(new MouseEvent('mouseleave'));
        await painted();
        expect(shown(root)).toBeUndefined();
    });

    it('ED-17b: a rest over the header asks nothing, and a cell with nothing to say shows nothing', async () => {
        const asked: string[] = [];
        const { root, told } = mount({
            columns, rows: trades(20), rowHeight: 24, viewportHeight: 480,
            cellMessage: (row, column) => { asked.push(row.book); return column.name === 'Book' ? undefined : ''; },
        });
        await painted();
        mouse(root, 'mousemove', 10, 5, q(root, '.ex-header-cell'));
        told.clock.advance(300);
        mouse(root, 'mousemove', 10, 5);
        told.clock.advance(300);
        mouse(root, 'mousemove', 130, 5);
        told.clock.advance(300);
        await painted();
        expect([asked, shown(root)]).toEqual([['Book-0', 'Book-0'], undefined]);
    });

    it('ADR-0034: while an editor holds with its own message, a rest asks nothing and the editor\'s message stands', async () => {
        const { asked, cellMessage } = asking();
        const editable = columns.map(column => ({ ...column, editable: true, validate: () => ({ kind: 'reject', message: 'not a number' }) as const }));
        const { root, told } = mount({ columns: editable, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellMessage, onEdit: () => undefined });
        await painted();
        click(root, 130, 5);
        await painted();
        key(q(root, '.ex-key-field'), 'F2');
        await painted();
        key(q(root, '.ex-editor'), 'Enter');
        await painted();
        expect(shown(root)).toBe('not a number');

        mouse(root, 'mousemove', 150, 50);
        told.clock.advance(600);
        await painted();
        expect([asked, shown(root)]).toEqual([[], 'not a number']);
    });

    it('ED-17/ED-17b: a pointer at rest elsewhere does not take the message owed to the cell the Focus reached', async () => {
        const { asked, cellMessage } = asking();
        const { root, told } = mount({ columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellMessage });
        await painted();
        click(root, 130, 5);
        await painted();
        mouse(root, 'mousemove', 30, 50);
        told.clock.advance(300);
        await painted();
        expect(asked.toSorted()).toEqual(['Book-0/Notional', 'Book-2/Book']);
        expect(shown(root)).toBe('out of range');
    });

    it('ED-17b: a scroll under a still pointer asks nothing about the cell it was over', async () => {
        const { asked, cellMessage } = asking();
        const { root, told } = mount({ columns, rows: trades(200), rowHeight: 24, viewportHeight: 480, cellMessage });
        await painted();
        mouse(root, 'mousemove', 150, 50);
        told.clock.advance(100);
        await scrollTo(root, 240);
        told.clock.advance(600);
        expect(asked).toEqual([]);
    });

    it('ADR-0034: a new judgement asks the cell whose message stands again, and a cell put right says nothing', async () => {
        const options = { columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellMessage: (): string => 'negative' };
        const { root, view, told } = mount(options);
        await painted();
        mouse(root, 'mousemove', 150, 50);
        told.clock.advance(300);
        await painted();
        expect(shown(root)).toBe('negative');
        view.update({ ...options, cellMessage: () => undefined });
        await painted();
        expect(shown(root)).toBeUndefined();
    });

    it('ED-17e: rows read again under the Focus leave the message of the row now at its cell (issue #587)', async () => {
        const { asked, cellMessage } = asking();
        const { source, reread } = keyed();
        const { root, told } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, cellMessage });
        await painted();
        click(root, 130, 5);
        await painted();
        told.clock.advance(300);
        await painted();
        expect([asked, shown(root)]).toEqual([['Book-0/Notional'], 'out of range']);

        // The same row as a new object, as a source hands it after a change: the Focus has not moved.
        reread(0);
        await painted();
        expect([asked, shown(root), settled(root)]).toEqual([['Book-0/Notional', 'Book-0/Notional'], 'out of range', true]);
        // Asked once for the read: nothing more for another row's, or for a pass that reads no row again.
        reread(5);
        await painted();
        source.setSorts([]);
        await painted();
        expect([asked, shown(root)]).toEqual([['Book-0/Notional', 'Book-0/Notional'], 'out of range']);

        // And a Focus move still takes it away.
        key(root, 'ArrowDown');
        await painted();
        expect(shown(root)).toBeUndefined();
    });

    it('ED-17e: the message is the same whichever side of the delay the read lands on', async () => {
        expect([await readAfterARead(100), await readAfterARead(300), await readAfterARead(900)]).toEqual(['notional 77', 'notional 77', 'notional 77']);
    });

    it('ED-17e: a cell with nothing to say when the Focus settled is asked again with its row, and a message that went comes back', async () => {
        const { source, reread } = keyed();
        const { root, told } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, cellMessage: negativeOnly });
        await painted();
        click(root, 130, 5);
        await painted();
        told.clock.advance(300);
        await painted();
        expect(shown(root)).toBeUndefined();

        const said = async (notional: number): Promise<string | undefined> => {
            reread(0, trade => ({ ...trade, notional }));
            await painted();
            return shown(root);
        };
        expect([await said(-1), await said(1), await said(-2)]).toEqual(['negative', undefined, 'negative']);
        expect(settled(root)).toBe(true);
    });

    it('ED-17e: rows replaced under a message the pointer opened leave the message of the row now there, never the old sentence', async () => {
        const options = { columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellMessage: (row: Trade): string => `book ${row.book}` };
        const { root, view, told } = mount(options);
        await painted();
        mouse(root, 'mousemove', 150, 50);
        told.clock.advance(300);
        await painted();
        expect(shown(root)).toBe('book Book-2');
        view.update({ ...options, rows: trades(20).toReversed() });
        await painted();
        expect(shown(root)).toBe('book Book-17');
        // Left, it is asked about no more.
        root.dispatchEvent(new MouseEvent('mouseleave'));
        view.update({ ...options, rows: trades(20) });
        await painted();
        expect(shown(root)).toBeUndefined();
    });

    it('ED-17e: a read while the answer is out asks about the row now there, and the answer for the row that went is never shown', async () => {
        const answers: { readonly row: Trade; readonly answer: (message: string | undefined) => void }[] = [];
        const { source, reread } = keyed();
        const { root, told } = mount({
            columns, source, rowHeight: 24, viewportHeight: 480,
            cellMessage: (row: Trade) => new Promise<string | undefined>(answer => { answers.push({ row, answer }); }),
        });
        await painted();
        click(root, 130, 5);
        await painted();
        told.clock.advance(300);
        await painted();
        reread(0, trade => ({ ...trade, notional: 1 }));
        await painted();
        expect([answers.map(({ row }) => row.notional), shown(root), settled(root)]).toEqual([[0, 1], undefined, false]);

        answers[0]?.answer('of the row that went');
        await painted();
        expect([shown(root), settled(root)]).toEqual([undefined, false]);
        answers[1]?.answer('of the row now there');
        await painted();
        expect([shown(root), settled(root)]).toEqual(['of the row now there', true]);

        // And a message that stands goes while its cell is asked again, rather than stand under a row it does not describe.
        reread(0, trade => ({ ...trade, notional: 2 }));
        await painted();
        expect([shown(root), settled(root)]).toEqual([undefined, false]);
        answers[2]?.answer('of the last row');
        await painted();
        expect([answers[2]?.row.notional, shown(root), settled(root)]).toEqual([2, 'of the last row', true]);
    });

    it('ED-17e: a column put where the message\'s stood is asked about in its place', async () => {
        const options = { columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellMessage: (_: Trade, column: GridColumn<Trade>): string => `column ${column.name}` };
        const { root, view, told } = mount(options);
        await painted();
        mouse(root, 'mousemove', 150, 50);
        told.clock.advance(300);
        await painted();
        expect(shown(root)).toBe('column Notional');
        view.update({ ...options, columns: columns.toReversed() });
        await painted();
        expect(shown(root)).toBe('column Book');
    });

    it('ED-17e: a Focus that settled before its row was in hand is asked about it once the row is', async () => {
        const all = trades(1000);
        const held: (() => void)[] = [];
        let hold = false;
        const source = GridSource.fetch<Trade>(({ range }) => new Promise(resolve => {
            const answer = (): void => { resolve({ rows: all.slice(range.start, range.start + range.count), start: range.start, totalCount: 1000 }); };
            if (hold) held.push(answer); else answer();
        }), { readAheadRows: 0 });
        const { asked, cellMessage } = asking();
        const { root, view, told } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, cellMessage });
        await painted();
        await new Promise(resolve => { setTimeout(resolve, 0); });
        await painted();

        // Placed far from the rows in hand, as a script places it: the rows it lands on are still on their way.
        hold = true;
        expect(view.placeSelection(selectionRange(600, 1, 1, 1), cell(600, 1), view.readView().rowSequenceVersion)).toBe(true);
        await painted();
        told.clock.advance(300);
        await painted();
        expect([asked, shown(root)]).toEqual([[], undefined]);

        hold = false;
        held.splice(0).forEach(answer => { answer(); });
        await new Promise(resolve => { setTimeout(resolve, 0); });
        await painted();
        expect([asked, shown(root)]).toEqual([['Book-600/Notional'], 'out of range']);
    });

    it('ED-17e: an answer that throws as a row is read again leaves the rows painted, and is asked for that row once', async () => {
        const { source, reread } = keyed();
        let calls = 0;
        const cellMessage = (row: Trade): string => {
            calls += 1;
            if (row.notional < 0) throw new Error('the Consumer\'s own failure');
            return 'out of range';
        };
        const { root, told } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, cellMessage });
        await painted();
        click(root, 130, 5);
        await painted();
        told.clock.advance(300);
        await painted();
        const failures: unknown[] = [];
        const hear = (error: unknown): void => { failures.push(error); };
        process.on('uncaughtException', hear);
        reread(0, trade => ({ ...trade, notional: -5 }));
        await painted();
        reread(3);
        await painted();
        process.off('uncaughtException', hear);
        expect([q(root, '.ex-viewport > .ex-rows > .ex-row').textContent, shown(root), calls, failures.map(String)])
            .toEqual(['Book-0-5', undefined, 2, ['Error: the Consumer\'s own failure']]);
    });

    it('ED-17e: a row read again mid-drag is asked about once the drag has ended, and no message opens under the drag', async () => {
        const { source, reread } = keyed();
        const { root, told } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, cellMessage: (row: Trade): string => `notional ${row.notional}` });
        await painted();
        click(root, 130, 5);
        await painted();
        told.clock.advance(300);
        await painted();
        expect(shown(root)).toBe('notional 0');

        // Pressed on the Focus cell itself, which moves no Focus, and held.
        mouse(root, 'mousedown', 130, 5);
        await painted();
        reread(0, trade => ({ ...trade, notional: 77 }));
        await painted();
        expect(shown(root)).toBeUndefined();
        mouse(root, 'mouseup', 130, 5);
        await painted();
        expect([shown(root), settled(root)]).toEqual(['notional 77', true]);
    });

    it('ED-17e: an answer that comes mid-drag opens nothing, and the cell is asked again once the drag has ended', async () => {
        const answers: ((message: string | undefined) => void)[] = [];
        const { source, reread } = keyed();
        const { root, told } = mount({
            columns, source, rowHeight: 24, viewportHeight: 480,
            cellMessage: () => new Promise<string | undefined>(answer => { answers.push(answer); }),
        });
        await painted();
        click(root, 130, 5);
        await painted();
        told.clock.advance(300);
        await painted();
        answers[0]?.('first');
        await painted();
        mouse(root, 'mousedown', 130, 5);
        reread(0);
        await painted();
        // Not asked mid-drag: one answer was asked for, and it has come.
        expect([answers.length, shown(root)]).toEqual([1, undefined]);
        mouse(root, 'mouseup', 130, 5);
        await painted();
        mouse(root, 'mousedown', 130, 5);
        answers[1]?.('answered under the drag');
        await painted();
        expect([answers.length, shown(root)]).toEqual([2, undefined]);
        mouse(root, 'mouseup', 130, 5);
        await painted();
        answers[2]?.('answered after it');
        await painted();
        expect([answers.length, shown(root), settled(root)]).toEqual([3, 'answered after it', true]);
    });

    it('ED-17: a question given while the Focus stands on a cell asks about it once the delay has run', async () => {
        const options = { columns, rows: trades(20), rowHeight: 24, viewportHeight: 480 };
        const { root, view, told } = mount(options);
        await painted();
        click(root, 130, 5);
        await painted();
        const { asked, cellMessage } = asking();
        view.update({ ...options, cellMessage });
        told.clock.advance(300);
        await painted();
        expect([asked, shown(root)]).toEqual([['Book-0/Notional'], 'out of range']);
    });

    it('ADR-0021: the pointer is not heard for a rest while nobody asks why and no whole text is shown', async () => {
        const { root, told } = mount({ columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, hideFullText: true });
        await painted();
        mouse(root, 'mousemove', 150, 50);
        expect(told.clock.pending).toBe(0);
    });

    it('ADR-0034: an answer that is not text is refused by name', async () => {
        const { root, told } = mount({
            columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellMessage: () => 42 as unknown as string,
        });
        await painted();
        mouse(root, 'mousemove', 150, 50);
        expect(() => { told.clock.advance(300); }).toThrow("Column 'Notional': cellMessage answers a sentence or undefined, not number (ADR-0034).");
    });
});

// The box's classes: `ex-message` alone is a description's, and `ex-message-error` beside it an error's.
const look = (root: HTMLElement): string => q(root, '.ex-message').className;

describe('a message\'s look follows what it is (ADR-0034, issue #579)', () => {
    it.each(['normal', 'stale', 'missing', 'modified'] as const)(
        'ADR-0034: the message of a cell in the %s state describes it, and is not drawn as an error\'s', async state => {
            const { root, told } = mount({
                columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellState: () => state, cellMessage: () => 'Set by you.',
            });
            await painted();
            click(root, 130, 5);
            await painted();
            told.clock.advance(300);
            await painted();
            expect([shown(root), look(root)]).toEqual(['Set by you.', 'ex-message']);
        });

    it('ADR-0034: a grid that answers no Cell State draws a message as a description', async () => {
        const { root, told } = mount({ columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellMessage: () => 'Set by you.' });
        await painted();
        mouse(root, 'mousemove', 150, 50);
        told.clock.advance(300);
        await painted();
        expect([shown(root), look(root)]).toEqual(['Set by you.', 'ex-message']);
    });

    it('ADR-0034: the message of a cell in Error is drawn as an error\'s, cell by cell, by the Focus and by a rest alike', async () => {
        const { root, told } = mount({
            columns, rows: trades(20), rowHeight: 24, viewportHeight: 480,
            cellState: (_row, column) => (column.name === 'Notional' ? 'error' : 'modified'), cellMessage: (_row, column) => `About ${column.name}.`,
        });
        await painted();
        click(root, 130, 5);
        await painted();
        told.clock.advance(300);
        await painted();
        expect([shown(root), look(root)]).toEqual(['About Notional.', 'ex-message ex-message-error']);
        // The next cell's message takes the same box: no error's look is left on a description.
        click(root, 10, 5);
        await painted();
        told.clock.advance(300);
        await painted();
        expect([shown(root), look(root)]).toEqual(['About Book.', 'ex-message']);
        mouse(root, 'mousemove', 150, 50);
        told.clock.advance(300);
        await painted();
        expect([shown(root), look(root)]).toEqual(['About Notional.', 'ex-message ex-message-error']);
    });

    it('ADR-0034: a Reject is drawn as an error\'s whatever its cell wears, and the description that follows it is not', async () => {
        const editable = columns.map(column => ({ ...column, editable: true, validate: () => ({ kind: 'reject', message: 'not a number' }) as const }));
        const { root, told } = mount({
            columns: editable, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellState: () => 'modified', cellMessage: () => 'Set by you.',
            onEdit: () => undefined,
        });
        await painted();
        click(root, 130, 5);
        await painted();
        key(q(root, '.ex-key-field'), 'F2');
        await painted();
        key(q(root, '.ex-editor'), 'Enter');
        await painted();
        expect([shown(root), look(root)]).toEqual(['not a number', 'ex-message ex-message-error']);
        key(q(root, '.ex-editor'), 'Escape');
        told.clock.advance(300);
        await painted();
        expect([shown(root), look(root)]).toEqual(['Set by you.', 'ex-message']);
    });

    it('ADR-0034: a new Cell State lookup under a message that stands redraws its box, as it repaints the cell (ADR-0006)', async () => {
        const options = { columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, cellMessage: (): string => 'Above the limit.' };
        const { root, view, told } = mount({ ...options, cellState: () => 'stale' });
        await painted();
        click(root, 130, 5);
        await painted();
        told.clock.advance(300);
        await painted();
        expect(look(root)).toBe('ex-message');
        view.update({ ...options, cellState: () => 'error' });
        await painted();
        expect([shown(root), look(root)]).toEqual(['Above the limit.', 'ex-message ex-message-error']);
    });
});

describe('a message and a popover', () => {
    it('ADR-0774: the message gives way while a popover stands, and is back once it closes', async () => {
        const { root, view, told } = mount({ columns, source: keyed().source, rowHeight: 24, viewportHeight: 480, ...asking() });
        await painted();
        click(root, 10, 5);
        await painted();
        told.clock.advance(300);
        await painted();
        expect(shown(root)).toBe('out of range');
        view.openPopover(() => document.createElement('div'), 'List');
        await painted();
        expect(shown(root)).toBeUndefined();
        view.closePopover();
        await painted();
        expect(shown(root)).toBe('out of range');
    });

    it('ADR-0774: the message stays while the find panel stands', async () => {
        const { root, told } = mount({ columns, source: keyed().source, rowHeight: 24, viewportHeight: 480, ...asking() });
        await painted();
        click(root, 10, 5);
        await painted();
        told.clock.advance(300);
        await painted();
        expect(shown(root)).toBe('out of range');
        root.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true }));
        await painted();
        expect(root.querySelector('.ex-popover-find')).not.toBeNull();
        expect(shown(root)).toBe('out of range');
    });
});

const rules = (): GridRuleset<Trade> => new GridRuleset<Trade>()
    .column('Notional', (_row, text) => (Number(text) < 0 ? { kind: 'flag', message: 'negative' } : { kind: 'accept' }))
    .row(row => (row.book === 'Book-1' ? [{ column: 'Book', message: 'book closed' }] : []));

describe('the bundled ruleset (ADR-0034)', () => {

    it('judges the column rules on the text the editor opens on and the row rules after, and answers both channels', () => {
        const ruleset = rules();
        const rows: Trade[] = [{ book: 'Book-0', notional: -5 }, { book: 'Book-1', notional: 10 }, { book: 'Book-2', notional: 3 }];
        const [book, notional] = columns;
        if (book === undefined || notional === undefined) throw new Error('two columns');
        expect(ruleset.validatorFor('Book')).toBeUndefined();
        ruleset.evaluate(rows, columns);
        const { cellState, cellMessage } = ruleset;
        expect(rows.map(row => [cellState(row, book), cellState(row, notional), cellMessage(row, book), cellMessage(row, notional)])).toEqual([
            ['normal', 'error', undefined, 'negative'],
            ['error', 'normal', 'book closed', undefined],
            ['normal', 'normal', undefined, undefined],
        ]);
    });

    it('a judgement replaces the last whole, with new functions, so a verdict that changed is painted', () => {
        const ruleset = rules();
        const row: Trade = { book: 'Book-0', notional: -5 };
        const [, notional] = columns;
        if (notional === undefined) throw new Error('two columns');
        ruleset.evaluate([row], columns);
        const before = ruleset.cellState;
        const fixed: Trade = { ...row, notional: 5 };
        ruleset.evaluate([fixed], columns);
        expect([ruleset.cellState === before, ruleset.cellState(row, notional), ruleset.cellState(fixed, notional)]).toEqual([false, 'normal', 'normal']);
    });

    it('a column rule that answers no verdict is refused by name', () => {
        const maybe: unknown = { kind: 'maybe' };
        const ruleset = new GridRuleset<Trade>().column('Notional', () => maybe as EditVerdict);
        expect(() => { ruleset.evaluate(trades(1), columns); }).toThrow(/Column 'Notional': validate answers/u);
    });
});
