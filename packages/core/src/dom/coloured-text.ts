// The open edit's text in the colours of the References it names (ADR-0057, ADR-0390). A field draws its text in one
// colour, so a layer beneath it draws the same characters coloured, and the field's own are clear while the layer's
// stand for them: in the core's own field that holds the keyboard, while the layer's text is the field's and no IME
// composes there.

import { isA } from './any-window';
import { builtInEditor, type EditorField } from './editor-lines';
import { OwnStyleSheet, writeAttribute } from './own-styles';
import { ReferenceHighlights, ReferenceTextLayer, type ColouredStretch } from './reference-text';
import type { GridHost } from './grid-host';
import type { OpenEdit } from './open-edit';

/** What the coloured text asks of the grid. */
export type ColouredTextHost<Row> = Pick<GridHost<Row>,
    'bar' | 'destroyed' | 'editor' | 'editText' | 'ids' | 'options' | 'point' | 'referenceOutlines' | 'root'>;

// The layers of one grid, and what colours the text in them.
interface ColouredLayers {
    readonly highlights: ReferenceHighlights;
    readonly style: OwnStyleSheet;
    readonly cell: ReferenceTextLayer;
    readonly bar: ReferenceTextLayer;
}

/** Shows the open edit's text in the colours of its References, beneath the field it is typed in. */
export class ColouredText<Row> {
    readonly #grid: ColouredTextHost<Row>;
    // The grid's highlights and their stylesheet, and the layers beneath the Cell Editor and the Formula Bar's field,
    // made the first time a References function is declared.
    #made: ColouredLayers | undefined;
    // The editor surface an IME composes in, which its layer never shows over.
    #composingIn: EditorField | undefined;

    constructor(grid: ColouredTextHost<Row>) {
        this.#grid = grid;
    }

