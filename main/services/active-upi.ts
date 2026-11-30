import QRCode from 'qrcode';
import { getSettingValue } from '../db';
import { getTenantCurrency } from './refund';
import { buildUpiUri } from '../../shared/upi';

export interface ActiveUpiPrompt {
  order_number: string;
  amount: number;
  currency: string;
  vpa: string;
  payee_name: string;
  upi_uri: string;
  qr_data_url: string;
  updated_at: number;
}

const ACTIVE_UPI_TTL_MS = 10 * 60 * 1000;
let currentActiveUpi: ActiveUpiPrompt | null = null;

export function getUpiSettings(): {
  vpa: string;
  payeeName: string;
  currency: string;
  printOnReceipt: boolean;
} {
  const vpa = (getSettingValue('upi_vpa') || '').trim();
  const payeeName =
    (getSettingValue('upi_payee_name') || '').trim() ||
    (getSettingValue('business_name') || '').trim() ||
    'Store';
  let currency = 'INR';
  try {
    currency = getTenantCurrency() || 'INR';
  } catch {
    currency = 'INR';
  }
  const printOnReceipt = getSettingValue('upi_print_on_receipt') === 'true';
  return { vpa, payeeName, currency, printOnReceipt };
}

export async function generateUpiQr(opts: {
  amount: number;
  orderNumber?: string | null;
  note?: string | null;
}): Promise<{
  enabled: boolean;
  vpa: string;
  payee_name: string;
  currency: string;
  amount: number;
  order_number: string | null;
  upi_uri: string | null;
  qr_data_url: string | null;
}> {
  const { vpa, payeeName, currency } = getUpiSettings();
  const amount = Math.round((Number(opts.amount) + Number.EPSILON) * 100) / 100;
  const orderNumber = opts.orderNumber ? String(opts.orderNumber).trim() : null;
  const upiUri = buildUpiUri({
    vpa,
    payeeName,
    amount,
    currency,
    orderNumber,
    note: opts.note,
  });

  if (!upiUri) {
    return {
      enabled: Boolean(vpa),
      vpa,
      payee_name: payeeName,
      currency,
      amount: Number.isFinite(amount) ? amount : 0,
      order_number: orderNumber,
      upi_uri: null,
      qr_data_url: null,
    };
  }

  const qrDataUrl = await QRCode.toDataURL(upiUri, {
    errorCorrectionLevel: 'M',
    width: 300,
    margin: 1,
  });

  return {
    enabled: true,
    vpa,
    payee_name: payeeName,
    currency,
    amount,
    order_number: orderNumber,
    upi_uri: upiUri,
    qr_data_url: qrDataUrl,
  };
}

export async function setActiveUpiCheckout(opts: {
  amount: number;
  orderNumber?: string | null;
}): Promise<ActiveUpiPrompt | null> {
  const generated = await generateUpiQr({
    amount: opts.amount,
    orderNumber: opts.orderNumber,
  });
  if (!generated.upi_uri || !generated.qr_data_url) {
    currentActiveUpi = null;
    return null;
  }
  currentActiveUpi = {
    order_number: generated.order_number || 'Counter',
    amount: generated.amount,
    currency: generated.currency,
    vpa: generated.vpa,
    payee_name: generated.payee_name,
    upi_uri: generated.upi_uri,
    qr_data_url: generated.qr_data_url,
    updated_at: Date.now(),
  };
  return currentActiveUpi;
}

export function clearActiveUpiCheckout(): void {
  currentActiveUpi = null;
}

export function getActiveUpiCheckout(): ActiveUpiPrompt | null {
  if (!currentActiveUpi) return null;
  if (Date.now() - currentActiveUpi.updated_at > ACTIVE_UPI_TTL_MS) {
    currentActiveUpi = null;
    return null;
  }
  return currentActiveUpi;
}
