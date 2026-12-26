import { startsWithIgnoreCase, trimWhiteSpace } from '../../shared/src/text-casing';

// A Formula's text as an .xlsx stores it, read into the text ExSheet's engine reads (ADR-0330 §4), as ExSheet.Xlsx's
// StoredFormula reads it: Excel's stored prefixes taken off — `_xlfn.` before a function newer than Excel 2007, `_xlws.`
// before a worksheet-only one, `_xlpm.` before a name a `LET` binds or a `LAMBDA` takes, and `_xleta.` before a function named
// where a `LAMBDA` is asked for (ADR-0845) — a parameter a call may leave out, `_xlop.y`, written `[y]`, `_xlfn.ANCHORARRAY(A1)`
// written as the Spill Range reference `A1#` it stands for (ADR-0125), and `_xlfn.SINGLE(A1:A9)` as `@A1:A9` (ADR-0834). What the
// engine cannot reach is refused here, by name, before it would read as a plausible `#REF!` or `#NAME?`: another workbook. Text in quotes, a Sheet's name in
// quotes, and a structured reference's brackets (ADR-0833) are never touched.

/** Why a Formula as the file stores it is refused before the engine reads it. */
export type StoredFormulaProblem =
    | 'none'
    /** A Reference into another workbook: `[1]Sheet1!A1`, `'[1]Sheet 1'!A1`, `[1]!Rate`. */
    | 'otherWorkbook'
    /** A Spill Range reference (`_xlfn.ANCHORARRAY`) whose argument is not one cell. */
    | 'spillRange';

const prefixes = ['_xlfn.', '_xlws.', '_xlpm.', '_xleta.'];

const optionalPrefix = '_xlop.';

/** The Formula ExSheet reads, with its `=`, and the problem that refuses it, `none` when nothing does. */
export function readStoredFormula(stored: string): { readonly read: string; readonly problem: StoredFormulaProblem } {
    const refusal = refusalOf(stored);
    if (refusal !== 'none') return { read: `=${stored}`, problem: refusal };
    const anchored = anchorArrays(stripPrefixes(singles(stored)));
    return { read: `=${anchored.text}`, problem: anchored.read ? 'none' : 'spillRange' };
}

/** The text with every stored prefix taken off, outside quotes, and a parameter that may be left out written `[y]`. */
export function stripPrefixes(stored: string): string {
    let text = '';
    let i = 0;
    while (i < stored.length) {
        const c = stored.charAt(i);
        if (c === '"' || c === "'" || c === '[') {
            const end = c === '[' ? skipBrackets(stored, i) : skipQuoted(stored, i);
            text += stored.slice(i, end);
            i = end;
            continue;
        }
        if (c === '_' && (text.length === 0 || !isNameChar(text.charAt(text.length - 1)))) {
            const prefix = prefixes.find(p => startsWithIgnoreCase(stored, i, p));
            if (prefix !== undefined) {
                i += prefix.length;
                continue;
            }
            if (startsWithIgnoreCase(stored, i, optionalPrefix)) {
                const start = i + optionalPrefix.length;
                i = start;
                while (i < stored.length && isNameChar(stored.charAt(i))) i++;
                text += `[${stored.slice(start, i)}]`;
                continue;
            }
        }
        text += c;
        i++;
    }
    return text;
}

