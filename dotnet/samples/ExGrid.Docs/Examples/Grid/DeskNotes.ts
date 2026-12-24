/** What a desk wrote about a trade, in English or in Japanese, and what is to be done. */
export interface DeskNote {
    readonly id: number;
    readonly desk: string;
    readonly author: string;
    readonly text: string;
    readonly next: string;
}

const desks = ['Rates', 'Credit', 'FX', 'Equities'];
const authors = ['Ishikawa', 'Novak', 'Osei', 'Laurent', 'Sato'];
const texts = [
    'Confirmed by phone.',
    'Delivery moved to the next business day at the counterparty\'s request. Fees unchanged; the confirmation has been sent again and needs a second signature.',
    '相手先の都合により、受渡日を翌営業日に変更しました。契約書の再送は不要です。',
    'Limit breached for twenty minutes after the close. Risk approved the overnight position; see desk-note 2026-09-14/7.',
    'Rebooked under the follow-the-sun desk.',
    '決済口座の確認待ち。「東京」から「ロンドン」へ引き継ぎ済みです。午後三時までに返信がなければ、担当者へ電話してください。',
    'Broker reported a different price:\nours 99.82\ntheirs 99.84',
    'No action.',
];
const steps = ['None', 'Chase the second signature, then release the payment to settlements.', '担当者へ電話で確認する', 'Ask risk to lift the overnight limit'];

function of(list: readonly string[], at: number): string {
    const item = list[at % list.length];
    if (item === undefined) throw new RangeError(`There is nothing at ${String(at)}.`);
    return item;
}

/** `count` invented notes, the same on every call. */
export const sampleNotes = (count: number): readonly DeskNote[] => Array.from({ length: count }, (_, at) => ({
    id: 7001 + at, desk: of(desks, at * 7), author: of(authors, at * 3), text: of(texts, at * 5), next: of(steps, (at * 5) % 8),
}));
