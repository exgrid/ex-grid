// The functions of ADR-0840, held to the C# engine: random calls of each over a small Sheet of numbers, texts,
// booleans, blanks and Error Values, each argument drawn from the kind it takes and now and then from another.

import { afterAll, expect, test } from 'vitest';
import { cultures, draw, exactish, literal, type Draw } from './draw';
import { startOracle } from './oracle';
import { differences, type SheetRequest } from './sheet';

const oracle = startOracle();
afterAll(() => { oracle.close(); });

const d = draw();
const rows = 12;

/** What an argument is drawn as. */
const kinds = {
    /** Numbers of column A, others now and then among them. */
    xs: (r: Draw) => `A1:A${String(2 + r.int(rows - 1))}`,
    /** The whole of column A, or of column B: two that pair. */
    x: () => `A1:A${String(rows)}`,
    y: () => `B1:B${String(rows)}`,
    /** Positive whole numbers, ascending: bins. */
    bins: (r: Draw) => `C1:C${String(1 + r.int(rows))}`,
    /** Numbers above 0. */
    positive: (r: Draw) => `D1:D${String(1 + r.int(rows))}`,
    /** Small whole numbers, many of them equal. */
    ties: (r: Draw) => `E1:E${String(1 + r.int(rows))}`,
    number: (r: Draw) => r.chance(0.5) ? literal(r) : r.chance(0.5) ? `A${String(1 + r.int(rows))}` : exactish(r),
    small: (r: Draw) => String(r.int(12) - 2),
    unit: (r: Draw) => r.pick(['0', '1', '0.1', '0.25', '1/3', '0.5', '0.9', '1.5', '-0.1', `${String(r.int(1000))}/1000`]),
    any: (r: Draw) => `${r.pick(['A', 'B', 'C', 'D', 'E'])}${String(1 + r.int(rows))}`,
    anything: (r: Draw) => r.pick(['A3', 'B4', 'E5', '1/0', 'NA()', '"text"', 'TRUE', '-2.5', 'A1:A3*2', 'INDIRECT("A2")', 'Z99']),
    /** A day: most in our time, some at the ends of what a serial holds. */
    day: (r: Draw) => r.chance(0.8) ? String(40000 + r.int(9000)) : r.chance(0.5) ? String(r.int(70)) : String(2958465 - r.int(400)),
    days: (r: Draw) => String(r.int(80) - 40),
    weekend: (r: Draw) => r.pick(['1', '2', '7', '11', '17', '9', '0', '"0000011"', '"1111111"', '"0101010"', '"011"', '']),
    week: (r: Draw) => String(r.int(23)),
    flag: (r: Draw) => r.pick(['TRUE', 'FALSE', '0', '1', '']),
    abs: (r: Draw) => String(r.int(6)),
    at: (r: Draw) => r.pick([String(1 + r.int(40)), String(1 + r.int(16384)), '0', '2.7']),
    sheet: (r: Draw) => r.pick(['"Sheet1"', '"My sheet"', '"It\'s"', '"R1C1"', '"A1"', '"2024"', '""']),
    dated: (r: Draw) => r.pick(['"8/22/2011"', '"22-MAY-2011"', '"2011/02/23"', '"5-JUL"', '"8/22/2011 6:35 PM"', '"22-Aug-2011 6:35 AM"', '"2:24"', '"14:05:09"', '"12"', '""', '"soon"', '"2011/2/30"']),
    count: (r: Draw) => r.pick([String(r.int(12)), String(r.int(200)), '2.9', '-1', '1000', '1E+15']),
    counts: (r: Draw) => `E1:E${String(1 + r.int(4))}`,
    signed: (r: Draw) => r.pick([String(r.int(2000) - 1000), String(r.int(2e9) - 1e9), String(r.int(40)), '281474976710655', '549755813888']),
    digits: (r: Draw) => r.pick(['"1111111111"', '101', '"777"', '"7777777533"', '"FF"', '"fffffffff0"', '12', '"zap"', '"99999999999"']),
    places: (r: Draw) => r.pick(['', '4', '10', '1', '-1', '11']),
    roman: (r: Draw) => r.pick(['"MCMXCIX"', '"ID"', '"-xi"', '" LVII "', '"IIII"', '"ABC"', '""', 'ROMAN(1994,3)']),
    square: (r: Draw) => r.pick(['A1:A1', 'A1:B2', 'B3:C4', 'A2:C4', 'C1:E3', 'A5:D8', 'A1:E5', 'A1:B3']),
    phrase: (r: Draw) => r.pick(['"ＡＢＣ　１２"', '"ｶﾞｷﾞﾊﾟｳﾞｱ"', '"ガパヴー"', '"a b/c?d=é漢😀"', '"tab"&CHAR(9)&"x"', '"say ""hi"""', '"~"', '"plain"', '""']),
    decimals: (r: Draw) => r.pick(['', '0', '2', '-2', '10', '31', '128', '1.9']),
    /** A list under labels, a field of it, and criteria. */
    list: (r: Draw) => `K1:M${String(2 + r.int(rows - 1))}`,
    field: (r: Draw) => r.pick(['"Fruit"', '"height"', '"Yield"', '1', '2', '3', '3.5', '4', '"none"']),
    criteria: (r: Draw) => r.pick(['N1:N2', 'O1:O2', 'N1:O2', 'N1:O3', 'N1:P3', 'O1:P2']),
    /** Observations and what they are fitted to. */
    known: (r: Draw) => r.pick(['A1:A12', 'D1:D12', 'E1:E12', 'D1:D3', 'A1:C1']),
    variables: (r: Draw) => r.pick(['A1:A12', 'C1:C12', 'A1:C12', 'B1:E12', 'D1:D3', 'A2:C2', '']),
    /** What a distribution is asked of: a probability, a point, a shape or scale, degrees of freedom, a count of trials. */
    chance: (r: Draw) => r.pick([String(r.next()), String(r.next()), String(r.next() / 1e6), String(10 ** -r.int(300)), '0', '1', '0.5', '1.5']),
    point: (r: Draw) => r.pick([String(r.next() * 4 - 2), String(r.next() * 60), String(r.int(40)), String(r.int(900)), '0', '-3']),
    shape: (r: Draw) => r.pick([String(r.next() * 5), String(1 + r.int(60)), String(r.next()), String(r.int(2000)), '1', '0']),
    freedom: (r: Draw) => r.pick([String(1 + r.int(9)), String(1 + r.int(400)), String(1 + r.int(50000)), '2.9', '0.5']),
    trials: (r: Draw) => r.pick([String(1 + r.int(12)), String(1 + r.int(900)), '100000']),
    /** What the functions that reshape arrays take: a range, a vector, an array made or one with gaps in it. */
    block: (r: Draw) => r.pick(['A1:C3', 'D2:E4', 'A1:B12', 'M1:P4', 'C1:C5', 'A2:E2', 'N2:P3', 'SEQUENCE(3,4)', 'TAKE(A1:E6,-3,2)', 'TRANSPOSE(M2:P3)', 'B3', '7']),
    vector: (r: Draw) => r.pick(['A1:A7', 'A2:E2', 'M2:M6', 'SEQUENCE(5)', 'B3']),
    turn: (r: Draw) => String(r.int(9) - 4),
    length: (r: Draw) => r.pick(['', String(1 + r.int(5)), String(3 + r.int(4)), '3.7']),
    /** A sentence and what cuts it. */
    sentence: (r: Draw) => r.pick(['"a-b--c, d"', '"Aa,bB;c"', '"第12回,東京"', '"x"', '""', '"one two  three"', '"é-É"', '"a1b22c333"', 'K2', '"2026-12-24"']),
    cut: (r: Draw) => r.pick(['"-"', '","', '" "', '"--"', '"b"', '"B"', '", "', '""', '";"', 'N2:N3', '"回"']),
    instance: (r: Draw) => r.pick(['', '1', '-1', '2', '-2', '3', '0', '99']),
    pattern: (r: Draw) => r.pick(['"[0-9]+"', '"(\\d)(\\d)?"', '"\\w+"', '"[a-z]"', '"(a|b)+"', '"^.*$"', '"\\bb"', '"(?<y>\\d+)-(\\d+)"', '"[^ -]+"', '"x*"', '"("', '"(.)\\1"', '"東."', '".(?=,)"', '"(?<=-)."']),
    swap: (r: Draw) => r.pick(['""', '"x"', '"$1"', '"[$2$1]"', '"${y}"', '"$$"', '"$"']),
    /** Money paid and received, and the terms of a loan or of an asset written down. */
    flows: (r: Draw) => r.pick([`Q1:Q${String(2 + r.int(rows - 1))}`, `R1:R${String(2 + r.int(rows - 1))}`]),
    onDates: (r: Draw) => `S1:S${String(2 + r.int(rows - 1))}`,
    rate: (r: Draw) => r.pick([`${String(r.int(400) - 40)}/1000`, `${String(r.int(120))}/1200`, '0', '0.1', '-1', '1E-9', '-0.99', '3']),
    term: (r: Draw) => r.pick([String(1 + r.int(12)), String(1 + r.int(360)), '0', '7.5', '-3']),
    money: (r: Draw) => r.pick([String(r.int(200000) - 100000), `${String(r.int(9000))}/7`, '0', '10000', '-250.5']),
    due: (r: Draw) => r.pick(['', '0', '1', '0', '1', '2']),
    basis: (r: Draw) => r.pick(['', '0', '1', '2', '3', '4', '5']),
    /** A security's dates, most of them in order, some at a month's end, and its terms. */
    issued: (r: Draw) => r.pick([String(43831 + r.int(300)), 'DATE(2020,2,29)', 'DATE(2019,8,31)', 'DATE(2020,1,15)']),
    settled: (r: Draw) => r.pick([String(44150 + r.int(200)), `DATE(2020,12,${String(1 + r.int(31))})`, 'DATE(2021,2,28)']),
    firstPaid: (r: Draw) => r.pick([String(44360 + r.int(200)), 'DATE(2021,6,30)', 'DATE(2021,8,15)', 'DATE(2021,8,31)']),
    matures: (r: Draw) => r.pick([String(44400 + r.int(9000)), 'DATE(2031,6,30)', 'DATE(2026,8,15)', 'DATE(2029,2,28)', 'DATE(2021,8,31)', 'DATE(2021,6,1)']),
    yearly: (r: Draw) => r.pick(['1', '2', '4', '2', '2.9', '3']),
    interest: (r: Draw) => r.pick([`${String(r.int(120))}/1000`, String(r.next() / 10), '0', '-0.01']),
    paid: (r: Draw) => r.pick([`${String(8000 + r.int(4000))}/100`, '100', '1000', '0']),
    /** What a function that calls is given: a LAMBDA of one, two or three parameters, and now and then what is none. */
    each: (r: Draw) => r.pick(['LAMBDA(v,v*2)', 'LAMBDA(v,SUM(v))', 'LAMBDA(v,ROW(v))', 'LAMBDA(v,IF(v>3,v,"low"))', 'LAMBDA(v,v)', 'LAMBDA(v,TAKE(v,1,1)&"!")', 'LAMBDA(v,LAMBDA(w,w+1)(SUM(v)))', 'LAMBDA(v,A2)', 'LAMBDA(v,ISOMITTED(v))', 'SUM', 'MAX', 'CONCAT', 'ABS', 'LAMBDA(v,w,v)', '7']),
    fold: (r: Draw) => r.pick(['LAMBDA(a,v,a+v)', 'LAMBDA(a,v,a*2+LEN(v))', 'LAMBDA(a,v,a&v)', 'LAMBDA(a,v,MAX(a,v))', 'LAMBDA(a,v,IFERROR(a+v,a))', 'LAMBDA(a,v,VSTACK(a,v))', 'LAMBDA(a,v,v)', 'SUM', 'LAMBDA(a,a)', 'LAMBDA(a,v,ROWS(a)+COLUMNS(v))']),
    start: (r: Draw) => r.pick(['', '0', '1', '""', 'A3', 'A1:B2', '1/0', '"x"']),
    letName: () => 'f',
    size: (r: Draw) => r.pick(['1', '2', '3', '4', '0', '2.5', 'A2', '"2"', '-1']),
    called: (r: Draw) => r.pick(['f(2)', 'f(A1:A3)', 'f(f(1))', 'f()', 'f(1,2)', 'SUM(f(B1:B4))', 'MAP(A1:B2,f)', 'BYROW(A1:C3,f)', 'f']),
    /** Labels of the list, its fruit or its small numbers, with and without what stands over them, and the numbers and texts they group. */
    grouped: (r: Draw) => r.pick(['K2:K12', 'K1:K12', 'E1:E12', 'E2:E12', 'K2:L12', 'E1:F12', 'E2:E12', 'K2:K12', 'C1:C12', 'A2:A12', 'HSTACK(E2:E12,K2:K12)', 'HSTACK(E2:E12,MOD(L2:L12,3))']),
    across: (r: Draw) => r.pick(['MOD(L2:L12,3)', 'MOD(L2:L12,3)', 'E2:E12', 'E1:E12', 'K2:K12', 'E1:F12']),
    totalled: (r: Draw) => r.pick(['L2:L12', 'L2:L12', 'L1:L12', 'D2:D12', 'L2:M12', 'M2:M12', 'K2:K12', 'A1:A12']),
    totals: (r: Draw) => r.pick(['SUM', 'COUNT', 'AVERAGE', 'PERCENTOF', 'MAX', 'COUNTA', 'ARRAYTOTEXT', 'STDEV.S', 'MODE.SNGL', 'LAMBDA(v,SUM(v)/2)', 'LAMBDA(v,w,ROWS(v)/ROWS(w))', 'HSTACK(SUM,COUNT)', 'HSTACK(PERCENTOF,MEDIAN,MAX)', 'LAMBDA(v,v)', 'ABS']),
    headed: (r: Draw) => r.pick(['', '', '0', '1', '3', '2']),
    depth: (r: Draw) => r.pick(['', '0', '1', '-1', '2', '-2', '3']),
    ranked: (r: Draw) => r.pick(['', '', '1', '-1', '2', '-2', '3', '-3', 'HSTACK(-1,2)', 'HSTACK(-2,-1)', '0']),
    kept: (r: Draw) => r.pick(['', '', '', 'L2:L12>5', 'L1:L12>3', 'E2:E12', 'L2:L12>30']),
    table: (r: Draw) => r.pick(['A1:C12', 'A1:E3', 'C1:D12', 'E1:E12']),
} as const;
type Kind = keyof typeof kinds;

