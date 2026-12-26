// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Sheet's Notes and Comment Threads as the user reaches them (ADR-0776 sections 3 to 5). How an edit
// carries one and what the document records is the shared cases' (tests/cases/sheet/annotation.json); here, the mark and the
// text beside the cell, the two panels, the keys, the menus, and what is refused.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CellAddress, CellRange, Culture, DataValidation, SheetEdit, Workbook, type CellAnnotation, type CellComment, type CommentThread, type WorkbookDocument,
} from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import type { SheetOptions } from '../src/sheet-options';
import { annotationMessage, annotationStep, momentText } from '../src/sheet-annotations';
import { sheetWords } from '../src/sheet-words';

const mounted: SheetHandle[] = [];

afterEach(() => {
    vi.useRealTimers();
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
});

const at = (address: string): CellAddress => CellRange.parse(address).first;
const posted = '2026-12-24T01:30:00Z';
const said = (name: string, text: string, when = posted): CellComment => ({ author: { name }, posted: when, text });
const thread = (...comments: readonly CellComment[]): CommentThread => ({ kind: 'thread', resolved: false, comments });
const note = (text: string, author = 'Ada'): CellAnnotation => ({ kind: 'note', author, text });

function workbookOf(annotations: Readonly<Record<string, CellAnnotation>>, protect = false, more: readonly SheetEdit[] = []): WorkbookDocument {
    const workbook = new Workbook(Culture.of('en-US'));
    for (const edit of more) workbook.do('Sheet1', edit);
    workbook.do('Sheet1', SheetEdit.enter(at('A1'), '1'));
    for (const [address, annotation] of Object.entries(annotations)) workbook.do('Sheet1', SheetEdit.annotate(at(address), annotation));
    if (protect) workbook.protect('Sheet1');
    return workbook.toDocument();
}

async function sheetOf(opened: WorkbookDocument, options: SheetOptions = {}): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle }> {
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, {
        locale: 'en-US', viewportWidth: 600, viewportHeight: 400, showToolbar: true, toolbar: [{ label: 'Review', items: ['comments'] }], timeZone: 'Asia/Tokyo',
        commentAuthor: { name: 'Ada' }, document: opened, ...options,
    });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-viewport > .ex-rows > .ex-row')).not.toBeNull(); });
    sheet.focus();
    key('Home', { ctrlKey: true });
    return { element, sheet };
}

/** A key as the browser sends it where the keyboard is. */
function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
}
const openNote = (): KeyboardEvent => key('F2', { shiftKey: true });
const openThread = (): KeyboardEvent => key('F2', { shiftKey: true, ctrlKey: true });

const wait = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, 400); });
const settled = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, 60); });
const annotationAt = (sheet: SheetHandle, address: string): CellAnnotation | undefined => sheet.workbook.shown.annotationAt(at(address));
const noticeOf = (element: HTMLElement): string | null | undefined => element.querySelector('.ex-sheet-notice')?.textContent;
const messageOf = (element: HTMLElement): string | null | undefined => element.querySelector<HTMLElement>('.ex-message')?.textContent;
const panelOf = (element: HTMLElement): HTMLElement | null => element.querySelector<HTMLElement>('.ex-popover .ex-sheet-annotation');
const refusalOf = (element: HTMLElement): string | null | undefined => panelOf(element)?.querySelector('.ex-sheet-rule-refusal')?.textContent;
const buttonsOf = (element: HTMLElement): string[] => [...element.querySelectorAll<HTMLButtonElement>('.ex-popover .ex-popover-actions button')].map(each => each.textContent);
const cell = (element: HTMLElement, row: number, column: number): Element | undefined =>
    element.querySelectorAll('.ex-viewport > .ex-rows > .ex-row')[row]?.querySelectorAll('.ex-cell')[column];

