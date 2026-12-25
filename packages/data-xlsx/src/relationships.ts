// The relationships of a part — which parts it names, by id — as ExGrid.Data.Xlsx reads them.

import { elementAt } from './must';
import { Package } from './package';
import { XmlError } from './xml-reader';

/** One part another names: what it is to it, and its name in the package. */
export interface Relationship {
    readonly type: string;
    readonly target: string;
}

/** The relationships of `source` (the package itself when empty), by id, each target resolved to a part name. */
export async function relationships(pkg: Package, source: string): Promise<Map<string, Relationship>> {
    const slash = source.lastIndexOf('/');
    const dir = slash < 0 ? '' : source.slice(0, slash);
    const part = `${dir === '' ? '' : `${dir}/`}_rels/${source.slice(slash + 1)}.rels`;
    const found = new Map<string, Relationship>();
    const opened = await pkg.readXml(part);
    if (opened === undefined) return found;
    const xml = opened.xml;
    try {
        while (xml.read()) {
            if (xml.nodeType() !== 'element' || xml.localName() !== 'Relationship') continue;
            const id = xml.getAttribute('Id');
            const type = xml.getAttribute('Type');
            const target = xml.getAttribute('Target');
            if (id === undefined || type === undefined || target === undefined || xml.getAttribute('TargetMode') === 'External') continue;
            found.set(id, { type, target: resolve(dir, target) });
        }
    } catch (error) {
        if (error instanceof XmlError) throw Package.refuse(error, opened, part);
        throw error;
    }
    return found;
}

/** `Uri.UnescapeDataString`: each run of `%XX` escapes that spells UTF-8 decoded, and any other `%` left as it is. */
function unescapeData(text: string): string {
    return text.replace(/(?:%[0-9A-Fa-f]{2})+/g, run => {
        const bytes = Uint8Array.from(run.match(/%[0-9A-Fa-f]{2}/g) ?? [], h => Number.parseInt(h.slice(1), 16)); // oxlint-disable-line ex-grid/no-stand-in-default -- the run matched the pattern, so it holds at least one escape
        let out = '';
        let at = 0;
        while (at < bytes.length) {
            const length = utf8Length(bytes, at);
            if (length === 0) {
                out += run.slice(at * 3, at * 3 + 3);
                at++;
            } else {
                out += new TextDecoder().decode(bytes.subarray(at, at + length));
                at += length;
            }
        }
        return out;
    });
}

/** The length of the well-formed UTF-8 sequence at `at`, or 0 when none starts there. */
function utf8Length(bytes: Uint8Array, at: number): number {
    const b = elementAt(bytes, at);
    const length = b < 0x80 ? 1 : b >= 0xC2 && b < 0xE0 ? 2 : b >= 0xE0 && b < 0xF0 ? 3 : b >= 0xF0 && b < 0xF5 ? 4 : 0;
    if (length === 0 || at + length > bytes.length) return 0;
    for (let i = 1; i < length; i++) {
        if ((elementAt(bytes, at + i) & 0xC0) !== 0x80) return 0;
    }
    const second = length > 1 ? elementAt(bytes, at + 1) : 0;
    if ((b === 0xE0 && second < 0xA0) || (b === 0xED && second >= 0xA0) || (b === 0xF0 && second < 0x90) || (b === 0xF4 && second >= 0x90)) return 0;
    return length;
}

function resolve(dir: string, given: string): string {
    const target = unescapeData(given.replaceAll('\\', '/'));
    const path = target.startsWith('/') ? target.replace(/^\/+/, '') : dir === '' ? target : `${dir}/${target}`;
    const parts: string[] = [];
    for (const segment of path.split('/')) {
        if (segment === '' || segment === '.') continue;
        if (segment === '..') {
            parts.pop();
            continue;
        }
        parts.push(segment);
    }
    return parts.join('/');
}
