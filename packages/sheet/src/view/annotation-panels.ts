// Notes and Comment Threads (ADR-0776): the Comments item's menu, the panels beside a cell, and the step from one to
// the next.

import type { GridHandle, GridSelection } from '@ex-grid/core';
import {
    CellRange, SheetEdit, sameAnnotation, sameCommentAuthor, type CellAddress, type Sheet, type CellAnnotation, type CellComment,
    type CellNote, type CommentAuthor, type CommentThread,
} from '@ex-grid/sheet-engine';
import { unreachable } from '../must';
import type { SheetRow } from '../sheet-row';
import type { SheetAnnotationRefusal } from '../sheet-words';
import { annotationCommands, annotationStep, momentText } from '../sheet-annotations';
import type { SheetAnnotationKey } from '../sheet-annotation-keys';
import { SheetNotePanel, SheetThreadPanel } from '../sheet-annotation-panel';
import { choiceOf, type SheetToolbarChoice } from '../sheet-choices';
import type { SheetContextActions } from '../sheet-context-commands';
import type { SheetHost } from './sheet-host';

/** What the Annotations ask of the Sheet. */
export type AnnotationPanelsHost = Pick<SheetHost,
    'clock' | 'element' | 'focusCell' | 'grid' | 'isEditing' | 'notice' | 'operations' | 'options' | 'panels' | 'rangeOf'
    | 'refusals' | 'select' | 'source' | 'words' | 'workbook'>;

// A cell as a panel or a menu read it: what is said about it, and its Entry.
interface CellRead {
    readonly annotation: CellAnnotation | undefined;
    readonly entry: string;
}

const sameRead = (a: CellRead, b: CellRead): boolean => a.entry === b.entry
    && (a.annotation === undefined || b.annotation === undefined ? a.annotation === b.annotation : sameAnnotation(a.annotation, b.annotation));

/** Opens, writes and deletes the Annotations of cells, and steps through them. */
export class AnnotationPanels {
    readonly #sheet: AnnotationPanelsHost;

    constructor(sheet: AnnotationPanelsHost) {
        this.#sheet = sheet;
    }

