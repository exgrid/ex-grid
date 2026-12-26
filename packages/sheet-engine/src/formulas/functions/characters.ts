// The text functions admitted from Microsoft's documentation (C#'s Functions.Characters.cs; ADR-0840): CHAR, CODE,
// UNICHAR, UNICODE, CLEAN, FIXED, DOLLAR, VALUETOTEXT, ARRAYTOTEXT, ENCODEURL, ASC and DBCS.
import { NumberFormat } from '../../number-format';
import { Value } from '../../value';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import { roundAt } from '../rounding';
import { arrayArgument } from './arrays';
import { numberArgument, numberResult, optionalNumber, textArgument } from './shared';
import { textLimit } from './text';
import { flagOr } from './whole-numbers';

function textResult(text: string): Operand {
    return text.length > textLimit ? Operand.ofError('#VALUE!') : Operand.of(Value.fromText(text));
}

/** CHAR: 1 to 127, which every character set of Windows agrees on; below 1 or above 255 `#VALUE!`. Refused: 128 to 255, which each computer's own set decides. */
export function char(call: FunctionCall): Operand {
    const given = numberArgument(call, 0);
    if (given instanceof Operand) return given;
    const point = Math.trunc(given);
    if (point < 1 || point > 255) return Operand.ofError('#VALUE!');
    return point > 127 ? call.evaluator.refuse() : textResult(String.fromCharCode(point));
}

/** CODE: the first character's; empty text is `#VALUE!`. Refused: a character past ASCII, as under CHAR. */
export function code(call: FunctionCall): Operand {
    const text = textArgument(call, 0);
    if (text instanceof Operand) return text;
    if (text === '') return Operand.ofError('#VALUE!');
    const first = text.charCodeAt(0);
    return first > 127 ? call.evaluator.refuse() : numberResult(first);
}

/** UNICHAR: 0, a negative number and one past Unicode are `#VALUE!`, and half a surrogate pair `#N/A`. Refused: a code point Unicode keeps for no character. */
export function uniChar(call: FunctionCall): Operand {
    const given = numberArgument(call, 0);
    if (given instanceof Operand) return given;
    const point = Math.trunc(given);
    if (point < 1 || point > 0x10FFFF) return Operand.ofError('#VALUE!');
    if (point >= 0xD800 && point <= 0xDFFF) return Operand.ofError('#N/A');
    if ((point & 0xFFFE) === 0xFFFE || (point >= 0xFDD0 && point <= 0xFDEF)) return call.evaluator.refuse();
    return textResult(String.fromCodePoint(point));
}

/** UNICODE: the first character's code point; empty text, and half a surrogate pair, is `#VALUE!`. */
export function unicode(call: FunctionCall): Operand {
    const text = textArgument(call, 0);
    if (text instanceof Operand) return text;
    const point = text.codePointAt(0);
    return point === undefined || (point >= 0xD800 && point <= 0xDFFF) ? Operand.ofError('#VALUE!') : numberResult(point);
}

/** CLEAN: the text without the first 32 characters of ASCII. */
export function clean(call: FunctionCall): Operand {
    const text = textArgument(call, 0);
    if (text instanceof Operand) return text;
    let kept = '';
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) >= 32) kept += text.charAt(i);
    return textResult(kept);
}

/**
 * The number rounded to `decimals` as ROUND rounds it, and shown under the format `shape` gives of that many
 * decimals: more than 127 is `#VALUE!`. Refused: more than 30, which no number format shows.
 */
function rounded(call: FunctionCall, decimals: number, shape: (places: string) => string): Operand {
    const number = numberArgument(call, 0);
    if (number instanceof Operand) return number;
    if (decimals > 127) return Operand.ofError('#VALUE!');
    if (decimals > 30) return call.evaluator.refuse();
    const places = decimals > 0 ? `.${'0'.repeat(decimals)}` : '';
    const format = NumberFormat.tryParseAsWritten(shape(places)).format;
    if (format === undefined) throw new Error(`Internal: ${shape(places)} is a number format.`);
    const shown = format.format(Value.fromNumber(roundAt(number, decimals, 'halfAwayFromZero')), call.evaluator.culture);
    return shown.cannotShow ? call.evaluator.refuse() : textResult(shown.text);
}

