// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a write over more cells than one edit writes, as ExSheet says its refusal (ADR-0050 item
// 10's note of 2026-12-26). How many are too many is the engine's, judged by the shared cases (cells-written.json,
// clipboard.json and fill.json of tests/cases/sheet); here, that every key which writes the whole Selection is refused at
// once over Ctrl+A, that the notice says so in the user's language, and that the Sheet and its Selection stand.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CellAddress, Culture, SheetEdit, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';

const mounted: SheetHandle[] = [];

afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
});

/** A Sheet holding 1 in A1, 2 in B1 and a Formula over them in A2. */
function documentIn(culture: string): WorkbookDocument {
    const workbook = new Workbook(Culture.of(culture));
    for (const [address, typed] of [['A1', '1'], ['B1', '2'], ['A2', '=A1+B1']] as const) workbook.do('Sheet1', SheetEdit.enter(CellAddress.parse(address), typed));
    return workbook.toDocument();
}

async function sheetOf(options: SheetOptions = {}, culture = 'en-US'): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle }> {
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, { viewportWidth: 600, viewportHeight: 400, document: documentIn(culture), ...options });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    return { element, sheet };
}

const noticeOf = (element: HTMLElement): string | undefined => element.querySelector('.ex-sheet-notice')?.textContent ?? undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- no notice reads as missing, which the expectation names
const held = (sheet: SheetHandle): string[] => ['A1', 'B1', 'A2', 'B2', 'XFD1048576'].map(address => sheet.workbook.shown.getEntryText(CellAddress.parse(address)));
const asOpened = ['1', '2', '=A1+B1', '', ''];

/** The cell A1 pressed. */
function pressFirst(element: HTMLElement): void {
    const viewport = element.querySelector<HTMLElement>('.ex-viewport');
    if (viewport === null) throw new Error('The grid has no viewport.');
    const headingPx = element.querySelector<HTMLElement>('.ex-row-heading')?.style.width;
    if (headingPx === undefined) throw new Error('The grid paints no Row Heading.');
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
        Object.defineProperty(event, 'offsetX', { value: Number.parseFloat(headingPx) + 20 });
        Object.defineProperty(event, 'offsetY', { value: 5 });
        viewport.dispatchEvent(event);
        if (type === 'mousedown' && !event.defaultPrevented) element.querySelector<HTMLElement>('.ex-scroller')?.focus();
    }
}

function key(name: string, init: KeyboardEventInit = {}): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

/** The browser's `command` on the keyboard's element, writing to `data` or reading from it. */
function clipboard(command: 'copy' | 'paste', data: Map<string, string>): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const event = new Event(command, { bubbles: true, cancelable: true });
    const clipboardData = {
        getData: (type: string): string => data.get(type) ?? '', // oxlint-disable-line ex-grid/no-stand-in-default -- a clipboard answers the empty string for a type it does not hold
        setData: (type: string, value: string): void => { data.set(type, value); },
    };
    Object.defineProperty(event, 'clipboardData', { value: clipboardData });
    target.dispatchEvent(event);
}

const tooMany = 'Nothing was changed: one edit writes at most 1,048,576 cells, and this would write more. Select fewer cells.';

