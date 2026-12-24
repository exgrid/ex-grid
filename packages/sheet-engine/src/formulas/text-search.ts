// Whether one text is, or holds, another, where Excel's folding of their characters is not known (ADR-0047,
// "Text beyond ASCII" of 2026-12-24).
//
// Excel was asked how it folds ASCII, and for SEARCH eight characters more. For the rest it is not known whether it
// tells a small letter from its capital, full width from half, Hiragana from Katakana, or a small kana from a large one;
// nor whether a character and the mark that combines with it are one character or two, or a ligature its letters. So a
// pattern is matched under every reading at either end: each such character as itself alone and as every character it
// could be folded to, with those joined and with them apart. Where all give one answer, no folding between them gives
// another, and that is the answer; where they do not, it is refused. At the wide end a sign not listed here, an emoji
// among them, may be passed over, and any other character not listed is anything at all or nothing. The mappings are
// written out, so the answer does not depend on an operating system's Unicode tables.

/** In a reading's keys: any characters, or none. These five are no characters (Unicode's noncharacters), and one met in a text equals nothing. */
const anything = '\uFDD0';
/** In a pattern's keys: the one character `?` stands for. */
const oneCharacter = '\uFDD1';
/** In a reading's keys: a sign that may be passed over, and may equal another. */
const passedOver = '\uFDD2';
/** In a pattern's keys and in a text's: a character that equals nothing. */
const strayInPattern = '\uFDD3';
const strayInText = '\uFDD4';

/** How a function reads `~`: SEARCH and the lookups take `~~` for `~`; a criterion leaves a repeated `~` as it is. */
export type TildeReading = 'escapesItself' | 'literal';

/** One way to read characters: each folded to itself alone or to every character it could be, and joined ones as one or apart. */
interface Reading {
    readonly wide: boolean;
    readonly joined: boolean;
}

const asWritten: Reading = { wide: false, joined: false };
const apart: readonly Reading[] = [asWritten, { wide: true, joined: false }];
const eitherWay: readonly Reading[] = [...apart, { wide: false, joined: true }, { wide: true, joined: true }];

/** A text's characters under a reading, and the index in the text each came from. */
interface Keys {
    readonly keys: string;
    readonly places: readonly number[];
}

/** One piece of a pattern: a character to match, or a wildcard. */
interface Piece {
    readonly character: string;
    readonly wild: boolean;
}

/**
 * Where SEARCH finds `wanted` in `within` from the index `from`: the index, `undefined` where it does not, or
 * `'refused'` where Excel's answer is not known. `*`, `?` and `~` are Excel's wildcards and their escape.
 */
export function findText(wanted: string, within: string, from: number): number | 'refused' | undefined {
    const pieces = piecesOf(wanted, 'escapesItself');
    const text = within.slice(from);
    if (every(wanted, isObservedInSearch) && every(within, isObservedInSearch)) {
        const at = firstPlace(readPattern(pieces, asWritten, searchFold), readText(text, asWritten, searchFold), asWritten, always);
        return at === undefined ? undefined : from + at;
    }
    const found = readingsFor(wanted, text).map(reading => firstPlace(readPattern(pieces, reading, searchFold), readText(text, reading, searchFold),
        reading, reading.wide ? always : isListedCharacter));
    const [first] = found;
    if (found.some(at => at !== first)) return 'refused';
    return first === undefined ? undefined : from + first;
}

/**
 * Matches whole texts against `pattern`, as a criterion and an exact lookup do: true or false, or `undefined` where
 * Excel's answer is not known. For a pattern and a text of which either holds a character beyond ASCII.
 */
export function wholeTextMatcher(pattern: string, tilde: TildeReading): (text: string) => boolean | undefined {
    const pieces = piecesOf(pattern, tilde);
    const read = eitherWay.map(reading => ({ reading, keys: readPattern(pieces, reading, asciiUpper) }));
    const literal = pieces.some(p => p.wild) ? undefined : pieces.map(p => p.character).join('');
    const joins = canBeJoined(pattern);
    return text => {
        if (text === literal) return true;
        const matches = (wide: boolean): readonly boolean[] => read
            .filter(({ reading }) => reading.wide === wide && (!reading.joined || joins || canBeJoined(text)))
            .map(({ reading, keys }) => isWhole(keys, readText(text, reading, asciiUpper).keys, wide ? always : isListedCharacter));
        // What no wide reading matches, no narrow one does.
        const possible = matches(true);
        if (!possible.includes(true)) return false;
        return possible.includes(false) || matches(false).includes(false) ? undefined : true;
    };
}

