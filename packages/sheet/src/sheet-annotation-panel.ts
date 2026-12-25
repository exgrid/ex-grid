// The panels a Note and a Comment Thread are written in (ADR-0776 section 4), in the grid's popover frame as the rule dialogs stand
// there. Each shows what the cell has and hands what was typed to the Sheet, which changes the cell or says why not; neither
// decides anything. Ctrl+Enter is OK and Post, and Enter ends a line.

import { annotationTextLimit, type CellComment, type CommentThread } from '@ex-grid/sheet-engine';
import type { SheetWords } from './sheet-words';
import { isImeKey } from './ime-key';

/** What the Note's panel tells the Sheet. */
export interface SheetNotePanelHooks {
    /** OK, over the text typed: `undefined` where the cell took it, or why it did not, which the panel shows, staying open. */
    readonly ok: (text: string) => string | undefined;
    /** Cancel, or Close where the Note is only read. */
    readonly cancel: () => void;
}

/** What a thread's panel tells the Sheet: each answers why nothing was changed, which the panel shows, or `undefined`. */
export interface SheetThreadPanelHooks {
    /** Post, over the text of a reply or of a new thread's first Comment. */
    readonly post: (text: string) => string | undefined;
    /** Save, over the new text of the Comment at `at`. */
    readonly edit: (at: number, text: string) => string | undefined;
    /** Resolve Thread, or Reopen. */
    readonly resolve: (resolved: boolean) => string | undefined;
    /** Delete Thread. */
    readonly remove: () => string | undefined;
    /** Cancel, or Close where there is nothing to post. */
    readonly cancel: () => void;
    /** Whether a Comment is being changed in its place, whose Escape goes back to the thread and closes nothing. */
    readonly editing: (open: boolean) => void;
}

/** What a thread's panel says of its Comments. */
export interface SheetThreadFacts {
    /** Whether a Comment is the reader's own, so that it can be changed. */
    readonly isOwn: (comment: CellComment) => boolean;
    /** When a Comment was posted, in the reader's zone and culture. */
    readonly moment: (comment: CellComment) => string;
    /** Whether the thread is only read, as on a Protected Sheet. */
    readonly readOnly: boolean;
}

/** The Note's panel as one opening shows it. */
export class SheetNotePanel {
    readonly element: HTMLElement;
    readonly #field: HTMLTextAreaElement;

