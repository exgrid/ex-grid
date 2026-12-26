// The width a column of a written worksheet is given for a text (ADR-0640, ADR-1004).

// How wide a text is, in characters of the default font: a UTF-16 unit counts one, a wide East Asian character and a
// character outside the Basic Multilingual Plane two. It is an estimate (Excel measures in its own font), made of
// whole numbers so that both writers make the same one.
export function textWidth(text: string): number {
    let width = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c >= 0xD800 && c <= 0xDBFF) {
            width += 2;
            i++;
        } else if ((c >= 0x1100 && c <= 0x115F) || (c >= 0x2E80 && c <= 0xA4CF) || (c >= 0xAC00 && c <= 0xD7A3) || (c >= 0xF900 && c <= 0xFAFF)
            || (c >= 0xFE30 && c <= 0xFE4F) || (c >= 0xFF00 && c <= 0xFF60) || (c >= 0xFFE0 && c <= 0xFFE6)) {
            width += 2;
        } else {
            width++;
        }
    }
    return width;
}
