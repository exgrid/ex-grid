import { ignoreCaseKey } from '../dotnet';

/**
 * The names of Excel's worksheet functions that ExSheet does not declare (`docs/specs/exsheet-functions/spec.md`).
 * A call of one of them is refused, its Formula a Refused Formula, which no Formula catches (2026-10-13, decided
 * with the user): Excel answers it, and an ordinary `#NAME?` that `IFERROR` caught would answer otherwise. A name
 * Excel does not have, a typo, stays an ordinary `#NAME?`.
 */
export const excelFunctionNames: readonly string[] = [
    'ACCRINT', 'ACCRINTM', 'AREAS', 'BAHTTEXT', 'BESSELI', 'BESSELJ', 'BESSELK', 'BESSELY', 'BYCOL', 'BYROW', 'CALL',
    'CELL', 'COMPLEX', 'CONVERT', 'COPILOT', 'COUPDAYBS', 'COUPDAYS', 'COUPDAYSNC', 'COUPNCD', 'COUPNUM', 'COUPPCD',
    'CUBEKPIMEMBER', 'CUBEMEMBER', 'CUBEMEMBERPROPERTY', 'CUBERANKEDMEMBER', 'CUBESET', 'CUBESETCOUNT', 'CUBEVALUE',
    'DETECTLANGUAGE', 'DISC', 'DURATION', 'ECMA.CEILING', 'EUROCONVERT', 'FIELDVALUE', 'FILTERXML', 'FINDB',
    'FORECAST.ETS', 'FORECAST.ETS.CONFINT', 'FORECAST.ETS.SEASONALITY', 'FORECAST.ETS.STAT', 'GETPIVOTDATA', 'GROUPBY',
    'HYPERLINK', 'IMABS', 'IMAGE', 'IMAGINARY', 'IMARGUMENT', 'IMCONJUGATE', 'IMCOS', 'IMCOSH', 'IMCOT', 'IMCSC',
    'IMCSCH', 'IMDIV', 'IMEXP', 'IMLN', 'IMLOG10', 'IMLOG2', 'IMPOWER', 'IMPRODUCT', 'IMREAL', 'IMSEC', 'IMSECH',
    'IMSIN', 'IMSINH', 'IMSQRT', 'IMSUB', 'IMSUM', 'IMTAN', 'INFO', 'INTRATE', 'ISOMITTED', 'JIS', 'LAMBDA', 'LEFTB',
    'LENB', 'MAKEARRAY', 'MAP', 'MDURATION', 'MIDB', 'ODDFPRICE', 'ODDFYIELD', 'ODDLPRICE', 'ODDLYIELD', 'PHONETIC',
    'PIVOTBY', 'PRICE', 'PRICEDISC', 'PRICEMAT', 'PY', 'RECEIVED', 'REDUCE', 'REGISTER.ID', 'REPLACEB', 'RIGHTB', 'RTD',
    'SCAN', 'SEARCHB', 'SHEET', 'SHEETS', 'STOCKHISTORY', 'TBILLEQ', 'TBILLPRICE', 'TBILLYIELD', 'TRANSLATE',
    'WEBSERVICE', 'YIELD', 'YIELDDISC', 'YIELDMAT',
];

let undeclared: ReadonlySet<string> | undefined;

/** Whether Excel has a worksheet function of this name that ExSheet does not declare, the name read without regard to case. */
export function isUndeclaredExcelFunction(name: string): boolean {
    undeclared ??= new Set(excelFunctionNames.map(ignoreCaseKey));
    return undeclared.has(ignoreCaseKey(name));
}
