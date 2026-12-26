// A worksheet's Notes and threads written into the parts Excel has for them, as ExGrid.Data.Xlsx's CommentsWrite writes them: the
// comments part and the drawing that gives each Note its box, the threaded comments part, and the workbook's list of persons.

import { SheetAxis, type AxisSpan } from './axis';
import { formatCell, maxColumns, maxRows } from './cell-reference';
import { standInAuthor, type XlsxComment, type XlsxCommentThread, type XlsxNote, type XlsxPerson } from './comments';
import type { XlsxColumnInput, XlsxRowRun } from './model';
import { elementAt } from './must';
import { compatibilityNamespace, mainNamespace, revisionNamespace, threadedCommentsNamespace } from './names';
import { writeText } from './string-item';
import { foldCase } from '../../shared/src/text-casing';
import { carries, encodeXString } from './x-string';
import type { XmlTextWriter } from './xml-writer';

/** What a worksheet says about its cells, in the order it was given, and where its columns and rows lie. */
export interface SheetComments {
    /** The worksheet's index in the workbook. */
    readonly sheet: number;
    /** Its Notes and threads. */
    readonly placed: readonly PlacedComment[];
    readonly columns: readonly XlsxColumnInput[];
    readonly hiddenRows: readonly XlsxRowRun[];
}

/** A Note or a thread, checked. */
export type PlacedComment = { readonly note: XlsxNote } | { readonly thread: XlsxCommentThread };

/** The cell a Note or a thread is on. */
export function placeOfComment(placed: PlacedComment): { readonly row: number; readonly column: number } {
    return 'note' in placed ? placed.note : placed.thread;
}

/** Whether `id` is a GUID in braces, as Excel writes a comment's. */
export function isCommentId(id: string): boolean {
    return /^\{[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}\}$/iu.test(id);
}

/** Whether `posted` is a moment as Excel writes one: a day and a second there are, with no zone. */
function isPosted(posted: string): boolean {
    const second = /^((?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.\d{1,7})?$/u.exec(posted)?.[1];
    if (second === undefined) return false;
    const read = new Date(`${second}Z`);
    return !Number.isNaN(read.getTime()) && read.toISOString().startsWith(second);
}

/** Refuses a text the file cannot carry, or that is none. */
function checkText(text: string | undefined, what: string): string {
    if (typeof text !== 'string') throw new TypeError(`${what} is a text.`);
    if (!carries(text, true)) throw new TypeError(`${what} holds a character XML cannot carry: half of a surrogate pair.`);
    return text;
}

function checkPlace(place: { readonly row: number; readonly column: number }, what: string, sheet: string): string {
    const { row, column } = place;
    if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || row >= maxRows || column < 0 || column >= maxColumns) {
        throw new TypeError(`A ${what} of the sheet '${sheet}' is on the row ${String(row)} and the column ${String(column)}, which no sheet has.`);
    }
    return formatCell(row, column);
}

/** A copy of `note` that a caller cannot change afterwards, checked for what the file could not carry. */
export function checkedNote(note: XlsxNote, sheet: string): XlsxNote {
    const at = `The Note on ${checkPlace(note, 'Note', sheet)} of the sheet '${sheet}'`;
    checkText(note.author, `${at}: its author's name`);
    checkText(note.text, `${at}: its text`);
    return Object.freeze({ ...note });
}

/** A copy of `thread` that a caller cannot change afterwards, checked for what the file could not carry. */
export function checkedThread(thread: XlsxCommentThread, sheet: string): XlsxCommentThread {
    const at = `The comments on ${checkPlace(thread, 'thread', sheet)} of the sheet '${sheet}'`;
    if (thread.comments.length === 0) throw new TypeError(`${at}: a thread has one comment at least.`);
    const comments = thread.comments.map(comment => {
        const { author, posted, id } = comment;
        if (author === undefined) throw new TypeError(`${at}: a comment has no author.`);
        checkText(author.name, `${at}: an author's name`);
        if (author.name === '') throw new TypeError(`${at}: a comment's author has no name.`);
        if (author.userId !== undefined) checkText(author.userId, `${at}: an author's user id`);
        if (author.providerId !== undefined) checkText(author.providerId, `${at}: an author's provider`);
        checkText(comment.text, `${at}: a comment's text`);
        if (posted === undefined) throw new TypeError(`${at}: a comment has no moment.`);
        if (!isPosted(posted)) throw new TypeError(`${at}: '${posted}' is not a moment in UTC as a file writes one, as 2026-12-24T10:30:00.00.`);
        if (id !== undefined && !isCommentId(id)) throw new TypeError(`${at}: '${id}' is not a GUID in braces, as a comment's id is.`);
        return Object.freeze({ ...comment, author: Object.freeze({ ...author }) });
    });
    return Object.freeze({ ...thread, comments: Object.freeze(comments) });
}