/** The field shown, which `text` is typed into where one is given. */
function field(element: HTMLElement, text?: string): HTMLTextAreaElement {
    const found = [...element.querySelectorAll<HTMLTextAreaElement>('.ex-popover textarea')].find(each => !each.hasAttribute('hidden'));
    if (found === undefined) throw new Error('The panel has no field.');
    if (text !== undefined) {
        found.value = text;
        found.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return found;
}
function press(element: HTMLElement, words: string): void {
    const found = [...element.querySelectorAll<HTMLButtonElement>('.ex-popover button')].find(each => each.textContent === words);
    if (found === undefined) throw new Error(`The popover has no ${words} button.`);
    found.click();
}
function choose(element: HTMLElement, choice: string): void {
    const item = [...element.querySelectorAll<HTMLElement>('.ex-sheet-toolbar button')].find(each => each.textContent.includes('Comments'));
    if (item === undefined) throw new Error('The toolbar has no Comments item.');
    item.click();
    press(element, choice);
}

describe('what a cell with an Annotation shows', () => {
    it('SH-171, ADR-0776: a Note is marked red, a thread purple and a resolved one grey, each told with the Value in the Sheet\'s words', async () => {
        const resolved: CommentThread = { ...thread(said('Bo', 'Done.')), resolved: true };
        const { element, sheet } = await sheetOf(workbookOf({ A1: note('Look.'), B1: thread(said('Bo', 'Why?')), C1: resolved }));
        const marks = (): (string | null | undefined)[][] => [0, 1, 2, 3].map(column => {
            const drawn = cell(element, 0, column);
            return [drawn?.querySelector<HTMLElement>('.ex-cell-mark')?.style.getPropertyValue('--ex-cell-mark-color'), drawn?.getAttribute('aria-label')];
        });
        await vi.waitFor(() => { expect(marks()).toEqual([['#e01e1e', '1, has a note'], ['#7b3fc4', 'has a comment'], ['#8a8a8a', 'has a resolved comment'], [undefined, null]]); });
        sheet.do(SheetEdit.clearAnnotations([CellRange.parse('A1:B1')]));
        await vi.waitFor(() => { expect(marks().map(([, label]) => label)).toEqual([null, null, 'has a resolved comment', null]); });
        sheet.undo();
        await vi.waitFor(() => { expect(marks()[0]).toEqual(['#e01e1e', '1, has a note']); });
    });

    it('SH-171, ADR-0776: the Focus shows a Note\'s text, and a thread\'s authors, moments in the Sheet\'s zone and texts in turn', async () => {
        const { element } = await sheetOf(workbookOf({ A1: note('Look at\nthis.'), A2: thread(said('Bo', 'Why?'), said('Ada', 'Rounded.', '2026-12-24T02:05:09.123Z')) }));
        await wait();
        expect(messageOf(element)).toBe('Look at\nthis.');
        key('ArrowDown');
        await wait();
        expect(messageOf(element)).toBe('Bo, 12/24/2026 10:30\nWhy?\n\nAda, 12/24/2026 11:05\nRounded.');
        key('ArrowDown');
        await wait();
        expect(messageOf(element)).toBeUndefined();
    });

    it('SH-171, ADR-0776: a Data Validation\'s words come before the Annotation\'s', async () => {
        const nights = DataValidation.of([CellRange.parse('A1')], { kind: 'whole', operator: 'greaterThan', first: '=0' }, { inputMessage: { title: 'Nights', text: '1 or more.' } });
        const { element } = await sheetOf(workbookOf({ A1: note('Ask Bo.') }, false, [SheetEdit.setDataValidation(nights)]));
        await wait();
        expect(messageOf(element)).toBe('Nights\n1 or more.\n\nAsk Bo.');
    });

    it('ADR-0776: a long text is cut after 12 lines or 600 characters, never through a character, and says which key shows the rest', () => {
        const words = sheetWords();
        const message = (annotation: CellAnnotation): string => annotationMessage(annotation, words, () => 'now');
        const lines = Array.from({ length: 14 }, (_, line) => `line ${String(line + 1)}`);
        expect(message(note(lines.slice(0, 12).join('\n')))).toBe(lines.slice(0, 12).join('\n'));
        expect(message(note(lines.join('\n')))).toBe(`${lines.slice(0, 12).join('\n')}…\nPress Shift+F2 to read the rest.`);
        expect(message(note('x'.repeat(600)))).toBe('x'.repeat(600));
        expect(message(note(`${'x'.repeat(599)}😀`))).toBe(`${'x'.repeat(599)}…\nPress Shift+F2 to read the rest.`);
        expect(message(thread(said('Bo', 'x'.repeat(700))))).toBe(`Bo, now\n${'x'.repeat(592)}…\nPress Ctrl+Shift+F2 to read the rest.`);
        expect(message({ ...thread(said('Bo', 'Fine.')), resolved: true })).toBe('Resolved\n\nBo, now\nFine.');
    });

    it('ADR-0776: a moment is written as the culture writes a date and a time, in UTC and saying so where no zone is known', () => {
        expect(['en-US', 'ja-JP', 'de-DE'].map(name => momentText(posted, 'Asia/Tokyo', Culture.of(name)))).toEqual(['12/24/2026 10:30', '2026/12/24 10:30', '24.12.2026 10:30']);
        expect(momentText(posted, undefined, Culture.of('en-US'))).toBe('12/24/2026 1:30 UTC');
        expect(momentText('1899-01-02T00:00:00Z', 'Asia/Tokyo', Culture.of('en-US'))).toBe('1899-01-02T00:00:00Z');
    });
});

describe('a Note written in its panel', () => {
    it('SH-172, ADR-0776: Shift+F2 opens a new one beginning with the author\'s name, OK writes it as one step, and Ctrl+Z takes it back', async () => {
        const { element, sheet } = await sheetOf(workbookOf({}));
        expect(openNote().defaultPrevented).toBe(true);
        expect([document.activeElement, field(element).value, field(element).selectionStart]).toEqual([field(element), 'Ada:\n', 5]);
        expect(element.querySelector('.ex-popover')?.getAttribute('aria-label')).toBe('Note on A1');
        press(element, 'OK');
        expect(refusalOf(element)).toBe('Type a text first.');
        field(element, 'Ada:\nFrom the desk.');
        expect(refusalOf(element)).toBe('');
        key('Enter', { ctrlKey: true });
        expect([annotationAt(sheet, 'A1'), panelOf(element)]).toEqual([{ kind: 'note', author: 'Ada', text: 'Ada:\nFrom the desk.' }, null]);
        await settled();
        key('z', { ctrlKey: true });
        expect(annotationAt(sheet, 'A1')).toBeUndefined();
    });

    it('SH-172, ADR-0776: one there already opens on its text and keeps its author; the text unchanged is no step, and Escape changes nothing', async () => {
        const { element, sheet } = await sheetOf(workbookOf({ A1: note('Look.', 'Bo') }));
        openNote();
        field(element, 'Something else');
        key('Escape');
        expect([annotationAt(sheet, 'A1'), panelOf(element)]).toEqual([note('Look.', 'Bo'), null]);
        openThread();
        expect(field(element).value).toBe('Look.');
        press(element, 'OK');
        expect(sheet.canUndo).toBe(false);
        openNote();
        field(element, 'Look again.');
        press(element, 'OK');
        expect([annotationAt(sheet, 'A1'), sheet.canUndo]).toEqual([note('Look again.', 'Bo'), true]);
    });

    it('SH-172, ADR-0776: with nobody named a new Note is empty and signed Author, in the Sheet\'s language', async () => {
        const { element, sheet } = await sheetOf(workbookOf({}), { commentAuthor: undefined, japanese: true });
        openNote();
        expect(field(element).value).toBe('');
        field(element, '確認済み');
        press(element, 'OK');
        expect(annotationAt(sheet, 'A1')).toEqual({ kind: 'note', author: '作成者', text: '確認済み' });
    });

    it('SH-172, ADR-0776: a cell whose Annotation changed under the panel keeps what it has now, and the panel says so', async () => {
        const { element, sheet } = await sheetOf(workbookOf({ A1: note('Look.') }));
        openNote();
        sheet.do(SheetEdit.annotate(at('A1'), note('Another.')));
        field(element, 'Mine.');
        press(element, 'OK');
        expect([annotationAt(sheet, 'A1'), refusalOf(element)]).toEqual([note('Another.'), sheetWords().annotationRefused('changed')]);
    });
});

describe('a Comment Thread in its panel', () => {
    it('SH-173, ADR-0776: Ctrl+Shift+F2 begins one with the author, the account and the browser\'s moment, and a reply joins it', async () => {
        const ada = { name: 'Ada', userId: 'ada@example.com', providerId: 'AD' };
        const { element, sheet } = await sheetOf(workbookOf({}), { commentAuthor: ada });
        vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T03:00:00.5Z') });
        openThread();
        expect([field(element).getAttribute('aria-label'), buttonsOf(element)]).toEqual(['Comment', ['Post', 'Cancel']]);
        press(element, 'Post');
        expect(refusalOf(element)).toBe('Type a text first.');
        field(element, 'Why is this 1?');
        key('Enter', { ctrlKey: true });
        const first = { author: ada, posted: '2026-12-24T03:00:00.5Z', text: 'Why is this 1?' };
        expect([annotationAt(sheet, 'A1'), panelOf(element)]).toEqual([thread(first), null]);
        vi.useRealTimers();
        await settled();
        openThread();
        expect([field(element).getAttribute('aria-label'), buttonsOf(element), document.activeElement]).toEqual(['Reply', ['Resolve Thread', 'Delete Thread', 'Post', 'Cancel'], field(element)]);
        expect(element.querySelector('.ex-sheet-comments')?.textContent).toBe('Ada12/24/2026 12:00EditWhy is this 1?');
        field(element, 'Rounded.');
        press(element, 'Post');
        const now = annotationAt(sheet, 'A1');
        expect(now?.kind === 'thread' ? now.comments.map(({ text }) => text) : now).toEqual(['Why is this 1?', 'Rounded.']);
    });

    it('SH-173, ADR-0776: a Comment of the reader\'s own is changed in its place, where Escape and Cancel go back to the thread', async () => {
        const { element, sheet } = await sheetOf(workbookOf({ A1: thread(said('Bo', 'Why?'), said('Ada', 'Ronded.')) }));
        openThread();
        expect([...element.querySelectorAll('.ex-sheet-comment button')].map(each => each.getAttribute('aria-label'))).toEqual(['Edit, 12/24/2026 10:30']);
        field(element, 'half a reply');
        press(element, 'Edit');
        expect([field(element).value, document.activeElement, buttonsOf(element)]).toEqual(['Ronded.', field(element), ['Save', 'Cancel']]);
        key('Escape');
        expect([field(element).value, document.activeElement]).toEqual(['half a reply', field(element)]);
        press(element, 'Edit');
        press(element, 'Cancel');
        expect(field(element).value).toBe('half a reply');
        press(element, 'Edit');
        field(element, 'Rounded.');
        key('Enter', { ctrlKey: true });
        expect(annotationAt(sheet, 'A1')).toEqual(thread(said('Bo', 'Why?'), said('Ada', 'Rounded.')));
        expect([field(element).value, element.querySelectorAll('.ex-sheet-comment-text').item(1).textContent]).toEqual(['half a reply', 'Rounded.']);
        key('Escape');
        expect(panelOf(element)).toBeNull();
    });

    it('SH-173, ADR-0776: a resolved thread takes no reply until it is reopened, and Delete Thread takes it all away', async () => {
        const { element, sheet } = await sheetOf(workbookOf({ A1: thread(said('Ada', 'Why?')) }));
        const resolved = (): unknown => {
            const now = annotationAt(sheet, 'A1');
            return now?.kind === 'thread' ? now.resolved : now;
        };
        openThread();
        press(element, 'Resolve Thread');
        expect([resolved(), panelOf(element)]).toEqual([true, null]);
        await settled();
        openThread();
        expect([buttonsOf(element), [...element.querySelectorAll<HTMLElement>('.ex-popover textarea')].map(each => each.hidden), element.querySelectorAll('.ex-sheet-comment button').length])
            .toEqual([['Delete Thread', 'Reopen', 'Close'], [true], 0]);
        // Enter straight after the key that opened it reopens the thread, and deletes nothing.
        expect(document.activeElement?.textContent).toBe('Reopen');
        press(element, 'Reopen');
        expect([resolved(), document.activeElement]).toEqual([false, field(element)]);
        press(element, 'Delete Thread');
        expect([resolved(), panelOf(element)]).toEqual([undefined, null]);
        sheet.undo();
        expect(resolved()).toBe(false);
    });

    it('SH-173, ADR-0776: a reply to a thread that changed under the panel is held, the thread shown as it is now, and posts when pressed again', async () => {
        const { element, sheet } = await sheetOf(workbookOf({ A1: thread(said('Bo', 'Why?')) }));
        openThread();
        const other = thread(said('Bo', 'Why?'), said('Cy', 'I ask too.'));
        sheet.do(SheetEdit.annotate(at('A1'), other));
        field(element, 'Rounded.');
        press(element, 'Post');
        expect([annotationAt(sheet, 'A1'), refusalOf(element), element.querySelectorAll('.ex-sheet-comment').length, field(element).value])
            .toEqual([other, sheetWords().annotationRefused('changed'), 2, 'Rounded.']);
        press(element, 'Post');
        const now = annotationAt(sheet, 'A1');
        expect(now?.kind === 'thread' ? now.comments.map(({ text }) => text) : now).toEqual(['Why?', 'I ask too.', 'Rounded.']);
    });
});

describe('the menus of Notes and Comments', () => {
    it('SH-174, ADR-0776: Previous and Next go through the Sheet by row then column and round, and past a hidden row', async () => {
        const hidden = SheetEdit.annotate(at('A5'), note('Hidden.'));
        const { element, sheet } = await sheetOf(workbookOf({ B2: note('b2'), D2: thread(said('Bo', 'd2')), A7: note('a7') }, false, [hidden]));
        sheet.hideRows(4, 1);
        const focus = (): string | undefined => element.querySelector<HTMLInputElement>('.ex-name-box input, input.ex-name-box')?.value;
        const visited: (string | undefined)[] = [];
        for (const choice of ['Next', 'Next', 'Next', 'Next', 'Previous', 'Previous']) {
            choose(element, choice);
            await settled();
            visited.push(focus());
        }
        expect(visited).toEqual(['B2', 'D2', 'A7', 'B2', 'A7', 'D2']);
    });

    it('ADR-0776: before the first and after the last, the step goes round, and from nowhere it starts at an end', () => {
        const cells = [{ address: at('B2'), annotation: note('b') }, { address: at('A3'), annotation: note('a') }];
        const step = (from: string | undefined, previous: boolean): string | undefined =>
            annotationStep(cells, from === undefined ? undefined : at(from), previous)?.address.toString();
        expect([step('A1', false), step('C2', false), step('A3', false), step('B2', true), step('A3', true), step(undefined, false), step(undefined, true)])
            .toEqual(['B2', 'A3', 'B2', 'A3', 'B2', 'B2', 'A3']);
        expect(annotationStep([], at('A1'), false)).toBeUndefined();
    });

    it('SH-174, ADR-0776: Delete takes away every Annotation selected as one step, and says so where there is none', async () => {
        const { element, sheet } = await sheetOf(workbookOf({ A1: note('a'), B2: thread(said('Bo', 'b')), D4: note('d') }));
        key('ArrowRight', { shiftKey: true });
        key('ArrowDown', { shiftKey: true });
        await settled();
        choose(element, 'Delete');
        expect(sheet.workbook.shown.annotations.map(({ address }) => address.toString())).toEqual(['D4']);
        choose(element, 'Delete');
        expect(noticeOf(element)).toBe('No selected cell has a note or a comment.');
        sheet.undo();
        expect(sheet.workbook.shown.annotations.length).toBe(3);
    });

    it('SH-174, ADR-0776: a Sheet with none says so to Next, and New Comment on a cell with a Note opens the Note', async () => {
        const { element, sheet } = await sheetOf(workbookOf({ A1: note('a') }));
        choose(element, 'New Comment');
        expect(field(element).value).toBe('a');
        key('Escape');
        sheet.do(SheetEdit.clearAnnotations());
        choose(element, 'Next');
        expect(noticeOf(element)).toBe('No cell of this Sheet has a note or a comment.');
    });

    it('SH-174, ADR-0776: a Protected Sheet lets what is there be read, and refuses a new one and Delete, saying why', async () => {
        const { element, sheet } = await sheetOf(workbookOf({ A1: thread(said('Ada', 'Why?')), A2: note('Read me.') }, true));
        openThread();
        expect([buttonsOf(element), element.querySelectorAll('.ex-sheet-comment button').length]).toEqual([['Close'], 0]);
        press(element, 'Close');
        choose(element, 'Delete');
        expect([noticeOf(element), sheet.workbook.shown.annotations.length]).toEqual([sheetWords().sheetProtected('Sheet1'), 2]);
        key('ArrowDown');
        openNote();
        expect([field(element).value, field(element).readOnly, buttonsOf(element)]).toEqual(['Read me.', true, ['Close']]);
        key('Enter', { ctrlKey: true });
        press(element, 'Close');
        key('ArrowDown');
        openNote();
        expect([panelOf(element), noticeOf(element)]).toEqual([null, sheetWords().sheetProtected('Sheet1')]);
    });

    it('ADR-0776: while a cell is edited the keys open nothing and say why, the edit going on', async () => {
        const { element } = await sheetOf(workbookOf({}));
        key('F2');
        openNote();
        expect([panelOf(element), noticeOf(element), document.activeElement?.classList.contains('ex-editor')]).toEqual([null, sheetWords().annotationRefused('editing'), true]);
    });

    it('ADR-0776: a commentAuthor with no name is refused by name', () => {
        const element = document.createElement('div');
        document.body.append(element);
        expect(() => createSheet(element, { locale: 'en-US', viewportWidth: 600, viewportHeight: 400, commentAuthor: { name: ' ' } })).toThrow(/commentAuthor is \{ name/u);
    });
});
