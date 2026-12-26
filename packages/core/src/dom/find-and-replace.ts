// Find and Replace in a grid (ADR-0055, ADR-0332, ADR-0333, ADR-0470). The source answers where the next match is, and the
// Consumer writes what a Replace All replaces: the grid asks, holds the current match, marks what matches in the rows and
// headers it paints, and says what came of it in the panel. What the panel holds outlives it, as Excel's dialog's does.

import { isA } from './any-window';
import { commitAlreadyLandedId, commitCancelledId, replaceCellChangedId } from '../chrome/refusal-words';
import { findOutcomeText, findPanelLabelIds, type FindOutcome, type FindPanelRefusedCell } from '../chrome/find-panel-labels';
import { filledWords } from '../chrome/filled-words';
import type { HeaderGroupLayout } from '../columns/header-groups';
import { textFor } from '../cells/display-text';
import { GridEditIntent, type EditVerdict } from '../cells/edit-intent';
import { inScope, matcherOf, patternOf, type GridFindPattern, type GridFindRequest, type GridFindResult } from '../finding/find';
import type { GridFindAllMatch, GridFindAllPage, GridFindAllRequest } from '../finding/find-all';
import { columnHeaderId, findHeaders, groupHeaderId, matchingHeaders, sameHeaders, type FindHeader } from '../finding/header-find';
import { headerAfterAnswer, headerBeforeAsking } from '../finding/header-find-walk';
import { replacedEntry, type GridReplaceRequest, type GridReplaceResult } from '../finding/replace';
import { frozenList } from '../frozen-list';
import { itemAt } from '../must';
import { isThenable } from '../thenable';
import type { MatchMark } from '../paint/cell-classes';
import { cell as cellPosition, sameCell, type CellPosition } from '../selection/cell';
import { fromCorners } from '../selection/range';
import type { Selection } from '../selection/selection';
import type { GridSource } from '../source/grid-source';
import { InMemoryGridSource } from '../source/in-memory-source';
import { SlottedFindPanel } from './grid-chrome';
import { FindPanel, type FindHeld, type FindPlace } from './find-panel';
import { FindAllList, findAllVisibleLines, type GridFindAllLine, type GridFindAllList } from './find-all-list';
import { headerOf, type GridColumn, type ResolvedColumn } from './grid-column';
import { checkedChoices, choicesOf, readEntry } from './column-editor';
import type { GridHost } from './grid-host';
import type { HeaderMatches } from './header-band';

/** What Find asks of the grid. */
export type FindHost<Row> = Pick<GridHost<Row>,
    'commits' | 'destroyed' | 'entries' | 'extent' | 'gate' | 'inHand' | 'inputOrder' | 'invalidate' | 'kept'
    | 'keyboard' | 'labelOf' | 'live' | 'options' | 'popovers' | 'reveals' | 'root' | 'rowHeadings' | 'sequence'
    | 'settled' | 'source' | 'state' | 'statusLine' | 'totalRows' | 'userWrites' | 'works' | 'writeKeys'>;

// The names of columns, as a request carries them.
function named<Row>(columns: readonly ResolvedColumn<Row>[]): readonly string[] {
    return frozenList(columns.map(({ column }) => column.name));
}

/** Whether a Consumer's answer to a Replace All is one: a count, or the cells refused, under a version. */
function isReplaceResult(value: unknown): value is GridReplaceResult {
    if (typeof value !== 'object' || value === null) return false;
    const { kind, count, cells, rowSequenceVersion } = value as {
        readonly kind?: unknown; readonly count?: unknown; readonly cells?: unknown; readonly rowSequenceVersion?: unknown;
    };
    if (typeof rowSequenceVersion !== 'number') return false;
    return (kind === 'replaced' && typeof count === 'number' && Number.isSafeInteger(count) && count >= 0)
        || (kind === 'refused' && Array.isArray(cells) && cells.length > 0);
}

/**
 * What the painted cells are judged by while the find panel holds a search (ADR-0332 §4): the rule and the
 * pattern, made once per search and kept while neither changes, so a row whose marks did not move is not
 * painted again (ADR-0003). The reference rule is Find's own over the displayed text.
 */
export class MatchMarks<Row> {
    readonly rule: ((row: Row, column: GridColumn<Row>, pattern: GridFindPattern) => boolean) | undefined;
    readonly pattern: GridFindPattern;
    readonly #judge: (row: Row, column: GridColumn<Row>) => boolean;
    readonly #matcher: (shown: string) => boolean;

    /** `rule` undefined is the reference rule. */
    constructor(rule: ((row: Row, column: GridColumn<Row>, pattern: GridFindPattern) => boolean) | undefined, pattern: GridFindPattern) {
        this.rule = rule;
        this.pattern = pattern;
        const matches = matcherOf(pattern);
        this.#matcher = matches;
        if (rule === undefined) {
            this.#judge = (row, column) => matches(textFor(column, column.value(row)));
        } else {
            this.#judge = (row, column) => {
                const answer: unknown = rule(row, column, pattern);
                if (typeof answer !== 'boolean') {
                    throw new TypeError(`findMatch answered ${typeof answer} for column '${column.name}': it answers whether the cell matches, true or false (ADR-0332).`);
                }
                return answer;
            };
        }
    }

    same(rule: MatchMarks<Row>['rule'], held: FindHeld): boolean {
        return rule === this.rule && held.text === this.pattern.text && held.matchCase === this.pattern.matchCase
            && held.wholeCell === this.pattern.wholeCell;
    }

    /** Whether the cell matches; `shown` is its displayed text where the caller has it already, which the
     * reference rule judges. */
    matches(row: Row, column: GridColumn<Row>, shown?: string): boolean {
        return shown !== undefined && this.rule === undefined ? this.#matcher(shown) : this.#judge(row, column);
    }
}

/** What the header band marks (ADR-0333 §1), judged once per search, columns, layout and current header, never per frame. */
interface JudgedHeaders<Row> extends HeaderMatches {
    readonly pattern: GridFindPattern;
    readonly columns: readonly ResolvedColumn<Row>[];
    readonly layout: HeaderGroupLayout;
    readonly current: string | undefined;
}

/** How many entries of a Find All's list one page asks for (ADR-0470 §2). */
const findAllPageSize = 100;

// What a find panel slot's own Find All list must be (ADR-0470 §7): its count, its lines and its choice.
function isFindAllList(value: unknown): value is GridFindAllList {
    return typeof value === 'object' && value !== null && 'count' in value && typeof value.count === 'number'
        && 'line' in value && typeof value.line === 'function' && 'choose' in value && typeof value.choose === 'function';
}

function isFindAllLine(value: unknown): value is GridFindAllLine {
    return typeof value === 'object' && value !== null && 'where' in value && typeof value.where === 'string' && 'text' in value && typeof value.text === 'string';
}

/** The list of a Find All while it stands (ADR-0470): what it was asked under, and what has been read of it. */
interface FindAllHeld<Row> {
    readonly source: GridSource<Row>;
    /** The grid's sequence it was read under: a list whose sequence has moved goes (ADR-0470 §5). */
    readonly sequence: number;
    readonly request: Omit<GridFindAllRequest, 'start' | 'count'>;
    readonly columnCount: number;
    /** The headers matched, listed before the rows (ADR-0333 §3). */
    readonly headers: readonly FindHeader[];
    /** How many rows' cells match, once the first page has answered. */
    rowTotal: number | undefined;
    readonly pages: Map<number, readonly GridFindAllMatch[]>;
    readonly asking: Map<number, AbortController>;
    /** The line of the current match, chosen or followed. */
    active: number | undefined;
    /** The current match `active` was read against: when a step or a write moves it, `active` follows (ADR-0470 §4). */
    activeFor: object | undefined;
    /** The lines in view, whose pages are asked one at a time (ADR-0470 §2). */
    view: { readonly first: number; readonly last: number } | undefined;
    /** Why the list went, while it shows only that. */
    gone: 'orderChanged' | 'sourceChanged' | undefined;
    part: FindAllList | undefined;
    /** The list a find panel slot's contents hold themselves (ADR-0470 §7), which the grid only draws. */
    readonly own: GridFindAllList | undefined;
}

