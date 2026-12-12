// One formatter for money on the app's pages, so two pages cannot drift.
// The reading is 6dp: enough to see the print move, short enough to read at a glance.
// The program's own value is 8dp, and that is what an evidence row prints.
export const usd = (n: number, d = 2) => `$${n.toFixed(d)}`;
export const usdReading = (n: number) => usd(n, 6);
export const usdExact = (n: number) => usd(n, 8);
