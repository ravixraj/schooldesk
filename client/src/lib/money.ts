// API amounts are integer paise; display them as Indian rupees (₹500 = 50000).
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

export function formatMoney(amountPaise: number): string {
  return inr.format(amountPaise / 100);
}
