// The built-in Field List (ADR-0061): Excel's "PivotTable Fields" pane in plain markup, under the classes and
// the Visual Tokens of ExPivot's stylesheet, which the Razor component draws too, so one stylesheet and one
// layer 3 judge both (ADR-0350 section 4). It draws the layout it is handed and says what a gesture means as
// the next layout, taken against the layout it was drawn from; whether that layout is still the pane's is
// the pivot's to judge (spine rule 6).
//
// Beside each field it writes the field's count of Items where the source counted them, and while a field is
// dragged it marks a target in Rows or Columns where the layout the drop would make passes the leaf cap
// (ADR-0370 section 3). The mark is a hint from the counts, never a refusal: the drop is asked as any other.

import { machineLocale } from '@ex-grid/data';
import {
    entriesIn, filtersCarried, formatPivotCount, isValuesPseudoField, moveEntry, pivotLeafBound, placeField, placementOf, placementsIn, placesField, removeEntry,
    tickField, untickField, type PivotArea, type PivotEntry, type PivotField, type PivotFieldPlacement, type PivotItemCounts, type PivotLayout,
} from '@ex-grid/pivot-engine';
import { element } from './dom';
import { folderNamed, type FieldFolders, type FieldListFolderRow, type FieldListRow } from './field-folders';
import { pivotGripClass } from './touch-field-drag';
import { defined, elementAt } from './must';
import type { PivotScreenWords } from './words';

/** Whether a placed field shows the filter mark: it hides Items, unticked or by a Label or Value Filter (ADR-0641). */
export function isFilteredPlacement(placement: PivotFieldPlacement): boolean {
    return filtersCarried(placement) > 0;
}

/** The Areas in the order Excel's pane lays them out, two by two. */
export const areaOrder: readonly PivotArea[] = Object.freeze(['filters', 'columns', 'rows', 'values']);

/** What a gesture in the pane moved into an Area, for the words of a refusal (ADR-0370 section 3). */
export interface FieldListMove {
    /** The field's name. */
    readonly field: string;
    /** The Area it was put in. */
    readonly area: PivotArea;
}

/** A gesture in the pane: the layout it makes, the layout it was taken against, and what it moved. */
export interface FieldListEdit {
    readonly layout: PivotLayout;
    readonly against: PivotLayout;
    readonly moved: FieldListMove | undefined;
}

/** What the pane draws. */
export interface FieldListModel {
    /** The pane's layout: the one last asked for, or the one the report shows. */
    readonly layout: PivotLayout;
    /** The fields the source offers, in the groups `layout` has them in (ADR-0783). */
    readonly fields: readonly PivotField[];
    /** The folders the fields stand in (ADR-0910), with those the user opened. */
    readonly folders: FieldFolders;
    /** Each Value Field's caption under `layout`. */
    readonly valueCaptions: readonly string[];
    /** Each field's count of Items, where the source counted them. */
    readonly counts: PivotItemCounts | undefined;
    /** The most leaves a question may ask for. */
    readonly maxLeaves: number;
    /** The locale counts are written in. */
    readonly locale: string;
    /** The words. */
    readonly words: PivotScreenWords;
    /** Whether Defer Layout Update is ticked: the pane's changes build a pending layout, which Update applies. */
    readonly deferred: boolean;
    /** Whether Update would apply anything: the pending layout is not the report's. */
    readonly canUpdate: boolean;
    /** The field menu or panel open in the pane: the entry it was opened on, and its frame, which the pane places
     * under that entry. */
    readonly popup: { readonly entry: PivotEntry; readonly frame: HTMLElement } | undefined;
    /** Calculated Field…, with its panel's frame while it is open (ADR-0914); undefined where the Consumer offers none. */
    readonly calculated: { readonly frame: HTMLElement | undefined } | undefined;
}

/** Whom the pane calls back. */
export interface FieldListHandlers {
    /** A gesture made a layout. */
    readonly edit: (edit: FieldListEdit) => void;
    /** The heading's close button was pressed. */
    readonly close: () => void;
    /** A drag started or ended: the report accepts a placed field dropped on it, which removes it. */
    readonly dragging: (removable: boolean) => void;
    /** An entry's button was pressed, which opens its menu or closes it (ADR-0061). */
    readonly menu: (entry: PivotEntry) => void;
    /** Calculated Field… was pressed, which opens its panel or closes it (ADR-0914). */
    readonly calculated: () => void;
    /** Defer Layout Update was ticked or unticked. */
    readonly defer: (deferred: boolean) => void;
    /** Update was pressed. */
    readonly update: () => void;
}

