namespace ExSheet.Engine.Formulas;

/// <summary>
/// The names of Excel's worksheet functions that ExSheet does not declare: the catalogue's rows that are not
/// Supported and its list of Excel's functions not in the queue (<c>docs/specs/exsheet-functions/spec.md</c>;
/// <c>FunctionCatalogueTests</c> holds this list to it). A call of one of them is refused, its Formula a
/// Refused Formula, which no Formula catches, in its own cell or in any cell that reads it (2026-10-13,
/// decided with the user): Excel answers it, and an ordinary <c>#NAME?</c> that <c>IFERROR</c> caught would
/// answer otherwise. A name Excel does not have, a typo, stays an ordinary <c>#NAME?</c>.
/// </summary>
internal static class ExcelFunctionNames
{
    /// <summary>Whether Excel has a worksheet function of this name that ExSheet does not declare, the name read without regard to case.</summary>
    public static bool Undeclared(string name) => Names.Contains(name);

    internal static readonly HashSet<string> Names = new(StringComparer.OrdinalIgnoreCase)
    {
    "ACCRINT", "ACCRINTM", "AMORDEGRC", "AMORLINC", "AREAS", "BAHTTEXT", "BESSELI", "BESSELJ", "BESSELK", "BESSELY",
    "BETA.DIST", "BETA.INV", "BETADIST", "BETAINV", "BINOM.DIST", "BINOM.DIST.RANGE", "BINOM.INV", "BINOMDIST",
    "BYCOL", "BYROW", "CALL", "CELL", "CHIDIST", "CHIINV", "CHISQ.DIST", "CHISQ.DIST.RT", "CHISQ.INV", "CHISQ.INV.RT",
    "CHISQ.TEST", "CHITEST", "CHOOSECOLS", "CHOOSEROWS", "COMPLEX", "CONFIDENCE", "CONFIDENCE.NORM", "CONFIDENCE.T",
    "CONVERT", "COPILOT", "COUPDAYBS", "COUPDAYS", "COUPDAYSNC", "COUPNCD", "COUPNUM", "COUPPCD", "CRITBINOM",
    "CUBEKPIMEMBER", "CUBEMEMBER", "CUBEMEMBERPROPERTY", "CUBERANKEDMEMBER", "CUBESET", "CUBESETCOUNT", "CUBEVALUE",
    "CUMIPMT", "CUMPRINC", "DAVERAGE", "DB", "DCOUNT", "DCOUNTA", "DDB", "DETECTLANGUAGE", "DGET", "DISC", "DMAX",
    "DMIN", "DOLLARDE", "DOLLARFR", "DPRODUCT", "DROP", "DSTDEV", "DSTDEVP", "DSUM", "DURATION", "DVAR", "DVARP",
    "ECMA.CEILING", "EFFECT", "ERF", "ERF.PRECISE", "ERFC", "ERFC.PRECISE", "EUROCONVERT", "EXPAND", "EXPON.DIST",
    "EXPONDIST", "F.DIST", "F.DIST.RT", "F.INV", "F.INV.RT", "F.TEST", "FDIST", "FIELDVALUE", "FILTERXML", "FINDB",
    "FINV", "FISHER", "FISHERINV", "FORECAST.ETS", "FORECAST.ETS.CONFINT", "FORECAST.ETS.SEASONALITY",
    "FORECAST.ETS.STAT", "FTEST", "FVSCHEDULE", "GAMMA", "GAMMA.DIST", "GAMMA.INV", "GAMMADIST", "GAMMAINV",
    "GAMMALN", "GAMMALN.PRECISE", "GAUSS", "GETPIVOTDATA", "GROUPBY", "GROWTH", "HSTACK", "HYPERLINK", "HYPGEOM.DIST",
    "HYPGEOMDIST", "IMABS", "IMAGE", "IMAGINARY", "IMARGUMENT", "IMCONJUGATE", "IMCOS", "IMCOSH", "IMCOT", "IMCSC",
    "IMCSCH", "IMDIV", "IMEXP", "IMLN", "IMLOG10", "IMLOG2", "IMPOWER", "IMPRODUCT", "IMREAL", "IMSEC", "IMSECH",
    "IMSIN", "IMSINH", "IMSQRT", "IMSUB", "IMSUM", "IMTAN", "INFO", "INTRATE", "IPMT", "IRR", "ISOMITTED", "ISPMT",
    "JIS", "LAMBDA", "LEFTB", "LENB", "LINEST", "LOGEST", "LOGINV", "LOGNORM.DIST", "LOGNORM.INV", "LOGNORMDIST",
    "MAKEARRAY", "MAP", "MDURATION", "MIDB", "MIRR", "NEGBINOM.DIST", "NEGBINOMDIST", "NOMINAL", "NORM.DIST",
    "NORM.INV", "NORM.S.DIST", "NORM.S.INV", "NORMDIST", "NORMINV", "NORMSDIST", "NORMSINV", "NPER", "NPV",
    "ODDFPRICE", "ODDFYIELD", "ODDLPRICE", "ODDLYIELD", "PDURATION", "PERCENTOF", "PHI", "PHONETIC", "PIVOTBY",
    "POISSON", "POISSON.DIST", "PPMT", "PRICE", "PRICEDISC", "PRICEMAT", "PY", "RANDARRAY", "RATE", "RECEIVED",
    "REDUCE", "REGEXEXTRACT", "REGEXREPLACE", "REGEXTEST", "REGISTER.ID", "REPLACEB", "RIGHTB", "RRI", "RTD", "SCAN",
    "SEARCHB", "SHEET", "SHEETS", "SLN", "STOCKHISTORY", "SYD", "T.DIST", "T.DIST.2T", "T.DIST.RT", "T.INV",
    "T.INV.2T", "T.TEST", "TAKE", "TBILLEQ", "TBILLPRICE", "TBILLYIELD", "TDIST", "TEXTAFTER", "TEXTBEFORE",
    "TEXTSPLIT", "TINV", "TOCOL", "TOROW", "TRANSLATE", "TREND", "TRIMRANGE", "TTEST", "VDB", "VSTACK", "WEBSERVICE",
    "WEIBULL", "WEIBULL.DIST", "WRAPCOLS", "WRAPROWS", "XIRR", "YIELD", "YIELDDISC", "YIELDMAT", "Z.TEST", "ZTEST"
    };
}
