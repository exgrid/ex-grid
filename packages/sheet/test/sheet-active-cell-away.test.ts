// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): the active cell of a Sheet scrolled out of sight (ADR-0051's section of 2026-12-25). A Sheet
// hands the grid the rows about the ones shown, and the active cell's row beside them wherever they stand: the Formula Bar goes
// on showing its Entry, and what is typed in it is entered, a Formula pointed at cells far from its own among it. The bar went
// blank until then, and an edit scrolled about a screen away was thrown away at its Enter.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CellAddress, Culture, SheetEdit, Workbook } from '@ex-grid/sheet-engine';
import { createSheet, type SheetHandle } from '../src/create-sheet';
import { fontsLikeABrowser } from './fonts-like-a-browser';

const mounted: SheetHandle[] = [];
let browser: ReturnType<typeof fontsLikeABrowser>;
beforeEach(() => {
    browser = fontsLikeABrowser((text, sizePx) => Array.from(text).length * sizePx * 0.5);
});
afterEach(() => {
    for (const sheet of mounted.splice(0)) sheet.destroy();
    document.body.replaceChildren();
    browser.restore();
});

const rowPx = 28;
const at = (address: string): CellAddress => CellAddress.parse(address);

function one(element: ParentNode, selector: string): HTMLElement {
    const found = element.querySelector<HTMLElement>(selector);
    if (found === null) throw new Error(`There is no ${selector}.`);
    return found;
}

function field(element: ParentNode, selector: string): HTMLInputElement {
    const found = one(element, selector);
    if (!(found instanceof HTMLInputElement)) throw new Error(`${selector} is no text field.`);
    return found;
}

const viewport = (element: HTMLElement): HTMLElement => one(element, '.ex-viewport');
const bar = (element: HTMLElement): HTMLInputElement => field(element, 'input.ex-formula-bar-text, .ex-formula-bar-text input');
const nameBox = (element: HTMLElement): string => field(element, 'input.ex-name-box, .ex-name-box input').value;
const editor = (element: HTMLElement): HTMLInputElement | null => element.querySelector('.ex-viewport input.ex-editor');
const notice = (element: HTMLElement): string => one(element, '.ex-sheet-notice').textContent;
const drawnFrom = (element: HTMLElement): number => Number(one(element, '.ex-rows > .ex-row').getAttribute('aria-rowindex')) - 1;

/** A Sheet holding `entries`, with C4 the active cell. */
async function sheetOf(entries: Readonly<Record<string, string>>, also: (workbook: Workbook) => void = () => undefined): Promise<{ readonly element: HTMLElement; readonly sheet: SheetHandle }> {
    const workbook = new Workbook(Culture.of('en-US'));
    for (const [address, text] of Object.entries(entries)) workbook.do('Sheet1', SheetEdit.enter(at(address), text));
    also(workbook);
    const element = document.createElement('div');
    document.body.append(element);
    const sheet = createSheet(element, { locale: 'en-US', viewportWidth: 700, viewportHeight: 400, document: workbook.toDocument() });
    mounted.push(sheet);
    await vi.waitFor(() => { expect(element.querySelector('.ex-rows > .ex-row')).not.toBeNull(); });
    press(element, 'C4', 0);
    await vi.waitFor(() => { expect(nameBox(element)).toBe('C4'); });
    return { element, sheet };
}

/** A press on `address`, with the painted rows' first at row `from`, from 0. */
function press(element: HTMLElement, address: string, from: number): void {
    const { row, column } = at(address);
    const heading = Number(/width: ([\d.]+)px/u.exec(String(one(element, '.ex-row-heading').getAttribute('style')))?.[1]);
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
        Object.defineProperty(event, 'offsetX', { value: heading + (column * 99) + 20 });
        Object.defineProperty(event, 'offsetY', { value: ((row - from) * rowPx) + 5 });
        viewport(element).dispatchEvent(event);
        if (type === 'mousedown' && !event.defaultPrevented) one(element, '.ex-scroller').focus();
    }
}

