// Which characters a CJK face draws on the em square, read where a text's width is estimated without a browser's layout.

/**
 * East Asian Width Wide or Fullwidth (Unicode Standard Annex #11), by the blocks that carry them: what a
 * CJK face draws on the em square. Ambiguous-width characters are not here: they are an em only in a CJK
 * face, and the other class covers what the text faces draw them at.
 */
export function isFullWidth(c: number): boolean {
    return (c >= 0x1100 && c <= 0x115F)       // Hangul Jamo initials
        || (c >= 0x2E80 && c <= 0x303E)       // CJK radicals, Kangxi, ideographic space and punctuation
        || (c >= 0x3041 && c <= 0x33FF)       // kana, Bopomofo, Hangul compatibility, enclosed and compatibility CJK
        || (c >= 0x3400 && c <= 0x4DBF)       // CJK Extension A
        || (c >= 0x4E00 && c <= 0x9FFF)       // CJK Unified Ideographs
        || (c >= 0xA000 && c <= 0xA4CF)       // Yi
        || (c >= 0xA960 && c <= 0xA97F)       // Hangul Jamo Extended-A
        || (c >= 0xAC00 && c <= 0xD7A3)       // Hangul syllables
        || (c >= 0xF900 && c <= 0xFAFF)       // CJK Compatibility Ideographs
        || (c >= 0xFE10 && c <= 0xFE19)       // vertical forms
        || (c >= 0xFE30 && c <= 0xFE6F)       // CJK compatibility and small forms
        || (c >= 0xFF01 && c <= 0xFF60)       // fullwidth forms
        || (c >= 0xFFE0 && c <= 0xFFE6)       // fullwidth signs
        || (c >= 0x1F300 && c <= 0x1F64F)     // pictographs and emoticons
        || (c >= 0x1F900 && c <= 0x1F9FF)     // supplemental pictographs
        || (c >= 0x20000 && c <= 0x3FFFD);    // CJK Extensions B onward
}
