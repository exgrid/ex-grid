// A worksheet's Notes and threads read from the parts it names, as ExGrid.Data.Xlsx's CommentsRead reads them. None of it refuses
// the file: what cannot be read is named.

import { parseCell } from './cell-reference';
import { standInAuthor, type XlsxComment, type XlsxCommentsRead, type XlsxCommentThread, type XlsxNote, type XlsxPerson } from './comments';
import { parseInt32 } from '../../shared/src/invariant';
import { commentsType, personType, threadedCommentType, vmlDrawingType } from './names';
import type { Package } from './package';
import { relationships, type Relationship } from './relationships';
import { foldCase } from '../../shared/src/text-casing';
import { bool } from './values';
import { readWhole, type WholeElement } from './whole-element';
import { decodeXString } from './x-string';
import { XlsxError } from './xlsx-error';
import { XmlError } from './xml-reader';

/** Reads the parts of one worksheet, keeping the names of what it could not read. */
class CommentsReading {
    readonly #package: Package;
    readonly #notRead: string[] = [];

    constructor(pkg: Package) {
        this.#package = pkg;
    }

    get notRead(): readonly string[] {
        return Object.freeze([...this.#notRead]);
    }

    skip(name: string): void {
        if (!this.#notRead.includes(name)) this.#notRead.push(name);
    }

    /** What `read` gives, or `otherwise`, `name` kept, where the part is not one that can be read. A part past a limit still refuses. */
    async #tried<T>(name: string, otherwise: T, read: () => Promise<T>): Promise<T> {
        try {
            return await read();
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a part of the comments that cannot be read is named in what is given (ADR-0776 section 6); anything else is rethrown
            if (!(error instanceof XmlError) && !(error instanceof XlsxError && error.reason !== 'tooLarge')) throw error;
            this.skip(name);
            return otherwise;
        }
    }

    related(source: string): Promise<readonly Relationship[]> {
        return this.#tried<readonly Relationship[]>('relationships', [], async () => [...(await relationships(this.#package, source)).values()]);
    }

    /** The roots of the parts of `type` that `related` names, each read whole. */
    async roots(related: readonly Relationship[], type: string, name: string): Promise<readonly WholeElement[]> {
        const found: WholeElement[] = [];
        for (const { target } of related.filter(each => each.type === type)) {
            const root = await this.#tried<WholeElement | undefined>(name, undefined, async () => {
                const opened = await this.#package.readXml(target);
                if (opened === undefined) return undefined;
                opened.xml.moveToContent();
                return readWhole(opened.xml);
            });
            if (root === undefined) this.skip(name);
            else found.push(root);
        }
        return found;
    }
}

/**
 * What the worksheet in `sheetPart` says about its cells.
 * @param pkg - The package.
 * @param sheetPart - The worksheet's part.
 * @param workbookPart - The workbook's part, which names the list of persons.
 */
export async function readComments(pkg: Package, sheetPart: string, workbookPart: string): Promise<XlsxCommentsRead> {
    const reading = new CommentsReading(pkg);
    const related = await reading.related(sheetPart);
    const threadParts = await reading.roots(related, threadedCommentType, 'threadedComments');
    const persons = threadParts.length === 0 ? new Map<string, XlsxPerson>()
        : personsOf(await reading.roots(await reading.related(workbookPart), personType, 'persons'));
    const { threads, ids } = threadsOf(threadParts, persons, () => reading.skip('comment'));
    const open = openNotes(await reading.roots(related, vmlDrawingType, 'drawing'));
    const notes = (await reading.roots(related, commentsType, 'comments')).flatMap(root => notesOf(root, open, ids, () => reading.skip('comment')));
    return Object.freeze({ notes: Object.freeze(notes), threads: Object.freeze(threads), notRead: reading.notRead });
}

