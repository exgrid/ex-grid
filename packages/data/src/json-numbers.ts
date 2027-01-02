// The values a JSON number, or the digits in a JSON string, write, as System.Text.Json and .NET's parsers read them: a
// Board Input's (ADR-0341) and a JSON file's (ADR-1007), which convert alike.

import { canonicalDecimal } from '../../shared/src/canonical-decimal';
import { decimalLimit, maxDecimalScale, type SnapshotDecimal } from './decimal';
import { int64Max, int64Min, unreachable } from './must';
import type { SnapshotKind } from './snapshot';

/** The decimal a JSON number's spelling writes exactly, exponent read, as `JsonElement.TryGetDecimal` reads it;
 * `undefined` where no decimal holds it exactly. */
export function decimalOfNumber(raw: string): SnapshotDecimal | undefined {
    const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/u.exec(raw);
    if (match === null) return undefined;
    const [, sign = '', whole = '', fraction = '', exponent = '0'] = match;
    let digits = (whole + fraction).replace(/^0+(?=\d)/u, '');
    let places = fraction.length - Number(exponent);
    // A decimal has at most 29 digits, so an exponent past them is refused before its zeros are written out.
    if (/^0+$/u.test(digits)) return canonicalDecimal(0n, 0);
    if (places < -29) return undefined;
    while (places > 0 && digits.endsWith('0')) {
        digits = digits.slice(0, -1);
        places--;
    }
    if (places < 0) {
        digits += '0'.repeat(-places);
        places = 0;
    }
    if (places > maxDecimalScale) return undefined;
    const magnitude = BigInt(digits);
    if (magnitude >= decimalLimit) return undefined;
    return canonicalDecimal(sign === '-' ? -magnitude : magnitude, places);
}

/** The decimal digits as text write, a sign and a point allowed, as `decimal.TryParse` under
 * `AllowLeadingSign | AllowDecimalPoint` reads them; `undefined` where no decimal holds them exactly. */
export function decimalOfDigits(text: string): SnapshotDecimal | undefined {
    const match = /^([+-]?)(\d*)(?:\.(\d*))?$/u.exec(text);
    if (match === null) return undefined;
    const [, sign = '', whole = '', fraction = ''] = match;
    if (whole === '' && fraction === '') return undefined;
    const places = fraction.replace(/0+$/u, '');
    if (places.length > maxDecimalScale) return undefined;
    const magnitude = BigInt(`${whole === '' ? '0' : whole}${places}`);
    if (magnitude >= decimalLimit) return undefined;
    return canonicalDecimal(sign === '-' ? -magnitude : magnitude, places.length);
}

/** The 64-bit integer `text` writes, a sign and digits alone, as `long.TryParse` reads it; `undefined` where it is none.
 * A JSON number with a fraction or an exponent is none either, as `JsonElement.TryGetInt64` answers. */
export function integerOfText(text: string): bigint | undefined {
    if (!/^[+-]?\d+$/u.test(text)) return undefined;
    const whole = BigInt(text);
    return whole >= int64Min && whole <= int64Max ? whole : undefined;
}

/** A value's text as a refusal shows it, a long one cut short. */
export function shortened(raw: string): string {
    return raw.length <= 40 ? raw : `${raw.slice(0, 37)}...`;
}

/** A kind's name with its article, as a refusal says what a value is not. */
export function article(kind: SnapshotKind): string {
    switch (kind) {
        case 'integer': return 'an integer';
        case 'text': return 'text';
        case 'decimal': case 'double': case 'date': case 'boolean': return `a ${kind}`;
        default: return unreachable(kind);
    }
}