    /** The coloured text shown in the surface the edit is in, the field holding DOM focus, as Excel colours only that
     * one, while the layer's text is the field's value and no IME composes there; the other surface keeps its plain
     * text. Both layers carry the text, so the colours follow a press from one surface into the other.
     * The References are not asked here: they were asked of the text in the input or the pass that changed it, where a
     * refused answer is refused. A text not yet asked about is not coloured. */
    gate(): void {
        if (this.#grid.destroyed) return;
        const layers = this.#layers();
        if (layers === undefined) return;
        const edit = this.#grid.editor.open;
        const outlines = this.#grid.referenceOutlines;
        const text = edit === undefined ? '' : this.#grid.editText.of(edit);
        const stretches = edit === undefined || outlines.askedFor !== text ? [] : layers.highlights.coloursOf(outlines.asked, this.#grid.point.span(edit));
        // The core's own field only: a Chrome's field is drawn in a look the layer is not measured against (ADR-0057).
        const cellField = edit === undefined || edit.slot !== undefined ? undefined : builtInEditor(edit.element);
        this.#gateLayer(layers, layers.cell, cellField, text, stretches);
        const barShown = edit !== undefined && this.#grid.options.formulaBar.shown;
        writeAttribute(layers.bar.element, 'style', `left: ${this.#grid.options.metrics.nameBoxWidthPx}px`);
        this.#gateLayer(layers, layers.bar, this.#grid.bar.builtInText, barShown ? text : '', barShown ? stretches : []);
    }

    #gateLayer(layers: ColouredLayers, layer: ReferenceTextLayer, field: EditorField | undefined, text: string,
        stretches: readonly ColouredStretch[]): void {
        const written = layer.write(text, stretches);
        // Beneath a text area the text breaks where the field breaks it (ADR-0879).
        layer.element.classList.toggle('ex-reference-text-lines', isA(field, 'HTMLTextAreaElement'));
        const shown = field !== undefined && this.#grid.editor.open !== undefined && field.ownerDocument.activeElement === field
            && this.#composingIn !== field && field.value === text;
        if (field !== undefined) {
            const was = field.classList.contains('ex-reference-text-shown');
            if (shown !== was) field.classList.toggle('ex-reference-text-shown', shown);
            // Read only when the text or the look changed: the field's own scroll is heard as it happens.
            if (shown && (written || !was)) layer.scrollTo(field.scrollLeft, field.scrollTop);
        }
        if (shown) layer.colour(layers.highlights);
        else layer.uncolour();
    }

    /** The layer to stand under the Cell Editor, made or taken away as a References function now asks. The core's own
     * field only has one: a Chrome's field is drawn in a look the layer is not measured against (ADR-0057, ADR-0390). */
    layerUnder(edit: OpenEdit<Row>): HTMLElement | undefined {
        const layers = this.#layers();
        return edit.slot === undefined ? layers?.cell.element : undefined;
    }

    /** Whether a node of the grid's is the layer under the Cell Editor. */
    isLayer(node: ChildNode): boolean {
        return node === this.#made?.cell.element;
    }

    /** Whether an IME composes in a field. */
    composesIn(field: EditorField): boolean {
        return this.#composingIn === field;
    }

    /** The edit is over: its editor's layer goes with it. */
    ended(): void {
        this.#made?.cell.element.remove();
        // A composition the editor took with it is over, whether or not the browser says so.
        this.#composingIn = undefined;
        this.gate();
    }

    /** The grid goes: the highlights are its own in the document's registry, and their stylesheet with them (ADR-0590). */
    dispose(): void {
        this.#made?.highlights.unregister();
        this.#made?.style.remove();
    }

    /** An editor surface's own events the coloured text follows: the keyboard leaving it, a composition, and its text
     * scrolled sideways.
     * Heard on the field, or on the band that holds whichever field stands: the keyboard's moves and the
     * compositions rise to it, and its scroll is heard in the capture phase, as a scroll does not rise. */
    hear(holder: HTMLElement): void {
        holder.addEventListener('focusout', this.#onSurfaceChanged);
        holder.addEventListener('focusin', this.#onSurfaceChanged);
        holder.addEventListener('compositionstart', this.#onCompositionStarted);
        holder.addEventListener('compositionend', this.#onCompositionEnded);
        holder.addEventListener('scroll', this.#onSurfaceScrolled, true);
    }

    readonly #onSurfaceChanged = (): void => {
        this.gate();
    };

    readonly #onCompositionStarted = (event: Event): void => {
        if (isA(event.target, 'HTMLInputElement') || isA(event.target, 'HTMLTextAreaElement')) this.#composingIn = event.target;
        this.gate();
    };

    readonly #onCompositionEnded = (): void => {
        this.#composingIn = undefined;
        this.gate();
    };

    readonly #onSurfaceScrolled = (event: Event): void => {
        const field = event.target;
        const layers = this.#made;
        if (layers === undefined || (!isA(field, 'HTMLInputElement') && !isA(field, 'HTMLTextAreaElement'))) return;
        if (field === this.#grid.bar.builtInText) layers.bar.scrollTo(field.scrollLeft, field.scrollTop);
        else if (field === this.#grid.editor.open?.element) layers.cell.scrollTo(field.scrollLeft, field.scrollTop);
    };

    // The layers, made the first time a References function is declared: the bar's stands in the band before its
    // field from then on, empty while no edit is open; the cell's is placed with the editor. None while no function is
    // declared, and those made before are taken away.
    #layers(): ColouredLayers | undefined {
        const made = this.#made;
        if (this.#grid.options.referenceOutlines.referencesIn === undefined) {
            if (made !== undefined) {
                this.#made = undefined;
                this.#grid.bar.text?.classList.remove('ex-reference-text-shown');
                this.#grid.editor.open?.element.classList.remove('ex-reference-text-shown');
                made.cell.uncolour();
                made.bar.uncolour();
                made.highlights.unregister();
                made.cell.element.remove();
                made.bar.element.remove();
                made.style.remove();
            }
            return undefined;
        }
        const doc = this.#grid.root.ownerDocument;
        const layers = made ?? this.#make(doc);
        layers.style.follow();
        // Before the bar's text box, which a Chrome's field may be drawn in: the gate shows the colours over the core's own only.
        const textBox = this.#grid.bar.textBox;
        if (layers.bar.element.nextSibling !== textBox && textBox.parentNode === this.#grid.bar.band) this.#grid.bar.band.insertBefore(layers.bar.element, textBox);
        return layers;
    }

    #make(doc: Document): ColouredLayers {
        const highlights = new ReferenceHighlights(this.#grid.ids);
        const style = new OwnStyleSheet(this.#grid.root);
        style.replace(highlights.css);
        const layers: ColouredLayers = {
            highlights, style,
            cell: new ReferenceTextLayer(doc, 'ex-reference-text ex-reference-text-cell'),
            bar: new ReferenceTextLayer(doc, 'ex-reference-text ex-reference-text-bar'),
        };
        this.#made = layers;
        return layers;
    }
}
