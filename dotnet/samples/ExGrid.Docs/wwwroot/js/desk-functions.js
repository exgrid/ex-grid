// A module of the page's own, whose functions the Sheet's Formulas call (ADR-0843). The site serves it from wwwroot, as
// any other static file. Each is handed the call, and reads its arguments by their place.

/** The fee on a trade, by the desk that made it. */
export function fee(call) {
    const amount = call.number(0);
    switch (call.text(1).toLowerCase()) {
        case 'standard': return amount * 0.0005;
        case 'client': return Math.max(amount * 0.0002, 25);
        case 'house': return 0;
        default: return call.error('#N/A');
    }
}

/** Whether a text is an ISIN with the right check digit. */
export function isIsin(call) {
    const text = call.text(0);
    if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(text)) return false;
    // A letter is its place after 9: A is 10. From the right, every second digit is doubled.
    const digits = [...text].map(c => parseInt(c, 36)).join('');
    const sum = [...digits].reverse().reduce((total, digit, at) => {
        const n = Number(digit) * (at % 2 + 1);
        return total + (n > 9 ? n - 9 : n);
    }, 0);
    return sum % 10 === 0;
}

/** The equal repayments of a loan and what is left after each, a row for each: an array, which spills. */
export function repay(call) {
    const loan = call.number(0);
    const payments = call.number(1);
    if (!Number.isInteger(payments) || payments < 1 || payments > 100) return call.error('#NUM!');
    return Array.from({ length: payments }, (_, at) => [at + 1, loan / payments, loan * (payments - at - 1) / payments]);
}
