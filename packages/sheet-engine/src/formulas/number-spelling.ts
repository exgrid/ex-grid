// Whether a text could spell a number, a date or a time, where Excel's reading of it is not known (ADR-0047, "Text
// beyond ASCII" of 2026-12-24). A criterion, and a text cell a number criterion meets, are read as numbers where they
// spell one, and Excel was asked that of ASCII digits alone. A text that could spell one in some culture is not decided
// here; every other text is text, whatever Excel reads. The characters are written out, as text-search.ts's are.
import { elementAt } from '../must';
import { isListedCharacter, isUnlistedSign } from './text-search';

/** Every character a number's digits are written with. */
const digits = '0123456789０１２３４５６７８９〇一二三四五六七八九十百千万億元';
/** Spaces, signs, currencies, and the words Japanese, Chinese and Korean write a date, a time or an amount with. */
const signs = ' \t\r\n\u00A0　+-.,/:%$()\'"＋－．，／：％＄（）＇＂‐‑‒–—―−、。・¢£¤¥€₩￠￡￥￦'
    + '年月日時分秒午前後上下明治大正昭和平成令曜火水木金土円圓圆元時时點点년월일시분초오전후원';

/** Whether the text could spell a number, a date or a time in some culture. */
export function couldSpellNumber(text: string): boolean {
    let digit = false;
    for (let i = 0; i < text.length; i++) {
        const c = text.charAt(i);
        // Another script's digits are among the characters not listed.
        if (digits.includes(c) || (c >= '①' && c <= '⑳') || (!isListedCharacter(c) && !isUnlistedSign(c))) digit = true;
        else if (!signs.includes(c) && !isLetterOfMonth(c)) return false;
    }
    return digit;
}

/** A Latin or Cyrillic letter of either width: a month's name, an exponent, a currency's code. */
function isLetterOfMonth(c: string): boolean {
    return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= 'Ａ' && c <= 'Ｚ') || (c >= 'ａ' && c <= 'ｚ')
        || (c >= 'À' && c <= 'ÿ') || (c >= 'Ѐ' && c <= 'џ') || 'ŒœŸ'.includes(c);
}

/** Whether the text holds an ASCII digit, without which no ASCII text spells a number, a date or a time. */
export function holdsAsciiDigit(text: string): boolean {
    return /[0-9]/u.test(text);
}

const moment = /^(?:([0-9]{2}|[0-9]{4})年)?(?:([0-9]{1,2})月)?(?:([0-9]{1,2})日)?(?:([0-9]{1,2})時)?(?:([0-9]{1,2})分)?(?:([0-9]{1,2})秒)?$/u;
const least = [0, 1, 1, 0, 0, 0];
const most = [9999, 12, 31, 23, 59, 59];

/**
 * Whether the two texts are different dates or times written with the same of 年, 月, 日, 時, 分 and 秒, each number in
 * its range: whichever way Excel reads them, as text or as numbers, they are not equal. `1月` and `2月` are.
 */
export function areDifferentMoments(left: string, right: string): boolean {
    const a = momentOf(left);
    const b = momentOf(right);
    if (a === undefined || b === undefined) return false;
    // A year of two digits may be one of four.
    if (a.some((part, i) => (part === undefined) !== (b[i] === undefined)) || a[0]?.length !== b[0]?.length) return false;
    return a.some((part, i) => Number(part) !== Number(b[i]) && part !== undefined);
}

/** The numbers of a moment, each `undefined` where it is not written, or `undefined` for a text that is none. */
function momentOf(text: string): readonly (string | undefined)[] | undefined {
    const ascii = text.replace(/[０-９]/gu, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
    const parts: readonly (string | undefined)[] | undefined = moment.exec(ascii)?.slice(1);
    if (parts === undefined) return undefined;
    return parts.every((part, i) => part === undefined || (Number(part) >= elementAt(least, i) && Number(part) <= elementAt(most, i))) ? parts : undefined;
}