/** The text with every character as each one it could be folded with has it, and one not listed here as itself: full-width `ＴＲＵＥ` is `TRUE`. */
export function widestForm(text: string): string {
    let form = '';
    for (let i = 0; i < text.length; i++) form += widestFold(text.charAt(i));
    return form;
}

/** Whether every character of the text is ASCII. */
export function isAsciiText(text: string): boolean {
    return every(text, c => inRange(c, 0, 0x7F));
}

/** Whether the character is one whose foldings are written out here: a letter, a kana, an ideograph, a Hangul syllable or a sign of one UTF-16 unit. */
export function isListedCharacter(c: string): boolean {
    return isObservedInSearch(c) || listedRanges.some(([first, last]) => inRange(c, first, last));
}

// ---- Patterns -----------------------------------------------------------------------------------------------

function piecesOf(pattern: string, tilde: TildeReading): readonly Piece[] {
    const pieces: Piece[] = [];
    for (let i = 0; i < pattern.length; i++) {
        const c = pattern.charAt(i);
        const next = pattern.charAt(i + 1);
        if (c === '~' && (next === '*' || next === '?' || (next === '~' && tilde === 'escapesItself'))) {
            pieces.push({ character: next, wild: false });
            i++;
        } else pieces.push({ character: c, wild: c === '*' || c === '?' });
    }
    return pieces;
}

/** The pattern's keys under a reading. At the wide end a full-width `＊` or `？` may be a wildcard, and after a `~` of either width the character itself. */
function readPattern(pieces: readonly Piece[], reading: Reading, fold: (c: string) => string): string {
    let keys = '';
    let run = '';
    const add = (wildcard: string): void => {
        keys += readText(run, reading, fold, strayInPattern).keys + wildcard;
        run = '';
    };
    pieces.forEach(({ character: c, wild }, i) => {
        const next = pieces[i + 1]?.character;
        if (wild) add(c === '*' ? anything : oneCharacter);
        else if (reading.wide && ('＊？'.includes(c) || ('~～'.includes(c) && next !== undefined && '*?＊？'.includes(next)))) add(anything);
        else run += c;
    });
    add('');
    return keys;
}

// ---- Texts --------------------------------------------------------------------------------------------------

/** The readings that can differ for the pattern and the text: joined or apart matters only where something can be joined. */
function readingsFor(pattern: string, text: string): readonly Reading[] {
    return canBeJoined(pattern) || canBeJoined(text) ? eitherWay : apart;
}

function canBeJoined(text: string): boolean {
    for (let i = 0; i < text.length; i++) {
        if (characterOf(text.charAt(i)).joins) return true;
    }
    return false;
}

function readText(text: string, { wide, joined }: Reading, fold: (c: string) => string, stray = strayInText): Keys {
    let keys = '';
    const places: number[] = [];
    for (let i = 0; i < text.length; i++) {
        const c = text.charAt(i);
        const next = text.charAt(i + 1);
        const kana = joined ? voiced(c, next) : undefined;
        const at = i;
        let key: string;
        // What a character and its combining mark are together is not written out here.
        if (next !== '' && characterOf(next).combines) key = wide ? anything : joined ? stray : keyOf(c, false, false, fold, stray);
        else {
            if (kana !== undefined) i++;
            key = keyOf(kana ?? c, wide, joined, fold, stray);
        }
        keys += key;
        for (let k = 0; k < key.length; k++) places.push(at);
    }
    return { keys, places };
}

function keyOf(c: string, wide: boolean, joined: boolean, fold: (c: string) => string, stray: string): string {
    if (inRange(c, 0xFDD0, 0xFDD4)) return stray;
    const letters = joined ? letterPairs[c] : undefined;
    if (letters !== undefined) return letters;
    if (wide) return characterOf(c).widest;
    return joined && characterOf(c).combines ? stray : fold(c);
}

/** What the readings ask of a character, worked out once for each met. */
interface Character {
    /** Its key at the wide end, apart from its neighbours. */
    readonly widest: string;
    /** Whether it combines with the one before it: an accent, a voicing mark, a Hangul final. */
    readonly combines: boolean;
    /** Whether it may be more or fewer characters than one, alone or with the one before it. */
    readonly joins: boolean;
}

const characters = new Map<string, Character>();

