// A whole report printed (ADR-0886 section 3): the engine's document in a frame of its own, so the page around it is
// neither printed nor touched. A browser that prints also saves a PDF from the same dialog.

import { pivotReportHtml, type PivotHtmlOptions, type PivotReportTable } from '@ex-grid/pivot-engine';

/**
 * Prints a report read whole (`pivotReportTable`), or saves it as a PDF where the reader chooses that in the browser's
 * dialog: cut to `options.paper`, A4 when left out, so that no column is lost at the page's edge. Resolves once the browser is
 * done with the dialog, printed or not; which of the two, no browser says.
 */
export async function printPivotReport(table: PivotReportTable, options: PivotHtmlOptions = {}): Promise<void> {
    const html = pivotReportHtml(table, { ...options, paper: options.paper === undefined ? 'a4' : options.paper });
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    Object.assign(frame.style, { position: 'fixed', left: '-1px', top: '0', width: '0', height: '0', border: '0' });
    const loaded = new Promise<void>(resolve => { frame.addEventListener('load', () => { resolve(); }, { once: true }); });
    document.body.append(frame);
    try {
        await loaded;
        const shown = frame.contentWindow;
        if (shown === null) throw new Error('The page took the frame the report was printed from away.');
        const { document: paper } = shown;
        const lang = /^<!DOCTYPE html>\n<html lang="([^"]*)">/.exec(html)?.[1];
        if (lang !== undefined) paper.documentElement.lang = lang;
        if (options.title !== undefined) paper.title = options.title;
        build(paper, between(html, '<body>', '</body>'));
        // The stylesheet goes in through the CSSOM, since a page's strict policy refuses a style element (ADR-0590).
        const Sheet: unknown = Reflect.get(shown, 'CSSStyleSheet');
        if (typeof Sheet !== 'function') throw new Error('The browser gave the report\'s frame no stylesheets.');
        const sheet: unknown = Reflect.construct(Sheet, []);
        // Made in the frame's own realm, which is the only one its document adopts a sheet from.
        (sheet as CSSStyleSheet).replaceSync(frameCss + between(html, '<style>', '</style>')); // oxlint-disable-line typescript/no-unsafe-type-assertion -- what CSSStyleSheet constructs
        paper.adoptedStyleSheets = [sheet as CSSStyleSheet]; // oxlint-disable-line typescript/no-unsafe-type-assertion -- what CSSStyleSheet constructs
        const done = new Promise<void>(resolve => { shown.addEventListener('afterprint', () => { resolve(); }, { once: true }); });
        shown.focus();
        shown.print();
        await done;
    } finally {
        frame.remove();
    }
}

// An empty frame is laid out in quirks mode, whose tables take no font or colour from around them.
const frameCss = 'table{font:inherit;color:inherit}';

// What stands between the first `from` and the `to` after it. The text of the document is escaped, so a tag is its own.
function between(html: string, from: string, to: string): string {
    const start = html.indexOf(from);
    const end = html.indexOf(to, start);
    if (start < 0 || end < 0) throw new Error(`Internal: the report's document has no ${from}.`);
    return html.slice(start + from.length, end);
}

const entities: ReadonlyMap<string, string> = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"']]);

function unescaped(text: string): string {
    return text.replaceAll(/&(amp|lt|gt|quot);/g, (whole: string, name: string) => {
        const character = entities.get(name);
        if (character === undefined) throw new Error(`Internal: the report's document holds ${whole}.`);
        return character;
    });
}

// The elements the engine's markup writes, made one by one: a page that requires Trusted Types hands no text to a parser
// (ADR-0590), and the engine writes only elements, attributes in double quotes and escaped text.
function build(paper: Document, markup: string): void {
    let at: Element = paper.body;
    for (const [, closed, name, attributes, text] of markup.matchAll(/<(?:(\/[a-z0-9]+)|([a-z0-9]+)((?: [a-z]+="[^"]*")*))>|([^<]+)/g)) {
        if (text !== undefined) {
            at.append(unescaped(text));
        } else if (closed !== undefined) {
            const { parentElement } = at;
            if (parentElement === null) throw new Error('Internal: the report\'s document closes an element it did not open.');
            at = parentElement;
        } else if (name !== undefined && attributes !== undefined) {
            const made = paper.createElement(name);
            for (const [, attribute, value] of attributes.matchAll(/ ([a-z]+)="([^"]*)"/g)) {
                if (attribute !== undefined && value !== undefined) made.setAttribute(attribute, unescaped(value));
            }
            at.append(made);
            if (name !== 'col') at = made;
        }
    }
    if (at !== paper.body) throw new Error('Internal: the report\'s document leaves an element open.');
}