/** What is dragged: a field from the list, or an entry of an Area. */
export type DragSubject = { readonly kind: 'field'; readonly field: string } | { readonly kind: 'entry'; readonly entry: PivotEntry };

/** A drag in the pane: what is dragged, and the layout it started on, which a drop is taken against. */
export interface Drag {
    readonly subject: DragSubject;
    readonly layout: PivotLayout;
}

/** Where a drop would land: an Area, and the place of the entry it goes before among its entries, Σ Values counted where
 * it stands (ADR-0782), or their count for its end. */
export interface DropAt {
    readonly area: PivotArea;
    readonly index: number;
}

// What a gesture in the pane means is decided here, once, for the built-in pane and a Chrome's alike (ADR-0390):
// the layout a tick, a drop or a drag back to the list makes, which Area takes a drop, and when a drop's layout
// passes the leaf cap.

/** The edit a field's tick box makes: unticked out of the Areas, ticked into Rows, or a number into Values, as
 * Excel's does. */
export function tickEdit(layout: PivotLayout, field: PivotField): FieldListEdit {
    if (placesField(layout, field.name)) return { layout: untickField(layout, field.name), against: layout, moved: undefined };
    const next = tickField(layout, field);
    const at = placementOf(next, field.name);
    const inValues = next.values.some(value => value.field === field.name);
    const area = at !== undefined ? at.area : inValues ? 'values' : undefined;
    return { layout: next, against: layout, moved: area === undefined ? undefined : { field: field.name, area } };
}

/** Whether `area` takes a drop of `drag`: Σ Values goes only to Rows or Columns, and a calculated field only to Values (ADR-0914). */
export function acceptsDrag(drag: Drag, area: PivotArea): boolean {
    if (area !== 'values' && isCalculatedDrag(drag)) return false;
    return drag.subject.kind === 'field' || !isValuesPseudoField(drag.subject.entry) || area === 'rows' || area === 'columns';
}

function isCalculatedDrag({ subject, layout }: Drag): boolean {
    if (layout.calculatedFields === undefined || (subject.kind === 'entry' && isValuesPseudoField(subject.entry))) return false;
    const name = subject.kind === 'field' ? subject.field : fieldOf(layout, subject.entry);
    return layout.calculatedFields.some(field => field.name === name);
}

/** Whether a drop of `drag` on the report or the list removes it: a placed field's entry. */
export function removesOnDrop(drag: Drag | undefined): boolean {
    return drag?.subject.kind === 'entry' && !isValuesPseudoField(drag.subject.entry);
}

/** The edit a drop of `drag` at `area` and `index` makes, and what it moved. */
export function dropEdit(drag: Drag, area: PivotArea, index: number, fields: readonly PivotField[]): FieldListEdit {
    const layout = drag.layout;
    if (drag.subject.kind === 'field') {
        const name = drag.subject.field;
        const field = defined(fields.find(f => f.name === name), `the field '${name}'`);
        return { layout: placeField(layout, field, area, index), against: layout, moved: { field: name, area } };
    }
    const { entry } = drag.subject;
    if (isValuesPseudoField(entry)) return { layout: moveEntry(layout, entry, area, index, undefined), against: layout, moved: undefined };
    const name = fieldOf(layout, entry);
    const field = defined(fields.find(f => f.name === name), `the field '${name}'`);
    return { layout: moveEntry(layout, entry, area, index, field), against: layout, moved: { field: name, area } };
}

/** The edit a drop of `drag` back on the list of fields makes: a placed field taken out; none for anything else. */
export function listDropEdit(drag: Drag | undefined): FieldListEdit | undefined {
    if (drag === undefined || !removesOnDrop(drag) || drag.subject.kind !== 'entry') return undefined;
    return { layout: removeEntry(drag.layout, drag.subject.entry), against: drag.layout, moved: undefined };
}

/** Whether a drop of `drag` at `at` makes a layout whose leaves the counts bound above the cap (ADR-0370 section 3):
 * a hint from the counts, never a refusal. */
export function dropOverCap(drag: Drag, at: DropAt, model: Pick<FieldListModel, 'counts' | 'maxLeaves' | 'fields'>): boolean {
    const { counts, maxLeaves } = model;
    if (counts === undefined || (at.area !== 'rows' && at.area !== 'columns') || !acceptsDrag(drag, at.area)) return false;
    const bound = pivotLeafBound(dropEdit(drag, at.area, at.index, model.fields).layout, counts);
    return bound !== undefined && bound > maxLeaves;
}

