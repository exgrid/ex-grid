// Where SEARCH finds one text in another (ADR-0047, "Characters beyond the observed alphabet" of 2026-12-24).
//
// Excel's folding was observed for ASCII and eight more characters. For the rest it is not known whether Excel
// tells a small letter from its capital, full width from half, Hiragana from Katakana or a small kana from a large one.
// So a text holding any of them is searched twice: once with each such character equal to itself alone, and once with
// it equal to every one it could be folded to. Where the two agree, no folding between them gives another answer, and
// that is the answer; where they do not, it is refused. The mappings are written out, so the answer does not depend on
// an operating system's Unicode tables.

/** A pattern: its characters, `*` and `?` standing for others where `wild` says so. */
interface Pattern {
    readonly keys: string;
    readonly wild: readonly boolean[];
}

/** The text searched from a place on: a character each, and the place each has in the text given. */
interface Searched {
    readonly keys: string;
    readonly places: readonly number[];
}

const halfWidthKana = 'ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン';
const halfWidthMarks = '。「」、・';
const fullWidthSigns = '¢£¬¯¦¥₩';
const smallKana = 'ぁぃぅぇぉっゃゅょゎゕゖ';
const largeKana = 'あいうえおつやゆよわかけ';
const voicing = 'ﾞ';
const semiVoicing = 'ﾟ';

/**
 * Where `wanted` is first found in `within` from the index `from`, `undefined` where it is not, or `'refused'` where
 * Excel's answer is not known. `*`, `?` and `~` are Excel's wildcards and their escape.
 */
export function findText(wanted: string, within: string, from: number): number | 'refused' | undefined {
    if (!everyCharacter(wanted, isAdmitted) || !everyCharacter(within, isAdmitted)) return 'refused';
    const pattern = patternOf(wanted);
    const searched: Searched = { keys: within.slice(from), places: Array.from({ length: within.length - from }, (_, i) => from + i) };
    const strict = firstMatch(pattern, searched, observedFold);
    if (everyCharacter(wanted, isObserved) && everyCharacter(within, isObserved)) return strict;
    // A half-width kana and the voicing mark after it are one full-width character, and `?` stands for one character:
    // which of the two it takes is not known.
    const joined = joinedText(searched);
    if (joined.keys.length !== searched.keys.length && pattern.wild.some((wild, i) => wild && pattern.keys.charAt(i) === '?')) return 'refused';
    const widest = firstMatch(joinedPattern(pattern), joined, widestFold);
    return strict === widest ? strict : 'refused';
}

function everyCharacter(text: string, holds: (c: string) => boolean): boolean {
    for (let i = 0; i < text.length; i++) {
        if (!holds(text.charAt(i))) return false;
    }
    return true;
}

function patternOf(wanted: string): Pattern {
    let keys = '';
    const wild: boolean[] = [];
    for (let i = 0; i < wanted.length; i++) {
        const c = wanted.charAt(i);
        const next = wanted.charAt(i + 1);
        const escape = c === '~' && (next === '*' || next === '?' || next === '~');
        keys += escape ? next : c;
        wild.push(!escape && (c === '*' || c === '?'));
        if (escape) i++;
    }
    return { keys, wild };
}

/**
 * A suffix of the pattern is matched at every place of the text. Once the pattern ends, remaining text is allowed:
 * SEARCH finds a substring, unlike a full-cell criterion.
 */
function firstMatch(pattern: Pattern, text: Searched, fold: (c: string) => string): number | undefined {
    const length = text.keys.length;
    const keys = Array.from({ length }, (_, t) => fold(text.keys.charAt(t)));
    let next: boolean[] = Array.from({ length: length + 1 }, () => true);
    let current: boolean[] = Array.from({ length: length + 1 }, () => false);
    for (let p = pattern.keys.length - 1; p >= 0; p--) {
        const c = pattern.keys.charAt(p);
        const wild = pattern.wild[p] === true;
        const star = wild && c === '*';
        const key = fold(c);
        current[length] = star && next[length] === true;
        for (let t = length - 1; t >= 0; t--) {
            current[t] = star
                ? next[t] === true || current[t + 1] === true
                : next[t + 1] === true && (wild || key === keys[t]);
        }
        [current, next] = [next, current];
    }
    return text.places.find((_, t) => next[t] === true);
}

function joinedText(text: Searched): Searched {
    let keys = '';
    const places: number[] = [];
    text.places.forEach((at, t) => {
        const one = voiced(keys.slice(-1), text.keys.charAt(t));
        if (one === undefined) places.push(at);
        keys = one === undefined ? keys + text.keys.charAt(t) : keys.slice(0, -1) + one;
    });
    return { keys, places };
}

function joinedPattern(pattern: Pattern): Pattern {
    let keys = '';
    const wild: boolean[] = [];
    pattern.wild.forEach((stands, p) => {
        const one = stands ? undefined : voiced(keys.slice(-1), pattern.keys.charAt(p));
        if (one === undefined) wild.push(stands);
        keys = one === undefined ? keys + pattern.keys.charAt(p) : keys.slice(0, -1) + one;
    });
    return { keys, wild };
}

