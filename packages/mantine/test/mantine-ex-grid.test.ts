// @vitest-environment happy-dom
// MantineExGrid (ADR-0390, ADR-0030): the grid inside Mantine's Paper, its font and the widths #### is judged by
// handed over in the same render, Mantine's Table words mapped onto the grid's own, a value the grid is given
// beating the Wrapper's, and a Consumer's slot beating the Wrapper's Chrome.
import { createElement, type ReactNode } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { Checkbox, MantineProvider, createTheme } from '@mantine/core';
import { GridSource, type GridColumn, type GridLoadingIndicatorSlotContext } from '@ex-grid/core';
import { MantineExGrid, mantineDefaultFont, mantineSizeOf, type MantineExGridProps } from '../src/index';

interface Trade {
    readonly book: string;
    readonly notional: number;
}

const rows: readonly Trade[] = Array.from({ length: 30 }, (_, at) => ({ book: `Book-${at}`, notional: (at + 1) * 1000 }));
const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 120 },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 80 },
];

afterEach(() => { cleanup(); });

async function settled(): Promise<void> {
    await act(async () => {
        for (let turn = 0; turn < 4; turn++) await new Promise(resolve => { setTimeout(resolve, 0); });
    });
}

const wrapper = ({ children }: { readonly children: ReactNode }): ReactNode => createElement(MantineProvider, null, children);

async function mounted(props: Partial<MantineExGridProps<Trade>> = {}): Promise<{ readonly paper: HTMLElement; readonly root: HTMLElement }> {
    const { container } = render(createElement(MantineExGrid<Trade>, { columns, ...(props.source === undefined ? { rows } : {}), viewportHeight: 320, viewportWidth: 480, ...props }), { wrapper });
    await settled();
    const paper = container.querySelector<HTMLElement>('.mantine-ex-grid');
    const root = container.querySelector<HTMLElement>('.ex-grid');
    if (paper === null || root === null || !paper.contains(root)) throw new Error('No grid stands inside a Paper.');
    return { paper, root };
}

/** A source whose rows never come: the loading indicator stays up. */
const pending = (): ReturnType<typeof GridSource.fetch<Trade>> => GridSource.fetch<Trade>(() => new Promise<never>(() => undefined), { readAheadRows: 0 });
const mine = (context: GridLoadingIndicatorSlotContext): ReactNode => (context.loading ? createElement('em', { className: 'mine' }) : null);
const rowsOf = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.ex-viewport > .ex-rows > .ex-row')];

/** How many glyphs a text has, a pair of surrogates being one. */
const glyphCount = (text: string): number => Array.from(text).length;