const calls: readonly (readonly [string, ...Kind[]])[] = [
    ...['AVERAGEA', 'MAXA', 'MINA', 'STDEVA', 'STDEVPA', 'VARA', 'VARPA', 'STDEV', 'STDEVP', 'VAR', 'VARP', 'SUMSQ', 'AVEDEV', 'DEVSQ',
        'SKEW', 'SKEW.P', 'KURT'].flatMap(name => [[name, 'xs'], [name, 'positive', 'number'], [name, 'ties']] as const),
    ['MODE', 'ties'], ['MODE.SNGL', 'xs'], ['MODE.MULT', 'ties'], ['GEOMEAN', 'positive'], ['HARMEAN', 'positive'], ['GEOMEAN', 'xs'],
    ['RANK', 'small', 'ties', 'small'], ['RANK.AVG', 'small', 'ties', 'small'], ['TRIMMEAN', 'positive', 'unit'],
    ...['PERCENTILE', 'PERCENTILE.EXC', 'PERCENTRANK', 'PERCENTRANK.EXC'].flatMap(name => [[name, 'positive', 'unit'], [name, 'ties', 'small']] as const),
    ['PERCENTRANK.INC', 'positive', 'number', 'small'], ['QUARTILE', 'positive', 'small'], ['QUARTILE.EXC', 'positive', 'small'],
    ...['SUMX2MY2', 'SUMX2PY2', 'SUMXMY2', 'CORREL', 'PEARSON', 'RSQ', 'COVAR', 'COVARIANCE.S', 'SLOPE', 'INTERCEPT', 'STEYX']
        .map(name => [name, 'x', 'y'] as const),
    ...['N', 'T', 'TYPE', 'ISERR', 'ISLOGICAL', 'ISNONTEXT', 'ISREF', 'ISFORMULA', 'FORMULATEXT', 'ISEVEN', 'ISODD'].flatMap(name => [[name, 'any'], [name, 'anything']] as const),
    ['LOOKUP', 'number', 'x'], ['LOOKUP', 'number', 'x', 'y'], ['LOOKUP', 'small', 'table'], ['LOOKUP', 'small', 'ties', 'ties'],
    ['ADDRESS', 'at', 'at'], ['ADDRESS', 'at', 'at', 'abs', 'flag'], ['ADDRESS', 'at', 'at', 'abs', 'flag', 'sheet'],
    ['WEEKNUM', 'day'], ['WEEKNUM', 'day', 'week'], ['ISOWEEKNUM', 'day'], ['DAYS360', 'day', 'day'], ['DAYS360', 'day', 'day', 'flag'],
    ['NETWORKDAYS.INTL', 'day', 'day', 'weekend'], ['NETWORKDAYS.INTL', 'day', 'day', 'weekend', 'day'], ['WORKDAY.INTL', 'day', 'days', 'weekend'],
    ['WORKDAY.INTL', 'day', 'days', 'weekend', 'day'], ['DATEVALUE', 'dated'], ['TIMEVALUE', 'dated'],
    ...['CEILING', 'FLOOR', 'CEILING.PRECISE', 'FLOOR.PRECISE', 'ISO.CEILING', 'QUOTIENT', 'DELTA', 'GESTEP'].flatMap(name => [[name, 'number', 'small'], [name, 'number', 'number']] as const),
    ...['EVEN', 'ODD', 'SQRTPI'].map(name => [name, 'number'] as const), ['GCD', 'counts'], ['LCM', 'counts'], ['GCD', 'count', 'count'], ['LCM', 'count', 'count'],
    ['FACT', 'count'], ['FACTDOUBLE', 'count'], ...['COMBIN', 'COMBINA', 'PERMUT', 'PERMUTATIONA'].flatMap(name => [[name, 'count', 'count'], [name, 'count', 'small']] as const),
    ['MULTINOMIAL', 'counts'], ['SERIESSUM', 'number', 'small', 'small', 'counts'], ['ROMAN', 'count', 'abs'], ['ARABIC', 'roman'],
    ['BASE', 'count', 'week', 'places'], ['DECIMAL', 'digits', 'week'],
    ...['BIN2DEC', 'OCT2DEC', 'HEX2DEC'].map(name => [name, 'digits'] as const),
    ...['BIN2HEX', 'BIN2OCT', 'OCT2BIN', 'OCT2HEX', 'HEX2BIN', 'HEX2OCT'].map(name => [name, 'digits', 'places'] as const),
    ...['DEC2BIN', 'DEC2HEX', 'DEC2OCT'].map(name => [name, 'signed', 'places'] as const),
    ...['BITAND', 'BITOR', 'BITXOR', 'BITLSHIFT', 'BITRSHIFT'].flatMap(name => [[name, 'signed', 'signed'], [name, 'signed', 'small']] as const),
    ['MDETERM', 'square'], ['MINVERSE', 'square'], ['MMULT', 'square', 'square'], ['MUNIT', 'small'],
    ['CHAR', 'count'], ['UNICHAR', 'signed'], ...['CODE', 'UNICODE', 'CLEAN', 'ENCODEURL', 'ASC', 'DBCS'].map(name => [name, 'phrase'] as const),
    ['FIXED', 'number', 'decimals'], ['FIXED', 'number', 'decimals', 'flag'], ['DOLLAR', 'number', 'decimals'],
    ['VALUETOTEXT', 'anything', 'flag'], ['ARRAYTOTEXT', 'table', 'flag'], ['ARRAYTOTEXT', 'xs'],
    ...['DSUM', 'DAVERAGE', 'DCOUNT', 'DCOUNTA', 'DGET', 'DMAX', 'DMIN', 'DPRODUCT', 'DSTDEV', 'DVARP'].map(name => [name, 'list', 'field', 'criteria'] as const),
    ...['LINEST', 'LOGEST'].flatMap(name => [[name, 'known', 'variables'], [name, 'known', 'variables', 'flag', 'flag']] as const),
    ...['TREND', 'GROWTH'].flatMap(name => [[name, 'known', 'variables'], [name, 'known', 'variables', 'variables', 'flag']] as const),
    ...['NORM.DIST', 'GAMMA.DIST', 'WEIBULL.DIST', 'LOGNORM.DIST'].map(name => [name, 'point', 'shape', 'shape', 'flag'] as const),
    ...['NORM.INV', 'LOGNORM.INV', 'GAMMA.INV', 'BETA.INV'].map(name => [name, 'chance', 'shape', 'shape'] as const),
    ...['PHI', 'GAUSS', 'ERF', 'ERFC', 'GAMMA', 'GAMMALN', 'NORMSDIST'].map(name => [name, 'point'] as const),
    ...['NORM.S.INV'].map(name => [name, 'chance'] as const),
    ...['FISHER', 'FISHERINV'].map(name => [name, 'chance'] as const),
    ...['EXPON.DIST', 'POISSON.DIST'].map(name => [name, 'point', 'shape', 'flag'] as const),
    ...['CHISQ.DIST', 'T.DIST'].map(name => [name, 'point', 'freedom', 'flag'] as const),
    ...['CHISQ.DIST.RT', 'T.DIST.RT', 'T.DIST.2T'].map(name => [name, 'point', 'freedom'] as const),
    ...['CHISQ.INV', 'CHISQ.INV.RT', 'T.INV', 'T.INV.2T'].map(name => [name, 'chance', 'freedom'] as const),
    ...['BETA.DIST'].map(name => [name, 'chance', 'shape', 'shape', 'flag'] as const),
    ...['F.DIST'].map(name => [name, 'point', 'freedom', 'freedom', 'flag'] as const),
    ...['F.DIST.RT'].map(name => [name, 'point', 'freedom', 'freedom'] as const),
    ...['F.INV', 'F.INV.RT'].map(name => [name, 'chance', 'freedom', 'freedom'] as const),
    ...['BINOM.DIST', 'NEGBINOM.DIST'].map(name => [name, 'trials', 'trials', 'chance', 'flag'] as const),
    ...['BINOM.DIST.RANGE'].map(name => [name, 'trials', 'chance', 'trials', 'trials'] as const),
    ...['BINOM.INV'].map(name => [name, 'trials', 'chance', 'chance'] as const),
    ...['HYPGEOM.DIST'].map(name => [name, 'freedom', 'trials', 'trials', 'trials', 'flag'] as const),
    ...['CONFIDENCE.NORM', 'CONFIDENCE.T'].map(name => [name, 'chance', 'shape', 'freedom'] as const),
    ...['Z.TEST'].map(name => [name, 'xs', 'number'] as const),
    ...['F.TEST'].map(name => [name, 'xs', 'ties'] as const),
    ...['CHISQ.TEST'].map(name => [name, 'positive', 'ties'] as const),
    ...['T.TEST'].map(name => [name, 'xs', 'ties', 'small', 'small'] as const),
    ...['VSTACK', 'HSTACK'].flatMap(name => [[name, 'block', 'block'], [name, 'block', 'vector', 'number']] as const),
    ...['TAKE', 'DROP'].flatMap(name => [[name, 'block', 'turn'], [name, 'block', 'turn', 'turn']] as const),
    ...['CHOOSECOLS', 'CHOOSEROWS'].flatMap(name => [[name, 'block', 'turn', 'turn'], [name, 'block', 'bins']] as const),
    ['EXPAND', 'block', 'length', 'length'], ['EXPAND', 'block', 'length', 'length', 'anything'],
    ...['TOCOL', 'TOROW'].flatMap(name => [[name, 'block'], [name, 'block', 'small'], [name, 'block', 'small', 'flag']] as const),
    ...['WRAPROWS', 'WRAPCOLS'].flatMap(name => [[name, 'vector', 'turn'], [name, 'vector', 'length', 'anything']] as const),
    ['TRIMRANGE', 'block'], ['TRIMRANGE', 'block', 'small', 'small'], ['PERCENTOF', 'xs', 'x'], ['PERCENTOF', 'block', 'block'],
    ['RANDARRAY', 'length', 'length'], ['RANDARRAY', 'length', 'length', 'small', 'number', 'flag'],
    ['TEXTSPLIT', 'sentence', 'cut'], ['TEXTSPLIT', 'sentence', 'cut', 'cut'], ['TEXTSPLIT', 'sentence', 'cut', 'cut', 'flag', 'flag', 'anything'],
    ...['TEXTBEFORE', 'TEXTAFTER'].flatMap(name => [[name, 'sentence', 'cut'], [name, 'sentence', 'cut', 'instance', 'flag', 'flag'], [name, 'sentence', 'cut', 'instance', 'flag', 'flag', 'anything']] as const),
    ['REGEXTEST', 'sentence', 'pattern', 'flag'], ['REGEXEXTRACT', 'sentence', 'pattern', 'small', 'flag'], ['REGEXEXTRACT', 'sentence', 'pattern'],
    ['REGEXREPLACE', 'sentence', 'pattern', 'swap'], ['REGEXREPLACE', 'sentence', 'pattern', 'swap', 'instance', 'flag'],
    ['IRR', 'flows'], ['IRR', 'flows', 'rate'], ['XIRR', 'flows', 'onDates'], ['XIRR', 'flows', 'onDates', 'rate'], ['NPV', 'rate', 'flows'], ['NPV', 'rate', 'money', 'money', 'xs'],
    ['MIRR', 'flows', 'rate', 'rate'], ['RATE', 'term', 'money', 'money'], ['RATE', 'term', 'money', 'money', 'money', 'due', 'rate'], ['NPER', 'rate', 'money', 'money', 'money', 'due'],
    ...['IPMT', 'PPMT'].map(name => [name, 'rate', 'term', 'term', 'money', 'money', 'due'] as const), ...['CUMIPMT', 'CUMPRINC'].map(name => [name, 'rate', 'term', 'money', 'term', 'term', 'due'] as const),
    ['ISPMT', 'rate', 'term', 'term', 'money'], ['FVSCHEDULE', 'money', 'xs'], ['PDURATION', 'rate', 'money', 'money'], ['RRI', 'term', 'money', 'money'],
    ...['EFFECT', 'NOMINAL', 'DOLLARDE', 'DOLLARFR'].map(name => [name, 'number', 'term'] as const), ['SLN', 'money', 'money', 'term'], ['SYD', 'money', 'money', 'term', 'term'],
    ['DB', 'money', 'money', 'term', 'term', 'count'], ['DDB', 'money', 'money', 'term', 'term', 'abs'], ['VDB', 'money', 'money', 'term', 'term', 'term', 'abs', 'flag'],
    ...['AMORLINC', 'AMORDEGRC'].map(name => [name, 'money', 'day', 'day', 'money', 'abs', 'rate', 'basis'] as const),
    ...['COUPDAYBS', 'COUPDAYS', 'COUPDAYSNC', 'COUPNCD', 'COUPNUM', 'COUPPCD'].map(name => [name, 'settled', 'matures', 'yearly', 'basis'] as const),
    ['PRICE', 'settled', 'matures', 'interest', 'interest', 'paid', 'yearly', 'basis'], ['YIELD', 'settled', 'matures', 'interest', 'paid', 'paid', 'yearly', 'basis'],
    ...['DURATION', 'MDURATION'].map(name => [name, 'settled', 'matures', 'interest', 'interest', 'yearly', 'basis'] as const),
    ['ODDFPRICE', 'settled', 'matures', 'issued', 'firstPaid', 'interest', 'interest', 'paid', 'yearly', 'basis'], ['ODDFYIELD', 'settled', 'matures', 'issued', 'firstPaid', 'interest', 'paid', 'paid', 'yearly', 'basis'],
    ['ODDLPRICE', 'settled', 'matures', 'issued', 'interest', 'interest', 'paid', 'yearly', 'basis'], ['ODDLYIELD', 'settled', 'matures', 'issued', 'interest', 'paid', 'paid', 'yearly', 'basis'],
    ['ACCRINT', 'issued', 'firstPaid', 'settled', 'interest', 'paid', 'yearly', 'basis', 'flag'], ['ACCRINTM', 'issued', 'settled', 'interest', 'paid', 'basis'],
    ...['DISC', 'INTRATE', 'YIELDDISC'].map(name => [name, 'settled', 'matures', 'paid', 'paid', 'basis'] as const), ['PRICEDISC', 'settled', 'matures', 'interest', 'paid', 'basis'], ['RECEIVED', 'settled', 'matures', 'paid', 'interest', 'basis'],
    ['PRICEMAT', 'settled', 'matures', 'issued', 'interest', 'interest', 'basis'], ['YIELDMAT', 'settled', 'matures', 'issued', 'interest', 'paid', 'basis'],
    ...['TBILLEQ', 'TBILLPRICE'].map(name => [name, 'settled', 'firstPaid', 'interest'] as const), ['TBILLYIELD', 'settled', 'firstPaid', 'paid'],
    ['MAP', 'block', 'each'], ['MAP', 'block', 'block', 'fold'], ['MAP', 'xs', 'fold'], ['BYROW', 'block', 'each'], ['BYCOL', 'block', 'each'],
    ['REDUCE', 'start', 'block', 'fold'], ['SCAN', 'start', 'block', 'fold'], ['MAKEARRAY', 'size', 'size', 'fold'], ['LET', 'letName', 'each', 'called'],
    ...[1, 2, 3, 4, 5].flatMap(() => [
        ['GROUPBY', 'grouped', 'totalled', 'totals'], ['GROUPBY', 'grouped', 'totalled', 'totals', 'headed', 'depth', 'ranked', 'kept', 'flag'],
        ['PIVOTBY', 'grouped', 'across', 'totalled', 'totals'], ['PIVOTBY', 'grouped', 'across', 'totalled', 'totals', 'headed', 'depth', 'ranked', 'depth', 'ranked', 'kept', 'basis'],
    ] as const),
    ['FORECAST', 'number', 'x', 'y'], ['FREQUENCY', 'positive', 'bins'], ['STANDARDIZE', 'number', 'number', 'number'], ['PROB', 'ties', 'ties', 'small', 'small'],
];