/** The data a drag carries for the browser: Firefox starts a drag only with data. The pivot reads what is dragged
 * from its own state, so a drop on another pivot carries nothing it takes (ADR-0061). */
export function startDragData(event: DragEvent, subject: DragSubject, layout: PivotLayout): void {
    if (event.dataTransfer === null) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', subject.kind === 'field' ? subject.field : fieldOrValues(layout, subject.entry));
}

/** The place past an Area's last entry, Σ Values among them (ADR-0782). */
export function endOf(layout: PivotLayout, area: PivotArea): number {
    return entriesIn(layout, area).length;
}

/** The place that puts a field last among an Area's fields, and before Σ Values where that is last: where a command that
 * names no place puts one, so an innermost Σ Values stays innermost (ADR-0782). */
export function lastFieldPlace(layout: PivotLayout, area: PivotArea): number {
    const entries = entriesIn(layout, area);
    const last = entries.at(-1);
    return last !== undefined && isValuesPseudoField(last) ? entries.length - 1 : entries.length;
}

/** What a placed entry shows, whichever pane draws it: its caption, and whether it carries the filter mark. */
export function entryShown(model: Pick<FieldListModel, 'layout' | 'fields' | 'valueCaptions' | 'words'>, entry: PivotEntry): { readonly caption: string; readonly filtered: boolean } {
    if (isValuesPseudoField(entry)) return { caption: model.words.word('values-pseudo-field'), filtered: false };
    if (entry.area === 'values') return { caption: elementAt(model.valueCaptions, entry.index), filtered: false };
    const placement = elementAt(placementsIn(model.layout, entry.area), entry.index);
    const field = defined(model.fields.find(f => f.name === placement.field), `the field '${placement.field}'`);
    return { caption: field.caption, filtered: isFilteredPlacement(placement) };
}

/** A field's item in the list, and the parts of it a redraw changes. */
interface FieldItem {
    readonly item: HTMLElement;
    readonly box: HTMLInputElement;
    readonly count: HTMLElement;
    readonly filtered: HTMLElement;
}

/** Text lowered for the search as the pivot's locale lowers it, never as the host's (ADR-0370 section 10). */
export function lowered(text: string, locale: string): string {
    return locale === 'invariant' ? text.toLowerCase() : text.toLocaleLowerCase(machineLocale(locale));
}

/** The rows of the list under the search as typed. */
export function fieldListRows({ folders, fields, layout, locale }: Pick<FieldListModel, 'folders' | 'fields' | 'layout' | 'locale'>, typed: string): readonly FieldListRow[] {
    const search = lowered(typed, locale);
    return folders.rows({ fields, layout, matches: search === '' ? undefined : caption => lowered(caption, locale).includes(search) });
}

/** A folder's count as written, the fields in the report of those it holds, and as said. */
export function folderUse({ placed, fields }: FieldListFolderRow, locale: string, words: PivotScreenWords): { readonly used: string; readonly usedLabel: string } {
    const [some, of] = [formatPivotCount(placed, locale), formatPivotCount(fields, locale)];
    return { used: `${some}/${of}`, usedLabel: words.fill('field-folder-use', some, of) };
}

/** A folder's item in the list, and the parts of it a redraw changes. */
interface FolderItem {
    readonly item: HTMLElement;
    readonly button: HTMLButtonElement;
    readonly use: HTMLElement;
}

interface AreaElements {
    readonly area: HTMLElement;
    readonly entries: HTMLElement;
    readonly cap: HTMLElement;
}


/** The field a placed entry stands for. */
export function fieldOf(layout: PivotLayout, entry: PivotEntry): string {
    return entry.area === 'values' ? elementAt(layout.values, entry.index).field : elementAt(placementsIn(layout, entry.area), entry.index).field;
}

/** Whether two entries name the same place: an Area and an index there, or Σ Values on one axis. */
export function sameEntry(a: PivotEntry, b: PivotEntry): boolean {
    return a.area === b.area && a.index === b.index;
}

