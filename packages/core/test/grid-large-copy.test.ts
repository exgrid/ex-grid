// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Large Copy, and what the screen says of a copy that is not over at once (ADR-0980). It is
// written a part at a time by the asynchronous route, the grid says how far it has come, and Escape cancels it.
import { afterEach, describe, expect, it } from 'vitest';
import { Temporal } from 'temporal-polyfill';
import { copyNoticeLabelIds } from '../src/chrome/copy-words';
import { japaneseGridWords } from '../src/chrome/japanese-grid-words';
import type { GridCopyAnswer } from '../src/clipboard/clipboard-data';
import { mostCellsAtOnce } from '../src/clipboard/clipboard-rules';
import type { GridPasteIntent } from '../src/clipboard/paste-intent';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import type { GridRefusal } from '../src/dom/grid-refusal';
import { defined, itemAt } from '../src/must';
import type { GridPage } from '../src/source/fetching-source';
import { GridSource } from '../src/source/grid-source';
import { mount, painted, q, trades, unmountAll, type Told, type Trade } from './grid-harness';

const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 120, editable: true },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 120, editable: true },
];

const rowY = (row: number): number => (row * 24) + 5;

function press(root: HTMLElement, x: number, y: number): void {
    q(root, '.ex-viewport').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
        Object.defineProperty(event, 'offsetX', { value: x });
        Object.defineProperty(event, 'offsetY', { value: y });
        q(root, '.ex-viewport').dispatchEvent(event);
    }
}

function key(target: HTMLElement, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
}

function copy(target: HTMLElement): Map<string, string> {
    const data = new Map<string, string>();
    const event = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { setData: (type: string, value: string) => { data.set(type, value); } } });
    target.dispatchEvent(event);
    return data;
}

function paste(target: HTMLElement, text: string): void {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => (type === 'text/plain' ? text : '') } });
    target.dispatchEvent(event);
}

const settle = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, 0); });

// Until the clipboard holds a copy more than it did: a Large Copy's parts are tasks of their own.
async function written(told: Told, copies = 1): Promise<string> {
    while (told.clipboard.length < copies) await settle();
    await settle();
    await painted();
    return itemAt(told.clipboard, copies - 1).text;
}

// The whole of the grid, `count` rows of its two columns, selected.
async function wholeGrid(count: number, more: Partial<GridOptions<Trade>> = {}): Promise<{ readonly root: HTMLElement; readonly told: Told; readonly refusals: GridRefusal[] }> {
    const refusals: GridRefusal[] = [];
    const { root, told } = mount({
        columns, rows: trades(count), rowHeight: 24, viewportHeight: 480, temporal: Temporal, onRefused: refusal => { refusals.push(refusal); }, ...more,
    });
    await painted();
    press(root, 10, rowY(0));
    key(root, 'a', { ctrlKey: true });
    await painted();
    return { root, told, refusals };
}

const notice = (root: HTMLElement): string | undefined => root.querySelector('.ex-copy-notice-words')?.textContent;
const cancelButton = (root: HTMLElement): HTMLElement => q(root, '.ex-copy-notice-cancel');
const busy = (root: HTMLElement): readonly unknown[] => [root.classList.contains('ex-copying'), root.getAttribute('aria-busy')];
const escapeLeaves = (root: HTMLElement): boolean => q(root, '[data-ex-answered]').hasAttribute('data-ex-escape-leaves');

afterEach(unmountAll);

