// What a browser answers about a font, for the tests of a Sheet whose text is measured: the emulated document lays nothing
// out and has no FontFaceSet.
import { vi } from 'vitest';

/** The browser's reading of a font, told where the emulation lays nothing out (ADR-0630): each glyph box of the hidden
 * reading `widthOf` its text, and a FontFaceSet that tells a test's faces loading or failing. A family in `late` is one
 * whose face is still to load, until it `arrives`. */
export function fontsLikeABrowser(widthOf: (text: string, sizePx: number) => number): {
    readonly fonts: EventTarget; readonly listeners: () => number; readonly late: Set<string>; readonly arrives: (family: string) => void; readonly restore: () => void;
} {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement): DOMRect {
        const column = this.parentElement;
        const width = column?.parentElement?.hasAttribute('data-ex-font-reading') === true ? widthOf(this.textContent, Number.parseFloat(column.style.fontSize)) : 0;
        return DOMRect.fromRect({ width, height: 0 });
    });
    const late = new Set<string>();
    const fonts = Object.assign(new EventTarget(), { check: (font: string): boolean => ![...late].some(family => font.includes(family)) });
    let count = 0;
    const add = fonts.addEventListener.bind(fonts);
    const remove = fonts.removeEventListener.bind(fonts);
    fonts.addEventListener = (...args: Parameters<EventTarget['addEventListener']>): void => { count++; add(...args); };
    fonts.removeEventListener = (...args: Parameters<EventTarget['removeEventListener']>): void => { count--; remove(...args); };
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
    return {
        fonts,
        listeners: () => count,
        late,
        arrives: family => {
            late.delete(family);
            fonts.dispatchEvent(Object.assign(new Event('loadingdone'), { fontfaces: [{ family }] }));
        },
        restore: () => {
            rect.mockRestore();
            Reflect.deleteProperty(document, 'fonts');
        },
    };
}
