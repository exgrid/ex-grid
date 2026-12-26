// The locale a Number Format names in brackets, `[$-411]` or `[$€-407]`, and what follows from it (ADR-0830): the
// language of a date's names, the Japanese eras, and the two codes that stand for the system's own long date and time.

import { Culture } from './culture';
import { elementAt } from './must';

/** What a bracket's locale means to the section it stands in. */
export interface FormatLocale {
    /** The culture whose month and day names the section shows, or `undefined` for a locale the engine holds no names of. */
    readonly names: Culture | undefined;
    /** Whether dates under it are the Gregorian calendar's in Western digits, which is all the engine writes. */
    readonly gregorian: boolean;
    /** Whether an era's first year is written `元`, as `[$-ja-JP-x-gannen]` asks. */
    readonly firstYear: boolean;
    /** The system's own long date (`[$-F800]`) or time (`[$-F400]`), shown in place of the codes the section spells. */
    readonly system: 'longDate' | 'longTime' | undefined;
}

/** The locales whose names the engine holds, by the number Windows gives them. */
const heldById: ReadonlyMap<number, string> = new Map([[0x0409, 'en-US'], [0x0809, 'en-GB'], [0x0407, 'de-DE'], [0x0411, 'ja-JP'], [0x040c, 'fr-FR']]);

/** The primary language of English, whose month and day names no region changes. */
const english = 0x09;

/**
 * The primary languages Windows writes dates of in another calendar or other digits by default: Arabic, Thai, Urdu,
 * Persian, Hindi, Divehi, Pashto and Dari.
 */
const otherCalendars: ReadonlySet<number> = new Set([0x01, 0x1e, 0x20, 0x29, 0x39, 0x65, 0x63, 0x8c]);

/** The locale a bracket names after its `-`: a hexadecimal number, or a BCP 47 tag; or `undefined` for one that is neither. */
export function formatLocale(named: string): FormatLocale | undefined {
    if (/^[0-9A-Fa-f]{1,4}$/.test(named)) {
        const id = Number.parseInt(named, 16);
        if (id === 0xf800) return { names: undefined, gregorian: true, firstYear: false, system: 'longDate' };
        if (id === 0xf400) return { names: undefined, gregorian: true, firstYear: false, system: 'longTime' };
        const language = id & 0x3ff;
        const held = heldById.get(id);
        const names = held !== undefined ? Culture.of(held) : language === english ? Culture.of('en-US') : undefined;
        return { names, gregorian: !otherCalendars.has(language), firstYear: false, system: undefined };
    }
    const lower = named.toLowerCase();
    if (lower === 'ja-jp-x-gannen') return { names: Culture.of('ja-JP'), gregorian: true, firstYear: true, system: undefined };
    const tagged = [...heldById.values()].find(tag => tag.toLowerCase() === lower);
    return tagged === undefined ? undefined : { names: Culture.of(tagged), gregorian: true, firstYear: false, system: undefined };
}

/** Whether a culture writes dates in the Japanese eras and names the days in Japanese. */
export function isJapanese(culture: Culture): boolean {
    return culture.data.twoLetterLanguage === 'ja';
}

/** The Japanese eras from the first serial on, the newest first, each with its first day and what one, two and three `g` show. */
const eras: readonly { readonly from: number; readonly year: number; readonly names: readonly [string, string, string] }[] = [
    { from: 43_586, year: 2019, names: ['R', '令', '令和'] },
    { from: 32_516, year: 1989, names: ['H', '平', '平成'] },
    { from: 9_856, year: 1926, names: ['S', '昭', '昭和'] },
    { from: 4_595, year: 1912, names: ['T', '大', '大正'] },
    { from: 0, year: 1868, names: ['M', '明', '明治'] },
];

/** The Japanese era a serial falls in, its names, and the year of it that `year` is. */
export function eraOf(serial: number, year: number): { readonly names: readonly [string, string, string]; readonly year: number } {
    const era = eras.find(e => serial >= e.from);
    if (era === undefined) throw new Error('Internal: a date is shown from serial 0 on, and Meiji holds it.');
    return { names: era.names, year: year - era.year + 1 };
}

/** The long date Windows' regional settings give each culture the engine holds, as a format code: what `[$-F800]` shows. */
const longDates: ReadonlyMap<string, string> = new Map([
    ['', 'dddd, dd mmmm yyyy'],
    ['en-US', 'dddd, mmmm d, yyyy'],
    ['en-GB', 'dd mmmm yyyy'],
    ['de-DE', 'dddd, d. mmmm yyyy'],
    ['ja-JP', 'yyyy"年"m"月"d"日"'],
    ['fr-FR', 'dddd d mmmm yyyy'],
]);

/** The code the system's long date or long time spells under a culture. */
export function systemCode(system: 'longDate' | 'longTime', culture: Culture): string {
    if (system === 'longTime') {
        // .NET's custom time pattern, whose codes are a format's own but for the hour's case and `tt`; ICU parts them by a
        // narrow space, where Windows, which Excel reads, writes a plain one.
        return culture.data.longTimePattern.replaceAll('\u202f', ' ').replaceAll('H', 'h').replaceAll('tt', 'AM/PM');
    }
    const code = longDates.get(culture.data.name);
    if (code === undefined) throw new Error(`Internal: the engine holds no long date for '${culture.data.name}'.`);
    return code;
}

/** What `AM/PM` shows under a section's own locale, which the code's own letters are elsewhere. */
export function dayHalf(afternoon: boolean): string {
    return elementAt(['午前', '午後'], afternoon ? 1 : 0);
}
