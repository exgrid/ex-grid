/**
 * The nearest whole number, a tie going to the even one: C#'s `Math.Round`, where JavaScript's `Math.round` sends a tie up.
 * What the C# side rounds is rounded here (ADR-0350), or the two draw a size a pixel apart, and read a number a digit apart,
 * whenever it lands on a half. ExSheet's engine rounds with one of its own, which keeps the sign of a zero as .NET does.
 */
export function roundHalfToEven(value: number): number {
    const floor = Math.floor(value);
    if (value - floor !== 0.5) {
        return Math.round(value);
    }
    return floor % 2 === 0 ? floor : floor + 1;
}
