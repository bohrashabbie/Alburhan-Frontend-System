/**
 * Amounts in words, as the old Al-Burhan prints wrote them:
 * "Three Hundred Thirty Eight Dinars And Seven Hundred Fifty Fils".
 */

const ONES = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const SCALES: [number, string][] = [[1_000_000_000, "Billion"], [1_000_000, "Million"], [1_000, "Thousand"]];

/** The main unit, the small unit, and how many small units make one main unit. */
const UNITS: Record<string, [string, string, number]> = {
  KWD: ["Dinars", "Fils", 1000],
  BHD: ["Dinars", "Fils", 1000],
  OMR: ["Rials", "Baisa", 1000],
  AED: ["Dirhams", "Fils", 100],
  SAR: ["Riyals", "Halalas", 100],
  QAR: ["Riyals", "Dirhams", 100],
  EGP: ["Pounds", "Piastres", 100],
  CNY: ["Yuan", "Fen", 100],
  USD: ["Dollars", "Cents", 100],
  EUR: ["Euros", "Cents", 100],
};

function belowThousand(value: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  if (hundreds) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest >= 20) parts.push(rest % 10 ? `${TENS[Math.floor(rest / 10)]} ${ONES[rest % 10]}` : TENS[Math.floor(rest / 10)]);
  else if (rest || !hundreds) parts.push(ONES[rest]);
  return parts.join(" ");
}

export function numberInWords(value: number): string {
  let left = Math.floor(Math.abs(value));
  if (left === 0) return "Zero";
  const parts: string[] = [];
  for (const [size, name] of SCALES) {
    if (left >= size) {
      parts.push(`${belowThousand(Math.floor(left / size))} ${name}`);
      left %= size;
    }
  }
  if (left) parts.push(belowThousand(left));
  return parts.join(" ");
}

/** "Three Hundred Thirty Eight Dinars And Seven Hundred Fifty Fils" (add " only" where wanted). */
export function amountInWords(amount: string | number, currency: string): string {
  const [main, small, per] = UNITS[currency] ?? [currency, "Cents", 100];
  const digits = Math.round(Math.log10(per));
  const fixed = Math.abs(Number(amount) || 0).toFixed(digits);
  const [whole, fraction = "0"] = fixed.split(".");
  return `${numberInWords(Number(whole))} ${main} And ${numberInWords(Number(fraction))} ${small}`;
}
