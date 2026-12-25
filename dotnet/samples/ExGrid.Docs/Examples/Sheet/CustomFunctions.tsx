import { useMemo, type ReactElement } from 'react';
import { ExSheet } from '@ex-grid/sheet-react';
import type { CustomFunction } from '@ex-grid/sheet-engine';
import { deskSums } from './DeskSums';

// Declared once, outside the render: a new object is a new function, whose Formulas are calculated again.
const desk: readonly CustomFunction[] = [
    {
        name: 'DESK.FEE',
        description: 'Returns the fee on a trade, by the desk that made it.',
        arguments: [
            { name: 'amount', takes: 'number' },
            {
                name: 'desk', takes: 'text', values: [
                    { value: '"standard"', text: '"standard" - 5 basis points' },
                    { value: '"client"', text: '"client" - 2 basis points, 25 at least' },
                    { value: '"house"', text: '"house" - no fee' },
                ],
            },
        ],
        calculate: call => {
            const amount = call.number(0);
            switch (call.text(1).toLowerCase()) {
                case 'standard': return amount * 0.0005;
                case 'client': return Math.max(amount * 0.0002, 25);
                case 'house': return 0;
                default: return call.error('#N/A');
            }
        },
    },
    {
        name: 'DESK.ISIN',
        description: 'Returns whether a text is an ISIN with the right check digit.',
        arguments: [{ name: 'text', takes: 'text' }],
        calculate: call => {
            const text = call.text(0);
            if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(text)) return false;
            // A letter is its place after 9: A is 10. From the right, every second digit is doubled.
            const digits = [...text].map(c => parseInt(c, 36)).join('');
            const sum = [...digits].reverse().reduce((total, digit, at) => {
                const n = Number(digit) * (at % 2 + 1);
                return total + (n > 9 ? n - 9 : n);
            }, 0);
            return sum % 10 === 0;
        },
    },
    {
        name: 'DESK.REPAY',
        description: 'Returns the equal repayments of a loan and what is left after each.',
        arguments: [{ name: 'loan', takes: 'number' }, { name: 'payments', takes: 'number' }],
        calculate: call => {
            const loan = call.number(0);
            const payments = call.number(1);
            if (!Number.isInteger(payments) || payments < 1 || payments > 100) return call.error('#NUM!');
            return Array.from({ length: payments }, (_, at) => [at + 1, loan / payments, loan * (payments - at - 1) / payments]);
        },
    },
];

export default function CustomFunctions(): ReactElement {
    const document = useMemo(deskSums, []);
    return <ExSheet document={document} functions={desk} viewportHeight={440} viewportWidth="stretch" />;
}
