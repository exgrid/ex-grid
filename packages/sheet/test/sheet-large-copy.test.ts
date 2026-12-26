// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Large Copy of a Sheet (ADR-0980). One column whole is copied, a part at a time, of the
// Sheet as it stood when the copy was asked for, and a paste of it back into the Sheet carries its Entries.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CellAddress, Culture, SheetEdit, SheetSize, Workbook } from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';

const mounted: SheetHandle[] = [];

interface Copied { readonly text: string; readonly html: string }

/** What the browser's clipboard was written, oldest first. */
let writes: Promise<Copied>[] = [];

/** A flavour the grid promised the clipboard. */
type Flavours = Readonly<Record<string, Promise<Blob>>>;

beforeEach(() => {
    writes = [];
    vi.stubGlobal('ClipboardItem', class {
        readonly flavours: Flavours;
        constructor(flavours: Flavours) { this.flavours = flavours; }
    });
    vi.spyOn(navigator.clipboard, 'write').mockImplementation(items => {
        const [item] = items as unknown as readonly { readonly flavours: Flavours }[];
        const read = async (type: string): Promise<string> => {
            const blob = await item?.flavours[type];
            if (blob === undefined) throw new Error(`The grid promised no ${type}.`);
            return blob.text();
        };
        const both = Promise.all([read('text/plain'), read('text/html')]).then(([text, html]) => ({ text, html }));
        const settled = both.then(() => undefined);
        writes.push(both);
        return settled;
    });
});

afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

/** A Sheet of `size` with a Formula in each of its first `rows` rows, in column A. */
async function sheetOf(rows: number, size = SheetSize.excel): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle }> {
    const workbook = new Workbook(Culture.of('en-US'), ['Sheet1'], size);
    workbook.do('Sheet1', SheetEdit.enterMany(Array.from({ length: rows }, (_, row) => [new CellAddress(row, 0), `=${row + 1}*2`] as const)));
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, { viewportWidth: 600, viewportHeight: 400, document: workbook.toDocument() });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    return { element, sheet };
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
    Object.defineProperty(event, 'clipboardData', { value: {
        getData: (type: string): string => data.get(type) ?? '', // oxlint-disable-line ex-grid/no-stand-in-default -- a clipboard answers the empty string for a type it does not hold
        setData: (type: string, value: string): void => { data.set(type, value); },
    } });
    target.dispatchEvent(event);
}

const noticeOf = (element: HTMLElement): string | undefined => element.querySelector('.ex-copy-notice-words')?.textContent ?? undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- no notice reads as missing, which the expectation names

/** The column of the active cell selected, by its key. */
function selectColumn(element: HTMLElement): void {
    element.querySelector<HTMLElement>('.ex-scroller')?.focus();
    key(' ', { ctrlKey: true });
}

/** A Sheet a copy of one column of which is a Large Copy, and no more than that. */
const short = new SheetSize(25_000, 5);

async function copied(count = 1): Promise<Copied> {
    await vi.waitFor(() => { expect(writes).toHaveLength(count); }, { timeout: 20_000 });
    const last = writes[count - 1];
    if (last === undefined) throw new Error('Nothing was written.');
    return last;
}

describe('a Large Copy of a Sheet (ADR-0980)', () => {
    it('CP-46: one column whole is copied, however little it holds', async () => {
        const { element } = await sheetOf(3);
        selectColumn(element);
        const during = new Map<string, string>();
        clipboard('copy', during);
        // More cells than one task writes: the event itself carries nothing.
        expect(during.size).toBe(0);
        const { text } = await copied();
        const lines = text.split('\r\n');
        expect(lines.slice(0, 5)).toEqual(['2', '4', '6', '', '']);
        expect(lines.length).toBeGreaterThanOrEqual(SheetSize.excel.rows);
        await vi.waitFor(() => { expect(noticeOf(element)).toBe('Copied 1,048,576 cells.'); });
    }, 60_000);

    it('CP-46: two columns whole are more than one copy carries, and are refused in words', async () => {
        const { element } = await sheetOf(3);
        selectColumn(element);
        key('ArrowRight', { shiftKey: true });
        clipboard('copy', new Map());
        await vi.waitFor(() => { expect(element.querySelector('.ex-sheet-notice')?.textContent).toMatch(/^Nothing was copied/u); });
        expect(writes).toHaveLength(0);
    });

    it('CP-46: what is copied is the Sheet as it stood when the copy was asked for, though it is edited meanwhile', async () => {
        const { element, sheet } = await sheetOf(25_000, short);
        selectColumn(element);
        clipboard('copy', new Map());
        expect(noticeOf(element)).toMatch(/^Copying…/u);
        sheet.workbook.do('Sheet1', SheetEdit.enter(new CellAddress(24_999, 0), 'edited'));
        const { text } = await copied();
        expect(text.split('\r\n')[24_999]).toBe('50000');
        expect(sheet.workbook.shown.getEntryText(new CellAddress(24_999, 0))).toBe('edited');
    }, 60_000);

    it('CP-46: a Large Copy pasted back into the Sheet carries its Entries, as a small one does', async () => {
        const { element, sheet } = await sheetOf(25_000, short);
        selectColumn(element);
        clipboard('copy', new Map());
        const { text, html } = await copied();
        key('ArrowRight');
        clipboard('paste', new Map([['text/plain', text], ['text/html', html]]));
        await vi.waitFor(() => { expect(sheet.workbook.shown.getEntryText(new CellAddress(24_999, 1))).toBe('=25000*2'); }, { timeout: 20_000 });
    }, 60_000);

    it('CP-46: an Escape cancels it, and the Sheet stands', async () => {
        const { element, sheet } = await sheetOf(3);
        selectColumn(element);
        clipboard('copy', new Map());
        const first = writes[0];
        key('Escape');
        await expect(first).rejects.toThrow('The copy was refused.');
        await vi.waitFor(() => { expect(noticeOf(element)).toMatch(/^The copy was cancelled\./u); });
        expect(sheet.workbook.shown.getValue(new CellAddress(2, 0))?.toString()).toBe('6');
    });
});
