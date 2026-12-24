// What the Sheet says of its Notes and Comment Threads (ADR-0776 sections 3 to 5): the mark a cell wears, the text shown beside it,
// the moment a Comment was posted in the reader's zone, and the Annotation before or after a cell.

import type { CellMark } from '@ex-grid/core';
import { NumberFormat, Value, type AnnotatedCell, type CellAddress, type CellAnnotation, type CellComment, type Culture } from '@ex-grid/sheet-engine';
import { momentIn } from './sheet-moment';
import type { SheetContextCommand, SheetWords } from './sheet-words';

type MarkKind = 'note' | 'thread' | 'resolved';

// Excel's red for a note and purple for a comment, and a grey for a thread that is done with.
const markColours: Readonly<Record<MarkKind, number>> = { note: 0xE0_1E_1E, thread: 0x7B_3F_C4, resolved: 0x8A_8A_8A };

/** The Cell Marks of a Sheet's Annotations in its words: one for each kind, however many cells wear it. */
export class SheetMarks {
    readonly #marks: Readonly<Record<MarkKind, CellMark>>;

    constructor(words: SheetWords) {
        const mark = (kind: MarkKind): CellMark => Object.freeze({ colour: markColours[kind], label: words.annotation(`mark.${kind}`) });
        this.#marks = { note: mark('note'), thread: mark('thread'), resolved: mark('resolved') };
    }

    /** The mark of a cell with `annotation`. */
    of(annotation: CellAnnotation): CellMark {
        return this.#marks[annotation.kind === 'note' ? 'note' : annotation.resolved ? 'resolved' : 'thread'];
    }
}

/** How long a text shown beside a cell may be (ADR-0776 section 3): past either, it is cut and says how to read the rest. */
export const annotationMessageLimits = Object.freeze({ lines: 12, characters: 600 });

const momentFormat = NumberFormat.parse('m/d/yyyy h:mm');
const millisecondsADay = 24 * 60 * 60 * 1000;
// The days from Excel's day 0 to the epoch, for a date from March 1900 on.
const epochDay = 25569;

/** When a Comment was posted, as the culture writes a date and a time, in `zone`; in UTC, and said so, where no zone is known. */
export function momentText(posted: string, zone: string | undefined, culture: Culture): string {
    const { year, month, day, hour, minute } = momentIn(zone === undefined ? 'UTC' : zone, new Date(posted));
    // A Sheet's dates begin in 1900: an earlier moment, which only a file made by hand holds, is said as the file says it.
    if (year < 1901) return posted;
    const serial = Date.UTC(year, month - 1, day, hour, minute) / millisecondsADay + epochDay;
    const { text } = momentFormat.format(Value.fromNumber(serial), culture);
    return zone === undefined ? `${text} UTC` : text;
}

/** The text of `annotation` beside its cell: a Note's, or each Comment's author, moment and text in turn, cut where it is long. */
export function annotationMessage(annotation: CellAnnotation, words: SheetWords, moment: (comment: CellComment) => string): string {
    const said = annotation.kind === 'note' ? annotation.text : [
        ...(annotation.resolved ? [words.annotation('resolved')] : []),
        ...annotation.comments.map(comment => `${comment.author.name}, ${moment(comment)}\n${comment.text}`),
    ].join('\n\n');
    const { lines, characters } = annotationMessageLimits;
    let cut = said.split('\n').slice(0, lines).join('\n');
    if (cut.length > characters) cut = cut.slice(0, characters);
    if (cut === said) return said;
    // Never half of a character written as two units.
    if (/[\uD800-\uDBFF]$/u.test(cut)) cut = cut.slice(0, -1);
    return `${cut.trimEnd()}…\n${words.annotationMore(annotation.kind === 'note' ? 'Shift+F2' : 'Ctrl+Shift+F2')}`;
}

/** The Annotation after the cell `from` in `cells`, by row and then by column, or before it, going round; `undefined` where there is none. */
export function annotationStep(cells: readonly AnnotatedCell[], from: CellAddress | undefined, previous: boolean): AnnotatedCell | undefined {
    if (from === undefined) return previous ? cells.at(-1) : cells[0];
    const past = previous
        ? cells.findLast(({ address }) => address.compareTo(from) < 0)
        : cells.find(({ address }) => address.compareTo(from) > 0);
    return past ?? (previous ? cells.at(-1) : cells[0]);
}

/** The words of the menus' commands for a cell with `annotation`, or with none: what each does, in Excel's order. */
export function annotationCommands(annotation: CellAnnotation | undefined): readonly SheetAnnotationCommand[] {
    if (annotation === undefined) return ['newComment', 'newNote'];
    return annotation.kind === 'note' ? ['editNote', 'deleteNote'] : ['replyToComment', 'deleteComment'];
}

/** A command of the Context Menu for what is said about the Focus's cell. */
export type SheetAnnotationCommand = Extract<SheetContextCommand, 'newComment' | 'newNote' | 'editNote' | 'deleteNote' | 'replyToComment' | 'deleteComment'>;