/** FIXED: 2 decimals when left out, the thousands separated unless `no_commas` is TRUE. */
export function fixed(call: FunctionCall): Operand {
    const decimals = optionalNumber(call, 1, 2);
    if (decimals instanceof Operand) return decimals;
    const plain = flagOr(call, 2, false);
    if (plain instanceof Operand) return plain;
    return rounded(call, Math.trunc(decimals), places => `${plain ? '0' : '#,##0'}${places}`);
}

/** DOLLAR: the text in dollars, a negative number in parentheses. Refused under any culture but en-US, whose currency and way of writing it this is. */
export function dollar(call: FunctionCall): Operand {
    const decimals = optionalNumber(call, 1, 2);
    if (decimals instanceof Operand) return decimals;
    if (call.evaluator.culture.name !== 'en-US') return call.evaluator.refuse();
    return rounded(call, Math.trunc(decimals), places => `$#,##0${places};($#,##0${places})`);
}

/** The `format` argument of VALUETOTEXT and ARRAYTOTEXT: 0 concise, 1 strict, another `#VALUE!`. */
function strictArgument(call: FunctionCall): boolean | Operand {
    const given = optionalNumber(call, 1, 0);
    if (given instanceof Operand) return given;
    const format = Math.trunc(given);
    return format === 0 ? false : format === 1 ? true : Operand.ofError('#VALUE!');
}

