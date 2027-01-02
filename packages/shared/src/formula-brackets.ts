// Brackets in a formula's text: a table's columns and another workbook's name stand in them.

/** Past the bracket that opens at `at`, those inside it included; `'` before a character takes it as it is. */
export function afterBrackets(text: string, at: number): number {
    let depth = 0;
    for (let i = at; i < text.length; i++) {
        const c = text.charAt(i);
        if (c === "'") i++;
        else if (c === '[') depth++;
        else if (c === ']' && --depth === 0) return i + 1;
    }
    return text.length;
}