    constructor(doc: Document, words: SheetWords, text: string, readOnly: boolean, hooks: SheetNotePanelHooks) {
        this.#field = textField(doc, words.annotation('label.note'), text);
        this.#field.readOnly = readOnly;
        const { foot, refusal, actions } = footOf(doc);
        const ok = (): void => { if (!readOnly) say(refusal, hooks.ok(this.#field.value)); };
        const cancel = button(doc, words.rule('label.cancel'), hooks.cancel);
        if (readOnly) cancel.textContent = words.annotation('close');
        actions.append(...(readOnly ? [] : [button(doc, words.rule('label.ok'), ok)]), cancel);
        this.element = part(doc, 'div', 'ex-sheet-rule ex-sheet-annotation');
        this.element.append(this.#field, foot);
        this.element.addEventListener('input', () => { refusal.textContent = ''; });
        this.element.addEventListener('keydown', event => {
            if (!isControlEnter(event)) return;
            event.preventDefault();
            ok();
        });
    }

    /** Puts the keyboard at the end of the text, where Excel's stands. */
    takeKeyboard(): void {
        atEnd(this.#field);
    }
}

/** A Comment Thread's panel as one opening shows it. */
export class SheetThreadPanel {
    readonly element: HTMLElement;
    readonly #doc: Document;
    readonly #words: SheetWords;
    readonly #hooks: SheetThreadPanelHooks;
    readonly #facts: SheetThreadFacts;
    readonly #list: HTMLElement;
    readonly #resolved: HTMLElement;
    readonly #reply: HTMLTextAreaElement;
    readonly #refusal: HTMLElement;
    readonly #actions: HTMLElement;
    readonly #cancel: HTMLButtonElement;
    #thread: CommentThread | undefined;
    // Whether the reply's field is shown.
    #replies = false;
    // The Comment being changed in its place, and what was typed for it.
    #changing: { readonly at: number; readonly field: HTMLTextAreaElement } | undefined;

    constructor(doc: Document, words: SheetWords, thread: CommentThread | undefined, facts: SheetThreadFacts, hooks: SheetThreadPanelHooks) {
        this.#doc = doc;
        this.#words = words;
        this.#hooks = hooks;
        this.#facts = facts;
        this.#list = part(doc, 'ul', 'ex-sheet-comments');
        this.#list.setAttribute('aria-label', words.annotation('label.comments'));
        // A list longer than its height is scrolled by the keyboard as well.
        this.#list.tabIndex = 0;
        this.#resolved = part(doc, 'div', 'ex-sheet-rule-hint');
        this.#resolved.textContent = words.annotation('resolved');
        const name = words.annotation(thread === undefined ? 'label.comment' : 'label.reply');
        this.#reply = textField(doc, name, '');
        this.#reply.placeholder = name;
        const { foot, refusal, actions } = footOf(doc);
        this.#refusal = refusal;
        this.#actions = actions;
        this.#cancel = button(doc, '', () => {
            if (this.#changing === undefined) hooks.cancel();
            else this.#leaveChange();
        });
        this.element = part(doc, 'div', 'ex-sheet-rule ex-sheet-annotation');
        this.element.append(this.#list, this.#resolved, this.#reply, foot);
        this.element.addEventListener('input', () => { refusal.textContent = ''; });
        this.element.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !isImeKey(event) && this.#changing !== undefined) {
                event.preventDefault();
                event.stopPropagation();
                this.#leaveChange();
            }
            else if (isControlEnter(event)) {
                event.preventDefault();
                if (this.#changing === undefined) this.#post();
                else this.#save();
            }
        });
        this.show(thread);
    }

    /** Shows `thread` in place of the one shown: what is typed stays. */
    show(thread: CommentThread | undefined): void {
        this.#thread = thread;
        const words = this.#words;
        const { readOnly } = this.#facts;
        const at = this.#changing?.at;
        const changed = at === undefined ? undefined : thread?.comments[at];
        if (this.#changing !== undefined && (changed === undefined || !this.#mayChange(changed))) this.#endChange();
        this.#list.replaceChildren(...(thread?.comments ?? []).map((comment, index) => this.#comment(comment, index))); // oxlint-disable-line ex-grid/no-stand-in-default -- a cell with no thread has no Comments
        this.#list.hidden = thread === undefined;
        const resolved = thread?.resolved === true;
        this.#resolved.hidden = !resolved;
        // A resolved thread takes no reply until it is reopened, and a Comment being changed has the panel to itself.
        const replies = !readOnly && !resolved && this.#changing === undefined;
        this.#replies = replies;
        this.#reply.hidden = !replies;
        const main = this.#changing !== undefined ? [button(this.#doc, words.annotation('save'), () => { this.#save(); })]
            : replies ? [button(this.#doc, words.annotation('post'), () => { this.#post(); })]
                : resolved && !readOnly ? [button(this.#doc, words.annotation('reopen'), () => { this.#answer(this.#hooks.resolve(false)); })] : [];
        const whole = thread === undefined || readOnly || this.#changing !== undefined ? [] : [
            ...(resolved ? [] : [button(this.#doc, words.annotation('resolve'), () => { this.#answer(this.#hooks.resolve(true)); })]),
            button(this.#doc, words.annotation('deleteThread'), () => { this.#answer(this.#hooks.remove()); }),
        ];
        this.#cancel.textContent = this.#changing !== undefined || replies ? words.rule('label.cancel') : words.annotation('close');
        // What is typed and Cancel stay side by side where a narrow panel takes two lines.
        const last = part(this.#doc, 'div', 'ex-popover-actions');
        last.append(...main, this.#cancel);
        this.#actions.replaceChildren(...whole, last);
    }

    /** Puts the keyboard where the next thing is typed, or on Reopen or Close where nothing is, never on Delete Thread; the last Comment in view. */
    takeKeyboard(): void {
        this.#list.scrollTop = this.#list.scrollHeight;
        if (this.#changing !== undefined) atEnd(this.#changing.field);
        else if (this.#replies) atEnd(this.#reply);
        else this.#actions.lastElementChild?.querySelector('button')?.focus({ preventScroll: true });
    }

    #mayChange(comment: CellComment): boolean {
        return !this.#facts.readOnly && this.#thread?.resolved === false && this.#facts.isOwn(comment);
    }

    #comment(comment: CellComment, at: number): HTMLElement {
        const doc = this.#doc;
        const made = part(doc, 'li', 'ex-sheet-comment');
        const head = part(doc, 'div', 'ex-sheet-comment-head');
        const author = part(doc, 'span', 'ex-sheet-comment-author');
        author.textContent = comment.author.name;
        const when = doc.createElement('time');
        when.dateTime = comment.posted;
        const moment = this.#facts.moment(comment);
        when.textContent = moment;
        head.append(author, when);
        made.append(head);
        if (this.#changing?.at === at) {
            const holder = doc.createElement('div');
            holder.tabIndex = -1;
            holder.append(this.#changing.field);
            made.append(holder);
            return made;
        }
        if (this.#changing === undefined && this.#mayChange(comment)) {
            const word = this.#words.annotation('edit');
            const edit = button(doc, word, () => {
                this.#changing = { at, field: textField(doc, word, comment.text) };
                this.#hooks.editing(true);
                this.#refusal.textContent = '';
                this.show(this.#thread);
                // The one field that stands inside the list, which the browser's own focus scrolls: to a text field only as far as
                // its caret's line, to anything else whole. So what holds the field takes the focus first, and not the Comment, which
                // is taller by its head: where the list has room for the field alone, the field is what stands in view.
                this.#changing.field.parentElement?.focus();
                atEnd(this.#changing.field);
            });
            // Several of them stand in one thread, so each says which Comment it is of.
            edit.setAttribute('aria-label', `${word}, ${moment}`);
            head.append(edit);
        }
        const text = part(doc, 'div', 'ex-sheet-comment-text');
        text.textContent = comment.text;
        made.append(text);
        return made;
    }

    #post(): void {
        if (this.#replies) this.#answer(this.#hooks.post(this.#reply.value));
    }

    #save(): void {
        const changing = this.#changing;
        if (changing === undefined) return;
        const refused = this.#hooks.edit(changing.at, changing.field.value);
        this.#answer(refused);
        if (refused === undefined) this.#leaveChange();
    }

    #answer(refused: string | undefined): void {
        say(this.#refusal, refused);
    }

    #endChange(): void {
        this.#changing = undefined;
        this.#hooks.editing(false);
    }

    #leaveChange(): void {
        this.#endChange();
        this.#refusal.textContent = '';
        this.show(this.#thread);
        this.takeKeyboard();
    }
}

const isControlEnter = (event: KeyboardEvent): boolean =>
    event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && !isImeKey(event);

function part(doc: Document, tag: string, className: string): HTMLElement {
    const made = doc.createElement(tag);
    made.className = className;
    return made;
}

function button(doc: Document, text: string, press: () => void): HTMLButtonElement {
    const made = doc.createElement('button');
    made.type = 'button';
    made.className = 'ex-sheet-rule-button';
    made.textContent = text;
    made.addEventListener('click', press);
    return made;
}

function textField(doc: Document, name: string, text: string): HTMLTextAreaElement {
    const made = doc.createElement('textarea');
    made.setAttribute('aria-label', name);
    made.rows = 4;
    made.maxLength = annotationTextLimit;
    made.value = text;
    return made;
}

// Shows why nothing was changed, or nothing where it was.
function say(refusal: HTMLElement, refused: string | undefined): void {
    refusal.textContent = refused === undefined ? '' : refused;
}

function atEnd(field: HTMLTextAreaElement): void {
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
}

function footOf(doc: Document): { readonly foot: HTMLElement; readonly refusal: HTMLElement; readonly actions: HTMLElement } {
    const refusal = part(doc, 'div', 'ex-sheet-rule-refusal');
    refusal.setAttribute('role', 'alert');
    const actions = part(doc, 'div', 'ex-popover-actions');
    const foot = part(doc, 'div', 'ex-sheet-rule-foot');
    foot.append(refusal, actions);
    return { foot, refusal, actions };
}