/** One Value as VALUETOTEXT writes it: an Error Value by its name, and in the strict form a text in quotation marks. */
function written(call: FunctionCall, value: Value | undefined, strict: boolean): string {
    if (value?.isError === true) return value.error;
    const text = call.evaluator.toText(value);
    return strict && value?.kind === 'text' ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Whether an Error Value is a state of this Sheet's and not a Value to be written: data that has not arrived, or a cycle. */
function isState(value: Value | undefined): boolean {
    return value?.isError === true && (value.error === '#GETTING_DATA' || value.error === '#CIRC!');
}

/** VALUETOTEXT: the Value as text, an Error Value too. Refused: a blank in the strict form. */
export function valueToText(call: FunctionCall): Operand {
    const strict = strictArgument(call);
    if (strict instanceof Operand) return strict;
    const operand = call.oneValue(0);
    if (operand.isRange && !(operand.kind === 'area' && operand.area.isSingleCell)) return call.evaluator.refuse();
    const value = call.evaluator.scalarOf(operand);
    if (value !== undefined && isState(value)) return Operand.of(value);
    return strict && value === undefined ? call.evaluator.refuse() : textResult(written(call, value, strict));
}

/**
 * ARRAYTOTEXT: every Value as VALUETOTEXT writes it, row by row: with `, ` between them, or strict as an array
 * constant, `,` between columns and `;` between rows. Refused: a blank in the strict form, and a culture that writes
 * a decimal comma, whose separators the page does not give.
 */
export function arrayToText(call: FunctionCall): Operand {
    const strict = strictArgument(call);
    if (strict instanceof Operand) return strict;
    if (call.evaluator.toText(Value.fromNumber(0.5)).includes(',')) return call.evaluator.refuse();
    const operand = call.operand(0);
    const array = operand.isRange ? arrayArgument(call, 0) : call.evaluator.toArray(operand);
    if (array instanceof Operand) return array;
    const lines: string[] = [];
    let length = 0;
    for (let r = 0; r < array.rows; r++) {
        const line: string[] = [];
        for (let c = 0; c < array.columns; c++) {
            const value = array.at(r, c);
            if (value !== undefined && isState(value)) return Operand.of(value);
            if (strict && value === undefined) return call.evaluator.refuse();
            const text = written(call, value, strict);
            length += text.length + 1;
            if (length > textLimit + 1) return Operand.ofError('#VALUE!');
            line.push(text);
        }
        lines.push(line.join(strict ? ',' : ', '));
    }
    return textResult(strict ? `{${lines.join(';')}}` : lines.join(', '));
}

/**
 * ENCODEURL: every character but the letters, the digits, `-`, `_` and `.` as `%` and its UTF-8 bytes. Refused: `~`,
 * `!`, `*`, `'`, `(` and `)`, which encoders disagree on, and half a surrogate pair.
 */
export function encodeUrl(call: FunctionCall): Operand {
    const text = textArgument(call, 0);
    if (text instanceof Operand) return text;
    if (/[~!*'()]/.test(text) || /\p{Surrogate}/u.test(text)) return call.evaluator.refuse();
    return textResult(encodeURIComponent(text));
}

/** The katakana the half-width block writes, in its order from U+FF61. */
const wideKana = '。「」、・ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン゛゜';
/** What Excel's sets write otherwise than Unicode's pairs, and no page gives: quotation marks, the backslash and the yen sign. */
const unsettledWide = '＂＇｀＼￥”’‘';
const unsettledNarrow = '"\'`\\¥';

/** One full-width character in half width; `undefined` where it has none. */
function narrowOf(c: string): string | undefined {
    const unit = c.charCodeAt(0);
    if (unit === 0x3000) return ' ';
    if (unit >= 0xFF01 && unit <= 0xFF5E) return String.fromCharCode(unit - 0xFEE0);
    const at = wideKana.indexOf(c);
    if (at >= 0) return String.fromCharCode(0xFF61 + at);
    if (c === 'ヴ') return 'ｳﾞ';
    // A voiced kana follows its plain one, and a half-voiced one follows that.
    const plain = wideKana.indexOf(String.fromCharCode(unit - 1));
    if (unit >= 0x30AC && unit <= 0x30DC && plain >= 21) return `${String.fromCharCode(0xFF61 + plain)}ﾞ`;
    const halfVoiced = wideKana.indexOf(String.fromCharCode(unit - 2));
    return unit >= 0x30D1 && unit <= 0x30DD && halfVoiced >= 41 ? `${String.fromCharCode(0xFF61 + halfVoiced)}ﾟ` : undefined;
}

/** Whether the Sheet's culture is Japanese, the language whose widths these functions know. */
function isJapanese(call: FunctionCall): boolean {
    return call.evaluator.culture.name.startsWith('ja');
}

/**
 * ASC: full-width letters, digits, signs and katakana in half width, under a Japanese culture; a text with none of
 * them is itself under any. Refused: a text with one under another culture, where Excel's answer depends on the
 * language it runs in, and the marks no page gives the counterpart of.
 */
export function asc(call: FunctionCall): Operand {
    const text = textArgument(call, 0);
    if (text instanceof Operand) return text;
    let result = '';
    for (let i = 0; i < text.length; i++) {
        const c = text.charAt(i);
        const narrow = unsettledWide.includes(c) ? undefined : narrowOf(c);
        if (narrow === undefined && !unsettledWide.includes(c)) result += c;
        else if (narrow === undefined || !isJapanese(call)) return call.evaluator.refuse();
        else result += narrow;
    }
    return textResult(result);
}

/** DBCS: ASC the other way round, a half-width kana and the voicing mark after it one character. */
export function dbcs(call: FunctionCall): Operand {
    const text = textArgument(call, 0);
    if (text instanceof Operand) return text;
    let result = '';
    for (let i = 0; i < text.length; i++) {
        const c = text.charAt(i);
        const unit = c.charCodeAt(0);
        const isKana = unit >= 0xFF61 && unit <= 0xFF9F;
        if (!isKana && (unit < 0x20 || unit > 0x7E) && c !== '¥') {
            result += c;
            continue;
        }
        if (!isJapanese(call) || unsettledNarrow.includes(c)) return call.evaluator.refuse();
        if (!isKana) {
            result += unit === 0x20 ? '\u3000' : String.fromCharCode(unit + 0xFEE0);
            continue;
        }
        const wide = wideKana.charAt(unit - 0xFF61);
        const pair = i + 1 < text.length ? c + text.charAt(i + 1) : c;
        const joined = [1, 2].map(k => (c === 'ｳ' && k === 1 ? 'ヴ' : String.fromCharCode(wide.charCodeAt(0) + k))).find(joint => pair.length === 2 && narrowOf(joint) === pair);
        if (joined === undefined) result += wide;
        else {
            result += joined;
            i++;
        }
    }
    return textResult(result);
}
