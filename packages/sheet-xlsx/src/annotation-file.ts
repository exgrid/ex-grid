// A Sheet's Annotations across a file (ADR-0776 section 6), as ExSheet.Xlsx's AnnotationFile carries them: its Notes and its Comment
// Threads, both ways. What has no place in a Sheet is left out and said, and never refuses the file: it changes no Value.

import type { XlsxComment, XlsxCommentsRead, XlsxCommentThread, XlsxNote, XlsxPerson } from '@ex-grid/data-xlsx';
import { annotationTextLimit, CellAddress, type AnnotatedCell, type CellComment, type CommentAuthor } from '@ex-grid/sheet-engine';
import { carries } from './carried-text';
import { XlsxSaveError } from './save-error';

/**
 * What of a worksheet's notes and comments ExSheet does not carry (`NotCarried.detail`): the look of a Note's text (`look`), a Note's
 * box kept open (`shown`), whom an `@` names (`mention`), who wrote a Comment the file names nobody for (`author`), and one that could
 * not be read, which is left out (`unread`). The Annotations are carried without the first four.
 */
export type AnnotationNotCarried = 'look' | 'shown' | 'mention' | 'author' | 'unread';

/** The Annotations read from a file, and what of them the Open Report says. */
export interface FileAnnotations {
    /** The Annotations, one a cell at most. */
    readonly annotations: readonly AnnotatedCell[];
    /** What is not carried, each once. */
    readonly notCarried: readonly AnnotationNotCarried[];
}

/** The name of an author whose name nobody gave, as Excel writes one for a file with its names taken out. */
const nobody = 'Author';

/**
 * The Sheet's Annotations from what the file layer read. Of two on one cell, which Excel does not write, a thread is kept before a Note and
 * then the first; the other is said as one that could not be read.
 * @param read - What the file layer read.
 */
export function annotationsFromFile(read: XlsxCommentsRead): FileAnnotations {
    const notCarried: AnnotationNotCarried[] = [];
    const note = (detail: AnnotationNotCarried): void => {
        if (!notCarried.includes(detail)) notCarried.push(detail);
    };
    const annotations = new Map<number, AnnotatedCell>();
    const place = ({ row, column }: { readonly row: number; readonly column: number }, annotation: AnnotatedCell['annotation'] | undefined): void => {
        const address = new CellAddress(row, column);
        if (annotation === undefined || annotations.has(address.key)) note('unread');
        else annotations.set(address.key, { address, annotation });
    };
    if (read.notRead.length > 0) note('unread');
    for (const thread of read.threads) {
        const comments = thread.comments.map(comment => commentOf(comment, note));
        const kept = comments.filter(comment => comment !== undefined);
        if (kept.length < comments.length) note('unread');
        // The replies to a Comment that could not be read answer nothing.
        place(thread, comments[0] === undefined ? undefined : { kind: 'thread', comments: kept, resolved: thread.isResolved === true });
    }
    for (const each of read.notes) {
        if (each.isRich === true) note('look');
        if (each.isOpen === true) note('shown');
        place(each, each.text.length > annotationTextLimit ? undefined : { kind: 'note', author: each.author, text: each.text });
    }
    return { annotations: [...annotations.values()], notCarried };
}

/** A Comment of the file's, or `undefined` for one with no moment there is, or a text longer than Excel's. */
function commentOf({ author, posted, text, id, hasMentions }: XlsxComment, note: (detail: AnnotationNotCarried) => void): CellComment | undefined {
    const moment = posted === undefined ? undefined : momentOf(posted);
    if (moment === undefined || text.length > annotationTextLimit) return undefined;
    if (hasMentions === true) note('mention');
    if (author === undefined || author.name === '') note('author');
    return { author: author === undefined ? { name: nobody } : authorOf(author), posted: moment, text, ...(id === undefined ? {} : { id }) };
}