/** A comment ready to be written: its id, and the id its author has in the list of persons. */
interface WrittenComment {
    readonly comment: XlsxComment;
    readonly id: string;
    readonly person: string;
}

/** The ids of the workbook's comments and persons, those that were given kept and the rest made, alike for a workbook written twice. */
export class CommentIds {
    readonly #written = new Map<XlsxCommentThread, readonly WrittenComment[]>();
    readonly #persons = new Map<string, { readonly id: string; readonly person: XlsxPerson }>();

    constructor(sheets: readonly SheetComments[]) {
        const threads = sheets.flatMap(({ sheet, placed }) => placed.flatMap(each => ('thread' in each ? [{ sheet, thread: each.thread }] : [])));
        const taken = new Set(threads.flatMap(({ thread }) => thread.comments.flatMap(({ id }) => (id === undefined ? [] : [foldCase(id)]))));
        for (const { sheet, thread } of threads) {
            let next = 0;
            this.#written.set(thread, thread.comments.map(comment => {
                let { id } = comment;
                // A comment moved from here since the last save may keep the id made for it, so a taken one is passed over.
                while (id === undefined) {
                    const made = madeId(sheet, thread, ++next);
                    if (!taken.has(foldCase(made))) id = made;
                }
                taken.add(foldCase(id));
                return { comment, id, person: this.#personOf(comment.author) };
            }));
        }
    }

    /** The comments of `thread`, with their ids. */
    of(thread: XlsxCommentThread): readonly WrittenComment[] {
        const written = this.#written.get(thread);
        if (written === undefined) throw new Error('Internal: a thread is written that the workbook was not given.');
        return written;
    }

    #personOf(person: XlsxPerson | undefined): string {
        if (person === undefined) throw new Error('Internal: a comment is written that has no author.');
        const key = JSON.stringify([person.name, person.userId, person.providerId]);
        const known = this.#persons.get(key);
        if (known !== undefined) return known.id;
        const id = `{00000000-0000-4000-8000-${hex(this.#persons.size + 1, 12)}}`;
        this.#persons.set(key, { id, person });
        return id;
    }

    /** The workbook's list of persons ([MS-XLSX] 2.6.205, `CT_PersonList`). */
    writePersons(w: XmlTextWriter): void {
        w.start('personList', threadedCommentsNamespace);
        w.attribute('xmlns:x', mainNamespace);
        for (const { id, person } of this.#persons.values()) {
            w.start('person');
            w.attribute('displayName', encodeXString(person.name));
            w.attribute('id', id);
            if (person.userId !== undefined) w.attribute('userId', encodeXString(person.userId));
            if (person.providerId !== undefined) w.attribute('providerId', encodeXString(person.providerId));
            w.end();
        }
        w.end();
    }
}

/** An id made from a comment's place: its row, its column, its sheet, and which of its thread it is. */
function madeId(sheet: number, { row, column }: XlsxCommentThread, comment: number): string {
    return `{${hex(row + 1, 8)}-${hex(column + 1, 4)}-4${hex((sheet + 1) % 0x1000, 3)}-8000-${hex(comment, 12)}}`;
}

function hex(value: number, digits: number): string {
    return value.toString(16).toUpperCase().padStart(digits, '0');
}

/** Whether a worksheet has a thread, and so a part of threaded comments. */
export function hasThreads({ placed }: SheetComments): boolean {
    return placed.some(each => 'thread' in each);
}

/** A worksheet's threaded comments ([MS-XLSX] 2.6.203, `CT_ThreadedComments`). */
export function writeThreadedComments(w: XmlTextWriter, { placed }: SheetComments, ids: CommentIds): void {
    w.start('ThreadedComments', threadedCommentsNamespace);
    w.attribute('xmlns:x', mainNamespace);
    for (const each of placed) {
        if (!('thread' in each)) continue;
        const comments = ids.of(each.thread);
        const first = elementAt(comments, 0);
        for (const { comment, id, person } of comments) {
            w.start('threadedComment');
            w.attribute('ref', formatCell(each.thread.row, each.thread.column));
            if (comment.posted !== undefined) w.attribute('dT', comment.posted);
            w.attribute('personId', person);
            w.attribute('id', id);
            if (id !== first.id) w.attribute('parentId', first.id);
            else if (each.thread.isResolved === true) w.attribute('done', '1');
            w.element('text', encodeXString(comment.text));
            w.end();
        }
    }
    w.end();
}

