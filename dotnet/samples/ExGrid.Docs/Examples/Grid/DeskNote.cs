namespace ExGrid.Docs.Examples.Grid;

/// <summary>What a desk wrote about a trade, in English or in Japanese, and what is to be done.</summary>
public sealed record DeskNote(int Id, string Desk, string Author, string Text, string Next)
{
    private static readonly string[] Desks = ["Rates", "Credit", "FX", "Equities"];
    private static readonly string[] Authors = ["Ishikawa", "Novak", "Osei", "Laurent", "Sato"];
    private static readonly string[] Texts =
    [
        "Confirmed by phone.",
        "Delivery moved to the next business day at the counterparty's request. Fees unchanged; the confirmation has been sent again and needs a second signature.",
        "相手先の都合により、受渡日を翌営業日に変更しました。契約書の再送は不要です。",
        "Limit breached for twenty minutes after the close. Risk approved the overnight position; see desk-note 2026-09-14/7.",
        "Rebooked under the follow-the-sun desk.",
        "決済口座の確認待ち。「東京」から「ロンドン」へ引き継ぎ済みです。午後三時までに返信がなければ、担当者へ電話してください。",
        "Broker reported a different price:\nours 99.82\ntheirs 99.84",
        "No action.",
    ];
    private static readonly string[] Steps = ["None", "Chase the second signature, then release the payment to settlements.", "担当者へ電話で確認する", "Ask risk to lift the overnight limit"];

    /// <summary><paramref name="count"/> invented notes, the same on every call.</summary>
    public static DeskNote[] Sample(int count) => [.. Enumerable.Range(0, count).Select(at => new DeskNote(
        7_001 + at, Desks[at * 7 % 4], Authors[at * 3 % 5], Texts[at * 5 % 8], Steps[at * 5 % 8 % 4]))];
}
