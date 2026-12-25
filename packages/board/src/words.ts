// How a Board's sentences to an AI write a count, a list and a name out of the data: the same words as C#'s Words.

import { defined } from './must';

/** How many characters of a label out of the data an AI is told, before `...`. */
export const labelLength = 40;

/** A whole number as C#'s N0 writes it under the invariant culture, a comma between each three digits. */
export function grouped(value: number): string {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** A count and its noun: `1 row`, `1,234 rows`. */
export function count(value: number, noun: string): string {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${String(value)} ${noun}s is not a count.`);
    return `${grouped(value)} ${noun}${value === 1 ? '' : 's'}`;
}

/** A list in a sentence: `a, b and c`. */
export function and(items: readonly string[]): string {
    if (items.length === 0) return 'nothing';
    if (items.length === 1) return defined(items[0], 'the one item');
    return `${items.slice(0, -1).join(', ')} and ${defined(items.at(-1), 'the last item')}`;
}

/** Names in a sentence, each in its quotes: `'a', 'b' and 'c'`. */
export function quoted(names: readonly string[]): string {
    return and(names.map(name => `'${name}'`));
}

/** `text` on one line, whatever it holds: each run of control characters and line ends a space. */
export function oneLine(text: string): string {
    return text.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ');
}

/** A label out of the data on one line, a bar told apart from a table's, cut at {@link labelLength} characters. */
export function label(text: string): string {
    const line = oneLine(text);
    return (line.length > labelLength ? `${line.slice(0, labelLength)}...` : line).replaceAll('|', '\\|');
}

/** How many cells of a sheet an answer names, whatever it says of them. */
const cellsTold = 40;

/** The first cells said, and how many more there are: only those are worked out. */
export function told<T>(items: readonly T[], say: (item: T) => string): string {
    const more = items.length - cellsTold;
    return `${items.slice(0, cellsTold).map(item => say(item)).join('; ')}${more > 0 ? `; and ${grouped(more)} more` : ''}`;
}