/** The comment a thread leaves for a version of Excel that knows none, in the words Excel leaves. */
function standIn(comments: readonly WrittenComment[]): string {
    const said = comments.map(({ comment }, i) => `${i === 0 ? 'Comment' : 'Reply'}:\n    ${comment.text}`).join('\n');
    const text = '[Threaded comment]\n\nYour version of Excel allows you to read this threaded comment; however, any edits to it will get removed if the file is '
        + `opened in a newer version of Excel. Learn more: https://go.microsoft.com/fwlink/?linkid=870924\n\n${said}`;
    if (text.length <= longestComment) return text;
    // The thread itself holds every word of it; only what an older Excel shows in its place ends here.
    const cut = text.slice(0, longestComment);
    return carries(cut, true) ? cut : cut.slice(0, -1);
}

/** The characters Excel gives a comment's text. */
const longestComment = 32_767;

/** What stands on a cell in the comments part: a Note as it is, or what a thread leaves there. */
function commentOnCell(placed: PlacedComment, ids: CommentIds): { readonly author: string; readonly text: string; readonly id?: string; readonly isOpen: boolean } {
    if ('note' in placed) return { author: placed.note.author, text: placed.note.text, isOpen: placed.note.isOpen === true };
    const comments = ids.of(placed.thread);
    const { id } = elementAt(comments, 0);
    return { author: `${standInAuthor}${id}`, text: standIn(comments), id, isOpen: false };
}

/** A worksheet's comments part (ECMA-376 Part 1, §18.7.6). */
export function writeCommentsPart(w: XmlTextWriter, comments: SheetComments, ids: CommentIds): void {
    const written = comments.placed.map(placed => ({ ...placeOfComment(placed), ...commentOnCell(placed, ids) }));
    const authors = new Map<string, number>();
    for (const { author } of written) if (!authors.has(author)) authors.set(author, authors.size);
    w.start('comments', mainNamespace);
    if (hasThreads(comments)) {
        w.attribute('xmlns:mc', compatibilityNamespace);
        w.attribute('mc:Ignorable', 'xr');
        w.attribute('xmlns:xr', revisionNamespace);
    }
    w.start('authors');
    for (const author of authors.keys()) w.element('author', encodeXString(author));
    w.end();
    w.start('commentList');
    for (const { row, column, author, text, id } of written) {
        w.start('comment');
        w.attribute('ref', formatCell(row, column));
        w.attribute('authorId', String(authors.get(author)));
        w.attribute('shapeId', '0');
        if (id !== undefined) w.attribute('xr:uid', id);
        w.start('text');
        if (id !== undefined) {
            writeText(w, text);
        } else {
            // The author's name on the first line in bold, as Excel begins a Note.
            const heading = author !== '' && text.startsWith(`${author}:`) && /^(?:\n|$)/u.test(text.slice(author.length + 1)) ? author.length + 1 : 0;
            if (heading > 0) writeRun(w, text.slice(0, heading), true);
            if (heading < text.length || heading === 0) writeRun(w, text.slice(heading), false);
        }
        w.end();
        w.end();
    }
    w.end();
    w.end();
}

/** A run of a Note's text in the font Excel gives a Note, which no style of the workbook says. */
function writeRun(w: XmlTextWriter, text: string, bold: boolean): void {
    w.start('r');
    w.start('rPr');
    if (bold) w.element('b', null);
    for (const [name, attribute, value] of [['sz', 'val', '9'], ['color', 'indexed', '81'], ['rFont', 'val', 'Tahoma'], ['family', 'val', '2']] as const) {
        w.start(name);
        w.attribute(attribute, value);
        w.end();
    }
    w.end();
    writeText(w, text);
    w.end();
}

/** How wide a column with no width of its own is, and how high a row, in pixels, and how a Note's box lies beside its cell. */
const standardColumn = 64;
const standardRow = 20;
const boxWidth = 144;
const boxLeast = 79;
const boxBeside = 15;
const boxAbove = 10;
const boxFirstRow = 2;

/** The shapes a drawing's ids are counted in blocks of, each block a drawing's own. */
const shapeBlock = 1024;

/** The blocks of shape ids `count` shapes take, the first id of a block being no shape's. */
export function shapeBlocks(count: number): number {
    return Math.floor(count / shapeBlock) + 1;
}

/**
 * The drawing that gives each comment its box (VML, ECMA-376 Part 4, §19), as Excel writes it: beside its cell, in Excel's own
 * colours, as high as its text needs, and hidden unless it is kept open.
 * @param w - Where it is written.
 * @param comments - The worksheet's.
 * @param ids - The workbook's ids.
 * @param block - The first block of shape ids that is this drawing's, from one.
 */
