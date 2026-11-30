export interface UpiPayloadInput {
  vpa: string | null | undefined;
  payeeName?: string | null | undefined;
  amount: number;
  currency?: string | null | undefined;
  orderNumber?: string | null | undefined;
  note?: string | null | undefined;
}

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;

export function isValidUpiVpa(vpa: unknown): boolean {
  if (typeof vpa !== 'string') return false;
  const trimmed = vpa.trim();
  if (!trimmed) return true; // empty clears configured UPI VPA
  return UPI_VPA_REGEX.test(trimmed);
}

/**
 * Builds an NPCI-compliant `upi://pay` URI with the exact payable amount.
 * Returns null if no valid VPA is configured or amount is not positive.
 */
export function buildUpiUri(input: UpiPayloadInput): string | null {
  const vpa = typeof input.vpa === 'string' ? input.vpa.trim() : '';
  if (!vpa || !UPI_VPA_REGEX.test(vpa)) return null;
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const params = new URLSearchParams();
  params.set('pa', vpa);
  const payee = typeof input.payeeName === 'string' ? input.payeeName.trim().slice(0, 60) : '';
  if (payee) params.set('pn', payee);
  params.set('am', amount.toFixed(2));
  const currency =
    typeof input.currency === 'string' && /^[A-Z]{3}$/.test(input.currency.trim().toUpperCase())
      ? input.currency.trim().toUpperCase()
      : 'INR';
  params.set('cu', currency);
  const note =
    typeof input.note === 'string' && input.note.trim()
      ? input.note.trim().slice(0, 60)
      : input.orderNumber
        ? `Order ${String(input.orderNumber).trim()}`.slice(0, 60)
        : 'POS Payment';
  params.set('tn', note);
  if (input.orderNumber) {
    params.set('tr', String(input.orderNumber).trim().slice(0, 35));
  }
  return `upi://pay?${params.toString().replace(/\+/g, '%20')}`;
}