describe('a Large Copy (ADR-0980)', () => {
    it('ADR-0980 CP-38: a copy of 20,000 cells in hand is written on the event and says nothing; one cell more is written a part at a time by the asynchronous route', async () => {
        const at = await wholeGrid(mostCellsAtOnce / 2);
        expect(copy(at.root).get('text/plain')?.split('\r\n')).toHaveLength((mostCellsAtOnce / 2) + 1);
        await painted();
        expect([at.told.clipboard, notice(at.root)]).toEqual([[], undefined]);

        const past = await wholeGrid((mostCellsAtOnce / 2) + 1);
        const data = copy(past.root);
        expect([data.size, past.told.writing]).toEqual([0, 1]);
        const text = await written(past.told);
        const lines = text.split('\r\n');
        expect([lines.length, lines[0], lines.at(-2), lines.at(-1)]).toEqual([(mostCellsAtOnce / 2) + 2, 'Book-0\t0', 'Book-10000\t10000000', '']);
    });

    it('ADR-0980 CP-38: the grid goes on answering between two parts: it scrolls, selects and paints while the copy is held between them', async () => {
        const { root, told } = await wholeGrid(20_000);
        told.holdParts();
        copy(root);
        await painted();
        press(root, 10, rowY(3));
        await painted();
        expect(q(root, '.ex-focus').getAttribute('style')).toContain('72px');
        // The Selection moved on; the copy is still the one that was asked for.
        told.letPartsRun();
        expect((await written(told)).split('\r\n')).toHaveLength(20_001);
    });

    it('ADR-0980 CP-39: while it is under way the grid shows how far it has come and that it is busy; landed, it says how many cells, until the next input', async () => {
        const { root, told } = await wholeGrid(100_000);
        expect(busy(root)).toEqual([false, null]);
        told.holdParts();
        copy(root);
        await painted();
        expect([notice(root), ...busy(root)]).toEqual(['Copying…', true, 'true']);
        expect(q(root, '.ex-announce').textContent).toBe('Copying. Press Escape to cancel.');
        // How far it has come only grows, never says done before it is, and is what the bar shows.
        const shown: number[] = [];
        const seen = new MutationObserver(() => {
            const percent = /^Copying… (\d+)%$/u.exec(String(notice(root)))?.[1];
            if (percent === undefined) return;
            shown.push(Number(percent));
            expect(q(root, '.ex-copy-bar-done').style.width).toBe(`${percent}%`);
        });
        seen.observe(root, { childList: true, characterData: true, subtree: true });
        told.letPartsRun();
        await written(told);
        seen.disconnect();
        expect(shown.length).toBeGreaterThan(0);
        expect(shown).toEqual(shown.toSorted((a, b) => a - b));
        expect(shown.at(-1)).toBeLessThan(100);

        expect([notice(root), ...busy(root)]).toEqual(['Copied 200,000 cells.', false, null]);
        expect(root.querySelector('.ex-copy-bar')).toBeNull();
        expect(cancelButton(root).hidden).toBe(true);
        expect(q(root, '.ex-announce').textContent).toBe('Copied 200,000 cells.');
        // A modifier alone is no input yet; the next key is, wherever on the page it is pressed.
        key(document.body, 'Control');
        expect(notice(root)).toBe('Copied 200,000 cells.');
        key(document.body, 'x');
        expect(notice(root)).toBeUndefined();
    });

    it('ADR-0980 CP-40: Escape cancels it: nothing is written, it is said, the outline before it stays, and the Escape closes nothing else', async () => {
        const { root, told, refusals } = await wholeGrid(20_000);
        press(root, 10, rowY(0));
        await painted();
        copy(root);
        await painted();
        expect(root.querySelectorAll('.ex-copied-range')).toHaveLength(1);
        key(root, 'a', { ctrlKey: true });
        await painted();
        told.holdParts();
        copy(root);
        await painted();
        expect(escapeLeaves(root)).toBe(false);
        key(root, 'Escape');
        told.letPartsRun();
        await settle();
        await painted();
        expect([told.clipboard, told.writing, refusals]).toEqual([[], 0, []]);
        expect([notice(root), ...busy(root)]).toEqual(['The copy was cancelled. The clipboard holds what it held before.', false, null]);
        expect(q(root, '.ex-announce').textContent).toBe('The copy was cancelled. The clipboard holds what it held before.');
        expect(root.querySelectorAll('.ex-copied-range')).toHaveLength(1);
        // One Escape a layer: the sentence, the outline, and only then the way out (ADR-0012).
        key(root, 'Escape');
        await painted();
        expect([notice(root), root.querySelectorAll('.ex-copied-range').length, escapeLeaves(root)]).toEqual([undefined, 1, false]);
        key(root, 'Escape');
        await painted();
        expect([root.querySelectorAll('.ex-copied-range').length, escapeLeaves(root)]).toEqual([0, true]);
    });

    it('ADR-0980 CP-40: its button cancels it as Escape does, and takes the keyboard from nobody', async () => {
        const { root, told } = await wholeGrid(20_000);
        told.holdParts();
        copy(root);
        await painted();
        const button = cancelButton(root);
        expect([button.textContent, button.getAttribute('aria-keyshortcuts'), button.tabIndex]).toEqual(['CancelEsc', 'Escape', -1]);
        const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
        button.dispatchEvent(down);
        expect(down.defaultPrevented).toBe(true);
        button.click();
        told.letPartsRun();
        await settle();
        await painted();
        expect([told.clipboard, notice(root)]).toEqual([[], 'The copy was cancelled. The clipboard holds what it held before.']);
    });

    it('ADR-0980 CP-41: a refused copy says why on the screen as it does aloud, until the next input', async () => {
        const { root, refusals } = await wholeGrid(100, { copyCellCap: 10 });
        copy(root);
        await painted();
        expect(refusals).toEqual([{ kind: 'copy', reason: 'tooLarge' }]);
        expect(notice(root)).toBe(q(root, '.ex-announce').textContent);
        expect(q(root, '.ex-copy-notice').classList.contains('ex-copy-notice-refused')).toBe(true);
        press(root, 10, rowY(1));
        await painted();
        expect(notice(root)).toBeUndefined();
        // The next copy lands, on the event, and leaves nothing standing.
        copy(root);
        await painted();
        expect(notice(root)).toBeUndefined();
        // Turning the wheel is an input too.
        key(root, 'a', { ctrlKey: true });
        await painted();
        copy(root);
        await painted();
        expect(notice(root)).toContain('Nothing was copied');
        q(root, '.ex-scroller').dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 24 }));
        expect(notice(root)).toBeUndefined();
    });

    it('ADR-0980 CP-41: a page that may not write the clipboard later writes a Large Copy in hand on the event, whole; one that must wait for its rows is refused', async () => {
        const { root, told } = await wholeGrid(20_000);
        told.clipboardWritable = false;
        expect(copy(root).get('text/plain')?.split('\r\n')).toHaveLength(20_001);
        expect(told.clipboard).toEqual([]);

        const answers: ((page: GridPage<Trade>) => void)[] = [];
        const source = GridSource.fetch<Trade>(() => new Promise(resolve => { answers.push(resolve); }), { readAheadRows: 0 });
        const heard: GridRefusal[] = [];
        const far = mount({ columns, source, rowHeight: 24, viewportHeight: 480, temporal: Temporal, onRefused: refusal => { heard.push(refusal); } });
        far.told.clipboardWritable = false;
        await painted();
        defined(answers.shift(), 'the first question')({ rows: trades(5000).slice(0, 40), start: 0, totalCount: 5000 });
        await settle();
        press(far.root, 10, rowY(0));
        key(far.root, 'a', { ctrlKey: true });
        await painted();
        answers.length = 0;
        copy(far.root);
        await painted();
        expect([heard, answers.length]).toEqual([[{ kind: 'copy', reason: 'clipboardUnavailable' }], 0]);
    });

    it('ADR-0980 CP-42: rows a source tells the coming of move the bar, and it is asked for the copied columns alone; without that the bar is an empty track', async () => {
        const all = trades(5000);
        const inMemory = GridSource.from(all.slice(0, 40));
        let answer: ((rows: readonly Trade[]) => void) | undefined;
        let read: Parameters<GridSource<Trade>['rows']>[2];
        // A source that holds forty rows of five thousand, and is asked for the others.
        const source: GridSource<Trade> = {
            subscribe: listener => inMemory.subscribe(listener),
            snapshot: () => state,
            setColumns: given => { inMemory.setColumns(given); },
            setSorts: () => undefined, setFilter: () => undefined, needRange: () => Promise.resolve(),
            rows: (_range, _signal, reading) => new Promise(resolve => { answer = resolve; read = reading; }),
            distinctValues: (column, signal) => inMemory.distinctValues(column, signal),
        };
        const state = { ...inMemory.snapshot(), totalCount: 5000 };
        const { root, told } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, temporal: Temporal });
        await painted();
        press(root, 130, rowY(0));
        key(root, ' ', { ctrlKey: true });
        key(root, 'ArrowDown', { ctrlKey: true, shiftKey: true });
        await painted();
        copy(root);
        await painted();
        expect(read?.columns).toEqual(['Notional']);
        expect([notice(root), q(root, '.ex-copy-bar-done').hasAttribute('style')]).toEqual(['Copying…', false]);
        defined(read?.onProgress, 'the ear of the rows')(2500);
        expect([notice(root), q(root, '.ex-copy-bar-done').style.width]).toEqual(['Copying… 35%', '35%']);
        defined(answer, 'the question')(all);
        await written(told);
        expect(notice(root)).toBe('Copied 5,000 cells.');
    });

    it('ADR-0980 CP-43: a paste made while a copy is written waits for it and pastes what it wrote; an Escape then cancels both', async () => {
        const pasted: GridPasteIntent[] = [];
        const { root, told, refusals } = await wholeGrid(15_000, { pasteMaySpill: true, onPaste: intent => { pasted.push(intent); } });
        told.holdParts();
        copy(root);
        await painted();
        press(root, 10, rowY(0));
        await painted();
        paste(root, 'what the clipboard held before');
        press(root, 10, rowY(5));
        await painted();
        expect(pasted).toEqual([]);
        told.letPartsRun();
        await written(told);
        expect(refusals).toEqual([]);
        expect(pasted.map(({ plan, values }) => [plan.targets.map(({ topRow, rowCount }) => [topRow, rowCount]), values.at(-1)])).toEqual([[[[0, 15_000]], ['Book-14999', '14999000']]]);
        // What was pressed meanwhile is taken after it.
        expect(q(root, '.ex-focus').getAttribute('style')).toContain('120px');

        key(root, 'a', { ctrlKey: true });
        await painted();
        told.holdParts();
        copy(root);
        await painted();
        paste(root, 'what the clipboard held before');
        key(root, 'Escape');
        told.letPartsRun();
        await settle();
        await painted();
        expect([pasted.length, told.clipboard.length, refusals]).toEqual([1, 1, [{ kind: 'paste', reason: 'cancelled' }]]);
        expect(notice(root)).toBe('The copy was cancelled. The clipboard holds what it held before.');
    });

    it('ADR-0980 CP-44: where a Consumer answers both ways, copyAnswer answers a copy of up to 20,000 cells and copyAnswerAsync a larger one, whose tell moves the bar', async () => {
        const asked: string[] = [];
        let tell: ((share: number) => void) | undefined;
        let answer: ((answer: GridCopyAnswer) => void) | undefined;
        let signal: AbortSignal | undefined;
        const { root, told } = await wholeGrid(20_000, {
            copyAnswer: () => {
                asked.push('at once');
                return { kind: 'write', text: 'small', html: '<table></table>' };
            },
            copyAnswerAsync: (_request, given, telling) => new Promise(resolve => {
                asked.push('later');
                [signal, tell, answer] = [given, telling, resolve];
            }),
        });
        copy(root);
        await painted();
        defined(tell, 'the ear of the answer')(0.45);
        expect([asked, notice(root)]).toEqual([['later'], 'Copying… 45%']);
        expect(() => { defined(tell, 'the ear of the answer')(1.5); }).toThrow(RangeError);
        key(root, 'Escape');
        expect(defined(signal, 'the signal').aborted).toBe(true);
        defined(answer, 'the question')({ kind: 'write', text: 'large', html: '<table></table>' });
        await settle();
        expect(told.clipboard).toEqual([]);

        press(root, 10, rowY(0));
        await painted();
        expect([copy(root).get('text/plain'), asked]).toEqual(['small', ['later', 'at once']]);
    });

    it('ADR-0980: a newer copy takes the screen from the one it supersedes, and a grid destroyed says nothing more', async () => {
        const { root, told } = await wholeGrid(20_000);
        told.holdParts();
        copy(root);
        await painted();
        press(root, 10, rowY(0));
        await painted();
        copy(root);
        await painted();
        expect([notice(root), ...busy(root)]).toEqual([undefined, false, null]);
        told.letPartsRun();
        await settle();
        expect([told.clipboard, notice(root)]).toEqual([[], undefined]);
    });

    it('ADR-0203: its words are commandLabel\'s to replace, and the Japanese table has each of them', async () => {
        const { root } = await wholeGrid(20_000, { commandLabel: japaneseGridWords });
        copy(root);
        await painted();
        expect(cancelButton(root).textContent).toBe('中止Esc');
        for (const id of Object.values(copyNoticeLabelIds)) expect(japaneseGridWords(id)).toBeDefined();
    });
});
