# ExBoard chat

A chat in which the model answers by drawing. The user asks for a view of the data in words; Claude calls
`describe_data` and `draw_board` (ADR-0340, ADR-0720, ADR-0723); the application answers both over tables it holds;
and the page draws the Board the accepted call describes, beside the chat.

What it shows is the wiring an application needs, and where each part lives:

- **The key stays on the server.** `vite.config.ts` serves `POST /api/chat` from this Node process, and
  `server/chat.ts` talks to the model there. The page sends what the user typed and receives the model's turn.
- **The rows never pass through the model.** The system prompt names the Data Handles (`h-trades`, `h-monthly`);
  `describe_data` tells the model each one's columns and ranges; the `draw_board` call binds each input to its handle.
  A table of a million rows costs the model what a table of six does.
- **The page binds the call to its own tables.** `src/tables.ts` makes the same two tables on both sides from a fixed
  seed; a real application would fetch a table by its handle.
- **The answer tells the model what it drew, in figures** (ADR-0761): `draw_board`'s answer ends with the key figures the
  views show, computed from the rows here, so the reply can state the result. A host that must keep them from the model
  passes `figures: false`.
- **A Board sent again keeps what the user changed** (ADR-0722): the page sends the call it drew and the Board Diff
  the user has made since, and the next `draw_board` is answered with both.

## Run it with a model

```sh
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm ci           # at the repository's root
npm run dev -w samples/ExBoard.Chat
```

Then open <http://localhost:5320/>. It asks `claude-opus-5-6` at effort `medium`; set `EXBOARD_CHAT_MODEL` to ask
another. Claude Opus 5.6 needs an organization whose data retention is 30 days; under zero data retention, set
`EXBOARD_CHAT_MODEL=claude-opus-5-5`. A request the safety classifiers decline is retried on another model chosen by
the refusal's category (`fallbacks: "default"`, the beta `server-side-fallback-2026-07-01`). Without credentials, each
message is answered with the client's own error.

## Replay it without one

```sh
npm run replay -w samples/ExBoard.Chat
```

No model is asked. The page is marked **Replay of a recorded conversation**, and its box holds the next request the
replay answers. The conversation starts vague ("How did the second half of the year go?") and is narrowed over four
turns: by desk, the three best desks under the monthly chart, then the trades below with a click on a desk narrowing
them. Every call and reply in it is the one Claude Haiku wrote on 2026-12-23, given only the system prompt and the
tools' definitions, kept byte for byte in `server/recorded.ts`; the tools answer each call afresh, without the key figures, which `draw_board` did not yet
answer with when the conversation was recorded: its replies say so. Any other request
is refused, because there is no recorded answer for it.