/** Why the stored text is refused before it is read, outside quotes; `none` when it is not. */
function refusalOf(stored: string): StoredFormulaProblem {
    for (let i = 0; i < stored.length; i++) {
        const c = stored.charAt(i);
        if (c === '"') {
            i = skipQuoted(stored, i) - 1;
            continue;
        }
        if (c === "'") {
            // A Sheet's name cannot hold '[' (Excel's rule, and ExSheet's): one that starts with it names a workbook.
            if (i + 1 < stored.length && stored.charAt(i + 1) === '[') return 'otherWorkbook';
            i = skipQuoted(stored, i) - 1;
            continue;
        }
        if (c === '[') {
            const before = i > 0 ? stored.charAt(i - 1) : '\0';
            // `[1]Sheet1!A1` and `[1]!Rate` read another workbook; any other bracket is a structured reference's (ADR-0833).
            if (!isNameChar(before) && /^\[[0-9]+\](?:!|[^!(),[\]"']+!)/.test(stored.slice(i))) return 'otherWorkbook';
            i = skipBrackets(stored, i) - 1;
            continue;
        }
    }
    return 'none';
}

const single = '_xlfn.SINGLE(';

/** Each `_xlfn.SINGLE(x)` written as `@x`, or `@(x)` where an operator in `x` binds looser than `@` (ADR-0834). */
function singles(text: string): string {
    let written = '';
    for (let i = 0; i < text.length;) {
        const c = text.charAt(i);
        if (c === '"' || c === "'" || c === '[') {
            const end = c === '[' ? skipBrackets(text, i) : skipQuoted(text, i);
            written += text.slice(i, end);
            i = end;
            continue;
        }
        if (c !== '_' || (i > 0 && isNameChar(text.charAt(i - 1))) || !startsWithIgnoreCase(text, i, single)) {
            written += c;
            i++;
            continue;
        }
        const open = i + single.length;
        const { close, loose } = closeOf(text, open);
        const inner = singles(trimWhiteSpace(text.slice(open, close)));
        written += loose ? `@(${inner})` : `@${inner}`;
        i = close + 1;
    }
    return written;
}

/** A Defined Name's stored text as Excel writes one: a union's parentheses, which only a Formula needs, taken off (ADR-0834). */
export function nameText(stored: string): string {
    if (!stored.startsWith('(')) return stored;
    const { close, union } = closeOf(stored, 1);
    return union && close === stored.length - 1 ? stored.slice(1, close) : stored;
}

/**
 * Where the parenthesis open before `at` closes, or the text's end, and whether an operator other than `:`, and a comma, stands
 * in it outside any other.
 */
function closeOf(text: string, at: number): { readonly close: number; readonly loose: boolean; readonly union: boolean } {
    let depth = 0;
    let loose = false;
    let union = false;
    let i = at;
    while (i < text.length) {
        const c = text.charAt(i);
        if (c === '"' || c === "'" || c === '[') {
            i = c === '[' ? skipBrackets(text, i) : skipQuoted(text, i);
            continue;
        }
        if (c === ')' && depth === 0) break;
        if (c === '(' || c === '{') depth++;
        else if (c === ')' || c === '}') depth--;
        else if (depth === 0 && ' ,+-*/^&=<>%'.includes(c)) loose = true;
        if (depth === 0 && c === ',') union = true;
        i++;
    }
    return { close: i, loose, union };
}

/** One cell, as a Spill Range reference names its anchor: `A1`, `$B$2`, `Sheet2!A1`, `'My Sheet'!A1`. */
const cellPattern = /^(?:'(?:[^']|'')+'!|[A-Za-z0-9_.\\]+!)?\$?[A-Za-z]{1,3}\$?[0-9]+$/;

/**
 * Each `ANCHORARRAY(ref)` written as `ref#`; `read` is false when one names anything but one cell, which the engine's
 * grammar does not spell.
 */
function anchorArrays(text: string): { readonly text: string; readonly read: boolean } {
    const name = 'ANCHORARRAY(';
    let written = '';
    let anchored = false;
    let at = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text.charAt(i);
        if (c === '"' || c === "'" || c === '[') {
            i = (c === '[' ? skipBrackets(text, i) : skipQuoted(text, i)) - 1;
            continue;
        }
        if ((c !== 'A' && c !== 'a') || (i > 0 && isNameChar(text.charAt(i - 1))) || !startsWithIgnoreCase(text, i, name)) continue;
        const open = i + name.length;
        let close = open;
        while (close < text.length && text.charAt(close) !== ')') {
            close = text.charAt(close) === '"' || text.charAt(close) === "'" ? skipQuoted(text, close) : close + 1;
        }
        const inner = close < text.length ? trimWhiteSpace(text.slice(open, close)) : '';
        if (!cellPattern.test(inner)) return { text, read: false };
        written += text.slice(at, i) + inner + '#';
        anchored = true;
        at = close + 1;
        i = close;
    }
    return anchored ? { text: written + text.slice(at), read: true } : { text, read: true };
}

/** Where the brackets that open at `start` end: past the `]` that closes them, `'` taking the next character as it is. */
function skipBrackets(text: string, start: number): number {
    let depth = 0;
    for (let i = start; i < text.length; i++) {
        const c = text.charAt(i);
        if (c === "'") i++;
        else if (c === '[') depth++;
        else if (c === ']' && --depth === 0) return i + 1;
    }
    return text.length;
}

/** Where the quoted run that starts at `start` ends: past its closing quote, a doubled quote read as one. */
function skipQuoted(text: string, start: number): number {
    const quote = text.charAt(start);
    let i = start + 1;
    while (i < text.length) {
        if (text.charAt(i) === quote) {
            if (i + 1 < text.length && text.charAt(i + 1) === quote) {
                i += 2;
                continue;
            }
            return i + 1;
        }
        i++;
    }
    return text.length;
}

/** `char.IsLetterOrDigit(c) || c is '_' or '.' or '\\' or '?'`, of one code unit. */
export function isNameChar(c: string): boolean {
    return /^[\p{L}\p{Nd}_.\\?]$/u.test(c);
}