/** The persons the lists name, by their ids. */
function personsOf(lists: readonly WholeElement[]): ReadonlyMap<string, XlsxPerson> {
    const persons = new Map<string, XlsxPerson>();
    for (const { name, attributes } of lists.flatMap(list => list.children)) {
        const id = attributes.get('id');
        const shown = attributes.get('displayName');
        const [userId, providerId] = [attributes.get('userId'), attributes.get('providerId')];
        if (name !== 'person' || id === undefined || shown === undefined || persons.has(foldCase(id))) continue;
        persons.set(foldCase(id), Object.freeze({
            name: decodeXString(shown),
            ...(userId === undefined ? {} : { userId: decodeXString(userId) }),
            ...(providerId === undefined ? {} : { providerId: decodeXString(providerId) }),
        }));
    }
    return persons;
}

/** The threads of the parts, and the ids of their first comments, by which a comment beside one is told. */
function threadsOf(parts: readonly WholeElement[], persons: ReadonlyMap<string, XlsxPerson>, skip: () => void): { threads: XlsxCommentThread[]; ids: ReadonlySet<string> } {
    const written = parts.flatMap(part => part.children.filter(child => child.name === 'threadedComment'));
    const threads: { readonly row: number; readonly column: number; readonly comments: XlsxComment[]; readonly isResolved: boolean }[] = [];
    const byId = new Map<string, XlsxComment[]>();
    // The first comment of each before any reply, which a file may write ahead of the one it answers.
    for (const element of written) {
        if (element.attributes.get('parentId') !== undefined) continue;
        const place = placeOf(element);
        if (place === undefined) {
            skip();
            continue;
        }
        const comments = [commentOf(element, persons)];
        const id = element.attributes.get('id');
        if (id !== undefined && !byId.has(foldCase(id))) byId.set(foldCase(id), comments);
        threads.push({ ...place, comments, isResolved: bool(element.attributes.get('done')) });
    }
    for (const element of written) {
        const parent = element.attributes.get('parentId');
        if (parent === undefined) continue;
        const thread = byId.get(foldCase(parent));
        if (thread === undefined) skip();
        else thread.push(commentOf(element, persons));
    }
    return {
        threads: threads.map(({ comments, isResolved, ...place }) => Object.freeze({
            ...place, comments: Object.freeze(comments), ...(isResolved ? { isResolved } : {}),
        })),
        ids: new Set(byId.keys()),
    };
}

function commentOf(element: WholeElement, persons: ReadonlyMap<string, XlsxPerson>): XlsxComment {
    const [id, posted, personId] = ['id', 'dT', 'personId'].map(name => element.attributes.get(name));
    const author = personId === undefined ? undefined : persons.get(foldCase(personId));
    const text = element.children.find(child => child.name === 'text');
    return Object.freeze({
        ...(author === undefined ? {} : { author }),
        ...(posted === undefined ? {} : { posted }),
        text: text === undefined ? '' : decodeXString(text.text),
        ...(id === undefined ? {} : { id }),
        ...(element.children.some(child => child.name === 'mentions' && child.children.length > 0) ? { hasMentions: true } : {}),
    });
}

/** The cell an element is on, by its `ref`; `undefined` where that is no cell of a sheet. */
function placeOf(element: WholeElement): { row: number; column: number } | undefined {
    const ref = element.attributes.get('ref');
    return ref === undefined ? undefined : parseCell(ref);
}

/** The Notes of a comments part: every comment but those that stand beside a thread of `threads`. */
function notesOf(root: WholeElement, open: ReadonlySet<string>, threads: ReadonlySet<string>, skip: () => void): readonly XlsxNote[] {
    const under = (name: string): readonly WholeElement[] => root.children.filter(child => child.name === name).flatMap(child => child.children);
    const authors = under('authors').filter(author => author.name === 'author').map(author => decodeXString(author.text));
    return under('commentList').filter(comment => comment.name === 'comment').flatMap(comment => {
        const index = comment.attributes.get('authorId');
        const at = index === undefined ? undefined : parseInt32(index);
        const named = at === undefined ? undefined : authors[at];
        const author = named === undefined ? '' : named;
        if (author.startsWith(standInAuthor) && threads.has(foldCase(author.slice(standInAuthor.length)))) return [];
        const place = placeOf(comment);
        if (place === undefined) {
            skip();
            return [];
        }
        const body = comment.children.find(child => child.name === 'text');
        const runs = body === undefined ? [] : runsOf(body);
        const text = runs.map(run => run.text).join('');
        return [Object.freeze({
            ...place, author, text,
            ...(open.has(`${String(place.row)},${String(place.column)}`) ? { isOpen: true } : {}),
            ...(hasLook(runs, text) ? { isRich: true } : {}),
        })];
    });
}

