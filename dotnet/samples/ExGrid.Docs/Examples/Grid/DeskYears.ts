/** One desk's year: what it made or lost in each month, in thousands, null where there is no figure. */
export interface DeskYear {
    readonly desk: string;
    readonly months: readonly (number | null)[];
}

export const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

// Invented. Emerging markets has no figure for April.
export const deskYears: readonly DeskYear[] = [
    { desk: 'Rates', months: [680, 1010, 1420, 1940, 800, 550, 350, 520, 660, 250, 730, 220] },
    { desk: 'Credit', months: [650, 330, 510, 630, 530, 360, 230, 80, 740, 770, 1130, 890] },
    { desk: 'FX', months: [390, 90, 90, -430, 340, 690, 1050, 1200, 280, -720, 130, 300] },
    { desk: 'Equities', months: [50, -200, 860, 2010, 1600, 650, 1270, 1720, 360, 1070, 220, 510] },
    { desk: 'Commodities', months: [390, 280, -590, 10, -670, 140, -870, -580, -440, -500, -40, 190] },
    { desk: 'Emerging markets', months: [720, 520, 670, null, 390, 520, 760, 890, 120, -380, -410, -380] },
    { desk: 'Funding', months: [410, 210, 270, 370, 320, 210, 200, 300, 360, 320, 340, 430] },
    { desk: 'Volatility', months: [-190, 760, -110, 760, -300, 430, 170, -610, -240, 110, 280, 150] },
];

/** The figures a desk has, the missing ones left out. */
export const figuresOf = ({ months }: DeskYear): readonly number[] => months.filter(month => month !== null);