function argument(r: Draw, kind: Kind): string {
    return r.chance(0.04) ? r.pick(['"x"', '"3"', 'TRUE', '', '1/0', 'Z9', 'A1:B3']) : kinds[kind](r);
}

function request(r: Draw): SheetRequest {
    const entries: [string, string][] = [];
    const stray = r.chance(0.4) ? 0.15 : 0;
    const cell = (address: string, text: () => string): void => {
        if (r.chance(stray)) {
            const other = r.pick(['', 'word', 'TRUE', 'FALSE', "'5", r.chance(0.1) ? '#N/A' : '']);
            if (other !== '') entries.push([address, other]);
        } else entries.push([address, `=${text()}`]);
    };
    for (let row = 1; row <= rows; row++) {
        const at = String(row);
        cell(`A${at}`, () => r.chance(0.3) ? exactish(r) : literal(r));
        cell(`B${at}`, () => r.chance(0.3) ? exactish(r) : literal(r));
        entries.push([`C${at}`, String(row * 3)]);
        cell(`D${at}`, () => `${String(1 + r.int(4000))}/${r.pick(['1', '7', '100', '64'])}`);
        cell(`E${at}`, () => String(r.int(6)));
    }
    for (let row = 1; row <= rows; row++) {
        const at = String(row);
        entries.push([`Q${at}`, String(row === 1 ? -1000 - r.int(9000) : r.int(4000) - (r.chance(0.1) ? 3000 : 0))]);
        cell(`R${at}`, () => `${String(r.int(9000) - 4500)}/${r.pick(['1', '7', '100'])}`);
        entries.push([`S${at}`, String(43831 + (row * 91) + r.int(120))]);
    }
    for (const [column, label] of [['K', 'Fruit'], ['L', 'Height'], ['M', 'Yield'], ['N', 'fruit'], ['O', 'Height'], ['P', 'Yield']] as const) entries.push([`${column}1`, label]);
    for (let row = 2; row <= rows; row++) {
        entries.push([`K${String(row)}`, r.pick(['Apple', 'Apple pie', 'Pear', 'pear', '12'])], [`L${String(row)}`, String(r.int(20))]);
        if (r.chance(0.9)) entries.push([`M${String(row)}`, r.chance(0.05) ? '=1/0' : String(r.int(100) / 8)]);
    }
    for (const row of ['2', '3']) {
        if (r.chance(0.8)) entries.push([`N${row}`, r.pick(['Apple', '="=Apple"', 'p', '*e', '<>Pear', '="="', '12', '<>'])]);
        if (r.chance(0.8)) entries.push([`O${row}`, r.pick(['>10', '<=12', String(r.int(20)), '<>5', '>=x'])]);
        if (r.chance(0.3)) entries.push([`P${row}`, r.pick(['>5', '<>', '="="'])]);
    }
    const read: string[] = [];
    for (let i = 0; i < 40; i++) {
        const [name, ...takes] = r.pick(calls);
        const address = `H${String(1 + (i * 15))}`;
        const call = `${name}(${takes.map(kind => argument(r, kind)).join(',')})`;
        // Now and then what a whole array holds, or where the Reference answered stands.
        entries.push([address, `=${r.chance(0.1) ? r.pick([`SUM(${call})`, `COUNTA(${call})`, `ROWS(${call})*100+COLUMNS(${call})`, `ROW(${call})`]) : call}`]);
        for (const column of ['H', 'I', 'J']) for (const down of [1, 2, 3]) read.push(`${column}${String(down + (i * 15))}`);
    }
    return { culture: r.pick(cultures), entries, read };
}

test(`the functions of ADR-0840 against the C# engine, seed ${String(d.seed)}`, async () => {
    expect.hasAssertions();
    const requests = Array.from({ length: 600 }, () => request(d));
    const found = differences(requests, await oracle.askAll(requests));
    expect({ differences: found.length, first: found.slice(0, 20) }).toEqual({ differences: 0, first: [] });
});