/** A stretch of a Note's text, and what it is written with. */
interface Run {
    readonly text: string;
    readonly look: readonly WholeElement[];
}

function textOfRun(run: WholeElement): string {
    return run.children.filter(child => child.name === 't').map(t => decodeXString(t.text)).join('');
}

/** The runs of a Note's text (`CT_Rst`), a phonetic guide left out. */
function runsOf(body: WholeElement): readonly Run[] {
    return body.children.flatMap(child => {
        if (child.name === 't') return [{ text: decodeXString(child.text), look: [] }];
        return child.name === 'r' ? [{ text: textOfRun(child), look: child.children.filter(each => each.name === 'rPr').flatMap(each => each.children) }] : [];
    });
}

/** Whether a Note's text has a look beyond the one Excel gives a new Note: its author's name in bold on the first line. */
function hasLook(runs: readonly Run[], text: string): boolean {
    const line = /^[^\n]*/u.exec(text)?.[0];
    const heading = line !== undefined && /[:：][ \t\r]*$/u.test(line) ? line.length : 0;
    let start = 0;
    return runs.some(run => {
        const from = start;
        start += run.text.length;
        if (isBlank(run.text)) return false;
        const set = (name: string): boolean => run.look.some(property => property.name === name && !isOff(property));
        return ['i', 'strike', 'u', 'vertAlign'].some(set) || run.look.some(property => property.name === 'color' && isColour(property))
            || (set('b') && !isBlank(run.text.slice(Math.max(0, heading - from))));
    });
}

function isBlank(text: string): boolean {
    return /^[ \t\r\n]*$/u.test(text);
}

/** Whether a property of a run is written as not set: `<b val="0"/>`, `<u val="none"/>`, `<vertAlign val="baseline"/>`. */
function isOff({ attributes }: WholeElement): boolean {
    const val = attributes.get('val');
    return val !== undefined && ['0', 'false', 'none', 'baseline'].includes(val);
}

/** Whether a run's colour is one its writer chose, and not the one a Note's text has: the system's (81, 64), the theme's first dark one, or black. */
function isColour({ attributes }: WholeElement): boolean {
    const [indexed, theme, rgb] = [attributes.get('indexed'), attributes.get('theme'), attributes.get('rgb')];
    if (rgb !== undefined) return !/^(?:[0-9A-Fa-f]{2})?0{6}$/u.test(rgb);
    if (indexed !== undefined) return !['81', '64', '8', '0'].includes(indexed);
    return theme !== undefined && theme !== '1';
}

/** The cells whose Notes the worksheet's drawings keep open: a Note's shape says its cell, and that it is visible. */
function openNotes(drawings: readonly WholeElement[]): ReadonlySet<string> {
    const open = new Set<string>();
    const visit = (element: WholeElement): void => {
        if (element.name !== 'ClientData') {
            element.children.forEach(visit);
            return;
        }
        const said = (name: string): string | undefined => element.children.find(child => child.name === name)?.text.replaceAll(/^[ \t\r\n]+|[ \t\r\n]+$/gu, '');
        const visible = said('Visible');
        const [row, column] = [said('Row'), said('Column')];
        if (element.attributes.get('ObjectType') !== 'Note' || visible === undefined || /^f(?:alse)?$/iu.test(visible)) return;
        if (row !== undefined && column !== undefined) open.add(`${row},${column}`);
    };
    drawings.forEach(visit);
    return open;
}
