// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): what ExSheet shows of the cells of a file the engine does not read (ADR-0835). Which
// cells are marked, and what their Values do, are the shared cases' (tests/cases/sheet/unread-cells.json); here, the
// Cell State each mark is painted in, the sentence at the cell the Focus stands on, and the cell's own text given back.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CellAddress, SheetEdit, WorkbookDocument } from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';

const mounted: SheetHandle[] = [];

afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
});

const otherWorkbook = { reason: 'otherWorkbook', values: [[{ number: 10 }]] };

function documentOf(cells: readonly object[]): WorkbookDocument {
    return WorkbookDocument.fromJson(JSON.stringify({ version: 19, culture: 'en-US', name: 'Sheet1', cells }));
}

async function sheetOf(cells: readonly object[], japanese = false): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle }> {
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, { locale: 'en-US', viewportWidth: 600, viewportHeight: 400, showRowHeadings: false, japanese, document: documentOf(cells) });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    return { element, sheet };
}

function cellAt(element: HTMLElement, column: number): Element {
    const cell = element.querySelector(`.ex-viewport > .ex-rows > .ex-row [aria-colindex="${String(column + 1)}"]`);
    if (cell === null) throw new Error(`Row 1 draws no cell at column ${String(column)}.`);
    return cell;
}

/** The Cell States painted on row 1's first `count` cells, by the class the grid gives each. */
const statesOf = (element: HTMLElement, count: number): string[] => Array.from({ length: count }, (_, column) =>
    [...cellAt(element, column).classList].filter(name => name.startsWith('ex-state-')).join(' '));

function press(element: HTMLElement, column: number): void {
    const viewport = element.querySelector<HTMLElement>('.ex-viewport');
    if (viewport === null) throw new Error('The grid has no viewport.');
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
        Object.defineProperty(event, 'offsetX', { value: (column * 99) + 20 });
        Object.defineProperty(event, 'offsetY', { value: 5 });
        viewport.dispatchEvent(event);
        if (type === 'mousedown' && !event.defaultPrevented) element.querySelector<HTMLElement>('.ex-scroller')?.focus();
    }
}

function key(name: string): void {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
}

/** Puts the Focus on row 1's cell at `column`, and waits for its message to say `words`, as a description. */
async function says(element: HTMLElement, column: number, words: string): Promise<void> {
    press(element, column);
    await vi.waitFor(() => {
        const message = element.querySelector('.ex-message');
        expect(message?.textContent).toBe(words);
        expect(message?.classList.contains('ex-message-error')).toBe(false);
    });
}

