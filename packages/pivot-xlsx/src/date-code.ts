// The Excel format code of a day's .NET format, which only a PivotTable's records need (ADR-0889 section 5): a number's is the
// engine's, which more than this package reads.

/** The Excel format code that shows a day as the .NET format string `format` does, for a custom format of days, months,
 * years and the marks between them, or `undefined` for any other. Names of days and months are Excel's own locale's. */
export function excelDateCode(format: string): string | undefined {
    return format.length > 1 && /^(?:d{1,4}|M{1,4}|yyyy|yy|[-./, ])+$/.test(format) && !/d{5}|M{5}|y{5}/.test(format) ? format.replaceAll('M', 'm') : undefined;
}
