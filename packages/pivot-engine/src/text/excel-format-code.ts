// A .NET number format written as the Excel format code that shows a number the same way (ADR-0640 section 5), as
// ExPivot.Engine's PivotExcelFormat writes it, for a file's cells and for a Pivot Chart's figures (ADR-0752). A Value
// Field's number format is a .NET format string (ADR-0060), and a cell's format in a file is an Excel format code: the
// two overlap and are not one language. Where Excel has no code that shows what the .NET format shows, there is no answer.
//
// A format code names the group and decimal separators by position, and Excel writes them, the minus sign and the
// percent sign as its own locale does: the culture decides only the shape (where the sign and the symbol stand, how
// many decimals, whether digits are grouped) and the currency symbol, which is written as text.

import type { HeldNumberConventions } from '@ex-grid/data';
import { defined } from '../must';

/** The decimals Excel's format codes take. */
const maxDecimals = 30;

// .NET's standard patterns, as NumberFormatInfo numbers them: `#` the number, `-` the negative sign, `$` the currency
// symbol and `%` the percent sign.
const negativeNumberPatterns = ['(#)', '-#', '- #', '#-', '# -'];
const positiveCurrencyPatterns = ['$#', '#$', '$ #', '# $'];
const negativeCurrencyPatterns = [
    '($#)', '-$#', '$-#', '$#-', '(#$)', '-#$', '#-$', '#$-', '-# $', '-$ #', '# $-', '$ #-', '$ -#', '#- $',
    '($ #)', '(# $)', '$- #',
];
const positivePercentPatterns = ['# %', '#%', '%#', '% #'];
const negativePercentPatterns = ['-# %', '-#%', '-%#', '%-#', '%#-', '#-%', '#%-', '-% #', '# %-', '% #-', '% -#', '#- %'];

/** Text as a format code holds it literally: in quotes, a quote itself escaped. */
function literal(text: string): string {
    return text.split('"').map(piece => (piece === '' ? '' : `"${piece}"`)).join('\\"');
}

function decimals(count: number): string {
    return count > 0 ? `.${'0'.repeat(count)}` : '';
}

// The digits of a standard format: grouped by threes where the culture groups at all. Excel groups by threes only,
// under its own locale.
function digits(groupSizes: readonly number[], precision: number): string {
    const [first] = groupSizes;
    return (first !== undefined && first > 0 ? '#,##0' : '0') + decimals(precision);
}

function laidOut(pattern: string, number: string, numbers: HeldNumberConventions): string {
    let code = '';
    for (const ch of pattern) {
        switch (ch) {
            case '#': code += number; break;
            case '$': code += literal(numbers.currencySymbol); break;
            default: code += ch; break; // the sign, the percent sign, a space and parentheses stand as they are
        }
    }
    return code;
}

// A positive and a negative layout as one code: Excel writes the leading minus sign itself where the negative
// section would only add one.
function sections(positive: string, negative: string): string {
    return negative === `-${positive}` ? positive : `${positive};${negative}`;
}

function standard(letter: string, precision: number, numbers: HeldNumberConventions): string | undefined {
    if (precision > maxDecimals) return undefined;
    switch (letter) {
        case 'F':
        case 'f':
            return `0${decimals(precision < 0 ? numbers.digits : precision)}`;
        case 'N':
        case 'n': {
            const number = digits(numbers.groupSizes, precision < 0 ? numbers.digits : precision);
            return sections(number, laidOut(defined(negativeNumberPatterns[numbers.negativePattern], "the culture's negative pattern"), number, numbers));
        }
        case 'P':
        case 'p': {
            const number = digits(numbers.percentGroupSizes, precision < 0 ? numbers.percentDigits : precision);
            return sections(
                laidOut(defined(positivePercentPatterns[numbers.percentPositivePattern], "the culture's percent pattern"), number, numbers),
                laidOut(defined(negativePercentPatterns[numbers.percentNegativePattern], "the culture's negative percent pattern"), number, numbers));
        }
        case 'C':
        case 'c': {
            const number = digits(numbers.currencyGroupSizes, precision < 0 ? numbers.currencyDigits : precision);
            return sections(
                laidOut(defined(positiveCurrencyPatterns[numbers.currencyPositivePattern], "the culture's currency pattern"), number, numbers),
                laidOut(defined(negativeCurrencyPatterns[numbers.currencyNegativePattern], "the culture's negative currency pattern"), number, numbers));
        }
        case 'E':
            // .NET writes at least three digits of exponent, and always its sign.
            return `0${decimals(precision < 0 ? 6 : precision)}E+000`;
        default:
            // `e` writes a small e, which no Excel code does; G, R, D, X and B have no code of their own.
            return undefined;
    }
}

