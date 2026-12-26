// An element of a part read whole, for the parts of a worksheet and of the styles whose shape the package reads after they
// are read: an AutoFilter, a conditional format, a differential format, a table part.

import { XmlTooDeepError, type XmlReader } from './xml-reader';

/** An element read whole: its name, its attributes by local name, its child elements, and its own text. */
export interface WholeElement {
    readonly name: string;
    readonly attributes: ReadonlyMap<string, string>;
    readonly children: readonly WholeElement[];
    /** Its own text, the white space between its children left out; empty for none. */
    readonly text: string;
}

/**
 * The levels of elements read below the one asked for. Excel nests fewer than ten. Without a limit a file of a few kilobytes
 * nests them deep enough to overflow the stack (ADR-0330 §9).
 */
const maxDepth = 64;

/** The element at the reader with every element below it; the reader is left past its end. More than `maxDepth` levels are refused. */
export function readWhole(xml: XmlReader): WholeElement {
    return readAt(xml, 0);
}

function readAt(xml: XmlReader, depth: number): WholeElement {
    if (depth > maxDepth) throw new XmlTooDeepError(maxDepth);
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
            children.push(readAt(xml, depth + 1));
            continue;
        }
        if (node === 'text' || node === 'cdata' || node === 'significantWhitespace') text += xml.value();
        xml.read();
    }
    xml.read();
    return { name, attributes, children, text };
}
