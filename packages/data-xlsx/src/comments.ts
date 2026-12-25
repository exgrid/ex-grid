// What a workbook's file says about its cells beside their values, as ExGrid.Data.Xlsx's records hold it: Excel's Notes, the
// comments the format has always had (ECMA-376 Part 1, §18.7), and its threaded comments with the people who wrote them
// ([MS-XLSX] 2.6.200 on). They stand in parts of their own that a worksheet names, not in the worksheet.

/** A Note on a cell: Excel's name for the comment every version of it reads (ECMA-376 Part 1, §18.7.3). */
export interface XlsxNote {
    /** The cell's row, from zero. */
    readonly row: number;
    /** The cell's column, from zero. */
    readonly column: number;
    /** Who wrote it, as the file names them; empty for nobody. Excel begins the text with the same name, which is part of the text. */
    readonly author: string;
    /** Its text, the runs it is written in joined. */
    readonly text: string;
    /** Whether its box stays open over the sheet, where Excel opens another while the pointer rests on its cell; false when left out. */
    readonly isOpen?: boolean;
    /**
     * Whether its text, as read, has a look that is not carried: a slant, an underline, a line through it, a colour, a raised or
     * lowered character, or bold past the author's name at its head. A font and a size alone are not a look. False when left out, and
     * nothing to the writer, which writes every text as Excel writes a new Note's.
     */
    readonly isRich?: boolean;
}

/** Somebody the workbook's list of persons names, who wrote a threaded comment. */
export interface XlsxPerson {
    /** The name shown. */
    readonly name: string;
    /** The user id of the account behind it, as its provider writes one; none when left out. */
    readonly userId?: string;
    /** Who gave the account: `AD` for Microsoft Entra ID, `None` for somebody not signed in; none when left out. */
    readonly providerId?: string;
}

/** One comment of a thread. */
export interface XlsxComment {
    /** Who wrote it. As read, left out where the workbook lists nobody by the id the comment names; the writer needs one. */
    readonly author?: XlsxPerson;
    /** The moment it was posted, in UTC and with no zone, as `2026-12-24T10:30:00.00`. As read it is the file's own text, left out where
     * it has none; the writer needs one of that form. */
    readonly posted?: string;
    /** Its text. */
    readonly text: string;
    /** Its id: a GUID in braces that no other comment of the workbook has. Left out, the writer makes one from the comment's place,
     * the same for the same workbook. */
    readonly id?: string;
    /** Whether, as read, it names somebody by an `@`, whose name is in its text; false when left out, and nothing to the writer. */
    readonly hasMentions?: boolean;
}

/** A thread of comments on a cell ([MS-XLSX] 2.6.204, `CT_ThreadedComment`). */
export interface XlsxCommentThread {
    /** The cell's row, from zero. */
    readonly row: number;
    /** The cell's column, from zero. */
    readonly column: number;
    /** Its comments, one at least: the first, and the replies to it in their order. */
    readonly comments: readonly XlsxComment[];
    /** Whether it is marked as resolved; false when left out. */
    readonly isResolved?: boolean;
}

/**
 * What a worksheet's file says about its cells (`XlsxReader.readComments`): its Notes and its threads, each in the file's order, and the
 * names of what could not be read, each once: `comment` (one that names no cell, or answers one that is not there), or the part that is
 * not well-formed: `relationships`, `comments`, `drawing`, `threadedComments` or `persons`.
 */
export interface XlsxCommentsRead {
    /** The Notes. The comment Excel leaves beside a thread for versions that know none is not one of them, where its thread was read. */
    readonly notes: readonly XlsxNote[];
    /** The threads. */
    readonly threads: readonly XlsxCommentThread[];
    /** What the file holds that could not be read. */
    readonly notRead: readonly string[];
}

/** What the author of the comment Excel leaves beside a thread begins with: the thread's id follows it. */
export const standInAuthor = 'tc=';
