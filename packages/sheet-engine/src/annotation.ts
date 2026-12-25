// What is said about a cell and is not in it (CONTEXT.md's Annotation; ADR-0776): a Note or a Comment Thread, one a cell at
// most, and a Sheet's list of them. C#'s CellAnnotation.cs, CellNote.cs, CommentThread.cs and Annotations.cs.

import { CellAddress } from './cell-address';
import type { CellRange } from './cell-range';
import type { MergedCells } from './merged-cells';
import type { PastedPart } from './ranged-rule';

/** Who wrote a Comment (ADR-0776): a name, and the account behind it where a file or the Consumer has one. */
export interface CommentAuthor {
    /** The name shown. */
    readonly name: string;
    /** The account's id with its provider. */
    readonly userId?: string;
    /** Who gave the account, as a file names it: `AD`, `Windows Live`, `None`. */
    readonly providerId?: string;
}

/** One post of a Comment Thread (CONTEXT.md; ADR-0776). */
export interface CellComment {
    /** Who posted it. */
    readonly author: CommentAuthor;
    /** When it was posted, in UTC, as `2026-12-24T10:30:00Z` or with a fraction of a second: what `Date.prototype.toISOString` writes is taken. */
    readonly posted: string;
    /** Its text, plain, with its lines. */
    readonly text: string;
    /** The file's or the Consumer's own id for it; the engine copies it and reads nothing from it. */
    readonly id?: string;
}

/** A Note (CONTEXT.md; ADR-0776): a text of one voice about a cell. */
export interface CellNote {
    /** Which kind of Annotation it is. */
    readonly kind: 'note';
    /** The name of who wrote it; empty for none. */
    readonly author: string;
    /** Its text, plain, with its lines. */
    readonly text: string;
}

/** A Comment Thread (CONTEXT.md; ADR-0776): a Comment, its replies, and whether it is resolved. */
export interface CommentThread {
    /** Which kind of Annotation it is. */
    readonly kind: 'thread';
    /** Its Comments: the first, then its replies in their order. Never empty. */
    readonly comments: readonly CellComment[];
    /** Whether it is resolved. */
    readonly resolved: boolean;
}

/** What is said about a cell (CONTEXT.md; ADR-0776): a Note or a Comment Thread. */
export type CellAnnotation = CellNote | CommentThread;

/** An Annotation and the cell it stands on (ADR-0776). */
export interface AnnotatedCell {
    /** The cell. */
    readonly address: CellAddress;
    /** What is said about it. */
    readonly annotation: CellAnnotation;
}

/** The most characters a Note's or a Comment's text holds: what a cell's text may (ADR-0776). */
export const annotationTextLimit = 32767;

const momentPattern = /^((?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,7}))?Z$/u;

// A moment as a document records it: the fraction without the zeros at its end. A day or an hour there is none of is refused.
function checkedMoment(posted: unknown): string {
    const parts = typeof posted === 'string' ? momentPattern.exec(posted) : null;
    const second = parts?.[1];
    if (second === undefined) throw new RangeError(`'${String(posted)}' is not a moment in UTC, as 2026-12-24T10:30:00Z.`);
    const read = new Date(`${second}Z`);
    if (Number.isNaN(read.getTime()) || read.toISOString().slice(0, 19) !== second) throw new RangeError(`There is no moment ${second}Z.`);
    const kept = parts?.[2]?.replace(/0+$/u, '');
    return kept === undefined || kept === '' ? `${second}Z` : `${second}.${kept}Z`;
}

function checkedText(text: unknown, what: string): string {
    if (typeof text !== 'string') throw new TypeError(`${what} has no text.`);
    if (text.length > annotationTextLimit) throw new RangeError(`${what} holds at most ${String(annotationTextLimit)} characters, not ${String(text.length)}.`);
    // One way to end a line, as a cell's text has (ADR-0046).
    return text.replace(/\r\n?/gu, '\n');
}

function checkedAuthor(author: CommentAuthor): CommentAuthor {
    const { name, userId, providerId }: { readonly name?: unknown; readonly userId?: unknown; readonly providerId?: unknown } = author;
    if (typeof name !== 'string') throw new TypeError('A Comment\'s author has no name.');
    if (userId !== undefined && typeof userId !== 'string') throw new TypeError('An author\'s user id is a text.');
    if (providerId !== undefined && typeof providerId !== 'string') throw new TypeError('An author\'s provider is a text.');
    return Object.freeze({ name, ...(userId === undefined ? {} : { userId }), ...(providerId === undefined ? {} : { providerId }) });
}

function checkedComment({ author, posted, text, id }: CellComment): CellComment {
    return Object.freeze({ author: checkedAuthor(author), posted: checkedMoment(posted), text: checkedText(text, 'A Comment'), ...(id === undefined ? {} : { id }) });
}