/** Find, Replace and Find All over a grid: what the panel holds, the step out, the current match and what is marked as matching. */
export class FindAndReplace<Row> {
    readonly #grid: FindHost<Row>;
    // What the panel holds outlives it, as Excel's dialog's does.
    readonly #held: FindHeld = { text: '', matchCase: false, wholeCell: false, replaceText: '' };
    // What the last step or Replace came to, as the panel says it.
    #outcome: FindOutcome = { kind: 'none' };
    // The step out with the source: cancelled by the next, or by the panel closing. Its answer is somebody else's then.
    #stepping: AbortController | undefined;
    // How many Replace Alls are out with the Consumer.
    #replacing = 0;
    // The current match, a cell or a header: never both.
    #current: { readonly cell: CellPosition; readonly version: number } | undefined;
    #currentHeader: {
        readonly id: string; readonly selection: Selection; readonly columns: readonly ResolvedColumn<Row>[]; readonly layout: HeaderGroupLayout;
    } | undefined;
    // What the rows and the header band were last marked by.
    #matchMarks: MatchMarks<Row> | undefined;
    #judgedHeaders: JudgedHeaders<Row> | undefined;
    // The list of the last Find All while it stands (ADR-0470).
    #list: FindAllHeld<Row> | undefined;

    constructor(grid: FindHost<Row>) {
        this.#grid = grid;
    }

    // Whether anything can answer a Find: a source that has `find` (ADR-0055, ADR-0350 section 16).
    get #canFind(): boolean {
        return this.#grid.source.find !== undefined;
    }

    // Whether a Replace can land (ADR-0332 §2): someone handles the Replace Request, a column is Editable, and a
    // Find is wired, which Replace's next match is.
    get #canReplace(): boolean {
        return this.#grid.options.onReplace !== undefined && this.#grid.options.columns.some(({ editable }) => editable) && this.#canFind;
    }

    /** Ctrl+F, and Ctrl+H with `replace` (ADR-0055, ADR-0332 §2): the find panel in the place of whatever popover
     * stood, taking the keyboard as every popover does (ADR-0039); or, where nothing can search or no Replace
     * can land, a refusal and nothing opened, because the browser's own find would look complete and see only
     * the painted rows. The panel already open stays, only what it shows changing: Ctrl+F turns it back into Find
     * alone, and Ctrl+H shows Replace. Either way its field takes the keyboard with its text selected. */
    open(replace: boolean): void {
        if (!this.#canFind || (replace && !this.#canReplace)) {
            this.#grid.options.onRefused?.({ kind: 'find', reason: replace ? 'replaceUnavailable' : 'unavailable' });
            return;
        }
        this.#current = undefined;
        this.#currentHeader = undefined;
        let panel = this.#grid.popovers.findPlace;
        if (panel === undefined) {
            this.#grid.popovers.close(false);
            panel = this.#panel();
            // A Replace All still out with the Consumer holds a panel opened again too (ADR-0332 §3).
            panel.waitForReplace(this.#replacing > 0);
            this.#grid.popovers.standFindPlace(panel);
        }
        panel.showReplace(replace);
        this.#setOutcome({ kind: 'none' });
        panel.focusField();
    }

    // The find panel for one opening: the built-in one, or the Chrome's findPanel slot (ADR-0390).
    #panel(): FindPlace {
        const doc = this.#grid.root.ownerDocument;
        const label = (id: string): string => this.#grid.labelOf(id);
        const answers = {
            step: (backward: boolean) => { this.#step(backward); },
            replaceOne: () => { this.#replaceOne(); },
            replaceAll: () => { this.#replaceAll(); },
            findAll: () => { this.#listAll(); },
            listFindAll: (list: () => GridFindAllList) => { this.#listOwn(list); },
            dropFindAll: () => { this.#dropList(); },
            heldChanged: () => {
                this.#heldChanged();
                this.#grid.invalidate();
            },
            answered: this.#grid.inputOrder.answer,
        };
        const slot = this.#grid.options.chrome?.findPanel;
        if (slot === undefined) return new FindPanel(doc, this.#held, label, answers);
        return new SlottedFindPanel(doc, slot, this.#held, label,
            {
                ...answers, answered: this.#grid.inputOrder.answerInput, close: () => { this.#grid.popovers.close(true); },
                inTurn: input => { if (!this.#grid.inputOrder.stepInTurn(input)) input(); },
            },
            (control, preventScroll, owed) => { this.#grid.keyboard.giveToChrome(control, preventScroll, owed); });
    }

    /** A panel over a source that no longer finds closes, as a Cancel: nothing could answer its steps
     * (ADR-0055). One offering Replace where none can land any more offers Find alone (ADR-0332 §2). */
    reviewPanel(): void {
        const panel = this.#grid.popovers.findPlace;
        if (panel === undefined) return;
        if (!this.#canFind) {
            this.#grid.popovers.close(true);
        } else if (panel.replaceShown && !this.#canReplace) {
            const held = panel.element.contains(this.#grid.root.ownerDocument.activeElement);
            panel.showReplace(false);
            if (held) panel.focusField();
        }
    }

    /** In each pass, before it paints: what the Focus or the order has moved off is no longer the current match, nor marked
     * as one (ADR-0332 §4), and the list follows (ADR-0470). */
    followFocus(): void {
        this.#forgetMatchOffFocus();
        this.#forgetListOffSequence();
        this.#followCurrent();
        this.#grid.popovers.findPlace?.offerFindAll(this.#canFindAll);
    }

    /** Whether an answer is out that the grid is not settled without (ADR-0220): a step's, or a Replace All's. */
    get out(): boolean {
        return this.#stepping !== undefined || this.#replacing > 0;
    }

    /** The cell that is the current match, or none. */
    get currentCell(): CellPosition | undefined {
        return this.#current?.cell;
    }

    /** A step still out is nobody's any more. */
    giveUpStep(): void {
        this.#stepping?.abort();
        this.#stepping = undefined;
    }

    /** The panel is gone, and its list with it (ADR-0470 §5): a step still out is nobody's (ADR-0055). */
    panelGone(): void {
        this.giveUpStep();
        this.#dropList();
    }

    /** A cell placed as the current match (ADR-0332 §5) lands as a step's own answer does: the find panel stays open with
     * the keyboard where it is. A step still out is answered by it, so what that step's source says afterwards, a give-up
     * included, changes nothing. */
    place(found: CellPosition): void {
        this.giveUpStep();
        this.#grid.kept.reconcile();
        this.#current = { cell: found, version: this.#grid.sequence() };
        this.#currentHeader = undefined;
        this.#setOutcome({ kind: 'found' });
        this.#grid.kept.apply(this.#grid.kept.selection.click(found, this.#grid.extent));
        this.#grid.reveals.showAndFollow(found);
    }

    // What the panel holds, as a step and a mark judge by it.
    #pattern(): GridFindPattern {
        const { text, matchCase, wholeCell } = this.#held;
        return Object.freeze({ text, matchCase, wholeCell });
    }

    // What the last step or Replace came to, said in the panel's outcome line (ADR-0033): a step that moves
    // nothing is otherwise a key that did nothing and said nothing.
    #setOutcome(outcome: FindOutcome): void {
        this.#outcome = outcome;
        this.#grid.popovers.findPlace?.say(findOutcomeText(outcome, id => this.#grid.labelOf(id)));
        this.#grid.invalidate();
    }

    // A step that moved nothing (ADR-0055): the panel says why, and the Consumer is told.
    #refuse(reason: 'notFound' | 'orderChanged' | 'sourceChanged'): void {
        this.#setOutcome({ kind: reason });
        this.#grid.options.onRefused?.({ kind: 'find', reason });
    }

    /**
     * One Find step (ADR-0055): asked of the source with the Focus to start from, the Selection as the scope
     * when it is more than one cell, the columns in their current order and the source's version they were read
     * in. The headers come first in the walk where they are searched (ADR-0333 §3), and the grid holds them, so
     * a header the step reaches before any row is landed on without asking. An answer under another version, or
     * from a source since replaced, moves nothing (ADR-0011, ADR-0142); a found cell becomes the Focus and is
     * revealed. The inputs made while its answer is out wait for it (ADR-0451 section 3); the panel closing makes it
     * nobody's, and an Escape cancels it.
     */
    #step(backward: boolean): void {
        if (this.#grid.inputOrder.stepInTurn(() => { this.#step(backward); })) return;
        const source = this.#grid.source;
        if (this.#grid.popovers.findPlace === undefined || this.#held.text === '' || source.find === undefined) return;
        this.giveUpStep();
        this.#grid.kept.reconcile();
        const selection = this.#grid.kept.selection;
        const scope = !selection.isEmpty && !selection.isOneCell ? selection.ranges : undefined;
        // The headers this step may stop on, read now and carried with it; a Selection as the scope searches
        // none. The header it starts from, when the current match is one.
        const headers = scope === undefined ? this.#headers() : [];
        const fromHeader = this.#currentHeaderIn(headers);
        const pattern = this.#pattern();
        // No match is current until this step finds one (ADR-0332 §4).
        this.#current = undefined;
        this.#currentHeader = undefined;
        const before = headerBeforeAsking(matchingHeaders(headers, pattern), fromHeader, !selection.isEmpty, backward);
        if (before !== undefined) {
            this.#landOnHeader(itemAt(headers, before));
            return;
        }
        // The version is the source's own, which its answer is read against: the grid's goes on past a change
        // of source, which the source's identity tells apart.
        const request: GridFindRequest = Object.freeze({
            ...pattern, backward,
            // From a header the rows are searched from their start (their end, backward): the header rows lie
            // before the first data row (ADR-0333 §3).
            from: selection.isEmpty || fromHeader !== undefined ? undefined : selection.focus,
            scope, columns: named(this.#grid.options.columns),
            rowSequenceVersion: this.#grid.state.rowSequenceVersion,
        });
        const stepping = new AbortController();
        this.#stepping = stepping;
        this.#grid.invalidate();
        // oxlint-disable-next-line ex-grid/no-catch -- a step given up by whoever answers moves nothing and says so; any other failure is rethrown
        const landed = source.find(request, stepping.signal).then(answer => {
            if (this.#grid.destroyed || this.#stepping !== stepping) return;
            this.#stepping = undefined;
            // The grid stands settled again whatever the answer comes to, a defect named included.
            this.#grid.invalidate();
            this.#stepAnswered(request, answer, source, selection, headers);
        }, (error: unknown) => {
            if (this.#grid.destroyed || this.#stepping !== stepping) return;
            this.#stepping = undefined;
            // Given up by a source since replaced: whatever stopped it, it was about rows the grid no longer shows,
            // which the panel says as any answer from such a source (ADR-0142).
            if (source !== this.#grid.source && isA(error, 'DOMException') && error.name === 'AbortError') {
                this.#refuse('sourceChanged');
                return;
            }
            this.#setOutcome({ kind: 'none' });
            // Given up by whoever answers, who says why itself: nothing moves, and no "No match" is claimed for
            // cells nobody read (ADR-0055, ADR-0025).
            if (isA(error, 'DOMException') && error.name === 'AbortError') return;
            throw error;
        });
        // Cancelled by an Escape: nothing moves, and no "No match" is claimed, as for a step given up.
        this.#grid.inputOrder.pendStep(landed, stepping, () => {
            if (this.#stepping !== stepping) return;
            this.#stepping = undefined;
            this.#setOutcome({ kind: 'none' });
        });
    }

    // A step's answer, judged against what it was asked under (ADR-0055, ADR-0333 §3).
    #stepAnswered(request: GridFindRequest, answer: GridFindResult, source: GridSource<Row>, selection: Selection,
        headers: readonly FindHeader[]): void {
        // Another source was handed over while the question was out: the answer, found or not, is about the
        // rows of a source the grid no longer shows (ADR-0011, ADR-0142).
        if (source !== this.#grid.source) {
            this.#refuse('sourceChanged');
            return;
        }
        // The order moved while the question was out: the answer is about positions that no longer stand.
        if (request.rowSequenceVersion !== this.#grid.state.rowSequenceVersion) {
            this.#refuse('orderChanged');
            return;
        }
        // An answer outside the question is the source's defect, named rather than reworded as a reorder: a
        // column it was not asked about, or a row the result does not have.
        const given: unknown = answer;
        if (typeof given !== 'object' || given === null || typeof (given as { readonly found?: unknown }).found !== 'boolean') {
            throw new TypeError('The source\'s find answered something other than a Find result: { found: true, row, column } or '
                + '{ found: false } (ADR-0055).');
        }
        const total = this.#grid.totalRows;
        if (answer.found && (!request.columns.includes(answer.column) || !Number.isInteger(answer.row) || answer.row < 0 || answer.row >= total)) {
            throw new RangeError(`The Find answer (row ${answer.row}, column '${answer.column}') is outside the request: it asked about `
                + `the columns [${request.columns.join(', ')}] of a result of ${total} rows (ADR-0055).`);
        }
        // Whether the walk passes the header rows before it reaches the answer: it wrapped, or there was none.
        // The headers are read again as they stand now, and must stand where they stood when the step was
        // taken; headers that moved meanwhile are the columns having moved, the order changed's other half.
        const answered = answer.found ? cellPosition(answer.row, request.columns.indexOf(answer.column)) : undefined;
        const headersNow = headers.length === 0 ? headers : this.#headers();
        const after = headerAfterAnswer(matchingHeaders(headersNow, patternOf(request)), request.from, answered, request.backward);
        if (after !== undefined) {
            if (!sameHeaders(headers, headersNow)) {
                this.#refuse('orderChanged');
                return;
            }
            this.#landOnHeader(itemAt(headersNow, after));
            return;
        }
        if (!answer.found) {
            this.#refuse('notFound');
            return;
        }
        // A column the request named that has since left the grid: the columns moved while the step was out.
        const column = this.#grid.options.columns.findIndex(({ column: declared }) => declared.name === answer.column);
        if (column < 0) {
            this.#refuse('orderChanged');
            return;
        }
        this.#grid.kept.reconcile();
        const found = cellPosition(answer.row, column);
        this.#current = { cell: found, version: this.#grid.sequence() };
        this.#setOutcome({ kind: 'found' });
        // With a scope the Selection stands and only the Focus moves inside it, so the next step searches the
        // same ranges; without one it collapses onto the match. A scope is kept only while it is the Selection
        // the step was asked under: one the columns moved has been dropped (ADR-0011), and one the user replaced
        // is theirs, and either way the match is clicked onto.
        const held = this.#grid.kept.selection;
        const within = request.scope !== undefined && held === selection && held.contains(found);
        this.#grid.kept.apply(within ? held.focusOn(found, this.#grid.extent) : held.click(found, this.#grid.extent));
        this.#grid.reveals.showAndFollow(found);
    }

    // The headers a step may stop on, in walk order (ADR-0333 §3); none while they are not searched.
    #headers(): readonly FindHeader[] {
        const { findsHeaders, columns, headerLayout } = this.#grid.options;
        return findsHeaders ? findHeaders(columns.map(({ column, header }) => ({ name: column.name, header })), headerLayout) : [];
    }

    // The current header's index among `headers`, wherever the columns have moved it, or none: none is current,
    // the Selection it was found under has been replaced, or it is not among them, and then it is forgotten.
    #currentHeaderIn(headers: readonly FindHeader[]): number | undefined {
        this.#forgetHeaderOffSelection();
        const current = this.#currentHeader;
        if (current === undefined) return undefined;
        const index = headers.findIndex(header => header.id === current.id);
        if (index >= 0) return index;
        this.#dropHeader();
        return undefined;
    }

    // A header found is the current match only under the Selection it was found under: the user has moved,
    // and the next step starts from where they moved to (ADR-0333).
    #forgetHeaderOffSelection(): void {
        const current = this.#currentHeader;
        if (current !== undefined && current.selection !== this.#grid.kept.selection) this.#dropHeader();
    }

    // No header is current any more, and the panel no longer says one was found: it would name a header that
    // is not the current match.
    #dropHeader(): void {
        if (this.#currentHeader === undefined) return;
        this.#currentHeader = undefined;
        if (this.#outcome.kind === 'foundInHeader') this.#setOutcome({ kind: 'none' });
    }

    // A step's header becomes the current match (ADR-0333 §1): the current Match Mark on it, the columns under
    // it scrolled into view across, the panel naming it. The Focus and the Selection stay where they are.
    #landOnHeader(header: FindHeader): void {
        this.#current = undefined;
        const { columns, headerLayout } = this.#grid.options;
        this.#currentHeader = { id: header.id, selection: this.#grid.kept.selection, columns, layout: headerLayout };
        this.#setOutcome({ kind: 'foundInHeader', header: header.text });
        this.#grid.reveals.showColumns(header.firstColumn, header.lastColumn);
    }

    // The current match is the Focus a found step moved to only while the Focus stays there, in the order it
    // was found in: once either moves it is forgotten, not merely hidden, so coming back to that position, or
    // another row arriving there, is not taken for it (ADR-0332 §4). A header found goes with its Selection,
    // and with its header no longer shown.
    #forgetMatchOffFocus(): void {
        this.#forgetHeaderOffSelection();
        // Looked for again only once the columns or the Header Groups have changed, not on every pass.
        const header = this.#currentHeader;
        const { columns, headerLayout } = this.#grid.options;
        if (header !== undefined && (header.columns !== columns || header.layout !== headerLayout)) {
            if (this.#headers().some(({ id }) => id === header.id)) {
                this.#currentHeader = { ...header, columns, layout: headerLayout };
            } else {
                this.#dropHeader();
            }
        }
        const current = this.#current;
        if (current === undefined) return;
        const focus = this.#grid.kept.selection.focus;
        if (focus === undefined || !sameCell(focus, current.cell) || current.version !== this.#grid.sequence()) this.#current = undefined;
    }

    /** What the painted cells are judged by in this pass (ADR-0332 §4), or none while the panel is closed, holds
     * no text, or nobody can judge: the Consumer's rule, else the reference rule where `GridSource.from`'s
     * source answers Find by it. The same instance while nothing it holds changed. */
    marks(): MatchMarks<Row> | undefined {
        const held = this.#held;
        const rule = this.#grid.options.findMatch;
        if (this.#grid.popovers.findPlace === undefined || held.text === '' || (rule === undefined && !(this.#grid.source instanceof InMemoryGridSource))) {
            this.#matchMarks = undefined;
            return undefined;
        }
        const marks = this.#matchMarks;
        if (marks?.same(rule, held) === true) return marks;
        this.#matchMarks = new MatchMarks(rule, this.#pattern());
        return this.#matchMarks;
    }

    /** What the header band marks in this pass (ADR-0333 §1), or none while the panel is closed, holds no text,
     * or the headers are not searched. Judged by the reference rule over the text the header shows, whoever
     * answers Find: the grid holds that text. The same instance while nothing it holds changed. */
    headerMatches(): HeaderMatches | undefined {
        const held = this.#held;
        const { findsHeaders, columns, headerLayout } = this.#grid.options;
        if (this.#grid.popovers.findPlace === undefined || held.text === '' || !findsHeaders) {
            this.#judgedHeaders = undefined;
            return undefined;
        }
        const current = this.#currentHeader?.id;
        const was = this.#judgedHeaders;
        if (was !== undefined && was.columns === columns && was.layout === headerLayout && was.current === current
            && was.pattern.text === held.text && was.pattern.matchCase === held.matchCase && was.pattern.wholeCell === held.wholeCell) {
            return was;
        }
        const pattern = this.#pattern();
        const matches = matcherOf(pattern);
        const mark = (text: string, id: string): MatchMark => (!matches(text) ? 'none' : id === current ? 'current' : 'match');
        const groups = new Map(headerLayout.groups.map(group => [groupHeaderId(group), mark(group.label, groupHeaderId(group))] as const));
        this.#judgedHeaders = {
            pattern, columns, layout: headerLayout, current, groups,
            leaves: columns.map(({ column, header }) => mark(header, columnHeaderId(column.name))),
        };
        return this.#judgedHeaders;
    }

    /**
     * Replace (ADR-0332 §2): the current match written with the replacement, as one Edit Intent with its Edit
     * Verdict, and then the next match found. With no current match, this finds the next one, so the user sees
     * what the next press writes; a current match whose entry no longer matches is passed over to the next. One
     * that cannot be written, its column not Editable, a Reject or the Consumer's refusal, writes nothing and is
     * said, and stays the current match. A verdict or an `onEdit` answered later makes the Replace a Pending
     * Commit with no editor (ADR-0380): an Escape cancels it, and it is said as a write refused. `given` is the
     * choices of the row the match was on, answered later (ADR-0850): the match is taken again from the start, and
     * refused if another row stands there by then.
     */
    #replaceOne(given?: { readonly row: Row; readonly listed: readonly string[] }): void {
        const panel = this.#grid.popovers.findPlace;
        const held = this.#held;
        // While a Replace All is out, its buttons are disabled: a Replace taken now would be judged on rows the
        // Consumer is still writing.
        if (panel?.replaceShown !== true || !this.#canReplace || held.text === '' || this.#replacing > 0) return;
        // Made on the newest rows the source holds, as every write is (ADR-0142 D5).
        this.#grid.source.publishGathered?.();
        this.#grid.kept.reconcile();
        this.#forgetMatchOffFocus();
        const current = this.#current;
        const holding = current === undefined ? undefined : this.#grid.inHand.at(current.cell.row);
        if (current === undefined || holding === undefined) {
            this.#step(false);
            return;
        }
        const { cell } = current;
        // The replacement is written into what the editor would open with, a Sheet's Entry where it declares one, so
        // a Formula stays a Formula (ADR-0332 §2); what the cell paints is what the user sees as they press, and what
        // the write is told it replaces (ADR-0142).
        const painted = this.#grid.entries.paintedTextAt(cell);
        const text = replacedEntry(this.#grid.entries.openingTextAt(cell), this.#pattern(), held.replaceText);
        if (text === undefined) {
            this.#step(false);
            return;
        }
        const resolved = itemAt(this.#grid.options.columns, cell.column);
        const name = resolved.column.name;
        const refused = (reason: string | undefined, byRow = false): void => {
            this.#refuseReplace([{ rowNumber: this.#grid.rowHeadings.numberOf(cell.row), column: headerOf(resolved), reason, byRow }]);
        };
        // With nobody hearing the write, it is refused and said, never a step that looks like it wrote.
        const heard = this.#grid.options.onEdit;
        if (!resolved.editable || heard === undefined) {
            refused(undefined);
            return;
        }
        // A cell whose row answers no takes no write, and is said as the cell (ADR-0520 section 5).
        if (resolved.editableOf !== undefined && !resolved.editableOf(holding.row)) {
            refused(undefined, true);
            return;
        }
        // Read and judged as an edit's commit of the same text is (ADR-0850).
        const editor = resolved.editor;
        if (given !== undefined && given.row !== holding.row) {
            refused(this.#grid.labelOf(replaceCellChangedId));
            return;
        }
        const controller = new AbortController();
        const cancelled = (): void => {
            refused(this.#grid.labelOf(commitCancelledId));
        };
        let listed = given?.listed;
        if (listed === undefined && editor?.kind === 'choice') {
            const answer = choicesOf(editor, holding.row, name);
            if (isThenable(answer)) {
                const { row } = holding;
                this.#grid.inputOrder.pend(answer, { controller, edit: undefined, phase: 'verdict', cancelled }, false, later => {
                    this.#replaceOne({ row, listed: checkedChoices(later, name) });
                    return true;
                });
                return;
            }
            listed = answer;
        }
        const entry = editor === undefined ? undefined : readEntry(editor, resolved.column, text, this.#grid.entries.entryContext(listed));
        if (entry?.kind === 'refused') {
            refused(entry.message);
            return;
        }
        const judged = (verdict: EditVerdict): void => {
            if (verdict.kind === 'reject') {
                refused(verdict.message);
                return;
            }
            // Nothing is written, and the match stays the current one (ADR-0774).
            if (verdict.kind === 'discard') return;
            this.#grid.writeKeys.supersede();
            const intent = new GridEditIntent(holding.row, name, text, painted, painted, controller.signal, entry?.value);
            // The user's own write (D1), noted before the Consumer hears it, and taken back if refused.
            const written = this.#grid.userWrites.note([fromCorners(cell, cell)]);
            const replaced = (): void => {
                const refusal = intent.refusalMessage;
                if (refusal !== undefined) refused(refusal);
                else this.#step(false);
            };
            const answer = this.#grid.gate.hear(() => heard(intent), failed => { this.#grid.gate.answered(intent, written, failed); });
            if (answer === undefined) {
                replaced();
                return;
            }
            this.#grid.inputOrder.pend(answer, {
                controller, edit: undefined, phase: 'intent',
                cancelled: () => {
                    this.#grid.gate.answered(intent, written, true);
                    cancelled();
                },
                answersCancel: () => intent.answeringCancel,
                answeredBeforeCancel: () => { if (!intent.refused) this.#grid.live.sayRefusal(this.#grid.labelOf(commitAlreadyLandedId)); },
            }, false, () => {
                this.#grid.gate.answered(intent, written, false);
                replaced();
                return true;
            }, () => { this.#grid.gate.answered(intent, written, true); });
        };
        // The Consumer's judgement, as at a commit (ADR-0034): a Reject writes nothing. Answered later, it is taken
        // against the rows as they stand then: a source replaced or an order moved meanwhile makes the match another
        // row's, and the Replace is refused as a Replace All's answer is (ADR-0011); a cell whose row or entry changed
        // would be written with text made from what it held before, and is refused aloud.
        const source = this.#grid.source;
        const sequence = this.#grid.sequence();
        const opening = this.#grid.entries.openingTextAt(cell);
        const verdict = this.#grid.commits.verdictOf(resolved, holding.row, text, controller, { edit: undefined, cancelled }, false, answered => {
            this.#grid.source.publishGathered?.();
            if (this.#grid.source !== source) this.#refuse('sourceChanged');
            else if (this.#grid.sequence() !== sequence) this.#refuse('orderChanged');
            else if (this.#grid.inHand.at(cell.row)?.row !== holding.row || this.#grid.entries.openingTextAt(cell) !== opening) refused(this.#grid.labelOf(replaceCellChangedId));
            else judged(answered);
            return true;
        });
        if (verdict !== undefined) judged(verdict);
    }

    /**
     * Replace All (ADR-0332 §3): one Replace Request, raised under the source's version the positions in it were
     * read in, which the Consumer performs and answers, now or later. The grid writes nothing: it says the
     * count, or names the cells the Consumer could not write, and refuses an answer under another version than
     * the request's, or from a source since replaced, as the order having moved (ADR-0011).
     */
    #replaceAll(): void {
        const panel = this.#grid.popovers.findPlace;
        const held = this.#held;
        const replace = this.#grid.options.onReplace;
        if (panel?.replaceShown !== true || !this.#canReplace || held.text === '' || replace === undefined || this.#replacing > 0) return;
        this.#grid.source.publishGathered?.();
        this.#grid.kept.reconcile();
        // The write moves the Focus nowhere, and no match is current after it (ADR-0332 §4).
        this.#current = undefined;
        this.#dropHeader();
        const selection = this.#grid.kept.selection;
        const { columns } = this.#grid.options;
        const request: GridReplaceRequest = Object.freeze({
            ...this.#pattern(), replacement: held.replaceText,
            scope: !selection.isEmpty && !selection.isOneCell ? selection.ranges : undefined,
            columns: named(columns),
            editableColumns: named(columns.filter(({ editable }) => editable)),
            rowEditableColumns: named(columns.filter(({ editableOf }) => editableOf !== undefined)),
            rowSequenceVersion: this.#grid.state.rowSequenceVersion,
        });
        const source = this.#grid.source;
        const answer = this.#grid.gate.asOneStep(() => replace(request));
        if (!isThenable(answer)) {
            this.#replaceAnswered(request, answer, source);
            return;
        }
        // Answered later: until then a second Replace All, raised under the same version over rows the first is
        // still writing, would be performed or not as the answer's timing fell, so the buttons wait for it
        // (the spine's sixth rule).
        this.#replacing += 1;
        // A button that waits disabled drops the keyboard to the page, where no key reaches the panel, Escape
        // included: a Replace button pressed hands it to the find field meanwhile, and has it back once it can be
        // pressed again, where nothing has moved it since, so a second Enter presses it again.
        const doc = this.#grid.root.ownerDocument;
        const pressed = doc.activeElement;
        let lentTo: Element | null = null;
        if (isA(pressed, 'HTMLButtonElement') && panel.element.contains(pressed)) {
            panel.focusField();
            lentTo = doc.activeElement;
        }
        panel.waitForReplace(true);
        this.#grid.invalidate();
        const giveBack = (): void => {
            if (!this.#grid.destroyed && lentTo !== null && doc.activeElement === lentTo && isA(pressed, 'HTMLButtonElement') && pressed.isConnected
                && !pressed.disabled) {
                pressed.focus();
            }
        };
        const answered = (): void => {
            this.#replacing -= 1;
            const standing = this.#grid.popovers.findPlace;
            standing?.waitForReplace(false);
            // A Framework Adapter's slot draws the buttons a round trip away, and may not yet show them waiting at all:
            // given back now, the keyboard would be on a button a drawing still owed disables, which drops it to the
            // page. Where the panel is a slot and a drawing is owed, it is given back once what is owed stands, and the
            // inputs made meanwhile wait for it, so a key lands where it would had the drawing come at once (spine rule
            // 6). What is owed is the grid's whole, which may wait on more than the panel: later, never elsewhere.
            if (lentTo !== null && standing instanceof SlottedFindPanel && this.#grid.settled.slotsOwed && !this.#grid.destroyed) {
                void this.#grid.works.inOrder(async () => { await this.#grid.settled.slotsDrawn(); giveBack(); });
            } else {
                giveBack();
            }
            this.#grid.invalidate();
        };
        // oxlint-disable-next-line ex-grid/no-catch -- the grid stops waiting on a Replace All the Consumer failed, and rethrows the failure
        answer.then(result => {
            answered();
            if (!this.#grid.destroyed) this.#replaceAnswered(request, result, source);
        }, (error: unknown) => {
            answered();
            // Given up by whoever answers, who says why itself (ADR-0240 section 11).
            if (isA(error, 'DOMException') && error.name === 'AbortError') return;
            throw error;
        });
    }

    // A Replace All's answer (ADR-0332 §3).
    #replaceAnswered(request: GridReplaceRequest, result: GridReplaceResult, source: GridSource<Row>): void {
        // The source puts out what the write gathered before the next gesture (D5).
        this.#grid.source.publishGathered?.();
        if (!isReplaceResult(result)) {
            throw new TypeError('onReplace answered something other than a Replace result: it answers replacedCells(count, version) '
                + 'or refusedCells(cells, version), as GridSource.from\'s replace does (ADR-0332).');
        }
        if (result.rowSequenceVersion !== request.rowSequenceVersion || source !== this.#grid.source) {
            this.#refuse('orderChanged');
            return;
        }
        if (result.kind === 'refused') {
            this.#refuseReplace(result.cells.map(cell => {
                const index = request.columns.indexOf(cell.column);
                if (index < 0 || !Number.isInteger(cell.row) || cell.row < 0 || cell.row >= this.#grid.totalRows) {
                    throw new RangeError(`The Replace answer names row ${cell.row}, column '${cell.column}', outside the request: it asked `
                        + `about the columns [${request.columns.join(', ')}] of a result of ${this.#grid.totalRows} rows (ADR-0332).`);
                }
                const now = index < this.#grid.options.columns.length ? itemAt(this.#grid.options.columns, index) : undefined;
                return {
                    rowNumber: this.#grid.rowHeadings.numberOf(cell.row), column: now?.column.name === cell.column ? headerOf(now) : cell.column, reason: cell.message,
                    // Refused with no words in a column that asks the row: it is the cell that takes no write (ADR-0520).
                    byRow: cell.message === undefined && request.rowEditableColumns?.includes(cell.column) === true,
                };
            }));
            return;
        }
        if (result.count === 0) {
            this.#refuse('notFound');
            return;
        }
        this.#grid.statusLine.askSummaryAgain();
        // Its writes may move what matches: a list read before them goes (ADR-0470 §6).
        this.#dropList();
        this.#setOutcome({ kind: 'replaced', count: result.count });
    }

    // A Replace that wrote nothing (ADR-0332 §2): the panel names the cells and why, and the Consumer is told.
    #refuseReplace(cells: readonly FindPanelRefusedCell[]): void {
        this.#setOutcome({ kind: 'replaceRefused', cells });
        this.#grid.options.onRefused?.({ kind: 'find', reason: 'replaceRefused' });
    }

    // ---- Find All (ADR-0470) -----------------------------------------------------------------------------------

    // Whether Find All can be asked (ADR-0470 §1): the source lists every match beside finding the next.
    get #canFindAll(): boolean {
        return this.#grid.source.find !== undefined && this.#grid.source.findAll !== undefined;
    }

    /**
     * Find All (ADR-0470): the list of every match, asked of the source a page at a time under the version its
     * positions are read in, with the headers the grid searches itself listed first (ADR-0333). Its first page is an
     * answer out, as a step's is: the inputs made meanwhile wait for it, and an Escape cancels it (ADR-0451 section 3).
     * The Focus does not move: the list is the whole set, and a line chosen from it moves the Focus there.
     */
    #listAll(): void {
        if (this.#grid.inputOrder.stepInTurn(() => { this.#listAll(); })) return;
        const panel = this.#grid.popovers.findPlace;
        const source = this.#grid.source;
        if (panel === undefined || this.#held.text === '' || !this.#canFindAll) return;
        this.#dropList();
        this.#grid.kept.reconcile();
        const selection = this.#grid.kept.selection;
        const scope = !selection.isEmpty && !selection.isOneCell ? selection.ranges : undefined;
        const pattern = this.#pattern();
        // A Selection as the scope searches no header, as a step's does (ADR-0333 §3).
        const headers = scope === undefined ? this.#headers() : [];
        const request: Omit<GridFindAllRequest, 'start' | 'count'> = Object.freeze({
            ...pattern, scope, columns: named(this.#grid.options.columns),
            rowSequenceVersion: this.#grid.state.rowSequenceVersion,
        });
        const list: FindAllHeld<Row> = {
            source, sequence: this.#grid.sequence(), request, columnCount: request.columns.length,
            headers: matchingHeaders(headers, pattern).map(index => itemAt(headers, index)),
            rowTotal: undefined, pages: new Map(), asking: new Map(), active: undefined, activeFor: undefined, view: undefined, gone: undefined,
            part: undefined, own: undefined,
        };
        this.#showList(panel, list);
        this.#askPage(list, 0, 'first');
    }

    /**
     * Find All with a list the find panel slot's contents hold themselves (ADR-0470 §7), as ExSheet's over its
     * Workbook: asked in its turn, drawn as the grid's own list is, its count and lines the contents', a choice taken in
     * its turn and handed back to them. It goes when the text or an option changes or the panel closes, never with the
     * order: what the contents list is theirs to drop.
     */
    #listOwn(made: () => GridFindAllList): void {
        if (this.#grid.inputOrder.stepInTurn(() => { this.#listOwn(made); })) return;
        const panel = this.#grid.popovers.findPlace;
        if (panel === undefined || this.#held.text === '') return;
        this.#dropList();
        const listed: unknown = made();
        if (!isFindAllList(listed)) throw new TypeError('listFindAll\'s function answers a list: { count, line, choose } (ADR-0470 §7).');
        if (!Number.isInteger(listed.count) || listed.count < 0) {
            throw new RangeError(`listFindAll's list holds ${String(listed.count)} lines: a count is a whole number from 0 (ADR-0470 §7).`);
        }
        const request: Omit<GridFindAllRequest, 'start' | 'count'> = Object.freeze({
            ...this.#pattern(), columns: named(this.#grid.options.columns),
            rowSequenceVersion: this.#grid.state.rowSequenceVersion,
        });
        const list: FindAllHeld<Row> = {
            source: this.#grid.source, sequence: this.#grid.sequence(), request, columnCount: request.columns.length, headers: [],
            rowTotal: listed.count, pages: new Map(), asking: new Map(), active: undefined, activeFor: undefined, view: undefined, gone: undefined,
            part: undefined, own: listed,
        };
        this.#showList(panel, list);
        this.#grid.invalidate();
    }

    // The list's part, made and placed under the panel's contents.
    #showList(panel: FindPlace, list: FindAllHeld<Row>): void {
        this.#list = list;
        const part = new FindAllList(this.#grid.root.ownerDocument, {
            count: () => this.#countOf(list),
            line: index => this.#lineOf(list, index),
            active: () => list.active,
            inView: (first, last) => { this.#inView(list, first, last); },
            choose: index => { this.#choose(list, index); },
            answered: this.#grid.inputOrder.answer,
            label: this.#grid.labelOf(findPanelLabelIds.findAllList),
        }, this.#grid.options.metrics.rowHeightPx);
        list.part = part;
        panel.showFindAll(part.element);
        this.#sayCount(list);
    }

    // The lines the list holds: the headers matched and every row's match, none once it has gone, or `undefined`
    // while the first page is out.
    #countOf(list: FindAllHeld<Row>): number | undefined {
        if (list.gone !== undefined) return 0;
        if (list.own !== undefined) return list.own.count;
        return list.rowTotal === undefined ? undefined : list.headers.length + list.rowTotal;
    }

    // Line `index` in the grid's words (ADR-0470 §3), or `undefined` while its page is not read.
    #lineOf(list: FindAllHeld<Row>, index: number): GridFindAllLine | undefined {
        if (list.own !== undefined) {
            const line: unknown = list.own.line(index);
            if (!isFindAllLine(line)) throw new TypeError(`listFindAll's list answered line ${String(index)} as something other than { where, text } (ADR-0470 §7).`);
            return line;
        }
        const header = list.headers[index];
        if (header !== undefined) {
            return { where: filledWords(this.#grid.labelOf(findPanelLabelIds.findAllInHeader), { column: header.text }), text: header.text };
        }
        const match = this.#matchAt(list, index - list.headers.length);
        if (match === undefined) return undefined;
        const resolved = this.#grid.options.columns.find(({ column }) => column.name === match.column);
        const column = resolved === undefined ? match.column : headerOf(resolved);
        const where = match.rowLabel === undefined
            ? filledWords(this.#grid.labelOf(findPanelLabelIds.findAllInRow), { row: this.#grid.rowHeadings.numbered(match.row), column })
            : filledWords(this.#grid.labelOf(findPanelLabelIds.findAllInLabelledRow), { row: match.rowLabel, column });
        return { where, text: match.text };
    }

    // The row match at `at` among the rows' matches, where its page has been read.
    #matchAt(list: FindAllHeld<Row>, at: number): GridFindAllMatch | undefined {
        if (at < 0) return undefined;
        return list.pages.get(Math.floor(at / findAllPageSize))?.[at % findAllPageSize];
    }

    // What the count line says (ADR-0470 §3, §5).
    #sayCount(list: FindAllHeld<Row>): void {
        const count = this.#countOf(list);
        const text = list.gone !== undefined ? this.#grid.labelOf(list.gone === 'orderChanged' ? findPanelLabelIds.orderChanged : findPanelLabelIds.sourceChanged)
            : count === undefined ? ''
                : count === 0 ? this.#grid.labelOf(findPanelLabelIds.findAllNone)
                    : count === 1 ? this.#grid.labelOf(findPanelLabelIds.findAllFoundOne)
                        : filledWords(this.#grid.labelOf(findPanelLabelIds.findAllFound), { count: String(count) });
        list.part?.say(text);
    }

    // The list's lines from `first` to `last` are in view: their pages are asked, and the next one ahead, one at a time
    // (ADR-0470 §2): a page asked while another is out waits for it.
    #inView(list: FindAllHeld<Row>, first: number, last: number): void {
        list.view = { first, last };
        if (this.#list !== list || list.own !== undefined || list.gone !== undefined || list.rowTotal === undefined || list.asking.size > 0) return;
        const rows = list.rowTotal;
        const from = Math.max(0, first - list.headers.length);
        const to = Math.min(rows - 1, last - list.headers.length + findAllVisibleLines);
        for (let page = Math.floor(from / findAllPageSize); page <= Math.floor(to / findAllPageSize); page++) {
            if (!list.pages.has(page)) {
                this.#askPage(list, page, undefined);
                return;
            }
        }
    }

    /**
     * One page of the list asked of the source. The first, and one a choice waits on, is an answer out in the Input
     * Order (ADR-0451 section 3): the inputs made meanwhile wait for it, and an Escape cancels it. `then` runs once it
     * has landed, before those inputs.
     */
    #askPage(list: FindAllHeld<Row>, page: number, pended: 'first' | 'choice' | undefined, then?: () => void): void {
        const { source } = list;
        const controller = new AbortController();
        list.asking.set(page, controller);
        const request: GridFindAllRequest = Object.freeze({ ...list.request, start: page * findAllPageSize, count: findAllPageSize });
        if (pended !== undefined) this.#grid.invalidate();
        const asked = Promise.resolve().then(() => {
            if (source.findAll === undefined) throw new Error('Internal: a Find All page asked of a source that lists nothing.');
            return source.findAll(request, controller.signal);
        });
        // The next page in view is asked once this one is in, while the list stands.
        const next = (): void => {
            const { view } = list;
            if (this.#list === list && list.gone === undefined && view !== undefined) this.#inView(list, view.first, view.last);
        };
        // oxlint-disable-next-line ex-grid/no-catch -- a page given up by whoever answers lists nothing and says nothing; any other failure is rethrown
        const landed = asked.then(answer => {
            if (this.#grid.destroyed || list.asking.get(page) !== controller) return;
            list.asking.delete(page);
            if (pended !== undefined) this.#grid.invalidate();
            if (this.#list === list && list.gone === undefined) this.#pageAnswered(list, page, request, answer);
            then?.();
            next();
        }, (error: unknown) => {
            if (this.#grid.destroyed || list.asking.get(page) !== controller) return;
            list.asking.delete(page);
            if (pended !== undefined) this.#grid.invalidate();
            // Given up by whoever answers, who says why itself: the list claims nothing about cells nobody read.
            if (isA(error, 'DOMException') && error.name === 'AbortError') {
                if (pended === 'first' && this.#list === list) this.#dropList();
                else next();
                return;
            }
            throw error;
        });
        if (pended === undefined) return;
        // Cancelled by an Escape: no list is shown for a first page, and a choice waiting on its page moves nothing.
        this.#grid.inputOrder.pendStep(landed, controller, () => {
            if (list.asking.get(page) !== controller) return;
            list.asking.delete(page);
            if (pended === 'first' && this.#list === list) this.#dropList();
            this.#grid.invalidate();
        });
    }

    // A page's answer, judged against what it was asked under (ADR-0470 §2).
    #pageAnswered(list: FindAllHeld<Row>, page: number, request: GridFindAllRequest, answer: GridFindAllPage): void {
        // The shape first: a Consumer's defect is the same defect whether or not the rows moved meanwhile.
        const given: unknown = answer;
        if (typeof given !== 'object' || given === null || !Array.isArray((given as { readonly matches?: unknown }).matches)
            || typeof (given as { readonly total?: unknown }).total !== 'number'
            || typeof (given as { readonly rowSequenceVersion?: unknown }).rowSequenceVersion !== 'number') {
            throw new TypeError('The source\'s findAll answered something other than a Find All page: { total, matches, rowSequenceVersion }, '
                + 'as findAllPage makes one (ADR-0470).');
        }
        if (list.source !== this.#grid.source) {
            this.#gone(list, 'sourceChanged');
            return;
        }
        if (answer.rowSequenceVersion !== request.rowSequenceVersion || list.sequence !== this.#grid.sequence()) {
            this.#gone(list, 'orderChanged');
            return;
        }
        const { total, matches } = answer;
        if (!Number.isInteger(total) || total < 0) throw new RangeError(`The Find All answer counts ${total} matches: a count is a whole number from 0 (ADR-0470).`);
        // The count moved between two pages of one list: the matches changed under it, and its lines no longer agree.
        if (list.rowTotal !== undefined && total !== list.rowTotal) {
            this.#gone(list, 'orderChanged');
            return;
        }
        const owed = Math.max(0, Math.min(request.count, total - request.start));
        if (matches.length !== owed) {
            throw new RangeError(`The Find All answer holds ${matches.length} matches for the entries ${request.start} on of a list of ${total}: `
                + `it owes ${owed} (ADR-0470 §2).`);
        }
        let before = -1;
        for (const match of matches) {
            const column = request.columns.indexOf(match.column);
            const ordinal = match.row * list.columnCount + column;
            if (column < 0 || !Number.isInteger(match.row) || match.row < 0 || match.row >= this.#grid.totalRows || typeof match.text !== 'string'
                || (match.rowLabel !== undefined && typeof match.rowLabel !== 'string')
                || (request.scope !== undefined && !inScope(request.scope, match.row, column)) || ordinal <= before) {
                throw new RangeError(`The Find All answer names row ${match.row}, column '${match.column}', outside the request or out of its order: `
                    + `it asked about the columns [${request.columns.join(', ')}] of a result of ${this.#grid.totalRows} rows, by rows (ADR-0470 §2).`);
            }
            before = ordinal;
        }
        list.rowTotal = total;
        list.pages.set(page, matches);
        this.#sayCount(list);
        list.part?.refresh();
    }

    /**
     * A line chosen from the list (ADR-0470 §4): the Focus moves to its cell and reveals it, as a step that found it
     * does, or a header becomes the current match. Taken in its turn, against what the list was read under: under
     * another version or source, the list goes and says so, and nothing moves. A line whose page is not yet read, as
     * End's in a long list, waits for its page as an answer out, and is chosen once it is in.
     */
    #choose(list: FindAllHeld<Row>, index: number): void {
        if (this.#grid.inputOrder.stepInTurn(() => { this.#choose(list, index); })) return;
        this.#chooseNow(list, index, true);
    }

    #chooseNow(list: FindAllHeld<Row>, index: number, mayAsk: boolean): void {
        if (this.#list !== list || list.gone !== undefined) return;
        if (list.own !== undefined) {
            if (index < 0 || index >= list.own.count) return;
            const moved: unknown = list.own.choose(index);
            if (typeof moved !== 'boolean') throw new TypeError(`listFindAll's choose answers whether it moved, not ${typeof moved} (ADR-0470 §7).`);
            // The contents may have taken the list away as they chose.
            if (moved && this.#list === list) {
                list.active = index;
                list.activeFor = this.#current ?? this.#currentHeader;
            }
            if (this.#list === list) list.part?.refresh();
            this.#grid.invalidate();
            return;
        }
        if (list.source !== this.#grid.source) {
            this.#gone(list, 'sourceChanged');
            return;
        }
        if (list.sequence !== this.#grid.sequence()) {
            this.#gone(list, 'orderChanged');
            return;
        }
        const header = list.headers[index];
        const match = header === undefined ? this.#matchAt(list, index - list.headers.length) : undefined;
        if (header === undefined && match === undefined) {
            const count = this.#countOf(list);
            if (!mayAsk || count === undefined || index < list.headers.length || index >= count) return;
            // The page is asked alone: a read-ahead still out is called off, and asked again once this one is in.
            for (const controller of list.asking.values()) controller.abort();
            list.asking.clear();
            this.#askPage(list, Math.floor((index - list.headers.length) / findAllPageSize), 'choice', () => { this.#chooseNow(list, index, false); });
            return;
        }
        this.giveUpStep();
        this.#grid.kept.reconcile();
        if (header !== undefined) {
            const now = this.#headers().find(({ id }) => id === header.id);
            if (now === undefined) {
                this.#gone(list, 'orderChanged');
                return;
            }
            list.active = index;
            this.#landOnHeader(now);
            list.activeFor = this.#currentHeader;
        } else if (match !== undefined) {
            const column = this.#grid.options.columns.findIndex(({ column: declared }) => declared.name === match.column);
            if (column < 0) {
                this.#gone(list, 'orderChanged');
                return;
            }
            list.active = index;
            const found = cellPosition(match.row, column);
            this.#current = { cell: found, version: this.#grid.sequence() };
            list.activeFor = this.#current;
            this.#currentHeader = undefined;
            this.#setOutcome({ kind: 'found' });
            // Within a selected scope the Selection stands and the Focus moves inside it, as a step's does.
            const held = this.#grid.kept.selection;
            const within = list.request.scope !== undefined && !held.isOneCell && held.contains(found);
            this.#grid.kept.apply(within ? held.focusOn(found, this.#grid.extent) : held.click(found, this.#grid.extent));
            this.#grid.reveals.showAndFollow(found);
        }
        list.part?.refresh();
        this.#grid.invalidate();
    }

    // In each pass: the list's current line follows the current match, which a step, a Replace or a placed match may
    // have moved since the line was chosen (ADR-0470 §4): the line of the new one where its page is read, else none.
    // A list of the Chrome's own keeps the line it chose: what its contents' current match is, the contents know.
    #followCurrent(): void {
        const list = this.#list;
        if (list === undefined || list.own !== undefined || list.gone !== undefined) return;
        const current = this.#current ?? this.#currentHeader;
        if (current === list.activeFor) return;
        list.activeFor = current;
        list.active = this.#currentLineOf(list);
        list.part?.refresh();
    }

    // The line the current match stands on among what the list has read, or none.
    #currentLineOf(list: FindAllHeld<Row>): number | undefined {
        const header = this.#currentHeader;
        if (header !== undefined) {
            const at = list.headers.findIndex(({ id }) => id === header.id);
            return at < 0 ? undefined : at;
        }
        const current = this.#current;
        if (current === undefined || current.version !== list.sequence) return undefined;
        const column = this.#grid.options.columns[current.cell.column]?.column.name;
        for (const [page, matches] of list.pages) {
            const at = matches.findIndex(match => match.row === current.cell.row && match.column === column);
            if (at >= 0) return list.headers.length + (page * findAllPageSize) + at;
        }
        return undefined;
    }

    // The list read under another order or from another source (ADR-0470 §5): its lines go, the count line says why,
    // and nothing is asked again.
    #gone(list: FindAllHeld<Row>, reason: 'orderChanged' | 'sourceChanged'): void {
        if (list.gone !== undefined) return;
        list.gone = reason;
        for (const controller of list.asking.values()) controller.abort();
        list.asking.clear();
        list.pages.clear();
        list.active = undefined;
        this.#sayCount(list);
        list.part?.refresh();
    }

    // The list taken away (ADR-0470 §5): a new Find All, a new search, the panel closed, a Replace All.
    #dropList(): void {
        const list = this.#list;
        if (list === undefined) return;
        this.#list = undefined;
        for (const controller of list.asking.values()) controller.abort();
        list.asking.clear();
        const panel = this.#grid.popovers.findPlace;
        if (panel === undefined) list.part?.element.remove();
        else panel.showFindAll(undefined);
    }

    // In each pass: a list whose order or source has moved since it was read goes (ADR-0470 §5).
    #forgetListOffSequence(): void {
        const list = this.#list;
        if (list === undefined || list.own !== undefined || list.gone !== undefined) return;
        if (list.source !== this.#grid.source) this.#gone(list, 'sourceChanged');
        else if (list.sequence !== this.#grid.sequence()) this.#gone(list, 'orderChanged');
    }

    // The search the panel holds changed: a list of another search goes, so it never lists what the field no longer asks.
    #heldChanged(): void {
        const list = this.#list;
        if (list === undefined) return;
        const { text, matchCase, wholeCell } = this.#held;
        if (list.request.text !== text || list.request.matchCase !== matchCase || list.request.wholeCell !== wholeCell) this.#dropList();
    }
}