/** The full-width kana a half-width one and the voicing mark after it are, or `undefined` where they are not one. */
function voiced(kana: string, mark: string): string | undefined {
    if ((mark !== voicing && mark !== semiVoicing) || !inRange(kana, 0xFF66, 0xFF9D)) return undefined;
    const full = halfWidthKana.charAt(kana.charCodeAt(0) - 0xFF66);
    const code = full.charCodeAt(0);
    if ('ハヒフヘホ'.includes(full)) return String.fromCharCode(code + (mark === voicing ? 1 : 2));
    if (mark === semiVoicing) return undefined;
    if ('カキクケコサシスセソタチツテト'.includes(full)) return String.fromCharCode(code + 1);
    if (full === 'ウ') return 'ヴ';
    if (full === 'ワ') return 'ヷ';
    return full === 'ヲ' ? 'ヺ' : undefined;
}

function inRange(c: string, first: number, last: number): boolean {
    const code = c.charCodeAt(0);
    return code >= first && code <= last;
}

/** ASCII and the characters Excel was asked about on 2026-10-03. */
function isObserved(c: string): boolean {
    return inRange(c, 0, 0x7F) || 'éÉßıİσςΣ'.includes(c);
}

/** The folding observed: dotless i does not equal i, although UPPER maps both to I. */
function observedFold(c: string): string {
    if (inRange(c, 0x61, 0x7A)) return String.fromCharCode(c.charCodeAt(0) - 32);
    if (c === 'é') return 'É';
    return c === 'σ' || c === 'ς' ? 'Σ' : c;
}

/** The ranges answered beyond the observed alphabet: letters, kana, ideographs, Hangul and signs of one UTF-16 unit. */
const admittedRanges: readonly (readonly [number, number])[] = [
    [0xA0, 0xA9], [0xAB, 0xAC], [0xAE, 0xB1], [0xB4, 0xB4], [0xB6, 0xB8], [0xBB, 0xBB], [0xBF, 0xFF], [0x152, 0x153], [0x178, 0x178],
    [0x400, 0x45F], [0x2010, 0x2015], [0x2018, 0x201E], [0x2020, 0x2022], [0x2026, 0x2026], [0x2030, 0x2030], [0x2032, 0x2033],
    [0x203B, 0x203B], [0x20A9, 0x20A9], [0x20AC, 0x20AC], [0x2116, 0x2116], [0x2122, 0x2122], [0x2190, 0x2193], [0x2460, 0x2473],
    [0x2500, 0x257F], [0x25A0, 0x25FF], [0x2600, 0x2606], [0x3000, 0x3003], [0x3005, 0x3015], [0x301C, 0x301C], [0x3041, 0x3096],
    [0x309B, 0x309E], [0x30A1, 0x30FE], [0x3400, 0x4DBF], [0x4E00, 0x9FFF], [0xAC00, 0xD7A3], [0xFF01, 0xFF9F], [0xFFE0, 0xFFE6],
];

function isAdmitted(c: string): boolean {
    return isObserved(c) || admittedRanges.some(([first, last]) => inRange(c, first, last));
}

/** One key for every character `c` could be folded with: its capital, its other width, its other kana and its other size. */
function widestFold(c: string): string {
    const code = c.charCodeAt(0);
    if (code === 0xA0 || code === 0x3000) return ' ';
    if (inRange(c, 0xFF01, 0xFF5E)) return observedFold(String.fromCharCode(code - 0xFEE0));
    if (inRange(c, 0xFF61, 0xFF65)) return halfWidthMarks.charAt(code - 0xFF61);
    if (inRange(c, 0xFF66, 0xFF9D)) return widestKana(halfWidthKana.charAt(code - 0xFF66));
    if (c === voicing) return '゛';
    if (c === semiVoicing) return '゜';
    if (inRange(c, 0xFFE0, 0xFFE6)) return fullWidthSigns.charAt(code - 0xFFE0);
    if (inRange(c, 0x3041, 0x30FE)) return widestKana(c);
    if (inRange(c, 0xE0, 0xFE) && code !== 0xF7) return String.fromCharCode(code - 0x20);
    if (code === 0xFF) return 'Ÿ';
    if (c === 'œ') return 'Œ';
    if (inRange(c, 0x430, 0x44F)) return String.fromCharCode(code - 0x20);
    return inRange(c, 0x450, 0x45F) ? String.fromCharCode(code - 0x50) : observedFold(c);
}

function widestKana(c: string): string {
    const code = c.charCodeAt(0);
    const hiragana = inRange(c, 0x30A1, 0x30F6) || inRange(c, 0x30FD, 0x30FE) ? String.fromCharCode(code - 0x60) : c;
    const small = smallKana.indexOf(hiragana);
    return small < 0 ? hiragana : largeKana.charAt(small);
}
