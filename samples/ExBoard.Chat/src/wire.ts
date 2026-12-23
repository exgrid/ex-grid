// What the page and the server say to each other. The server holds the tables and the model's conversation turns;
// the page holds what the user sees and changes. Nothing here carries a key.

/** A table as the server hands it to the page by its handle: its declaration, as a Board declares an input, and its
 * rows as JSON objects. The page reads it with BoardInput.fromJson, as the server does. */
export interface TableJson {
    readonly declaration: string;
    readonly rows: string;
}

/** What the page sends: the conversation so far, as the server returned it, with the user's new message last; and,
 * once a Board is drawn, the call that drew it and what the user has changed on it since (ADR-0722). */
export interface ChatRequest {
    readonly messages: readonly unknown[];
    readonly drawn?: { readonly call: string; readonly diff: string };
}

/** One thing that happened in the model's turn, in order: a text it wrote, a tool it called with its input, and what
 * the tool answered it, accepted or refused. */
export type ChatStep =
    | { readonly kind: 'text'; readonly text: string }
    | { readonly kind: 'call'; readonly name: string; readonly input: string }
    | { readonly kind: 'result'; readonly name: string; readonly accepted: boolean; readonly text: string };

/** What the server answers: the conversation with the model's turn added, the steps of that turn, and the last
 * draw_board input the tool accepted, which the page draws. A refusal or an error is said in `error`. */
export interface ChatResponse {
    readonly mode: 'live' | 'replay';
    readonly model: string;
    readonly messages: readonly unknown[];
    readonly steps: readonly ChatStep[];
    readonly drawn?: string;
    readonly error?: string;
}