function characterOf(c: string): Character {
    const known = characters.get(c);
    if (known !== undefined) return known;
    const combines = combiningRanges.some(([first, last]) => inRange(c, first, last));
    const character: Character = Object.freeze({
        widest: isListedCharacter(c) ? widestFold(c) : isUnlistedSign(c) && !combines ? passedOver : anything,
        combines,
        joins: combines || letterPairs[c] !== undefined || c === voicing || c === semiVoicing,
    });
    characters.set(c, character);
    return character;
}

const combiningRanges: readonly (readonly [number, number])[] = [
    [0x300, 0x36F], [0x483, 0x489], [0x1160, 0x11FF], [0x1AB0, 0x1AFF], [0x1DC0, 0x1DFF], [0x20D0, 0x20FF], [0x3099, 0x309A], [0xFE20, 0xFE2F],
];

/** Whether a character not listed is a sign and no letter: an arrow, a tick, an emoji, a rare ideograph's half, a joiner. A mathematical letter's half is not. */
export function isUnlistedSign(c: string): boolean {
    return (inRange(c, 0xD800, 0xDFFF) && c !== '\uD835') || inRange(c, 0x200B, 0x200F) || inRange(c, 0x2190, 0x245F) || inRange(c, 0x2500, 0x2BFF)
        || inRange(c, 0xFE00, 0xFE0F) || c === '\uFEFF';
}

// ---- Matching -----------------------------------------------------------------------------------------------

const always = (): boolean => true;

function isWhole(pattern: string, text: string, oneStandsFor: (c: string) => boolean): boolean {
    if (!isOpen(pattern) && !isOpen(text)) return pattern === text;
    const ends: boolean[] = Array.from({ length: text.length + 1 }, () => false);
    ends[text.length] = true;
    for (let t = text.length - 1; t >= 0 && mayBeNothing(text.charAt(t)); t--) ends[t] = true;
    return matchesFrom(pattern, text, oneStandsFor, ends)[0] === true;
}

const mayBeNothing = (key: string): boolean => key === anything || key === passedOver;

/** Whether the keys hold one that stands for more than itself. */
function isOpen(keys: string): boolean {
    return keys.includes(anything) || keys.includes(oneCharacter) || keys.includes(passedOver);
}

/** The first index of the text the pattern matches from, whatever follows the match; inside a ligature's letters only at the wide end. */
function firstPlace(pattern: string, { keys, places }: Keys, { wide }: Reading, oneStandsFor: (c: string) => boolean): number | undefined {
    const from = matchesFrom(pattern, keys, oneStandsFor, Array.from({ length: keys.length + 1 }, () => true));
    return places.find((at, k) => from[k] === true && (wide || at !== places[k - 1]));
}

/**
 * Whether the pattern matches the text from each index of it, given where a finished pattern may stand. A suffix of the
 * pattern is matched at every index, from its last character to its first.
 */
function matchesFrom(pattern: string, text: string, oneStandsFor: (c: string) => boolean, ends: readonly boolean[]): readonly boolean[] {
    let next = ends;
    for (let p = pattern.length - 1; p >= 0; p--) {
        const c = pattern.charAt(p);
        const skipped = mayBeNothing(c);
        const current: boolean[] = Array.from({ length: text.length + 1 }, () => false);
        current[text.length] = skipped && next[text.length] === true;
        for (let t = text.length - 1; t >= 0; t--) {
            const at = text.charAt(t);
            if (c === anything || at === anything) current[t] = next[t] === true || current[t + 1] === true;
            else if ((skipped && next[t] === true) || (at === passedOver && current[t + 1] === true)) current[t] = true;
            else current[t] = next[t + 1] === true && (c === oneCharacter ? oneStandsFor(at) : c === at);
        }
        next = current;
    }
    return next;
}

// ---- Characters --------------------------------------------------------------------------------------------

function every(text: string, holds: (c: string) => boolean): boolean {
    for (let i = 0; i < text.length; i++) {
        if (!holds(text.charAt(i))) return false;
    }
    return true;
}

function inRange(c: string, first: number, last: number): boolean {
    const code = c.charCodeAt(0);
    return code >= first && code <= last;
}

/** ASCII and the characters Excel's SEARCH was asked about on 2026-10-03. */
function isObservedInSearch(c: string): boolean {
    return inRange(c, 0, 0x7F) || 'éÉßıİσςΣ'.includes(c);
}

