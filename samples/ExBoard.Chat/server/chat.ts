// The server half of the chat: it holds the key, talks to the model, and answers the model's tool calls over the tables
// the application holds. The page never sees a key and the model never sees a row: what crosses to the model is the
// tools' definitions, the Data Handles, describe_data's description of each, and the tools' answers.
import Anthropic from '@anthropic-ai/sdk';
import type { BetaContentBlock, BetaMessageParam, BetaToolResultBlockParam, BetaToolUnion } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { BoardDiff, answerBoardSpec, answerDescribeData, answerReadSheet, boardSpecTool, describeDataTool, readSheetTool } from '@ex-grid/board';
import { handles, tables } from '../src/tables';
import type { ChatRequest, ChatResponse, ChatStep } from '../src/wire';
import { recordedTurns } from './recorded';

/** The model the live mode asks, unless EXBOARD_CHAT_MODEL names another. */
const defaultModel = 'claude-opus-5-6';

// Opus 5.6's default effort is medium; it is said here so a later change of default does not change the sample.
const effort = 'medium';

// A turn that calls a tool again and again is stopped here rather than run without end.
const mostCalls = 8;

const system = `You are the assistant in a chat inside a trading desk's application. You answer by drawing: the application
draws a Board, of grids, pivots, charts, spreadsheets and single figures, from the draw_board call you make, and the user sees it beside your reply.

The application's capabilities have already computed these tables and returned their Data Handles:
${Object.entries(handles).map(([handle, { about }]) => `- ${handle}: ${about}`).join('\n')}

Call describe_data on a handle before you draw it, unless you have already described it in this conversation. Bind each
input to its handle; never write a handle's rows. When a draw_board call is refused, read the path and the reason, and
send the call again corrected. When it is accepted, read the Board said in words against what the user asked. Then reply
in one or two short sentences: the answer, in the figures the draw_board answer gives, and anything you could not draw as
asked. When the user asks why a cell of a sheet shows what it shows, or whether a sheet is right, call read_sheet first.`;

const tools: BetaToolUnion[] = [boardSpecTool, describeDataTool, readSheetTool].map(tool => ({
    name: tool.name,
    description: tool.description,
    input_schema: JSON.parse(tool.inputSchema) as { type: 'object' },
    // The request streams, so a long Board arrives as it is written; the tools below read every input in full and
    // refuse one that is not whole, so nothing truncated is drawn.
    eager_input_streaming: true,
}));

/** Answers one tool call as the application would: describe_data over the tables, draw_board bound to them, with the key
 * figures of what it drew (ADR-0761), and read_sheet over the Board drawn, with what the user has changed on it (ADR-0805). */
function answerCall(name: string, input: string, drawn: ChatRequest['drawn']): { readonly text: string; readonly accepted: boolean; readonly drew?: BoardDiff } {
    if (name === describeDataTool.name) {
        const answer = answerDescribeData(input, tables);
        return { text: answer.text, accepted: answer.accepted };
    }
    if (name === boardSpecTool.name) {
        // A Board sent again keeps what the user changed on the one drawn, where the call sets nothing anew (ADR-0722).
        const again = drawn === undefined ? {} : againOf(drawn);
        const answer = answerBoardSpec(input, tables, again);
        return { text: answer.text, accepted: answer.accepted, ...(answer.accepted ? { drew: answer.bound.diff } : {}) };
    }
    if (name === readSheetTool.name) {
        if (drawn === undefined) return { text: 'No Board is drawn yet.', accepted: false };
        const { diff } = againOf(drawn);
        const now = answerBoardSpec(drawn.call, tables, { diff });
        if (!now.accepted) throw new Error(`The Board drawn before is refused now: ${now.text}`);
        return answerReadSheet(input, now.bound);
    }
    return { text: `There is no tool named '${name}'.`, accepted: false };
}

function againOf(drawn: NonNullable<ChatRequest['drawn']>): { readonly diff: BoardDiff; readonly drawn: NonNullable<Parameters<typeof answerBoardSpec>[2]>['drawn'] } {
    const before = answerBoardSpec(drawn.call, tables);
    if (!before.accepted) throw new Error(`The Board drawn before is refused now: ${before.text}`);
    return { diff: BoardDiff.read(drawn.diff), drawn: before.board };
}

/** One turn of the chat, by the mode the server was started in. */
export async function chat(request: ChatRequest, replay: boolean): Promise<ChatResponse> {
    return replay ? replayed(request) : await live(request);
}

