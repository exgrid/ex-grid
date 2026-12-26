// A Board Input's AI Columns (ADR-0893), bound, asked and answered: what the shared cases of tests/cases/board/asked-*.json cannot reach.
import { describe, expect, it } from 'vitest';
import type { Snapshot } from '@ex-grid/data';
import { askColumn, bindBoard, BoardDiff, boardInput, readBoard, type BoardAi, type BoardAsk, type BoundBoard } from '../src/index';

const board = readBoard(`{"version": 1, "inputs": {"complaints": {"columns": [{"name": "id", "type": "text"}, {"name": "comment", "type": "text"}, {"name": "secret", "type": "text"}],
    "key": ["id"], "entered": [
        {"name": "team", "type": "text", "choices": ["Billing", "Delivery"], "ask": "Which team?", "reads": ["comment"]},
        {"name": "days", "type": "decimal", "ask": "How many days late?", "reads": ["comment"]}],
    "computed": [{"name": "fee", "formula": "=1000000000000000000000000000*[@days]"}]}},
    "views": [{"id": "list", "grid": {"data": "complaints", "columns": [{"column": "id"}, {"column": "team"}, {"column": "days", "format": "0.0"}]}}],
    "layout": [{"views": ["list"]}], "outputs": {"sent": {"from": "list", "entered": true, "confirm": "Send"}}}`);

function rows(comments: readonly (string | null)[]): Snapshot {
    const input = boardInput(board, 'complaints');
    if (input === undefined) throw new Error("No input 'complaints'.");
    return input.fromJson(JSON.stringify(comments.map((comment, i) => ({ id: `C-${i + 1}`, comment, secret: 'not to be sent' }))));
}

function bind(comments: readonly (string | null)[] = ['Charged twice', 'Never came', null, 'Late']): BoundBoard {
    return bindBoard(board, { complaints: rows(comments) });
}

/** An AI that hands on what `answer` makes of the rows' numbers. */
function ai(answer: (ask: BoardAsk) => unknown, options: Omit<BoardAi, 'ask'> = {}): BoardAi & { readonly asked: BoardAsk[] } {
    const asked: BoardAsk[] = [];
    return { ...options, asked, ask: ask => { asked.push(ask); return Promise.resolve(answer(ask)); } };
}

function all(value: unknown): (ask: BoardAsk) => unknown {
    return ({ rowCount }) => ({ answers: Array.from({ length: rowCount }, (_, i) => ({ row: i + 1, value })) });
}

function team(bound: BoundBoard): unknown[] {
    return [0, 1, 2, 3].map(row => bound.answered('complaints', row, 'team'));
}