function asciiUpper(c: string): string {
    return inRange(c, 0x61, 0x7A) ? String.fromCharCode(c.charCodeAt(0) - 32) : c;
}

/** The folding observed in SEARCH: dotless i does not equal i, although UPPER maps both to I. */
function searchFold(c: string): string {
    if (c === 'é') return 'É';
    return c === 'σ' || c === 'ς' ? 'Σ' : asciiUpper(c);
}

/** The characters beyond ASCII whose foldings are written out below: letters, kana, ideographs, Hangul and signs of one UTF-16 unit. */
const listedRanges: readonly (readonly [number, number])[] = [
    // The most met first: ideographs, Hiragana, Katakana, the full-width and half-width forms, Hangul.
    [0x4E00, 0x9FFF], [0x3041, 0x3096], [0x30A1, 0x30FE], [0xFF01, 0xFF9F], [0xAC00, 0xD7A3],
    [0xA0, 0xA9], [0xAB, 0xAC], [0xAE, 0xB1], [0xB4, 0xB4], [0xB6, 0xB8], [0xBB, 0xBB], [0xBF, 0xFF], [0x152, 0x153], [0x178, 0x178],
    [0x400, 0x45F], [0x2010, 0x2015], [0x2018, 0x201E], [0x2020, 0x2022], [0x2026, 0x2026], [0x2030, 0x2030], [0x2032, 0x2033],
    [0x203B, 0x203B], [0x20A9, 0x20A9], [0x20AC, 0x20AC], [0x2116, 0x2116], [0x2122, 0x2122], [0x2190, 0x2193], [0x2460, 0x2473],
    [0x2500, 0x257F], [0x25A0, 0x25FF], [0x2600, 0x2606], [0x3000, 0x3003], [0x3005, 0x3015], [0x301C, 0x301C], [0x309B, 0x309E],
    [0x3400, 0x4DBF], [0xFFE0, 0xFFE6],
];

const halfWidthKana = 'ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン';
const halfWidthMarks = '。「」、・';
const fullWidthSigns = '¢£¬¯¦¥₩';
const smallKana = 'ぁぃぅぇぉっゃゅょゎゕゖ';
const largeKana = 'あいうえおつやゆよわかけ';
const voicing = 'ﾞ';
const semiVoicing = 'ﾟ';

/** The letters a ligature may be read as, in the capitals both foldings give. */
const letterPairs: Readonly<Record<string, string>> = { ß: 'SS', Æ: 'AE', æ: 'AE', Œ: 'OE', œ: 'OE', Þ: 'TH', þ: 'TH' };

/** One key for every character `c` could be folded with: its capital, its other width, its other kana and its other size. */
function widestFold(c: string): string {
    const code = c.charCodeAt(0);
    if (code === 0xA0 || code === 0x3000) return ' ';
    if (code === 0x301C) return '~';
    if (inRange(c, 0xFF01, 0xFF5E)) return asciiUpper(String.fromCharCode(code - 0xFEE0));
    if (inRange(c, 0xFF61, 0xFF65)) return halfWidthMarks.charAt(code - 0xFF61);
    if (inRange(c, 0xFF66, 0xFF9D)) return widestKana(halfWidthKana.charAt(code - 0xFF66));
    if (c === voicing) return '゛';
    if (c === semiVoicing) return '゜';
    if (inRange(c, 0xFFE0, 0xFFE6)) return fullWidthSigns.charAt(code - 0xFFE0);
    if (inRange(c, 0x3041, 0x30FE)) return widestKana(c);
    if (inRange(c, 0xE0, 0xFE) && code !== 0xF7) return String.fromCharCode(code - 0x20);
    if (code === 0xFF) return 'Ÿ';
    if (c === 'œ') return 'Œ';
    if (c === 'ı' || c === 'İ') return 'I';
    if (c === 'σ' || c === 'ς') return 'Σ';
    if (inRange(c, 0x430, 0x44F)) return String.fromCharCode(code - 0x20);
    return inRange(c, 0x450, 0x45F) ? String.fromCharCode(code - 0x50) : asciiUpper(c);
}

function widestKana(c: string): string {
    const code = c.charCodeAt(0);
    const hiragana = inRange(c, 0x30A1, 0x30F6) || inRange(c, 0x30FD, 0x30FE) ? String.fromCharCode(code - 0x60) : c;
    const small = smallKana.indexOf(hiragana);
    return small < 0 ? hiragana : largeKana.charAt(small);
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
