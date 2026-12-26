// A string item's text — a shared string's `<si>`, an inline string's `<is>` — as ExGrid.Data.Xlsx reads and writes it.

import { decodeXString, encodeXString } from './x-string';
import type { XmlReader } from './xml-reader';
import type { XmlTextWriter } from './xml-writer';

/** The text of a string item (`<si>` or `<is>`), the reader on its start: its `<t>`, or its runs' `<t>`s in order, a
 * phonetic guide left out. Leaves the reader on its end. */
export function readText(xml: XmlReader): [string, boolean] {
    if (xml.isEmptyElement()) return ['', false];
    const depth = xml.depth();
    let text = '';
    let rich = false;
    xml.read();
    while (!xml.eof() && !(xml.nodeType() === 'endElement' && xml.depth() === depth)) {
        if (xml.nodeType() !== 'element') {
            xml.read();
            continue;
        }
        switch (xml.localName()) {
            case 't':
                text += xml.readElementContentAsString();
                break;
            case 'r':
                rich = true;
                if (xml.isEmptyElement()) xml.skip();
                else xml.read();
                break;
            default:
                // A run's properties, a phonetic guide and its properties: not text.
                xml.skip();
                break;
        }
    }
    return [decodeXString(text), rich];
}

/** `char.IsWhiteSpace`: Unicode's White_Space, which is not JavaScript's `\s`. */
function isWhiteSpace(c: number): boolean {
    return (c >= 0x09 && c <= 0x0D) || c === 0x20 || c === 0x85 || c === 0xA0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200A)
        || c === 0x2028 || c === 0x2029 || c === 0x202F || c === 0x205F || c === 0x3000;
}

/** A string item's text (`<t>`), keeping its edges' white space, a line feed and a tab where it has them. */
export function writeText(w: XmlTextWriter, text: string): void {
    w.start('t');
    if (text.length > 0 && (isWhiteSpace(text.charCodeAt(0)) || isWhiteSpace(text.charCodeAt(text.length - 1)) || text.includes('\n') || text.includes('\t'))) {
        w.attribute('xml:space', 'preserve');
    }
    w.text(encodeXString(text));
    w.end();
}