describe('a write over more cells than one edit writes (ADR-0050 item 10)', () => {
    it.each([
        ['a cell of the Sheet\'s own', undefined],
        ['one value of another program\'s table', '<table><tr><td>5</td></tr></table>'],
    ] as const)('SH-260: %s pasted over Ctrl+A changes nothing and says why, and the Selection stands', async (_what, html) => {
        const { element, sheet } = await sheetOf();
        pressFirst(element);
        const data = new Map<string, string>();
        if (html === undefined) clipboard('copy', data);
        else data.set('text/html', html).set('text/plain', '5');
        key('a', { ctrlKey: true });
        clipboard('paste', data);
        await vi.waitFor(() => { expect(noticeOf(element)).toBe(tooMany); });
        expect([held(sheet), sheet.canUndo]).toEqual([asOpened, false]);
        // The whole Sheet is still selected: Delete clears all of it.
        key('Delete');
        await vi.waitFor(() => { expect(held(sheet)).toEqual(['', '', '', '', '']); });
    });

    it('SH-260: a text entered into Ctrl+A with Ctrl+Enter changes nothing and says why', async () => {
        const { element, sheet } = await sheetOf();
        pressFirst(element);
        key('a', { ctrlKey: true });
        key('7');
        await vi.waitFor(() => { expect(sheet.isEditing).toBe(true); });
        key('Enter', { ctrlKey: true });
        await vi.waitFor(() => { expect(noticeOf(element)).toBe(tooMany); });
        expect([held(sheet), sheet.canUndo]).toEqual([asOpened, false]);
    });

    it('SH-260: Ctrl+D over Ctrl+A changes nothing and says why, where two columns hold something', async () => {
        const { element, sheet } = await sheetOf();
        pressFirst(element);
        key('a', { ctrlKey: true });
        key('d', { ctrlKey: true });
        await vi.waitFor(() => { expect(noticeOf(element)).toBe(tooMany); });
        expect([held(sheet), sheet.canUndo]).toEqual([asOpened, false]);
    });

    it('SH-260: a refusal of the key pressed right behind Ctrl+A stands once the grid has told the Sheet of Ctrl+A, and goes with the next move', async () => {
        const told: string[] = [];
        const { element } = await sheetOf({ onSelectionChanged: selection => { told.push(`${String(selection.ranges[0]?.columnCount)} ${String(noticeOf(element))}`); } });
        pressFirst(element);
        await vi.waitFor(() => { expect(told).toEqual(['1 ']); });
        // One task: the grid paints Ctrl+A, and tells of it, only once both keys are heard.
        key('a', { ctrlKey: true });
        clipboard('paste', new Map([['text/html', '<table><tr><td>5</td></tr></table>'], ['text/plain', '5']]));
        await vi.waitFor(() => { expect(told).toHaveLength(2); });
        expect([told[1], noticeOf(element)]).toEqual([`16384 ${tooMany}`, tooMany]);
        pressFirst(element);
        await vi.waitFor(() => { expect(noticeOf(element)).toBe(''); });
    });

    it.each([
        [false, 'Nothing was changed: that is more than the Sheet reads at once. Use a smaller block.'],
        [true, '何も変更されませんでした: 一度に読み込める量を超えています。より小さな範囲を使ってください。'],
    ])('ADR-0035: Ctrl+R over Ctrl+A, whose left column is more than a fill reads, is refused in words that name no clipboard (japanese: %s)', async (japanese, words) => {
        const { element, sheet } = await sheetOf({ japanese });
        pressFirst(element);
        key('a', { ctrlKey: true });
        key('r', { ctrlKey: true });
        await vi.waitFor(() => { expect(noticeOf(element)).toBe(words); });
        expect([held(sheet), sheet.canUndo]).toEqual([asOpened, false]);
    });

    it.each([
        ['ja-JP', '何も変更されませんでした: 1 回の操作で書き込めるのは 1,048,576 個のセルまでですが、これはそれを超えます。選択するセルを減らしてください。'],
        ['de-DE', 'Nothing was changed: one edit writes at most 1.048.576 cells, and this would write more. Select fewer cells.'],
    ] as const)('SH-260: under %s the number is written as the Sheet writes one', async (culture, words) => {
        const { element } = await sheetOf(culture === 'ja-JP' ? { japanese: true } : {}, culture);
        pressFirst(element);
        key('a', { ctrlKey: true });
        clipboard('paste', new Map([['text/html', '<table><tr><td>5</td></tr></table>'], ['text/plain', '5']]));
        await vi.waitFor(() => { expect(noticeOf(element)).toBe(words); });
    });
});