describe('ExSheet over the cells of a file it does not read (ADR-0835)', () => {
    it('ADR-0835 §8 (SH-244): an Unread Cell and what is computed from it wear Stale, a Number Format not read wears Missing, and no other cell is marked', async () => {
        const { element } = await sheetOf([
            { at: 'A1', number: 2 }, { at: 'B1', formula: '=[1]Rates!B2*A1', unread: otherWorkbook }, { at: 'C1', formula: '=B1+1' },
            { at: 'D1', number: 5, unreadFormat: '[Color10]0.00' }, { at: 'E1', formula: '=A1*2' },
        ]);
        expect(statesOf(element, 5)).toEqual(['', 'ex-state-stale', 'ex-state-stale', 'ex-state-missing', '']);
        expect(cellAt(element, 1).textContent).toBe('10');
    });

    it('ADR-0835 §8 (SH-244): the cell the Focus stands on says why, in a description and not as an error', async () => {
        const { element } = await sheetOf([
            { at: 'A1', formula: '=[1]Rates!B2', unread: otherWorkbook }, { at: 'B1', formula: '=A1+1' }, { at: 'C1', number: 5, unreadFormat: '[Color10]0.00' },
        ]);
        await says(element, 0,
            'This formula reads another workbook, which ExSheet does not open. The cell shows the value saved in the file, which does not change when other cells do.');
        await says(element, 1,
            'This is computed from a value saved in the file for a formula ExSheet cannot compute, which does not change when other cells do.');
        await says(element, 2, 'ExSheet cannot read the number format [Color10]0.00, so the number is shown as General.');
    });

    it('ADR-0835 §8 (SH-244): on a Sheet with a Note, and with cells a Board marks, the marks stay and each message is said', async () => {
        const { element, sheet } = await sheetOf([
            { at: 'A1', formula: '=[1]Rates!B2', unread: otherWorkbook }, { at: 'B1', formula: '=A1+1' }, { at: 'C1', number: 5 },
        ]);
        sheet.do(SheetEdit.annotate(CellAddress.parse('A1'), { kind: 'note', author: 'Ada', text: 'Ask Tokyo.' }));
        await vi.waitFor(() => { expect(statesOf(element, 3)).toEqual(['ex-state-stale', 'ex-state-stale', '']); });
        sheet.markCells([{ sheet: 'Sheet1', at: 'B1', message: 'Was 40' }, { sheet: 'Sheet1', at: 'C1', message: 'Was 6' }]);
        await vi.waitFor(() => { expect(statesOf(element, 3)).toEqual(['ex-state-stale', 'ex-state-stale', 'ex-state-modified']); });
        const why = 'This formula reads another workbook, which ExSheet does not open. The cell shows the value saved in the file, which does not change when other cells do.';
        await says(element, 0, `Ask Tokyo.\n\n${why}`);
        await says(element, 1, 'This is computed from a value saved in the file for a formula ExSheet cannot compute, which does not change when other cells do.\n\nWas 40');
    });

    it('ADR-0835 §8 (SH-244): it says so in Japanese, and where the file saved no Value', async () => {
        const { element } = await sheetOf([{ at: 'A1', formula: '=NOSUCH(1)', unread: { reason: 'formula', values: [[{}]] } }], true);
        await says(element, 0, 'ExSheet はこの数式を読み取れません。ファイルには値が保存されていません。');
    });

    it('ADR-0835 §1 (SH-237): an Unread Cell\'s own text committed as it was leaves the cell as it is, and any other it cannot read is refused', async () => {
        const { element, sheet } = await sheetOf([{ at: 'A1', formula: '=[1]Rates!B2', unread: otherWorkbook }]);
        const editor = (): HTMLInputElement | null => element.querySelector<HTMLInputElement>('input.ex-editor:not(.ex-formula-bar-text)');
        const edit = async (typed?: string): Promise<void> => {
            press(element, 0);
            key('F2');
            const field = await vi.waitFor(() => {
                const found = editor();
                if (found === null) throw new Error('No editor opened.');
                return found;
            });
            expect(field.value).toBe('=[1]Rates!B2');
            if (typed !== undefined) {
                field.value = typed;
                field.dispatchEvent(new Event('input', { bubbles: true }));
            }
            key('Enter');
        };
        await edit();
        await vi.waitFor(() => { expect(editor()).toBeNull(); });
        expect(statesOf(element, 1)).toEqual(['ex-state-stale']);
        expect(sheet.workbook.toDocument().toJson()).toContain('"unread"');
        await edit('=[1]Rates!B3');
        await vi.waitFor(() => { expect(element.querySelector('.ex-message-error')).not.toBeNull(); });
        expect(editor()).not.toBeNull();
    });

    it('ADR-0835 §8 (SH-244): Format Cells opens over a Number Format it does not read as Custom, and changes nothing when nothing is chosen', async () => {
        const { element, sheet } = await sheetOf([{ at: 'A1', number: 5, unreadFormat: '[Color10]0.00' }]);
        press(element, 0);
        await vi.waitFor(() => { expect(sheet.openFormatCells()).toBe(true); });
        const panel = await vi.waitFor(() => {
            const found = element.querySelector<HTMLElement>('.ex-popover');
            if (found === null) throw new Error('Format Cells did not open.');
            return found;
        });
        const ok = [...panel.querySelectorAll('button')].find(button => button.textContent.trim() === 'OK');
        if (ok === undefined) throw new Error('Format Cells offers no OK.');
        ok.click();
        expect(sheet.workbook.toDocument().toJson()).toContain('[Color10]0.00');
    });
});