/** The Field List of one pivot, drawn into the element it is given. */
export class FieldListView {
    /** The pane, which stands in the element the view was given. */
    readonly element: HTMLElement;
    readonly #root: HTMLElement;
    readonly #handlers: FieldListHandlers;
    readonly #title: HTMLElement;
    readonly #close: HTMLButtonElement;
    readonly #chooseCaption: HTMLElement;
    readonly #search: HTMLInputElement;
    readonly #list: HTMLUListElement;
    readonly #calculated: HTMLElement;
    readonly #calculatedButton: HTMLButtonElement;
    readonly #dragCaption: HTMLElement;
    readonly #defer: HTMLInputElement;
    readonly #deferCaption: HTMLElement;
    readonly #update: HTMLButtonElement;
    readonly #areas = new Map<PivotArea, AreaElements>();
    readonly #areaBoxes = new Set<HTMLElement>();
    #model: FieldListModel | undefined;
    #searchText = '';
    #drag: Drag | undefined;
    #dropAt: DropAt | undefined;
    // The elements the drag paints, by what they stand for, so a drag repaints classes and never rebuilds the
    // element the browser is dragging.
    #fieldItems = new Map<string, FieldItem>();
    readonly #folderItems = new Map<string, FolderItem>();
    #fieldsDrawnFrom: readonly PivotField[] | undefined;
    #areasDrawnFrom: { readonly layout: PivotLayout; readonly words: PivotScreenWords; readonly captions: string; readonly fields: readonly PivotField[] } | undefined;
    #entryItems: { readonly entry: PivotEntry; readonly element: HTMLElement; readonly button: HTMLButtonElement; readonly index: number }[] = [];