function key(name: string, init: KeyboardEventInit = {}): void {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

/** The rows scrolled until row `to`, from 1, is the first in sight, and answered. */
async function scrolledTo(element: HTMLElement, to: number): Promise<void> {
    const scroller = one(element, '.ex-scroller');
    // What was typed has brought its cell into view first, as it does before a user's hand reaches the wheel.
    for (let frame = 0; frame < 2; frame++) await new Promise(resolve => { requestAnimationFrame(resolve); });
    scroller.scrollTop = (to - 1) * rowPx;
    scroller.dispatchEvent(new Event('scroll'));
    // The rows fly past as Placeholders first, and are asked for once they rest.
    await vi.waitFor(() => { expect([Math.abs(drawnFrom(element) - to) < 20, element.querySelector('.ex-rows > .ex-placeholder')]).toEqual([true, null]); });
}

/** A press into the Formula Bar, its caret at the end, and `text` typed there. */
function typedInBar(element: HTMLElement, text: string): void {
    const box = bar(element);
    box.focus();
    if (box.readOnly) return;
    box.value += text;
    box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
}

const entry = (sheet: SheetHandle, address: string): string | undefined => sheet.workbook.find('Sheet1')?.getEntryText(at(address));

describe('the Formula Bar', () => {
    it('ADR-0051, ADR-0016 / DC-21b: goes on showing the active cell\'s Entry, however far its row is scrolled away', async () => {
        const { element } = await sheetOf({ C4: '=1+2', C400: 'far' });
        expect(bar(element).value).toBe('=1+2');
        await scrolledTo(element, 400);
        expect([nameBox(element), bar(element).value, bar(element).readOnly]).toEqual(['C4', '=1+2', false]);
        await scrolledTo(element, 5_000);
        expect(bar(element).value).toBe('=1+2');
        await scrolledTo(element, 1);
        expect(bar(element).value).toBe('=1+2');
    });

    it('ADR-0051 / DC-21b: shows a change made to that cell while it is out of sight', async () => {
        const { element, sheet } = await sheetOf({ C4: '10' });
        await scrolledTo(element, 400);
        sheet.do(SheetEdit.enter(at('C4'), '20'));
        await vi.waitFor(() => { expect(bar(element).value).toBe('20'); });
    });

    it('ADR-0051, ADR-0125 / DC-21b: shows a spilled cell\'s Formula, dimmed and read only, out of sight as in it', async () => {
        const { element } = await sheetOf({ C3: '=SEQUENCE(3)' });
        expect([bar(element).value, bar(element).readOnly]).toEqual(['=SEQUENCE(3)', true]);
        await scrolledTo(element, 400);
        expect([bar(element).value, bar(element).readOnly]).toEqual(['=SEQUENCE(3)', true]);
    });

    it('ADR-0051, ADR-0204 / DC-21b: takes an edit of that cell with the rows left where they are, and enters it', async () => {
        const { element, sheet } = await sheetOf({ C4: '10' });
        await scrolledTo(element, 400);
        typedInBar(element, '5');
        await vi.waitFor(() => { expect(bar(element).value).toBe('105'); });
        expect(drawnFrom(element)).toBeGreaterThan(300);
        key('Enter');
        await vi.waitFor(() => { expect(entry(sheet, 'C4')).toBe('105'); });
        expect([nameBox(element), notice(element)]).toEqual(['C5', '']);
    });
});

describe('an edit whose cell is scrolled out of sight', () => {
    it('ADR-0142, ADR-0051 / ED-21b: a number is entered at its Enter, and nothing is said to be lost', async () => {
        const { element, sheet } = await sheetOf({ C4: '10' });
        key('5');
        expect(editor(element)?.value).toBe('5');
        await scrolledTo(element, 400);
        key('Enter');
        await vi.waitFor(() => { expect(entry(sheet, 'C4')).toBe('5'); });
        await vi.waitFor(() => { expect(nameBox(element)).toBe('C5'); });
        expect([editor(element), notice(element)]).toEqual([null, '']);
    });

    it('ADR-0142, ADR-0051 / ED-21b: a Formula is entered with the Reference pointed at far away', async () => {
        const { element, sheet } = await sheetOf({ C4: '10', B402: '7' });
        key('=');
        await scrolledTo(element, 400);
        press(element, 'B402', drawnFrom(element) - 1);
        await vi.waitFor(() => { expect(bar(element).value).toBe('=B402'); });
        key('Enter');
        await vi.waitFor(() => { expect(entry(sheet, 'C4')).toBe('=B402'); });
        expect(notice(element)).toBe('');
    });

    it('ADR-0331, ADR-0142 / ED-21b: a Formula scrolled away from, then pointed at another Sheet, is entered on its own', async () => {
        const { element, sheet } = await sheetOf({ C4: '10' }, workbook => { workbook.do('Sheet1', SheetEdit.insertSheet('Other')); workbook.do('Other', SheetEdit.enter(at('B2'), '7')); });
        key('=');
        await scrolledTo(element, 400);
        const tab = [...element.querySelectorAll<HTMLElement>('.ex-sheet-tab')].find(each => each.textContent.includes('Other'));
        if (tab === undefined) throw new Error('No tab is named Other.');
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) tab.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
        await vi.waitFor(() => { expect(sheet.workbook.shown.name).toBe('Other'); });
        await scrolledTo(element, 1);
        press(element, 'B2', 0);
        await vi.waitFor(() => { expect(bar(element).value).toBe('=Other!B2'); });
        key('Enter');
        await vi.waitFor(() => { expect(entry(sheet, 'C4')).toBe('=Other!B2'); });
        expect(notice(element)).toBe('');
    });

    it('ADR-0007 / ST-2: an editor nothing was typed in still closes once its row is out of the Window, and the bar shows the Entry', async () => {
        const { element } = await sheetOf({ C4: '10' });
        key('F2');
        expect(editor(element)?.value).toBe('10');
        await scrolledTo(element, 400);
        await vi.waitFor(() => { expect(editor(element)).toBeNull(); });
        expect(bar(element).value).toBe('10');
    });
});