describe('ADR-0893: an AI Column is asked for a batch at a time', () => {
    it('with the question, the rows with something to read, and no other column of the data', async () => {
        const bound = bind();
        const host = ai(all('Billing'), { batch: 2 });

        expect(await askColumn(bound, 'complaints', 'team', host)).toEqual({ answered: 3, refused: 0, reason: undefined });

        expect(host.asked.map(ask => ask.rowCount)).toEqual([2, 1]);
        const [first] = host.asked;
        expect(first?.prompt).toContain('Which team?\n\nAnswer that for each of the 2 rows below');
        expect(first?.prompt).toContain('{"row":1,"values":{"comment":"Charged twice"}}\n{"row":2,"values":{"comment":"Never came"}}');
        expect(first?.prompt).not.toContain('secret');
        expect(first?.prompt).not.toContain('C-1');
        expect(JSON.parse(String(first?.schema))).toMatchObject({ properties: { answers: { items: { properties: { value: { enum: ['Billing', 'Delivery', null] } } } } } });
        expect(team(bound)).toEqual(['Billing', 'Billing', undefined, 'Billing']);
        expect(bound.unanswered('complaints', 'team')).toEqual([]);
    });

    it('and asks nothing of a row the user has filled in, or that is answered', async () => {
        const bound = bind();
        bound.enter('complaints', [{ row: 0, column: 'team', value: 'Delivery' }]);
        bound.answer('complaints', 'team', [{ row: 1, value: null }]);
        const host = ai(all('Billing'));

        await askColumn(bound, 'complaints', 'team', host);

        expect(host.asked.map(ask => ask.rowCount)).toEqual([1]);
        expect(team(bound)).toEqual([undefined, null, undefined, 'Billing']);
    });

    it('takes an answer written as JSON text, a choice in another case, and null for a row that does not tell', async () => {
        const bound = bind();

        await askColumn(bound, 'complaints', 'team', ai(() => '{"answers": [{"row": 2, "value": "delivery"}, {"row": 1, "value": null}, {"row": 3, "value": " "}]}'));

        expect(team(bound)).toEqual([null, 'Delivery', undefined, null]);
    });

    it('leaves a row unanswered that is answered with no choice, twice, or not at all, and says how many', async () => {
        const bound = bind();
        const answers = [{ row: 1, value: 'Legal' }, { row: 2, value: 'Billing' }, { row: 2, value: 'Delivery' }, { row: 9, value: 'Billing' }];

        expect(await askColumn(bound, 'complaints', 'team', ai(() => ({ answers })))).toEqual({ answered: 0, refused: 3, reason: '"Legal" is none of the choices' });
        expect(team(bound)).toEqual([undefined, undefined, undefined, undefined]);
        expect(bound.diff.isEmpty).toBe(true);
    });

    it('takes the answers a Computed Column can be worked out from, and leaves the one it cannot', async () => {
        const bound = bind();
        const answers = [{ row: 1, value: '1.5' }, { row: 2, value: '100000000000' }, { row: 3, value: 2 }];

        const asked = await askColumn(bound, 'complaints', 'days', ai(() => ({ answers })));

        expect(asked).toMatchObject({ answered: 2, refused: 1 });
        expect(bound.unanswered('complaints', 'days')).toEqual([1]);
    });

    it('keeps what was answered before the AI failed, and throws the failure on', async () => {
        const bound = bind();
        let calls = 0;
        const host = ai(ask => { if (++calls === 2) throw new Error('Too many requests.'); return all('Billing')(ask); }, { batch: 1, parallel: 1 });

        await expect(askColumn(bound, 'complaints', 'team', host)).rejects.toThrow('Too many requests.');
        expect(host.asked.length).toBe(2);
        expect(team(bound)).toEqual(['Billing', undefined, undefined, undefined]);
    });

    it.each([['no JSON', 'what it wrote is not JSON.'], ['[]', "what it wrote holds no list of 'answers'."]])('refuses an answer that is %s', async (answer, why) => {
        await expect(askColumn(bind(), 'complaints', 'team', ai(() => answer))).rejects.toThrow(why);
    });

    it('takes nothing that comes after it was stopped', async () => {
        const bound = bind();
        const stop = new AbortController();
        const host = ai(ask => { stop.abort(); return all('Billing')(ask); });

        expect(await askColumn(bound, 'complaints', 'team', host, { signal: stop.signal })).toMatchObject({ answered: 0 });
        expect(team(bound)).toEqual([undefined, undefined, undefined, undefined]);
    });
});

function answered(): BoundBoard {
    const bound = bind();
    bound.answer('complaints', 'team', [{ row: 0, value: 'Billing' }, { row: 1, value: 'Delivery' }, { row: 3, value: null }]);
    bound.enter('complaints', [{ row: 1, column: 'team', value: 'Billing' }]);
    return bound;
}

describe('ADR-0893: what an AI answered', () => {
    it('gives way to what the user writes, and stands again once that is cleared', () => {
        const bound = answered();
        expect([0, 1, 3].map(row => bound.isFromAi('complaints', row, 'team'))).toEqual([true, false, false]);

        bound.enter('complaints', [{ row: 1, column: 'team', value: undefined }]);

        expect(bound.isFromAi('complaints', 1, 'team')).toBe(true);
    });

    // The same text as ExBoard.Tests' AskedColumnTests hold the C# output to.
    it('is handed on beside what the user filled in, and named as the AI\'s', () => {
        expect(answered().confirm('sent')?.toJson()).toBe('{"output":"sent","input":"complaints","version":0,"on":["id","team","days"],"entered":["team","days"],'
            + '"values":[["C-1","Billing",null],["C-2","Billing",null]],"fromAi":[["team"],[]]}');
    });

    it('is asked for again once the row it was read from has changed', () => {
        const diff = BoardDiff.read(answered().diff.toJson());

        const bound = bindBoard(board, { complaints: rows(['Charged three times', 'Never came', null, 'Late']) }, { diff });

        expect(bound.unanswered('complaints', 'team')).toEqual([0]);
        expect(bound.dropped).toEqual(["inputs.complaints: 1 answer of an AI in column 'team' was to another question, or of a row that has changed or gone."]);
    });
});
