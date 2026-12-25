// The XML of a PivotTable's two parts (ADR-0889), written as the file layer writes every other: an empty element closed
// as ` />`, an attribute's special characters escaped, and text XML cannot carry as ECMA-376 escapes it (`_xHHHH_`).

/** An attribute; `undefined` leaves it out. */
export type XmlAttribute = readonly [name: string, value: string | undefined];

/** One element's text: its attributes in order, then its children's texts. */
export function element(name: string, attributes: readonly XmlAttribute[], children: readonly string[] = []): string {
    let text = `<${name}`;
    for (const [key, value] of attributes) {
        if (value !== undefined) text += ` ${key}="${escapeAttribute(value)}"`;
    }
    const inside = children.join('');
    return inside === '' ? `${text} />` : `${text}>${inside}</${name}>`;
}

/** An element holding `children`, or nothing for none. */
export function group(name: string, children: readonly string[]): string {
    return children.length === 0 ? '' : element(name, [['count', String(children.length)]], children);
}

/** A flag as a file writes it, left out where it stands at its default. */
export function flag(value: boolean, whenLeftOut: boolean): string | undefined {
    return value === whenLeftOut ? undefined : value ? '1' : '0';
}

function escapeAttribute(text: string): string {
    // eslint-disable-next-line no-control-regex -- the characters XML cannot carry are the ones escaped
    return text.replace(/_(?=x[0-9A-Fa-f]{4}_)|[\u0000-\u001F&<>"\uFFFE\uFFFF]/g, c => {
        switch (c) {
            case '&': return '&amp;';
            case '<': return '&lt;';
            case '>': return '&gt;';
            case '"': return '&quot;';
            case '\t': return '&#x9;';
            case '\n': return '&#xA;';
            case '_': return '_x005F_';
            default: return `_x${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}_`;
        }
    });
}
