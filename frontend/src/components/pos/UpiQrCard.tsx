'use client';

import { useEffect, useRef, useState } from 'react';
import { QrCode, Monitor, CheckCircle2 } from 'lucide-react';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import toast from 'react-hot-toast';

interface UpiQrResponse {
  enabled: boolean;
  vpa: string;
  payee_name: string;
  currency: string;
  amount: number;
  order_number: string | null;
  upi_uri: string | null;
  qr_data_url: string | null;
}

export function UpiQrCard({
  amount,
  orderNumber,
  formattedAmount,
}: {
  amount: number;
  orderNumber?: string | null;
  formattedAmount?: string;
}) {
  const [data, setData] = useState<UpiQrResponse | null>(null);
  const [shownOnDisplay, setShownOnDisplay] = useState(false);
  const [pushing, setPushing] = useState(false);
  const pushedRef = useRef(false);

  useEffect(() => {
    if (!Number.isFinite(amount) || amount <= 0) {
      return;
    }
    let active = true;
    const params = new URLSearchParams({ amount: amount.toFixed(2) });
    if (orderNumber) params.set('orderNumber', orderNumber);
    api
      .get(`/pos-info/upi-qr?${params.toString()}`)
      .then((res) => {
        if (active) setData(res.data as UpiQrResponse);
      })
      .catch(() => {
        if (active) setData(null);
      });
    return () => {
      active = false;
    };
  }, [amount, orderNumber]);

  useEffect(() => {
    return () => {
      if (pushedRef.current) {
        pushedRef.current = false;
        void api.delete('/customer-display/active-upi').catch(() => {});
      }
    };
  }, []);

  if (!data?.enabled || !data.qr_data_url || amount <= 0) {
    return null;
  }

  const toggleCustomerDisplay = async () => {
    setPushing(true);
    try {
      if (shownOnDisplay) {
        await api.delete('/customer-display/active-upi');
        pushedRef.current = false;
        setShownOnDisplay(false);
        toast.success('UPI QR cleared from Customer Display');
      } else {
        await api.post('/customer-display/active-upi', {
          amount,
          order_number: orderNumber || 'Counter',
        });
        pushedRef.current = true;
        setShownOnDisplay(true);
        toast.success('UPI QR shown on Customer Display');
      }
    } catch {
      toast.error('Could not update Customer Display');
    } finally {
      setPushing(false);
    }
  };

  return (
    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 flex flex-col sm:flex-row items-center gap-3">
      <div className="bg-white p-1.5 rounded-lg border border-border shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={data.qr_data_url}
          alt="UPI Payment QR"
          className="w-24 h-24 object-contain"
        />
      </div>
      <div className="flex-1 min-w-0 text-center sm:text-left">
        <div className="flex items-center justify-center sm:justify-start gap-1.5 text-sm font-semibold text-foreground">
          <QrCode className="size-4 text-emerald-600 dark:text-emerald-400" />
          <span>Dynamic UPI QR</span>
        </div>
        <div className="text-xs text-muted-foreground mt-0.5 truncate">
          {data.payee_name} · <span className="font-mono">{data.vpa}</span>
        </div>
        <div className="text-sm font-bold text-emerald-700 dark:text-emerald-300 mt-1">
          Amount: {formattedAmount || `${data.currency} ${amount.toFixed(2)}`}
        </div>
        <div className="mt-2">
          <Button
            type="button"
            size="sm"
            variant={shownOnDisplay ? 'default' : 'outline'}
            disabled={pushing}
            onClick={toggleCustomerDisplay}
            className="h-7 text-xs gap-1.5"
          >
            {shownOnDisplay ? (
              <>
                <CheckCircle2 className="size-3.5" />
                On Customer Screen (Click to Clear)
              </>
            ) : (
              <>
                <Monitor className="size-3.5" />
                Show on Customer Screen
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
