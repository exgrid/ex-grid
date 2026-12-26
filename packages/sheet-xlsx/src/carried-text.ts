// The text a file can carry.

/**
 * Whether a file carries `text`, as the file layer writes it: no half of a surrogate pair anywhere, and in a worksheet's
 * name, which is written as it is, no control character below U+0020 and no U+FFFE or U+FFFF. Elsewhere the file layer
 * escapes those (`_x0001_`).
 */
export function carries(text: string, inName: boolean): boolean {
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (isHighSurrogate(c) && i + 1 < text.length && isLowSurrogate(text.charCodeAt(i + 1))) {
            i++;
            continue;
        }
        if (isHighSurrogate(c) || isLowSurrogate(c)) return false;
        if (inName && (c < 0x20 || c === 0xFFFE || c === 0xFFFF)) return false;
    }
    return true;
}

function isHighSurrogate(c: number): boolean {
    return c >= 0xD800 && c <= 0xDBFF;
}

function isLowSurrogate(c: number): boolean {
    return c >= 0xDC00 && c <= 0xDFFF;
}