export function writeCommentsDrawing(w: XmlTextWriter, comments: SheetComments, ids: CommentIds, block: number): void {
    const columns = new SheetAxis(maxColumns, standardColumn, comments.columns.flatMap((column): AxisSpan[] => {
        const { first, last, width, hidden } = column;
        if (hidden === true) return [{ first, last, size: 0 }];
        return width === undefined || width === null ? [] : [{ first, last, size: Math.floor((256 * width + 18) / 256 * 7) }];
    }));
    const rows = new SheetAxis(maxRows, standardRow, comments.hiddenRows.map(run => ({ ...run, size: 0 })));
    w.start('xml');
    w.attribute('xmlns:v', 'urn:schemas-microsoft-com:vml');
    w.attribute('xmlns:o', 'urn:schemas-microsoft-com:office:office');
    w.attribute('xmlns:x', 'urn:schemas-microsoft-com:office:excel');
    w.start('o:shapelayout');
    w.attribute('v:ext', 'edit');
    empty(w, 'o:idmap', [['v:ext', 'edit'], ['data', Array.from({ length: shapeBlocks(comments.placed.length) }, (_, i) => String(block + i)).join(',')]]);
    w.end();
    w.start('v:shapetype');
    for (const [name, value] of [['id', '_x0000_t202'], ['coordsize', '21600,21600'], ['o:spt', '202'], ['path', 'm,l,21600r21600,l21600,xe']] as const) w.attribute(name, value);
    empty(w, 'v:stroke', [['joinstyle', 'miter']]);
    empty(w, 'v:path', [['gradientshapeok', 't'], ['o:connecttype', 'rect']]);
    w.end();
    comments.placed.forEach((placed, i) => {
        const { row, column } = placeOfComment(placed);
        const { text, isOpen } = commentOnCell(placed, ids);
        const height = boxHeight(text);
        // To the right of its cell and a little above, and inside the sheet where it would pass its last column or row.
        const left = Math.max(0, Math.min(columns.startOf(column) + columns.sizeOf(column) + boxBeside, columns.length - boxWidth));
        const top = Math.max(0, Math.min(Math.max(rows.startOf(row) - boxAbove, boxFirstRow), rows.length - height));
        w.start('v:shape');
        w.attribute('id', `_x0000_s${String(block * shapeBlock + i + 1)}`);
        w.attribute('type', '#_x0000_t202');
        w.attribute('style', `position:absolute;margin-left:${points(left)};margin-top:${points(top)};width:${points(boxWidth)};height:${points(height)};z-index:${String(i + 1)};visibility:${isOpen ? 'visible' : 'hidden'}`);
        w.attribute('fillcolor', '#ffffe1');
        w.attribute('o:insetmode', 'auto');
        empty(w, 'v:fill', [['color2', '#ffffe1']]);
        empty(w, 'v:shadow', [['on', 't'], ['color', 'black'], ['obscured', 't']]);
        empty(w, 'v:path', [['o:connecttype', 'none']]);
        w.start('v:textbox');
        w.attribute('style', 'mso-direction-alt:auto');
        w.start('div');
        w.attribute('style', 'text-align:left');
        w.text('');
        w.end();
        w.end();
        w.start('x:ClientData');
        w.attribute('ObjectType', 'Note');
        w.element('x:MoveWithCells', null);
        w.element('x:SizeWithCells', null);
        w.element('x:Anchor', [...columns.at(left), ...rows.at(top), ...columns.at(left + boxWidth), ...rows.at(top + height)].map(String).join(', '));
        w.element('x:AutoFill', 'False');
        w.element('x:Row', String(row));
        w.element('x:Column', String(column));
        if (isOpen) w.element('x:Visible', null);
        w.end();
        w.end();
    });
    w.end();
}

/** An element of attributes alone. */
function empty(w: XmlTextWriter, name: string, attributes: readonly (readonly [string, string])[]): void {
    w.start(name);
    for (const [key, value] of attributes) w.attribute(key, value);
    w.end();
}

/** A length in pixels as points, three quarters each. */
function points(pixels: number): string {
    return `${String(pixels * 0.75)}pt`;
}

/** How high a Note's box is for its text: Excel's own for a new one, or as many lines as the text takes in the box's width, a character
 * of East Asia's taken as wide as it is high. An estimate, which only a font could make exact. */
function boxHeight(text: string): number {
    const lines = text.split('\n').reduce((sum, line) => {
        let width = 0;
        for (const character of line) width += character >= '\u1100' ? 12 : 7;
        return sum + Math.max(1, Math.ceil(width / (boxWidth - 12)));
    }, 0);
    return Math.max(boxLeast, lines * 15 + 10);
}
