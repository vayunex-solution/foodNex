'use client';

import { useState } from 'react';
import { MessageCircle, Send, UserPlus, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import api from '@/lib/api';
import { useWhatsAppReady } from '@/hooks/useWhatsAppReady';
import { sendBillViaFlo, shareBillViaWhatsApp } from '@/lib/whatsapp-share';
import type { Bill, Tenant } from '@/lib/types';

interface WhatsAppQuickBillBoxProps {
  bill: Bill;
  initialPhone?: string | null;
  initialCustomerName?: string | null;
  initialCountryCode?: string | null;
  tenant: Pick<Tenant, 'business_name' | 'currency' | 'country'>;
  pointsEarned?: number;
  locale?: string;
  sendLabel?: string;
  shareLabel?: string;
  whatsappSendT?: (key: string, params?: Record<string, string | number>) => string;
}

export function WhatsAppQuickBillBox({
  bill,
  initialPhone,
  initialCustomerName,
  initialCountryCode,
  tenant,
  pointsEarned = 0,
  locale,
  sendLabel = 'Send via WhatsApp',
  shareLabel = 'Share via WhatsApp',
  whatsappSendT,
}: WhatsAppQuickBillBoxProps) {
  const isWhatsAppReady = useWhatsAppReady();
  const [phoneDraft, setPhoneDraft] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedPhoneOverride, setSavedPhoneOverride] = useState<string | null>(null);
  const phone = phoneDraft !== null ? phoneDraft : (initialPhone || '');
  const customerName = nameDraft !== null ? nameDraft : (initialCustomerName || '');
  const savedPhone = savedPhoneOverride ?? (initialPhone || null);
  const setPhone = (val: string) => setPhoneDraft(val);
  const setCustomerName = (val: string) => setNameDraft(val);
  const setSavedPhone = (val: string | null) => setSavedPhoneOverride(val);

  const defaultTranslate = (key: string): string => {
    const map: Record<string, string> = {
      'whatsapp.send.success': 'Bill sent on WhatsApp',
      'whatsapp.send.failed': 'Failed to send WhatsApp message',
      'whatsapp.send.error.notConnected': 'WhatsApp is not connected',
      'whatsapp.send.error.notOnWhatsapp': 'Number is not registered on WhatsApp',
      'whatsapp.send.error.blocked': 'WhatsApp message was blocked',
      'whatsapp.send.error.rateLimited': 'Rate limited, please wait',
    };
    return map[key] || key;
  };

  const handleSendAndSave = async () => {
    const trimmedPhone = phone.trim();
    if (!trimmedPhone) {
      toast.error('Please enter customer WhatsApp number');
      return;
    }

    setBusy(true);
    let effectivePhone = trimmedPhone;
    let effectiveCountryCode = initialCountryCode || '';

    try {
      // Save customer to CRM/marketing list if not already attached
      if (!savedPhone || savedPhone !== trimmedPhone) {
        try {
          const res = await api.post('/customers', {
            name: customerName.trim() || 'Walk-in Customer',
            phone: trimmedPhone,
            notes: 'Saved from POS WhatsApp receipt',
          });
          if (res.data?.customer?.phone) {
            effectivePhone = res.data.customer.phone;
            effectiveCountryCode = res.data.customer.country_code || '';
            setPhone(effectivePhone);
          }
          setSavedPhone(effectivePhone);
          toast.success('Customer number saved for marketing');
        } catch (err: unknown) {
          const status = (err as { response?: { status?: number; data?: { error?: string } } })
            ?.response?.status;
          const errMsg = (err as { response?: { data?: { error?: string } } })?.response?.data
            ?.error;
          if (status === 409) {
            // Customer already exists in CRM — proceed with sending receipt
            setSavedPhone(trimmedPhone);
          } else {
            toast.error(errMsg || 'Invalid phone number (e.g. 9876543210 or +919876543210)');
            setBusy(false);
            return;
          }
        }
      }

      let directConnected = isWhatsAppReady;
      if (!directConnected) {
        try {
          const st = await api.get('/whatsapp/status');
          directConnected = Boolean(st?.data?.enabled && st?.data?.state === 'connected');
        } catch {
          directConnected = false;
        }
      }

      if (directConnected) {
        await sendBillViaFlo(
          bill,
          effectivePhone,
          tenant,
          whatsappSendT || defaultTranslate,
          { pointsEarned },
          locale,
        );
      } else {
        const opened = await shareBillViaWhatsApp(
          bill,
          { phone: effectivePhone, country_code: effectiveCountryCode },
          tenant,
          { pointsEarned },
          locale,
        );
        if (!opened) {
          toast.error('Could not open WhatsApp');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-left space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <MessageCircle size={14} />
          WhatsApp Receipt &amp; Save Number
        </span>
        {savedPhone && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            <Check size={12} /> Saved
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone (e.g. 9876543210)"
          className="h-9 text-sm bg-background"
        />
        <Input
          type="text"
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          placeholder="Name (optional)"
          className="h-9 text-sm bg-background"
        />
      </div>

      <Button
        type="button"
        onClick={() => void handleSendAndSave()}
        disabled={busy || !phone.trim()}
        className={
          isWhatsAppReady
            ? 'min-h-10 w-full rounded-xl bg-emerald-600 text-white hover:bg-emerald-700'
            : 'min-h-10 w-full rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
        }
        variant={isWhatsAppReady ? 'default' : 'outline'}
      >
        {initialPhone ? <Send size={15} className="me-2" /> : <UserPlus size={15} className="me-2" />}
        {busy
          ? 'Sending...'
          : initialPhone
            ? isWhatsAppReady
              ? sendLabel
              : shareLabel
            : isWhatsAppReady
              ? 'Send Bill & Save Number'
              : 'WhatsApp Bill & Save Number'}
      </Button>
    </div>
  );
}
