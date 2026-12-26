// The typefaces and sizes ExSheet offers and reads as typed (ADR-0875 section 5), for the Font tab and for the Sheet Toolbar.

import { isFontName, isFontSize, type Culture, type Workbook } from '@ex-grid/sheet-engine';
import { decimalSeparatorOf } from './culture-facts';

// Typefaces that come with Windows or with Office on a Mac, which Excel's files are mostly in. A browser does not say which
// ones a computer has without asking its user, so a name offered is not promised to be there.
const offered: readonly string[] = Object.freeze([
    'Arial', 'Calibri', 'Cambria', 'Consolas', 'Courier New', 'Georgia', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Verdana',
]);
const offeredInJapanese: readonly string[] = Object.freeze([
    '游ゴシック', '游明朝', 'メイリオ', 'Meiryo UI', 'ＭＳ Ｐゴシック', 'ＭＳ ゴシック', 'ＭＳ Ｐ明朝', 'ＭＳ 明朝', ...offered,
]);

/** Whether two typefaces' names are one, which CSS and Excel read without regard to case. */
export function sameFontName(one: string, other: string): boolean {
    return one.toLowerCase() === other.toLowerCase();
}

/**
 * The typefaces offered after the Normal Font, which is not among them: `given`, the Consumer's list, or else the names
 * the Workbook already uses and then ExSheet's own list, the Japanese ones first under a Japanese culture.
 */
export function offeredFontNames(workbook: Workbook, culture: Culture, given: readonly string[] | undefined): readonly string[] {
    const names = given ?? [...workbook.fontNames, ...(/^ja(?:-|$)/iu.test(culture.name) ? offeredInJapanese : offered)];
    const kept: string[] = [];
    for (const name of names) {
        if (!sameFontName(name, workbook.normalFont.name) && !kept.some(other => sameFontName(other, name))) kept.push(name);
    }
    return Object.freeze(kept);
}

/** A size as the user reads it, in points: its decimals behind the culture's separator. */
export function fontSizeShown(size: number, culture: Culture): string {
    return String(size).replace('.', decimalSeparatorOf(culture));
}

/**
 * A size as typed, rounded to the nearest half point as Excel rounds it, or `undefined` for text that is no size from 1 to
 * 409. Its decimals stand behind a full stop or the culture's separator, and full-width digits are read as digits.
 */
export function fontSizeTyped(text: string, culture: Culture): number | undefined {
    const typed = text.normalize('NFKC').trim().replace(decimalSeparatorOf(culture), '.');
    if (!/^\d+(?:\.\d*)?$/u.test(typed)) return undefined;
    const size = Number(typed);
    return isFontSize(size) ? Math.round(size * 2) / 2 : undefined;
}

/** The Consumer's list of typefaces as an untyped caller may hand it (CONVENTIONS.md), refused by what is wrong. */
export function checkFontNames(given: unknown): void {
    if (given === undefined) return;
    if (!Array.isArray(given)) throw new TypeError("fontNames is a list of typefaces' names.");
    const names: readonly unknown[] = given;
    for (const name of names) {
        if (typeof name !== 'string') throw new TypeError("Each of fontNames is a typeface's name, a string.");
        if (!isFontName(name)) throw new RangeError(`'${name}' of fontNames is not a typeface's name: one to 31 characters, not all of them spaces.`);
    }
}
