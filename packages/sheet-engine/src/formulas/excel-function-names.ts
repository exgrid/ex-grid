import { ignoreCaseKey } from '../dotnet';

/**
 * The names of Excel's worksheet functions that ExSheet does not declare (`docs/specs/exsheet-functions/spec.md`).
 * A call of one of them is refused, its Formula a Refused Formula, which no Formula catches (2026-10-13, decided
 * with the user): Excel answers it, and an ordinary `#NAME?` that `IFERROR` caught would answer otherwise. A name
 * Excel does not have, a typo, stays an ordinary `#NAME?`.
 */
export const excelFunctionNames: readonly string[] = [
    'ACCRINT', 'ACCRINTM', 'AMORDEGRC', 'AMORLINC', 'AREAS', 'BAHTTEXT', 'BESSELI', 'BESSELJ', 'BESSELK', 'BESSELY',
    'BYCOL', 'BYROW', 'CALL', 'CELL', 'CHOOSECOLS', 'CHOOSEROWS', 'COMPLEX', 'CONVERT', 'COPILOT', 'COUPDAYBS',
    'COUPDAYS', 'COUPDAYSNC', 'COUPNCD', 'COUPNUM', 'COUPPCD', 'CUBEKPIMEMBER', 'CUBEMEMBER', 'CUBEMEMBERPROPERTY',
    'CUBERANKEDMEMBER', 'CUBESET', 'CUBESETCOUNT', 'CUBEVALUE', 'CUMIPMT', 'CUMPRINC', 'DB', 'DDB', 'DETECTLANGUAGE',
    'DISC', 'DOLLARDE', 'DOLLARFR', 'DROP', 'DURATION', 'ECMA.CEILING', 'EFFECT', 'EUROCONVERT', 'EXPAND', 'FIELDVALUE',
    'FILTERXML', 'FINDB', 'FORECAST.ETS', 'FORECAST.ETS.CONFINT', 'FORECAST.ETS.SEASONALITY', 'FORECAST.ETS.STAT',
    'FVSCHEDULE', 'GETPIVOTDATA', 'GROUPBY', 'HSTACK', 'HYPERLINK', 'IMABS', 'IMAGE', 'IMAGINARY', 'IMARGUMENT',
    'IMCONJUGATE', 'IMCOS', 'IMCOSH', 'IMCOT', 'IMCSC', 'IMCSCH', 'IMDIV', 'IMEXP', 'IMLN', 'IMLOG10', 'IMLOG2',
    'IMPOWER', 'IMPRODUCT', 'IMREAL', 'IMSEC', 'IMSECH', 'IMSIN', 'IMSINH', 'IMSQRT', 'IMSUB', 'IMSUM', 'IMTAN', 'INFO',
    'INTRATE', 'IPMT', 'IRR', 'ISOMITTED', 'ISPMT', 'JIS', 'LAMBDA', 'LEFTB', 'LENB', 'MAKEARRAY', 'MAP', 'MDURATION',
    'MIDB', 'MIRR', 'NOMINAL', 'NPER', 'NPV', 'ODDFPRICE', 'ODDFYIELD', 'ODDLPRICE', 'ODDLYIELD', 'PDURATION',
    'PERCENTOF', 'PHONETIC', 'PIVOTBY', 'PPMT', 'PRICE', 'PRICEDISC', 'PRICEMAT', 'PY', 'RANDARRAY', 'RATE', 'RECEIVED',
    'REDUCE', 'REGEXEXTRACT', 'REGEXREPLACE', 'REGEXTEST', 'REGISTER.ID', 'REPLACEB', 'RIGHTB', 'RRI', 'RTD', 'SCAN',
    'SEARCHB', 'SHEET', 'SHEETS', 'SLN', 'STOCKHISTORY', 'SYD', 'TAKE', 'TBILLEQ', 'TBILLPRICE', 'TBILLYIELD',
    'TEXTAFTER', 'TEXTBEFORE', 'TEXTSPLIT', 'TOCOL', 'TOROW', 'TRANSLATE', 'TRIMRANGE', 'VDB', 'VSTACK', 'WEBSERVICE',
    'WRAPCOLS', 'WRAPROWS', 'XIRR', 'YIELD', 'YIELDDISC', 'YIELDMAT',
];

let undeclared: ReadonlySet<string> | undefined;

/** Whether Excel has a worksheet function of this name that ExSheet does not declare, the name read without regard to case. */
export function isUndeclaredExcelFunction(name: string): boolean {
    undeclared ??= new Set(excelFunctionNames.map(ignoreCaseKey));
    return undeclared.has(ignoreCaseKey(name));
}
