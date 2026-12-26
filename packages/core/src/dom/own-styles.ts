import { isA } from './any-window';

// How the grid writes the styles it computes (ADR-0590): through the CSSOM, which a Content Security Policy does not
// govern, and never as markup it does. A `style` attribute written with setAttribute and a `<style>` element are both
// inline styles, which a policy without 'unsafe-inline' in style-src refuses: the browser drops them and the grid
// paints with no geometry, a defect that looks like a layout bug and says nothing. A declaration written through an
// element's `style`, and a rule of a constructed stylesheet a document adopts, are not inline styles and stand under
// any policy.

// What the grid last wrote on each element, so a write that changes nothing writes nothing. Compared with what was
// written, not with `getAttribute('style')`, which answers the browser's own serialisation of it, made on each read.
const written = new WeakMap<Element, string>();

/**
 * Writes `css`, a list of declarations, as `element`'s inline style through the CSSOM, or takes the inline style
 * away when `css` is `undefined`. Nothing is written when `css` is what was last written there.
 */
export function writeStyle(element: HTMLElement | SVGElement, css: string | undefined): void {
    if (css === undefined) {
        written.delete(element);
        if (element.hasAttribute('style')) element.removeAttribute('style');
        return;
    }
    if (written.get(element) === css) return;
    element.style.cssText = css;
    written.set(element, css);
}

/** `element` as one an inline style is written on: an HTML or an SVG element. */
export function styledElement(element: Element): HTMLElement | SVGElement {
    if (isA(element, 'HTMLElement') || isA(element, 'SVGElement')) return element;
    throw new TypeError(`An inline style is written on an HTML or an SVG element, not on <${element.localName}> (ADR-0590).`);
}

/** Writes an attribute of `element`, or takes it away when `value` is `undefined`: only where it differs from what stands,
 * and a `style` as {@link writeStyle} writes one. */
export function writeAttribute(element: Element, name: string, value: string | undefined): void {
    if (name === 'style') {
        writeStyle(styledElement(element), value);
    } else if (value === undefined) {
        if (element.hasAttribute(name)) element.removeAttribute(name);
    } else if (element.getAttribute(name) !== value) {
        element.setAttribute(name, value);
    }
}

/**
 * A stylesheet the grid writes rules into (ADR-0590): constructed and adopted by the document, or the shadow root, its
 * root stands in, where a `<style>` in the root would have applied, since a policy refuses the `<style>`. It follows
 * the root into another document or shadow root as it is written, and goes with the grid.
 */
export class OwnStyleSheet {
    readonly #root: Element;
    #css = '';
    #sheet: CSSStyleSheet | undefined;
    #sheetDocument: Document | undefined;
    #host: DocumentOrShadowRoot | undefined;

    /** A stylesheet that applies where `root` stands. */
    constructor(root: Element) {
        this.#root = root;
    }

    /** Replaces every rule with `css`, read as leniently as a `<style>`'s text: a rule the browser does not read is
     * passed over. */
    replace(css: string): void {
        const sheet = this.#adopted();
        this.#css = css;
        sheet.replaceSync(css);
    }

    /** Adopts the stylesheet where the root stands now, if it stands elsewhere, with every rule written so far. */
    follow(): void {
        this.#adopted();
    }

    /** Takes the stylesheet away from where it was adopted and keeps its rules, which the next write or follow puts
     * back. */
    detach(): void {
        this.#unadopt();
    }

    /** Takes the stylesheet away from where it was adopted, and its rules with it. */
    remove(): void {
        this.#unadopt();
        this.#sheet = undefined;
        this.#css = '';
    }

    #unadopt(): void {
        const host = this.#host;
        const sheet = this.#sheet;
        this.#host = undefined;
        if (host !== undefined && sheet !== undefined) host.adoptedStyleSheets = host.adoptedStyleSheets.filter(s => s !== sheet);
    }

    // The sheet, adopted where the root stands now. A root moved to another shadow root takes the sheet with it; one
    // moved to another document takes a sheet of that document's window, the only kind it may adopt, holding what was
    // written so far.
    #adopted(): CSSStyleSheet {
        const host = hostOf(this.#root);
        const sheet = this.#sheet;
        if (sheet !== undefined && host === this.#host) return sheet;
        const doc = this.#root.ownerDocument;
        let next = sheet;
        if (next === undefined || this.#sheetDocument !== doc) {
            const view = doc.defaultView;
            if (view === null) throw new Error('A grid writes its rules into a stylesheet its document adopts, and a document with no window adopts none (ADR-0590).');
            next = new view.CSSStyleSheet();
            if (this.#css !== '') next.replaceSync(this.#css);
        }
        this.#unadopt();
        this.#sheet = next;
        this.#sheetDocument = doc;
        this.#host = host;
        host.adoptedStyleSheets = [...host.adoptedStyleSheets, next];
        return next;
    }
}

// The document or shadow root an element stands in; an element not yet in either applies its rules in its document.
function hostOf(element: Element): DocumentOrShadowRoot {
    const node = element.getRootNode();
    if (isA(node, 'ShadowRoot')) return node;
    return element.ownerDocument;
}