/** `annotation` as the engine holds it: frozen, its moments and its line ends in one form. Throws for what is none. @internal */
export function checkedAnnotation(annotation: CellAnnotation): CellAnnotation {
    if (annotation.kind === 'note') {
        const { author }: { readonly author?: unknown } = annotation;
        if (typeof author !== 'string') throw new TypeError('A Note\'s author is a name, or an empty text for none.');
        return Object.freeze({ kind: 'note', author, text: checkedText(annotation.text, 'A Note') });
    }
    const { kind }: { readonly kind: unknown } = annotation;
    if (kind !== 'thread') throw new TypeError(`'${String(kind)}' is not a kind of Annotation.`);
    if (annotation.comments.length === 0) throw new RangeError('A Comment Thread has a Comment at least.');
    return Object.freeze({ kind: 'thread', comments: Object.freeze(annotation.comments.map(checkedComment)), resolved: annotation.resolved });
}

/** Whether two authors are the same name and account (ADR-0776 section 5). */
export function sameCommentAuthor(a: CommentAuthor, b: CommentAuthor): boolean {
    return a.name === b.name && a.userId === b.userId && a.providerId === b.providerId;
}

/** Whether two Annotations say the same, by the same people at the same moments. */
export function sameAnnotation(a: CellAnnotation, b: CellAnnotation): boolean {
    if (a === b) return true;
    if (a.kind === 'note') return b.kind === 'note' && a.author === b.author && a.text === b.text;
    return b.kind === 'thread' && a.resolved === b.resolved && a.comments.length === b.comments.length && a.comments.every((each, i) => {
        const other = b.comments[i];
        return other !== undefined && each.posted === other.posted && each.text === other.text && each.id === other.id && sameCommentAuthor(each.author, other.author);
    });
}

/** A Sheet's Annotations (ADR-0776): no cell in two, in the order of the cells by row and then by column. Immutable. @internal */
export class Annotations {
    /** No Annotation. */
    static readonly none = new Annotations([]);

    /** Them all, by row and then by column. */
    readonly list: readonly AnnotatedCell[];

    readonly #byCell: ReadonlyMap<number, CellAnnotation>;

    private constructor(list: readonly AnnotatedCell[]) {
        this.list = Object.freeze(list);
        this.#byCell = new Map(list.map(({ address, annotation }) => [address.key, annotation]));
    }

    /** `cells` as a Sheet holds them; of two on one cell the last stands. */
    static of(cells: Iterable<AnnotatedCell>): Annotations {
        const byCell = new Map<number, AnnotatedCell>();
        for (const cell of cells) byCell.set(cell.address.key, cell);
        return byCell.size === 0 ? Annotations.none
            : new Annotations([...byCell.values()].toSorted((a, b) => a.address.compareTo(b.address)).map(cell => Object.freeze({ address: cell.address, annotation: cell.annotation })));
    }

    /** The one on the cell at `address`. */
    at(address: CellAddress): CellAnnotation | undefined {
        return this.#byCell.get(address.key);
    }

    /** These with `cells` put on theirs, in place of any there. */
    with(cells: readonly AnnotatedCell[]): Annotations {
        return cells.length === 0 ? this : Annotations.of([...this.list, ...cells]);
    }

    /** These without the ones on a cell of `ranges`. */
    without(ranges: readonly CellRange[]): Annotations {
        return this.#kept(this.list.filter(({ address }) => !ranges.some(range => range.contains(address))));
    }

    /** These with each on the cell `move` answers for its own, and those it answers none for gone. */
    moved(move: (address: CellAddress) => CellAddress | undefined): Annotations {
        let changed = false;
        const cells: AnnotatedCell[] = [];
        for (const cell of this.list) {
            const address = move(cell.address);
            if (address?.equals(cell.address) !== true) changed = true;
            if (address !== undefined) cells.push({ address, annotation: cell.annotation });
        }
        return changed ? Annotations.of(cells) : this;
    }

    /** The ones on a cell of `range`. */
    within(range: CellRange): Annotations {
        return this.#kept(this.list.filter(({ address }) => range.contains(address)));
    }

    /** These without the ones on a cell `merged` covers, where no reader would see them (ADR-0877). */
    uncovered(merged: MergedCells): Annotations {
        return merged.isEmpty ? this : this.#kept(this.list.filter(({ address }) => !merged.isCovered(address)));
    }

    /** Whether `other` says the same of the same cells. */
    equals(other: Annotations): boolean {
        return this === other || (this.list.length === other.list.length && this.list.every((cell, i) => {
            const beside = other.list[i];
            return beside !== undefined && beside.address.equals(cell.address) && sameAnnotation(beside.annotation, cell.annotation);
        }));
    }

    #kept(list: readonly AnnotatedCell[]): Annotations {
        return list.length === this.list.length ? this : Annotations.of(list);
    }
}

/**
 * The Annotations a paste of `parts` of what was copied leaves (ADR-0776 section 2): each cell written that comes from one
 * with an Annotation takes it, a repeat included, and every other keeps its own. @internal
 */
export function annotationsAfterPaste(now: Annotations, copied: readonly AnnotatedCell[], parts: readonly PastedPart[]): Annotations {
    if (copied.length === 0) return now;
    return now.with(parts.flatMap(({ source, origin }) => copied.filter(({ address }) => source.contains(address)).map(({ address, annotation }) => ({
        address: new CellAddress(address.row - source.first.row + origin.row, address.column - source.first.column + origin.column), annotation,
    }))));
}