    /** The Comments item's list, as ADR-0776 section 4 has it. */
    menu(): SheetToolbarChoice[] {
        const words = this.#sheet.words;
        const opens = { opensPopover: true } as const;
        return [
            choiceOf(words.command('newComment'), () => { this.open('thread'); }, opens),
            choiceOf(words.command('newNote'), () => { this.open('note'); }, opens),
            choiceOf(words.annotation('menu.delete'), () => {
                this.#onAnnotations(({ sheet, selection }) => {
                    const ranges = selection.ranges.map(this.#sheet.rangeOf);
                    if (!sheet.annotations.some(({ address }) => ranges.some(range => range.contains(address)))) return 'noneSelected';
                    if (!this.#sheet.refusals.refusedByProtection()) this.#sheet.operations.perform(SheetEdit.clearAnnotations(ranges));
                    return undefined;
                });
            }),
            choiceOf(words.annotation('menu.previous'), () => { this.#step(true); }),
            choiceOf(words.annotation('menu.next'), () => { this.#step(false); }),
        ];
    }

    /** What the Context Menu offers for the Focus's cell: each command acts on what the cell had as the menu opened, or
     * says that it has changed. */
    actions(): SheetContextActions['annotation'] {
        const { sheet } = this.#sheet.source;
        const address = this.#sheet.focusCell;
        if (address === undefined) return [];
        const opened = this.#cellRead(sheet, address);
        return annotationCommands(opened.annotation).map(command => ({
            command,
            invoke: () => {
                switch (command) {
                    case 'newComment':
                    case 'replyToComment':
                        this.open('thread');
                        return;
                    case 'newNote':
                    case 'editNote':
                        this.open('note');
                        return;
                    case 'deleteComment':
                    case 'deleteNote':
                        this.#onAnnotations(({ sheet: now, address: at }) => {
                            if (now !== sheet || !at.equals(address) || !sameRead(this.#cellRead(now, at), opened)) return 'changed';
                            if (!this.#sheet.refusals.refusedByProtection()) this.#sheet.operations.perform(SheetEdit.clearAnnotations([new CellRange(at)]));
                            return undefined;
                        });
                        return;
                    default: unreachable(command);
                }
            },
        }));
    }

    // What a command of Notes and Comments acts on: the Sheet shown, the Selection as the grid holds it now and its Focus's cell. `act`
    // answers why it did nothing, which the notice says; refused while an edit is open and where no cell is selected.
    #onAnnotations(act: (over: { readonly grid: GridHandle<SheetRow>; readonly sheet: Sheet; readonly selection: GridSelection; readonly address: CellAddress }) => SheetAnnotationRefusal | undefined): void {
        const grid = this.#sheet.grid;
        if (grid === undefined) return;
        const { selection } = grid.readView();
        const refused = selection.focus === undefined ? 'noCell' : this.#sheet.isEditing ? 'editing'
            : act({ grid, sheet: this.#sheet.source.sheet, selection, address: this.#sheet.source.places.address(selection.focus) });
        if (refused !== undefined) this.#sheet.notice.tell(this.#sheet.words.annotationRefused(refused), { outlivesMove: true });
    }

    // Moves the Focus to the Annotation after the Focus's cell, or before it, going round. One on a hidden row or column is passed over,
    // as the grid shows no cell for it.
    #step(previous: boolean): void {
        this.#onAnnotations(({ sheet, address }) => {
            const { places } = this.#sheet.source;
            const to = annotationStep(sheet.annotations.filter(cell => places.position(cell.address) !== undefined), address, previous);
            if (to === undefined) return 'none';
            this.#sheet.select(new CellRange(to.address));
            return undefined;
        });
    }

    /** Opens what the Focus's cell has, a Note or a Comment Thread, or a new one of `kind` where it has none (ADR-0776
     * section 4). On a Protected Sheet what is there is shown to be read, and nothing new is begun. */
    open(kind: SheetAnnotationKey): void {
        this.#onAnnotations(({ grid, sheet, selection, address }) => {
            const opened = sheet.annotationAt(address);
            if (opened === undefined && this.#sheet.refusals.refusedByProtection()) return undefined;
            if (opened === undefined ? kind === 'note' : opened.kind === 'note') this.#openNote(grid, sheet, selection, address, opened?.kind === 'note' ? opened : undefined);
            else this.#openThread(grid, sheet, selection, address, opened?.kind === 'thread' ? opened : undefined);
            return undefined;
        });
    }

    #openNote(grid: GridHandle<SheetRow>, sheet: Sheet, selection: GridSelection, address: CellAddress, opened: CellNote | undefined): void {
        const words = this.#sheet.words;
        const author = this.#sheet.options.commentAuthor;
        // What was read as the panel opened stands against the cell until it closes: another's words are not written over unseen.
        const against = this.#cellRead(sheet, address);
        // As Excel's begins, where the Consumer said who is writing: the name on a line of its own.
        const begins = author === undefined ? '' : `${author.name}:\n`;
        const panel: SheetNotePanel = new SheetNotePanel(this.#sheet.element.ownerDocument, words, opened === undefined ? begins : opened.text, sheet.isProtected, {
            ok: text => this.#sheet.panels.annotation.settle(panel, () => {
                if (text.trim() === '' || (opened === undefined && text.trim() === begins.trim())) return words.annotationRefused('empty');
                if (opened?.text === text) return undefined;
                return this.#annotate(sheet, address, against, { kind: 'note', author: opened === undefined ? this.#commentAuthor().name : opened.author, text });
            }),
            cancel: () => { this.#sheet.panels.annotation.cancel(panel); },
        });
        this.#show(grid, selection, panel, words.annotationTitle('note', address), () => panel.element);
    }

    #openThread(grid: GridHandle<SheetRow>, sheet: Sheet, selection: GridSelection, address: CellAddress, opened: CommentThread | undefined): void {
        const words = this.#sheet.words;
        // What the panel shows, and the cell as it was read then, which every action is taken against.
        let shown = opened;
        let against = this.#cellRead(sheet, address);
        let editing: ((open: boolean) => void) | undefined;
        const zone = this.#sheet.clock.zoneOf(this.#sheet.options);
        // Puts `next` in place of what the panel shows; where the cell has something else by now, the panel shows that instead.
        const put = (next: CommentThread | undefined): string | undefined => {
            if (!this.#sheet.panels.annotation.is(panel)) return undefined;
            const refused = this.#annotate(sheet, address, against, next);
            const now = this.#cellRead(sheet, address);
            if (refused === undefined) {
                shown = next;
                against = now;
            }
            else if (now.annotation?.kind !== 'note' && !sameRead(now, against)) {
                shown = now.annotation;
                against = now;
                panel.show(shown);
            }
            return refused;
        };
        const done = (refused: string | undefined): string | undefined => this.#sheet.panels.annotation.settle(panel, () => refused);
        const panel: SheetThreadPanel = new SheetThreadPanel(this.#sheet.element.ownerDocument, words, opened, {
            isOwn: comment => sameCommentAuthor(comment.author, this.#commentAuthor()),
            moment: comment => momentText(comment.posted, zone, sheet.culture),
            readOnly: sheet.isProtected,
        }, {
            post: text => {
                if (text.trim() === '') return words.annotationRefused('empty');
                const comment: CellComment = { author: this.#commentAuthor(), posted: new Date().toISOString(), text };
                return done(put({ kind: 'thread', resolved: false, comments: [...(shown === undefined ? [] : shown.comments), comment] }));
            },
            edit: (at, text) => {
                if (shown === undefined) return undefined;
                if (text.trim() === '') return words.annotationRefused('empty');
                if (shown.comments[at]?.text === text) return undefined;
                const refused = put({ ...shown, comments: shown.comments.map((comment, index) => (index === at ? { ...comment, text } : comment)) });
                if (refused === undefined) panel.show(shown);
                return refused;
            },
            resolve: resolved => {
                if (shown === undefined) return undefined;
                const refused = put({ ...shown, resolved });
                if (refused !== undefined || resolved) return done(refused);
                panel.show(shown);
                panel.takeKeyboard();
                return undefined;
            },
            remove: () => done(put(undefined)),
            cancel: () => { this.#sheet.panels.annotation.cancel(panel); },
            editing: open => { editing?.(open); },
        });
        this.#show(grid, selection, panel, words.annotationTitle('thread', address), context => {
            editing = context.innerPopupChanged;
            return panel.element;
        });
    }

    #show(grid: GridHandle<SheetRow>, selection: GridSelection, panel: SheetNotePanel | SheetThreadPanel, title: string, mount: Parameters<GridHandle<SheetRow>['openPopover']>[0]): void {
        // Beside its cell, which is seen while something is said about it.
        this.#sheet.panels.open(this.#sheet.panels.annotation, { panel, selection }, () => grid.openPopover(mount, title, undefined, 'besideFocus'));
    }

    // What a panel's actions are taken against: what the cell says and what is said about it.
    #cellRead(sheet: Sheet, address: CellAddress): CellRead {
        return { annotation: sheet.annotationAt(address), entry: sheet.getEntryText(address) };
    }

    // Puts `next` on the cell, or takes what it has away, as one step; the words of a refusal, or `undefined`. What the user saw is what
    // was read as the panel showed it, so a cell with something else by now, or moved from there, keeps what it has.
    #annotate(sheet: Sheet, address: CellAddress, against: CellRead, next: CellAnnotation | undefined): string | undefined {
        if (this.#sheet.isEditing) return this.#sheet.words.annotationRefused('editing');
        if (!sameRead(this.#cellRead(sheet, address), against)) return this.#sheet.words.annotationRefused('changed');
        const edit = next === undefined ? SheetEdit.clearAnnotations([new CellRange(address)]) : SheetEdit.annotate(address, next);
        const refusal = this.#sheet.workbook.check(sheet.name, edit);
        if (refusal !== undefined) return this.#sheet.refusals.words(refusal, sheet);
        this.#sheet.operations.perform(edit, undefined, undefined, sheet);
        return undefined;
    }

    // Who is writing: the Consumer's to say, and "Author" where it did not (ADR-0776 section 5).
    #commentAuthor(): CommentAuthor {
        return this.#sheet.options.commentAuthor ?? { name: this.#sheet.words.annotation('author') };
    }
}
