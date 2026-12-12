// A static currency table for turning published salaries into euros. PR 2a; lesson 01.
//
// Static on purpose: the salary filter needs "roughly €120k", not today's rate, and a live FX API
// would be one more key and one more thing to fail during a crawl. Update the table and its date
// together; a currency missing here leaves the salary columns null (the summary text still shows).

/** When and where the rates below come from. */
export const FX_SOURCE = {
  date: "2026-12-11",
  source: "European Central Bank euro foreign exchange reference rates (eurofxref-daily.xml)",
} as const;

/** Units of each currency per 1 EUR, as the ECB publishes them. */
export const EUR_RATES: Readonly<Record<string, number>> = {
  EUR: 1,
  USD: 1.082,
  JPY: 174.42,
  CZK: 24.495,
  DKK: 7.4751,
  GBP: 0.83505,
  HUF: 368.43,
  PLN: 4.4675,
  RON: 5.3491,
  SEK: 11.2785,
  CHF: 0.9297,
  ISK: 136.8,
  NOK: 10.726,
  TRY: 55.4064,
  AUD: 1.6561,
  BRL: 6.2078,
  CAD: 1.5524,
  CNY: 7.2284,
  HKD: 8.4751,
  IDR: 19898.95,
  ILS: 3.5935,
  INR: 100.004,
  KRW: 1434.19,
  MXN: 21.5423,
  MYR: 4.5152,
  NZD: 2.0065,
  PHP: 69.292,
  SGD: 1.4024,
  THB: 36.745,
  ZAR: 18.9058,
};

/** `amount` in `currency` as euros, or null when the currency isn't in the table. */
export function toEur(amount: number, currency: string): number | null {
  const rate = EUR_RATES[currency.toUpperCase()];
  return rate === undefined ? null : amount / rate;
}
