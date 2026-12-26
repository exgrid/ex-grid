// A Sheet's Annotations as JSON (C#'s AnnotationJson.cs; ADR-0776): what a Sheet Document records from version 18, and what an
// edit and a copied block carry between .NET and the browser, one form for all three.
import { checkedAnnotation, type AnnotatedCell, type CellAnnotation, type CellComment, type CommentAuthor } from './annotation';
import { CellAddress } from './cell-address';
import type { JsonElement, JsonWriter } from './json-element';
import { made, Parts } from './json-parts';
import { SheetDocumentError } from './sheet-document-parts';

/**
 * Writes `cells` as the array `name` of the object being written: for each its cell, `"at"`, and either `"note"`, its `"author"`
 * where it has one and its `"text"`, or `"thread"`, `"resolved"` where it is and its `"comments"`. @internal
 */
export function writeAnnotations(json: JsonWriter, name: string, cells: readonly AnnotatedCell[]): void {
    json.startArray(name);
    for (const { address, annotation } of cells) {
        json.startObject();
        json.string('at', address.toString());
        if (annotation.kind === 'note') {
            json.startObject('note');
            if (annotation.author !== '') json.string('author', annotation.author);
            json.string('text', annotation.text);
        } else {
            json.startObject('thread');
            if (annotation.resolved) json.boolean('resolved', true);
            json.startArray('comments');
            for (const comment of annotation.comments) writeComment(json, comment);
            json.endArray();
        }
        json.endObject();
        json.endObject();
    }
    json.endArray();
}

function writeComment(json: JsonWriter, { author, posted, text, id }: CellComment): void {
    json.startObject();
    json.startObject('author');
    json.string('name', author.name);
    if (author.userId !== undefined) json.string('userId', author.userId);
    if (author.providerId !== undefined) json.string('providerId', author.providerId);
    json.endObject();
    json.string('posted', posted);
    json.string('text', text);
    if (id !== undefined) json.string('id', id);
    json.endObject();
}

/** Reads what `writeAnnotations` writes. Throws a SheetDocumentError for anything it does not, two on one cell included. @internal */
export function readAnnotations(array: JsonElement): AnnotatedCell[] {
    if (array.kind !== 'array') throw new SheetDocumentError('The Annotations are not an array.');
    const cells = array.items.map(readAnnotatedCell);
    const seen = new Set<number>();
    for (const { address } of cells) {
        if (seen.has(address.key)) throw new SheetDocumentError(`The cell ${address.toString()} has two Annotations.`);
        seen.add(address.key);
    }
    return cells;
}

/** Reads one Annotation and its cell. @internal */
export function readAnnotatedCell(element: JsonElement): AnnotatedCell {
    const parts = new Parts(element, 'an Annotation');
    const at = parts.text('at');
    const address = made(() => CellAddress.parse(at));
    const note = parts.optional('note');
    const thread = note === undefined ? parts.required('thread') : undefined;
    parts.end();
    return { address, annotation: thread === undefined ? readNote(new Parts(parts.required('note'), 'a Note')) : readThread(new Parts(thread, 'a Comment Thread')) };
}

function readNote(parts: Parts): CellAnnotation {
    const author = parts.optional('author') === undefined ? '' : parts.text('author');
    const text = parts.text('text');
    parts.end();
    return made(() => checkedAnnotation({ kind: 'note', author, text }));
}

function readThread(parts: Parts): CellAnnotation {
    const resolved = parts.flag('resolved', false);
    const comments = parts.items('comments').map(readComment);
    parts.end();
    return made(() => checkedAnnotation({ kind: 'thread', comments, resolved }));
}

function readComment(element: JsonElement): CellComment {
    const parts = new Parts(element, 'a Comment');
    const author = readAuthor(new Parts(parts.required('author'), 'the author of a Comment'));
    const posted = parts.text('posted');
    const text = parts.text('text');
    const id = parts.optional('id') === undefined ? undefined : parts.text('id');
    parts.end();
    return { author, posted, text, ...(id === undefined ? {} : { id }) };
}

function readAuthor(parts: Parts): CommentAuthor {
    const name = parts.text('name');
    const userId = parts.optional('userId') === undefined ? undefined : parts.text('userId');
    const providerId = parts.optional('providerId') === undefined ? undefined : parts.text('providerId');
    parts.end();
    return { name, ...(userId === undefined ? {} : { userId }), ...(providerId === undefined ? {} : { providerId }) };
}
