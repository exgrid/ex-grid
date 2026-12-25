// An element of a part read whole, for the parts of a worksheet and of the styles whose shape the package reads after they
// are read: an AutoFilter, a conditional format, a differential format, a table part.

import type { XmlReader } from './xml-reader';

/** An element read whole: its name, its attributes by local name, its child elements, and its own text. */
export interface WholeElement {
    readonly name: string;
    readonly attributes: ReadonlyMap<string, string>;
    readonly children: readonly WholeElement[];
    /** Its own text, the white space between its children left out; empty for none. */
    readonly text: string;
}

/** The element at the reader with every element below it; the reader is left past its end. */
export function readWhole(xml: XmlReader): WholeElement {
    const name = xml.localName();
    const attributes = new Map<string, string>();
    for (const attribute of xml.attributes()) {
        if (attribute.namespaceUri !== 'http://www.w3.org/2000/xmlns/' && !attributes.has(attribute.localName)) {
            attributes.set(attribute.localName, attribute.value);
        }
    }
    const children: WholeElement[] = [];
    let text = '';
    if (xml.isEmptyElement()) {
        xml.read();
        return { name, attributes, children, text };
    }
    const end = xml.depth();
    xml.read();
    while (!xml.eof() && !(xml.nodeType() === 'endElement' && xml.depth() === end)) {
        const node = xml.nodeType();
        if (node === 'element') {
            children.push(readWhole(xml));
            continue;
        }
        if (node === 'text' || node === 'cdata' || node === 'significantWhitespace') text += xml.value();
        xml.read();
    }
    xml.read();
    return { name, attributes, children, text };
}