    constructor(root: HTMLElement, handlers: FieldListHandlers) {
        this.#root = root;
        this.#handlers = handlers;
        const document = root.ownerDocument;
        const pane = element(document, 'div', 'ex-pivot-pane');
        const heading = element(document, 'div', 'ex-pivot-pane-heading');
        this.#title = element(document, 'div', 'ex-pivot-pane-title');
        this.#close = element(document, 'button', 'ex-pivot-pane-close');
        this.#close.type = 'button';
        const cross = element(document, 'span');
        cross.setAttribute('aria-hidden', 'true');
        cross.textContent = '×';
        this.#close.append(cross);
        this.#close.addEventListener('click', () => { this.#handlers.close(); });
        heading.append(this.#title, this.#close);
        const body = element(document, 'div', 'ex-pivot-pane-body');
        this.#chooseCaption = element(document, 'div', 'ex-pivot-pane-caption');
        this.#search = element(document, 'input', 'ex-pivot-search');
        this.#search.type = 'search';
        // The search only narrows the list: it claims nothing of the pivot's input (ADR-0240 section 6).
        this.#search.setAttribute('data-ex-claims', '');
        this.#search.addEventListener('input', () => {
            this.#searchText = this.#search.value;
            this.#drawFields();
        });
        this.#list = element(document, 'ul', 'ex-pivot-fields');
        this.#list.addEventListener('dragover', event => { this.#acceptDrop(event); });
        this.#list.addEventListener('drop', event => {
            event.preventDefault();
            this.#dropOnList();
        });
        this.#calculated = element(document, 'div', 'ex-pivot-calculated');
        this.#calculatedButton = element(document, 'button', 'ex-pivot-calculated-button');
        this.#calculatedButton.type = 'button';
        this.#calculatedButton.setAttribute('data-ex-claims', 'click');
        this.#calculatedButton.setAttribute('aria-haspopup', 'dialog');
        this.#calculatedButton.addEventListener('click', () => { this.#handlers.calculated(); });
        this.#calculated.append(this.#calculatedButton);
        this.#dragCaption = element(document, 'div', 'ex-pivot-pane-caption');
        const areas = element(document, 'div', 'ex-pivot-areas');
        for (const area of areaOrder) {
            const box = element(document, 'div', 'ex-pivot-area');
            box.setAttribute('data-ex-area', area);
            const title = element(document, 'div', 'ex-pivot-area-title');
            const cap = element(document, 'div', 'ex-pivot-area-cap');
            cap.setAttribute('role', 'status');
            const entries = element(document, 'div', 'ex-pivot-area-entries');
            entries.setAttribute('role', 'list');
            box.append(title, cap, entries);
            box.addEventListener('dragover', event => { this.#acceptDrop(event); });
            box.addEventListener('dragenter', () => { this.#dragOver(area, this.#endOf(area)); });
            box.addEventListener('drop', event => {
                event.preventDefault();
                this.#drop(area, this.#endOf(area));
            });
            this.#areas.set(area, { area: box, entries, cap });
            this.#areaBoxes.add(box);
            areas.append(box);
        }
        // Excel's Defer Layout Update at the pane's foot (ADR-0061): while it is ticked, the pane's changes build a
        // pending layout, and Update applies it in one change.
        const defer = element(document, 'div', 'ex-pivot-defer');
        const deferLabel = element(document, 'label', 'ex-pivot-defer-label');
        this.#defer = element(document, 'input');
        this.#defer.type = 'checkbox';
        this.#defer.setAttribute('data-ex-claims', 'click');
        this.#defer.addEventListener('change', () => { this.#handlers.defer(this.#defer.checked); });
        this.#deferCaption = element(document, 'span');
        deferLabel.append(this.#defer, this.#deferCaption);
        this.#update = element(document, 'button', 'ex-pivot-update');
        this.#update.type = 'button';
        this.#update.setAttribute('data-ex-claims', 'click');
        this.#update.addEventListener('click', () => { this.#handlers.update(); });
        defer.append(deferLabel, this.#update);
        body.append(this.#chooseCaption, this.#search, this.#list, this.#dragCaption, areas, defer);
        pane.append(heading, body);
        root.append(pane);
        this.element = pane;
    }

    /** Draws `model`. A drag in progress is dropped when the layout it started on is no longer the pane's. */
    draw(model: FieldListModel): void {
        this.#model = model;
        if (this.#drag !== undefined && this.#drag.layout !== model.layout) this.#endDrag();
        const { words } = model;
        const title = words.word('field-list');
        this.#title.textContent = title;
        this.#title.title = title;
        const hide = words.word('hide-field-list');
        this.#close.setAttribute('aria-label', hide);
        this.#close.title = hide;
        this.#chooseCaption.textContent = words.word('choose-fields');
        const search = words.word('search-fields');
        this.#search.placeholder = search;
        this.#search.setAttribute('aria-label', search);
        this.#list.setAttribute('aria-label', title);
        this.#dragCaption.textContent = words.word('drag-fields');
        this.#deferCaption.textContent = words.word('defer-layout-update');
        this.#defer.checked = model.deferred;
        this.#update.textContent = words.word('update');
        this.#update.disabled = !model.canUpdate;
        this.#drawFields();
        this.#drawCalculated();
        this.#drawAreas();
        this.#placeMenu();
        this.#paintDrag();
    }

    /** Gives the keyboard to the button of the entry drawn at `entry`. */
    focusEntry(entry: PivotEntry): void {
        const drawn = this.#entryItems.find(item => sameEntry(item.entry, entry));
        if (drawn === undefined) throw new Error(`Internal: no entry is drawn at ${entry.area} ${entry.index}.`);
        drawn.button.focus();
    }

    /** Gives the keyboard to the tick box of the field named `name`; to the search when the search hides that field,
     * or when no field is named. */
    focusField(name: string | undefined): void {
        const drawn = name === undefined ? undefined : this.#fieldItems.get(name);
        if (drawn?.item.isConnected === true) drawn.box.focus();
        else this.#search.focus();
    }

    /** Gives the keyboard to Calculated Field…. */
    focusCalculated(): void {
        this.#calculatedButton.focus();
    }

    /** Whether a placed field is being dragged, which a drop on the report removes. */
    get removable(): boolean {
        return removesOnDrop(this.#drag);
    }

    /** A drag entered `target`: unless it is in an Area, which hears its own entry first, no Area is the target. */
    dragEntered(target: EventTarget | null): void {
        // A drag over text enters the text itself in some browsers: its element is what it is in.
        const entered = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
        const box = entered === null ? null : entered.closest('.ex-pivot-area');
        if (box instanceof HTMLElement && this.#areaBoxes.has(box)) return;
        this.leaveTargets();
    }

    /** The drag is over no Area of the pane now: none is marked as its target. */
    leaveTargets(): void {
        if (this.#dropAt === undefined) return;
        this.#dropAt = undefined;
        this.#paintDrag();
    }

    /** A drop on the report: a placed field dragged there is removed, as Excel removes it (ADR-0061). */
    dropOnReport(): void {
        this.#dropOnList();
    }

    get #current(): FieldListModel {
        return defined(this.#model, 'the Field List\'s model');
    }

    #drawFields(): void {
        const model = this.#current;
        if (this.#fieldsDrawnFrom !== model.fields) {
            this.#fieldItems = new Map();
            this.#fieldsDrawnFrom = model.fields;
        }
        const items = fieldListRows(model, this.#searchText)
            .map(row => {
                if (row.kind === 'folder') return this.#drawnFolder(row);
                const { field, level } = row;
                // Each field keeps its elements while the source's fields are the same, and a redraw changes what
                // they say in place: the item the browser is dragging stays in the page, and the tick box the
                // user just pressed keeps the keyboard.
                let drawn = this.#fieldItems.get(field.name);
                if (drawn === undefined) {
                    drawn = this.#fieldItem(field);
                    this.#fieldItems.set(field.name, drawn);
                }
                const { item, box, count, filtered } = drawn;
                if (level === undefined) item.removeAttribute('aria-level');
                else item.setAttribute('aria-level', String(level));
                box.checked = placesField(model.layout, field.name);
                const counted = field.group === undefined ? model.counts?.countOf(field.name) : undefined; // no count was made of its groups (ADR-0783)
                if (counted === undefined) {
                    count.remove();
                } else {
                    const written = formatPivotCount(counted, model.locale);
                    count.textContent = written;
                    const said = model.words.fill('field-item-count', written);
                    count.title = said;
                    count.setAttribute('aria-label', said);
                    if (count.parentNode !== item) item.insertBefore(count, filtered.parentNode === item ? filtered : item.lastElementChild);
                }
                const at = placementOf(model.layout, field.name);
                if (at !== undefined && isFilteredPlacement(elementAt(placementsIn(model.layout, at.area), at.index))) {
                    const word = model.words.word('filtered');
                    filtered.setAttribute('aria-label', word);
                    filtered.title = word;
                    if (filtered.parentNode !== item) item.insertBefore(filtered, item.lastElementChild);
                } else {
                    filtered.remove();
                }
                return item;
            });
        // What stays is never taken out and put back: the folder just pressed keeps the keyboard, and the item the browser is
        // dragging stays in the page.
        const kept = new Set<Element>(items);
        const gone = [...this.#list.children].filter(old => !kept.has(old));
        for (const old of gone) old.remove();
        let at = this.#list.firstElementChild;
        for (const item of items) {
            if (at === item) at = at.nextElementSibling;
            else this.#list.insertBefore(item, at);
        }
    }

    // Calculated Field… under the fields, its panel in the flow under it, as an entry's menu stands under its entry.
    #drawCalculated(): void {
        const { calculated, words } = this.#current;
        if (calculated === undefined) {
            this.#calculated.remove();
            return;
        }
        this.#calculatedButton.textContent = words.word('calculated-field');
        this.#calculatedButton.setAttribute('aria-expanded', calculated.frame === undefined ? 'false' : 'true');
        if (this.#calculated.parentNode === null) this.#dragCaption.before(this.#calculated);
        if (calculated.frame !== undefined && calculated.frame.parentNode !== this.#calculated) this.#calculated.append(calculated.frame);
    }

    // A folder's item, kept while the pane stands and written over in place.
    #drawnFolder(row: FieldListFolderRow): HTMLElement {
        const { words, locale } = this.#current;
        let drawn = this.#folderItems.get(row.key);
        if (drawn === undefined) {
            drawn = this.#folderItem(row);
            this.#folderItems.set(row.key, drawn);
        }
        const { item, button, use } = drawn;
        button.setAttribute('aria-expanded', row.open ? 'true' : 'false');
        // A search opens what it leaves: there is nothing to close until it is cleared.
        if (this.#searchText === '') button.removeAttribute('aria-disabled');
        else button.setAttribute('aria-disabled', 'true');
        item.classList.toggle('ex-pivot-folder-used', row.placed > 0);
        const { used, usedLabel } = folderUse(row, locale, words);
        use.textContent = used;
        use.title = usedLabel;
        use.setAttribute('aria-label', usedLabel);
        return item;
    }

    #folderItem({ key, name, level }: FieldListFolderRow): FolderItem {
        const document = this.#root.ownerDocument;
        const item = element(document, 'li', 'ex-pivot-folder');
        item.setAttribute('aria-level', String(level));
        const button = element(document, 'button', 'ex-pivot-folder-button');
        button.type = 'button';
        button.setAttribute('data-ex-claims', 'click');
        button.addEventListener('click', () => {
            if (this.#searchText !== '') return;
            const row = folderNamed(fieldListRows(this.#current, ''), key);
            if (row === undefined) return;
            this.#current.folders.toggle(row);
            this.#drawFields();
        });
        const arrow = element(document, 'span', 'ex-pivot-folder-arrow');
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = '▸';
        const caption = element(document, 'span', 'ex-pivot-folder-caption');
        caption.textContent = name;
        caption.title = name;
        const use = element(document, 'span', 'ex-pivot-field-count');
        use.setAttribute('role', 'img');
        button.append(arrow, caption, use);
        item.append(button);
        return { item, button, use };
    }

    #fieldItem(field: PivotField): FieldItem {
        const document = this.#root.ownerDocument;
        const item = element(document, 'li', 'ex-pivot-field');
        item.draggable = true;
        item.setAttribute('data-ex-field', field.name);
        const label = element(document, 'label', 'ex-pivot-field-label');
        const box = element(document, 'input');
        box.type = 'checkbox';
        box.setAttribute('data-ex-claims', 'click');
        box.addEventListener('change', () => { this.#tick(field); });
        const caption = element(document, 'span', 'ex-pivot-field-caption');
        caption.textContent = field.caption;
        label.append(box, caption);
        item.append(label);
        const filtered = element(document, 'span', 'ex-pivot-filtered-mark');
        filtered.setAttribute('role', 'img');
        item.addEventListener('dragstart', event => { this.#startDrag(event, { kind: 'field', field: field.name }); });
        item.addEventListener('dragend', () => { this.#endDrag(); });
        item.append(grip(document));
        return { item, box, count: element(document, 'span', 'ex-pivot-field-count'), filtered };
    }

    #drawAreas(): void {
        const model = this.#current;
        const { layout, words } = model;
        // The entries are what the layout, the words and the captions make; drawn again only when one of them
        // changed, so a redraw while an entry is dragged keeps the element the browser is dragging.
        const drawnFrom = { layout, words, captions: model.valueCaptions.join('\n'), fields: model.fields };
        const last = this.#areasDrawnFrom;
        if (last !== undefined && last.layout === layout && last.words === words && last.captions === drawnFrom.captions && last.fields === model.fields) return;
        this.#areasDrawnFrom = drawnFrom;
        const document = this.#root.ownerDocument;
        this.#entryItems = [];
        for (const area of areaOrder) {
            const { area: box, entries } = defined(this.#areas.get(area), 'an Area\'s box');
            const title = words.area(area);
            elementAt([...box.children], 0).textContent = title;
            entries.setAttribute('aria-label', title);
            const drawn = entriesIn(layout, area).map((entry, index) => {
                const { caption, filtered } = entryShown(model, entry);
                const item = element(document, 'div', isValuesPseudoField(entry) ? 'ex-pivot-entry ex-pivot-entry-values' : 'ex-pivot-entry');
                item.setAttribute('role', 'listitem');
                item.draggable = true;
                const button = element(document, 'button', 'ex-pivot-entry-button');
                button.type = 'button';
                button.setAttribute('data-ex-claims', 'click');
                button.setAttribute('aria-haspopup', 'menu');
                button.setAttribute('aria-label', words.fill('field-menu', caption));
                button.addEventListener('click', () => { this.#handlers.menu(entry); });
                const text = element(document, 'span', 'ex-pivot-entry-caption');
                text.textContent = caption;
                button.append(text);
                if (filtered) {
                    const mark = element(document, 'span', 'ex-pivot-filtered-mark');
                    mark.setAttribute('aria-hidden', 'true');
                    button.append(mark);
                }
                const arrow = element(document, 'span', 'ex-pivot-entry-arrow');
                arrow.setAttribute('aria-hidden', 'true');
                arrow.textContent = '▾';
                button.append(arrow);
                item.append(button, grip(document));
                item.addEventListener('dragstart', event => { this.#startDrag(event, { kind: 'entry', entry }); });
                item.addEventListener('dragend', () => { this.#endDrag(); });
                item.addEventListener('dragenter', event => {
                    event.stopPropagation();
                    this.#dragOver(area, index);
                });
                item.addEventListener('dragover', event => { this.#acceptDrop(event); });
                item.addEventListener('drop', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    this.#drop(area, index);
                });
                this.#entryItems.push({ entry, element: item, button, index });
                return item;
            });
            entries.replaceChildren(...drawn);
        }
    }

    // The open field menu stands under its entry, in the flow, as wide as the pane (ADR-0061); every other entry's
    // button says its menu is closed.
    #placeMenu(): void {
        const { popup: menu } = this.#current;
        for (const { entry, element: item, button } of this.#entryItems) {
            const open = menu !== undefined && sameEntry(menu.entry, entry);
            button.setAttribute('aria-expanded', open ? 'true' : 'false');
            // While a menu or a panel stands under the entry, a press that moves a little on it is a command's, or
            // selects text in a field, never a drag of the entry.
            item.draggable = !open;
            if (open && menu.frame.parentNode !== item) {
                // The entries were drawn again under it: the command that held the keyboard keeps it.
                const held = item.ownerDocument.activeElement;
                item.append(menu.frame);
                if (held instanceof HTMLElement && menu.frame.contains(held) && held !== item.ownerDocument.activeElement) held.focus();
            }
        }
    }

    #endOf(area: PivotArea): number {
        return endOf(this.#current.layout, area);
    }

    #tick(field: PivotField): void {
        this.#handlers.edit(tickEdit(this.#current.layout, field));
    }

    #startDrag(event: DragEvent, subject: DragSubject): void {
        const layout = this.#current.layout;
        this.#drag = { subject, layout };
        this.#dropAt = undefined;
        startDragData(event, subject, layout);
        this.#paintDrag();
        this.#handlers.dragging(this.removable);
    }

    #endDrag(): void {
        if (this.#drag === undefined && this.#dropAt === undefined) return;
        this.#drag = undefined;
        this.#dropAt = undefined;
        this.#paintDrag();
        this.#handlers.dragging(false);
    }

    #accepts(area: PivotArea): boolean {
        return this.#drag !== undefined && acceptsDrag(this.#drag, area);
    }

    #acceptDrop(event: DragEvent): void {
        if (this.#drag === undefined) return;
        event.preventDefault();
        if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'move';
    }

    #dragOver(area: PivotArea, index: number): void {
        if (this.#drag === undefined) return;
        if (this.#dropAt?.area === area && this.#dropAt.index === index) return;
        this.#dropAt = { area, index };
        this.#paintDrag();
    }

    #drop(area: PivotArea, index: number): void {
        const drag = this.#drag;
        this.#endDrag();
        if (drag === undefined || !acceptsDrag(drag, area)) return;
        this.#handlers.edit(dropEdit(drag, area, index, this.#current.fields));
    }

    #dropOnList(): void {
        const drag = this.#drag;
        this.#endDrag();
        const edit = listDropEdit(drag);
        if (edit !== undefined) this.#handlers.edit(edit);
    }

    // The drag's marks, as classes on the elements drawn: never a rebuild, which would take away the element
    // the browser is dragging.
    #paintDrag(): void {
        const drag = this.#drag;
        const at = this.#dropAt;
        const model = this.#model;
        for (const [name, { item }] of this.#fieldItems) {
            item.classList.toggle('ex-pivot-dragging', drag?.subject.kind === 'field' && drag.subject.field === name);
        }
        for (const { entry, element: item, index } of this.#entryItems) {
            const dragged = drag?.subject.kind === 'entry' && sameEntry(drag.subject.entry, entry);
            item.classList.toggle('ex-pivot-dragging', dragged);
            item.classList.toggle('ex-pivot-drop-before', at !== undefined && this.#accepts(at.area) && at.area === entry.area && at.index === index);
        }
        const over = drag !== undefined && at !== undefined && model !== undefined && dropOverCap(drag, at, model);
        for (const [area, { area: box, cap }] of this.#areas) {
            const target = at !== undefined && at.area === area && this.#accepts(area);
            box.classList.toggle('ex-pivot-drop-target', target);
            box.classList.toggle('ex-pivot-drop-over-cap', target && over);
            const said = target && over ? model.words.fill('drop-over-cap', formatPivotCount(model.maxLeaves, model.locale)) : '';
            if (cap.textContent !== said) cap.textContent = said;
        }
        this.#list.classList.toggle('ex-pivot-drop-remove', this.removable);
    }
}

// A field's or an entry's grip, which a finger drags it by (ADR-0700 section 13): shown where the pointer is coarse.
function grip(document: Document): HTMLElement {
    const made = element(document, 'span', pivotGripClass);
    made.setAttribute('aria-hidden', 'true');
    made.textContent = '⠿';
    return made;
}

function fieldOrValues(layout: PivotLayout, entry: PivotEntry): string {
    return isValuesPseudoField(entry) ? 'values' : fieldOf(layout, entry);
}