/** Who a person of the file's is. Somebody who was not signed in is written with their name as the user id: a name and no account. */
function authorOf({ name, userId, providerId }: XlsxPerson): CommentAuthor {
    const shown = name === '' ? nobody : name;
    if (providerId === notSignedIn && userId === name) return { name: shown };
    return { name: shown, ...(userId === undefined ? {} : { userId }), ...(providerId === undefined ? {} : { providerId }) };
}

/** The provider Excel writes for somebody who was not signed in. */
const notSignedIn = 'None';

/** The moment a file writes, in UTC and with no zone, as a document records it; `undefined` where there is none. */
function momentOf(posted: string): string | undefined {
    const [, second, fraction] = /^((?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d{1,7})?Z?$/u.exec(posted) ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- a text that is no moment has no second, which is said below
    if (second === undefined) return undefined;
    const read = new Date(`${second}Z`);
    if (Number.isNaN(read.getTime()) || !read.toISOString().startsWith(second)) return undefined;
    return `${second}${fraction === undefined ? '' : fraction}Z`;
}

/** The ids a file's comments have been given, of which no two may be one. */
export class CommentIdsGiven {
    readonly #given = new Set<string>();

    /** `id` where a file can hold it and no comment has it yet; otherwise `undefined`, and the file layer makes one. A Sheet copied has the
     * ids of the one it was copied from. */
    take(id: string | undefined): string | undefined {
        if (id === undefined || !/^\{[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}\}$/iu.test(id)) return undefined;
        const key = id.toUpperCase();
        if (this.#given.has(key)) return undefined;
        this.#given.add(key);
        return id;
    }
}

/** What stands on a cell, as the file layer writes it. */
export type WrittenAnnotation = { readonly note: XlsxNote } | { readonly thread: XlsxCommentThread };

/**
 * The Sheet's Annotations as the file layer writes them (ADR-0776 section 6).
 * @param annotations - The Annotations.
 * @param sheet - The Sheet's name, for a refusal.
 * @param ids - The ids given so far in the workbook.
 */
export function annotationsToFile(annotations: readonly AnnotatedCell[], sheet: string, ids: CommentIdsGiven): WrittenAnnotation[] {
    return annotations.map(({ address, annotation }) => {
        const { row, column } = address;
        const texts = annotation.kind === 'note' ? [annotation.author, annotation.text]
            : annotation.comments.flatMap(({ author, text }) => [author.name, author.userId, author.providerId, text]);
        if (texts.some(text => text !== undefined && !carries(text, false))) {
            throw new XlsxSaveError('text', `The cell's ${annotation.kind === 'note' ? 'note' : 'thread of comments'} holds half of a surrogate pair, which a file cannot carry.`,
                { sheet, cell: address.toString() });
        }
        if (annotation.kind === 'note') return { note: { row, column, author: annotation.author, text: annotation.text } };
        const comments = annotation.comments.map(({ author, posted, text, id }): XlsxComment => {
            const given = ids.take(id);
            return { author: personOf(author), posted: postedInFile(posted), text, ...(given === undefined ? {} : { id: given }) };
        });
        return { thread: { row, column, comments, ...(annotation.resolved ? { isResolved: true } : {}) } };
    });
}

/** An author as the file lists one: with no account as Excel writes somebody who was not signed in. */
function personOf({ name, userId, providerId }: CommentAuthor): XlsxPerson {
    const shown = name === '' ? nobody : name;
    if (userId === undefined && providerId === undefined) return { name: shown, userId: shown, providerId: notSignedIn };
    return { name: shown, ...(userId === undefined ? {} : { userId }), ...(providerId === undefined ? {} : { providerId }) };
}

/** A moment as Excel writes one: no zone, and hundredths of a second at least. */
function postedInFile(posted: string): string {
    const moment = posted.slice(0, -1);
    const point = moment.indexOf('.');
    return point === -1 ? `${moment}.00` : `${moment.slice(0, point)}.${moment.slice(point + 1).padEnd(2, '0')}`;
}