// A custom format, section by section. Digit placeholders, the decimal point, the group separator and the percent sign
// mean in Excel what they mean in .NET; every other character is text, written in quotes so that Excel does not read a
// letter of it as a date or a fraction. What only one of the two languages has gives no answer.
function custom(format: string): string | undefined {
    let code = '';
    let text = '';
    let sectionCount = 1;
    let integerDigits = 0;
    let anyDigit = false;
    let decimalSeen = false;
    let exponentSeen = false;
    let sectionHolds = false;
    const flush = (): void => {
        code += literal(text);
        text = '';
    };
    for (let i = 0; i < format.length; i++) {
        const ch = format.charAt(i);
        switch (ch) {
            case '0':
            case '#':
                if (exponentSeen) return undefined;
                flush();
                code += ch;
                if (!decimalSeen) integerDigits++;
                anyDigit = true;
                sectionHolds = true;
                break;
            case '.':
                if (decimalSeen || exponentSeen) return undefined;
                flush();
                code += ch;
                decimalSeen = true;
                sectionHolds = true;
                break;
            case ',':
                // Between or after the integer's digits it groups or scales in both languages; anywhere else .NET
                // ignores it and Excel does not.
                if (integerDigits === 0 || decimalSeen || exponentSeen) return undefined;
                flush();
                code += ch;
                break;
            case '%':
                flush();
                code += ch;
                sectionHolds = true;
                break;
            case '‰':
                return undefined; // per mille, which Excel has no code for
            case ';':
                if (!sectionHolds || sectionCount === 3) return undefined;
                flush();
                code += ch;
                sectionCount++;
                integerDigits = 0;
                anyDigit = false;
                decimalSeen = false;
                exponentSeen = false;
                sectionHolds = false;
                break;
            case '\'':
            case '"': {
                const end = format.indexOf(ch, i + 1);
                if (end < 0) return undefined;
                text += format.slice(i + 1, end);
                if (end > i + 1) sectionHolds = true;
                i = end;
                break;
            }
            case '\\':
                if (i + 1 === format.length) return undefined;
                text += format.charAt(++i);
                sectionHolds = true;
                break;
            case 'E':
            case 'e': {
                // .NET reads an exponent where zeros follow, with or without a sign; any other E is text.
                const sign = format.charAt(i + 1);
                const signed = sign === '+' || sign === '-';
                let end = signed ? i + 2 : i + 1;
                while (format.charAt(end) === '0') end++;
                const zeros = end - (signed ? i + 2 : i + 1);
                if (zeros === 0) {
                    text += ch;
                    sectionHolds = true;
                    break;
                }
                if (ch === 'e' || exponentSeen || !anyDigit) return undefined;
                flush();
                // Without a sign .NET writes one for a negative exponent only, which is Excel's `E-`.
                code += `E${sign === '+' ? '+' : '-'}${'0'.repeat(zeros)}`;
                exponentSeen = true;
                i = end - 1;
                break;
            }
            default:
                text += ch;
                sectionHolds = true;
                break;
        }
    }
    if (!sectionHolds) return undefined;
    flush();
    return code;
}

function isAsciiLetter(code: number): boolean {
    return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

/**
 * The Excel format code that shows a number as the .NET format string `format` shows it under a culture's number
 * conventions, or `undefined` where Excel has no such code (ADR-0640 section 5).
 *
 * Carried: the standard formats `N`, `F`, `P`, `C` and `E` with their precision, and a custom format made of digit
 * placeholders, the decimal point, the group separator, `%`, an exponent written with a capital `E`, text in quotes or
 * escaped, and up to three sections. Not carried: `G`, `R`, `D`, `X`, `B` and `e`, a per mille sign, a small `e`
 * exponent, a group separator outside the integer's digits, a second decimal point, an empty section and a fourth one.
 */
export function excelFormatCode(format: string, numbers: HeldNumberConventions): string | undefined {
    if (format.length === 0 || format.includes('\0')) return undefined;
    // A letter alone, or with digits after it, is a standard format, as .NET reads it.
    if (isAsciiLetter(format.charCodeAt(0)) && /^.[0-9]*$/s.test(format)) {
        return format.length > 10 ? undefined : standard(format.charAt(0), format.length === 1 ? -1 : Number(format.slice(1)), numbers);
    }
    return custom(format);
}