describe('MantineExGrid', () => {
    it('ADR-0027: the Paper sets the font whose widths the grid is handed, Mantine\'s default stack unless one is given', async () => {
        const { paper, root } = await mounted();
        expect(paper.style.getPropertyValue('--ex-font-family')).toBe(mantineDefaultFont.family);
        expect(root.querySelector('.ex-hashes')).toBeNull();
        cleanup();
        // A face whose digits are three times as wide: 9000 no longer fits 80 pixels.
        const wide = await mounted({ font: { family: 'Wide', widths: { wideWidthPx: 30, digitWidthPx: 30, narrowWidthPx: 15, fontSizePx: 14 } } });
        expect([wide.paper.style.getPropertyValue('--ex-font-family'), wide.root.querySelector('.ex-hashes') !== null]).toEqual(['Wide', true]);
    });

    it('ADR-0630: a font without widths is the grid\'s own, measured, in the Wrapper\'s stack unless it names a family', async () => {
        // happy-dom lays nothing out, and a font read as nothing is refused: here each glyph box is 7px a glyph.
        const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            return DOMRect.fromRect({ width: 7 * glyphCount(this.textContent), height: 16 });
        });
        onTestFinished(() => { box.mockRestore(); });
        // Nor has it a FontFaceSet: one whose faces have all loaded and that never reports one is enough here.
        if (!('fonts' in document)) {
            Object.defineProperty(document, 'fonts', { value: Object.assign(new EventTarget(), { check: () => true }), configurable: true });
            onTestFinished(() => { Reflect.deleteProperty(document, 'fonts'); });
        }
        const sized = await mounted({ font: { sizePx: 13 } });
        expect([sized.root.style.getPropertyValue('--ex-font-size'), sized.root.style.getPropertyValue('--ex-font-family')])
            .toEqual(['13px', mantineDefaultFont.family]);
        cleanup();
        const named = await mounted({ font: { sizePx: 18, family: 'Georgia, serif' } });
        expect([named.root.style.getPropertyValue('--ex-font-size'), named.root.style.getPropertyValue('--ex-font-family'),
            named.paper.style.getPropertyValue('--ex-font-family')]).toEqual(['18px', 'Georgia, serif', mantineDefaultFont.family]);
    });

    it('ADR-0030 / ADR-0038: striped stands where the grid gives no stripeRows, and the grid\'s false beats it', async () => {
        const striped = await mounted({ striped: true });
        expect(rowsOf(striped.root).slice(0, 2).map(row => row.classList.contains('ex-row-stripe'))).toEqual([false, true]);
        cleanup();
        const plain = await mounted({ striped: true, stripeRows: false });
        expect(rowsOf(plain.root).some(row => row.classList.contains('ex-row-stripe'))).toBe(false);
    });

    it('ADR-0390: radius 0 squares the grid and withColumnBorders rules its columns, by the Paper\'s classes', async () => {
        const { paper } = await mounted({ radius: 0, withColumnBorders: true, className: 'mine' });
        expect(['mantine-ex-grid-square', 'mantine-ex-grid-column-borders', 'mine'].map(name => paper.classList.contains(name))).toEqual([true, true, true]);
    });

    it('ADR-0045: a Stretch grid\'s Paper follows its container, and a grid of declared width keeps a Paper of its own width', async () => {
        const stretched = await mounted({ viewportWidth: 'stretch' });
        const declared = stretched.paper.classList.contains('mantine-ex-grid-stretch');
        cleanup();
        const { paper } = await mounted();
        expect([declared, paper.classList.contains('mantine-ex-grid-stretch')]).toEqual([true, false]);
    });

    it('ADR-0390 section 3: a slot the Consumer hands beats the Wrapper\'s, and the others stay Mantine\'s', async () => {
        const { root } = await mounted({ source: pending(), chrome: { loadingIndicator: mine } });
        expect([root.querySelector('.ex-loading-indicator .mine') !== null, root.querySelector('.ex-loading-indicator .mantine-Loader-root')]).toEqual([true, null]);
        cleanup();
        const theirs = await mounted({ source: pending() });
        expect(theirs.root.querySelector('.ex-loading-indicator .mantine-Loader-root')).not.toBeNull();
    });

    it('ADR-0390: the Density picks the size Mantine\'s components are drawn at', () => {
        expect((['compact', 'excel', 'standard', 'comfortable'] as const).map(mantineSizeOf)).toEqual(['xs', 'xs', 'sm', 'md']);
        expect(() => mantineSizeOf('huge' as never)).toThrow(RangeError);
    });

    it('ADR-0451: a value ticked draws its own row again and no other, and a Consumer\'s theme still styles each', async () => {
        const drawn: string[] = [];
        const [trader] = columns;
        if (trader === undefined) throw new Error('No column stands.');
        const theme = createTheme({ components: { Checkbox: Checkbox.extend({ styles: (_theme, props) => { if (typeof props.label === 'string') drawn.push(props.label); return {}; } }) } });
        const { container } = render(createElement(MantineExGrid<Trade>, { columns: [{ ...trader, filterUi: 'valueList' }], rows, viewportHeight: 320, viewportWidth: 480 }), { wrapper: ({ children }) => createElement(MantineProvider, { theme }, children) });
        await settled();
        const button = container.querySelector('.ex-header-cell > .ex-menu-button');
        for (const type of ['mousedown', 'mouseup', 'click']) button?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
        await settled();
        const box = [...container.querySelectorAll('.mantine-ex-grid-filter-values input[type=checkbox]')].at(8);
        if (!(box instanceof HTMLInputElement)) throw new Error('No value stands in the list.');
        expect(new Set(drawn.filter(label => label.startsWith('Book-'))).size).toBe(rows.length);
        drawn.length = 0;
        await act(async () => { box.click(); await Promise.resolve(); });
        expect([box.checked, [...new Set(drawn.filter(label => label.startsWith('Book-')))]]).toEqual([false, [box.labels?.[0]?.textContent.trim()]]);
    });
});
