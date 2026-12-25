// A text broken into the lines of an SVG file, which wraps nothing by itself. Widths are the font's estimates, as every label's are (ADR-0021).

// A stretch of spaces; a letter of a script written without them, with the closing marks no line begins with; or a word.
const pieces = /\s+|[\u2e80-\u303f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef][\u3001\u3002\u300d\u300f\u3011\uff01\uff09\uff0c\uff0e\uff1f\u30fc\u2026]*|[^\s\u2e80-\u303f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]+/gu;

// What a reader takes for one letter, an accent or an emoji's parts with it; the same in every language.
const letters = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** The text in lines no wider than `width`: broken at its spaces, between the letters of a script written without them, and inside a word that is wider than a line. */
export function wrappedText(text: string, width: number, textWidth: (text: string) => number): string[] {
    const lines: string[] = [];
    let line = '';
    const add = (piece: string): void => {
        if (line !== '' && textWidth((line + piece).trimEnd()) > width) {
            lines.push(line.trimEnd());
            line = '';
        }
        line = line === '' ? piece.trimStart() : line + piece;
    };
    for (const [piece] of text.matchAll(pieces)) {
        if (textWidth(piece.trim()) > width) {
            for (const { segment } of letters.segment(piece)) {
                add(segment);
            }
        } else {
            add(piece);
        }
    }
    return line === '' ? lines : [...lines, line.trimEnd()];
}

/** The text in lines no wider than `width`, or `null` where a word of it is wider than a line: none is broken. */
export const wholeWords = (text: string, width: number, textWidth: (text: string) => number): string[] | null =>
    ([...text.matchAll(pieces)].some(([piece]) => textWidth(piece.trim()) > width) ? null : wrappedText(text, width, textWidth));