/** The live mode: the model is asked, and each of its tool calls answered, until it ends its turn. */
async function live(request: ChatRequest): Promise<ChatResponse> {
    const model = process.env['EXBOARD_CHAT_MODEL'] ?? defaultModel;
    // The client finds its credentials itself: ANTHROPIC_API_KEY, or the profile `ant auth login` stored.
    const client = new Anthropic();
    const messages = [...request.messages] as BetaMessageParam[];
    const steps: ChatStep[] = [];
    let drawn: string | undefined;
    let held = request.drawn;
    for (let round = 0; round < mostCalls; round++) {
        const stream = client.beta.messages.stream({
            model,
            max_tokens: 16000,
            system,
            tools,
            messages,
            thinking: { type: 'adaptive' },
            output_config: { effort },
            // A refusal by the safety classifiers is answered by another model, chosen by the refusal's category.
            fallbacks: 'default',
            betas: ['server-side-fallback-2026-07-01'],
        });
        const message = await stream.finalMessage();
        // The turn is kept whole, thinking included, and the conversation only ever grows.
        messages.push({ role: 'assistant', content: message.content });
        for (const block of message.content) {
            if (block.type === 'text' && block.text.trim() !== '') steps.push({ kind: 'text', text: block.text });
        }
        if (message.stop_reason !== 'tool_use') {
            const error = message.stop_reason === 'end_turn' ? undefined : stopSaid(message.stop_reason);
            return { mode: 'live', model: message.model, messages, steps, ...(drawn === undefined ? {} : { drawn }), ...(error === undefined ? {} : { error }) };
        }
        const results: BetaToolResultBlockParam[] = [];
        for (const block of message.content as BetaContentBlock[]) {
            if (block.type !== 'tool_use') continue;
            const input = JSON.stringify(block.input);
            steps.push({ kind: 'call', name: block.name, input });
            const answer = answerCall(block.name, input, held);
            steps.push({ kind: 'result', name: block.name, accepted: answer.accepted, text: answer.text });
            if (answer.drew !== undefined) {
                drawn = input;
                // A second draw in the same turn replaces the first, which holds what it kept of the user's changes.
                held = { call: input, diff: answer.drew.toJson() };
            }
            results.push({ type: 'tool_result', tool_use_id: block.id, content: answer.text, ...(answer.accepted ? {} : { is_error: true }) });
        }
        // Every call's answer goes back in one message.
        messages.push({ role: 'user', content: results });
    }
    return { mode: 'live', model, messages, steps, ...(drawn === undefined ? {} : { drawn }), error: `The model called tools ${String(mostCalls)} times without ending its turn; it was stopped.` };
}

function stopSaid(reason: string | null): string {
    switch (reason) {
        case 'refusal': return 'The model declined the request.';
        case 'max_tokens': return 'The model\'s reply was cut off at its length limit.';
        case null: return 'The model stopped and gave no reason.';
        default: return `The model stopped: ${reason}.`;
    }
}

/**
 * The replay: the next recorded turn's calls are made again, in order, and answered afresh over the tables, so each
 * Board drawn is the one the model's own call draws, and a Board sent again keeps what the user changed on the one
 * before (ADR-0722). It answers only the recorded requests, in their order: anything else would be shown an answer a
 * model never gave.
 */
function replayed(request: ChatRequest): ChatResponse {
    const model = 'Claude Haiku (recorded)';
    const asked = request.messages.filter(message => typeof (message as BetaMessageParam).content === 'string');
    const turn = recordedTurns[asked.length - 1];
    const last = asked.at(-1) as BetaMessageParam | undefined;
    if (turn === undefined || last?.content !== turn.request) {
        const next = recordedTurns[asked.length - 1];
        return {
            mode: 'replay', model, messages: request.messages.slice(0, -1), steps: [],
            error: next === undefined
                ? 'The recorded conversation has ended. Start the sample with credentials to go on.'
                : `The replay answers only the requests it recorded, in order; the next is: "${next.request}"`,
        };
    }
    const steps: ChatStep[] = [];
    let drawn: string | undefined;
    let held = request.drawn;
    for (const { name, input } of turn.calls) {
        steps.push({ kind: 'call', name, input });
        const answer = answerCall(name, input, held);
        steps.push({ kind: 'result', name, accepted: answer.accepted, text: answer.text });
        if (answer.drew !== undefined) {
            drawn = input;
            held = { call: input, diff: answer.drew.toJson() };
        }
    }
    steps.push({ kind: 'text', text: turn.reply });
    const messages = [...request.messages, { role: 'assistant', content: [{ type: 'text', text: turn.reply }] }];
    return { mode: 'replay', model, messages, steps, ...(drawn === undefined ? {} : { drawn }) };
}
